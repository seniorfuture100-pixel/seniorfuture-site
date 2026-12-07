/* 시니어퓨처 자체 강의실 화면 (/learn-run 에서만 불러와요). 옛 브라우저용 ES5 문법.
   설정: window.SF_LMS = { api: '서버 주소' }  · 화면 구성은 docs/자체LMS/01-런런-분석.md 의 화면 목록과 1:1.
   상품 화면(/shop_view)에서는 SF_LMS.product = 상품 번호 로 불러와, 수강 중인 회원에게 구매 대신 [수강하기]만 보여 줘요.
   화면 주소: #/my 내 학습 · #/courses 강좌목록 · #/courses/ID · #/learn/강좌ID/레슨ID · #/qna · #/assignments · #/quiz/강좌ID · #/certificates */
(function () {
  var CFG = window.SF_LMS || {};
  if (!CFG.api || window.__sfLms) return;
  window.__sfLms = 1;
  var API = CFG.api.replace(/\/$/, ''), TOK = 'sf_lms_tok';
  var app, view, player, saver, state = { watched: 0, last: -1, pos: 0, dur: 0, lesson: null };

  // ── 도구 ──
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function $(sel, root) { return (root || app).querySelector(sel); }
  function mins(sec) { sec = +sec || 0; return sec < 60 ? (sec ? sec + '초' : '') : Math.round(sec / 60) + '분'; }
  function day(iso) { return iso ? String(iso).slice(0, 10).replace(/-/g, '.') : ''; }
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
  function xhr(method, path, body, token, cb) {
    var x = new XMLHttpRequest();
    x.open(method, API + path, true);
    x.setRequestHeader('content-type', 'application/json');
    if (token) x.setRequestHeader('authorization', 'Bearer ' + token);
    x.onreadystatechange = function () {
      if (x.readyState !== 4) return;
      var d = null; try { d = JSON.parse(x.responseText); } catch (e) {}
      cb(x.status, d || {});
    };
    x.send(body ? JSON.stringify(body) : null);
  }
  function login(cb) {
    var code = memberCode();
    if (!code) return cb(false);
    xhr('POST', '/auth/session', { memberCode: code }, null, function (st, d) {
      if (st !== 200) return cb(false);
      try { sessionStorage.setItem(TOK, code + '|' + d.token); } catch (e) {}
      cb(d.token);
    });
  }
  function token() {
    var v = ''; try { v = sessionStorage.getItem(TOK) || ''; } catch (e) {}
    var i = v.indexOf('|');
    return i > 0 && v.slice(0, i) === memberCode() ? v.slice(i + 1) : ''; // 다른 회원으로 바꿔 로그인하면 새로 받아요
  }
  // 서버 부르기: 토큰이 없거나 만료면 한 번 다시 로그인
  function api(method, path, body, cb, retried) {
    var t = token();
    if (!t) return retried ? cb(401, {}) : login(function (ok) { ok ? api(method, path, body, cb, true) : cb(401, {}); });
    xhr(method, path, body, t, function (st, d) {
      if (st === 401 && !retried) { try { sessionStorage.removeItem(TOK); } catch (e) {} return api(method, path, body, cb, true); }
      cb(st, d);
    });
  }
  function fail(st, d) {
    if (st === 401) return set('<div class="lms-empty"><p class="lms-empty__t">로그인이 필요해요</p><p>강의실은 로그인한 뒤에 볼 수 있어요.</p><a class="lms-btn lms-btn--main" href="/login?back_url=' + encodeURIComponent(btoa('/learn-run')) + '">로그인하기</a></div>');
    set('<div class="lms-empty"><p class="lms-empty__t">화면을 불러오지 못했어요</p><p>' + esc(d.error || '잠시 뒤 다시 시도해 주세요.') + '</p><button type="button" class="lms-btn" data-act="reload">다시 시도</button></div>');
  }
  function set(html) { view.innerHTML = html; window.scrollTo(0, Math.max(0, app.getBoundingClientRect().top + window.pageYOffset - 80)); }
  function loading() { view.innerHTML = '<div class="lms-loading" role="status">불러오는 중이에요…</div>'; }

  // ── 위 메뉴 (런런과 같은 순서) ──
  var MENU = [['courses', '강좌목록'], ['my', '내 학습'], ['qna', '내 Q&A'], ['assignments', '내 과제'], ['certificates', '내 수료증']];
  var teach = false, navCur = ''; // 강사·조교·관리자로 등록된 회원에게만 '강의 관리' 메뉴가 보여요
  function nav(cur) {
    var h = '', M = teach ? MENU.concat([['teach', '강의 관리']]) : MENU;
    navCur = cur;
    for (var i = 0; i < M.length; i++) h += '<a class="lms-gnb__link' + (M[i][0] === cur ? ' is-active' : '') + '" href="#/' + M[i][0] + '"' + (M[i][0] === cur ? ' aria-current="page"' : '') + '>' + M[i][1] + '</a>';
    $('.lms-gnb').innerHTML = h;
  }
  function thumb(c) {
    return c.thumb ? '<img class="lms-thumb" src="' + esc(c.thumb) + '" alt="" loading="lazy">' : '<div class="lms-thumb lms-thumb--none" aria-hidden="true"><span>' + esc(c.title) + '</span></div>';
  }
  function bar(pct) { return '<div class="lms-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + pct + '"><i style="width:' + pct + '%"></i></div>'; }

  function badge(c) { return '<span class="lms-chip' + (c.enrolled ? ' is-on' : '') + '">' + (c.staffView ? '운영진 열람' : c.enrolled ? '수강 중' : c.pending ? '승인 대기' : '수강 전') + '</span>'; }
  // 아직 수강 전인 사람에게 보여 줄 안내(승인 대기 · 정원 마감 · 기간 끝 · 신청하기)
  function join(c, no) {
    if (c.pending) return '<p class="lms-meta">신청이 접수됐어요. 관리자 승인 뒤 수강이 시작돼요.</p>';
    if (c.full) return '<p class="lms-meta">정원이 모두 찼어요.</p>';
    if (c.apply) return '<button type="button" class="lms-btn lms-btn--main" data-act="apply" data-id="' + esc(c.id) + '">수강 신청</button>';
    return (c.expired ? '<p class="lms-meta">수강 기간이 끝났어요. 다시 신청하면 이어서 볼 수 있어요.</p>' : '') + buyLink(no);
  }
  // 수료까지 남은 것(수료 시험·과제가 있는 강좌만 보여요)
  function finishBox(c) {
    var f = c.finish, h = '';
    if (!f || (f.quiz === 'none' && !f.tasks)) return '';
    if (f.done) return '<p class="lms-finish is-done">' + ico('check') + '수료했어요. <a href="#/certificates">수료증 보기</a></p>';
    if (f.quiz !== 'none') h += '<li>' + (f.quiz === 'passed' ? '수료 시험 통과' : f.lessonsDone ? '<a class="lms-btn" href="#/quiz/' + c.id + '">수료 시험 보기</a>' : '수료 시험 — 모든 강의를 본 뒤 볼 수 있어요') + '</li>';
    if (f.tasks) h += '<li>' + (f.tasksLeft ? '<a href="#/assignments">과제 ' + f.tasksLeft + '개 남음</a>' : '과제 제출 완료') + '</li>';
    return '<div class="lms-finish"><b>수료까지</b><ul>' + h + '</ul></div>';
  }

  // ── 내 학습 ──
  function pageMy() {
    loading();
    api('GET', '/student/me/courses', null, function (st, list) {
      if (st !== 200) return fail(st, list);
      if (!list.length) return set('<h1 class="lms-h1">내 학습</h1><aside class="lms-guide"><p><strong>구매한 강의가 보이지 않나요?</strong></p><p>구매 목록에서 신청·결제 상태를 확인해 주세요. 결제가 완료됐는데도 강의가 없으면 고객센터로 문의해 주세요.</p><nav><a href="/shop_mypage/?sf=room">구매 목록 확인</a><a href="/help#faq">이용 안내</a><a href="#/courses">강좌 목록 보기</a></nav></aside>');
      var done = 0, h = '';
      for (var i = 0; i < list.length; i++) {
        var c = list[i]; if (c.percent === 100) done++;
        h += '<article class="lms-mycard">' + thumb(c) + '<div class="lms-mycard__body"><h2 class="lms-card__title">' + esc(c.title) + '</h2>' +
          '<p class="lms-meta">레슨 ' + c.lessonCount + '개 중 ' + c.doneCount + '개 완료' + (c.endsAt ? ' · ' + day(c.endsAt) + '까지' : '') + '</p>' +
          '<div class="lms-barrow">' + bar(c.percent) + '<span class="lms-pct">' + c.percent + '%</span></div>' +
          (c.resumeLessonId ? '<a class="lms-btn' + (i === 0 ? ' lms-btn--main' : '') + '" href="#/learn/' + c.id + '/' + c.resumeLessonId + '">' + ico('play') + (c.percent === 0 ? '학습 시작' : c.percent === 100 ? '다시 보기' : '이어보기') + '</a>' : '<p class="lms-meta">영상이 곧 올라와요.</p>') + finishBox(c) +
          '</div></article>';
      }
      set('<h1 class="lms-h1">내 학습</h1><p class="lms-stats">수강 중 <b>' + (list.length - done) + '</b> · 완료 <b>' + done + '</b></p><div class="lms-mylist">' + h + '</div>');
    });
  }

  // ── 강좌목록 ──
  var filter = 'all';
  function pageCourses() {
    loading();
    api('GET', '/student/courses', null, function (st, list) {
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
        '<label class="lms-select"><span class="lms-sr">강좌 고르기</span><select data-act="filter"><option value="all">전체</option><option value="on">수강 중</option><option value="off">수강 전</option>' + opts + '</select></label>' +
        '<label class="lms-find__q"><span class="lms-sr">강좌 검색</span><input type="search" data-act="find" placeholder="강좌 검색" autocomplete="off">' + ico('search') + '</label></div>' +
        (h || '<div class="lms-empty"><p>해당하는 강좌가 없어요.</p></div>'));
      $('select', view).value = filter;
    });
  }

  // ── 강좌 상세 ──
  function curriculum(c, curId) {
    var h = '';
    for (var i = 0; i < c.lessons.length; i++) {
      var l = c.lessons[i], open = (c.enrolled || l.preview) && !l.locked;
      h += '<li><a class="lms-lesson' + (l.id === curId ? ' is-current' : '') + '" href="#/learn/' + c.id + '/' + l.id + '"><span class="lms-lesson__no">' + (i + 1) + '</span>' +
        '<span class="lms-lesson__name">' + esc(l.title) + (l.id === curId ? '<em>재생중</em>' : '') + '</span>' +
        '<span class="lms-lesson__time">' + mins(l.duration) + '</span>' +
        '<span class="lms-lesson__state">' + (l.done ? ico('check') + '<span class="lms-sr">완료</span>' : open ? '' : ico('lock') + '<span class="lms-sr">잠김</span>') + '</span></a></li>';
    }
    return '<ol class="lms-lessons">' + h + '</ol>';
  }
  function buyLink(no) { return no ? '<a class="lms-btn lms-btn--main" href="/shop_view/?idx=' + (+no) + '">수강 신청하기</a>' : ''; }
  function pageCourse(id) {
    loading();
    api('GET', '/student/courses/' + id, null, function (st, c) {
      if (st !== 200) return fail(st, c);
      set('<p class="lms-crumb"><a href="/" aria-label="홈">' + ico('home') + '</a> › <a href="#/courses">강좌 목록</a> ›</p>' +
        '<div class="lms-detail">' + thumb(c) + '<div>' + badge(c) + '<h1 class="lms-h1">' + esc(c.title) + '</h1>' +
        (c.summary ? '<p class="lms-desc">' + esc(c.summary) + '</p>' : '') +
        (c.enrolled ? '<div class="lms-barrow">' + bar(c.percent) + '<span class="lms-pct">' + c.percent + '%</span></div>' + (c.endsAt ? '<p class="lms-meta">수강 기간: ' + day(c.endsAt) + '까지</p>' : '') +
          (c.resumeLessonId ? '<a class="lms-btn lms-btn--main" href="#/learn/' + c.id + '/' + c.resumeLessonId + '">' + ico('play') + (c.percent === 0 ? '학습 시작' : '이어보기') + '</a>' : '') + finishBox(c) : (c.capacity ? '<p class="lms-meta">정원 ' + c.capacity + '명</p>' : '') + join(c, c.productNo)) +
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
  // claim: 재생을 누른 순간 '이 기기에서 봐요'라고 알려요
  function save(claim) {
    claim = claim === true;
    if (!state.lesson || (state.last < 0 && !claim)) return;
    api('POST', '/student/progress', { lessonId: state.lesson, position: Math.floor(state.pos), watched: Math.floor(state.watched), duration: Math.floor(state.dur), device: device(), claim: claim }, function (st, d) {
      if (st === 409 && d.elsewhere) { // 다른 기기가 재생을 시작했어요 → 여기는 멈춰요
        if (player) player.pause();
        var o = $('.lms-video__else'); if (o) o.hidden = false;
        return;
      }
      if (st === 200 && d.done) { var c = $('.lms-lesson.is-current .lms-lesson__state'); if (c && !c.innerHTML) c.innerHTML = ico('check'); }
    });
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
    s.onerror = function () { var b = $('.lms-video'); if (b) b.innerHTML = '<div class="lms-video__msg"><p>영상을 불러오지 못했어요.</p><p>인터넷 연결을 확인하고 다시 시도해 주세요.</p></div>'; };
    document.head.appendChild(s);
  }
  var ROLE_N = { instructor: '강사', ta: '조교', admin: '관리자' };
  function comments(lessonId, kind, list) {
    var mine = [], h = '';
    for (var i = 0; i < list.length; i++) if (list[i].kind === kind) mine.push(list[i]);
    for (i = 0; i < mine.length; i++) h += '<li class="lms-post"><p class="lms-post__who">' + esc(mine[i].name) + (mine[i].mine ? ' (나)' : '') + (ROLE_N[mine[i].role] ? ' <span class="lms-chip is-on">' + ROLE_N[mine[i].role] + '</span>' : '') + ' · ' + day(mine[i].at) + '</p><p>' + esc(mine[i].body) + '</p>' + (mine[i].answer ? '<p class="lms-post__ans"><b>답변</b> ' + esc(mine[i].answer) + '</p>' : '') + (kind === 'qa' && state.staff ? '<button type="button" class="lms-btn" data-act="answer" data-id="' + mine[i].id + '">' + (mine[i].answer ? '답변 고치기' : '답변 쓰기') + '</button>' : '') + '</li>';
    var box = $('[data-box="' + kind + '"]');
    $('summary b', box).textContent = '(' + mine.length + ')';
    $('.lms-posts', box).innerHTML = h || '<li class="lms-meta">' + (kind === 'qa' ? '아직 질문이 없어요.' : '아직 댓글이 없어요.') + '</li>';
  }
  function pageLearn(courseId, lessonId) {
    loading();
    api('GET', '/student/courses/' + courseId, null, function (st, c) {
      if (st !== 200) return fail(st, c);
      api('GET', '/student/lessons/' + lessonId, null, function (st2, l) {
        if (st2 === 403 && l.seq) return set('<div class="lms-empty lms-locked">' + ico('lock') + '<p class="lms-empty__t">앞 강의를 먼저 끝내 주세요</p><p>이 강좌는 순서대로 듣는 강좌예요.</p><a class="lms-btn lms-btn--main" href="#/courses/' + l.id + '">강좌로 돌아가기</a></div>');
        if (st2 === 403 && l.locked) return set('<div class="lms-empty lms-locked">' + ico('lock') + '<p class="lms-empty__t">' + (l.pending ? '승인을 기다리고 있어요' : l.expired ? '수강 기간이 끝났어요' : '수강 등록이 필요합니다') + '</p>' + (l.pending || l.expired || l.full ? '' : '<p>' + esc(l.courseTitle || c.title) + ' 강좌를 신청하면 바로 볼 수 있어요.</p>') + join(l, l.productNo) + '<a class="lms-btn" href="#/my">내 학습으로</a></div>');
        if (st2 !== 200) return fail(st2, l);
        var idx = 0; for (var i = 0; i < c.lessons.length; i++) if (c.lessons[i].id === lessonId) idx = i;
        var prev = c.lessons[idx - 1], next = c.lessons[idx + 1];
        var inapp = /KAKAOTALK|NAVER\(inapp|Instagram|FBAN|FBAV|Line\//i.test(navigator.userAgent);
        set('<div class="lms-learn"><div class="lms-learn__main">' +
          '<div class="lms-learn__head"><div><h1 class="lms-lesson-title">' + esc(l.title) + '</h1><p class="lms-meta">' + (l.duration ? '총 ' + mins(l.duration) : esc(c.title)) + '</p></div>' +
          '<button type="button" class="lms-iconbtn lms-sheet-open" data-act="sheet" aria-label="커리큘럼 열기">' + ico('list') + '</button></div>' +
          '<div class="lms-video"><div class="lms-video__frame"></div><div class="lms-video__end" hidden><p>영상이 종료되었습니다</p><div><button type="button" class="lms-btn lms-btn--main" data-act="replay">다시 보기</button>' + (next ? '<a class="lms-btn" href="#/learn/' + c.id + '/' + next.id + '">다음 강의</a>' : '') + '</div></div><div class="lms-video__end lms-video__else" hidden><p>다른 기기에서 재생 중입니다</p><p>한 계정은 한 기기에서만 볼 수 있어요.</p><div><button type="button" class="lms-btn lms-btn--main" data-act="resume">여기서 계속 보기</button></div></div></div>' +
          (inapp ? '<p class="lms-tip">영상이 나오지 않으면 오른쪽 위 메뉴에서 <b>다른 브라우저(크롬·사파리)로 열기</b>를 눌러 주세요.</p>' : '') +
          '<div class="lms-pager">' + (prev ? '<a class="lms-btn" href="#/learn/' + c.id + '/' + prev.id + '">이전 강의</a>' : '<span></span>') + (next ? '<a class="lms-btn" href="#/learn/' + c.id + '/' + next.id + '">다음 강의</a>' : '') + '</div>' +
          (l.summary ? '<section class="lms-intro"><h2 class="lms-h3">강의 소개</h2><p>' + esc(l.summary) + '</p></section>' : '') + materials(c, lessonId) +
          box('comment', '댓글', '댓글을 남겨 주세요') + box('qa', 'Q&A', '궁금한 점을 적어 주세요') +
          '</div><aside class="lms-side" aria-label="커리큘럼"><div class="lms-side__head"><h2 class="lms-sheet-title">커리큘럼</h2><button type="button" class="lms-iconbtn lms-sheet-close" data-act="sheet" aria-label="닫기">✕</button></div>' + curriculum(c, lessonId) + '</aside><div class="lms-dim" data-act="sheet"></div></div>');
        state = { watched: l.watched || 0, last: -1, pos: l.position || 0, dur: l.duration || 0, lesson: lessonId, staff: !!l.staff };
        api('GET', '/student/lessons/' + lessonId + '/comments', null, function (s3, list) { if (s3 === 200) { comments(lessonId, 'comment', list); comments(lessonId, 'qa', list); } });
        if (!l.vimeoId) { $('.lms-video__frame').innerHTML = '<div class="lms-video__msg"><p>영상이 곧 올라와요.</p></div>'; return; }
        sdk(function () {
          if (state.lesson !== lessonId) return; // 그새 다른 화면으로 갔어요
          player = new window.Vimeo.Player($('.lms-video__frame'), { id: l.vimeoId, responsive: true, title: false, byline: false, portrait: false });
          player.ready().then(function () { if (l.position > 5 && !l.done) player.setCurrentTime(l.position); }, function () {
            var f = $('.lms-video__frame'); if (f) f.innerHTML = '<div class="lms-video__msg"><p>영상을 재생할 수 없어요.</p><p>다른 브라우저(크롬·사파리)로 열거나 잠시 뒤 다시 시도해 주세요.</p></div>';
          });
          player.on('timeupdate', function (d) { tick(d.seconds, d.duration); });
          player.on('seeked', function (d) { state.last = d.seconds; });
          player.on('pause', save);
          player.on('ended', function () { save(); var e = $('.lms-video__end'); if (e) e.hidden = false; });
          player.on('play', function () { var e = view.querySelectorAll('.lms-video__end'); for (var k = 0; k < e.length; k++) e[k].hidden = true; save(true); });
          saver = setInterval(save, 10000);
        });
      });
    });
    function box(kind, label, hint) {
      return '<details class="lms-acc" data-box="' + kind + '"><summary>' + label + ' <b>(0)</b>' + ico('down') + '</summary><ul class="lms-posts"></ul>' +
        '<form class="lms-composer" data-kind="' + kind + '"><label class="lms-sr" for="lms-in-' + kind + '">' + hint + '</label><textarea id="lms-in-' + kind + '" maxlength="1000" rows="2" placeholder="' + hint + '"></textarea><button type="submit" class="lms-btn lms-btn--main">등록</button></form></details>';
    }
  }

  // ── 내 Q&A · 내 과제 · 내 수료증 ──
  function pageQna() {
    loading();
    api('GET', '/student/qna', null, function (st, list) {
      if (st !== 200) return fail(st, list);
      var h = '';
      for (var i = 0; i < list.length; i++) h += '<li class="lms-post"><p class="lms-post__who"><a href="#/learn/' + list[i].courseId + '/' + list[i].lessonId + '">' + esc(list[i].lesson) + '</a> · ' + day(list[i].at) + '</p><p>' + esc(list[i].body) + '</p>' + (list[i].answer ? '<p class="lms-post__ans"><b>답변</b> ' + esc(list[i].answer) + '</p>' : '<p class="lms-meta">답변을 기다리고 있어요.</p>') + '</li>';
      set('<h1 class="lms-h1">내 Q&A</h1>' + (h ? '<ul class="lms-posts lms-posts--page">' + h + '</ul>' : '<div class="lms-empty"><p>남긴 질문이 없어요.</p><p>강의 화면 아래 Q&A 에서 질문할 수 있어요.</p></div>'));
    });
  }
  var TASK_STATE = { submitted: '제출함 · 확인을 기다리고 있어요', passed: '통과', returned: '다시 내 주세요' };
  function pageAssignments() {
    loading();
    api('GET', '/student/assignments', null, function (st, list) {
      if (st !== 200) return fail(st, list);
      var h = '';
      for (var i = 0; i < list.length; i++) {
        var a = list[i], s = a.submission, done = s && s.status === 'passed', qs = a.questions || [], qh = '', j, k, q, old;
        for (j = 0; j < qs.length; j++) {
          q = qs[j]; old = s && s.answers ? s.answers[j] || '' : '';
          qh += '<fieldset class="lms-q lms-tq" data-type="' + q.type + '"><legend>' + (j + 1) + '. ' + esc(q.q) + ' (' + q.points + '점)</legend>';
          if (q.type === 'choice') for (k = 0; k < q.options.length; k++) qh += '<label><input type="radio" name="t' + i + 'q' + j + '" value="' + k + '"' + (old === String(k) ? ' checked' : '') + '> ' + esc(q.options[k]) + '</label>';
          else if (q.type === 'short') qh += '<input type="text" maxlength="200" aria-label="' + (j + 1) + '번 답" value="' + esc(old) + '">';
          else qh += '<textarea rows="5" maxlength="3000" aria-label="' + (j + 1) + '번 답">' + esc(old) + '</textarea>';
          qh += '</fieldset>';
        }
        h += '<li class="lms-post lms-task"><p class="lms-post__who">' + esc(a.course) + (a.lesson ? ' · ' + esc(a.lesson) : '') + '</p><h2 class="lms-card__title">' + esc(a.title) + '</h2>' + (a.body ? '<p class="lms-task__body">' + esc(a.body) + '</p>' : '') + (a.dueAt ? '<p class="lms-meta">마감 ' + day(a.dueAt) + (s && s.late ? ' · 마감 뒤에 제출했어요(지각)' : '') + '</p>' : '') +
          (s ? '<p class="lms-chip' + (done ? ' is-on' : '') + '">' + TASK_STATE[s.status] + '</p>' + (s.score !== null && s.score !== undefined && a.total && a.grade !== 'pf' ? '<p class="lms-meta">점수 ' + s.score + ' / ' + a.total + '점 · 합격 ' + a.pass + '점 이상</p>' : '') + (s.feedback ? '<p class="lms-post__ans"><b>강사 한마디</b> ' + esc(s.feedback) + '</p>' : '') : (qs.length ? '<p class="lms-meta">' + qs.length + '문제 · 만점 ' + a.total + '점 · 합격 ' + a.pass + '점 이상</p>' : '')) +
          (done ? '<p>' + esc(s.body) + '</p>' : a.closed ? '<p class="lms-meta">마감이 지나 제출할 수 없어요.</p>' : '<form class="lms-taskform" data-id="' + a.id + '" data-photos="' + (a.photos === 0 ? 0 : a.photos || 1) + '"><label for="lms-task-' + i + '">' + (qs.length ? '하고 싶은 말(선택)' : a.kind === 'link' || a.kind === 'photo' ? '설명(선택)' : '내용') + '</label><textarea id="lms-task-' + i + '" rows="4" maxlength="5000">' + esc(s ? s.body : '') + '</textarea>' +
            '<label for="lms-link-' + i + '">' + (a.kind === 'photo' ? '사진·파일 주소 — 구글 드라이브 등에 올린 뒤 공유 주소를 붙여 넣어 주세요' : a.kind === 'link' ? '링크 — 문서·블로그 주소 (링크나 파일 중 하나)' : '링크(선택) — 문서·블로그 주소') + '</label><input id="lms-link-' + i + '" type="url" inputmode="url" placeholder="https://" value="' + esc(s ? s.link : '') + '">' +
            (a.photos === 0 ? '' : '<label for="lms-file-' + i + '">파일(선택) — 사진·PDF, 10MB 까지' + (a.photos > 1 ? ', ' + a.photos + '개까지' : '') + (s && s.file ? ' · 올린 파일이 있어요(새로 고르면 바뀌어요)' : '') + '</label><input id="lms-file-' + i + '" type="file"' + (a.photos > 1 ? ' multiple' : '') + ' accept="image/jpeg,image/png,image/webp,application/pdf">') + qh +
            '<button type="submit" class="lms-btn lms-btn--main">' + (s ? '다시 제출' : '제출하기') + '</button></form>') + '</li>';
      }
      set('<h1 class="lms-h1">내 과제</h1>' + (h ? '<ul class="lms-posts lms-posts--page">' + h + '</ul>' : '<div class="lms-empty"><p>등록된 과제가 없어요.</p></div>'));
    });
  }
  // ── 강의 관리(강사·조교): 맡은 강좌의 과제 확인 · 수강생 진도 ──
  var TEACH_STATE = { submitted: '확인 전', passed: '통과', returned: '다시 내기' };
  function pageTeach() {
    loading();
    api('GET', '/student/teach', null, function (st, list) {
      if (st !== 200) return fail(st, list);
      var h = '', i, j, k, c, s, x, y, wait;
      for (i = 0; i < list.length; i++) {
        c = list[i]; x = ''; y = ''; wait = 0;
        for (j = 0; j < c.submissions.length; j++) {
          s = c.submissions[j]; if (s.status === 'submitted') wait++;
          x += '<li class="lms-post"><p class="lms-post__who">' + esc(s.name || '수강생') + ' · ' + esc(s.assignment) + ' · ' + day(s.at) + (s.late ? ' · 지각' : '') + '</p><p class="lms-chip' + (s.status === 'passed' ? ' is-on' : '') + '">' + TEACH_STATE[s.status] + '</p>' +
            (s.total ? '<p class="lms-meta">점수 ' + (s.score === null ? '-' : s.score) + ' / ' + s.total + '점 · 합격 ' + s.pass + '점 이상</p>' : '');
          for (k = 0; k < s.qs.length; k++) x += '<p class="lms-meta">' + (k + 1) + '. ' + esc(s.qs[k].q) + '</p><p>' + esc(s.qs[k].type === 'choice' ? s.qs[k].options[+((s.answers || [])[k])] || '' : (s.answers || [])[k] || '') + '</p>';
          x += (s.body ? '<p>' + esc(s.body) + '</p>' : '') + (/^https?:\/\//i.test(s.link) ? '<p><a href="' + esc(s.link) + '" target="_blank" rel="noopener">낸 링크 열기</a></p>' : '');
          for (k = 0; k < s.files.length; k++) x += '<button type="button" class="lms-btn" data-act="tfile" data-p="' + esc(s.files[k]) + '">파일 ' + (k + 1) + ' 보기</button> ';
          x += (s.feedback ? '<p class="lms-post__ans"><b>남긴 한마디</b> ' + esc(s.feedback) + '</p>' : '') + '<p>' +
            (s.total ? '<button type="button" class="lms-btn lms-btn--main" data-act="grade" data-id="' + esc(s.key) + '" data-max="' + s.total + '">점수 주기</button>'
              : '<button type="button" class="lms-btn lms-btn--main" data-act="grade" data-id="' + esc(s.key) + '" data-s="passed">통과</button> <button type="button" class="lms-btn" data-act="grade" data-id="' + esc(s.key) + '" data-s="returned">다시 내기</button>') + '</p></li>';
        }
        for (j = 0; j < c.students.length; j++) {
          s = c.students[j];
          y += '<li class="lms-post"><p class="lms-post__who">' + esc(s.name || '이름 없음') + (s.cohort ? ' · ' + esc(s.cohort) : '') + '</p>' + bar(s.percent) + '<p class="lms-meta">진도 ' + s.percent + '% · ' + (s.lastSeen ? '마지막 학습 ' + day(s.lastSeen) : '아직 시작 전') + '</p></li>';
        }
        h += '<section class="lms-intro"><h2 class="lms-h3"><a href="#/courses/' + c.id + '">' + esc(c.title) + '</a></h2>' +
          '<details class="lms-acc"' + (wait ? ' open' : '') + '><summary>과제 제출물 <b>(' + c.submissions.length + (wait ? ' · 확인 전 ' + wait : '') + ')</b>' + ico('down') + '</summary><ul class="lms-posts">' + (x || '<li class="lms-meta">아직 제출물이 없어요.</li>') + '</ul></details>' +
          '<details class="lms-acc"><summary>수강생 진도 <b>(' + c.students.length + ')</b>' + ico('down') + '</summary><ul class="lms-posts">' + (y || '<li class="lms-meta">수강 중인 사람이 없어요.</li>') + '</ul></details></section>';
      }
      set('<h1 class="lms-h1">강의 관리</h1><p class="lms-meta">맡은 강좌의 과제를 확인하고 수강생 진도를 봐요. Q&A 답변은 각 강의 화면 아래에서 해요.</p>' + (h || '<div class="lms-empty"><p>맡은 강좌가 없어요.</p><p>관리자에게 강좌 배정을 요청해 주세요.</p></div>'));
    });
  }
  // ── 수료 시험 ──
  function pageQuiz(courseId) {
    loading();
    api('GET', '/student/courses/' + courseId + '/quiz', null, function (st, q) {
      if (st !== 200) return fail(st, q);
      var h = '';
      for (var i = 0; i < q.questions.length; i++) {
        h += '<fieldset class="lms-q" data-q="' + i + '"><legend>' + (i + 1) + '. ' + esc(q.questions[i].q) + '</legend>';
        for (var j = 0; j < q.questions[i].options.length; j++) h += '<label><input type="radio" name="q' + i + '" value="' + j + '"> ' + esc(q.questions[i].options[j]) + '</label>';
        h += '</fieldset>';
      }
      set('<p class="lms-crumb"><a href="#/courses/' + courseId + '">' + esc(q.title) + '</a> ›</p><h1 class="lms-h1">수료 시험</h1>' +
        '<p class="lms-meta">' + q.questions.length + '문제 · ' + q.passScore + '점 이상이면 통과예요. 여러 번 볼 수 있어요.' + (q.passed ? ' (이미 통과했어요)' : '') + '</p>' +
        '<form class="lms-quiz" data-id="' + courseId + '">' + h + '<p class="lms-quiz__msg" role="status"></p><button type="submit" class="lms-btn lms-btn--main">답안 내기</button></form>');
    });
  }
  var certs = [];
  function pageCerts() {
    loading();
    api('GET', '/student/certificates', null, function (st, list) {
      if (st !== 200) return fail(st, list);
      var h = '';
      certs = list;
      for (var i = 0; i < list.length; i++) h += '<li class="lms-cert"><div><h2 class="lms-card__title">' + esc(list[i].title) + '</h2><p class="lms-meta">수료일 ' + day(list[i].doneAt) + '</p></div><button type="button" class="lms-btn" data-act="cert" data-i="' + i + '">수료증 보기</button></li>';
      set('<h1 class="lms-h1">내 수료증</h1>' + (h ? '<ul class="lms-certs">' + h + '</ul>' : '<div class="lms-empty"><p>아직 수료한 강좌가 없어요.</p><p>강좌의 모든 강의를 끝까지 보고, 수료 시험·과제가 있으면 마치면 수료증이 나와요.</p></div>'));
    });
  }
  function showCert(b) {
    var c = certs[+b.getAttribute('data-i')] || {}, k = c.cert || {}, d = document.createElement('div');
    var img = function (v, cls, alt) { return /^data:image\//.test(v || '') ? '<img class="' + cls + '" src="' + esc(v) + '" alt="' + alt + '">' : ''; };
    d.className = 'lms-certview';
    d.innerHTML = '<div class="lms-certview__paper lms-certview__paper--' + (/^[ABC]$/.test(k.template) ? k.template : 'A') + '" role="dialog" aria-label="수료증"' + (/^#[0-9a-fA-F]{6}$/.test(k.color || '') ? ' style="--cc:' + k.color + '"' : '') + '>' + img(k.logo, 'lms-certview__logo', '로고') +
      '<p class="lms-certview__k">' + esc(k.title || '수 료 증') + '</p><p class="lms-certview__name">' + esc(c.name || '수강생') + '</p><p>' + esc(k.body || '위 사람은 아래 과정을 성실히 수료하였기에 이 증서를 드립니다.') + '</p><p class="lms-certview__course">' + esc(c.title) + '</p><p>' + day(c.doneAt) + (c.no ? ' · 제 ' + esc(c.no) + ' 호' : '') + '</p>' +
      '<p class="lms-certview__org">' + esc(k.org || '시니어퓨처') + img(k.seal, 'lms-certview__seal', '직인') + '</p><div class="lms-certview__btns"><button type="button" class="lms-btn lms-btn--main" data-act="print">인쇄·PDF 저장</button><button type="button" class="lms-btn" data-act="certclose">닫기</button></div></div>';
    app.appendChild(d);
  }

  // ── 주소 → 화면 ──
  function route() {
    stopPlayer();
    var h = location.hash.replace(/^#\/?/, '').split('/');
    if (!h[0]) { location.replace('#/my'); return; }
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

  // 환경설정의 테마: 대표 색 · 콘텐츠 최대 너비 · 커스텀 CSS
  function theme() {
    api('GET', '/student/config', null, function (st, d) {
      var th = (st === 200 && d.theme) || {};
      if (st === 200 && d.teach) { teach = true; nav(navCur); }
      if (/^#[0-9a-fA-F]{6}$/.test(th.color || '')) { app.style.setProperty('--o', th.color); app.style.setProperty('--ot', th.color); }
      if (/^#[0-9a-fA-F]{6}$/.test(th.bg || '')) app.style.background = th.bg;
      if (th.width) app.style.maxWidth = th.width === 'full' ? 'none' : th.width + 'px';
      if (th.css) { var s = document.createElement('style'); s.id = 'sf-lms-theme'; s.textContent = th.css; document.head.appendChild(s); }
    });
  }
  // 상품 화면: 이 상품의 강좌를 수강 중이면 구매 버튼 줄 대신 [수강하기] (런런 '상품 페이지 수강하기 버튼'과 같은 동작)
  function productButton() {
    if (!memberCode()) return;
    api('GET', '/student/product/' + (+CFG.product), null, function (st, d) {
      if (st !== 200 || !d.button) return;
      var put = function () {
        var box = document.querySelectorAll(CFG.buy || '.buy_btns');
        for (var i = 0; i < box.length; i++) {
          if (box[i].querySelector('.lms-go')) continue;
          var a = document.createElement('a');
          a.className = 'lms-go'; a.href = '/learn-run#/courses/' + d.courseId; a.textContent = d.text || '수강하기';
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
    if (old) old.style.display = 'none';
    app.innerHTML = '<nav class="lms-gnb" aria-label="강의실 메뉴"></nav><main class="lms-view"></main>';
    view = $('.lms-view');
    app.addEventListener('click', function (e) {
      var t = e.target.closest ? e.target.closest('[data-act]') : null;
      var mf = e.target.closest ? e.target.closest('.lms-files a') : null;
      if (mf) { // 자료를 열어 본 기록 + 올린 파일이면 받은 주소로 새 창을 열어요(창은 누른 순간에 먼저 열어야 막히지 않아요)
        var w = mf.getAttribute('data-file') ? window.open('', '_blank') : null;
        if (mf.getAttribute('data-file')) e.preventDefault();
        api('POST', '/student/courses/' + mf.getAttribute('data-c') + '/materials', { title: mf.textContent }, function (st, d) {
          if (!w) return;
          if (st === 200 && d.url) w.location = d.url; else { w.close(); alert(d.error || '자료를 열지 못했어요. 잠시 뒤 다시 시도해 주세요.'); }
        });
        return;
      }
      if (!t) return;
      var a = t.getAttribute('data-act');
      if (a === 'answer') {
        var ans = window.prompt('답변을 적어 주세요');
        if (ans) api('POST', '/student/comments/' + t.getAttribute('data-id') + '/answer', { answer: ans }, function (st, d) {
          if (st !== 200) return alert(d.error || '답변을 저장하지 못했어요.');
          api('GET', '/student/lessons/' + state.lesson + '/comments', null, function (s3, list) { if (s3 === 200) comments(state.lesson, 'qa', list); });
        });
        return;
      }
      if (a === 'grade') { // 과제 확인: 점수(문제가 있는 과제) 또는 통과·다시 내기 + 한마디
        var gb = {}, mx = t.getAttribute('data-max');
        if (mx) { var sc = window.prompt('점수 (0 ~ ' + mx + '점). 합격 기준 이상이면 통과, 아니면 다시 내기로 바뀌어요'); if (sc === null || !/\d/.test(sc)) return; gb.score = sc; } else gb.status = t.getAttribute('data-s');
        var fb = window.prompt('수강생에게 남길 한마디 (비워도 돼요)'); if (fb === null) return; gb.feedback = fb;
        return api('POST', '/student/teach/submissions/' + t.getAttribute('data-id'), gb, function (st, d) { if (st !== 200) return alert(d.error || '저장하지 못했어요.'); pageTeach(); });
      }
      if (a === 'tfile') { // 창은 누른 순간에 먼저 열어야 막히지 않아요
        var tw = window.open('', '_blank');
        return api('GET', '/student/teach/file?path=' + encodeURIComponent(t.getAttribute('data-p')), null, function (st, d) { if (st === 200 && d.url) tw.location = d.url; else { tw.close(); alert(d.error || '파일을 열지 못했어요.'); } });
      }
      if (a === 'apply') {
        t.disabled = true;
        return api('POST', '/student/courses/' + t.getAttribute('data-id') + '/apply', {}, function (st, d) {
          if (st !== 200) { t.disabled = false; return alert(d.error || '신청하지 못했어요. 잠시 뒤 다시 시도해 주세요.'); }
          route();
        });
      }
      if (a === 'reload') route();
      else if (a === 'sheet') $('.lms-learn').classList.toggle('is-sheet');
      else if (a === 'replay' && player) { player.setCurrentTime(0); player.play(); }
      else if (a === 'resume' && player) player.play();
      else if (a === 'cert') showCert(t);
      else if (a === 'certclose') app.removeChild($('.lms-certview'));
      else if (a === 'print') window.print();
    });
    // 강좌 검색: 서버에 다시 묻지 않고, 받은 카드 가운데 이름·소개에 글자가 든 것만 남겨요
    app.addEventListener('input', function (e) {
      if (e.target.getAttribute('data-act') !== 'find') return;
      var q = e.target.value.replace(/^\s+|\s+$/g, '').toLowerCase(), cs = app.querySelectorAll('.lms-card[data-title]'), i;
      for (i = 0; i < cs.length; i++) cs[i].style.display = !q || cs[i].getAttribute('data-title').indexOf(q) >= 0 ? '' : 'none';
    });
    app.addEventListener('change', function (e) { if (e.target.getAttribute('data-act') === 'filter') { filter = e.target.value; pageCourses(); } });
    app.addEventListener('submit', function (e) {
      var f = e.target;
      if (f.classList.contains('lms-taskform')) {
        e.preventDefault();
        var tb = $('button', f), fi = $('input[type=file]', f), files = fi && fi.files ? fi.files : [], aid = f.getAttribute('data-id'), paths = [], tq = f.querySelectorAll('.lms-tq'), answers = [], n, el;
        for (n = 0; n < tq.length; n++) {
          el = tq[n].getAttribute('data-type') === 'choice' ? tq[n].querySelector('input:checked') : tq[n].querySelector('input,textarea');
          if (!el || !String(el.value).replace(/\s/g, '')) return alert((n + 1) + '번 문제에 답해 주세요.');
          answers.push(el.value);
        }
        if (files.length > +f.getAttribute('data-photos')) return alert('파일은 ' + f.getAttribute('data-photos') + '개까지 올릴 수 있어요.');
        var oops = function (m) { tb.disabled = false; alert(m || '제출하지 못했어요. 잠시 뒤 다시 시도해 주세요.'); };
        var send = function (path) {
          api('POST', '/student/assignments/' + aid, { body: $('textarea', f).value, link: $('input', f).value, file: path || '', answers: answers }, function (st, d) {
            if (st !== 200) return oops(d.error);
            pageAssignments();
          });
        };
        tb.disabled = true;
        // 파일은 서버가 내준 올리기 주소로 저장소에 바로 보내고(여러 개면 하나씩 차례로), 다 올라가면 제출해요
        var up = function (k) {
          if (k >= files.length) return send(paths.join('\n'));
          var file = files[k];
          api('POST', '/student/assignments/' + aid + '/upload', { name: file.name, type: file.type, size: file.size }, function (st, d) {
            if (st !== 200) return oops(d.error);
            var x = new XMLHttpRequest();
            x.open('PUT', d.url, true);
            x.setRequestHeader('content-type', file.type);
            x.onreadystatechange = function () { if (x.readyState !== 4) return; if (x.status >= 200 && x.status < 300) { paths.push(d.file); up(k + 1); } else oops('파일을 올리지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.'); };
            x.send(file);
          });
        };
        return up(0);
      }
      if (f.classList.contains('lms-quiz')) {
        e.preventDefault();
        var qs = f.querySelectorAll('.lms-q'), ans = [], msg = $('.lms-quiz__msg', f), k, r;
        for (k = 0; k < qs.length; k++) { r = qs[k].querySelector('input:checked'); if (!r) { msg.textContent = (k + 1) + '번 문제의 답을 골라 주세요.'; return; } ans.push(+r.value); qs[k].classList.remove('is-wrong'); }
        return api('POST', '/student/courses/' + f.getAttribute('data-id') + '/quiz', { answers: ans }, function (st, d) {
          if (st !== 200) { msg.textContent = d.error || '채점하지 못했어요. 잠시 뒤 다시 시도해 주세요.'; return; }
          for (k = 0; k < d.wrong.length; k++) qs[d.wrong[k]].classList.add('is-wrong');
          if (d.passed) set('<div class="lms-empty"><p class="lms-empty__t">' + d.score + '점 — 통과했어요</p><a class="lms-btn lms-btn--main" href="#/certificates">내 수료증 보기</a><a class="lms-btn" href="#/courses/' + f.getAttribute('data-id') + '">강좌로 돌아가기</a></div>');
          else msg.textContent = d.score + '점이에요. ' + d.passScore + '점 이상이면 통과예요. 빨간 표시가 있는 문제를 다시 풀어 보세요.';
        });
      }
      if (!f.classList.contains('lms-composer')) return;
      e.preventDefault();
      var ta = $('textarea', f), kind = f.getAttribute('data-kind'), text = ta.value.replace(/^\s+|\s+$/g, '');
      if (!text || !state.lesson) return;
      var btn = $('button', f); btn.disabled = true;
      api('POST', '/student/lessons/' + state.lesson + '/comments', { body: text, kind: kind }, function (st, list) {
        btn.disabled = false;
        if (st !== 200) return alert(list.error || '등록하지 못했어요. 잠시 뒤 다시 시도해 주세요.');
        ta.value = ''; comments(state.lesson, kind, list);
      });
    });
    window.addEventListener('hashchange', route);
    window.addEventListener('pagehide', save);
    route();
    if (memberCode()) theme();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
