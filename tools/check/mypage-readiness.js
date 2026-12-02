// Controlled member-page checks. Every request stays in the local fixture.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const js = fs.readFileSync(path.join(__dirname, '../../dist/sf.min.js'), 'utf8');
const css = fs.readFileSync(path.join(__dirname, '../../dist/sf.min.css'), 'utf8');
const shell = '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/fixture.css"><body class="shop_mypage loggedin"><main class="shop-content mypage"><div class="row show-grid"><div class="left-menu"><ul></ul></div><div class="col-md-10"></div></div></main><script src="/fixture.js"></script>';
const form = '<article class="modal_article"><form id="join_form"><div class="input_block"><label>이름</label><input id="join_name" name="name"></div></form></article>';
const product = '<thead class="item-subject"><tr><th>202612020000001 2026-12-02</th></tr></thead><tbody><tr class="content"><td><a href="/shop_view/?idx=1"></a><span data-2>시험 강의</span><div class="section_info">입금대기</div></td></tr></tbody>';

async function check(browser, width) {
  const context = await browser.newContext({ viewport: { width, height: 900 } });
  try {
    const page = await context.newPage(), errors = [];
    const calls = { summary: 0, list: 0 };
    let releaseOrder;
    const orderPending = new Promise(resolve => { releaseOrder = resolve; });
    page.on('pageerror', err => errors.push(err.message));
    page.on('console', msg => { if (msg.type() === 'error' && msg.text().includes('[SFUI]')) errors.push(msg.text()); });
    await page.addInitScript(html => {
      window.MEMBER_HASH = 'fixture-member';
      window.profileLoads = 0;
      window.SITE_MEMBER = { editProfile() { window.profileLoads++; }, joinSubmit() {} };
      window.deliverForm = () => {
        const dialog = document.createElement('div'); dialog.className = 'modal_site_join';
        dialog.innerHTML = html; document.body.appendChild(dialog);
      };
    }, form);
    await page.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.pathname === '/fixture.js') return route.fulfill({ contentType: 'application/javascript', body: js });
      if (url.pathname === '/fixture.css') return route.fulfill({ contentType: 'text/css', body: css });
      if (url.pathname === '/shop_mypage/') return route.fulfill({ contentType: 'text/html', body: shell });
      if (url.pathname === '/dialog/join.cm') { calls.summary++; return route.fulfill({ contentType: 'text/html', body: form }); }
      if (url.pathname.endsWith('OMS_mypage_order_list.cm')) {
        calls.list++;
        return route.fulfill({ json: { pageCount: 1, html: '<table>' + product + '</table>' } });
      }
      if (url.pathname.endsWith('OMS_auth.cm')) return route.fulfill({ json: { token: 'local-fixture' } });
      if (url.hostname === 'api.oms.imweb.me') {
        await orderPending;
        return route.fulfill({ json: { data: { paymentPrice: 5900, payments: [{ statusCd: 'OPS08' }], orderSections: [{ statusCd: 'OSS07' }] } } });
      }
      return route.fulfill({ status: 200, body: '' });
    });
    const base = 'https://fixture.test/shop_mypage/?sf=';
    await page.goto(base + 'profile');
    await page.waitForFunction(() => window.profileLoads > 0);
    // A slow platform response must not trigger a second request.
    await page.waitForTimeout(800);
    assert.equal(await page.evaluate(() => window.profileLoads), 1);
    assert.equal(calls.summary, 0);
    await page.evaluate(() => window.deliverForm());
    await page.locator('.r2-prof form').waitFor();
    await page.goto(base + 'orders');
    const card = page.locator('.sf-oc');
    await card.getByText('시험 강의').waitFor();
    assert.equal(await card.locator('.sf-oc__st').innerText(), '확인 중');
    assert.equal(await card.locator('.sf-oc__bank').isVisible(), false);
    assert.equal(calls.summary, 0);
    releaseOrder();
    await card.getByText('취소 완료').waitFor();
    assert.equal(await card.locator('.sf-oc__sum b').innerText(), '5,900원');
    assert.equal(await card.locator('.sf-oc__bank').isVisible(), false);
    const previousCalls = calls.list;
    await page.goto(base + 'recent');
    await page.locator('.r2-my-pane h2').waitFor();
    await page.waitForTimeout(1600);
    assert.equal(calls.list, previousCalls);
    const orderLink = page.locator('a[href="/shop_mypage/?sf=orders"]:visible').first();
    await orderLink.click();
    await page.locator('.sf-oc .sf-oc__tx').first().waitFor();
    const nextLink = page.locator('a[href="/shop_mypage/?sf=recent"]:visible').first();
    assert.equal(await nextLink.evaluate(a => {
      a.scrollIntoView({ block: 'center', behavior: 'instant' });
      const r = a.getBoundingClientRect();
      return a.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
    }), true, 'A newly visible tab must receive pointer input');
    await nextLink.click();
    await page.waitForURL(base + 'recent');
    assert.deepEqual(errors, []);
    console.log(width + 'px: profile opens once, summary reused, order visible during delayed detail, canceled status, no background order lookup');
  } finally { await context.close(); }
}
(async () => {
  const browser = await chromium.launch(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {});
  try { for (const width of [1440, 390]) await check(browser, width); }
  finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
