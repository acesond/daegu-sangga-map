#!/usr/bin/env python3
"""부산 상가시세조사 → data/busan_items.js (지도 '부산' 탭 데이터)

원본: acesond/pickle-team-workspace 저장소의 outputs/busan/ 아래
      역(일반상권)·단지내상가·일반상가 조사 JSON/MD/PDF (호기별 최신 완료분 전부).

하는 일
  1. outputs/busan/**/<조사JSON> 을 읽어 카드에 넣을 값을 뽑는다.
     - 1층 월세(계약 평당) · 1층 매매(전용 평당) · 배후 세대 · 수익률(후보 실질)
     - 판정(rec: buy/hold/none) · 판정 요약(rt) · 승하차(rd)
     - 같은 폴더의 PDF·MD → GitHub 링크 (blob/main)
     - JSON·MD 안에 Google Drive 링크가 있으면 durl 로 함께 싣는다
  2. 좌표는 scripts/busan_coords_cache.json 캐시 → 조사 JSON 안의 좌표(pt.latlon·kakao·'중심 35.xx·129.xx')
     → 부산 도시철도 역 좌표 마스터(scripts/busan_station_master.json, OSM Overpass) 순서로 찾는다.
     단지내(-D) 핀은 주소 지오코딩(OSM Nominatim, --geocode 로만 네트워크 호출) → 안 되면 기준역 주변 오프셋.
  3. data/busan_items.js 를 window.SURVEY_BUSAN = {meta, items} 로 쓴다.

쓰임
  python3 scripts/build_busan_items.py                 # 팀 저장소 자동 클론/갱신(.cache/team-ws) 후 재생성
  python3 scripts/build_busan_items.py --src DIR       # 이미 받아 둔 pickle-team-workspace 체크아웃 사용
  python3 scripts/build_busan_items.py --geocode       # 좌표를 못 찾은 새 항목을 Nominatim 로 지오코딩

부산 135역(+단지내) 전체가 올라오면 이 스크립트만 다시 실행하면 된다.
"""
import argparse
import datetime
import hashlib
import json
import math
import os
import re
import shutil
import subprocess
import sys
import time
import urllib.parse
import urllib.request
from collections import Counter, OrderedDict
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
OUT = REPO / 'data' / 'busan_items.js'
CACHE = REPO / 'scripts' / 'busan_coords_cache.json'
STATION_MASTER = REPO / 'scripts' / 'busan_station_master.json'
CACHE_REPO = REPO / '.cache' / 'team-ws'
TEAM_REPO = 'acesond/pickle-team-workspace'
TEAM_URL = 'https://github.com/%s.git' % TEAM_REPO
BLOB = 'https://github.com/%s/blob/main/' % TEAM_REPO
GEOCODE_UA = 'pickle-sangga-map-busan/1.0 (https://github.com/acesond/daegu-sangga-map)'

# 노선 키, 원본 station.line, 화면 표기, 핀 색
LINES = [
    ('l1', '부산 1호선', '1호선', '#E2532B'),
    ('l2', '부산 2호선', '2호선', '#1F9D62'),
    ('l3', '부산 3호선', '3호선', '#C08A16'),
    ('l4', '부산 4호선', '4호선', '#2F6BD6'),
    ('donghae', '동해선', '동해선', '#6C4BB6'),
    ('bgl', '부산-김해경전철', '부산김해', '#0E8F9E'),
]
LINE_ALIASES = {
    '1호선': 'l1', '부산 1호선': 'l1', '부산1호선': 'l1',
    '2호선': 'l2', '부산 2호선': 'l2', '부산2호선': 'l2',
    '3호선': 'l3', '부산 3호선': 'l3', '부산3호선': 'l3',
    '4호선': 'l4', '부산 4호선': 'l4', '부산4호선': 'l4',
    '동해선': 'donghae', '동해남부선': 'donghae',
    '부산-김해경전철': 'bgl', '부산김해경전철': 'bgl', '부산김해': 'bgl', '경전철': 'bgl',
}
LINE_BY_KEY = {k: {'key': k, 'src': src, 'name': name, 'color': color} for k, src, name, color in LINES}
TYPE_ORDER = ['역세권', '단지내']
BUSAN_GUS = ['중구', '서구', '동구', '영도구', '부산진구', '동래구', '남구', '북구', '해운대구',
             '사하구', '금정구', '강서구', '연제구', '수영구', '사상구', '기장군']
GU_RE = re.compile('(' + '|'.join(sorted(BUSAN_GUS, key=len, reverse=True)) + ')')
# OSM 검색 이름이 붙여쓰기로 안 잡히는 단지(2026-12-27 확인)
GEO_OVERRIDES = {
    '223-D': '개금역 금강펜테리움 더스퀘어',
}


# ─────────────────────────── 팀 저장소 확보 ───────────────────────────
def run_git(cwd, *args):
    r = subprocess.run(['git', '-C', str(cwd)] + list(args), capture_output=True, text=True)
    if r.returncode != 0:
        raise RuntimeError('git %s 실패: %s' % (' '.join(args), r.stderr.strip()[:400]))
    return r.stdout


def ensure_sparse_clone(dest):
    dest = Path(dest)
    if (dest / '.git').exists():
        run_git(dest, 'fetch', '--depth', '1', 'origin', 'main')
        run_git(dest, 'checkout', '-f', 'FETCH_HEAD')
        return dest
    dest.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(['git', 'clone', '--filter=blob:none', '--no-checkout', '--depth', '1',
                    TEAM_URL, str(dest)], check=True, capture_output=True, text=True)
    run_git(dest, 'sparse-checkout', 'init', '--no-cone')
    # JSON·MD 만 받는다(PDF·PNG 경로는 git ls-tree 로 목록만 읽는다)
    run_git(dest, 'sparse-checkout', 'set', '/outputs/busan/**/*.json', '/outputs/busan/**/*.md')
    run_git(dest, 'checkout', 'main')
    return dest


def resolve_src(arg):
    if arg:
        p = Path(arg).resolve()
        if not p.exists():
            raise SystemExit('--src 경로가 없습니다: %s' % p)
        return p
    env = os.environ.get('PICKLE_TEAM_WS')
    if env and Path(env).exists():
        return Path(env).resolve()
    for cand in [REPO.parent / 'pickle-team-workspace', CACHE_REPO]:
        if cand.exists() and (cand / 'outputs' / 'busan').exists():
            if (cand / '.git').exists() and cand == CACHE_REPO:
                try:
                    ensure_sparse_clone(cand)
                except Exception as e:  # 네트워크 없으면 받아 둔 것 그대로 쓴다
                    print('[warn] 팀 저장소 갱신 실패 — 받아 둔 사본 사용:', e, file=sys.stderr)
            return cand
    print('[info] %s 를 %s 에 얕은(sparse) 클론합니다…' % (TEAM_REPO, CACHE_REPO))
    return ensure_sparse_clone(CACHE_REPO)


# ─────────────────────────── 좌표 ───────────────────────────
PAIR = re.compile(r'(3[45]\.\d{2,})\s*[·,]\s*(12[789]\.\d{2,})')


def coord_from_json(d):
    """조사 JSON 안에 적힌 좌표(가장 먼저 믿을 만한 것)."""
    pts = d.get('points') or []
    if isinstance(pts, list):
        for p in pts:
            if not isinstance(p, dict):
                continue
            ll = p.get('latlon')
            if isinstance(ll, list) and len(ll) == 2 and all(isinstance(x, (int, float)) for x in ll):
                return float(ll[0]), float(ll[1]), 'json.pt'
            m = re.search(r'([34]\d\.\d{3,})\s*,\s*(12[789]\.\d{3,})', str(p.get('kakao') or ''))
            if m:
                return float(m.group(1)), float(m.group(2)), 'json.pt'
    s = json.dumps(d, ensure_ascii=False)
    for key in ('중심', '위치', '단지'):
        for m in re.finditer(key + r'[^()]{0,12}[(\s]*(3[45]\.\d{2,})\s*[·,]\s*(12[789]\.\d{2,})', s):
            return float(m.group(1)), float(m.group(2)), 'json.' + key
    m = PAIR.search(s)
    if m:
        return float(m.group(1)), float(m.group(2)), 'json.any'
    return None


def in_busan(lat, lon):
    return 34.9 < lat < 35.4 and 128.7 < lon < 129.45


def nominatim(q):
    url = 'https://nominatim.openstreetmap.org/search?' + urllib.parse.urlencode(
        {'q': q, 'format': 'json', 'limit': 1, 'accept-language': 'ko', 'countrycodes': 'kr'})
    req = urllib.request.Request(url, headers={'User-Agent': GEOCODE_UA})
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            arr = json.load(r)
    except Exception as e:
        print('  [geocode 오류]', q, e, file=sys.stderr)
        return None
    if arr and arr[0].get('lat'):
        lat, lon = float(arr[0]['lat']), float(arr[0]['lon'])
        if in_busan(lat, lon):
            return lat, lon
    return None


def pick_station_master(master, name, line_key):
    cand = master.get(name)
    if not cand:
        # '부산원동'·'경성대·부경대' 처럼 이름이 살짝 다른 경우: 이름 끝이 같은 것
        for k in master:
            if len(name) >= 2 and (k.endswith(name) or name.endswith(k)):
                cand = master[k]
                break
    if not cand:
        return None
    if line_key == 'donghae':
        lr = [c for c in cand if len(c) > 2 and c[2] == 'light_rail']
        if lr:
            return lr[0][0], lr[0][1]
    sw = [c for c in cand if len(c) <= 2 or c[2] != 'light_rail']
    if sw:
        return sw[0][0], sw[0][1]
    return cand[0][0], cand[0][1]


def offset_around(lat, lon, code, radius_m=180.0):
    h = int(hashlib.md5(code.encode('utf-8')).hexdigest()[:6], 16)
    ang = math.radians(h % 360)
    r = radius_m + (h % 90)
    dlat = r * math.sin(ang) / 110540.0
    dlon = r * math.cos(ang) / (111320.0 * math.cos(math.radians(lat)))
    return lat + dlat, lon + dlon


def load_cache():
    if CACHE.exists():
        return json.loads(CACHE.read_text(encoding='utf-8'))
    return {'note': '부산 탭 좌표 캐시 — code → [lat, lon, 출처]', 'items': {}}


def save_cache(cache):
    cache['updated'] = datetime.date.today().isoformat()
    CACHE.write_text(json.dumps(cache, ensure_ascii=False, indent=1), encoding='utf-8')


# ─────────────────────────── 값 뽑기 ───────────────────────────
def kpi_value(val, unit):
    v = str(val if val is not None else '').strip()
    if v in ('', '—', '–', '-', 'None', '0', '0.0'):
        return ''
    u = str(unit or '').strip().replace('만원', '만')
    if v.endswith(u) and u:
        return v
    return v + u


def parse_kpis(d):
    r = s = h = ''
    rn = ''
    for row in d.get('kpi') or []:
        if not isinstance(row, (list, tuple)) or len(row) < 3:
            continue
        title = str(row[0])
        val, unit = row[1], row[2]
        if title.startswith('1층 월세') and '보류' not in title:
            r = kpi_value(val, unit)
        elif (title.startswith('1층 매매') or title.startswith('매매 (')) and '보류' not in title:
            s = kpi_value(val, unit)
        elif title.startswith('배후') or title == '단지 세대':
            h = kpi_value(val, unit)
        else:
            m = re.match(r'^(\d+층)\s*월세', title)
            if m and '보류' not in title and not rn:
                rn = m.group(1) + ' 월세 ' + kpi_value(val, unit)
    return r, s, h, rn


def parse_recommend(d):
    rec = d.get('recommend') or {}
    concl = d.get('conclusion') or {}
    verdict = str(rec.get('verdict') or '').strip()
    if '조건부' in verdict:
        kind = 'hold'
    elif '없음' in verdict or not verdict:
        kind = 'none'
    elif verdict.startswith('추천') or '매수 추천' in verdict:
        kind = 'buy'
    else:
        kind = 'none'
    rt = str(concl.get('recommend_note') or '').strip()
    if not rt:
        rt = str(rec.get('absent_note') or rec.get('note') or '').strip()
    if not rt:
        rt = '매매 추천: ' + (verdict or '없음')
    # 실질 수익률 — 후보(제외 빼고)의 괄호 안 %, 없으면 요약 문장에서
    pcts = []
    for c in rec.get('candidates') or []:
        v = str(c.get('verdict') or '')
        if v.startswith('제외'):
            continue
        for m in re.finditer(r'(\d+(?:\.\d+)?)\s*%', v):
            pcts.append(float(m.group(1)))
    rate = ''
    if pcts:
        lo, hi = min(pcts), max(pcts)
        rate = ('%.2f%%' % lo) if abs(hi - lo) < 0.005 else ('%.2f~%.2f%%' % (lo, hi))
    else:
        blob = ' '.join([rt, str(concl.get('recommend_body') or ''), str(rec.get('note') or ''),
                         str(rec.get('absent_note') or '')])
        m = re.search(r'실질\s*(?:수익률\s*)?(?:은\s*)?(\d+(?:\.\d+)?)(?:\s*[~–-]\s*(\d+(?:\.\d+)?))?\s*%', blob)
        if not m:
            # '① 4.31~5.06% (1층 5.5% 미달)' 처럼 '실질' 없이 앞머리에 수익률이 오는 요약
            m = re.search(r'(?:^|[①\s(])(\d+(?:\.\d+)?)(?:\s*[~–-]\s*(\d+(?:\.\d+)?))?\s*%', rt)
        if m:
            rate = (m.group(1) + '%') if not m.group(2) else (m.group(1) + '~' + m.group(2) + '%')
    return kind, rt, rate


def norm_line(st):
    raw = str(st.get('line') or '').strip()
    key = LINE_ALIASES.get(raw)
    if not key:
        for k, v in LINE_ALIASES.items():
            if k and k in raw:
                key = v
                break
    return key or 'l1'


def extract_gu(st, d):
    gu = str(st.get('gu') or '').strip()
    if gu in BUSAN_GUS:
        return gu
    for txt in (st.get('district'), st.get('address'), st.get('title'), st.get('note'), d.get('hero', {}).get('eyebrow') if isinstance(d.get('hero'), dict) else ''):
        m = GU_RE.search(str(txt or ''))
        if m:
            return m.group(1)
    return ''


DONG_RE = re.compile(r'([가-힣0-9]{2,}(?:동|읍|면))(?![가-힣0-9로길])(?:\s*[·,]\s*([가-힣0-9]{2,}(?:동|읍|면))(?![가-힣0-9로길]))?')


def extract_dong(st, d=None):
    for txt in (st.get('district'), st.get('address')):
        t = str(txt or '')
        # 구·군 이름 뒤쪽에서 먼저 찾는다
        m = GU_RE.search(t)
        seg = t[m.end():] if m else t
        mm = DONG_RE.search(seg)
        if mm:
            parts = [mm.group(1)] + ([mm.group(2)] if mm.group(2) else [])
            return '·'.join(dict.fromkeys(parts))
    t = str(st.get('address') or '')
    m2 = re.search(r'\(([^()]*?[동가읍면])[^()]*\)', t)
    if m2:
        mm = DONG_RE.search(m2.group(1))
        if mm:
            return mm.group(1)
    # 4호기 표처럼 district 가 구만 있는 경우 — 설명 글에서 가장 많이 나온 동 이름 하나
    hero = d.get('hero') if isinstance(d, dict) else None
    blob = ' '.join([str(st.get('note') or ''), str((hero or {}).get('paragraph') or '')])
    toks = DONG_RE.findall(blob)
    names = []
    for a, b in toks:
        for x in (a, b):
            if x:
                names.append(x)
    if names:
        return Counter(names).most_common(1)[0][0]
    return ''


def make_title(st, code, dirname):
    name = str(st.get('name') or '').strip()
    is_d = bool(re.search(r'-D\d*$', code)) or '단지내' in dirname
    if is_d:
        short = re.sub(r'\s*단지내\s*상가$', '', name).strip() or name
        title = name if '단지내' in name else short + ' 단지내상가'
        pl = short
    else:
        if ('역' in name) or ('상권' in name) or ('상가' in name):
            title = name
            pl = re.sub(r'\s*\([^()]*\)\s*$', '', name).strip() or name
        else:
            title = name + '역'
            pl = title
    return title, pl, is_d


def find_drive_links(text):
    ids = []
    for m in re.finditer(r'drive\.google\.com/(?:file/d/|open\?id=|uc\?id=)([A-Za-z0-9_-]{20,})', text):
        if m.group(1) not in ids:
            ids.append(m.group(1))
    return ids


def git_tree_assets(src):
    """outputs/busan 아래 PDF·MD·PNG 상대경로 목록 (blob 는 받지 않고 이름만)."""
    try:
        out = run_git(src, '-c', 'core.quotepath=false', 'ls-tree', '-r', '--name-only', 'HEAD', 'outputs/busan')
        return [x for x in out.splitlines() if x.strip()]
    except Exception:
        # git 이 아니면 파일시스템에서 (PDF 가 있다면)
        base = Path(src) / 'outputs' / 'busan'
        return [str(p.relative_to(src)).replace(os.sep, '/') for p in base.rglob('*') if p.is_file()]


# ─────────────────────────── 메인 ───────────────────────────
def main():
    ap = argparse.ArgumentParser(description='부산 outputs/busan → data/busan_items.js')
    ap.add_argument('--src', help='pickle-team-workspace 체크아웃 경로 (없으면 자동 클론/갱신)')
    ap.add_argument('--geocode', action='store_true', help='좌표를 못 찾은 항목을 OSM Nominatim 으로 검색')
    ap.add_argument('--no-cache-write', action='store_true', help='좌표 캐시를 저장하지 않음')
    args = ap.parse_args()

    src = resolve_src(args.src)
    busan = src / 'outputs' / 'busan'
    if not busan.exists():
        raise SystemExit('outputs/busan 이 없습니다: %s' % busan)
    try:
        sha = run_git(src, 'rev-parse', 'HEAD').strip()
    except Exception:
        sha = ''

    master = json.loads(STATION_MASTER.read_text(encoding='utf-8')) if STATION_MASTER.exists() else {}
    cache = load_cache()
    cache_items = cache.setdefault('items', {})
    cache_changed = False

    assets = git_tree_assets(src)
    assets_by_dir = {}
    for a in assets:
        assets_by_dir.setdefault(os.path.dirname(a), []).append(a)

    # 1) 조사 JSON 수집 (폴더 이름이 _ 로 시작하는 _data·_maps·_standard 등은 제외)
    json_files = []
    for root, dirs, files in os.walk(busan):
        dirs[:] = [x for x in dirs if not x.startswith('_')]
        for fn in files:
            if fn.endswith('.json'):
                json_files.append(Path(root) / fn)
    json_files.sort()

    raw = []
    for jf in json_files:
        try:
            d = json.loads(jf.read_text(encoding='utf-8'))
        except Exception as e:
            print('[warn] JSON 읽기 실패', jf, e, file=sys.stderr)
            continue
        if not isinstance(d, dict) or not isinstance(d.get('station'), dict):
            continue
        st = d['station']
        code = str(st.get('no') or '').strip()
        if not code:
            continue
        rel_dir = str(jf.parent.relative_to(src)).replace(os.sep, '/')
        raw.append({'file': jf, 'dir': rel_dir, 'dirname': jf.parent.name, 'd': d, 'st': st, 'code': code})

    def code_key(x):
        return [int(t) if t.isdigit() else t for t in re.split(r'(\d+)', x['code'])]

    raw.sort(key=code_key)

    for x in raw:
        st, d, code = x['st'], x['d'], x['code']
        x['line_key'] = norm_line(st)
        x['gu'] = extract_gu(st, d)
        x['dong'] = extract_dong(st, d)
        x['title'], x['pl'], x['is_d'] = make_title(st, code, x['dirname'])
        x['type'] = '단지내' if x['is_d'] else '역세권'

    # 2) 좌표 — 캐시 → JSON 좌표 → 역 마스터 → (단지) 지오코딩 → 기준역 주변 오프셋
    unresolved = []

    def resolve(code, x, stage):
        if code in cache_items and cache_items[code] and cache_items[code][0] is not None:
            return cache_items[code][0], cache_items[code][1], cache_items[code][2]
        cj = coord_from_json(x['d'])
        if cj and in_busan(cj[0], cj[1]):
            return cj
        if stage == 'station':
            sm = pick_station_master(master, str(x['st'].get('name') or ''), x['line_key'])
            if sm:
                return sm[0], sm[1], 'osm.station'
        return None

    # 2a) 역·일반상권 먼저 (단지의 기준역 좌표로도 쓰인다)
    station_coords = {}
    for x in raw:
        if x['is_d']:
            continue
        got = resolve(x['code'], x, 'station')
        if not got and args.geocode:
            name = str(x['st'].get('name') or '')
            for q in ([x['st'].get('address')] if x['st'].get('address') else []) + [name + '역 부산', name + ' 부산']:
                r = nominatim(str(q))
                time.sleep(1.1)
                if r:
                    got = (r[0], r[1], 'nominatim')
                    break
        if got:
            cache_items[x['code']] = [round(got[0], 6), round(got[1], 6), got[2]]
            x['lat'], x['lon'] = got[0], got[1]
            station_coords[(x['line_key'], str(x['st'].get('name') or ''))] = (got[0], got[1])
        else:
            unresolved.append((x['code'], x['title']))

    # 2b) 단지내(-D): 캐시 → JSON 좌표 → 지오코딩(주소·이름) → 기준역 주변
    for x in raw:
        if not x['is_d']:
            continue
        st, code = x['st'], x['code']
        got = resolve(code, x, 'block')
        if not got and args.geocode:
            addr = str(st.get('address') or '').strip()
            name = str(st.get('name') or '').strip()
            qs = []
            if addr and '일대' not in addr:
                qs.append(addr)
            if code in GEO_OVERRIDES:
                qs.append(GEO_OVERRIDES[code])
            qs += [name + ' ' + (x['gu'] or '부산'), name]
            for q in qs:
                r = nominatim(q)
                time.sleep(1.1)
                if r:
                    got = (r[0], r[1], 'nominatim')
                    break
        if got:
            cache_items[code] = [round(got[0], 6), round(got[1], 6), got[2]]
            x['lat'], x['lon'] = got[0], got[1]
        else:
            ref = st.get('ref_station') or {}
            rn = str(ref.get('name') or '') if isinstance(ref, dict) else str(ref or '')
            base = station_coords.get((x['line_key'], rn))
            if not base:
                # 같은 줄의 아무 역이나 가까운 이름으로
                for (lk, nm), c in station_coords.items():
                    if lk == x['line_key'] and rn and nm == rn:
                        base = c
                        break
            if base:
                lat, lon = offset_around(base[0], base[1], code)
                x['lat'], x['lon'] = round(lat, 6), round(lon, 6)
                x['approx'] = 1
                cache_items[code] = [x['lat'], x['lon'], 'ref.offset']
            else:
                unresolved.append((code, x['title']))

    # 2c) 기준역 좌표가 빠졌던 단지는 같은 노선 역 좌표로 보완
    for x in raw:
        if x.get('lat') is None and x['is_d']:
            ref = x['st'].get('ref_station') or {}
            rn = str(ref.get('name') or '') if isinstance(ref, dict) else str(ref or '')
            base = station_coords.get((x['line_key'], rn))
            if not base:
                cands = [(nm, c) for (lk, nm), c in station_coords.items() if lk == x['line_key']]
                if cands:
                    base = min(cands, key=lambda p: 0 if p[0] in rn or rn in p[0] else 1)[1]
            if base:
                lat, lon = offset_around(base[0], base[1], x['code'])
                x['lat'], x['lon'] = round(lat, 6), round(lon, 6)
                x['approx'] = 1
                cache_items[x['code']] = [x['lat'], x['lon'], 'ref.offset']

    # 3) 항목 만들기
    items = []
    type_order = {t: k for k, t in enumerate(TYPE_ORDER)}
    line_order = {k: n for n, (k, _, _, _) in enumerate(LINES)}
    raw.sort(key=lambda x: (line_order.get(x['line_key'], 99), type_order.get(x['type'], 9), code_key(x)))

    for n, x in enumerate(raw):
        st, d = x['st'], x['d']
        code = x['code']
        r, s, h, rn = parse_kpis(d)
        rec, rt, rate = parse_recommend(d)
        ln = LINE_BY_KEY.get(x['line_key'], {'name': x['line_key']})

        rel_dir = x['dir']
        files = assets_by_dir.get(rel_dir, [])
        pdfs = [a for a in files if a.endswith('.pdf')]
        mds = [a for a in files if a.endswith('.md')]
        url = BLOB + urllib.parse.quote(pdfs[0], safe='/') if pdfs else ''
        murl = BLOB + urllib.parse.quote(mds[0], safe='/') if mds else ''

        # Google Drive 링크 (지금은 없음 — 생기면 자동으로 실린다)
        drive_txt = json.dumps({k: d.get(k) for k in ('drive', 'drive_url', 'drive_pdf', 'drive_md', 'sources', 'links')}, ensure_ascii=False)
        if mds:
            mdp = Path(src) / mds[0]
            if mdp.exists():
                try:
                    drive_txt += '\n' + mdp.read_text(encoding='utf-8', errors='ignore')
                except Exception:
                    pass
        drive_ids = find_drive_links(drive_txt)
        durl = ('https://drive.google.com/file/d/%s/view' % drive_ids[0]) if drive_ids else ''

        rid = d.get('ridership') or {}
        daily = rid.get('daily') if isinstance(rid, dict) else None
        rd = ('%s명/일' % format(int(daily), ',')) if isinstance(daily, (int, float)) and daily else ''

        o = OrderedDict()
        o['i'] = n
        o['k'] = '부산-' + code
        o['t'] = x['type']
        o['ln'] = ln['name']
        o['lnk'] = x['line_key']
        o['no'] = code
        o['nm'] = code
        o['lab'] = x['title']
        o['sg'] = x['gu']
        o['dg'] = x['dong']
        o['r'] = r
        o['s'] = s
        o['h'] = h
        o['rec'] = rec
        o['rt'] = rt
        o['rate'] = rate
        if rn:
            o['rn'] = rn
        if rd:
            o['rd'] = rd
        o['url'] = url
        o['murl'] = murl
        if durl:
            o['durl'] = durl
        o['lat'] = x.get('lat')
        o['lon'] = x.get('lon')
        if x.get('approx') or (cache_items.get(code) and len(cache_items[code]) > 2 and cache_items[code][2] == 'ref.offset'):
            o['apx'] = 1
        o['pl'] = x['pl']
        items.append(o)

    # 4) meta
    line_cnt = Counter(it['lnk'] for it in items)
    gu_cnt = Counter(it['sg'] for it in items if it['sg'])
    ty_cnt = Counter(it['t'] for it in items)
    coords = [(it['lat'], it['lon']) for it in items if it.get('lat') is not None]
    center = None
    if coords:
        center = {'lat': round(sum(c[0] for c in coords) / len(coords), 4),
                  'lon': round(sum(c[1] for c in coords) / len(coords), 4)}
    meta = OrderedDict()
    meta['generated'] = datetime.date.today().isoformat()
    meta['total'] = len(items)
    meta['source_sha'] = sha[:10]
    meta['source'] = '부산 상가시세조사 %d건 (%s)' % (
        len(items), ' · '.join('%s %d' % (LINE_BY_KEY[k]['name'], line_cnt[k]) for k, _, _, _ in LINES if line_cnt[k]))
    meta['lines'] = [OrderedDict(key=k, src=srcname, name=name, color=color, n=line_cnt.get(k, 0))
                     for k, srcname, name, color in LINES]
    meta['gus'] = [{'name': g, 'n': gu_cnt[g]} for g in sorted(gu_cnt, key=lambda g: (-gu_cnt[g], g))]
    meta['types'] = [{'name': t, 'n': ty_cnt.get(t, 0)} for t in TYPE_ORDER]
    if center:
        meta['center'] = center

    # 5) 쓰기
    body = json.dumps({'meta': meta, 'items': items}, ensure_ascii=False, separators=(',', ':'))
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(
        '/* 자동 생성 — scripts/build_busan_items.py (원본 acesond/pickle-team-workspace outputs/busan @ %s) */\n' % sha[:10]
        + 'window.SURVEY_BUSAN=' + body + ';\n', encoding='utf-8')
    if not args.no_cache_write:
        save_cache(cache)

    # 6) 요약 출력
    print('wrote %s (%d KB)' % (OUT, OUT.stat().st_size // 1024))
    print('source sha:', sha[:10], '· units', len(json_files), '· pins', len(items))
    print('lines:', ', '.join('%s %d' % (LINE_BY_KEY[k]['name'], line_cnt.get(k, 0)) for k, _, _, _ in LINES))
    print('types:', ', '.join('%s %d' % (t, ty_cnt.get(t, 0)) for t in TYPE_ORDER))
    print('gu:', ', '.join('%s %d' % (g, gu_cnt[g]) for g in sorted(gu_cnt, key=lambda g: -gu_cnt[g])))
    no_pdf = [it['k'] for it in items if not it['url']]
    no_md = [it['k'] for it in items if not it['murl']]
    no_ll = [it['k'] for it in items if it.get('lat') is None]
    print('missing pdf: %d %s' % (len(no_pdf), no_pdf[:5]))
    print('missing md : %d %s' % (len(no_md), no_md[:5]))
    print('missing lat/lon: %d %s' % (len(no_ll), no_ll[:5]))
    print('approx coords (기준역 주변):', sum(1 for it in items if it.get('apx')))
    print('drive links:', sum(1 for it in items if it.get('durl')))
    print('rate filled:', sum(1 for it in items if it.get('rate')), '/', len(items),
          '· verdict hold:', sum(1 for it in items if it['rec'] == 'hold'))
    if unresolved:
        print('UNRESOLVED:', unresolved)
    # 무결성: 키 중복
    ks = [it['k'] for it in items]
    if len(ks) != len(set(ks)):
        print('[warn] 중복 키!', [k for k, c in Counter(ks).items() if c > 1], file=sys.stderr)


if __name__ == '__main__':
    main()
