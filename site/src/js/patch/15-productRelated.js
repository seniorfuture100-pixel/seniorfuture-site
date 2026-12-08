// 원본: src/product-related.js
/* product-related.js — 교육 상세 맨 아래 '함께 보면 좋은 강의' (Figma 20:1309 Related)
   같은 분야 강의를 먼저, 모자라면 다른 강의로 4개를 채워요.
   (10/30) 예전엔 코드에 적어 둔 예시 강의(SFUI.courseCards)를 보여 줘서, 숨긴 상품이 나오고 누르면 홈으로 튕겼어요
     → 지금 교육 목록(/course)에 보이는 상품만 받아서 만들어요(품절·판매 종료·이 상품은 빼요) · 하나도 없으면 칸을 만들지 않아요
   (12/6) 관리자 '연관상품'으로 지정한 상품이 있으면 그 상품만 보여 줘요(교육·무료 라이브 상세 둘 다).
     아임웹이 연관상품을 손님 페이지에 안 실어 줘서, 관리자 화면에서 읽어 아래 SFUI.relMap 에 적어 둬요
     (상품 번호: [연관상품 번호…]). 연관상품을 바꾸면 tools/site/rel-sync.md 순서로 다시 맞춰요.
   (12/6) 매일 자동 점검이 관리자 연관상품을 읽어 저장소 site/rel.json 을 고쳐요 → 화면은 그 파일을 먼저 읽어요(5분 캐시, 재배포 없이 반영).
     못 읽으면 아래 SFUI.relMap(빌드할 때의 사본)을 써요. 브랜치를 옮기면 SFUI.relUrl 도 바꿔요. */
SFUI.relUrl = 'https://raw.githubusercontent.com/seniorfuture100-pixel/seniorfuture-site/claude/cta-restore-1204/site/rel.json';
SFUI.relMap = /*REL*/{"115":[116],"116":[115]}/*REL*/;
SFUI.register('productRelated', function () {
  var pv = document.querySelector('.sf-pv--course, .sf-pv--live');
  if (!pv || !window.fetch || !SFUI.once(pv, 'Related')) return;
  var idx = +new URLSearchParams(location.search).get('idx');
  var relMap = new Promise(function (ok) {
    setTimeout(function () { ok(SFUI.relMap); }, 3000);
    fetch(SFUI.relUrl).then(function (r) { return r.ok ? r.json() : SFUI.relMap; }).then(function (m) { ok(m && typeof m === 'object' ? m : SFUI.relMap); })['catch'](function () { ok(SFUI.relMap); });
  });
  // (12/8) 상품 설명 [연관상품] 줄(productView 가 data-sf-rel 로 남김)이 있으면 그걸 먼저 — 저장하자마자 반영
  var own = (pv.getAttribute('data-sf-rel') || '').split(',').filter(Boolean);
  (own.length ? Promise.resolve(null) : relMap).then(function (m) { build((own.length ? own : (m || {})[idx] || []).map(Number).filter(function (x) { return x && x !== idx; })); });
  function build(rel) {
  if (!rel.length && !pv.classList.contains('sf-pv--course')) return; // 무료 라이브는 연관상품을 지정했을 때만
  var pq = /preview_mode=1/.test(location.search) ? '?preview_mode=1' : '';
  var tmp = document.createElement('div');
  function esc(s) { tmp.textContent = s == null ? '' : s; return tmp.innerHTML; }
  var clean = function (s) { return String(s || '').replace(/\s+/g, ' ').trim(); };
  var get = function (u) { return fetch(u + pq, { credentials: 'same-origin' }).then(function (r) { return r.ok ? r.text() : ''; })['catch'](function () { return ''; }); };
  Promise.all(rel.length ? [ get('/course'), get('/live'), get('/community') ] : [ get('/course') ]).then(function (ts) {
    var ds = ts.filter(Boolean).map(function (t) { return new DOMParser().parseFromString(t, 'text/html'); }), d = ds[0];
    if (!d) return;
    var cards = [].concat.apply([], ds.map(function (dd) { return [].concat.apply([], [].map.call(dd.querySelectorAll('template'), function (x) { return [].slice.call(x.content.querySelectorAll('li.iw-shop-card')); })); }));
    var list = cards.map(function (c) {
      var sg = SFUI.sumTags ? SFUI.sumTags((c.querySelector('.iw-shop-product-summary') || {}).textContent) : { text: '', cats: [] };
      var img = c.querySelector('img.iw-shop-thumbnail, img');
      var a = c.querySelector('a[href*="idx="]');
      return {
        href: a ? a.getAttribute('href') : '', id: +c.getAttribute('data-system-product-id'), name: clean((c.querySelector('.iw-shop-product-name') || {}).textContent), sum: sg.text, cats: sg.cats || [],
        img: img ? img.getAttribute('src') || img.getAttribute('data-src') || '' : '',
        tags: (function (b) { return (sg.tags || []).length ? sg.tags.concat((b || []).filter(function (x) { return sg.tags.indexOf(x) < 0; })) : b; })(SFUI.badgeTags ? SFUI.badgeTags(c.querySelector('.iw-shop-product-badges')) : null), // (10/30) #NEW
        off: SFUI.saleOver ? SFUI.saleOver(c) : c.getAttribute('data-sold-out') === 'true'
      };
    }).filter(function (x) { return x.id && x.id !== idx && !x.off; });
    if (rel.length) {
      var seen = {};
      list = rel.map(function (id) { return list.filter(function (x) { return x.id === id && !seen[id] && (seen[id] = 1); })[0]; }).filter(Boolean);
    }
    if (!list.length) return;
    var me = (SFUI.shopItems && SFUI.shopItems() || {})[idx] || {}, mine = [].concat(me.cat || []);
    var meCard = (d.querySelector('template') && [].concat.apply([], [].map.call(d.querySelectorAll('template'), function (x) { return [].slice.call(x.content.querySelectorAll('li.iw-shop-card[data-system-product-id="' + idx + '"]')); }))[0]);
    meCard && SFUI.sumTags && (mine = mine.concat(SFUI.sumTags((meCard.querySelector('.iw-shop-product-summary') || {}).textContent).cats));
    var same = function (x) { return x.cats.some(function (c) { return mine.indexOf(c) > -1; }) ? 1 : 0; };
    rel.length || list.sort(function (a, b) { return same(b) - same(a) || b.id - a.id; });
    var cat = (SFUI.cats || []).filter(function (c) { return c[0] === mine[0]; })[0];
    var sec = document.createElement('section');
    sec.className = 'sf-pv-related';
    sec.innerHTML = '<div class="sf-pv-related__in"><div class="sf-sec-head"><div class="sf-sec-head__t"><h2>' + (rel.length ? '연관 상품' : '함께 보면 좋은 강의') + '</h2><p>' + esc(rel.length ? '이 강의와 함께 들으면 좋은 강의예요' : cat ? cat[1] + ' 분야 강의를 함께 들어 보세요' : '다른 분들이 함께 들은 강의예요') + '</p></div><a class="sf-sec-more" href="/course' + (cat ? '?cat=' + cat[0] : '') + '">전체 보기<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></a></div><ul class="sf-cards4">'
      + list.slice(0, 4).map(function (x) {
        return '<li><a class="sf-ccard" href="' + esc(/^\/[a-z]/.test(x.href) ? x.href : '/course/?idx=' + x.id) + '"><span class="sf-ccard__thumb">' + (x.img ? '<img src="' + esc(x.img) + '" alt="" loading="lazy">' : '') + '</span><span class="sf-ccard__body"><strong>' + esc(x.name) + '</strong>' + (x.sum ? '<p>' + esc(x.sum) + '</p>' : '') + '<span class="sf-tags">' + (SFUI.tagHtml ? SFUI.tagHtml(x.tags) : '') + '</span></span></a></li>';
      }).join('') + '</ul></div>';
    pv.parentNode.insertBefore(sec, pv.nextSibling);
    if (SFUI.init) SFUI.init(sec);
  })['catch'](function () {});
  }
})
