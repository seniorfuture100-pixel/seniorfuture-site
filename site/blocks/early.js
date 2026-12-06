/* sf-early.js — 첫 화면부터 꾸민 모습 (아임웹 원본이 한 번도 그려지지 않게)
   배치: 공통 코드 Header Code 맨 끝, 꾸밈 JS 묶음(sf-ui-js · sf-patch-js · sf-r2-js · sf-r3-js) 바로 뒤.
   ① 본문: MutationObserver 콜백은 화면을 그리기 전에 실행돼요. 본문·푸터를 다 읽은 순간 꾸밈을 한 번 돌려요.
      (모든 모듈은 두 번 돌아도 결과가 같아서 DOMContentLoaded 때 한 번 더 돌며 아임웹이 늦게 그린 부분을 맞춰요 — 10/19 확인)
   ② 상품 목록(아임웹이 나중에 그림자 DOM 안에 그리는 카드): 그림자 안이 바뀌면 곧바로 shop-list 꾸밈을 불러요.
      혹시 늦어도 원본 카드가 보이지 않게, 꾸밈이 끝날 때까지 목록 자리만 투명하게 두고(자리는 그대로), 4초 뒤엔 무조건 보여요. */
(function (d, w) {
  if (!w.SFUI || !w.MutationObserver) return;
  var html = d.documentElement;

  // ② 상품 목록 자리: 꾸밈 전엔 투명하게
  var st = d.createElement('style'); st.id = 'sf-early-css';
  st.textContent = 'html:not(.sf-shop-free) div.js-custom-widget-container:not([data-sf-shop]){visibility:hidden!important}';
  // 상품 상세 원본은 꾸민 화면이 준비될 때까지 숨겨요 — (12/4 사장님) PC 에서도 뒤로·앞으로 갈 때 원본이 잠깐 보였어요(전엔 휴대폰만)
  st.textContent += 'html:not(.sf-pv-on):not(.sf-product-fallback) body.shop_view .goods_wrapper,html:not(.sf-pv-on):not(.sf-product-fallback) body.shop_view .detail_detail_wrap{visibility:hidden!important}';
  // 결제 화면 원본은 꾸밈이 다 끝날 때까지(r3/07 dress 가 html.sf-pay-ready 를 붙임) 숨겨요
  //   (12/4 사장님) 예전엔 :has(.r3pay-grid) 로 틀만 생기면 보여서 아래쪽 원본이 잠깐 보였고, :has 를 모르는 휴대폰·카톡 브라우저는 원본이 그대로 보였어요
  st.textContent += 'html:not(.sf-pay-free):not(.sf-pay-ready) #oms-shop-payment>*{visibility:hidden!important}';
  // Keep the footer anchored when payment or points history changes during loading.
  st.textContent += '.sf-oc-list,.sf-pt-list{overflow-anchor:none}';
  // (12/6 사장님) 느린 휴대폰에서 본문이 조금씩 도착하면 꾸미기 전 화면(옛 화면)이 먼저 그려졌어요(홈: 약 2.8초).
  //   꾸밈이 한 번 끝날 때까지 본문을 숨겨요. 이 코드는 꾸밈 묶음(SFUI)이 읽혔을 때만 돌아서, 묶음이 안 오면 숨기지 않아요.
  //   opacity 도 같이: 안쪽 요소가 visibility:visible 을 따로 가지면 숨김을 뚫고 보여요(/business 카드)
  st.textContent += 'html:not(.sf-init) body{visibility:hidden!important;opacity:0!important}';
  (d.head || html).appendChild(st);
  // 시간으로는 풀지 않아요(12/6 측정: 느린 휴대폰은 본문이 21~48초에 걸쳐 끊겨 와서, 몇 초로 정해 풀면 꾸미기 전 화면이 비쳐요).
  //   꾸밈이 끝나거나 문서를 다 읽으면(DOMContentLoaded) 보여요.
  var show = function () { html.classList.add('sf-init'); };
  // (12/6 사장님) 약관·개인정보 주소(?mode=policy|privacy)는 아임웹이 홈을 먼저 그리고 나중에(느린 휴대폰 7초 뒤) 약관 창을 띄워요.
  //   그 사이 홈만 보이지 않게, 첫 그림부터 약관 창 자리(제목 + 불러오는 중)를 보여 주고 진짜 창이 뜨면 걷어요.
  var pm = /[?&]mode=(policy|privacy)(&|$)/.exec(w.location.search);
  if (pm) {
    st.textContent += 'html.sf-pol::before{content:"";position:fixed;top:0;right:0;bottom:0;left:0;background:rgba(0,0,0,.5);z-index:2147483646}' +
      'html.sf-pol::after{content:attr(data-sf-pol) "\\A\\A불러오는 중이에요…";white-space:pre;position:fixed;top:80px;bottom:0;left:50%;width:600px;max-width:100%;-webkit-transform:translateX(-50%);transform:translateX(-50%);box-sizing:border-box;padding:24px;background:#fff;color:#212529;font-size:18px;line-height:1.6;z-index:2147483647}';
    html.setAttribute('data-sf-pol', pm[1] === 'policy' ? '이용약관' : '개인정보처리방침');
    html.classList.add('sf-pol');
    var pmo, polOff = function () { html.classList.remove('sf-pol'); if (pmo) pmo.disconnect(); };
    pmo = new MutationObserver(function () { var m = d.getElementById('cocoaModal'); if (m && /(^| )in( |$)/.test(m.className)) polOff(); });
    pmo.observe(html, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
    w.addEventListener('load', function () { setTimeout(polOff, 8000); }); // 창이 끝내 안 뜨면 홈을 보여요
  }
  setTimeout(function () { html.classList.add('sf-shop-free'); }, 4000);
  var A = w.Element && Element.prototype.attachShadow;
  if (A && !A.__sf) {
    var kick = function () { var c = d.createComment('sf'); (d.body || html).appendChild(c); c.parentNode.removeChild(c); }; // shop-list 의 본문 감시를 깨워요
    Element.prototype.attachShadow = function (o) {
      var sr = A.call(this, o);
      try { if (this.classList && this.classList.contains('js-custom-widget-container')) new MutationObserver(kick).observe(sr, { childList: true, subtree: true }); } catch (e) {}
      return sr;
    };
    Element.prototype.attachShadow.__sf = 1;
  }

  // ① 본문
  var done = false, mo;
  function ready() { var f = d.getElementById('doz_footer_wrap'); return f && f.nextSibling; }
  function go() {
    if (done) return;
    if (!ready()) return;
    done = true; if (mo) mo.disconnect();
    try { w.SFUI.init(d); } finally { show(); }
    try { w.performance.mark('sf-early-init'); } catch (e) {}
  }
  mo = new MutationObserver(go);
  mo.observe(html, { childList: true, subtree: true });
  d.addEventListener('DOMContentLoaded', function () {
    if (mo) mo.disconnect();
    html.classList.add('sf-init'); // 푸터가 없는 화면도 여기서는 보여요(묶음의 꾸밈이 이 줄보다 먼저 돌아요)
    setTimeout(function () { html.classList.add('sf-pay-free'); }, 6000); // 결제 꾸밈이 실패해도 6초 뒤엔 원본을 보여요
    if (!d.body || !d.body.classList.contains('shop_view') || html.classList.contains('sf-pv-on')) return;
    // The listing timeout must not reveal a product while its HTML is still arriving.
    // Restore access to the platform's product only if enhancement fails after parsing.
    setTimeout(function () {
      if (!html.classList.contains('sf-pv-on')) html.classList.add('sf-product-fallback');
    }, 4000);
  });
})(document, window);
