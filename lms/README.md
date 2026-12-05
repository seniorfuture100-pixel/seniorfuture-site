# 시니어퓨처 자체 강의실 (LMS)

런런(Learn Run)을 대신할 강의실이에요. 설계는 `docs/자체LMS/00-개발-설계서-1205.md`, 진행 상태는 `docs/자체LMS/02-진행-상태-1205.md`.

| 폴더 | 내용 |
|---|---|
| `web/` | 손님 강의실 화면 `sf-lms.js`·`sf-lms.css` (옛 브라우저용 ES5). `/learn-run` 에서만 불러와요 |
| `admin/` | 관리자 화면 `index.html` (강좌·레슨·수강생·댓글·주문 연동 기록) |
| `server/` | 서버 본체 `app.mjs` (Node·Supabase Edge 공용), DB 표 `schema.sql`, 아임웹 연결 `imweb.mjs`, DB 연결 `supabase-store.mjs` |
| `dev/` | 시험용 서버·자료·점검 |

## 내 컴퓨터에서 돌려 보기
```
node lms/dev/dev-server.mjs
```
- 강의실: http://localhost:4610/ (로그인 안 한 손님 화면은 `/guest`)
- 관리자: http://localhost:4610/admin/?api=/api — 암호 `dev-admin` (시험용)

## 점검
```
node lms/dev/test-api.mjs            # 서버: 로그인·잠김·진도·주문 등록/취소·관리자
node lms/dev/test-ui.mjs <캡처폴더>   # 화면: PC·휴대폰 (시험 서버를 켠 상태에서)
```

## 운영에 올릴 때 (아직 안 했어요 — 사장님 계정·승인이 필요해요)
1. Supabase 프로젝트(서울) 만들기 → SQL 편집기에 `server/schema.sql` 실행.
2. `server/` 의 `app.mjs`·`imweb.mjs`·`supabase-store.mjs`·`supabase-function.ts`(→ `index.ts`)를 Edge Function `lms` 로 배포.
3. 환경 변수(서버에만): `SESSION_SECRET`, `ADMIN_TOKEN`, `CRON_SECRET`, `ALLOW_ORIGINS=https://seniorfuture.kr,관리자 화면 주소`, `IMWEB_ACCESS_TOKEN`.
4. 아임웹 개발자센터 앱 등록 → 웹훅 주소를 `…/lms/webhooks/imweb` 으로, `imweb.mjs` 를 실제 응답에 맞춰 확인.
5. 5분마다 `POST …/lms/cron/sync` (Authorization: Bearer CRON_SECRET) 호출 예약.
6. `/learn-run` 에서 `window.SF_LMS = { api: '서버 주소' }` 와 `web/sf-lms.js`·`sf-lms.css` 를 불러오기(Header Code 변경 = 사장님 승인 뒤).

비밀값(토큰·암호)은 이 저장소에 넣지 않아요. `dev/seed.mjs` 의 값은 시험용이에요.
