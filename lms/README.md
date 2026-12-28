# 시니어퓨처 자체 강의실 (LMS)

런런(Learn Run)을 대신할 강의실이에요. 설계는 `docs/자체LMS/00-개발-설계서-1205.md`, 진행 상태는 `docs/자체LMS/02-진행-상태-1205.md`.

| 폴더 | 내용 |
|---|---|
| `web/` | 손님 강의실 화면 `sf-lms.js`·`sf-lms.css` (옛 브라우저용 ES5). `/learn-run` 과 상품 화면(수강 중이면 [수강하기] 버튼)에서 불러와요 |
| `admin/` | 관리자 화면 `index.html` — 왼쪽 메뉴 4묶음(런런과 같은 이름): 대시보드 / 콘텐츠 관리(강좌 관리·강좌 노출 관리·과제 관리·자료 관리·영상 라이브러리) / 회원(수강생 관리·그룹 관리·강사·조교 관리) / 소통(Q&A 관리·댓글 관리) / 설정(환경설정·수료증 템플릿·주문 연동 기록) |
| `server/` | 서버 본체 `app.mjs` (Node·Supabase Edge 공용), DB 표 `schema.sql`, 아임웹 연결 `imweb.mjs`, DB 연결 `supabase-store.mjs` |
| `crm/` | 고객 관리 화면(보기·묶기만, 발송 없음). 관리자 암호로 들어와요. `rules.mjs` 묶는 조건은 서버 `server/crm.mjs` 와 같이 써요. 시험 `dev/test-crm.mjs`·`dev/test-crm-ui.mjs` |
| `dev/` | 시험용 서버·자료·점검 |

## 내 컴퓨터에서 돌려 보기
```
node lms/dev/dev-server.mjs
```
- 강의실: http://localhost:4610/ (로그인 안 한 손님 화면은 `/guest`, 상품 화면 흉내는 `/shop_view/?idx=103`). 포트가 겹치면 `PORT=4611` 처럼 바꿔 켜고 화면 점검은 `LMS_URL=http://localhost:4611`
- 관리자: http://localhost:4610/admin/?api=/api — 암호 `dev-admin` (시험용)

## 점검
```
node lms/dev/test-api.mjs            # 서버: 로그인·잠김·진도·주문 등록/취소·관리자
# 서버만 보는 시험(시험 서버를 안 켜도 돼요): test-more · test-opts · test-tasks · test-fix1226 · test-cohort · test-lifecycle · test-g1
# 화면 시험(시험 서버를 켠 상태에서. 자료를 바꾸므로 시험마다 서버를 새로 켜요. PW_PATH = playwright 폴더):
node lms/dev/test-ui.mjs <캡처폴더>   # 이어서 test-admin1226 · test-web1226 · test-g1-ui · test-menus · check-design
```

## 운영에 올릴 때 (사장님 로그인·승인이 필요해요)
1. **Supabase**: 프로젝트(서울) 만들기 → SQL 편집기에 `server/schema.sql` 전체 실행(새 DB·쓰던 DB 모두 이 파일 하나, 여러 번 실행해도 돼요). **SQL 먼저, 서버 코드는 그다음**이에요.
2. `server/` 의 `app.mjs`·`imweb.mjs`·`supabase-store.mjs`·`member-proof.mjs`·`vimeo.mjs`·`crm.mjs`·`supabase-entry.mjs` 를 Edge Function `lms` 로 배포(배포 파일은 이 저장소 커밋을 가리키는 import 한 줄 — `supabase-entry.mjs` 머리말 참고. jsDelivr 는 저장소가 50MB 를 넘어 새 커밋을 거절해서 raw.githubusercontent.com 주소를 써요)(JWT 확인 끔 — 인증은 우리 세션 토큰·관리자 암호가 해요).
3. 환경 변수(서버에만): `SESSION_SECRET`, `ADMIN_TOKEN`, `CRON_SECRET`, `ALLOW_ORIGINS=https://seniorfuture.kr,관리자 화면 주소`,
   `IMWEB_CLIENT_ID`, `IMWEB_CLIENT_SECRET`, `IMWEB_REDIRECT_URI=…/lms/oauth/imweb/callback`, `IMWEB_SITE_CODE`.
   넣어야만 켜지는 값: `LMS_AUTH_MODE`(본인 확인. `imweb-email` = 가입 이메일로 받은 번호, `supabase` = 관리자가 이어 준 계정. 비우면 지금처럼 회원 코드만 확인), `IMWEB_COHORT_FIELD`(주문에서 옵션 값을 읽을 칸, 예 `productInfo.optionDetailCode` — 실제 주문으로 확인한 뒤), `WEBHOOK_SECRET`(웹훅 주소 뒤 `?key=`), `VIMEO_TOKEN`. 시험 전용이라 운영에 넣으면 안 되는 값: `DEV_LOGIN`, `SKIP_WATCH_CHECK`.
4. **아임웹 개발자센터**(developers.imweb.me): 앱 만들기 → 권한 `site-info:read member-info:read order:read` → Redirect URI 에 3의 주소 → 시니어퓨처 사이트를 테스트 사이트로 연동.
   관리자 화면 [주문 연동 기록] → [아임웹 연결] → 동의하면 토큰이 DB(`settings`)에 저장되고 그 뒤로는 자동 갱신돼요.
5. 5분마다 정기 점검(주문 맞추기·기간 만료·토큰 갱신). Supabase SQL 편집기에서 (pg_cron·pg_net 확장 켠 뒤):
   `select cron.schedule('lms-sync','30 seconds', $$select net.http_post(url:='…/lms/cron/sync', headers:='{"authorization":"Bearer <CRON_SECRET>","content-type":"application/json"}'::jsonb, body:='{"quick":true}'::jsonb, timeout_milliseconds:=60000)$$);`
6. 사이트 연결: Header Code 의 `SF_SITE` 에 `lms: { api: '…/lms', ref: '태그' }` 추가(= 운영 반영, 사장님 승인 뒤). 빼면 바로 원래대로 돌아가요.
   `/learn-run` 화면의 코드 위젯은 `<div id="sf-lms-app"></div>` 만 남기면 돼요(런런 스크립트는 지워도 돼요).

## 런런과 같은 운영 기능 (12/5 추가)
- **운영진 권한**(설정 탭): 가입한 회원에게 관리자(모든 강좌)·강사·조교(맡은 강좌) 권한을 주면 결제 없이, 비공개·예약 전 강좌도 열어 보고 강의 화면에서 Q&A 에 답해요.
- **상품 동기화**: 강좌 정보의 [상품 동기화]가 아임웹 상품 목록을 불러와 상품 번호 칸에서 고를 수 있어요. 개발자센터 앱 권한에 `product:read` 추가 + 서버 환경 변수 `IMWEB_SCOPE=site-info:write member-info:read order:read product:read` + [다시 연결]이 필요해요(⚠ 실제 응답 미확인).
- **레슨 순서**: 줄을 끌어다 놓으면 저장돼요. **노출 섹션**: 강좌에 섹션 이름을 적으면 손님 목록이 섹션별로 묶여요.
- **정원·승인제**: 정원이 찼거나 승인제 강좌는 결제해도 '승인 대기'(enrollments.status = pending) → 수강생 관리에서 [승인]. 수강 기간은 승인한 날부터.
- **그룹별 공개**: 강좌에 회원 그룹 이름·코드를 적으면 그 그룹 회원(로그인 때 아임웹에서 받아 둠)과 이미 수강 중인 사람에게만 보여요(아임웹이 주는 값은 그룹 코드 목록이라 그룹 코드를 적어요 — 12/5 실제 서버 확인).
- **자료 열람 현황**, **과제 종류(글·링크·사진/파일 주소)·마감·지각 표시**, **수료증 틀**(제목·본문·발급 기관).
- shortcut: 사진·파일 과제는 파일을 직접 받지 않고 올린 주소를 받아요. 직접 올리기는 Supabase Storage 가 필요해요.

## 주문이 수강으로 이어지는 길 [아임웹 공식 문서 12/5 확인]
- 한 사이트만 쓰는 앱은 아임웹 승인 대상이 아니라 **테스트 연동**으로 써요. 테스트 연동은 API 는 되지만 **웹훅이 오지 않아요.**
- 그래서 ① 손님이 강의실에 들어올 때 그 회원의 주문을 바로 맞추고 ② 정기 점검이 새 주문·취소·반품(취소는 접수 2주 안)을 바로, 5분마다 최근 90일 주문 전체를 다시 맞춰요. 목록을 일부만 받으면 받은 만큼만 맞추고, 목록에 없다는 까닭으로 수강을 끊지 않아요. 전체 점검이 10분 넘게 성공하지 못하면 대시보드 값 `syncLate` 가 참이에요.
- 웹훅 받는 주소(`/webhooks/imweb`)에 주문 생성·입금 완료·취소 완료·반품 완료 4개를 등록했고 시험 전송은 도착해요(12/5). 실제 이벤트는 앱 승인 뒤부터 와요.
- 비회원 주문은 회원 코드가 없어 자동 등록이 안 돼요 → 보류 목록(`/admin/unset-orders`, why = guest)에서 회원을 골라 이어요. 손으로 등록할 때도 주문 번호를 적으면 그 주문이 환불될 때 함께 빠져요(번호가 없으면 안 빠져요).
- 관리자가 중지한 회원은 다른 결제가 있어도 저절로 다시 열리지 않고 보류돼요(why = stopped).

## 12/6 추가 (런런과 같게)
- **그룹 = 자동 수강**: 강좌에 연결한 회원 그룹의 회원은 들어올 때(`/auth/session`) 자동 등록(enrollments.source = group), 그룹에서 빠지면 그 줄만 해제.
- **수강 신청형**: 강좌 `apply_open` → 손님 [수강 신청] → pending(source = apply) → 관리자 승인. 상품·그룹이 연결된 강좌는 제외.
- **기수**: courses.cohort(지금 기수)가 새 수강 등록의 enrollments.cohort 로 붙어요.
- **비로그인 손님**: 토큰 없이 GET 하면 공개 강좌(그룹 전용 제외)의 무료 강의(`free_count`·`preview`)만 볼 수 있고, 나머지는 모두 401.
- **자료 파일**: 과제 파일과 같은 비공개 버킷의 `materials/강좌ID/` 아래(PDF·사진 10MB). 수강생에게는 누를 때 10분짜리 주소만.
- **환경설정**: 테마(대표 색·너비·커스텀 CSS)·상품 페이지 수강하기 버튼 → `/student/config`, `/student/product/상품번호`. **수료증 템플릿** 그림은 settings 의 `cert_img` 줄에 따로.
- 실제 서버에 올릴 때: `schema.sql` 전체 실행 → Edge Function 의 커밋 주소 바꿔 다시 배포.

## 12/26 합치기 (코덱스 작업 + 남은 결함)
- **강의 아래 탭**(과제·댓글·Q&A), 댓글·질문 사진 3장(장당 10MB)·고치기·지우기. 질문은 쓴 사람과 운영진만 봐요.
- **기수 기간·옵션 연결**(강좌 편집 › 기수): 개강 전에는 잠겨 있고 '개강 예정'으로 보여요. 옵션 값을 적으면 그 값의 주문만 그 기수로 등록하고, 안 맞으면 보류해 주문 연동 기록에 남겨요. 보류된 결제(기수를 모름·끝난 기수·다른 기수 수강 중)는 대시보드 알림과 그 강좌의 기수 화면에 까닭과 함께 나와요.
- **설문형 과제**(점수 없음, 다시 낼 수 있음), **링크 3개** 제출.
- **수강이 닫힌 까닭**(환불·거절·제외·그룹 해제)이 수강생에게 보여요. 관리자 메모는 관리자만 봐요.
- **손으로 맞추기** `POST /admin/sync`: `{member_code}` 한 회원 / `{groups:true}` 회원 그룹(강의실에 들어온 적 있는 회원만) / 빈 값 최근 90일 주문.
- **진도 초기화** `POST /admin/enrollments/:id/reset-progress`(시험·과제·수료증은 그대로), **지운 글** `GET /admin/comments?deleted=1`.
- 진도율·수료는 **영상이 있는 강의만** 세요. 과제가 수료 조건이면 **채점에서 합격한 것만** 세요(설문은 내기만 하면 돼요).
- **예약 공개** 강좌를 미리 산 사람에게는 상품 화면·내 학습에 '개강 예정'으로 보이고, 수강 기간은 공개되는 날부터 세요. 공개 시각을 바꾸면 기간도 따라가요.

## 12/27 영상(Vimeo) 연결
- 영상은 Vimeo 에서 올려도 되고(라이브러리에 그대로 나와요) 우리 관리 화면에서 올려도 돼요. 어느 쪽이 되는지는 **Vimeo 요금제**가 정하고, 코드는 그대로예요.
- 무료: Vimeo 에서 올린 영상을 [영상 선택]에서 골라 써요. 강의용 저장 용량 3GB. 우리 화면에서 올리기는 Vimeo 의 허가가 따로 필요해요.
- 유료로 바꾸면: 우리 화면에서 바로 올리기, '우리 사이트에서만 재생' 잠금이 저절로 켜져요. 환경설정 › 영상(Vimeo) 연결의 [우리 사이트에서만 재생되게 하기]를 한 번 눌러 이미 쓰던 강의 영상을 잠가요(강의에 안 쓰는 공개 영상은 안 건드려요).
- 강의에 영상을 붙이면 길이와 썸네일은 서버가 Vimeo 에서 읽어 채워요.

비밀값(토큰·암호)은 이 저장소에 넣지 않아요. `dev/seed.mjs` 의 값은 시험용이에요.