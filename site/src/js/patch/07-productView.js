// 원본: src/product-view.js
/* product-view.js — 아임웹 상품 상세를 Figma 상세 화면 배치로 바꿔요 (상품 종류는 shop-list.js 의 ITEMS 로 판단)
   - (10/27) 세 종류 모두 탭 = 소개 · 프로그램 · 강사(라이브 '연사' · 커뮤니티 '호스트') · 후기, 후기 아래 '더 알아보기'(운영 정책 · 환불 규정 펼치기)
   - (10/27 v2) 본문 큰 제목 숨김 · [프로그램] '# 제목 | 90분' 회차 목록 · [강사] 이름 → 전문가 네트워크 카드 (사용법: docs/상품-상세-등록-안내.md)
   - 교육(PC/교육 상세 20:1011): 왼쪽 이미지 · 고정 탭 · 본문 / 오른쪽 고정 구매 박스
     (태그 · 제목 · 할인가 · 상품 금액 · 찜 + 수강 신청하기 · 공유하고 적립금 받기)
   - 무료 라이브(PC/무료 라이브 상세 22:1451): 오른쪽 신청 카드(상태 태그 · 마감 카운트다운 · 일시 · 무료로 신청하기 · 공유하기)
     왼쪽 이런 내용을 다뤄요 · 연사 소개 · 진행 안내 · 라이브 후 더 깊게 · 수강생 후기
   - 모임(PC/모임 상세 28:2452): 태그(모임/이벤트 · 모집 상태) · 참가비 · 참여 신청하기, 왼쪽 모임 안내 · 모임 소개 · 일정 · 호스트 · 장소
   - 배송·수량·장바구니·구매평(아임웹)은 숨기고, 후기는 수강평 게시판으로 모아요.
   - 상세 설명(관리자 상품 편집)에 글이 있으면 '소개' 자리에 그대로 보여 주고, 예시 내용은 SF_SITE.details[상품번호] 로 바꿀 수 있어요.
       교육: { who:[], points:[[제목,설명]], summary, chapters:[[제목,시간,설명]], teacher:{name,role,bio,href}, faq:[[질문,답]], refund }
       라이브: { topics:[], speaker:{name,bio}, guide:[[항목,내용]], courses:[상품번호] }
       모임: { intro, checks:[], schedule:[[날짜,내용]], host:{name,bio}, address } */
// (10/28) [프로그램] 글 줄들 → { desc:[설명 줄], items:[{ t:제목, m:'90분', d:[{ x:글, u:주소 }] }] }
//   상품 상세 회차 목록(progBox)과 강의실(r3Room)이 같이 써요
//   첫 줄들(예: 총 6회 · 회당 90분 · 온라인) = 설명 / '1회차 제목 (90분)' 또는 '# 제목 | 90분' = 한 회차 / '- 세부' = 그 회차 안 내용
SFUI.progItems = function(list) {
  // (10/30) VOD 는 '1강 제목'으로도 써요 → 회차로 읽고 화면도 '1강'
  var HR = /^#\s*(.+)$/, LR = /^(\d+)\s*(?:(회차?|강)\s*[·.:：\-)]|(회차|강))\s*(.+?)(?:\s*[\(（]\s*(\d+\s*분)\s*[\)）])?$/, DR = /^[-–•]\s*/, UR = /(https?:\/\/[^\s<>"]+)/;
  var desc = [], items = [], cur = null;
  list.forEach((function(e) {
    var tx = (e.textContent || "").replace(/\s+/g, " ").trim(), m;
    if (!tx) return;
    if (m = HR.exec(tx)) {
      var ps = m[1].split("|"), tm = ps.length > 1 ? ps.pop().trim() : "";
      cur = { t: ps.join("|").replace(/^\d+\s*회차?\s*[·.:：\-)]?\s*/, "").trim(), m: tm, d: [] }, items.push(cur);
    } else if (!DR.test(tx) && (m = LR.exec(tx))) {
      cur = { t: m[4], m: m[5] || "", d: [], u: "강" === (m[2] || m[3]) ? "강" : "" }, items.push(cur);
    } else if (cur) {
      var a = 1 === e.nodeType && e.querySelector("a[href]"), u = a ? a.getAttribute("href") : (UR.exec(tx) || [])[1], lb = tx.replace(DR, "");
      u && !a && (lb = lb.replace(u, "").replace(/[\s:：\-–]+$/, "").trim());
      u && (lb = lb.replace(/\s*미리\s?보기\s*/, " ").trim() || "강의 맛보기"); // 오른쪽에 '미리보기' 표시가 따로 붙어요
      cur.d.push({ x: lb, u: u && /^(https?:\/\/|\/)/.test(u) ? u : "" });
    } else desc.push(tx);
    if (m && cur && 1 === e.nodeType && e.hasAttribute("data-sf-part")) cur.part = true;
  }));
  return { desc: desc, items: items };
};
// (10/28) [수강 기간] 칸 글 → 고정 날짜 { s, e } (예: 2026.11.01 - 2026.12.31) 또는 결제일 기준 { n, u:'d'|'m' } (예: 결제일부터 90일 · 3개월)
SFUI.roomPeriod = function(t) {
  t = String(t || "");
  var D = /(\d{4})\s*[.\-\/년]\s*(\d{1,2})\s*[.\-\/월]\s*(\d{1,2})/g, a = [], m;
  while (m = D.exec(t)) a.push(new Date(+m[1], m[2] - 1, +m[3]).getTime());
  if (a.length) return { s: a[0], e: a.length > 1 ? a[1] + 864e5 - 1 : 0 };
  return (m = /(\d+)\s*(일|개월|달)/.exec(t)) ? { n: +m[1], u: "일" === m[2] ? "d" : "m" } : null;
};
// 실제 기간 { s, e } — 결제일 기준이면 결제일(yyyy-mm-dd)이 있어야 해요(결제일 포함 N일)
SFUI.roomRange = function(p, paid) {
  if (!p) return null;
  if (p.s) return { s: p.s, e: p.e };
  var b = paid ? Date.parse(String(paid).replace(/-/g, "/")) : 0;
  if (!b) return null;
  var e = new Date(b);
  "d" === p.u ? e.setDate(e.getDate() + p.n) : e.setMonth(e.getMonth() + p.n);
  return { s: b, e: e.getTime() - 1 };
};
SFUI.roomDate = function(t) {
  var d = new Date(t);
  return d.getFullYear() + "." + ("0" + (d.getMonth() + 1)).slice(-2) + "." + ("0" + d.getDate()).slice(-2);
};
// 화면 글: '2026.11.01 - 2026.12.31' / 결제일을 모르면 '결제일부터 90일'
SFUI.roomLabel = function(p, paid) {
  var rg = SFUI.roomRange(p, paid);
  return rg ? SFUI.roomDate(rg.s) + (rg.e ? " - " + SFUI.roomDate(rg.e) : "") : p && p.n ? "결제일부터 " + p.n + ("d" === p.u ? "일" : "개월") : "";
};
// (10/28) 강의실용 상품 정보: 상품 상세 글의 [프로그램]·[수강 기간]·[강의실] 칸을 읽어요
//   → done({ idx, title, img, prog:{desc,items}|null, period, room:'/class-x' }) · 못 읽으면 done(null) · 같은 탭에서 5분 동안 다시 안 받아요
// (11/1) 섞은 줄 풀기: 상품 글의 [톡방]·[톡방 비밀번호]·[강의 영상]·[라이브 링크]·[다시보기] 값은 'SF1:…'로 섞어 넣어요(변환 도구)
//   상품 페이지 원본(HTML)은 로그인 없이 누구나 볼 수 있어서, 주소·비밀번호가 글자 그대로 보이지 않게 하려는 것 — 마음먹고 풀면 풀리는 가림이지 잠금은 아니에요
//   형식: 'SF1:' + base64url(UTF-8 글자 ^ 키). 섞지 않은 예전 줄도 그대로 읽어요
var SF1K = "sf-room|2026", SF1R = /^\s*SF1:([A-Za-z0-9_\-]+)\s*$/;
SFUI.unSF1 = function(tx) {
  var m = SF1R.exec(tx || "");
  if (!m) return tx;
  try {
    var b = atob(m[1].replace(/-/g, "+").replace(/_/g, "/")), u = new Uint8Array(b.length);
    for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i) ^ SF1K.charCodeAt(i % SF1K.length);
    return new TextDecoder().decode(u).replace(/\s+/g, " ").trim();
  } catch (x) { return ""; }
};
var roomRev = {}, roomQ = [], roomBusy = 0;
// 다시 읽기는 한 번에 2개씩(상품 글 한 장이 약 280KB라 강의실 카드 20개를 한꺼번에 받으면 느려요)
function roomQueue(f) {
  roomQ.push(f);
  (function next() {
    if (roomBusy >= 2 || !roomQ.length) return;
    roomBusy++, roomQ.shift()((function() { roomBusy--, next(); })), next();
  })();
}
// (12/9 사장님) again: 홈·라이브·모임 목록처럼 저장본으로 먼저 그린 화면도, 이 페이지에서 한 번은 상품 글을 다시 읽어
//   바뀌었으면 'sf:roominfo' 알림 → 그 화면이 다시 그려요(일시를 지우거나 바꾸면 30분 기다리지 않고 바로)
SFUI.roomInfo = function(idx, done, again) {
  var k = "sf_room6_" + idx, C = null; // (10/31) room6: [톡방 비밀번호](chatPw)·[라이브 링크](live) // (10/29) room3: 모임 안내(meet)·일시(start) 추가 · (10/30) room4: [다시보기](replay) · room5: [라이브 안내](meet.sec)
  try { C = JSON.parse(sessionStorage.getItem(k) || "null"); } catch (x) {}
  if (C && Date.now() - C.at < 18e5) { // (10/31) 5분 → 30분: 나의 강의실이 상품 글을 매번 다시 받느라 느렸어요
    done(C);
    // (11/1) 저장본으로 먼저 그리고, 나의 강의실·강의실에서는 5분 넘은 저장본이면 상품 글을 뒤에서 한 번 다시 읽어요
    //   → [톡방]·[톡방 비밀번호]·[강의 영상]·[라이브 링크]를 지우거나 바꾸면 30분 기다리지 않고 'sf:roominfo' 알림으로 그 자리에서 다시 그려요
    if (!roomRev[idx] && (again || Date.now() - C.at > 3e5 && (/sf=room/.test(location.search) || /^\/class\/?$/.test(location.pathname)))) {
      roomRev[idx] = 1;
      roomQueue((function(fin) {
        roomLoad(idx, k, (function(o) {
          var sig = function(v) { return JSON.stringify([v.title, v.chat, v.chatPw, v.live, v.replay, v.room, v.videos, v.period, v.prog, v.meet, v.start, v.consult]); };
          if (o && sig(o) !== sig(C)) try { document.dispatchEvent(new CustomEvent("sf:roominfo", { detail: { idx: +idx } })); } catch (x) {}
          fin();
        }));
      }));
    }
    return;
  }
  roomLoad(idx, k, done);
};
function roomLoad(idx, k, done) {
  if (!idx || !window.fetch || !window.DOMParser) return done(null);
  fetch("/shop_view/?idx=" + idx + (/preview_mode=1/.test(location.search) ? "&preview_mode=1" : ""), { credentials: "same-origin" }).then((function(r) {
    return r.ok ? r.text() : "";
  })).then((function(t) {
    var d = t && new DOMParser().parseFromString(t, "text/html");
    if (!d) return done(null);
    var tp = d.getElementById("prodDetailPC") || d.getElementById("prodDetailMobile"), W = tp && tp.content || d.getElementById("prod_detail_body");
    var og = d.querySelector('meta[property="og:image"]'), o = { at: Date.now(), idx: +idx, title: ((d.querySelector(".view_tit") || {}).textContent || "").trim(), img: og && og.getAttribute("content") || "", room: "", chat: "", period: null, prog: null };
    var RE = /^\s*[\[【]\s*([^\[\]【】]{1,20}?)\s*[\]】]\s*$/, sec = "", P = [], pt = "", VR = /^(\d+)\s*(?:회차?|강)\s*[|:：\-]?\s*(https?:\/\/\S+)$/;
    o.videos = {};
    // (12/9 사장님) 에디터에서 Shift+Enter로 '[톡방]<br>주소<br>[연관상품]'처럼 한 문단에 붙으면 [톡방]을 못 읽고
    //   완료 화면이 카카오 채널로 갔어요 → 이미지 없는 문단은 줄바꿈마다 한 줄로 나눠 읽어요(받아 온 사본만 바꿔요)
    W && [].forEach.call(W.querySelectorAll("p,div"), (function(x) {
      if (!x.parentNode || !x.querySelector("br") || x.querySelector("p,div,li,h1,h2,h3,h4,h5,h6,img,iframe,video,table")) return;
      x.innerHTML.split(/<br\s*\/?>/i).forEach((function(s) {
        var q = x.ownerDocument.createElement("p");
        q.innerHTML = s, x.parentNode.insertBefore(q, x);
      }));
      x.parentNode.removeChild(x);
    }));
    W && [].forEach.call(W.querySelectorAll("p,h1,h2,h3,h4,h5,h6,li,div"), (function(x) {
      if (x.querySelector("p,div,li,h1,h2,h3,h4,h5,h6")) return;
      var tx = SFUI.unSF1((x.textContent || "").replace(/\s+/g, " ").trim()), m = RE.exec(tx);
      if (m) return void (sec = m[1].replace(/\s+/g, ""), "상담" === sec && (o.consult = 1)); // (12/11 사장님) [상담] 상품 → 완료 화면·나의 강의실이 상담 안내로
      if (!tx) return;
      if (/^(프로그램|커리큘럼|회차|수업구성)/.test(sec)) P.push(x);
      else if ("수강기간" === sec) pt || (pt = tx);
      else if (/^(카?톡방|단톡방|소통방|오픈채팅(방)?)(주소|링크)?$/.test(sec) && !o.chat) {
        // [톡방] 오픈채팅 주소 → 나의 강의실·강의실의 '톡방 입장' 버튼
        // (12/12) 글에 주소가 그대로 있으면 그 주소 먼저 — 편집기가 'https://pf.kakao' 까지만 링크로 잘라 걸어 둔 일이 있었어요
        //   카카오 채널 주소(pf.kakao.com/_아이디)는 채널 프로필 대신 1:1 채팅(/chat)으로 바로
        var ca = x.querySelector("a[href]"), cu = (/(https?:\/\/\S+)/.exec(tx) || [])[1] || (ca ? ca.getAttribute("href") : "");
        cu = cu.replace(/^(https?:\/\/pf\.kakao\.com\/_\w+)\/?$/, "$1/chat");
        /^https:\/\/[^\s"'<>]+$/.test(cu) && (o.chat = cu);
      } else if (/^((카?톡방|소통방|오픈채팅(방)?))?비(밀)?번(호)?$/.test(sec) && !o.chatPw) {
        // (10/31) [톡방 비밀번호] 한 줄 → 입장 안내 팝업에 바로 보여줘요(복사 버튼)
        o.chatPw = tx.replace(/^(비밀번호|비번)\s*[:：]\s*/, "").slice(0, 40);
      } else if (/^라이브(링크|주소)$/.test(sec) && !o.live) {
        // (10/31) [라이브 링크] Zoom·구글 미트 등 주소 → 시작 20분 전부터 '라이브 링크 입장하기'
        var la = x.querySelector("a[href]"), lu = la ? la.getAttribute("href") : (/(https?:\/\/\S+)/.exec(tx) || [])[1] || "";
        /^https:\/\/[^\s"'<>]+$/.test(lu) && (o.live = lu);
      } else if (/^다시보기(주소|링크|영상)?$/.test(sec) && !o.replay) {
        // (10/30) [다시보기] 주소 한 줄 → 끝난 무료 라이브 카드의 '다시보기' 버튼(없으면 '종료')
        var ra = x.querySelector("a[href]"), ru = ra ? ra.getAttribute("href") : (/(https?:\/\/\S+)/.exec(tx) || [])[1] || "";
        /^https:\/\/[^\s"'<>]+$/.test(ru) && (o.replay = ru);
      } else if (/^(강의)?영상(주소)?$/.test(sec)) {
        // [강의 영상] '1회차 https://vimeo.com/…' 한 줄씩 → 마이페이지 강의실의 바로보기
        var vm = VR.exec(tx), va = x.querySelector("a[href]");
        vm && (o.videos[+vm[1]] = va && /^https?:/.test(va.getAttribute("href")) ? va.getAttribute("href") : vm[2]);
      }
      else if (/^강의실(주소)?$/.test(sec) && !o.room) {
        var a = x.querySelector("a[href]"), u = (a ? a.getAttribute("href") : tx).replace(/^(https?:\/\/)?[^\/\s]*imweb\.me/, "").replace(/^(https?:\/\/)?(www\.)?seniorfuture\.[a-z.]+/, "");
        /^\/[\w\-\/]*$/.test(u) && (o.room = u);
      }
    }));
    o.period = SFUI.roomPeriod(pt), o.prog = P.length ? SFUI.progItems(P) : null;
    // (10/29) 모임: [모임 안내] 칸 + 상품명 일시 → 커뮤니티 목록 카드가 써요
    o.meet = SFUI.meetParse(W), o.start = SFUI.meetDate((/\[([^\[\]]*\d{1,2}:\d{2})\]\s*$/.exec(o.title) || [])[1] || "");
    try { sessionStorage.setItem(k, JSON.stringify(o)); } catch (x) {}
    done(o);
  }))["catch"]((function() {
    done(null);
  }));
};
// (10/29) 날짜 글 → ISO: '2026.11.12 18:00' · '2026/11/14 14:00' · '11/14 14:00'(올해, 반년 넘게 지났으면 내년) · 시각이 없으면 그날 23:59
SFUI.meetDate = function(v) {
  var m = /(?:(\d{4})\s*[.\/\-년]\s*)?(\d{1,2})\s*[.\/\-월]\s*(\d{1,2})\s*일?\.?(?:\s*\([^)]*\))?(?:\s*(\d{1,2}):(\d{2}))?/.exec(String(v || ""));
  if (!m) return "";
  var now = new Date(), y = m[1] ? +m[1] : now.getFullYear(), d = new Date(y, +m[2] - 1, +m[3], m[4] ? +m[4] : 23, m[4] ? +m[5] : 59);
  !m[1] && d.getTime() < now.getTime() - 15552e6 && d.setFullYear(y + 1);
  return isNaN(d.getTime()) ? "" : d.toISOString();
};
// (10/30) 모임 일시 = 기간(교육 수강 기간처럼): '2026.11.14 14:00 - 18:00' · '2026.11.14 14:00 - 2026.11.15 12:00'
//   · '2026.11.04 - 2026.11.25 (매주 화 19:30)'(시작 시각은 괄호 안 시각) → { start, end } · 끝이 없으면 end ''
SFUI.meetRange = function(v) {
  v = String(v || "");
  var pr = v.split(/\s*[~～–—]\s*|\s+-\s+/), a = pr[0] || "", b = pr[1] || "", DT = /\d{1,2}\s*[.\/\-월]\s*\d{1,2}/, TM = /(\d{1,2}):(\d{2})/;
  var tm = TM.exec(a) || TM.exec(v), st = SFUI.meetDate(a), en = "";
  if (st && !TM.test(a)) { var d0 = new Date(st); d0.setHours(tm ? +tm[1] : 0, tm ? +tm[2] : 0, 0, 0); st = d0.toISOString(); }
  if (st && b) {
    if (DT.test(b)) en = SFUI.meetDate(b.replace(/\([^)]*\)/g, ""));
    else if (TM.test(b)) { var t2 = TM.exec(b), d1 = new Date(st); d1.setHours(+t2[1], +t2[2], 0, 0); en = d1.toISOString(); }
  }
  return { start: st, end: en };
};
// 시각이 정해지지 않은 라이브는 한국 달력 날짜로만 D-day를 표시해요.
SFUI.liveDaysUntil = function(v, now) {
  var m = /^(\d{4})\s*[.\/\-년]\s*(\d{1,2})\s*[.\/\-월]\s*(\d{1,2})\s*일?\s*(?:\([^)]*\))?$/.exec(v || "");
  if (!m) return null;
  var date = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  if (date.getUTCFullYear() !== +m[1] || date.getUTCMonth() !== +m[2] - 1 || date.getUTCDate() !== +m[3]) return null;
  return date.getTime() / 864e5 - Math.floor((now + 324e5) / 864e5);
};
// (10/29) 모임 상세 글 [모임 안내] 칸(교육의 [수강 기간]처럼): '이름: 값' 한 줄씩
//   구분(모임·이벤트…) · 방식(온라인·오프라인) · 장소 · 마감(신청 마감 일시) · 정원 · 일시(상품명에 없을 때만) · 그 밖의 줄은 모임 안내 상자에 그대로
SFUI.meetParse = function(W) {
  var o = { rows: [] }, RE = /^\s*[\[【]\s*([^\[\]【】]{1,20}?)\s*[\]】]\s*$/, sec = "";
  W && [].forEach.call(W.querySelectorAll("p,h1,h2,h3,h4,h5,h6,li,div"), (function(x) {
    if (x.querySelector("p,div,li,h1,h2,h3,h4,h5,h6")) return;
    var tx = (x.textContent || "").replace(/\s+/g, " ").trim(), m = RE.exec(tx);
    if (m) return void (sec = m[1].replace(/\s+/g, ""));
    if (!tx || !/^(모임|행사|이벤트|라이브)(안내|정보)$/.test(sec)) return;
    o.sec = /^라이브/.test(sec) ? "live" : "meet"; // (10/30) [라이브 안내] = 무료 라이브 일시·마감·방식(상품명 [ ] 대신 본문에)
    if (o.sec === "live" && x.hasAttribute("data-sf-hide-live-guide")) o.hideGuide = true;
    var kv = /^([^:：]{1,10}?)\s*[:：]\s*(.+)$/.exec(tx);
    if (!kv) return;
    var key = kv[1].replace(/\s+/g, ""), v = kv[2].trim();
    if (o.sec === "live" && key === "진행일") o.day = v;
    /^(구분|종류|유형)$/.test(key) ? o.kind = v : /^(방식|형태|진행방식)$/.test(key) ? o.mode = v : /^(장소|위치)$/.test(key) ? o.place = v
      : /^(신청)?마감$|^모집마감$/.test(key) ? o.deadline = SFUI.meetDate(v) : /^(일시|날짜|기간)$/.test(key) ? (kv = SFUI.meetRange(v), o.start = kv.start, o.end = kv.end, o.when = v)
      : /^(정원|인원|모집인원)$/.test(key) ? o.cap = v : o.rows.push([ kv[1].trim(), v ]);
  }));
  return o;
};
// 장소 + 방식 한 줄: '서울 성동구 성수동 · 오프라인' (장소에 이미 방식이 있으면 그대로)
SFUI.meetPlace = function(o) {
  var pl = o && o.place || "", md = o && o.mode || "";
  return pl && md && pl.indexOf(md) < 0 ? pl + " · " + md : pl || md;
};
// (10/30) 상세 글(<template id="prodDetailPC">)은 2초 남짓이면 다 오는데, 아임웹 스크립트가 끝나는(DOMContentLoaded) 4초쯤까지 기다렸다 그려서
//   신청란이 늦게 떴어요 → 읽는 중이면 0.05초마다 보다가 상세 글·신청 칸이 생기는 즉시 그려요(그 뒤 DOMContentLoaded 때는 once 로 건너뜀)
document.readyState === "loading" && (function() {
  // 상세 글 칸이 '다 읽혔는지' = 그 칸(또는 감싼 칸) 뒤에 다음 요소가 생겼는지
  var closed = function(el) { for (; el && el !== document.body; el = el.parentNode) if (el.nextSibling) return !0; return !1; };
  var k = 0, iv = setInterval((function() {
    if (document.readyState !== "loading" || ++k > 300) return clearInterval(iv);
    document.body && document.body.classList.contains("shop_view") && closed(document.getElementById("prodDetailPC")) && document.querySelector(".goods_form_wrap") && (clearInterval(iv), SFUI.__pv && SFUI.__pv(document));
  }), 50);
})();
SFUI.register('productView', SFUI.__pv = function() {
  // ↓ 사이트 기준(10/22): 원본과 달라 사이트에 올라가 있는 코드로 맞춤

  if (document.body.classList.contains("shop_view")) {
    // (10/26) 상세 글(<template id="prodDetailPC">)은 페이지 맨 아래에 있어서, 그보다 먼저 돌면 [제목] 칸을 못 읽어요 → 다 읽힌 뒤 다시
    var w1 = document.getElementById("prod_detail_body");
    if (document.readyState === "loading" && !document.getElementById("prodDetailPC") && !(w1 && w1.textContent.trim())) {
      window.__sfPvWait || (window.__sfPvWait = 1, document.addEventListener("DOMContentLoaded", (function() {
        window.SFUI && SFUI.init && SFUI.init(document);
      })));
      return;
    }
    var e = document.querySelector(".goods_wrapper"), s = document.querySelector(".goods_form_wrap");
    if (e && s && SFUI.once(e, "ProductView")) {
      // (10/31) 모임·라이브 상품을 /shop_view/ 로 열면(아임웹 주문 내역·검색 링크) 교육 모양이 됐어요 → 본문 [모임 안내]·[라이브 안내]로 종류를 정해요
      //   (주소를 옮기지 않는 이유: 게시 전엔 손님에게 /community·/live 메뉴가 없어 홈으로 가요)
      var pvKind = function() {
        if (/^\/community/.test(location.pathname)) return "meet";
        if (/^\/live/.test(location.pathname)) return "live";
        var tpM = document.getElementById("prodDetailPC") || document.getElementById("prodDetailMobile"), mv = SFUI.meetParse(tpM && tpM.content || document.getElementById("prod_detail_body"));
        return mv.sec || "course";
      };
      var t, a = window.SF_SITE || {}, n = new URLSearchParams(location.search).get("idx"), i = SFUI.shopItems && SFUI.shopItems()[n] || {}, r = i.type || pvKind(), c = "course" === r, o = "live" === r, p = "meet" === r, d = s.querySelector(".view_tit"), l = d ? d.textContent.trim() : document.title, f = String.fromCharCode(38), v = document.createElement("div"), u = [ "일", "월", "화", "수", "목", "금", "토" ], h = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4M16 3v4M3 10h18"/></svg>', b = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s7-6.2 7-11a7 7 0 10-14 0c0 4.8 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/></svg>', g = {
        3: [ "장기요양기관 운영 실무 입문: 인력·수가·평가까지 한 번에", "현장 운영자가 알려주는 6주 실무 과정", "763c8869ed481.jpg" ],
        4: [ "시니어 산업 지도: 2027 시장 구조와 기회 읽기", "숫자로 보는 시니어 시장과 진입 기회", "52414c2f66081.jpg" ],
        6: [ "시니어 고객을 위한 보험·신탁 상품 설계 실무", "연금·보험·신탁 상품 설계 실전", "c44590cd1fc7b.jpg" ],
        10: [ "시니어 비즈니스 창업 부트캠프 8주 과정", "아이템 검증부터 첫 고객까지 8주", "e733c00cd4254.jpg" ]
      }, rv = SFUI.reviewData || [], rk = 7 * n % (rv.length - 1) + 1, m = SFUI.spreadReviews(rv.slice(rk).concat(rv.slice(0, rk)), (function(e) { return e[4]; })), _ = { // (12/24 사장님) 상품마다 다른 후기부터
        course: {
          who: [ "장기요양기관을 새로 열었거나 인수를 준비하는 원장님", "평가·인력 기준이 매번 헷갈리는 실무 책임자", "요양 산업으로 커리어를 옮기려는 30~50대 직장인" ],
          points: [ [ "수가 구조", "등급별 수가와 가산 항목을 표 하나로 정리" ], [ "인력 기준", "배치 기준과 대체 인력 운영법" ], [ "평가 대비", "지표별 준비 서류 체크리스트" ] ],
          summary: "총 6회 · 회당 90분 · 온라인 라이브 + 다시보기 30일",
          chapters: [ [ "장기요양 제도 한눈에 보기: 등급·급여·수가", "90분" ], [ "인력 배치 기준과 채용·교육 운영", "90분" ], [ "수가 청구 실무와 자주 생기는 환수 사례", "90분" ], [ "평가 지표별 준비 서류 체크리스트", "90분" ], [ "보호자 상담과 민원 대응 스크립트", "90분" ], [ "운영 개선 Q&A와 우리 기관 진단 실습", "90분" ] ],
          teacher: {
            name: "김지현",
            role: "요양 & 돌봄 · 前 OO요양원 원장 · 장기요양 컨설턴트",
            bio: "요양원을 10년간 운영하며 평가 최우수 등급을 4회 받았어요. 지금은 신규 기관 200여 곳의 운영을 돕고 있어요.",
            href: "/experts#e1"
          },
          faq: [ [ "다시보기는 언제까지 볼 수 있나요?", "라이브가 끝난 다음 날부터 30일 동안 나의 강의실에서 다시 볼 수 있어요." ], [ "회사 교육비로 결제하고 세금계산서를 받을 수 있나요?", "네. 결제 후 고객센터로 사업자등록증을 보내 주시면 세금계산서를 발행해 드려요." ], [ "수강 신청 후 환불은 어떻게 하나요?", "마이페이지 › 결제 내역에서 환불을 신청할 수 있어요. 아래 환불 규정을 확인해 주세요." ] ],
          refund: "개강 전 100% 환불 · 1회차 수강 후 2/3 환불 · 3회차 이후 환불 불가 (예시 규정)"
        },
        live: {
          topics: [ "요양기관 평가 지표 6개, 무엇부터 준비할까", "평가 전 2주, 서류 점검 순서", "작년 평가에서 가장 많이 감점된 항목 TOP 5" ],
          speaker: {
            name: "김지현",
            bio: "요양 컨설턴트 · 前 OO요양원 원장. 평가 최우수 등급 4회, 신규 기관 200여 곳 운영 자문."
          },
          guide: [ [ "방식", "Zoom 온라인 라이브 (질문은 채팅으로)" ], [ "입장 링크", "시작 30분 전 문자·이메일 발송" ], [ "다시보기", "종료 후 7일간 신청자에게 제공" ], [ "대상", "요양기관 원장·실무자, 요양 산업 관심자" ] ],
          courses: [ 3, 4 ]
        },
        meet: {
          intro: "요양기관을 운영하는 원장님들이 매주 모여 운영 고민을 나눠요. 이번 기수는 ‘평가 대비’와 ‘인력 채용’을 주제로 4주 동안 진행해요.",
          checks: [ "기관 운영 1년 이상 원장·관리자", "매 회차 사례 1개씩 준비해 공유", "모임 후 자유 네트워킹 30분" ],
          schedule: [ [ "1주차", "오리엔테이션 · 우리 기관 소개" ], [ "2주차", "평가 대비 사례 공유" ], [ "3주차", "인력 채용·교육 사례 공유" ], [ "4주차", "정리 · 다음 기수 계획" ] ],
          host: {
            name: "윤미래 · 시니어퓨처 초청 연사",
            bio: "방문요양 프랜차이즈 대표, 지점 120곳 운영"
          },
          address: "서울 성동구 성수이로 00, 3층 시니어퓨처 라운지 (예시)"
        }
      }, w = {}, y = (a.details || a.courses || {})[n] || {};
      for (t in _[r]) w[t] = _[r][t];
      for (t in y) w[t] = y[t];
      var S = pe("div", "sf-pv sf-pv--" + r), x = pe("div", "sf-pv__main"), C = pe("aside", "sf-pv__side");
      C.setAttribute("data-sf-sticky", ""), C.setAttribute("data-gap", "24"), e.parentNode.insertBefore(S, e);
      var q = e.querySelector(".goods_thumbs_wrap");
      q && x.appendChild(q), C.appendChild(s), S.appendChild(x), S.appendChild(C), e.hidden = !0, 
      document.documentElement.classList.add("sf-pv-on");
      var I = c && (SFUI.cats || []).filter((function(e) {
        return e[0] === i.cat;
      }))[0], F = o ? [ "/live", "무료 라이브" ] : p ? [ "/community", "커뮤니티" ] : [ "/course", "교육" ], A = pe("nav", "sf-pv-crumb", '<a href="' + F[0] + '">' + F[1] + "</a>" + (I ? '<span aria-hidden="true">›</span><a href="/course?cat=' + I[0] + '">' + oe(I[1]) + "</a>" : "") + '<span aria-hidden="true">›</span><span aria-current="page">' + oe(p ? l : l.split(":")[0]) + "</span>");
      A.setAttribute("aria-label", "현재 위치"), S.parentNode.insertBefore(A, S);
      // (10/29) 모임: 상품 글 [모임 안내] → 태그(구분)·장소·방식·마감·정원 (코드 표 없이 사장님이 직접)
      var MI = null;
      if (p || o) { // (10/30) 무료 라이브도 [라이브 안내] 칸에서 일시·마감·방식
        var tp0 = document.getElementById("prodDetailPC") || document.getElementById("prodDetailMobile");
        MI = SFUI.meetParse(tp0 && tp0.content || document.getElementById("prod_detail_body"));
        MI.kind && (i.kind = MI.kind), (MI.place || MI.mode) && (i.place = SFUI.meetPlace(MI));
        MI.start && !i.start && (i.start = MI.start, i.end = MI.end || "");
        MI.end && (i.end = MI.end); // (10/30) 일시에 끝을 적었으면 그 기간
        MI.deadline ? i.deadline = MI.deadline : MI.start && !i.deadline && (i.deadline = MI.start);
      }
      // (10/30) SO: 아임웹 '판매기간 설정' 종료일이 지났거나 품절 → 아임웹이 구매 상자에 '판매 기간이 마감된 상품입니다'를 띄우고 버튼을 막아요 → 모집 마감
      var SO = /판매\s?기간이 마감/.test(s.textContent || "") || /품절/.test((s.querySelector(".buy_btns.pc") || {}).textContent || "");
      var U = s.querySelector("header"), j = Date.now(), k = SFUI.parseDate(i.deadline), B = SFUI.parseDate(i.start), E = SFUI.parseDate(i.end), M = SO || B && j >= B || k && j >= k, D = M ? '<span class="sf-tag sf-tag--closed">모집 마감</span>' : !M && k && k - j <= 2592e5 ? '<span class="sf-tag sf-tag--soon">마감 임박</span>' : '<span class="sf-tag sf-tag--recruit">모집 중</span>', L = "";
      // (10/23 2차) 꼬리표 = 목록에서 읽어 둔 아임웹 상품 배지(없으면 아래 badgeFetch 가 목록을 한 번 받아 채워요)
      var ht = null, PE = !1; // PE: 커뮤니티 신청 마감(종료) → 아래에서 신청 버튼을 막아요
      // (10/30) 상세 화면에 아임웹이 넣어 주는 상품 배지(제목 옆 .prod_icon)를 바로 읽어요 — 목록을 받아 오느라 1~2초 늦게 붙으면서
      //   그동안 가격이 제목 위로 올라가 보였어요. 요약 설명 #NEW 는 NEW 태그(아임웹이 '신상품'은 내보내지 않음)
      var DI = { BEST: "best", HOT: "hot", "오늘출발": "early", MD: "limited" }, dt = [];
      [].forEach.call(s.querySelectorAll(".view_tit .prod_icon"), (function(e) { var k = DI[(e.textContent || "").trim()]; k && dt.indexOf(k) < 0 && dt.push(k); }));
      var sgt = SFUI.sumTags ? SFUI.sumTags((s.querySelector(".goods_summary") || {}).textContent).tags || [] : [];
      dt = sgt.concat(dt.filter((function(x) { return sgt.indexOf(x) < 0; })));
      // 제목 칸이 있으면 그 배지가 정답(없으면 배지 없음) — 목록을 다시 받지 않아요
      try { ht = s.querySelector(".view_tit") ? dt : (SFUI.__hash || {})[n] || JSON.parse(sessionStorage.getItem("sf_badges") || "{}")[n] || null; } catch (x) {}
      SFUI.saveBadgeTags && SFUI.saveBadgeTags(n, dt.length ? dt : null);
      c && (ht || i.tags) && (L = SFUI.tagHtml ? SFUI.tagHtml(ht || i.tags) : ve(i.tags)), o && (L = D + (k && !M ? '<span class="sf-tag sf-tag--dday">D-' + Math.max(0, Math.round((new Date(k).setHours(0, 0, 0, 0) - new Date(j).setHours(0, 0, 0, 0)) / 864e5)) /* (10/30) 달력 날짜로(시간이 남아도 하루 더 세지 않게 — 카운트다운과 맞춤) */ + "</span>" : "") + '<span class="sf-tag sf-tag--free">무료</span>'), 
      // (10/30) 커뮤니티 상태는 목록과 같게(모집중 · 마감 임박 · 모집 마감)
      p && (D = SO ? [ "ended", "모집 마감" ] : SFUI.meetState({ start: i.start, end: MI && MI.end || "", deadline: i.deadline }), PE = "ended" === D[0], D ='<span class="sf-tag sf-tag--' + D[0] + '">' + D[1] + "</span>"),
      p && (L = '<span class="sf-tag sf-tag--' + ((SFUI.isEvent ? SFUI.isEvent(i.kind) : "이벤트" === i.kind) ? "event" : "meet") + '">' + oe(i.kind || "모임") + "</span>" + D),
      ht && !c && SFUI.tagHtml && (L += SFUI.tagHtml(ht));
      U && L && U.insertBefore(pe("div", "sf-tags sf-pv-tags", L), U.firstChild);
      ht || badgeFetch(n, (function(e) {
        if (e && SFUI.tagHtml) {
          var s = U && U.querySelector(".sf-pv-tags"), t = SFUI.tagHtml(e);
          c ? s ? s.innerHTML = t : U && U.insertBefore(pe("div", "sf-tags sf-pv-tags", t), U.firstChild) : s && s.insertAdjacentHTML("beforeend", t);
        }
      }));
      var N = s.querySelector(".pay_detail");
      if (N) {
        var T = N.querySelector(".real_price"), H = function(e) {
          return Number(String(e).replace(/[^0-9]/g, "")) || 0;
        }, O = [].filter.call(N.querySelectorAll("span, del, s, strike"), (function(e) {
          return e !== T && 0 === e.childElementCount && /원/.test(e.textContent) && (/^(DEL|S|STRIKE)$/.test(e.tagName) || /line-through/.test(getComputedStyle(e).textDecorationLine));
        }))[0];
        if (T && O && H(O.textContent) > H(T.textContent)) {
          var R = Math.round(100 * (1 - H(T.textContent) / H(O.textContent)));
          N.insertBefore(pe("div", "sf-pv-was", "<b>" + R + "%</b><s>" + oe(O.textContent.trim()) + "</s>"), N.firstChild), 
          O.style.display = "none";
        }
        // (10/30 사장님) 0원 상품은 가격 자리에 '무료'(교육·라이브·커뮤니티 모두 · 아래 고정 바·휴대폰 시트도 이 글을 읽어요)
        T && /^\s*0\s*원\s*$/.test(T.textContent) && (T.textContent = "무료");
      }
      // (11/11 사장님) 실물 배송 상품(본문 '상품 유형: 실물…')은 '구매하기' — 네이버페이 심사용 교안·워크북
      var PHt = document.getElementById("prodDetailPC") || document.getElementById("prodDetailMobile"), PTx = (PHt && PHt.content ? PHt.content.textContent : "") + ((document.getElementById("prod_detail_body") || {}).textContent || ""), PH = /상품\s*유형\s*:\s*실물/.test(PTx), PC = /[\[【]\s*상담\s*[\]】]/.test(PTx);
      var z = s.querySelector(".buy_btns.pc ._btn_buy"), P = o ? "무료로 신청하기" : p ? "참가 신청하기" : PC ? (T && /무료/.test(T.textContent) ? "무료 " : "") + "상담 신청하기" : PH ? "구매하기" : "수강 신청하기"; // (12/11) [상담] 상품
      PC && document.documentElement.classList.add("sf-consult"); // 휴대폰 아래 바·옵션 시트(r3/06)도 상담 글자로
      z && (z.textContent = P), s.querySelectorAll(".buy_btns.mobile ._btn_buy:not(.im-regularly), .buy_btns.mobile .defualt.buy:not(.im-regularly)").forEach((function(e) {
        e.textContent = P;
      }));
      // (11/2 사장님) 정기구독 상품(멤버십): 휴대폰 아래 두 버튼이 모두 '수강 신청하기'로 보였어요 → '정기구독 신청' · '1회 수강 신청'으로 나눠요
      //   PC 는 '정기구독'을 고르면 '정기구독 신청하기' 하나만(CSS qa/11)
      var RG = document.querySelector(".shop-content.use-regularly");
      RG && (s.querySelectorAll(".buy_btns .im-regularly").forEach((function(e) {
        e.textContent = e.classList.contains("_btn_regularly") ? "정기구독 신청하기" : "정기구독 신청";
      })), s.querySelectorAll(".buy_btns.mobile .defualt.buy:not(.im-regularly)").forEach((function(e) {
        e.textContent = "1회 수강 신청";
      })));
      // (10/30) 휴대폰: 옵션 시트를 열면 아임웹이 아래 버튼 글자를 '결제 이동하기'로 바꿔요(무료 라이브에도) → 종류에 맞는 글자로 되돌려요
      var MW = s.querySelector(".buy_btns.mobile"), fixM = function() {
        MW && !PE && [].forEach.call(MW.querySelectorAll(PH ? "._btn_buy, .defualt.buy:not(.im-regularly)" : "._btn_buy"), (function(e) { (PH ? e.textContent !== P : /(결제|신청)\s*이동|구매하기/.test(e.textContent)) && (e.textContent = P); }));
      };
      MW && (fixM(), new MutationObserver(fixM).observe(MW, { childList: !0, subtree: !0, characterData: !0 }));
      // (10/30) 커뮤니티: 신청 마감이 지나 '종료'면 신청 버튼도 막아요(PC·휴대폰)
      PE && [ z ].concat([].slice.call(s.querySelectorAll(".buy_btns.mobile ._btn_buy, .buy_btns.mobile .defualt.buy"))).forEach((function(e) {
        e && (e.textContent = "신청이 마감되었어요", e.classList.add("is-disabled"), e.setAttribute("aria-disabled", "true"));
      }));
      var Q = s.querySelector(".opt_block.total .body_font_color_70");
      Q && (Q.textContent = "상품 금액");
      var V = s.querySelector(".buy_btns.pc");
      if (o) {
        // (10/31) 본문에 따로 '마감'을 안 적으면 시작 시각까지 세요 → 문구도 '시작까지'
        U && k && !SO && U.appendChild(pe("div", "sf-countdown sf-pv-cd", '<span data-sf-countdown-label>' + (i.deadline && i.deadline !== i.start ? "신청 마감까지" : "시작까지") + ' 남은 시간</span><span class="sf-pv-cd__t"><b data-unit="d">0</b>일 <b data-unit="h">00</b>시간 <b data-unit="m">00</b>분 <b data-unit="s">00</b>초</span>'));
        var K = U && U.querySelector(".sf-pv-cd");
        K && (K.setAttribute("data-sf-countdown", ""), K.setAttribute("data-deadline", i.deadline), 
        K.setAttribute("data-ended-text", "신청이 마감되었어요"), d && U.insertBefore(K, d)), B && V && V.parentNode.insertBefore(pe("p", "sf-pv-when", h + "<span>" + le(B) + " " + fe(B) + (E ? " – " + fe(E) : "") + "</span>"), V), 
        V && V.parentNode.insertBefore(pe("button", "sf-pv-sharebtn", "공유하기"), V.nextSibling);
        if (U && !k && !M && MI && MI.day) {
          var days = SFUI.liveDaysUntil(MI.day, j);
          if (days !== null && days >= 0) {
            var dayCard = pe("div", "sf-countdown sf-pv-cd", '<span data-sf-countdown-label>라이브까지</span><span class="sf-pv-cd__t"><b>' + (days ? "D-" + days : "D-DAY") + "</b></span>");
            U.insertBefore(dayCard, d || null);
          }
        }
        if (B) {
          var startDay = le(B), endDay = E && le(E);
          var startTime = liveTime(B), endTime = E && liveTime(E);
          var sameDay = E && new Date(B).toDateString() === new Date(E).toDateString();
          if (sameDay && startTime.slice(0, 2) === endTime.slice(0, 2)) endTime = endTime.slice(3);
          var when = '<span>' + startDay + '</span> <span>' + startTime + (sameDay ? ' ~ ' + endTime : '') + '</span>';
          if (E && !sameDay) when += ' <span>~ ' + endDay + ' ' + endTime + '</span>';
          // (12/5 사장님) 휴대폰 무료 라이브: 날짜·남은 시간보다 제목이 먼저 — 날짜 줄을 맨 위가 아니라 제목 바로 아래에 넣어요(순서는 css r3/46)
          var mw = pe("p", "sf-pv-when sf-pv-mobile-when", h + '<span class="sf-pv-mobile-when__text">' + when + '</span>');
          if (U && d && d.parentNode === U) U.insertBefore(mw, d.nextSibling); else S.insertBefore(mw, S.firstChild);
        }
        var Z = s.querySelector(".sf-pv-sharebtn");
        Z && (Z.type = "button", Z.setAttribute("data-sf-share-link", "")), M && z && (z.textContent = "신청이 마감되었어요", 
        z.classList.add("is-disabled"));
      } else {
        var $ = pe("div", "sf-pv-share", "<div><strong>친구에게 추천하면 " + oe(window.SF_SHARE && SF_SHARE.rate || "00%") + ' 적립</strong><span>친구도 5% 적립금을 받아요</span></div><button type="button" class="sf-pv-share__btn" data-sf-reward-share data-title="' + oe(l) + '">공유하고 적립금 받기</button>');
        V && V.parentNode.insertBefore($, V.nextSibling);
      }
      function meetInfo(ttl) {
        // (10/27) 일시·장소·마감이 하나도 없으면(코드 표에 없는 새 모임) 빈 상자 대신 칸을 아예 빼요
        // (10/29) + 정원 · [모임 안내]의 그 밖의 줄(준비물·대상 등) · 마감에 시각까지
        var ic = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14"/></svg>', kt = k && new Date(k);
        // (10/30) 라이브는 장소 대신 '방식' · 마감 줄은 시작 시각과 다를 때만(마감은 판매기간 설정으로 — 날짜를 화면에 안 실어요)
        // (10/30) 일시에 끝을 적었으면 기간으로: '11월 14일 (토) · 14:00 – 18:00' · 날짜가 다르면 '… – 11월 25일 (수)' + 괄호 설명(매주 화 19:30)
        var ME = MI && MI.end && SFUI.parseDate(MI.end), sd = ME && new Date(ME).toDateString() === new Date(B).toDateString(), md = MI && MI.when && (/\(([^)]*\d{1,2}:\d{2}[^)]*)\)/.exec(MI.when) || [])[1];
        // 지난 모임의 정렬용 날짜를 실제 행사 일시로 표시하지 않아요.
        var scheduleLabel = p && i.displayWhen || ((i.date || (B ? le(B) : "")) + (B ? " · " + fe(B) : "") + (B && ME ? " – " + (sd ? fe(ME) : le(ME)) : "") + (md ? " (" + md + ")" : ""));
        var rows = [ [ h, "일시", scheduleLabel ],[ b, o && !(MI && MI.place) ? "방식" : "장소", i.place || "" ], [ '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5M16 4.8a3.5 3.5 0 010 6.4M18 14.8c1.8.7 3 2.5 3.5 5.2"/></svg>', "정원", MI && MI.cap || "" ] ].concat((MI && MI.rows || []).map((function(e) {
          return [ ic, e[0], e[1] ];
        })), [ [ '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>', "마감", k && !(B && k === B) ? le(k) + (kt && (kt.getHours() !== 23 || kt.getMinutes() !== 59) && !(B && k === B) ? " " + fe(k) : "") + "까지" : "" ] ]).filter((function(e) {
          return e[2];
        }));
        return rows.length ? '<section class="sf-pv-sec sf-pv-meetinfo"><h2>' + (ttl || "모임 안내") + '</h2><div class="sf-pv-infobox">' + rows.map((function(e) {
          return "<p>" + e[0] + "<b>" + e[1] + "</b><span>" + oe(e[2]) + "</span></p>";
        })).join("") + "</div></section>" : "";
      }
      // (10/26) 아임웹이 상세 글을 <template id="prodDetailPC"> 에 두고 늦게 꺼내요 → 비어 있으면 여기서 먼저 꺼내 읽어요
      (function() {
        var w0 = document.getElementById("prod_detail_body"), tp = document.getElementById("prodDetailPC") || document.getElementById("prodDetailMobile");
        if (!w0) return;
        var content = tp && tp.content && !w0.textContent.trim() ? tp.content.cloneNode(!0) : null;
        // 에디터가 loading 속성을 지워도 3× 상세 이미지 묶음의 첫 장만 먼저 불러와요.
        [].forEach.call((content || w0).querySelectorAll('img[width="1170"]'), (function(img, index) {
          if (index) img.setAttribute("loading", "lazy");
        }));
        if (content) w0.appendChild(content);
      })();
      // (10/27) 교육·무료 라이브·커뮤니티 상세를 같은 흐름으로: 소개 → 프로그램 → 강사(라이브 '연사'·커뮤니티 '호스트') → 후기 (탭은 이 4개만)
      //   후기 아래 '자주 묻는 질문'(펼침): 상세 설명 [자주 묻는 질문]의 Q/A + 교환·환불 안내 + 상품 문의(아임웹 문의 게시판)
      //   상세 설명의 예전 제목도 묶어요: [커리큘럼]·[진행 안내]·[프로그램 일정] → 프로그램, [강사 소개]·[연사]·[호스트] → 강사 칸
      var G = document.querySelector(".detail_detail_wrap"), J = document.querySelector(".detail_qna_wrap"), W = document.getElementById("prod_detail_body"), X = '<div class="sf-pv-own" data-sf-own></div>', Y = [], ee = "", FQ = [], OG = null, OW = W && ownSecs(W);
      var TL = c ? "강사" : o ? "연사" : "호스트", TH = c ? "강사 소개" : o ? "연사 소개" : "호스트";
      // (10/29) 하단 공통(쇼핑 설정 › 상품 상세 하단 공통)의 [운영 정책]·[환불 규정]만 있고 상세 글엔 [제목]이 없는 예시 상품(코드 표·SF_SITE.details)은
      //   예전 예시 화면을 그대로 두고, 그 두 칸만 '더 알아보기'로 가져와요(CF). 새 상품은 그대로 쓴 글 + 더 알아보기
      var CF = [];
      if (OW && OW.secs.length && OW.secs.every((function(e) {
        var k = secKind(e.t);
        return "policy" === k || "refund" === k;
      })) && !(W && (!(SFUI.__baseItems || {})[n] || SFUI.__baseItems[n].past) && !(a.items || {})[n] && !(a.details || a.courses || {})[n])) {
        OW.secs.forEach((function(e) {
          CF.push({ k: secKind(e.t), q: "교환·환불 안내" === e.t ? "환불 규정" : e.t, n: e.n });
        }));
        CF.sort((function(x, y) { return ("policy" === x.k ? 0 : 1) - ("policy" === y.k ? 0 : 1); }));
        [].forEach.call(W.querySelectorAll("p,h1,h2,h3,h4,h5,h6,div"), (function(x) {
          !x.querySelector("p,div") && /^\s*[\[【]\s*[^\[\]【】]{1,20}\s*[\]】]\s*$/.test(x.textContent) && (x.style.display = "none");
        }));
        OW = null;
      }
      // (10/23 2차) 예시 내용(가짜 강사·커리큘럼)은 예전부터 있던 상품(코드 표)이나 SF_SITE.details 가 있는 상품만. 새 상품은 쓴 글만 '소개'로
      !OW && W && (!(SFUI.__baseItems || {})[n] || SFUI.__baseItems[n].past) && !(a.items || {})[n] && !(a.details || a.courses || {})[n] && (OW = splitRefund({ pre: [].filter.call(W.childNodes, (function(e) {
        return !(1 === e.nodeType && /^(STYLE|SCRIPT)$/.test(e.tagName));
      })), secs: [] }));
      function sec(id, h, body, own) {
        // (10/27 v2) 쓴 글로 만든 칸은 큰 제목(소개·프로그램·강사 소개)을 화면에서 숨겨요(탭으로 이동, 읽기 도구용으로만 남김)
        return '<section id="' + id + '" class="sf-pv-sec' + (own ? ' sf-pv-ownsec" data-sf-own-g="' + own : "") + '"><h2' + (own ? ' class="sf-pv-srh"' : "") + ">" + h + "</h2>" + (body || "") + "</section>";
      }
      if (OW) {
        // 사장님이 쓴 글로 칸 만들기
        OG = { intro: [], program: [], teacher: [] };
        var hasPre = OW.pre.some((function(e) {
          return (e.textContent || "").trim() || e.querySelector && e.querySelector("img,iframe,video,table");
        }));
        hasPre && OG.intro.push({ n: OW.pre });
        // (10/27 v2) 더 알아보기 = [운영 정책] → [환불 규정] 순서(하단 공통). [자주 묻는 질문]을 쓴 상품은 그 뒤에 이어 붙여요
        var MP = [], MR = [], MQ = [];
        OW.secs.forEach((function(e) {
          var k = secKind(e.t);
          if ("period" === k) {
            // (10/28) [수강 기간] → 오른쪽 구매 상자에 '수강 기간 …' 한 줄 / [강의실] → 화면에는 안 보여요(나의 강의실이 읽어요)
            var pl = SFUI.roomLabel(SFUI.roomPeriod(e.n.map((function(x) { return x.textContent || ""; })).join(" ")));
            pl && V && V.parentNode.insertBefore(pe("p", "sf-pv-when sf-pv-period", h + "<span>수강 기간 " + oe(pl) + "</span>"), V);
          } else if ("rel" === k) {
            // (12/8) 상품 번호(또는 상품 주소의 idx=번호)만 모아 두면 productRelated 가 읽어요
            var rn = e.n.map((function(x) { return (x.textContent || "") + " " + (x.querySelectorAll ? [].map.call(x.querySelectorAll("a[href]"), (function(a) { return a.getAttribute("href"); })).join(" ") : ""); })).join(" ").replace(/idx=/g, " ").match(/\d+/g);
            rn && S.setAttribute("data-sf-rel", rn.join(","));
          } else if ("room" === k || "meet" === k) {
            // 숨김 ([모임 안내]는 위 '모임 안내' 상자로)
            // (12/6) [라이브 안내]·[모임 안내] 아래에 붙인 이미지부터는 버리지 않고 '소개' 칸으로 (임기웅 무료 라이브 상세 이미지가 안 보이던 문제)
            var mi = -1;
            "meet" === k && e.n.some((function(x, s) {
              return 1 === x.nodeType && (/^(IMG|IFRAME|VIDEO)$/.test(x.tagName) || x.querySelector("img,iframe,video")) && (mi = s, !0);
            }));
            mi >= 0 && OG.intro.push({ n: e.n.slice(mi) });
          } else if ("consult" === k) e.n.length && OG.intro.push({ n: e.n });
          else if ("faq" === k) {
            var qa = parseQA(e.n);
            qa ? qa.forEach((function(x) { MQ.push({ q: x[0], n: x[1] }); })) : MQ.push({ q: e.t, n: e.n });
          } else if ("policy" === k) MP.push({ q: e.t, n: e.n });
          else if ("refund" === k) MR.push({ q: "교환·환불 안내" === e.t ? "환불 규정" : e.t, n: e.n });
          else OG[k].push({ t: "intro" === k && !/^(소개|.{0,6}\s?소개)$/.test(e.t) ? e.t : "", n: e.n });
        }));
        FQ = MP.concat(MR, MQ);
        (p || o && MI && MI.sec && !MI.hideGuide) && (ee += meetInfo(o ? "라이브 안내" : "모임 안내"));
        OG.intro.length && (Y.push([ "sf-pv-intro", "소개" ]), ee += sec("sf-pv-intro", "소개", "", "intro"));
        OG.program.length && (Y.push([ "sf-pv-program", "프로그램" ]), ee += sec("sf-pv-program", "프로그램", "", "program"));
        OG.teacher.length && (Y.push([ "sf-pv-teacher", TL ]), ee += sec("sf-pv-teacher", TH, "", "teacher"));
      } else if (c) {
        Y.push([ "sf-pv-intro", "소개" ], [ "sf-pv-program", "프로그램" ], [ "sf-pv-teacher", TL ]);
        ee += sec("sf-pv-intro", "이런 분께 추천해요", he(w.who) + '<h3 class="sf-pv-h3">이 강의에서 배우는 것</h3><ol class="sf-pv-points">' + w.points.map((function(e, s) {
          return "<li><small>0" + (s + 1) + "</small><strong>" + oe(e[0]) + "</strong><p>" + oe(e[1]) + "</p></li>";
        })).join("") + "</ol>" + X);
        ee += sec("sf-pv-program", "프로그램", '<p class="sf-pv-sub">' + oe(w.summary) + '</p><div class="sf-pv-chapters" data-sf-accordion>' + w.chapters.map((function(e, s) {
          return '<div data-sf-acc-item><button type="button" data-sf-acc-trigger><b>' + (s + 1) + "회차</b><span>" + oe(e[0]) + "</span><em>" + oe(e[1] || "") + "</em></button><div data-sf-acc-panel>" + oe(e[2] || "회차별 자료와 실습 과제가 함께 제공돼요.") + "</div></div>";
        })).join("") + "</div>");
        var se = w.teacher;
        ee += sec("sf-pv-teacher", TH, '<div class="sf-pv-teacher"><span class="sf-pv-teacher__photo" aria-hidden="true"></span><div><strong>' + oe(se.name) + "</strong><small>" + oe(se.role) + "</small><p>" + oe(se.bio) + '</p><a href="' + oe(se.href || "/experts") + '">강사 프로필 보기 <span aria-hidden="true">›</span></a></div></div>');
        w.faq.forEach((function(e) { FQ.push({ q: e[0], h: oe(e[1]) }); }));
        w.refund && FQ.push({ q: "환불 규정", h: oe(w.refund) });
      } else if (o) {
        Y.push([ "sf-pv-intro", "소개" ], [ "sf-pv-program", "프로그램" ], [ "sf-pv-teacher", TL ]);
        var te = (B ? [ [ "일시", le(B) + " " + fe(B) + (E ? " – " + fe(E) : "") ] ] : []).concat(w.guide);
        ee += sec("sf-pv-intro", "이런 내용을 다뤄요", he(w.topics) + X);
        ee += sec("sf-pv-program", "프로그램", '<dl class="sf-pv-guide">' + te.map((function(e) {
          return "<div><dt>" + oe(e[0]) + "</dt><dd>" + oe(e[1]) + "</dd></div>";
        })).join("") + "</dl>");
        ee += sec("sf-pv-teacher", TH, '<div class="sf-pv-teacher sf-pv-teacher--s"><span class="sf-pv-teacher__photo" aria-hidden="true"></span><div><strong>' + oe(w.speaker.name) + "</strong><p>" + oe(w.speaker.bio) + "</p></div></div>");
        var mc = w.courses.filter((function(e) { return g[e]; }));
        mc.length && (ee += '<section class="sf-pv-sec"><h2>라이브 후 더 깊게 배우고 싶다면</h2><ul class="sf-pv-more">' + mc.map((function(e) {
          var s = g[e], t = SFUI.shopItems && SFUI.shopItems()[e] || {};
          return '<li><a class="sf-ccard" href="/course/?idx=' + e + '"><span class="sf-ccard__thumb"><img src="https://cdn.imweb.me/upload/S20261016dceb77aecc2e2/' + s[2] + '" alt="" loading="lazy"></span><span class="sf-ccard__body"><strong>' + oe(s[0]) + "</strong><p>" + oe(s[1]) + '</p><span class="sf-tags">' + ve(t.tags || []) + "</span></span></a></li>";
        })).join("") + "</ul></section>");
      } else {
        Y.push([ "sf-pv-intro", "소개" ], [ "sf-pv-program", "프로그램" ], [ "sf-pv-teacher", TL ]);
        ee += meetInfo();
        ee += sec("sf-pv-intro", "모임 소개", '<p class="sf-pv-lead">' + oe(w.intro) + "</p>" + he(w.checks) + X);
        ee += sec("sf-pv-program", "프로그램", '<dl class="sf-pv-guide sf-pv-guide--rows">' + w.schedule.map((function(e) {
          return "<div><dt>" + oe(e[0]) + "</dt><dd>" + oe(e[1]) + "</dd></div>";
        })).join("") + "</dl>");
        ee += sec("sf-pv-teacher", TH, '<div class="sf-pv-teacher sf-pv-teacher--s"><span class="sf-pv-teacher__photo" aria-hidden="true"></span><div><strong>' + oe(w.host.name) + "</strong><p>" + oe(w.host.bio) + "</p></div></div>");
      }
      // (10/29) 예시 상품: 하단 공통 [운영 정책]·[환불 규정]을 맨 앞에, 예시 '환불 규정'은 빼요
      CF.length && (FQ = CF.concat(FQ.filter((function(e) { return "환불 규정" !== e.q; }))));
      Y.push([ "sf-pv-review", "후기" ]), ee += ue();
      // (10/27 v2) 후기 아래 '더 알아보기'(탭 없음): 운영 정책 · 환불 규정 제목을 누르면 펼쳐져요. 상품 문의 게시판은 빼요
      J && (J.hidden = !0);
      FQ.length && (ee += '<section id="sf-pv-faq" class="sf-pv-sec"><h2>더 알아보기</h2><div class="sf-pv-faq sf-pv-more2" data-sf-accordion>' + FQ.map((function(e, s) {
        return '<div data-sf-acc-item><button type="button" data-sf-acc-trigger><span>' + oe(e.q) + '</span></button><div data-sf-acc-panel data-sf-fq="' + s + '">' + (e.h || "") + "</div></div>";
      })).join("") + "</div></section>");
      var ae = pe("nav", "sf-tabs sf-pv-tabs", Y.map((function(e, s) {
        return '<a href="#' + e[0] + '" class="sf-tab' + (s ? "" : " is-active") + '">' + e[1] + "</a>";
      })).join(""));
      OW && ae.classList.add("sf-pv-tabs--own"), ae.setAttribute("data-sf-anchor-tabs", ""), ae.setAttribute("data-offset", "130"),
      ae.setAttribute("aria-label", "상세 내용 바로가기"), x.appendChild(ae);
      var ne = pe("div", "sf-pv-secs", ee);
      x.appendChild(ne);
      var ie = ne.querySelector("[data-sf-own]");
      G && ie && ie.appendChild(G);
      var re = document.querySelector(".detail_detail_wrap_mobile");
      re && ie && ie.appendChild(re), W && ie && !W.textContent.trim() && !W.querySelector("img") && ie.classList.add("is-empty");
      // (10/28) 예시 내용 상품(3·11 등): 상세 글에 붙은 '하단 공통'(<교환 및 반품 가능 기간> …)이 소개 칸에 그대로(휴대폰은 아임웹이 늦게 한 번 더 넣어 두 번) 보였어요
      //   → '더 알아보기'에 환불 규정이 있으면 소개 칸에서는 그 줄부터 끝까지 숨기고, 없으면(무료 라이브 예시) 두 번째부터만 숨겨요. 남는 글이 없으면 칸째 숨겨요
      if (!OW && ie) {
        var hasRf = FQ.some((function(e) { return "환불 규정" === e.q; }));
        var rf1 = null; // 환불 규정이 없을 때 남겨 둘 첫 번째 안내 상자
        var hideRf = function() {
          ie.style.display = "";
          [].forEach.call(ie.querySelectorAll(".shop_view_body, #prod_detail_body"), (function(el) { sizeBodyImages(el, false); }));
          [].forEach.call(ie.querySelectorAll("p,div"), (function(x) {
            // (10/29) 하단 공통 [운영 정책]·[환불 규정] 제목 줄(휴대폰용 사본 포함)부터도 숨겨요 — 그 내용은 '더 알아보기'에 있어요
            if (x.querySelector("p,div") || !(/^\s*[<＜〈]\s*(교환|반품|환불)/.test(x.textContent || "") || CF.length && /^\s*[\[【]\s*(운영|학습|이용|수강)?\s?(정책|규정|안내)\s*[\]】]\s*$|^\s*[\[【]\s*환불\s?규정\s*[\]】]\s*$/.test(x.textContent || ""))) return;
            if (!hasRf && x.offsetParent && (!rf1 || rf1 === x.parentElement)) return void (rf1 = x.parentElement);
            if (!hasRf && rf1 === x.parentElement) return;
            for (var s = x; s; s = s.nextElementSibling) s.style.display = "none";
          }));
          var left = [].some.call(ie.querySelectorAll("p,li,h1,h2,h3,h4,img,iframe,video,table"), (function(x) {
            return x.offsetParent && ((x.textContent || "").trim() || /^(IMG|IFRAME|VIDEO|TABLE)$/.test(x.tagName));
          }));
          ie.style.display = left ? "" : "none";
        };
        hideRf(), setTimeout(hideRf, 1200), setTimeout(hideRf, 3500);
      }
      function sizeBodyImages(t, restoreSrc) {
        [].forEach.call(t.querySelectorAll("img"), (function(e) {
          var s = e.getAttribute("data-src") || e.getAttribute("data-original");
          var block = e.parentElement;
          if ((block === t || (block.parentElement === t && /^(P|DIV)$/.test(block.tagName) && block.children.length === 1 && !block.textContent.trim()))
              && SFUI.once(e, "PvFullWidth")) {
            var fullWidth = function() {
              var widthAttr = e.getAttribute("width");
              var detail3x = widthAttr === "1170" && e.style.width === "100%";
              if (!detail3x && e.naturalWidth !== 390 && widthAttr !== "390" && e.style.width !== "390px") return;
              e.classList.add("sf-pv-fullwidth");
              if (block !== t) block.classList.add("sf-pv-fullwidth-row");
            };
            fullWidth();
            if (!e.complete || s) e.addEventListener("load", fullWidth, { once: true });
          }
          restoreSrc && s && !e.getAttribute("src") && (e.src = s);
        }));
      }
      function body(list) {
        var t = pe("div", "sf-pv-ownbody shop_view_body fr-view");
        list.forEach((function(e) {
          t.appendChild(e);
        }));
        sizeBodyImages(t, true);
        return t;
      }
      // (10/27 v2) [프로그램] 글 → 회차 목록(모두 펼친 상태로 시작)
      //   첫 줄들(예: 총 6회 · 회당 90분 · 온라인) = 설명 / '# 제목 | 90분' = 한 회차 / '- 세부' = 그 회차 안 내용
      //   세부 줄에 링크를 걸면(또는 주소를 붙여 쓰면) 파란 글씨 + ▶ + '미리보기' 로 보이고 누르면 이동해요
      //   예전처럼 '1회차 · 주제 (90분)'으로 쓴 줄도 회차로 읽어요. 회차 줄이 하나도 없으면 null(쓴 글 그대로)
      //   (10/27) 기본 입력 = '1회차 제목' (구분 기호 없이 띄어쓰기만, 시간 없이) → 화면도 '1회차 제목'
      //   (10/29) 맨 위에 '프로그램' 제목(수강생 후기와 같은 머리 모양) → 그 아래 설명 줄(쓴 그대로) → 회차(처음부터 모두 펼침)
      function progBox(list) {
        var PI = SFUI.progItems(list), desc = PI.desc, items = PI.items;
        if (!items.length) return null;
        // (10/29) 설명 줄을 제목 칸 안에 넣어 '수강생 후기'와 같은 간격(제목 → 설명 6px, 설명 → 목록 20px)
        var h2 = '<div class="sf-pv-sechead"><div><h2>프로그램</h2>' + (desc.length ? '<p class="sf-pv-sub sf-pv-progsub">' + desc.map(oe).join("<br>") + "</p>" : "") + '</div></div><div class="sf-pv-chapters sf-pv-chapters--own" data-sf-accordion>' + items.map((function(e, s) {
          var label = e.part ? "PART " + (s + 1) : (s + 1) + (e.u || "회차");
          return '<div data-sf-acc-item class="is-open"><button type="button" data-sf-acc-trigger><b>' + label + "</b><span>" + oe(e.t) + "</span>" + (e.m ? "<em>" + oe(e.m) + "</em>" : "") + "</button><div data-sf-acc-panel>" + (e.d.length ? '<ul class="sf-pv-chdet">' + e.d.map((function(d) {
            return d.u ? '<li class="is-link"><a href="' + oe(d.u) + '"' + (/^https?:/.test(d.u) && d.u.indexOf(location.host) < 0 ? ' target="_blank" rel="noopener"' : "") + "><span>" + oe(d.x) + "</span><em>미리보기</em></a></li>" : "<li>" + oe(d.x) + "</li>";
          })).join("") + "</ul>" : "") + "</div></div>";
        })).join("") + "</div>";
        return pe("div", "sf-pv-prog", h2);
      }
      // (10/27 v2) [강사] 글에 쓴 이름이 전문가 네트워크(/experts)에 있으면 사진·분야·소속·함께한 주제 + 프로필 보기 카드로 바꿔요
      //   이름 다음 줄들은 카드 안 소개 글로 들어가요. 못 찾으면 쓴 글 그대로
      function teachCards(secEl) {
        var bd = secEl.querySelector(".sf-pv-ownbody");
        bd && expertsLoad((function(EX) {
          var card = null;
          [].slice.call(bd.children).forEach((function(e) {
            var tx = (e.textContent || "").replace(/\s+/g, " ").trim();
            if (!tx && !e.querySelector("img,iframe,video")) return;
            var key = tx.split(/\s*[·(（|,\/]\s*|\s+-\s+/)[0].replace(/\s*(님|강사|연사|호스트|대표)$/, "").trim(), x = key.length < 12 && EX[key];
            if (!x && tx.length < 30 && !e.querySelector("img,iframe,video")) key = tx.split(" ")[0], x = EX[key]; // '김난도 서울대학교 교수'처럼 이름 소속을 같이 쓴 줄
            if (x) {
              // (11/1 사장님) 카드 = 사진 · 이름 · 소속 + 오른쪽 '더보기'(전문가 네트워크 글로) ── 회색 실선 아래 전문가 글의 [자기소개] · [경력사항]
              //   펼치기 버튼은 없앴어요 · [함께한 활동]은 안 보여요 · 쓴 칸이 없으면 실선도 없어요
              var href = x[0] ? SFUI.experts.url(x[0]) + (/preview_mode=1/.test(location.search) ? "&preview_mode=1" : "") : "/experts";
              card = pe("div", "sf-pv-teacher sf-pv-tcard", '<span class="sf-pv-teacher__photo" aria-hidden="true"></span><div class="sf-pv-tcard__txt"><strong>' + oe(key) + "</strong>" + (x[2] ? "<small>" + oe(x[2]) + "</small>" : "") + '</div><a class="sf-pv-tgo" href="' + oe(href) + '" aria-label="' + oe(key) + " " + TL + ' 프로필 더 보기">더 보기</a><div class="sf-pv-tbody" hidden></div>');
              /^https:\/\/[^"'()\s]+$/.test(x[1]) && (card.firstChild.style.backgroundImage = 'url("' + x[1] + '")');
              x[1] || (card.firstChild.classList.add("is-ini"), card.firstChild.setAttribute("style", SFUI.experts.tile(key, 0)), card.firstChild.textContent = key.charAt(0));
              bd.insertBefore(card, e), bd.removeChild(e);
              x[0] && expertDetail(x[0], tFill(card));
            } else if (card) {
              // (11/1) 직함과 같은 줄('케어닥 대표')은 카드에 두 번 보이지 않게 빼요
              var rl = ((card.querySelector("small") || {}).textContent || "").replace(/\s+/g, " ").trim();
              if (rl && tx === rl) return void bd.removeChild(e);
              card.querySelector(".sf-pv-tcard__txt").appendChild(e), e.classList.add("sf-pv-tbio"); // 상품 글에 이름 다음 줄로 쓴 소개는 소속 아래
            }
          }));
          card && secEl.classList.add("has-cards");
        }));
      }
      // 전문가 글의 칸 → 실선 아래 내용: 자기소개(문단, [한 줄 소개]는 맨 앞) → 경력사항(목록) → 그 밖에 쓴 칸(제목 그대로)
      //   [함께한 활동]은 빼요 · 주소는 누를 수 있는 링크로(SFUI.experts.linkify)
      function tFill(card) {
        return function(S) {
          var body = card.querySelector(".sf-pv-tbody"), X = SFUI.experts, G = {}, rest = [];
          (S.__order || []).forEach((function(k) {
            var c = X.key(k) || k, L = S[k] || [];
            "한줄소개" === c && (c = "자기소개");
            if ("함께한활동" === c || !L.length) return;
            G[c] || (G[c] = { t: S.__title && S.__title[k] || k, L: [] }, X.key(c) || rest.push(c));
            G[c].L = "한줄소개" === X.key(k) ? L.concat(G[c].L) : G[c].L.concat(L); // 한 줄 소개는 자기소개 맨 앞
          }));
          var dash = function(s) { return s.replace(/^[-–•·]\s*/, ""); }, list = function(L) { return "<ul>" + L.map((function(s) { return "<li>" + X.linkify(dash(s)) + "</li>"; })).join("") + "</ul>"; };
          var h = (G["자기소개"] ? '<div class="sf-pv-tintro">' + G["자기소개"].L.map((function(s) { return "<p>" + X.linkify(s) + "</p>"; })).join("") + "</div>" : "") +
            (G["경력사항"] ? "<h4>경력사항</h4>" + list(G["경력사항"].L) : "") +
            rest.map((function(c) { var L = G[c].L; return "<h4>" + oe(G[c].t) + "</h4>" + (L.length > 1 ? list(L) : "<p>" + X.linkify(dash(L[0])) + "</p>"); })).join("");
          h && (body.innerHTML = h, body.hidden = !1);
        };
      }
      OG && ([].forEach.call(ne.querySelectorAll("[data-sf-own-g]"), (function(e) {
        var g2 = e.getAttribute("data-sf-own-g");
        OG[g2].forEach((function(part) {
          part.t && e.appendChild(pe("h3", "sf-pv-h3", oe(part.t)));
          var pg = "program" === g2 && progBox(part.n);
          e.appendChild(pg || body(part.n));
        }));
        // (10/29) 강사(연사·호스트) 칸, 회차 줄 없이 쓴 프로그램 칸도 '수강생 후기'처럼 맨 위에 제목을 보여요
        var sh = "teacher" === g2 ? TL : "program" === g2 && !e.querySelector(".sf-pv-prog") ? "프로그램" : "";
        sh && e.insertBefore(pe("div", "sf-pv-sechead", "<div><h2>" + sh + "</h2></div>"), e.firstElementChild.nextSibling);
        "teacher" === g2 && teachCards(e);
      })), G && (G.hidden = !0), re && (re.hidden = !0));
      FQ.forEach((function(e, s) {
        var pn = ne.querySelector('[data-sf-fq="' + s + '"]');
        pn && e.n && pn.appendChild(body(e.n));
      }));
      document.querySelectorAll(".categorize.review-box, .detail_review_wrap").forEach((function(e) {
        e.hidden = !0;
      })), window.SFUI && SFUI.init && SFUI.init(S);
    }
  }
  // (10/27) 상세 설명 [제목] → 칸 종류
  function secKind(t) {
    t = String(t).replace(/\s+/g, " ").trim();
    if (/^수강\s?기간$/.test(t)) return "period";
    if ("상담" === t) return "consult"; // (12/11) [상담] 줄은 표시만 — 아래 글은 소개로
    if (/^(연관|관련)\s?(상품|강의)$/.test(t)) return "rel"; // (12/8) [연관상품] 116, 117 → 화면엔 숨기고 맨 아래 '연관 상품'(productRelated)
    if (/^강의실(\s?주소)?$/.test(t) || /^(강의\s?)?영상(\s?주소)?$/.test(t) || /^(카?톡방|단톡방|소통방|오픈\s?채팅(방)?)(\s?(주소|링크))?$/.test(t) || /^다시\s?보기(\s?(주소|링크|영상))?$/.test(t) || /^((카?톡방|소통방|오픈\s?채팅(방)?)\s?)?비\s?(밀\s?)?번(호)?$/.test(t) || /^라이브\s?(링크|주소)$/.test(t)) return "room"; // (10/31) [톡방 비밀번호]·[라이브 링크]도 숨김 // [강의 영상]·[톡방]·[다시보기] 도 화면에는 숨김
    if (/^(모임|행사|이벤트|라이브)\s?(안내|정보)$/.test(t)) return "meet"; // (10/30) [라이브 안내]도 // (10/29) [모임 안내] → 모임 안내 상자(SFUI.meetParse)
    if (/^(자주\s?묻는\s?질문|FAQ|Q\s?&\s?A|질문과 답변|문의)$/i.test(t)) return "faq";
    if (/^(교환|반품|환불)/.test(t)) return "refund";
    if (/^(운영|학습|이용|수강|참여|참가)\s?(정책|규정|안내)$|정책$/.test(t)) return "policy"; // (10/27 v2) 하단 공통 [운영 정책] → 더 알아보기
    if (/(강사|연사|호스트|진행자|멘토|코치)/.test(t)) return "teacher";
    if (/^(프로그램|커리큘럼|진행\s?안내|진행\s?방식|일정|프로그램\s?일정|회차|세부\s?일정|타임\s?테이블|수업\s?구성)/.test(t) && !/소개$/.test(t)) return "program";
    return "intro";
  }
  // (10/27) [자주 묻는 질문] 칸: 'Q. 질문' 줄과 'A. 답' 줄을 짝으로. Q 줄이 없으면 null(통째로 한 항목)
  function parseQA(list) {
    var out = [], cur = null, QR = /^\s*Q(\s*[\.\):：]\s*|\s+)/i, AR = /^\s*A(\s*[\.\):：]\s*|\s+)/i;
    list.forEach((function(e) {
      var tx = (e.textContent || "").trim();
      if (!tx && !(e.querySelector && e.querySelector("img,iframe,video,table"))) return;
      if (QR.test(tx) && tx.length < 200 && !(e.querySelector && e.querySelector("img,table"))) {
        cur = [ tx.replace(QR, ""), [] ], out.push(cur);
      } else if (cur) {
        if (AR.test(tx) && 1 === e.nodeType && !e.querySelector("img,table")) {
          var c2 = e.cloneNode(!0), first = c2.firstChild;
          while (first && 3 !== first.nodeType && first.firstChild) first = first.firstChild;
          first && 3 === first.nodeType && (first.nodeValue = first.nodeValue.replace(AR, ""));
          cur[1].push(c2);
        } else cur[1].push(e);
      }
    }));
    return out.length ? out : null;
  }
  // (10/23) 상세 설명을 [제목] 줄로 나눠요. '[커리큘럼]'·'【강사 소개】'처럼 괄호로 감싼 20자 이내 한 줄만 제목으로 봐요
  //   첫 제목 앞의 글은 '소개' 칸. 제목 줄이 없으면 null → 예전처럼 예시 내용 + 상세 설명
  // (12/6) 에디터에서 '[소개]'·'[프로그램]' 제목 줄이 이미지·글과 한 문단(<br>)으로 합쳐지거나 굵게(<b>) 감싸지면 제목으로 안 읽히던 문제
  //   → 문단 안의 제목 줄을 제 문단으로 떼어 내요 (tools/check/split-heads.js 로 확인)
  function splitHeads(W, RE) {
    function isHd(n) {
      return 3 === n.nodeType ? RE.test(n.nodeValue) : 1 === n.nodeType && /^(B|STRONG|SPAN|FONT|EM|U|I)$/.test(n.tagName) && !n.querySelector("img,iframe,video,br") && RE.test(n.textContent);
    }
    [].forEach.call(W.querySelectorAll("p"), (function(p) {
      if (p.querySelector("p,div,table") || !p.querySelector("img,iframe,video") && RE.test(p.textContent) || ![].some.call(p.childNodes, isHd)) return;
      var segs = [ [] ];
      [].slice.call(p.childNodes).forEach((function(n) {
        if (isHd(n)) {
          var h = document.createElement("p");
          h.textContent = n.textContent.trim(), segs.push(h, []);
        } else segs[segs.length - 1].push(n);
      }));
      segs.forEach((function(g) {
        if (g.nodeType) return void p.parentNode.insertBefore(g, p);
        while (g.length && "BR" === g[0].nodeName) g.shift(); // 제목 앞뒤 줄바꿈은 빼요
        while (g.length && "BR" === g[g.length - 1].nodeName) g.pop();
        if (!g.some((function(n) { return 1 === n.nodeType ? "STYLE" !== n.tagName : n.nodeValue.trim(); }))) return;
        var q = p.cloneNode(!1);
        g.forEach((function(n) { q.appendChild(n); })), p.parentNode.insertBefore(q, p);
      }));
      p.parentNode.removeChild(p);
    }));
  }
  function ownSecs(W) {
    // (10/26) 아임웹이 본문을 겹겹이 감싸고 옆에 '하단 공통' 상자를 붙이면 [제목] 줄을 못 찾던 문제 → 제목 줄이 들어 있는 상자를 직접 찾아요
    var RE = /^\s*[\[【]\s*([^\[\]【】]{1,20}?)\s*[\]】]\s*$/;
    splitHeads(W, RE);
    var hd = [].filter.call(W.querySelectorAll("p,h1,h2,h3,h4,h5,h6,div"), (function(x) {
      return !x.querySelector("p,div,img,iframe,video,table") && RE.test(x.textContent);
    }))[0];
    if (!hd) return null;
    var e = hd.parentElement, top = e;
    while (top.parentElement && top.parentElement !== W) top = top.parentElement;
    var t = [], a = [], n = null;
    [].slice.call(e.childNodes).forEach((function(e) {
      // (11/1) 섞은 줄(SF1:…)은 어느 칸에 있든 화면에 안 보여요 — [톡방] 같은 제목 줄만 지우고 값 줄이 남아도 앞 칸에 붙어 보이지 않게
      if ((1 !== e.nodeType || !/^(STYLE|SCRIPT)$/.test(e.tagName)) && !SF1R.test(e.textContent || "")) {
        var s = 1 === e.nodeType && !e.querySelector("img,iframe,video,table") && RE.exec(e.textContent);
        s ? (n = { t: s[1], n: [] }, t.push(n)) : (n ? n.n : a).push(e);
      }
    }));
    // 본문 상자 바깥(같은 줄의 형제 — 예: 하단 공통 교환·환불 안내)은 마지막 칸 뒤로
    if (e !== W && top !== e) [].slice.call(W.childNodes).forEach((function(x) {
      x !== top && !(1 === x.nodeType && /^(STYLE|SCRIPT)$/.test(x.tagName)) && (x.textContent || "").trim() && (n ? n.n : a).push(x);
    })); else if (e !== W) [].slice.call(W.childNodes).forEach((function(x) {
      x !== e && !(1 === x.nodeType && /^(STYLE|SCRIPT)$/.test(x.tagName)) && (x.textContent || "").trim() && (n ? n.n : a).push(x);
    }));
    return t.length ? splitRefund({ pre: a, secs: t }) : null;
  }
  // (10/23 2차) '상품 상세 하단 공통'(교환·반품 안내 '<교환 및 반품 가능 기간>' 등)은 마지막 칸에 섞이지 않게 '교환·환불 안내' 칸으로 떼어 내요
  function splitRefund(o) {
    var last = o.secs.length ? o.secs[o.secs.length - 1].n : o.pre, k = -1;
    last.some((function(e, s) {
      return /^\s*[<＜〈]\s*(교환|반품|환불)/.test(e.textContent || "") && (k = s, !0);
    }));
    k >= 0 && o.secs.push({ t: "교환·환불 안내", n: last.splice(k) });
    return o;
  }
  // (10/27 v2) 전문가 네트워크(/experts 코드 위젯의 프로필 33명)를 한 번 받아 { 이름: [칸 id, 사진, 분야, 소속, 함께한 주제] } 로 (탭 안에서는 다시 안 받아요)
  // (10/27) 전문가 게시판 글로 바꿈 → { 이름: [글 번호, 사진, 소속, 함께한 활동] }. 게시판이 없으면(게시 전 공개 페이지) 예전 위젯 프로필로
  function expertsLoad(done) {
    var EX = null, X = SFUI.experts;
    try { EX = JSON.parse(sessionStorage.getItem("sf_experts2") || "null"); } catch (x) {}
    if (EX) return done(EX);
    if (!window.fetch || !window.DOMParser || !X) return;
    fetch("/experts/" + (/preview_mode=1/.test(location.search) ? "?preview_mode=1" : ""), { credentials: "same-origin" }).then((function(r) {
      return r.ok ? r.text() : "";
    })).then((function(t) {
      var d = t && new DOMParser().parseFromString(t, "text/html"), out = {}, n = 0;
      d && [].forEach.call(d.querySelectorAll("#post_card_" + X.board + " ._post_item_wrap"), (function(it) {
        var c = X.card(it);
        c && !out[c.name] && (out[c.name] = [ c.idx, c.img, c.org, c.act ], n++);
      }));
      n || d && [ d ].concat([].map.call(d.querySelectorAll("template"), (function(x) { return x.content; }))).forEach((function(r) {
        [].forEach.call(r.querySelectorAll("article.sf-ex-pf[id]"), (function(a) {
          var h = a.querySelector("h2"), ph = a.querySelector(".sf-ex-ph"), og = a.querySelector(".sf-ex-hero h2 + p"), tk = a.querySelector(".sf-ex-talk");
          var u = ph && /url\(\s*["']?([^"')\s]+)/.exec(ph.getAttribute("style") || "");
          h && !out[h.textContent.trim()] && (out[h.textContent.trim()] = [ X.order[+a.id.slice(1) - 1] || 0, u ? u[1] : "", og ? og.textContent.trim() : "", tk ? tk.textContent.trim() : "" ], n++);
        }));
      }));
      if (!n) return;
      try { sessionStorage.setItem("sf_experts2", JSON.stringify(out)); } catch (x) {}
      done(out);
    }))["catch"]((function() {}));
  }
  // 전문가 글 한 개의 칸 → { 자기소개: [줄…], 경력사항(또는 예전 이름): [...], (그 밖에 쓴 칸), __order: [쓴 순서], __title: {칸: 쓴 제목} } (탭 안에서는 다시 안 받아요)
  //   칸 이름 정리는 tFill 이 SFUI.experts.key 로 해요 · 칸 없이 앞에 쓴 글은 자기소개
  function expertDetail(idx, done) {
    var k = "sf_exv3_" + idx, C = null;
    try { C = JSON.parse(sessionStorage.getItem(k) || "null"); } catch (x) {}
    if (C) return done(C);
    if (!window.fetch || !window.DOMParser) return;
    fetch(SFUI.experts.url(idx) + (/preview_mode=1/.test(location.search) ? "&preview_mode=1" : ""), { credentials: "same-origin" }).then((function(r) {
      return r.ok ? r.text() : "";
    })).then((function(t) {
      var d = t && new DOMParser().parseFromString(t, "text/html"), b = d && d.querySelector(".board_txt_area"), o = { __order: [], __title: {} }, cur = null;
      var HD = /^\s*[\[【]\s*([^\[\]【】]{1,20}?)\s*[\]】]\s*$/;
      if (!b) return;
      [].forEach.call(b.querySelectorAll("p, h1, h2, h3, h4, li, div"), (function(x) {
        if (x.querySelector("p, div, li, h1, h2, h3, h4")) return;
        var m = HD.exec(x.textContent), s = x.textContent.replace(/\s+/g, " ").trim(), a0 = x.querySelector('a[href^="http"]');
        if (m) return void (cur = m[1].replace(/\s+/g, ""), o[cur] || (o[cur] = [], o.__order.push(cur), o.__title[cur] = m[1].trim()));
        if (!s || /^[\-–]$/.test(s)) return;
        a0 && !/https?:\/\//.test(s) && (s += " | " + a0.getAttribute("href")); // 글자에 링크를 건 줄('블로그')도 주소를 살려요
        cur || (cur = "자기소개", o[cur] = [], o.__order.push(cur)); // 칸 없이 앞에 쓴 글은 자기소개로
        o[cur].push(s);
      }));
      try { sessionStorage.setItem(k, JSON.stringify(o)); } catch (x) {}
      done(o);
    }))["catch"]((function() {}));
  }
  // 상세 화면에 꼬리표가 아직 없으면(목록을 거치지 않고 바로 들어온 경우) 같은 목록 주소를 한 번 받아 배지를 읽어요
  function badgeFetch(idx, done) {
    if (!idx || !SFUI.badgeTags || !window.fetch || !window.DOMParser) return;
    var pm = /preview_mode=1/.test(location.search) ? "?preview_mode=1" : "";
    fetch((location.pathname.replace(/\/$/, "") || "/") + pm, { credentials: "same-origin" }).then((function(e) {
      return e.ok ? e.text() : "";
    })).then((function(e) {
      var s = e && new DOMParser().parseFromString(e, "text/html"), a = {}, r = s ? [ s ].concat([].map.call(s.querySelectorAll("template"), (function(e) {
        return e.content;
      }))) : [];
      // 상품 카드는 목록 위젯의 그림자 영역 틀(<template>) 안에 들어 있어요
      r.forEach((function(s) {
        [].forEach.call(s.querySelectorAll("li.iw-shop-card[data-system-product-id]"), (function(e) {
        var s = SFUI.badgeTags(e.querySelector(".iw-shop-product-badges"));
          s && (a[e.getAttribute("data-system-product-id")] = s, SFUI.saveBadgeTags(e.getAttribute("data-system-product-id"), s));
        }));
      }));
      done(a[idx] || null);
    }))["catch"]((function() {}));
  }
  function oe(e) {
    return v.textContent = null == e ? "" : String(e), v.innerHTML.replace(/"/g, f + "#34;");
  }
  function pe(e, s, t) {
    var a = document.createElement(e);
    return s && (a.className = s), null != t && (a.innerHTML = t), a;
  }
  function de(e) {
    return (e < 10 ? "0" : "") + e;
  }
  function le(e) {
    var s = new Date(e);
    return s.getMonth() + 1 + "월 " + s.getDate() + "일 (" + u[s.getDay()] + ")";
  }
  function fe(e) {
    var s = new Date(e);
    return de(s.getHours()) + ":" + de(s.getMinutes());
  }
  function liveTime(e) {
    var s = new Date(e), hours = s.getHours();
    return (hours < 12 ? "오전 " : "오후 ") + (hours % 12 || 12) + ":" + de(s.getMinutes());
  }
  function ve(e) {
    return SFUI.shopTags ? e.map((function(e) {
      var s = SFUI.shopTags[e];
      return s ? '<span class="sf-tag sf-tag--' + s[0] + '">' + s[1] + "</span>" : "";
    })).join("") : "";
  }
  // (10/23) 상세 '수강생 후기' — 예시 후기 대신 공식 사이트(apply.seniorfuture.kr/reviews)의 실제 멤버 후기. 수강평 게시판에 진짜 후기가 생기면 r3ReviewData 가 그걸로 바꿔요
  // (12/24 사장님) 본문은 자르지 않고 전부 — 앞부분만 보이면 '막막했어요'에서 끝나 뜻이 거꾸로 보여요
  function rc(e) {
    return '<a class="sf-review sf-slide" href="' + (e[3] ? "/review/?bmode=view&idx=" + e[3] : "/review") + '"><span class="sf-review__course">' + oe(e[0]) + '</span><span class="sf-review__top">' + (e[4] ? '<img class="sf-review__thumb" src="' + oe(e[4]) + '" alt="" loading="lazy">' : '<span class="sf-review__thumb sf-review__init" aria-hidden="true">' + oe((e[0].split("·").pop().trim() || "후").charAt(0)) + "</span>") + '<span class="sf-review__quote">' + oe(e[1]) + '</span></span><span class="sf-review__body">' + oe(e[2]) + '</span><span class="sf-review__more">후기 자세히 보기 →</span></a>';
  }
  function ue() {
    // (11/1) 첫 그림 전엔 앞의 6장만 그리고, 나머지는 첫 그림 바로 뒤에 이어 붙여요 — 47장을 한 번에 그리면 상세 첫 화면이
    //   느린 휴대폰에서 0.5초(LTE 0.16초) 늦었어요. 후기 칸은 화면 아래쪽이라 처음 보이는 모습은 같아요
    var N = 6, rest = m.slice(N);
    rest.length && requestAnimationFrame((function() { setTimeout((function() {
      var t = document.querySelector("#sf-pv-review .sf-pv-reviews");
      t && t.insertAdjacentHTML("beforeend", rest.map(rc).join(""));
    }), 0); }));
    return '<section id="sf-pv-review" class="sf-pv-sec"><div data-sf-carousel><div class="sf-pv-sechead"><div><h2>참가자 후기</h2><p class="sf-pv-sub">시니어퓨처 스터디·네트워킹에 함께한 멤버들의 후기예요</p></div><div class="sf-pv-arrows"><button type="button" class="sf-arrow" data-sf-prev aria-label="이전 후기">‹</button><button type="button" class="sf-arrow" data-sf-next aria-label="다음 후기">›</button></div></div><div class="sf-track sf-pv-reviews" data-sf-track>' + m.slice(0, N).map(rc).join("") + '</div></div><a class="sf-pv-allreview" href="/review">후기 전체 보기 →</a></section>';
  }
  function he(e) {
    return '<ul class="sf-pv-who">' + e.map((function(e) {
      return "<li>" + oe(e) + "</li>";
    })).join("") + "</ul>";
  }
})
