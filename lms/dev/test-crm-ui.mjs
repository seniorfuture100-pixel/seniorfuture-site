// 고객 관리 화면 시험. 자기 시험 서버를 켜서 써요. 실행: PW_PATH=<playwright 위치> node lms/dev/test-crm-ui.mjs <캡처 폴더>
// 손으로 볼 때: node lms/dev/test-crm-ui.mjs --serve → http://localhost:4650/crm/ (암호 dev-admin)
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { crmWorld, buy, ago } from './seed-crm.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), PORT = +process.env.PORT || 4650, B = 'http://localhost:' + PORT + '/crm/';
const TYPES = { '.html': 'text/html; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8' };
const s = crmWorld({ env: { ALLOW_ORIGINS: 'http://localhost:' + PORT } });
// 긴 이름·많은 사람: 60명 더
for (let i = 1; i <= 60; i++) s.im.members['m20261228many' + String(i).padStart(6, '0')] = { memberCode: 'm20261228many' + String(i).padStart(6, '0'), uid: 'u' + i, name: i === 1 ? '<img src=x onerror=alert(1)>아주 긴 이름을 가진 회원입니다' : '회원' + i, email: 'very.long.address.' + i + '@example-company-name.com', callnum: '8210' + String(33330000 + i), joinTime: ago(200 + i), smsAgree: i % 2 ? 'Y' : 'N', emailAgree: 'N' };
s.im.orders.LONG = buy('202612280000999', 'm20261228many000001', [82, 103, 116], 1234567, 1);
s.im.baskets = { carts: [{ prodNo: 82, prodName: '12기 비즈니스 스터디', itemPrice: 200000, addTime: ago(1) }], 'wish-list': [] };
const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, B);
  if (u.pathname.startsWith('/api/')) { const c = []; for await (const x of req) c.push(x); const r = await s.call(req.method, u.pathname + u.search, null, null, { headers: { ...req.headers, origin: undefined }, ...(c.length ? { raw: Buffer.concat(c) } : {}) }); res.writeHead(r.status, { 'content-type': 'application/json' }); return res.end(JSON.stringify(r.data)); }
  const f = path.join(root, u.pathname.endsWith('/') ? u.pathname + 'index.html' : u.pathname);
  try { if (!f.startsWith(root)) throw 0; const body = await readFile(f); res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); res.end(body); } catch (e) { res.writeHead(404); res.end(); }
}).listen(PORT, 'localhost');

if (process.argv.includes('--serve')) console.log(B); else {
  const { chromium } = createRequire(import.meta.url)(process.env.PW_PATH || 'playwright'), out = process.argv[2] || '.', b = await chromium.launch({ channel: 'chrome' }), errs = [];
  const enter = async (w, h) => { const x = await b.newContext({ viewport: { width: w, height: h }, acceptDownloads: true }), pg = await x.newPage(); pg.on('pageerror', (e) => errs.push(e.message)); pg.on('dialog', (d) => { errs.push('뜬 창: ' + d.message()); d.dismiss(); }); await pg.goto(B); await pg.fill('#pw', 'dev-admin'); await pg.click('#login .btn'); await pg.waitForSelector('#app:not([hidden])'); return pg; };
  const closed = async (pg) => { await pg.waitForSelector('#ask:not([open])', { state: 'attached' }); await pg.waitForTimeout(100); };
  const n = (pg) => pg.locator('#n').innerText();

  { // 하는 일
    const pg = await enter(1440, 900);
    { const x = await b.newPage(); await x.goto(B); await x.fill('#pw', 'wrong'); await x.click('#login .btn'); await x.waitForFunction(() => document.getElementById('lerr').textContent); assert.match(await x.locator('#lerr').innerText(), /암호가 맞지 않/); assert.equal(await x.evaluate(() => sessionStorage.length), 0); await x.close(); }
    assert.equal(await n(pg), '66명'); assert.equal(await pg.locator('tbody tr').count(), 50); await pg.click('#more'); assert.equal(await pg.locator('tbody tr').count(), 66);
    await pg.click('[data-g=p-free]'); assert.equal(await n(pg), '3명'); await pg.click('[data-g=p-paid]'); assert.equal(await n(pg), '3명');
    await pg.click('[data-a=add]'); await pg.selectOption('.rule:last-child [data-k=f]', 'spent'); await pg.fill('.rule:last-child [data-k=n]', '200000'); assert.equal(await n(pg), '2명');
    await pg.fill('.rule:last-child [data-k=n]', ''); assert.match(await pg.locator('#note').innerText(), /1개는 빼고/); await pg.click('[data-a=new]'); assert.match(await pg.locator('#toast').innerText(), /다 고르지 않은/); await pg.fill('.rule:last-child [data-k=n]', '200000');
    await pg.click('[data-a=new]'); await pg.click('#ask .main'); await pg.waitForFunction(() => document.querySelector('#ask .err').textContent); await pg.fill('#gname', '큰 손님'); await pg.keyboard.press('Enter'); await closed(pg);
    assert.match(await pg.locator('#glist [aria-current=true]').innerText(), /큰 손님\s*2명/); await pg.selectOption('.rule:last-child [data-k=op]', 'lte'); assert.equal(await n(pg), '1명'); await pg.click('[data-a=save]'); await pg.click('#ask .main'); await closed(pg);
    await pg.click('#fresh'); await pg.waitForSelector('#app:not([hidden])'); assert.equal(await n(pg), '1명'); await pg.click('[data-a=del]'); await pg.click('#ask .main'); await closed(pg); assert.equal(await n(pg), '66명');
    await pg.fill('#q', '0002'); assert.ok(+(await n(pg)).replace('명', '') >= 1); await pg.fill('#q', '박유료'); assert.equal(await n(pg), '1명');
    await pg.click('.nm'); await pg.waitForFunction(() => /200,000원/.test((document.querySelector('#extra') || {}).textContent)); const one = await pg.locator('#one').innerText(); for (const t of ['동의함', '223,000원', '12기 비즈니스 스터디', '개강 전', '취소·환불한 주문이 1건', '장바구니']) assert.ok(one.includes(t), t);
    await pg.fill('#memo', '전화함'); await pg.click('#msave'); await pg.waitForFunction(() => /저장했습니다/.test(document.getElementById('msave').textContent)); await pg.keyboard.press('Escape'); await pg.waitForSelector('#one:not([open])', { state: 'attached' }); assert.match(await pg.locator('tbody').innerText(), /메모/); await pg.waitForFunction(() => document.activeElement.className === 'nm', null, { timeout: 3000 }); // 닫으면 누르던 이름으로
    await pg.click('.nm'); await pg.fill('#memo', '저장 안 함'); const said = errs.length; for (let i = 0; i < 4; i++) await pg.keyboard.press('Escape'); assert.equal(await pg.locator('#one').isVisible(), true, 'Esc 를 거듭 눌러도 메모가 남음'); assert.equal(errs.splice(said).length, 4); await pg.fill('#memo', '전화함'); await pg.keyboard.press('Escape');
    await pg.evaluate(() => getSelection().selectAllChildren(document.querySelector('td'))); await pg.click('.nm'); assert.equal(await pg.locator('#one').isVisible(), true, '글을 고른 채로도 열림'); await pg.keyboard.press('Escape');
    await pg.click('.nm'); await pg.route('**/admin/crm/members/*', (x) => (x.request().method() === 'PATCH' ? x.abort() : x.continue())); await pg.fill('#memo', '못 보낸 메모'); await pg.click('#msave'); await pg.waitForFunction(() => document.querySelector('.memo .err').textContent); const said2 = errs.length; for (let i = 0; i < 4; i++) await pg.keyboard.press('Escape'); assert.equal(await pg.inputValue('#memo'), '못 보낸 메모', '저장에 실패한 뒤에도 메모가 남음'); errs.splice(said2); await pg.unroute('**/admin/crm/members/*'); await pg.fill('#memo', '전화함'); await pg.keyboard.press('Escape');
    await pg.fill('#q', ''); await pg.click('[data-g=p-paid]'); await pg.route('**/admin/crm/groups', async (x) => { await new Promise((y) => setTimeout(y, 600)); await x.continue(); }); await pg.click('[data-a=new]'); await pg.fill('#gname', '단골'); await pg.click('#ask .main'); for (let i = 0; i < 3; i++) await pg.keyboard.press('Escape'); assert.equal(await pg.locator('#ask').isVisible(), true, '저장하는 중에는 닫히지 않음'); await closed(pg); assert.match(await pg.locator('#glist').innerText(), /단골/); await pg.unroute('**/admin/crm/groups');
    { const [f] = await Promise.all([pg.waitForEvent('download'), pg.click('#csv')]); assert.match(f.suggestedFilename(), /^고객_단골_3명_/); await pg.selectOption('.rule [data-k=op]', 'no'); const [g] = await Promise.all([pg.waitForEvent('download'), pg.click('#csv')]); assert.match(g.suggestedFilename(), /^고객_고른 고객_/, '조건을 바꾸면 묶음 이름을 쓰지 않음'); } await pg.click('[data-g=""]'); await pg.fill('#q', '박유료');
    const [dl] = await Promise.all([pg.waitForEvent('download'), pg.click('#csv')]), csv = await readFile(await dl.path(), 'utf8'); assert.ok(csv.startsWith('\ufeff') && csv.includes('"박유료","회원","010-1111-0003"') && csv.split('\r\n').length === 2); assert.match(dl.suggestedFilename(), /^고객_고른 고객_1명_\d{8}\.csv$/);
    s.im.apiFail = 500; await pg.click('#fresh'); await pg.waitForFunction(() => /읽지 못했습니다/.test(document.getElementById('toast').textContent)); s.im.apiFail = 0; assert.equal(await n(pg), '1명', '새로 읽지 못하면 보던 목록 그대로');
    await pg.route('**/admin/crm?fresh=1', async (x) => { await new Promise((y) => setTimeout(y, 800)); await x.continue().catch(() => {}); }); await pg.click('#fresh');
    await pg.click('#out'); await pg.waitForSelector('#login:not([hidden])'); await pg.waitForTimeout(1500); assert.equal(await pg.locator('#app').isVisible(), false, '읽는 중에 로그아웃해도 목록이 다시 나오지 않음'); assert.equal(await pg.inputValue('#q'), ''); assert.equal(await pg.locator('#login').isVisible(), true); assert.equal(/박유료/.test(await pg.content()), false, '로그아웃하면 화면에서도 지움'); assert.equal(await pg.evaluate(() => sessionStorage.length), 0); await pg.close();
  }
  for (const [w, h] of [[360, 780], [390, 844], [768, 1024], [820, 1180], [1024, 768], [1280, 800], [1440, 900], [1920, 1080]]) { // 폭마다 넘침·작은 버튼
    const pg = await enter(w, h), bad = () => pg.evaluate(() => { const W = document.documentElement.clientWidth, box = document.querySelector('dialog[open]') || document; return [document.documentElement.scrollWidth > W ? '가로 넘침 ' + document.documentElement.scrollWidth : '', ...[...box.querySelectorAll('button,select,input:not([type=radio]),a.btn')].filter((e) => e.offsetParent && !e.closest('.sr')).flatMap((e) => { const r = e.getBoundingClientRect(), t = (e.id || e.dataset.k || e.textContent).slice(0, 14); return [r.right > W + 1 || r.left < -1 ? '밖으로 나감 ' + t : '', !e.classList.contains('nm') && r.height < 43.5 ? '낮음 ' + t + ' ' + r.height : '']; })].filter(Boolean); });
    await pg.screenshot({ path: path.join(out, 'crm-' + w + '-1.png') }); assert.deepEqual(await bad(), [], w + ' 목록');
    if (w < 1200) { await pg.click('#groups summary'); await pg.screenshot({ path: path.join(out, 'crm-' + w + '-2.png') }); assert.deepEqual(await bad(), [], w + ' 묶음'); }
    await pg.click('[data-g=p-task]'); await pg.click('[data-a=add]'); await pg.selectOption('.rule:last-child [data-k=f]', 'join'); await pg.selectOption('.rule:last-child [data-k=op]', 'over'); assert.deepEqual(await bad(), [], w + ' 조건'); await pg.screenshot({ path: path.join(out, 'crm-' + w + '-3.png'), fullPage: true });
    await pg.click('.nm'); await pg.waitForFunction(() => /200,000원/.test((document.querySelector('#extra') || {}).textContent)); assert.deepEqual(await bad(), [], w + ' 한 사람'); await pg.screenshot({ path: path.join(out, 'crm-' + w + '-4.png') }); await pg.close();
  }
  assert.deepEqual(errs, []); await b.close(); server.close(); console.log('고객 관리 화면 시험 통과');
}
