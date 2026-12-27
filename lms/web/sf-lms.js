/* 시니어퓨처 자체 강의실 화면 (/learn-run 에서만 불러와요). 옛 브라우저용 ES5 문법.
   설정: window.SF_LMS = { api: '서버 주소' } (관리 화면을 다른 곳에 두면 admin: '주소' 도)  · 화면 구성은 docs/자체LMS/01-런런-분석.md 의 화면 목록과 1:1.
   웨비나 신청 카드: <div class="learnrun-webinar" data-webinar="웨비나 ID"> 가 있는 화면이면 어디서나 그 자리에 신청 폼을 그려요(로그인 없음).
   상품 화면(/shop_view)에서는 SF_LMS.product = 상품 번호 로 불러와, 수강 중인 회원에게 구매 대신 [수강하기]만 보여 줘요.
   화면 주소: #/my 내 학습 · #/courses 강좌목록 · #/courses/ID[/레슨ID] · #/learn/강좌ID/레슨ID · #/qna · #/assignments[/ID] · #/quiz/강좌ID · #/certificates · #/teach */
(function () {
  var CFG = window.SF_LMS || {};
  if (!CFG.api || window.__sfLms) return;
  window.__sfLms = 1;
  var API = CFG.api.replace(/\/$/, ''), TOK = 'sf_lms_tok', BACK = 'sf_lms_back'; // BACK: 로그인하러 가기 전에 보려던 화면
  var ADMIN = CFG.admin || (API.charAt(0) === '/' ? '/admin/' : 'https://seniorfuture100-pixel.github.io/seniorfuture-site/lms/admin/'); // 관리 화면(시험 서버는 같은 주소 아래)
  var app, view, player, saver, state = { watched: 0, last: -1, pos: 0, dur: 0, lesson: null };
  var seq = 0, first = true; // seq: 화면을 옮길 때마다 1씩 올라요 — 늦게 온 앞 화면 응답을 버리는 데 써요

  // ── 도구 ──
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function $(sel, root) { return (root || app).querySelector(sel); }
  function mins(sec) { sec = +sec || 0; return sec < 60 ? (sec ? sec + '초' : '') : Math.round(sec / 60) + '분'; }
  // 서버 시각(UTC)을 한국 날짜로 (9시간 더한 뒤 자르기)
  function day(iso) {
    var t = Date.parse(iso);
    return !iso ? '' : (isNaN(t) ? String(iso) : new Date(t + 324e5).toISOString()).slice(0, 10).replace(/-/g, '.');
  }
  function ico(name) {
    var p = {
      home: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
      play: '<path d="M8 5v14l11-7z"/>', check: '<path d="m5 12.5 4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2.4"/>',
      event: '<path d="M8 2v2h8V2h2v2h2a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h2V2zM5 10v10h14V10zm7 3h5v5h-5z"/>',
      lock: '<path d="M7 10V8a5 5 0 0 1 10 0v2h1a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1zm2 0h6V8a3 3 0 0 0-6 0z"/>',
      list: '<path d="M4 6h16v2H4zm0 5h16v2H4zm0 5h16v2H4z"/>', down: '<path d="m6 9 6 6 6-6" fill="none" stroke="currentColor" stroke-width="2"/>',
      clock: '<path d="M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18zm0 2a7 7 0 1 0 0 14 7 7 0 0 0 0-14zm1 2.5v4l3 1.8-1 1.7-4-2.5v-5z"/>', eye: '<path d="M12 5c5 0 8.5 4 10 7-1.5 3-5 7-10 7s-8.5-4-10-7c1.5-3 5-7 10-7zm0 2.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9zm0 2a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5z"/>',
      up: '<path d="M12 15V4m0 0L8 8m4-4 4 4M5 19h14" fill="none" stroke="currentColor" stroke-width="2"/>', save: '<path d="M12 4v10m0 0 4-4m-4 4-4-4M5 19h14" fill="none" stroke="currentColor" stroke-width="2"/>', out: '<path d="M14 5h5v5m0-5-8 8M10 6H6v12h12v-4" fill="none" stroke="currentColor" stroke-width="2"/>', print: '<path d="M7 3h10v5H7zM5 9h14a2 2 0 0 1 2 2v6h-4v4H7v-4H3v-6a2 2 0 0 1 2-2zm4 6v4h6v-4z"/>', camera: '<path d="M9 5h6l1.5 2H20a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1h3.5zm3 4.5a4 4 0 1 0 0 8 4 4 0 0 0 0-8z"/>',
      warn: '<path d="M12 3.5 22 20.5H2zm-1 6v5h2v-5zm0 6.5v2h2v-2z" fill-rule="evenodd"/>', info: '<path d="M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20zm-1 5v2h2V7zm0 4v6h2v-6z" fill-rule="evenodd"/>',
      search: '<path d="M10.5 3a7.5 7.5 0 0 1 5.9 12.1l4.2 4.3-1.4 1.4-4.3-4.2A7.5 7.5 0 1 1 10.5 3zm0 2a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11z"/>', book: '<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zm3 0v10h10V5z"/>', users: '<path d="M8 11a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7zm8 0a3 3 0 1 1 0-6 3 3 0 0 1 0 6zM1.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6zm14.6 0c0-1.9-.6-3.5-1.7-4.7.5-.2 1-.3 1.6-.3 3 0 5.5 2 5.5 5z"/>'
    }[name];
    return '<svg class="lms-ico" viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true">' + p + '</svg>';
  }
  // 아임웹이 화면에 적어 둔 로그인 회원 코드를 찾아요(서버가 다시 확인해요)
  function memberCode() {
    if (CFG.memberCode) return CFG.memberCode;
    var s = document.scripts, m;
    for (var i = 0; i < s.length; i++) if (!s[i].src && (m = /memberCode\s*:\s*["'](m[0-9a-zA-Z]{8,40})["']/.exec(s[i].textContent))) return m[1];
    return '';
  }
  // 상태 0 = 인터넷 끊김·20초 넘김·읽을 수 없는 응답
  function xhr(method, path, body, token, cb) {
    var x = new XMLHttpRequest(), end = false;
    var fin = function (st, d) { if (!end) { end = true; cb(st, d); } };
    x.open(method, API + path, true);
    x.timeout = 20000;
    x.setRequestHeader('content-type', 'application/json');
    if (token) x.setRequestHeader('authorization', 'Bearer ' + token);
    x.onreadystatechange = function () {
      if (x.readyState !== 4 || !x.status) return;
      var d = null; try { d = JSON.parse(x.responseText); } catch (e) {}
      if (d === null || typeof d !== 'object') return fin(x.status === 200 ? 0 : x.status, {});
      fin(x.status, d);
    };
    x.onerror = x.ontimeout = x.onabort = function () { fin(0, {}); };
    x.send(body ? JSON.stringify(body) : null);
  }
  // 로그인은 한 번에 하나만 보내고, 그동안 온 요청은 같이 기다려요(동시에 2번 보내면 처음 온 회원이 오류를 봤어요)
  // 본인 확인(서버에 LMS_AUTH_MODE 를 넣었을 때만 필요해요): CFG.auth(이메일 인증 도구)나 CFG.getLoginProof 가 있으면 그 증표를 함께 보내요. 없으면 회원 코드만 보내요
  var waitLogin = null;
  function login(cb, given) {
    var code = memberCode();
    if (!code) return cb('', 401, {});
    if (waitLogin) return waitLogin.push(cb);
    waitLogin = [cb];
    var send = function (proof) {
      xhr('POST', '/auth/session', proof ? { memberCode: code, proof: proof } : { memberCode: code }, null, function (st, d) {
        var q = waitLogin, tk = st === 200 && d.token ? d.token : '';
        waitLogin = null;
        if (tk) try { sessionStorage.setItem(TOK, code + '|' + tk); } catch (e) {}
        for (var i = 0; i < q.length; i++) q[i](tk, tk ? 200 : st === 200 ? 0 : st, d);
      });
    };
    if (given) send(given);
    else if (CFG.auth) CFG.auth.getSession().then(function (r) { send(r && r.data && r.data.session ? r.data.session.access_token : ''); }, function () { send(''); });
    else if (typeof CFG.getLoginProof === 'function') CFG.getLoginProof(send);
    else send('');
  }
  // 이메일 본인 확인: 인증 메일은 본인이 버튼을 눌러야만 가요
  function emailLogin(msg0) {
    var s0 = seq, f, email, pin, go, again, msg, sent = false;
    set('<form class="lms-auth"><h1 class="lms-h1">강의실 본인 확인</h1><p>시니어퓨처에 가입한 이메일로 인증번호를 받아 주세요.</p>' +
      '<label>가입 이메일<input type="email" required autocomplete="email"></label>' +
      '<label hidden>인증번호<input type="text" autocomplete="one-time-code" inputmode="numeric" maxlength="10"></label>' +
      '<p class="lms-auth__msg" role="status"></p><button type="submit" class="lms-btn lms-btn--main">인증번호 받기</button> <button type="button" class="lms-btn" hidden>이메일 다시 입력</button></form>');
    f = $('.lms-auth'); email = $('[type=email]', f); pin = $('[type=text]', f); go = $('[type=submit]', f); again = $('[type=button]', f); msg = $('.lms-auth__msg', f);
    msg.textContent = msg0 || '';
    var done = function (t) { go.disabled = again.disabled = false; msg.textContent = t; };
    var bad = function () { done('인증하지 못했어요. 가입 이메일과 인증번호를 확인해 주세요.'); };
    again.onclick = function () { emailLogin(); };
    f.onsubmit = function (e) {
      e.preventDefault();
      if (go.disabled) return;
      go.disabled = again.disabled = true;
      if (!sent) return CFG.auth.signInWithOtp({ email: email.value }).then(function (r) {
        if (r.error) return bad();
        sent = email.readOnly = pin.required = true; pin.parentNode.hidden = again.hidden = false; go.textContent = '확인하고 강의실 열기';
        done('메일로 받은 인증번호를 입력해 주세요.'); pin.focus();
      }, bad);
      CFG.auth.verifyOtp({ email: email.value, token: pin.value.replace(/\s/g, ''), type: 'email' }).then(function (r) {
        if (r.error || !r.data || !r.data.session) return bad();
        login(function (tk, st, d) { if (!tk) return done(d.error || '강의실을 열지 못했어요. 잠시 뒤 다시 시도해 주세요.'); if (s0 === seq) route(); theme(); }, r.data.session.access_token);
      }, bad);
    };
  }
  function token() {
    var v = ''; try { v = sessionStorage.getItem(TOK) || ''; } catch (e) {}
    var i = v.indexOf('|');
    return i > 0 && v.slice(0, i) === memberCode() ? v.slice(i + 1) : ''; // 다른 회원으로 바꿔 로그인하면 새로 받아요
  }
  // 서버 부르기: 토큰이 없거나 만료(401)면 다시 로그인한 뒤 같은 요청을 한 번 더 보내요
  function api(method, path, body, cb) {
    if (!memberCode() && method === 'GET' && /^\/student\/(courses|lessons)/.test(path)) return xhr(method, path, null, '', cb); // 손님도 무료로 공개한 앞 강의는 볼 수 있어요(나머지는 서버가 401)
    var relog = function () { login(function (tk, st, d) { tk ? go(tk, true) : cb(st, d || {}); }); };
    var go = function (t, again) {
      xhr(method, path, body, t, function (st, d) {
        if (st !== 401 || again) return cb(st, d);
        if (token() === t) try { sessionStorage.removeItem(TOK); } catch (e) {}
        relog();
      });
    };
    var t0 = token();
    t0 ? go(t0, false) : relog();
  }
  // 화면용 읽기: 응답이 왔을 때 이미 다른 화면이면 버려요
  function get(path, cb) { var s = seq; api('GET', path, null, function (st, d) { if (s === seq) cb(st, d); }); }
  function loginBtn() { // 로그인하고 돌아오면 보려던 화면을 열어요(강좌목록은 손님 첫 화면이라 빼요 → 내 학습)
    if (location.hash !== '#/courses') try { sessionStorage.setItem(BACK, location.hash); } catch (e) {}
    return '<a class="lms-btn lms-btn--main lms-btn--lg" href="/login?back_url=' + encodeURIComponent(btoa('/learn-run')) + '">로그인하기</a>';
  }
  // title: 목록을 못 읽었을 때의 제목(화면마다 달라요) · 404 이면 '강좌를 찾을 수 없습니다.' 같은 제목
  function fail(st, d, title) {
    d = d || {};
    if (d.auth && CFG.auth && memberCode()) return emailLogin(st === 403 ? d.error : '');
    if (st === 401) return set('<div class="lms-empty"><h1 class="lms-empty__t">로그인이 필요합니다</h1><p>강의실은 로그인한 뒤에 볼 수 있어요.</p>' + loginBtn() + '</div>');
    if (st === 403 || st === 404) return set('<div class="lms-empty"><h1 class="lms-empty__t">' + (st === 404 ? /찾을 수 없습니다/.test(title || '') ? title : '찾을 수 없는 화면입니다' : '볼 수 없는 화면입니다') + '</h1><p>' + esc(st === 403 ? d.error || '' : '') + '</p><p><a class="lms-btn lms-btn--main" href="#/my">내 학습으로</a> <a class="lms-btn" href="#/courses">강좌 목록 보기</a></p></div>');
    set('<div class="lms-empty"><h1 class="lms-empty__t">' + (title && !/찾을 수/.test(title) ? title : '목록을 불러오지 못했어요') + '</h1><p>' + esc(d.error || '잠시 뒤 다시 시도해 주세요.') + '</p><button type="button" class="lms-btn" data-act="reload">다시 시도</button></div>');
  }
  // keep: 스크롤 자리를 그대로 둬요(제출·채점 뒤). 아니면 맨 위로 올리고 제목에 초점을 줘요(키보드·화면 낭독기)
  function set(html, keep) {
    var y = window.pageYOffset;
    view.innerHTML = html;
    if (keep) return window.scrollTo(0, y);
    window.scrollTo(0, Math.max(0, app.getBoundingClientRect().top + window.pageYOffset - 80));
    if (!first && !winEl) titleFocus();
    first = false;
  }
  function titleFocus() {
    var h = view.querySelector('h1');
    if (h) { h.setAttribute('tabindex', '-1'); try { h.focus({ preventScroll: true }); } catch (e) {} }
  }
  function loading() { view.innerHTML = '<div class="lms-loading" role="status" aria-label="로딩 중"><i></i></div>'; }
  function htmlClass(name, on) { var c = document.documentElement.classList; on ? c.add(name) : c.remove(name); }

  // ── 시각 글자 (모두 한국 시각) ──
  function p2(n) { return (n < 10 ? '0' : '') + n; }
  function kst(iso) { var t = Date.parse(iso); return isNaN(t) ? null : new Date(t + 324e5); }
  function stamp(iso) { var d = kst(iso); return d ? day(iso) + ' ' + p2(d.getUTCHours()) + ':' + p2(d.getUTCMinutes()) : ''; } // 2026.12.26 10:59
  function longStamp(iso) { var d = kst(iso), h = d && d.getUTCHours(); return d ? d.getUTCFullYear() + '. ' + (d.getUTCMonth() + 1) + '. ' + d.getUTCDate() + '. ' + (h < 12 ? '오전 ' : '오후 ') + (h % 12 || 12) + ':' + p2(d.getUTCMinutes()) : ''; }
  function clock(sec) { // 4:22 · 1:02:05 · --:--
    var s = Math.round(+sec || 0), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60;
    return s ? (h ? h + ':' + p2(m) : m) + ':' + p2(s % 60) : '--:--';
  }
  function ago(iso) {
    var t = Date.parse(iso), m = Math.floor((+new Date() - t) / 6e4);
    if (!iso || isNaN(t)) return '--';
    return m < 1 ? '방금 전' : m < 60 ? m + '분 전' : m < 1440 ? Math.floor(m / 60) + '시간 전' : m < 10080 ? Math.floor(m / 1440) + '일 전' : day(iso);
  }
  function size(b) { b = +b || 0; return b >= 1048576 ? (b / 1048576).toFixed(1) + 'MB' : Math.round(b / 1024) + 'KB'; }

  // ── 창(알림·확인·사진 크게·채점) ── 한 번에 하나. Esc·바깥 누르기·Tab 가두기는 start() 의 keydown·click 에서 해요
  var winEl = null, winFrom = null, winThen = null, winGo = null;
  var MARK = {
    ok: '<svg viewBox="0 0 66 66" width="66" height="66" aria-hidden="true"><circle cx="33" cy="33" r="33" fill="#eaf6ec"/><path d="m20 34 9 9 18-19" fill="none" stroke="#267337" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    bad: '<svg viewBox="0 0 66 66" width="66" height="66" aria-hidden="true"><path d="M33 8 61 57H5z" fill="#de3412" stroke="#de3412" stroke-width="6" stroke-linejoin="round"/><path d="M33 26v15" stroke="#fff" stroke-width="5" stroke-linecap="round"/><circle cx="33" cy="49.5" r="3" fill="#fff"/></svg>',
    ask: '<svg viewBox="0 0 66 66" width="66" height="66" aria-hidden="true"><circle cx="33" cy="33" r="33" style="fill:var(--tint)"/><path d="M25 27a8 8 0 1 1 11.5 7.2C34 35.5 33 37 33 40" style="fill:none;stroke:var(--o)" stroke-width="5" stroke-linecap="round"/><circle cx="33" cy="48.5" r="3" style="fill:var(--o)"/></svg>'
  };
  function openWin(html, label, cls, then) {
    var b;
    closeWin(true);
    winFrom = document.activeElement; winThen = then || null;
    winEl = document.createElement('div');
    winEl.className = 'lms-win' + (cls ? ' ' + cls : '');
    winEl.innerHTML = '<div class="lms-win__box" role="' + (cls === 'is-pic' || cls === 'is-form' ? 'dialog' : 'alertdialog') + '" aria-modal="true" aria-label="' + esc(label) + '">' + html + '</div>';
    app.appendChild(winEl);
    htmlClass('lms-noscroll', true);
    b = $('input,textarea', winEl) || $('[data-first]', winEl) || $('button', winEl);
    if (b) b.focus();
  }
  function closeWin(quiet) { // quiet: 화면이 바뀌어 닫을 때 — 뒤에 할 일도 초점 옮기기도 하지 않아요
    var f = winFrom, t = winThen;
    if (!winEl) return;
    app.removeChild(winEl);
    winEl = winFrom = winThen = winGo = null;
    htmlClass('lms-noscroll', !!$('.lms-learn.is-sheet'));
    if (quiet) return;
    if (f && f !== document.body && document.body.contains(f) && !f.disabled) f.focus(); else titleFocus();
    if (t) t();
  }
  function winText(mark, title, desc) { return '<div class="lms-win__mark">' + MARK[mark] + '</div><div class="lms-win__txt"><h2>' + esc(title) + '</h2>' + (desc ? '<p>' + esc(desc) + '</p>' : '') + '</div>'; }
  function notice(ok, title, desc, then) { openWin(winText(ok ? 'ok' : 'bad', title, desc) + '<button type="button" class="lms-btn lms-btn--main lms-btn--lg" data-act="winclose">확인</button>', title + (desc ? '. ' + desc : ''), '', then); }
  function oopsWin(title, d) { notice(false, title, (d && d.error) || '잠시 뒤 다시 시도해 주세요.'); }
  // 되묻기: go = 실행 버튼 글자('삭제'면 세모 그림) · wide = 실행 버튼이 남는 폭을 다 써요(제출)
  function ask(title, desc, go, ok) {
    var del = go === '삭제';
    openWin(winText(del ? 'bad' : 'ask', title, desc) + '<div class="lms-win__btns' + (del ? '' : ' is-wide') + '"><button type="button" class="lms-btn lms-win__no" data-act="winclose"' + (del ? ' data-first' : '') + '>취소</button><button type="button" class="lms-btn lms-btn--main lms-btn--lg" data-act="wingo"' + (del ? '' : ' data-first') + '>' + go + '</button></div>', title + '. ' + desc, 'is-ask' + (del ? '' : ' is-send'));
    winGo = ok;
  }
  // 토스트: 사진 고르기 오류에만 써요
  function toast(msg) {
    var t = $('.lms-toast') || document.createElement('div');
    t.className = 'lms-toast'; t.setAttribute('role', 'status'); app.appendChild(t);
    t.textContent = msg;
    clearTimeout(toast.t); toast.t = setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, 3000);
  }

  // ── 화면 부품 ──
  function head(title, sub, right, bare) { // bare: 강좌 상세·과제 상세는 집 아이콘 줄이 없어요
    return '<header class="lms-pagehead">' + (bare ? '' : '<p class="lms-crumb"><a href="#/courses" aria-label="강좌 목록으로">' + ico('home') + '</a><span aria-hidden="true">›</span></p>') + '<div class="lms-head"><div class="lms-head__t"><h1 class="lms-h1">' + esc(title) + '</h1>' + (sub === undefined || sub === '' ? '' : '<p class="lms-head__sub">' + esc(sub) + '</p>') + '</div><div class="lms-head__r">' + (right || '') + '</div></div></header>';
  }
  function empty(title, desc, more) { return '<div class="lms-empty"><p class="lms-empty__t">' + title + '</p>' + (desc ? '<p>' + desc + '</p>' : '') + (more || '') + '</div>'; }
  // 고르기 상자: 서버를 다시 부르지 않고 picks[name](값) 만 불러요
  var picks = {};
  function pick(name, label, items, cur, shown) {
    var h = '', t = shown || '';
    for (var i = 0; i < items.length; i++) {
      if (items[i][0] === cur && !shown) t = items[i][1];
      h += '<li role="option" tabindex="-1" data-act="pickv" data-v="' + esc(items[i][0]) + '" aria-selected="' + (items[i][0] === cur) + '">' + esc(items[i][1]) + '</li>';
    }
    return '<div class="lms-pick" data-pick="' + name + '"><button type="button" class="lms-pick__b" data-act="pick" aria-haspopup="listbox" aria-expanded="false" aria-label="' + label + ': ' + esc(t) + '"><span>' + esc(t) + '</span>' + ico('down') + '</button><ul class="lms-pick__l" role="listbox" aria-label="' + label + '" hidden>' + h + '</ul></div>';
  }
  // 열려 있는 고르기 상자·⋯ 메뉴 닫기 · back: 누른 단추로 초점을 돌려요
  function closePop(back) {
    var l = app.querySelectorAll('.lms-pick__l:not([hidden]),.lms-menu:not([hidden])'), b;
    for (var i = 0; i < l.length; i++) { l[i].hidden = true; b = l[i].parentNode.querySelector('[aria-expanded]'); b.setAttribute('aria-expanded', 'false'); if (back) b.focus(); }
    return l.length > 0;
  }
  function openPop(b) {
    var l = b.parentNode.querySelector('.lms-pick__l,.lms-menu'), was = !l.hidden, f;
    closePop();
    if (was) return;
    l.hidden = false; b.setAttribute('aria-expanded', 'true');
    f = l.querySelector('[aria-selected=true]') || l.querySelector('[role=option],button');
    if (f) f.focus();
  }
  function pickValue(li) {
    var name = li.closest('[data-pick]').getAttribute('data-pick'), v = li.getAttribute('data-v'), ps = view.querySelectorAll('[data-pick="' + name + '"]'), i, j, o;
    closePop(true);
    for (i = 0; i < ps.length; i++) { // 같은 고르기가 두 곳(PC 검색 줄·휴대폰 머리글)에 있어도 함께 바꿔요
      o = ps[i].querySelectorAll('[role=option]');
      for (j = 0; j < o.length; j++) o[j].setAttribute('aria-selected', o[j].getAttribute('data-v') === v);
      $('span', ps[i]).textContent = li.textContent;
      j = $('button', ps[i]); j.setAttribute('aria-label', j.getAttribute('aria-label').replace(/:.*$/, ': ' + li.textContent));
    }
    picks[name](v);
  }
  // 쪽 넘김: 1쪽뿐이면 안 보여요
  function pager(no, count, per) {
    var all = Math.ceil(count / per);
    return all < 2 ? '' : '<nav class="lms-pages" aria-label="쪽 넘김"><button type="button" class="lms-btn lms-btn--line" data-act="page" data-n="' + (no - 1) + '"' + (no < 1 ? ' disabled' : '') + '>이전</button><span>' + (no + 1) + ' / ' + all + '</span><button type="button" class="lms-btn lms-btn--line" data-act="page" data-n="' + (no + 1) + '"' + (no + 1 >= all ? ' disabled' : '') + '>다음</button></nav>';
  }
  var turn = null; // 지금 화면의 쪽을 바꾸는 함수
  // 첨부 사진 작은 그림: 보일 때 주소를 받아 채워요(주소는 잠깐만 쓸 수 있어 미리 받아 두지 않아요)
  function picTag(path, n) { return '<button type="button" class="lms-pic" data-act="pic" data-path="' + path + '" aria-label="첨부 사진 ' + n + ' 크게 보기"></button>'; }
  function picTags(id, n, ans) { var h = ''; for (var i = 0; i < n; i++) h += picTag('/student/comments/' + id + '/image?n=' + i + (ans ? '&answer=1' : ''), i + 1); return h ? '<div class="lms-post__pics">' + h + '</div>' : ''; }
  function pics() {
    var l = view.querySelectorAll('.lms-pic[data-path]'), one = function (b) {
      get(b.getAttribute('data-path'), function (st, d) { b.innerHTML = st === 200 && d.url ? '<img src="' + esc(d.url) + '" alt="">' : '<span>열 수 없음</span>'; });
      b.removeAttribute('data-path');
    };
    for (var i = 0; i < l.length; i++) if (l[i].offsetParent) one(l[i]);
  }

  // ── 위 메뉴 (런런과 같은 순서) ──
  var MENU = [['courses', '강좌목록'], ['my', '내 학습'], ['qna', '내 Q&A'], ['assignments', '내 과제'], ['certificates', '내 수료증']];
  var teach = false, desk = false, navCur = ''; // desk: 강사가 관리 화면에 들어갈 수 있어요(서버 규칙 teacherAdmin) · 강사·조교·관리자로 등록된 회원에게만 오른쪽 끝에 '강사 화면' 버튼이 보여요
  function deskUrl() { return ADMIN + '?api=' + encodeURIComponent(API) + '#t=' + token(); } // 토큰은 # 뒤에(서버 기록에 남지 않게)
  function nav(cur) {
    var h = '', g = $('.lms-gnb'), a;
    navCur = cur;
    for (var i = 0; i < MENU.length; i++) h += '<a class="lms-gnb__link' + (MENU[i][0] === cur ? ' is-active' : '') + '" href="#/' + MENU[i][0] + '"' + (MENU[i][0] === cur ? ' aria-current="page"' : '') + '><span>' + MENU[i][1].replace('&', '&amp;') + '</span></a>';
    if (teach) h += '<a class="lms-gnb__link lms-gnb__teach" ' + (desk ? 'href="' + esc(deskUrl()) + '" target="_blank" rel="noopener noreferrer"' : 'href="#/teach"' + (cur === 'teach' ? ' aria-current="page"' : '')) + '><span>강사 화면</span></a>';
    g.innerHTML = h;
    a = $('[aria-current]', g); // 메뉴가 옆으로 넘칠 때 지금 메뉴가 보이게
    if (a && g.scrollWidth > g.clientWidth) g.scrollLeft += a.getBoundingClientRect().right - g.getBoundingClientRect().right + 20;
  }
  function thumb(c, more) {
    return '<div class="lms-thumb' + (c.thumb ? '' : ' lms-thumb--none') + '"' + (/^\d+$/.test(c.previewVideo || '') ? ' data-pv="' + c.previewVideo + '"' : '') + '>' + (c.thumb ? '<img src="' + esc(c.thumb) + '" alt="" loading="lazy">' : '<span aria-hidden="true">No Image</span>') + (more || '') + '</div>';
  }
  function bar(pct) { return '<div class="lms-bar" role="progressbar" aria-label="진도" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + pct + '"><i style="width:' + pct + '%"></i></div>'; }

  // 관리자가 닫은 까닭(서버가 어느 경우인지만 알려 줘요). 다시 신청할 수 있으면 신청 버튼도 같이 보여요
  var CLOSED = { refund: '주문이 취소·환불돼서 수강이 끝났어요.', rejected: '수강 신청이 승인되지 않았어요. 궁금한 점은 고객센터로 문의해 주세요.', removed: '수강 등록이 해제됐어요. 궁금한 점은 고객센터로 문의해 주세요.', group: '회원 그룹이 바뀌어 수강이 끝났어요.' };
  function opens(c) { return day(c.startsAt) + ' 개강 예정'; }
  function chip(text, cls) { return '<span class="lms-chip' + (cls ? ' ' + cls : '') + '">' + text + '</span>'; }
  function badge(c) {
    return c.staffView ? chip('관리자 열람', 'is-on') : c.enrolled ? (c.percent === 100 ? chip('수강완료', 'is-on') : chip('수강중', 'is-ok')) : c.startsAt ? chip(opens(c), 'is-wait') : c.pending ? chip('승인 대기', 'is-wait') : c.paidHold ? chip('결제 확인', 'is-wait') :
      c.closed === 'rejected' ? chip('승인 거절', 'is-bad') : chip(c.closed ? '수강 종료' : c.expired ? '기간 만료' : c.full ? '정원 마감' : '수강 전');
  }
  var SYNC = '<button type="button" class="lms-btn" data-act="sync">결제했는데 안 보여요 — 다시 확인</button>';
  // 아직 볼 수 없는 강의 자리(재생 칸)에 놓는 상자: 까닭 → 할 일. 그림은 그룹 전용(자물쇠)·개강 전·기간 끝(달력)에만(런런과 같게)
  function lockBox(l) {
    var need = '수강 등록이 필요합니다', t = need, p = '이 강의를 시청하려면 수강 등록이 필요합니다.', b = '';
    if (l.guest) { t = '로그인이 필요합니다'; p = '이 강의를 시청하려면 로그인해 주세요.'; b = loginBtn(); }
    else if (l.paidHold) { t = esc(l.paidHold); p = '다시 결제하지 않으셔도 돼요. 끝나면 여기에서 바로 볼 수 있어요.'; }
    else if (l.locked === 'group') { t = '지정된 회원만 볼 수 있는 강좌입니다'; p = '이 강좌는 사이트 운영자가 지정한 회원 그룹에게만 공개되어 있어요.<br>수강을 원하시면 사이트 운영자에게 문의해 주세요.'; }
    else if (l.seq) { return '<div class="lms-lock"><p class="lms-lock__t">이전 강의를 완료해야 수강할 수 있습니다</p><p>순차 수강 강좌입니다. 이전 강의를 먼저 완료해주세요.</p></div>'; }
    else if (l.startsAt) { t = day(l.startsAt) + '부터 수강할 수 있습니다'; p = '신청이 끝났어요. ' + opens(l) + '이에요.'; }
    else if (l.pending) { p = l.full ? '정원이 차서 대기 중이에요. 자리가 나면 승인돼요.' : '신청이 접수됐어요. 관리자 승인 뒤 수강이 시작돼요.'; b = '<button type="button" class="lms-btn lms-btn--main lms-btn--lg" disabled>승인 대기 중</button>'; }
    else {
      if (CLOSED[l.closed]) p = CLOSED[l.closed];
      if (l.closed && l.closed !== 'rejected' || l.expired) t = '수강 기간이 끝났습니다';
      if (l.expired && !l.closed) p = l.productNo || l.apply ? '다시 신청하면 이어서 볼 수 있어요.' : '수강 방법은 고객센터로 문의해 주세요.';
      if (l.full) b = '<button type="button" class="lms-btn lms-btn--main lms-btn--lg" disabled>수강 신청 마감</button>';
      else if (l.apply) b = '<button type="button" class="lms-btn lms-btn--main lms-btn--lg" data-act="apply" data-id="' + esc(l.id) + '">수강 신청하기</button>';
      else if (l.productNo) b = '<a class="lms-btn lms-btn--main lms-btn--lg" data-act="buy" href="/shop_view/?idx=' + (+l.productNo) + '" target="_blank" rel="noopener noreferrer">수강 신청하기</a>';
      else b = '<a class="lms-btn" href="/help">고객센터</a>';
    }
    return '<div class="lms-lock">' + (l.locked === 'group' ? ico('lock') : t === need || l.guest || l.paidHold ? '' : ico('event')) + '<p class="lms-lock__t">' + t + '</p><p>' + p + '</p>' + (b ? '<div class="lms-lock__b">' + b + '</div>' : '') + '</div>';
  }
  // 수료까지 남은 것: 시험·과제 조건이 있는 강좌에만 보여요(조건이 진도뿐이면 런런처럼 아무 글도 없어요)
  function finishBox(c) {
    var f = c.finish, h = '';
    if (!f || (f.quiz === 'none' && !f.tasks)) return '';
    if (f.done) return '<p class="lms-finish is-done">' + ico('check') + '수료했어요.' + (f.cert ? ' <a href="#/certificates">수료증 보기</a>' : '') + '</p>';
    if (f.quiz !== 'none') h += '<li>' + (f.quiz === 'passed' ? '수료 시험 통과' : f.lessonsDone ? '<a href="#/quiz/' + c.id + '">수료 시험 보기</a>' : '수료 시험은 모든 강의를 본 뒤') + '</li>';
    if (f.tasks) h += '<li>' + (f.tasksLeft > f.tasksWait ? '<a href="#/assignments">과제 ' + (f.tasksLeft - f.tasksWait) + '개 남음</a>' : f.tasksWait ? '과제 채점을 기다리고 있어요' : '과제 완료') + '</li>';
    if (f.tasksClosed) h += '<li>마감된 과제 ' + f.tasksClosed + '개는 낼 수 없어요. 고객센터로 문의해 주세요.</li>';
    return '<div class="lms-finish"><b>수료까지</b><ul>' + h + '</ul></div>';
  }

  // ── 내 학습 ──
  var myList = [], mySel = '', MY = { on: '학습중', none: '시작 전', done: '완료' }, MY_PICK = [['', '전체 상태'], ['on', '수강중'], ['none', '시작전'], ['done', '수강완료']];
  function myKind(c) { return c.percent === 100 ? 'done' : c.percent || c.doneCount ? 'on' : 'none'; }
  function pageMy() {
    if (!memberCode()) return fail(401);
    loading();
    mySel = '';
    get('/student/courses', function (st, all) {
      if (st !== 200) return fail(st, all);
      var n = { on: 0, none: 0, done: 0 }, sum = 0, i, c, wait = 0, hold = 0, w = '', tabs = '', keys, pct, box = function (t, v, u) { return '<li><span>' + t + '</span><p><b>' + v + '</b> ' + u + '</p></li>'; };
      myList = [];
      for (i = 0; i < all.length; i++) {
        c = all[i];
        if (c.enrolled) { myList.push(c); n[myKind(c)]++; sum += c.percent; }
        else if (c.pending || c.startsAt || c.paidHold) {
          if (c.pending) wait++;
          if (c.paidHold) hold++;
          w += '<li><a href="#/courses/' + c.id + '">' + badge(c) + '<b>' + esc(c.title) + '</b>' + (c.requestedAt && kst(c.requestedAt) ? '<span>' + (kst(c.requestedAt).getUTCMonth() + 1) + '월 ' + kst(c.requestedAt).getUTCDate() + '일 신청</span>' : c.paidHold ? '<span class="lms-wait__p">' + esc(c.paidHold) + '</span>' : '') + '<i aria-hidden="true">›</i></a></li>';
        }
      }
      pct = myList.length ? Math.round(sum / myList.length) : 0;
      keys = n.on ? ['on', 'none', 'done'] : ['none', 'on', 'done'];
      for (i = 0; i < 3; i++) tabs += '<button type="button" data-act="mytab" data-v="' + keys[i] + '" aria-pressed="false">' + MY[keys[i]] + '<b>' + n[keys[i]] + '개</b></button>';
      picks.my = function (v) { mySel = v; drawMy(); };
      set(head('내 학습', '', '<div class="lms-only-m">' + pick('my', '상태 고르기', MY_PICK, '') + '</div>') +
        (w ? '<section class="lms-wait"><h2>' + (wait ? '승인 대기 중인 강좌 <small>' + wait + '개</small>' : hold ? '등록을 기다리는 강좌' : '개강을 기다리는 강좌') + '</h2><ul>' + w + '</ul></section>' : '') +
        '<ul class="lms-nums lms-only-w">' + box('학습 중인 강좌', n.on, '개') + box('수강 완료 강좌', n.done, '개') + box('시작 전 강좌', n.none, '개') + box('현재 진도율', pct, '%') + '</ul>' +
        '<ul class="lms-pills lms-only-m"><li>평균 진도율 <b>' + pct + '%</b></li><li>학습중 <b>' + n.on + '</b></li><li>완료 <b>' + n.done + '</b></li></ul>' +
        '<div class="lms-mytabs lms-only-w" role="group" aria-label="학습 상태로 골라 보기">' + tabs + '</div><div class="lms-mylist"></div>');
      drawMy();
    });
  }
  function drawMy() {
    var h = '', i, c, bs = view.querySelectorAll('[data-act=mytab]'), n = 0, box = $('.lms-mylist', view);
    for (i = 0; i < bs.length; i++) { bs[i].setAttribute('aria-pressed', bs[i].getAttribute('data-v') === mySel); bs[i].className = mySel && bs[i].getAttribute('data-v') !== mySel ? 'is-off' : ''; }
    for (i = 0; i < myList.length; i++) {
      c = myList[i];
      if (mySel && myKind(c) !== mySel) continue;
      h += '<article class="lms-mycard">' + thumb(c, '<span class="lms-time">' + clock(c.duration) + '</span>') + '<div class="lms-mycard__body">' +
        '<p class="lms-meta lms-only-w">' + ico('book') + c.doneCount + ' / ' + c.lessonCount + ' 레슨<span class="lms-gap"></span>' + ico('clock') + '마지막 접속 ' + ago(c.lastSeenAt) + '</p>' +
        '<h2 class="lms-card__title"><a href="#/courses/' + c.id + '">' + esc(c.title) + '</a></h2>' +
        '<p class="lms-meta lms-only-m">레슨 ' + c.doneCount + '/' + c.lessonCount + ' · 마지막 접속 ' + ago(c.lastSeenAt) + '</p>' +
        '<div class="lms-barrow">' + bar(c.percent) + '<span class="lms-pct">' + c.percent + '%</span></div>' +
        (c.endsAt ? '<p class="lms-meta">수강 기간 ' + day(c.endsAt) + '까지</p>' : '') + finishBox(c) +
        (c.lessonCount ? '<a class="lms-btn lms-btn--lg lms-only-m ' + (n ? 'lms-btn--line' : 'lms-btn--main') + '" href="#/learn/' + c.id + '/' + (c.resumeLessonId || (c.lessons[0] || {}).id || '') + '">이어보기 ›</a>' : '') + '</div></article>';
      n++;
    }
    box.className = 'lms-mylist' + (h ? '' : ' is-empty');
    box.innerHTML = h || (myList.length ? empty('\'' + MY_PICK[mySel === 'on' ? 1 : mySel === 'none' ? 2 : 3][1] + '\'인 강좌가 없습니다') :
      empty('아직 수강 중인 강좌가 없습니다', '관심 있는 강좌를 찾아 학습을 시작해보세요.', '<a class="lms-btn lms-btn--main" href="#/courses">강좌 둘러보기</a>') +
      '<aside class="lms-guide"><p><strong>구매한 강의가 보이지 않나요?</strong></p><p>구매 목록에서 신청·결제 상태를 확인해 주세요. 결제가 완료됐는데도 강의가 없으면 고객센터로 문의해 주세요.</p><nav><a href="/shop_mypage/?sf=room">구매 목록 확인</a><a href="/help#faq">이용 안내</a></nav>' + SYNC + '</aside>');
  }

  // ── 강좌목록 ── filter: '' 전체 · 'cat:이름' 고르기 상자 · 'sec:번호' 묶음의 '더보기'
  var filter = '', findQ = '', listData = null;
  function card(c) {
    return '<a class="lms-card" href="#/courses/' + c.id + '">' + thumb(c) + '<div class="lms-card__body"><p class="lms-chips">' + badge(c) +
      (c.enrolled ? '' : (c.freeCount ? chip(c.freeCount + '강까지 무료') : '') + (c.membersOnly ? chip(ico('lock') + '회원 전용') : '')) + '</p>' +
      '<h3 class="lms-card__title">' + esc(c.title) + '</h3><p class="lms-card__desc">' + esc(c.summary) + '</p>' +
      '<p class="lms-card__foot">' + ico('book') + (c.enrolled ? c.doneCount + ' / ' : '') + c.lessonCount + ' 레슨' + (c.students == null ? '' : '<span class="lms-gap"></span>' + ico('users') + c.students + '명 수강중') + '</p></div></a>';
  }
  function drawCourses() {
    var L = listData.courses, S = listData.sections || [], q = findQ.toLowerCase(), h = '', n = 0, i, j, g, only = filter.indexOf('sec:') === 0 ? S[+filter.slice(4)] : null, box = $('.lms-list', view), by = {};
    var ok = function (c) { return !c.hidden && (!q || c.title.toLowerCase().indexOf(q) >= 0) && (filter.indexOf('cat:') || (c.categories || [c.category]).indexOf(filter.slice(4)) >= 0) && (!only || only.courses.indexOf(c.id) >= 0); };
    for (i = 0; i < L.length; i++) if (ok(L[i])) { by[L[i].id] = L[i]; n++; }
    if (S.length && !filter && !q) for (i = 0; i < S.length; i++) {
      for (g = '', j = 0; j < S[i].courses.length; j++) if (by[S[i].courses[j]]) g += card(by[S[i].courses[j]]);
      if (g) h += '<section class="lms-sec"><div class="lms-sec__h"><h2 class="lms-h2">' + esc(S[i].name) + '</h2>' + (S[i].more ? '<button type="button" data-act="more" data-n="' + i + '" aria-label="' + esc(S[i].name) + ' 더보기">더보기</button>' : '') + '</div><div class="lms-grid">' + g + '</div></section>';
    }
    else { for (i = 0; i < L.length; i++) if (by[L[i].id]) h += card(L[i]); if (h) h = '<h2 class="lms-sr">고른 강좌</h2><div class="lms-grid">' + h + '</div>'; }
    box.innerHTML = h || (L.length ? empty('검색 결과가 없습니다', '다른 검색어나 카테고리로 찾아보세요.', '<button type="button" class="lms-btn" data-act="findreset">검색 초기화</button>') : empty('아직 등록된 강좌가 없습니다'));
    $('.lms-find__n', view).textContent = '강좌 ' + n + '개';
  }
  function pageCourses() {
    loading();
    filter = findQ = '';
    get('/student/courses?sections=1', function (st, d) {
      if (st !== 200) return fail(st, d);
      var cats = [['', '전체 카테고리']], seen = {}, i, j, l;
      if (Array.isArray(d)) d = { courses: d }; // 손님에게는 묶음 없이 목록만 와요
      listData = d;
      for (i = 0; i < d.courses.length; i++) if (!d.courses[i].hidden) for (l = d.courses[i].categories || [], j = 0; j < l.length; j++) if (!seen['c' + l[j]]) { seen['c' + l[j]] = 1; cats.push(['cat:' + l[j], l[j]]); }
      picks.cat = function (v) { filter = v; drawCourses(); };
      set(head('강좌 목록', '', '<div class="lms-only-m">' + pick('cat', '카테고리 고르기', cats, '', '선택') + '</div>') +
        '<form class="lms-find lms-only-w" role="search">' + pick('cat', '카테고리 고르기', cats, '') + '<i></i><label class="lms-find__q"><span class="lms-sr">강좌 검색</span><input type="search" placeholder="강좌 검색" autocomplete="off"></label><button type="submit" class="lms-iconbtn" aria-label="검색">' + ico('search') + '</button></form>' +
        '<p class="lms-find__n lms-sr" role="status"></p><div class="lms-list" tabindex="-1"></div>');
      drawCourses();
    });
  }

  // ── 강좌 상세(#/courses/ID, 머리글 있음)와 레슨 화면(#/learn/ID/레슨, 머리글 없음) ── 같은 부품을 써요. 1023px 이하에서 수강 중인 강좌를 열면 레슨 화면으로 넘어가요
  var cur = null; // { c: 강좌, id: 지금 레슨, learn: 레슨 화면인지, staff }
  var tabs = { course: '', tab: '', open: {} }; // 고른 탭·펼친 칸: 같은 강좌에서 레슨을 바꿔도 그대로
  function narrow() { return window.matchMedia ? window.matchMedia('(max-width:1023px)').matches : window.innerWidth < 1024; }
  function lessonAt() { for (var i = 0; i < cur.c.lessons.length; i++) if (cur.c.lessons[i].id === cur.id) return i; return -1; }
  function no1(i, t) { return /^\d+\s*강/.test(t) ? '' : (i + 1) + '강. '; } // 제목이 이미 '1강…'이면 겹쳐 쓰지 않아요
  function seenPct(l) { return l.done ? 100 : l.duration ? Math.min(100, Math.round((l.watched || 0) / l.duration * 100)) : 0; }
  function curriculum() {
    var c = cur.c, h = '', i, l, on;
    for (i = 0; i < c.lessons.length; i++) {
      l = c.lessons[i]; on = l.id === cur.id;
      h += '<li><a class="lms-lesson' + (on ? ' is-current' : '') + '"' + (on ? ' aria-current="true"' : '') + ' href="#/' + (cur.learn ? 'learn/' : 'courses/') + c.id + '/' + l.id + '"' + (cur.learn ? '' : ' data-act="go" data-id="' + l.id + '"') + '>' +
        '<span class="lms-lesson__pic">' + (l.thumb ? '<img src="' + esc(l.thumb) + '" alt="" loading="lazy">' : '') + (on ? '<span class="lms-lesson__play">' + ico('play') + '</span>' : '') + '<span class="lms-time">' + clock(l.duration) + '</span><span class="lms-lesson__bar"><i style="width:' + seenPct(l) + '%"></i></span></span>' +
        '<span class="lms-lesson__name"><span class="lms-lesson__no">' + (i + 1) + '강 ' + (l.done ? chip('시청 완료', 'is-seen') : '') + (l.preview && !c.enrolled ? chip('무료') : '') + (l.locked ? '<span class="lms-sr">잠김</span>' : '') + '</span><span class="lms-lesson__t"><span class="lms-lesson__pre">' + no1(i, l.title) + '</span>' + esc(l.title) + '</span></span>' +
        '<span class="lms-lesson__now">' + (on ? '재생중' : mins(l.duration)) + '</span></a></li>';
    }
    return '<ol class="lms-lessons">' + h + '</ol>';
  }
  function headRight() {
    var c = cur.c, b = cur.cert ? '<button type="button" class="lms-btn lms-btn--main lms-certbtn" data-act="' + (cur.cert === 'have' ? 'certhave' : 'issue') + '" data-id="' + c.id + '">' + ico('save') + (cur.cert === 'have' ? '수료증 다운로드' : '수료증 발급하기') + '</button>' : '';
    return b + (c.pending ? chip('승인 대기', 'is-wait') : '') + '<span class="lms-count">' + ico('book') + (c.enrolled ? c.doneCount + ' / ' : '') + c.lessonCount + ' 레슨</span>' + (c.students == null ? '' : '<span class="lms-count">' + ico('users') + c.students + '명 수강중</span>');
  }
  // 수료 조건을 채웠으면 머리글에 수료증 버튼(발급하기 → 다운로드)을 보여요
  function certState() {
    var f = cur.c.finish, id = cur.c.id, has = function (l) { for (var i = 0; i < l.length; i++) if (l[i].courseId === id) return true; }, put = function (v) { cur.cert = v; $('.lms-head__r', view).innerHTML = headRight(); };
    if (cur.learn || !cur.c.enrolled) return;
    get('/student/certificates', function (st, l) {
      if (st !== 200) return;
      certs = l;
      if (has(l)) return put('have'); // 받은 뒤 강의가 늘어 진도가 내려가도 그대로 보여요
      if (f && f.done && f.cert) get('/student/certificates/available', function (s2, a) { if (s2 === 200 && has(a)) put('can'); });
    });
  }
  function side() {
    var c = cur.c;
    return '<div class="lms-side__head"><h2 class="lms-sheet-title">커리큘럼</h2><button type="button" class="lms-iconbtn lms-sheet-close" data-act="sheet" aria-label="닫기">✕</button></div>' +
      '<div class="lms-only-pc">' + under() + '</div>' + (c.lessons.length ? curriculum() : '<p class="lms-meta">영상이 곧 올라와요.</p>');
  }
  function under() { var c = cur.c; return (c.enrolled && c.endsAt ? '<p class="lms-meta lms-until">수강 기간 ' + day(c.endsAt) + '까지</p>' : '') + (c.enrolled ? finishBox(c) : ''); }
  function lessonMain() {
    var c = cur.c, i = lessonAt(), l = c.lessons[i] || { title: '' }, prev = c.lessons[i - 1], next = c.lessons[i + 1], H = cur.learn ? 'h1' : 'h2', to = function (x, t) { return x ? '<a class="lms-btn lms-btn--line" href="#/learn/' + c.id + '/' + x.id + '">' + t + '</a>' : '<span></span>'; };
    var files = materials(c, cur.id), inapp = /KAKAOTALK|NAVER\(inapp|Instagram|FBAN|FBAV|Line\//i.test(navigator.userAgent);
    var intro = (l.summary ? '<p class="lms-intro__t">' + esc(l.summary) + '</p>' : '') + files, write = c.enrolled;
    var tab = function (k, t) { return '<button type="button" data-act="panel" data-panel="' + k + '" aria-pressed="false">' + t + '</button>'; };
    var fold = function (k, t, body) { return '<section class="lms-fold" data-box="' + k + '" aria-label="' + t + '"><h2 class="lms-fold__h"><button type="button" data-act="fold" data-panel="' + k + '" aria-expanded="false"><span>' + t + (k === 'task' ? '' : ' (<b data-n="' + k + '">0</b>)') + '</span>' + ico('down') + '</button></h2><div class="lms-fold__c">' + body + '</div></section>'; };
    return '<div class="lms-learn__head"><div><' + H + ' class="lms-lesson-title">' + esc(l.title || c.title) + '</' + H + '>' + (l.done ? '<span class="lms-doneflag">✓ 완료</span>' : '') + (cur.learn && l.duration ? '<p class="lms-total">총 ' + mins(l.duration) + '</p>' : '') + '</div>' +
      '<button type="button" class="lms-iconbtn lms-sheet-open" data-act="sheet" aria-label="커리큘럼 열기" aria-expanded="false">' + ico('list') + '</button></div><section class="lms-notices" aria-label="공지" hidden></section>' +
      '<div class="lms-video"><div class="lms-video__frame"></div></div>' + (cur.learn ? '' : '<div class="lms-seen"><i style="width:' + seenPct(l) + '%"></i></div>') +
      (inapp ? '<p class="lms-tip">영상이 나오지 않으면 오른쪽 위 메뉴에서 <b>다른 브라우저(크롬·사파리)로 열기</b>를 눌러 주세요.</p>' : '') +
      (cur.learn && (prev || next) ? '<div class="lms-pager">' + to(prev, '‹ 이전 강의') + to(next, '다음 강의 ›') + '</div>' : '') +
      (!c.enrolled && (c.summary || c.capacity) ? '<section class="lms-box lms-intro"><h2 class="lms-h3">강좌 소개</h2>' + (c.summary ? '<p class="lms-intro__t">' + esc(c.summary) + '</p>' : '') + (c.capacity ? '<p class="lms-meta">정원 ' + c.capacity + '명</p>' : '') + '</section>' : '') +
      (intro ? '<section class="lms-box lms-intro is-lesson"><h2 class="lms-h3"><button type="button" data-act="intro" aria-expanded="true"><span>강의 소개</span><small>접기</small></button></h2><div class="lms-intro__c">' + intro + '</div></section>' : '') +
      (cur.id && !c.guest ? '<div class="lms-box lms-tabcard"><div class="lms-tabs" role="group" aria-label="과제·댓글·Q&amp;A">' + tab('task', '과제') + tab('comment', '댓글(<b data-n="comment">0</b>)') + tab('qa', 'Q&amp;A') + '</div>' +
        fold('task', '과제', '') + fold('comment', '댓글', (write ? composer('comment') : nowrite('댓글을 쓸')) + '<ul class="lms-posts"></ul>') + fold('qa', 'Q&amp;A', (write ? composer('qa') : nowrite('질문할')) + '<ul class="lms-posts"></ul>') + '</div>' : '') +
      '<div class="lms-only-np">' + under() + '</div>';
  }
  // 공지: 수강 중인 강좌의 맨 위에 3개까지(더 있으면 '전체 N개'), 제목을 누르면 본문이 펼쳐져요. 휴대폰·태블릿은 레슨 화면이 강좌 화면을 대신하므로 거기에도 보여요
  function loadNotices() {
    var c = cur.c;
    if (!c.enrolled || (cur.learn && !narrow())) return;
    if (cur.notices) return drawNotices();
    get('/student/courses/' + c.id + '/notices', function (st, l) { if (st === 200) { cur.notices = l; drawNotices(); } }); // 못 읽으면 조용히 비워 둬요(강의는 볼 수 있게)
  }
  function drawNotices(back) { // back: 다시 그린 뒤 초점을 돌려놓을 단추
    var l = cur.notices, box = $('.lms-notices', view), h = '', i, x, on, n = cur.noticeAll ? l.length : Math.min(3, l.length);
    for (i = 0; i < n; i++) {
      x = l[i]; on = cur.notice === x.id;
      h += '<li><button type="button" class="lms-notices__t" data-act="notice" data-id="' + esc(x.id) + '" aria-expanded="' + on + '">' + (x.pinned ? '<span class="lms-notices__pin">공지</span>' : '') + '<span class="t">' + esc(x.title) + '</span><span class="sub">' + day(x.at) + '</span></button>' +
        (on ? '<div class="lms-notices__b"><p class="sub">' + esc(x.author) + ' · ' + esc(x.cohort || '강좌 전체') + '</p><p class="text">' + esc(x.body) + '</p></div>' : '') + '</li>';
    }
    box.hidden = !l.length;
    box.innerHTML = '<div class="lms-notices__h"><h2>공지</h2>' + (l.length > 3 ? '<button type="button" class="lms-notices__m" data-act="noticeall" aria-expanded="' + !!cur.noticeAll + '">' + (cur.noticeAll ? '접기' : '전체 ' + l.length + '개') + '</button>' : '') + '</div><ul>' + h + '</ul>';
    if (back) $(back, box).focus();
  }
  function nowrite(what) { return '<p class="lms-nowrite">' + ico('lock') + '수강 등록 후 ' + what + ' 수 있습니다</p>'; }
  function composer(kind, parent) { // 글 쓰는 칸(댓글·질문·답글). 사진은 3장까지
    var hint = parent ? '답변을 작성해주세요' : kind === 'qa' ? '궁금한 점을 질문해주세요' : '내용을 입력하세요', max = kind === 'qa' ? 2000 : 100, id = 'lms-in-' + (parent || kind);
    return '<form class="lms-composer' + (parent ? ' is-reply' : '') + '" data-kind="' + kind + '"' + (parent ? ' data-parent="' + parent + '"' : '') + '><label class="lms-sr" for="' + id + '">' + hint + '</label><div class="lms-composer__in"><textarea id="' + id + '" maxlength="' + max + '" placeholder="' + hint + '"></textarea><span class="lms-composer__n">0/' + max + '</span></div><div class="lms-shots"></div>' +
      '<div class="lms-photo"><label class="lms-photo__b">' + ico('camera') + '<span class="lms-sr">사진 첨부</span><input type="file" class="lms-sr" data-act="photos" multiple accept="image/jpeg,image/png,image/webp,image/gif"></label><span class="lms-photo__n">사진 0/3장 · 장당 최대 10MB</span>' +
      (parent ? '<button type="button" class="lms-btn" data-act="cancel">취소</button>' : '') + '<button type="submit" class="lms-btn lms-btn--main" disabled>등록</button></div></form>';
  }
  function pageLesson(cid, lid, learn) {
    loading();
    get('/student/courses/' + cid, function (st, c) {
      if (st !== 200) return fail(st, c, learn && st !== 404 ? '레슨을 불러오지 못했습니다' : '강좌를 찾을 수 없습니다.');
      cur = { c: c, id: lid || '', learn: learn };
      if (lid && lessonAt() < 0) return get('/student/lessons/' + lid, function (s2, l) { // 주소의 강좌와 강의가 어긋나면 맞는 강좌로
        var to = l.courseId || (s2 === 403 && l.id);
        if (to && to !== c.id) return location.replace('#/learn/' + to + '/' + lid);
        s2 = s2 === 200 || s2 === 403 ? 404 : s2; fail(s2, l, s2 === 404 ? '레슨을 찾을 수 없습니다.' : '레슨을 불러오지 못했습니다');
      });
      if (!lid) cur.id = c.resumeLessonId || (c.lessons[0] || {}).id || '';
      if (learn && !c.enrolled) return location.replace('#/courses/' + c.id + '/' + cur.id);
      if (!learn && c.enrolled && cur.id && narrow()) return location.replace('#/learn/' + c.id + '/' + cur.id);
      if (tabs.course !== c.id) tabs = { course: c.id, tab: '', open: {} };
      set((learn ? '' : head(c.title, (c.lessons[lessonAt()] || {}).title || ' ', headRight(), true)) + '<div class="lms-learn' + (learn ? '' : ' is-detail') + '"><div class="lms-learn__main">' + lessonMain() + '</div><aside class="lms-side" aria-label="커리큘럼">' + side() + '</aside><div class="lms-dim" data-act="sheet"></div></div>');
      openLesson();
      certState();
    });
  }
  // 강좌 상세에서 다른 레슨을 고르면: 머리글·주소는 그대로 두고 레슨만 바꿔요
  function goLesson(id) {
    if (id === cur.id) return sheet(false);
    seq++; stopPlayer();
    cur.id = id; cur.moved = true;
    here = '#/courses/' + cur.c.id + '/' + id;
    try { history.replaceState(null, '', here); } catch (e) {}
    $('.lms-head__sub', view).textContent = cur.c.lessons[lessonAt()].title;
    $('.lms-learn__main').innerHTML = lessonMain();
    $('.lms-side').innerHTML = side();
    if ($('.lms-learn.is-sheet')) sheet(false); else $('.lms-lesson.is-current').focus();
    openLesson();
  }
  function videoMsg(t, p, again) { return '<div class="lms-video__msg"><p>' + t + '</p>' + (p ? '<p>' + p + '</p>' : '') + (again ? '<button type="button" class="lms-btn" data-act="reload">다시 시도</button>' : '') + '</div>'; }
  function openLesson() {
    var id = cur.id, c = cur.c, nx = c.lessons[lessonAt() + 1], v = $('.lms-video'), lock = function (l) { v.className = 'lms-video lms-locked'; v.innerHTML = lockBox(l); if ($('[data-act=buy]', v)) ($('.lms-seen') || v).insertAdjacentHTML('afterend', SYNC); };
    posts = {};
    paintTabs();
    loadNotices();
    if (!id) { if (!c.enrolled) lock(c); else v.innerHTML = videoMsg('영상이 없습니다'); return; }
    loadComments();
    loadTasks();
    if (c.guest && (c.lessons[lessonAt()] || {}).locked) return lock({ guest: true });
    if (c.locked === 'group') return lock(c); // 그룹 밖 회원에게 서버는 레슨을 404 로 답해요
    get('/student/lessons/' + id, function (st, l) {
      if (st === 403 && (l.seq || l.locked)) return lock(l);
      if (st !== 200) return st === 401 || st === 403 ? fail(st, l) : void (v.innerHTML = videoMsg(st === 404 ? '영상을 재생할 수 없습니다' : '레슨을 불러오지 못했습니다', esc(l.error || '인터넷 연결을 확인하고 다시 시도해 주세요.'), true));
      var pos = l.position || 0, dur = l.duration || 0; // 끝까지 본 강의·끝(98%나 마지막 3초)에서 멈춘 강의는 처음부터 다시 봐요
      state = { watched: l.watched || 0, last: -1, pos: pos, dur: dur, lesson: id, done: !!l.done, from: l.done || (dur && (pos >= dur * 0.98 || pos > dur - 3)) ? 0 : dur ? Math.max(0, Math.min(pos, dur - 5)) : pos };
      cur.vimeo = l.vimeoId;
      if (cur.staff !== !!l.staff) { cur.staff = !!l.staff; loadComments('qa'); }
      if (!l.vimeoId) { v.innerHTML = videoMsg(l.video === false ? '영상이 없습니다' : '영상이 아직 등록되지 않았습니다'); return; }
      v.innerHTML = '<div class="lms-video__frame"></div>' +
        '<div class="lms-video__end" data-over="end" hidden><p>영상이 종료되었습니다</p><p class="lms-video__skip" hidden>건너뛴 부분이 있어 아직 완료되지 않았어요.</p><div><button type="button" class="lms-btn lms-btn--main" data-act="replay">다시 보기</button>' + (nx ? '<a class="lms-btn lms-video__next" href="#/' + (cur.learn ? 'learn/' : 'courses/') + c.id + '/' + nx.id + '"' + (cur.learn ? '' : ' data-act="go" data-id="' + nx.id + '"') + ' hidden>다음 강의 ›</a>' : '') + '</div></div>' +
        '<div class="lms-video__end lms-video__else" data-over="else" hidden><p>다른 기기에서 재생 중입니다</p><p>같은 계정으로 다른 기기에서 영상을 재생해 여기서는 멈췄습니다. 한 계정은 한 기기에서만 재생할 수 있어요.</p><div><button type="button" class="lms-btn lms-btn--main" data-act="resume">여기서 계속 보기</button></div></div>' +
        (cur.learn || !(l.thumb || c.thumb) ? '' : '<div class="lms-video__end lms-video__from" data-over="from" hidden><p>' + no1(lessonAt(), l.title) + esc(l.title) + '</p><p>' + (state.from ? p2(Math.floor(state.from / 60)) + ':' + p2(Math.floor(state.from) % 60) : '00:00') + '까지 시청</p><div><button type="button" class="lms-btn lms-btn--main" data-act="from">' + ico('play') + '이어서 보기</button><button type="button" class="lms-btn" data-act="fromfirst">1강부터 보기</button></div></div>' +
          '<button type="button" class="lms-cover" data-act="cover" aria-label="영상 재생"><img src="' + esc(l.thumb || c.thumb) + '" alt=""><span>' + ico('play') + '</span></button>');
      if (!$('.lms-cover')) mount(state.from); // 레슨 화면이거나 표지 그림이 없으면 바로 플레이어
      else if (state.from && !cur.moved) { over('from'); $('.lms-cover').disabled = true; } // 강좌에 처음 들어왔을 때만 어디부터 볼지 물어요
    });
  }
  function over(name) { var e = view.querySelectorAll('[data-over]'); for (var k = 0; k < e.length; k++) e[k].hidden = e[k].getAttribute('data-over') !== name; }
  // 끝난 덮개의 [다음 강의]: 열려 있을 때만(순차 수강은 이 강의가 완료로 저장된 뒤 열려요)
  function nextOpen() { var n = cur.c.lessons[lessonAt() + 1], a = $('.lms-video__next'); if (a) a.hidden = !n || n.locked || !(cur.c.enrolled || cur.c.staffView || n.preview); }
  function unfull(p) { try { p.exitFullscreen().then(null, function () {}); } catch (e) {} } // 전체 화면이면 우리 안내가 뒤에 가려져요
  function wide() { try { screen.orientation.lock('landscape').then(null, function () {}); } catch (e) {} } // 휴대폰을 세워 들어도 전체 화면은 가로로(못 하는 기기는 그대로, 전체 화면을 닫으면 저절로 풀려요)
  function noBig() { var b = $('.lms-big'); if (b) b.parentNode.removeChild(b); }
  var wait = 0; // 재생기 답을 기다리는 시계
  function broken(why) { var f = $('.lms-video__frame'); clearTimeout(wait); state.playing = false; over(''); noBig(); if (f) f.innerHTML = videoMsg('영상을 재생할 수 없습니다', why, true); }
  // 플레이어 만들기: from 초부터 · play 이면 바로 재생
  function mount(from, play) {
    var s0 = seq, id = cur.id, f = $('.lms-video__frame'), here1 = function () { return s0 === seq && state.lesson === id; };
    var begin = function () { // 20초 동안 답이 없으면 까닭과 [다시 시도]
      clearTimeout(wait);
      wait = setTimeout(function () { if (here1()) broken('인터넷 연결을 확인하고 다시 시도해 주세요.'); }, 20000);
      f.innerHTML = videoMsg('영상을 불러오는 중입니다');
    };
    begin();
    sdk(function () {
      if (!here1() || player) return; // 그새 다른 화면으로 갔어요(플레이어는 항상 하나)
      begin(); // 20초를 넘겨 온 재생기가 실패 안내에 가려지지 않게
      var p = player = new window.Vimeo.Player(f, { id: cur.vimeo, title: false, byline: false, portrait: false });
      p.getDuration().then(function (d) {
        if (player !== p) return;
        clearTimeout(wait);
        if (!d) broken('영상을 준비하고 있어요. 잠시 뒤 다시 시도해 주세요.'); // 비공개로 바뀐 영상은 준비 신호는 오고 길이가 0
        else if (document.fullscreenEnabled || document.webkitFullscreenEnabled) ($('.lms-seen') || $('.lms-video')).insertAdjacentHTML('afterend', '<button type="button" class="lms-btn lms-btn--line lms-big" data-act="big">크게 보기</button>'); // 휴대폰에서만 보여요(CSS)
      }, function () {});
      p.ready().then(function () {
        var m = $('.lms-video__msg', f); if (m && !$('button', m)) f.removeChild(m); // '불러오는 중' 글은 재생기가 뜬 뒤에 지워요
        if (from) p.setCurrentTime(from);
        if (play) { from = p.play(); if (from && from.then) from.then(null, function () {}); } // 브라우저가 자동 재생을 막으면 플레이어의 재생 버튼을 누르면 돼요
      }, function () { broken('다른 브라우저(크롬·사파리)로 열거나 잠시 뒤 다시 시도해 주세요.'); });
      p.on('error', function (d) { if ((!d || !d.method) && !$('.lms-video__msg [data-act=reload]')) broken('잠시 뒤 다시 시도해 주세요.'); }); // method 가 있으면 우리가 부른 명령만 거절된 것(자동 재생 막힘 등)이라 영상은 볼 수 있어요
      p.on('timeupdate', function (d) { tick(d.seconds, d.duration); });
      p.on('seeked', function (d) { state.last = state.pos = d.seconds; save(); });
      p.on('pause', function () { if (state.playing) { state.playing = false; save(); } });
      p.on('ended', function () { state.playing = false; state.ended = true; save(); unfull(p); over('end'); nextOpen(); });
      p.on('play', function () { clearTimeout(wait); state.playing = true; state.ended = false; over(''); save(true); });
      saver = setInterval(function () { if (state.playing) save(); }, 5000); // 멈춰 있는 동안은 저장하지 않아요
    });
  }

  // ── 레슨 재생 ──
  function stopPlayer() {
    if (saver) { clearInterval(saver); saver = null; }
    save();
    noBig();
    if (player) { try { player.destroy(); } catch (e) {} player = null; }
    state.lesson = null;
  }
  // 이 탭 이름표(동시 재생 제한용). 탭마다 달라서 같은 컴퓨터의 두 탭도 한 곳에서만 재생돼요. 저장을 못 하는 브라우저는 제한 없이 봐요
  function device() {
    try {
      var v = sessionStorage.getItem('sf_lms_dev');
      if (!v) { v = String(Math.random()).slice(2) + String(+new Date()); sessionStorage.setItem('sf_lms_dev', v); }
      return v;
    } catch (e) { return ''; }
  }
  function progBody(claim) { return { lessonId: state.lesson, position: Math.floor(state.pos), watched: Math.floor(state.watched), duration: Math.floor(state.dur), device: device(), claim: claim }; }
  var resave = 0; // 끝난 뒤 저장이 서버 오류로 실패하면 5초마다 다시(재생이 끝나 다음 저장이 없어요)
  // claim: 재생을 누른 순간 '이 기기에서 봐요'라고 알려요
  function save(claim) {
    claim = claim === true;
    if (!state.lesson || (state.last < 0 && !claim)) return;
    var les = state.lesson;
    api('POST', '/student/progress', progBody(claim), function (st, d) {
      if (les !== state.lesson) return; // 그새 다른 화면으로 갔어요
      if (st === 409 && d.elsewhere) { // 다른 기기가 재생을 시작했어요 → 여기는 멈춰요
        state.playing = false;
        if (player) { player.pause(); unfull(player); }
        return over('else');
      }
      if (st === 403) { state.lesson = null; stopPlayer(); return openLesson(); } // 보는 중에 환불·만료·제외됐어요 → 영상을 닫고 까닭을 보여요
      clearTimeout(resave);
      if (state.ended && (!st || st >= 500)) resave = setTimeout(save, 5000);
      if (st !== 200) return;
      if (d.done && !state.done) { state.done = true; state.fresh = true; markDone(); }
      var k = $('.lms-video__skip'); if (k) k.hidden = !(state.ended && !d.done); // 건너뛰어 끝낸 강의는 완료가 아니라고 알려요
      if (state.ended && state.fresh) { state.fresh = false; notice(true, '이 레슨을 완료했습니다', '다음 레슨으로 이어서 학습해 보세요.'); }
    });
  }
  // 완료된 순간: 제목 옆 '✓ 완료', 커리큘럼 '시청 완료', 머리글 숫자를 바로 바꾸고 수료 조건을 다시 읽어요
  function markDone() {
    var l = cur.c.lessons[lessonAt()], t = $('.lms-lesson-title');
    if (!l || l.done) return;
    l.done = true;
    if ($('.lms-seen i')) $('.lms-seen i').style.width = '100%';
    if (t && !$('.lms-doneflag')) t.insertAdjacentHTML('afterend', '<span class="lms-doneflag">✓ 완료</span>');
    get('/student/courses/' + cur.c.id, function (st, c) {
      if (st !== 200) return;
      cur.c = c;
      nextOpen();
      if (!$('.lms-learn.is-sheet') && !$('.lms-side').contains(document.activeElement)) $('.lms-side').innerHTML = side();
      $('.lms-only-np', view).innerHTML = under();
      if (!cur.learn) { $('.lms-head__r', view).innerHTML = headRight(); certState(); }
    });
  }
  // 창을 닫거나 다른 주소로 떠날 때·탭을 숨길 때: 응답을 기다릴 수 없어 keepalive 로 보내요(없는 브라우저는 보통 저장)
  function saveLeaving() {
    var t = token();
    if (!state.lesson || state.last < 0) return;
    if (!t || !window.fetch) return save();
    try { window.fetch(API + '/student/progress', { method: 'POST', keepalive: true, headers: { 'content-type': 'application/json', authorization: 'Bearer ' + t }, body: JSON.stringify(progBody(false)) }); } catch (e) { save(); }
  }
  function ext(name) { var m = /\.([a-z0-9]{2,5})$/i.exec(name || ''); return m ? m[1].toUpperCase() : ''; }
  function materials(c, lessonId) {
    var h = '', m, i, l = c.materials || [];
    for (i = 0; i < l.length; i++) if (m = l[i], !(lessonId && m.lessonId && m.lessonId !== lessonId)) h += '<li><a data-c="' + c.id + '" data-t="' + esc(m.title) + '"' + (m.file ? ' data-file="1" href="#"' : ' href="' + esc(m.url) + '" target="_blank" rel="noopener noreferrer"') + '><span><b>' + esc(m.title) + '</b><small>' + (m.file ? (m.type ? '<span>' + esc(String(m.type).toUpperCase()) + 'ㅣ</span>' : '') + size(m.size) : '링크') + '</small></span>' + ico(m.file ? 'save' : 'out') + '</a></li>';
    return h ? '<div class="lms-files"><h3>첨부파일</h3><ul>' + h + '</ul></div>' : '';
  }
  // 실제 본 시간 세기: 이어서 재생된 구간(0~2초 차이)만 더해요. 건너뛴 구간은 세지 않아요.
  function tick(sec, dur) {
    var d = sec - state.last, l = cur.c.lessons[lessonAt()], e = [$('.lms-seen i'), $('.lms-lesson.is-current .lms-lesson__bar i')], i;
    if (state.last >= 0 && d > 0 && d < 2) state.watched += d;
    state.last = sec; state.pos = sec; if (dur) state.dur = dur;
    if (l) { l.watched = Math.max(l.watched || 0, state.watched); l.duration = l.duration || state.dur; for (i = 0; i < 2; i++) if (e[i]) e[i].style.width = seenPct(l) + '%'; }
  }
  var sdkTry = 0;
  function sdk(cb) {
    if (window.Vimeo && window.Vimeo.Player) return cb();
    var s = document.createElement('script'), s0 = seq;
    s.src = 'https://player.vimeo.com/api/player.js' + (sdkTry++ ? '?r=' + +new Date() : ''); s.onload = cb; // 같은 주소면 브라우저가 멈춘 요청을 계속 기다려서 '다시 시도'는 다른 주소로
    s.onerror = function () { var b = $('.lms-video'); if (s0 !== seq || player) return; if (b) b.innerHTML = videoMsg('영상을 재생할 수 없습니다', '인터넷 연결을 확인하고 다시 시도해 주세요.', true); };
    document.head.appendChild(s);
  }
  // 과제·댓글·Q&A: 넓은 화면은 탭(하나만), 휴대폰 레슨 화면은 접는 칸(여러 개). 쓰던 글은 그대로 남아요(다시 불러오지 않아요)
  function paintTabs() {
    var bs = view.querySelectorAll('[data-panel]'), i, k, fold, sel = tabs.tab || (cur.learn && !cur.tasks ? 'comment' : 'task');
    if (sel === 'task' && cur.learn && !cur.tasks) sel = 'comment';
    for (i = 0; i < bs.length; i++) {
      k = bs[i].getAttribute('data-panel'); fold = bs[i].getAttribute('data-act') === 'fold';
      bs[i].setAttribute(fold ? 'aria-expanded' : 'aria-pressed', fold ? !!tabs.open[k] : k === sel);
      if (!fold) bs[i].hidden = k === 'task' && cur.learn && !cur.tasks; // 레슨 화면은 과제가 있을 때만 과제 칸을 보여요
      else bs[i].closest('.lms-fold').className = 'lms-fold' + (k === sel ? ' is-tab' : '') + (tabs.open[k] ? ' is-open' : '') + (k === 'task' && cur.learn && !cur.tasks ? ' is-none' : '');
    }
    pics();
  }
  function panel(kind, fold) { if (fold) tabs.open[kind] = !tabs.open[kind]; else tabs.tab = kind; paintTabs(); }

  // ── 댓글·Q&A ──
  var ROLE_N = { instructor: '강사', ta: '조교', admin: '관리자' }, posts = {}; // posts: 지금 레슨의 글(고치기·답변 고치기 칸에 먼저 쓴 글을 채워요)
  function menu(p) { return p.mine && !p.answer ? '<div class="lms-more"><button type="button" class="lms-iconbtn" data-act="menu" aria-haspopup="true" aria-expanded="false" aria-label="수정·삭제">⋯</button><div class="lms-menu" hidden><button type="button" data-act="cedit" data-id="' + p.id + '">수정</button><button type="button" class="is-bad" data-act="cdel" data-id="' + p.id + '">삭제</button></div></div>' : ''; }
  function post(p, reply) {
    posts[p.id] = p;
    var who = '<p class="lms-post__who">' + (reply ? chip(ROLE_N[p.role] || '수강생', ROLE_N[p.role] ? 'is-on' : '') + '<b>' + esc(p.name) + '</b> · ' : (ROLE_N[p.role] ? chip(ROLE_N[p.role], 'is-on') : '') + esc(p.name) + ' | ') + stamp(p.at) + (p.edited ? ' (수정됨)' : '') + '</p>';
    return (reply ? who : '') + '<p class="lms-post__t">' + esc(p.body) + '</p>' + picTags(p.id, p.images) + (reply ? '' : who) + menu(p);
  }
  function qaPost(p) { // 질문 한 줄: 펼치면 답변. 답변이 달리면 고치거나 지울 수 없어요
    posts[p.id] = p;
    var open = cur.staff;
    return '<li class="lms-post lms-qa"><div class="lms-qa__q">' + (p.answer ? chip('답변완료', 'is-ok') : chip('미답변', 'is-bad')) + '<p class="lms-post__t">' + esc(p.body) + '</p>' + picTags(p.id, p.images) + '<p class="lms-post__who">' + (cur.staff && !p.mine ? esc(p.name) + ' | ' : '') + stamp(p.at) + '</p></div>' + menu(p) +
      '<button type="button" class="lms-iconbtn lms-qa__b" data-act="qaopen" aria-expanded="' + open + '" aria-label="' + (open ? '답변 접기' : '답변 보기') + '">' + ico('down') + '</button><div class="lms-qa__a"' + (open ? '' : ' hidden') + '>' + answerBox(p) +
      (cur.staff ? '<p class="lms-qa__staff"><button type="button" class="lms-btn lms-btn--sm" data-act="answer" data-id="' + p.id + '">' + (p.answer ? '답변 고치기' : '답변 쓰기') + '</button>' + (p.answer ? ' <button type="button" class="lms-btn lms-btn--sm" data-act="adel" data-id="' + p.id + '">답변 지우기</button>' : '') + '</p>' : '') + '</div></li>';
  }
  function answerBox(p) { return p.answer ? '<p class="lms-post__who">' + chip('강사', 'is-on') + '<b>' + esc(p.answerBy || '') + '</b> ' + stamp(p.answerAt) + '</p><p class="lms-post__ans">' + esc(p.answer) + '</p>' + picTags(p.id, p.answerImages, true) : '<p class="lms-post__who">아직 답변이 없습니다.</p>'; }
  function comments(list, only) {
    var h = { comment: '', qa: '' }, n = { comment: 0, qa: 0 }, i, j, p, k, r;
    for (i = list.length - 1; i >= 0; i--) { // 최신 글이 맨 위
      p = list[i]; k = p.kind === 'qa' ? 'qa' : 'comment'; n[k]++;
      if (k === 'qa') { h.qa += qaPost(p); continue; }
      r = '';
      for (j = 0; j < (p.replies || []).length; j++) { n.comment++; r += '<li class="lms-reply">' + post(p.replies[j], true) + '</li>'; }
      h.comment += '<li class="lms-post">' + post(p) + (r ? '<ul class="lms-replies">' + r + '</ul>' : '') + (cur.c.enrolled ? '<button type="button" class="lms-replyb" data-act="reply" data-id="' + p.id + '">답변 작성</button>' : '') + '</li>';
    }
    for (k in h) if (!only || only === k) {
      $('[data-box="' + k + '"] .lms-posts').innerHTML = h[k] || '<li class="lms-none">' + (k === 'qa' ? '아직 질문이 없습니다' : '아직 댓글이 없습니다') + '</li>';
      r = view.querySelectorAll('[data-n="' + k + '"]'); for (i = 0; i < r.length; i++) r[i].textContent = n[k];
    }
    pics();
  }
  function loadComments(only) { var id = cur.id; if (id && !cur.c.guest) get('/student/lessons/' + id + '/comments', function (st, list) { if (id === cur.id) comments(st === 200 ? list : [], only); }); }
  // 글 고치기·답변 쓰기 칸: 그 글 자리에 먼저 쓴 글을 채워 열어요
  function editBox(b, act, id) {
    var li = b.closest('.lms-reply,.lms-post'), f = $('.lms-edit', li), p = posts[id] || {}, max = act === 'answer' || p.kind === 'qa' ? 2000 : 100;
    closePop();
    if (f) f.parentNode.removeChild(f);
    f = document.createElement('form');
    f.className = 'lms-composer lms-edit'; f.setAttribute('data-edit', act); f.setAttribute('data-id', id);
    f.innerHTML = '<div class="lms-composer__in"><textarea maxlength="' + max + '" aria-label="' + (act === 'answer' ? '답변' : '글 고치기') + '"></textarea><span class="lms-composer__n"></span></div><div class="lms-edit__b"><button type="button" class="lms-btn" data-act="cancel">취소</button><button type="submit" class="lms-btn lms-btn--main">' + (act === 'answer' ? '저장' : '수정') + '</button></div>';
    if (act === 'answer') $('.lms-qa__a', li).appendChild(f); else { li.classList.add('is-edit'); li.insertBefore(f, li.firstChild); }
    $('textarea', f).value = (act === 'answer' ? p.answer : p.body) || '';
    typed($('textarea', f));
    $('textarea', f).focus();
  }
  function cancelEdit(f) {
    var li = f.closest('.lms-reply,.lms-post'), b = li && (li.querySelector('.lms-replyb') || li.querySelector('.lms-iconbtn'));
    if (li) li.classList.remove('is-edit');
    f.parentNode.removeChild(f);
    if (b) b.focus();
  }
  function replyBox(b) {
    var li = b.closest('.lms-post'), f = $('.is-reply', li);
    if (f) return $('textarea', f).focus();
    b.insertAdjacentHTML('afterend', composer('comment', b.getAttribute('data-id')));
    $('.is-reply textarea', li).focus();
  }
  function typed(ta) { // 글자 수와 등록 버튼
    var f = ta.closest('.lms-composer'), n = f && $('.lms-composer__n', f);
    if (!n) return;
    n.textContent = ta.value.length + '/' + ta.maxLength;
    $('button[type=submit]', f).disabled = !/\S/.test(ta.value);
  }
  // 휴대폰 커리큘럼 시트 열기·닫기: 뒤 화면 스크롤을 잠그고 초점을 시트 안으로 옮겨요
  function sheet(on) {
    var L = $('.lms-learn'), b = $('.lms-sheet-open'), f;
    if (!L) return;
    if (on === undefined) on = !L.classList.contains('is-sheet');
    if (!on && !L.classList.contains('is-sheet')) return;
    on ? L.classList.add('is-sheet') : L.classList.remove('is-sheet');
    htmlClass('lms-noscroll', on);
    if (b) b.setAttribute('aria-expanded', on ? 'true' : 'false');
    f = on ? $('.lms-sheet-close') : b;
    if (f) f.focus();
  }

  // ── 내 Q&A ──
  function pageQna() {
    loading();
    get('/student/qna', function (st, list) {
      if (st !== 200) return fail(st, list, 'Q&amp;A를 불러오지 못했습니다');
      var sel = '', no = 0, draw = function () {
        var h = '', l = [], i, p;
        for (i = 0; i < list.length; i++) if (!sel || (sel === 'yes') === !!list[i].answer) l.push(list[i]);
        for (i = no * 10; i < l.length && i < no * 10 + 10; i++) {
          p = l[i];
          h += '<li class="lms-myqa"><button type="button" data-act="qaopen" aria-expanded="false" aria-label="답변 보기: ' + esc(p.body) + '"><span class="lms-chips">' + (p.answer ? chip('답변완료', 'is-on') : chip('미답변', 'is-bad')) + '<span class="lms-path">' + esc(p.course) + ' › ' + esc(p.lesson) + '</span></span><span class="lms-myqa__t">' + esc(p.body) + '</span><span class="lms-post__who">' + stamp(p.at) + '</span>' + ico('down') + '</button>' +
            '<div class="lms-qa__a" hidden>' + picTags(p.id, p.images) + answerBox(p) + '<a class="lms-link" href="#/learn/' + p.courseId + '/' + p.lessonId + '">강의로 가기 ›</a></div></li>';
        }
        $('.lms-list', view).innerHTML = (h ? '<ul class="lms-myqas">' + h + '</ul>' : '<p class="lms-nobox">Q&amp;A가 없습니다</p>') + pager(no, l.length, 10);
      };
      set(head('내 Q&A', '', pick('qna', '상태 고르기', [['', '전체 상태'], ['yes', '답변완료'], ['no', '미답변']], '')) + '<div class="lms-list" tabindex="-1"></div>');
      picks.qna = function (v) { sel = v; no = 0; draw(); };
      turn = function (n) { no = n; draw(); };
      draw();
    });
  }

  // ── 과제 ──
  function taskKind(a) { return (a.questions || []).length ? a.questions.length + '문제' : a.kind === 'photo' ? '사진 제출' : a.links === false ? '파일 제출' : a.files === false || a.photos === 0 ? '링크 제출' : '링크·파일 제출'; }
  // need 낼 차례 · sent 채점 전 · done 채점 끝 · answered 설문 응답 · closed 마감
  function taskState(a) { var s = a.submission; return !s ? (a.closed ? 'closed' : 'need') : a.kind === 'survey' ? 'answered' : s.status === 'submitted' ? 'sent' : 'done'; }
  function taskScore(a) { var s = a.submission; return a.grade !== 'pf' && a.total && s.score != null ? s.score + '/' + a.total : s.status === 'passed' ? 'PASS' : 'FAIL'; }
  var TASK_N = { need: '제출필요', sent: '제출완료', done: '채점완료', answered: '응답 완료', closed: '마감됨' };
  function pageAssignments() {
    loading();
    get('/student/assignments', function (st, list) {
      if (st !== 200) return fail(st, list, '과제를 불러오지 못했습니다');
      var sel = '', no = 0, draw = function () {
        var h = '', l = [], i, a, k, s;
        for (i = 0; i < list.length; i++) { k = taskState(list[i]); if (!sel || sel === (k === 'answered' ? 'sent' : k === 'closed' ? 'need' : k)) l.push(list[i]); }
        for (i = no * 30; i < l.length && i < no * 30 + 30; i++) {
          a = l[i]; k = taskState(a); s = a.submission;
          h += '<li class="lms-taskcard"><p class="lms-chips">' + chip(TASK_N[k] + (k === 'done' ? ' | ' + taskScore(a) : ''), 'is-on') + (s && s.late ? chip('지각', 'is-on') : '') + '</p><p class="lms-path">' + esc(a.course) + '</p><h2 class="lms-card__title">' + esc(a.title) + '</h2>' +
            '<p class="lms-taskcard__d"><span>마감일 ' + (a.dueAt ? stamp(a.dueAt) : '--/--') + '</span>' + (s ? '<span>제출일 ' + stamp(s.at) + '</span>' : '') + '</p>' +
            '<a class="lms-btn lms-btn--lg ' + (k === 'need' ? 'lms-btn--main' : 'lms-btn--line') + '" href="#/assignments/' + a.id + '" aria-label="' + esc(a.title) + (k === 'need' ? ' 과제 제출하기' : ' 자세히 보기') + '">' + (k === 'need' ? '과제 제출하기' : '자세히 보기 ›') + '</a></li>';
        }
        $('.lms-list', view).innerHTML = (h ? '<ul class="lms-tasks">' + h + '</ul>' : list.length ? empty('해당 상태의 과제가 없습니다', '다른 상태로 바꿔서 확인해보세요.') : empty('등록된 과제가 없습니다', '수강 중인 강좌에 과제가 등록되면 이곳에 표시돼요.')) + pager(no, l.length, 30);
      };
      set(head('내 과제', '', pick('task', '상태 고르기', [['', '전체 상태'], ['need', '제출필요'], ['sent', '제출완료'], ['done', '채점완료']], '')) + '<div class="lms-list" tabindex="-1"></div>');
      picks.task = function (v) { sel = v; no = 0; draw(); };
      turn = function (n) { no = n; draw(); };
      draw();
    });
  }
  // 레슨 화면의 과제 줄: 누르면 과제 상세로
  function loadTasks() {
    var id = cur.id, box = $('[data-box="task"] .lms-fold__c');
    if (cur.c.guest) return;
    get('/student/assignments?lesson=' + id + (cur.c.enrolled ? '' : '&locked=1'), function (st, list) {
      var h = '', i, a, k, s;
      if (id !== cur.id) return;
      for (i = 0; st === 200 && i < list.length; i++) {
        a = list[i]; k = a.locked ? 'locked' : taskState(a); s = k === 'done' ? taskScore(a) : '';
        h += '<li><a class="lms-taskrow" href="#/assignments/' + a.id + '"><span class="lms-taskrow__m"><span class="lms-chips">' + (a.locked ? chip(ico('lock') + '수강 등록 후 제출') : chip(k === 'need' || k === 'closed' ? '미제출' : TASK_N[k], k === 'need' || k === 'closed' ? '' : 'is-on') + '<small>' + (a.kind === 'survey' ? '설문' : a.grade === 'pf' || !a.total ? 'P/F' : a.total + '점') + '</small>') + '</span><b>' + esc(a.title) + '</b>' + (a.locked ? '' : '<small>' + taskKind(a) + '</small>') + '</span><span class="lms-taskrow__r">' + (s ? '<em' + (s === 'FAIL' ? ' class="is-fail"' : '') + '>' + s + '</em> ' : '') + '›</span></a></li>';
      }
      cur.tasks = h ? list.length : 0;
      box.innerHTML = h ? '<ul class="lms-taskrows">' + h + '</ul>' : '<p class="lms-none">' + (st === 200 ? '과제가 없습니다' : '과제를 불러오지 못했습니다') + '</p>';
      paintTabs();
    });
  }
  var task = null; // 과제 상세: { a, files: 새로 올린 파일, busy: 올리는 중, clear: 먼저 낸 파일을 지움 }
  var LOCK_NOTE = '제출 완료. 채점 결과를 기다려주세요.', FILE_NOTE = { photo: '작업물 사진은 장당 최대 10MB까지 업로드할 수 있습니다. (지원 형식: JPG, PNG, GIF, WEBP, HEIC)', file: 'PDF·워드·엑셀·파워포인트 문서는 50MB, 사진은 10MB까지 올릴 수 있습니다. 압축 파일과 영상은 올릴 수 없어요.' };
  function pageTask(id, keep) {
    if (!keep) loading();
    get('/student/assignments/' + id, function (st, a) {
      if (st === 403 && !a.auth) return notice(false, '수강 등록 후 과제를 볼 수 있습니다', '', function () { location.replace(back || '#/assignments'); });
      if (st !== 200) return fail(st, a, st === 404 ? '과제를 찾을 수 없습니다.' : '과제를 불러오지 못했습니다');
      var s = a.submission, k = taskState(a), qs = a.questions || [], survey = a.kind === 'survey', edit = a.editable && !(survey && s), info, btn = '', left, right = '', i, note = function (t) { return '<p class="lms-tp__s is-note">' + t + '</p>'; }, inf = function (t, v) { return '<li><span>' + t + '</span><b>' + v + '</b></li>'; };
      task = { a: a, files: [], busy: 0, clear: false };
      info = '<ul class="lms-tp__i">' + inf('유형', taskKind(a)) + inf('채점', survey ? '설문 (점수 없음)' : a.grade === 'pf' || !a.total ? 'P/F' : a.total + '점 만점') + inf('마감일', a.dueAt ? stamp(a.dueAt) : '없음') + '</ul>';
      if (edit) btn = '<button type="submit" class="lms-btn lms-btn--main lms-tp__go">' + (qs.length || a.kind === 'photo' ? s ? '답안 수정하기' : '답안 제출하기' : s ? '수정해서 다시 제출하기' : '제출하기') + '</button>' + (s && k === 'sent' ? note('제출 완료. 채점 전까지는 내용을 고쳐 다시 제출할 수 있습니다.') : '') + (a.dueAt && new Date(a.dueAt) < new Date() ? note('마감일이 지났습니다. 지금 제출하면 지각 제출로 표시됩니다.') : '');
      else if (k === 'closed') btn = '<p class="lms-tp__box">' + ico('warn') + '마감일이 지나 제출할 수 없습니다.</p>';
      else if (k === 'sent') btn = '<p class="lms-tp__box">' + ico('info') + LOCK_NOTE + '</p>';
      left = '<h2 class="' + (k === 'done' || k === 'answered' ? 'lms-sr' : 'lms-tp__t') + '">' + esc(a.title) + '</h2>' + (k === 'answered' ? '<div><p class="lms-tp__r is-done"><b>응답 완료</b></p><p class="lms-tp__s">제출일 ' + longStamp(s.at) + '</p></div>' :
        k === 'done' ? '<div><p class="lms-tp__r"><b>채점결과</b>' + (a.grade !== 'pf' && a.total && s.score != null ? '<span class="lms-tp__p">' + s.score + '점/' + a.total + '점</span>' : '') + '<strong' + (s.status === 'passed' ? '' : ' class="is-fail"') + '>' + (s.status === 'passed' ? 'PASS' : 'FAIL') + '</strong></p><p class="lms-tp__s">제출일 ' + longStamp(s.at) + (s.late ? ' (지각)' : '') + '</p></div>' +
          (s.feedback ? '<div class="lms-tp__f"><b>강사 피드백</b><p>' + esc(s.feedback) + '</p></div>' : '') + (btn ? '<div>' + btn + '</div>' : '') : info + (btn ? '<div>' + btn + '</div>' : ''));
      if (k === 'closed') qs = []; // 마감돼 못 내는 과제: 문제 대신 '제출한 내용이 없습니다.'
      for (i = 0; i < qs.length; i++) right += question(a, qs[i], i, edit, k);
      if (qs.length) right = (a.body ? '<section class="lms-tf"><h2>과제 내용</h2><p class="lms-tf__b">' + esc(a.body) + '</p></section>' : '') + right + (survey || a.photos === 0 ? '' : filePart(a, s, edit, true));
      else right = linkForm(a, s, edit);
      set(head(a.title, '', '', true) + '<form class="lms-taskform" data-id="' + a.id + '" novalidate><aside class="lms-tp">' + left + '</aside><div class="lms-tb">' + right + '</div></form>', keep);
      drawFiles(); pics();
    });
  }
  function question(a, q, i, edit, k) {
    var s = a.submission, survey = a.kind === 'survey', mine = s && s.answers ? s.answers[i] || '' : '', r = k === 'done' && s.results ? s.results[i] : null, h = '', j, on, cls, tag, id = 'lms-q' + i;
    if (r && q.type === 'essay') r = {}; // 서술형은 맞고 틀림을 보여 주지 않아요
    if (q.type === 'choice') for (j = 0; j < q.options.length; j++) {
      on = mine === String(j);
      if (edit) { h += '<label class="lms-opt"><input type="radio" name="q' + i + '" value="' + j + '"' + (on ? ' checked' : '') + '><i></i><span>' + esc(q.options[j]) + '</span></label>'; continue; }
      cls = tag = '';
      if (r) { // 채점 뒤: 정답 파랑 · 틀리게 고른 것 빨강 · 나머지 흐림
        if ((r.answer != null && String(r.answer) === String(j)) || (on && r.correct)) { cls = ' is-right'; tag = '정답'; } else if (on) { cls = ' is-wrong'; tag = '오답'; } else cls = ' is-dim';
      } else cls = on ? (survey ? ' is-right' : ' is-on') : survey ? ' is-dim' : '';
      h += '<div class="lms-opt is-read' + cls + '"><input type="radio" disabled' + (on ? ' checked' : '') + ' aria-label="' + esc(q.options[j]) + '"><i></i><span>' + esc(q.options[j]) + '</span>' + (tag ? '<em>' + tag + '</em>' : '') + '</div>';
    }
    else if (edit) h = '<textarea class="is-' + q.type + '" maxlength="' + (q.type === 'short' ? 200 : 3000) + '" aria-labelledby="' + id + '" placeholder="내용을 입력하세요">' + esc(mine) + '</textarea>';
    else h = '<div class="lms-ans is-' + q.type + (r && r.correct != null ? r.correct ? ' is-right' : ' is-wrong' : '') + '"><small>내 답변</small><p>' + esc(mine) + '</p></div>' + (r && r.correct === false && r.answer ? '<div class="lms-ans is-right"><small>정답</small><p>' + esc(r.answer) + '</p></div>' : '');
    return '<section class="lms-tq" data-type="' + q.type + '" role="group" aria-labelledby="' + id + '"><div class="lms-tq__h"><b>' + (i + 1) + '.</b><p id="' + id + '">' + esc(q.q) + '</p>' + (r && r.correct != null ? '<span class="lms-ox' + (r.correct ? '' : ' is-x') + '" role="img" aria-label="' + (r.correct ? '맞음' : '틀림') + '">' + (r.correct ? ico('check') : '✕') + '</span>' : '') + (survey ? '' : '<span class="lms-tq__p' + (k !== 'done' ? '' : !r || r.correct == null ? ' is-r' : r.correct ? ' is-r is-ok' : ' is-r is-x') + '">' + q.points + '점</span>') + '</div>' + h + '</section>';
  }
  function filePart(a, s, edit, photo) {
    var old = (s && s.files) || [], h = '', i;
    if (!edit && !old.length) return '';
    if (!edit) {
      for (i = 0; i < old.length; i++) h += photo ? picTag('/student/assignments/' + a.id + '/file?n=' + i, i + 1) : '<button type="button" class="lms-frow" data-act="file" data-path="/student/assignments/' + a.id + '/file?n=' + i + '"><b>' + esc(old[i].name || '파일 ' + (i + 1)) + '</b><small>' + (old[i].size ? size(old[i].size) : '') + '</small></button>';
      return photo ? '<section class="lms-tf"><h2>제출한 사진 <small class="lms-tf__n">' + old.length + '장</small></h2><div class="lms-fs is-photo">' + h + '</div></section>' : h;
    }
    return '<section class="lms-tf" data-part="file"><h2>' + (photo ? '사진 첨부' : '파일') + ' <small class="lms-tf__n"></small></h2><p class="lms-tf__d">' + FILE_NOTE[photo ? 'photo' : 'file'] + '</p><div class="lms-fs' + (photo ? ' is-photo' : '') + '"></div></section>';
  }
  function linkForm(a, s, edit) {
    var links = s ? s.links || (s.link ? [s.link] : []) : [], h = '', p, i, ok = a.links !== false, photo = a.kind === 'photo', files = a.files !== false && a.photos !== 0, body = a.body ? '<section class="lms-tf"><h2>과제 내용</h2><p class="lms-tf__b">' + esc(a.body) + '</p></section>' : '';
    if (!edit) { // 채점 뒤: 낸 것만 보여요
      for (i = 0; i < links.length; i++) if (/^https?:\/\//i.test(links[i])) h += '<a class="lms-frow" href="' + esc(links[i]) + '" target="_blank" rel="noopener noreferrer">' + ico('out') + '<b>' + esc(links[i]) + '</b></a>';
      h += photo ? '' : filePart(a, s, false, false);
      h += (s && s.body ? '<p class="lms-tf__m"><span class="lms-sr">남긴 말: </span>' + esc(s.body) + '</p>' : '');
      p = photo && s ? filePart(a, s, false, true) : '';
      return body + p + (h || !p ? '<section class="lms-tf"><h2>내 제출물</h2>' + (h || '<p class="lms-tf__d">제출한 내용이 없습니다.</p>') + '</section>' : '');
    }
    for (i = 0; i < 3; i++) h += '<input data-f="link" type="text" inputmode="url" autocapitalize="off" maxlength="500" placeholder="https://" aria-label="링크 ' + (i + 1) + '"' + (i && !links[i] ? ' hidden' : '') + ' value="' + esc(links[i] || '') + '">';
    return body + (photo && files ? filePart(a, s, true, true) : '') +
      (ok && !photo ? '<section class="lms-tf" data-part="link"><h2>링크 <small class="lms-tf__n">' + links.length + '/3개</small></h2>' + h + (links.length < 3 ? '<button type="button" class="lms-dash" data-act="addlink">+ 링크 추가</button>' : '') + '</section>' : '') +
      (files && !photo ? filePart(a, s, true, false) : '') +
      (photo ? '' : '<section class="lms-tf"><h2><label for="lms-note">남길 말</label> <small>선택</small></h2><textarea id="lms-note" data-f="body" maxlength="1000" placeholder="강사에게 전할 내용을 적어 주세요">' + esc(s ? s.body : '') + '</textarea></section>');
  }
  // 올린 파일 줄·사진 칸 다시 그리기. 새로 올리면 먼저 낸 파일은 모두 바뀌어요(서버가 하나씩 남기지는 못해요)
  function drawFiles() {
    var box = $('[data-part=file] .lms-fs', view), a = task.a, max = a.photos == null ? 1 : a.photos, old = !task.files.length && !task.clear && a.submission ? a.submission.files || [] : [], photo, h = '', i, f, n;
    if (!box) return;
    photo = box.className.indexOf('is-photo') > 0; n = task.files.length + old.length;
    for (i = 0; i < old.length; i++) h += photo ? '<div class="lms-shot">' + picTag('/student/assignments/' + a.id + '/file?n=' + i, i + 1) + '</div>' : '<div class="lms-frow"><b>' + esc(old[i].name || '파일 ' + (i + 1)) + '</b><small>낸 파일</small></div>';
    for (i = 0; i < task.files.length; i++) {
      f = task.files[i];
      h += photo ? '<div class="lms-shot">' + (f.view ? '<img src="' + f.view + '" alt="' + esc(f.name) + '">' : '<span>' + esc(f.name) + '</span>') + '<button type="button" data-act="fdel" data-n="' + i + '" aria-label="' + esc(f.name) + ' 지우기">✕</button></div>'
        : '<div class="lms-frow"><b>' + esc(f.name) + '</b><small>' + size(f.size) + '</small><button type="button" class="lms-iconbtn" data-act="fdel" data-n="' + i + '" aria-label="' + esc(f.name) + ' 지우기">✕</button></div>';
    }
    if (task.files.length < max) h += '<label class="' + (photo ? 'lms-shotadd' : 'lms-dash') + (task.busy ? ' is-busy' : '') + '">' + ico(photo ? 'camera' : 'up') + '<span>' + (task.busy ? '올리는 중…' : photo ? '사진 추가' : '파일 선택') + '</span><input type="file" class="lms-sr" data-act="taskfile"' + (max > 1 ? ' multiple' : '') + (task.busy ? ' disabled' : '') + ' accept="image/jpeg,image/png,image/webp,image/gif' + (photo ? '' : ',.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx') + '"></label>';
    if (old.length) h += '<button type="button" class="lms-btn lms-btn--sm" data-act="fclear">낸 ' + (photo ? '사진' : '파일') + ' 지우기</button>';
    box.innerHTML = h;
    $('[data-part=file] .lms-tf__n', view).textContent = n + '/' + max + (photo ? '장' : '개');
    pics();
  }

  // ── 강사 화면(강사·조교): 맡은 강좌의 과제 확인 · 수강생 진도 ──
  var TEACH_STATE = { submitted: '확인 전', passed: '통과', returned: '불합격' };
  function linkList(s) { // 낸 링크(3개까지)
    var l = s.links || (s.link ? [s.link] : []), h = '';
    for (var i = 0; i < l.length; i++) if (/^https?:\/\//i.test(l[i])) h += '<p><a class="lms-link" href="' + esc(l[i]) + '" target="_blank" rel="noopener noreferrer">낸 링크' + (l.length > 1 ? ' ' + (i + 1) : '') + ' 열기</a></p>';
    return h;
  }
  function pageTeach(keep) { // keep: 채점 뒤 다시 그릴 때 스크롤 자리를 그대로
    if (!keep) loading();
    get('/student/teach', function (st, list) {
      if (st !== 200) return fail(st, list);
      var h = '', i, j, k, c, s, x, y, fbk, wait;
      for (i = 0; i < list.length; i++) {
        c = list[i]; x = ''; y = ''; wait = 0;
        for (j = 0; j < c.submissions.length; j++) {
          s = c.submissions[j]; if (s.status === 'submitted') wait++;
          x += '<li class="lms-post"><p class="lms-post__who">' + esc(s.name || '수강생') + ' · ' + esc(s.assignment) + ' · ' + stamp(s.at) + (s.late ? ' · 지각' : '') + '</p><p>' + chip(TEACH_STATE[s.status], s.status === 'passed' ? 'is-on' : '') + '</p>' +
            (s.total ? '<p class="lms-meta">점수 ' + (s.score === null ? '-' : s.score) + ' / ' + s.total + '점 · 합격 ' + s.pass + '점 이상</p>' : '');
          for (k = 0; k < s.qs.length; k++) x += '<p class="lms-meta">' + (k + 1) + '. ' + esc(s.qs[k].q) + '</p><p>' + esc(s.qs[k].type === 'choice' ? s.qs[k].options[+((s.answers || [])[k])] || '' : (s.answers || [])[k] || '') + '</p>';
          x += (s.body ? '<p>' + esc(s.body) + '</p>' : '') + linkList(s);
          for (k = 0; k < s.files.length; k++) x += '<button type="button" class="lms-btn" data-act="file" data-path="/student/teach/file?path=' + encodeURIComponent(s.files[k]) + '">파일 ' + (k + 1) + ' 보기</button> ';
          fbk = ' data-fb="' + esc(s.feedback) + '"';
          x += (s.feedback ? '<p class="lms-post__ans"><b>강사 피드백</b> ' + esc(s.feedback) + '</p>' : '') + '<p class="lms-acts">' +
            (s.total ? '<button type="button" class="lms-btn lms-btn--main" data-act="grade" data-id="' + esc(s.key) + '" data-max="' + s.total + '"' + fbk + '>점수 주기</button>'
              : '<button type="button" class="lms-btn lms-btn--main" data-act="grade" data-id="' + esc(s.key) + '" data-s="passed"' + fbk + '>통과</button> <button type="button" class="lms-btn" data-act="grade" data-id="' + esc(s.key) + '" data-s="returned"' + fbk + '>불합격</button>') + '</p></li>';
        }
        for (j = 0; j < c.students.length; j++) {
          s = c.students[j];
          y += '<li class="lms-post"><p class="lms-post__who">' + esc(s.name || '이름 없음') + (s.cohort ? ' · ' + esc(s.cohort) : '') + '</p>' + bar(s.percent) + '<p class="lms-meta">진도 ' + s.percent + '% · ' + (s.lastSeen ? '마지막 학습 ' + day(s.lastSeen) : '아직 시작 전') + '</p></li>';
        }
        h += '<section class="lms-box lms-teach"><h2 class="lms-h3"><a class="lms-link" href="#/courses/' + c.id + '">' + esc(c.title) + '</a></h2>' +
          '<details class="lms-acc"' + (wait ? ' open' : '') + '><summary>과제 제출물 <b>(' + c.submissions.length + (wait ? ' · 확인 전 ' + wait : '') + ')</b>' + ico('down') + '</summary><ul class="lms-posts">' + (x || '<li class="lms-none">아직 제출물이 없습니다</li>') + '</ul></details>' +
          '<details class="lms-acc"><summary>수강생 진도 <b>(' + c.students.length + ')</b>' + ico('down') + '</summary><ul class="lms-posts">' + (y || '<li class="lms-none">수강 중인 사람이 없습니다</li>') + '</ul></details></section>';
      }
      set(head('강사 화면', '맡은 강좌의 과제를 확인하고 수강생 진도를 봐요. Q&A 답변은 각 강의 화면 아래에서 해요.') + (h || empty('맡은 강좌가 없습니다', '관리자에게 강좌 배정을 요청해 주세요.')), keep);
    });
  }
  function gradeWin(t) { // 과제 확인: 점수(점수형) 또는 통과·불합격 + 강사 피드백
    var mx = t.getAttribute('data-max'), s = t.getAttribute('data-s'), title = mx ? '점수 주기' : s === 'passed' ? '통과로 채점' : '불합격으로 채점';
    openWin('<form class="lms-grade" data-id="' + esc(t.getAttribute('data-id')) + '" data-s="' + (s || '') + '"><h2>' + title + '</h2>' + (mx ? '<label>점수 (0 ~ ' + mx + '점)<input type="number" min="0" max="' + mx + '" step="1" required inputmode="numeric"></label>' : '') + '<label>강사 피드백 (비워도 돼요)<textarea maxlength="2000">' + esc(t.getAttribute('data-fb')) + '</textarea></label><div class="lms-win__btns is-wide"><button type="button" class="lms-btn lms-win__no" data-act="winclose">취소</button><button type="submit" class="lms-btn lms-btn--main lms-btn--lg">저장</button></div></form>', title, 'is-form');
  }

  // ── 수료 시험 ──
  function pageQuiz(courseId) {
    var cid = esc(courseId); // 주소에서 온 값
    loading();
    get('/student/courses/' + courseId + '/quiz', function (st, q) {
      if (st === 403 && !q.auth) return set('<div class="lms-empty"><h1 class="lms-empty__t">아직 시험을 볼 수 없습니다</h1><p>' + esc(q.error || '') + '</p><a class="lms-btn lms-btn--main" href="#/courses/' + cid + '">강좌로 돌아가기</a></div>');
      if (st !== 200) return fail(st, q);
      var h = '';
      for (var i = 0; i < q.questions.length; i++) {
        h += '<fieldset class="lms-q" data-q="' + i + '"><legend>' + (i + 1) + '. ' + esc(q.questions[i].q) + '</legend>';
        for (var j = 0; j < q.questions[i].options.length; j++) h += '<label class="lms-opt"><input type="radio" name="q' + i + '" value="' + j + '"><i></i><span>' + esc(q.questions[i].options[j]) + '</span></label>';
        h += '</fieldset>';
      }
      set(head('수료 시험', q.title) + '<p class="lms-meta">' + q.questions.length + '문제 · ' + q.passScore + '점 이상이면 통과예요. 여러 번 볼 수 있어요.' + (q.passed ? ' (이미 통과했어요)' : '') + '</p>' +
        '<form class="lms-quiz" data-id="' + cid + '">' + h + '<p class="lms-quiz__msg" role="status"></p><button type="submit" class="lms-btn lms-btn--main lms-btn--lg">답안 제출하기</button></form>');
    });
  }

  // ── 내 수료증 ──
  var certs = [], certFrom = null;
  function pageCerts() {
    loading();
    get('/student/certificates', function (st, list) {
      if (st !== 200) return fail(st, list, '수료증을 불러오지 못했습니다');
      get('/student/certificates/available', function (s2, can) {
        var h = '', w = '', i, c;
        certs = list;
        if (s2 !== 200) can = [];
        for (i = 0; i < can.length; i++) w += '<li class="lms-cert is-wait"><div class="lms-cert__no">' + ico('eye') + '<span>발급 대기</span></div><div class="lms-cert__b"><h3 class="lms-card__title">' + esc(can[i].title) + '</h3><p>수료 조건 충족</p><button type="button" class="lms-btn lms-btn--main" data-act="issue" data-id="' + can[i].courseId + '">' + ico('print') + '수료증 발급</button></div></li>';
        for (i = 0; i < list.length; i++) {
          c = list[i];
          h += '<li class="lms-cert"><button type="button" class="lms-cert__p" data-act="cert" data-i="' + i + '" aria-label="' + esc(c.title) + ' 수료증 크게 보기">' + paper(c) + '</button><div class="lms-cert__b"><h3 class="lms-card__title">' + esc(c.title) + '</h3><p>수강완료</p>' + (c.no ? '<p class="lms-cert__n">No. ' + esc(c.no) + '</p>' : '') +
            '<div class="lms-cert__r"><span>' + day(c.doneDay || c.doneAt) + ' 발급</span><button type="button" class="lms-btn lms-btn--main" data-act="certpdf" data-i="' + i + '">' + ico('save') + 'PDF 다운로드</button></div></div></li>';
        }
        set(head('내 수료증') + (w ? '<section class="lms-sec"><h2 class="lms-h2">수료증 발급 가능</h2><ul class="lms-certs">' + w + '</ul></section>' : '') +
          (h ? '<section class="lms-sec"><h2 class="lms-h2' + (w ? '' : ' lms-sr') + '">발급된 수료증</h2><ul class="lms-certs">' + h + '</ul></section>' : w ? '' : empty('발급된 수료증이 없습니다', '강좌를 수료하면 이곳에서 수료증을 발급받을 수 있어요.')));
        fit();
      });
    });
  }
  // 수료증 종이(595×842). 카드 미리보기·크게 보기·인쇄가 모두 이것 하나를 줄여서 써요
  // 템플릿 A 테두리: 네 모서리가 반지름 24 로 안으로 파인 네모(m = 종이 끝에서 선 가운데까지). 화면(SVG)과 PDF·이미지(캔버스)가 같이 써요
  function scoop(m) { var a = m + 24, r = 595 - m, b = 842 - m, c = 'A24 24 0 0 0 '; return 'M' + m + ' ' + a + c + a + ' ' + m + 'H' + (r - 24) + c + r + ' ' + a + 'V' + (b - 24) + c + (r - 24) + ' ' + b + 'H' + a + c + m + ' ' + (b - 24) + 'Z'; }
  function paper(c) {
    var k = c.cert || {}, d = String(c.doneDay || c.doneAt || ''), t = /^[ABC]$/.test(k.template) ? k.template : 'A', b = k.body || '위 사람은 성실히 이수하였으므로,\n그 성과를 인정하여 이 증서를 수여합니다';
    var img = function (v, cls, alt) { return /^data:image\//.test(v || '') ? '<img class="' + cls + '" src="' + esc(v) + '" alt="' + alt + '">' : ''; };
    d = kst(d) ? day(d).split('.') : ['', '', ''];
    return '<span class="lms-fit"><span class="lms-paper lms-paper--' + t + '"' + (/^#[0-9a-fA-F]{6}$/.test(k.color || '') ? ' style="--cc:' + k.color + '"' : '') + '>' + (t === 'A' ? '<svg class="lms-paper__edge" viewBox="0 0 595 842" aria-hidden="true"><path stroke-width="3" d="' + scoop(21.5) + '"/><path d="' + scoop(28.5) + '"/></svg>' : '') + img(k.logo, 'lms-paper__logo', '로고') + '<span class="p-t">' + esc(k.title || '수료증') + '</span><span class="p-e">CERTIFICATE OF COMPLETION</span><span class="p-n">' + esc(c.name || '수강생') + '</span><i class="p-l"></i><span class="p-c">' + esc(c.title) + '</span><span class="p-b">' + esc(b) + '</span>' +
      '<span class="p-d">' + d[0] + '년 ' + (+d[1]) + '월 ' + (+d[2]) + '일</span><span class="p-o">발급기관: ' + esc(k.org || '시니어퓨처') + '</span>' + (c.no ? '<span class="p-no">수료증 번호: ' + esc(c.no) + '</span>' : '') + img(k.seal, 'lms-paper__seal', '직인') + '</span></span>';
  }
  function fit() { // 종이를 칸 폭에 맞춰 줄여요
    var l = app.querySelectorAll('.lms-fit'), i, k;
    for (i = 0; i < l.length; i++) { k = l[i].clientWidth / 595; if (k) { l[i].style.height = Math.round(842 * k) + 'px'; l[i].firstChild.style.transform = 'scale(' + k + ')'; } }
  }
  function showCert(b, c) {
    if ($('.lms-certview')) return; // 창은 하나만
    var d = document.createElement('div');
    d.className = 'lms-certview';
    d.innerHTML = '<div class="lms-certview__paper" role="dialog" aria-modal="true" aria-label="수료증">' + paper(c) +
      '<div class="lms-certview__btns"><button type="button" class="lms-btn lms-btn--main" data-act="print">PDF 저장·인쇄</button><button type="button" class="lms-btn" data-act="certpng">이미지 저장</button><button type="button" class="lms-btn" data-act="certclose">닫기</button></div></div>';
    app.appendChild(d);
    certFrom = b;
    fit();
    htmlClass('lms-cert-on', true); // 뒤 화면 스크롤 잠금 + 인쇄할 때 수료증만 나오게
    $('[data-act=certclose]', d).focus();
  }
  // 수료증 종이를 2배 크기 캔버스에 그대로 옮겨 그려요(글자마다 자리·크기·색을 화면에서 읽어요). 로고·직인을 아직 못 읽었으면 null
  function certCanvas(p) {
    var cv = document.createElement('canvas'), x = cv.getContext('2d'), look = getComputedStyle(p), col = look.getPropertyValue('--cc'), l = p.children, i, j, k, s, e, rows, y, w, max, lines;
    for (i = 0; i < l.length; i++) if (l[i].tagName === 'IMG' && !l[i].naturalWidth) return null;
    cv.width = 1190; cv.height = 1684; x.scale(2, 2);
    x.fillStyle = '#fff'; x.fillRect(0, 0, 595, 842);
    x.strokeStyle = x.fillStyle = col;
    if (p.className.indexOf('--B') > 0) x.fillRect(0, 0, 595, 16);
    else if (p.className.indexOf('--A') > 0) { x.lineWidth = 3; x.stroke(new Path2D(scoop(21.5))); x.lineWidth = 1; x.stroke(new Path2D(scoop(28.5))); }
    else { x.lineWidth = 1.5; x.strokeRect(20, 20, 555, 802); x.lineWidth = 1; x.strokeRect(28, 28, 539, 786); }
    x.textAlign = 'center'; x.textBaseline = 'middle';
    for (i = 0; i < l.length; i++) {
      e = l[i]; s = getComputedStyle(e);
      if (e.tagName === 'svg') continue; // 테두리는 위에서 그렸어요
      if (e.tagName === 'IMG') { x.drawImage(e, e.offsetLeft, e.offsetTop, e.offsetWidth, e.offsetHeight); continue; }
      if (e.tagName === 'I') { x.fillStyle = s.backgroundColor; x.fillRect(e.offsetLeft, e.offsetTop, e.offsetWidth, e.offsetHeight); continue; }
      x.font = s.fontWeight + ' ' + s.fontSize + ' ' + s.fontFamily; x.fillStyle = s.color;
      max = 595 - 96; lines = e.textContent.split('\n'); rows = [];
      for (j = 0; j < lines.length; j++) { w = ''; for (k = 0; k < lines[j].length; k++) { if (x.measureText(w + lines[j].charAt(k)).width > max) { rows.push(w); w = ''; } w += lines[j].charAt(k); } rows.push(w); }
      y = e.offsetHeight / rows.length;
      for (j = 0; j < rows.length; j++) x.fillText(rows[j], 297.5, e.offsetTop + y * (j + 0.5));
    }
    return cv;
  }
  // shortcut: 카카오톡 안 브라우저는 파일 저장을 막을 수 있어요(그때는 인쇄 버튼)
  function down(href, name) { var a = document.createElement('a'); a.download = name; a.href = href; document.body.appendChild(a); a.click(); document.body.removeChild(a); }
  function certPng() {
    var cv = certCanvas($('.lms-certview .lms-paper'));
    cv ? down(cv.toDataURL('image/png'), '시니어퓨처-수료증.png') : notice(false, '로고와 직인을 불러오는 중입니다', '잠시 뒤 다시 시도해 주세요.');
  }
  // 수료증 PDF 바로 받기: 보이지 않는 종이를 그림으로 만들어 1쪽 PDF 에 담아요(창 없음). 그림이라 글자를 복사할 수는 없어요. 안 되면 수료증 창(인쇄·이미지 저장)을 열어요
  function certPdf(t, c) {
    var d = document.createElement('div'), n = 0;
    d.className = 'lms-certtmp'; d.setAttribute('aria-hidden', 'true'); d.innerHTML = paper(c);
    app.appendChild(d);
    (function go() {
      var cv, url;
      try { cv = certCanvas($('.lms-paper', d)); if (cv) url = URL.createObjectURL(pdf(atob(cv.toDataURL('image/jpeg', 0.92).split(',')[1]), cv.width, cv.height)); } catch (e) { n = 99; }
      if (!url && n++ < 30) return setTimeout(go, 100);
      app.removeChild(d);
      if (!url) return showCert(t, c);
      down(url, 'certificate-' + String(c.no || c.courseId).replace(/[^\w-]/g, '') + '.pdf');
      setTimeout(function () { URL.revokeObjectURL(url); }, 6e4);
    })();
  }
  function pdf(jpg, w, h) { // 그림 한 장이 쪽(446.88×631.92pt, 런런 파일과 같은 크기)에 가득 찬 PDF
    var img = 'q 446.88 0 0 631.92 0 0 cm /I Do Q', s = '%PDF-1.4\n', at = [], i, x, b, o = ['<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[3 0 R]/Count 1>>', '<</Type/Page/Parent 2 0 R/MediaBox[0 0 446.88 631.92]/Resources<</XObject<</I 4 0 R>>>>/Contents 5 0 R>>',
      '<</Type/XObject/Subtype/Image/Width ' + w + '/Height ' + h + '/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ' + jpg.length + '>>stream\n' + jpg + '\nendstream', '<</Length ' + img.length + '>>stream\n' + img + '\nendstream'];
    for (i = 0; i < 5; i++) { at.push(s.length); s += (i + 1) + ' 0 obj\n' + o[i] + '\nendobj\n'; }
    x = s.length; s += 'xref\n0 6\n0000000000 65535 f \n';
    for (i = 0; i < 5; i++) s += ('0000000000' + at[i]).slice(-10) + ' 00000 n \n';
    s += 'trailer<</Size 6/Root 1 0 R>>\nstartxref\n' + x + '\n%%EOF';
    for (b = new Uint8Array(s.length), i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
    return new Blob([b], { type: 'application/pdf' });
  }
  function closeCert(quiet) {
    var d = $('.lms-certview');
    if (d) app.removeChild(d);
    htmlClass('lms-cert-on', false);
    if (d && !quiet && certFrom && document.body.contains(certFrom)) certFrom.focus();
    certFrom = null;
  }

  // ── 주소 → 화면 ──
  var here = '', back = ''; // 지금 주소 · 바로 앞 화면 주소(볼 수 없는 과제를 열었을 때 돌아갈 곳)
  function route() {
    seq++;
    stopPlayer();
    closeWin(true); closeCert(true);
    htmlClass('lms-noscroll', false);
    turn = null;
    if (location.hash !== here) { back = here; here = location.hash; }
    var h = location.hash.replace(/^#\/?/, '').split('/');
    if (!h[0]) { // 로그인하고 돌아왔으면 보려던 화면으로, 아니면 내 학습(손님은 강좌목록)
      var to = ''; try { to = (memberCode() && sessionStorage.getItem(BACK)) || ''; } catch (e) {}
      location.replace(/^#\/\w/.test(to) ? to : memberCode() ? '#/my' : '#/courses'); return;
    }
    if (memberCode()) try { sessionStorage.removeItem(BACK); } catch (e) {}
    nav(h[0] === 'learn' || h[0] === 'quiz' ? 'my' : h[0]);
    if (h[0] === 'my') pageMy();
    else if (h[0] === 'courses') h[1] ? pageLesson(h[1], h[2], false) : pageCourses();
    else if (h[0] === 'learn' && h[1]) pageLesson(h[1], h[2], true);
    else if (h[0] === 'qna') pageQna();
    else if (h[0] === 'assignments') h[1] ? pageTask(h[1]) : pageAssignments();
    else if (h[0] === 'quiz' && h[1]) pageQuiz(h[1]);
    else if (h[0] === 'certificates') pageCerts();
    else if (h[0] === 'teach') pageTeach();
    else location.replace('#/courses');
  }

  // 색 섞기: base(0 = 검정, 255 = 흰색) 쪽으로 k 만큼 남기고 섞어요 · lum: 밝기(명암비 계산용)
  function mix(hex, k, base) {
    var n = parseInt(hex.slice(1), 16), c = [n >> 16 & 255, n >> 8 & 255, n & 255], s = '#', i, v;
    for (i = 0; i < 3; i++) { v = Math.round(base + (c[i] - base) * k).toString(16); s += v.length < 2 ? '0' + v : v; }
    return s;
  }
  function lum(hex) {
    var n = parseInt(hex.slice(1), 16), c = [n >> 16 & 255, n >> 8 & 255, n & 255], i, v;
    for (i = 0; i < 3; i++) { v = c[i] / 255; c[i] = v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  }
  // 환경설정의 테마: 대표 색 · 콘텐츠 최대 너비 · 커스텀 CSS. 받은 테마는 브라우저에 두었다가 다음에 열 때 먼저 입혀요(깜빡임 방지)
  function theme() {
    var open = function (st, d) { st === 200 ? paint(st, d) : xhr('GET', '/student/config', null, null, paint); }; // 로그인 전(또는 로그인 실패)에는 색·너비만 받아요
    memberCode() ? api('GET', '/student/config', null, open) : open(0);
    function paint(st, d) {
      if (st !== 200) return;
      if (d.teach) { teach = true; desk = !!d.teacherAdmin; nav(navCur); }
      dress(d.theme || {});
      try { localStorage.setItem('sf_lms_theme', JSON.stringify(d.theme || {})); } catch (e) {}
    }
  }
  function dress(th) {
    var col = th.color || '', k = 1, old = ['--o', '--on', '--ot', '--tint', '--ob', 'background', 'border-image', 'max-width'], s = document.getElementById('sf-lms-theme');
    while (old.length) app.style.removeProperty(old.pop()); // 저장해 둔 옛 테마를 먼저 벗겨요
    if (/^#[0-9a-fA-F]{6}$/.test(col)) {
      app.style.setProperty('--o', col);
      app.style.setProperty('--on', lum(col) > 0.45 ? '#212124' : '#fff'); // 밝은 대표 색 위의 단추 글자는 검정
      if (col.toLowerCase() !== '#ff6f0f') { // 기본 주황은 글자용 진한 주황(#c94400)을 그대로 둬요. 다른 색은 흰 바탕 명암비 5 이상이 되게 어둡게
        while (k > 0.1 && 1.05 / (lum(mix(col, k, 0)) + 0.05) < 5) k -= 0.05;
        app.style.setProperty('--ot', mix(col, k, 0));
        app.style.setProperty('--tint', mix(col, 0.08, 255));
        app.style.setProperty('--ob', mix(mix(col, k, 0), 0.7, 255));
      }
    }
    if (/^#[0-9a-fA-F]{6}$/.test(th.bg || '')) { app.style.background = th.bg; app.style.borderImage = 'linear-gradient(' + th.bg + ',' + th.bg + ') fill 0 / 0 / 0 100vw'; } // 강의실 양옆 끝까지 칠해요(옆으로 넘침은 생기지 않아요)
    if (th.width) app.style.maxWidth = th.width === 'full' ? 'none' : th.width + 'px';
    if (!s && th.css) { s = document.createElement('style'); s.id = 'sf-lms-theme'; document.head.appendChild(s); }
    if (s) s.textContent = th.css || '';
  }
  // 상품 화면: 이 상품의 강좌를 수강 중이면 구매 버튼 줄 대신 [수강하기] (런런 '상품 페이지 수강하기 버튼'과 같은 동작)
  // before(수강 전 버튼 글자)를 환경설정에 정해 두었으면 구매 버튼의 글자만 바꿔요. 아임웹이 버튼을 다시 그려도 다시 맞춰요
  function productButton() {
    var no = +CFG.product, sel = CFG.buy || '.buy_btns', watch = function (put) {
      put();
      if (window.MutationObserver) new MutationObserver(put).observe(document.body, { childList: true, subtree: true });
      else { setTimeout(put, 1500); setTimeout(put, 4000); }
    };
    var show = function () { htmlClass('lms-buy-wait', false); };
    setTimeout(show, 2500); // 답이 늦어도 구매를 막지 않아요
    htmlClass('lms-buy-wait', true);
    var done = function (st, d) {
      show();
      if (st !== 200) return;
      if (d.courseId && (d.button || d.pending || d.startsAt || d.paidHold)) return watch(function () { // 승인 대기·개강 전·기수 배정 중에도 구매 버튼 대신 안내를 보여요(두 번 결제하지 않게)
        var box = document.querySelectorAll(sel);
        for (var i = 0; i < box.length; i++) {
          if (box[i].querySelector('.lms-go')) continue;
          var a = document.createElement('a');
          a.className = 'lms-go'; a.href = '/learn-run#/courses/' + d.courseId; a.textContent = d.button ? d.text || '수강하기' : d.startsAt ? opens(d) : d.paidHold || '승인을 기다리고 있어요';
          box[i].classList.add('lms-enrolled'); box[i].appendChild(a);
        }
      });
      if (d.before) watch(function () {
        var l = document.querySelectorAll('.buy_btns ._btn_buy:not(.im-regularly),.buy_btns.mobile .buy:not(.im-regularly)');
        for (var i = 0; i < l.length; i++) if (l[i].textContent !== d.before && !/마감|품절/.test(l[i].textContent)) l[i].textContent = d.before;
      });
    };
    if (memberCode()) api('GET', '/student/product/' + no, null, done); else xhr('GET', '/student/config?product=' + no, null, null, done);
  }
  // 주소 뒤 ?course=강좌ID 또는 상품 번호 · ?page=courses|my-learning|qa|assignments|certificates → 우리 화면 주소로(런런 주소와 같은 뜻)
  function deepLink() {
    var m = /[?&](course|page)=([\w-]+)/.exec(location.search), P = { courses: 'courses', 'my-learning': 'my', qa: 'qna', assignments: 'assignments', certificates: 'certificates' }, go = function (to) { try { history.replaceState(null, '', location.pathname + to); } catch (e) { location.hash = to; } };
    if (!m || location.hash.length > 2) return route();
    if (m[1] === 'page') { if (P[m[2]]) go('#/' + P[m[2]]); return route(); }
    if (m[2].length > 30) { go('#/courses/' + m[2]); return route(); }
    loading();
    api('GET', '/student/product/' + (+m[2] || 0), null, function (st, d) { go(st === 200 && d.courseId ? '#/courses/' + d.courseId : '#/courses'); route(); });
  }
  // ── 웨비나 신청 카드 ── 아무 화면에나 놓는 카드라 사이트 꾸밈과 섞이지 않게 그림자 DOM 안에 그려요(배치·크기·문구는 런런 카드 그대로, 색만 우리 것)
  // shortcut: 그림자 DOM 이 없는 옛 브라우저(크롬 52·사파리 9 이하)에서는 카드가 나오지 않아요 — 그런 손님이 있으면 sf-lms.css 로 옮겨요
  var WEB_CSS = ':host{all:initial;display:block;font-family:"Pretendard Variable",Pretendard,-apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo","Malgun Gothic",sans-serif;color:#17171c;line-height:1.5}*{box-sizing:border-box}[hidden]{display:none!important}' +
    '.card,form{display:flex;flex-direction:column;gap:14px}.card{max-width:480px;margin:0 auto;padding:24px 20px;border:1px solid #e3e5ea;border-radius:16px;background:#fff;word-break:keep-all;overflow-wrap:anywhere}' +
    'h3{margin:0;font-size:20px;line-height:1.35;font-weight:700}h3:focus{outline:none}.meta{margin:0;font-size:14px;color:#5c5f6b}label.f{display:flex;flex-direction:column;gap:6px;font-size:14px;font-weight:600}' +
    '.f input{width:100%;height:46px;padding:0 14px;border:1px solid #d5d8df;border-radius:10px;font:inherit;font-size:16px;font-weight:400;color:inherit;background:#fff}input:focus{outline:2px solid #e14d00;outline-offset:1px}button:focus-visible,a:focus-visible{outline:2px solid #e14d00;outline-offset:2px}' +
    '.agree{display:flex;flex-direction:column;gap:10px;padding:12px 14px;border-radius:10px;background:#f5f6f8}.row{display:flex;align-items:flex-start;gap:8px;font-size:14px}.row input{width:18px;height:18px;margin:2px 0 0;flex:none;accent-color:#ff6f0f}.txt{flex:1;min-width:0}.txt label{display:block}.sum{display:block;font-size:12px;color:#5c5f6b}' +
    '.more{position:relative;border:0;background:none;padding:0;font:inherit;font-size:13px;color:#c94400;text-decoration:underline;cursor:pointer;flex:none}.more:before{content:"";position:absolute;inset:-12px}' + // 누르는 자리는 44
    '.detail{margin:6px 0 0 26px;max-height:240px;overflow-y:auto;padding:10px 12px;border-radius:8px;background:#fff;font-size:12px;line-height:1.6;color:#3d404a;white-space:pre-wrap}' +
    '.btn{display:flex;align-items:center;justify-content:center;min-height:50px;padding:0 16px;border:0;border-radius:12px;background:#ff6f0f;color:#fff;font:inherit;font-size:16px;font-weight:700;text-align:center;text-decoration:none;cursor:pointer}.btn:disabled{opacity:.5;cursor:not-allowed}.btn.sub{min-height:44px;border:1px solid #c94400;background:#fff;color:#c94400;font-size:15px}' +
    '.err{margin:0;font-size:13px;color:#c43a3a}.done{text-align:center}.big{font-size:40px;line-height:1}.line{display:flex;flex-direction:column;gap:10px;padding-top:14px;border-top:1px solid #e3e5ea;font-size:14px;color:#3d404a}.closed{margin:0;text-align:center;color:#5c5f6b}';
  function webinarCard(el) {
    var id = el.getAttribute('data-webinar'), root, card, w, need = /^\[(필수|선택)\]\s*/;
    if (el.shadowRoot || !el.attachShadow || !/^[\w-]{36}$/.test(id)) return;
    root = el.attachShadow({ mode: 'open' });
    root.innerHTML = '<style>' + WEB_CSS + '</style><div class="card"><p class="meta">웨비나 정보를 불러오는 중…</p></div>';
    card = $('.card', root);
    var when = function () { var d = kst(w.startsAt); return (d.getUTCMonth() + 1) + '월 ' + d.getUTCDate() + '일(' + '일월화수목금토'.charAt(d.getUTCDay()) + ') ' + p2(d.getUTCHours()) + ':' + p2(d.getUTCMinutes()); };
    var agreeRow = function (x) {
      return '<div><div class="row"><input type="checkbox" id="w-' + esc(x.key) + '"><span class="txt"><label for="w-' + esc(x.key) + '">' + (x.required ? '[필수] ' : '[선택] ') + esc(x.label.replace(need, '')) + '</label>' + (x.summary ? '<span class="sum">' + esc(x.summary) + '</span>' : '') + '</span>' +
        '<button type="button" class="more" aria-expanded="false" aria-describedby="w-' + esc(x.key) + '-d">보기</button></div><div class="detail" id="w-' + esc(x.key) + '-d" tabindex="0" hidden>' + esc(x.detail) + '</div></div>';
    };
    var done = function () {
      var a = document.createElement('a'), join = el.getAttribute('data-join-url'); a.href = join || '';
      card.className = 'card done';
      card.innerHTML = '<div class="big" aria-hidden="true">✓</div><h3 tabindex="-1">무료강의 신청이 완료되었습니다</h3><p class="meta">강의 일시 ' + when() + '</p>' +
        (join && /^https?:$/.test(a.protocol) && !memberCode() ? '<div class="line">다시보기와 강의자료는 회원 페이지에서 받으실 수 있습니다.<a class="btn sub" href="' + esc(a.href) + '">1분이면 됩니다 · 회원 되기</a></div>' : '');
      $('h3', card).focus();
    };
    var load = function (was) { // was: 신청하는 사이 동의문·마감이 바뀌어(409) 다시 그릴 때, 적어 둔 이름·번호
      xhr('GET', '/public/webinars/' + id, null, null, function (st, d) {
        if (st !== 200) { card.innerHTML = '<p class="closed">' + (st === 404 ? '종료되었거나 없는 웨비나입니다.' : '웨비나 정보를 불러오지 못했습니다. 잠시 뒤 새로고침해 주세요.') + '</p>'; return; }
        w = d;
        card.innerHTML = '<h3>' + esc(w.title) + '</h3><p class="meta">' + when() + ' · 강사 ' + esc(w.instructor) + ' · ' + esc(w.place || '온라인 라이브') + '</p>' +
          (!w.ready || !w.consent ? '<p class="closed" role="status">신청 준비 중입니다. 잠시 뒤 다시 확인해 주세요.</p>' : !w.isOpen ? '<p class="closed" role="status">신청이 마감되었습니다.</p>' :
            '<form novalidate><label class="f">이름 *<input type="text" name="name" autocomplete="name" maxlength="50" placeholder="이름" aria-required="true"></label><label class="f">휴대전화 번호 *<input type="tel" name="phone" autocomplete="tel" inputmode="numeric" maxlength="13" placeholder="010-0000-0000" aria-required="true"></label>' +
            '<div class="agree">' + w.consent.items.map(agreeRow).join('') + '</div><p class="err" role="alert"></p><button type="submit" class="btn">신청하기</button></form>');
        if ($('form', card)) form($('form', card), was);
      });
    };
    var form = function (f, was) {
      var name = $('[name=name]', f), phone = $('[name=phone]', f), err = $('.err', f), go = $('.btn', f), items = w.consent.items;
      var stop = function (t, at) { err.textContent = t; if (at) at.focus(); };
      if (was) { name.value = was.name; phone.value = was.phone; stop('동의 내용이 바뀌었습니다. 다시 확인해 주세요.'); }
      phone.oninput = function () { var n = phone.value.replace(/\D/g, '').slice(0, 11), k = n.length > 7 ? n.length - 4 : 7; phone.value = n.slice(0, 3) + (n.length > 3 ? '-' + n.slice(3, k) : '') + (n.length > 7 ? '-' + n.slice(k) : ''); };
      f.onclick = function (e) {
        var b = e.target, box;
        if (b.className !== 'more') return;
        box = b.parentNode.nextSibling; box.hidden = !box.hidden;
        b.setAttribute('aria-expanded', !box.hidden); b.textContent = box.hidden ? '보기' : '접기';
      };
      f.onsubmit = function (e) {
        var agree = {}, i, box, body;
        e.preventDefault(); err.textContent = '';
        if (go.disabled) return;
        if (name.value.trim().length < 2) return stop('이름을 두 글자 이상 입력해 주세요.', name);
        if (!/^01[016789]\d{7,8}$/.test(phone.value.replace(/\D/g, ''))) return stop('휴대전화 번호를 확인해 주세요.', phone);
        for (i = 0; i < items.length; i++) {
          box = root.getElementById('w-' + items[i].key); agree[items[i].key] = box.checked;
          if (items[i].required && !box.checked) return stop('필수 항목 「' + items[i].label.replace(need, '') + '」에 동의해 주세요.', box);
        }
        body = { name: name.value.trim(), phone: phone.value, agree: agree, consentVersion: w.consent.version };
        go.disabled = true; go.textContent = '신청하는 중…';
        xhr('POST', '/public/webinars/' + id + '/apply', body, null, function (st, d) {
          if (st === 200 && d.ok) return done();
          if (st === 409) return load(body);
          stop(d.error || '신청하지 못했습니다. 잠시 뒤 다시 시도해 주세요.');
          go.disabled = false; go.textContent = '신청하기';
        });
      };
    };
    load();
  }
  function webinars() {
    var put = function () { var l = document.querySelectorAll('.learnrun-webinar[data-webinar]'); for (var i = 0; i < l.length; i++) webinarCard(l[i]); };
    put();
    if (window.MutationObserver) new MutationObserver(put).observe(document.documentElement, { childList: true, subtree: true }); // 늦게 생긴 자리에도 그려요
  }
  function start() {
    webinars();
    if (CFG.product) return productButton();
    app = document.getElementById('sf-lms-app');
    var old = document.getElementById('learnrun-app');
    if (!app) { // 런런 자리(#learnrun-app) 앞에 우리 강의실을 놓고 런런 칸은 숨겨요
      if (!old && !CFG.mount) return;
      app = document.createElement('div'); app.id = 'sf-lms-app';
      old ? old.parentNode.insertBefore(app, old) : document.querySelector(CFG.mount).appendChild(app);
    }
    // 런런 스크립트가 남아 있으면 #learnrun-app 이 없을 때 화면을 통째로 숨기고 자기 칸을 만들어요 → 빈 칸을 두고, 이미 숨겼으면 풀어요
    if (!old) { old = document.createElement('div'); old.id = 'learnrun-app'; app.parentNode.insertBefore(old, app); }
    old.style.display = 'none';
    for (var up = app.parentNode; up && up.style; up = up.parentNode) if (up.style.display === 'none') up.style.display = '';
    app.innerHTML = '<nav class="lms-gnb" aria-label="강의실 메뉴"></nav><div class="lms-view"></div>';
    view = $('.lms-view');
    try { dress(JSON.parse(localStorage.getItem('sf_lms_theme')) || {}); } catch (e) {}
    var bought = false; // '수강 신청하기'로 상품 화면을 새 창에 열었어요 → 돌아오면 다시 읽어요
    app.addEventListener('click', function (e) {
      var c = function (s) { return e.target.closest ? e.target.closest(s) : null; }, t = c('[data-act]'), mf = c('.lms-files a'), gl = c('.lms-gnb__link'), s0 = seq;
      if (!c('.lms-pick,.lms-more')) closePop();
      if (desk && c('.lms-gnb__teach')) gl.href = deskUrl(); // 그사이 다시 받은 토큰으로
      if (gl && gl.getAttribute('href') === location.hash) { e.preventDefault(); return route(); } // 지금 메뉴를 다시 누르면 새로 읽어요
      if (e.target === winEl || (winEl && winEl.classList.contains('is-pic'))) return closeWin(); // 창 바깥(사진은 아무 데나)을 누르면 닫혀요
      if (e.target.className === 'lms-certview') return closeCert();
      if (mf) { // 자료를 받은 기록 + 올린 파일이면 새 창 없이 이 창에서 원래 이름으로 저장해요. 바깥 주소는 새 창
        var isFile = mf.getAttribute('data-file');
        if (isFile) e.preventDefault();
        api('POST', '/student/courses/' + mf.getAttribute('data-c') + '/materials', { title: mf.getAttribute('data-t') }, function (st, d) {
          if (!isFile) return;
          if (st !== 200 || !d.url) return oopsWin('자료를 받지 못했습니다', d);
          var a = document.createElement('a'); a.href = d.url; a.download = d.name || '';
          document.body.appendChild(a); a.click(); document.body.removeChild(a);
        });
        return;
      }
      if (t) act(t, t.getAttribute('data-act'), t.getAttribute('data-id'), s0, e);
    });
    // 단추·링크에 적힌 data-act 처리
    function act(t, a, id, s0, e) {
      var f, hid, n;
      if (a === 'pick' || a === 'menu') openPop(t);
      else if (a === 'pickv') pickValue(t);
      else if (a === 'winclose') closeWin();
      else if (a === 'wingo') { f = winGo; closeWin(); f(); }
      else if (a === 'answer' || a === 'cedit') editBox(t, a, id);
      else if (a === 'cancel') cancelEdit(t.closest('form'));
      else if (a === 'reply') replyBox(t);
      else if (a === 'panel' || a === 'fold') panel(t.getAttribute('data-panel'), a === 'fold');
      else if (a === 'go') { e.preventDefault(); goLesson(id); }
      else if (a === 'buy') bought = true;
      else if (a === 'page') { turn(+t.getAttribute('data-n')); window.scrollTo(0, Math.max(0, app.getBoundingClientRect().top + window.pageYOffset - 80)); $('.lms-list', view).focus({ preventScroll: true }); }
      else if (a === 'mytab') { mySel = mySel === t.getAttribute('data-v') ? '' : t.getAttribute('data-v'); drawMy(); }
      else if (a === 'more') { filter = 'sec:' + t.getAttribute('data-n'); drawCourses(); $('.lms-list', view).focus(); }
      else if (a === 'findreset') { filter = findQ = ''; $('.lms-find input', view).value = ''; f = view.querySelector('[data-pick=cat] [data-v=""]'); if (f) pickValue(f); $('.lms-list', view).focus(); }
      else if (a === 'intro') { n = t.getAttribute('aria-expanded') !== 'true'; t.setAttribute('aria-expanded', n); $('small', t).textContent = n ? '접기' : '펼치기'; $('.lms-intro__c', t.closest('section')).hidden = !n; }
      else if (a === 'qaopen') { n = t.getAttribute('aria-expanded') !== 'true'; t.setAttribute('aria-expanded', n); t.setAttribute('aria-label', t.getAttribute('aria-label').replace(/보기|접기/, n ? '접기' : '보기')); $('.lms-qa__a', t.closest('li')).hidden = !n; if (n) pics(); }
      else if (a === 'pic') { f = $('img', t); if (f) openWin('<img src="' + f.src + '" alt="첨부 사진"><button type="button" class="lms-iconbtn" data-act="winclose" aria-label="닫기">✕</button>', '첨부 사진 크게 보기', 'is-pic'); }
      else if (a === 'addlink') { // 숨겨 둔 링크 칸을 하나씩 보여요
        hid = t.parentNode.querySelectorAll('[data-f=link][hidden]');
        hid[0].hidden = false; hid[0].focus();
        if (hid.length < 2) t.parentNode.removeChild(t);
      }
      else if (a === 'fdel') { task.files.splice(+t.getAttribute('data-n'), 1); drawFiles(); if (f = $('.lms-fs input', view)) f.focus(); }
      else if (a === 'fclear') { task.clear = true; drawFiles(); if (f = $('.lms-fs input', view)) f.focus(); }
      else if (a === 'shotdel') { f = t.closest('form'); f.shots.splice(+t.getAttribute('data-n'), 1); shots(f); $('[data-act=photos]', f).focus(); }
      else if (a === 'cdel' || a === 'adel') {
        f = a === 'adel' ? '답변' : (posts[id] || {}).kind === 'qa' ? '질문' : (posts[id] || {}).kind ? '댓글' : '답변';
        closePop(true);
        ask(f + '을 삭제하시겠습니까?', '삭제한 ' + f + '은 되돌릴 수 없습니다.', '삭제', function () {
          api('POST', '/student/comments/' + id + (a === 'adel' ? '/answer' : '/delete'), a === 'adel' ? { remove: true } : {}, function (st, d) {
            if (st !== 200) return oopsWin(f + '을 삭제하지 못했습니다', d);
            if (s0 !== seq) return;
            loadComments(); notice(true, f + '을 삭제했습니다');
          });
        });
      }
      else if (a === 'notice') { cur.notice = cur.notice === id ? '' : id; drawNotices('[data-id="' + id + '"]'); }
      else if (a === 'noticeall') { cur.noticeAll = !cur.noticeAll; drawNotices('[data-act=noticeall]'); }
      else if (a === 'grade') gradeWin(t);
      else if (a === 'file') { // 낸 파일 열기. 창은 누른 순간에 먼저 열어야 막히지 않아요
        f = window.open('', '_blank');
        api('GET', t.getAttribute('data-path'), null, function (st, d) {
          if (st === 200 && d.url) { if (f) f.location = d.url; else location.href = d.url; }
          else { if (f) f.close(); oopsWin('파일을 열지 못했습니다', d); }
        });
      }
      else if (a === 'apply' || a === 'sync') { // 수강 신청 · 결제 다시 확인(이 회원의 주문·그룹을 서버가 바로 다시 맞춰요)
        t.disabled = true;
        if (a === 'apply') t.textContent = '신청 중...';
        api('POST', a === 'sync' ? '/student/sync' : '/student/courses/' + id + '/apply', {}, function (st, d) {
          if (st !== 200) { t.disabled = false; if (a === 'apply') t.textContent = '수강 신청하기'; return a === 'sync' ? oopsWin('확인하지 못했습니다', d) : notice(false, '수강 신청을 하지 못했습니다', d.error || '잠시 후 다시 시도해 주세요.\n계속되면 사이트 운영자에게 문의해 주세요.'); }
          if (s0 !== seq) return;
          route();
          if (a === 'sync') notice(true, '결제 내역을 다시 확인했습니다', d.paidHold || '강의가 아직 안 보이면 고객센터로 문의해 주세요.');
          if (a === 'apply') notice(true, '수강 신청이 접수되었습니다', '사이트 운영자가 승인하면 이 강좌를 바로 시청할 수 있어요.\n승인 전까지는 \'승인 대기 중\'으로 표시됩니다.');
        });
      }
      else if (a === 'issue') { // 수료증 발급
        t.disabled = true; f = t.innerHTML; t.textContent = '발급 중...';
        api('POST', '/student/certificates/' + id + '/issue', {}, function (st, d) {
          if (s0 !== seq) return;
          if (st !== 200) { t.disabled = false; t.innerHTML = f; return oopsWin('수료증을 발급하지 못했습니다', d); }
          if (navCur === 'certificates') pageCerts(); else certState();
          notice(true, '수료증이 발급되었습니다', '내 수료증에서 확인하고 내려받을 수 있어요.');
        });
      }
      else if (a === 'reload') route();
      else if (a === 'sheet') sheet();
      else if (a === 'cover' || a === 'from') { over(''); f = $('.lms-cover'); f.parentNode.removeChild(f); mount(state.from, true); } // 표지·이어서 보기: 보던 자리부터 바로 재생
      else if (a === 'fromfirst') { // 1강 표지에서 멈춰요(저절로 재생하지 않아요)
        if (lessonAt() > 0) goLesson(cur.c.lessons[0].id);
        else { state.from = 0; over(''); f = $('.lms-cover'); f.disabled = false; f.focus(); }
      }
      else if (a === 'replay' && player) { player.setCurrentTime(0); player.play(); }
      else if (a === 'resume' && player) player.play();
      else if (a === 'big' && player) { f = function () { t.hidden = true; }; try { player.requestFullscreen().then(wide, f); } catch (x) { f(); } } // 안 되는 기기에서는 단추를 숨겨요
      else if (a === 'cert') showCert(t, certs[+t.getAttribute('data-i')]);
      else if (a === 'certhave') { for (n = 0; n < certs.length; n++) if (certs[n].courseId === id) certPdf(t, certs[n]); }
      else if (a === 'certpdf') certPdf(t, certs[+t.getAttribute('data-i')]);
      else if (a === 'certclose') closeCert();
      else if (a === 'certpng') certPng();
      else if (a === 'print') window.print();
    }
    // 떠 있는 창(알림·수료증·휴대폰 커리큘럼 시트): Esc 로 닫고, Tab 은 창 안에서만 돌아요. 고르기 상자·⋯ 메뉴는 위아래 키로 움직여요
    document.addEventListener('keydown', function (e) {
      var k = e.key || e.keyCode, esc1 = k === 'Escape' || k === 'Esc' || k === 27, enter = k === 'Enter' || k === 13, cert = $('.lms-certview'), box = winEl || cert || ($('.lms-learn.is-sheet') ? $('.lms-side') : null), f, i, on = document.activeElement, li = on && on.closest ? on.closest('.lms-pick,.lms-more') : null;
      if (enter && e.target.tagName === 'INPUT' && e.target.closest && e.target.closest('.lms-taskform')) return e.preventDefault(); // 과제 칸에서 Enter 로 바로 제출되지 않게
      if (li && !box) {
        f = li.querySelectorAll('[role=option],.lms-menu button'); i = [].indexOf.call(f, on);
        if (esc1 && closePop(true)) return e.preventDefault();
        if (k === 'ArrowDown' || k === 'ArrowUp') { e.preventDefault(); if (i < 0) return openPop($('[aria-expanded]', li)); return f[(i + (k === 'ArrowDown' ? 1 : -1) + f.length) % f.length].focus(); }
        if (i >= 0 && on.tagName === 'LI' && (enter || k === ' ')) { e.preventDefault(); return pickValue(on); }
        if (k === 'Tab') closePop();
      }
      if (!box) return;
      if (esc1) return winEl ? closeWin() : cert ? closeCert() : sheet(false);
      if (k !== 'Tab' && k !== 9) return;
      f = [].filter.call(box.querySelectorAll('a[href],button,input,textarea'), function (x) { return !x.disabled && x.offsetParent; });
      if (!f.length) return;
      if (!box.contains(on) || (!e.shiftKey && on === f[f.length - 1])) { e.preventDefault(); f[0].focus(); }
      else if (e.shiftKey && on === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
    });
    app.addEventListener('input', function (e) { if (e.target.tagName === 'TEXTAREA') typed(e.target); });
    app.addEventListener('change', function (e) {
      var a = e.target.getAttribute('data-act'), i = e.target;
      if (a === 'photos') { addShots(i.closest('form'), i.files); i.value = ''; }
      if (a === 'taskfile') { taskFiles(i.files); i.value = ''; }
    });
    // 폰 사진(HEIC)·옛 브라우저는 파일 종류가 비어 와요 → 확장자로 채워요
    var MIME = { JPG: 'image/jpeg', JPEG: 'image/jpeg', PNG: 'image/png', WEBP: 'image/webp', GIF: 'image/gif', HEIC: 'image/heic', PDF: 'application/pdf', DOC: 'application/msword', DOCX: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', XLS: 'application/vnd.ms-excel', XLSX: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', PPT: 'application/vnd.ms-powerpoint', PPTX: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' };
    function mime(file) { return file.type || MIME[ext(file.name)] || ''; }
    function view1(file) { return /^image\/(jpeg|png|webp|gif)$/.test(mime(file)) && window.URL && URL.createObjectURL ? URL.createObjectURL(file) : ''; }
    // 댓글·질문 사진: 고른 것을 폼에 모아 두고(3장까지) 등록할 때 올려요
    function addShots(f, files) {
      f.shots = f.shots || [];
      for (var i = 0; i < files.length; i++) {
        if (f.shots.length >= 3) { toast('사진은 3장까지 첨부할 수 있습니다.'); break; }
        if (!/^image\//.test(mime(files[i]))) toast('사진 파일만 첨부할 수 있습니다.');
        else if (files[i].size > 10485760) toast('사진은 장당 10MB까지 첨부할 수 있습니다.');
        else f.shots.push({ file: files[i], view: view1(files[i]) });
      }
      shots(f);
    }
    function shots(f) {
      var h = '', l = f.shots || [];
      for (var i = 0; i < l.length; i++) h += '<div class="lms-shot">' + (l[i].view ? '<img src="' + l[i].view + '" alt="' + esc(l[i].file.name) + '">' : '<span>' + esc(l[i].file.name) + '</span>') + '<button type="button" data-act="shotdel" data-n="' + i + '" aria-label="' + esc(l[i].file.name) + ' 지우기">✕</button></div>';
      $('.lms-shots', f).innerHTML = h;
      $('.lms-photo__n', f).textContent = '사진 ' + l.length + '/3장 · 장당 최대 10MB';
    }
    // 과제 파일: 고르는 즉시 올려요
    function taskFiles(files) {
      var T = task, max = T.a.photos == null ? 1 : T.a.photos, photo = $('.lms-fs', view).className.indexOf('is-photo') > 0, l = [], i, m, big;
      for (i = 0; i < files.length; i++) {
        m = mime(files[i]); big = /^image\//.test(m) ? 10 : 50;
        if (!m || (photo && big > 10)) return notice(false, '올릴 수 없는 파일입니다', FILE_NOTE[photo ? 'photo' : 'file']);
        if (files[i].size > big * 1048576) return notice(false, '파일이 너무 큽니다', FILE_NOTE[photo ? 'photo' : 'file']);
        l.push(files[i]);
      }
      if (T.files.length + l.length > max) return notice(false, (photo ? '사진은 ' + max + '장' : '파일은 ' + max + '개') + '까지 올릴 수 있습니다');
      T.busy++; drawFiles();
      upload('/student/assignments/' + T.a.id + '/upload', l, function (paths) {
        for (var j = 0; j < l.length; j++) T.files.push({ file: paths[j], name: l[j].name, size: l[j].size, view: photo ? view1(l[j]) : '' });
        T.busy--; if (T === task) drawFiles();
      }, function (msg) { T.busy--; if (T === task) { drawFiles(); oopsWin('파일을 올리지 못했습니다', { error: msg }); } });
    }
    // 파일은 서버가 내준 올리기 주소로 저장소에 바로 보내고(여러 개면 하나씩 차례로), 다 올라가면 ok(파일 이름들)을 불러요
    function upload(path, files, ok, oops) {
      var paths = [], up = function (k) {
        if (k >= files.length) return ok(paths);
        var file = files[k];
        api('POST', path, { name: file.name, type: mime(file), size: file.size }, function (st, d) {
          if (st !== 200) return oops(d.error);
          var x = new XMLHttpRequest();
          x.open('PUT', d.url, true);
          x.setRequestHeader('content-type', mime(file));
          x.onreadystatechange = function () { if (x.readyState !== 4) return; if (x.status >= 200 && x.status < 300) { paths.push(d.file); up(k + 1); } else oops('파일을 올리지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.'); };
          x.send(file);
        });
      };
      up(0);
    }
    function trim(s) { return s.replace(/^\s+|\s+$/g, ''); }
    // 과제 내기: 빈 칸 검사 → 되묻기 → 보내기 → 결과 창
    function sendTask(f) {
      var a = task.a, s = a.submission, survey = a.kind === 'survey', tq = f.querySelectorAll('.lms-tq'), le = f.querySelectorAll('[data-f=link]:not([hidden])'), note = $('[data-f=body]', f), go = $('.lms-tp__go', f), links = [], answers = [], i, el, v, s0 = seq, had = !task.clear && s && s.files ? s.files.length : 0;
      var stop = function (t, p, at) { notice(false, t, p); if (at) winFrom = at; };
      for (i = 0; i < tq.length; i++) {
        el = tq[i].getAttribute('data-type') === 'choice' ? $('input:checked', tq[i]) : $('textarea', tq[i]);
        if (!el || !/\S/.test(el.value)) return stop('Q' + (i + 1) + ' 답변을 입력해 주세요', '', $('input,textarea', tq[i]));
        answers.push(el.value);
      }
      if (task.busy) return stop('파일을 올리는 중입니다', '다 올라간 뒤 다시 눌러 주세요.');
      for (i = 0; i < le.length; i++) {
        v = trim(le[i].value); if (!v) continue;
        if (!/^https?:\/\//i.test(v)) v = 'https://' + v;
        if (!/^https?:\/\/[^\s/.]+\.[^\s]+$/i.test(v)) return stop('링크 주소를 확인해 주세요', trim(le[i].value), le[i]);
        links.push(v);
      }
      if (!tq.length && !links.length && !task.files.length && !had) return stop(a.kind === 'photo' ? '작업물 사진을 먼저 첨부해 주세요' : '링크나 파일을 하나 이상 넣어 주세요', a.kind === 'photo' ? '사진을 올린 뒤 제출할 수 있어요.' : '', $('[data-f=link],.lms-fs input', f));
      v = survey || tq.length || a.kind === 'photo'; // 문제형은 채점 전에 고칠 수 있는지 서버가 정해요(객관식만 있는 과제는 고칠 수 있어요)
      ask(v ? '답안을 제출하시겠습니까?' : '과제를 제출하시겠습니까?', v ? '제출 후에는 답안을 수정할 수 없습니다.' : '채점 전까지는 다시 수정할 수 있습니다.', '제출하기', function () {
        go.disabled = true;
        api('POST', '/student/assignments/' + a.id, { body: note ? note.value : s ? s.body : '', links: links, files: task.files.map(function (x) { return { file: x.file, name: x.name, size: x.size }; }), fileClear: task.clear, answers: answers }, function (st, d) {
          if (s0 !== seq) return;
          if (st !== 200) { go.disabled = false; return oopsWin('과제를 제출하지 못했습니다', d); }
          pageTask(a.id, true);
          if (survey) notice(true, '응답을 제출했습니다', '참여해 주셔서 고마워요.');
          else notice(true, s ? '과제를 수정했습니다' : '과제를 제출했습니다', '운영자가 확인하면 결과를 내 과제에서 볼 수 있어요.');
        });
      });
    }
    app.addEventListener('submit', function (e) {
      var f = e.target, s0 = seq;
      e.preventDefault();
      if (f.classList.contains('lms-find')) { findQ = trim($('input', f).value); return drawCourses(); }
      if (f.classList.contains('lms-taskform')) return sendTask(f);
      if (f.classList.contains('lms-grade')) {
        var gi = $('input', f), gb = { feedback: $('textarea', f).value }, gs = $('[type=submit]', f);
        if (gi) gb.score = gi.value; else gb.status = f.getAttribute('data-s');
        gs.disabled = true;
        return api('POST', '/student/teach/submissions/' + f.getAttribute('data-id'), gb, function (st, d) { if (st !== 200) return oopsWin('저장하지 못했습니다', d); if (s0 === seq) { closeWin(); pageTeach(true); } });
      }
      if (f.classList.contains('lms-quiz')) {
        var qs = f.querySelectorAll('.lms-q'), ans = [], msg = $('.lms-quiz__msg', f), qb = $('button[type=submit]', f), cid = f.getAttribute('data-id'), k, r, bad;
        for (k = 0; k < qs.length; k++) { r = qs[k].querySelector('input:checked'); if (!r) { msg.textContent = (k + 1) + '번 문제의 답을 골라 주세요.'; return; } ans.push(+r.value); }
        for (k = 0; k < qs.length; k++) { qs[k].classList.remove('is-wrong'); qs[k].removeAttribute('aria-invalid'); bad = qs[k].querySelector('.lms-q__bad'); if (bad) bad.parentNode.removeChild(bad); }
        qb.disabled = true; // 두 번 눌러도 한 번만 내요
        return api('POST', '/student/courses/' + cid + '/quiz', { answers: ans }, function (st, d) {
          if (s0 !== seq) return;
          qb.disabled = false;
          if (st !== 200) { msg.textContent = d.error || '채점하지 못했어요. 잠시 뒤 다시 시도해 주세요.'; return; }
          for (k = 0; k < d.wrong.length; k++) if (qs[d.wrong[k]]) { // 틀린 문제는 색 + 글로 알려요
            qs[d.wrong[k]].classList.add('is-wrong'); qs[d.wrong[k]].setAttribute('aria-invalid', 'true');
            bad = document.createElement('span'); bad.className = 'lms-q__bad'; bad.textContent = ' — 틀렸어요'; qs[d.wrong[k]].querySelector('legend').appendChild(bad);
          }
          if (!d.passed) { msg.textContent = d.score + '점이에요. ' + d.passScore + '점 이상이면 통과예요. \'틀렸어요\' 표시가 있는 문제를 다시 풀어 보세요.'; return; }
          // 통과: 수료까지 남은 것(과제)이 있으면 수료증 대신 그것을 알려요
          get('/student/courses/' + cid, function (s2, c) {
            var fin = s2 === 200 ? c.finish : null, left = fin && !fin.done;
            set('<div class="lms-empty"><h1 class="lms-empty__t">' + (d.score >= d.passScore ? d.score + '점 — 통과했어요' : '이번 점수는 ' + d.score + '점이에요. 이미 통과한 시험이라 통과는 그대로예요') + '</h1>' +
              (left ? '<p>남은 과제를 내면 수료증이 나와요.</p><p><a class="lms-btn lms-btn--main" href="#/assignments">내 과제 보기</a>' : '<p><a class="lms-btn lms-btn--main" href="#/certificates">내 수료증 보기</a>') +
              ' <a class="lms-btn" href="#/courses/' + cid + '">강좌로 돌아가기</a></p></div>');
          });
        });
      }
      if (!f.classList.contains('lms-composer')) return;
      var ta = $('textarea', f), kind = f.getAttribute('data-kind'), text = trim(ta.value), les = cur.id, btn = $('[type=submit]', f), edit = f.getAttribute('data-edit'), eid = f.getAttribute('data-id'), parent = f.getAttribute('data-parent');
      var name = edit === 'answer' ? '답변' : edit ? (posts[eid] || {}).kind === 'qa' ? '질문' : '댓글' : parent ? '답변' : kind === 'qa' ? '질문' : '댓글';
      if (!text || btn.disabled) return;
      btn.disabled = true;
      var no = function (m) { btn.disabled = false; oopsWin(name + (edit ? '을 저장하지 못했습니다' : '을 등록하지 못했습니다'), { error: m }); };
      if (edit) return api(edit === 'answer' ? 'POST' : 'PATCH', '/student/comments/' + eid + (edit === 'answer' ? '/answer' : ''), edit === 'answer' ? { answer: text } : { body: text }, function (st, d) {
        if (st !== 200) return no(d.error);
        if (s0 !== seq) return;
        loadComments();
        notice(true, name === '질문' ? '질문을 고쳤습니다' : edit === 'answer' ? '답변을 저장했습니다' : '댓글을 수정했습니다');
      });
      upload('/student/lessons/' + les + '/comments/image', (f.shots || []).map(function (x) { return x.file; }), function (paths) {
        api('POST', '/student/lessons/' + les + '/comments', { body: text, kind: kind, images: paths, parent: parent || undefined }, function (st, list) {
          if (st !== 200) return no(list.error);
          if (s0 !== seq || les !== cur.id) return;
          if (!parent) { ta.value = ''; f.shots = []; shots(f); typed(ta); }
          comments(list);
          notice(true, name + '을 등록했습니다', kind === 'qa' ? '운영자가 답변하면 내 Q&A에서 볼 수 있어요.' : '');
          if (!parent) winFrom = ta; // 창을 닫으면 글 쓰던 칸으로
        });
      }, no);
    });
    // 카드에 마우스를 0.5초 올리면 썸네일 위에 소리 없는 미리보기(번호는 서버가 수강 중인 사람에게만 줘요). 움직임 줄이기를 켠 기기와 휴대폰은 안 나와요
  var pvCard = null, pvTimer = 0;
  function preview(e) {
    var c = e.type === 'mouseover' && e.target.closest ? e.target.closest('.lms-card,.lms-mycard') : null;
    if (c === pvCard) return;
    clearTimeout(pvTimer);
    var old = pvCard && pvCard.querySelector('.lms-thumb iframe'), t = c && c.querySelector('[data-pv]');
    if (old) old.parentNode.removeChild(old);
    pvCard = c;
    if (!t || !window.matchMedia('(hover:hover) and (prefers-reduced-motion:no-preference)').matches) return;
    pvTimer = setTimeout(function () {
      var f = document.createElement('iframe');
      f.title = '강좌 미리보기 영상'; f.tabIndex = -1; f.setAttribute('allow', 'autoplay');
      f.src = 'https://player.vimeo.com/video/' + t.getAttribute('data-pv') + '?autoplay=1&muted=1&background=1&loop=1';
      t.appendChild(f);
    }, 500);
  }
  app.addEventListener('mouseover', preview); app.addEventListener('mouseleave', preview);
  window.addEventListener('resize', fit);
    window.addEventListener('hashchange', route);
    window.addEventListener('pagehide', saveLeaving);
    var seen = true; // 세워 든 화면에 영상이 보이고 있었는지(가로로 돌린 뒤에는 그대로 둬요)
    window.addEventListener('scroll', function () { var v = $('.lms-video'), r = v && v.getBoundingClientRect(), y = r && (r.top + r.bottom) / 2; if (window.innerWidth < window.innerHeight) seen = !r || (y > 0 && y < window.innerHeight); }, { passive: true });
    window.addEventListener('orientationchange', function () { setTimeout(function () { var v = $('.lms-video__frame'); if (v && (state.playing || seen) && window.innerWidth > window.innerHeight) v.scrollIntoView({ block: 'center' }); }, 300); }); // 영상을 보다가 가로로 돌리면 영상 전체가 보이게(돌아간 크기가 잡힌 뒤). 멈춰 두고 댓글을 읽던 사람은 옮기지 않아요
    window.addEventListener('offline', function () { if ($('.lms-video__frame') && !$('.lms-off')) ($('.lms-big') || $('.lms-seen') || $('.lms-video')).insertAdjacentHTML('afterend', '<p class="lms-tip lms-off" role="status">인터넷이 끊겼어요. 다시 연결되면 저장돼요.</p>'); });
    window.addEventListener('online', function () { var o = $('.lms-off'); if (o) o.parentNode.removeChild(o); save(); }); // 끊긴 채 끝까지 봤으면 다시 연결됐을 때 저장해요
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'hidden') saveLeaving();
      else if (bought) { bought = false; if ($('.lms-lock')) route(); }
    });
    deepLink();
    theme();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
