// Mobile checkout handoff test. Every request is served locally by the browser fixture.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const read = file => fs.readFileSync(path.join(__dirname, '../..', file), 'utf8');
const core = read('site/src/js/ui/01-iife.js');
const sheet = read('site/src/js/r3/06-iife.js');
const checkout = read('site/src/js/r3/07-iife.js');
const origin = 'https://checkout.test';
const sample = '<form id="join_form"><input name="name" value="시험 회원"><input name="callnum" value="01000000000"><input name="uid" value="member@example.test" readonly></form>';
const image = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aBd4AAAAASUVORK5CYII=', 'base64');
const box = (title, html) => '<div><div><header>' + title + '</header>' + html + '</div></div>';

function shell(member, body, script) {
  return '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width">' +
    '<script>window.MEMBER_HASH=' + JSON.stringify(member) + ';</script><script>' + core + '</script>' +
    body + '<script>' + sheet + '\n' + script + '</script>';
}

async function verify(browser, scenario) {
  const context = await browser.newContext({ viewport: { width: 390, height: 840 }, isMobile: true, hasTouch: true });
  const calls = { profile: 0, checkout: 0, write: 0 };
  const productId = scenario === 'different-product' ? 116 : 115;
  const detailMember = scenario === 'guest' ? '' : 'fixture-member';
  const orderMember = scenario === 'different-member' ? 'other-member' : detailMember;
  const hasDefaults = scenario === 'member' || scenario === 'native-summary';
  try {
    await context.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      if (url.pathname === '/cover.png') return route.fulfill({ contentType: 'image/png', body: image });
      if (url.pathname === '/dialog/join.cm') {
        assert.equal(route.request().method(), 'POST');
        calls.profile++;
        return route.fulfill({ status: scenario === 'unavailable' ? 503 : 200, body: sample });
      }
      if (url.pathname === '/shop_view/') {
        const product = '<h1 class="view_tit">검증 강의</h1><div id="main-image"><img src="/cover.png"></div>' +
          '<div class="buy_btns mobile"><a class="buy" href="/shop_payment/?fixture=1">결제하기</a></div>';
        return route.fulfill({ contentType: 'text/html', body: shell(detailMember, product, '') });
      }
      if (url.pathname === '/shop_payment/') {
        calls.checkout++;
        const fields = '<form id="buyer" onsubmit="return false"><div><input name="ordererName" value="주문서 기존 이름"></div>' +
          '<div><input name="ordererCall"></div><div><input name="ordererEmail"></div></form>';
        const summary = '<div id="member-summary"><p>주문서 기존 이름</p><p>연락처 없음</p><p>이메일 없음</p>' +
          '<button type="button" onclick="this.parentNode.innerHTML=window.fixtureFields">수정</button></div>';
        const productBox = box('주문 상품', '<a href="/shop_view/?idx=' + productId + '"><img src="/cover.png"><p>검증 강의</p><p>1개</p><p>20,000원</p></a>');
        const buyerBox = box('주문자 정보', scenario === 'native-summary' ? summary : fields);
        const totalBox = box('결제 금액', '<div><span>총 결제 금액</span><span>20,000원</span></div>');
        const order = '<div id="oms-shop-payment"><h2>주문서</h2><div><div>' + productBox + buyerBox + '</div><div>' + totalBox + '</div></div></div>';
        const setup = 'window.fixtureFields=' + JSON.stringify(fields) + ';' +
          'window.filled=[];document.addEventListener("input",function(e){window.filled.push(e.target.name)});\n';
        return route.fulfill({ contentType: 'text/html', body: shell(orderMember, order, setup + checkout) });
      }
      calls.write++;
      return route.abort();
    });
    const page = await context.newPage();
    await page.goto(origin + '/shop_view/?idx=115');
    await page.waitForFunction(() => document.querySelector('#main-image img').currentSrc);
    assert.equal(calls.profile, detailMember ? 1 : 0, 'profile preparation runs at most once before the click');
    assert.equal(calls.checkout, 0, 'detail views must not create a checkout');
    await page.getByRole('link', { name: '결제하기' }).tap();
    await page.waitForURL(origin + '/shop_payment/?fixture=1');
    await page.locator('.r3pay-card__title').waitFor();
    const orderer = field => page.locator('input[name="' + field + '"]');
    assert.equal(await orderer('ordererName').inputValue(), '주문서 기존 이름');
    assert.equal(await orderer('ordererCall').inputValue(), hasDefaults ? '01000000000' : '');
    assert.equal(await orderer('ordererEmail').inputValue(), hasDefaults ? 'member@example.test' : '');
    assert.deepEqual(await page.evaluate(() => window.filled), hasDefaults ? ['ordererCall', 'ordererEmail'] : []);
    assert.equal(await page.evaluate(() => sessionStorage.getItem('sf-checkout-preview')), null);
    await orderer('ordererCall').fill('');
    await page.locator('#oms-shop-payment').evaluate(el => el.append(document.createElement('i')));
    assert.equal(await orderer('ordererCall').inputValue(), '');
    assert.deepEqual(calls, { profile: detailMember ? 1 : 0, checkout: 1, write: 0 });
    console.log('390px ' + scenario + ' verified');
  } finally {
    await context.close();
  }
}

(async () => {
  const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || 'chrome' });
  try {
    for (const scenario of ['member', 'native-summary', 'different-member', 'different-product', 'guest', 'unavailable']) {
      await verify(browser, scenario);
    }
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
