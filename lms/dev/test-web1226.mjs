// 수강생 화면 결함 수정(12/26 F3) 점검: 새로 켠 시험 서버에서  LMS_URL=http://localhost:4643 node lms/dev/test-web1226.mjs <캡처 폴더>
// 12/27: 화면을 런런 실측 배치·문구로 새로 짜서, 찾는 자리와 문구를 거기에 맞췄어요(확인하는 내용은 그대로)
// (test-ui.mjs 보다 먼저 돌려요 — 처음 상태의 자료를 기대해요. 플레이라이트 위치는 PW_PATH)
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fsm from 'node:fs';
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
const FAKE = 'window.Vimeo={Player:function(){var h={};window.__pl=(window.__pl||0)+1;window.__fire=function(n,d){(h[n]||[]).forEach(function(f){f(d)})};this.on=function(n,f){(h[n]=h[n]||[]).push(f)};this.ready=function(){return window.__ready||Promise.resolve()};this.getDuration=function(){return new Promise(function(ok){if(!window.__hang)ok(window.__dur==null?62:window.__dur)})};window.__full=[];this.requestFullscreen=function(){window.__full.push("in");return window.__nofull?Promise.reject():Promise.resolve()};this.exitFullscreen=function(){window.__full.push("out");return Promise.resolve()};this.setCurrentTime=this.play=this.pause=function(){};this.destroy=function(){window.__pl--}}};';
const LIST = '**/api/student/courses?sections=1', shut = async (pg) => { await pg.click('.lms-win [data-act=winclose]'); await pg.waitForSelector('.lms-win', { state: 'detached' }); }; // shut: 알림 창 [확인]

const b = await chromium.launch({ channel: 'chrome' });
const fresh = async (w, h, opt) => {
  const ctx = await b.newContext({ viewport: { width: w || 1280, height: h || 900 }, ...(opt || {}) });
  await ctx.route('https://player.vimeo.com/**', (r) => r.fulfill({ status: 200, contentType: 'text/javascript', body: FAKE }));
  const pg = await ctx.newPage(), errs = [];
  pg.on('pageerror', (e) => errs.push(e.message));
  return { ctx, pg, errs };
};
// 잠김 상자: 위에서 제목까지(top)와 상자 높이(high)를 런런 값과 1px 안으로 비교. 런런은 스크롤막대 15px 을 뺀 폭에서 쟀어요 (D23-2)
const lockSize = async (pg, w, top, high) => { await pg.setViewportSize({ width: w, height: 844 }); await pg.waitForTimeout(300); const [t, h] = await pg.evaluate(() => { const v = document.querySelector('.lms-locked').getBoundingClientRect(); return [document.querySelector('.lms-lock__t').getBoundingClientRect().top - v.top, v.height]; }); assert.ok(Math.abs(t - top) < 1 && Math.abs(h - high) < 1, '잠김 상자 자리 ' + t + ' / 높이 ' + h); };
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
  await pg.click('.lms-gnb__link[href="#/qna"]'); await pg.waitForSelector('.lms-myqa'); // 지금 메뉴를 다시 눌러도 새로 읽음 (B5-13)
  assert.match(await pg.locator('.lms-myqa .lms-post__who').first().innerText(), /2026\.12\.26 01:40/);
  await pg.goto(B + '/#/certificates'); await pg.waitForSelector('.lms-cert');
  assert.match(await pg.locator('.lms-cert').innerText(), /2026\.12\.26/);

  // 4) 수료증 창: 하나만, 초점이 창 안으로, Tab 이 안에서 돌고, Esc 로 닫히고 초점이 돌아옴, 화면을 옮기면 닫힘 (B6-11·B1-17·B1-08)
  await pg.focus('[data-act=cert]'); await pg.keyboard.press('Enter'); await pg.evaluate(() => document.querySelector('[data-act=cert]').click());
  assert.equal(await pg.locator('.lms-certview').count(), 1);
  assert.equal(await pg.evaluate(() => document.activeElement.getAttribute('data-act')), 'certclose');
  await pg.keyboard.press('Tab'); assert.equal(await pg.evaluate(() => document.activeElement.getAttribute('data-act')), 'print', '마지막 단추에서 Tab 하면 처음 단추로');
  assert.match(await pg.locator('.lms-certview').innerText(), /2026년 12월 26일[\s\S]*수료증 번호: SF-20261226-TEST01/);
  await pg.keyboard.press('Escape');
  assert.equal(await pg.locator('.lms-certview').count(), 0);
  assert.equal(await pg.evaluate(() => document.activeElement.getAttribute('data-act')), 'cert');
  // PDF 는 새 창 없이 바로 받아요. 이름은 런런과 같은 certificate-번호.pdf
  const [pdf] = await Promise.all([pg.waitForEvent('download'), pg.click('[data-act=certpdf]')]); assert.equal(pdf.suggestedFilename(), 'certificate-SF-20261226-TEST01.pdf'); const pf = fsm.readFileSync(await pdf.path()); assert.equal(pf.subarray(0, 5).toString(), '%PDF-'); assert.ok(pf.length > 20000, 'PDF 에 그림이 들어 있음'); assert.equal(await pg.locator('.lms-win,.lms-certview,.lms-certtmp').count(), 0);
  await pg.click('[data-act=cert]'); await pg.goBack(); await pg.waitForTimeout(300);
  assert.equal(await pg.locator('.lms-certview').count(), 0, '뒤로 가면 창이 닫힘');
  // 인쇄: 수료증 창이 없으면 화면을 숨기지 않음 (B1-18)
  await pg.goto(B + '/#/courses/' + C1); await pg.waitForSelector('.lms-lessons');
  await pg.emulateMedia({ media: 'print' });
  assert.equal(await pg.evaluate(() => getComputedStyle(document.querySelector('.lms-h1')).visibility), 'visible');
  await pg.emulateMedia({ media: 'screen' });

  // 5) 글자 크기 (B1-01): 고르기·검색 칸 16px, 기본 단추 14px 굵게(런런 실측)
  await pg.route(LIST, async (r) => { const x = await r.fetch(), o = await x.json(); o.courses[0].categories = ['세미나']; o.courses[1].categories = ['모임']; r.fulfill(J(o)); });
  await pg.goto(B + '/#/courses'); await pg.waitForSelector('.lms-card');
  const fs = (sel) => pg.evaluate((s) => { const c = getComputedStyle(document.querySelector(s)); return c.fontSize + '/' + c.fontWeight; }, sel);
  assert.equal(await fs('.lms-find .lms-pick__b'), '16px/500'); assert.equal(await fs('.lms-find__q input'), '16px/400');
  // 검색: Enter 나 돋보기를 눌러야 찾음(런런과 같음), 0개 안내, 고르기를 바꿔도 검색어 유지 (B1-14)
  const Q = '.lms-find__q input', focusOn = () => pg.evaluate(() => document.activeElement.getAttribute('data-act'));
  await pg.fill(Q, 'zzzz'); assert.equal(await pg.locator('.lms-card').count(), 2, '치는 동안에는 그대로');
  await pg.press(Q, 'Enter'); await pg.waitForSelector('.lms-list .lms-empty');
  assert.match(await pg.locator('.lms-list').innerText(), /검색 결과가 없습니다/); assert.equal(await pg.locator('.lms-find__n').textContent(), '강좌 0개');
  await pg.click('[data-act=findreset]'); assert.equal(await pg.inputValue(Q), ''); assert.equal(await pg.locator('.lms-card').count(), 2);
  await pg.fill(Q, '스터디'); await pg.click('.lms-find button[type=submit]'); assert.equal(await pg.locator('.lms-card').count(), 1);
  // 고르기 상자는 키보드로도: 열기 → 아래 → Enter → 단추로 초점, Esc 로 닫기
  await pg.focus('.lms-find .lms-pick__b'); await pg.keyboard.press('Enter'); await pg.keyboard.press('ArrowDown'); await pg.keyboard.press('ArrowDown'); await pg.keyboard.press('Enter');
  assert.match(await pg.locator('.lms-find .lms-pick__b').innerText(), /모임/); assert.equal(await pg.locator('.lms-card').count(), 1);
  assert.equal(await pg.inputValue(Q), '스터디'); assert.equal(await focusOn(), 'pick');
  await pg.keyboard.press('Enter'); await pg.keyboard.press('Escape'); assert.equal(await pg.locator('.lms-find .lms-pick__l').isVisible(), false); assert.equal(await focusOn(), 'pick');
  await pg.unroute(LIST);
  await pg.goto(B + '/#/assignments'); await pg.waitForSelector('.lms-taskcard');
  assert.equal(await fs('.lms-taskcard .lms-btn'), '15px/700'); assert.match(await pg.locator('.lms-taskcard').innerText(), /제출필요[\s\S]*과제 제출하기/);
  await pg.click('.lms-taskcard .lms-btn'); await pg.waitForSelector('.lms-taskform'); assert.equal(await fs('.lms-tp__go'), '15px/700'); assert.match(pg.url(), new RegExp('#/assignments/' + TASK));

  // 6) 느릴 때 메뉴를 연달아 눌러도 늦게 온 앞 화면이 덮어쓰지 않음 (B1-03·B6-03)
  await pg.route('**/api/student/assignments', async (r) => { await new Promise((ok) => setTimeout(ok, 1200)); r.continue(); });
  await pg.click('.lms-gnb__link[href="#/assignments"]'); await pg.waitForTimeout(150);
  await pg.click('.lms-gnb__link[href="#/qna"]'); await pg.waitForTimeout(1800);
  assert.match(await pg.locator('.lms-h1').innerText(), /내 Q&A/);
  await pg.unroute('**/api/student/assignments');

  // 7) 빈 과제는 막고, 되묻기 → 제출. 낸 뒤 스크롤이 맨 위로 가지 않고 '제출했습니다' (B1-07)
  await pg.setViewportSize({ width: 1280, height: 300 });
  await pg.goto(B + '/#/assignments/' + TASK); await pg.waitForSelector('.lms-taskform');
  await pg.click('.lms-tp__go'); assert.match(await pg.locator('.lms-win').innerText(), /링크나 파일을 하나 이상/); await shut(pg);
  await pg.fill('[data-f=body]', '소감 F3'); await pg.fill('[data-f=link]', 'example.com/a'); await pg.locator('.lms-tp__go').scrollIntoViewIfNeeded();
  const y0 = await pg.evaluate(() => scrollY);
  await pg.click('.lms-tp__go'); assert.match(await pg.locator('.lms-win').innerText(), /과제를 제출하시겠습니까\?/);
  // 창 안에서만 Tab, Esc 는 취소, 초점은 누른 단추로
  for (let i = 0; i < 3; i++) { await pg.keyboard.press('Tab'); assert.ok(await pg.evaluate(() => !!document.activeElement.closest('.lms-win'))); }
  await pg.keyboard.press('Escape'); assert.equal(await pg.locator('.lms-win').count(), 0); assert.ok(await pg.evaluate(() => document.activeElement.classList.contains('lms-tp__go')));
  await pg.click('.lms-tp__go'); await pg.click('[data-act=wingo]'); await pg.waitForSelector('.lms-win >> text=과제를 제출했습니다'); await pg.waitForSelector('.lms-taskform >> text=제출 완료.');
  assert.ok(y0 > 0 && Math.abs((await pg.evaluate(() => scrollY)) - y0) < 5, '스크롤 자리 유지'); await shut(pg);
  assert.equal(await pg.inputValue('[data-f=link]'), 'https://example.com/a', 'https:// 를 붙여 저장');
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
  await pg.goto(B + '/#/learn/' + C1 + '/' + L(3)); await pg.waitForFunction(() => /3강/.test((document.querySelector('.lms-lesson-title') || {}).textContent || '') && window.__pl === 1);
  await pg.evaluate(() => { window.__fire('play'); window.__fire('seeked', { seconds: 61 }); window.__fire('timeupdate', { seconds: 62, duration: 62 }); window.__fire('ended'); });
  await pg.waitForSelector('.lms-video__skip:not([hidden])');
  // 내 글 고치기·지우기 (B5-17)
  await pg.click('[data-act=panel][data-panel=comment]'); await pg.fill('#lms-in-comment', '첫 줄\n둘째 줄'); await pg.click('[data-kind=comment] [type=submit]'); await pg.waitForSelector('.lms-win >> text=댓글을 등록했습니다');
  await shut(pg); assert.equal(await pg.evaluate(() => document.activeElement.id), 'lms-in-comment', '창을 닫으면 쓰던 칸으로');
  assert.equal(await pg.evaluate(() => getComputedStyle(document.querySelector('[data-box=comment] .lms-post__t')).whiteSpace), 'pre-line');
  await pg.click('[data-box=comment] [data-act=menu]'); await pg.click('[data-act=cedit]'); assert.equal(await pg.inputValue('.lms-edit textarea'), '첫 줄\n둘째 줄', '줄바꿈까지 채워짐');
  await pg.fill('.lms-edit textarea', '고친 글'); await pg.click('.lms-edit [type=submit]'); await pg.waitForFunction(() => /고친 글/.test(document.querySelector('[data-box=comment] .lms-posts').textContent));
  await shut(pg); await pg.click('[data-box=comment] [data-act=menu]'); await pg.click('[data-act=cdel]'); assert.match(await pg.locator('.lms-win').innerText(), /댓글을 삭제하시겠습니까\?/);
  assert.equal(await focusOn(), 'winclose', '지우기는 취소에 먼저 초점'); await pg.click('[data-act=wingo]');
  await pg.waitForFunction(() => /아직 댓글이 없습니다/.test(document.querySelector('[data-box=comment] .lms-posts').textContent)); await shut(pg);
  // 다른 기기에서 재생하면 안내를 보이고 멈춤. 멈추면서 다시 저장해 되풀이되지 않음
  let hit = 0; await pg.route('**/api/student/progress', (r) => { hit++; r.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ error: '다른 기기', elsewhere: true }) }); });
  await pg.evaluate(() => window.__fire('play')); await pg.waitForSelector('[data-over=else]:not([hidden])');
  await pg.evaluate(() => window.__fire('pause')); await pg.waitForTimeout(400); assert.equal(hit, 1); await pg.unroute('**/api/student/progress');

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
    await pg.goto(B + '/#/courses'); await pg.reload(); await pg.waitForSelector('.lms-card'); await pg.waitForFunction((c) => document.getElementById('sf-lms-app').style.getPropertyValue('--o') === c, color);
    return pg.evaluate(() => { const s = getComputedStyle(document.getElementById('sf-lms-app')); return [s.getPropertyValue('--ot').trim(), s.getPropertyValue('--on').trim()]; });
  };
  assert.deepEqual(await ot('#ff6f0f'), ['#c94400', '#fff']);
  const y = await ot('#ffd400'); assert.equal(y[1], '#212124'); assert.notEqual(y[0], '#ffd400');
  // 다음에 열 때는 서버 답이 오기 전에 저장해 둔 색부터. 답이 오면 옛 테마는 남지 않음
  let free; const hold = new Promise((ok) => { free = ok; }); await pg.unroute('**/api/student/config'); await pg.route('**/api/student/config', async (r) => { await hold; r.fulfill(J({ theme: {}, teach: false })); });
  await pg.reload(); await pg.waitForSelector('.lms-gnb'); const o = () => pg.evaluate(() => document.getElementById('sf-lms-app').style.getPropertyValue('--o')); assert.equal(await o(), '#ffd400', '저장해 둔 색을 먼저'); free(); await pg.waitForFunction(() => !document.getElementById('sf-lms-app').style.getPropertyValue('--o'));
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
  await pg.goto(B + '/guest#/courses/' + C2); await pg.waitForSelector('.lms-empty'); assert.match(await pg.locator('.lms-empty').innerText(), /로그인이 필요합니다/);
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
  for (const [h, w] of [['#/courses', '.lms-card'], ['#/courses/' + C1 + '/' + L(2), '.lms-lesson-title'], ['#/learn/' + C1 + '/' + L(2), '.lms-lesson-title']]) { // 휴대폰에서는 수강 중인 강좌를 열면 레슨 화면(런런과 같음)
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
  assert.ok((await pg.locator('.lms-find__q input').boundingBox()).width > 600, '검색 칸이 보임');
  await ctx.close();
}
{ // 11-7) 아임웹이 0.85배로 줄이는 폭(820): 줄어든 뒤에도 누르는 곳 44px (B6-19) · 수료증 창은 낮은 화면에서 스크롤로 닫기에 닿음 (B1-09)
  const { ctx, pg } = await fresh(820, 1000);
  for (const [h, w] of [['#/my', '.lms-finish'], ['#/courses', '.lms-card'], ['#/courses/' + C2, '.lms-lock'], ['#/learn/' + C1 + '/' + L(2), '.lms-pager'], ['#/assignments', '.lms-taskcard'], ['#/assignments/' + TASK, '.lms-taskform'], ['#/certificates', '.lms-h1']]) { // 내 학습 카드 제목은 카드 전체가 누르는 자리라 빼요
    await pg.goto(B + '/' + h); await pg.waitForSelector(w); await pg.addStyleTag({ content: 'body{zoom:.85}' });
    assert.deepEqual(await pg.evaluate(() => [].map.call(document.querySelectorAll('#sf-lms-app a, #sf-lms-app button, #sf-lms-app select, #sf-lms-app input:not([type=file]), #sf-lms-app summary'), (e) => { const q = e.getBoundingClientRect(); return q.height && q.height < 43.5 && !e.closest('.lms-mycard h2') ? e.className + e.tagName + ' ' + q.height : ''; }).filter(Boolean)), [], h);
  }
  await pg.route('**/api/student/certificates', (r) => r.fulfill(J([{ title: '가나다 '.repeat(20), doneDay: '2026-12-26', name: '김시험', no: 'X', cert: { logo: 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="200" height="64"/>' } }])));
  await pg.setViewportSize({ width: 740, height: 300 }); await pg.goto('about:blank'); await pg.goto(B + '/#/certificates'); await pg.waitForSelector('[data-act=cert]'); await pg.click('[data-act=cert]');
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
  await pg.goto(B + '/#/my'); await pg.waitForSelector('.lms-wait'); assert.match(await pg.locator('.lms-wait').innerText(), /승인 대기 중인 강좌 1개[\s\S]*승인 대기/);
  await pg.route(LIST, async (r) => { const x = await r.fetch(), o = await x.json(); o.courses[1] = { ...o.courses[1], full: true }; r.fulfill(J(o)); });
  await pg.goto(B + '/#/courses'); await pg.waitForSelector('.lms-card'); assert.match(await pg.locator('.lms-card').nth(1).innerText(), /정원 마감/);
  // 승인 대기·승인 거절은 재생 자리에 까닭을 적음 (B5-05·B5-10)
  // 그림은 개강 전·기간 끝에만(D23)
  for (const [more, re, pic] of [[{ pending: true, full: true }, /정원이 차서 대기 중[\s\S]*승인 대기 중/, 0], [{ closed: 'rejected', apply: true }, /승인되지 않았어요[\s\S]*수강 신청하기/, 0], [{ startsAt: '2027-02-03T00:00:00Z' }, /부터 수강할 수 있습니다/, 1], [{ expired: true, productNo: 82 }, /수강 기간이 끝났습니다/, 1]]) {
    const one = async (r) => { const x = await r.fetch(), o = await x.json(), l = { id: C1, courseId: C1, locked: true, ...more }; r.fulfill(/lessons/.test(r.request().url()) ? { ...J(l), status: 403 } : J({ ...o, enrolled: false, finish: null, ...more })); };
    await pg.route('**/api/student/courses/' + C1, one); await pg.route('**/api/student/lessons/' + L(1), one);
    await pg.goto('about:blank'); await pg.goto(B + '/#/courses/' + C1 + '/' + L(1)); await pg.waitForSelector('.lms-lock'); assert.match(await pg.locator('.lms-lock').innerText(), re); assert.equal(await pg.locator('.lms-lock svg').count(), pic, '잠김 상자 그림 ' + re);
  }
  await pg.route('**/api/student/config', (r) => r.fulfill(J({ theme: {}, teach: true })));
  await pg.route('**/api/student/teach', (r) => r.fulfill(J([{ id: C1, title: '맡은 강좌', students: [], submissions: [{ key: TASK + '/m1', name: '김', assignment: '과제', status: 'passed', score: null, total: 0, pass: 0, body: '글', link: '', files: [], answers: null, qs: [], feedback: '좋아요', late: false, at: '2026-12-25T16:40:00.000Z' }] }])));
  await pg.goto(B + '/#/teach'); await pg.reload(); await pg.waitForSelector('.lms-gnb__teach[aria-current=page]');
  const g = await pg.locator('.lms-gnb__teach').boundingBox(); assert.ok(g.x >= 0 && g.x + g.width <= 390, '지금 메뉴가 화면 안');
  await pg.click('.lms-acc summary'); await pg.click('[data-act=grade]'); assert.equal(await pg.inputValue('.lms-grade textarea'), '좋아요'); await pg.keyboard.press('Escape'); assert.equal(await pg.locator('.lms-win').count(), 0);
  assert.deepEqual(errs, []);
  await ctx.close();
}
{ // 12-0) 이어보기 덮개·순차 잠금·마감 과제 (런런 12/27 실측)
  const api = async (m, p, body, tok) => { const r = await fetch(B + '/api' + p, { method: m, headers: { 'content-type': 'application/json', authorization: 'Bearer ' + tok }, body: body && JSON.stringify(body) }); assert.ok(r.ok, m + p); return r.json(); };
  const admin = (m, p, body) => api(m, '/admin' + p, body, 'dev-admin'), me = (await api('POST', '/auth/session', { memberCode: 'm20261205testmember001' }, '-')).token;
  await api('POST', '/student/progress', { lessonId: L(2), position: 16, watched: 16, duration: 62, device: 'x', claim: true }, me);
  await admin('PATCH', '/courses/' + C1, { thumb: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==' }); // 표지가 있어야 덮개가 나와요
  const day = (n) => new Date(Date.now() + n * 864e5).toISOString(), mk = async (title, late) => { const id = (await admin('POST', '/courses/' + C1 + '/assignments', { title })).id; await admin('PATCH', '/assignments/' + id, { kind: 'link', due_at: day(-1), body: '늦은 과제', opts: { late, max: 100, lesson_id: L(1) }, published: true }); return id; };
  const shutId = await mk('마감 시험', 'block'), lateId = await mk('지각 시험', 'mark');
  const { ctx, pg } = await fresh(1440, 900);
  await pg.goto(B + '/#/courses/' + C1); await pg.waitForSelector('.lms-video__from:not([hidden])'); assert.match(await pg.innerText('.lms-video__from'), /^2강\. 내 사업/, '덮개는 처음부터 보이고 번호를 겹쳐 쓰지 않음');
  await pg.click('[data-act=fromfirst]'); await pg.waitForFunction(() => { const e = document.querySelector('.lms-video__from'), c = document.querySelector('.lms-cover'); return (!e || e.hidden) && c && !c.disabled; }); assert.match(await pg.innerText('.lms-lesson[aria-current]'), /1강/);
  await pg.goto(B + '/#/assignments/' + shutId); await pg.waitForSelector('.lms-taskform'); assert.match(await pg.innerText('.lms-taskform'), /마감일이 지나 제출할 수 없습니다[\s\S]*제출한 내용이 없습니다/); assert.equal(await pg.locator('.lms-tp__go').count(), 0);
  await pg.goto(B + '/#/assignments/' + lateId); await pg.waitForSelector('.lms-tp__go'); assert.match(await pg.innerText('.lms-taskform'), /지금 제출하면 지각 제출로 표시됩니다/);
  await pg.goto(B + '/#/assignments'); await pg.waitForSelector('.lms-taskcard'); await pg.click('.lms-pick__b'); await pg.click('[data-v=need]'); assert.match(await pg.locator('.lms-taskcard', { hasText: '마감 시험' }).innerText(), /마감됨/, '제출필요에 마감된 과제도 보임');
  // 카드에 마우스 0.5초 → 소리 없는 미리보기. 벗어나면 사라짐. 수강 안 하는 강좌에는 없음
  await pg.goto(B + '/#/courses'); await pg.waitForSelector('.lms-card'); await pg.route('https://player.vimeo.com/**', (r) => r.fulfill({ contentType: 'text/html', body: '' })); await pg.locator('.lms-card').nth(0).hover(); await pg.waitForTimeout(250); assert.equal(await pg.locator('.lms-thumb iframe').count(), 0); await pg.waitForSelector('.lms-thumb iframe', { state: 'attached' }); assert.match(await pg.getAttribute('.lms-thumb iframe', 'src'), /muted=1&background=1/); await pg.locator('.lms-card').nth(1).hover(); await pg.waitForTimeout(700); assert.equal(await pg.locator('.lms-thumb iframe').count(), 0);
  await admin('PATCH', '/courses/' + C1, { opts: { mode: 'seq' } }); await pg.goto(B + '/#/learn/' + C1 + '/' + L(3)); await pg.waitForSelector('.lms-lock'); assert.match(await pg.innerText('.lms-lock'), /순차 수강 강좌입니다\. 이전 강의를 먼저 완료해주세요\./); assert.equal(await pg.locator('.lms-lock svg, .lms-lock .lms-btn, .lms-lesson__no svg').count(), 0, '자물쇠·버튼 없음'); await pg.goto(B + '/#/courses/' + C1 + '/' + L(3)); await pg.waitForSelector('.is-detail .lms-lock'); await lockSize(pg, 1425, 183.7, 444.1); await lockSize(pg, 375, 33, 195.6);
  await admin('PATCH', '/courses/' + C1, { opts: { mode: 'free' } }); for (const id of [shutId, lateId]) await admin('PATCH', '/assignments/' + id, { published: false }); await ctx.close();
}
{ // 11-9) 재생 오류·레슨 읽기 실패·받은 수료증·구매 버튼 깜빡임 (채점 E23·E30·M28·J3)
  const { ctx, pg, errs } = await fresh();
  await pg.goto(B + '/#/learn/' + C1 + '/' + L(2)); await pg.waitForFunction(() => window.__pl === 1);
  await pg.evaluate(() => window.__fire('error', { method: 'play' })); assert.equal(await pg.locator('.lms-video__msg').count(), 0, '자동 재생이 막힌 것은 오류가 아님');
  await pg.evaluate(() => window.__fire('error', { name: 'NotFoundError' })); assert.match(await pg.innerText('.lms-video__msg'), /영상을 재생할 수 없습니다[\s\S]*다시 시도/);
  await pg.click('.lms-video__msg [data-act=reload]'); await pg.waitForFunction(() => window.__pl === 1 && !document.querySelector('.lms-video__msg'));
  await pg.route('**/api/student/courses/' + C1, (r) => r.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"잠시 뒤 다시"}' })); await pg.reload(); await pg.waitForSelector('.lms-empty'); assert.match(await pg.innerText('.lms-empty'), /레슨을 불러오지 못했습니다[\s\S]*다시 시도/);
  await pg.unroute('**/api/student/courses/' + C1);
  await pg.route('**/api/student/certificates', (r) => r.fulfill(J([{ courseId: C1, title: '시험', doneDay: '2026-12-26', name: '김', no: 'X', cert: {} }]))); // 진도가 모자라도 이미 받은 수료증 버튼은 남음
  await pg.goto(B + '/#/courses/' + C1); assert.match(await pg.innerText('.lms-certbtn'), /수료증 다운로드/);
  // 채점된 과제: 이름은 머리글에만, 서술형은 맞고 틀림 표시 없음 (H25·H26)
  await pg.route('**/api/student/assignments/' + TASK, async (r) => { const x = await r.fetch(), o = { ...(await x.json()), kind: 'text', total: 20, pass: 10, editable: false, questions: [{ type: 'choice', q: '고르기', options: ['가', '나'], points: 10 }, { type: 'essay', q: '느낀 점', points: 10 }], submission: { at: '2026-12-26T00:00:00Z', status: 'returned', score: 3, answers: ['1', '글'], results: [{ correct: false }, { correct: false }], files: [], links: [] } }; r.fulfill(J(o)); });
  await pg.goto(B + '/#/assignments/' + TASK); await pg.waitForSelector('.lms-tq'); assert.equal(await pg.locator('.lms-tp__t').count(), 0); assert.ok(await pg.locator('.lms-tq').nth(0).locator('.is-wrong, .is-bad, svg').count() > 0); assert.equal(await pg.locator('.lms-tq').nth(1).locator('.is-wrong, .is-right, .is-bad, svg').count(), 0);
  let go; const hold = new Promise((ok) => { go = ok; }); await pg.route('**/api/student/product/103', async (r) => { await hold; r.fulfill(J({ button: false, text: '' })); });
  await pg.goto(B + '/shop_view/?idx=103'); await pg.waitForSelector('html.lms-buy-wait', { state: 'attached' }); assert.equal(await pg.locator('._btn_buy').isVisible(), false, '답이 오기 전에는 감춤'); go(); await pg.waitForSelector('._btn_buy', { state: 'visible', timeout: 1500 });
  await pg.unroute('**/api/student/product/103'); await pg.route('**/api/student/product/103', () => {}); await pg.reload(); await pg.waitForSelector('._btn_buy', { state: 'visible', timeout: 6000 }); // 답이 안 와도 2.5초 뒤에는 살 수 있음
  assert.deepEqual(errs, []);
  await ctx.close();
}
const adm = async (m, p, body) => { const r = await fetch(B + '/api/admin/' + p, { method: m, headers: { 'content-type': 'application/json', authorization: 'Bearer dev-admin' }, body: body && JSON.stringify(body) }); const d = await r.json(); assert.equal(r.status, 200, p + ' ' + JSON.stringify(d)); return d; };
{ // 13) 공지: 없으면 안 그리고, 고정 먼저 3개까지 → 전체 N개 → 제목을 누르면 본문(글은 그대로, 태그는 안 먹음). 레슨을 바꿔도 그대로
  const { ctx, pg, errs } = await fresh();
  const asked = []; pg.on('request', (r) => { if (/\/notices$/.test(r.url())) asked.push(r.url()); });
  await pg.goto(B + '/#/courses/' + C1); await pg.waitForSelector('.lms-lessons'); await pg.waitForTimeout(300);
  assert.equal(await pg.locator('.lms-notices').isVisible(), false, '공지가 없으면 자리도 없음');
  for (const n of [1, 2, 3, 4]) await adm('POST', 'notices', { course_id: C1, cohort: '', title: n === 2 ? '아주 긴 공지 제목이 좁은 화면에서도 옆으로 넘치지 않고 말줄임으로 보이는지 보는 시험 제목이에요' : '공지 ' + n, body: '첫 줄 <b>굵게</b>\n둘째 줄', pinned: n === 1 });
  await pg.reload(); await pg.waitForSelector('.lms-notices__t');
  const T = '.lms-notices__t';
  assert.equal(await pg.locator(T).count(), 3); assert.match(await pg.locator(T).first().innerText(), /공지\s*공지 1\s*\d{4}\.\d\d\.\d\d/); assert.equal(await pg.locator('.lms-notices__pin').count(), 1);
  assert.ok(await pg.evaluate(() => document.querySelector('.lms-notices').getBoundingClientRect().bottom <= document.querySelector('.lms-video').getBoundingClientRect().top), '영상보다 위');
  assert.equal(await pg.innerText('.lms-notices__m'), '전체 4개'); await pg.click('.lms-notices__m'); assert.equal(await pg.locator(T).count(), 4); assert.equal(await pg.innerText('.lms-notices__m'), '접기');
  await pg.locator(T).first().focus(); await pg.keyboard.press('Enter');
  assert.match(await pg.innerText('.lms-notices__b'), / · 강좌 전체\s+첫 줄 <b>굵게<\/b>\n둘째 줄/); assert.equal(await pg.evaluate(() => document.activeElement.getAttribute('aria-expanded')), 'true', '초점은 누른 제목에');
  await pg.locator('.lms-lesson:not(.is-current)').first().click(); await pg.waitForTimeout(200); assert.equal(await pg.locator('.lms-notices__b').count(), 1, '레슨을 바꿔도 펼친 채로'); assert.equal(asked.length, 2, '레슨을 바꿀 때 다시 부르지 않음');
  await pg.locator(T).first().click(); assert.equal(await pg.locator('.lms-notices__b').count(), 0);
  await pg.goto(B + '/#/courses/' + C2); await pg.waitForSelector('.lms-locked'); assert.equal(asked.length, 2, '수강 전 강좌는 부르지 않음'); assert.equal(await pg.locator('.lms-notices').isVisible(), false);
  assert.deepEqual(errs, []);
  await ctx.close();
}
{ // 14) 웨비나 신청 카드(로그인 없는 화면): 준비 중 → 신청 → 마감. 8개 폭 넘침 0
  const w = await adm('POST', 'webinars', { title: '시니어 시장 무료 웨비나', instructor: '김강사', starts_at: '2099-01-25T19:30' }), W = 'webinars/' + w.id;
  const { ctx, pg, errs } = await fresh();
  const PAGE = '<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>label{width:100%;margin-bottom:30px}button{border:9px solid red}</style></head><body><h1>웨비나 안내</h1><div class="learnrun-webinar" data-webinar="' + w.id + '" data-join-url="/join"></div><script>window.SF_LMS={api:"/api"}</script><script src="/web/sf-lms.js"></script></body></html>';
  await ctx.route(B + '/webinar', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: PAGE }));
  const C = pg.locator('.learnrun-webinar'), says = (t) => C.locator('text=' + t).waitFor(), posts = []; pg.on('request', (r) => { if (r.url().endsWith('/apply')) posts.push({ b: JSON.parse(r.postData()), a: r.headers().authorization }); });
  await pg.goto(B + '/webinar'); await says('신청 준비 중입니다. 잠시 뒤 다시 확인해 주세요.'); assert.match(await C.locator('.card').innerText(), /시니어 시장 무료 웨비나\s+1월 25일\(일\) 19:30 · 강사 김강사 · 온라인 라이브/); assert.equal(await C.locator('form').count(), 0);
  const items = (v) => (['age14', 'privacy', 'marketing', 'ad']).map((k, i) => ({ key: k, label: ['만 14세 이상입니다', '개인정보 수집·이용', '마케팅 활용', '광고성 정보 수신'][i], summary: k === 'privacy' ? '이름·휴대전화 번호' : '', detail: '시험 전문 ' + v + '\n둘째 줄 <i>' }));
  await adm('PATCH', 'webinars/consent', { items: items(1) });
  await pg.reload(); const name = C.locator('[name=name]'), phone = C.locator('[name=phone]'), go = C.locator('[type=submit]'), err = C.locator('.err'), box = (k) => C.locator('#w-' + k);
  await go.waitFor(); assert.equal(await C.locator('input:checked').count(), 0, '동의는 미리 체크해 두지 않음');
  assert.deepEqual(await C.locator('.txt label').allInnerTexts(), ['[필수] 만 14세 이상입니다', '[필수] 개인정보 수집·이용', '[선택] 마케팅 활용', '[선택] 광고성 정보 수신']);
  await go.click(); assert.equal(await err.innerText(), '이름을 두 글자 이상 입력해 주세요.'); await name.fill('홍시험');
  await go.click(); assert.equal(await err.innerText(), '휴대전화 번호를 확인해 주세요.'); await phone.pressSequentially('01000000001'); assert.equal(await phone.inputValue(), '010-0000-0001');
  await go.click(); assert.equal(await err.innerText(), '필수 항목 「만 14세 이상입니다」에 동의해 주세요.'); await C.locator('label[for=w-age14]').click(); await go.click(); assert.match(await err.innerText(), /「개인정보 수집·이용」/); assert.equal(posts.length, 0);
  const more = C.locator('.more').nth(1); await more.click(); assert.equal(await more.innerText(), '접기'); assert.match(await C.locator('#w-privacy-d').innerText(), /시험 전문 1\n둘째 줄 <i>/); await more.click(); assert.equal(await C.locator('#w-privacy-d').isVisible(), false);
  await pg.screenshot({ path: path.join(out, 'n3-card-form.png') });
  await box('privacy').check(); await adm('PATCH', 'webinars/consent', { items: items(2) }); // 적는 사이 동의문이 바뀌면 다시 그리고, 적은 이름·번호는 남김
  await go.click(); await says('동의 내용이 바뀌었습니다. 다시 확인해 주세요.'); assert.deepEqual([await name.inputValue(), await phone.inputValue(), await C.locator('input:checked').count()], ['홍시험', '010-0000-0001', 0]);
  await box('age14').check(); await box('privacy').check(); await phone.press('Enter'); await says('무료강의 신청이 완료되었습니다');
  assert.match(await C.locator('.card').innerText(), /강의 일시 1월 25일\(일\) 19:30[\s\S]*1분이면 됩니다 · 회원 되기/); assert.doesNotMatch(await C.locator('.card').innerText(), /알림톡|문자|카카오|채팅방/); assert.equal(await C.locator('a.btn').getAttribute('href'), B + '/join');
  assert.deepEqual([posts.length, posts[1].a, posts[1].b.agree], [2, undefined, { age14: true, privacy: true, marketing: false, ad: false }]);
  await pg.screenshot({ path: path.join(out, 'n3-card-done.png') });
  const l = (await adm('GET', W + '/applicants')).list; assert.deepEqual(l.map((x) => [x.name, x.phone, x.agree.marketing]), [['홍시험', '01000000001', false]]);
  await pg.reload(); await go.waitFor(); await pg.route('**/apply', (r) => r.abort()); await name.fill('홍시험'); await phone.fill('01000000001'); await box('age14').check(); await box('privacy').check(); await go.click(); await says('신청하지 못했습니다. 잠시 뒤 다시 시도해 주세요.'); assert.equal(await go.isEnabled(), true); await pg.unroute('**/apply');
  await C.locator('.more').nth(1).click(); // 전문을 펼친 채로 폭마다 넘침 확인
  for (const v of [360, 390, 768, 820, 1024, 1280, 1440, 1920]) {
    await pg.setViewportSize({ width: v, height: 900 });
    assert.ok(await pg.evaluate(() => { const e = document.querySelector('.learnrun-webinar'), c = e.shadowRoot.querySelector('.card'); return document.documentElement.scrollWidth <= document.documentElement.clientWidth && c.scrollWidth <= c.clientWidth && getComputedStyle(c.querySelector('.more')).borderTopWidth === '0px'; }), v + ' 카드 넘침·사이트 꾸밈 섞임');
    if (v === 390 || v === 1440) await pg.screenshot({ path: path.join(out, 'n3-card-' + v + '.png') });
  }
  await adm('PATCH', W, { open: false }); await pg.reload(); await says('신청이 마감되었습니다.'); assert.equal(await C.locator('form').count(), 0);
  await pg.evaluate(() => { const e = document.createElement('div'); e.className = 'learnrun-webinar'; e.setAttribute('data-webinar', '99999999-9999-4999-8999-999999999999'); document.body.appendChild(e); }); await pg.locator('.learnrun-webinar >> text=종료되었거나 없는 웨비나입니다.').waitFor(); // 늦게 생긴 자리·없는 웨비나
  assert.deepEqual(errs, []);
  await ctx.close();
}
{ // 15) 2회 채점에서 모자란 것: 글자색 #17171c·빈 글 15px·답글 고치기 칸·시트 높이·첨부 줄·그룹 전용 안내·과제 버튼 글자·수료증 모서리 (런런 실측)
  const DARK = 'rgb(23, 23, 28)', me = (await (await fetch(B + '/api/auth/session', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ memberCode: 'm20261205testmember001' }) })).json()).token;
  const mine = async (m, p, body) => { const r = await fetch(B + '/api/student/' + p, { method: m, headers: { 'content-type': 'application/json', authorization: 'Bearer ' + me }, body: body && JSON.stringify(body) }), d = await r.json(); assert.equal(r.status, 200, p + ' ' + JSON.stringify(d)); return d; };
  const mk = async (x) => { const id = (await adm('POST', 'courses/' + C1 + '/assignments', { title: x.title })).id; await adm('PATCH', 'assignments/' + id, { published: true, ...x }); return id; };
  const pick1 = await mk({ title: '객관식만', opts: { questions: [{ type: 'choice', q: '고르기', options: ['가', '나'], answer: 0, points: 10 }], photos: 0, pass: 10 } }), photo = await mk({ title: '사진 과제', kind: 'photo' }), link = await mk({ title: '링크 과제', kind: 'link', body: '과제 설명' }), survey = await mk({ title: '설문', kind: 'survey', opts: { questions: [{ type: 'choice', q: '좋았나요', options: ['네', '아니요'] }] } });
  await mine('POST', 'assignments/' + link, { links: ['https://example.com/a'], body: '남긴 말' }); await mine('POST', 'assignments/' + survey, { answers: ['0'] }); await adm('PATCH', 'submissions/' + link + '/m20261205testmember001', { status: 'passed' });
  await adm('PATCH', 'config', { rules: { lockTasks: true } }); // 런런과 같은 설정: 객관식만 있는 과제는 채점 전까지 고치고, 사진 과제는 낸 뒤 닫혀요
  await mine('POST', 'assignments/' + pick1, { answers: ['1'] }); await mine('POST', 'assignments/' + photo, { files: [{ file: 'tasks/' + photo + '/m20261205testmember001/a.jpg', name: 'a.jpg', size: 1000 }] });
  const course = (await adm('GET', 'courses')).find((c) => c.id === C1), les = 'lessons/' + L(1) + '/comments';
  await adm('PATCH', 'courses/' + C1, { materials: [{ title: '첨부', file: 'materials/' + C1 + '/a.pdf', size: 1000, lesson_id: L(1) }] });
  await mine('POST', les, { kind: 'comment', body: '원래 댓글' }); const top = (await mine('GET', les)).find((c) => c.body === '원래 댓글'); await mine('POST', les, { kind: 'comment', body: '내 답글', parent: top.id });
  for (const w of [1440, 390]) {
    const pc = w === 1440, { ctx, pg, errs } = await fresh(w, 844), snap = (n) => pg.screenshot({ path: path.join(out, 'w2-' + w + '-' + n + '.png'), fullPage: true });
    const css = (s, p) => pg.locator(s).first().evaluate((e, k) => getComputedStyle(e)[k], p), box = (s) => pg.locator(s).first().evaluate((e) => { const q = e.getBoundingClientRect(); return { x: q.x, y: q.y, w: q.width, h: q.height, b: q.bottom }; }), near = (a, z, t) => assert.ok(Math.abs(a - z) <= 1, w + ' ' + t + ' ' + a + ' ≠ ' + z);
    await pg.goto(B + '/#/' + (pc ? 'courses/' : 'learn/') + C1 + '/' + L(1)); await pg.waitForSelector('.lms-files a'); await pg.waitForTimeout(300);
    assert.equal(await css('.lms-intro.is-lesson .lms-h3 button', 'color'), DARK); await pg.locator('[data-panel=comment]:visible').click(); await pg.locator('.lms-reply').waitFor();
    if (pc) assert.match(await pg.innerText('.lms-files'), /PDFㅣ1KB/);
    else {
      assert.match(await pg.innerText('.lms-files a'), /첨부\s*1KB/); assert.doesNotMatch(await pg.innerText('.lms-files a'), /PDF/); assert.equal(await css('.lms-files b', 'color'), 'rgb(27, 29, 31)');
      near(await pg.evaluate(() => document.querySelector('.lms-video').nextElementSibling.getBoundingClientRect().y - document.querySelector('.lms-video').getBoundingClientRect().bottom), 20, '재생 칸 아래');
      await snap('learn'); await pg.click('.lms-sheet-open'); await pg.waitForTimeout(400); const n = await pg.locator('.lms-lesson').count(), s = await box('.lms-side'), x = await box('.lms-sheet-close'); near(s.h, 190 + (n - 2) * 56, '시트 높이'); assert.ok(x.w >= 44 && x.h >= 44 && x.y >= s.y, '닫기 44'); await pg.screenshot({ path: path.join(out, 'w2-390-sheet.png') }); await pg.click('.lms-sheet-close');
    }
    await pg.locator('.lms-reply [data-act=menu]').click(); assert.equal(await css('.lms-menu:not([hidden]) [data-act=cedit]', 'color'), DARK); assert.equal(await css('.lms-menu .is-bad', 'color'), 'rgb(189, 44, 15)'); await pg.locator('.lms-reply [data-act=cedit]').click();
    const ed = await box('.lms-reply .lms-composer__in'); near(ed.h, 144, '답글 고치기 높이'); if (pc) near((await box('.lms-post')).w - ed.w, 726 - 636, '댓글 덩이와 답글 고치기 칸의 폭 차이'); await snap('reply-edit');
    await pg.goto(B + '/#/' + (pc ? 'courses/' : 'learn/') + C1 + '/' + L(3)); await pg.locator('.lms-lesson-title', { hasText: '3강' }).waitFor({ state: 'attached' }); await pg.waitForTimeout(300);
    for (const k of ['comment', 'qa']) { if (pc || k === 'qa') await pg.locator('[data-panel=' + k + ']:visible').click(); assert.equal(await css('[data-box=' + k + '] .lms-none', 'fontSize'), '15px'); assert.equal(await css('[data-box=' + k + '] .lms-none', 'color'), 'rgb(85, 93, 109)'); }
    const task = async (id, n) => { await pg.goto(B + '/#/assignments/' + id); await pg.waitForFunction((t) => (document.querySelector('.lms-taskform') || { getAttribute() {} }).getAttribute('data-id') === t, id); await snap('task-' + n); };
    await task(pick1, 'pick'); assert.equal(await pg.innerText('.lms-tp__go'), '답안 수정하기'); assert.equal(await css('.lms-tp__t', 'color'), DARK);
    await task(photo, 'photo'); assert.match(await pg.innerText('.lms-tp__box'), /제출 완료\. 채점 결과를 기다려주세요\./); assert.equal(await pg.locator('.lms-tp__go').count(), 0); assert.equal(await css('.lms-tf h2', 'color'), DARK);
    assert.match(await pg.innerText('.lms-tf h2'), /^제출한 사진\s*1장$/); near((await box('.lms-tf__n')).h, 24, '장수 알약'); assert.deepEqual([await css('.lms-tf__n', 'fontSize'), await css('.lms-tf__n', 'fontWeight'), await css('.lms-tf__n', 'backgroundColor')], ['14px', '500', 'rgb(242, 243, 246)']); const shot = await box('.lms-fs .lms-pic'); near(shot.w, pc ? 136 : 141, '낸 사진 폭'); near(shot.h, shot.w, '낸 사진 네모'); assert.equal(await css('.lms-fs', 'gap'), '12px'); // 3회 채점 H21. 한 칸 최소 120 으로 채움: 스크롤바(15px)가 있는 창에서 잰 런런 133.5 = 스크롤바 없는 시험 창 136·141
    await task(link, 'link'); assert.deepEqual([await css('.lms-tp__r', 'color'), await css('.lms-tf h2', 'color'), await css('.lms-tf__b', 'color'), await css('.lms-frow b', 'color')], [DARK, DARK, DARK, DARK]);
    await task(survey, 'survey'); assert.equal(await css('.lms-tp__r', 'color'), DARK);
    // 수료증: 화면은 SVG, 받는 파일은 캔버스. 둘 다 모서리가 비고(파임) 선은 24 안쪽에서 시작해요
    await pg.route('**/api/student/certificates', (r) => r.fulfill(J([{ courseId: C1, title: '시험 강좌', doneDay: '2026-12-26', name: '김시험', no: 'X', cert: {} }]))); await pg.goto(B + '/#/certificates'); await pg.waitForSelector('.lms-cert'); assert.equal(await css('.lms-cert .lms-card__title', 'color'), DARK); await snap('certs');
    await pg.click('[data-act=cert]'); await pg.screenshot({ path: path.join(out, 'w2-' + w + '-cert.png') }); const [dl] = await Promise.all([pg.waitForEvent('download'), pg.click('[data-act=certpng]')]), png = fsm.readFileSync(await dl.path()); fsm.writeFileSync(path.join(out, 'w2-' + w + '-cert-file.png'), png);
    const dots = await pg.evaluate(async (s) => { const i = new Image(); i.src = 'data:image/png;base64,' + s; await i.decode(); const c = document.createElement('canvas'), x = c.getContext('2d'); c.width = i.width; c.height = i.height; x.drawImage(i, 0, 0); return [[43, 43], [77, 77], [200, 43], [1190 - 43, 1684 - 43], [1190 - 77, 1684 - 77]].map((p) => x.getImageData(p[0], p[1], 1, 1).data[2] < 200); }, png.toString('base64'));
    assert.deepEqual(dots, [false, true, true, false, true], '모서리는 비고 파인 선이 그려짐');
    assert.deepEqual(errs, []); await ctx.close();
  }
  // 그룹 전용 강좌: 그룹 밖 회원에게는 재생 칸에 까닭
  await adm('PATCH', 'courses/' + C2, { groups: ['VIP'], groupsForce: true });
  for (const w of [1440, 390]) { const { ctx, pg } = await fresh(w, 844); await pg.goto(B + '/#/courses/' + C2 + '/' + L(4)); await pg.waitForSelector('.lms-lock'); await pg.waitForTimeout(400); await lockSize(pg, w - 15, ...(w === 390 ? [85, 266.8] : [197.7, 444.1])); await pg.setViewportSize({ width: w, height: 844 }); assert.match(await pg.innerText('.lms-video'), /지정된 회원만 볼 수 있는 강좌입니다\s+이 강좌는 사이트 운영자가 지정한 회원 그룹에게만 공개되어 있어요\.\n수강을 원하시면 사이트 운영자에게 문의해 주세요\.\s*$/); assert.equal(await pg.locator('.lms-lock a, .lms-lock button').count(), 0); assert.equal(await pg.locator('.lms-lock svg').count(), 1); await pg.screenshot({ path: path.join(out, 'w2-' + w + '-group.png'), fullPage: true }); await ctx.close(); }
  await adm('PATCH', 'courses/' + C2, { groups: [] }); await adm('PATCH', 'courses/' + C1, { materials: course.materials || [] }); await adm('PATCH', 'config', { rules: { lockTasks: false } }); for (const id of [pick1, photo, link, survey]) await adm('PATCH', 'assignments/' + id, { published: false });
}
{ // 16) 3회 채점: 사진 과제 확인 창 글(H20) · 강사가 새 창으로 여는 관리 화면(A42)
  const id = (await adm('POST', 'courses/' + C1 + '/assignments', { title: '사진 확인 창' })).id, png = { name: 'a.png', mimeType: 'image/png', buffer: Buffer.from('89504e470d0a1a0a', 'hex') }; await adm('PATCH', 'assignments/' + id, { kind: 'photo', published: true, opts: { photos: 5 } });
  await adm('PATCH', 'config', { rules: { teacherAdmin: true }, staff: [{ code: 'm20261205testmember001', role: 'instructor', name: '시험 강사', courses: [C1], cohorts: [] }] });
  for (const w of [1440, 390]) {
    const { ctx, pg, errs } = await fresh(w, 844); await pg.goto(B + '/#/assignments/' + id); await pg.waitForSelector('.lms-shotadd'); await pg.locator('.lms-taskform input[type=file]').setInputFiles([png, png]); await pg.waitForFunction(() => document.querySelectorAll('.lms-shot').length === 2 && !document.querySelector('.lms-fs .is-busy'));
    const q = await pg.locator('.lms-shot').first().boundingBox(); assert.ok(Math.abs(q.width - (w === 1440 ? 136 : 141)) <= 1 && Math.abs(q.height - q.width) <= 1, w + ' 올리는 사진 네모'); await pg.screenshot({ path: path.join(out, 'w3-' + w + '-photo-edit.png'), fullPage: true });
    await pg.click('.lms-tp__go'); assert.match(await pg.innerText('.lms-win'), /답안을 제출하시겠습니까\?\s+제출 후에는 답안을 수정할 수 없습니다\./); await pg.keyboard.press('Escape');
    const go = pg.locator('.lms-gnb__teach'); assert.deepEqual(await go.locator('span').evaluate((e) => { const c = getComputedStyle(e); return [e.offsetHeight, c.paddingLeft, c.borderTopWidth, c.backgroundColor, c.color]; }), [32, '12px', '0px', 'rgb(255, 111, 15)', 'rgb(255, 255, 255)'], w + ' 강사 화면 단추(A42-3)');
    assert.deepEqual([await go.getAttribute('target'), await go.getAttribute('rel')], ['_blank', 'noopener noreferrer']); assert.match(await go.getAttribute('href'), /^\/admin\/\?api=%2Fapi#t=m20261205testmember001\.\d+\.[\w-]+$/);
    const [win] = await Promise.all([ctx.waitForEvent('page'), go.click()]); await win.waitForSelector('#logout', { state: 'attached' }); await win.waitForFunction(() => /(시험 강사|김시험)님/.test(document.querySelector('#whon').textContent)); assert.ok(!/#t=/.test(win.url()), '주소에서 토큰을 지움');
    assert.match(pg.url(), new RegExp('#/assignments/' + id), '강의실 창은 그대로'); await win.waitForSelector('.dsite, .phead, #main h2'); await win.screenshot({ path: path.join(out, 'w3-' + w + '-desk.png') });
    assert.deepEqual(errs, []); await ctx.close();
  }
  await adm('PATCH', 'config', { rules: { teacherAdmin: false } }); // 끄면 지금처럼 같은 창의 #/teach
  { const { ctx, pg } = await fresh(); await pg.goto(B + '/#/my'); await pg.waitForSelector('.lms-gnb__teach'); assert.deepEqual([await pg.getAttribute('.lms-gnb__teach', 'href'), await pg.getAttribute('.lms-gnb__teach', 'target')], ['#/teach', null]); await pg.click('.lms-gnb__teach'); await pg.waitForSelector('.lms-gnb__teach[aria-current=page]'); await ctx.close(); }
  await adm('PATCH', 'config', { staff: [] }); await adm('PATCH', 'assignments/' + id, { published: false });
}
{ // 17) 영상 보기: 답 없는 재생기·비공개 영상 안내, 크게 보기, 끝난 뒤 다음 강의, 다시 연결되면 저장 (점검 watch-2~8)
  const { ctx, pg, errs } = await fresh(390, 844), learn = async (n) => { await pg.goto('about:blank'); await pg.goto(B + '/#/learn/' + C1 + '/' + L(n)); await pg.waitForFunction(() => window.__pl === 1); }, full = () => pg.evaluate(() => window.__full.join());
  await learn(2); const big = pg.locator('.lms-big'); await big.waitFor(); const q = await big.boundingBox(); assert.ok(q.height >= 44 && q.width >= 44, '크게 보기 44');
  await big.click(); assert.equal(await full(), 'in');
  await pg.evaluate(() => { window.__fire('play'); window.__fire('ended'); }); const next = pg.locator('.lms-video__next'); await next.waitFor(); assert.equal(await full(), 'in,out', '끝나면 전체 화면을 닫고 안내'); await next.focus(); await pg.screenshot({ path: path.join(out, 'v-390-end.png') });
  await next.click(); await pg.locator('.lms-lesson-title', { hasText: '3강' }).waitFor(); await pg.waitForFunction(() => window.__pl === 1); await big.waitFor(); assert.equal(await big.count(), 1);
  await pg.evaluate(() => { window.__fire('play'); window.__fire('ended'); }); await pg.waitForSelector('[data-over=end]:not([hidden])'); assert.equal(await next.count(), 0, '마지막 강의에는 다음 강의가 없음');
  // 전체 화면이 안 되는 기기: 누르면 단추가 사라짐
  await pg.evaluate(() => { window.__nofull = 1; }); await big.click(); await big.waitFor({ state: 'hidden' });
  // 다른 기기에서 재생: 전체 화면을 닫아야 안내가 보임
  await learn(2); await pg.route('**/api/student/progress', (r) => r.fulfill({ status: 409, contentType: 'application/json', body: '{"error":"x","elsewhere":true}' })); await pg.evaluate(() => window.__fire('play')); await pg.waitForSelector('[data-over=else]:not([hidden])'); assert.equal(await full(), 'out'); await pg.unroute('**/api/student/progress');
  // 끊긴 채 끝까지 봤다가 다시 연결되면 저장
  await learn(2); await pg.evaluate(() => { window.__fire('play'); window.__fire('timeupdate', { seconds: 30, duration: 62 }); }); await pg.waitForTimeout(200); await ctx.setOffline(true); await pg.evaluate(() => { window.__fire('timeupdate', { seconds: 31, duration: 62 }); window.__fire('ended'); }); await pg.waitForTimeout(200);
  const [rq] = await Promise.all([pg.waitForRequest((r) => r.url().endsWith('/api/student/progress')), ctx.setOffline(false)]); assert.equal(JSON.parse(rq.postData()).position, 31); assert.notEqual(JSON.parse(rq.postData()).claim, true);
  // 비공개로 바뀐 영상(길이 0)과 답이 없는 재생기(20초)
  await pg.addInitScript(() => { window.__dur = 0; }); await pg.goto('about:blank'); await pg.goto(B + '/#/learn/' + C1 + '/' + L(2)); await pg.waitForSelector('.lms-video__msg [data-act=reload]'); await pg.evaluate(() => window.__fire('error', { name: 'PrivacyError' })); assert.match(await pg.innerText('.lms-video__msg'), /영상을 재생할 수 없습니다\s+영상을 준비하고 있어요/, '뒤따르는 오류가 까닭을 지우지 않음'); assert.equal(await big.count(), 0);
  await pg.clock.install(); await pg.route('https://player.vimeo.com/**', () => {}); await pg.goto('about:blank'); await pg.goto(B + '/#/learn/' + C1 + '/' + L(2)); await pg.waitForSelector('.lms-video__msg'); assert.match(await pg.innerText('.lms-video__msg'), /영상을 불러오는 중입니다/);
  await pg.clock.runFor(21000); await pg.waitForSelector('.lms-video__msg [data-act=reload]'); assert.match(await pg.innerText('.lms-video__msg'), /인터넷 연결을 확인하고/); await pg.screenshot({ path: path.join(out, 'v-390-wait.png') });
  assert.deepEqual(errs, []); await ctx.close();
  // 넓은 화면에는 크게 보기가 없고, 휴대폰을 가로로 돌려도 영상이 화면 높이를 넘지 않음
  for (const [w, h, on] of [[767, 900, true], [768, 900, false], [1440, 900, false], [844, 390, false], [932, 430, false]]) { const x = await fresh(w, h); await x.pg.goto(B + '/#/learn/' + C1 + '/' + L(2)); await x.pg.locator('.lms-big').waitFor({ state: 'attached' }); assert.equal(await x.pg.isVisible('.lms-big'), on, w + ' 크게 보기'); const v = await x.pg.locator('.lms-video').boundingBox(); assert.ok(v.height <= h && Math.abs(v.width / v.height - 16 / 9) < 0.02, w + ' 영상 ' + JSON.stringify(v)); await x.ctx.close(); }
}
{ // 17-1) 12/27 2차 점검: 멈춘 재생기 파일 다시 받기 · 끝난 순간의 서버 오류 · 늦게 뜨는 재생기 · 가로로 돌리기 (watch2-1~4)
  const url = B + '/#/learn/' + C1 + '/' + L(2), up = (pg) => pg.waitForFunction(() => window.__pl === 1);
  { const { ctx, pg, errs } = await fresh(390, 844), js = []; await pg.clock.install(); await pg.route('https://player.vimeo.com/**', (r) => { js.push(r.request().url()); if (js.length > 1) return r.fallback(); }); // 첫 요청은 답이 없음
    await pg.goto(url); await pg.waitForSelector('.lms-video__msg'); await pg.clock.runFor(21000); await pg.click('.lms-video__msg [data-act=reload]'); await up(pg); assert.equal(js[0], 'https://player.vimeo.com/api/player.js'); assert.match(js[1], /player\.js\?r=\d+$/, '다시 시도는 새 주소로'); await pg.waitForSelector('.lms-video__msg', { state: 'detached' }); assert.deepEqual(errs, []); await ctx.close(); }
  { const { ctx, pg, errs } = await fresh(390, 844), P = '**/api/student/progress'; let bad = true, n = 0; await pg.route(P, (r) => { n++; return bad ? r.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"x"}' }) : r.fulfill(J({ ok: true, done: true })); });
    await pg.goto(url); await up(pg); await pg.evaluate(() => { window.__fire('play'); window.__fire('timeupdate', { seconds: 61, duration: 62 }); window.__fire('ended'); }); await pg.waitForTimeout(500); assert.equal(await pg.locator('.lms-doneflag').count(), 0); bad = false; await pg.waitForSelector('.lms-doneflag', { timeout: 9000 }); await pg.waitForSelector('.lms-win >> text=이 레슨을 완료했습니다'); await shut(pg); await pg.screenshot({ path: path.join(out, 'v-390-late-done.png') }); const n1 = n; await pg.waitForTimeout(5600); assert.equal(n, n1, '저장된 뒤에는 더 보내지 않음'); assert.deepEqual(errs, []); await ctx.close(); }
  for (const w of [360, 390, 768, 820, 1024, 1280, 1440, 1920]) { const { ctx, pg, errs } = await fresh(w, w < 800 ? 844 : 900); await pg.addInitScript(() => { window.__ready = new Promise((ok) => { window.__go = ok; }); }); await pg.goto(url); await up(pg); assert.match(await pg.innerText('.lms-video__msg'), /영상을 불러오는 중입니다/); await pg.screenshot({ path: path.join(out, 'v-' + w + '-slow.png') });
    if (w === 390) { await pg.evaluate(() => window.__fire('error', { name: 'NotFoundError' })); await pg.waitForSelector('.lms-video__msg [data-act=reload]'); await pg.evaluate(() => window.__go()); await pg.waitForTimeout(100); assert.equal(await pg.locator('.lms-video__msg [data-act=reload]').count(), 1, '준비 전 오류의 까닭은 남음'); } else { await pg.evaluate(() => window.__go()); await pg.waitForSelector('.lms-video__msg', { state: 'detached' }); } assert.deepEqual(errs, []); await ctx.close(); }
  { const { ctx, pg, errs } = await fresh(390, 844, { isMobile: true, hasTouch: true }), turn = async (w, h) => { await pg.setViewportSize({ width: w, height: h }); await pg.waitForTimeout(700); const v = await pg.locator('.lms-video').boundingBox(); return [v.y, v.y + v.height]; }; await pg.goto(url); await up(pg); await pg.addStyleTag({ content: '#sf-lms-app{padding-top:200px!important}' }); await pg.evaluate(() => scrollTo(0, 0));
    const [t0, b0] = await turn(844, 390); assert.ok(t0 >= 0 && b0 <= 390, '재생 전이라도 보고 있던 영상은 전체가 보임 ' + t0 + '~' + b0); await turn(390, 844); await pg.addStyleTag({ content: '#sf-lms-app{padding-bottom:2000px!important}' }); await pg.evaluate(() => scrollTo(0, 900)); await pg.waitForTimeout(150); const [t2] = await turn(844, 390); assert.ok(t2 < 0, '멈춰 두고 댓글을 읽던 사람은 영상으로 옮기지 않음 ' + t2); await turn(390, 844); await pg.evaluate(() => { scrollTo(0, 0); window.__fire('play'); }); const [t, b1] = await turn(844, 390); assert.ok(t >= 0 && b1 <= 390, '가로로 돌리면 영상 전체가 보임 ' + t + '~' + b1); await pg.screenshot({ path: path.join(out, 'v-844-turn.png') }); assert.deepEqual(errs, []); await ctx.close(); }
  // 3차: 첫 요청이 뒤늦게 끊겨도 보던 영상은 그대로 · 20초를 넘겨 온 재생기가 안내에 가려지지 않음 · 크게 보기는 가로로 · 인터넷이 끊긴 동안 한 줄 안내
  { const { ctx, pg, errs } = await fresh(390, 844), held = []; await pg.clock.install(); await pg.route('https://player.vimeo.com/**', (r) => (held.length ? r.fallback() : void held.push(r))); await pg.goto(url); await pg.waitForSelector('.lms-video__msg'); await pg.clock.runFor(21000); await pg.click('.lms-video__msg [data-act=reload]'); await up(pg); await held[0].abort(); await pg.waitForTimeout(200); assert.equal(await pg.locator('.lms-video__frame').count(), 1); assert.equal(await pg.locator('.lms-video__msg').count(), 0, '늦게 끊긴 첫 요청'); assert.deepEqual(errs, []); await ctx.close(); }
  { const { ctx, pg, errs } = await fresh(390, 844), held = []; await pg.clock.install(); await pg.route('https://player.vimeo.com/**', (r) => void held.push(r)); await pg.goto(url); await pg.waitForSelector('.lms-video__msg'); await pg.clock.runFor(23000); await pg.waitForSelector('.lms-video__msg [data-act=reload]'); await held[0].fulfill({ status: 200, contentType: 'text/javascript', body: FAKE }); await up(pg); await pg.waitForSelector('.lms-video__msg', { state: 'detached' }); assert.deepEqual(errs, []); await ctx.close(); }
  { const { ctx, pg, errs } = await fresh(390, 844); await pg.addInitScript(() => { window.__lock = []; screen.orientation.lock = (o) => { window.__lock.push(o); return Promise.reject(new Error('못 함')); }; }); await pg.goto(url); await up(pg); await pg.click('.lms-big'); await pg.waitForFunction(() => window.__lock.join() === 'landscape'); assert.equal(await pg.isVisible('.lms-big'), true, '가로로 못 돌려도 단추는 남음'); assert.deepEqual(errs, []); await ctx.close(); }
  for (const w of [360, 390, 768, 820, 1024, 1280, 1440, 1920]) { const { ctx, pg, errs } = await fresh(w, w < 800 ? 844 : 900); await pg.goto(url); await up(pg); await pg.waitForTimeout(100); const at = () => pg.evaluate(() => { const v = document.querySelector('.lms-video').getBoundingClientRect(), o = document.querySelector('.lms-off'), r = o && o.getBoundingClientRect(); return [document.querySelector('.lms-pager').getBoundingClientRect().top, !r || (r.top >= v.bottom && r.right <= innerWidth), document.documentElement.scrollWidth <= innerWidth]; }), a = await at(); await ctx.setOffline(true); await pg.locator('.lms-off', { hasText: '인터넷이 끊겼어요. 다시 연결되면 저장돼요.' }).waitFor(); const b1 = await at(); assert.ok(b1[0] > a[0] && b1[1] && b1[2], w + ' 끊김 안내 ' + JSON.stringify([a, b1])); await pg.screenshot({ path: path.join(out, 'v-' + w + '-off.png') }); await ctx.setOffline(false); await pg.waitForSelector('.lms-off', { state: 'detached' }); assert.deepEqual(await at(), a, '다시 연결되면 자리도 그대로'); assert.deepEqual(errs, []); await ctx.close(); }
}
{ // 17-2) 순차 수강: 다음 강의는 이 강의가 완료로 저장된 뒤에 열림
  await adm('PATCH', 'courses/' + C1, { opts: { mode: 'seq' } }); const { ctx, pg } = await fresh(), one = '**/api/student/courses/' + C1; let done = false;
  await pg.route(one, async (r) => { const x = await r.fetch(), o = await x.json(); o.lessons.forEach((l, i) => { l.done = done && i === 0; l.locked = i > (done ? 1 : 0); }); r.fulfill(J(o)); });
  await pg.route('**/api/student/lessons/' + L(1), async (r) => { const x = await r.fetch(); r.fulfill(J({ ...(await x.json()), done: false })); }); await pg.route('**/api/student/progress', (r) => r.fulfill(J({ ok: true, done })));
  await pg.goto(B + '/#/learn/' + C1 + '/' + L(1)); await pg.waitForFunction(() => window.__pl === 1);
  await pg.evaluate(() => { window.__fire('play'); window.__fire('timeupdate', { seconds: 61, duration: 62 }); window.__fire('ended'); }); await pg.waitForSelector('[data-over=end]:not([hidden])'); await pg.waitForTimeout(200); assert.equal(await pg.isVisible('.lms-video__next'), false);
  done = true; await pg.evaluate(() => window.__fire('ended')); await pg.waitForSelector('.lms-video__next:not([hidden])'); await ctx.close(); await adm('PATCH', 'courses/' + C1, { opts: { mode: 'free' } });
}
{ // 18) 결제는 했는데 기수를 못 정한 학생: 다시 결제하라는 단추 대신 안내 (점검 orders-7)
  const HOLD = '결제를 확인했어요. 기수를 배정하고 있어요', { ctx, pg, errs } = await fresh(390, 844); let hold = HOLD;
  await pg.route('**/api/student/courses', async (r) => { const x = await r.fetch(), o = await x.json(); o.find((c) => c.id === C2).paidHold = hold; r.fulfill(J(o)); });
  await pg.route('**/api/student/courses/' + C2, async (r) => { const x = await r.fetch(); r.fulfill(J({ ...(await x.json()), paidHold: hold })); });
  await pg.route('**/api/student/lessons/' + L(4), (r) => r.fulfill({ ...J({ error: '수강 등록이 필요합니다', locked: true, id: C2, productNo: 82, paidHold: hold }), status: 403 }));
  await pg.route('**/api/student/product/82', (r) => r.fulfill(J({ button: false, courseId: C2, paidHold: hold }))); await pg.route('**/api/student/sync', (r) => r.fulfill(J({ ok: true, paidHold: HOLD })));
  await pg.goto(B + '/#/my'); await pg.waitForSelector('.lms-wait'); assert.match(await pg.innerText('.lms-wait'), /등록을 기다리는 강좌\s+결제 확인[\s\S]*결제를 확인했어요\. 기수를 배정하고 있어요/); assert.ok((await pg.locator('.lms-wait b').boundingBox()).width > 150, '강좌 이름이 눌리지 않음'); await pg.screenshot({ path: path.join(out, 'p-390-my.png'), fullPage: true });
  await pg.goto(B + '/#/learn/' + C2 + '/' + L(4)); await pg.waitForSelector('.lms-lock'); assert.match(await pg.innerText('.lms-lock'), /결제를 확인했어요\. 기수를 배정하고 있어요\s+다시 결제하지 않으셔도 돼요/); assert.equal(await pg.locator('.lms-lock a, .lms-lock button, [data-act=sync]').count(), 0); await pg.screenshot({ path: path.join(out, 'p-390-lock.png'), fullPage: true });
  await pg.goto(B + '/shop_view/?idx=82'); await pg.waitForSelector('.lms-go'); assert.equal(await pg.innerText('.lms-go'), HOLD); assert.equal(await pg.locator('._btn_buy:visible').count(), 0); await pg.screenshot({ path: path.join(out, 'p-390-shop.png') });
  // 아직 모를 때 [결제했는데 안 보여요] → 까닭을 창으로
  hold = ''; await pg.goto(B + '/#/learn/' + C2 + '/' + L(4)); await pg.click('[data-act=sync]'); await pg.waitForSelector('.lms-win'); assert.match(await pg.innerText('.lms-win'), /결제 내역을 다시 확인했습니다\s+결제를 확인했어요\. 기수를 배정하고 있어요/); await shut(pg);
  assert.deepEqual(errs, []); await ctx.close();
}
{ // 19) 로그인하지 않은 손님: 무료로 공개한 앞 강의는 그대로 보고, 잠긴 강의는 로그인 안내 → 로그인하면 보려던 강의로
  await adm('PATCH', 'courses/' + C2, { opts: { free_count: 1 } }); await adm('PATCH', 'courses/' + C1, { opts: { free_count: 1 } });
  for (const w of [390, 1440]) {
    const { ctx, pg, errs } = await fresh(w, 844), n = logins(pg), bad = []; pg.on('response', (r) => { if (r.status() >= 400) bad.push(r.url()); });
    await pg.goto(B + '/guest'); await pg.waitForSelector('.lms-card'); assert.match(pg.url(), /#\/courses$/); await pg.screenshot({ path: path.join(out, 'g-' + w + '-list.png'), fullPage: true });
    await pg.goto(B + '/guest#/courses/' + C1); await pg.waitForSelector('.lms-lessons', { state: 'attached' }); await pg.goto(B + '/guest#/courses/' + C1 + '/' + L(1)); await pg.waitForFunction(() => window.__pl === 1 || document.querySelector('.lms-cover')); if (await pg.locator('.lms-cover').count()) await pg.click('.lms-cover'); await pg.waitForFunction(() => window.__pl === 1);
    assert.equal(await pg.locator('.lms-tabcard').count(), 0, '댓글·과제는 로그인한 사람만'); await pg.evaluate(() => { window.__fire('play'); window.__fire('ended'); }); await pg.waitForSelector('[data-over=end]:not([hidden])'); assert.equal(await pg.isVisible('.lms-video__next'), false, '다음 강의가 잠겨 있으면 단추 없음'); await pg.screenshot({ path: path.join(out, 'g-' + w + '-free.png'), fullPage: true });
    for (const [x, h] of [[844, 390], [932, 430], [w, 844]]) { await pg.setViewportSize({ width: x, height: h }); const v = await pg.locator('.lms-video').boundingBox(), s = await pg.locator('.lms-seen').boundingBox(); assert.ok(v.width > 0 && Math.abs(v.x - s.x) < 1 && Math.abs(v.width - s.width) < 1, x + ' 재생 띠와 영상 폭이 같음 ' + JSON.stringify([v, s])); }
    await pg.goto(B + '/guest#/courses/' + C1 + '/' + L(2)); await pg.waitForSelector('.lms-lock'); assert.match(await pg.innerText('.lms-lock'), /로그인이 필요합니다\s+이 강의를 시청하려면 로그인해 주세요\.\s+로그인하기/); assert.match(await pg.getAttribute('.lms-lock a', 'href'), /^\/login\?back_url=/); await pg.screenshot({ path: path.join(out, 'g-' + w + '-lock.png'), fullPage: true });
    assert.ok(await pg.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)); assert.deepEqual([n.v, bad, errs], [0, [], []]);
    await pg.goto(B + '/guest#/my'); await pg.waitForSelector('.lms-empty >> text=로그인이 필요합니다'); await pg.goto(B + '/guest#/courses/' + C1 + '/' + L(2)); await pg.waitForSelector('.lms-lock'); await pg.goto(B + '/'); await pg.waitForFunction((l) => location.hash.indexOf(l) > 0, L(2)); await ctx.close();
  }
  await adm('PATCH', 'courses/' + C1, { opts: { free_count: 0 } }); await adm('PATCH', 'courses/' + C2, { opts: { free_count: 0 } });
}
{ // 12) 8개 폭: 옆으로 넘침 0. 누르는 곳은 휴대폰·태블릿(1023 이하) 44px, PC 는 런런 실측 크기(32~40)를 따르되 24px 이상. 390·1440 은 캡처
  const pages = [['my', '#/my', '.lms-mycard'], ['courses', '#/courses', '.lms-card'], ['course', '#/courses/' + C1, '.lms-learn'], ['learn', '#/learn/' + C1 + '/' + L(2), '.lms-video'], ['qna', '#/qna', '.lms-h1'], ['tasks', '#/assignments', '.lms-taskcard'], ['task', '#/assignments/' + TASK, '.lms-taskform'], ['quiz', '#/quiz/' + C1, '.lms-h1, .lms-empty'], ['certs', '#/certificates', '.lms-h1'], ['locked', '#/learn/' + C2 + '/' + L(4), '.lms-locked']];
  const rows = [];
  for (const w of [360, 390, 768, 820, 1024, 1280, 1440, 1920]) {
    const { ctx, pg } = await fresh(w, w < 768 ? 800 : 900);
    let over = 0, small = [];
    for (const [name, hash, wait] of pages) {
      await pg.goto(B + '/' + hash); await pg.waitForSelector(wait); if (name === 'course' || (name === 'learn' && w < 1024)) { await pg.waitForSelector('.lms-notices__t'); if (!(await pg.isVisible('.lms-notices__b'))) await pg.locator('.lms-notices__t').first().click(); assert.ok(await pg.isVisible('.lms-notices__b'), w + ' 공지'); } await pg.waitForTimeout(250);
      const r = await pg.evaluate((min) => {
        const bad = [];
        document.querySelectorAll('#sf-lms-app a, #sf-lms-app button, #sf-lms-app select, #sf-lms-app summary').forEach((e) => { const q = e.getBoundingClientRect(); if (q.width && q.height && (q.height < min || q.width < min) && !e.closest('.lms-card,.lms-lessons,.lms-mycard h2')) bad.push((e.className || e.tagName) + ' ' + Math.round(q.width) + 'x' + Math.round(q.height)); });
        return { over: document.documentElement.scrollWidth - document.documentElement.clientWidth, bad };
      }, w < 1024 ? 43.5 : 24);
      if (r.over > 0) over++;
      small = small.concat(r.bad.map((x) => name + ': ' + x));
      if (w === 390 || w === 1440) await pg.screenshot({ path: path.join(out, 'f3-' + w + '-' + name + '.png'), fullPage: true });
    }
    rows.push({ w, over, small: small.length }); if (small.length) console.log(w, small.join(' | '));
    await ctx.close();
  }
  console.table(rows);
  assert.ok(rows.every((r) => r.over === 0), '옆으로 넘침 없음');
  assert.ok(rows.every((r) => r.small === 0), '누르는 곳 크기');
}
await b.close();
console.log('수강생 화면 수정 점검 통과');
