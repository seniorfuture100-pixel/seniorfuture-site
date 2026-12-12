// (12/10 사장님) 상품 상세 '월 207,500원 12개월 할부가' 줄 — 아임웹 관리자에서 켠 표시예요.
//   이 줄은 아임웹 부품(fo-shopping-lowest-price-calculator)의 shadowRoot 안이라 사이트 CSS 가 닿지 않아요 → 그 안에 <style id=sf-inst> 하나를 넣어요.
//   1) 글꼴만 사이트 글꼴로(크기 20px·13px, 색은 아임웹 그대로). (i) 아이콘은 연한 회색.
//   2) 아임웹이 금액을 받아 오는 2~3초 동안 회색 막대가 깜빡여요 → 막대는 숨기고, 지난번에 본 금액(같은 상품·같은 판매가일 때만)을 바로 보여 줘요.
//      처음 보는 상품은 아임웹 계산식으로 먼저 그려요(12/11). 아임웹 금액이 오면 그 금액으로 바꿔요. (i) 안내 창은 아임웹 그대로예요.
SFUI.register('pvInstallment', function () {
  if (!document.body.classList.contains('shop_view')) return;
  var idx = (/[?&]idx=(\d+)/.exec(location.search) || [])[1], KEY = 'sf_inst', off = false;
  // 금액표 {상품번호:[판매가, 월 금액]} — 손님이 처음 볼 때 아임웹이 보여 준 금액(웰컴 쿠폰은 상품마다 달라 계산으로는 못 맞춰요). 다시 만들기: node tools/site/inst-table.js
  var TBL = {"29":[50000,4000],"30":[50000,4000],"31":[50000,4000],"32":[50000,4000],"33":[50000,4000],"34":[50000,4000],"35":[149000,12300],"36":[50000,4000],"37":[60000,4900],"38":[30000,2400],"39":[50000,4000],"40":[50000,4000],"41":[30000,2400],"42":[30000,2400],"43":[30000,2400],"44":[30000,2400],"45":[30000,2400],"46":[30000,2400],"48":[50000,4000],"49":[30000,2400],"50":[30000,2400],"52":[400000,33200],"53":[400000,33200],"54":[690000,57400],"55":[50000,4000],"56":[50000,4000],"58":[10000,800],"59":[20000,1600],"60":[50000,4000],"61":[100000,8200],"82":[150000,12400],"114":[25900,2100],"115":[990000,82500],"118":[1490000,124000],"119":[690000,57400],"122":[2490000,207400]};
  // 부품이 자기 글꼴(:host)을 정해 둬서 inherit 로는 안 바뀌어요 → 바로 위 판매가 줄의 글꼴(Pretendard) 이름을 그대로 넣어요. body 는 아임웹 기본 글꼴이라 안 돼요
  var CSS = '*{font-family:' + getComputedStyle(document.querySelector('.goods_form .real_price') || document.body).fontFamily + '!important}' +
    'strong~div button{color:#9ca3af!important}' + // (i) 아이콘만 — 비회원의 '내 예상 최저가' 버튼(빨강)은 그대로
    'strong{white-space:nowrap!important}' + // 비회원 화면은 오른쪽에 '내 예상 최저가·쿠폰'이 붙어 금액이 두 줄로 꺾여요
    ':host([data-sf-inst="wait"])>div:not(#sf-inst-ph){display:none!important}' + // 회색 막대(불러오는 중)
    '#sf-inst-ph{display:flex;align-items:center;gap:4px;min-height:20px}' +
    '#sf-inst-ph strong{font-size:20px;line-height:20px;font-weight:400;color:#fe5356}' +
    '@media (max-width:767px){#sf-inst-ph strong{font-size:18px;line-height:18px}}' + // (12/12) 아임웹은 휴대폰에서 1.2em(18px) — 20px 로 그렸다 줄어드는 일 없게
    '#sf-inst-ph span{font-size:13px;line-height:20px;color:#717680;white-space:nowrap}';
  var SKEY = 'sf_inst_s' + (innerWidth < 768 ? 'm' : 'p'); // 아임웹 금액 글자 스타일(관리자 PC·모바일 크기 설정)을 그대로 적어 두고 다음에 똑같이 그려요
  function price() { return ((document.querySelector('.goods_form .real_price') || {}).textContent || '').replace(/[^\d]/g, ''); }
  function load() { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (x) { return {}; } }
  function sync(host, root) {
    var st = root.querySelector('strong:not([data-sf])'), ph = root.getElementById('sf-inst-ph');
    if (st) { // 아임웹이 금액을 그렸어요 → 임시 줄을 치우고 다음을 위해 적어 둬요
      host.removeAttribute('data-sf-inst');
      host.parentNode.parentNode.style.display = '';
      ph && ph.parentNode.removeChild(ph);
      var sp = st.nextElementSibling, o = load(), v = st.getAttribute('data-sf-o') || st.textContent;
      if (idx && (o[idx] || [])[1] !== v) { o[idx] = [ price(), v, sp ? sp.textContent : '' ]; try { localStorage.setItem(KEY, JSON.stringify(o)); } catch (x) {} }
      try { localStorage.setItem(SKEY, st.getAttribute('style') || ''); } catch (x) {}
      opt(root);
      return;
    }
    if (off) return;
    host.setAttribute('data-sf-inst', 'wait');
    if (ph) return;
    var o = load(), c = idx && o[idx], p = price(), t = idx && TBL[idx], a, b;
    // (12/11 사장님) 처음 보는 상품도 판매가와 함께 바로: ① 이 기기에서 본 금액 ② 금액표(판매가가 같을 때) ③ 아임웹 계산식(판매가 ÷ 개월, 100원 아래 버림). 아임웹 금액이 오면 그걸로 바꿔요
    if (!(c && c[0] === p) && +p) {
      var lb = (Object.keys(o).map(function (k) { return o[k][2]; }).filter(Boolean)[0]) || '12개월 할부가', mo = +((/(\d+)\s*개월/.exec(lb) || [])[1]) || 12;
      c = [p, '월 ' + (t && t[0] === +p ? t[1] : Math.floor(p / mo / 100) * 100).toLocaleString('ko-KR') + '원', lb];
    }
    ph = document.createElement('div');
    ph.id = 'sf-inst-ph';
    if (c && c[0] && c[0] === p) { // 판매가가 바뀌었으면 옛 금액을 보여 주지 않아요
      a = document.createElement('strong'); a.setAttribute('data-sf', ''); a.textContent = c[1];
      try { a.style.cssText = localStorage.getItem(SKEY) || ''; } catch (x) {}
      b = document.createElement('span'); b.textContent = c[2];
      ph.appendChild(a); ph.appendChild(b);
    }
    root.appendChild(ph);
  }
  // (12/10 사장님) 옵션을 고르면 아임웹은 판매가 기준 금액 그대로예요(48,900원 옵션도 '월 2,100원') → '상품 금액' 합계로 다시 계산해 보여 줘요
  //   계산식(합계 ÷ 개월, 100원 아래 버림)이 판매가에서 아임웹 금액과 같을 때만 바꿔요. 옵션을 빼면 원래 금액으로
  function opt(root) {
    var st = root.querySelector('strong:not([data-sf])'); if (!st) return;
    var o0 = st.getAttribute('data-sf-o') || st.textContent, m = /(\d+)\s*개월/.exec((st.nextElementSibling || {}).textContent || ''), n = m ? +m[1] : 0;
    var tp = document.querySelector('#prod_selected_options .total_price'), tot = tp ? +tp.textContent.replace(/[^\d]/g, '') : 0, p = +price();
    var f = function (x) { return Math.floor(x / n / 100) * 100; };
    var want = n && p && tot && tot !== p && f(p) === +o0.replace(/[^\d]/g, '') ? '월 ' + f(tot).toLocaleString('ko-KR') + '원' : o0;
    if (st.textContent === want) return;
    want === o0 ? st.removeAttribute('data-sf-o') : st.setAttribute('data-sf-o', o0);
    st.textContent = want;
  }
  // (12/10 사장님) (i) 안내 말풍선이 위로 떠서 판매가를 가려요 → 아임웹이 위에 띄우면 아이콘 아래로 내려요(아래에 띄울 땐 그대로)
  function tip(root) {
    var t = root.querySelector('[data-floating-ui-focusable]'), b = root.querySelector('button[aria-label]');
    if (!t || !b) return;
    var cur = parseFloat((t.style.translate || '').split(' ')[1]) || 0, r = t.getBoundingClientRect(), br = b.getBoundingClientRect(), top0 = r.top - cur;
    var want = r.height && top0 + r.height <= br.top + 1 ? Math.round(br.bottom + 6 - top0) : 0;
    if (want !== cur) t.style.translate = want ? '0 ' + want + 'px' : '';
  }
  function put() {
    var host = document.querySelector('fo-shopping-lowest-price-calculator'), root = host && host.shadowRoot;
    if (!root) return false;
    if (root.getElementById('sf-inst')) return true;
    var st = document.createElement('style');
    st.id = 'sf-inst';
    st.textContent = CSS;
    root.appendChild(st); // 아임웹 style 뒤 = 같은 무게면 이쪽이 이겨요
    // 무료 상품은 할부 줄이 안 나오는데 빈 칸만 남아 제목과 '무료' 사이가 벌어져요 → 칸째 숨기고, 금액이 오면 sync 가 다시 보여요
    if (!+price()) host.parentNode.parentNode.style.display = 'none';
    sync(host, root);
    if (window.MutationObserver) {
      new MutationObserver(function () { sync(host, root); }).observe(root, { childList: true, subtree: true });
      new MutationObserver(function () { tip(root); }).observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['style'] });
      var form = document.querySelector('.goods_form_wrap, .goods_form');
      form && new MutationObserver(function () { opt(root); }).observe(form, { childList: true, subtree: true, characterData: true });
    }
    // shortcut: 금액이 끝내 안 오면(아임웹 오류) 20초 뒤(느린 망에서 미리 그린 금액→회색 막대로 바뀌지 않게, 12/12) 숨김을 풀어 아임웹 화면 그대로 둬요
    setTimeout(function () { if (!root.querySelector('strong:not([data-sf])')) { off = true; host.removeAttribute('data-sf-inst'); var p = root.getElementById('sf-inst-ph'); p && p.parentNode.removeChild(p); } }, 20000);
    return true;
  }
  var n = 0, t = !put() && setInterval(function () { if (put() || ++n > 100) clearInterval(t); }, 100); // 부품이 늦게 붙어요(최대 10초). 표시를 안 켠 상품은 그냥 끝나요
});
