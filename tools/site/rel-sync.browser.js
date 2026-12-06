/* 관리자 크롬 탭(seniorfuture.kr/admin/… 아무 화면, 로그인 상태)에서 실행해요. 로그인 토큰은 쓰지 않고 화면 글자만 읽어요.
   1) 공개 목록(/course·/live·/community)에서 상품 번호·이름을 모아요.
   2) 상품마다 관리자 상세를 화면 구석 iframe 으로 열어 '연관상품' 표의 상품명을 읽어요(아임웹 요청 1.5초 이상 간격).
   3) 이름 → 번호로 바꿔 window.__relResult = { map:{번호:[번호…]}, fail:[못 읽은 번호], unknown:[번호에 없는 이름] } 에 둬요.
   끝나면 window.__relDone = true. 38개 기준 30분쯤 걸려요. 결과는 node tools/site/rel-write.js '<map JSON>' 로 적어요. */
(function () {
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function clean(s) { return String(s || '').replace(/\s+/g, ' ').trim(); }
  function all(r, sel, a) { r.querySelectorAll(sel).forEach(function (e) { a.push(e); }); r.querySelectorAll('*').forEach(function (e) { if (e.shadowRoot) all(e.shadowRoot, sel, a); }); return a; }
  function readRel(doc) {
    var h = all(doc, 'h1,h2,h3,h4,div,span,p', []).filter(function (e) { return e.childElementCount === 0 && e.textContent.trim() === '연관상품'; })[1];
    if (!h) return null;
    var card = h;
    for (var k = 0; k < 10 && card; k++) { if (/상품명으로 검색/.test(card.innerHTML || '')) break; card = card.parentElement; }
    if (!card) return null;
    var t = card.innerText.replace(/\s+/g, ' '), i = t.indexOf('등록 방식', t.indexOf('상태'));
    if (i < 0) return [];
    return t.slice(i + 5).split(/(?:서로 연결|단방향|일방향|한쪽)\s*등록/).map(function (c) { return clean(c.split(/\s[\d,]+\s*KRW/)[0]); }).filter(Boolean);
  }
  window.__relDone = false;
  window.__relResult = null;
  (async function () {
    var names = {};
    for (var u of ['/course', '/live', '/community']) {
      var d = new DOMParser().parseFromString(await fetch(u, { credentials: 'same-origin' }).then(function (r) { return r.text(); }), 'text/html');
      all(d, 'template', []).forEach(function (t) {
        t.content.querySelectorAll('li.iw-shop-card[data-system-product-id]').forEach(function (c) {
          names[c.getAttribute('data-system-product-id')] = clean((c.querySelector('.iw-shop-product-name') || {}).textContent);
        });
      });
      await sleep(1500);
    }
    var byName = {};
    Object.keys(names).forEach(function (id) { byName[names[id]] = +id; });
    var f = document.createElement('iframe');
    f.style.cssText = 'position:fixed;right:0;bottom:0;width:1200px;height:900px;opacity:.01;pointer-events:none;z-index:-1';
    document.body.appendChild(f);
    var map = {}, fail = [], unknown = [];
    var ids = Object.keys(names).map(Number).sort(function (a, b) { return a - b; });
    for (var id of ids) {
      var rows = null;
      for (var tryN = 0; tryN < 2 && rows === null; tryN++) {
        f.src = 'about:blank'; await sleep(500);
        f.src = '/admin/shopping/product/detail?idx=' + id;
        var t0 = Date.now(), last = null, stable = 0, res = null;
        while (Date.now() - t0 < 45000) {
          await sleep(1500);
          try { res = readRel(f.contentDocument); } catch (e) { res = null; }
          if (res) { var k = JSON.stringify(res); stable = k === last ? stable + 1 : 0; last = k; if (stable >= 2) break; }
        }
        rows = res;
      }
      if (rows === null) { fail.push(id); continue; }
      var v = rows.map(function (n) { if (!byName[n]) unknown.push(n); return byName[n]; }).filter(Boolean);
      if (v.length) map[id] = v;
      await sleep(1500);
    }
    f.remove();
    window.__relResult = { map: map, fail: fail, unknown: unknown, total: ids.length };
    window.__relDone = true;
  })()['catch'](function (e) { window.__relResult = { error: String(e) }; window.__relDone = true; });
})();
