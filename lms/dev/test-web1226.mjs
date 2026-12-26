// 수강생 화면 결함 수정(12/26 F3) 점검: 새로 켠 시험 서버에서  LMS_URL=http://localhost:4643 node lms/dev/test-web1226.mjs <캡처 폴더>
// (test-ui.mjs 보다 먼저 돌려요 — 처음 상태의 자료를 기대해요. 플레이라이트 위치는 PW_PATH)
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW_PATH || 'playwright');
const out = process.argv[2] || '.';
const B = process.env.LMS_URL || 'http://localhost:4610';
const C1 = '11111111-1111-4111-8111-111111111111', C2 = '22222222-2222-4222-8222-222222222222';
const L = (n) => 'aaaaaaaa-aaaa-4aaa-8aaa-00000000000' + n;
const TASK = 'bbbbbbbb-bbbb-4bbb-8bbb-000000000001';
const J = (o) => ({ status: 200, contentType: 'application/json', body: JSON.stringify(o) });
// 진짜 Vimeo 대신 쓰는 가짜 플레이어(재생·이동을 시험이 직접 일으켜요)
const FAKE = 'window.Vimeo={Player:function(){var h={};window.__pl=(window.__pl||0)+1;window.__fire=function(n,d){(h[n]||[]).forEach(function(f){f(d)})};this.on=function(n,f){(h[n]=h[n]||[]).push(f)};this.ready=function(){return Promise.resolve()};this.setCurrentTime=this.play=this.pause=function(){};this.destroy=function(){window.__pl--}}};';

const b = await chromium.launch({ channel: 'chrome' });
const fresh = async (w, h, opt) => {
  const ctx = await b.newContext({ viewport: { width: w || 1280, height: h || 900 }, ...(opt || {}) });
  await ctx.route('https://player.vimeo.com/**', (r) => r.fulfill({ status: 200, contentType: 'text/javascript', body: FAKE }));
  const pg = await ctx.newPage(), errs = [];
  pg.on('pageerror', (e) => errs.push(e.message));
  return { ctx, pg, errs };
};
const logins = (pg) => { const n = { v: 0 }; pg.on('request', (r) => { if (r.url().endsWith('/api/auth/session')) n.v++; }); return n; };

{ // 1) 처음 열 때 로그인은 한 번만 (VB4-X1)
  const { ctx, pg, errs } = await fresh();
  const n = logins(pg);
  await pg.goto(B + '/'); await pg.waitForSelector('.lms-mycard'); await pg.waitForTimeout(400);
  assert.equal(n.v, 1, '로그인 요청은 1번');

  // 2) 세션이 만료(401)면 조용히 다시 로그인하고 같은 요청을 다시 보냄 (B1-02·B6-04)
  await pg.evaluate(() => sessionStorage.setItem('sf_lms_tok', sessionStorage.getItem('sf_lms_tok').replace(/\|.*/, '|expired-token')));
  await pg.click('.lms-gnb__link[href="#/qna"]'); await pg.waitForSelector('.lms-h1');
  assert.match(await pg.locator('.lms-view').innerText(), /내 Q&A/);
  assert.equal(n.v, 2, '401 뒤 로그인 1번 더');

  // 3) 한국 날짜 (B1-04): 한국 12/26 01:40 = UTC 12/25 16:40
  await pg.route('**/api/student/certificates', (r) => r.fulfill(J([{ courseId: C1, title: '시험 강좌', doneAt: '2026-12-25T16:40:00.000Z', doneDay: '2026-12-26', name: '김시험', no: 'SF-20261226-TEST01', cert: {} }])));
  await pg.route('**/api/student/qna', (r) => r.fulfill(J([{ id: 'x', body: '질문', answer: null, at: '2026-12-25T16:40:00.000Z', lessonId: L(1), courseId: C1, lesson: '1강' }])));
  await pg.click('.lms-gnb__link[href="#/qna"]'); await pg.waitForSelector('.lms-post'); // 지금 메뉴를 다시 눌러도 새로 읽음 (B5-13)
  assert.match(await pg.locator('.lms-post__who').innerText(), /2026\.12\.26/);
  await pg.goto(B + '/#/certificates'); await pg.waitForSelector('.lms-cert');
  assert.match(await pg.locator('.lms-cert').innerText(), /2026\.12\.26/);

  // 4) 수료증 창: 하나만, 초점이 창 안으로, Tab 이 안에서 돌고, Esc 로 닫히고 초점이 돌아옴, 화면을 옮기면 닫힘 (B6-11·B1-17·B1-08)
  await pg.focus('[data-act=cert]'); await pg.keyboard.press('Enter'); await pg.evaluate(() => document.querySelector('[data-act=cert]').click());
  assert.equal(await pg.locator('.lms-certview').count(), 1);
  assert.equal(await pg.evaluate(() => document.activeElement.getAttribute('data-act')), 'certclose');
  await pg.keyboard.press('Tab'); assert.equal(await pg.evaluate(() => document.activeElement.getAttribute('data-act')), 'certpng');
  assert.match(await pg.locator('.lms-certview').innerText(), /2026\.12\.26 · 제 SF-20261226-TEST01 호/);
  await pg.keyboard.press('Escape');
  assert.equal(await pg.locator('.lms-certview').count(), 0);
  assert.equal(await pg.evaluate(() => document.activeElement.getAttribute('data-act')), 'cert');
  await pg.click('[data-act=cert]'); await pg.goBack(); await pg.waitForTimeout(300);
  assert.equal(await pg.locator('.lms-certview').count(), 0, '뒤로 가면 창이 닫힘');
  // 인쇄: 수료증 창이 없으면 화면을 숨기지 않음 (B1-18)
  await pg.goto(B + '/#/courses/' + C1); await pg.waitForSelector('.lms-lessons');
  await pg.emulateMedia({ media: 'print' });
  assert.equal(await pg.evaluate(() => getComputedStyle(document.querySelector('.lms-h1')).visibility), 'visible');
  await pg.emulateMedia({ media: 'screen' });

  // 5) 글자 크기 (B1-01): 단추 16px 굵게, 고르기·검색 칸 16px
  await pg.goto(B + '/#/courses'); await pg.waitForSelector('.lms-card');
  const fs = (sel) => pg.evaluate((s) => { const c = getComputedStyle(document.querySelector(s)); return c.fontSize + '/' + c.fontWeight; }, sel);
  assert.equal(await fs('.lms-select select'), '16px/400'); assert.equal(await fs('.lms-find__q input'), '16px/400');
  // 검색: 0개 안내, 고르기를 바꿔도 검색어 유지 (B1-14)
  await pg.fill('[data-act=find]', 'zzzz');
  assert.match(await pg.locator('.lms-find__none').innerText(), /해당하는 강좌가 없어요/);
  await pg.fill('[data-act=find]', '스터디'); await pg.selectOption('[data-act=filter]', 'off'); await pg.waitForSelector('.lms-card');
  assert.equal(await pg.inputValue('[data-act=find]'), '스터디');
  assert.equal(await pg.evaluate(() => document.activeElement.tagName), 'SELECT');
  await pg.selectOption('[data-act=filter]', 'all'); await pg.fill('[data-act=find]', '');
  await pg.goto(B + '/#/assignments'); await pg.waitForSelector('.lms-taskform');
  assert.equal(await fs('.lms-taskform .lms-btn'), '16px/700');

  // 6) 느릴 때 메뉴를 연달아 눌러도 늦게 온 앞 화면이 덮어쓰지 않음 (B1-03·B6-03)
  await pg.route('**/api/student/assignments', async (r) => { await new Promise((ok) => setTimeout(ok, 1200)); r.continue(); });
  await pg.click('.lms-gnb__link[href="#/assignments"]'); await pg.waitForTimeout(150);
  await pg.click('.lms-gnb__link[href="#/qna"]'); await pg.waitForTimeout(1800);
  assert.match(await pg.locator('.lms-h1').innerText(), /내 Q&A/);
  await pg.unroute('**/api/student/assignments');

  // 7) 과제를 낸 뒤 스크롤이 맨 위로 가지 않고 '제출했어요' (B1-07)
  await pg.setViewportSize({ width: 1280, height: 300 });
  await pg.goto(B + '/#/assignments'); await pg.waitForSelector('.lms-taskform');
  await pg.fill('[data-f=body]', '소감 F3'); await pg.locator('.lms-taskform button[type=submit]').scrollIntoViewIfNeeded();
  const y0 = await pg.evaluate(() => scrollY);
  await pg.click('.lms-taskform button[type=submit]'); await pg.waitForSelector('.lms-task__ok');
  assert.ok(y0 > 0 && Math.abs((await pg.evaluate(() => scrollY)) - y0) < 5, '스크롤 자리 유지');
  await pg.setViewportSize({ width: 1280, height: 900 });

  // 8) 진도 저장: 플레이어는 하나, 탭을 숨기면 바로 저장, 멈춘 동안은 저장 안 함 (B6-03·B6-14)
  const saves = []; pg.on('request', (r) => { if (r.url().endsWith('/api/student/progress')) saves.push(JSON.parse(r.postData())); });
  await pg.goto(B + '/#/learn/' + C1 + '/' + L(2)); await pg.waitForFunction(() => window.__pl === 1);
  await pg.evaluate(() => { window.__fire('play'); window.__fire('timeupdate', { seconds: 7, duration: 62 }); window.__fire('timeupdate', { seconds: 8, duration: 62 }); });
  await pg.waitForTimeout(300); const before = saves.length;
  await pg.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); });
  await pg.waitForTimeout(400);
  assert.equal(saves.length, before + 1, '탭을 숨기면 저장 1번'); assert.equal(saves[saves.length - 1].position, 8);
  await pg.click('.lms-lesson[href$="' + L(1) + '"]'); await pg.waitForFunction(() => window.__pl === 1 && /1강/.test(document.querySelector('.lms-lesson-title').textContent));
  // 건너뛰어 끝낸 강의: 완료가 아니라는 안내 (B1-24)
  await pg.goto(B + '/#/learn/' + C1 + '/' + L(3)); await pg.waitForFunction(() => /3강/.test((document.querySelector('.lms-lesson-title') || {}).textContent || '') && window.__fire);
  await pg.evaluate(() => { window.__fire('play'); window.__fire('seeked', { seconds: 61 }); window.__fire('timeupdate', { seconds: 62, duration: 62 }); window.__fire('ended'); });
  await pg.waitForSelector('.lms-video__skip:not([hidden])');
  // 내 글 고치기·지우기 (B5-17)
  await pg.click('[data-panel=comment]'); await pg.fill('#lms-in-comment', '첫 줄\n둘째 줄'); await pg.click('[data-kind=comment] button'); await pg.waitForSelector('[data-act=cedit]');
  assert.equal(await pg.evaluate(() => getComputedStyle(document.querySelector('[data-box=comment] .lms-post > p:not([class])')).whiteSpace), 'pre-line');
  await pg.click('[data-act=cedit]'); assert.equal(await pg.inputValue('.lms-edit textarea'), '첫 줄\n둘째 줄', '줄바꿈까지 채워짐');
  await pg.fill('.lms-edit textarea', '고친 글'); await pg.click('.lms-edit button'); await pg.waitForFunction(() => /고친 글/.test(document.querySelector('[data-box=comment] .lms-posts').textContent));
  pg.once('dialog', (d) => d.accept()); await pg.click('[data-act=cdel]'); await pg.waitForFunction(() => /아직 댓글이 없어요/.test(document.querySelector('[data-box=comment] .lms-posts').textContent));

  // 9) 없는 강좌: 까닭 + 돌아가는 단추(다시 시도 아님) (B1-16) · 아직 못 보는 시험 (B1-15)
  await pg.goto(B + '/#/courses/99999999-9999-4999-8999-999999999999'); await pg.waitForSelector('.lms-empty');
  assert.equal(await pg.locator('.lms-empty [data-act=reload]').count(), 0); assert.equal(await pg.locator('.lms-empty a[href="#/my"]').count(), 1);
  assert.deepEqual(errs, []);
  await ctx.close();
}
{ // 10) 로그인 서버 장애·응답 깨짐·응답 없음은 '로그인이 필요해요'가 아니라 '불러오지 못했어요 + 다시 시도' (B6-05·B6-06)
  const { ctx, pg } = await fresh();
  await pg.route('**/api/auth/session', (r) => r.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: '강의실을 준비하고 있어요' }) }));
  await pg.goto(B + '/'); await pg.waitForSelector('.lms-empty');
  assert.match(await pg.locator('.lms-empty').innerText(), /불러오지 못했어요[\s\S]*강의실을 준비하고 있어요/); assert.equal(await pg.locator('[data-act=reload]').count(), 1);
  await pg.unroute('**/api/auth/session');
  await pg.route('**/api/student/courses', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<html>오류</html>' }));
  await pg.click('[data-act=reload]'); await pg.waitForSelector('[data-act=reload]');
  assert.match(await pg.locator('.lms-empty').innerText(), /불러오지 못했어요/);
  await pg.unroute('**/api/student/courses'); await pg.route('**/api/student/courses', (r) => r.abort());
  await pg.click('[data-act=reload]'); await pg.waitForSelector('[data-act=reload]');
  assert.match(await pg.locator('.lms-empty').innerText(), /불러오지 못했어요/);
  await ctx.close();
}
{ // 11) 테마: 기본 주황은 글자용 진한 주황 유지, 밝은 색은 글자색을 어둡게 (B3-08·B5-08)
  const { ctx, pg } = await fresh();
  const ot = async (color) => {
    await pg.unroute('**/api/student/config'); await pg.route('**/api/student/config', (r) => r.fulfill(J({ theme: { color }, teach: false })));
    await pg.goto(B + '/#/courses'); await pg.reload(); await pg.waitForSelector('.lms-card'); await pg.waitForFunction(() => document.getElementById('sf-lms-app').style.getPropertyValue('--o'));
    return pg.evaluate(() => { const s = getComputedStyle(document.getElementById('sf-lms-app')); return [s.getPropertyValue('--ot').trim(), s.getPropertyValue('--on').trim()]; });
  };
  assert.deepEqual(await ot('#ff6f0f'), ['#c94400', '#fff']);
  const y = await ot('#ffd400'); assert.equal(y[1], '#212124'); assert.notEqual(y[0], '#ffd400');
  await ctx.close();
}
{ // 11-2) 배경색은 화면 폭 끝까지, 옆으로 넘침 없음 (B3-32)
  const { ctx, pg } = await fresh(1440, 900);
  await pg.route('**/api/student/config', (r) => r.fulfill(J({ theme: { color: '#ff6f0f', bg: '#e0f0ff' }, teach: false })));
  await pg.goto(B + '/#/courses'); await pg.waitForSelector('.lms-card'); await pg.waitForFunction(() => document.getElementById('sf-lms-app').style.background);
  assert.match(await pg.evaluate(() => getComputedStyle(document.getElementById('sf-lms-app')).borderImageOutset), /100vw|1440px/);
  assert.equal(await pg.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0);
  await pg.screenshot({ path: path.join(out, 'f3-1440-bg.png') });
  await ctx.close();
}
{ // 11-3) 비로그인으로 연 강의 주소는 로그인하고 돌아오면 다시 열림 (B1-26)
  const { ctx, pg } = await fresh();
  await pg.goto(B + '/guest#/courses/' + C2); await pg.waitForSelector('.lms-empty'); assert.match(await pg.locator('.lms-empty').innerText(), /로그인이 필요해요/);
  await pg.goto(B + '/'); await pg.waitForSelector('.lms-lessons'); assert.match(pg.url(), new RegExp('#/courses/' + C2));
  await pg.goto(B + '/guest'); await pg.goto(B + '/#/qna'); await pg.waitForSelector('.lms-h1'); await pg.goto('about:blank'); await pg.goto(B + '/'); await pg.waitForSelector('.lms-mycard'); // 한 번 쓰면 지워짐
  await ctx.close();
}
{ // 11-4) 런런 스크립트가 남은 채 #sf-lms-app 만 둔 화면: 런런이 먼저 화면을 숨겼어도 우리 강의실이 보임 (B6-07)
  const { ctx, pg } = await fresh();
  const rr = "window.rr=function(){var e=document.getElementById('learnrun-app');if(!e){e=document.createElement('div');e.id='learnrun-app';e.textContent='런런';document.getElementById('main').style.display='none';document.body.insertBefore(e,document.body.firstChild)}};";
  const page = (first) => '<!doctype html><html><head><link rel=stylesheet href=/web/sf-lms.css></head><body><div id=main><div id=sf-lms-app></div></div><script>' + rr + (first ? 'rr();' : '') + 'window.SF_LMS={api:"/api",memberCode:"m20261205testmember001"}</script><script src=/web/sf-lms.js></script><script>rr()</script></body></html>';
  for (const first of [true, false]) {
    await pg.unroute('**/rr*'); await pg.route('**/rr*', (r) => r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: page(first) }));
    await pg.goto(B + '/rr' + first); await pg.waitForSelector('.lms-mycard'); assert.equal(await pg.locator('#learnrun-app').isVisible(), false);
  }
  await ctx.close();
}
{ // 11-5) 상품 화면: 사이트 규칙(display:flex!important)이 있어도 구매 버튼이 숨고, 휴대폰은 [수강하기]가 아래에 고정 (B6-09)
  const { ctx, pg } = await fresh(390, 800);
  await pg.route('**/api/student/product/103', (r) => r.fulfill(J({ button: true, courseId: C1, text: '' })));
  await pg.addInitScript(() => document.addEventListener('DOMContentLoaded', () => { document.documentElement.className = 'sf-pv-on'; document.body.insertAdjacentHTML('beforeend', '<style>html.sf-pv-on body a._btn_buy:not(.opt){display:flex!important}body .sf-pv .buy_btns .like_box{display:inline-flex!important}</style><div class="sf-pv"><div class="buy_btns mobile"><a class="_btn_buy">수강 신청하기</a><a class="like_box">2</a></div></div><div style="height:3000px"></div>'); }));
  await pg.goto(B + '/shop_view/?idx=103'); await pg.waitForSelector('.buy_btns.mobile .lms-go');
  assert.equal(await pg.locator('._btn_buy:visible, .like_box:visible').count(), 0);
  await pg.evaluate(() => scrollTo(0, 1500));
  const go = await pg.locator('.buy_btns.mobile .lms-go').boundingBox(); assert.ok(go.y > 700 && go.y + go.height <= 800 && go.width === 360, JSON.stringify(go));
  await ctx.close();
}
{ // 11-6) 띄어쓰기 없는 긴 제목(360) · 아임웹 label 규칙(1440) (VB1-X2·B1-23·B6-01)
  const { ctx, pg } = await fresh(360, 740), long = '가나다라마바사아자차카타파하'.repeat(3);
  const swap = async (r) => { const x = await r.fetch(); r.fulfill({ response: x, body: (await x.text()).replace(/2강\. [^"]*/g, long).replace(/시니어 비즈니스 멤버십 세미나 다시보기(?=")/g, long) }); };
  await pg.route('**/api/student/courses**', swap); await pg.route('**/api/student/courses/' + C1, swap); await pg.route('**/api/student/lessons/' + L(2), swap);
  for (const [h, w] of [['#/courses', '.lms-card'], ['#/courses/' + C1, '.lms-lessons'], ['#/learn/' + C1 + '/' + L(2), '.lms-lesson-title']]) {
    await pg.goto(B + '/' + h); await pg.waitForSelector(w); assert.match(await pg.locator('.lms-view').innerText(), new RegExp(long));
    assert.deepEqual(await pg.evaluate(() => [].filter.call(document.querySelectorAll('.lms-h1,.lms-card__title,.lms-lesson__name,.lms-lesson-title'), (e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.className)), [], h);
    assert.ok(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth), h + ' 넘침');
  }
  const sb = await pg.locator('.lms-sheet-open').boundingBox(); assert.ok(sb.width >= 44 && sb.x + sb.width <= 360);
  // 휴대폰 커리큘럼 시트: 초점이 안으로, Esc 로 닫히고 단추로 돌아옴 (B6-18·B1-20)
  await pg.focus('.lms-sheet-open'); await pg.keyboard.press('Enter'); await pg.waitForFunction(() => document.activeElement.classList.contains('lms-sheet-close'));
  assert.equal(await pg.getAttribute('.lms-sheet-open', 'aria-expanded'), 'true'); await pg.keyboard.press('Escape');
  assert.equal(await pg.getAttribute('.lms-sheet-open', 'aria-expanded'), 'false'); assert.ok(await pg.evaluate(() => document.activeElement.classList.contains('lms-sheet-open')));
  await pg.setViewportSize({ width: 1440, height: 900 }); await pg.goto(B + '/#/courses'); await pg.waitForSelector('.lms-card');
  await pg.addStyleTag({ content: '.doz_sys:not(.a):not(.b):not(.c) label:not(.d){width:100%}.doz_sys label{display:inline-block;max-width:100%;margin-bottom:5px}' }); await pg.evaluate(() => document.body.classList.add('doz_sys'));
  assert.ok((await pg.locator('[data-act=find]').boundingBox()).width > 600, '검색 칸이 보임');
  await ctx.close();
}
{ // 11-7) 아임웹이 0.85배로 줄이는 폭(820): 줄어든 뒤에도 누르는 곳 44px (B6-19) · 수료증 창은 낮은 화면에서 스크롤로 닫기에 닿음 (B1-09)
  const { ctx, pg } = await fresh(820, 1000);
  for (const [h, w] of [['#/my', '.lms-finish'], ['#/courses', '.lms-card'], ['#/courses/' + C1, '.lms-lessons'], ['#/learn/' + C1 + '/' + L(2), '.lms-pager'], ['#/assignments', '.lms-task']]) {
    await pg.goto(B + '/' + h); await pg.waitForSelector(w); await pg.addStyleTag({ content: 'body{zoom:.85}' });
    assert.deepEqual(await pg.evaluate(() => [].map.call(document.querySelectorAll('#sf-lms-app a, #sf-lms-app button, #sf-lms-app select, #sf-lms-app input:not([type=file]), #sf-lms-app summary'), (e) => { const q = e.getBoundingClientRect(); return q.height && q.height < 43.5 ? e.className + e.tagName + ' ' + q.height : ''; }).filter(Boolean)), [], h);
  }
  await pg.route('**/api/student/certificates', (r) => r.fulfill(J([{ title: '가나다 '.repeat(20), doneDay: '2026-12-26', name: '김시험', no: 'X', cert: { logo: 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="200" height="64"/>' } }])));
  await pg.setViewportSize({ width: 740, height: 300 }); await pg.goto(B + '/#/certificates'); await pg.waitForSelector('[data-act=cert]'); await pg.click('[data-act=cert]');
  const cb = await pg.locator('[data-act=certclose]').boundingBox(); assert.ok(cb.y >= 0 && cb.y + cb.height <= 300, '닫기가 화면 안'); // 열면 [닫기]에 초점이 가며 스크롤됨
  await pg.evaluate(() => document.querySelector('.lms-certview').scrollTo(0, 0)); assert.ok((await pg.locator('.lms-certview__paper').boundingBox()).y >= 0, '위쪽도 볼 수 있음');
  await pg.mouse.click(5, 150); assert.equal(await pg.locator('.lms-certview').count(), 0, '바깥을 누르면 닫힘');
  await ctx.close();
}
{ // 11-8) 수료 시험: 두 번 눌러도 한 번만 제출, 오답은 글로도 표시, 과제가 남았으면 수료증 대신 과제 안내 (B1-15·B6-15·B6-20)
  const { ctx, pg, errs } = await fresh(390, 800);
  let posts = 0, reply = { score: 50, passScore: 60, passed: false, wrong: [1] };
  await pg.route('**/api/student/courses/' + C1 + '/quiz', async (r) => {
    if (r.request().method() === 'GET') return r.fulfill(J({ title: '시험 강좌', passScore: 60, passed: false, questions: [{ q: '첫 문제', options: ['가', '나'] }, { q: '둘째 문제', options: ['가', '나'] }] }));
    posts++; await new Promise((ok) => setTimeout(ok, 300)); r.fulfill(J(reply));
  });
  await pg.goto(B + '/#/quiz/' + C1); await pg.waitForSelector('.lms-quiz');
  await pg.check('input[name=q0][value="0"]'); await pg.check('input[name=q1][value="0"]');
  await pg.locator('.lms-quiz button').dblclick(); await pg.waitForSelector('.lms-q__bad');
  assert.equal(posts, 1); assert.match(await pg.locator('.lms-q.is-wrong legend').innerText(), /둘째 문제.*틀렸어요/);
  reply = { score: 100, passScore: 60, passed: true, wrong: [] };
  await pg.route('**/api/student/courses/' + C1, async (r) => { const x = await r.fetch(), o = await x.json(); o.finish = { done: false, tasks: 1, tasksLeft: 1, quiz: 'passed', lessonsDone: true }; r.fulfill(J(o)); });
  await pg.click('.lms-quiz button'); await pg.waitForSelector('.lms-empty a[href="#/assignments"]'); assert.equal(await pg.locator('.lms-empty a[href="#/certificates"]').count(), 0);
  // 승인 대기·정원 마감 표시 (B5-10·B5-16) · 강사 메뉴가 넘칠 때 지금 메뉴가 보임 (B1-21) · 다시 채점할 때 먼저 남긴 한마디가 채워짐
  await pg.route('**/api/student/courses', async (r) => { const x = await r.fetch(), o = await x.json(); o[0] = { ...o[0], enrolled: false, pending: true, full: true, finish: null }; o[1] = { ...o[1], full: true }; r.fulfill(J(o)); });
  await pg.goto(B + '/#/my'); await pg.waitForSelector('.lms-mycard'); assert.match(await pg.locator('.lms-mycard').innerText(), /승인 대기[\s\S]*정원이 차서 대기 중/);
  await pg.goto(B + '/#/courses'); await pg.waitForSelector('.lms-card'); assert.match(await pg.locator('.lms-card').nth(1).innerText(), /정원 마감/);
  await pg.route('**/api/student/config', (r) => r.fulfill(J({ theme: {}, teach: true })));
  await pg.route('**/api/student/teach', (r) => r.fulfill(J([{ id: C1, title: '맡은 강좌', students: [], submissions: [{ key: TASK + '/m1', name: '김', assignment: '과제', status: 'passed', score: null, total: 0, pass: 0, body: '글', link: '', files: [], answers: null, qs: [], feedback: '좋아요', late: false, at: '2026-12-25T16:40:00.000Z' }] }])));
  await pg.goto(B + '/#/teach'); await pg.reload(); await pg.waitForSelector('.lms-gnb__link[href="#/teach"].is-active');
  const g = await pg.locator('.lms-gnb__link.is-active').boundingBox(); assert.ok(g.x >= 0 && g.x + g.width <= 390, '지금 메뉴가 화면 안');
  await pg.click('.lms-acc summary'); let asked = ''; pg.once('dialog', (d) => { asked = d.defaultValue(); d.dismiss(); }); await pg.click('[data-act=grade]'); assert.equal(asked, '좋아요');
  assert.deepEqual(errs, []);
  await ctx.close();
}
{ // 12) 8개 폭: 옆으로 넘침 0, 누르는 곳 44px 이상. 390·1440 은 캡처
  const pages = [['my', '#/my', '.lms-mycard'], ['courses', '#/courses', '.lms-card'], ['course', '#/courses/' + C1, '.lms-lessons'], ['learn', '#/learn/' + C1 + '/' + L(2), '.lms-video'], ['qna', '#/qna', '.lms-h1'], ['tasks', '#/assignments', '.lms-task'], ['quiz', '#/quiz/' + C1, '.lms-h1, .lms-empty'], ['certs', '#/certificates', '.lms-h1'], ['locked', '#/learn/' + C2 + '/' + L(4), '.lms-locked']];
  const rows = [];
  for (const w of [360, 390, 768, 820, 1024, 1280, 1440, 1920]) {
    const { ctx, pg } = await fresh(w, w < 768 ? 800 : 900);
    let over = 0, small = [];
    for (const [name, hash, wait] of pages) {
      await pg.goto(B + '/' + hash); await pg.waitForSelector(wait); await pg.waitForTimeout(250);
      const r = await pg.evaluate(() => {
        const bad = [];
        document.querySelectorAll('#sf-lms-app a, #sf-lms-app button, #sf-lms-app select, #sf-lms-app summary').forEach((e) => { const q = e.getBoundingClientRect(); if (q.width && q.height && (q.height < 43.5 || q.width < 43.5) && !e.closest('.lms-card,.lms-lessons')) bad.push((e.className || e.tagName) + ' ' + Math.round(q.width) + 'x' + Math.round(q.height)); });
        return { over: document.documentElement.scrollWidth - document.documentElement.clientWidth, bad };
      });
      if (r.over > 0) over++;
      small = small.concat(r.bad.map((x) => name + ': ' + x));
      if (w === 390 || w === 1440) await pg.screenshot({ path: path.join(out, 'f3-' + w + '-' + name + '.png'), fullPage: true });
    }
    rows.push({ w, over, small: small.length }); if (small.length) console.log(w, small.join(' | '));
    await ctx.close();
  }
  console.table(rows);
  assert.ok(rows.every((r) => r.over === 0), '옆으로 넘침 없음');
  assert.ok(rows.every((r) => r.small === 0), '누르는 곳 44px 이상');
}
await b.close();
console.log('수강생 화면 수정 점검 통과');
