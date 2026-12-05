# 시니어퓨처 자체 강의실 (LMS)

런런(Learn Run)을 대신할 강의실이에요. 설계는 `docs/자체LMS/00-개발-설계서-1205.md`, 진행 상태는 `docs/자체LMS/02-진행-상태-1205.md`.

| 폴더 | 내용 |
|---|---|
| `web/` | 손님 강의실 화면 `sf-lms.js`·`sf-lms.css` (옛 브라우저용 ES5). `/learn-run` 에서만 불러와요 |
| `admin/` | 관리자 화면 `index.html` (대시보드·강좌·레슨·강의 자료·수강생·댓글·과제·주문 연동 기록, 동시 재생 제한 켜고 끄기) |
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

## 운영에 올릴 때 (사장님 로그인·승인이 필요해요)
1. **Supabase**: 프로젝트(서울) 만들기 → SQL 편집기에 `server/schema.sql` 실행.
2. `server/` 의 `app.mjs`·`imweb.mjs`·`supabase-store.mjs`·`supabase-entry.mjs` 를 Edge Function `lms` 로 배포(배포 파일은 이 저장소 커밋을 가리키는 import 한 줄 — `supabase-entry.mjs` 머리말 참고. jsDelivr 는 저장소가 50MB 를 넘어 새 커밋을 거절해서 raw.githubusercontent.com 주소를 써요)(JWT 확인 끔 — 인증은 우리 세션 토큰·관리자 암호가 해요).
3. 환경 변수(서버에만): `SESSION_SECRET`, `ADMIN_TOKEN`, `CRON_SECRET`, `ALLOW_ORIGINS=https://seniorfuture.kr,관리자 화면 주소`,
   `IMWEB_CLIENT_ID`, `IMWEB_CLIENT_SECRET`, `IMWEB_REDIRECT_URI=…/lms/oauth/imweb/callback`, `IMWEB_SITE_CODE`.
4. **아임웹 개발자센터**(developers.imweb.me): 앱 만들기 → 권한 `site-info:read member-info:read order:read` → Redirect URI 에 3의 주소 → 시니어퓨처 사이트를 테스트 사이트로 연동.
   관리자 화면 [주문 연동 기록] → [아임웹 연결] → 동의하면 토큰이 DB(`settings`)에 저장되고 그 뒤로는 자동 갱신돼요.
5. 5분마다 정기 점검(주문 맞추기·기간 만료·토큰 갱신). Supabase SQL 편집기에서 (pg_cron·pg_net 확장 켠 뒤):
   `select cron.schedule('lms-sync','*/5 * * * *', $$select net.http_post(url:='…/lms/cron/sync', headers:='{"authorization":"Bearer <CRON_SECRET>","content-type":"application/json"}'::jsonb, body:='{}'::jsonb)$$);`
6. 사이트 연결: Header Code 의 `SF_SITE` 에 `lms: { api: '…/lms', ref: '태그' }` 추가(= 운영 반영, 사장님 승인 뒤). 빼면 바로 원래대로 돌아가요.
   `/learn-run` 화면의 코드 위젯은 `<div id="sf-lms-app"></div>` 만 남기면 돼요(런런 스크립트는 지워도 돼요).

## 주문이 수강으로 이어지는 길 [아임웹 공식 문서 12/5 확인]
- 한 사이트만 쓰는 앱은 아임웹 승인 대상이 아니라 **테스트 연동**으로 써요. 테스트 연동은 API 는 되지만 **웹훅이 오지 않아요.**
- 그래서 ① 손님이 강의실에 들어올 때 그 회원의 주문을 바로 맞추고 ② 5분마다 최근 90일 주문을 다시 맞춰요(환불·취소 반영).
- 웹훅 받는 주소(`/webhooks/imweb`)에 주문 생성·입금 완료·취소 완료·반품 완료 4개를 등록했고 시험 전송은 도착해요(12/5). 실제 이벤트는 앱 승인 뒤부터 와요.
- 비회원 주문은 회원 코드가 없어 자동 등록이 안 돼요 → 관리자 화면에서 손으로 등록.

비밀값(토큰·암호)은 이 저장소에 넣지 않아요. `dev/seed.mjs` 의 값은 시험용이에요.