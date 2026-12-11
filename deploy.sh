#!/bin/bash
# 대구 상가시세 지도 배포 — 저장소가 이미 만들어져 있어야 합니다.
#   gh repo view acesond/daegu-sangga-map  (없으면 사용자가 github.com/new 에서 생성)
set -e
cd "$(dirname "$0")"
REPO=acesond/daegu-sangga-map

if ! gh repo view "$REPO" >/dev/null 2>&1; then
  echo "저장소 $REPO 가 없습니다. github.com/new 에서 public 저장소를 먼저 만들어 주세요." >&2
  exit 1
fi

git remote remove origin 2>/dev/null || true
git remote add origin "https://github.com/$REPO.git"
git push -u origin main --force

# GitHub Pages (main 브랜치 루트)
if ! gh api "repos/$REPO/pages" >/dev/null 2>&1; then
  gh api -X POST "repos/$REPO/pages" \
    -f "source[branch]=main" -f "source[path]=/" >/dev/null
  echo "Pages 활성화 요청 완료"
else
  echo "Pages 이미 활성화됨"
fi

echo "빌드 대기…"
for i in $(seq 1 30); do
  code=$(curl -s -o /dev/null -w '%{http_code}' "https://acesond.github.io/daegu-sangga-map/")
  echo "  [$i] HTTP $code"
  [ "$code" = "200" ] && break
  sleep 10
done
echo "https://acesond.github.io/daegu-sangga-map/"
