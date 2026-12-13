# 90바이크 쇼룸 · 90 BIKE MOTORS

경남 양산시 평산남1길 10 · 010-7907-7707
수리 · 경정비 · 매입/판매 · 보험처리 · 출장수리

24시간 온라인 쇼룸 (정적 페이지, GitHub Pages).

- 매물·댓글·설정은 Supabase(`shop_bikes` / `shop_inquiries` / `shop_settings`)에 저장됩니다.
- 댓글은 작성 시 넣은 비밀번호 4자리로 직접 수정·삭제할 수 있습니다.
- 사장님 관리는 `사장님 관리` → 비밀번호(초기 9090, 영문·숫자 4~20자)로 들어갑니다.
- 사진 등록 시 `✨ 스튜디오 배경 자동 변환`을 켜면 브라우저에서 배경을 따서 어두운 스튜디오 배경으로 합성합니다
  ([@imgly/background-removal](https://www.npmjs.com/package/@imgly/background-removal), AGPL · 모델은 img.ly CDN에서 내려받음).
  변환에 실패하면 원본 사진을 그대로 유지합니다.
