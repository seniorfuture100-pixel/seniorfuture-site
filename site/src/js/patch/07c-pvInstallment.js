// (12/10 사장님) 상품 상세 '월 207,500원 12개월 할부가' 줄 — 아임웹 관리자에서 켠 표시예요.
//   이 줄은 아임웹 부품(fo-shopping-lowest-price-calculator)의 shadowRoot 안이라 사이트 CSS 가 닿지 않아요 → 그 안에 <style id=sf-inst> 하나를 넣어요.
//   글자 모양만 시니어퓨처 가격 줄에 맞춰요(글꼴·굵기·색). 금액 계산과 (i) 안내 창은 아임웹 그대로예요.
SFUI.register('pvInstallment', function () {
  if (!document.body.classList.contains('shop_view')) return;
  // 부품이 자기 글꼴(:host)을 정해 둬서 inherit 로는 안 바뀌어요 → 사이트 본문 글꼴 이름을 그대로 넣어요
  var CSS = '*{font-family:' + getComputedStyle(document.body).fontFamily + '!important}' +
    'strong{font-size:17px!important;line-height:24px!important;font-weight:700!important;color:#c94400!important;letter-spacing:-.02em!important}' + // 할인율과 같은 색
    'strong+span{font-size:14px!important;line-height:24px!important;font-weight:500!important;color:#6b7280!important}' + // 정가(취소선)와 같은 색
    'button{color:#9ca3af!important}';
  function put() {
    var host = document.querySelector('fo-shopping-lowest-price-calculator'), root = host && host.shadowRoot;
    if (!root) return false;
    if (!root.getElementById('sf-inst')) {
      var st = document.createElement('style');
      st.id = 'sf-inst';
      st.textContent = CSS;
      root.appendChild(st); // 아임웹 style 뒤 = 같은 무게면 이쪽이 이겨요
    }
    return true;
  }
  var n = 0, t = setInterval(function () { if (put() || ++n > 20) clearInterval(t); }, 500); // 부품이 늦게 붙어요(최대 10초). 표시를 안 켠 상품은 그냥 끝나요
});
