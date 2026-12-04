// 사이트 기준(10/22): 예전 원본에 같은 코드가 없어 사이트에 올라가 있는 코드를 풀어 씀
(function() {
  var t = "sf_ref";
  function e() {
    try {
      var e = JSON.parse(SFUI.store.get(t) || "null");
      return e && Date.now() - e.t < 2592e6 ? e.c : null;
    } catch (t) {
      return null;
    }
  }
  SFUI.referral = {
    get: e,
    clear: function() {
      SFUI.store.del(t);
    }
  };
  // (10/31) 내 코드는 SF_SHARE.member(나중에 r3 에서 생김) 대신 회원 고유값으로 바로 — 예전엔 내 링크를 누르면 친구 코드가 내 코드로 덮였어요(QA 10/26 4장)
  var a = location.search.match(/[?&]ref=([A-Za-z0-9_-]{2,40})(?:&|$)/), r = window.MEMBER_HASH ? "P" + String(window.MEMBER_HASH).slice(0, 7).toUpperCase() : null;
  a && a[1].toUpperCase() !== r && SFUI.store.set(t, JSON.stringify({
    c: a[1],
    t: Date.now()
  }));
  // (12/4 사장님) 코드 주인 장부: 로그인 회원의 P코드·아이디·이름을 사장님 구글 설문(→ 연결된 시트)에 기기마다 한 번 남겨요
  //   관리자는 주문서 추천인 코드 → 시트에서 아이디 → 고객 목록 검색으로 주인을 찾아요
  var LOG = "https://docs.google.com/forms/d/e/1FAIpQLSfdvfnWgKltyPdIp8nYY0RWbVaqK4fM5zSJzs7-e4R5jBNtcw/formResponse", LK = "sf_ref_log";
  r && window.fetch && SFUI.store.get(LK) !== r && SFUI.checkoutProfile && SFUI.checkoutProfile.read(function(err, v) {
    if (err || !v || !v.email) return;
    var q = function(k, x) { return "entry." + k + "=" + encodeURIComponent(x || ""); };
    fetch(LOG, { method: "POST", mode: "no-cors", headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: [ q(1477333434, r), q(1791665608, v.email), q(701747616, v.name), q(1400005742, location.pathname) ].join("&") })
      .then(function() { SFUI.store.set(LK, r); }).catch(function() {});
  });
  SFUI.register("referral", (function(t) {
    var a = (window.SF_SHARE || {}).endpoint, r = e();
    t.querySelectorAll("[data-sf-ref-report]").forEach((function(t) {
      if (SFUI.once(t, "RefReport") && a && r) {
        var e = JSON.stringify({
          order: t.getAttribute("data-order"),
          ref: r
        });
        navigator.sendBeacon ? navigator.sendBeacon(a, new Blob([ e ], {
          type: "application/json"
        })) : fetch(a, {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body: e,
          keepalive: !0
        }).catch((function() {}));
      }
    }));
  }));
})()
