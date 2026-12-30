# 대구·부산 상가시세 지도 (카카오맵)

대구 848 · 경산 5 — **853개 상권**(역세권 94 · 일반 463 · 단지내 296)과
부산 **완료분 169개 상권**(역세권 121 · 단지내 48 — 1호선 42 · 2호선 76 · 3호선 17 · 4호선 14 · 동해선 17 · 부산김해 3, 2026-12-27 생성 시점)의
1층 월세·매매·배후 세대·수익률·판정을 카카오맵 정식 타일 위에서 보는 웹앱입니다.

- 주소: <https://acesond.github.io/daegu-sangga-map/>
- 저장소: <https://github.com/acesond/daegu-sangga-map>
- 부산 탭 미리보기: `feat/busan-tab` 브랜치 (승인 전까지 `main`·`gh-pages` 라이브는 건드리지 않음)

## 1. 카카오 키 넣기 (한 곳)

```js
// config.js
window.APP_CONFIG = {
  KAKAO_JS_KEY: "",   // ← 여기에 JavaScript 키
  ...
};
```

세 가지 방법 중 아무거나:

| 방법 | 쓰는 곳 |
|---|---|
| `config.js`의 `KAKAO_JS_KEY` | 배포본 전체에 적용 (커밋 후 푸시) |
| 주소에 `?key=...` | 한 번만 테스트할 때 (이후 이 브라우저에 저장됨) |
| 화면 오른쪽 위 **🔑 키** 버튼 | 그 브라우저에만 저장 (localStorage) — `config.js`에 키가 있으면 방문자에게는 숨김 |

키 발급: <https://developers.kakao.com/console/app>

1. 애플리케이션 추가
2. **제품 설정 → 카카오맵** 사용 설정 ON
3. **플랫폼 → Web** 에 사이트 도메인 `https://acesond.github.io` 등록
   (로컬 테스트는 `http://localhost:8000` 도 함께 등록)
4. **앱 키 → JavaScript 키** 복사

> 키가 없으면 지도 대신 안내 카드가 뜨고, 검색으로 상세 카드는 그대로 볼 수 있습니다.

## 2. 기능

- **853개 핀** — 역세권(파랑) · 일반(주황) · 단지내(초록), 줌 단계별 클러스터/이름표 자동 조절
- **상단 지역 탭 `대구` / `부산`** — 탭을 누르면 그 지역 전체가 화면에 들어오게 중심·줌이 자동으로 이동하고 검색·필터·카드는 초기화됩니다.
  - **대구**(기본): 기존 853곳·구/시 칩·동 칩·유형(역세권·일반·단지내)·이동 연출·카드 그대로.
  - **부산**: 1단 **노선 칩**(1호선 · 2호선 · 3호선 · 4호선 · 동해선 · 부산김해, 노선 색 점) → 그 노선의 **구·군 칩** → 유형(**역세권·단지내**). 핀·클러스터 색은 노선 색이고 범례도 노선 색으로 바뀝니다.
    카드에는 1층 월세·1층 매매·수익률·배후 세대·판정에 더해 **승하차**와 1층 자료가 없을 때의 **3층 월세** 보조 줄이 붙고,
    📄 PDF·📝 MD는 `acesond/pickle-team-workspace` GitHub 링크로 열립니다(JSON·MD에 Google Drive 링크가 있으면 📁 버튼도 함께).
- **상단 바** — 대구 전체 · 중 · 동 · 서 · 남 · 북 · 수성 · 달서 · 달성 · 군위 · 경산시 / 검색 / 유형 필터 / 🛰 위성 전환
- **구 아래 동 필터** — 구를 고르면 그 구의 법정동 칩이 건수와 함께 줄로 붙습니다(건수 많은 순 → 가나다순).
  동 칩은 유형·검색어와 함께 AND로 걸려 지도 핀·건수가 같이 줄어듭니다. 다른 구로 넘어가거나 `대구 전체`로 돌아가면 동 선택은 풀립니다.
  `동 미지정`·`성내동 · 북성로`·`신천1·2동` 같은 복합·빈 표기도 자동으로 나눠 칩으로 만듭니다.
- **필터 접기/펼치기** — 상단 `▾ 필터` 버튼으로 검색·구·동·유형 줄을 통째로 접습니다. 접힌 동안에는
  `달서구 · 상인동 · 단지내 18곳`처럼 현재 조건과 건수를 요약한 줄이 남고, 그 줄을 누르면 다시 펼쳐집니다.
- **이동 연출** — 상권을 고르면 거리·권역에 따라
  🚶 도보(같은 도시 1.5km 미만) · 🚗 자동차(같은 도시 1.5km 이상) ·
  🚆 기차(대구↔경산) · ✈️ 비행기(다른 광역권) 이모지가 경로를 따라 이동한 뒤 카드가 열립니다.
- **상세 카드** — 1층 월세 · 1층 매매 · 수익률 · 배후 세대 · 판정 + 📄 PDF · 📝 MD · 🗺️ 카카오맵 길찾기
- 딥링크: `?item=범물역`, `?d=수성구`, `?g=범어동`, `?t=단지내`
  (환승역처럼 이름이 같은 항목은 노선을 붙임: `?item=반월당역 2호선`. 노선 없이 `?item=반월당역`이면 첫 노선)
- 부산 딥링크: `?region=busan`, `?region=busan&line=l2&gu=수영구`, `?region=busan&t=단지내`, `?region=busan&item=부산-206`

## 3. 핀 좌표 정확도

- 핀 끝(회전한 모서리)이 좌표점에 정확히 닿도록 마커 앵커를 보정했습니다(`.pinwrap` 아래 여백 = 핀 반지름 5px).
  이전에는 핀 끝이 좌표보다 3px 아래에 찍혀, 멀리서 볼수록(레벨 8≈32m/px) 실제 위치와 어긋나 보였습니다.
- 2026-12-13 정정 24건 + 동 표기 4건: 역세권 핀을 OSM 철도역 노드(`railway=station`) 중심 좌표와 전수 대조해
  150m 넘게 벌어진 22개 역 핀을 실제 역 위치로 옮겼고, 단지내 2곳은 OSM 단지 폴리곤 중심으로 맞췄습니다.
- **2026-12-14 전수 재점검(3차)**: 795개 핀 전부를 정본(`docs/stations/`) 주소·자체 좌표·중심 좌표 선언과
  카카오 지오코딩·지하철역 POI·Nominatim 역지오코딩으로 대조해 **좌표 50건, 구·동 표기 11건**을 정정했습니다.
  역세권 94곳은 노선 일치 역 POI와 거리 중앙 0m·최대 109m로 맞췄고, 13.7km(옥포읍→구지읍)·4.3km(옥포 단지내 2곳)
  처럼 읍·동 중심 기본값에 찍혀 있던 핀도 실제 상가 주소로 옮겼습니다. 연경지구 8곳은 `동구`→`북구 연경동`으로
  구 표기를 바로잡았습니다. 내역은 `data/COORD_FIX.md`·`data/coord_fixes.json`에 있습니다.

- **2026-12-14 묶음 단지 핀 보정(4차)**: 이름에 여러 단지를 묶은 단지내 항목 95곳을 정본 단지별 좌표로 다시 계산해
  **91곳을 구성 단지 산술 중심(40곳) 또는 대표 단지(51곳)로 이동**했습니다. 세 단지가 흩어져 중심점이 학교·공원·대로·무관 시설에
  떨어지면 첫 번째 단지 위로 보냅니다. 초·중·고 교장 위에 있던 핀 10곳(예: `동화태왕·동방·화성하이츠` → 영남중학교)을 바로잡았습니다.
  내역은 `data/COORD_FIX.md`·`data/coord_fixes.json`에 있습니다.

- **2026-12-19 T08 좌표·동 표기 정정(5차)**: `T08 남측·창리/유가사입구` 핀이 현풍읍 원교리(35.69278, 128.43992, 정본 조사지에서
  북측 2.39km)에 찍혀 있던 것을 실제 조사 구역인 유가읍 금리 구읍내 상가열 중심(테크노중앙대로1길 60-1, 35.67494, 128.45465)으로
  옮기고 동 표기도 `현풍읍`→`유가읍`으로 바로잡았습니다. 반경 500m 안에 금리 영업중 점포 21/27곳(1호기 행 기준 22/26행)이 들어옵니다.
  내역은 `data/COORD_FIX.md`·`data/coord_fixes.json`에 있습니다.

## 4. 파일

```
index.html          화면 골격 (상단 대구/부산 지역 탭 포함)
config.js           ★ 키·첫 화면·이동 기준 설정 (고치는 곳은 여기 하나)
assets/app.css      스타일
assets/app.js       지도·핀·클러스터·이동 연출·카드·검색·지역 탭
data/items.js       window.SURVEY = {meta, items[853]}        (대구, 빌드 산출물)
data/busan_items.js window.SURVEY_BUSAN = {meta, items[169]}  (부산, 빌드 산출물)
scripts/build_busan_items.py      outputs/busan → data/busan_items.js 빌드·동기화 스크립트
scripts/busan_coords_cache.json   부산 핀 좌표 캐시 (code → [lat, lon, 출처])
scripts/busan_station_master.json 부산 도시철도 역 좌표 (OSM Overpass, ODbL · © OpenStreetMap contributors)
dev/mock-kakao.js   개발용 모의 지도 (?mock=1, 실제 카카오 타일 아님)
```

`data/items.js`는 상가시세조사 작업공간의 `work/map/appdata.json`(기존 455건 + 신규분, 현재 853건)에 신규 완료분을 병합해 생성합니다.
`data/busan_items.js`는 `acesond/pickle-team-workspace` 의 `outputs/busan/` 아래 완료분 JSON·PDF·MD를 읽어 생성합니다.

## 5. 데이터 갱신

상가시세조사 작업공간에서 `build_data.py`로 `data/items.js`를 다시 만들고 이 저장소에 커밋합니다.

### 부산 탭 (`outputs/busan` → `data/busan_items.js`)

부산 135역(+단지내) 완료분이 팀 저장소에 새로 올라오면 **스크립트 하나만 다시 실행**합니다.

```bash
python3 scripts/build_busan_items.py                 # 팀 저장소 자동 클론/갱신(.cache/team-ws) → data/busan_items.js
python3 scripts/build_busan_items.py --src /path/to/pickle-team-workspace   # 이미 받아 둔 체크아웃 사용
python3 scripts/build_busan_items.py --geocode       # 좌표를 못 찾은 새 항목을 OSM Nominatim 으로 검색(초당 1회)
```

- 원본은 `outputs/busan/` 아래의 역·일반상가·단지내상가 조사 JSON(폴더 이름이 `_` 로 시작하는 `_data`·`_maps`·`_standard` 등은 제외)이고,
  같은 폴더의 `.pdf`·`.md` 는 `git ls-tree` 로 이름만 읽어 GitHub `blob/main` 링크로 붙입니다. (`--filter=blob:none` sparse 클론이라 PDF 본문은 받지 않습니다.)
- 카드 값: `kpi` 에서 1층 월세(계약 평당)·1층 매매(전용 평당)·배후 세대, `recommend.candidates[].verdict` 에서 실질 수익률 범위, `conclusion.recommend_note` 를 판정 요약으로 씁니다.
- 좌표: ① `scripts/busan_coords_cache.json` → ② 조사 JSON 안의 좌표(`points[].latlon`·`kakao`·`중심 35.xx·129.xx`) → ③ 역 좌표 마스터(`scripts/busan_station_master.json`) → ④ 단지내(-D)는 주소 지오코딩(`--geocode`) → ⑤ 안 되면 기준역 주변 오프셋(`ref.offset`, 카드에 `※ 근사 위치` 표시).
  2026-12-27 기준 169곳 중 12개 단지내 핀(`220-D 서면e-편한세상`·`234-D 화명롯데캐슬카이저` 등 부산 2호선 4배치)이 ⑤에 해당합니다.
- 노선·유형·구·군 건수는 스크립트가 `meta` 에 계산해 넣고, 스크립트 실행 끝에 누락된 PDF·MD·좌표와 건수 요약을 출력합니다.
  (2026-12-27 생성: 169건 · PDF·MD·좌표 누락 0건 · 수익률 169건 채움 · Google Drive 링크는 현재 0건 · 원본 SHA는 `data/busan_items.js` 의 `meta.source_sha`)

### 자동 동기화 (GitHub Actions — `.github/workflows/auto-sync-map.yml`)

`acesond/pickle-team-workspace` 에 새 보고서·수정이 올라오면 지도를 자동으로 다시 빌드해 반영합니다.

- **트리거**: 6시간마다(`cron: 0 0,6,12,18 * * *` UTC = KST 09:00·15:00·21:00·03:00) + Actions 화면의 `Run workflow`(`workflow_dispatch`: `geocode`·`allow_removal` 선택).
- **부산(자동 재빌드)**: `outputs/busan/**/*.json`(과 같은 폴더 `.md` 링크)을 sparse 체크아웃 → `build_busan_items.py` → `busan_sync_gate.py` → `verify_map_data.py` → 바뀐 경우에만 `data/busan_items.js`·`scripts/busan_coords_cache.json`·`index.html` 캐시버스터(`data/busan_items.js?v=YYYY-MM-DD`)를 커밋해 `main` 과 `gh-pages` 에 함께 푸시.
  - 날짜 꼬리(`meta.generated`·`meta.source_sha`·캐시 `updated`)만 다르면 커밋하지 않습니다.
  - **안전장치**: 핀 건수 감소 시 중단(의도한 제거면 `allow_removal` 로 실행, 그래도 20% 넘게 줄면 중단) · 키 중복·좌표 누락 시 중단 · 대구 `data/items.js`(853곳 이상)·`data/coord_fixes.json`(146건 이상)·`data/value_fixes.js`(86건 이상) 무결성 검사 · 허용 목록 밖 파일이 바뀌면 커밋하지 않음.
- **대구(알림만)**: 대구 `data/items.js` 는 자동 재빌드하지 않습니다(정정본 보호). `outputs/busan` 밖 대구 산출물 트리의 지문이 바뀌면 `.github/sync-state.json` 에 기록하고 `daegu-sync` 라벨 이슈로 알림만 남깁니다. 대구 반영은 기존처럼 상가시세조사 작업공간에서 `build_data.py` 로 재생성해 커밋합니다.
- **필요한 시크릿**: `TEAM_WS_TOKEN` — `pickle-team-workspace` 가 비공개라 공개 저장소의 기본 `GITHUB_TOKEN` 으로는 읽을 수 없습니다. fine-grained PAT(Repository access: `acesond/pickle-team-workspace` 만, Repository permissions: **Contents → Read-only**)를 만들어 저장소 Settings → Secrets and variables → Actions 에 `TEAM_WS_TOKEN` 으로 등록하세요. 없으면 워크플로가 "TEAM_WS_TOKEN 시크릿 없음" 오류로 멈춥니다.
- 기록: `.github/sync-state.json` (마지막 부산 동기화 팀 SHA·건수, 대구 outputs 지문·트리 SHA).

## 6. 배포

`main` 브랜치 내용을 그대로 GitHub Pages로 서빙합니다(Jekyll 없이 `.nojekyll`).
현재 Pages는 **`gh-pages` 브랜치 루트**를 바라보고 있습니다(Pickle의 GitHub 토큰에 Pages API 권한이 없어 main으로 지정하지 못했고, gh-pages 브랜치를 푸시하자 GitHub이 자동으로 활성화했습니다). 두 브랜치 내용은 같습니다.

수정할 때는 두 브랜치에 함께 올립니다.

```bash
git add -A && git commit -m "..." && git push origin main
git push origin main:gh-pages
```

자동 동기화 워크플로(`auto-sync-map.yml`)도 커밋 뒤 `main` 과 같은 내용으로 `gh-pages` 를 함께 갱신합니다.

> **부산 탭 미리보기는 `feat/busan-tab` 브랜치에만 있습니다.** 승인 전까지 위 `main`/`gh-pages` 푸시는 하지 않습니다.
> 미리보기 스크린샷은 `preview_shots/` 에 있습니다.

> GitHub 저장소 **Settings → Pages → Source**를 `main` / `(root)`로 바꾸면 gh-pages 브랜치는 지워도 됩니다.

## 7. 개발용 확인

`?mock=1` 로 열면 카카오 키 없이 모의 지도에서 핀·클러스터·이동 연출·카드를 모두 확인할 수 있습니다.
(모의 지도는 격자로 그린 미리보기이며 실제 카카오맵이 아닙니다.)

## 8. 2026-12-21 점검·수정

- **카드 숫자 정정 85건(55곳)** — 월성·월배지구 단지상가(D01~D51) 등에서 1층 월세·매매 칸에 매매가·건수·숫자 토막이 들어가 있던 것을
  MD 보고서와 대조해 고쳤습니다. 내역은 `data/VALUE_FIX.md`·`data/value_fixes.js`.
  **재빌드 안전장치**: app.js가 items.js를 읽은 뒤 value_fixes.js를 적용합니다(값이 틀린 옛값과 같을 때만 덮어씀). 빌드 스크립트 수정은 VALUE_FIX.md 끝 참고.
- **모바일 첫 화면** — 좌우 여백 때문에 폰에서 레벨 11(대구가 화면 가운데 손톱만 하게)로 잡히던 것을 레벨 10으로.
- **범례가 카카오 로고·축척을 가리던 것** — 범례를 로고 위로 올림(데스크톱·모바일 모두).
- **환승역 중복(명덕·반월당·청라언덕)** — 검색 결과·핀 이름표·카드 배지에 노선 표시, 공유 주소(`?item=`)가 노선별로 열리게.
- **표시 정리** — 이름표 앞 원문 번호(㉑~㊿, `51 `)와 보고서 메타(`(표준 17쪽 보고서 · v1.7.0)`) 제거, 중간에서 잘린 판정 문구는 끊긴 토막을 정리하고 `…` 표시,
  쉼표 없는 매매가(`1680만`)에 쉼표, 카드에 단위 안내(월세 계약평당 · 매매 전용평당).
- **정적 문구 802 → 853** — 제목·설명·카톡 공유 미리보기(og) 문구. 캐시 무효화를 위해 스크립트·스타일 주소에 `?v=2026-12-21`.
- 방문자에게 필요 없는 **🔑 키 버튼은 숨김**(config.js에 키가 있을 때).
- **보고서 링크** — OKD10의 MD 버튼이 OKD03 보고서로 연결돼 있던 것을 수정. R191-01의 PDF·MD는 드라이브 휴지통에 있어 열리지 않음(VALUE_FIX.md 참고).
- **보고서 공개(12-22)** — 드라이브 `상가시세조사/대구` 폴더를 링크가 있는 모든 사용자(뷰어)로 바꿔, 방문자도 로그인 없이 PDF·MD를 열 수 있음.
