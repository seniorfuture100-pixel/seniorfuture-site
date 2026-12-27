// 관리자 메뉴 14개를 PC(1440)·휴대폰(390)에서 하나씩 열어 제목이 뜨는지, 가로로 넘치지 않는지 봐요. 시험 서버(dev-server.mjs)를 켠 뒤  node lms/dev/test-menus.mjs [캡처 폴더]
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(process.env.PW_PATH || 'playwright');
const B = process.env.LMS_URL || 'http://localhost:4610', out = process.argv[2];
const b = await chromium.launch({ channel: 'chrome' });
try {
  for (const w of [1440, 390]) {
    const pg = await b.newPage({ viewport: { width: w, height: 900 }, isMobile: w === 390, hasTouch: w === 390 }), errs = [];
    pg.on('pageerror', (e) => errs.push(e.message));
    await pg.goto(B + '/admin/?api=/api'); await pg.fill('#pw', 'dev-admin'); await pg.click('#login button'); await pg.waitForSelector('.phead');
    const ids = await pg.locator('#nav [data-tab]').evaluateAll((l) => l.map((e) => e.dataset.tab)); assert.equal(ids.length, 14);
    for (const id of ids) {
      const name = await pg.locator('#nav [data-tab=' + id + ']').evaluate((e) => e.firstChild.textContent); // 숫자 배지는 빼고
      if (w === 390) await pg.click('#ham'); // 휴대폰은 ☰ 서랍 안에 메뉴가 있어요
      await pg.click('#nav [data-tab=' + id + ']');
      if (id !== 'dash') await pg.waitForFunction((n) => { const h = document.querySelector('.phead h2'); return h && h.textContent === n; }, name, { timeout: 5000 });
      assert.ok(await pg.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 0, w + ' ' + name + ' 가로 넘침');
      if (out) await pg.screenshot({ path: out + '/menu-' + w + '-' + id + '.png' });
    }
    assert.deepEqual(errs, []); await pg.close();
  }
  console.log('✓ 관리자 메뉴 14개 × 2폭 통과');
} finally { await b.close(); }