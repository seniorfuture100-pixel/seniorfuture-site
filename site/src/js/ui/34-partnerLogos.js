// 함께한 기업·기관 로고 — 위젯의 예전 합성 그림(.r3-logowall)을 로고 한 장씩 칸 그리드로 바로 바꿔요.
// 원본: Codex partner-logo-grid-20261202-v2 (partners.json·partners.js). 위젯이 부르는 partners.js 는
// 바꿀 벽이 없으면 아무것도 안 해요. 예전 그림은 CSS 가 처음부터 숨겨 손님 눈에 안 보여요.
SFUI.register('partnerLogos', function () {
  var BASE = 'https://cdn.jsdelivr.net/gh/seniorfuture100-pixel/seniorfuture-site@partner-logo-grid-20261202-v2/';
  // 공식 로고 파일이 없는 곳은 예전 합성 그림(1280×575 기준 좌표)에서 잘라 써요.
  var ATLAS = 'https://cdn.imweb.me/upload/S20261016dceb77aecc2e2/cefe122e312d9.png';
  // [이름, 파일 또는 [왼쪽,위,오른쪽,아래], 안쪽 맞춤(css), 크기 배율]
  var LOGOS = [
    ['서울대학교','seoul-national-university.png'],
    ['연세대학교','yonsei-university.png'],
    ['고려대학교','korea-university.gif'],
    ['이화여자대학교','ewha-womans-university.png'],
    ['성균관대학교','sungkyunkwan-university.png','--ratio:3.9857143;--w:181.0035842%;--h:171.4285714%;--x:-40.5017921%;--y:-35.7142857%'],
    ['경희대학교','kyung-hee-university.png'],
    ['한양대학교','hanyang-university.png','--ratio:3.5773810;--w:110.6489185%;--h:123.8095238%;--x:-5.3244592%;--y:-11.9047619%'],
    ['한림대학교',[35,143,176,192]],
    ['현대자동차','hyundai-motor.svg'],
    ['TOYOTA','toyota-horizontal.png'],
    ['HYUNDAI 컬러 로고','hyundai-color.jpg','--ratio:3.5258621;--w:146.6992665%;--h:344.8275862%;--x:-23.2273839%;--y:-122.4137931%',0.76],
    ['UN Women','un-women.svg'],
    ['서울경제',[874,147,988,185]],
    ['매일경제','maeil-business-newspaper.png','--ratio:3.1595331;--w:126.1083744%;--h:398.4435798%;--x:-13.0541872%;--y:-149.0272374%',0.78],
    ['한국시니어TV',[1140,148,1251,182]],
    ['KB골든라이프',[26,216,190,259]],
    ['MYSC','mysc.png','--ratio:2.6606061;--w:140.7744875%;--h:252.7272727%;--x:-20.2733485%;--y:-83.6363636%'],
    ['언더독스','underdogs.svg'],
    ['듀오',[575,215,658,260]],
    ['THK컴퍼니',[683,208,857,263]],
    ['조선일보','chosun-media.png','--ratio:3.1904762;--w:121.3930348%;--h:387.3015873%;--x:-10.3482587%;--y:-143.1746032%'],
    ['전자신문',[1049,209,1188,257]],
    ['옹고잉',[67,276,164,340]],
    ['솔닥',[173,291,308,330]],
    ['시놀','sinor.png',0,0.93],
    ['오이','oe.svg',0,0.89],
    ['케어네이션','carenation.jpg','--ratio:4.2352941;--w:120.8333333%;--h:282.3529412%;--x:-10.4166667%;--y:-91.1764706%'],
    ['ONEW',[809,288,935,332]],
    ['THE NEW GREY','the-new-grey.png','--ratio:9.2812500;--w:100%;--h:100%;--x:0%;--y:0%'],
    ['신한라이프케어',[37,366,201,404]],
    ['블루포인트','bluepoint.jpg','--ratio:3.1640625;--w:123.4567901%;--h:178.9062500%;--x:-12.9629630%;--y:-33.9843750%'],
    ['케어링','caring.svg',0,0.91],
    ['써드에이지','third-age.png','--ratio:3.1783784;--w:107.6530612%;--h:171.8918919%;--x:-3.4013605%;--y:-32.9729730%'],
    ['매경이코노미',[743,371,881,404]],
    ['신이어마켙',[892,360,1058,419]],
    ['삶의질연구소',[1085,362,1243,405]],
    ['SPINTEC',[106,428,281,491]],
    ['똑비',[301,435,460,487]],
    ['Live-Lively',[473,434,715,485]],
    ['forparents','forparents.png'],
    ['브라보 마이 라이프',[1050,422,1179,482]],
    ['한국노인인력개발원','korea-labor-force-development-institute.jpg'],
    ['큐리어스',[333,507,452,544]],
    ['종로노인종합복지관',[469,501,681,551]],
    ['성남시혁신지원센터','seongnam-innovation-support-center.png'],
    ['한국정책평가연구원',[1008,481,1232,551]],
    ['Mr.MIND','mr-mind.png'],
    ['DNX',[241,568,333,615]],
    ['아름다운재단','beautiful-foundation.png'],
    ['missionit','missionit.webp','--ratio:5.1610169;--w:123.1527094%;--h:254.2372881%;--x:-11.5763547%;--y:-77.1186441%'],
    ['케어닥','caredoc.svg'],
    ['효돌','hyodol.png'],
    ['KIMES','kimes.png','--ratio:4.5827338;--w:125.9811617%;--h:273.0215827%;--x:-12.9513344%;--y:-86.3309353%',0.87]
  ];
  function img(src, alt) {
    var i = document.createElement('img');
    i.src = src; i.alt = alt; i.loading = 'lazy'; i.decoding = 'async';
    return i;
  }
  function crop(name, b) {
    var w = b[2] - b[0], h = b[3] - b[1], m = document.createElement('span');
    m.className = 'sf-partner-logos__mark';
    m.setAttribute('role', 'img'); m.setAttribute('aria-label', name);
    m.style.setProperty('--sf-mark-ratio', w / h);
    m.style.backgroundImage = 'url("' + ATLAS + '")';
    m.style.backgroundSize = (1280 / w * 100) + '% ' + (575 / h * 100) + '%';
    m.style.backgroundPosition = (b[0] / (1280 - w) * 100) + '% ' + ((b[1] - 72.5) / (575 - h) * 100) + '%';
    return m;
  }
  var walls = document.querySelectorAll('.r3-logowall');
  // 그리드 모양은 그리드를 만드는 이 코드와 함께 넣어요 — 공통 CSS 가 늦게 오거나 실패해도 로고가 크게 쏟아지지 않게.
  if (walls.length && !document.getElementById('sf-partner-logos-css')) {
    var st = document.createElement('style');
    st.id = 'sf-partner-logos-css';
    st.textContent = '.sf-partner-logos{--sf-logo-columns:8;--sf-logo-height:38px;display:grid;grid-template-columns:repeat(var(--sf-logo-columns),minmax(0,1fr));gap:8px;width:100%;margin:0;padding:0;list-style:none}' +
      '.sf-logos-title+.sf-partner-logos{margin-top:24px}' +
      '.sf-partner-logos>li{display:grid;place-items:center;min-height:76px;margin:0;padding:0;border-radius:8px;background:#fff;box-shadow:inset 0 0 0 1px #e8eaee;overflow:hidden}' +
      '.sf-partner-logos>li>img{display:block;width:86%;max-width:86%;height:var(--sf-logo-height);object-fit:contain}' +
      '.sf-partner-logos>li>img,.sf-partner-logos>li>.sf-partner-logos__mark{transform:var(--sf-logo-transform,none)}' +
      '.sf-partner-logos__mark{position:relative;width:86%;width:min(86%,calc(var(--sf-mark-ratio) * var(--sf-logo-height)));aspect-ratio:var(--sf-mark-ratio);overflow:hidden;background-repeat:no-repeat}' +
      '.sf-partner-logos__inset>img{position:absolute;inset:var(--y) auto auto var(--x);width:var(--w);height:var(--h);max-width:none}' +
      '@media (max-width:991px){.sf-partner-logos{--sf-logo-columns:6}}' +
      '@media (max-width:767px){.sf-partner-logos{--sf-logo-columns:4;--sf-logo-height:28px;gap:5px}.sf-partner-logos>li{min-height:54px;border-radius:6px}}';
    document.head.appendChild(st);
  }
  [].forEach.call(walls, function (wall) {
    var grid = document.createElement('ul');
    grid.className = 'sf-partner-logos';
    grid.setAttribute('role', 'list'); grid.setAttribute('aria-label', '함께한 기업·기관');
    LOGOS.forEach(function (p) {
      var li = document.createElement('li'), m;
      if (p[3]) li.style.setProperty('--sf-logo-transform', 'scale(' + p[3] + ')');
      if (typeof p[1] !== 'string') li.appendChild(crop(p[0], p[1]));
      else if (p[2]) {
        m = document.createElement('span');
        m.className = 'sf-partner-logos__mark sf-partner-logos__inset';
        m.style.cssText = p[2];
        m.style.setProperty('--sf-mark-ratio', m.style.getPropertyValue('--ratio'));
        m.appendChild(img(BASE + p[1], p[0])); li.appendChild(m);
      } else li.appendChild(img(BASE + p[1], p[0]));
      grid.appendChild(li);
    });
    wall.parentNode.replaceChild(grid, wall);
  });
});
