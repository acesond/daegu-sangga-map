#!/usr/bin/env python3
"""부산 자동 동기화 변경 게이트 — 재빌드 결과를 이전 커밋본과 비교해 '실제로 바뀐 경우에만' 반영한다.

  python3 scripts/busan_sync_gate.py \
      --old-items /tmp/busan_items.old.js --new-items data/busan_items.js \
      --old-cache /tmp/busan_coords_cache.old.json --new-cache scripts/busan_coords_cache.json \
      --index index.html --github-output "$GITHUB_OUTPUT" --summary-file /tmp/sync_summary.md

하는 일
  1. meta.generated · meta.source_sha · 캐시의 updated 처럼 날짜만 바뀌는 꼬리는 무시하고 비교한다.
     (그래서 팀 저장소에 무관한 커밋이 올라와도 매번 커밋하지 않는다.)
  2. 같으면 새 파일을 이전 파일로 되돌리고 changed=false 로 끝낸다 (작업 트리 깨끗).
  3. 다르면 안전장치를 검사한다:
       - 핀 건수가 줄지 않았는지 (허용 플래그 --allow-removal 없이는 0 감소도 실패)
       - 키 중복 · 좌표 누락 없음
  4. 통과하면 index.html 의 data/busan_items.js?v= 캐시버스터를 오늘 날짜로 올린다.
  5. 결과를 GITHUB_OUTPUT(키=값)과 요약 마크다운으로 넘긴다.
"""
import argparse
import datetime
import json
import re
import shutil
import sys
from collections import Counter
from pathlib import Path

VOLATILE_META = ('generated', 'source_sha')


def load_busan(path):
    s = Path(path).read_text(encoding='utf-8')
    key = 'window.SURVEY_BUSAN='
    i = s.find(key)
    if i < 0:
        raise SystemExit('[FAIL] %s 에 window.SURVEY_BUSAN 이 없습니다' % path)
    body = s[i + len(key):].strip()
    if not body.endswith(';'):
        raise SystemExit('[FAIL] %s 끝에 세미콜론이 없습니다' % path)
    return json.loads(body[:-1])


def norm_busan(d):
    meta = {k: v for k, v in (d.get('meta') or {}).items() if k not in VOLATILE_META}
    items = d.get('items') or []
    # 좌표 근사 플래그(apx)는 빌드 경로가 바뀌면 붙을 수 있으므로 그대로 비교한다(의미 있는 변화).
    return {'meta': meta, 'items': items}


def load_cache(path):
    p = Path(path)
    if not p.exists():
        return {'items': {}}
    c = json.loads(p.read_text(encoding='utf-8'))
    return {'items': c.get('items') or {}}


def cmp_items(old, new):
    ko = {it['k']: it for it in old}
    kn = {it['k']: it for it in new}
    added = [k for k in kn if k not in ko]
    removed = [k for k in ko if k not in kn]
    changed = []
    for k in kn:
        if k not in ko:
            continue
        a, b = ko[k], kn[k]
        diff = [f for f in set(a) | set(b) if f != 'i' and a.get(f) != b.get(f)]
        if diff:
            changed.append((k, sorted(diff)))
    return added, removed, changed


def bump_cache_buster(index_path, date_str):
    p = Path(index_path)
    s = p.read_text(encoding='utf-8')
    pat = re.compile(r'(src="data/busan_items\.js\?v=)[^"]*(")')
    if not pat.search(s):
        raise SystemExit('[FAIL] index.html 에서 data/busan_items.js?v= 태그를 찾지 못했습니다')
    s2 = pat.sub(lambda m: m.group(1) + date_str + m.group(2), s, count=1)
    p.write_text(s2, encoding='utf-8')
    return s != s2


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--old-items', required=True)
    ap.add_argument('--new-items', required=True)
    ap.add_argument('--old-cache', required=True)
    ap.add_argument('--new-cache', required=True)
    ap.add_argument('--index', default='index.html')
    ap.add_argument('--date', default=datetime.date.today().isoformat())
    ap.add_argument('--allow-removal', action='store_true',
                    help='핀 감소를 허용(그래도 20%% 넘게 줄면 실패)')
    ap.add_argument('--github-output', default='')
    ap.add_argument('--summary-file', default='')
    args = ap.parse_args()

    old = load_busan(args.old_items)
    new = load_busan(args.new_items)
    old_n = norm_busan(old)
    new_n = norm_busan(new)
    cache_same = load_cache(args.old_cache) == load_cache(args.new_cache)

    out = {'changed': 'false', 'old_total': str(len(old_n['items'])), 'new_total': str(len(old_n['items']))}
    summary_lines = []

    if old_n == new_n and cache_same:
        # 날짜 꼬리만 다른 경우 → 새 파일을 이전으로 되돌려 작업 트리를 깨끗하게 둔다
        shutil.copyfile(args.old_items, args.new_items)
        shutil.copyfile(args.old_cache, args.new_cache)
        summary_lines.append('### 부산 자동 동기화 — 변경 없음')
        summary_lines.append('- 핀 %d곳 그대로 (날짜 메타만 달라 커밋하지 않음)' % len(old_n['items']))
        print('[nochange] 부산 데이터 변동 없음 — %d곳 유지' % len(old_n['items']))
    else:
        old_items, new_items = old_n['items'], new_n['items']
        added, removed, changed = cmp_items(old_items, new_items)
        old_total, new_total = len(old_items), len(new_items)

        # ── 안전장치 ──
        if new_total < old_total:
            if not args.allow_removal:
                raise SystemExit('[FAIL] 핀 건수가 줄었습니다: %d → %d (제거 %d: %s). '
                                 '의도한 제거라면 workflow_dispatch 의 allow_removal 로 실행하세요.'
                                 % (old_total, new_total, len(removed), removed[:10]))
            if new_total < old_total * 0.8:
                raise SystemExit('[FAIL] 핀 건수 20%% 초과 감소: %d → %d' % (old_total, new_total))
        keys = [it.get('k') for it in new_items]
        dup = [k for k, c in Counter(keys).items() if c > 1]
        if dup:
            raise SystemExit('[FAIL] 키 중복: %s' % dup[:10])
        no_ll = [it.get('k') for it in new_items if it.get('lat') is None or it.get('lon') is None]
        if no_ll:
            raise SystemExit('[FAIL] 좌표 없는 핀 %d곳: %s' % (len(no_ll), no_ll[:10]))

        bumped = bump_cache_buster(args.index, args.date)
        out.update({
            'changed': 'true',
            'old_total': str(old_total),
            'new_total': str(new_total),
            'added': str(len(added)),
            'removed': str(len(removed)),
            'changed_fields': str(len(changed)),
            'cache_buster': args.date,
            'added_keys': ', '.join(added[:20]),
        })

        def line_fmt(meta):
            return ' · '.join('%s %d' % (l.get('name'), l.get('n', 0)) for l in (meta.get('lines') or []))

        summary_lines.append('### 부산 자동 동기화 — 변경 반영')
        summary_lines.append('- 핀: **%d → %d** (%+d)' % (old_total, new_total, new_total - old_total))
        summary_lines.append('- 추가 %d: %s' % (len(added), ', '.join(added[:20]) or '없음'))
        summary_lines.append('- 제거 %d: %s' % (len(removed), ', '.join(removed[:20]) or '없음'))
        summary_lines.append('- 값 변경 %d곳: %s' % (len(changed), ', '.join('%s(%s)' % (k, '/'.join(f)) for k, f in changed[:10]) or '없음'))
        summary_lines.append('- 노선: %s → %s' % (line_fmt(old_n['meta']), line_fmt(new_n['meta'])))
        summary_lines.append('- 캐시버스터: index.html `data/busan_items.js?v=%s`%s' % (args.date, '' if bumped else ' (이미 최신)'))
        print('[changed] 부산 %d → %d곳 (+%d / -%d / 값변경 %d)'
              % (old_total, new_total, len(added), len(removed), len(changed)))

    if args.summary_file:
        Path(args.summary_file).write_text('\n'.join(summary_lines) + '\n', encoding='utf-8')
    if args.github_output:
        with open(args.github_output, 'a', encoding='utf-8') as f:
            for k, v in out.items():
                f.write('%s=%s\n' % (k, v))
    return 0


if __name__ == '__main__':
    sys.exit(main())
