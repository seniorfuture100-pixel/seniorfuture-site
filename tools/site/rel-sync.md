# 연관상품 맞추기 (상세 '함께 보면 좋은 강의')

아임웹은 관리자 '연관상품'을 손님 페이지에 실어 주지 않아요. 그래서 관리자 화면에서 읽어 저장소 `site/rel.json` 에 적고,
상세 화면(`site/src/js/patch/15-productRelated.js`)이 그 파일을 GitHub 에서 바로 읽어요(5분 캐시 → **재배포 없이 반영**).
못 읽으면 코드 안 사본 `SFUI.relMap` 을 써요.

## 자동 (매일)
데스크톱 앱 예약 작업 `sf-related-sync` 가 하루 한 번 아래 순서를 돌려요. 바뀐 게 있을 때만 `site/rel.json` 하나를 커밋·푸시해요.

## 손으로
1. 관리자 크롬 탭(로그인 상태, `/admin/…` 아무 화면)에서 `tools/site/rel-sync.browser.js` 내용을 실행해요.
2. `window.__relDone` 이 true 가 될 때까지 기다려요(38개 기준 30분쯤). 결과는 `window.__relResult`.
   - `fail`: 못 읽은 상품 번호 → 그 상품은 **기존 값을 그대로 둬요**(지워 버리지 않게).
   - `unknown`: 공개 목록에 없는 이름(숨김·판매 종료 상품) → 화면에 안 나오니 무시.
3. `node tools/site/rel-write.js '<map JSON>' --json-only` → `site/rel.json` 만 커밋·푸시.
   코드 사본까지 맞추려면 `--json-only` 없이 실행하고 버전 올려 빌드·배포.

- 관리자 '서로 연결 등록'이면 두 상품 모두에 서로 나와요(읽은 그대로 적어요).
- 무료 라이브는 연관상품이 있을 때만 칸이 생기고, 교육은 없으면 같은 분류 강의로 채워요.
