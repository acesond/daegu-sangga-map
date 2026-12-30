#!/usr/bin/env python3
"""상가맵 데이터 무결성 검사 — 대구(고정 자산) 보존 + 부산(자동 빌드분) 검사.

자동 동기화 워크플로(.github/workflows/auto-sync-map.yml)가 빌드 뒤 실행하고,
로컬에서도 그대로 돌린다:  python3 scripts/verify_map_data.py

검사 항목
  - data/items.js        대구·경산 853곳 이상 유지 · 키 중복 없음 · 좌표 유효 · meta.total 일치
  - data/coord_fixes.json 정정 146건 이상 유지 · 각 항목 k/lat/lon 유효
  - data/value_fixes.js  정정 86건 이상 유지 · 배열 JSON 파싱 · 각 항목 k/f/old/new
  - data/busan_items.js  meta.total == items 수 · 키 중복 없음 · 좌표 전부 부산 범위 안
                         · 노선별 합 == total · PDF/MD 링크 누락 2% 이하
  - index.html           items.js · value_fixes.js · busan_items.js 를 모두 불러오는지
하나라도 어기면 종료코드 1.
"""
import argparse
import json
import re
import sys
from collections import Counter
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent

# ── 2026-12-20 / 12-27 기준선: 이 밑으로 내려가면 실패 ──
DAEGU_MIN = 853            # 대구·경산 확정 건수
COORD_FIXES_MIN = 146      # data/coord_fixes.json 정정 건수
VALUE_FIXES_MIN = 86       # data/value_fixes.js 정정 건수
BUSAN_MISSING_LINK_RATIO = 0.02   # 부산 PDF/MD 링크 누락 허용치

DAEGU_BOX = (35.50, 36.10, 128.35, 128.95)     # lat min/max, lon min/max (대구+경산)
BUSAN_BOX = (34.90, 35.40, 128.70, 129.45)


class Fail(Exception):
    pass


def load_window_json(text, var):
    """'/* 주석 */ window.VAR= <JSON> ;' 형태에서 JSON 본문만 뽑아 파싱한다."""
    key = 'window.%s' % var
    i = text.find(key)
    if i < 0:
        raise Fail('%s 가 없습니다' % key)
    j = text.find('=', i + len(key))
    body = text[j + 1:].strip()
    if not body.endswith(';'):
        raise Fail('%s 뒤에 세미콜론이 없습니다' % key)
    body = body[:-1].strip()
    # JSON.parse 로 확인 가능한 형태(= 유효한 JS 객체 리터럴)여야 한다
    return json.loads(body)


def load_busan(path):
    return load_window_json(path.read_text(encoding='utf-8'), 'SURVEY_BUSAN')


def load_daegu(path):
    return load_window_json(path.read_text(encoding='utf-8'), 'SURVEY')


def load_value_fixes(path):
    s = path.read_text(encoding='utf-8')
    i = s.find('window.VALUE_FIXES')
    if i < 0:
        raise Fail('window.VALUE_FIXES 가 없습니다')
    j = s.index('[', i)
    k = s.rindex(']')
    return json.loads(s[j:k + 1])


def in_box(lat, lon, box):
    return isinstance(lat, (int, float)) and isinstance(lon, (int, float)) and \
        box[0] < lat < box[1] and box[2] < lon < box[3]


def check_daegu(repo):
    p = repo / 'data' / 'items.js'
    d = load_daegu(p)
    items = d.get('items') or []
    meta = d.get('meta') or {}
    if len(items) < DAEGU_MIN:
        raise Fail('대구 items.js 건수가 줄었습니다: %d < %d' % (len(items), DAEGU_MIN))
    if meta.get('total') != len(items):
        raise Fail('대구 meta.total(%s) != items(%d)' % (meta.get('total'), len(items)))
    # 대구는 환승역(반월당역 1호선·2호선 등)이 이름이 같아 k 만으로는 겹친다 → (k, ln) 로 본다
    keys = [(it.get('k'), it.get('ln')) for it in items]
    dup = [k for k, c in Counter(keys).items() if c > 1]
    if dup or any(not k[0] for k in keys):
        raise Fail('대구 키 중복/누락: %s' % dup[:5])
    bad = [it.get('k') for it in items if not in_box(it.get('lat'), it.get('lon'), DAEGU_BOX)]
    if bad:
        raise Fail('대구 좌표 이상 %d건: %s' % (len(bad), bad[:5]))
    for f in ('k', 't', 'lab', 'sg', 'r', 's', 'rec'):
        miss = sum(1 for it in items if f not in it)
        if miss:
            raise Fail('대구 items.js 에 %s 필드 없는 항목 %d건' % (f, miss))
    if not meta.get('districts') or not meta.get('types'):
        raise Fail('대구 meta.districts/types 누락')
    return len(items)


def check_coord_fixes(repo):
    p = repo / 'data' / 'coord_fixes.json'
    arr = json.loads(p.read_text(encoding='utf-8'))
    if not isinstance(arr, list):
        raise Fail('coord_fixes.json 이 배열이 아닙니다')
    if len(arr) < COORD_FIXES_MIN:
        raise Fail('coord_fixes.json 정정이 줄었습니다: %d < %d' % (len(arr), COORD_FIXES_MIN))
    bad = [x.get('k') for x in arr if not isinstance(x, dict) or not x.get('k')
           or not isinstance(x.get('lat'), (int, float)) or not isinstance(x.get('lon'), (int, float))]
    if bad:
        raise Fail('coord_fixes.json 항목 이상: %s' % bad[:5])
    return len(arr)


def check_value_fixes(repo):
    arr = load_value_fixes(repo / 'data' / 'value_fixes.js')
    if not isinstance(arr, list):
        raise Fail('value_fixes.js 가 배열이 아닙니다')
    if len(arr) < VALUE_FIXES_MIN:
        raise Fail('value_fixes.js 정정이 줄었습니다: %d < %d' % (len(arr), VALUE_FIXES_MIN))
    bad = [x.get('k') for x in arr if not isinstance(x, dict) or not all(f in x for f in ('k', 'f', 'old', 'new'))]
    if bad:
        raise Fail('value_fixes.js 항목 이상: %s' % bad[:5])
    return len(arr)


def check_busan(repo):
    p = repo / 'data' / 'busan_items.js'
    d = load_busan(p)
    items = d.get('items') or []
    meta = d.get('meta') or {}
    if not items:
        raise Fail('busan_items.js items 가 비었습니다')
    if meta.get('total') != len(items):
        raise Fail('부산 meta.total(%s) != items(%d)' % (meta.get('total'), len(items)))
    keys = [it.get('k') for it in items]
    dup = [k for k, c in Counter(keys).items() if c > 1]
    if dup or any(not k for k in keys):
        raise Fail('부산 키 중복/누락: %s' % dup[:5])
    bad = [it.get('k') for it in items if not in_box(it.get('lat'), it.get('lon'), BUSAN_BOX)]
    if bad:
        raise Fail('부산 좌표 범위 밖/누락 %d건: %s' % (len(bad), bad[:5]))
    lines = meta.get('lines') or []
    if sum(int(l.get('n', 0)) for l in lines) != len(items):
        raise Fail('부산 노선별 합(%d) != items(%d)' % (sum(int(l.get('n', 0)) for l in lines), len(items)))
    gus = meta.get('gus') or []
    if gus and sum(int(g.get('n', 0)) for g in gus) != len(items):
        raise Fail('부산 구별 합(%d) != items(%d)' % (sum(int(g.get('n', 0)) for g in gus), len(items)))
    no_url = [it['k'] for it in items if not it.get('url')]
    no_murl = [it['k'] for it in items if not it.get('murl')]
    limit = int(len(items) * BUSAN_MISSING_LINK_RATIO)
    if len(no_url) > limit or len(no_murl) > limit:
        raise Fail('부산 PDF/MD 링크 누락 %d/%d건 (허용 %d): %s %s'
                   % (len(no_url), len(no_murl), limit, no_url[:3], no_murl[:3]))
    for f in ('k', 't', 'ln', 'lnk', 'lab', 'sg', 'r', 's', 'rec', 'rt'):
        miss = sum(1 for it in items if f not in it)
        if miss:
            raise Fail('부산 items 에 %s 필드 없는 항목 %d건' % (f, miss))
    return len(items), len(no_url), len(no_murl)


def check_index(repo):
    s = (repo / 'index.html').read_text(encoding='utf-8')
    for f in ('config.js', 'data/items.js', 'data/value_fixes.js', 'data/busan_items.js', 'assets/app.js'):
        if not re.search(r'<script[^>]+src="%s' % re.escape(f), s):
            raise Fail('index.html 에 %s script 태그가 없습니다' % f)


def main():
    ap = argparse.ArgumentParser(description='상가맵 데이터 무결성 검사')
    ap.add_argument('--repo', default=str(REPO))
    args = ap.parse_args()
    repo = Path(args.repo)
    try:
        dg = check_daegu(repo)
        cf = check_coord_fixes(repo)
        vf = check_value_fixes(repo)
        bs, no_url, no_murl = check_busan(repo)
        check_index(repo)
    except Fail as e:
        print('[FAIL] %s' % e, file=sys.stderr)
        return 1
    except Exception as e:  # 파싱 실패 등
        print('[FAIL] 파싱 오류: %r' % (e,), file=sys.stderr)
        return 1
    print('[OK] 대구 items %d곳 (>=%d) · coord_fixes %d (>=%d) · value_fixes %d (>=%d)'
          % (dg, DAEGU_MIN, cf, COORD_FIXES_MIN, vf, VALUE_FIXES_MIN))
    print('[OK] 부산 items %d곳 · PDF 누락 %d · MD 누락 %d · index.html 참조 정상' % (bs, no_url, no_murl))
    return 0


if __name__ == '__main__':
    sys.exit(main())
