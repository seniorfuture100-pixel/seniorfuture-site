// 원본: src/auth-view.js (10/22 새 디자인으로 바꿈)
/* auth-view.js — 로그인·회원가입 화면을 한 장의 카드로 (페이지와 팝업 창 모두)
   - 페이지: /login, /site_join_type_choice
   - 팝업 창(#cocoaModal): 헤더 '로그인'을 누르면 뜨는 로그인 창, '회원가입'을 누르면 뜨는 가입 선택 창
   - 가운데 로고 · 혜택 한 줄(무료 라이브 안내) · 카카오(노랑)·네이버(초록)·구글(흰색) 같은 크기 버튼 · 그 밖 소셜은 동그란 아이콘 줄
   - 로그인: 이메일·비밀번호 칸 · 검정 '로그인' 버튼 · 아래 '비밀번호 찾기 | 이메일 회원가입'
   - 회원가입 선택: '이메일로 가입하기' 테두리 버튼 · 아래 '이미 회원이세요? 로그인'
   - 약관 동의 창은 CSS(sf-auth v2)만으로 같은 느낌으로 맞춰요.
   - 카카오·네이버·구글·애플 버튼은 관리자에서 켜면 아임웹이 넣고, 여기서 자리만 옮겨요.
   - 아임웹이 폼을 페이지가 뜬 뒤에 그려서, 내용이 생길 때까지 기다렸다가 적용해요. */
SFUI.register('authView', function () {
  var KAKAO = '<svg class="sf-auth__kicon" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 3.5C6.75 3.5 2.5 6.86 2.5 11c0 2.66 1.76 5 4.41 6.33l-.9 3.3c-.08.3.26.54.52.37l3.93-2.6c.5.07 1.02.1 1.54.1 5.25 0 9.5-3.36 9.5-7.5S17.25 3.5 12 3.5z"/></svg>';
  // (11/2 사장님) 혜택 줄 아이콘: 주황 선 아이콘 → 3D 선물 상자(site/assets/logo/gift-3d.svg, 커밋 고정 주소)
  var GIFT3D = '<img class="sf-auth__gift" src="https://cdn.jsdelivr.net/gh/seniorfuture100-pixel/seniorfuture-site@24cdd944b1e7212d1f430fa5bde13e3a47d783bb/site/assets/logo/gift-3d.svg" alt="" width="48" height="48">';
  var NAMES = { naver: '네이버', google: '구글', apple: '애플', facebook: '페이스북', line: '라인' };
  // (10/23) 카카오 · 네이버 · 구글 세 버튼을 같은 크기로 위아래로. 네이버·구글은 관리자에서 아직 안 켰으면
  //   같은 모양의 '준비 중' 버튼을 대신 두고(누르면 안내), 켜면 아임웹 진짜 버튼이 그 자리에 들어가요
  // (11/2 사장님) 월급쟁이부자들처럼 카카오만 긴 버튼, 네이버·구글은 아래 동그라미 줄로 → 긴 버튼 목록 비움(관리자에서 켠 버튼만 동그라미로 나와요)
  var WIDE = [];
  var ICON = {
    naver: '<svg class="sf-auth__bicon" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M15.6 12.6 8.1 2H2v20h6.4V11.4L15.9 22H22V2h-6.4z"/></svg>',
    google: '<svg class="sf-auth__bicon" viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" d="M22.5 12.2c0-.8-.1-1.5-.2-2.2H12v4.2h5.9a5 5 0 0 1-2.2 3.3v2.7h3.5c2.1-1.9 3.3-4.7 3.3-8z"/><path fill="#34A853" d="M12 23c3 0 5.5-1 7.3-2.7l-3.5-2.7c-1 .7-2.3 1.1-3.8 1.1-2.9 0-5.4-2-6.3-4.6H2.1v2.8A11 11 0 0 0 12 23z"/><path fill="#FBBC05" d="M5.7 14.1a6.6 6.6 0 0 1 0-4.2V7.1H2.1a11 11 0 0 0 0 9.8z"/><path fill="#EA4335" d="M12 5.4c1.6 0 3.1.6 4.2 1.7l3.2-3.2A11 11 0 0 0 2.1 7.1l3.6 2.8C6.6 7.3 9.1 5.4 12 5.4z"/></svg>'
  };
  function wide(a, k) {
    a.classList.add('sf-auth__btn', 'sf-auth__btn--' + k);
    a.innerHTML = ICON[k] + '<span>' + NAMES[k] + '로 시작하기</span>';
  }
  function social(w, isLogin) {
    var sns = w.querySelector('.sns_login_form');
    // 카카오는 큰 노란 버튼, 네이버·구글은 같은 크기 버튼, 그 밖(애플 등)은 동그란 아이콘 줄로
    var kakao = w.querySelector('.sns_login_form a.btn-kakao, .sns_login_form a[class*=kakao]');
    if (kakao && !kakao.querySelector('.sf-auth__kicon')) {
      var kakaoLabel = isLogin ? '카카오로 로그인' : '카카오로 가입하기';
      kakao.innerHTML = KAKAO + '<span>' + kakaoLabel + '</span>';
      kakao.setAttribute('aria-label', kakaoLabel);
      kakao.classList.add('sf-auth__kakao');
    }
    var row = document.createElement('div'), list = document.createElement('div'), got = {};
    row.className = 'sf-auth__social';
    list.className = 'sf-auth__wide';
    [].forEach.call(w.querySelectorAll('.sns_login_form a.btn, .sns_login_form button.btn'), function (a) {
      if (a === kakao) return;
      var k = Object.keys(NAMES).filter(function (n) { return a.className.indexOf(n) > -1 || (a.id || '').indexOf(n) > -1; })[0] || 'etc';
      if (WIDE.indexOf(k) > -1) { wide(a, k); got[k] = a; return; }
      a.classList.add('sf-auth__round', 'sf-auth__round--' + k);
      a.title = (NAMES[k] || '소셜') + (isLogin ? ' 로그인' : ' 가입');
      a.setAttribute('aria-label', a.title);
      a.textContent = '';
      row.appendChild(a);
    });
    WIDE.forEach(function (k) {
      var a = got[k];
      if (!a) {
        a = document.createElement('button');
        a.type = 'button';
        a.setAttribute('data-sf-soon', k);
        wide(a, k);
        a.addEventListener('click', function () { if (SFUI.toast) SFUI.toast(NAMES[k] + ' 로그인은 준비 중이에요'); });
      }
      list.appendChild(a);
    });
    if (!sns) return;
    var at = sns; // 긴 버튼이 없으면(지금) 빈 목록은 넣지 않고 동그라미 줄을 카카오 바로 아래에(Codex)
    if (list.children.length) { sns.parentNode.insertBefore(list, sns.nextSibling); at = list; }
    if (row.children.length) at.parentNode.insertBefore(row, at.nextSibling);
    [].forEach.call(sns.querySelectorAll('.login_lately'), function (b) { b.parentNode.removeChild(b); });
    [].forEach.call(sns.querySelectorAll('p'), function (p) {
      if (!p.children.length && !p.textContent.replace(/\s/g, '')) p.parentNode.removeChild(p);
    });
  }
  function decorate(w, isLogin) {
    if (w.querySelector('.sf-auth__head')) return;
    w.classList.add('sf-auth', isLogin ? 'sf-auth--login' : 'sf-auth--join');
    var head = document.createElement('div');
    head.className = 'sf-auth__head';
    // (11/2 사장님) 엠블럼 로고는 헤더와 겹쳐 보여서 빼고 글자 제목만: 로그인 '시니어퓨처' · 가입 '회원가입'
    head.innerHTML = '<h1 class="sf-auth__title">' + (isLogin ? '시니어퓨처 로그인' : '회원가입') + '</h1>' +
      (isLogin ? '<p class="sf-auth__promo">이미 가입했다면 처음 사용한 방법으로 로그인해 주세요.</p>' :
        '<p class="sf-auth__promo">' + GIFT3D + '<span>지금 가입하고<br><b>무료 라이브·신규 강의 소식</b> 먼저 받아보세요</span></p>');
    var close = w.querySelector(':scope > button.close');
    w.insertBefore(head, close ? close.nextSibling : w.firstChild);
    social(w, isLogin);
    if (!isLogin) {
      // 회원가입 선택: 'ID/PW 회원가입' → '이메일로 가입하기', 아래에 로그인 안내
      var mail = w.querySelector('a[onclick*="openJoin("]');
      if (mail) { mail.textContent = '이메일로 가입하기'; mail.classList.add('sf-auth__mail'); }
      var foot = document.createElement('div');
      foot.className = 'sf-auth__links';
      foot.innerHTML = '<span>이미 회원이세요?</span><a href="/login">로그인</a>';
      w.appendChild(foot);
      return;
    }
    // 입력칸: 라벨은 화면 읽기용으로만 두고, 칸 안 안내 글자로 보여 줘요
    [].forEach.call(w.querySelectorAll('.input_form input:not([type=hidden])'), function (i) {
      var l = document.createElement('label');
      l.className = 'sf-auth__label sf-auth__sr';
      l.textContent = i.getAttribute('placeholder') || '';
      if (!i.id) i.id = 'sf-auth-' + (i.name || 'f') + (w.closest('#cocoaModal') ? '-m' : '');
      l.htmlFor = i.id;
      i.parentNode.insertBefore(l, i);
      if (i.name === 'uid') { i.setAttribute('autocomplete', 'username'); i.setAttribute('inputmode', 'email'); }
      if (i.name === 'passwd') i.setAttribute('autocomplete', 'current-password');
    });
    var btn = w.querySelector('form .btn-primary');
    if (btn) btn.textContent = '로그인';
    var over = w.querySelector('.over_h, .sf-auth__links');
    if (!over) { over = document.createElement('div'); w.appendChild(over); }
    if (over) {
      var joinSelector = 'a[onclick*="openJoin"], a[href*="site_join"], a.sf-auth__join';
      var joinLinks = [].filter.call(w.querySelectorAll('a'), function (a) {
        return a.matches(joinSelector) || /^\s*(?:이메일\s*)?회원\s*가입\s*$/.test(a.textContent);
      });
      var join = over.querySelector(joinSelector) || w.querySelector(joinSelector) || joinLinks[0];
      var find = over.querySelector('a[onclick*="FindPassword"], a[href*="find_password"]');
      over.className = 'sf-auth__links';
      if (find) { find.className = ''; find.textContent = '아이디·비밀번호 찾기'; over.insertBefore(find, over.firstChild); }
      if (!join) {
        // 아임웹 로그인 폼에 가입 링크가 없어도 기본 가입 선택 화면으로 연결해요.
        join = document.createElement('a');
        var back = /(?:^|[?&])back_url=([^&]*)/.exec(location.search);
        join.href = '/site_join_pattern_choice' + (back ? '?back_url=' + back[1] : '');
      }
      if (!over.contains(join)) over.appendChild(join);
      joinLinks.forEach(function (a) { if (a !== join) a.remove(); });
      join.className = 'sf-auth__join';
      join.textContent = '회원가입';
    }
    var guest = w.querySelector('a.non_btn, a[onclick*="openGuestLogin"]');
    if (guest) {
      var old = guest.parentNode, guestRow = document.createElement('div');
      guestRow.className = 'sf-auth__guest-row';
      guest.classList.remove('btn', 'btn-block', '!tw-block');
      guest.classList.add('sf-auth__guest');
      guest.textContent = '비회원 주문조회';
      guestRow.appendChild(guest);
      w.appendChild(guestRow);
      if (old.tagName === 'P' && !old.children.length) old.parentNode.removeChild(old);
    }
  }
  // 팝업 창: 로그인(.modal_site_login) · 가입 선택(.modal_site_join 안 .widget.login)
  function modal() {
    var m = document.getElementById('cocoaModal'); if (!m) return;
    var w = null, isLogin = m.classList.contains('modal_site_login');
    if (isLogin) w = m.querySelector('article.modal_article.login');
    else if (m.classList.contains('modal_site_join')) w = m.querySelector('article.modal_article .widget.login');
    if (!w || !w.querySelector('.sns_login_form, form')) return;
    m.classList.add('sf-authm');
    decorate(w, isLogin);
  }
  if (!window.__sfAuthModal && window.jQuery) {
    window.__sfAuthModal = 1;
    jQuery(document).on('shown.bs.modal', '#cocoaModal', modal);
    jQuery(document).on('hidden.bs.modal', '#cocoaModal', function () { this.classList.remove('sf-authm'); });
  }
  modal();
  // 페이지
  var b = document.body, isLogin = b.classList.contains('login'), isJoin = /(^|\s)site_join/.test(b.className);
  if (!isLogin && !isJoin) return;
  var w = document.querySelector('.widget.login');
  if (!w || w.closest('#cocoaModal') || !SFUI.once(w, 'Auth')) return;
  function apply() { document.documentElement.classList.add('sf-auth-on'); decorate(w, isLogin); }
  function ready() { return isLogin ? w.querySelector('form') : w.querySelector('.sns_login_form, a[onclick*="openJoin("]'); }
  if (ready()) return apply();
  var mo = new MutationObserver(function () { if (ready()) { mo.disconnect(); apply(); } });
  mo.observe(w, { childList: true, subtree: true });
  setTimeout(function () { mo.disconnect(); }, 15000);
})
