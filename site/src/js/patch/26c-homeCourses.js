// (10/30 사장님) 홈 '가장 주목받는 강의'(8칸) · '이달의 BEST 강의 TOP 5'를 교육 상품 요약 설명 꼬리표로
//   요약 설명 예) '현장 운영자의 6주 실무 과정 #요양돌봄 #주목1 #BEST2' (꼬리표 읽기 = SFUI.sumTags, patch/04)
//   - 아임웹은 홈에 상품 목록 위젯을 둘 수 없어서(한 페이지 하나 · 페이지 카테고리에 묶임) 교육 목록(/course)을 페이지가 열리자마자 받아 읽어요
//   - 두 칸은 처음부터 가려져 있다가(css patch/13 · sf-hc-on 없을 때) 순서를 다 맞춘 뒤에 보여요 → 예전 카드가 먼저 보였다 바뀌는 일이 없어요
//   - 기억해 두지 않아요: 관리자가 저장하면 다음에 홈을 열 때 바로 반영
//   - 자리 규칙: 번호 자리에 그 상품 · 같은 번호가 여럿이면 최근 등록(번호 큰 상품)이 그 자리, 나머지는 다음 빈자리
//               · 빈 자리는 지금 홈에 있는 강의 순서로 채움 · 품절·판매 종료 상품은 빼요
// (12/9) 홈이면 코드가 읽히자마자(화면이 다 그려지기 전에) 교육·라이브·커뮤니티 목록 받기를 먼저 시작해요 — 약 0.5초 빨라져요
var SF_HC_PRE = {};
(function () {
  var p = location.pathname.replace(/\/$/, '');
  if ((p && p !== '/index') || !window.fetch) return;
  var pv = /preview_mode=1/.test(location.search) ? '?preview_mode=1' : '';
  ['/course', '/live', '/community'].forEach(function (k) {
    SF_HC_PRE[k] = fetch(k + pv, { credentials: 'same-origin' }).then(function (r) { return r.ok ? r.text() : ''; });
  });
  // 라이브 목록이 오면 바로 각 상품의 일정(상품 상세)도 읽기 시작해요 — 화면 준비를 기다리지 않아요
  SF_HC_PRE['/live'].then(function (t) {
    var m, re = /data-system-product-id="(\d+)"/g, seen = {}, n = 0;
    while ((m = re.exec(t || '')) && n < 8) if (!seen[m[1]]) { seen[m[1]] = 1; n++; hcRoom(+m[1]); }
  })['catch'](function () {});
})();
// 같은 상품 일정을 두 번 받지 않게: 먼저 시작한 읽기 결과를 나중 요청에 그대로 넘겨요(한 번 넘기면 비워요)
var SF_HC_ROOM = {};
// (12/9) 아직 넘기지 않은 결과가 다시 읽기로 바뀌었으면 새 값으로 바꿔 둬요(홈 칸이 알림보다 늦게 준비될 때)
document.addEventListener('sf:roominfo', function (e) { var r = e.detail && SF_HC_ROOM[e.detail.idx]; r && r.d && SFUI.roomInfo(e.detail.idx, function (o) { r.o = o; }); });
function hcRoom(id, cb) {
  var r = SF_HC_ROOM[id];
  function go() { if (r.d && r.c.length) { delete SF_HC_ROOM[id]; r.c.splice(0).forEach(function (f) { f(r.o); }); } }
  // (12/9) 1 = 저장본으로 먼저 그리고 상품 글을 한 번 다시 읽어요 → 바뀌면 'sf:roominfo' 로 아래 홈 칸이 다시 그려요
  if (!r) { r = SF_HC_ROOM[id] = { c: [] }; SFUI.roomInfo ? SFUI.roomInfo(id, function (o) { r.d = 1; r.o = o; go(); }, 1) : (r.d = 1); }
  cb && r.c.push(cb);
  go();
}
SFUI.register('homeCourses', function () {
  var p = location.pathname.replace(/\/$/, '');
  if (p && p !== '/index') return;
  var heading = document.getElementById('h-course');
  if (!heading || !SFUI.once(heading, 'HomeCourses')) return;
  var pv = /preview_mode=1/.test(location.search) ? '?preview_mode=1' : '';
  var esc = function (s) { var d = document.createElement('div'); d.textContent = s == null ? '' : s; return d.innerHTML; };
  var clean = function (s) { return String(s || '').replace(/\s+/g, ' ').trim(); };
  var liveGrid = document.querySelector('section[aria-labelledby="h-live"] + section.sf-sec--cards > ul.sf-cards4');
  var MT = function () { return [].slice.call(document.querySelectorAll('ul.sf-cards4--meet')); };
  // 교육 목록 받기(페이지가 열리자마자 · 페이지가 여럿이면 모두)
  // (10/30) 무료 라이브·커뮤니티도 같은 방식으로 받아서, 목록에 없는(숨김·삭제) 상품 카드는 홈에서 빼요
  var fetchList = function (path) { var pre = SF_HC_PRE[path]; delete SF_HC_PRE[path]; return (pre || fetch(path + pv, { credentials: 'same-origin' }).then(function (r) { return r.ok ? r.text() : ''; })).then(function (t) {
    var d = t && new DOMParser().parseFromString(t, 'text/html');
    // 목록 칸을 못 찾으면(받기 실패) null → 지금 카드 그대로 · 칸은 있는데 상품이 0개면 빈 목록 → 홈 칸도 비워요(숨긴 상품이 남지 않게)
    var hasGrid = function (doc) { return doc && [].some.call(doc.querySelectorAll('template'), function (x) { return x.content.querySelector('.iw-shop-grid'); }); };
    if (!hasGrid(d)) return null;
    var cards = function (doc) { return [].concat.apply([], [].map.call(doc.querySelectorAll('template'), function (x) { return [].slice.call(x.content.querySelectorAll('li.iw-shop-card')); })); };
    var all = cards(d), n = 1;
    [].forEach.call(d.querySelectorAll('template'), function (x) {
      [].forEach.call(x.content.querySelectorAll('.iw-shop-pagination a'), function (a) { var k = parseInt(a.textContent, 10); k > n && (n = k); });
    });
    if (n < 2) return all;
    var more = [];
    for (var i = 2; i <= n; i++) more.push(fetch(path + '?page=' + i + (pv ? '&preview_mode=1' : ''), { credentials: 'same-origin' }).then(function (r) { return r.text(); }).catch(function () { return ''; }));
    return Promise.all(more).then(function (ts) {
      for (var j = 0; j < ts.length; j++) {
        var page = ts[j] && new DOMParser().parseFromString(ts[j], 'text/html');
        if (path === '/live' && !hasGrid(page)) return null;
        if (page) all = all.concat(cards(page));
      }
      return all;
    });
  }).then(function (all) {
    return all && all.map(function (c) {
      var id = +c.getAttribute('data-system-product-id'), sg = SFUI.sumTags((c.querySelector('.iw-shop-product-summary') || {}).textContent);
      var img = c.querySelector('img.iw-shop-thumbnail, img'), amt = c.querySelector('.iw-shop-amount');
      return {
        id: id, name: clean((c.querySelector('.iw-shop-product-name') || {}).textContent), sum: sg.text, cats: sg.cats, focus: sg.focus, best: sg.best,
        img: img ? img.getAttribute('src') || img.getAttribute('data-src') || '' : '', price: amt ? clean(amt.textContent) + '원' : '무료',
        tags: (function (b) { return (sg.tags || []).length ? sg.tags.concat((b || []).filter(function (x) { return sg.tags.indexOf(x) < 0; })) : b; })(SFUI.badgeTags ? SFUI.badgeTags(c.querySelector('.iw-shop-product-badges')) : null), // (10/30) #NEW
        off: c.getAttribute('data-sold-out') === 'true' || c.getAttribute('data-sale-wait') === 'true',
        so: c.getAttribute('data-sold-out') === 'true', sw: c.getAttribute('data-sale-wait') === 'true', at: (c.querySelector('[data-at]') || { getAttribute: function () { return ''; } }).getAttribute('data-at') || ''
      };
    }).filter(function (x) { return x.id; });
  }).catch(function () { return null; }); };
  // (10/31) 받기가 실패하면(null) 1.2초 뒤 두 번까지 다시 — 실패하면 예전 예시 카드(없는 상품)가 그대로 남았어요
  var again = function (path, n) { return fetchList(path).then(function (x) { return x || !n ? x : new Promise(function (ok) { setTimeout(ok, 1200); }).then(function () { return again(path, n - 1); }); }); };
  var got = again('/course', 2), gotMeet = again('/community', 2);

  // 자리 채우기: key = 'focus'|'best', size = 칸 수, base = 지금 칸에 있는 상품 번호 순서
  function slots(list, key, size, base) {
    var out = new Array(size + 1), used = {};
    list.filter(function (x) { return x[key] && !x.off; }).sort(function (a, b) { return a[key] - b[key] || b.id - a.id; }).forEach(function (x) {
      for (var k = x[key]; k <= size; k++) if (!out[k]) { out[k] = x.id; used[x.id] = 1; return; }
    });
    var bi = 0;
    for (var k = 1; k <= size; k++) {
      if (out[k]) continue;
      while (bi < base.length && used[base[bi]]) bi++;
      bi < base.length && (out[k] = base[bi], used[base[bi]] = 1, bi++);
    }
    return out.slice(1).filter(Boolean);
  }
  var idOf = function (li) { var a = li.querySelector('a[href*="idx="]'), m = a && /idx=(\d+)/.exec(a.getAttribute('href')); return m ? +m[1] : 0; };
  var wish = '<button type="button" class="sf-wish" aria-pressed="false" aria-label="찜하기" data-idx="§"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20s-7-4.4-7-10a4 4 0 017-2.6A4 4 0 0119 10c0 5.6-7 10-7 10z"></path></svg></button>';
  function card(x, items) {
    var it = items[x.id] || {};
    return '<a class="sf-ccard" href="/course/?idx=' + x.id + '"><span class="sf-ccard__thumb">' + (x.img ? '<img src="' + esc(x.img) + '" alt="" class="sf-fade is-loaded" loading="lazy">' : '') + wish.replace('§', x.id) +
      '</span><span class="sf-ccard__body"><strong>' + esc(x.name) + '</strong>' + (x.sum ? '<p>' + esc(x.sum) + '</p>' : '') +
      '<span class="sf-tags">' + (SFUI.tagHtml ? SFUI.tagHtml(x.tags || it.tags) : '') + '</span><span class="sf-ccard__price">' + esc(x.price) + '</span></span></a>';
  }
  // (11/2) 홈 코드에 있던 카드는 모양(일정 줄 등)은 두고 이름·가격·그림·꼬리표만 지금 목록 값으로
  function fresh(li, x, items) {
    if (!x) return;
    var q = function (s) { return li.querySelector(s); }, th = q('.sf-ccard__thumb'), im = q('.sf-ccard__thumb img'), tg = q('.sf-tags');
    q('.sf-ccard__body strong') && (q('.sf-ccard__body strong').textContent = x.name);
    q('.sf-ccard__price') && (q('.sf-ccard__price').textContent = x.price);
    // 그림: 새로 생김 → 만들고, 바뀜 → 바꾸고, 없어짐 → 빼요 (11/2 Codex 2차)
    if (x.img && th) { im || (im = document.createElement('img'), im.alt = '', im.className = 'sf-fade is-loaded', im.loading = 'lazy', th.insertBefore(im, th.firstChild)); im.getAttribute('src') !== x.img && im.setAttribute('src', x.img); }
    else im && im.parentNode.removeChild(im);
    tg && SFUI.tagHtml && (tg.innerHTML = SFUI.tagHtml(x.tags || (items[x.id] || {}).tags || []));
  }
  // (10/30) 홈 칸은 지금 교육 목록에 보이는 상품만 — 숨김·삭제한 상품은 홈 코드에 카드가 남아 있어도 빼고,
  //   빈 자리는 남은 홈 카드 순서 → 목록의 다른 상품(최근 등록 순)으로 채워요 · 하나도 없으면 '준비 중' 안내
  var none = function (w) { var li = document.createElement('li'); li.className = 'sf-hc-none'; li.textContent = '새로운 ' + w + '를 준비하고 있어요. 곧 업데이트될 예정이에요.'; return li; };
  function paint(list, ul, ol) {
    var by = {}, items = SFUI.shopItems ? SFUI.shopItems() : {};
    list.forEach(function (x) { by[x.id] = x; });
    var live = function (base) {
      base = base.filter(function (i) { return by[i] && !by[i].off; });
      list.filter(function (x) { return !x.off && base.indexOf(x.id) < 0; }).sort(function (a, b) { return b.id - a.id; }).forEach(function (x) { base.push(x.id); });
      return base;
    };
    // ① 가장 주목받는 강의
    if (ul) {
      var old = [].slice.call(ul.children), keep = {}, base = old.map(function (li) { var i = idOf(li); keep[i] = li; return i; });
      var ids = slots(list, 'focus', 8, live(base)), grp = (old[0] && old[0].getAttribute('data-sf-filter-item')) || 'home-edu';
      var frag = document.createDocumentFragment();
      ids.forEach(function (i) {
        var x = by[i], li = keep[i];
        if (!li) { li = document.createElement('li'); li.setAttribute('data-sf-filter-item', grp); li.innerHTML = card(x, items); }
        else fresh(li, x, items); // (11/2 Codex CX-patch-03) 있던 카드도 새 목록 값(가격·제목·그림·꼬리표)으로
        // 분야: 꼬리표가 있으면 꼬리표, 없으면 원래 칸 값(코드 표)
        x && x.cats.length && li.setAttribute('data-category', x.cats.join(' '));
        !li.getAttribute('data-category') && li.setAttribute('data-category', (items[i] || {}).cat || '');
        x && li.querySelector('p') && (li.querySelector('p').textContent = x.sum || li.querySelector('p').textContent);
        frag.appendChild(li);
      });
      ids.length || frag.appendChild(none('강의'));
      old.forEach(function (li) { li.parentNode === ul && ul.removeChild(li); });
      ul.appendChild(frag);
      // 홈 분야 칩이 이미 눌려 있으면 다시 걸러요
      var on = ul.isConnected && document.querySelector('[data-sf-filter-group="' + grp + '"] .is-active');
      on && on.getAttribute('data-sf-filter') !== 'all' && on.click();
    }
    // ② 이달의 BEST 강의 TOP 5
    if (ol) {
      var o2 = [].slice.call(ol.children), k2 = {}, b2 = o2.map(function (li) { var i = idOf(li); k2[i] = li; return i; });
      var f2 = document.createDocumentFragment(), i2 = slots(list, 'best', 5, live(b2));
      i2.forEach(function (i) {
        var li = k2[i];
        if (!li) { li = document.createElement('li'); li.innerHTML = card(by[i], items); }
        else fresh(li, by[i], items);
        f2.appendChild(li);
      });
      i2.length || f2.appendChild(none('강의'));
      o2.forEach(function (li) { li.parentNode === ol && ol.removeChild(li); });
      ol.appendChild(f2);
    }
  }
  // 라이브·커뮤니티 칸: 목록에 없는 상품 카드만 빼요(새 상품 카드를 만들어 넣지는 않아요 — 카드 모양이 상품마다 달라서)
  function prune(list, ul, w) {
    var has = {};
    list.forEach(function (x) { has[x.id] = 1; });
    [].slice.call(ul.children).forEach(function (li) { var i = idOf(li); i && !has[i] && ul.removeChild(li); });
    ul.querySelector('a[href*="idx="]') || ul.querySelector('.sf-hc-none') || ul.appendChild(none(w));
  }
  // (10/30 사장님) 라이브·커뮤니티 칸도 목록에서 바로 만들어요 — 새 상품을 올리면 홈에도 저절로(4칸)
  //   일시·마감·구분·장소: 코드 표(예전 상품) → 없으면 상품 상세 [라이브 안내]·[모임 안내](SFUI.roomInfo, 5분 기억)
  //   순서: 신청 받는 중(가까운 날짜 순) → 끝난 것(최근 순) · 판매기간 끝·품절은 '신청 마감'/'모집 마감'
  var SVG_D = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4M16 3v4M3 10h18"/></svg>';
  var SVG_P = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s7-6.2 7-11a7 7 0 10-14 0c0 4.8 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/></svg>';
  var dLabel = function (v) { var t = Date.parse(v || ''); if (!t) return ''; var d = new Date(t); return d.getMonth() + 1 + '월 ' + d.getDate() + '일 (' + '일월화수목금토'.charAt(d.getDay()) + ')'; };
  function infos(list, cb, waitForAll) {
    // 홈 라이브는 탭에 저장된 목록 일정과 상품 상세 일정을 섞지 않아요.
    var items = !waitForAll && SFUI.shopItems ? SFUI.shopItems() : {}, out = {}, wait = 0, fin = false, going = true;
    // (12/9) waitForAll: 4초가 지나면 받은 것만으로 한 번(partial) 그리고, 다 받으면 한 번 더 그려요
    var end = function (partial) { if (fin) return; partial || (fin = true); cb(out, partial); };
    list.forEach(function (x) {
      var it = items[x.id];
      if (it && it.start) return void (out[x.id] = { start: it.start, end: it.end || '', deadline: it.deadline || '', kind: it.kind, place: it.place, date: it.date });
      if (!SFUI.roomInfo || (!waitForAll && wait >= 16)) return;
      wait++;
      hcRoom(x.id, function (o) {
        var m = o && o.meet || {};
        out[x.id] = { start: m.start || o && o.start || '', end: m.end || '', deadline: m.deadline || '', kind: m.kind, place: SFUI.meetPlace ? SFUI.meetPlace(m) : m.place, replay: o && o.replay };
        --wait || going || end();
      });
    });
    going = false;
    if (!wait) end();
    else setTimeout(function () { end(waitForAll); }, waitForAll ? 4000 : 2000);
  }
  var order = function (a, b) { return a.done !== b.done ? (a.done ? 1 : -1) : a.done ? b.st - a.st : (a.st || 9e15) - (b.st || 9e15); };
  var nm = function (s) { return String(s || '').replace(/\s*\[[^\[\]]*\d{1,2}:\d{2}\]\s*$/, ''); };
  // (12/9 사장님) 무료 라이브 칸은 바로 보여요: 지난번 카드를 기억해 두었다가 먼저 그리고, 새 목록이 오면 바꿔요.
  //   '불러오지 못했어요' 안내는 쓰지 않아요 — 일정 하나를 못 읽어도 카드는 그대로, 목록 자체를 못 받으면 기억한 카드를 두거나 칸을 숨겨요.
  var LIVE_KEY = 'sf_home_live2';
  function buildLive(list, ul) {
    var finished = false, shown = false, saved = null;
    try { saved = JSON.parse(localStorage.getItem(LIVE_KEY) || 'null'); } catch (e) {}
    function show(html) {
      ul.innerHTML = html;
      if (SFUI.init) SFUI.init(ul);
      shown = true;
      ul.setAttribute('aria-busy', 'false');
      ul.classList.add('sf-hc-on', 'sf-hc-live-ready');
    }
    function giveUp() {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      if (shown) return;
      [ul.closest('section'), document.querySelector('section[aria-labelledby="h-live"]')].forEach(function (s) { s && (s.style.display = 'none'); });
    }
    if (saved && saved.html && Date.now() - saved.t < 7 * 864e5) show(saved.html);
    else {
      ul.setAttribute('aria-busy', 'true');
      ul.innerHTML = '<li class="sf-hc-live-status"><span role="status">무료 라이브 일정을 불러오는 중이에요.</span></li>';
    }
    var timer = setTimeout(giveUp, 12000);
    list.then(function (products) {
      if (finished) return;
      if (!products) return giveUp();
      var seen = {};
      products = products.filter(function (x) { if (seen[x.id]) return false; seen[x.id] = true; return true; });
      // (12/9) 상품 글을 다시 읽어 일시가 바뀌었으면(sf:roominfo) 이 칸을 새 값으로 다시 그려요
      var ids = {};
      products.forEach(function (x) { ids[x.id] = 1; });
      document.addEventListener('sf:roominfo', function (e) { if (e.detail && ids[e.detail.idx]) { finished = false; infos(products, draw, true); } });
      infos(products, draw, true);
      function draw(inf, partial) {
        if (finished) return;
        clearTimeout(timer);
        if (partial && shown) return; // 기억한 카드(날짜 있음)를 날짜 빠진 카드로 바꾸지 않아요
        partial || (finished = true);
        inf = inf || {};
        var now = Date.now(), rows = products.map(function (x) {
          var f = inf[x.id] || {}, st = SFUI.parseDate(f.start), en = SFUI.parseDate(f.end);
          var deadline = SFUI.parseDate(f.deadline) || st;
          var closed = x.so || (x.sw && !(Date.parse(x.at) > now)) || (deadline && deadline <= now) || SFUI.liveOver(st, en, now);
          return { x: x, f: f, st: st, done: !!closed, deadline: deadline || 9e15 };
        }).sort(function (a, b) {
          if (!a.done && !b.done) return a.deadline - b.deadline || b.x.id - a.x.id;
          return order(a, b) || b.x.id - a.x.id;
        }).slice(0, 4);
        var html = rows.length ? rows.map(function (r) {
          var x = r.x, f = r.f, ap = '/live/?idx=' + x.id;
          return '<li><article class="sf-lcard" data-sf-live data-start="' + esc(f.start) + '" data-end="' + esc(f.end) + '" data-deadline="' + esc(f.deadline) + '" data-link-apply="' + ap + '" data-link-live="/classroom"' +
            (f.replay ? ' data-link-replay="' + esc(f.replay) + '"' : '') + (x.so ? ' data-sold-out="true"' : '') + (x.sw ? ' data-sale-wait="true"' : '') + '>' + (x.at ? '<span data-at="' + esc(x.at) + '" hidden></span>' : '') +
            '<a class="sf-ccard" href="' + ap + '"><span class="sf-ccard__thumb">' + (x.img ? '<img src="' + esc(x.img) + '" alt="" loading="lazy">' : '') + '</span><span class="sf-ccard__body"><strong>' + esc(nm(x.name)) + '</strong></span></a>' +
            '<span class="sf-tags"><span class="sf-badge" data-sf-live-badge></span></span><a class="sf-btn" data-sf-live-btn></a></article></li>';
        }).join('') : '<li class="sf-hc-live-status"><span role="status">새로운 무료 라이브를 준비하고 있어요.</span></li>';
        show(html);
        if (!partial) try { localStorage.setItem(LIVE_KEY, JSON.stringify({ t: Date.now(), html: html })); } catch (e) {}
      }
    }).catch(giveUp);
  }
  function buildMeet(list, ul) {
    var ids = {};
    list.forEach(function (x) { ids[x.id] = 1; });
    document.addEventListener('sf:roominfo', function (e) { e.detail && ids[e.detail.idx] && infos(list, draw); });
    infos(list, draw);
    function draw(inf) {
      var now = Date.now(), rows = list.map(function (x) {
        var f = inf[x.id] || {}, li = { getAttribute: function (k) { return k === 'data-sold-out' ? String(x.so) : k === 'data-sale-wait' ? String(x.sw) : null; }, querySelector: function () { return x.at ? { getAttribute: function () { return x.at; } } : null; } };
        var s = SFUI.saleOver(li) ? ['ended', '모집 마감'] : SFUI.meetState(f, now);
        return { x: x, f: f, s: s, st: Date.parse(f.start || '') || 0, done: s[0] === 'ended' };
      }).sort(order).slice(0, 4);
      ul.innerHTML = rows.map(function (r) {
        var x = r.x, f = r.f, ev = SFUI.isEvent ? SFUI.isEvent(f.kind) : f.kind === '이벤트', dt = f.date || dLabel(f.start);
        return '<li><a class="sf-ccard sf-mcard" href="/community/?idx=' + x.id + '"><span class="sf-ccard__thumb">' + (x.img ? '<img src="' + esc(x.img) + '" alt="" loading="lazy">' : '') + '</span><span class="sf-ccard__body"><span class="sf-tags">' +
          '<span class="sf-tag sf-tag--' + (ev ? 'event' : 'meet') + '">' + esc(f.kind || '모임') + '</span><span class="sf-tag sf-tag--' + r.s[0] + '">' + r.s[1] + '</span></span><strong>' + esc(nm(x.name)) + '</strong>' +
          '<span class="sf-mcard__meta">' + (dt ? '<span>' + SVG_D + esc(dt) + '</span>' : '') + (f.place ? '<span>' + SVG_P + esc(f.place) + '</span>' : '') + '</span></span></a></li>';
      }).join('');
      rows.length || ul.appendChild(none('모임·이벤트'));
      ul.classList.add('r3-meet-ok', 'sf-hc-on'); // r3HomeMeet(예전 고정 목록)가 다시 덮지 않게
    }
  }
  var grid = heading.closest('section').nextElementSibling;
  var ul = grid && grid.querySelector('ul.sf-cards4--grid');
  var ol = document.querySelector('ol.sf-top5');
  // 현재 홈의 노드를 잡아 두면 이동 중에 응답이 와도 뒤로 가기로 되살릴 홈에 반영돼요.
  var hm = document.getElementById('h-meet');
  if (hm && hm.textContent !== '커뮤니티') hm.textContent = '커뮤니티';
  finish(got, [ul, ol].filter(Boolean), function (x) { paint(x, ul, ol); return true; });
  if (liveGrid && !liveGrid.classList.contains('sf-hc-live-ready')) buildLive(again('/live', 2), liveGrid);
  finish(gotMeet, MT(), side(buildMeet, '모임·이벤트', ['r3-meet-ok', 'sf-hc-on']));
  function side(build, w, ok) {
    return function (x, els) {
      els.forEach(function (u) {
        function fall() {
          if (u.classList.contains('sf-hc-on')) return;
          prune(x, u, w);
          u.classList.add.apply(u.classList, ok);
        }
        try { build(x, u); } catch (e) { fall(); }
        setTimeout(fall, 5000);
      });
      return false;
    };
  }
  function finish(p, els, build) {
    if (!els.length) return;
    var timer, cap = new Promise(function (ok) { timer = setTimeout(function () { ok(null); }, 12000); });
    var hide = function () { els.forEach(function (e) { (e.closest('section, .sf-sec') || e).style.display = 'none'; }); };
    Promise.race([p, cap]).then(function (x) {
      clearTimeout(timer);
      if (!x) return hide();
      var showNow;
      try { showNow = build(x, els); } catch (e) { return hide(); }
      if (showNow) els.forEach(function (e) { e.classList.add('sf-hc-on'); });
    });
  }
});
