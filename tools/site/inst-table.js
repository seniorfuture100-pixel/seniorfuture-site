// 상품 상세 '월 N원 12개월 할부가' 금액표를 만들어 site/src/js/patch/07c-pvInstallment.js 의 TBL 줄을 고쳐요.
// 가격·쿠폰을 바꾼 뒤 다시 돌리고 묶음을 새로 만들어요. 판매가가 표와 다르면 화면은 계산식으로 그려요.
// 쓰는 법: node tools/site/inst-table.js [마지막 상품번호=200]   (아임웹 부담을 줄이려 1.5초 간격)
const fs = require('fs'), path = require('path');
const { chromium } = require(path.join(__dirname, '../../node_modules/playwright'));
const FILE = path.join(__dirname, '../../site/src/js/patch/07c-pvInstallment.js');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const max = +(process.argv[2] || 200), paid = [], tbl = {};
  for (let i = 1; i <= max; i++) { // 숨긴·없는 상품은 판매가가 없어 빠져요
    let h = '';
    try { h = await (await fetch('https://seniorfuture.kr/course/?idx=' + i)).text(); } catch (e) {}
    const m = /real_price[^"]*"[^>]*>\s*([\d,]+)원/.exec(h), p = m ? +m[1].replace(/,/g, '') : 0;
    if (p) paid.push([i, p]);
    await sleep(1500);
  }
  const b = await chromium.launch({ channel: process.env.PW_CHANNEL || 'chrome', headless: true });
  for (const [i, p] of paid) {
    const page = await b.newPage(); // 상품마다 새 손님(첫 방문과 같은 쿠폰 상태)
    await page.goto('https://seniorfuture.kr/course/?idx=' + i, { waitUntil: 'domcontentloaded' });
    const v = await page.waitForFunction(() => {
      const h = document.querySelector('fo-shopping-lowest-price-calculator'), s = h && h.shadowRoot && h.shadowRoot.querySelector('strong:not([data-sf])');
      return s && (s.getAttribute('data-sf-o') || s.textContent);
    }, null, { timeout: 12000 }).then(x => x.jsonValue()).catch(() => '');
    const n = +String(v).replace(/[^\d]/g, '');
    if (n) tbl[i] = [p, n];
    console.log(i, p, v || '(할부 표시 없음)');
    await page.close();
    await sleep(1500);
  }
  await b.close();
  const src = fs.readFileSync(FILE, 'utf8');
  if (!/var TBL = \{.*\};/.test(src)) throw new Error('07c 에서 TBL 줄을 못 찾았어요');
  fs.writeFileSync(FILE, src.replace(/var TBL = \{.*\};/, 'var TBL = ' + JSON.stringify(tbl) + ';'));
  console.log(Object.keys(tbl).length + '개 상품 금액표 저장');
})();
