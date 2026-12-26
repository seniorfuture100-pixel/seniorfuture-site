/* 시니어퓨처 자체 강의실 화면 (/learn-run 에서만 불러와요). 옛 브라우저용 ES5 문법.
   설정: window.SF_LMS = { api: '서버 주소' }  · 화면 구성은 docs/자체LMS/01-런런-분석.md 의 화면 목록과 1:1.
   상품 화면(/shop_view)에서는 SF_LMS.product = 상품 번호 로 불러와, 수강 중인 회원에게 구매 대신 [수강하기]만 보여 줘요.
   화면 주소: #/my 내 학습 · #/courses 강좌목록 · #/courses/ID · #/learn/강좌ID/레슨ID · #/qna · #/assignments · #/quiz/강좌ID · #/certificates */
(function () {
  var CFG = window.SF_LMS || {};
  if (!CFG.api || window.__sfLms) return;
  window.__sfLms = 1;
  var API = CFG.api.replace(/\/$/, ''), TOK = 'sf_lms_tok', BACK = 'sf_lms_back'; // BACK: 로그인하러 가기 전에 보려던 화면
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
      lock: '<path d="M7 10V8a5 5 0 0 1 10 0v2h1a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1zm2 0h6V8a3 3 0 0 0-6 0z"/>',
      list: '<path d="M4 6h16v2H4zm0 5h16v2H4zm0 5h16v2H4z"/>', down: '<path d="m6 9 6 6 6-6" fill="none" stroke="currentColor" stroke-width="2"/>',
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
  function fail(st, d) {
    d = d || {};
    if (d.auth && CFG.auth && memberCode()) return emailLogin(st === 403 ? d.error : '');
    if (st === 401) try { sessionStorage.setItem(BACK, location.hash); } catch (e) {}
    if (st === 401) return set('<div class="lms-empty"><h1 class="lms-empty__t">로그인이 필요해요</h1><p>강의실은 로그인한 뒤에 볼 수 있어요.</p><a class="lms-btn lms-btn--main" href="/login?back_url=' + encodeURIComponent(btoa('/learn-run')) + '">로그인하기</a></div>');
    if (st === 403 || st === 404) return set('<div class="lms-empty"><h1 class="lms-empty__t">' + (st === 404 ? '찾을 수 없는 화면이에요' : '볼 수 없는 화면이에요') + '</h1><p>' + esc(d.error || '') + '</p><a class="lms-btn lms-btn--main" href="#/my">내 학습으로</a><a class="lms-btn" href="#/courses">강좌 목록 보기</a></div>');
    set('<div class="lms-empty"><h1 class="lms-empty__t">화면을 불러오지 못했어요</h1><p>' + esc(d.error || '잠시 뒤 다시 시도해 주세요.') + '</p><button type="button" class="lms-btn" data-act="reload">다시 시도</button></div>');
  }
  // keep: 스크롤 자리를 그대로 둬요(제출·채점 뒤). 아니면 맨 위로 올리고 제목에 초점을 줘요(키보드·화면 낭독기)
  function set(html, keep) {
    var y = window.pageYOffset, h;
    view.innerHTML = html;
    if (keep) return window.scrollTo(0, y);
    window.scrollTo(0, Math.max(0, app.getBoundingClientRect().top + window.pageYOffset - 80));
    h = view.querySelector('h1');
    if (h && !first) { h.setAttribute('tabindex', '-1'); try { h.focus({ preventScroll: true }); } catch (e) {} }
    first = false;
  }
  function loading() { view.innerHTML = '<div class="lms-loading" role="status">불러오는 중이에요…</div>'; }
  function htmlClass(name, on) { var c = document.documentElement.classList; on ? c.add(name) : c.remove(name); }

  // ── 위 메뉴 (런런과 같은 순서) ──
  var MENU = [['courses', '강좌목록'], ['my', '내 학습'], ['qna', '내 Q&A'], ['assignments', '내 과제'], ['certificates', '내 수료증']];
  var teach = false, navCur = ''; // 강사·조교·관리자로 등록된 회원에게만 '강의 관리' 메뉴가 보여요
  function nav(cur) {
    var h = '', M = teach ? MENU.concat([['teach', '강의 관리']]) : MENU, g = $('.lms-gnb'), a;
    navCur = cur;
    for (var i = 0; i < M.length; i++) h += '<a class="lms-gnb__link' + (M[i][0] === cur ? ' is-active' : '') + '" href="#/' + M[i][0] + '"' + (M[i][0] === cur ? ' aria-current="page"' : '') + '>' + M[i][1] + '</a>';
    g.innerHTML = h;
    a = $('.is-active', g); // 메뉴가 옆으로 넘칠 때 지금 메뉴가 보이게
    if (a && g.scrollWidth > g.clientWidth) g.scrollLeft += a.getBoundingClientRect().right - g.getBoundingClientRect().right + 20;
  }
  function thumb(c) {
    return c.thumb ? '<img class="lms-thumb" src="' + esc(c.thumb) + '" alt="" loading="lazy">' : '<div class="lms-thumb lms-thumb--none" aria-hidden="true"><span>' + esc(c.title) + '</span></div>';
  }
  function bar(pct) { return '<div class="lms-bar" role="progressbar" aria-label="진도" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + pct + '"><i style="width:' + pct + '%"></i></div>'; }

  // 관리자가 닫은 까닭(서버가 어느 경우인지만 알려 줘요). 다시 신청할 수 있으면 신청 버튼도 같이 보여요
  var CLOSED = { refund: '주문이 취소·환불돼서 수강이 끝났어요.', rejected: '수강 신청이 승인되지 않았어요. 궁금한 점은 고객센터로 문의해 주세요.', removed: '수강 등록이 해제됐어요. 궁금한 점은 고객센터로 문의해 주세요.', group: '회원 그룹이 바뀌어 수강이 끝났어요.' };
  function opens(c) { return day(c.startsAt) + ' 개강 예정'; }
  function badge(c) { return '<span class="lms-chip' + (c.enrolled ? ' is-on' : '') + '">' + (c.staffView ? '운영진 열람' : c.enrolled ? (c.finish && c.finish.done ? '수료' : '수강 중') : c.startsAt ? opens(c) : c.pending ? '승인 대기' : c.closed === 'rejected' ? '승인 거절' : c.closed ? '수강 종료' : c.expired ? '기간 만료' : c.full ? '정원 마감' : '수강 전') + '</span>'; }
  function goLabel(c) { return c.percent === 0 ? '학습 시작' : c.percent === 100 ? '다시 보기' : '이어보기'; }
  var SYNC = '<button type="button" class="lms-btn" data-act="sync">결제했는데 안 보여요 — 다시 확인</button>';
  // 아직 수강 전인 사람에게 보여 줄 안내(승인 대기 · 정원 마감 · 기간 끝 · 신청하기)
  function join(c, no) {
    if (c.startsAt) return '<p class="lms-meta">신청이 끝났어요. ' + opens(c) + '이에요. 그날부터 볼 수 있어요.</p>';
    if (CLOSED[c.closed]) return '<p class="lms-meta">' + CLOSED[c.closed] + '</p>' + join({ id: c.id, full: c.full, apply: c.apply }, no);
    if (c.pending) return '<p class="lms-meta">' + (c.full ? '정원이 차서 대기 중이에요. 자리가 나면 승인돼요.' : '신청이 접수됐어요. 관리자 승인 뒤 수강이 시작돼요.') + '</p>';
    if (c.full) return '<p class="lms-meta">정원이 모두 찼어요.</p>';
    if (c.apply) return '<button type="button" class="lms-btn lms-btn--main" data-act="apply" data-id="' + esc(c.id) + '">수강 신청</button>';
    return (c.expired ? '<p class="lms-meta">수강 기간이 끝났어요.' + (no ? ' 다시 신청하면 이어서 볼 수 있어요.' : '') + '</p>' : '') +
      (no ? buyLink(no) + SYNC : '<p class="lms-meta">수강 방법은 고객센터로 문의해 주세요.</p><a class="lms-btn" href="/help">고객센터</a>');
  }
  // 수료까지 남은 것
  function finishBox(c) {
    var f = c.finish, h = '';
    if (!f) return '';
    if (f.done) return '<p class="lms-finish is-done">' + ico('check') + '수료했어요.' + (f.cert ? ' <a href="#/certificates">수료증 보기</a>' : '') + '</p>';
    if (f.quiz === 'none' && !f.tasks) return '';
    if (f.quiz !== 'none') h += '<li>' + (f.quiz === 'passed' ? '수료 시험 통과' : f.lessonsDone ? '<a class="lms-btn" href="#/quiz/' + c.id + '">수료 시험 보기</a>' : '수료 시험 — 모든 강의를 본 뒤 볼 수 있어요') + '</li>';
    if (f.tasks) h += '<li>' + (f.tasksLeft ? '<a href="#/assignments">과제 ' + f.tasksLeft + '개 남음</a>' : '과제 제출 완료') + '</li>';
    if (f.tasksClosed) h += '<li>마감된 과제 ' + f.tasksClosed + '개는 낼 수 없어요. 고객센터로 문의해 주세요.</li>';
    return '<div class="lms-finish"><b>수료까지</b><ul>' + h + '</ul></div>';
  }

  // ── 내 학습 ── (승인 대기 강좌도 보여 주려고 전체 강좌 목록에서 골라요)
  function pageMy() {
    loading();
    get('/student/courses', function (st, all) {
      if (st !== 200) return fail(st, all);
      var done = 0, h = '', w = '', n = 0, i, c;
      for (i = 0; i < all.length; i++) {
        c = all[i];
        if (c.pending || c.startsAt) w += '<article class="lms-mycard">' + thumb(c) + '<div class="lms-mycard__body">' + badge(c) + '<h2 class="lms-card__title"><a href="#/courses/' + c.id + '">' + esc(c.title) + '</a></h2>' + join(c) + '</div></article>';
        if (!c.enrolled) continue;
        if (c.percent === 100) done++;
        h += '<article class="lms-mycard">' + thumb(c) + '<div class="lms-mycard__body"><h2 class="lms-card__title">' + esc(c.title) + '</h2>' +
          '<p class="lms-meta">레슨 ' + c.lessonCount + '개 중 ' + c.doneCount + '개 완료' + (c.endsAt ? ' · ' + day(c.endsAt) + '까지' : '') + '</p>' +
          '<div class="lms-barrow">' + bar(c.percent) + '<span class="lms-pct">' + c.percent + '%</span></div>' +
          (c.resumeLessonId ? '<a class="lms-btn' + (n === 0 ? ' lms-btn--main' : '') + '" href="#/learn/' + c.id + '/' + c.resumeLessonId + '">' + ico('play') + goLabel(c) + '</a>' : '<p class="lms-meta">영상이 곧 올라와요.</p>') + finishBox(c) +
          '</div></article>';
        n++;
      }
      if (!n && !w) return set('<h1 class="lms-h1">내 학습</h1><aside class="lms-guide"><p><strong>구매한 강의가 보이지 않나요?</strong></p><p>구매 목록에서 신청·결제 상태를 확인해 주세요. 결제가 완료됐는데도 강의가 없으면 고객센터로 문의해 주세요.</p><nav><a href="/shop_mypage/?sf=room">구매 목록 확인</a><a href="/help#faq">이용 안내</a><a href="#/courses">강좌 목록 보기</a></nav>' + SYNC + '</aside>');
      set('<h1 class="lms-h1">내 학습</h1><p class="lms-stats">수강 중 <b>' + (n - done) + '</b> · 완료 <b>' + done + '</b></p><div class="lms-mylist">' + h + w + '</div>');
    });
  }

  // ── 강좌목록 ──
  var filter = 'all', findQ = '';
  // 검색: 서버에 다시 묻지 않고, 받은 카드 가운데 이름·소개에 글자가 든 것만 남겨요
  function applyFind() {
    var q = findQ.toLowerCase(), cs = view.querySelectorAll('.lms-card[data-title]'), secs = view.querySelectorAll('.lms-sec'), msg = $('.lms-find__none', view), n = 0, i, j, c, any;
    for (i = 0; i < cs.length; i++) { c = !q || cs[i].getAttribute('data-title').indexOf(q) >= 0; cs[i].style.display = c ? '' : 'none'; if (c) n++; }
    for (i = 0; i < secs.length; i++) { // 카드가 하나도 안 남은 섹션은 제목도 숨겨요
      c = secs[i].querySelectorAll('.lms-card'); any = false;
      for (j = 0; j < c.length; j++) if (c[j].style.display !== 'none') any = true;
      secs[i].hidden = !any;
    }
    if (msg) msg.textContent = !q || !cs.length ? '' : n ? '강좌 ' + n + '개' : '해당하는 강좌가 없어요.';
  }
  function pageCourses(again) { // again: 고르기를 바꿔 다시 그릴 때 — 스크롤·초점을 그대로 둬요
    loading();
    get('/student/courses', function (st, list) {
      if (st !== 200) return fail(st, list);
      var h = '', cats = [], opts = '', secs = [], bySec = {}, card, s;
      for (var i = 0; i < list.length; i++) {
        var c = list[i];
        if (c.category && cats.indexOf(c.category) < 0) { cats.push(c.category); opts += '<option value="cat:' + esc(c.category) + '">' + esc(c.category) + '</option>'; }
        if ((filter === 'on' && !c.enrolled) || (filter === 'off' && c.enrolled) || (filter.indexOf('cat:') === 0 && filter !== 'cat:' + c.category)) continue;
        card = '<a class="lms-card" data-title="' + esc(String(c.title + ' ' + (c.summary || '')).toLowerCase()) + '" href="#/courses/' + c.id + '">' + thumb(c) + '<div class="lms-card__body">' + badge(c) +
          '<h2 class="lms-card__title">' + esc(c.title) + '</h2><p class="lms-card__desc">' + esc(c.summary) + '</p>' +
          '<p class="lms-meta">' + ico('book') + (c.enrolled ? c.doneCount + ' / ' : '') + c.lessonCount + ' 레슨' + (c.students == null ? '' : '<span class="lms-gap"></span>' + ico('users') + c.students + '명 수강중') + '</p></div></a>';
        s = c.section || '';
        if (secs.indexOf(s) < 0) { secs.push(s); bySec[s] = ''; }
        bySec[s] += card;
      }
      // 노출 섹션이 하나라도 있으면 섹션 제목으로 묶어 보여요(섹션 없는 강좌는 맨 아래 '전체 강좌')
      if (secs.length > 1 || (secs.length === 1 && secs[0])) {
        secs.sort(function (a, b) { return a === '' ? 1 : b === '' ? -1 : 0; });
        for (i = 0; i < secs.length; i++) h += '<section class="lms-sec"><h2 class="lms-h2">' + esc(secs[i] || '전체 강좌') + '</h2><div class="lms-grid">' + bySec[secs[i]] + '</div></section>';
      } else if (secs.length) h = '<div class="lms-grid">' + bySec[secs[0]] + '</div>';
      set('<p class="lms-crumb"><a href="/" aria-label="홈">' + ico('home') + '</a> ›</p><h1 class="lms-h1">강좌 목록</h1><div class="lms-find">' +
        '<label class="lms-select"><span class="lms-sr">강좌 고르기</span><select data-act="filter"><option value="all">전체 카테고리</option><option value="on">수강 중</option><option value="off">수강 전</option>' + opts + '</select></label>' +
        '<label class="lms-find__q"><span class="lms-sr">강좌 검색</span><input type="search" data-act="find" placeholder="강좌 검색" autocomplete="off">' + ico('search') + '</label></div>' +
        '<p class="lms-find__none lms-meta" role="status"></p>' +
        (h || '<div class="lms-empty"><p>해당하는 강좌가 없어요.</p></div>'), again);
      $('select', view).value = filter;
      $('input', view).value = findQ;
      applyFind();
      if (again) $('select', view).focus();
    });
  }

  // ── 강좌 상세 ──
  function curriculum(c, curId) {
    var h = '';
    for (var i = 0; i < c.lessons.length; i++) {
      var l = c.lessons[i], open = (c.enrolled || l.preview) && !l.locked;
      h += '<li><a class="lms-lesson' + (l.id === curId ? ' is-current' : '') + '" href="#/learn/' + c.id + '/' + l.id + '"><span class="lms-lesson__no">' + (i + 1) + '</span>' +
        '<span class="lms-lesson__name">' + esc(l.title) + (l.preview && !c.enrolled ? ' <span class="lms-chip">맛보기</span>' : '') + (l.id === curId ? '<em>재생중</em>' : '') + '</span>' +
        '<span class="lms-lesson__time">' + mins(l.duration) + '</span>' +
        '<span class="lms-lesson__state">' + (l.done ? ico('check') + '<span class="lms-sr">완료</span>' : open ? '' : ico('lock') + '<span class="lms-sr">잠김</span>') + '</span></a></li>';
    }
    return '<ol class="lms-lessons">' + h + '</ol>';
  }
  function buyLink(no) { return no ? '<a class="lms-btn lms-btn--main" href="/shop_view/?idx=' + (+no) + '">수강 신청하기</a>' : ''; }
  function pageCourse(id) {
    loading();
    get('/student/courses/' + id, function (st, c) {
      if (st !== 200) return fail(st, c);
      set('<p class="lms-crumb"><a href="/" aria-label="홈">' + ico('home') + '</a> › <a href="#/courses">강좌 목록</a> ›</p>' +
        '<div class="lms-detail">' + thumb(c) + '<div>' + badge(c) + '<h1 class="lms-h1">' + esc(c.title) + '</h1>' +
        (c.summary ? '<p class="lms-desc">' + esc(c.summary) + '</p>' : '') +
        (c.enrolled ? '<div class="lms-barrow">' + bar(c.percent) + '<span class="lms-pct">' + c.percent + '%</span></div>' + (c.endsAt ? '<p class="lms-meta">수강 기간: ' + day(c.endsAt) + '까지</p>' : '') +
          (c.resumeLessonId ? '<a class="lms-btn lms-btn--main" href="#/learn/' + c.id + '/' + c.resumeLessonId + '">' + ico('play') + goLabel(c) + '</a>' : '') + finishBox(c) : (c.capacity ? '<p class="lms-meta">정원 ' + c.capacity + '명</p>' : '') + join(c, c.productNo)) +
        '</div></div><h2 class="lms-h2">커리큘럼 <small>총 ' + c.lessonCount + '개 레슨</small></h2>' + (c.lessons.length ? curriculum(c) : '<p class="lms-meta">영상이 곧 올라와요.</p>') + materials(c));
    });
  }

  // ── 레슨 재생 ──
  function stopPlayer() {
    if (saver) { clearInterval(saver); saver = null; }
    save();
    if (player) { try { player.destroy(); } catch (e) {} player = null; }
    state.lesson = null;
  }
  // 이 기기 이름표(동시 재생 제한용). 저장을 못 하는 브라우저는 제한 없이 봐요.
  function device() {
    try {
      var v = localStorage.getItem('sf_lms_dev');
      if (!v) { v = String(Math.random()).slice(2) + String(+new Date()); localStorage.setItem('sf_lms_dev', v); }
      return v;
    } catch (e) { return ''; }
  }
  function progBody(claim) { return { lessonId: state.lesson, position: Math.floor(state.pos), watched: Math.floor(state.watched), duration: Math.floor(state.dur), device: device(), claim: claim }; }
  // claim: 재생을 누른 순간 '이 기기에서 봐요'라고 알려요
  function save(claim) {
    claim = claim === true;
    if (!state.lesson || (state.last < 0 && !claim)) return;
    var les = state.lesson;
    api('POST', '/student/progress', progBody(claim), function (st, d) {
      if (les !== state.lesson) return; // 그새 다른 화면으로 갔어요
      if (st === 409 && d.elsewhere) { // 다른 기기가 재생을 시작했어요 → 여기는 멈춰요
        if (player) player.pause();
        var o = $('.lms-video__else'); if (o) o.hidden = false;
        return;
      }
      if (st !== 200) return;
      if (d.done) { var c = $('.lms-lesson.is-current .lms-lesson__state'); if (c && !c.innerHTML) c.innerHTML = ico('check'); }
      var k = $('.lms-video__skip'); if (k) k.hidden = !(state.ended && !d.done); // 건너뛰어 끝낸 강의는 완료가 아니라고 알려요
    });
  }
  // 창을 닫거나 다른 주소로 떠날 때·탭을 숨길 때: 응답을 기다릴 수 없어 keepalive 로 보내요(없는 브라우저는 보통 저장)
  function saveLeaving() {
    var t = token();
    if (!state.lesson || state.last < 0) return;
    if (!t || !window.fetch) return save();
    try { window.fetch(API + '/student/progress', { method: 'POST', keepalive: true, headers: { 'content-type': 'application/json', authorization: 'Bearer ' + t }, body: JSON.stringify(progBody(false)) }); } catch (e) { save(); }
  }
  function materials(c, lessonId) {
    var h = '', m;
    for (var i = 0; i < (c.materials || []).length; i++) if (m = c.materials[i], !(lessonId && m.lessonId && m.lessonId !== lessonId)) h += '<li><a data-c="' + c.id + '"' + (c.materials[i].file ? ' data-file="1" href="#"' : ' href="' + esc(c.materials[i].url) + '" target="_blank" rel="noopener noreferrer"') + '>' + esc(c.materials[i].title) + '</a></li>';
    return h ? '<section class="lms-intro lms-files"><h2 class="lms-h3">강의 자료</h2><ul>' + h + '</ul></section>' : '';
  }
  // 실제 본 시간 세기: 이어서 재생된 구간(0~2초 차이)만 더해요. 건너뛴 구간은 세지 않아요.
  function tick(sec, dur) {
    var d = sec - state.last;
    if (state.last >= 0 && d > 0 && d < 2) state.watched += d;
    state.last = sec; state.pos = sec; if (dur) state.dur = dur;
  }
  function sdk(cb) {
    if (window.Vimeo && window.Vimeo.Player) return cb();
    var s = document.createElement('script');
    s.src = 'https://player.vimeo.com/api/player.js'; s.onload = cb;
    s.onerror = function () { var b = $('.lms-video'); if (b) b.innerHTML = '<div class="lms-video__msg"><p>영상을 불러오지 못했어요.</p><p>인터넷 연결을 확인하고 다시 시도해 주세요.</p><button type="button" class="lms-btn" data-act="reload">다시 시도</button></div>'; };
    document.head.appendChild(s);
  }
  var ROLE_N = { instructor: '강사', ta: '조교', admin: '관리자' }, posts = {}; // posts: 지금 강의의 글(고치기·답변 고치기 칸에 먼저 쓴 글을 채워요)
  // 과제·댓글·Q&A 탭: 고른 칸만 보여요. 쓰던 글은 그대로 남아요(다시 불러오지 않아요)
  function panel(kind) {
    var bs = view.querySelectorAll('[data-panel]'), i, k;
    for (i = 0; i < bs.length; i++) { k = bs[i].getAttribute('data-panel'); bs[i].setAttribute('aria-pressed', k === kind ? 'true' : 'false'); $('[data-box="' + k + '"]').hidden = k !== kind; }
  }
  function comments(lessonId, kind, list) {
    var mine = [], h = '', box = $('[data-box="' + kind + '"]'), p;
    if (!box || state.lesson !== lessonId) return;
    for (var i = 0; i < list.length; i++) if (list[i].kind === kind) mine.push(list[i]);
    for (i = 0; i < mine.length; i++) {
      p = mine[i]; posts[p.id] = p;
      h += '<li class="lms-post"><p class="lms-post__who">' + esc(p.name) + (p.mine ? ' (나)' : '') + (ROLE_N[p.role] ? ' <span class="lms-chip is-on">' + ROLE_N[p.role] + '</span>' : '') + ' · ' + day(p.at) + (p.edited ? ' (수정됨)' : '') + '</p><p>' + esc(p.body) + '</p>' + (p.images ? '<div class="lms-post__pics"><button type="button" class="lms-btn" data-act="pics" data-id="' + p.id + '" data-n="' + p.images + '">첨부 사진 ' + p.images + '장 보기</button></div>' : '') + (p.answer ? '<p class="lms-post__ans"><b>답변</b> ' + esc(p.answer) + '</p>' : '') +
        (kind === 'qa' && state.staff ? '<button type="button" class="lms-btn" data-act="answer" data-id="' + p.id + '">' + (p.answer ? '답변 고치기' : '답변 쓰기') + '</button>' + (p.answer ? ' <button type="button" class="lms-btn" data-act="adel" data-id="' + p.id + '">답변 지우기</button>' : '') : '') +
        (p.mine ? '<p class="lms-post__acts"><button type="button" class="lms-btn" data-act="cedit" data-id="' + p.id + '">고치기</button><button type="button" class="lms-btn" data-act="cdel" data-id="' + p.id + '">지우기</button></p>' : '') + '</li>';
    }
    $('[data-panel="' + kind + '"] b').textContent = '(' + mine.length + ')';
    $('.lms-posts', box).innerHTML = h || '<li class="lms-meta">' + (kind === 'qa' ? '아직 질문이 없어요.' : '아직 댓글이 없어요.') + '</li>';
  }
  // 글 고치기·답변 쓰기 칸: 그 글 아래에 먼저 쓴 글을 채워 열고, 다시 누르면 닫아요
  function editBox(b, act, id) {
    var li = b.closest('.lms-post'), f = $('form', li), p = posts[id] || {};
    if (f) return li.removeChild(f);
    f = document.createElement('form');
    f.className = 'lms-composer lms-edit';
    f.setAttribute('data-edit', act); f.setAttribute('data-id', id);
    f.innerHTML = '<textarea rows="3" maxlength="' + (act === 'answer' || p.kind === 'qa' ? 2000 : 1000) + '" aria-label="' + (act === 'answer' ? '답변' : '글 고치기') + '"></textarea><button type="submit" class="lms-btn lms-btn--main">저장</button>';
    li.appendChild(f);
    $('textarea', f).value = (act === 'answer' ? p.answer : p.body) || '';
    $('textarea', f).focus();
  }
  function loadComments(kind) {
    var les = state.lesson;
    get('/student/lessons/' + les + '/comments', function (st, list) { if (st !== 200) return; if (kind !== 'qa') comments(les, 'comment', list); if (kind !== 'comment') comments(les, 'qa', list); });
  }
  // 휴대폰 커리큘럼 시트 열기·닫기: 뒤 화면 스크롤을 잠그고 초점을 시트 안으로 옮겨요
  function sheet(on) {
    var L = $('.lms-learn'), b = $('.lms-sheet-open'), f;
    if (!L) return;
    if (on === undefined) on = !L.classList.contains('is-sheet');
    on ? L.classList.add('is-sheet') : L.classList.remove('is-sheet');
    htmlClass('lms-noscroll', on);
    if (b) b.setAttribute('aria-expanded', on ? 'true' : 'false');
    f = on ? $('.lms-sheet-close') : b;
    if (f) f.focus();
  }
  function pageLearn(courseId, lessonId) {
    var s0 = seq;
    loading();
    get('/student/courses/' + courseId, function (st, c) {
      if (st !== 200) return fail(st, c);
      get('/student/lessons/' + lessonId, function (st2, l) {
        if (st2 === 403 && l.seq) return set('<div class="lms-empty lms-locked">' + ico('lock') + '<h1 class="lms-empty__t">앞 강의를 먼저 끝내 주세요</h1><p>이 강좌는 순서대로 듣는 강좌예요.</p><a class="lms-btn lms-btn--main" href="#/courses/' + l.id + '">강좌로 돌아가기</a></div>');
        if (st2 === 403 && l.locked) return set('<div class="lms-empty lms-locked">' + ico('lock') + '<h1 class="lms-empty__t">' + (l.startsAt ? opens(l) : l.pending ? '승인을 기다리고 있어요' : l.expired ? '수강 기간이 끝났어요' : '수강 등록이 필요합니다') + '</h1>' + (l.startsAt || l.closed || l.pending || l.expired || l.full || !(l.apply || l.productNo) ? '' : '<p>' + esc(l.courseTitle || c.title) + ' 강좌를 신청하면 바로 볼 수 있어요.</p>') + join(l, l.productNo) + '<a class="lms-btn" href="#/my">내 학습으로</a></div>');
        if (st2 !== 200) return fail(st2, l);
        if (l.courseId && l.courseId !== c.id) return location.replace('#/learn/' + l.courseId + '/' + lessonId); // 주소의 강좌와 강의가 어긋나면 맞는 강좌로
        var idx = 0; for (var i = 0; i < c.lessons.length; i++) if (c.lessons[i].id === lessonId) idx = i;
        var prev = c.lessons[idx - 1], next = c.lessons[idx + 1];
        var inapp = /KAKAOTALK|NAVER\(inapp|Instagram|FBAN|FBAV|Line\//i.test(navigator.userAgent);
        var write = c.enrolled || l.staff; // 맛보기로 보는 사람은 글을 쓸 수 없어요(서버도 막아요)
        set('<div class="lms-learn"><div class="lms-learn__main">' +
          '<div class="lms-learn__head"><div><h1 class="lms-lesson-title">' + esc(l.title) + '</h1><p class="lms-meta">' + (l.duration ? '총 ' + mins(l.duration) : esc(c.title)) + '</p></div>' +
          '<button type="button" class="lms-iconbtn lms-sheet-open" data-act="sheet" aria-label="커리큘럼 열기" aria-expanded="false">' + ico('list') + '</button></div>' +
          '<div class="lms-video"><div class="lms-video__frame"></div><div class="lms-video__end" hidden><p>영상이 종료되었습니다</p><p class="lms-video__skip" hidden>건너뛴 부분이 있어 아직 완료되지 않았어요.</p><div><button type="button" class="lms-btn lms-btn--main" data-act="replay">다시 보기</button>' + (next ? '<a class="lms-btn" href="#/learn/' + c.id + '/' + next.id + '">다음 강의</a>' : '') + '</div></div><div class="lms-video__end lms-video__else" hidden><p>다른 기기에서 재생 중입니다</p><p>한 계정은 한 기기에서만 볼 수 있어요.</p><div><button type="button" class="lms-btn lms-btn--main" data-act="resume">여기서 계속 보기</button></div></div></div>' +
          (inapp ? '<p class="lms-tip">영상이 나오지 않으면 오른쪽 위 메뉴에서 <b>다른 브라우저(크롬·사파리)로 열기</b>를 눌러 주세요.</p>' : '') +
          '<div class="lms-pager">' + (prev ? '<a class="lms-btn" href="#/learn/' + c.id + '/' + prev.id + '">이전 강의</a>' : '<span></span>') + (next ? '<a class="lms-btn" href="#/learn/' + c.id + '/' + next.id + '">다음 강의</a>' : '') + '</div>' +
          (l.summary ? '<section class="lms-intro"><h2 class="lms-h3">강의 소개</h2><p>' + esc(l.summary) + '</p></section>' : '') + materials(c, lessonId) +
          '<div class="lms-tabs" role="group" aria-label="과제·댓글·Q&A"><button type="button" data-act="panel" data-panel="task" aria-pressed="true">과제</button><button type="button" data-act="panel" data-panel="comment" aria-pressed="false">댓글<b>(0)</b></button><button type="button" data-act="panel" data-panel="qa" aria-pressed="false">Q&A<b>(0)</b></button></div>' +
          '<section data-box="task" aria-label="과제"></section>' + box('comment', '댓글', '내용을 입력하세요', write) + box('qa', 'Q&A', '궁금한 점을 질문해주세요', write) +
          '</div><aside class="lms-side" aria-label="커리큘럼"><div class="lms-side__head"><h2 class="lms-sheet-title">커리큘럼</h2><button type="button" class="lms-iconbtn lms-sheet-close" data-act="sheet" aria-label="닫기">✕</button></div>' + curriculum(c, lessonId) + '</aside><div class="lms-dim" data-act="sheet"></div></div>');
        state = { watched: l.watched || 0, last: -1, pos: l.position || 0, dur: l.duration || 0, lesson: lessonId, staff: !!l.staff };
        posts = {};
        loadComments();
        pageAssignments('', lessonId);
        if (!l.vimeoId) { $('.lms-video__frame').innerHTML = '<div class="lms-video__msg"><p>영상이 곧 올라와요.</p></div>'; return; }
        sdk(function () {
          if (s0 !== seq || state.lesson !== lessonId || player) return; // 그새 다른 화면으로 갔어요(플레이어는 항상 하나)
          player = new window.Vimeo.Player($('.lms-video__frame'), { id: l.vimeoId, responsive: true, title: false, byline: false, portrait: false });
          // 끝(마지막 5초)에서 멈춘 강의는 처음부터 다시 봐요
          player.ready().then(function () { if (l.position > 5 && !l.done && !(l.duration && l.position > l.duration - 5)) player.setCurrentTime(l.position); }, function () {
            var f = $('.lms-video__frame'); if (f) f.innerHTML = '<div class="lms-video__msg"><p>영상을 재생할 수 없어요.</p><p>다른 브라우저(크롬·사파리)로 열거나 잠시 뒤 다시 시도해 주세요.</p></div>';
          });
          player.on('timeupdate', function (d) { tick(d.seconds, d.duration); });
          player.on('seeked', function (d) { state.last = d.seconds; });
          player.on('pause', function () { state.playing = false; save(); });
          player.on('ended', function () { state.playing = false; state.ended = true; save(); var e = $('.lms-video__end'); if (e) e.hidden = false; });
          player.on('play', function () { state.playing = true; state.ended = false; var e = view.querySelectorAll('.lms-video__end'); for (var k = 0; k < e.length; k++) e[k].hidden = true; save(true); });
          saver = setInterval(function () { if (state.playing) save(); }, 10000); // 멈춰 있는 동안은 저장하지 않아요
        });
      });
    });
    function box(kind, label, hint, write) {
      return '<section data-box="' + kind + '" aria-label="' + label + '" hidden>' +
        (write ? '<form class="lms-composer" data-kind="' + kind + '"><label class="lms-sr" for="lms-in-' + kind + '">' + hint + '</label><textarea id="lms-in-' + kind + '" maxlength="' + (kind === 'qa' ? 2000 : 1000) + '" rows="2" placeholder="' + hint + '"></textarea><button type="submit" class="lms-btn lms-btn--main">등록</button>' +
          '<div class="lms-photo"><label class="lms-btn">사진 첨부<input type="file" class="lms-sr" data-act="photos" multiple accept="image/jpeg,image/png,image/webp"></label><span class="lms-meta">사진 0/3장 · 장당 최대 10MB</span></div></form>'
          : '<p class="lms-meta lms-nowrite">' + ico('lock') + (kind === 'qa' ? '수강 등록 후 질문할 수 있습니다' : '수강 등록 후 댓글을 쓸 수 있습니다') + '</p>') + '<ul class="lms-posts"></ul></section>';
    }
  }

  // ── 내 Q&A · 내 과제 · 내 수료증 ──
  function pageQna() {
    loading();
    get('/student/qna', function (st, list) {
      if (st !== 200) return fail(st, list);
      var h = '';
      for (var i = 0; i < list.length; i++) h += '<li class="lms-post"><p class="lms-post__who"><a href="#/learn/' + list[i].courseId + '/' + list[i].lessonId + '">' + esc(list[i].lesson) + '</a> · ' + day(list[i].at) + '</p><p>' + esc(list[i].body) + '</p>' + (list[i].answer ? '<p class="lms-post__ans"><b>답변</b> ' + esc(list[i].answer) + '</p>' : '<p class="lms-meta">답변을 기다리고 있어요.</p>') + '</li>';
      set('<h1 class="lms-h1">내 Q&A</h1>' + (h ? '<ul class="lms-posts lms-posts--page">' + h + '</ul>' : '<div class="lms-empty"><p>남긴 질문이 없어요.</p><p>강의 화면 아래 Q&A 에서 질문할 수 있어요.</p></div>'));
    });
  }
  var TASK_STATE = { submitted: '제출함 · 확인을 기다리고 있어요', passed: '통과', returned: '다시 내 주세요' };
  // 낸 링크(3개까지)
  function linkList(s) {
    var l = s.links || (s.link ? [s.link] : []), h = '';
    for (var i = 0; i < l.length; i++) if (/^https?:\/\//i.test(l[i])) h += '<p><a class="lms-link" href="' + esc(l[i]) + '" target="_blank" rel="noopener noreferrer">낸 링크' + (l.length > 1 ? ' ' + (i + 1) : '') + ' 열기</a></p>';
    return h;
  }
  // sentId: 방금 낸 과제 — 그 카드에 '제출했어요'를 보여 주고 스크롤 자리를 그대로 둬요 · les: 강의 화면의 '과제' 탭 안에 그 강의 과제만 그려요
  function pageAssignments(sentId, les) {
    if (!sentId && !les) loading();
    get('/student/assignments' + (les ? '?lesson=' + les : ''), function (st, list) {
      var pane = les ? $('[data-box="task"]') : null;
      if (les && st !== 200) { pane.innerHTML = '<p class="lms-meta">과제를 불러오지 못했어요. 잠시 뒤 다시 시도해 주세요.</p>'; return; }
      if (st !== 200) return fail(st, list);
      var h = '';
      for (var i = 0; i < list.length; i++) {
        var a = list[i], s = a.submission, survey = a.kind === 'survey', done = s && s.status === 'passed' && !survey, qs = a.questions || [], qh = '', lh = '', links = s ? s.links || (s.link ? [s.link] : []) : [], j, k, q, old;
        // 링크 칸은 3개까지. 처음에는 하나만 보이고 '+ 링크 추가'로 늘려요
        for (j = 0; j < 3; j++) lh += '<input' + (j ? ' aria-label="링크 ' + (j + 1) + '"' + (links[j] ? '' : ' hidden') : ' id="lms-link-' + i + '"') + ' data-f="link" type="text" inputmode="url" autocapitalize="off" maxlength="500" placeholder="https://" value="' + esc(links[j] || '') + '">';
        for (j = 0; j < qs.length; j++) {
          q = qs[j]; old = s && s.answers ? s.answers[j] || '' : '';
          qh += '<fieldset class="lms-q lms-tq" data-type="' + q.type + '"><legend>' + (j + 1) + '. ' + esc(q.q) + (survey ? '' : ' (' + q.points + '점)') + '</legend>';
          if (q.type === 'choice') for (k = 0; k < q.options.length; k++) qh += '<label><input type="radio" name="t' + i + 'q' + j + '" value="' + k + '"' + (old === String(k) ? ' checked' : '') + '> ' + esc(q.options[k]) + '</label>';
          else if (q.type === 'short') qh += '<input type="text" maxlength="200" aria-label="' + (j + 1) + '번 답" value="' + esc(old) + '">';
          else qh += '<textarea rows="5" maxlength="3000" aria-label="' + (j + 1) + '번 답">' + esc(old) + '</textarea>';
          qh += '</fieldset>';
        }
        h += '<li class="lms-post lms-task"><p class="lms-post__who">' + esc(a.course) + (a.lesson ? ' · ' + esc(a.lesson) : '') + '</p><h2 class="lms-card__title">' + esc(a.title) + '</h2>' + (a.body ? '<p class="lms-task__body">' + esc(a.body) + '</p>' : '') + (a.dueAt ? '<p class="lms-meta">마감 ' + day(a.dueAt) + (s && s.late ? ' · 마감 뒤에 제출했어요(지각)' : '') + '</p>' : '') +
          // 점수는 강사가 확인한 뒤에만 보여요(확인 전 자동 채점 점수는 숨김)
          (s ? '<p class="lms-chip' + (done ? ' is-on' : '') + '">' + (survey ? '제출했어요' : TASK_STATE[s.status]) + '</p>' + (a.id === sentId ? '<p class="lms-task__ok" role="status">제출했어요.</p>' : '') + (s.status !== 'submitted' && s.score !== null && s.score !== undefined && a.total && a.grade !== 'pf' ? '<p class="lms-meta">점수 ' + s.score + ' / ' + a.total + '점 · 합격 ' + a.pass + '점 이상</p>' : '') + (s.feedback ? '<p class="lms-post__ans"><b>강사 한마디</b> ' + esc(s.feedback) + '</p>' : '') : (survey ? '<p class="lms-meta">설문 ' + qs.length + '문항</p>' : qs.length ? '<p class="lms-meta">' + qs.length + '문제 · 만점 ' + a.total + '점 · 합격 ' + a.pass + '점 이상</p>' : '')) +
          (done ? '<p class="lms-task__body">' + esc(s.body) + '</p>' + linkList(s) + (s.file ? '<p class="lms-meta">올린 파일이 있어요.</p>' : '') : a.closed ? '<p class="lms-meta">마감이 지나 제출할 수 없어요.</p>' : '<form class="lms-taskform" data-id="' + a.id + '" data-photos="' + (a.photos === 0 ? 0 : a.photos || 1) + '">' + qh + '<label for="lms-task-' + i + '">' + (qs.length ? '하고 싶은 말(선택)' : a.kind === 'link' || a.kind === 'photo' ? '설명(선택)' : '내용') + '</label><textarea id="lms-task-' + i + '" data-f="body" rows="4" maxlength="5000">' + esc(s ? s.body : '') + '</textarea>' +
            (survey ? '' : '<label for="lms-link-' + i + '">' + (a.kind === 'photo' ? '사진·파일 주소 — 구글 드라이브 등에 올린 뒤 공유 주소를 붙여 넣어 주세요' : a.kind === 'link' ? '링크 — 문서·블로그 주소 (링크나 파일 중 하나)' : '링크(선택) — 문서·블로그 주소') + '</label>' + lh + (links.length < 3 ? '<button type="button" class="lms-btn" data-act="addlink">+ 링크 추가</button>' : '')) +
            (a.photos === 0 ? '' : '<label for="lms-file-' + i + '">파일(선택) — 사진·PDF, 10MB 까지' + (a.photos > 1 ? ', ' + a.photos + '개까지' : '') + (s && s.file ? ' · 올린 파일이 있어요(새로 고르면 바뀌어요)' : '') + '</label><input id="lms-file-' + i + '" type="file"' + (a.photos > 1 ? ' multiple' : '') + ' accept="image/jpeg,image/png,image/webp,application/pdf">') +
            '<button type="submit" class="lms-btn lms-btn--main">' + (s ? '다시 제출' : '제출하기') + '</button></form>') + '</li>';
      }
      if (pane) { pane.innerHTML = h ? '<ul class="lms-posts">' + h + '</ul>' : '<p class="lms-meta lms-none">과제가 없습니다</p>'; return; }
      set('<h1 class="lms-h1">내 과제</h1>' + (h ? '<ul class="lms-posts lms-posts--page">' + h + '</ul>' : '<div class="lms-empty"><p>등록된 과제가 없어요.</p></div>'), !!sentId);
    });
  }
  // ── 강의 관리(강사·조교): 맡은 강좌의 과제 확인 · 수강생 진도 ──
  var TEACH_STATE = { submitted: '확인 전', passed: '통과', returned: '다시 내기' };
  function pageTeach(keep) { // keep: 채점 뒤 다시 그릴 때 스크롤 자리를 그대로
    if (!keep) loading();
    get('/student/teach', function (st, list) {
      if (st !== 200) return fail(st, list);
      var h = '', i, j, k, c, s, x, y, fbk, wait;
      for (i = 0; i < list.length; i++) {
        c = list[i]; x = ''; y = ''; wait = 0;
        for (j = 0; j < c.submissions.length; j++) {
          s = c.submissions[j]; if (s.status === 'submitted') wait++;
          x += '<li class="lms-post"><p class="lms-post__who">' + esc(s.name || '수강생') + ' · ' + esc(s.assignment) + ' · ' + day(s.at) + (s.late ? ' · 지각' : '') + '</p><p class="lms-chip' + (s.status === 'passed' ? ' is-on' : '') + '">' + TEACH_STATE[s.status] + '</p>' +
            (s.total ? '<p class="lms-meta">점수 ' + (s.score === null ? '-' : s.score) + ' / ' + s.total + '점 · 합격 ' + s.pass + '점 이상</p>' : '');
          for (k = 0; k < s.qs.length; k++) x += '<p class="lms-meta">' + (k + 1) + '. ' + esc(s.qs[k].q) + '</p><p>' + esc(s.qs[k].type === 'choice' ? s.qs[k].options[+((s.answers || [])[k])] || '' : (s.answers || [])[k] || '') + '</p>';
          x += (s.body ? '<p>' + esc(s.body) + '</p>' : '') + linkList(s);
          for (k = 0; k < s.files.length; k++) x += '<button type="button" class="lms-btn" data-act="tfile" data-p="' + esc(s.files[k]) + '">파일 ' + (k + 1) + ' 보기</button> ';
          fbk = ' data-fb="' + esc(s.feedback) + '"';
          x += (s.feedback ? '<p class="lms-post__ans"><b>남긴 한마디</b> ' + esc(s.feedback) + '</p>' : '') + '<p>' +
            (s.total ? '<button type="button" class="lms-btn lms-btn--main" data-act="grade" data-id="' + esc(s.key) + '" data-max="' + s.total + '"' + fbk + '>점수 주기</button>'
              : '<button type="button" class="lms-btn lms-btn--main" data-act="grade" data-id="' + esc(s.key) + '" data-s="passed"' + fbk + '>통과</button> <button type="button" class="lms-btn" data-act="grade" data-id="' + esc(s.key) + '" data-s="returned"' + fbk + '>다시 내기</button>') + '</p></li>';
        }
        for (j = 0; j < c.students.length; j++) {
          s = c.students[j];
          y += '<li class="lms-post"><p class="lms-post__who">' + esc(s.name || '이름 없음') + (s.cohort ? ' · ' + esc(s.cohort) : '') + '</p>' + bar(s.percent) + '<p class="lms-meta">진도 ' + s.percent + '% · ' + (s.lastSeen ? '마지막 학습 ' + day(s.lastSeen) : '아직 시작 전') + '</p></li>';
        }
        h += '<section class="lms-intro"><h2 class="lms-h3"><a class="lms-link" href="#/courses/' + c.id + '">' + esc(c.title) + '</a></h2>' +
          '<details class="lms-acc"' + (wait ? ' open' : '') + '><summary>과제 제출물 <b>(' + c.submissions.length + (wait ? ' · 확인 전 ' + wait : '') + ')</b>' + ico('down') + '</summary><ul class="lms-posts">' + (x || '<li class="lms-meta">아직 제출물이 없어요.</li>') + '</ul></details>' +
          '<details class="lms-acc"><summary>수강생 진도 <b>(' + c.students.length + ')</b>' + ico('down') + '</summary><ul class="lms-posts">' + (y || '<li class="lms-meta">수강 중인 사람이 없어요.</li>') + '</ul></details></section>';
      }
      set('<h1 class="lms-h1">강의 관리</h1><p class="lms-meta">맡은 강좌의 과제를 확인하고 수강생 진도를 봐요. Q&A 답변은 각 강의 화면 아래에서 해요.</p>' + (h || '<div class="lms-empty"><p>맡은 강좌가 없어요.</p><p>관리자에게 강좌 배정을 요청해 주세요.</p></div>'), keep);
    });
  }
  // ── 수료 시험 ──
  function pageQuiz(courseId) {
    var cid = esc(courseId); // 주소에서 온 값
    loading();
    get('/student/courses/' + courseId + '/quiz', function (st, q) {
      if (st === 403) return set('<div class="lms-empty"><h1 class="lms-empty__t">아직 시험을 볼 수 없어요</h1><p>' + esc(q.error || '') + '</p><a class="lms-btn lms-btn--main" href="#/courses/' + cid + '">강좌로 돌아가기</a></div>');
      if (st !== 200) return fail(st, q);
      var h = '';
      for (var i = 0; i < q.questions.length; i++) {
        h += '<fieldset class="lms-q" data-q="' + i + '"><legend>' + (i + 1) + '. ' + esc(q.questions[i].q) + '</legend>';
        for (var j = 0; j < q.questions[i].options.length; j++) h += '<label><input type="radio" name="q' + i + '" value="' + j + '"> ' + esc(q.questions[i].options[j]) + '</label>';
        h += '</fieldset>';
      }
      set('<p class="lms-crumb"><a href="#/courses/' + cid + '">' + esc(q.title) + '</a> ›</p><h1 class="lms-h1">수료 시험</h1>' +
        '<p class="lms-meta">' + q.questions.length + '문제 · ' + q.passScore + '점 이상이면 통과예요. 여러 번 볼 수 있어요.' + (q.passed ? ' (이미 통과했어요)' : '') + '</p>' +
        '<form class="lms-quiz" data-id="' + cid + '">' + h + '<p class="lms-quiz__msg" role="status"></p><button type="submit" class="lms-btn lms-btn--main">답안 내기</button></form>');
    });
  }
  var certs = [], certFrom = null;
  function pageCerts() {
    loading();
    get('/student/certificates', function (st, list) {
      if (st !== 200) return fail(st, list);
      var h = '';
      certs = list;
      for (var i = 0; i < list.length; i++) h += '<li class="lms-cert"><div><h2 class="lms-card__title">' + esc(list[i].title) + '</h2><p class="lms-meta">수료일 ' + day(list[i].doneDay || list[i].doneAt) + '</p></div><button type="button" class="lms-btn" data-act="cert" data-i="' + i + '">수료증 보기</button></li>';
      set('<h1 class="lms-h1">내 수료증</h1>' + (h ? '<ul class="lms-certs">' + h + '</ul>' : '<div class="lms-empty"><p>아직 수료한 강좌가 없어요.</p><p>강좌의 모든 강의를 끝까지 보고, 수료 시험·과제가 있으면 마치면 수료증이 나와요.</p></div>'));
    });
  }
  function showCert(b) {
    if ($('.lms-certview')) return; // 창은 하나만
    var c = certs[+b.getAttribute('data-i')] || {}, k = c.cert || {}, d = document.createElement('div');
    var img = function (v, cls, alt) { return /^data:image\//.test(v || '') ? '<img class="' + cls + '" src="' + esc(v) + '" alt="' + alt + '">' : ''; };
    d.className = 'lms-certview';
    d.innerHTML = '<div class="lms-certview__paper lms-certview__paper--' + (/^[ABC]$/.test(k.template) ? k.template : 'A') + '" role="dialog" aria-modal="true" aria-label="수료증"' + (/^#[0-9a-fA-F]{6}$/.test(k.color || '') ? ' style="--cc:' + k.color + '"' : '') + '>' + img(k.logo, 'lms-certview__logo', '로고') +
      '<p class="lms-certview__k">' + esc(k.title || '수 료 증') + '</p><p class="lms-certview__name">' + esc(c.name || '수강생') + '</p><p>' + esc(k.body || '위 사람은 아래 과정을 성실히 수료하였기에 이 증서를 드립니다.') + '</p><p class="lms-certview__course">' + esc(c.title) + '</p><p>' + day(c.doneDay || c.doneAt) + (c.no ? ' · 제 ' + esc(c.no) + ' 호' : '') + '</p>' +
      '<p class="lms-certview__org">' + esc(k.org || '시니어퓨처') + img(k.seal, 'lms-certview__seal', '직인') + '</p><div class="lms-certview__btns"><button type="button" class="lms-btn lms-btn--main" data-act="certpng">이미지 저장</button><button type="button" class="lms-btn" data-act="print">인쇄·PDF 저장</button><button type="button" class="lms-btn" data-act="certclose">닫기</button></div></div>';
    app.appendChild(d);
    certFrom = b;
    htmlClass('lms-cert-on', true); // 뒤 화면 스크롤 잠금 + 인쇄할 때 수료증만 나오게
    $('[data-act=certclose]', d).focus();
  }
  // 수료증을 그림(PNG) 파일로: 지금 창에 보이는 글자·로고·직인을 그대로 캔버스에 옮겨 그려요
  // shortcut: 템플릿 모양은 테두리·색 띠만 흉내 내요 · 카카오톡 안 브라우저는 파일 저장을 막을 수 있어요(그때는 인쇄 버튼)
  function certPng() {
    var paper = $('.lms-certview__paper'), cv = document.createElement('canvas'), x = cv.getContext('2d'), ps = paper.querySelectorAll('p'), rows = [], y = 125, look = getComputedStyle(paper), col = look.borderTopColor;
    var logo = $('.lms-certview__logo', paper), seal = $('.lms-certview__seal', paper), SIZE = [70, 48, 34, 44, 32, 40], i, j, ch, line, a;
    if ((logo && !logo.naturalWidth) || (seal && !seal.naturalWidth)) return alert('로고와 직인을 불러온 뒤 다시 시도해 주세요.');
    var pic = function (el, mw, mh, cx, top) { if (!el) return; var k = Math.min(mw / el.naturalWidth, mh / el.naturalHeight), w = el.naturalWidth * k; x.drawImage(el, cx - w / 2, top, w, el.naturalHeight * k); };
    if (logo) y += 165;
    for (i = 0; i < ps.length; i++) {
      ch = ps[i].textContent.split(''); line = '';
      var font = (i === 2 || i === 4 ? '400 ' : '700 ') + SIZE[i] + 'px ' + look.fontFamily, add = function () { rows.push([line, font, y, i === 0 || i === 3]); y += SIZE[i] * 1.55; line = ''; };
      x.font = font;
      for (j = 0; j < ch.length; j++) { if (x.measureText(line + ch[j]).width > (i === 5 && seal ? 820 : 1040)) add(); line += ch[j]; }
      add(); y += 60;
    }
    cv.width = 1320; cv.height = Math.ceil(y + 65);
    x.fillStyle = '#fff'; x.fillRect(0, 0, 1320, cv.height);
    x.strokeStyle = x.fillStyle = col; x.lineWidth = 5; x.strokeRect(32, 32, 1256, cv.height - 64);
    if (paper.className.indexOf('--B') > 0) x.fillRect(32, 32, 1256, 32);
    else { x.lineWidth = 2; x.strokeRect(48, 48, 1224, cv.height - 96); }
    x.textAlign = 'center'; x.textBaseline = 'top';
    for (i = 0; i < rows.length; i++) { x.font = rows[i][1]; x.fillStyle = rows[i][3] ? col : '#212124'; x.fillText(rows[i][0], 660, rows[i][2]); }
    pic(logo, 360, 120, 660, 112); pic(seal, 120, 120, 1150, rows[rows.length - 1][2] - 20);
    a = document.createElement('a'); a.download = '시니어퓨처-수료증.png'; a.href = cv.toDataURL('image/png');
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
  }
  function closeCert(quiet) {
    var d = $('.lms-certview');
    if (d) app.removeChild(d);
    htmlClass('lms-cert-on', false);
    if (d && !quiet && certFrom && document.body.contains(certFrom)) certFrom.focus();
    certFrom = null;
  }

  // ── 주소 → 화면 ──
  function route() {
    seq++;
    stopPlayer();
    closeCert(true);
    htmlClass('lms-noscroll', false);
    var h = location.hash.replace(/^#\/?/, '').split('/');
    if (!h[0]) { // 로그인하고 돌아왔으면 보려던 화면으로, 아니면 내 학습
      var to = ''; try { to = (memberCode() && sessionStorage.getItem(BACK)) || ''; } catch (e) {}
      location.replace(/^#\/\w/.test(to) ? to : '#/my'); return;
    }
    if (memberCode()) try { sessionStorage.removeItem(BACK); } catch (e) {}
    nav(h[0] === 'learn' || h[0] === 'quiz' ? 'my' : h[0]);
    if (h[0] === 'my') pageMy();
    else if (h[0] === 'courses') h[1] ? pageCourse(h[1]) : pageCourses();
    else if (h[0] === 'learn' && h[2]) pageLearn(h[1], h[2]);
    else if (h[0] === 'qna') pageQna();
    else if (h[0] === 'assignments') pageAssignments();
    else if (h[0] === 'quiz' && h[1]) pageQuiz(h[1]);
    else if (h[0] === 'certificates') pageCerts();
    else if (h[0] === 'teach') pageTeach();
    else location.replace('#/my');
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
  // 환경설정의 테마: 대표 색 · 콘텐츠 최대 너비 · 커스텀 CSS
  function theme() {
    var open = function (st, d) { st === 200 ? paint(st, d) : xhr('GET', '/student/config', null, null, paint); }; // 로그인 전(또는 로그인 실패)에는 색·너비만 받아요
    memberCode() ? api('GET', '/student/config', null, open) : open(0);
    function paint(st, d) {
      var th = (st === 200 && d.theme) || {}, col = th.color || '', k = 1;
      if (st === 200 && d.teach) { teach = true; nav(navCur); }
      if (/^#[0-9a-fA-F]{6}$/.test(col)) {
        app.style.setProperty('--o', col);
        app.style.setProperty('--on', lum(col) > 0.45 ? '#212124' : '#fff'); // 밝은 대표 색 위의 단추 글자는 검정
        if (col.toLowerCase() !== '#ff6f0f') { // 기본 주황은 글자용 진한 주황(#c94400)을 그대로 둬요. 다른 색은 흰 바탕 명암비 5 이상이 되게 어둡게
          while (k > 0.1 && 1.05 / (lum(mix(col, k, 0)) + 0.05) < 5) k -= 0.05;
          app.style.setProperty('--ot', mix(col, k, 0));
          app.style.setProperty('--tint', mix(col, 0.08, 255));
        }
      }
      if (/^#[0-9a-fA-F]{6}$/.test(th.bg || '')) { app.style.background = th.bg; app.style.borderImage = 'linear-gradient(' + th.bg + ',' + th.bg + ') fill 0 / 0 / 0 100vw'; } // 강의실 양옆 끝까지 칠해요(옆으로 넘침은 생기지 않아요)
      if (th.width) app.style.maxWidth = th.width === 'full' ? 'none' : th.width + 'px';
      if (th.css && !document.getElementById('sf-lms-theme')) { var s = document.createElement('style'); s.id = 'sf-lms-theme'; s.textContent = th.css; document.head.appendChild(s); }
    }
  }
  // 상품 화면: 이 상품의 강좌를 수강 중이면 구매 버튼 줄 대신 [수강하기] (런런 '상품 페이지 수강하기 버튼'과 같은 동작)
  function productButton() {
    if (!memberCode()) return;
    api('GET', '/student/product/' + (+CFG.product), null, function (st, d) {
      if (st !== 200 || !d.courseId || !(d.button || d.pending || d.startsAt)) return; // 승인 대기·개강 전에도 구매 버튼 대신 안내를 보여요(두 번 결제하지 않게)
      var put = function () {
        var box = document.querySelectorAll(CFG.buy || '.buy_btns');
        for (var i = 0; i < box.length; i++) {
          if (box[i].querySelector('.lms-go')) continue;
          var a = document.createElement('a');
          a.className = 'lms-go'; a.href = '/learn-run#/courses/' + d.courseId; a.textContent = d.button ? d.text || '수강하기' : d.startsAt ? opens(d) : '승인을 기다리고 있어요';
          box[i].classList.add('lms-enrolled'); box[i].appendChild(a);
        }
      };
      put(); setTimeout(put, 1500); setTimeout(put, 4000); // 아임웹이 버튼 줄을 늦게 그리는 경우
    });
  }
  function start() {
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
    app.addEventListener('click', function (e) {
      var t = e.target.closest ? e.target.closest('[data-act]') : null;
      var mf = e.target.closest ? e.target.closest('.lms-files a') : null;
      var gl = e.target.closest ? e.target.closest('.lms-gnb__link') : null;
      if (gl && gl.getAttribute('href') === location.hash) { e.preventDefault(); return route(); } // 지금 메뉴를 다시 누르면 새로 읽어요
      if (e.target.className === 'lms-certview') return closeCert(); // 수료증 바깥을 누르면 닫혀요
      if (mf) { // 자료를 열어 본 기록 + 올린 파일이면 받은 주소로 새 창을 열어요(창은 누른 순간에 먼저 열어야 막히지 않아요)
        var isFile = mf.getAttribute('data-file'), w = isFile ? window.open('', '_blank') : null;
        if (isFile) e.preventDefault();
        api('POST', '/student/courses/' + mf.getAttribute('data-c') + '/materials', { title: mf.textContent }, function (st, d) {
          if (!isFile) return;
          if (st === 200 && d.url) { if (w) w.location = d.url; else location.href = d.url; } // 새 창이 막히면 이 창에서 열어요
          else { if (w) w.close(); alert(d.error || '자료를 열지 못했어요. 잠시 뒤 다시 시도해 주세요.'); }
        });
        return;
      }
      if (!t) return;
      var a = t.getAttribute('data-act'), id = t.getAttribute('data-id'), s0 = seq;
      if (a === 'answer' || a === 'cedit') return editBox(t, a, id);
      if (a === 'panel') return panel(t.getAttribute('data-panel'));
      if (a === 'addlink') { // 숨겨 둔 링크 칸을 하나씩 보여요
        var hid = t.parentNode.querySelectorAll('[data-f=link][hidden]');
        hid[0].hidden = false; hid[0].focus();
        if (hid.length < 2) t.parentNode.removeChild(t);
        return;
      }
      if (a === 'pics') { // 첨부 사진: 누를 때마다 새 주소를 받아 그 자리에 펼쳐요
        var pics = t.parentNode, pn = +t.getAttribute('data-n'), pic = function (n) {
          api('GET', '/student/comments/' + id + '/image?n=' + n, null, function (st, d) {
            if (st !== 200) { t.disabled = false; return alert(d.error || '사진을 열지 못했어요. 잠시 뒤 다시 시도해 주세요.'); }
            var im = document.createElement('img'); im.alt = '첨부 사진 ' + (n + 1); im.src = d.url; pics.appendChild(im);
            n + 1 < pn ? pic(n + 1) : pics.removeChild(t);
          });
        };
        while (pics.lastChild !== t) pics.removeChild(pics.lastChild);
        t.disabled = true;
        return pic(0);
      }
      if (a === 'cdel' || a === 'adel') {
        if (!window.confirm(a === 'adel' ? '답변을 삭제하시겠습니까?' : '이 글을 지울까요?')) return;
        return api('POST', '/student/comments/' + id + (a === 'adel' ? '/answer' : '/delete'), a === 'adel' ? { remove: true } : {}, function (st, d) {
          if (st !== 200) return alert(d.error || '지우지 못했어요. 잠시 뒤 다시 시도해 주세요.');
          if (s0 === seq) loadComments();
        });
      }
      if (a === 'grade') { // 과제 확인: 점수(문제가 있는 과제) 또는 통과·다시 내기 + 한마디
        var gb = {}, mx = t.getAttribute('data-max');
        if (mx) { var sc = window.prompt('점수 (0 ~ ' + mx + '점). 합격 기준 이상이면 통과, 아니면 다시 내기로 바뀌어요'); if (sc === null || !/\d/.test(sc)) return; gb.score = sc; } else gb.status = t.getAttribute('data-s');
        var fb = window.prompt('수강생에게 남길 한마디 (비워도 돼요)', t.getAttribute('data-fb') || ''); if (fb === null) return; gb.feedback = fb;
        return api('POST', '/student/teach/submissions/' + id, gb, function (st, d) { if (st !== 200) return alert(d.error || '저장하지 못했어요.'); if (s0 === seq) pageTeach(true); });
      }
      if (a === 'tfile') { // 창은 누른 순간에 먼저 열어야 막히지 않아요
        var tw = window.open('', '_blank');
        return api('GET', '/student/teach/file?path=' + encodeURIComponent(t.getAttribute('data-p')), null, function (st, d) {
          if (st === 200 && d.url) { if (tw) tw.location = d.url; else location.href = d.url; }
          else { if (tw) tw.close(); alert(d.error || '파일을 열지 못했어요.'); }
        });
      }
      if (a === 'apply' || a === 'sync') { // 수강 신청 · 결제 다시 확인(이 회원의 주문·그룹을 서버가 바로 다시 맞춰요)
        t.disabled = true;
        return api('POST', a === 'sync' ? '/student/sync' : '/student/courses/' + id + '/apply', {}, function (st, d) {
          if (st !== 200) { t.disabled = false; return alert(d.error || (a === 'sync' ? '확인하지 못했어요.' : '신청하지 못했어요.') + ' 잠시 뒤 다시 시도해 주세요.'); }
          if (s0 === seq) route();
        });
      }
      if (a === 'reload') route();
      else if (a === 'sheet') sheet();
      else if (a === 'replay' && player) { player.setCurrentTime(0); player.play(); }
      else if (a === 'resume' && player) player.play();
      else if (a === 'cert') showCert(t);
      else if (a === 'certclose') closeCert();
      else if (a === 'certpng') certPng();
      else if (a === 'print') window.print();
    });
    // 떠 있는 창(수료증·휴대폰 커리큘럼 시트): Esc 로 닫고, Tab 은 창 안에서만 돌아요
    document.addEventListener('keydown', function (e) {
      var k = e.key || e.keyCode, cert = $('.lms-certview'), box = cert || ($('.lms-learn.is-sheet') ? $('.lms-side') : null), f, on = document.activeElement;
      if ((k === 'Enter' || k === 13) && e.target.tagName === 'INPUT' && e.target.closest && e.target.closest('.lms-taskform')) return e.preventDefault(); // 과제 칸에서 Enter 로 바로 제출되지 않게
      if (!box) return;
      if (k === 'Escape' || k === 'Esc' || k === 27) return cert ? closeCert() : sheet(false);
      if (k !== 'Tab' && k !== 9) return;
      f = box.querySelectorAll('a[href],button');
      if (!f.length) return;
      if (!box.contains(on) || (!e.shiftKey && on === f[f.length - 1])) { e.preventDefault(); f[0].focus(); }
      else if (e.shiftKey && on === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
    });
    app.addEventListener('input', function (e) {
      if (e.target.getAttribute('data-act') !== 'find') return;
      findQ = e.target.value.replace(/^\s+|\s+$/g, '');
      applyFind();
    });
    app.addEventListener('change', function (e) {
      var a = e.target.getAttribute('data-act');
      if (a === 'filter') { filter = e.target.value; pageCourses(true); }
      if (a === 'photos') photoNote(e.target);
    });
    function photoNote(i) { $('span', i.parentNode.parentNode).textContent = '사진 ' + i.files.length + '/3장 · 장당 최대 10MB'; }
    // 파일은 서버가 내준 올리기 주소로 저장소에 바로 보내고(여러 개면 하나씩 차례로), 다 올라가면 ok(파일 이름들)을 불러요
    function upload(path, files, ok, oops) {
      var paths = [], up = function (k) {
        if (k >= files.length) return ok(paths);
        var file = files[k];
        api('POST', path, { name: file.name, type: file.type, size: file.size }, function (st, d) {
          if (st !== 200) return oops(d.error);
          var x = new XMLHttpRequest();
          x.open('PUT', d.url, true);
          x.setRequestHeader('content-type', file.type);
          x.onreadystatechange = function () { if (x.readyState !== 4) return; if (x.status >= 200 && x.status < 300) { paths.push(d.file); up(k + 1); } else oops('파일을 올리지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.'); };
          x.send(file);
        });
      };
      up(0);
    }
    app.addEventListener('submit', function (e) {
      var f = e.target, s0 = seq;
      if (f.classList.contains('lms-taskform')) {
        e.preventDefault();
        var tb = $('button[type=submit]', f), fi = $('input[type=file]', f), files = fi && fi.files ? fi.files : [], aid = f.getAttribute('data-id'), les1 = f.closest('[data-box]') ? state.lesson : '', le = f.querySelectorAll('[data-f=link]'), links = [], tq = f.querySelectorAll('.lms-tq'), answers = [], n, el;
        for (n = 0; n < tq.length; n++) {
          el = tq[n].getAttribute('data-type') === 'choice' ? tq[n].querySelector('input:checked') : tq[n].querySelector('input,textarea');
          if (!el || !String(el.value).replace(/\s/g, '')) return alert((n + 1) + '번 문제에 답해 주세요.');
          answers.push(el.value);
        }
        for (n = 0; n < le.length; n++) links.push(le[n].value.replace(/^\s+|\s+$/g, ''));
        if (files.length > +f.getAttribute('data-photos')) return alert('파일은 ' + f.getAttribute('data-photos') + '개까지 올릴 수 있어요.');
        var oops = function (m) { tb.disabled = false; alert(m || '제출하지 못했어요. 잠시 뒤 다시 시도해 주세요.'); };
        tb.disabled = true;
        return upload('/student/assignments/' + aid + '/upload', files, function (paths) { // 파일을 새로 안 고르면 file 을 비워 보내요 → 서버가 먼저 올린 파일을 그대로 둬요
          api('POST', '/student/assignments/' + aid, { body: $('[data-f=body]', f).value, links: links, file: paths.join('\n'), answers: answers }, function (st, d) {
            if (st !== 200) return oops(d.error);
            if (s0 === seq) pageAssignments(aid, les1);
          });
        }, oops);
      }
      if (f.classList.contains('lms-quiz')) {
        e.preventDefault();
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
              (left ? '<p>남은 과제를 내면 수료증이 나와요.</p><a class="lms-btn lms-btn--main" href="#/assignments">내 과제 보기</a>' : '<a class="lms-btn lms-btn--main" href="#/certificates">내 수료증 보기</a>') +
              '<a class="lms-btn" href="#/courses/' + cid + '">강좌로 돌아가기</a></div>');
          });
        });
      }
      if (!f.classList.contains('lms-composer')) return;
      e.preventDefault();
      var ta = $('textarea', f), kind = f.getAttribute('data-kind'), text = ta.value.replace(/^\s+|\s+$/g, ''), les = state.lesson;
      if (!text || !les) return;
      var btn = $('button', f), edit = f.getAttribute('data-edit'), eid = f.getAttribute('data-id'), ph = $('input[type=file]', f);
      if (ph && ph.files.length > 3) return alert('사진은 3장까지 올릴 수 있어요.');
      btn.disabled = true;
      if (edit) return api(edit === 'answer' ? 'POST' : 'PATCH', '/student/comments/' + eid + (edit === 'answer' ? '/answer' : ''), edit === 'answer' ? { answer: text } : { body: text }, function (st, d) {
        btn.disabled = false;
        if (st !== 200) return alert(d.error || '저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.');
        if (s0 === seq) loadComments();
      });
      var no = function (m) { btn.disabled = false; alert(m || '등록하지 못했어요. 잠시 뒤 다시 시도해 주세요.'); };
      upload('/student/lessons/' + les + '/comments/image', ph.files, function (paths) {
        api('POST', '/student/lessons/' + les + '/comments', { body: text, kind: kind, images: paths }, function (st, list) {
          if (st !== 200) return no(list.error);
          btn.disabled = false; ta.value = ph.value = ''; photoNote(ph); comments(les, kind, list);
        });
      }, no);
    });
    window.addEventListener('hashchange', route);
    window.addEventListener('pagehide', saveLeaving);
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden') saveLeaving(); });
    route();
    theme();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
