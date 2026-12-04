# 점검자 B 진행 기록 (2026-12-04, 끝남 18:20쯤)

대상: https://seniorfuture.kr (운영 cdn-v1.0.413 — 모든 화면에서 `seniorfuture-site@cdn-v1.0.413` 의 sf.min.css·sf.min.js 가 한 번씩만 실림)
방법: playwright 1.48.2 + 크롬(headless), 비회원, 읽기만. 화면마다 새 창(캐시 없음). 이동 사이 1.5초 이상. /admin 안 감. 폼 제출·결제·카카오 버튼 안 누름.

## 진행 (모두 끝)
- [완료] 사전 조사 (probe*.js → raw-probe*.json)
- [완료] 원본 HTML·robots·sitemap·숨은 링크 (extras.js, extras2.js → raw/extras*.json, raw/sitemap-live.xml)
- [완료] 30개 화면 × 4폭(360·390·1280·1440) = 120줄: T1 T2 T3 T4(보통) T5 T6 T9 (measure.js normal + retry → raw/measure-normal.json, 캡처 shots-all/<화면>-<폭>.jpg)
- [완료] Fast 3G(지연 562ms·1.44Mbps) 16줄: 390 = 홈·교육·라이브·인사이트·인사이트 상세·후기·파트너스·고객센터·로그인·상세 3종 / 1280 = 홈·교육·인사이트·상세 122 (raw/measure-slow.json, 프레임 frames-slow/)
- [완료] T7 뒤로·앞으로·새로 고침 390·1280 (raw/behave-t7-both.json)
- [완료] T8 동작 390·1280 (raw/behave-t8-both.json + 보충 raw/behave2.json, raw/probe-join.json, raw/probe-join2.json; 캡처 shots-all/bh-*, b2-*, pj*-*)
- [완료] T10 추천 코드: 아이폰·PC 11단계, 카카오톡·네이버 인앱 UA 4단계 (raw/behave-t10-both.json)
- [완료] 파트너스 원본 ↔ 운영 대조 → B-partners-diff.md
- [완료] 결과물: B-대장.csv(120줄, 빈칸 0) · B-요청표.csv(120줄) · B-문제.csv(25건: 막힘 0·중요 9·사소 16) · shots/(문제 캡처 15장)

## 다시 만들기
`node report.js`(대장·요청표, 수동 판정은 manual.json) · `node problems.js`(문제 표·shots/ 복사, 채움 값 problems-fill.json)

## 중간에 생긴 일 (꼭 읽기)
- 17:02~17:04 측정 두 개를 **동시에** 돌렸더니 아임웹이 문서 요청에 **429** 를 돌려줬어요(9줄 + 추천 코드 일부가 빈 화면). 그 뒤로는 한 줄로만 돌렸고, 못 잰 줄은 retry 로 모두 다시 재서 120줄 전부 200 이에요. 429 는 점검 도구가 만든 것(사이트 문제 아님). 참고: 한 IP 에서 짧은 시간에 많이 열면 꾸밈 코드도 추천 코드 저장도 돌지 않아요.
- behave.js 의 선택자가 틀려 홈 분류·서랍·검색·비회원 신청(모바일)을 처음엔 못 눌렀어요 → behave2.js 로 다시 쟀어요. raw/behave-t8-both.json 의 `ACT_ERR ... Timeout` 줄은 도구 탓이니 무시.
- frames/ 폴더(20장)는 중단한 실행의 찌꺼기, raw-probe*.json 은 사전 조사용이에요.

## 못 잰 것 (검증 필요)
- 로그인 필요: 마이페이지·주문서·주문 상세·강의실, 주문서 '추천인 코드' 자동 입력, 회원의 링크 복사·카카오 보내기 실제 동작, 찜 저장, 라이브 신청 완료
- 카카오·네이버·구글 가입/로그인 버튼, 카카오톡 공유·1:1 문의(누르지 않음)
- 네이버·구글 사이트 인증(메타는 없음 — DNS 방식인지 밖에서 확인 불가)
- 폭 360·1440 의 T7·T8·T10, 대표 화면 밖의 T7·T8·T10 (대장에 '검증 필요'로 적음)
- Fast 3G 는 16줄만(한 번씩). 원본 깜빡임 프레임은 0.2초 간격 변화 캡처라 0.2초보다 짧은 깜빡임은 수치(첫 그림 − 꾸밈 시각)로만 봤어요
- 파트너스 FAQ 펼치기·문의 폼, 검색 버튼 숨김이 의도인지, 이메일 가입 막힘이 의도인지

## 2단계 서로 검증 (12/4)
- 규칙: 읽기만, 6초 간격, 한 줄로. 429 는 0번.
- A-문제 23건 재현 → `B-검증.csv` (재현 안 됨 A-22, 조건부 A-23·A-10 모바일, 나머지 재현됨). 캡처 `shots-v2/`, 자료 `raw/v2-browser.json`, 글자 `raw/v2-text/`.
- A-대장 '완료' 226칸 중 45칸(5칸마다 1칸) → `B-검증-표본.csv`.
- 게시물 SEO 표본 52편 다시 받기 → `seo-표본-재확인.csv` (다름 0). 빠진 것 채움 → `seo-4-posts-보충.csv` (전문가 2 + 기업협업 39 + 언론보도 37 = 78줄).
- 429 였던 링크 49개 → `링크-재확인.csv` (깨짐 12: 없는 주소 → 홈).
- 원인 확인 → `B-수정안.md`.
- 도구: v2-lib.js, v2-http.js, v2-browser.js, v2-report.js, v2-write.js, v2-homelinks.js
- 못 한 것: 대장 표본 중 여백·정렬 4칸은 캡처만 찍고 눈으로 못 봄, 보충 표의 본문 그림 깨짐(imgBad)은 안 잼, 적립금 로그인 창 문구.
