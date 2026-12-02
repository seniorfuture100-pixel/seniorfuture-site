// (10/27) 전문가 네트워크 = /experts 안 아임웹 게시판(b202610278eed02abba21d '전문가 네트워크')
//   글 제목 = '이름 소속'(예: 김난도 서울대학교 교수), 본문 = 사진 + [자기소개] [경력사항] [함께한 활동] (11/1~, 내용 있는 칸만 보여요 · 주소는 자동 링크)
//   목록: 예전 코드 위젯(.sf-ex) 모양 그대로 두고, 카드만 게시판 글로 다시 채워요(사진 · 이름 소속 진하게 · 함께한 활동 연하게).
//         분야 버튼·예전 프로필 칸은 숨기고, 게시판 원래 목록은 안 보여요(관리자 '글쓰기' 줄만 남김). 게시판이 없는 페이지면 아무것도 안 바꿔요.
//   홈·상품 상세의 '/experts#eN' 바로가기 → 그 사람 글로
SFUI.experts = {
  board: 'b202610278eed02abba21d',
  // 예전 위젯 순서(e1~e33)의 글 번호. 여기 없는 글(새로 추가한 분)은 이 뒤에 게시판 순서대로
  order: [175296891, 175296887, 175296882, 175296877, 175296875, 175296872, 175296869, 175296866, 175296864, 175296862, 175296857,
    175296852, 175296850, 175296846, 175296842, 175296841, 175296836, 175296831, 175296828, 175296824, 175296823, 175296819,
    175296813, 175296812, 175296811, 175296806, 175296802, 175296799, 175296797, 175296794, 175296792, 175296790, 175296783],
  url: function (idx) { return '/experts/?bmode=view' + String.fromCharCode(38) + 'idx=' + idx; },
  // (11/1 사장님) 전문가 글 칸은 [자기소개] [경력사항] [함께한 활동] 세 가지. 예전 이름도 같은 칸으로 읽어요
  //   [한 줄 소개] → 자기소개 맨 앞 · [핵심 이력]·[이력사항]·[경력]·[이력]·[주요 경력] → 경력사항. 목록·글 보기·상품 강사 카드가 같이 써요
  heads: '자기\\s*소개|한\\s*줄\\s*소개|경력\\s*사항|핵심\\s*이력|이력\\s*사항|주요\\s*경력|경력|이력|함께한\\s*활동',
  key: function (h) {
    h = String(h || '').replace(/\s+/g, '');
    return /^자기소개$/.test(h) ? '자기소개' : /^한줄소개$/.test(h) ? '한줄소개' : /^(경력사항|핵심이력|이력사항|주요경력|경력|이력)$/.test(h) ? '경력사항' : /^함께한활동$/.test(h) ? '함께한활동' : '';
  },
  label: { '자기소개': '자기소개', '한줄소개': '자기소개', '경력사항': '경력사항', '함께한활동': '함께한 활동' },
  // 본문 글자 → { 함께한활동, 한줄소개, 경력사항, 자기소개 } (빈 칸은 '')
  secs: function (t) {
    var o = {}, re = new RegExp('\\[\\s*(' + SFUI.experts.heads + ')\\s*\\]', 'g'), m, last = null, pos = 0, put = function (s) { o[last] = (o[last] ? o[last] + ' ' : '') + s; };
    t = String(t || '');
    while ((m = re.exec(t))) {
      if (last) put(t.slice(pos, m.index).replace(/^[\s\-–]+$/, '').trim());
      last = SFUI.experts.key(m[1]); pos = re.lastIndex;
    }
    if (last) put(t.slice(pos).replace(/^[\s\-–]+$/, '').trim());
    return o;
  },
  // 글자 한 줄 → 주소를 누를 수 있는 링크로(새 창). '블로그 | https://…' 처럼 앞에 이름을 쓰면 이름으로, 아니면 사이트 주소로 보여요
  linkify: function (s) {
    var esc = function (x) { return String(x).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
    var a = function (u, t) { return '<a class="sf-ex-link" href="' + esc(u) + '" target="_blank" rel="noopener">' + esc(t) + ' ↗</a>'; };
    var host = function (u) { return u.replace(/^https?:\/\/(www\.)?/, '').replace(/[\/?#].*$/, ''); };
    s = String(s || '');
    var m = /^(.{1,20}?)\s*[|｜:：]\s*(https?:\/\/\S+)$/.exec(s);
    if (m && !/https?:/.test(m[1])) return a(m[2], m[1]);
    return s.split(/(https?:\/\/[^\s<>"]+)/).map(function (x, i) {
      if (!(i % 2)) return esc(x);
      var t = (/[.,)]+$/.exec(x) || [''])[0], u = x.slice(0, x.length - t.length); // 문장 끝 마침표·괄호는 주소에서 빼요
      return a(u, host(u)) + esc(t);
    }).join('');
  },
  // 게시판 목록 카드(._post_item_wrap) → { idx, title, name, org, img, act }
  card: function (it) {
    if (it.querySelector('.card.secret')) return null; // (10/31) 비밀글(숨긴 시험 글)은 카드로 안 그려요
    var a = it.querySelector('a[href*="idx="]'), tt = it.querySelector('.title'), tx = it.querySelector('.text');
    var idx = a && ((a.getAttribute('href') || '').match(/idx=(\d+)/) || [])[1];
    if (!idx || !tt) return null;
    var tc = tt.cloneNode(true);
    [].forEach.call(tc.querySelectorAll('em, .icons, .addon-badge'), function (x) { x.parentNode.removeChild(x); });
    var title = tc.textContent.replace(/\s+/g, ' ').trim(), sp = title.indexOf(' ');
    var cw = it.querySelector('.card_wrapper'), m = cw && /url\(\s*["']?([^"')]+)/.exec(cw.getAttribute('style') || '');
    var img = m && !/no-image/.test(m[1]) ? m[1] : '';
    return { idx: +idx, title: title, name: sp > 0 ? title.slice(0, sp) : title, org: sp > 0 ? title.slice(sp + 1) : '', img: img, act: SFUI.experts.secs(tx ? tx.textContent : '')['함께한활동'] || '' };
  },
  sort: function (list) {
    // Keep the original hash-to-post lookup separate from the network's display order.
    var O = SFUI.experts.order.filter(function (id) { return id !== 175296866; });
    O.splice(O.indexOf(175296875), 1, 175304553, 175304558);
    O.splice(Math.floor(list.length / 2), 0, 175296866, 175296875);
    return list.map(function (c, i) { var k = O.indexOf(c.idx); return [k < 0 ? 1000 + i : k, c]; })
      .sort(function (a, b) { return a[0] - b[0]; }).map(function (x) { return x[1]; });
  },
  // 사진 없는 분: 예전 위젯처럼 이름 첫 글자 색 타일
  tile: function (name, i) {
    var G = ['#ffd2b3,#ff9652', '#d6efe2,#7cc4a0', '#d9e4f7,#8fa8d6', '#f3dcf0,#c99bd0'];
    return 'background:linear-gradient(135deg,' + G[i % G.length] + ')';
  }
};
SFUI.combineBoardPages = function (list, first, readCards, render) {
  var bw = list.closest('._list_wrap');
  var pager = bw && bw.querySelector('.pagination');
  if (pager) {
    var current = Number(new URL(location.href).searchParams.get('page')) || 1;
    var pages = {};
    pages[current] = Promise.resolve(first);
    [].forEach.call(pager.querySelectorAll('a[href]'), function (link) {
      var url = new URL(link.href), page = Number(url.searchParams.get('page'));
      if (url.origin !== location.origin || !page || pages[page]) return;
      pages[page] = fetch(url.href, { credentials: 'same-origin' }).then(function (response) {
        if (!response.ok) throw Error('Board page unavailable');
        return response.text();
      }).then(function (text) {
        var board = new DOMParser().parseFromString(text, 'text/html').getElementById(list.id);
        if (!board) throw Error('Board missing');
        return readCards(board);
      });
    });
    var numbers = Object.keys(pages).sort(function (a, b) { return a - b; });
    if (numbers.length > 1) Promise.all(numbers.map(function (n) { return pages[n]; })).then(function (groups) {
      var seen = {}, merged = [];
      groups.forEach(function (group) {
        group.forEach(function (card) {
          if (!seen[card.idx]) { seen[card.idx] = true; merged.push(card); }
        });
      });
      render(merged);
      pager.style.setProperty('display', 'none', 'important');
    }).catch(function () { /* Keep native pagination available when a page fails. */ });
  }
};
SFUI.register('expertsBoard', function (root) {
  var X = SFUI.experts, AMP = String.fromCharCode(38), tmp = document.createElement('div');
  function esc(s) { tmp.textContent = s == null ? '' : String(s); return tmp.innerHTML.replace(/"/g, AMP + '#34;'); }
  // 예전 바로가기(/experts#e1 …) → 글 주소
  [].forEach.call(root.querySelectorAll('a[href*="/experts#e"]'), function (a) {
    var m = /\/experts\/?#e(\d+)$/.exec(a.getAttribute('href') || ''), idx = m && X.order[+m[1] - 1];
    if (idx) a.setAttribute('href', X.url(idx));
  });
  if (!/^\/experts\/?$/.test(location.pathname)) return;
  var list = document.getElementById('post_card_' + X.board), old = document.querySelector('.sf-ex');
  var html = document.documentElement, oldRow = old && (old.closest('.doz_row') || old);
  if (oldRow && /bmode=view/.test(location.search) && document.querySelector('.board_view')) { html.classList.add('sf-exb-on'); oldRow.classList.add('sf-exb-hide'); oldRow.style.setProperty('display', 'none', 'important'); return; } // 휴대폰에선 아임웹 줄 규칙이 class 숨김을 이겨서 직접 // 글 보기: 예전 위젯은 안 보여요
  if (!list || !old) return;
  html.classList.add('sf-exb-on');
  if (/bmode=/.test(location.search) || !SFUI.once(old, 'ExB')) return;
  var ul = old.querySelector('.sf-ex-grid');
  var bw = list.closest('._list_wrap');
  function readCards(board) {
    return [].map.call(board.querySelectorAll('._post_item_wrap'), X.card).filter(Boolean);
  }
  var first = readCards(list);
  if (!first.length || !ul) return;
  var sub = old.querySelector('.sf-ex__sub');
  if (sub) sub.textContent = '학계·산업·기관 전문가 50명 이상이 강연과 자문으로 함께했어요';
  function render(items) {
    var cards = X.sort(items);
    // 정동호 대표는 전문가 전체 목록의 마지막에 표시해요.
    for (var i = 0; i < cards.length; i++) {
      if (cards[i].idx !== 175399882) continue;
      cards.push(cards.splice(i, 1)[0]);
      break;
    }
    var ti = 0;
    ul.innerHTML = cards.map(function (c) {
      var ph = c.img ? '<span class="sf-ex-ph" role="img" aria-label="' + esc(c.name) + ' 사진" style="background:#eef0f3 url(' + esc(c.img) + ') 50% 30%/cover no-repeat"></span>'
        : '<span class="sf-ex-ph sf-ex-ini" role="img" aria-label="' + esc(c.name) + '" style="' + X.tile(c.name, ti++) + '">' + esc(c.name.charAt(0)) + '</span>';
      return '<li><a class="sf-ex-card sf-exb-card" href="' + esc(X.url(c.idx)) + '">' + ph + '<strong>' + esc(c.title) + '</strong>' + (c.act ? '<em>' + esc(c.act) + '</em>' : '') + '</a></li>';
    }).join('');
  }
  render(first);
  SFUI.combineBoardPages(list, first, readCards, render);
  // 게시판 원래 목록은 숨기고(관리자 글쓰기 줄은 남김), 분야 버튼·빈 안내는 없애요
  if (bw) bw.classList.add('sf-exb-board');
  [].forEach.call(old.querySelectorAll('.sf-chips, .sf-filter-empty'), function (e) { e.classList.add('sf-exb-hide'); });
})

// (10/28) 기업 협업 프로젝트(/projects) · 언론보도(/news) — 전문가 네트워크와 같은 목록(사진 · 제목 진하게 · 연한 한 줄)과 글 모양
//   글 본문 = 사진 + [칸 제목] 들(내용 있는 칸만 보여요). 목록 연한 줄: 프로젝트 = 협업 기관, 언론보도 = 매체 · 날짜. 순서는 게시판 순서 그대로
SFUI.gals = [
  { re: /^\/projects/, board: 'b202610285c90f80f8a1fd', title: '기업 협업 프로젝트', more: '다른 프로젝트',
    sub: '기업·공공기관·언론과 함께한 교육, 리서치, 프로젝트 사례를 소개합니다.',
    heads: ['협업 기관', '출처', '과제', '수행 내용', '주요 결과', '관련 링크'],
    line: function (o) { return o['협업기관'] || o['출처'] || ''; } },
  { re: /^\/news/, board: 'b2026102875a68be683cab', title: '언론보도', more: '다른 언론보도',
    sub: '언론에 소개된 시니어퓨처의 활동과 프로젝트를 모았습니다.',
    heads: ['매체', '날짜', '내용', '기사 링크'],
    line: function (o) { return [o['매체'], o['날짜']].filter(Boolean).join(' · '); } }
];
SFUI.gal = function (path) {
  for (var i = 0; i < SFUI.gals.length; i++) if (SFUI.gals[i].re.test(path || '')) return SFUI.gals[i];
  return null;
};
// 본문 글자 → { 칸제목(띄어쓰기 없이): 내용 }
SFUI.galSecs = function (t, heads) {
  var o = {}, re = new RegExp('\\[\\s*(' + heads.map(function (h) { return h.replace(/\s+/g, '\\s*'); }).join('|') + ')\\s*\\]', 'g'), m, last = null, pos = 0;
  t = String(t || '');
  while ((m = re.exec(t))) {
    if (last) o[last] = t.slice(pos, m.index).trim();
    last = m[1].replace(/\s+/g, ''); pos = re.lastIndex;
  }
  if (last) o[last] = t.slice(pos).trim();
  return o;
};
SFUI.galCards = function (G, root) {
  var cards = [].map.call(root.querySelectorAll('._post_item_wrap'), function (it) {
    var c = SFUI.experts.card(it), tx = it.querySelector('.text');
    if (!c) return null;
    c.line = G.line(SFUI.galSecs(tx ? tx.textContent : '', G.heads));
    return c;
  }).filter(Boolean);
  return SFUI.sortGalleryCards(G, cards);
};
SFUI.sortGalleryCards = function (G, cards) {
  if (G.board !== 'b2026102875a68be683cab') return cards;
  var regular = [], last = [], training = [];
  cards.forEach(function (c) {
    if (c.idx === 176038108) { training.push(c); return; }
    (/^여성경제신문(?:\s|$)/.test(c.line) ? last : regular).push(c);
  });
  return regular.concat(last, training);
};
SFUI.register('galleryBoard', function () {
  var G = SFUI.gal(location.pathname);
  if (!G || /bmode=/.test(location.search)) return;
  var list = document.getElementById('post_card_' + G.board);
  if (!list || !SFUI.once(list, 'Gal')) return;
  var X = SFUI.experts, AMP = String.fromCharCode(38), tmp = document.createElement('div');
  function esc(s) { tmp.textContent = s == null ? '' : String(s); return tmp.innerHTML.replace(/"/g, AMP + '#34;'); }
  var cards = SFUI.galCards(G, list), base = location.pathname.replace(/\/?$/, '/');
  var html = document.documentElement;
  var sec = document.createElement('section');
  sec.className = 'sf-ex sf-gal';
  sec.innerHTML = '<h1>' + esc(G.title) + '</h1><p class="sf-ex__sub">' + esc(G.sub) + '</p><ul class="sf-ex-grid"></ul>';
  function render(items) {
    var ti = 0;
    sec.querySelector('.sf-ex-grid').innerHTML = SFUI.sortGalleryCards(G, items).map(function (c) {
      var ph = c.img ? '<span class="sf-ex-ph" role="img" aria-label="' + esc(c.title) + '" style="background:#eef0f3 url(' + esc(c.img) + ') 50% 40%/cover no-repeat"></span>'
        : '<span class="sf-ex-ph sf-ex-ini" role="img" aria-label="' + esc(c.title) + '" style="' + X.tile(c.title, ti++) + '">' + esc(c.title.charAt(0)) + '</span>';
      return '<li><a class="sf-ex-card sf-exb-card" href="' + esc(base + '?bmode=view' + AMP + 'idx=' + c.idx) + '">' + ph + '<strong>' + esc(c.title) + '</strong>' + (c.line ? '<em>' + esc(c.line) + '</em>' : '') + '</a></li>';
    }).join('');
  }
  render(cards);
  SFUI.combineBoardPages(list, cards, function (board) { return SFUI.galCards(G, board); }, render);
  var host = list.closest('[id^="w20"]') || list.closest('._list_wrap') || list;
  host.parentNode.insertBefore(sec, host);
  var bw = list.closest('._list_wrap');
  if (bw) bw.classList.add('sf-exb-board');
  html.classList.add('sf-exb-on', 'sf-gal-on');
})
// (10/28 사장님) '전체 보기' 링크가 바깥 채널(apply.seniorfuture.kr)로 빠지지 않게 사이트 안 페이지로 (회사 소개·기업·홈 등 모든 화면)
SFUI.register('internalLinks', function (root) {
  var MAP = [[/^https?:\/\/apply\.seniorfuture\.kr\/project\/?$/, '/projects'], [/^https?:\/\/apply\.seniorfuture\.kr\/press\/?$/, '/news'],
    [/^https?:\/\/apply\.seniorfuture\.kr\/expertnetworkservice\/?$/, '/experts'], [/^https?:\/\/apply\.seniorfuture\.kr\/reviews?\/?$/, '/review']];
  [].forEach.call(root.querySelectorAll('a[href*="apply.seniorfuture.kr/"]'), function (a) {
    var h = (a.getAttribute('href') || '').split(/[?#]/)[0];
    for (var i = 0; i < MAP.length; i++) if (MAP[i][0].test(h)) {
      a.setAttribute('href', MAP[i][1]); a.removeAttribute('target'); a.removeAttribute('rel'); break;
    }
  });
});

// (10/28 사장님) 홈 전문가 네트워크: 10명 → 20명(나머지는 '전문가 전체보기'). 늘어난 10명은 전문가 게시판 글에서 예전 위젯 순서대로
SFUI.register('homeExperts20', function () {
  var ul = document.querySelector('.sf-experts10');
  // 위젯 원본을 다시 게시하기 전에도 홈 제목의 영문 보조 문구를 제거해요(게시판 조회 실패와 무관).
  [].forEach.call(document.querySelectorAll('.sf-home-expert .sf-sec-head__t > small'), function (s) {
    if (s.textContent.trim() === 'EXPERT POOL') s.parentNode.removeChild(s);
  });
  // The published home widget already contains the curated roster on both layouts.
  if (ul && ul.querySelectorAll('.sf-expert10 a[href]').length === 18) return;
  if (!ul || !SFUI.once(ul, 'Ex20') || !window.fetch || !window.DOMParser) return;
  var X = SFUI.experts, AMP = String.fromCharCode(38), tmp = document.createElement('div');
  function esc(s) { tmp.textContent = s == null ? '' : String(s); return tmp.innerHTML.replace(/"/g, AMP + '#34;'); }
  function add(cards) {
    // (11/3 사장님) 홈 디자인에 박힌 앞 10명 사진은 옛 노션 사진이라 게시판에서 바꾼 사진이 안 보였어요 → 이름이 같은 게시판 사진으로 바꿔 끼워요
    var byName = {};
    cards.forEach(function (c) { c.img && (byName[c.name] = c.img); });
    [].forEach.call(ul.querySelectorAll('.sf-expert10'), function (li) {
      var s = li.querySelector('strong'), ph = li.querySelector('.sf-expert10__ph'), u = s && byName[s.textContent.trim()];
      u && ph && ph.style.backgroundImage.indexOf(u) < 0 && (ph.style.backgroundImage = 'url("' + u.replace(/"/g, '') + '")');
    });
    var have = [].map.call(ul.querySelectorAll('.sf-expert10 strong'), function (s) { return s.textContent.trim(); }), html = '', ti = 0;
    cards.forEach(function (c) {
      if (have.length >= 20 || have.indexOf(c.name) >= 0) return;
      have.push(c.name);
      var ph = c.img ? '<span class="sf-expert10__ph" style="background:#eef0f3"><img src="' + esc(c.img) + '" alt="' + esc(c.name) + ' 사진" loading="eager" decoding="async" style="width:100%;height:100%;object-fit:cover;object-position:50% 30%;display:block"></span>'
        : '<span class="sf-expert10__ph sf-expert10__ini" role="img" aria-label="' + esc(c.name) + '" style="' + X.tile(c.name, ti++) + '">' + esc(c.name.charAt(0)) + '</span>';
      html += '<li class="sf-expert10"><a href="' + esc(X.url(c.idx)) + '">' + ph + '<span class="sf-expert10__t"><strong>' + esc(c.name) + '</strong><span class="sf-expert10__c">' + esc(c.org) + (c.act ? '<br>' + esc(c.act) : '') + '</span></span></a></li>';
    });
    if (html) ul.insertAdjacentHTML('beforeend', html);
  }
  // (11/3 사장님) 홈 20명 순서는 설정(site/blocks/config.js SF_SITE.homeExperts, 이름 목록)대로 — 목록에 있는 분만 그 순서로 다시 그려요
  var HO = (window.SF_SITE || {}).homeExperts;
  var show = function (cards) {
    if (HO && HO.length) {
      var by = {}; cards.forEach(function (c) { by[c.name] = c; });
      var list = HO.map(function (n) { return by[n]; }).filter(Boolean);
      // 지정한 순서를 먼저 보존하고, 게시판 순서로 20명까지 채워요.
      cards.forEach(function (c) {
        if (list.length < 20 && !list.some(function (x) { return x.name === c.name; })) list.push(c);
      });
      if (list.length >= 10) { ul.innerHTML = ''; ul.setAttribute('data-sf-n', list.length); return add(list); } // 게시판을 못 읽었으면 홈 디자인 그대로 · 칸 수는 CSS(qa/11)가 맞춤
    }
    add(cards);
  };
  var cache = null;
  try { cache = JSON.parse(sessionStorage.getItem('sf_exhome2') || 'null'); } catch (e) {} // 2 = 전체 명단 저장(앞 10명 사진 바꾸기용)
  if (cache) return show(cache);
  fetch('/experts/' + (/preview_mode=1/.test(location.search) ? '?preview_mode=1' : ''), { credentials: 'same-origin' }).then(function (r) { return r.ok ? r.text() : ''; }).then(function (t) {
    if (!t) return;
    var d = new DOMParser().parseFromString(t, 'text/html');
    var cards = X.sort([].map.call(d.querySelectorAll('._post_item_wrap'), X.card).filter(Boolean));
    try { sessionStorage.setItem('sf_exhome2', JSON.stringify(cards)); } catch (e) {}
    show(cards);
  }).catch(function () {});
});
