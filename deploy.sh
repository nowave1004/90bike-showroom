#!/bin/sh
# 90바이크 쇼룸 웹 — GitHub Pages 배포
# 사용법: 저장소(nowave1004/90bike-showroom)가 만들어진 뒤
#   sh apps/90bike-showroom-web/deploy.sh
set -e
cd "$(dirname "$0")"
git remote remove origin 2>/dev/null || true
git remote add origin https://github.com/nowave1004/90bike-showroom.git
git push -u origin main
gh api -X POST repos/nowave1004/90bike-showroom/pages \
  -f "source[branch]=main" -f "source[path]=/" >/dev/null 2>&1 || \
gh api -X PUT repos/nowave1004/90bike-showroom/pages \
  -f "source[branch]=main" -f "source[path]=/" >/dev/null
echo "Pages: https://nowave1004.github.io/90bike-showroom/"
gh api repos/nowave1004/90bike-showroom/pages --jq '.status, .html_url'
