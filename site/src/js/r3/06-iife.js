// 원본: src/r3-sheet.js
/* r3-sheet.js — 모바일(≤767px) 교육 상세 '수강 옵션' 시트 (10/20)
   아임웹 옵션 시트(.opt-group)를 그대로 쓰고(결제 로직은 아임웹 그대로) 모양만 다듬어요.
   - 위에 '수강 옵션' 제목 + 닫기(X)
   - 옵션 없는 강의: 시트가 금액만 보여서, 강의 카드(이름·가격)를 한 장 넣어요
   - 시트 안 버튼 문구는 '결제 이동하기' */
(function () {
  mobileCheckoutPreview();
  // 10/21: 무료 라이브·모임 상세도 같은 모양 (제목·버튼 문구만 종류별로)
  var M = location.pathname.match(/^\/(course|live|community)\/?$/); if (!M) return;
  var KIND = M[1];
  var TITLE = { course: '수강 옵션', live: '신청 정보', community: '참여 옵션' }[KIND];
  var GO = KIND === 'live' ? '신청 이동하기' : '결제 이동하기';
  var BAR = { course: '수강 신청하기', live: '무료로 신청하기', community: '참여 신청하기' }[KIND];
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return [].slice.call((r || document).querySelectorAll(s)); }
  function txt(s) { var d = document.createElement('div'); d.textContent = s; return d.innerHTML; }
  function clean(t) { return String(t || '').replace(/\s+/g, ' ').trim(); }

  function mobileCheckoutPreview() {
    var course = /^\/(?:course|live|community|shop_view)\/?$/.test(location.pathname) &&
      /^\d+$/.test(new URLSearchParams(location.search).get('idx') || '');
    var checkout = /^\/shop_payment\/?$/.test(location.pathname);
    var key = 'sf-checkout-preview';
    if (!checkout) { try { sessionStorage.removeItem(key); } catch (err) {} }
    if (!course && !checkout) return;
    var item, product, buyer, member, panel, style, expiry, observer;
    function mobile() { return window.matchMedia('(max-width:767px)').matches; }
    // (12/9 사장님 휴대폰) 상세에서 잰 머리말 높이를 주문서에서도 써서, 주문서 머리말과 덮개 사이 틈으로 결제 수단이 비쳤어요 → 지금 화면에서 다시 재요
    function headBottom() {
      var h = document.querySelector('.sf-mh');
      var b = h && h.getClientRects().length ? h.getBoundingClientRect().bottom : 0;
      return Math.max(0, Math.min(140, b));
    }
    function visibleNotice() {
      return Array.prototype.some.call(document.querySelectorAll('.modal.in, [aria-modal=true], #oms-shop-payment [role=alert]'), function (el) {
        return !el.closest('[hidden], [aria-hidden=true]') && el.getClientRects().length && getComputedStyle(el).visibility === 'visible';
      });
    }
    function discard() {
      clearTimeout(expiry);
      if (observer) observer.disconnect();
      document.removeEventListener('load', checkOrder, true);
      document.removeEventListener('error', checkOrder, true);
      if (panel) panel.remove();
      if (style) style.remove();
      panel = null;
      item = null;
    }
    function show() {
      if (!item || panel) return;
      style = document.createElement('style');
      style.textContent = [
        ".r3pay-preview { display:none }",
        "@media (max-width:767px) {",
        "html body > .r3pay-preview, html > .r3pay-preview {",
        "display:block; position:fixed!important; inset:0; z-index:2147483600; margin:0; background:white;",
        "view-transition-name:sf-checkout-preview;",
        "padding:24px 16px; overflow:hidden; color:var(--sf-text,#17191c);",
        "font-family:var(--sf-font,sans-serif); text-align:left;",
        "}",
        ".r3pay-preview h2 { margin:0 0 24px; font:800 24px/1.3 var(--sf-font,sans-serif) }",
        ".r3pay-preview h3 { margin:0 0 16px; font:700 20px/1.4 var(--sf-font,sans-serif) }",
        ".r3pay-preview img { display:block; width:100%; aspect-ratio:16/9; object-fit:cover; border-radius:12px }",
        ".r3pay-preview strong { display:block; margin:16px 0 8px; font:700 18px/1.45 var(--sf-font,sans-serif); word-break:keep-all }",
        ".r3pay-preview p { margin:0; color:var(--sf-text-2,#4b5563); font-size:15px }",
        "::view-transition-group(sf-checkout-preview), ::view-transition-image-pair(sf-checkout-preview),",
        "::view-transition-new(sf-checkout-preview), ::view-transition-old(sf-checkout-preview) { animation:none }",
        "}"
      ].join(' ');
      document.head.appendChild(style);
      panel = document.createElement('section');
      panel.className = 'r3pay-preview';
      panel.setAttribute('role', 'status');
      panel.setAttribute('aria-label', '주문서 준비 중');
      panel.innerHTML = '<h2>주문결제</h2><h3>주문 상품</h3><img alt=""><strong></strong><p>최종 결제 금액을 확인하고 있어요.</p>';
      panel.querySelector('img').src = item.img;
      panel.querySelector('strong').textContent = item.name;
      panel.style.top = headBottom() + 'px';
      (document.body || document.documentElement).appendChild(panel);
      expiry = setTimeout(discard, checkout ? 12000 : 4000); // (12/5) 느린 휴대폰은 8초 안에 주문서가 안 떠서 원본이 비쳤어요 → r3/07 의 12초와 맞춤
      if (!checkout) {
        observer = new MutationObserver(function () {
          if (visibleNotice()) discard();
        });
        observer.observe(document.body, {childList:true, subtree:true, attributes:true, attributeFilter:['aria-modal']});
      }
    }
    function checkOrder() {
      if (!panel) return;
      var top = headBottom() + 'px'; // 머리말이 늦게 그려지거나 높이가 바뀌면 따라가요
      if (panel.style.top !== top) panel.style.top = top;
      if (visibleNotice()) { discard(); return; }
      var root = document.getElementById('oms-shop-payment');
      var card = root && root.querySelector('.r3pay-card[data-product-id]');
      if (!card || !document.documentElement.classList.contains('sf-pay-ready')) return; // 주문서 꾸밈이 다 끝난 뒤에 걷어요
      var img = card.querySelector('.r3pay-card__thumb img');
      if (card.getAttribute('data-product-id') !== item.id) { discard(); return; }
      // 주문자 칸이 있고 미리 받은 값이 아직 유효할 때만 채워질 때까지 기다려요(칸이 없는 주문서는 8초 내내 덮여 있었어요 — 12/4)
      var pb = window.SFUI && SFUI.checkoutProfile && SFUI.checkoutProfile.pendingBuyer;
      if (pb && Date.now() <= pb.expires && root.querySelector('.r3pay-box--buyer') &&
          !root.querySelector('.r3pay-box--buyer[data-sf-buyer-ready]')) return;
      if (!img || img.complete) discard();
    }
    window.addEventListener('pageshow', function (event) { if (event.persisted) discard(); });
    if (checkout) {
      try {
        item = JSON.parse(sessionStorage.getItem(key));
        sessionStorage.removeItem(key);
        var nav = performance.getEntriesByType('navigation')[0];
        var from = new URL(document.referrer);
        if (!mobile() || !item || from.origin !== location.origin || item.path !== from.pathname ||
            item.id !== from.searchParams.get('idx') || Date.now() - item.at > 15000 ||
            (nav && nav.type !== 'navigate') || !/^\d+$/.test(item.id) || !/^https:\/\//.test(item.img)) return;
      } catch (err) { return; }
      if (item.buyer && item.member && window.SFUI && SFUI.checkoutProfile) {
        SFUI.checkoutProfile.pendingBuyer = { id: item.id, member: item.member, data: item.buyer, expires: item.at + 15000 };
        delete item.buyer;
        delete item.member;
      }
      show();
      observer = new MutationObserver(checkOrder);
      observer.observe(document.documentElement, { childList: true, subtree: true, attributes: true,
        attributeFilter: ['data-sf-buyer-ready', 'aria-modal', 'class'] });
      document.addEventListener('load', checkOrder, true);
      document.addEventListener('error', checkOrder, true);
      checkOrder();
      return;
    }
    function readProduct() {
      var title = document.querySelector('.view_tit');
      var img = document.querySelector('#main-image .active img, #main-image img, .goods_thumbs_wrap ._item img');
      var id = new URLSearchParams(location.search).get('idx');
      if (!id || !title || !img || !img.currentSrc) return;
      var name = [].map.call(title.childNodes, function (node) { return node.nodeType === 3 ? node.textContent : ''; }).join('').trim();
      if (!name) name = (document.querySelector('meta[property="og:title"]') || {}).content;
      if (!name) return;
      var header = document.querySelector('.sf-mh');
      var top = header ? Math.max(0, Math.min(140, header.getBoundingClientRect().bottom)) : 0;
      product = { id: id, name: name, img: img.currentSrc, path: location.pathname, top: top };
    }
    function warm() {
      if (!mobile() || !window.MEMBER_HASH || !window.SFUI || !SFUI.checkoutProfile) return;
      readProduct();
      if (member) return;
      member = String(window.MEMBER_HASH);
      SFUI.checkoutProfile.read(function (error, data) {
        if (!error && member === String(window.MEMBER_HASH)) buyer = data;
      });
    }
    if (window.SFUI && SFUI.register) SFUI.register('checkoutPreviewPrep', warm);
    if (document.readyState !== 'complete') window.addEventListener('load', warm, { once: true });
    document.addEventListener('click', function (event) {
      var button = event.target.closest && event.target.closest('.buy_btns.mobile .buy');
      if (!mobile() || !window.MEMBER_HASH || !button || event.defaultPrevented ||
          event.ctrlKey || event.metaKey || event.shiftKey || event.altKey ||
          button.matches('[disabled],[aria-disabled=true],.is-disabled,.disabled') || /마감|품절/.test(button.textContent)) return;
      warm();
      if (product) item = Object.assign({ at: Date.now() }, product);
      if (item && document.documentElement.classList.contains('r3-noopt') && !document.querySelector('.shop-content.use-regularly')) show();
    }, true);
    if (window.navigation) window.navigation.addEventListener('navigate', function (event) {
      var dest = new URL(event.destination.url);
      if (item && dest.origin === location.origin && /^\/shop_payment\/?$/.test(dest.pathname)) {
        item.at = Date.now();
        show();
      }
    });
    window.addEventListener('pagehide', function () {
      try {
        if (!item || Date.now() - item.at >= 15000) return;
        // Carry only the read-only order defaults to the immediate same-tab checkout.
        if (buyer && member === String(window.MEMBER_HASH)) { item.buyer = buyer; item.member = member; }
        sessionStorage.setItem(key, JSON.stringify(item));
      } catch (err) {}
    });
  }

  // 신청 버튼은 본문과 함께 표시한다. 아임웹 초기화 전에 누른 경우에만 같은 버튼에 한 번 넘긴다.
  function acceptEarlyEnrollment() {
    var pending = null, expiry = 0, productUrl = location.pathname + location.search;
    function cancel() {
      clearTimeout(expiry);
      if (pending) pending.removeAttribute('data-sf-enroll-pending');
      pending = null;
    }
    function available(button) {
      return button && button.isConnected && !button.matches('.is-disabled,.disabled,[disabled],[aria-disabled="true"]') &&
        !/마감|품절/.test(button.textContent) && button.getClientRects().length > 0;
    }
    function capture(event) {
      if (!event.isTrusted) return;
      var button = event.target.closest && event.target.closest('.buy_btns a.buy');
      if (!button || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) { cancel(); return; }
      if (!available(button)) { cancel(); return; }
      event.preventDefault();
      event.stopImmediatePropagation();
      if (pending === button) return;
      cancel();
      pending = button;
      button.setAttribute('data-sf-enroll-pending', '');
      SFUI.toast('신청 화면을 준비하고 있어요.');
      expiry = setTimeout(function () {
        cancel();
        SFUI.toast('연결이 지연되고 있어요. 신청 버튼을 다시 눌러 주세요.');
      }, 10000);
    }
    function escape(event) { if (event.key === 'Escape') cancel(); }
    function onVisibility() { if (document.hidden) cancel(); }
    function ready() {
      window.removeEventListener('click', capture, true);
      window.removeEventListener('pagehide', cancel);
      document.removeEventListener('visibilitychange', onVisibility);
      document.removeEventListener('keydown', escape);
      var button = pending;
      cancel();
      if (productUrl === location.pathname + location.search && !document.hidden && available(button)) button.click();
    }
    function afterNativeReady() {
      if (window.jQuery) window.jQuery(ready);
      else ready();
    }
    window.addEventListener('click', capture, true);
    window.addEventListener('pagehide', cancel);
    document.addEventListener('visibilitychange', onVisibility);
    document.addEventListener('keydown', escape);
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', afterNativeReady, { once: true });
    else afterNativeReady();
  }
  if (new URLSearchParams(location.search).has('idx')) acceptEarlyEnrollment();

  function dress() {
    var p = $('.sf-pv'); if (!p) return;
    // 시트를 건너뛰는 중(r3-sheet-skip)엔 아래 바 글자를 바꾸지 않아요(잠깐 '신청 이동하기'로 바뀌어 보이지 않게)
    document.documentElement.classList.contains('r3-sheet-skip') || $$('.buy_btns.mobile ._btn_buy').forEach(function (b) { if (b.textContent !== GO) b.textContent = GO; });
    // (11/2) 정기구독 버튼(.im-regularly)과 정기구독 상품의 '1회 수강 신청'은 patch/07 이 정한 글자 그대로
    var RG = !!$('.shop-content.use-regularly');
    $$('.buy_btns.mobile a.buy:not(._btn_buy):not(.im-regularly), .buy_btns.mobile .defualt.buy:not(._btn_buy):not(.im-regularly)').forEach(function (b) { if (!RG && !b.classList.contains('is-disabled') && clean(b.textContent) !== BAR && !/마감/.test(b.textContent)) b.textContent = BAR; });
    var g = $('.opt-group', p); if (!g) return;
    if (!$('.r3-sheet-h', g)) {
      var w = document.createElement('div');
      w.innerHTML = '<div class="r3-sheet-h"><b>' + TITLE + '</b><button type="button" class="r3-sheet-x" aria-label="닫기"></button></div>';
      var h = w.firstChild;
      g.insertBefore(h, $('.goods_wrap', g) || g.firstChild);
      $('.r3-sheet-x', h).addEventListener('click', function () {
        var c = $('.btn_clse', g); if (c) c.click();
        else if (window.SITE_SHOP_DETAIL && SITE_SHOP_DETAIL.hideMobileOptions) SITE_SHOP_DETAIL.hideMobileOptions();
      });
    }
    // 옵션 있는지: 아임웹 옵션 칸(.goods_select)에 글자가 있으면 옵션 강의
    var opt = $$('.goods_select', p).some(function (el) { return clean(el.textContent); });
    var pay = $('.goods_wrap .goods_payment', g), card = $('.r3-sheet__item', g);
    if (opt) { if (card) card.remove(); return; }
    if (pay && !card) {
      var t = $('.view_tit', p), tc = t ? t.cloneNode(true) : null;
      if (tc) $$('.ns-icon, img, i', tc).forEach(function (x) { x.remove(); });
      var name = clean(tc && tc.textContent).replace(/\s*SALE$/, '') || '선택한 상품';
      var price = clean(($('.pay_detail .real_price', p) || {}).textContent);
      if (/^0\s*원$/.test(price)) price = '무료';
      card = document.createElement('div'); card.className = 'r3-sheet__item';
      card.innerHTML = '<span>' + txt(name) + '</span><b>' + txt(price) + '</b>';
      pay.parentNode.insertBefore(card, pay);
    }
  }

  if (window.SFUI && SFUI.register) SFUI.register('r3Sheet', function () { dress(); setTimeout(dress, 800); setTimeout(dress, 2000); });
  document.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('.buy_btns.mobile')) { setTimeout(dress, 30); setTimeout(dress, 400); } }, true);
  // (11/1 사장님) 옵션 없는 상품(무료 라이브 등, html.r3-noopt): 아래 바를 누르면 시트를 보여 주지 않고 바로 신청·결제 화면으로
  //   아임웹 시트가 0.6초 뒤에 올라와 한 번 더 눌러야 했어요. 시트는 아임웹이 그대로 열되(주문 준비) 안 보이게 두고, 열리면 안의 신청 버튼을 대신 눌러요.
  //   아임웹이 막거나(마감·로그인 등) 3초 안에 넘어가지 않으면 시트를 다시 보여 줘요
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('.buy_btns.mobile .defualt.buy');
    var H = document.documentElement;
    // (11/2) 정기구독 상품은 시트에서 1회·정기구독을 고르므로 건너뛰지 않아요(정기구독을 눌렀는데 1회 구매 버튼을 대신 누르지 않게)
    if (!b || !H.classList.contains('r3-noopt') || document.querySelector('.shop-content.use-regularly') || b.classList.contains('is-disabled') || /마감/.test(b.textContent)) return;
    if (H.classList.contains('r3-sheet-skip')) return;
    H.classList.add('r3-sheet-skip');
    var n = 0, buy = null, txt0 = '', back = function () { H.classList.remove('r3-sheet-skip'); buy && (buy.textContent = txt0); };
    (function go() {
      buy = $('.buy_btns.mobile ._btn_buy');
      // 아임웹이 신청 화면을 만드는 1~2초 동안 '이동 중'으로 보여 줘요(두 번 누르지 않게, CSS 가 누르기도 막아요)
      if (buy && buy.offsetParent) return void (txt0 = buy.textContent, buy.click(), buy.textContent = '신청 화면으로 이동 중…', setTimeout(back, 3000));
      buy = null;
      n++ < 30 ? setTimeout(go, 50) : back();
    })();
  });
})()
