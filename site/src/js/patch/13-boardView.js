// 원본: src/board-view.js
SFUI.register('boardView', function () {
  var v = document.querySelector('.board_view');
  if (!v || !/bmode=view/.test(location.search) || !SFUI.once(v, 'BoardView')) return;
  var path = location.pathname.replace(/\/$/, '') || '/';
  var isFaq = /^\/faq/.test(path), isNotice = /^\/help/.test(path) || isFaq, isReview = /^\/review/.test(path), isExpert = /^\/experts/.test(path) && !!SFUI.experts;
  var G = SFUI.gal && SFUI.gal(path); // (10/28) 기업 협업 프로젝트 · 언론보도: 전문가 글과 같은 모양(사진 → 칸 제목 → 다른 글 5개)
  if (G) isExpert = true;
  var root = document.documentElement;
  root.classList.add('sf-bv-on', 'sf-bv--article'); // (10/28 사장님) 공지도 인사이트 글과 같은 모양(경로·글쓴이·공유·목록 알약). 아래 '함께 읽으면 좋은 글'만 빼요
  if (isNotice) root.classList.add('sf-bv--ntc');
  if (G) {
    [].forEach.call(v.querySelectorAll('.table_bottom a, .table_bottom button'), function (control) {
      if (control.textContent.replace(/\s/g, '') === '글쓰기') control.remove();
    });
  } else if (isNotice) {
    [].forEach.call(v.querySelectorAll('.table_bottom a[href*="bmode=write"]'), function (link) {
      if (link.textContent.trim() === '글쓰기') link.remove();
    });
  }
  if (isExpert) root.classList.add('sf-bv--expert');
  if (G) root.classList.add('sf-bv--gal'); // 갤러리 본문 구성은 유지하고 작성자 표시는 공통 적용
  var AMP = String.fromCharCode(38), tmp = document.createElement('div');
  function esc(s) { tmp.textContent = s == null ? '' : String(s); return tmp.innerHTML.replace(/"/g, AMP + '#34;'); }
  function el(t, c, h) { var e = document.createElement(t); if (c) e.className = c; if (h != null) e.innerHTML = h; return e; }
  // 목록용 머리 영역 숨기기
  [].forEach.call(document.querySelectorAll('.sf-page, .sf-newsletter, [data-sf-move-before], .sf-help'), function (e) {
    var w = e.closest('[id^="w20"]') || e;
    (w.contains(v) ? e : w).classList.add('sf-bv-hide');
  });
  var h1 = v.querySelector('.view_tit'), catEl = h1 && h1.querySelector('.category');
  var cat = catEl ? catEl.textContent.trim() : '';
  if (catEl) (catEl.closest('a') || catEl).remove();
  if (h1) [].forEach.call(h1.querySelectorAll('.sticker'), function (s) { s.remove(); }); // (10/28) 고정 공지의 '공지' 딱지가 제목 앞에 붙던 것('공지 공지사항!!!')
  var title = h1 ? h1.textContent.trim() : '';
  var boardName = isFaq ? '자주 묻는 질문' : isReview ? '참가후기' : (v.querySelector('.board_name a') || {}).textContent || (isNotice ? '공지사항' : '인사이트');
  var listHref = isFaq ? '/help#faq' : path; // (10/28) 자주 묻는 질문 목록은 고객센터 안에 있어요
  var sum = v.querySelector('.board_summary');
  var name = sum && sum.querySelector('.write') ? sum.querySelector('.write').textContent.trim() : '';
  var bodyEl = v.querySelector('.board_txt_area');
  var head = el('header', 'sf-bv-head');
  {
    var avatar = sum && sum.querySelector('.avatar img') ? '<img src="' + esc(sum.querySelector('.avatar img').getAttribute('src')) + '" alt="">' : '';
    // 모든 게시물에 작성자를 표시하고 날짜와 읽기 시간은 생략합니다.
    if (!name || name === '관리자') name = '시니어퓨처';
    if (isReview) { name = '시니어퓨처'; avatar = ''; } // (12/5 사장님) 참가자 후기는 올린 계정(이름·사진)과 상관없이 모두 시니어퓨처가 쓴 글로
    if (!avatar) avatar = '<img src="https://cdn.imweb.me/upload/S20261016dceb77aecc2e2/5500ff3d4826c.png" alt="">';
    head.innerHTML = '<nav class="sf-bv-crumb" aria-label="현재 위치"><a href="' + listHref + '">' + esc(boardName.trim()) + '</a>' + (cat ? '<span aria-hidden="true">›</span>' + (isFaq ? '<span class="is-cat">' + esc(cat) + '</span>' : '<a class="is-cat" href="' + path + '?tab=' + encodeURIComponent(cat) + '">' + esc(cat) + '</a>') : '') + '</nav><h1>' + esc(title) + '</h1>'
      + '<div class="sf-bv-by"><span class="sf-bv-avatar">' + avatar + '</span><span class="sf-bv-who"><strong>' + esc(name) + '</strong></span>'
      + '<span class="sf-bv-share"><button type="button" class="sf-bv-link" data-sf-share-link aria-label="링크 복사">🔗 링크 복사</button><button type="button" class="sf-bv-kakao" data-sf-share-kakao>카카오톡 공유</button></span></div>';
  }
  if (h1) { var bt = h1.closest('.board-title') || h1; bt.parentNode.insertBefore(head, bt); bt.classList.add('sf-bv-hide'); }
  if ((isReview || path === '/insight') && SFUI.boardNavigation) {
    var boardListLinks = [head.querySelector('.sf-bv-crumb a')].filter(Boolean);
    [].forEach.call(v.querySelectorAll('.table_bottom a[href]'), function (link) {
      if (link.textContent.trim() === '목록') boardListLinks.push(link);
    });
    SFUI.boardNavigation.detail(boardListLinks);
  }
  if (sum) sum.classList.add('sf-bv-sum');
  // (10/27) 전문가 글 본문: 첫 사진을 맨 위 큰 사진으로, '[함께한 활동]' 같은 칸 제목 → 굵은 제목, 내용 없는 칸은 제목째 빼요
  if (isExpert && bodyEl) {
    // (11/1) 전문가 칸: [자기소개] [경력사항] [함께한 활동] + 예전 이름([핵심 이력]→경력사항 · [한 줄 소개]→제목 없이 맨 앞 문장) — SFUI.experts.heads
    var EXK = !G && SFUI.experts && SFUI.experts.key;
    var HD = G ? new RegExp('^\\s*\\[\\s*(' + G.heads.map(function (h) { return h.replace(/\s+/g, '\\s*'); }).join('|') + ')\\s*\\]\\s*$')
      : new RegExp('^\\s*\\[\\s*(' + SFUI.experts.heads + ')\\s*\\]\\s*$'), cur = null, grp = [];
    var blocks = [].filter.call(bodyEl.querySelectorAll('p, h1, h2, h3, h4, li, div'), function (x) { return !x.querySelector('p, div, li, h1, h2, h3, h4'); });
    blocks.forEach(function (x) {
      var m = HD.exec(x.textContent);
      if (m) { cur = { h: x, t: m[1].replace(/\s+/g, ' '), n: [] }; grp.push(cur); } else if (cur) cur.n.push(x);
    });
    grp.forEach(function (g) {
      var has = g.n.some(function (x) { return x.querySelector('img, iframe, video') || /[^\s\-–]/.test(x.textContent); });
      if (!has) { g.n.concat([g.h]).forEach(function (x) { if (x.parentNode) x.parentNode.removeChild(x); }); return; }
      // 주소가 글자로만 있는 줄은 누를 수 있는 링크로(새 창)
      EXK && g.n.forEach(function (x) { if (!x.querySelector('a, img, iframe, video') && /https?:\/\//.test(x.textContent)) x.innerHTML = SFUI.experts.linkify(x.textContent.replace(/\s+/g, ' ').trim()); });
      var k = EXK ? EXK(g.t) : '';
      if (k === '함께한활동') g.n.forEach(function (x) { x.classList.add('sf-exv-activity'); });
      if (k === '한줄소개') { g.n.forEach(function (x) { x.classList.add('sf-exv-lead'); }); g.h.parentNode.removeChild(g.h); return; }
      var h = el('h3', 'sf-exv-h'); h.textContent = k ? SFUI.experts.label[k] : g.t; g.h.parentNode.replaceChild(h, g.h);
    });
    var pimg = bodyEl.querySelector('img');
    if (pimg) { pimg.classList.add('sf-exv-photo'); (pimg.closest('p') || pimg).classList.add('sf-exv-ph'); }
    else bodyEl.insertAdjacentHTML('afterbegin', '<p class="sf-exv-ph"><span class="sf-exv-ini" style="' + SFUI.experts.tile(title, 0) + '">' + esc(title.charAt(0)) + '</span></p>');
  }
  // (12/24) 글에 사진이 없는 후기: 목록과 같은 사진을 다른 후기처럼 맨 위에
  var rvPh = isReview && bodyEl && !bodyEl.querySelector('img') && SFUI.reviewPhoto[new URLSearchParams(location.search).get('idx')];
  if (rvPh) (bodyEl.querySelector('p') || bodyEl).insertAdjacentHTML('beforebegin', '<p><img class="fr-fil fr-dib" src="' + rvPh + '" alt=""></p>');
  // (12/24) 원본이 작은 사진도 다른 후기처럼 칸을 꽉 채워요. 성욱님(핍티식스) 사진은 원본 위쪽에 흰 조각이 섞여 있어 윗부분만 가려요
  if (isReview && bodyEl) [].forEach.call(bodyEl.querySelectorAll('img'), function (m) {
    m.style.width = '100%';
    if (/9186cb4bfe79d/.test(m.src)) m.style.cssText += ';aspect-ratio:631/568;object-fit:cover;object-position:50% 100%';
  });
  // (10/28) 수강평 본문 마지막 'OO님 (소속)' 줄 → 서명 모양
  if (isReview && bodyEl && SFUI.rvSign) {
    var lines = [].filter.call(bodyEl.querySelectorAll('p, div'), function (x) { return !x.querySelector('p, div') && x.textContent.trim(); });
    var last = lines[lines.length - 1];
    if (last && SFUI.rvSign.line(last.textContent.replace(/^\s*\d+\s*기\s*·\s*/, ''))) last.classList.add('sf-rv-sign');
  }
  // 본문: #태그 문단 → 칩
  if (bodyEl) {
    [].forEach.call(bodyEl.querySelectorAll('p'), function (p) {
      var t = p.textContent.trim();
      if (/^(#[^\s#]+\s*)+$/.test(t)) {
        p.className = 'sf-bv-tags';
        p.innerHTML = t.split(/\s+/).map(function (x) { return '<a href="/search?keyword=' + encodeURIComponent(x.slice(1)) + '">' + esc(x) + '</a>'; }).join('');
      }
    });
  }
  var after = bodyEl ? bodyEl.nextSibling : null;
  function insertAfterBody(node) { if (bodyEl) bodyEl.parentNode.insertBefore(node, after); }
  {
    insertAfterBody(el('div', 'sf-bv-shareline', '<span>이 글이 도움이 됐다면 공유해 주세요</span><button type="button" class="sf-bv-link" data-sf-share-link aria-label="링크 복사">🔗</button><button type="button" class="sf-bv-kakao" data-sf-share-kakao>카카오톡 공유</button>'));
    // 예시 상품 번호로 후기와 강의를 연결하지 않아요. 실제 연결 정보가 없으면 공개 교육 목록으로 안내해요.
    if (!isNotice && !isExpert) {
      var cl = el('a', 'sf-bv-course', '<span><small>시니어퓨처 교육</small><strong>모집 중인 교육을 확인해 보세요</strong></span><b>교육 둘러보기</b>');
      cl.href = '/course';
      insertAfterBody(cl);
    }
    // 아래 카드: 같은 게시판 목록에서 가져오기
    var idx = new URLSearchParams(location.search).get('idx');
    if (!isNotice && !isReview) fetch(path + '/' + (/preview_mode=1/.test(location.search) ? '?preview_mode=1' : ''), { credentials: 'same-origin' }).then(function (r) { return r.text(); }).then(function (t) {
      var d = new DOMParser().parseFromString(t, 'text/html');
      if (isExpert) { // (10/27) 다른 전문가: 예전 위젯 순서로 이 글 다음 5명(사진 1:1 · 이름 소속 · 함께한 활동)
        var EX = SFUI.experts, all = G ? SFUI.galCards(G, d) : EX.sort([].map.call(d.querySelectorAll('._post_item_wrap'), EX.card).filter(Boolean)), me = -1;
        all.forEach(function (c, i) { if (String(c.idx) === String(idx)) me = i; });
        var limit = G ? 4 : 5;
        var pick = []; for (var k = 1; k < all.length && pick.length < limit; k++) pick.push(all[(me + k + all.length) % all.length]);
        if (me < 0) pick = all.slice(0, limit);
        if (!pick.length) return;
        var xs = el('section', 'sf-bv-more sf-bv-more--ex', '<div class="sf-bv-more__in"><h2>' + (G ? G.more : '다른 전문가') + '</h2><ul class="sf-bv-more__list is-5">' + pick.map(function (c, i) {
          var href = G ? path + '/?bmode=view' + AMP + 'idx=' + c.idx : EX.url(c.idx), sub = G ? c.line : c.act;
          return '<li><a href="' + esc(href) + '"><span class="sf-bv-more__th">' + (c.img ? '<img src="' + esc(c.img) + '" alt="" loading="lazy">' : '<span class="sf-exv-ini" style="' + EX.tile(c.name, i) + '">' + esc(c.name.charAt(0)) + '</span>') + '</span><strong>' + esc(c.title) + '</strong>' + (sub ? '<p>' + esc(sub) + '</p>' : '') + '</a></li>';
        }).join('') + '</ul></div>');
        var wx = v.closest('[id^="w20"]') || v;
        wx.parentNode.insertBefore(xs, wx.nextSibling);
        return;
      }
      var cards =[].slice.call(d.querySelectorAll('._post_item_wrap')).map(function (c) {
        var a = c.querySelector('a[href*="idx="]'), img = c.querySelector('img'), tt = c.querySelector('.title'), em = tt && tt.querySelector('em:not(.notice-block):not(.addon-badge)');
        var tx = c.querySelector('.text'), dt = c.querySelector('.date');
        var tc = tt ? tt.cloneNode(true) : null;
        if (tc) [].forEach.call(tc.querySelectorAll('em, .icons, .addon-badge'), function (x) { x.remove(); });
        var ttl = tc ? tc.textContent.replace(/\s+/g, ' ').trim() : '';
        return a && { href: a.getAttribute('href'), img: (function () { var cw = c.querySelector('.card_wrapper'), m = cw && /url\(["']?([^"')]+)/.exec(cw.getAttribute('style') || ''); return m ? m[1] : img && (img.getAttribute('src') || img.getAttribute('data-src')); })(), cat: em ? em.textContent.trim() : '', title: ttl, text: tx ? tx.textContent.trim() : '', date: dt ? dt.textContent.trim() : '' };
      }).filter(function (c) { return c && c.href.indexOf('idx=' + idx) < 0 && c.title; }).slice(0, 4);
      if (!cards.length) return;
      var sec = el('section', 'sf-bv-more', '<div class="sf-bv-more__in"><h2>함께 읽으면 좋은 글</h2><ul class="sf-bv-more__list">' + cards.map(function (c) {
        return '<li><a href="' + esc(c.href) + '"><span class="sf-bv-more__th">' + (c.img ? '<img src="' + esc(c.img) + '" alt="" loading="lazy">' : '') + '</span>' + (c.cat ? '<small>' + esc(c.cat) + '</small>' : '') + '<strong>' + esc(c.title) + '</strong><p>' + esc(c.text) + '</p><time>' + esc(c.date) + '</time></a></li>';
      }).join('') + '</ul></div>');
      var widget = v.closest('[id^="w20"]') || v;
      widget.parentNode.insertBefore(sec, widget.nextSibling);
      if (SFUI.init) SFUI.init(sec);
    }).catch(function () {});
    // 읽기 진행 막대
    var bar = el('div', 'sf-bv-progress'); bar.setAttribute('aria-hidden', 'true'); document.body.appendChild(bar);
    var onScroll = function () {
      var r = v.getBoundingClientRect(), total = r.height - innerHeight * 0.6, done = Math.min(1, Math.max(0, -r.top / (total > 0 ? total : 1)));
      bar.style.transform = 'scaleX(' + done + ')';
    };
    addEventListener('scroll', onScroll, { passive: true }); onScroll();
  }
  // (10/28) 빈 댓글 줄(좋아요·댓글 0 · 댓글 입력칸)은 인사이트처럼 모든 글 보기에서 숨겨요(전문가·수강평·공지)
  var cmt = v.querySelector('.comment_section'); if (cmt) cmt.classList.add('sf-bv-hide');
  // 이전/다음 글 줄 이름
  [].forEach.call(v.querySelectorAll('.list_tap a'), function (a, i) {
    if (!a.querySelector('.sf-bv-pn')) a.insertAdjacentHTML('afterbegin', '<span class="sf-bv-pn">' + (a.querySelector('.icon-arrow-up') ? '이전 글' : '다음 글') + '</span>');
  });
  if (SFUI.init) SFUI.init(head);
  var sl = v.querySelector('.sf-bv-shareline'); if (sl && SFUI.init) SFUI.init(sl);
})
