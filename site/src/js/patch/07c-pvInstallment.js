// (12/10 사장님) 상품 상세 '월 207,500원 12개월 할부가' 줄 — 아임웹 관리자에서 켠 표시예요.
//   이 줄은 아임웹 부품(fo-shopping-lowest-price-calculator)의 shadowRoot 안이라 사이트 CSS 가 닿지 않아요 → 그 안에 <style id=sf-inst> 하나를 넣어요.
//   1) 글꼴만 사이트 글꼴로(크기 20px·13px, 색은 아임웹 그대로). (i) 아이콘은 연한 회색.
//   2) 아임웹이 금액을 받아 오는 2~3초 동안 회색 막대가 깜빡여요 → 막대는 숨기고, 지난번에 본 금액(같은 상품·같은 판매가일 때만)을 바로 보여 줘요.
//      처음 보는 상품은 금액이 올 때까지 빈 줄이에요. 금액 계산과 (i) 안내 창은 아임웹 그대로예요.
SFUI.register('pvInstallment', function () {
  if (!document.body.classList.contains('shop_view')) return;
  var idx = (/[?&]idx=(\d+)/.exec(location.search) || [])[1], KEY = 'sf_inst', off = false;
  // 부품이 자기 글꼴(:host)을 정해 둬서 inherit 로는 안 바뀌어요 → 바로 위 판매가 줄의 글꼴(Pretendard) 이름을 그대로 넣어요. body 는 아임웹 기본 글꼴이라 안 돼요
  var CSS = '*{font-family:' + getComputedStyle(document.querySelector('.goods_form .real_price') || document.body).fontFamily + '!important}' +
    'strong~div button{color:#9ca3af!important}' + // (i) 아이콘만 — 비회원의 '내 예상 최저가' 버튼(빨강)은 그대로
    'strong{white-space:nowrap!important}' + // 비회원 화면은 오른쪽에 '내 예상 최저가·쿠폰'이 붙어 금액이 두 줄로 꺾여요
    ':host([data-sf-inst="wait"])>div:not(#sf-inst-ph){display:none!important}' + // 회색 막대(불러오는 중)
    '#sf-inst-ph{display:flex;align-items:center;gap:4px;min-height:20px}' +
    '#sf-inst-ph strong{font-size:20px;line-height:20px;font-weight:400;color:#fe5356}' +
    '#sf-inst-ph span{font-size:13px;line-height:20px;color:#717680;white-space:nowrap}';
  function price() { return ((document.querySelector('.goods_form .real_price') || {}).textContent || '').replace(/[^\d]/g, ''); }
  function load() { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (x) { return {}; } }
  function sync(host, root) {
    var st = root.querySelector('strong:not([data-sf])'), ph = root.getElementById('sf-inst-ph');
    if (st) { // 아임웹이 금액을 그렸어요 → 임시 줄을 치우고 다음을 위해 적어 둬요
      host.removeAttribute('data-sf-inst');
      host.parentNode.parentNode.style.display = '';
      ph && ph.parentNode.removeChild(ph);
      var sp = st.nextElementSibling, o = load();
      if (idx) { o[idx] = [ price(), st.textContent, sp ? sp.textContent : '' ]; try { localStorage.setItem(KEY, JSON.stringify(o)); } catch (x) {} }
      return;
    }
    if (off) return;
    host.setAttribute('data-sf-inst', 'wait');
    if (ph) return;
    var c = idx && load()[idx], a, b;
    ph = document.createElement('div');
    ph.id = 'sf-inst-ph';
    if (c && c[0] && c[0] === price()) { // 판매가가 바뀌었으면 옛 금액을 보여 주지 않아요
      a = document.createElement('strong'); a.setAttribute('data-sf', ''); a.textContent = c[1];
      b = document.createElement('span'); b.textContent = c[2];
      ph.appendChild(a); ph.appendChild(b);
    }
    root.appendChild(ph);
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
    if (window.MutationObserver) new MutationObserver(function () { sync(host, root); }).observe(root, { childList: true, subtree: true });
    // shortcut: 금액이 끝내 안 오면(아임웹 오류) 8초 뒤 숨김을 풀어 아임웹 화면 그대로 둬요
    setTimeout(function () { if (!root.querySelector('strong:not([data-sf])')) { off = true; host.removeAttribute('data-sf-inst'); var p = root.getElementById('sf-inst-ph'); p && p.parentNode.removeChild(p); } }, 8000);
    return true;
  }
  var n = 0, t = setInterval(function () { if (put() || ++n > 100) clearInterval(t); }, 100); // 부품이 늦게 붙어요(최대 10초). 표시를 안 켠 상품은 그냥 끝나요
});
