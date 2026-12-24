// 12/22 새로 씀 — 홈 맨 위 배너를 사진 8장(임기웅 강의·교육·AI·AX·무료 라이브·파트너 모집·기업·기관·인사이트·커뮤니티)으로
/* home-banner.js — 디자인 모드의 빈 배너 틀(.sfw-banner)에 사진 배너를 한 번만 그려요.
   - 사진은 Figma에서 만든 2장: PC·태블릿 1520×680(760:340), 휴대폰(767px까지) m/ 폴더의 1170×562 — 월부처럼 휴대폰용은 글씨를 키운 그림(12/25 사장님). 글씨는 사진 안에 있고, 화면 읽기용 문구는 alt 에 있어요.
   - 사진 파일은 저장소 site/assets/home-banner(커밋 고정 주소). 사진을 바꾸면 BASE 의 커밋 번호도 바꿔요.
   - 캐러셀(carousel.js)보다 먼저 실행돼야 해요(끝없이 돌기용 복제가 새 슬라이드로 만들어지게) → ui 묶음에서 carousel 앞
   - 순서·주소·문구를 바꾸려면 아래 SLIDES 만 고치면 돼요(모양은 qa/03-1023-banner.css 맨 아래 .sf-hb--img) */
SFUI.register('homeBanner', function () {
  var el = document.querySelector('.sfw-banner'), track = el && el.querySelector('[data-sf-track]');
  if (!track || track.querySelector('.sf-hb') || track.querySelector('[data-sf-clone]')) return;
  // 주소는 Header 의 sf-config(blocks/config.js)와 같아요 — 거기서 첫 장을 미리 받아요. 뒤 값은 예전 Header 일 때 대비
  var BASE = window.SF_HB_BASE || 'https://cdn.jsdelivr.net/gh/seniorfuture100-pixel/seniorfuture-site@5ae6e477edae9466381fb016aff7d15742b14af4/site/assets/home-banner/';
  var SLIDES = [
    { k: 'lecture', href: '/course/?idx=115', img: '1-imkiwoong-ai.jpg', alt: '요양·돌봄 AI 실전반 — 장기요양기관 AI 업무도구 만들기. 임기웅 강의 보기' },
    { k: 'edu', href: '/course', img: '2-course.jpg', alt: '시니어 시장 분야별 탑티어 전문가의 교육. 전체 강의 보러가기' },
    { k: 'aiax', href: '/course/?idx=123', img: '3-aiax.jpg', alt: '시니어 비즈니스 현장을 위한 AI·AX. AI·AX 알아보기' },
    { k: 'live', href: '/live', img: '4-live.jpg', alt: '현장 전문가의 인사이트, 단 하루 무료로 공개합니다. 무료 라이브 신청하기' },
    { k: 'partner', href: '/partner', img: '5-partner.jpg', alt: '현장 전문가를 강사로 모십니다. 파트너 신청하기' },
    { k: 'biz', href: '/business', img: '6-business.jpg', alt: '시니어 사업의 실행 파트너 — 교육·홍보·프로젝트. 협업 문의하기' },
    { k: 'insight', href: '/insight', img: '7-insight.jpg', alt: '국내외 사례로 읽는 시니어 비즈니스. 인사이트 읽으러 가기' },
    { k: 'meet', href: '/community', img: '8-community.jpg', alt: '같은 고민을 가진 사람들과 함께 성장하는 커뮤니티. 사람과 기회 만나러 가기' }
  ];
  if (window.SF_PG_HIDE) SLIDES = SLIDES.filter(function (s) { return s.k !== 'partner'; });   // (11/2) PG 재심사 스위치(blocks/config.js) — 끄면 다시 보여요
  track.innerHTML = SLIDES.map(function (s, i) {
    return '<a class="sfw-banner__slide sf-hb sf-hb--img sf-hb--' + s.k + '" href="' + s.href + '">' +
      '<picture><source media="(max-width:767.98px)" srcset="' + BASE + 'm/' + s.img + '" width="1170" height="562"><img src="' + BASE + s.img + '" alt="' + s.alt + '" width="1520" height="680"' + (i ? '' : ' fetchpriority="high"') + '></picture></a>';
  }).join('');
  var pager = el.querySelector('[data-sf-pager]');
  if (pager) pager.textContent = '1 / ' + SLIDES.length;
  el.classList.add('sf-hb-on');
});
