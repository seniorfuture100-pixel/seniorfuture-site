// 원본: src/hash-guard.js
// 신청·결제 완료 화면(Figma 13 시스템 화면): 상품 상세에서 신청 버튼을 누를 때 종류(강의·라이브·모임)를 표시해 두고, 결제 완료 화면에서 카드로 바꿔 보여 줌
//   (10/29) 무료 라이브만 있던 카드를 강의·모임·결제까지 하나로 — 아임웹 기본 완료 화면(검은 버튼·주소 칸)은 숨기고, 주문번호·결제 금액은 카드 안에 옮겨 보여요
//   무통장·가상계좌처럼 입금 안내(계좌번호)가 있는 주문은 아임웹 화면을 그대로 둬요(입금 정보를 놓치지 않게)
(function () {
  var KEY = 'sf-live-order', p = location.pathname.replace(/\/$/, '');
  var CS = { h: '상담 신청이 접수됐어요!', p: '영업일 1일 안에 담당자가 연락드려<br>온라인 미팅 일정을 정해요.', b: '신청 내역 보기' };
  var kindNow = function () {
    if (p === '/live' || /무료 ?LIVE/i.test(document.title)) return 'live';
    if (p === '/community') return 'meet';
    if (p === '/course') return 'course';
    var id = new URLSearchParams(location.search).get('idx');
    var item = id && window.SFUI && SFUI.shopItems && SFUI.shopItems()[id];
    return item && /^(course|live|meet)$/.test(item.type) ? item.type : 'order';
  };
  if (p !== '/shop_payment_complete') {
    window.addEventListener('click', function (e) {
      var button = e.target.closest && e.target.closest('.buy_btns .buy, .buy_btns .im-regularly, ._btn_buy, .r3-tbar__btn');
      if (!button || button.matches('[disabled], [aria-disabled="true"], .is-disabled, .disabled') ||
          /품절|마감/.test(button.textContent)) return;
      if (!window.MEMBER_HASH && !(window.SFUI && SFUI.loggedIn) && !/(^|;\s*)_imweb_login_state=Y/.test(document.cookie)) {
        e.preventDefault();
        e.stopImmediatePropagation();
        var back = location.pathname + location.search + location.hash;
        location.assign('/login?back_url=' + encodeURIComponent(btoa(unescape(encodeURIComponent(back)))));
        return;
      }
      // (11/6) 상품 번호도 적어 둬요 → 완료 화면이 그 상품 글의 [톡방] 주소로 '소통방 입장' 버튼을 만들어요
      // (12/12 사장님) [상담] 상품이면 '|c'도 — 완료 화면이 처음부터 상담 문구로 그려요(수강 완료 문구가 잠깐 보였다 바뀌지 않게)
      try { sessionStorage.setItem(KEY, kindNow() + '|' + Date.now() + '|' + (new URLSearchParams(location.search).get('idx') || '') + (document.documentElement.classList.contains('sf-consult') ? '|c' : '')); } catch (x) {}
    }, true);
    // (12/12 사장님) 무료 신청(상담·라이브·교육·모임): 주문서에서 신청을 누르면 아임웹이 접수하는 몇 초 동안 주문서가 그대로 보였어요 → 바로 완료 화면과 똑같은 카드(주문번호 칸·카카오·버튼까지)로 덮어요 — 완료 화면이 열려도 바뀌는 게 주문번호뿐
    //   알림창·입력 오류·창이 뜨거나 10초가 지나면 걷어요(주문서로 돌아가 고칠 수 있게)
    if (p === '/shop_payment') document.addEventListener('click', function (e) {
      if (!e.target.closest || !e.target.closest('.r3pay-submit,.r3pay-mbtn')) return; // 신청 버튼은 폼 밖(r3/07 이 옮김)이라 submit 대신 click
      var b = document.querySelector('.r3pay-submit'), t = document.querySelector('.r3pay-tile[aria-checked="true"]');
      try { sessionStorage.setItem('sf-pay-dep', t && /입금|가상계좌/.test(t.textContent) ? '1' : ''); sessionStorage.setItem('sf-pay-amt', b && /무료/.test(b.textContent) ? '무료' : b && (b.textContent.match(/[\d,]+원/) || [''])[0] + (t ? ' · ' + t.textContent.trim() : '')); } catch (x) {} // 입금 안내가 필요한 주문은 완료 화면이 영수증을 기다려요
      if (kind === 'order' || !b || !/무료/.test(b.textContent) || document.querySelector('.sf-done')) return;
      // (12/25 사장님) 전체 덮개(머리글 없음·흰 바탕) 대신 완료 화면과 같은 자리·같은 바탕에 카드를 그려요 — 완료 화면으로 넘어가도 그대로라 한 번만 뜬 것처럼 보여요
      var host = spot(), sec = host && host.closest('.section_wrap'); if (!host) return;
      var A = window.alert, H = document.documentElement, y = window.pageYOffset, put = [], hide = function (el, css) { put.push([el, el.getAttribute('style')]); el.style.cssText += ';' + css; }, mo;
      var off = function () { c && c.remove(); c = null; mo.disconnect(); window.alert = A; H.classList.remove('sf-done-on'); put.forEach(function (x) { x[1] === null ? x[0].removeAttribute('style') : x[0].setAttribute('style', x[1]); }); put = []; try { sessionStorage.removeItem('sf-done-wait'); } catch (x) {} window.scrollTo(0, y); };
      hide(host, 'position:absolute;height:0;overflow:hidden;opacity:0;pointer-events:none'); // 신청은 아임웹이 계속 처리하니 지우지 않고 안 보이게만
      [].forEach.call(document.querySelectorAll('.r3pay-mbar'), function (el) { hide(el, 'opacity:0;pointer-events:none'); });
      sec && hide(sec, 'background:#f3f3f3!important;padding-bottom:0!important');
      hide(document.body, 'pointer-events:none');
      make(host); c.className += ' sf-done-wait'; rowsTo([['주문번호', ' '], ['결제 금액', '무료']]);
      window.scrollTo({ top: 0, behavior: 'instant' });
      var r = c.getBoundingClientRect();
      try { sessionStorage.setItem('sf-done-wait', '<div style="position:fixed;top:0;right:0;bottom:0;left:0;z-index:2147483000;background:linear-gradient(#fff ' + (sec ? sec.getBoundingClientRect().top : 0) + 'px,#f3f3f3 0)"><div style="position:absolute;top:' + r.top + 'px;left:' + r.left + 'px;width:' + r.width + 'px">' + c.outerHTML.replace('<section ', '<section style="margin:0;max-width:none" ') + '</div></div>'); } catch (x) {}
      window.alert = function () { off(); return A.apply(window, arguments); };
      mo = new MutationObserver(function (list) {
        if (document.querySelector('.is-err,[aria-invalid="true"],.ReactModal__Content')) return off();
        list.forEach(function (x) { x.target === document.body && [].forEach.call(x.addedNodes, function (n) { n.style && hide(n, 'visibility:hidden'); }); }); // 아임웹 '처리 중' 표시가 카드 위에 겹치지 않게
      });
      mo.observe(document.body, { childList: true, subtree: true, attributes: true });
      setTimeout(off, 10000);
    }, true);
    if (p !== '/shop_payment') return;
  }
  var v = ''; try { v = sessionStorage.getItem(KEY) || ''; } catch (x) {}
  var m = /^(live|meet|course|order)\|(\d+)(?:\|(\d*))?(\|c)?$/.exec(v) || /^()(\d+)$/.exec(v); // 예전 표시(시각만)는 라이브
  // (12/12 사장님) [상담] 표시(|c)가 있으면 상품 종류를 못 알아냈어도(목록에 없을 때 'order') 상담 완료 화면으로 — 전엔 '주문이 완료됐어요'로 떴어요
  var kind = m && Date.now() - +m[2] < 7200000 ? (m[4] && m[1] === 'order' ? 'course' : m[1] || 'live') : 'order', pidx = kind !== 'order' && m[3] || '';
  var room = kind === 'order' ? '/shop_mypage/?sf=orders' : '/shop_mypage/?sf=room';
  // (10/29) 버튼은 모든 종류 같게 두 개: 홈으로 | 마이페이지(주황 → 나의 강의실 탭: 강의·라이브·모임이 모두 카드로 나와요)
  //   톡방은 상품에 [톡방]이 있을 때만 생겨서 문구에 약속하지 않아요
  var C = {
    live: { h: '신청이 완료됐어요!', p: '마이페이지에서 일시와 라이브 정보를 확인할 수 있어요.' },
    // (11/5 런런) 강의는 '나의 강의실 › 강의실 입장'으로 바로 들어요 → 버튼 이름도 그 일로
    course: { h: '수강 신청이 완료됐어요!', p: '나의 강의실에서 수강 기간을 확인하고 바로 들을 수 있어요.', b: '강의실 바로 가기' },
    meet: { h: '참여 신청이 완료됐어요!', p: '마이페이지에서 일시와 모임 정보를 확인할 수 있어요.' },
    order: { h: '주문이 완료됐어요!', p: '마이페이지에서 주문 내역을 확인할 수 있어요.' }
  }[kind];
  if (kind !== 'order' && m && m[4]) C = CS;
  var dep = '', P = ''; try { dep = sessionStorage.getItem('sf-pay-dep'); P = sessionStorage.getItem('sf-pay-amt'); sessionStorage.removeItem('sf-pay-amt'); sessionStorage.removeItem('sf-pay-dep'); } catch (x) {} // 한 번 쓰고 지워요(다른 결제 방식의 다음 주문에 옛 금액이 안 보이게)
  var fast = kind !== 'order' && !dep && /[?&]order_no=(\d{12,20})/.exec(location.search); // (12/12 사장님) 영수증을 기다리지 않고 바로 카드 — 입금 주문·쇼핑 주문만 원래대로
  // (11/4) 비회원 주문은 마이페이지가 없어요 → 주문번호·연락처로 찾는 '비회원 주문배송 조회'(로그인 화면 아래 버튼)로 안내
  var guest = !/(^|;\s*)_imweb_login_state=Y/.test(document.cookie);
  if (guest) C = { h: C.h, p: '주문번호와 주문할 때 적은 연락처로 비회원 주문 조회에서 확인할 수 있어요. 주문번호를 꼭 적어 두세요.' };
  var esc = function (s) { var d = document.createElement('div'); d.textContent = s; return d.innerHTML; };
  var clean = function (s) { return String(s || '').replace(/\s+/g, ' ').trim(); };
  // 아임웹 완료 화면의 '이름 · 값' 줄 읽기(주문번호 · 결제정보 · 결제금액)
  var receiptFields = function (host) {
    var fields = Object.create(null), labels = [];
    [].forEach.call(host.querySelectorAll('*'), function (el) {
      if (el.childElementCount) return;
      var text = clean(el.textContent), key = text.replace(/\s/g, '');
      if (!key) return;
      labels.push(key);
      if (!/^(주문번호|결제정보|결제금액)$/.test(key) || fields[key] !== undefined) return;
      var value = el.nextElementSibling;
      fields[key] = value ? clean(value.textContent) : clean(el.parentElement.textContent).replace(text, '').trim();
    });
    return {fields:fields, labels:labels};
  };
  var refLog = function (no, amt, how) {
    var ref = window.SFUI && SFUI.referral && SFUI.referral.get(), k = 'sf_reflog_' + no;
    if (!ref || !window.fetch) return;
    try { if (localStorage.getItem(k)) return; localStorage.setItem(k, '1'); } catch (x) {}
    var item = pidx && SFUI.shopItems && SFUI.shopItems()[pidx], q = function (e, v) { return 'entry.' + e + '=' + encodeURIComponent(v || ''); };
    fetch('https://docs.google.com/forms/d/e/1FAIpQLSfdvfnWgKltyPdIp8nYY0RWbVaqK4fM5zSJzs7-e4R5jBNtcw/formResponse', { method: 'POST', mode: 'no-cors',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: [q(1477333434, ref), q(1400005742, '결제 완료'), q(1198574218, no), q(1939589465, (pidx ? pidx + ' ' : '') + (item && (item.name || item.title) || '')),
        q(1711958816, amt), q(721357332, how)].join('&') }).catch(function () {});
  };
  var paid0 = ''; try { paid0 = sessionStorage.getItem('sf-pay-free') || ''; } catch (x) {}
  // 카드 자리: 주문서·완료 화면이 같은 틀이라 결제 위젯 바로 앞이면 두 화면에서 위치가 똑같아요
  var spot = function () { return document.querySelector('[data-widget-type^="shop_payment"]'); };
  var c = null, nativeNext = null, shown = '', recorded = '';
  var make = function (host) {
    c = document.createElement('section');
    c.className = 'sf-done sf-done--' + kind; c.setAttribute('aria-labelledby', 'sf-done-h');
    c.innerHTML = '<span class="sf-done-ic" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></span>' +
      '<h1 id="sf-done-h">' + C.h + '</h1><p>' + C.p + '</p><dl class="sf-done-info" hidden></dl>' +
      '<div class="sf-done-btns"><a class="sf-done-home" href="/">홈으로</a><a class="sf-done-main" href="' + (guest ? '/login' : room) + '">' + (guest ? '주문 조회' : C.b || '마이페이지') + '</a></div>';
    if (W) c.querySelector('svg').style.cssText = 'animation:none;stroke-dashoffset:0'; // 주문서에서 이미 그려진 체크 표시를 다시 움직이지 않게
    host.parentNode.insertBefore(c, host);
    if ((host = c.closest('main'))) host.style.minHeight = '640px'; // 두 화면의 칸 높이가 같아 푸터가 움직이지 않아요
    document.documentElement.classList.add('sf-done-on');
    // (11/6 사장님) 푸터는 페이지 전체 로드 뒤에 보이는데(ui/30) 완료 화면은 아임웹 결제 스크립트로 로드가 늦어요 → 카드가 자리를 잡으면 바로 보여요
    document.documentElement.classList.add('sf-ft-ready');
    chat();
  };
  var rowsTo = function (rows) {
    var dl = c.querySelector('.sf-done-info');
    dl.innerHTML = rows.map(function (r) { return '<div><dt>' + r[0] + '</dt><dd>' + esc(r[1]) + '</dd></div>'; }).join('');
    dl.hidden = !rows.length;
  };
  // (11/6 사장님) 상품 글에 [톡방]이 있으면: 안내 문구를 톡방 입장 안내로 바꾸고, 홈으로·마이페이지 위에 노란 '소통방 입장' 한 줄
  var KK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 3C6.5 3 2 6.6 2 11c0 2.8 1.8 5.2 4.6 6.6l-.9 3.5c-.1.4.3.7.7.5l4.1-2.7c.5.1 1 .1 1.5.1 5.5 0 10-3.6 10-8s-4.5-8-10-8z"/></svg>';
  var chat = function () {
    if (!pidx || !SFUI.roomInfo) return;
    // (12/12) 저장본으로 바로 그리고(늦게 바뀌지 않게), 뒤에서 상품 글을 다시 읽어 [톡방]이 바뀌었으면 sf:roominfo 로 다시 그려요(12/9 신청 직전 수정도 반영)
    SFUI.roomInfo(pidx, function (o) {
      // (12/11 사장님) [상담] 상품: 강의실 안내 대신 담당자 연락 안내 · 버튼은 '신청 내역 보기' · [톡방]은 '카카오로 추가 문의'(12/12)
      var cs = o && o.consult;
      if (cs && c && !guest) {
        c.querySelector('#sf-done-h').textContent = CS.h;
        c.querySelector('#sf-done-h + p').innerHTML = CS.p;
        c.querySelector('.sf-done-main').textContent = CS.b;
      }
      // (11/6 사장님) 라이브는 [톡방]이 아직 없어도 버튼을 보여요 — 그동안은 예시로 시니어퓨처 카카오톡 채널. 상품에 [톡방]을 넣으면 그 주소로 바뀌어요
      if (!/^https?:\/\//.test(o && o.chat || '')) o = kind === 'live' ? { chat: 'https://pf.kakao.com/_ZYaLG/chat' } : null;
      if (!o || !c || c.querySelector('.sf-done-chat')) return;
      var btns = c.querySelector('.sf-done-btns'), a = document.createElement('a');
      a.className = 'sf-done-chat'; a.href = o.chat; a.target = '_blank'; a.rel = 'noopener';
      a.innerHTML = KK + (cs ? '카카오로 추가 문의' : '소통방 입장');
      btns.parentNode.insertBefore(a, btns);
      cs && a.insertAdjacentHTML('beforebegin', '<p class="sf-done-pw">궁금한 점은 카카오로 추가 문의를 남길 수 있어요.</p>');
      o.chatPw && a.insertAdjacentHTML('beforebegin', '<p class="sf-done-pw">입장 비밀번호 <b>' + esc(o.chatPw) + '</b></p>');
      if (!guest && !cs) {
        c.querySelector('#sf-done-h').textContent = '신청이 완료되었습니다!';
        c.querySelector('#sf-done-h + p').innerHTML = '강의 안내는 톡방에서 제공드릴 예정이니<br>마감 전 꼭 바로 입장해주세요!';
      }
    }, 1);
  };
  document.addEventListener('sf:roominfo', function () { c && chat(); });
  var draw = function () {
    var host = document.getElementById('oms-shop-payment-complete');
    if (!host) { if (W && !c && (host = spot())) { make(host); rowsTo([['주문번호', fast[1]], ['결제 금액', '무료']]); } return; }
    var receipt = receiptFields(host), fields = receipt.fields;
    var no = (fields['주문번호'] || '').replace(/\s*(?:번호\s*)?복사(?:하기)?$/, '').trim();
    var how = fields['결제정보'] || '', amt = fields['결제금액'] || '';
    var value = /^([\d,]+)\s*원$/.test(amt) ? Number(amt.replace(/[^\d]/g, '')) : amt === '무료' ? 0 : null;
    function hasState(re) { return receipt.labels.some(function (label) { return re.test(label); }); }
    var success = hasState(/^(결제|구매|승인)(가|이)?(정상적으로)?(승인|완료)(되었(습니다|어요)|됐(습니다|어요)|되었습니다|입니다)?[.!]?$/);
    var orderConfirmed = hasState(/^(주문|신청|수강신청)(이)?(정상적으로)?완료(되었(습니다|어요)|됐(습니다|어요)|입니다)?[.!]?$/);
    // (12/4 사장님) 교육 상품은 '방문수령'으로 등록돼 있어 완료 화면에 결제 승인 문구 없이 '주문 완료'만 나와요 → 주문 완료를 결제 완료로 봐요
    var pickup = hasState(/^방문수령정보$/);
    if (value === 0 || kind !== 'order' || pickup) success = success || orderConfirmed;
    if (fast && !/(취소|실패|거절|오류)/.test(host.textContent)) { success = true; no = no || fast[1]; value === null && paid0 === '1' && (value = 0, amt = '0원'); }
    var waiting = /입금\s*(계좌|기한|은행|대기)|계좌\s*번호/.test(host.textContent) ||
      hasState(/^(?:(?:카드)?결제|주문|승인|구매)?(?:가|이)?(?:취소|실패|거절|오류|대기|처리중)(?:되었습니다|됐어요)?[.!]?$/);
    function showNative(now) {
      if (c) { c.remove(); c = null; shown = ''; }
      document.documentElement.classList.remove('sf-done-on');
      now && document.documentElement.classList.add('sf-done-raw'); // (12/12) 입금 안내·배송 주문은 원본을 바로(나머지는 CSS 가 4초 뒤 보여요)
    }
    var validNo = /^\d{12,20}$/.test(no);
    // (12/8 사장님) 네이버페이 주문엔 주문서 '추천인 코드' 칸이 저장 안 돼요 → 완료 화면에서 주문·상품·추천인을 장부 설문(시트)에 한 줄씩(주문당 한 번)
    if (validNo && !waiting) refLog(no, amt, how);
    // 주문 접수만 확인되면 영수증과 안내는 원본대로 두고, 회원이 이용 상태를 확인할 경로만 제공한다.
    var needsNext = orderConfirmed && !success && !waiting && validNo && !guest &&
      !host.querySelector('a[href*="sf=room"],a[href*="sf=orders"]');
    if (needsNext && (!nativeNext || !nativeNext.isConnected)) {
      nativeNext = document.createElement('div');
      nativeNext.className = 'sf-done-btns';
      var link = document.createElement('a');
      link.className = 'sf-done-main'; link.href = room;
      link.textContent = kind === 'order' ? '결제 내역 보기' : '나의 강의실';
      nativeNext.appendChild(link); host.parentNode.insertBefore(nativeNext, host.nextSibling);
    } else if (!needsNext && nativeNext) { nativeNext.remove(); nativeNext = null; }
    if (!success || waiting || !validNo || value === null && !fast) return showNative(waiting);
    if (recorded !== no && value !== null) { // 유료는 영수증의 금액이 온 뒤에 기록
      recorded = no;
      try { sessionStorage.setItem('sf-last-order', no + '|' + Date.now()); } catch (x) {}
      // patch 묶음 뒤에 초기화되는 추적기가 준비된 뒤, 표시된 거래 한 건만 기록한다.
      Promise.resolve().then(function () {
        if (!window.SFT) return;
        try {
          if (sessionStorage.getItem('sf_done_' + no)) return;
          sessionStorage.setItem('sf_done_' + no, '1');
        } catch (x) {}
        SFT.track('purchase', { transaction_id: no, value: value, currency: 'KRW' });
      });
    }
    // 실물 주문의 배송 정보는 아임웹 영수증에 그대로 표시한다.
    //   방문수령(교육 상품 설정)은 주소가 필요 없어 카드로 바꿔요
    if (hasState(/^(배송지|배송지정보|배송정보|배송주소|받는분)$/)) return showNative(1);
    // (10/30) 0원은 '무료' — 단, 쿠폰·적립금으로 0원이 된 유료 주문은 '0원'(주문서 r3/07 이 적어 둔 값)
    /^(0\s*원|무료)$/.test(amt) && (amt = paid0 === '0' ? '0원' : '무료');
    var rows = [['주문번호', no], ['결제 금액', fast && value !== 0 && P || (amt || ' ') + (how && !/^무료/.test(how) ? ' · ' + how : '')]].filter(function (r) { return r[1]; });
    var signature = JSON.stringify(rows);
    if (!c || !c.isConnected) { make(host); shown = ''; }
    if (shown !== signature) { shown = signature; rowsTo(rows); }
  };
  if (p === '/shop_payment') { // 주문서는 make()까지만 — 완료 문구가 나중에 바뀌지 않게 상품 글([톡방])을 미리 읽어 둬요
    document.addEventListener('DOMContentLoaded', function () { pidx && SFUI.roomInfo && SFUI.roomInfo(pidx, function () {}); });
    return;
  }
  // (12/25 사장님) 주문서에서 이미 완료 카드를 보여 줬으면(W) 흰 화면 없이 이어서 보여요
  //   크롬: 본문이 다 올 때까지 앞 화면을 그대로 둬요(blocking=render) · 아이폰 등 모르는 브라우저: 주문서에서 저장한 같은 카드를 먼저 그려요
  var W = ''; try { W = fast && sessionStorage.getItem('sf-done-wait') || ''; sessionStorage.removeItem('sf-done-wait'); } catch (x) {}
  if (W) {
    var lk = document.createElement('link');
    if ('blocking' in lk && 'onpagereveal' in window) { lk.rel = 'expect'; lk.href = '#hidden_frame'; lk.blocking = 'render'; document.head.appendChild(lk); }
    else {
      var bo = new MutationObserver(function () {
        if (!document.body) return;
        bo.disconnect();
        var ov = document.createElement('div'); ov.innerHTML = W; document.body.insertBefore(ov, document.body.firstChild);
        ov.querySelector('svg').style.cssText = 'animation:none;stroke-dashoffset:0';
        document.documentElement.classList.add('sf-init');
        document.addEventListener('DOMContentLoaded', function () { ov.remove(); });
      });
      bo.observe(document.documentElement, { childList: true });
    }
  }
  var selector = '#oms-shop-payment-complete';
  new MutationObserver(function (changes) {
    if (changes.some(function (change) {
      var el = change.target.nodeType === 1 ? change.target : change.target.parentElement;
      return el && el.closest(selector) || [].some.call(change.addedNodes, function (node) {
        return node.nodeType === 1 && (node.matches(selector) || node.querySelector(selector) || W && !c && spot());
      });
    })) draw();
  }).observe(document.documentElement, {childList: true, subtree: true, characterData: true});
  draw();
})()
