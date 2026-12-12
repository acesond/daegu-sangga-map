# 대구 상가시세 지도 (카카오맵)

대구 496 · 경산 5 — **501개 상권**(역세권 94 · 일반 186 · 단지내 221)의
1층 월세·매매·배후 세대·수익률·판정을 카카오맵 정식 타일 위에서 보는 웹앱입니다.

- 주소: <https://acesond.github.io/daegu-sangga-map/>
- 저장소: <https://github.com/acesond/daegu-sangga-map>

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
| 화면 오른쪽 위 **🔑 키** 버튼 | 그 브라우저에만 저장 (localStorage) |

키 발급: <https://developers.kakao.com/console/app>

1. 애플리케이션 추가
2. **제품 설정 → 카카오맵** 사용 설정 ON
3. **플랫폼 → Web** 에 사이트 도메인 `https://acesond.github.io` 등록
   (로컬 테스트는 `http://localhost:8000` 도 함께 등록)
4. **앱 키 → JavaScript 키** 복사

> 키가 없으면 지도 대신 안내 카드가 뜨고, 검색으로 상세 카드는 그대로 볼 수 있습니다.

## 2. 기능

- **501개 핀** — 역세권(파랑) · 일반(주황) · 단지내(초록), 줌 단계별 클러스터/이름표 자동 조절
- **상단 바** — 대구 전체 · 중 · 동 · 서 · 남 · 북 · 수성 · 달서 · 달성 · 군위 · 경산시 / 검색 / 유형 필터 / 🛰 위성 전환
- **이동 연출** — 상권을 고르면 거리·권역에 따라
  🚶 도보(같은 도시 1.5km 미만) · 🚗 자동차(같은 도시 1.5km 이상) ·
  🚆 기차(대구↔경산) · ✈️ 비행기(다른 광역권) 이모지가 경로를 따라 이동한 뒤 카드가 열립니다.
- **상세 카드** — 1층 월세 · 1층 매매 · 수익률 · 배후 세대 · 판정 + 📄 PDF · 📝 MD · 🗺️ 카카오맵 길찾기
- 딥링크: `?item=범물역`, `?d=수성구`, `?t=단지내`

## 3. 파일

```
index.html          화면 골격
config.js           ★ 키·첫 화면·이동 기준 설정 (고치는 곳은 여기 하나)
assets/app.css      스타일
assets/app.js       지도·핀·클러스터·이동 연출·카드·검색
data/items.js       window.SURVEY = {meta, items[501]}  (빌드 산출물)
dev/mock-kakao.js   개발용 모의 지도 (?mock=1, 실제 카카오 타일 아님)
```

`data/items.js`는 상가시세조사 작업공간의 `work/map/appdata.json`(기존 455건)에 신규 완료분을 병합해 생성합니다.

## 4. 데이터 갱신

상가시세조사 작업공간에서 `build_data.py`로 `data/items.js`를 다시 만들고 이 저장소에 커밋합니다.

## 5. 배포

`main` 브랜치 내용을 그대로 GitHub Pages로 서빙합니다(Jekyll 없이 `.nojekyll`).
현재 Pages는 **`gh-pages` 브랜치 루트**를 바라보고 있습니다(Pickle의 GitHub 토큰에 Pages API 권한이 없어 main으로 지정하지 못했고, gh-pages 브랜치를 푸시하자 GitHub이 자동으로 활성화했습니다). 두 브랜치 내용은 같습니다.

수정할 때는 두 브랜치에 함께 올립니다.

```bash
git add -A && git commit -m "..." && git push origin main
git push origin main:gh-pages
```

> GitHub 저장소 **Settings → Pages → Source**를 `main` / `(root)`로 바꾸면 gh-pages 브랜치는 지워도 됩니다.

## 6. 개발용 확인

`?mock=1` 로 열면 카카오 키 없이 모의 지도에서 핀·클러스터·이동 연출·카드를 모두 확인할 수 있습니다.
(모의 지도는 격자로 그린 미리보기이며 실제 카카오맵이 아닙니다.)
