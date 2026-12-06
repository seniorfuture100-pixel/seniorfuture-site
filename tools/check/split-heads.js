// 상세 설명 [제목] 줄 떼어 내기(07-productView splitHeads) 확인: PW_CHANNEL=chrome node tools/check/split-heads.js
const { chromium } = require('playwright'), fs = require('fs');
const src = fs.readFileSync(__dirname + '/../../site/src/js/patch/07-productView.js', 'utf8');
const fn = /  function splitHeads[\s\S]*?\n  }\n/.exec(src)[0];
const cases = [ // [본문 HTML, 기대하는 문단(제목은 [..], 이미지는 img)]
  ['<p>[라이브 안내]</p><p>일시: 1</p><p>[소개]<br><img src="a"></p><p><img src="b"><img src="c">[프로그램]</p><p>1회차</p>', '[라이브 안내]|일시: 1|[소개]|img|img img|[프로그램]|1회차'],
  ['<p><strong>[소개]</strong><br>안녕하세요</p>', '[소개]|안녕하세요'],
  ['<p>[연사 소개]<br>임기웅</p>', '[연사 소개]|임기웅'],
  ['<p>[소개]</p><p>[무료] 신청은 아래에서</p>', '[소개]|[무료] 신청은 아래에서'],
  ['<p><b>[프로그램]</b></p>', '[프로그램]'],
];
(async () => {
  const br = await chromium.launch(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {}), pg = await br.newPage();
  let bad = 0;
  for (const [html, want] of cases) {
    const got = await pg.evaluate(([fn, html]) => {
      const W = document.createElement('div'); W.innerHTML = html;
      new Function('W', 'RE', fn + 'splitHeads(W, RE);')(W, /^\s*[\[【]\s*([^\[\]【】]{1,20}?)\s*[\]】]\s*$/);
      return [...W.children].map(p => p.querySelector('img') ? [...p.querySelectorAll('img')].map(() => 'img').join(' ') : p.textContent.trim()).join('|');
    }, [fn, html]);
    const ok = got === want; ok || bad++;
    console.log((ok ? '✓ ' : '✗ ') + got + (ok ? '' : '   ← 기대: ' + want));
  }
  await br.close(); process.exit(bad ? 1 : 0);
})();
