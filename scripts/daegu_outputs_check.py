#!/usr/bin/env python3
"""대구 outputs 변경 감시 — 대구 data/items.js 는 자동 재빌드하지 않고, 바뀌면 알림만 남긴다.

`pickle-team-workspace` 의 outputs/ 아래에서 `outputs/busan`·`outputs/sourcing` 을 뺀 나머지(대구 산출물) 트리의
지문(sha256)과 최상위 트리 sha 를 `.github/sync-state.json` 에 기억해 두고, 다음 실행 때 달라졌으면
changed=true 와 알림 본문(--alert-file)을 만든다. 부산 동기화 상태(busan)도 같은 파일에 기록한다.

  python3 scripts/daegu_outputs_check.py --team-dir .cache/team-ws \
      --state .github/sync-state.json --team-sha-file /tmp/team_sha.txt \
      --busan-total 178 --busan-changed true --date 2026-12-30 \
      --run-url https://github.com/acesond/daegu-sangga-map/actions/runs/123 \
      --github-output "$GITHUB_OUTPUT" --alert-file /tmp/daegu_alert.md
"""
import argparse
import datetime
import hashlib
import json
import subprocess
import sys
from pathlib import Path


def git(team_dir, *args):
    r = subprocess.run(['git', '-C', str(team_dir), '-c', 'core.quotepath=false'] + list(args),
                       capture_output=True, text=True)
    if r.returncode != 0:
        raise SystemExit('[FAIL] git %s: %s' % (' '.join(args), r.stderr.strip()[:300]))
    return r.stdout


# 대구 지도와 무관한 outputs 하위 폴더 (변경해도 알리지 않음)
EXCLUDE_PREFIXES = ('outputs/busan/', 'outputs/sourcing/')
EXCLUDE_EXACT = ('outputs/busan', 'outputs/sourcing')


def is_excluded(path):
    return path in EXCLUDE_EXACT or path.startswith(EXCLUDE_PREFIXES)


def snapshot(team_dir):
    # 대구 산출물 = outputs/ 전체에서 outputs/busan · outputs/sourcing 만 뺀 것 (outputs/sourcing 은 소싱 문서라 무관)
    full = git(team_dir, 'ls-tree', '-r', 'HEAD', 'outputs')
    lines = []
    for ln in full.splitlines():
        if '\t' not in ln:
            continue
        path = ln.split('\t', 1)[1]
        if is_excluded(path):
            continue
        lines.append(ln)
    lines.sort()
    digest = hashlib.sha256('\n'.join(lines).encode('utf-8')).hexdigest()
    trees = {}
    for ln in git(team_dir, 'ls-tree', 'HEAD:outputs').splitlines():
        if '\t' not in ln:
            continue
        meta, name = ln.split('\t', 1)
        if is_excluded('outputs/' + name):
            continue
        parts = meta.split()
        if len(parts) >= 3 and parts[1] == 'tree':
            trees['outputs/' + name] = parts[2]
        else:  # 파일(.gitkeep 등)은 blob sha 로
            trees['outputs/' + name] = parts[2] if len(parts) >= 3 else meta
    return digest, len(lines), trees


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--team-dir', required=True)
    ap.add_argument('--state', default='.github/sync-state.json')
    ap.add_argument('--team-sha-file', default='')
    ap.add_argument('--busan-total', type=int, default=0)
    ap.add_argument('--busan-changed', default='false')
    ap.add_argument('--date', default=datetime.date.today().isoformat())
    ap.add_argument('--run-url', default='')
    ap.add_argument('--github-output', default='')
    ap.add_argument('--alert-file', default='')
    args = ap.parse_args()

    team_dir = Path(args.team_dir)
    team_sha = ''
    if args.team_sha_file and Path(args.team_sha_file).exists():
        team_sha = Path(args.team_sha_file).read_text(encoding='utf-8').strip()
    if not team_sha:
        team_sha = git(team_dir, 'rev-parse', 'HEAD').strip()

    digest, file_count, trees = snapshot(team_dir)

    sp = Path(args.state)
    state = {}
    if sp.exists():
        state = json.loads(sp.read_text(encoding='utf-8'))
    before = json.dumps(state, ensure_ascii=False, sort_keys=True)

    prev = state.get('daegu_outputs') or {}
    initialized = not bool(prev.get('digest'))
    changed = (not initialized) and prev.get('digest') != digest

    changed_trees = []
    if changed:
        pt = prev.get('trees') or {}
        for name in sorted(set(pt) | set(trees)):
            if pt.get(name) != trees.get(name):
                changed_trees.append(name)
        prev_count = int(prev.get('file_count') or 0)

    out = {
        'daegu_changed': 'true' if changed else 'false',
        'daegu_initialized': 'true' if initialized else 'false',
        'daegu_changed_trees': ', '.join(changed_trees[:30]),
        'team_sha': team_sha[:10],
    }

    if args.busan_changed == 'true':
        state['busan'] = {
            'team_sha': team_sha[:10],
            'total': args.busan_total,
            'synced_at': args.date,
        }
    if initialized or changed:
        state['note'] = '상가맵 자동 동기화 상태 — scripts/daegu_outputs_check.py 가 갱신 (직접 고치지 않아도 다음 실행에 덮어씀)'
        state['daegu_outputs'] = {
            'digest': digest,
            'file_count': file_count,
            'trees': trees,
            'checked_at': args.date,
        }
    # 초기 상태 파일만 없고 바뀐 것도 없으면 기준선만 잡아 둔다
    if not sp.exists() and 'daegu_outputs' not in state:
        state['note'] = '상가맵 자동 동기화 상태 — scripts/daegu_outputs_check.py 가 갱신 (직접 고치지 않아도 다음 실행에 덮어씀)'
        state['daegu_outputs'] = {
            'digest': digest,
            'file_count': file_count,
            'trees': trees,
            'checked_at': args.date,
        }

    after = json.dumps(state, ensure_ascii=False, sort_keys=True)
    dirty = (before != after) or not sp.exists()
    if dirty:
        sp.parent.mkdir(parents=True, exist_ok=True)
        sp.write_text(json.dumps(state, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
        out['state_dirty'] = 'true'
    else:
        out['state_dirty'] = 'false'

    print('[daegu] changed=%s initialized=%s state_dirty=%s files=%d sha=%s'
          % (changed, initialized, dirty, file_count, team_sha[:10]))
    if changed:
        print('[daegu] 바뀐 트리:', ', '.join(changed_trees[:30]))
        if args.alert_file:
            body = []
            body.append('`acesond/pickle-team-workspace` 의 `outputs/` 중 `outputs/busan`·`outputs/sourcing` 을 뺀 대구 산출물 트리가 바뀌었습니다.')
            body.append('')
            body.append('- 바뀐 트리: %s' % (', '.join('`%s`' % t for t in changed_trees[:30]) or '(파일 수만 변화)'))
            body.append('- 대구 outputs 파일 수: %d → %d (%+d)' % (prev_count, file_count, file_count - prev_count))
            body.append('- 트리 지문: `%s…` → `%s…`' % (prev.get('digest', '')[:12], digest[:12]))
            body.append('- 팀 저장소 HEAD: `%s`' % team_sha[:10])
            if args.run_url:
                body.append('- 실행 로그: %s' % args.run_url)
            body.append('')
            body.append('**이 워크플로는 대구 `data/items.js` 를 자동 재빌드하지 않습니다** '
                        '(대구 853곳·`data/coord_fixes.json`·`data/value_fixes.js` 정정본 보호).')
            body.append('')
            body.append('새 대구 보고서·수정을 지도에 반영하려면 상가시세조사 작업공간에서 `build_data.py` 로 '
                        '`data/items.js` 를 다시 만든 뒤, `coord_fixes.json`·`value_fixes.js`·`COORD_FIX.md`·'
                        '`VALUE_FIX.md` 정정본이 그대로 살아 있는지 대조해서 이 저장소에 커밋하세요.')
            body.append('반영이 끝나면 이 이슈를 닫아 주세요.')
            Path(args.alert_file).write_text('\n'.join(body) + '\n', encoding='utf-8')

    if args.github_output:
        with open(args.github_output, 'a', encoding='utf-8') as f:
            for k, v in out.items():
                f.write('%s=%s\n' % (k, v))
    return 0


if __name__ == '__main__':
    sys.exit(main())
