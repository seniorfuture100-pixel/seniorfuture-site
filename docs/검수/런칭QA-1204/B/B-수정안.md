# B-수정안 (원인 확인만 — 코드는 고치지 않았어요)

측정: 2026-12-04, 운영 화면(cdn-v1.0.413), 로그아웃 상태. 근거 자료는 `raw/v2-browser.json`(키 `A10-review-*`, `A04-site_join-*`), 1차 `raw/measure-normal.json`.

## ① /review 화면 밀림 (CLS PC 1280 0.4456 · 1440 0.5044, 3번 재도 같은 값)

**무엇이 밀리나**
- 밀리는 요소: `FOOTER#doz_footer_wrap`(y 466 → 화면 밖), `DIV.sf-board-progress`(y 334 → 화면 밖). 밀림은 한 번, 첫 그림(FCP 3160ms) 뒤 약 0.25초(3404ms).
- 프레임 기록:
  - 3129ms: 후기 카드 12장이 문서에는 있지만 **전부 높이 0(숨김)**, 목록(`.list-style`) 높이 0 → 푸터가 y 466 에 붙어 그려짐
  - 3402ms: 카드가 보이게 바뀜 → 목록 높이 1500 → 푸터가 1965 로 내려감 **(이때가 밀림)**
  - 그 뒤 다음 쪽 이어 붙이기(25 → 37 → 49장)는 푸터가 이미 화면 밖이라 점수에 안 잡힘
- 즉 원인은 '이어 불러오기'가 아니라 **첫 쪽 카드가 숨겨진 채 첫 그림이 그려지는 0.25초**예요. 모바일 390 은 목록이 첫 화면 아래라 0.009.
- 카드를 처음에 숨기는 쪽이 아임웹 기본 동작인지 우리 코드인지는 코드 읽기만으로 확정하지 못했어요(우리 CSS 에는 후기 카드를 처음부터 숨기는 규칙이 없음 → 아임웹 쪽으로 추정).

**가장 작은 수정안 (CSS 1줄)**
- 파일: `site/src/css/patch/35-sf-board-페이지-머리-오른쪽-버튼-figma.css` 15번 줄 규칙
  `html:has(.sf-page--review) [data-widget-type="board"] .list-style.type_grid { … }` 안에 `min-height:100vh;` 추가.
- 효과: 카드가 숨겨진 동안에도 목록 자리가 화면 높이만큼 잡혀 푸터·상태 줄이 처음부터 화면 밖에 그려짐 → 보이는 밀림 0.
- 확인할 것(검증 필요): ① 첫 그림 시점에 `.sf-page--review` 가 이미 있는지(3129ms 에 `sf-has-page-head` 는 있었음). 없으면 같은 줄을 `body` 의 메뉴 클래스 기준으로 바꿔야 해요. ② 후기가 1~2장뿐일 때 아래 빈 공간이 생김(지금 49장이라 영향 없음).
- JS 를 고치는 안(카드 숨김을 early.js 에서 푸는 것)은 범위가 커서 권하지 않아요.

## ② /site_join 직접 주소에 꾸밈이 안 붙는 이유

- 파일: `site/src/js/patch/08-authView.js` 152~160줄.
  - 152줄 `isJoin = /(^|\s)site_join/.test(b.className)` → body 클래스 `site_join` 이라 통과
  - 154줄 `w = document.querySelector('.widget.login')` → 운영 화면에 **있음**(확인)
  - 157줄 `ready()` 가 가입 쪽은 `.sns_login_form` 또는 `a[onclick*="openJoin("]` 만 기다림 → /site_join 은 방법 고르기 화면이 아니라 **실제 입력 폼(`form#join_form`)** 이라 둘 다 없음(운영 화면에서 0개 확인) → `apply()` 가 영영 안 불려 `html.sf-auth-on` 이 안 붙고, 15초 뒤 감시도 끝남.
  - 파일 머리 주석도 대상을 `/login`, `/site_join_type_choice` 로만 적고 있어요. 즉 **처음부터 대상이 아닌 화면**이에요.
- 푸터 튐(CLS PC 0.537 · 모바일 0.854)은 폼이 늦게 그려지며 푸터(y 135)가 밀려서 생겨요.
- 수정안(작은 순서):
  1. (가장 작음, CSS 만) `site/src/css/patch/50-sf-auth-sf-auth-css-로그인-회원가입.css` 에 `body.site_join .widget.login { max-width:480px; margin:0 auto; min-height:100vh; }` 한 줄 — 입력칸 폭 1248px 문제와 푸터 튐을 함께 줄임.
  2. `ready()` 에 `#join_form` 을 더해 `decorate()` 를 태우는 안은, `decorate()` 가 방법 고르기 화면 구조(카카오 버튼 등)를 전제로 해서 입력 폼에 맞는지 시험이 필요해요(검증 필요).
- 참고: 이메일 가입 자체가 막혀 있어(1차 B-01: "해당 사이트에서 회원가입을 허용하지 않습니다") 손님이 이 주소에 올 길은 직접 입력뿐이에요. 가입 정책을 정한 뒤 고치는 편이 좋아요.

## ③ `sf-acc-1` id 중복

- 파일: `site/src/js/ui/11-accordion.js` 10번 줄 `var uid = 0;` 이 `SFUI.register('accordion', function (root) { … })` **안**에 있어, init 이 돌 때마다(early init → DOMContentLoaded → 상세 꾸밈 뒤) 번호가 1부터 다시 시작해요.
  → 메뉴 서랍(`patch/02-siteHeader.js` 122~124줄 `.sf-menu__sub data-sf-acc-panel`)과 상세 화면 FAQ(`patch/07-productView.js` 502·536·610줄)가 둘 다 `sf-acc-1` 을 받아 `aria-controls` 가 엉뚱한 칸을 가리킬 수 있어요.
- 수정안(2줄):
  - 10번 줄 `var uid = 0;` 삭제
  - 22번 줄 `var id = 'sf-acc-' + (++uid);` → `var id = 'sf-acc-' + (SFUI._accUid = (SFUI._accUid || 0) + 1);`
- 누르는 동작은 id 가 아니라 요소 참조로 움직여서 지금도 동작은 정상이고, 고쳐도 동작은 안 바뀌어요(화면 낭독기 연결만 바로잡힘).

## 덤으로 본 것 (고칠 후보)

- 커뮤니티 카드의 '지난 행사' 글자가 안 나옴: `css/patch/12-sf-shop-…css` 19~22줄(`.iw-card-price{display:none!important}`)이 39~62줄(지난 행사 표시)보다 세서, 교육(43~45줄에서 `display:block` 으로 풀어 줌)과 달리 모임 카드는 표시가 없어요(A-11).
- 모바일 알림 창 줄 끊김(A-16): `.r3-bellp__empty a` 가 `display:grid` — `display:inline` 이면 한 줄.
- 내부 링크: 옛 예시 상품 주소 12개(/course/?idx=3~10, /live/?idx=11~14)가 홈 원본 HTML 에 남아 있고 열면 홈으로 넘어가요. 화면이 다 뜬 뒤에는 0개(스크립트가 실제 상품으로 바꿈)라 손님 눈에는 안 보이고, 원본을 읽는 검색 로봇에게만 보여요. 출처: `site/widgets/home-5-rest.code.html`, `site/src/js/r3/01-window.SF_CARDS.js`.
