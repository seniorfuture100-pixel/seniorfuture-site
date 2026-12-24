// 사이트 기준(10/22): 예전 원본에 같은 코드가 없어 사이트에 올라가 있는 코드를 풀어 씀
(function() {
  var t, e = window.SF_SITE || {};
  function n(t, e) {
    return (e || document).querySelector(t);
  }
  function a(t, e) {
    return [].slice.call((e || document).querySelectorAll(t));
  }
  function r(t) {
    var e = document.createElement("div");
    return e.textContent = t, e.innerHTML;
  }
  // Imweb paginates in groups. The arrow after the last numbered link is the next group.
  function nextBoardPage(board, page) {
    var links = a('.pagination a[href]', board);
    for (var j = 0; j < links.length; j++) {
      var link = new URL(links[j].getAttribute('href'), location.href);
      if (link.origin === location.origin && link.pathname.replace(/\/$/, '') === location.pathname.replace(/\/$/, '') &&
          Number(link.searchParams.get('page')) === page + 1) {
        if (new URLSearchParams(location.search).has('preview_mode')) link.searchParams.set('preview_mode', '1');
        return link;
      }
    }
    return null;
  }
  function collectBoard(board, list, append, progress, firstUrl) {
    var page = firstUrl ? 0 : Number(new URLSearchParams(location.search).get('page')) || 1;
    var firstPage = page <= 1, next = firstUrl || nextBoardPage(board, page), seen = Object.create(null), started = false;
    var status = document.createElement('div'), retry = document.createElement('button');
    var stopped = false, timer, controller = window.AbortController && new AbortController();
    var pending = false, label = document.createElement('span');
    status.className = 'sf-board-progress';
    status.setAttribute('aria-live', 'polite');
    retry.type = 'button'; retry.textContent = '다시 불러오기'; retry.hidden = true;
    status.appendChild(label); status.appendChild(retry);
    list.parentNode.insertBefore(status, list.nextSibling);
    function cardId(card) {
      var link = n('a.post_link_wrap[href*="idx="]', card);
      return link && new URL(link.getAttribute('href'), location.href).searchParams.get('idx');
    }
    if (!firstUrl) a('._card_wrap', list).forEach(function (card) { var id = cardId(card); if (id) seen[id] = true; });
    if (firstPage && next) board.setAttribute('data-sf-continuous', '');
    function update(failed) {
      status.hidden = !next;
      label.textContent = failed ? '목록을 불러오지 못했습니다. ' : next && started ? '글을 불러오는 중…' : '';
      retry.hidden = !failed;
      if (failed && !firstUrl) board.removeAttribute('data-sf-continuous');
      progress(!!next);
    }
    function load() {
      if (stopped || !next || pending || !list.isConnected) return;
      started = pending = true;
      update(false);
      var since = Date.now(), url = next.href;
      fetch(url, { credentials: 'same-origin', signal: controller ? controller.signal : undefined }).then(function (response) {
        if (!response.ok) throw Error('board ' + response.status);
        return response.text();
      }).then(function (html) {
        if (stopped || !list.isConnected) return;
        var doc = new DOMParser().parseFromString(html, 'text/html');
        var source = n('[data-widget-type="board"] .list-style', doc);
        if (!source) {
          // An empty Imweb grid can omit its list container.
          var emptyBoard = n('[data-widget-type="board"]', doc);
          if (page === 0 && emptyBoard && /^0$/.test((n('.board-head header em', emptyBoard) || {}).textContent || '')) {
            append(document.createDocumentFragment(), true);
            next = null; pending = false; update(false); return;
          }
          throw Error('board list unavailable');
        }
        var sourceBoard = source.closest('[data-widget-type="board"]');
        var active = n('.pagination .active', sourceBoard);
        if (active && Number(active.textContent.trim()) && Number(active.textContent.trim()) !== page + 1) throw Error('wrong board page');
        var fragment = document.createDocumentFragment();
        a('._card_wrap', source).forEach(function (card) {
          var id = cardId(card);
          if (!id || seen[id] || n('.card.secret', card)) return;
          if (/^\/review/.test(location.pathname) && (SFUI.reviewHide || {})[id]) return;
          var copy = document.importNode(card, true);
          copy.style.display = '';
          a('img[data-src]', copy).forEach(function (img) {
            img.loading = 'lazy';
            if (!img.getAttribute('src') || /blank|^data:/.test(img.getAttribute('src'))) img.src = img.getAttribute('data-src');
          });
          fragment.appendChild(copy); seen[id] = true;
        });
        if (fragment.firstChild || page === 0) append(fragment, page === 0);
        page++;
        next = nextBoardPage(sourceBoard, page);
        pending = false;
        if (firstPage) board.setAttribute('data-sf-continuous', '');
        update(false);
        if (next) timer = setTimeout(load, Math.max(0, 1500 - (Date.now() - since)));
      }).catch(function () { pending = false; if (!stopped && list.isConnected) update(true); });
    }
    retry.addEventListener('click', load);
    update(false);
    function start() { if (!started) load(); }
    start.stop = function () {
      stopped = true;
      clearTimeout(timer);
      if (controller) controller.abort();
      status.remove();
    };
    return start;
  }
  function rafOnce(f) {
    var b = 0;
    return function() {
      b || (b = 1, requestAnimationFrame((function() {
        b = 0, f();
      })));
    };
  }
  (t = document.getElementById("sf-patch-css")) && t.textContent.indexOf("r3-early-shop") < 0 && (t.textContent += " /*r3-early-shop*/.iw-shop-card[data-kind] .iw-shop-product-summary{display:none!important}");
  var s = {
    base: 10,
    byIdx: {}
  }, i = window.MEMBER_HASH ? "P" + String(window.MEMBER_HASH).slice(0, 7).toUpperCase() : null;
  var o, c, l = new URLSearchParams(location.search).get("idx");
  window.SF_SHARE = Object.assign({}, window.SF_SHARE || {}, {
    member: i,
    rate: (o = l, c = s.byIdx[o], (null == c ? s.base : c) + "%")
  });
  function d(t) {
    a("._post_item_wrap .card-summary", t).forEach((function(t) {
      if (!t.getAttribute("data-r3-meta")) {
        t.setAttribute("data-r3-meta", "1");
        var e = t.closest("._post_item_wrap"), n = t.querySelector(".writer"), a = t.querySelector(".date");
        if (n) {
          var r = e ? e.textContent : "", s = n.textContent.trim();
          n.textContent = /정동호 대표 칼럼/.test(r) ? "정동호 대표" : !s || /관리자|admin/i.test(s) ? "시니어퓨처" : s;
        }
        if (a) {
          var i = (a.getAttribute("title") || "").match(/(\d{4})-(\d{2})-(\d{2})/);
          i && (a.textContent = i[1] + "." + i[2] + "." + i[3]);
        }
      }
    }));
  }
  SFUI.register("r3ShareText", (function() {
    a(".sf-pv-share").forEach((function(t) {
      if (SFUI.once(t, "R3RATE")) {
        var e = t.firstElementChild;
        if (e && "BUTTON" !== e.tagName) {
          t.classList.add("r3-rsh");
          var a = n(".sf-pv-share__btn", t);
          a && (a.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 13.5a4 4 0 0 0 5.7.3l3-3a4 4 0 0 0-5.7-5.6l-1.2 1.1"/><path d="M14 10.5a4 4 0 0 0-5.7-.3l-3 3a4 4 0 0 0 5.7 5.6l1.1-1.1"/></svg><span>링크 복사</span>', 
          a.setAttribute("aria-label", "내 추천 링크 복사")), e.className = "r3-rsh__t", e.innerHTML = '<i class="r3-rsh__coin" aria-hidden="true">P</i><div><strong>친구에게 추천하고 적립금 받기</strong><a class="r3-rsh__more" href="/partners">어떻게 받나요? 자세히 보기 ›</a></div>';
        }
      }
    }));
  })), SFUI.register("r3Footer", (function() {
    var t = n(".sf-ft");
    if (t && SFUI.once(t, "R3")) {
      var a = e.channels || [], s = n(".sf-ft-sns", t);
      if (s && s.remove(), a.length) {
        var i = document.createElement("nav");
        i.className = "r3-ft-ch", i.setAttribute("aria-label", "시니어퓨처 채널"), i.innerHTML = a.map((function(t) {
          return '<a href="' + t[1] + '" target="_blank" rel="noopener">' + r(t[0]) + "</a>";
        })).join(""), t.appendChild(i);
      }
      var o = e.company;
      if (o) {
        var c = document.createElement("p");
        // (10/31) 전자상거래법 권장: 공정위 '사업자정보 확인' 링크(PG·간편결제 심사에서도 봐요)
        // (12/8 사장님) '사업자정보 확인' 링크 뺌
        c.className = "r3-ft-co", c.innerHTML = [ r(o.name), "대표 " + r(o.ceo), "사업자등록번호 " + r(o.biz),"통신판매업신고 " + r(o.report), "소재지 " + r(o.addr), "개인정보관리책임자 " + r(o.ceo), "호스팅제공자 (주)아임웹", "대표번호 : " + r(o.tel || ""), '<a href="mailto:' + o.mail + '">' + r(o.mail) + "</a>" ].map((function(t) {
          return "<span>" + t + "</span>";
        })).join('<i aria-hidden="true">·</i>'), t.appendChild(c);
      }
    }
  })), SFUI.register("r3ReviewFlow", (function() {
    var t = n(".sf-home-review [data-sf-carousel]");
    if (t && SFUI.once(t, "R3Flow")) {
      var e = n("[data-sf-track]", t);
      // (10/26) 홈 후기: 수강평에 올린 참가자 후기 중 10개(기수 고르게)로 채우고, 카드별 '후기 더 보기' 없이 제목 옆에 CTA 하나
      var q = function(x) {
        return String(x == null ? "" : x).replace(/[&<>"]/g, (function(c) {
          return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
        }));
      }, D = SFUI.reviewData || [], P = [ 0, 2, 4, 6, 9, 11, 17, 22, 24, 29 ].map((function(i) {
        return D[i];
      })).filter(Boolean);
      e && P.length && (e.innerHTML = P.map((function(v) {
        return '<a class="sf-review" href="/review/?bmode=view&idx=' + v[3] + '"><span class="sf-review__course">' + q(v[0]) + '</span><span class="sf-review__top"><img class="sf-review__thumb" src="' + q(v[4]) + '" alt="" loading="lazy"><span class="sf-review__quote">' + q(v[1]) + '</span></span><span class="sf-review__body">' + q(v[2]) + "</span></a>";
      })).join(""));
      var h = n(".sf-sec-head", t);
      if (h && !n(".sf-sec-more", h)) {
        var m = document.createElement("a");
        m.className = "sf-sec-more", m.href = "/review", m.innerHTML = '후기 더 보기<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>';
        var g = n(".sf-sec-arrows", h);
        g ? h.insertBefore(m, g) : h.appendChild(m);
      }
      if (e && !(e.children.length < 2)) {
        var r = [].slice.call(e.children), s = document.createElement("div");
        s.className = "r3-flow";
        var i = document.createElement("div");
        i.className = "r3-flow__row", r.forEach((function(t) {
          i.appendChild(t);
        }));
        var o = r.slice();
        s.appendChild(i), e.parentNode.insertBefore(s, e.nextSibling);
        for (var c = function() {
          return i.scrollWidth;
        }; c() < 1.2 * window.innerWidth && o.length < 40; ) r.forEach((function(t) {
          var e = t.cloneNode(!0);
          e.setAttribute("aria-hidden", "true"), a("a", e).forEach((function(t) {
            t.setAttribute("tabindex", "-1");
          })), i.appendChild(e), o.push(e);
        }));
        o.forEach((function(t) {
          var e = t.cloneNode(!0);
          e.setAttribute("aria-hidden", "true"), a("a", e).forEach((function(t) {
            t.setAttribute("tabindex", "-1");
          })), i.appendChild(e);
        }));
        var l = parseFloat(getComputedStyle(i).columnGap) || 0, d = (c() + l) / 2;
        // (12/24) 옆으로 흐르는 카드는 lazy 사진이 화면에 들어온 뒤에야 받아져 빈칸으로 보였어요 → 띠가 가까워지면 한꺼번에 받아요
        var ph = new IntersectionObserver((function(x) {
          x.some((function(y) { return y.isIntersecting; })) && (ph.disconnect(), a("img", i).forEach((function(m) { m.loading = "eager"; })));
        }), { rootMargin: "1200px 0px" });
        ph.observe(s);
        e.style.display = "none", a("[data-sf-prev], [data-sf-next], [data-sf-pager]", t).forEach((function(t) {
          t.style.display = "none";
        })), t.removeAttribute("data-autoplay");
        var u, f = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches, p = 0, m = !1, h = 0;
        if (s.addEventListener("touchstart", b, {
          passive: !0
        }), s.addEventListener("touchend", _, {
          passive: !0
        }), s.addEventListener("pointerdown", b), s.addEventListener("mouseenter", b), s.addEventListener("mouseleave", _), 
        s.addEventListener("focusin", b), s.addEventListener("focusout", _), s.addEventListener("scroll", (function() {
          m && (s.scrollLeft >= d ? s.scrollLeft -= d : s.scrollLeft <= 0 && (s.scrollLeft += d), 
          p = s.scrollLeft, u && _());
        }), {
          passive: !0
        }), !f) {
          var g = !0;
          "IntersectionObserver" in window && new IntersectionObserver((function(t) {
            g = t[0].isIntersecting;
          })).observe(s), function t(e) {
            h && !m && !document.hidden && g && ((p += 72 * Math.min(.05, (e - h) / 1e3)) >= d && (p -= d),
            s.scrollLeft = p), h = e, requestAnimationFrame(t);
          }(0);
        }
      }
    }
    function b() {
      m = !0, clearTimeout(u), u = 0;
    }
    // (12/5 사장님) 휴대폰에서 후기를 넘기면 흔들렸어요 — 손을 떼자마자 자동 흐름이 다시 돌아 손으로 민 관성과 부딪혔어요 → 멈춘 뒤 1.5초 지나면 다시 흘러요
    function _() {
      clearTimeout(u), u = setTimeout((function() {
        u = 0, m = !1, p = s.scrollLeft;
      }), 1500);
    }
  })), SFUI.register("r3InsightAll", (function() {
    if (!/^\/insight\/?$/.test(location.pathname) || new URLSearchParams(location.search).has('bmode')) return;
    var group = n('[data-sf-board-filter]'), board = n('[data-widget-type="board"]');
    var list = board && n('.list-style', board);
    if (!group || !list || !SFUI.once(group, 'R3All')) return;
    // These are Imweb board category IDs. Its filtered page 1 is the source of
    // truth even when the unfiltered first page contains no posts in the tab.
    var ids = { '전문가 인사이트':'z2u1030086', '기업 사례 분석':'74GT5278K4', '트렌드':'10N01842v4', '뉴스레터':'Ty3qB623He' };
    var query = new URLSearchParams(location.search);
    var active, loader, watcher, visibleCount = 0, empty = n('#sf-board-empty');
    var restore = SFUI.boardNavigation && SFUI.boardNavigation.list(list);
    function categoryOf(item) {
      var tag = n('.title em:not(.notice-block):not(.addon-badge)', item);
      return tag ? tag.textContent.trim() : '';
    }
    function mark(container) {
      a('._post_item_wrap', container).forEach(function (item) {
        var wrapper = item.closest('._card_wrap');
        var show = !n('.card.secret', item) && (active === 'all' || active === categoryOf(item));
        item.classList.toggle('sf-hidden', !show);
        wrapper.toggleAttribute('data-sf-filtered-out', !show);
        if (show) visibleCount++;
      });
    }
    function progress(more) {
      board.classList.toggle('sf-insight-loading', more);
      group.setAttribute('data-sf-total', active + ':' + visibleCount);
      a('.r2-count').forEach(function (el) { el.textContent = more ? '' : visibleCount + '개의 글'; });
      if (empty) empty.hidden = more || visibleCount > 0;
      if (restore && (visibleCount || !more)) restore(!more);
    }
    function select(category, firstUrl) {
      if (watcher) watcher.disconnect();
      if (loader) loader.stop();
      board.removeAttribute('data-sf-continuous');
      active = category;
      visibleCount = 0;
      mark(list);
      loader = collectBoard(board, list, function (fragment, replace) {
        SFUI.insightTitles(fragment);
        d(fragment);
        if (replace) { list.textContent = ''; visibleCount = 0; }
        mark(fragment);
        list.appendChild(fragment);
      }, progress, firstUrl);
      var last = a('._card_wrap', list).pop();
      if (firstUrl || active !== 'all' || !last || !window.IntersectionObserver || (history.state && history.state.sfInsightReturn)) {
        loader();
      } else {
        watcher = new IntersectionObserver(function (entries) {
          if (entries[0].isIntersecting) { watcher.disconnect(); loader(); }
        }, {rootMargin:'800px 0px'});
        watcher.observe(last);
      }
    }
    function firstPage(category) {
      var url = new URL(location.href);
      url.searchParams.delete('tab');
      url.searchParams.delete('page');
      // A pagination link can carry the previous page in its encoded q.
      if (url.searchParams.has('q')) url.searchParams.set('page', '1');
      if (ids[category]) url.searchParams.set('category', ids[category]);
      else url.searchParams.delete('category');
      return url;
    }
    group.sfApplyCategory = function () {
      var tab = n('[data-cat].is-active', group);
      var category = tab && ids[tab.dataset.cat] ? tab.dataset.cat : 'all';
      var target = firstPage(category);
      if (category !== active) select(category, target);
      return target;
    };
    var nativeCategory = Object.keys(ids).filter(function (key) { return ids[key] === query.get('category'); })[0] || 'all';
    var initial = ids[query.get('tab')] ? query.get('tab') : nativeCategory;
    a('[data-cat]', group).forEach(function (tab) {
      var on = tab.dataset.cat === initial;
      tab.classList.toggle('is-active', on);
      tab.setAttribute('aria-selected', String(on));
    });
    select(initial, initial === nativeCategory ? null : firstPage(initial));
  })), SFUI.register("r3InsightMeta", (function() {
    d(document), setTimeout((function() {
      d(document);
    }), 800), setTimeout((function() {
      d(document);
    }), 2500);
  })), function() {
    function t() {
      document.querySelector(".sf-nav-edu .sf-navdrop:not(.sf-hidden)") && a(".sf-nav-edu").forEach((function(t) {
        var e = t.querySelector(".sf-navdrop"), n = t.querySelector("a");
        e && e.classList.add("sf-hidden"), n && n.setAttribute("aria-expanded", "false");
      }));
    }
    window.addEventListener("wheel", t, {
      passive: !0
    }), window.addEventListener("scroll", t, {
      passive: !0
    }), window.addEventListener("touchmove", t, {
      passive: !0
    });
  }();
  var u = '.r3-live-at{position:absolute;left:12px;top:12px;z-index:2;display:inline-flex;align-items:center;gap:6px;height:28px;padding:0 12px 0 10px;border-radius:999px;background:#fff;box-shadow:0 1px 4px rgba(0,0,0,.12);color:#1a1c20;font:700 13px/1 Pretendard,"Noto Sans KR",sans-serif;letter-spacing:-.01em;white-space:nowrap;pointer-events:none}.r3-live-at i{width:8px;height:8px;border-radius:50%;background:#ff3b30}[data-sf-live] [data-sf-live-btn]{display:flex!important;align-items:center;justify-content:center;height:36px!important;min-height:0!important;margin-top:16px;padding:0 12px!important;border:1px solid #d5d9e0!important;border-radius:6px!important;background:#fff!important;box-shadow:none!important;color:#1a1c20!important;font:600 14px/1 Pretendard,"Noto Sans KR",sans-serif!important;text-decoration:none!important;transition:background .15s ease,border-color .15s ease}[data-sf-live]>.iw-shop-body{margin-bottom:16px!important}[data-sf-live] [data-sf-live-btn]:hover{background:#f7f8fa!important;border-color:#c4c9d2!important}[data-sf-live][data-status="live"] [data-sf-live-btn]{background:#ff6f0f!important;border-color:#ff6f0f!important;color:#fff!important}[data-sf-live][data-status="ended"] [data-sf-live-btn],[data-sf-live] [data-sf-live-btn].is-replay{background:#f2f3f6!important;border-color:#f2f3f6!important;color:#4b5060!important}@media (min-width:768px) and (max-width:1024px){[data-sf-live] [data-sf-live-btn]{height:52px!important;min-height:52px!important}}@media (max-width:767px){[data-sf-live] [data-sf-live-btn]{height:44px!important;min-height:44px!important}.sf-shop.sf-shop--list.sf-shop--live .iw-shop-grid.iw-shop-grid,.sf-shop.sf-shop--list.sf-shop--meet .iw-shop-grid.iw-shop-grid{grid-auto-flow:row!important;grid-template-columns:repeat(2,minmax(0,1fr))!important;grid-auto-columns:auto!important;gap:24px 12px!important;overflow:visible!important;margin:0!important;padding:0!important}.sf-shop--live .iw-shop-product-name,.sf-shop--meet .iw-shop-product-name{font-size:15px!important}.r3-live-at{left:8px;top:8px;bottom:auto;height:24px;gap:4px;padding:0 8px;font-size:11px}.r3-live-at i{width:6px;height:6px}.sf-shop--list .r3-live-at{left:6px;top:6px;bottom:auto;height:22px;gap:4px;padding:0 8px 0 7px;font-size:11px}.sf-shop--list .r3-live-at i{width:6px;height:6px}}', f = [ "일", "월", "화", "수", "목", "금", "토" ], p = /\s*\[(?:(\d{4})[\/.\-])?(\d{1,2})[\/.\-](\d{1,2})\s+(\d{1,2}):(\d{2})\]\s*$/;
  function m(t) {
    var e = new Date, n = t[1] ? +t[1] : e.getFullYear(), a = new Date(n, +t[2] - 1, +t[3], +t[4], +t[5]);
    return !t[1] && a.getTime() < e.getTime() - 15552e6 && a.setFullYear(n + 1), isNaN(a.getTime()) ? null : a;
  }
  function h(t) {
    if (!t) return null;
    if (void 0 !== t.__r3d) return t.__r3d;
    for (var e, n = document.createTreeWalker(t, NodeFilter.SHOW_TEXT), a = [], r = null; e = n.nextNode(); ) a.push(e);
    for (var s = a.length - 1; s >= 0; s--) {
      var i = a[s].nodeValue.match(p);
      if (i) {
        r = m(i), a[s].nodeValue = a[s].nodeValue.replace(p, "");
        break;
      }
      if (a[s].nodeValue.trim()) break;
    }
    return t.__r3d = r, r;
  }
  if (window.__sfFixDay = function(t) {
    var e = t && t.start && t.date ? Date.parse(t.start) : NaN;
    if (isNaN(e)) return t;
    var n, a = {};
    for (n in t) a[n] = t[n];
    return a.date = String(t.date).replace(/\(\s*[일월화수목금토]\s*\)/, "(" + "일월화수목금토".charAt(new Date(e + 324e5).getUTCDay()) + ")"), 
    a;
  }, window.SFUI && SFUI.shopItems && !SFUI.shopItems.__r3) {
    var v = SFUI.shopItems;
    SFUI.shopItems = function() {
      var t = v(), e = new URLSearchParams(location.search).get("idx"), n = document.querySelector(".goods_form_wrap .view_tit, .view_tit"), a = e && h(n);
      if (a) {
        // (10/27) 코드 표에 없는 새 상품: 상품명 일시가 있으면 라이브로 보되, 커뮤니티 주소면 모임(모임 안내에 일시·마감)
        var r, s = {}, i = t[e] || {
          type: /^\/community/.test(location.pathname) ? "meet" : "live"
        };
        for (r in i) s[r] = i[r];
        s.start = a.toISOString(), s.deadline = s.start, s.end = new Date(a.getTime() + 36e5).toISOString(), 
        t[e] = s;
      }
      for (var o in t) t[o] = window.__sfFixDay(t[o]);
      return t;
    }, SFUI.shopItems.__r3 = 1;
  }
  function g(t) {
    var e = h(t.querySelector(".iw-shop-product-name, span.iw-card-name-link, .sf-ccard__body strong"));
    if (e) return function(t, e) {
      var n = e.toISOString();
      if (t.getAttribute("data-start") === n) return !1;
      delete t.dataset.sfuiBoundLive, t.removeAttribute("data-status"), t.__r3changed = !0, 
      t.setAttribute("data-start", n), t.setAttribute("data-deadline", n), t.setAttribute("data-end", new Date(e.getTime() + 36e5).toISOString());
    }(t, e), e;
    var n = null;
    if (a("[data-at]", t).forEach((function(t) {
      var e = (t.getAttribute("data-at-kind") || "") + " " + t.className;
      !n && /end|close|finish/i.test(e) && (n = t.getAttribute("data-at"));
    })), n && !isNaN(Date.parse(n)) && t.getAttribute("data-start") !== n) {
      var r = Date.parse(n);
      t.setAttribute("data-start", n), t.setAttribute("data-deadline", n), t.setAttribute("data-end", new Date(r + 36e5).toISOString());
    }
    var s = Date.parse(n || t.getAttribute("data-start") || "");
    return isNaN(s) ? null : new Date(s);
  }
  function b(t) {
    var e = !1;
    a("[data-sf-live]", t).forEach((function(t) {
      t.__r3changed && (e = !0, t.__r3changed = !1);
      var n = g(t);
      if (n) {
        var a = t.querySelector(".sf-ccard__thumb, .iw-shop-media, .iw-card-thumb-link");
        if (a) {
          var r = a.querySelector(".r3-live-at");
          r || ((r = document.createElement("span")).className = "r3-live-at", r.setAttribute("aria-label", "라이브 시작"), 
          a.style.position = a.style.position || "relative", a.appendChild(r));
          var s = function(t) {
            var e = function(t) {
              return (t < 10 ? "0" : "") + t;
            };
            return e(t.getMonth() + 1) + "." + e(t.getDate()) + " (" + f[t.getDay()] + ") " + e(t.getHours()) + ":" + e(t.getMinutes());
          }(n);
          r.textContent !== s && (r.innerHTML = '<i aria-hidden="true"></i>' + s), t.__r3changed && (e = !0, 
          t.__r3changed = !1);
        }
      }
    })), e && SFUI.init(t);
  }
  SFUI.register("r3NameTime", (function() {
    h(document.querySelector(".view_tit")), document.title = document.title.replace(/\s*\[(?:\d{4}[\/.\-])?\d{1,2}[\/.\-]\d{1,2}\s+\d{1,2}:\d{2}\](?=\s*(?:[:|]|$))/, "");
  })), SFUI.register("r3Live", (function() {
    if (!n("#r3-live-css")) {
      var t = document.createElement("style");
      t.id = "r3-live-css", t.textContent = u, document.head.appendChild(t);
    }
    b(document);
    var e = 0;
    !function t() {
      a("div.js-custom-widget-container").forEach((function(t) {
        var e = t.shadowRoot;
        if (e) {
          if (!e.getElementById("r3-live-css")) {
            var n = document.createElement("style");
            n.id = "r3-live-css", n.textContent = u, e.appendChild(n);
          }
          b(e), a(".iw-shop-product-name, span.iw-card-name-link", e).forEach(h);
        }
      })), ++e < 40 && setTimeout(t, 250);
    }();
  })), SFUI.register("r3Crumb", (function() {
    var t = n('.sf-pv-crumb [aria-current="page"]'), e = n(".sf-pv .view_tit");
    if (t && e) {
      var r = e.cloneNode(!0);
      a('.ns-icon, img, i, [class*="badge"]', r).forEach((function(t) {
        t.remove();
      }));
      var s = r.textContent.replace(/\s+/g, " ").trim();
      s && (t.textContent = s);
    }
  }));
  function _() {
    var t = document.getElementById("doz_footer_wrap");
    if (t) {
      var e = a(".section_wrap").filter((function(e) {
        return !t.contains(e) && !e.closest("#doz_header_wrap") && e.getBoundingClientRect().height;
      })), n = e[e.length - 1];
      // 10/25: 우리 위젯(.sf-scope)으로 만든 페이지는 위젯이 아래 여백까지 스스로 정해요 → 아임웹 섹션 아래 여백 0(크기 바꿀 때 흰 띠 안 생기게)
      // (10/26) 교육·라이브·커뮤니티·인사이트 목록 칸은 CSS(qa/07) 한 곳에서 여백을 정해요 → JS는 손대지 않음(열 때 푸터가 조금씩 올라가던 것)
      if (n && n.querySelector('.js-custom-widget-container, [data-widget-type="board"]')) {
        n.style.removeProperty("padding-bottom"), n.style.removeProperty("margin-bottom");
        return;
      }
      // (12/9) 로그인·회원가입 칸은 CSS(patch/50)가 아래 여백을 정해요 → 여기서 0·41px로 바꾸면 다른 화면에서 넘어올 때 푸터가 움직였어요
      if (n && n.querySelector(".sf-auth")) {
        n.style.removeProperty("padding-bottom"), n.style.removeProperty("margin-bottom");
        return;
      }
      if (n && n.querySelector(".sf-scope")) {
        n.style.setProperty("padding-bottom", "0px", "important"), n.style.setProperty("margin-bottom", "0px", "important");
        return;
      }
      if (n) {
        var r = t.getBoundingClientRect().top, s = document.documentElement.clientWidth, i = function(t, e, n) {
          var a = 0, r = getComputedStyle(document.body).backgroundColor;
          return n.forEach((function n(s) {
            [].forEach.call(s.querySelectorAll("*"), (function(s) {
              if (!t.contains(s) && !s.closest("#doz_header_wrap")) {
                s.shadowRoot && n(s.shadowRoot);
                var i = s.getBoundingClientRect();
                if (i.height && i.width && !(i.bottom <= a)) {
                  var o = getComputedStyle(s);
                  if ("fixed" !== o.position && "sticky" !== o.position && "hidden" !== o.visibility) {
                    var c = s.tagName, l = /^(IMG|BUTTON|INPUT|SELECT|TEXTAREA|IFRAME|VIDEO|SVG|svg)$/.test(c) || [].some.call(s.childNodes, (function(t) {
                      return 3 === t.nodeType && t.textContent.trim();
                    })), d = o.backgroundColor;
                    !l && i.width < .95 * e && (l = "rgba(0, 0, 0, 0)" !== d && "transparent" !== d && d !== r && "rgb(255, 255, 255)" !== d || "none" !== o.backgroundImage || parseFloat(o.borderBottomWidth) > 0), 
                    l && (a = i.bottom);
                  }
                }
              }
            }));
          })), a;
        }(t, s, e);
        if (i && !(i > r + 1)) {
          var o = parseFloat(getComputedStyle(n).paddingBottom) || 0, c = parseFloat(n.style.marginBottom) || 0, l = Math.round(o + c + 96 - (r - i));
          Math.abs(l - o - c) <= 1 || (n.style.setProperty("padding-bottom", Math.max(0, l) + "px", "important"), 
          n.style.setProperty("margin-bottom", "0px", "important")); // (10/26) 마이너스 여백 금지 — 늦게 그려지는 내용(마이페이지 표 등)을 푸터가 덮었어요
        }
      }
    }
  }
  function w() {
    a("[data-sf-carousel]:not([data-peek])").forEach((function(t) {
      var e = n("[data-sf-track]", t);
      e && e.clientWidth && t.classList.toggle("r3-static", e.scrollWidth - e.clientWidth <= 2);
    }));
  }
  SFUI.register("r3FootGap", (function() {
    var t;
    window.__r3FootGap || (window.__r3FootGap = 1, [ 0, 800, 2e3, 4500 ].forEach((function(t) {
      setTimeout(_, t);
    })), window.addEventListener("load", (function() {
      setTimeout(_, 100);
    })), window.addEventListener("resize", (function() {
      clearTimeout(t), t = setTimeout(_, 250);
    })), document.addEventListener("click", (function() {
      requestAnimationFrame(_), setTimeout(_, 700); // (10/26) 필터 누른 바로 다음 그림에서 맞춤 → 0.7초 뒤 두 번째로 움직이던 것 없앰
    }), !0));
  })), SFUI.register("r3StaticCarousel", (function() {
    var t;
    window.__r3Static || (window.__r3Static = 1, w(), setTimeout(w, 1500), window.addEventListener("resize", (function() {
      clearTimeout(t), t = setTimeout(w, 250);
    })));
  })), SFUI.register("r3DragScroll", (function() {
    if (!window.__r3Drag) {
      window.__r3Drag = 1;
      var t = null, e = 0, n = 0, a = !1, r = "";
      document.addEventListener("pointerdown", (function(r) {
        if ("mouse" === r.pointerType && 0 === r.button) {
          var s = r.composedPath ? r.composedPath() : [ r.target ];
          s[0] && /^(INPUT|TEXTAREA|SELECT)$/.test(s[0].tagName) || (t = function(t) {
            for (var e = 0; e < t.length; e++) {
              var n = t[e];
              if (n && 1 === n.nodeType) {
                if (n === document.body) return null;
                var a = getComputedStyle(n);
                if (("auto" === a.overflowX || "scroll" === a.overflowX) && n.scrollWidth > n.clientWidth + 2) return n;
              }
            }
            return null;
          }(s), t && (e = r.clientX, n = t.scrollLeft, a = !1));
        }
      }), !0), document.addEventListener("pointermove", (function(s) {
        if (t) {
          var i = s.clientX - e;
          !a && Math.abs(i) < 6 || (a || (a = !0, r = t.style.scrollSnapType, t.style.scrollSnapType = "none", 
          t.style.scrollBehavior = "auto", t.classList.add("r3-dragging")), t.scrollLeft = n - i, 
          t.dispatchEvent(new Event("pointerdown")));
        }
      }), !0), document.addEventListener("pointerup", s, !0), document.addEventListener("pointercancel", s, !0), 
      document.addEventListener("dragstart", (function(e) {
        t && e.preventDefault();
      }), !0);
    }
    function s() {
      if (t) {
        var e = t;
        if (t = null, a) {
          e.classList.remove("r3-dragging"), e.style.scrollBehavior = "", requestAnimationFrame((function() {
            e.style.scrollSnapType = r;
          })), e.dispatchEvent(new Event("mouseleave"));
          var n = function(t) {
            t.preventDefault(), t.stopPropagation();
          };
          document.addEventListener("click", n, !0), setTimeout((function() {
            document.removeEventListener("click", n, !0);
          }), 0);
        }
      }
    }
  }));
  SFUI.register("r3BoardView", (function() {
    var t = n(".sf-bv-head");
    if (t) {
      var e = n('meta[property="article:published_time"]'), r = n(".sf-bv-who small", t);
      if (r && e) {
        var s = (e.getAttribute("content") || "").match(/(\d{4})-(\d{2})-(\d{2})/);
        s && (r.textContent = s[1] + "." + s[2] + "." + s[3]);
      }
      a(".sf-bv-share, .sf-bv-shareline").forEach((function(t) {
        if (SFUI.once(t, "R3Share")) {
          t.classList.add("r3-share");
          var e = n(".sf-pv-share__btn", t);
          if (e && (e.textContent = "내 링크 공유하고 적립받기"), a("[data-sf-share-link]", t).forEach((function(t) {
            t.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 14a4.5 4.5 0 0 0 6.4 0l3.2-3.2a4.5 4.5 0 0 0-6.4-6.4L11.6 6"/><path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3.2 3.2a4.5 4.5 0 0 0 6.4 6.4l1.6-1.6"/></svg><span>주소 복사</span>', 
            t.setAttribute("aria-label", "주소 복사");
          })), a("[data-sf-share-kakao]", t).forEach((function(t) {
            t.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5c-5 0-9 3.2-9 7.1 0 2.5 1.6 4.7 4.1 5.9l-.9 3.4c-.1.3.3.6.6.4l4-2.7h1.2c5 0 9-3.2 9-7.1S17 3.5 12 3.5z"/></svg><span>카카오톡 공유</span>';
          })), t.classList.contains("sf-bv-shareline")) {
            var r = n("span", t);
            r && !r.querySelector("svg") && (r.className = "r3-share__t");
            var s = document.createElement("div");
            s.className = "r3-share__btns", a("button", t).forEach((function(t) {
              s.appendChild(t);
            })), t.appendChild(s);
          }
        }
      }));
    }
  })), SFUI.register("r3StepsScroll", (function() {
    var t = n("[data-sf-steps]");
    if (t && SFUI.once(t, "R3Steps")) {
      var e = window.matchMedia("(max-width: 767px)"), r = a("li", t).filter((function(e) {
        return e.parentNode === t;
      })), s = !1;
      window.addEventListener("scroll", (function() {
        s || (s = !0, requestAnimationFrame((function() {
          s = !1, i();
        })));
      }), {
        passive: !0
      }), e.addEventListener ? e.addEventListener("change", o) : e.addListener(o), o();
    }
    function i() {
      if (t.classList.contains("r3-steps")) {
        var e = .62 * window.innerHeight;
        r.forEach((function(t) {
          t.classList.toggle("r3-in", t.getBoundingClientRect().top < e);
        }));
      }
    }
    function o() {
      var n = e.matches;
      t.classList.toggle("r3-steps", n), n ? i() : r.forEach((function(t) {
        t.classList.remove("r3-in");
      }));
    }
  })), SFUI.register("r3WordFill", (function() {
    if (!window.__r3Fill) {
      var t = a(".sf-ab section:not(.sf-ab-hero) h2");
      if (t.length && (window.__r3Fill = 1, !window.matchMedia || !matchMedia("(prefers-reduced-motion: reduce)").matches)) {
        var e = t.map((function(t) {
          s(t), t.classList.add("r3-fill");
          var e = (getComputedStyle(t).color.match(/\d+/g) || [ 0, 0, 0 ]).map(Number);
          return .299 * e[0] + .587 * e[1] + .114 * e[2] > 150 && t.classList.add("r3-fill--dark"), 
          {
            h: t,
            w: a(".r3-w", t)
          };
        })), n = !1;
        if (window.addEventListener("scroll", (function() {
          n || (n = !0, requestAnimationFrame((function() {
            n = !1, i();
          })));
        }), {
          passive: !0
        }), window.addEventListener("resize", i), i(), "IntersectionObserver" in window) {
          var r = new IntersectionObserver((function(t) {
            t.forEach((function(t) {
              t.isIntersecting && (t.target.classList.add("is-in"), r.unobserve(t.target));
            }));
          }), {
            threshold: 0,
            rootMargin: "0px 0px 8% 0px"
          });
          t.forEach((function(t) {
            var e = t.closest("section");
            e && a(".sf-ab-lead, .sf-ab-big, .sf-ab-head p", e).concat(a("h2 ~ p", e)).forEach((function(t) {
              t.closest("[data-sf-reveal], [data-sf-lines]") || t.classList.contains("r3-fade") || t.getBoundingClientRect().top < .9 * window.innerHeight || (t.classList.add("r3-fade"), 
              r.observe(t));
            }));
          }));
        }
      }
    }
    function s(t) {
      [].slice.call(t.childNodes).forEach((function(e) {
        if (3 === e.nodeType) {
          var n = e.textContent.split(/(\s+)/), a = document.createDocumentFragment();
          n.forEach((function(t) {
            if (t) if (/^\s+$/.test(t)) a.appendChild(document.createTextNode(t)); else {
              var e = document.createElement("span");
              e.className = "r3-w", e.textContent = t, a.appendChild(e);
            }
          })), t.replaceChild(a, e);
        } else 1 === e.nodeType && "BR" !== e.tagName && s(e);
      }));
    }
    function i() {
      var t = window.innerHeight;
      e.forEach((function(e) {
        var n = e.h.getBoundingClientRect(), a = Math.max(0, Math.min(1, (.88 * t - n.top) / (.42 * t))), r = Math.round(a * e.w.length);
        e.w.forEach((function(t, e) {
          var n = e < r;
          t.__on !== n && (t.__on = n, t.classList.toggle("is-on", n));
        }));
      }));
    }
  })), SFUI.register("r3ProjLink", (function() {
    a(".sf-ab-projlink").forEach((function(t) {
      SFUI.once(t, "R3Proj") && (t.innerHTML = "<span>" + r(t.textContent.replace(/[↗→]\s*$/, "").trim()) + '</span><i class="r3-arrow" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6"/></svg></i>');
    }));
  }));
  var y = null;
  SFUI.myOrders = function() { return E(); }; // (10/31) 결제 내역(patch/26e)도 같은 목록을 써요
  // (10/31 사장님) 나의 강의실·결제 내역이 늦게 뜨던 것: 주문 목록을 이 탭에 10분 저장해 다시 열면 바로(받는 건 뒤에서 늘 새로) · 10초 넘게 걸리면 끊고 저장본으로
  //   결제·주문 화면에 다녀오면 저장본을 지워 방금 한 주문이 바로 보여요
  var EK = "sf_myorders1";
  if (SFUI.mountOrders) SFUI.mountOrders(n("[data-sf-orders]"));
  (/^\/(shop_payment|shop_payment_complete|shop_cart|order)/.test(location.pathname) || /order_no=/.test(location.search)) && function() { try { sessionStorage.removeItem(EK); } catch (x) {} }();
  // (11/1) 방금 한 주문을 기다리며 목록을 여러 번 받던 것(최대 15초 빈 화면)은 뺐어요 — 나의 강의실은 주문 상세로 바로 그려요(r3Rooms)
  //   force: 저장본 말고 새로 받기(강의실이 새 주문을 찾을 때). 저장본과 새 목록이 다르면 화면을 통째로 다시 열지 않고(위쪽이 떴다 사라짐)
  //   'sf:orders' 알림으로 그 자리에서 다시 그려요(나의 강의실 r3Rooms · 결제 내역 patch/26e)
  function E(force) {
    if (y && !force) return y;
    var EC = null;
    try { EC = force ? null : JSON.parse(sessionStorage.getItem(EK) || "null"); } catch (x) {}
    // (11/2 Codex CX-ui-01) 다른 탭에서 계정을 바꿔도 로그인 쿠키 조합이 같으면 저장본이 남아요 → 회원 고유값이 다르면 저장본을 안 써요
    var MH = window.MEMBER_HASH ? String(window.MEMBER_HASH) : "";
    EC && !(EC.m && MH && EC.m === MH) && (EC = null); // 회원값을 모르거나 다르면 저장본 안 씀
    var fresh = E0().then((function(L) { try { sessionStorage.setItem(EK, JSON.stringify({ at: Date.now(), L: L, m: window.MEMBER_HASH ? String(window.MEMBER_HASH) : "" })); } catch (x) {} return L; }));
    if (EC && Date.now() - EC.at < 6e5) return fresh.then((function(L) {
      var key = function(A) { return (A || []).map((function(x) { return x.no + x.status; })).join(); };
      if (key(L) === key(EC.L)) return;
      y = Promise.resolve(L);
      try { document.dispatchEvent(new CustomEvent("sf:orders", { detail: L })); } catch (x) {}
    }))["catch"]((function() {})), y = Promise.resolve(EC.L);
    return y = fresh["catch"]((function(e) { if (EC) return EC.L; y = null; throw e; }));
  }
  function E0() {
    function t(t) {
      var ac = window.AbortController ? new AbortController() : null;
      ac && setTimeout((function() { ac.abort(); }), 1e4);
      return fetch("/shop/oms/OMS_mypage_order_list.cm", {
        signal: ac ? ac.signal : void 0,
        method: "POST",
        credentials: "same-origin",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
          "X-Requested-With": "XMLHttpRequest"
        },
        // (10/28) order_type=all 은 방금 한 주문(같은 날)을 빼고 돌려줘서(7건 vs 8건) 조건 없이 받아요
        body: "page=" + t
      }).then((function(t) {
        return t.json();
      }));
    }
    return t(1).then((function(e) {
      for (var n = Math.min(+e.pageCount || 1, 5), a = [], r = 2; r <= n; r++) a.push(t(r));
      return Promise.all(a).then((function(t) {
        return [ e ].concat(t);
      }));
    })).then((function(t) {
      return [].concat.apply([], t.map((function(t) {
        return e = t.html || "", r = (new DOMParser).parseFromString(e, "text/html"), s = [], 
        a("thead.item-subject", r).forEach((function(t) {
          var e = (t.textContent.match(/\d{15}/) || [])[0], r = (t.textContent.match(/\d{4}-\d{2}-\d{2}/) || [])[0], i = t.nextElementSibling;
          i && a("tr.content", i).forEach((function(t) {
            var a = n('a[href*="shop_view/?idx="]', t);
            if (a) {
              var i = +(a.getAttribute("href").match(/idx=(\d+)/) || [])[1], o = (n("[data-2]", t) || {}).textContent || "", c = ((n(".section_info", t) || n(".text-brand", t) || {}).textContent || "").replace(/\s+/g, " ").trim(), l = (n("[data-3] span", t) || {}).textContent || "", d = (n("img", t) || {}).src || "";
              // (10/30) 회원그룹 이용권: 가격 옆 칸이 '1 개' 대신 '그룹명 60일' → 이용기간(일)
              var ps = [].slice.call(t.querySelectorAll("[data-3] span")).map((function(x) { return /(\d+)\s*일\s*$/.exec((x.textContent || "").trim()); })).filter(Boolean)[0];
              s.push({
                no: e,
                date: r,
                idx: i,
                name: o.trim(),
                status: c,
                price: l.trim(),
                img: d,
                pass: ps ? +ps[1] : 0
              });
            }
          }));
        })), s;
        var e, r, s;
      })));
    }));
  }
  // (10/28) 강의실 도우미 — 미리보기 주소 유지 · 기간 상태(pre 개강 전 / on 수강 중 / end 끝남) · 결제일(같은 상품 중 가장 이른 정상 주문)
  function roomPv(u) {
    return u + (/preview_mode=1/.test(location.search) ? (u.indexOf("?") < 0 ? "?" : "&") + "preview_mode=1" : "");
  }
  function roomState(rg) {
    var t = Date.now();
    return rg ? rg.e && t > rg.e ? "end" : rg.s && t < rg.s ? "pre" : "on" : "";
  }
  function roomDday(rg) {
    return rg && rg.e ? "D-" + Math.max(0, Math.ceil((rg.e - Date.now()) / 864e5) - 1) : "";
  }
  function roomOk(t) {
    return !/취소|반품|환불|입금/.test(t.status);
  }
  function roomPaid(L, idx) {
    var d = "";
    L.forEach((function(t) {
      t.idx === idx && roomOk(t) && t.date && (!d || t.date > d) && (d = t.date); // (11/2 Codex CX-r3-03) 다시 산 경우 가장 최근 결제일부터 — 예전엔 첫 결제일이라 재구매해도 '기간 종료'
    }));
    return d;
  }
  // (10/30 사장님) 수강 기간: 회원그룹 이용권 상품이면 아임웹 '이용기간'(결제 내역 '그룹명 60일')을 결제일부터 N일로 — 본문 [수강 기간]보다 먼저
  //   (아임웹 그룹이 풀리는 날과 강의실이 닫히는 날을 맞춰요) · 일반 상품은 지금처럼 본문 [수강 기간]
  function roomPer(L, idx, p) {
    var n0 = 0, d0 = ""; // (11/2 Codex) 이용일수도 roomPaid 와 같은 주문(가장 최근 정상 결제)에서
    L.forEach((function(t) { t.idx === idx && roomOk(t) && t.date && (!d0 || t.date > d0) && (d0 = t.date, n0 = t.pass || 0); }));
    return n0 ? { n: n0, u: "d" } : p;
  }
  // (10/28) 나의 강의실(마이페이지 › 학습 › 나의 강의실 = r2My 의 sf=room 칸): 결제 내역 카드 모양 + 수강 기간 + 강의실 입장
  //   강의 = 결제(0원 신청 포함)한 교육 상품. 취소·반품·환불·입금 대기는 빼요(라이브·모임은 결제 내역에서)
  //   수강 기간·강의실 주소 = 상품 상세 글 [수강 기간]·[강의실] 칸(SFUI.roomInfo). SF_SITE.classrooms[상품번호] 가 있으면 그 주소를 먼저
  SFUI.register("r3Rooms", (function() {
    var t = n("[data-sf-rooms]");
    if (t && SFUI.once(t, "R3Rooms")) {
      var I = SFUI.shopItems && SFUI.shopItems() || {}, CR = e.classrooms || {};
      // (10/30) 아임웹은 방금 한 주문을 1분쯤 늦게 목록에 실어요 → 완료 화면에서 적어 둔 주문번호(patch/25)가 아직 없으면
      //   '불러오는 중' 안내를 띄우고 5초마다 다시 받아요(최대 2분) · 찾으면(또는 시간이 지나면) 평소처럼 그려요
      var lastNo = "", lastL = null, rt = 0, AT = {}; // lastL: 마지막으로 그린 목록 · AT: 상품 글에서 읽은 라이브·모임 일시(다시 그릴 때 '다음 일정'이 사라졌다 나오지 않게)
      try { var lo = /^(\d{10,20})\|(\d+)$/.exec(sessionStorage.getItem("sf-last-order") || ""); lo && Date.now() - +lo[2] < 6e5 && (lastNo = lo[1]); } catch (x) {}
      //   (10/30) 취소한 주문은 목록에 아예 안 실려서 기다리면 안 끝나요 → 지금 목록은 바로 그리고, 안내만 위에 띄운 채 뒤에서 다시 받아요(최대 90초)
      var build, note = function(on) {
        var el = n(".sf-room-wait", t.parentNode);
        on ? el || t.insertAdjacentHTML("beforebegin", '<div class="r2-my-load sf-room-wait">방금 신청한 교육을 불러오고 있어요. 1분 정도 걸릴 수 있어요…</div>') : el && el.parentNode.removeChild(el);
      }, found = function(L) {
        return !lastNo || L.some((function(o) { return o.no === lastNo; }));
      }, done = function() {
        try { lastNo && sessionStorage.removeItem("sf-last-order"); } catch (x) {}
        lastNo = "", note(0);
      }, poll = function(k) {
        // (11/1) 저장본(10분)이 아니라 늘 새로 받아요 — 예전엔 저장본만 다시 봐서 90초 내내 '불러오는 중'이었어요
        setTimeout((function() {
          E(1).then((function(L) { found(L) ? (done(), build(L)) : k < 18 ? poll(k + 1) : (done(), build(L)); }))["catch"](done);
        }), 5e3);
      }, ymd = function() {
        var d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
      }, quick = function(L) {
        // (11/1) 방금 한 주문은 주문 상세(0.1초 · patch/26e omsOrder)로 카드를 먼저 그려요. 목록에 실리면(약 1분) 뒤에서 조용히 바꿔요
        //   상세도 못 받거나 입금 대기·취소면 예전처럼 안내를 띄우고 기다려요
        return (SFUI.omsOrder ? SFUI.omsOrder(lastNo)["catch"]((function() { return null; })) : Promise.resolve(null)).then((function(D) {
          var p = D && (D.payments || [])[0] || {}, sec = (D && D.orderSections || []).map((function(s) { return s.statusCd; }));
          var ok = D && p.statusCd !== "OPS01" && !(sec.length && sec.every((function(c) { return c === "OSS07"; })));
          var add = ok ? (D.orderItems || []).filter((function(oi) { return +oi.prodNo; })).map((function(oi) {
            return { no: lastNo, date: ymd(), idx: +oi.prodNo, name: oi.prodName || "", status: "", price: +D.paymentPrice ? D.paymentPrice + "원" : "0원", img: (oi.imageUrls || [])[0] || "", pass: 0 };
          })) : [];
          add.length || note(1);
          poll(1);
          return add.concat(L);
        }));
      };
      // 저장본으로 먼저 그린 뒤 새 목록이 다르면(r3 E) 그 자리에서 다시 그려요
      document.addEventListener("sf:orders", (function(e) { lastNo || build && build(e.detail); }));
      // (11/1) 상품 글의 톡방·비밀번호·라이브 링크가 바뀌었으면(patch/07 다시 읽기) 같은 목록으로 다시 그려요
      document.addEventListener("sf:roominfo", (function() {
        if (!rt) rt = requestAnimationFrame(function () { rt = 0; if (lastL && t.isConnected) build(lastL); });
      }));
      E().then((function(L) {
        if (found(L)) { done(); build(L); return; }
        if (L.length) build(L);
        return quick(L).then(function (current) { if (!L.length || current.length !== L.length) build(current); });
      }))["catch"]((function() {
        if (!lastL) t.innerHTML = '<div class="r2-my-load">교육 목록을 불러오지 못했어요. <a href="">다시 불러오기</a></div>';
      }));
      var generation = 0;
      build = function(L) {
        if (!t.isConnected) return;
        var current = ++generation;
        lastL = L;
        var seen = {}, rows = [];
        L.forEach((function(o) {
          // (10/29) 코드 표에 없는 새 상품: 상품명 끝에 일시 '[2026/11/14 14:00]'가 있으면 라이브·모임(SOP 상품명 규칙)이라 강의에서 빼요
          var it = I[o.idx] || {}, ty = it.type || (/LIVE|라이브/i.test(o.name) ? "live" : p.test(o.name) ? "meet" : "course");
          // (10/29) 무료 라이브·모임도 카드로(라이브 상세가 '나의 강의실에서도 확인'이라고 안내해요) — 강의실 대신 일시 · 라이브/모임 정보 · 톡방
          var u = o.name.match(p), at = u ? m(u) : it.start ? Date.parse(it.start) : AT[o.idx] || 0;
          !roomOk(o) || seen[o.idx] || (seen[o.idx] = 1, rows.push({
            idx: o.idx,
            ty: ty,
            guess: !it.type && !u, // (10/30) 상품명에 [일시]가 없으면 상품 글([라이브 안내]·[모임 안내])로 종류·일시를 정해요('[무료 LIVE] 제목'도 일시는 글에서)
            at: at,
            title: o.name.replace(p, "").trim(),
            img: o.img,
            paid: roomPaid(L, o.idx),
            L: L,
            badge: /^0원/.test(o.price) ? "신청 완료" : "결제 완료"
          }));
        }));
        var gs = rows.filter((function(x) { return x.guess; }));
        // (10/31) 먼저 그리고(상품명으로 짐작) 상품 글을 다 읽으면 한 번 더 — 예전엔 상품 글 12개를 다 받을 때까지(약 3초) 빈 화면이었어요
        var chg = false;
        draw();
        gs.length && Promise.all(gs.map((function(x) {
          return new Promise((function(res) {
            SFUI.roomInfo(x.idx, (function(o) {
              var mi = o && o.meet;
              mi && mi.sec && (mi.sec !== x.ty || mi.start && Date.parse(mi.start) !== +x.at) && (chg = !0, x.ty = mi.sec, x.at = mi.start ? Date.parse(mi.start) : x.at);
              x.at && (AT[x.idx] = +x.at);
              res();
            }));
          }));
        }))).then(function() { if (chg && generation === current && t.isConnected) draw(); });
        // (10/31 사장님) 카드 다시 짜기: 종류 옆에 상태(수강 중·참여 예정) · 사진·제목 누르면 상품 페이지 · '정보' 버튼 대신
        //   톡방 입장(카카오 노랑) | 강의실 입장 — 주소가 아직 없으면 '준비 중' · 라이브·모임은 일시 옆에 남은 시간
        function PG(x) { return roomPv(("live" === x.ty ? "/live/" : "meet" === x.ty ? "/community/" : "/shop_view/") + "?idx=" + x.idx); };
        function META(lab, bc, bt) { return '<div class="sf-room-meta"><small>' + lab + '</small><span class="sf-badge ' + bc + '">' + bt + "</span></div>"; };
        function HEAD(x) { return '<a class="sf-hub-thumb" href="' + PG(x) + '" tabindex="-1" aria-hidden="true" style="background:#f2f3f6 center/cover no-repeat url(\'' + x.img.replace(/'/g, "") + '\')"></a>'; };
        function BTN(cls, href, txt, ext) { return '<a class="sf-btn sf-btn--l r3-ord__go ' + (/sf-btn--/.test(cls) ? "" : "sf-btn--outline ") + cls + '" href="' + href + '"' + (ext ? ' target="_blank" rel="noopener"' : "") + ">" + txt + "</a>"; };
        function OFF(txt) { return '<span class="sf-btn sf-btn--l r3-ord__go is-off">' + txt + "</span>"; };
        // 비밀번호가 있으면 누를 때 입장 안내 팝업(patch/26e)부터 · 위에서 draw() 를 먼저 부르므로 함수 선언으로
        //   모임(pop=1)은 비밀번호가 없어도 늘 팝업
        function CHAT(o, idx, pop) { return BTN("sf-room-chat is-kakao", o.chat, SFUI.KAKAO + "소통방 입장", 1).replace("<a ", o.chatPw || pop ? '<a data-enter="' + idx + '" ' : "<a "); };
        function draw() {
        // (11/2 사장님) 빈 화면은 찜한 내역과 같은 카드 모양
        if (!rows.length) return void (t.innerHTML = '<div class="sf-scope r3-wish--empty"><strong>아직 신청한 교육이 없어요</strong><span>교육·무료 라이브·모임을 신청하면 여기에서 바로 입장할 수 있어요</span><a class="sf-btn sf-btn--s" href="/course">교육 둘러보기</a></div>', SFUI.roomTidy && SFUI.roomTidy(t, [], L));
        t.innerHTML = '<ul class="sf-hub-list r3-ord-list sf-rooms">' + rows.map((function(x, i) {
          if ("course" !== x.ty) {
            // 라이브·모임: 일시 + 정보 버튼(+ 톡방은 아래에서). 끝나면 '종료'로 맨 아래 — (10/30) 라이브는 그날 밤 12시 지나서,
            //   모임은 [모임 안내] 일시의 끝(없으면 그날 밤 12시) 지나서(아래 roomInfo 에서 기간·D-day 로 다시 그려요)
            var lv = "live" === x.ty, ag = x.at ? new Date(x.at) : null, end = x.at && (lv ? SFUI.liveOver(x.at) : SFUI.meetOver({ start: x.at })), w = lv ? "/live/" : "/community/";
            var lt = !end && SFUI.roomLeft(x.at);
            return '<li class="sf-hub-card r3-ord sf-room-card' + (end ? " is-end" : "") + '" data-i="' + i + '" data-ty="' + x.ty + '" data-at="' + (+x.at || "") + '">' + HEAD(x) + "<div>" + META(lv ? "무료 라이브" : "모임", end ? "sf-badge--neutral" : "sf-badge--brand", end ? "종료" : lv ? x.badge : "참여 예정") + '<h2><a href="' + PG(x) + '">' + r(x.title) + '</a></h2><p class="sf-room-when">' + (ag ? "일시 <b>" + (ag.getMonth() + 1) + "월 " + ag.getDate() + "일 (" + f[ag.getDay()] + ") " + ag.getHours() + ":" + String(ag.getMinutes()).padStart(2, "0") + "</b>" + (lt ? " <em>" + lt + "</em>" : "") : "일시는 " + (lv ? "라이브" : "모임") + " 페이지에서 확인해 주세요") + '</p></div><div class="sf-hub-side">' + OFF("확인 중") + "</div></li>";
          }
          return '<li class="sf-hub-card r3-ord sf-room-card" data-i="' + i + '" data-ty="course">' + HEAD(x) + "<div>" + META("교육", "sf-badge--brand", x.badge) + '<h2><a href="' + PG(x) + '">' + r(x.title) + '</a></h2><p class="sf-room-when">수강 기간을 확인하고 있어요…</p></div><div class="sf-hub-side">' + OFF("확인 중") + "</div></li>";
        })).join("") + "</ul>";
        a(".sf-room-card.is-end", t).forEach((function(li) { li.parentNode.appendChild(li); }));
        // (10/31) 탭(교육·무료 라이브·커뮤니티) · 다음 일정 · 지난 일정 · 입금 대기 카드 (patch/26e) — 카드 정보가 채워질 때마다 다시 정리
        var list = n("ul.sf-rooms", t);
        var tidy = function() { if (list.isConnected && SFUI.roomTidy) SFUI.roomTidy(t, rows, L); }, left = rows.length;
        tidy();
        rows.forEach((function(x, i) {
          SFUI.roomInfo(x.idx, (function(o) {
            if (!list.isConnected) return;
            if (--left === 0) requestAnimationFrame(tidy);
            var li = n('.sf-room-card[data-i="' + i + '"]', t);
            if (li && "course" !== x.ty) {
              // 라이브·모임: 상품 상세 [톡방] 주소가 있고 아직 안 끝났으면 '톡방 입장'
              var g0 = n(".r3-ord__go", li);
              // (10/30) 모임: [모임 안내] 일시가 기간이면 교육처럼 '일시 11.04 19:30 – 11.25 · D-5' · 상태(참여 예정 · 종료)
              if ("meet" === x.ty && o && o.meet && (o.meet.start || x.at)) {
                var ms = o.start || o.meet.start || x.at, me = o.meet.end || "", mst = SFUI.meetOver({ start: ms, end: me }) ? "ended" : "", S0 = typeof ms === "number" ? ms : Date.parse(ms), E0 = me ? Date.parse(me) : 0;
                var fd = function(v, t) { var q = new Date(v); return q.getMonth() + 1 + "월 " + q.getDate() + "일 (" + f[q.getDay()] + ")" + (t ? " " + q.getHours() + ":" + String(q.getMinutes()).padStart(2, "0") : ""); };
                var wh = n(".sf-room-when", li), bd0 = n(".sf-badge", li), dd = Math.ceil((S0 - Date.now()) / 864e5);
                S0 && (li.setAttribute("data-at", S0), AT[x.idx] = S0); // (10/31) 강의실 정리(patch/26e)가 날짜 순으로 놓아요
                var lt0 = "ended" !== mst && SFUI.roomLeft(S0);
                wh && (wh.innerHTML = "일시 <b>" + fd(S0, 1) + (E0 ? " – " + (new Date(E0).toDateString() === new Date(S0).toDateString() ? new Date(E0).getHours() + ":" + String(new Date(E0).getMinutes()).padStart(2, "0") : fd(E0)) : "") + "</b>" + (lt0 ? " <em>" + lt0 + "</em>" : ""));
                bd0 && (bd0.textContent = "ended" === mst ? "종료" : "참여 예정",bd0.className = "sf-badge " + ("ended" === mst ? "sf-badge--neutral" : "sf-badge--brand"));
                "ended" === mst && !li.classList.contains("is-end") && (li.classList.add("is-end"), li.parentNode.appendChild(li));
                "ended" !== mst && li.classList.contains("is-end") && li.classList.remove("is-end");
              }
              // (10/31) 버튼 하나: 끝남 → 라이브 '다시보기'(주소 없으면 준비 중) · 모임 '종료된 모임'
              //   진행 전 → 라이브 '라이브 입장'(입장 안내 팝업) · 모임 '소통방 입장'(카카오 노랑, 비밀번호 있으면 팝업) · 주소가 없으면 '준비 중'
              var ed = li.classList.contains("is-end"), lvx = "live" === x.ty;
              g0 && (g0.outerHTML = ed ? lvx ? o && o.replay ? BTN("sf-btn--primary sf-room-replay", o.replay, "다시보기", 1) : OFF("다시보기 준비 중") : OFF("종료된 모임")
                : lvx ? o && o.chat ? BTN("sf-room-chat is-kakao sf-room-enter", o.chat, SFUI.KAKAO + "라이브 입장", 1).replace("<a ", '<a data-enter="' + x.idx + '" ')
                  : o && o.live ? BTN("sf-btn--primary sf-room-enter", o.live, "라이브 입장", 1).replace("<a ", '<a data-enter="' + x.idx + '" ') : OFF("입장 준비 중")
                : o && o.chat ? CHAT(o, x.idx, 1) : OFF("준비 중"));
              return;
            }
            if (li && !o) {
              // 상품 글을 못 받음(인터넷 끊김 등) → 새로고침 안내
              n(".sf-room-when", li).textContent = "교육 정보를 불러오지 못했어요. 새로고침해 주세요.";
              n(".r3-ord__go", li).textContent = "강의실 준비 중";
              return;
            }
            if (li && !o.title) {
              // (10/29) 삭제·숨김 상품(아임웹은 홈으로 보내요) → 빈 강의실로 보내지 않아요
              // (12/8 사장님) '불러오지 못했어요' 대신 판매 종료로 · 사진·제목은 홈으로 가서 링크를 빼고 · 문의 버튼 · 맨 아래로
              var bz = n(".sf-badge", li);
              bz && (bz.textContent = "판매 종료", bz.className = "sf-badge sf-badge--neutral");
              a("a.sf-hub-thumb, h2 a", li).forEach((function(z) { z.removeAttribute("href"); }));
              n(".sf-room-when", li).textContent = "판매가 끝난 교육이에요. 수강이 남아 있다면 1:1 문의로 알려 주세요.";
              n(".r3-ord__go", li).outerHTML = BTN("", roomPv("/help"), "문의하기");
              li.classList.add("is-end"), li.parentNode.appendChild(li);
              return;
            }
            if (li && o.consult) {
              // (12/11 사장님) [상담] 상품: 수강 기간·강의실 대신 접수 안내 · [톡방]이 있으면 카카오 채널 문의
              n(".sf-room-meta small", li).textContent = "상담", n(".sf-badge", li).textContent = "접수 완료";
              n(".sf-room-when", li).textContent = "담당자가 연락드려 온라인 미팅 일정을 정해요";
              n(".r3-ord__go", li).outerHTML = o.chat ? BTN("sf-room-chat is-kakao", o.chat, SFUI.KAKAO + "카카오로 추가 문의", 1) : BTN("", roomPv("/help"), "문의하기");
              return;
            }
            if (li) {
              // (10/29) 강의실 = 공용 강의실 /class?idx=상품번호(자동). 예전 방식 [강의실]·SF_SITE.classrooms 주소가 있으면 그쪽
              // (11/5 사장님) 기본값을 런런(/learn-run)으로 — 상품 설명에 [강의실]을 안 적어도 런런. 예전 /class 로 되돌리려면 SF_SITE.roomClass = true (백업 태그 backup-room-class-1105)
              var p = roomPer(x.L, x.idx, o && o.period), rg = SFUI.roomRange(p, x.paid), st = roomState(rg), lb = SFUI.roomLabel(p, x.paid), rm = CR[x.idx] || o && o.room || (e.roomClass ? "/class?idx=" + x.idx : "/learn-run"), go = n(".r3-ord__go", li), bd = n(".sf-badge", li);
              // (12/5) 런런 재셋팅 중(roomClass)엔 상품 설명의 [강의실] /learn-run 도 예전 강의실로
              if (e.roomClass && /^\/learn-run/.test(rm)) rm = "/class?idx=" + x.idx;
              n(".sf-room-when", li).innerHTML = lb ? "수강 기간 <b>" + r(lb) + "</b>" + ("on" === st && rg.e ? " <em>" + roomDday(rg) + "</em>" : "") : "수강 기간은 교육 정보에서 확인해 주세요";
              st && (bd.textContent = "end" === st ? "수강 종료" : "pre" === st ? "개강 전" : "수강 중", bd.className = "sf-badge " + ("end" === st ? "sf-badge--neutral" : "sf-badge--brand"));
              // (10/31) 교육 탭의 '다음 일정'(patch/26e)이 쓰는 개강일 · 상태
              st && li.setAttribute("data-st", st), rg && rg.s && li.setAttribute("data-start", +new Date(rg.s));
              // (10/31) 소통방 입장(카카오 노랑 · [톡방] 주소가 있을 때) | 강의실 입장 — 수강 기간이 끝나면 '수강 기간 종료' 하나
              go.outerHTML = ("end" !== st && o && o.chat ? CHAT(o, x.idx) : "") + (rm && "end" !== st ? BTN("sf-btn--primary", roomPv(rm), "강의실 입장") : OFF("end" === st ? "수강 기간 종료" : "강의실 준비 중"));
              "end" === st && (li.classList.add("is-end"), li.parentNode.appendChild(li));
            }
          }));
        }));
        }
      };
    }
  }));
  // (10/28) 강의실 페이지(아임웹 페이지 · 메뉴 숨김 · 회원 그룹으로 잠금): 코드 위젯에 <div data-sf-room="상품번호"></div> 한 줄이면
  //   머리(사진 · 제목 · 수강 기간) + 커리큘럼(상품 상세 [프로그램] 회차 그대로) + 회차별 '바로보기'(영상 창)
  //   영상 주소 = 같은 페이지에 '1회차 https://vimeo.com/…' 한 줄씩(코드 위젯 안 또는 글 위젯). 주소가 있는 회차만 '바로보기', 없으면 '공개 예정'
  SFUI.register("r3Room", (function() {
    var t = n("[data-sf-room]");
    if (t && SFUI.once(t, "R3Room")) {
      // (10/29) 공용 강의실: <div data-sf-room></div>(번호 없음) → 주소 ?idx=상품번호 로 어떤 강의든 자동. 영상 = 상품 상세 [강의 영상](+ 이 페이지 목록)
      var idx = +(t.getAttribute("data-sf-room") || new URLSearchParams(location.search).get("idx") || 0), V = {}, PV = {}, VR = /^(\d+)\s*회차?\s*[|:：\-]?\s*(https?:\/\/\S+)$/;
      a("[data-sf-room] li, [data-sf-room] p, .text-table p, .text-table div, .text-table li").forEach((function(x) {
        if (!x.querySelector("p, div, li")) {
          var m = VR.exec((x.textContent || "").replace(/\s+/g, " ").trim()), k = m && x.querySelector("a[href]");
          m && (PV[+m[1]] = k ? k.href : m[2], x.style.display = "none");
        }
      }));
      var box = document.createElement("div");
      box.className = "sf-room", t.appendChild(box);
      if (!document.documentElement.classList.contains("sf-logged-in")) return void (box.innerHTML = '<p class="sf-room__msg">로그인하면 강의실을 볼 수 있어요. <a href="/login?back_url=' + encodeURIComponent(btoa(location.pathname + location.search)) + '">로그인하기</a></p>'); // (11/2 Codex CX-r3-06) ?idx= 까지 돌아오게
      var back = '<a class="sf-room__back" href="' + roomPv("/shop_mypage/?sf=room") + '">← 나의 강의실</a>';
      if (!idx) return void (box.innerHTML = back + '<p class="sf-room__msg">교육을 찾을 수 없어요. 나의 강의실에서 다시 들어와 주세요.</p>');
      box.innerHTML = '<p class="sf-room__msg">강의실을 불러오고 있어요…</p>';
      // (11/1) 상품 글의 [강의 영상]·[톡방]이 바뀌었으면(patch/07 다시 읽기) 새 내용으로 다시 그려요
      document.addEventListener("sf:roominfo", (function(e) { e.detail && e.detail.idx === idx && SFUI.roomInfo(idx, show); }));
      // (11/2 Codex CX-r3-01) 저장본 주문으로 열었다가 새 주문 목록이 다르면(환불·취소 등) 권한을 다시 판단해요 — 열린 영상 창도 닫아요
      // 영상 창은 권한이 없어졌을 때만 닫아요 — 권한 판단은 상품 정보 받기와 따로(상품 정보를 못 받아도 환불이면 닫힘)
      document.addEventListener("sf:orders", (function(ev) { roomPaid(ev.detail || [], idx) || (pop && !pop.hidden && shut()); SFUI.roomInfo(idx, show); }));
      SFUI.roomInfo(idx, show);
      function show(o) {
        if (!o) return void (box.innerHTML = back + '<p class="sf-room__msg">교육 정보를 불러오지 못했어요. 새로고침해 주세요.</p>');
        V = Object.assign({}, o.videos || {}, PV);
        var per = o.period;
        E().then((function(L) {
          return per = roomPer(L, idx, o.period), roomPaid(L, idx);
        }))["catch"]((function() {
          return "";
        })).then((function(paid) {
          // 이 강의를 정상 결제(0원 신청 포함)한 회원만 — 취소·반품·환불·입금 대기는 막아요
          if (!paid) return pop && !pop.hidden && shut(), void (box.innerHTML = back + '<p class="sf-room__msg">이 교육을 신청·결제한 회원만 강의실을 볼 수 있어요.</p>');
          var rg = SFUI.roomRange(per, paid), st = roomState(rg);
          "end" === st && pop && !pop.hidden && shut();
          var lb = SFUI.roomLabel(per, paid), its = o.prog && o.prog.items || [], on = 0;
          var li = its.map((function(it, i) {
            var no = i + 1, u = V[no], ok = u && "end" !== st;
            ok && on++;
            return '<li class="sf-room__it' + (ok ? " is-on" : "") + '"><span class="sf-room__ic" aria-hidden="true"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9.5"/><path d="M10 8.3v7.4l5.6-3.7z"/></svg></span><div class="sf-room__tx"><p><b>' + no + (it.u || "회차") + "</b>" + r(it.t) + "</p>" + (it.m ? "<small>" + r(it.m) + "</small>" : "") + (it.d.length ? "<ul>" + it.d.map((function(d) {
              return "<li>" + r(d.x) + "</li>";
            })).join("") + "</ul>" : "") + "</div>" + (ok ? '<button type="button" class="sf-btn sf-btn--primary sf-room__go" data-no="' + no + '">바로보기</button>' : '<span class="sf-room__soon">' + (u ? "기간 종료" : "공개 예정") + "</span>") + "</li>";
          }));
          box.innerHTML = back + '<header class="sf-room__head"><div class="sf-room__thumb"' + (/^https:\/\/[^"'()\s]+$/.test(o.img) ? ' style="background-image:url(\'' + o.img + '\')"' : "") + '></div><div><small>나의 강의실</small><h1>' + r(o.title.replace(/\s*(BEST|NEW|HOT|SALE|인기급상승|마감임박)\s*$/, "")) + "</h1>" + (lb ? '<p class="sf-room__when">수강 기간 <b>' + r(lb) + "</b>" + ("on" === st && rg.e ? " <em>" + roomDday(rg) + "</em>" : "") + "</p>" : "") + ("end" === st ? '<p class="sf-room__end">수강 기간이 끝났어요. 다시 듣고 싶다면 고객센터로 문의해 주세요.</p>' : "pre" === st ? '<p class="sf-room__end">' + SFUI.roomDate(rg.s) + "에 개강해요.</p>" : "") + '</div></header><section class="sf-room__cur"><div class="sf-room__ch"><h2>커리큘럼</h2>' + (its.length ? "<span>" + on + " / " + its.length + "회차 공개</span>" : "") + "</div>" + (its.length ? '<ol class="sf-room__list">' + li.join("") + "</ol>" : '<p class="sf-room__msg">커리큘럼을 준비하고 있어요.</p>') + "</section>";
        }));
      }
      // 바로보기 → 영상 창(Vimeo · YouTube 는 화면 안에서, 그 밖의 주소는 새 창)
      var pop = null, shut = function() {
        pop.innerHTML = "", pop.hidden = !0, document.documentElement.classList.remove("sf-room-pop-on");
      };
      box.addEventListener("click", (function(ev) {
        var b = ev.target.closest(".sf-room__go");
        if (b) {
          var u = V[+b.getAttribute("data-no")], em = roomEmbed(u), pp = n(".sf-room__tx p", b.parentNode), tt = pp ? pp.firstChild.textContent + " " + pp.lastChild.textContent : "";
          if (!em) return void window.open(u, "_blank", "noopener");
          pop || (pop = document.createElement("div"), pop.className = "sf-room-pop", pop.setAttribute("role", "dialog"), pop.setAttribute("aria-modal", "true"),
          document.body.appendChild(pop), pop.addEventListener("click", (function(e2) {
            (e2.target === pop || e2.target.closest(".sf-room-pop__x")) && shut();
          })), document.addEventListener("keydown", (function(e2) {
            "Escape" === e2.key && pop && !pop.hidden && shut();
          })));
          pop.innerHTML = '<div class="sf-room-pop__in"><div class="sf-room-pop__h"><b>' + r(tt) + '</b><button type="button" class="sf-room-pop__x" aria-label="닫기">×</button></div><div class="sf-room-pop__v"><iframe src="' + em + '" title="' + r(tt) + '" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen></iframe></div></div>',
          pop.hidden = !1, document.documentElement.classList.add("sf-room-pop-on"), n(".sf-room-pop__x", pop).focus();
        }
      }));
    }
  }));
  function roomEmbed(u) {
    var m, h;
    if (m = /vimeo\.com\/(?:video\/)?(\d+)(?:\/([0-9a-f]{6,}))?/.exec(u || "")) return h = m[2] || (/[?&]h=([0-9a-f]+)/.exec(u) || [])[1], "https://player.vimeo.com/video/" + m[1] + "?autoplay=1" + (h ? "&h=" + h : "");
    if (m = /(?:youtu\.be\/|[?&]v=|\/embed\/|\/shorts\/|\/live\/)([\w\-]{11})/.exec(u || "")) return "https://www.youtube-nocookie.com/embed/" + m[1] + "?autoplay=1&rel=0";
    return "";
  }
  SFUI.register("r3Classroom", (function() {
    var t = n(".sf-hub");
    if (t && SFUI.once(t, "R3Hub")) {
      var a = n("#hub-now", t), s = n("#hub-past", t);
      if (a) if (document.documentElement.classList.contains("sf-logged-in")) {
        a.innerHTML = '<li class="sf-hub-help is-loading">신청한 교육을 불러오고 있어요…</li>';
        var i = SFUI.shopItems && SFUI.shopItems() || {}, o = e.classrooms || {};
        E().then((function(t) {
          var e = {}, n = [], c = [], l = Date.now();
          t.forEach((function(t) {
            if (!/취소|반품|환불/.test(t.status) && !e[t.idx]) {
              e[t.idx] = 1;
              var a, s = i[t.idx] || {}, d = s.type || (/LIVE|라이브/i.test(t.name) ? "live" : "course"), u = t.name.match(p), f = u ? m(u) : s.start ? Date.parse(s.start) : 0, h = s.end ? Date.parse(s.end) : f ? f + 54e5 : 0, v = t.name.replace(p, "").trim(), g = !/^0원/.test(t.price), b = /입금/.test(t.status) ? "입금 대기" : g ? "결제 완료" : "신청 완료", _ = "live" === d ? "무료 라이브" : "meet" === d ? s.kind || "모임" : "교육", w = "live" === d ? "/live/" : "meet" === d ? "/community/" : "/course/";
              a = "live" === d ? (h || f) && SFUI.liveOver(f, h, l) ? s.replay ? '<a class="sf-btn sf-btn--neutral sf-btn--l" href="' + s.replay + '" target="_blank" rel="noopener">다시보기</a>' : '<a class="sf-btn sf-btn--neutral sf-btn--l" href="' + w + "?idx=" + t.idx + '">다시보기 안내</a>' : f && l >= f - 12e5 && s.live ? '<a class="sf-btn sf-btn--primary sf-btn--l" href="' + s.live + '" target="_blank" rel="noopener">라이브 입장</a>' : '<a class="sf-btn sf-btn--outline sf-btn--l" href="' + w + "?idx=" + t.idx + '">라이브 정보</a>' : o[t.idx] ? '<a class="sf-btn sf-btn--primary sf-btn--l" href="' + o[t.idx] + '">강의실 입장</a>' : '<a class="sf-btn sf-btn--outline sf-btn--l" href="' + w + "?idx=" + t.idx + '">' + ("meet" === d ? "모임 정보" : "강의 정보") + "</a>";
              var y, E = f ? (y = new Date(f)).getMonth() + 1 + "월 " + y.getDate() + "일 (" + "일월화수목금토"[y.getDay()] + ") " + y.getHours() + ":" + String(y.getMinutes()).padStart(2, "0") : "", x = "course" !== d || o[t.idx] ? "live" !== d || s.live || h && l > h ? "" : "<p>입장 링크는 시작 전에 안내드려요</p>" : "<p>강의실 링크는 개강 전에 안내드려요</p>", S = '<li class="sf-hub-card"><div class="sf-hub-thumb" style="background:center/cover no-repeat url(\'' + t.img.replace(/'/g, "") + '\')" role="img" aria-label=""></div><div><small>' + _ + "</small><h2>" + r(v) + "</h2><p>" + (E ? E + " · " : "") + "신청일 " + (t.date || "").replace(/-/g, ".") + "</p>" + x + '</div><div class="sf-hub-side"><span class="sf-badge sf-badge--brand">' + b + "</span>" + a + "</div></li>";
              (h && l > h ? c : n).push(S);
            }
          })), a.innerHTML = n.join("") || '<li class="sf-hub-help">아직 신청한 교육이 없어요. <a href="/course">교육 둘러보기</a> · <a href="/live">무료 라이브</a></li>', 
          s && (s.innerHTML = c.join("") || '<li class="sf-hub-help">지난 교육이 아직 없어요.</li>');
        })).catch((function() {
          a.innerHTML = '<li class="sf-hub-help">신청 내역을 불러오지 못했어요. <a href="/shop_mypage/?m2=order">결제 내역</a>에서 확인해 주세요.</li>';
        }));
      } else a.innerHTML = '<li class="sf-hub-help">로그인하면 신청·결제한 교육이 여기에 보여요. <a href="/login?back_url=' + encodeURIComponent(btoa("/classroom")) + '">로그인하기</a></li>';
    }
  })), SFUI.register("r3SideSticky", (function() {
    var t = n(".sf-pv__side");
    if (t && SFUI.once(t, "R3Side")) {
      e(), window.addEventListener("resize", e), window.ResizeObserver && new ResizeObserver(e).observe(t);
    }
    function e() {
      if ("sticky" === getComputedStyle(t).position) {
        var e = t.getBoundingClientRect().height, n = window.innerHeight - 16;
        t.style.top = (e + 96 > n ? Math.round(n - e) : 96) + "px";
      } else t.style.top = "";
    }
  })), SFUI.register("r3LiveGuide", (function() {
    a(".sf-pv-guide > div").forEach((function(t) {
      var e = n("dt", t), a = n("dd", t);
      e && a && /입장 링크/.test(e.textContent) && /문자|이메일/.test(a.textContent) && (a.textContent = "시작 전에 신청하신 분께 안내드려요 · 나의 강의실에서도 확인할 수 있어요");
    }));
  })), SFUI.register("r3OrderWords", (function() {
    function t() {
      for (var t, e = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, null); t = e.nextNode(); ) "상품준비" === t.nodeValue.trim() && (t.nodeValue = t.nodeValue.replace("상품준비", "접수 완료"));
    }
    /m2=order/.test(location.search) && (t(), setTimeout(t, 1200), setTimeout(t, 3e3));
  })), SFUI.register("r3AutoplayPause", (function() {
    if (!window.__r3AP) {
      window.__r3AP = 1;
      var t = null, e = !1, n = [];
      window.addEventListener("scroll", (function() {
        // (11/2) 스크롤 이벤트마다 페이지 전체를 뒤지던 것 → 스크롤이 시작될 때 한 번만
        e || (n = a("[data-sf-carousel][data-autoplay]"), e = !0, n.forEach((function(t) {
          t.dispatchEvent(new Event("mouseenter"));
        }))), clearTimeout(t), t = setTimeout((function() {
          e = !1, n.forEach((function(t) {
            t.dispatchEvent(new Event("mouseleave"));
          }));
        }), 700);
      }), {
        passive: !0
      });
    }
  })), SFUI.register("r3Recent", (function() {
    var t = n(".sf-pv .view_tit") || n(".view_tit");
    if (t && SFUI.once(t, "R3Recent")) {
      var e = +(location.search.match(/idx=(\d+)/) || [])[1];
      if (e) {
        var a = location.pathname;
        if (/^\/(course|live|community|shop_view)/.test(a)) {
          var r = /^\/live/.test(a) ? "무료 라이브" : /^\/community/.test(a) ? "모임" : "강의", s = (n('meta[property="og:image"]') || {}).content || "", i = t.textContent.replace(p, "").replace(/\s*(SALE|NEW|BEST|HOT)\s*$/i, "").replace(/\s+/g, " ").trim();
          try {
            var o = JSON.parse(localStorage.getItem("sf_recent") || "[]").filter((function(t) {
              return t.i !== e;
            }));
            o.unshift({
              i: e,
              n: i,
              k: r,
              img: s,
              u: a.replace(/\/?$/, "/") + "?idx=" + e,
              t: Date.now()
            }), localStorage.setItem("sf_recent", JSON.stringify(o.slice(0, 20)));
          } catch (t) {}
        }
      }
    }
  })), SFUI.register("r3RecentView", (function() {
    var t = n(".r2-my-recent");
    t && !t.classList.contains("r3-rec-ok") && (a("li", t).forEach((function(t) {
      var e = n("a", t), a = e && e.getAttribute("href") || "";
      if (/^\/(course|live|community|shop_view)/.test(a)) {
        var r = n("b", t);
        r && (r.textContent = r.textContent.replace(/\s*(SALE|NEW|BEST|HOT)\s*$/i, ""));
        var s = n("small", t);
        s && (s.textContent = /^\/live/.test(a) ? "무료 라이브" : /^\/community/.test(a) ? "모임" : "강의");
      } else t.remove();
    })), t.classList.add("r3-rec-ok"));
  })), SFUI.register("r3MenuItems", (function() {
    a(".sf-menu__list").forEach((function(t) {
      if (SFUI.once(t, "R3Menu") && !n('a[href="/partners"].sf-menu__item', t)) {
        var e = n("a.sf-menu__item", t);
        if (e) {
          [ [ "파트너 지원", "/partner" ], [ "마케팅 파트너스", "/partners" ] ].forEach((function(a) {
            var r = e.cloneNode(!0);
            r.href = a[1];
            var s = n("span", r);
            s && (s.textContent = a[0]), r.removeAttribute("aria-current"), t.appendChild(r);
          }));
          var a = t.parentNode && n('.sf-menu__foot a[href="/partner"]', t.parentNode);
          a && a.remove();
        }
      }
    }));
  })), SFUI.register("r3MobileBell", (function() {
    var t = a(".sf-mh").filter((function(t) {
      return !t.closest(".sf-drawer");
    }))[0];
    if (t && SFUI.once(t, "R3Bell")) {
      var e = a(".sf-mh__btn", t).filter((function(t) {
        return /메뉴/.test(t.getAttribute("aria-label") || "");
      }))[0];
      if (e) {
        var s = document.createElement("button");
        s.type = "button", s.className = "sf-mh__btn r3-bell", s.setAttribute("aria-label", "알림"), 
        s.setAttribute("aria-expanded", "false"), s.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 16V11a6 6 0 0112 0v5l2 2H4z"/><path d="M10 20a2 2 0 004 0"/></svg><i class="r3-bell__dot" hidden></i>', 
        e.parentNode.insertBefore(s, e);
        var i = document.createElement("div");
        i.className = "r3-bellp", i.hidden = !0, i.setAttribute("role", "dialog"), i.setAttribute("aria-label", "알림"), 
        i.innerHTML = '<div class="r3-bellp__in"><div class="r3-bellp__h"><b>알림</b><button type="button" class="r3-bellp__x" aria-label="알림 닫기">×</button></div><section><h3>내 일정</h3><ul class="r3-bellp__my"><li class="r3-bellp__empty">불러오는 중…</li></ul></section><section><h3>공지사항</h3><ul class="r3-bellp__nt"><li class="r3-bellp__empty">불러오는 중…</li></ul><a class="r3-bellp__more" href="/help#notice">공지 전체 보기 ›</a></section></div>', 
        document.body.appendChild(i);
        var o = n(".r3-bell__dot", s), c = document.documentElement.classList.contains("sf-logged-in"), l = SFUI.shopItems && SFUI.shopItems() || {}, d = 0, u = !1, f = n(".r3-bellp__my", i);
        function loadBell() {
        document.removeEventListener("sf:checkout-ready", loadBell);
        s.removeEventListener("click", loadBell);
        c ? E().then((function(t) {
          var e = Date.now(), n = [], a = {};
          t.forEach((function(t) {
            if (!/취소|반품|환불/.test(t.status) && !a[t.idx]) {
              a[t.idx] = 1;
              var s = l[t.idx] || {}, i = t.name.match(p), o = i ? m(i) : s.start ? Date.parse(s.start) : 0;
              if (o && !(o < e - 72e5)) {
                var c, d, f = s.type || (/LIVE|라이브/i.test(t.name) ? "live" : "course");
                n.push({
                  st: o,
                  html: '<li><a href="/' + ("live" === f ? "live" : "meet" === f ? "community" : "course") + "/?idx=" + t.idx + '"><small>' + (c = o, 
                  d = new Date(c), d.getMonth() + 1 + "." + d.getDate() + " (" + "일월화수목금토"[d.getDay()] + ") " + d.getHours() + ":" + String(d.getMinutes()).padStart(2, "0")) + (o - e < 864e5 && o > e ? " · 곧 시작" : "") + "</small><span>" + r(t.name.replace(p, "").trim()) + "</span></a></li>"
                }), o - e < 2592e5 && (u = !0);
              }
            }
          })), n.sort((function(t, e) {
            return t.st - e.st;
          })), f.innerHTML = n.slice(0, 4).map((function(t) {
            return t.html;
          })).join("") || '<li class="r3-bellp__empty">다가오는 일정이 없어요 · <a href="/live">무료 라이브 보기</a></li>', 
          h();
        })).catch((function() {
          f.innerHTML = '<li class="r3-bellp__empty"><a href="/shop_mypage/?sf=room">나의 강의실</a>에서 확인해 주세요</li>';
        })) : f.innerHTML = '<li class="r3-bellp__empty"><a href="/login">로그인</a>하면 신청한 일정이 보여요</li>', 
        fetch("/help", {
          credentials: "same-origin"
        }).then((function(t) {
          return t.text();
        })).then((function(t) {
          var e = (new DOMParser).parseFromString(t, "text/html"), s = {}, o = [];
          a('a[href*="bmode=view"]', e).forEach((function(t) {
            var e = +(t.getAttribute("href").match(/idx=(\d+)/) || [])[1], n = t.textContent.replace(/\s+/g, " ").trim();
            e && n && !s[e] && !(SFUI.sampleHide || {})[e] && (s[e] = 1, o.push({
              id: e,
              tx: n
            }));
          })), d = o.reduce((function(t, e) {
            return Math.max(t, e.id);
          }), 0), n(".r3-bellp__nt", i).innerHTML = o.slice(0, 3).map((function(t) {
            return '<li><a href="/help/?bmode=view&idx=' + t.id + '"><span>' + r(t.tx) + "</span></a></li>";
          })).join("") || '<li class="r3-bellp__empty">새 공지가 없어요</li>', h();
        })).catch((function() {}));
        }
        if (/^\/shop_payment\/?$/.test(location.pathname) && !n(".r3pay-summary")) {
          document.addEventListener("sf:checkout-ready", loadBell);
          s.addEventListener("click", loadBell);
        } else loadBell();
        s.addEventListener("click", (function() {
          v(i.hidden);
        })), i.addEventListener("click", (function(t) {
          (t.target === i || t.target.closest(".r3-bellp__x")) && v(!1);
        })), document.addEventListener("keydown", (function(t) {
          "Escape" !== t.key || i.hidden || (v(!1), s.focus());
        }));
      }
    }
    function h() {
      o.hidden = !(u || d > function() {
        try {
          return +localStorage.getItem("sf_bell_seen") || 0;
        } catch (t) {
          return 0;
        }
      }());
    }
    function v(t) {
      if (i.hidden = !t, s.setAttribute("aria-expanded", String(t)), t) {
        try {
          localStorage.setItem("sf_bell_seen", String(d));
        } catch (t) {}
        u = !1, h(), n(".r3-bellp__x", i).focus();
      }
    }
  })), /* (10/31) 결제 내역(r3Orders)은 patch/26e 로 옮겼어요 */ SFUI.register("r3FooterBrand", (function() {
    var t = n(".sf-ft"), e = t && n(".sf-ft-in", t);
    if (e && SFUI.once(t, "R3FtBrand")) {
      var s = n(".r3-ft-ch", t), i = s ? a("a", s) : [], o = {
        "인스타그램": '<rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="1" fill="currentColor"/>',
        "유튜브": '<rect x="2.5" y="5.5" width="19" height="13" rx="4"/><path d="M10 9.2v5.6l4.8-2.8z" fill="currentColor"/>',
        "네이버 블로그": '<rect x="3" y="3" width="18" height="18" rx="4"/><path d="M8.5 16V8h1.8l3.4 5V8h1.8v8h-1.8l-3.4-5v5z" fill="currentColor" stroke="none"/>',
        "스레드": '<path d="M16.5 11.2c-.4-2.4-2-3.7-4.3-3.7-2.6 0-4.4 1.9-4.4 4.6 0 2.9 1.8 4.9 4.6 4.9 2.3 0 3.9-1.3 3.9-3.1 0-1.7-1.4-2.6-3.3-2.6-1.4 0-2.4.6-2.4 1.6 0 .8.7 1.3 1.6 1.3 1.6 0 2.8-1.3 2.8-3.8"/><circle cx="12" cy="12" r="9.5"/>',
        "카카오톡 채널": '<path d="M12 4C7 4 3 7.1 3 11c0 2.5 1.6 4.6 4.1 5.8L6.3 20l3.9-2.6h1.8c5 0 9-3.1 9-7S17 4 12 4z"/>'
      }, c = [], l = [];
      i.forEach((function(t) {
        var e = t.textContent.trim();
        if (e === "카카오톡 채널") t.href = "https://open.kakao.com/o/gatyJ8hh";
        o[e] ? c.push([ e, t.href ]) : l.push([ e, t.href ]);
      }));
      var d = document.createElement("div");
      if (d.className = "r3-ft-brand", d.innerHTML = '<a class="r3-ft-logo" href="/" aria-label="시니어퓨처 홈">' + SFUI.logo(1) + '</a><p>시니어 산업에 들어오는 사람과 기업을 교육·콘텐츠·커뮤니티로 모으고,<br>협업과 공동 프로젝트로 잇는 곳이에요.</p>' + (c.length ? '<div class="r3-ft-sns">' + c.map((function(t) {
        return '<a href="' + t[1] + '" target="_blank" rel="noopener" aria-label="' + t[0] + '"><svg viewBox="0 0 24 24" aria-hidden="true">' + o[t[0]] + "</svg></a>";
      })).join("") + "</div>" : ""), t.insertBefore(d, t.firstChild),
      // (11/2 사장님) PC 채널 줄: 아이콘이 있는 채널은 휴대폰처럼 아이콘으로(글자 칩은 숨김), 나머지는 글자 칩 그대로
      s && c.length && (i.forEach((function(t) { o[t.textContent.trim()] && t.setAttribute("data-sf-ico", ""); })), s.insertBefore(n(".r3-ft-sns", d).cloneNode(!0), s.firstChild)), l.length) {
        var u = document.createElement("nav");
        u.className = "sf-ft-col r3-ft-more", u.innerHTML = "<h3>구독 · 커뮤니티</h3><ul>" + l.map((function(t) {
          return '<li><a href="' + t[1] + '" target="_blank" rel="noopener">' + r(t[0]) + "</a></li>";
        })).join("") + "</ul>";
        var f = n(".sf-ft-cs", e);
        e.insertBefore(u, f || null);
      }
    }
  })), SFUI.register("r3OrderDetail", (function() {
    if (/m2=order/.test(location.search) && /order_no=/.test(location.search)) {
      var t = 0;
      !function e() {
        var r = n(".shop-content.mypage .col-md-10");
        if (r) {
          // (12/4 사장님) 아임웹 주문 상세가 새 화면(제목 '주문 상세 내역' 없음)으로 바뀌어 아래 꾸밈이 안 붙어요 → '방문수령 정보' 칸만은 따로 숨겨요(교육 상품이라 받을 곳 없음)
          if (!r.sfPickup) {
            r.sfPickup = 1;
            var hp = function() { [].forEach.call(r.querySelectorAll("section"), (function(x) { x.style.display !== "none" && /^방문수령\s*정보/.test((x.textContent || "").trim()) && (x.style.display = "none"); })); };
            hp(); new MutationObserver(hp).observe(r, { childList: !0, subtree: !0 });
          }
          // (10/31) 높이로 고르면 쿠폰·적립금 같은 다른 칸을 잘못 잡아 주문 상세가 꾸며지지 않을 때가 있었어요 → '주문 상세 내역' 제목이 든 칸으로
          var s = [].filter.call(r.children, (function(t) {
            return !/r2-my-|sf-my-/.test(t.className || "") && /주문\s*상세\s*내역|주문번호\s*\d/.test(t.textContent || "");
          }))[0];
          // (12/4) 새 아임웹 화면은 한 겹 더 감싸요(칸 1개 안에 머리·상품·정보) → 안쪽 칸으로
          for (var v2 = 0; s && 1 === s.children.length; v2 = 1) s = s.children[0];
          if (!s || s.children.length < 3) t++ < 80 && setTimeout(e, 200); else {
            // (10/29) 아임웹(React)이 칸을 펼치고 접을 때 class 를 새로 써서 우리 표시가 지워져요 → 바뀔 때마다 다시 붙여요(이미 있으면 아무 변화 없음)
            // (11/2 Codex CX-r3-07) 우리가 붙이는 class 도 감시에 걸려 매 프레임 되풀이했어요 → 꾸미는 동안 감시를 잠깐 꺼요
            var q = 0, MO = { childList: !0, subtree: !0, attributes: !0, attributeFilter: [ "class" ] }, mo = new MutationObserver((function() {
              q || (q = requestAnimationFrame((function() { q = 0; run(); })));
            })), run = function() { mo.disconnect(); tag(); mo.takeRecords(); s.isConnected && mo.observe(s, MO); };
            run();
            // 아임웹이 상세 칸을 통째로 새로 그리면(뒤로 가기 등) 새 칸을 다시 찾아요
            new MutationObserver((function(m, o) { !s.isConnected && (o.disconnect(), t = 0, e()); })).observe(r, { childList: !0 });
          }
          function tag() {
            s.classList.add("r3-od"), v2 && s.classList.add("r3-od--v2");
            var i = [].filter.call(s.children, (function(t, e) {
              // (10/29) 온라인 강의라 받을 곳이 없어요 → '방문수령 정보'·'배송지' 칸은 숨기고 카드 모서리 계산에서도 빼요
              if (e > 0 && /^(방문수령|배송지)/.test((t.textContent || "").replace(/\s+/g, " ").trim())) return t.classList.add("r3-od__hide"), !1;
              return e > 0 && t.getBoundingClientRect().height > 0;
            }));
            i.forEach((function(t, e) {
              t.classList.add("r3-od__sec"), 0 === e && t.classList.add("is-first"), e === i.length - 1 && t.classList.add("is-last");
            })), s.children[0] && s.children[0].classList.add("r3-od__head"), a(".r3-od__sec *", s).forEach((function(t) {
              !t.children.length && /^(주문자|배송지|결제정보|결제 정보|주문 상품|주문 상품 정보|상세 구매 정보|할인정보|할인 정보|환불정보|환불 정보|취소정보|취소 정보)$/.test(t.textContent.trim()) && t.classList.add("r3-od__t"); // (10/31) 할인·환불·취소 정보 제목도 18px 로 같게
            }));
            // (10/29) 디자인 기준에 맞춰 역할 표시 → CSS(r3/23): 제목 28px · 날짜 연한 회색 · 상태 꼬리표(주황) · 옵션 회색 · 금액 이름 회색 · 버튼 모양 통일
            a(".r3-od *", s).forEach((function(t) {
              if (t.children.length) return;
              var x = t.textContent.replace(/\s+/g, " ").trim();
              "주문 상세 내역" === x && t.classList.add("r3-od__title");
              /^상품 ?준비$/.test(x) && t.firstChild && (t.firstChild.nodeValue = "접수 완료", x = "접수 완료"); // 다시 그려지면 아임웹 글자로 돌아가요(r3OrderWords 와 같은 말)
              // (12/4) 새 화면의 '배송 1' 줄 — 교육 상품이라 배송 묶음 표시가 필요 없어요
              /^배송 \d+$/.test(x) && t.parentElement && (t.parentElement.style.display = "none");
              /^\d{4}[-.]\d{2}[-.]\d{2}$/.test(x) && t.classList.add("r3-od__meta");
              /^(접수 완료|결제 완료|결제완료|입금 대기|입금대기|상품준비|구매 확정|구매확정|배송\S*|취소\S*|환불\S*|반품\S*|교환\S*)$/.test(x) && !t.closest("a[href*=cancel], button") && t.classList.add("r3-od__status");
              /:$/.test(x) && (t.classList.add("r3-od__opt"), t.nextElementSibling && t.nextElementSibling.classList.add("r3-od__opt"));
              /^(상품금액|상품 금액|배송비|할인 금액|쿠폰 할인|적립금 사용|포인트 사용)$/.test(x) && t.classList.add("r3-od__lab");
              /\(결제\s*완료\)$|\(입금\s*대기\)$/.test(x) && t.classList.add("r3-od__lab");
            }));
            a("a, button", s).forEach((function(t) {
              // (10/31) 상품 줄(사진+'취소완료 …상품명')까지 버튼으로 잡혀 가운데로 쏠렸어요 → 사진 있는 것·긴 글은 빼요
              var bx = t.textContent.replace(/\s+/g, " ").trim();
              // (10/31) '구매평 작성'도 — 아임웹 검정 단추에 사이트 글자색(검정)이 겹쳐 글자가 안 보였어요
              /^(취소|거래명세서 출력|영수증|반품|교환|구매평)/.test(bx) && bx.length < 16 && !t.querySelector("img") && t.classList.add("r3-od__btn");
            }));
            // (10/31 사장님) 주문 상세 상품 줄 다듬기(CSS patch/84): 주문번호 줄 · 상품(사진/제목/옵션/금액) 이름표 · 상품 사이 구분
            var sec0 = n(".r3-od__sec.is-first", s);
            sec0 && sec0.firstElementChild && sec0.firstElementChild.classList.add("r3-od__ohead");
            a("a", s).forEach((function(lk) {
              var im = n("img", lk), tx = im && im.parentNode.nextElementSibling;
              if (!tx) return;
              tx.classList.add("r3-od__itx"), lk.parentNode.classList.add("r3-od__irow");
              [].forEach.call(tx.children, (function(c, i) {
                c.querySelector(".r3-od__status") ? c.classList.add("r3-od__ichip") : /원\s*$/.test((c.firstElementChild || c).textContent.trim()) ? c.classList.add("r3-od__iprice") : c.classList.contains("r3-od__opt") || c.querySelector(".r3-od__opt") || tx.querySelector(".r3-od__iname") || c.classList.add("r3-od__iname");
              }));
              for (var w = lk; w && w.parentNode !== sec0; ) w = w.parentNode;
              w && w !== sec0.firstElementChild && w.classList.add("r3-od__item");
            }));
            // 상품 상태가 모두 같으면 날짜 옆에 하나만(상품마다 있던 표시는 숨김) · 다르면 상품마다 그대로
            var ist = a(".r3-od__itx .r3-od__status", s).map((function(x) { return x.textContent.trim(); })).filter((function(v, i, l) { return l.indexOf(v) === i; })), dm = n(".r3-od__ohead .r3-od__meta", s);
            if (dm && 1 === ist.length) {
              dm.getAttribute("data-st") !== ist[0] && dm.setAttribute("data-st", ist[0]);
              dm.setAttribute("data-tone", /취소|환불|반품/.test(ist[0]) ? "end" : "on"), s.classList.add("sf-od-one");
            } else s.classList.remove("sf-od-one");
            // (10/31) 모두 취소된 주문인데 아임웹이 '…까지 입금해 주세요'·계좌를 그대로 보여줘요 → 숨김
            var sts = a(".r3-od__status", s);
            sts.length && sts.every((function(x) { return /^(취소|환불)/.test(x.textContent.trim()); })) && a(".r3-od__sec", s).forEach((function(x) {
              /까지 입금해 주세요/.test(x.textContent) && (x.style.display = "none");
            }));
          }
        }
      }();
    }
  })), SFUI.register("r3TabbarEnd", (function() {
    function t() {
      var t = n("[data-sf-tabbar]"), e = document.documentElement;
      t && t.classList.contains("is-hidden") && window.scrollY + window.innerHeight >= e.scrollHeight - 80 && (t.classList.remove("is-hidden"), 
      e.classList.remove("sf-tabbar-hidden"));
    }
    var tq = 0; // (10/31) 스크롤마다 페이지 높이를 두 번 재던 것 → 한 프레임에 한 번
    window.__r3TabbarEnd || (window.__r3TabbarEnd = 1, window.addEventListener("scroll", (function() {
      tq || (tq = requestAnimationFrame((function() { tq = 0; t(); })));
    }), {
      passive: !0
    }), function e(a) {
      var r = n("[data-sf-tabbar]");
      r ? new MutationObserver(t).observe(r, {
        attributes: !0,
        attributeFilter: [ "class" ]
      }) : a < 20 && setTimeout((function() {
        e(a + 1);
      }), 500);
    }(0));
  })), SFUI.register("r3PvTrim", (function() {
    var t = new URLSearchParams(location.search).get("idx"), e = ((window.SF_SITE || {}).details || {})[t];
    if (e && document.body.classList.contains("shop_view")) {
      var r = 0;
      !function t() {
        if (n(".sf-pv")) {
          if (e.noTeacher) {
            var s = n("#sf-pv-teacher");
            s && s.remove(), a('.sf-pv-tabs a[href="#sf-pv-teacher"]').forEach((function(t) {
              t.remove();
            }));
          }
          e.chapters && !e.chapters.length && a(".sf-pv-chapters").forEach((function(t) {
            t.remove();
          }));
        } else r++ < 40 && setTimeout(t, 150);
      }();
    }
  })), SFUI.register("r3RefLinks", (function() {
    function t() {
      // (11/2 사장님) 링크 생성하기(ui/29)처럼 상품 주소를 직접 넣은 단추는 그대로 — 예전엔 마이페이지 주소로 덮어써서 마이페이지가 복사됐어요
      a("[data-sf-reward-share]:not([data-sf-own-url])").forEach((function(t) {
        var e = new URL(location.href);
        e.hash = "", [ "ref", "utm_source", "utm_medium", "utm_campaign", "utm_content", "preview_mode" ].forEach((function(t) {
          e.searchParams.delete(t);
        })), e.searchParams.set("utm_source", "sf_partner"), e.searchParams.set("utm_medium", "referral"), 
        e.searchParams.set("utm_campaign", i), t.setAttribute("data-url", e.toString());
      }));
    }
    i && (t(), setTimeout(t, 1500));
  })), SFUI.register("r3SharePop", (function() {
    // (11/5) PC·휴대폰 화면에 공유 아이콘이 따로 있어서 첫 번째만 바꾸면 나머지는 아임웹 기본 창(카카오톡 없음)이 떴어요 → 상품 화면의 공유 아이콘 전부
    var SEL = '.sf-pv .comment_num_warp .comment_num, .sf-pv [onclick*="showDefalutSnsShareList"]';
    var T = [].slice.call(document.querySelectorAll(SEL)).filter((function(x) { // 아래 var a(추천 코드)가 바깥 a()를 가려서 직접 찾음
      return !(x.parentElement && x.parentElement.closest(SEL)) && SFUI.once(x, "R3Pop");
    })), t = T[0];
    if (t) {
      var e = !!n(".sf-pv--live"), a = e ? null : i;
      T.forEach((function(x) {
        x.setAttribute("aria-label", "공유하기"), x.setAttribute("aria-haspopup", "dialog");
      }));
      var r = document.createElement("div");
      r.className = "r3-spop", r.hidden = !0, r.setAttribute("role", "dialog"), r.setAttribute("aria-labelledby", "r3-spop-h"), 
      r.innerHTML = '<div class="r3-spop__head"><h3 id="r3-spop-h">' + (e ? "이 라이브를 친구에게 알려 주세요" : a ? "내 추천 링크로 공유해 보세요" : "이 강의를 공유해 보세요") + '</h3><button type="button" class="r3-spop__x" aria-label="닫기"></button></div><p class="r3-spop__p">' + (e ? "함께 들으면 더 좋아요. 링크를 복사하거나 카카오톡으로 바로 보내 보세요." : a ? "친구가 내 링크로 결제하면 나는 결제 금액의 " + (window.SF_SHARE.rate) + ", 친구는 5%를 적립금으로 받아요." : "로그인하면 내 추천 링크가 생겨요. 친구가 이 링크로 결제하면 나는 " + (window.SF_SHARE.rate) + ", 친구는 5%를 적립금으로 받아요.") + "</p>" + (e ? "" : '<a class="r3-spop__more" href="/partners">자세히 보기</a>') + '<div class="r3-spop__btns"><button type="button" class="r3-spop__b" data-act="copy"><i class="r3-spop__ic r3-spop__ic--copy" aria-hidden="true"></i>' + (a ? "내 추천 링크 복사" : "링크 복사") + '</button><button type="button" class="r3-spop__b" data-act="kakao"><i class="r3-spop__ic r3-spop__ic--kakao" aria-hidden="true"></i>카카오톡 공유</button></div>',
      // 열 때 '링크 복사'에 초점을 주면 주황 테두리(초점 표시)가 떠 보여서 → 창 자체에 초점(키보드는 Tab으로 버튼 이동)
      r.tabIndex = -1, r.style.outline = "none", document.body.appendChild(r), T.forEach((function(x) {
        x.addEventListener("click", (function(ev) {
          if (ev.preventDefault(), ev.stopPropagation(), ev.stopImmediatePropagation(), !r.hidden && t === x) return l(!0);
          r.hidden || t.setAttribute("aria-expanded", "false"), t = x, c(), r.hidden = !1, t.setAttribute("aria-expanded", "true"),
          r.focus({
            preventScroll: !0
          }), window.SFT && SFT.track("select_content", {
            content_type: "share_popover"
          });
        }), !0);
      })), r.addEventListener("click", (function(t) {
        if (t.target.closest(".r3-spop__x")) return l(!0);
        var n = t.target.closest("[data-act]");
        if (n) {
          var r = function() {
            var t = new URL(location.href);
            return t.hash = "", [ "ref", "utm_source", "utm_medium", "utm_campaign", "utm_content", "preview_mode" ].forEach((function(e) {
              t.searchParams.delete(e);
            })), a ? (t.searchParams.set("utm_source", "sf_partner"), t.searchParams.set("utm_medium", "referral"), 
            t.searchParams.set("utm_campaign", a), t.searchParams.set("ref", a)) : e && (t.searchParams.set("utm_source", "share"), 
            t.searchParams.set("utm_medium", "link")), t.toString();
          }();
          if ("copy" === n.getAttribute("data-act")) o(r).then((function() {
            s(a ? "내 추천 링크를 복사했어요" : "링크를 복사했어요"), l();
          }), (function() {
            s("복사하지 못했어요. 주소창의 주소를 길게 눌러 복사해 주세요");
          })), window.SFT && SFT.track("share", {
            method: "copy",
            ref: a || "",
            live: e ? 1 : 0
          }); else {
            window.SFT && SFT.track("share", {
              method: "kakao",
              ref: a || "",
              live: e ? 1 : 0
            });
            if (SFUI.kakaoShare(r)) return void l();
            if (navigator.share) return navigator.share({
              title: document.title,
              url: r
            }).catch((function() {})), void l();
            o(r).then((function() {
              s("카카오톡을 열 수 없어 링크를 복사했어요. 대화창에 붙여 넣어 주세요"), l();
            }));
          }
        }
      })), document.addEventListener("click", (function(e) {
        r.hidden || r.contains(e.target) || t.contains(e.target) || l();
      })), document.addEventListener("keydown", (function(t) {
        "Escape" === t.key && l(!0);
      })), window.addEventListener("resize", (function() {
        r.hidden || c();
      }));
    }
    function s(t) {
      var e = n(".sf-toast");
      e || ((e = document.createElement("div")).className = "sf-toast", e.setAttribute("role", "status"), 
      e.setAttribute("aria-live", "polite"), document.body.appendChild(e)), e.textContent = t, 
      e.classList.add("is-on"), clearTimeout(e._h), e._h = setTimeout((function() {
        e.classList.remove("is-on");
      }), 3e3);
    }
    function o(t) {
      function e() {
        return new Promise((function(e, n) {
          var a = document.createElement("textarea");
          a.value = t, a.setAttribute("readonly", ""), a.style.position = "fixed", a.style.opacity = "0", 
          document.body.appendChild(a), a.select();
          try {
            document.execCommand("copy") ? e() : n();
          } catch (t) {
            n(t);
          } finally {
            a.remove();
          }
        }));
      }
      return navigator.clipboard && window.isSecureContext ? navigator.clipboard.writeText(t).catch(e) : e();
    }
    function c() {
      var e = t.getBoundingClientRect(), n = Math.min(400, document.documentElement.clientWidth - 32);
      r.style.width = n + "px";
      var a = Math.min(Math.max(16, e.right - n), document.documentElement.clientWidth - 16 - n);
      r.style.left = a + window.scrollX + "px", r.style.top = e.bottom + window.scrollY + 8 + "px";
    }
    function l(e) {
      r.hidden || (r.hidden = !0, t.setAttribute("aria-expanded", "false"), e && t.focus());
    }
  })), SFUI.register("r3AudCards", (function() {
    var t = a(".sf-biz .r3-aud > li, .sf-biz .r3-flow > li, .sf-pt .sf-pt-stats > li, .sf-pt .sf-pt-ex > article, .sf-pt .sf-pt-cmp > div, .sf-pt .sf-pt-steps > li, .sf-pt .sf-pt-who > li, .sf-pt .sf-pt-ben > div, .sf-pt .sf-pt-code").filter((function(t) {
      return !(t.parentElement && t.parentElement.classList.contains("r2-stag"));
    }));
    if (t.length) {
      t.forEach((function(t, e) {
        if (SFUI.once(t, "R3Aud")) {
          t.classList.add("r3-rv"), t.style.transitionDelay = e % 4 * 80 + "ms";
          var a = n("a[href]", t);
          a && (t.classList.add("is-link"), t.addEventListener("click", (function(t) {
            t.target.closest("a") || a.click();
          })));
        }
      }));
      var e = t.slice();
      window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches ? t.forEach((function(t) {
        t.classList.add("is-in");
      })) : (document.addEventListener("scroll", r, {
        capture: !0,
        passive: !0
      }), window.addEventListener("resize", r), r(), setTimeout(r, 400), setTimeout((function() {
        e.forEach((function(t) {
          t.getBoundingClientRect().top < (window.innerHeight || 800) && t.classList.add("is-in");
        }));
      }), 3e3));
    }
    // (11/2) 한 프레임에 한 번, 먼저 모두 재고 나서 한꺼번에 표시 — 스크롤 이벤트마다 '재기·바꾸기'를 번갈아 해서 강제 레이아웃이 카드 수만큼 생겼어요
    function r() {
      r.q || (r.q = requestAnimationFrame((function() {
        r.q = 0;
        var t = window.innerHeight || document.documentElement.clientHeight, on = [];
        e = e.filter((function(e) {
          var n = e.getBoundingClientRect();
          return !(n.top < .92 * t && n.bottom > 0) || (on.push(e), !1);
        })), on.forEach((function(e) {
          e.classList.add("is-in");
        })), e.length || (document.removeEventListener("scroll", r, !0), window.removeEventListener("resize", r));
      })));
    }
  })), SFUI.register("r3RewardDone", (function() {
    var t = n(".sf-rw-done");
    if (t && SFUI.once(t, "R3Done")) {
      var e = n(".sf-rw-star", t), a = "M32 5.5c1.6 0 3 .9 3.7 2.4l6.1 12.4 13.7 2c1.6.2 2.9 1.3 3.4 2.9.5 1.5.1 3.2-1.1 4.3l-9.9 9.6 2.3 13.6c.3 1.6-.4 3.2-1.7 4.1-1.3.9-3 1-4.4.3L32 50.6l-12.2 6.5c-1.4.7-3.1.6-4.4-.3-1.3-.9-2-2.5-1.7-4.1L16 39.1l-9.9-9.6c-1.2-1.1-1.6-2.8-1.1-4.3.5-1.6 1.8-2.7 3.4-2.9l13.7-2 6.1-12.4C29 6.4 30.4 5.5 32 5.5z";
      e && (e.outerHTML = '<span class="r3-star" aria-hidden="true"><svg viewBox="0 0 64 64"><defs><linearGradient id="r3sg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff6a8"/><stop offset=".45" stop-color="#ffd33d"/><stop offset="1" stop-color="#f5a300"/></linearGradient><radialGradient id="r3sh" cx=".35" cy=".3" r=".5"><stop offset="0" stop-color="#fff" stop-opacity=".9"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient></defs><path d="' + a + '" fill="url(#r3sg)"/><path d="' + a + '" fill="url(#r3sh)"/></svg><i></i></span>');
      var s = n("h2", t);
      s && (s.textContent = "누군가의 성장이 나의 적립금으로!");
      var i = n(".sf-rw-ok", t);
      i && (i.textContent = "링크 복사 완료");
      var o = n(".sf-rw-kakao", t);
      o && (o.textContent = "카카오톡 보내기");
      // (12/4 사장님) 링크 복사 완료 · 카카오톡 보내기를 한 줄에 같은 크기로
      if (i && o) { var bw = document.createElement("div"); bw.className = "r3-rw-btns"; i.parentNode.insertBefore(bw, i); bw.appendChild(i); bw.appendChild(o); }
      var c = n(".sf-rw-guide-link", t);
      c && (c.textContent = "자세히 보기"), new MutationObserver((function() {
        t.hidden || (setTimeout(l, 0), t.classList.remove("is-pop"), t.offsetWidth, t.classList.add("is-pop"));
      })).observe(t, {
        attributes: !0,
        attributeFilter: [ "hidden" ]
      });
    }
    function l() {
      var e = n(".sf-rw-done-p", t);
      e && (e.innerHTML = "친구가 이 링크로 강의를 결제하면<br>나는 <em>" + r(window.SF_SHARE && SF_SHARE.rate || "10%") + "</em>, 친구는 <em>5%</em> 적립금을 받아요!<br><small>환불 기간이 지나면 다음 달 초에 함께 넣어 드려요</small>");
    }
  })), SFUI.register("r3LoginPill", (function() {
    if (!SFUI.loggedIn) {
      var t = n('#doz_header_wrap [data-widget-type="inline_login_btn"]');
      if (t) {
        var e = a("a", t).filter((function(t) {
          return /로그인|login/i.test(t.textContent + (t.getAttribute("href") || ""));
        }))[0] || n("a", t);
        e && (document.documentElement.classList.add("r3-out"), a(".sf-hd-actions").forEach((function(t) {
          if (!n(".r3-login", t)) {
            var a = document.createElement("a");
            a.className = "sf-hd-partner r2-pill r3-login", a.href = e.getAttribute("href") || "/login", 
            a.textContent = "로그인", a.addEventListener("click", (function(t) {
              (/^javascript:|^#/.test(e.getAttribute("href") || "") || e.getAttribute("onclick")) && (t.preventDefault(), 
              e.click());
            })), t.appendChild(a);
          }
        })));
      }
    }
  })), SFUI.register("r3WishCards", (function() {
    if (/m2=wish_list/.test(location.search)) {
      var t = n(".table-wrap.wish");
      if (t && SFUI.once(t, "R3Wish")) {
        var e = n("h6", t), s = e && n("span", e);
        s && /위시리스트/.test(s.textContent) && (s.textContent = "찜한 내역"), e && e.classList.remove("hidden-sm", "hidden-xs");
        var i = a("._shop_item", t).filter((function(x) { // (10/26) 숨긴 상품(예시 모임 등)은 링크가 비어 카드가 안 생기고 화면이 비었어요 → 빼고 셈
          return !x.classList.contains("hide-prod");
        }));
        a(".b_cnt, h6 em", t).forEach((function(x) {
          x.textContent = i.length;
        }));
        if (i.length) {
          var o = i.map((function(t) {
            var e = n(".item-title a", t) || n('a[href*="idx="]', t), a = e ? e.getAttribute("href") : "", r = n("._org_img", t), s = r && (r.getAttribute("style") || "").match(/url\(["']?([^"')]+)/), i = n("img", t);
            return {
              idx: (a.match(/idx=(\d+)/) || [])[1],
              href: a,
              title: e ? e.textContent.trim() : "",
              img: s ? s[1] : i ? i.src : ""
            };
          })).filter((function(t) {
            return t.idx;
          }));
          !function() {
            var e = window.SF_CARDS || {}, s = document.createElement("div"), i = SFUI.shopTags || {}, c = SFUI.shopItems && SFUI.shopItems() || {}, l = o.map((function(t) {
              var n;
              if (e[t.idx]) {
                s.innerHTML = e[t.idx];
                var a = s.firstElementChild;
                a && a.setAttribute("href", t.href || a.getAttribute("href")), n = s.innerHTML;
              } else {
                var o = ((c[t.idx] || {}).tags || []).map((function(t) {
                  var e = i[t];
                  return e ? '<span class="sf-tag sf-tag--' + e[0] + '">' + e[1] + "</span>" : "";
                })).join("");
                n = '<a class="sf-ccard" href="' + r(t.href) + '"><span class="sf-ccard__thumb">' + (t.img ? '<img src="' + r(t.img) + '" alt="">' : "") + '</span><span class="sf-ccard__body"><strong>' + r(t.title) + "</strong>" + (o ? '<span class="sf-tags">' + o + "</span>" : "") + "</span></a>";
              }
              return '<li data-idx="' + t.idx + '">' + n + "</li>";
            })).join(""), d = document.createElement("div");
            d.className = "sf-scope r3-wish", d.innerHTML = '<ul class="sf-cards4 sf-cards4--grid r3-wish__grid">' + l + "</ul>", 
            a(".r3-wish__grid li", d).forEach((function(t) {
              var e = n(".sf-ccard__thumb", t);
              if (e) {
                var a = document.createElement("button");
                a.type = "button", a.className = "sf-wish", a.setAttribute("aria-pressed", "true"), 
                a.setAttribute("aria-label", "찜 취소"), a.setAttribute("data-idx", t.getAttribute("data-idx")), 
                a.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20s-7-4.4-7-10a4 4 0 017-2.6A4 4 0 0119 10c0 5.6-7 10-7 10z"/></svg>', 
                e.appendChild(a);
              }
            }));
            var u = n(".clearfix", t);
            u && u.classList.add("r3-wish-src"), d.addEventListener("click", (function(t) {
              var e = t.target.closest && t.target.closest(".sf-wish");
              if (e && (t.preventDefault(), t.stopPropagation(), !e.disabled)) {
                e.disabled = !0;
                var n = e.getAttribute("data-idx");
                fetch("/course/?idx=" + n, {
                  credentials: "same-origin"
                }).then((function(t) {
                  return t.text();
                })).then((function(t) {
                  var e = t.match(/addProdWish\('(s[0-9a-f]+)'/);
                  if (!e) throw 0;
                  return fetch("/shop/add_prod_wish.cm", {
                    method: "POST",
                    credentials: "same-origin",
                    headers: {
                      "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
                      "X-Requested-With": "XMLHttpRequest"
                    },
                    body: "prod_code=" + e[1]
                  }).then((function(t) {
                    return t.json();
                  }));
                })).then((function(t) {
                  var n = "add" === t.res;
                  e.setAttribute("aria-pressed", n ? "true" : "false"), e.setAttribute("aria-label", n ? "찜 취소" : "찜하기"), 
                  SFUI.toast && SFUI.toast(n ? "찜 목록에 담았어요" : "찜을 취소했어요");
                })).catch((function() {})).then((function() {
                  e.disabled = !1;
                }));
              }
            })), t.appendChild(d), t.classList.add("r3-wish-on");
          }();
        } else {
          var w = n(".clearfix", t), q = document.createElement("div");
          w && w.classList.add("r3-wish-src"), q.className = "sf-scope r3-wish r3-wish--empty",
          q.innerHTML = '<strong>아직 찜한 교육이 없어요</strong><span>마음에 드는 교육의 하트를 누르면 여기에 모여요</span><a class="sf-btn sf-btn--s" href="/course">강의 둘러보기</a>',
          t.appendChild(q), t.classList.add("r3-wish-on", "r3-wish-empty");
          // (11/2 사장님) 아임웹 '위시리스트가 없습니다' 글이 우리 빈 카드 위에 한 번 더 보였어요 → 그 글 줄은 숨겨요
          a("*", t).forEach((function(x) {
            if (q.contains(x) || x.children.length || !/(위시리스트|찜).*없|없습니다/.test(x.textContent)) return;
            var z = x.closest("p, div, li, td, tr");
            z = z && !z.contains(q) && t.contains(z) && z !== t ? z : x;
            // (12/4 사장님) 글을 감싼 빈 상자(padding 70px)가 남아 제목과 빈 카드 사이가 200px 벌어졌어요 → 그 글만 든 상자까지 숨겨요
            while (z.parentElement && z.parentElement !== t && z.parentElement.children.length === 1) z = z.parentElement;
            z.classList.add("r3-wish-src");
          }));
        }
      }
    }
  })), SFUI.register("r3Profile", (function() {
    function t() {
      var t = n(".r2-prof form");
      if (t && !t.__r3) {
        t.__r3 = 1;
        var e = n("input[name=marketing_sms_agree]", t), r = n("input[name=marketing_email_agree]", t), s = (e || r) && (e || r).closest(".input_block, .form-group");
        // (12/4) 소셜 로그인 연결 칸은 다시 보여요 — 같은 이메일로 이미 가입한 회원이 카카오를 연결할 곳이 이것뿐이에요(숨기면 카카오 가입이 '아이디 정보가 올바르지 않습니다'로 막혀요)
        s && s.classList.add("r2-hide");
        var sb = n("._join_btn", t), sg = sb && sb.closest(".input_block, .form-group"), sn = n(".sns_login_form", t);
        sg && sn && sg.parentNode === sn.parentNode && sg.parentNode.insertBefore(sn, sg); // 저장 단추 아래에 떨어져 있던 것을 위로
        var i = n(".r2-noti input.r2-switch", t);
        if (i && (e || r)) !!(e && e.checked || r && r.checked) && !i.checked && (i.checked = !0, 
        i.dispatchEvent(new Event("change"))), i.setAttribute("aria-checked", String(i.checked)), 
        i.addEventListener("change", (function() {
          [ e, r ].forEach((function(t) {
            t && t.checked !== i.checked && t.click(), t && (t.checked = i.checked);
          }));
        }));
        var o = n(".r2-prof-cur", t);
        o && o.classList.add("r2-hide");
      }
    }
    /^\/shop_mypage/.test(location.pathname) && !window.__r3Prof && (window.__r3Prof = 1, 
    new MutationObserver(rafOnce(t)).observe(document.body, {
      childList: !0,
      subtree: !0
    }), t(), document.addEventListener("click", (function(t) {
      var e = t.target.closest && t.target.closest(".r2-prof form ._join_btn");
      if (e && !e.__r3pass) {
        var a = e.closest("form"), r = a && n("input[name=passwd_org]", a);
        r && !r.value && (t.preventDefault(), t.stopImmediatePropagation(), function(t) {
          var e = document.createElement("div");
          e.className = "r3-pwdlg", e.setAttribute("role", "dialog"), e.setAttribute("aria-modal", "true"), 
          e.setAttribute("aria-labelledby", "r3-pwdlg-t"), e.innerHTML = '<div class="r3-pwdlg__box"><h3 id="r3-pwdlg-t">비밀번호 확인</h3><p>회원 정보를 지키기 위해 저장 전에 한 번만 확인해요.</p><input type="password" autocomplete="current-password" placeholder="현재 비밀번호"><div class="r3-pwdlg__btns"><button type="button" class="is-cancel">취소</button><button type="button" class="is-ok">저장</button></div></div>', 
          document.body.appendChild(e);
          var a = n("input", e);
          function r() {
            e.remove();
          }
          function s() {
            if (a.value) {
              var e = a.value;
              r(), t(e);
            } else a.focus();
          }
          setTimeout((function() {
            a.focus();
          }), 30), n(".is-cancel", e).addEventListener("click", r), e.addEventListener("click", (function(t) {
            t.target === e && r();
          })), n(".is-ok", e).addEventListener("click", s), a.addEventListener("keydown", (function(t) {
            "Enter" === t.key && s(), "Escape" === t.key && r();
          }));
        }((function(t) {
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(r, t), 
          r.dispatchEvent(new Event("input", {
            bubbles: !0
          })), r.dispatchEvent(new Event("change", {
            bubbles: !0
          })), e.__r3pass = 1, e.click(), setTimeout((function() {
            e.__r3pass = 0;
          }), 500);
        })));
      }
    }), !0));
  })), SFUI.register("r3RefundText", (function() {
    for (var t, e = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, null), n = []; t = e.nextNode(); ) t.nodeValue.indexOf("(예시 규정)") > -1 && n.push(t);
    n.forEach((function(t) {
      t.nodeValue = "첫 회차 시작 전 전액 · 2회차 끝나기 전 2/3 · 3회차 시작 전 1/2 · 그 뒤 환불 없음 (평생교육법 기준 · 자세한 내용은 약관 및 정책 › 환불 정책)";
    }));
  })), SFUI.register("r3ShopTweaks", (function() {
    var t = 0;
    function e(t) {
      if (!t.querySelector(".r3-shop-tw")) {
        var e = document.createElement("style");
        e.className = "r3-shop-tw", e.textContent = ".iw-shop-card[data-kind] .iw-shop-product-summary{display:none!important}.r3-one-page{display:none!important}", 
        t.appendChild(e);
      }
      var n = t.querySelector(".iw-shop-paging"), a = t.querySelector(".iw-shop-pagination"), r = n ? /(^|\D)1\s*\/\s*1(\D|$)/.test(n.textContent) : !!a && a.querySelectorAll("a,button").length <= 1;
      [ n, a ].forEach((function(t) {
        t && t.classList.toggle("r3-one-page", r);
      }));
    }
    !function n() {
      a(".js-custom-widget-container").forEach((function(t) {
        var n = t.shadowRoot;
        n && n.querySelector(".iw-shop-card") && (e(n), n.__r3tw || (n.__r3tw = 1, new MutationObserver((function() {
          e(n);
        })).observe(n, {
          childList: !0,
          subtree: !0
        })));
      })), t++ < 20 && setTimeout(n, 500);
    }();
  })), SFUI.register("r3NoOpt", (function() {
    var t = n(".sf-pv .goods_select");
    n(".sf-pv") && document.documentElement.classList.toggle("r3-noopt", !t || !t.textContent.replace(/\s/g, ""));
  })), SFUI.register("r3HeadBr", (function() {
    var t;
    window.__r3HeadBr || (window.__r3HeadBr = 1, window.addEventListener("resize", (function() {
      clearTimeout(t), t = setTimeout(e, 200);
    })), "complete" === document.readyState ? e() : window.addEventListener("load", e), 
    setTimeout(e, 1500));
    function e() {
      a("h1 br, h2 br, h3 br").forEach((function(t) {
        for (var e = t.parentElement, n = [], a = t.previousSibling; a && "BR" !== a.nodeName; ) 1 === a.nodeType && n.unshift(a), 
        a = a.previousSibling;
        if (e.classList.remove("r3-nobr"), !(n.length < 2 || window.innerWidth > 767) && n[n.length - 1].offsetTop > n[0].offsetTop + 4) {
          var r = t.previousSibling;
          r && 3 === r.nodeType && /\s$/.test(r.textContent) || t.parentNode.insertBefore(document.createTextNode(" "), t), 
          e.classList.add("r3-nobr");
        }
      }));
    }
  }));
  // (10/26) 예시 모임(15~22) 대신 실제로 연 행사(29~51) — 모집 중이 먼저, 나머지는 최근 순
  var x = [[29, "시니어 비즈니스 투자 IR 및 Funding 전략", "d77f2f27fca38"], [30, "AI 시대, 노인 돌봄의 미래 Care-Tech 2026", "a7d4900cfc65a"], [31, "AI 시대, 엔딩 테크의 미래 Care-Tech 2026", "facf4b6cda539"], [32, "AI 시대, 초고령사회 돌봄 패러다임 속 시설 특화 전략", "f1a51c0e1b709"], [33, "AI 시대, 시니어 비즈니스 미래 Care-Tech 2026", "8dfa4bc36eff5"], [34, "AI 시대, 돌봄 산업의 미래: Care-Tech 2026 특별 세션", "59c091757aa28"], [35, "AI 시대, 시니어 산업의 미래와 기회 [SENIOR FUTURE X ACPR 2026]", "7847228203319"], [36, "[워크숍] 시니어 제품, 프리미엄 '라이프스타일'을 입다", "57c337c3f7ca1"], [37, "AI시대, Care-Tech 2026 세미나 | 돌봄 산업의 현재와 기회", "9731d41f40dc8"], [38, "세대 교류 북토크 — 시니어 산업의 미래와 노후 대비", "50e268bb2a9df"], [39, "시니어트렌드 2027 북토크 (초고령사회 대전환 지도)", "fcc28a7051fd0"], [40, "성남시니어혁신센터 강연 — 푸드테크와 AI와 시니어 비즈니스", "8b28babfb60f5"], [41, "성남시니어산업혁신센터 탐방 (시니어퓨처 8기)", "8f95e202999ea"], [42, "KB골든라이프 에이지테크랩 현장 스터디", "b5e13e7969c93"], [43, "KB골든라이프 에이지테크랩 현장 스터디 (10기 기간 회차)", "a8b1d80350106"], [44, "시니어 비즈니스 커피챗 네트워킹 (7/4)", "e009c0af9a4e8"], [45, "성남시니어혁신센터 고령친화제품 현장 투어", "208fa82b9b036"], [46, "시니어 비즈니스 커피챗 네트워킹 (8/1)", "79576d5586082"], [47, "시니어 비즈니스, 에이지테크 포럼 & 커피챗 네트워킹 (부산)", "90e56a9f2db10"], [48, "GLOBAL AGETECH FORUM IN BUSAN", "a3977596b5f99"], [49, "KB골든라이프 종로평창카운티 실버타운 현장 스터디", "fe41b99cf139c"], [50, "시니어 비즈니스 커피챗 네트워킹 — 케어닥 박재병 대표", "7cee9f2c00c68"], [51, "시니어퓨처 8기 멤버 커피챗", "e9e4554127fde"]];
  SFUI.register("r3HomeMeet", (function() {
    var t = n(".sf-cards4--meet");
    if (t && !t.classList.contains("r3-meet-ok")) {
      var e = SFUI.shopItems && SFUI.shopItems() || {}, s = Date.now(), i = a(".sf-mcard__meta svg", t).map((function(t) {
        return t.outerHTML;
      })), o = x.map((function(t) {
        var n = e[t[0]] || {}, a = Date.parse(n.start || "") || 0, r = Date.parse(n.deadline || "") || a;
        return {
          idx: t[0],
          name: t[1],
          img: "https://cdn.imweb.me/upload/S20261016dceb77aecc2e2/" + t[2] + ".jpg",
          it: n,
          st: a,
          open: r && s < r
        };
      })).sort((function(t, e) {
        return t.open !== e.open ? t.open ? -1 : 1 : t.open ? t.st - e.st : e.st - t.st;
      })).slice(0, 4);
      t.innerHTML = o.map((function(t) {
        var e = t.it, n = (SFUI.isEvent ? SFUI.isEvent(e.kind) : "이벤트" === e.kind);
        return '<li><a class="sf-ccard sf-mcard" href="/community/?idx=' + t.idx + '"><span class="sf-ccard__thumb"><img src="' + t.img + '" alt="" loading="lazy"></span><span class="sf-ccard__body"><span class="sf-tags"><span class="sf-tag sf-tag--' + (n ? "event" : "meet") + '">' + r(e.kind || "모임") + "</span>" + (t.open ? '<span class="sf-tag sf-tag--recruit">모집 중</span>' : '<span class="sf-tag sf-tag--closed">모집 마감</span>') + "</span><strong>" + r(t.name) + '</strong><span class="sf-mcard__meta">' + (e.date ? "<span>" + (i[0] || "") + r(e.date) + "</span>" : "") + (e.place ? "<span>" + (i[1] || "") + r(e.place) + "</span>" : "") + "</span></span></a></li>";
      })).join(""), t.classList.add("r3-meet-ok");
    }
  })), SFUI.register("r3BizFloat", (function t() {
    var e = n(".sf-biz .r2-float");
    if (!e) {
      var a = (window.__r3FlTry || 0) + 1;
      return window.__r3FlTry = a, void (n(".sf-biz") && a < 20 && setTimeout(t, 250));
    }
    if (!n(".r3-fl-track", e)) {
      var r = [].slice.call(e.children);
      if (r.length) {
        var s = document.createElement("div");
        s.className = "r3-fl-track", r.forEach((function(t) {
          s.appendChild(t);
        })), r.forEach((function(t) {
          var e = t.cloneNode(!0);
          e.classList.add("r3-fl-dup"), s.appendChild(e);
        })), e.appendChild(s);
      }
    }
  })), SFUI.register("r3PartnerQA", (function() {
    var t = n(".sf-ap-grid");
    if (t && !t.classList.contains("r3-qa")) {
      var e = [].slice.call(t.children).filter((function(t) {
        return n("b", t) && n("p", t);
      }));
      if (e.length) if (e.forEach((function(t, e) {
        t.style.setProperty("--i", e), n("b", t).classList.add("r3-qa__q");
        var a = n("p", t);
        a.classList.add("r3-qa__a"), a.insertAdjacentHTML("afterbegin", '<i aria-hidden="true">✓</i>');
      })), t.classList.add("r3-qa"), "IntersectionObserver" in window) {
        var a = new IntersectionObserver((function(e) {
          e[0].isIntersecting && (t.classList.add("is-in"), a.disconnect());
        }), {
          threshold: 0,
          rootMargin: "0px 0px 8% 0px"
        });
        a.observe(t);
      } else t.classList.add("is-in");
    }
  })), SFUI.register("r3PartnerDraft", (function() {
    if (/^\/partner\/?$/.test(location.pathname) && !window.__r3PtDraft) {
      var t = n(".sf-scope") || document.body;
      if (/확인 필요/.test(t.textContent)) {
        window.__r3PtDraft = 1;
        for (var e, a = [ [ /판매 금액의 00%를 매월 정산해 드려요\.\s*\(확인 필요\)/, "판매 금액에 따라 매월 정산해 드려요." ], [ /운영팀이 영업일 기준 00일 안에 검토해요\.\s*\(확인 필요\)/, "운영팀이 검토한 뒤 결과를 알려 드려요." ], [ /\s*·\s*이름 확인 필요/, "" ], [ /\s*\(확인 필요\)/, "" ] ], r = document.createTreeWalker(t, NodeFilter.SHOW_TEXT), s = []; e = r.nextNode(); ) /확인 필요/.test(e.nodeValue) && s.push(e);
        s.forEach((function(t) {
          var e = t.nodeValue;
          a.forEach((function(t) {
            e = e.replace(t[0], t[1]);
          })), t.nodeValue = e;
        }));
      }
    }
  })), SFUI.register("r3WriteToPartner", (function() {
    /^\/(insight|help)\b/.test(location.pathname) && a("a.btn").forEach((function(t) {
      // (10/23 사장님 결정) 글 아래 '글쓰기'를 '파트너 지원'으로 바꿔 두던 것 → 회색 네모 버튼으로 어색하게 보여 아예 숨김(글은 관리자에서 씀)
      "글쓰기" !== t.textContent.trim() && !t.classList.contains("r3-to-partner") || (t.hidden = !0, t.style.display = "none");
    }));
  })), SFUI.register("r3ShareName", (function() {
    a("button.comment_num[data-sns-share]").forEach((function(t) {
      t.getAttribute("aria-label") || t.textContent.trim() || t.setAttribute("aria-label", "공유하기");
    }));
  })), SFUI.register("r3SearchEmpty", (function() {
    var t = n(".sf-sr-title");
    function e() {
      /^‘’/.test(t.textContent.trim()) && (t.textContent = "무엇을 찾고 계세요?");
    }
    t && !new URLSearchParams(location.search).get("keyword") && (e(), SFUI.once(t, "R3SrEmpty") && new MutationObserver(e).observe(t, {
      childList: !0,
      characterData: !0,
      subtree: !0
    }));
  })), SFUI.register("r3ClosedCta", (function() {
    if (n(".sf-pv .sf-pv-tags .sf-tag--closed")) {
      var t = n(".sf-pv--live") ? "신청이 마감되었어요" : "모집이 마감되었어요";
      document.documentElement.classList.add("r3-closed"), a(".sf-pv .buy_btns.pc ._btn_buy, .buy_btns.mobile a.buy, .buy_btns.mobile .defualt.buy, .buy_btns.mobile ._btn_buy, .r3-tbar__btn").forEach((function(e) {
        e.textContent.trim() !== t && (e.textContent = t), e.classList.add("is-disabled", "r3-closed-btn"), 
        e.setAttribute("aria-disabled", "true");
      })), window.__r3Closed || (window.__r3Closed = 1, document.addEventListener("click", (function(t) {
        t.target.closest && t.target.closest(".r3-closed-btn") && (t.preventDefault(), t.stopImmediatePropagation());
      }), !0));
    }
  })), SFUI.register("r3TabletBar", (function() {
    var t = n(".sf-pv"), e = n(".sf-pv__side"), s = n(".sf-pv .buy_btns.pc ._btn_buy");
    if (t && e && s && !n(".r3-tbar")) {
      var i = n(".sf-pv .view_tit"), o = i ? i.cloneNode(!0) : null;
      o && a(".ns-icon, img, i", o).forEach((function(t) {
        t.remove();
      }));
      var c = f(o ? o.textContent : ""), l = f((n(".sf-pv .pay_detail .real_price") || {}).textContent || ""), d = document.createElement("div");
      d.className = "r3-tbar", d.setAttribute("aria-hidden", "true"), d.innerHTML = '<div class="r3-tbar__in"><div class="r3-tbar__t"><b>' + r(c) + "</b>" + (l && !n(".sf-pv--live") ? "<span>" + r(l) + "</span>" : "") + '</div><button type="button" class="r3-tbar__btn" tabindex="-1">' + r(f(s.textContent) || "신청하기") + "</button></div>", 
      document.body.appendChild(d);
      var u = n(".r3-tbar__btn", d);
      u.addEventListener("click", (function() {
        var t = n(".sf-pv .goods_select");
        t && t.textContent.replace(/\s/g, "") ? e.scrollIntoView({
          behavior: "smooth",
          block: "start"
        }) : s.click();
      })), new IntersectionObserver((function(t) {
        var e = p() && !t[0].isIntersecting && t[0].boundingClientRect.top < 0;
        d.classList.toggle("is-on", e), document.body.classList.toggle("r3-tbar-on", e), 
        d.setAttribute("aria-hidden", e ? "false" : "true"), u.tabIndex = e ? 0 : -1, document.body.classList.toggle("r3-tbar-pad", p());
      })).observe(s);
    }
    function f(t) {
      return String(t || "").replace(/\s+/g, " ").trim();
    }
    function p() {
      return window.innerWidth >= 768 && window.innerWidth <= 1023;
    }
  })), SFUI.register("r3HRowReveal", (function() {
    if (!window.__r3HRow && "IntersectionObserver" in window) {
      window.__r3HRow = 1;
      var t, e = new IntersectionObserver((function(t) {
        t.forEach((function(t) {
          t.isIntersecting && (a(".sf-rv", t.target).forEach((function(t) {
            t.classList.add("is-in"), setTimeout((function() {
              t.classList.remove("sf-rv", "is-in");
            }), 1300);
          })), e.unobserve(t.target));
        }));
      }), {
        threshold: 0,
        rootMargin: "0px 0px 8% 0px"
      });
      setTimeout(r, 300), setTimeout(r, 2e3), window.addEventListener("resize", (function() {
        clearTimeout(t), t = setTimeout(r, 300);
      })), document.addEventListener("scroll", (function(t) {
        var e = t.target;
        e && 1 === e.nodeType && a(".sf-rv:not(.is-in)", e).forEach((function(t) {
          t.classList.add("is-in");
        }));
      }), {
        capture: !0,
        passive: !0
      });
    }
    function r() {
      a("ul, ol, div").forEach((function(t) {
        if (!(t.__r3hr || t.scrollWidth <= t.clientWidth + 4) && n(".sf-rv", t)) {
          var a = getComputedStyle(t).overflowX;
          "auto" !== a && "scroll" !== a || (t.__r3hr = 1, e.observe(t));
        }
      }));
    }
  })), SFUI.register("r3RvStagger", (function() {
    function t() {
      var t = {};
      a(".sf-rv:not(.is-in)").forEach((function(e) {
        var n = e.getBoundingClientRect();
        if (n.height) {
          var a = Math.round(n.top + window.scrollY);
          (t[a] = t[a] || []).push([ n.left, e ]);
        }
      })), Object.keys(t).forEach((function(e) {
        t[e].sort((function(t, e) {
          return t[0] - e[0];
        })).forEach((function(t, e) {
          t[1].style.setProperty("--sf-rv-delay", 70 * Math.min(e, 5) + "ms");
        }));
      }));
    }
    setTimeout(t, 0), setTimeout(t, 1200);
  })), SFUI.register("r3Countdown", (function() {
    a(".sf-pv-cd__t").forEach((function(t) {
      if (!t.__r3cd) {
        t.__r3cd = 1;
        var e = a("b[data-unit]", t);
        if (e.length) {
          var n = {
            d: "일",
            h: "시간",
            m: "분",
            s: "초"
          };
          [].slice.call(t.childNodes).forEach((function(t) {
            3 === t.nodeType && t.remove();
          })), e.forEach((function(e) {
            var a = document.createElement("span");
            a.className = "r3-cd-cell", t.insertBefore(a, e), a.appendChild(e);
            var r = document.createElement("small");
            r.textContent = n[e.getAttribute("data-unit")] || "", a.appendChild(r);
          })), t.classList.add("r3-cd");
        }
      }
    }));
  })), SFUI.register("r3FtLinks", (function() {
    a(".sf-ft a[data-sf-ft]").forEach((function(t) {
      var e = t.textContent.trim();
      /개인정보/.test(e) ? (t.removeAttribute("data-sf-ft"), t.href = "/terms#privacy") : /이용약관/.test(e) && (t.removeAttribute("data-sf-ft"), 
      t.href = "/terms#terms");
    }));
  }));
  // (10/26) 게시판 첫 페이지를 읽어 홈·상세 후기를 채우던 L()·T() 삭제 — 후기는 SFUI.reviewData(patch/06a)로
  SFUI.register("r3ReviewData", (function() {
    var t = n("#sf-pv-review [data-sf-track]");
    t && t.classList.add("r3-rv-ready");
    // (12/24) 상세 후기도 옆으로 넘길 때 사진이 빈칸으로 보였어요 → 후기 칸이 가까워지면 화면 밖 1500px 까지의 카드 사진을 미리 받아요(47장을 한꺼번에 받지는 않아요)
    if (t && SFUI.once(t, "ReviewPhotos")) {
      var near = new IntersectionObserver((function(x) {
        if (!x.some((function(y) { return y.isIntersecting; }))) return;
        near.disconnect();
        var side = new IntersectionObserver((function(z) {
          z.forEach((function(y) { y.isIntersecting && (y.target.loading = "eager", side.unobserve(y.target)); }));
        }), { root: t, rootMargin: "0px 1500px" });
        a("img", t).forEach((function(m) { side.observe(m); }));
      }), { rootMargin: "1200px 0px" });
      near.observe(t);
    }
    if (!/^\/review\/?$/.test(location.pathname) || /bmode=|idx=/.test(location.search)) return;
    var board = n('[data-widget-type="board"]'), list = board && n('.list-style', board);
    if (!list || !SFUI.once(list, 'ReviewPages')) return;
    var restore = SFUI.reviewNavigation && SFUI.reviewNavigation.list(list);
    var placed = [], hold = [], place = function (cards, more) {
      var o = SFUI.spreadReviews(hold.splice(0).concat(cards), function (x) { return x.getAttribute('data-sf-ph'); }, placed, more && hold);
      hold.forEach(function (x) { x.remove(); });
      o.forEach(function (x) { list.appendChild(x); });
      placed = placed.concat(o);
    };
    SFUI.styleReviewCards(list);
    place(a('._card_wrap', list), true);
    collectBoard(board, list, function (fragment) {
      SFUI.styleReviewCards(fragment);
      place(a('._card_wrap', fragment), true);
      }, function (more) { if (!more) place([]); if (restore) restore(!more); })();
  })), SFUI.register("r3RefOrder", (function() {
    if (/^\/shop_payment\/?$/.test(location.pathname) && !window.__r3RefOrder) {
      window.__r3RefOrder = 1;
      var t = function() {
        try {
          return SFUI.referral && SFUI.referral.get();
        } catch (t) {
          return null;
        }
      }();
      if (t && String(t).toUpperCase() !== i) { // 내 코드는 대소문자 상관없이 건너뛰어요
        var e, n = !1;
        // (11/2 QA) 화면 그리기 신호(rAF)는 앱을 잠깐 벗어나거나 창이 가려지면 멈춰요 → 1초마다 한 번 더 확인(30초까지)
        var iv = setInterval(r, 1e3);
        r(), (e = new MutationObserver(rafOnce(r))).observe(document.body, {
          childList: !0,
          subtree: !0
        }), setTimeout((function() {
          e && e.disconnect(), clearInterval(iv);
        }), 3e4);
      }
    }
    function r() {
      if (!n) {
        var r = document.getElementById("oms-shop-payment");
        if (r) {
          var s = a("*", r).filter((function(t) {
            return !t.children.length && /^추천인 코드/.test(t.textContent.trim());
          }))[0];
          if (s) {
            // (11/2 QA) 위로 올라가다 글 칸이 둘 이상인 칸에 닿으면 멈춰요 — 결제 화면이 그려지는 중엔 제목만 먼저 와서 적립금 칸을 잡고 멈췄어요(11/2 운영 재현: 추천인 코드가 안 들어감)
            for (var i = s, o = null, c = 0; c < 6 && i && !o; c++) {
              var qs = (i = i.parentElement) ? i.querySelectorAll("input[type=text], input:not([type]), textarea") : [];
              if (!i || qs.length > 1 || /적립금|쿠폰|포인트/.test(i.textContent || "")) break; // 적립금·쿠폰 칸까지 올라가면 멈춰요
              o = qs[0] || null;
            }
            // (11/2 QA) 한 번 넣고 멈추면, 결제 화면이 곧바로 다시 그려지며 칸이 비어 코드가 빠졌어요(11/2 운영 재현) → 30초 동안 비면 다시 넣어요
            //   손님이 칸을 직접 고치면(isTrusted 입력) 그때부터는 손대지 않아요
            if (o && !o.__sfRefUser) {
              o.__sfRefBound || (o.__sfRefBound = 1, o.addEventListener("input", (function(ev) { ev.isTrusted && (o.__sfRefUser = 1, n = !0, e && e.disconnect(), clearInterval(iv)); }))); // 손님이 고치면 그 자리에서 완전히 멈춰요(칸이 새로 그려져도)
              if (!o.value) {
                var l = "TEXTAREA" === o.tagName ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
                Object.getOwnPropertyDescriptor(l, "value").set.call(o, t), o.dispatchEvent(new Event("input", {
                  bubbles: !0
                })), o.dispatchEvent(new Event("change", {
                  bubbles: !0
                }));
                window.__sfRefTracked || (window.__sfRefTracked = 1, window.SFT && SFT.track("referral_checkout", { ref: t }));
              }
            } else o && (n = !0, e && e.disconnect());
          }
        }
      }
    }
  })), SFUI.register("r3RefApply", (function() {
    if (/^\/partners\/?$/.test(location.pathname) && !window.__r3RefApply) {
      window.__r3RefApply = 1;
      var t = 0;
      !function e() {
        var s = n(".sf-pt [data-sf-form-slot]") || n("[data-sf-form-slot]"), o = s && n("textarea", s);
        if (o) {
          if (function(t) {
            var e = a("input[type=radio]", t).filter((function(t) {
              return /^적립금/.test(t.value);
            }))[0];
            e && !e.checked && e.click();
            var n = e && (e.closest(".form-group") || e.closest("[class*=form]"));
            n && n.classList.add("r3-hide-pay"), a(".form-group", t).forEach((function(t) {
              var e = a("*", t).filter((function(t) {
                return !t.children.length && /^연락처/.test(t.textContent.trim());
              }))[0], n = a("input", t).filter((function(t) {
                return "hidden" !== t.type;
              }));
              if (e && !(n.length < 2)) {
                t.classList.add("r3-phone");
                for (var r = n[0].parentElement; r && r !== t && !n.every((function(t) {
                  return r.contains(t);
                })); ) r = r.parentElement;
                r && r.classList.add("r3-phone__row");
              }
            }));
          }(s), i) {
            if (!n(".r3-refcode", s)) {
              var c = document.createElement("div");
              c.className = "r3-refcode", c.innerHTML = '<span class="r3-refcode__l">내 추천 코드</span><b>' + r(i) + '</b><span class="r3-refcode__d">신청서와 함께 보내져요 · 보상은 적립금으로 드려요</span>', 
              s.insertBefore(c, s.firstChild);
            }
            var l = n(".sf-pt-code");
            if (l && SFUI.once(l, "R3CODE")) {
              var d = n("small", l), u = n("b", l), f = n("[data-sf-copy]", l);
              d && (d.textContent = "내 추천 코드"), u && (u.textContent = i), f && f.setAttribute("data-sf-copy", i);
            }
            s.addEventListener("mousedown", (function(t) {
              t.target.closest("button, a, input[type=submit]") && !t.target.closest("textarea") && p();
            }), !0), s.addEventListener("submit", p, !0);
          }
        } else t++ < 40 && setTimeout(e, 250);
        function p() {
          if (!(o.value.indexOf(i) >= 0)) {
            var t = "[추천 코드: " + i + "]\n" + o.value;
            Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set.call(o, t), 
            o.dispatchEvent(new Event("input", {
              bubbles: !0
            })), o.dispatchEvent(new Event("change", {
              bubbles: !0
            }));
          }
        }
      }();
    }
  })), SFUI.register("r3PayNoPickup", (function() {
    function t() {
      var t = document.getElementById("oms-shop-payment");
      t && a("*", t).forEach((function(e) {
        if (!e.children.length && "방문수령 위치" === e.textContent.trim()) {
          for (var n = e, a = 0; a < 6 && n.parentElement && n.parentElement !== t && !n.querySelector("input"); a++) n = n.parentElement;
          n && n.querySelector("input") && !n.querySelector("input").required && (n.style.display = "none");
        }
      }));
    }
    /^\/shop_payment\/?$/.test(location.pathname) && !window.__r3PayNP && (window.__r3PayNP = 1, 
    t(), new MutationObserver(rafOnce(t)).observe(document.body, {
      childList: !0,
      subtree: !0
    }));
  })), SFUI.register("r3Cs", (function() {
    a(".sf-ft-cs p").forEach((function(t) {
      /평일 10:00/.test(t.textContent) && (t.textContent = "카카오톡 채널 · 이메일로 문의를 받아요");
    }));
  }));
})()
