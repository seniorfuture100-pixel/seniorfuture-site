// 화면 점검: 시험 서버(dev-server.mjs)를 켠 뒤  node lms/dev/test-ui.mjs <캡처 폴더>
// 플레이라이트 위치는 NODE_PATH 또는 저장소 node_modules.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW_PATH || 'playwright');
const out = process.argv[2] || '.';
const B = process.env.LMS_URL || 'http://localhost:4610';
const C1 = '11111111-1111-4111-8111-111111111111', C2 = '22222222-2222-4222-8222-222222222222';
const L = (n) => 'aaaaaaaa-aaaa-4aaa-8aaa-00000000000' + n;

const b = await chromium.launch({ channel: 'chrome' });
for (const [w, h, tag, mobile] of [[1280, 900, 'pc', false], [390, 844, 'm', true]]) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, isMobile: mobile, hasTouch: mobile });
  const pg = await ctx.newPage();
  const errs = []; pg.on('pageerror', (e) => errs.push(e.message));
  const shot = (n) => pg.screenshot({ path: path.join(out, 'lms-' + tag + '-' + n + '.png'), fullPage: true });
  const open = async (hash, wait) => { await pg.goto(B + '/' + hash); await pg.waitForSelector(wait); };

  await open('', '.lms-mycard');                                   // 첫 화면 = 내 학습
  assert.equal(await pg.locator('#learnrun-app').isVisible(), false); // 런런 칸은 숨김
  assert.match(await pg.locator('.lms-gnb').innerText(), /강좌목록\s*내 학습\s*내 Q&A\s*내 과제\s*내 수료증/);
  assert.match(await pg.locator('.lms-mycard .lms-btn').textContent(), /이어보기/); // 휴대폰에서만 보이는 버튼(PC 는 카드 전체를 눌러요 — 런런과 같음)
  assert.equal(await pg.locator('.lms-mycard .lms-btn').isVisible(), mobile);
  await shot('1-my');

  await open('#/courses', '.lms-card');
  assert.equal(await pg.locator('.lms-card').count(), 2);          // 비공개 강좌는 안 보임
  await shot('2-courses');

  await open('#/courses/' + C1, '.lms-learn');
  if (mobile) await pg.waitForFunction(() => location.hash.indexOf('#/learn/') === 0); // 휴대폰은 수강 중인 강좌를 열면 바로 레슨 화면
  await shot('3-course');

  await open('#/learn/' + C1 + '/' + L(2), '.lms-video');
  await pg.waitForTimeout(2500);
  assert.equal(await pg.locator('.lms-lesson.is-current').count(), 1);
  if (mobile) { await pg.locator('.lms-sheet-open').click(); await pg.waitForTimeout(400); assert.ok(await pg.locator('.lms-side').isVisible()); await shot('4b-sheet'); await pg.locator('.lms-sheet-close').click(); }
  await pg.locator('[data-panel=comment]:visible').click();                  // PC 는 탭, 휴대폰은 접는 칸
  await pg.locator('#lms-in-comment').fill('잘 봤어요 ' + tag);
  await pg.locator('[data-box=comment] button[type=submit]').click();
  await pg.waitForSelector('.lms-win >> text=댓글을 등록했습니다'); await pg.click('.lms-win [data-act=winclose]');
  await pg.waitForSelector('[data-box=comment] .lms-post');
  await shot('4-learn');

  await open('#/learn/' + C2 + '/' + L(4), '.lms-locked');         // 신청 안 한 강좌 = 잠김
  assert.match(await pg.locator('.lms-locked a.lms-btn--main').getAttribute('href'), /idx=82/);
  await shot('5-locked');

  await open('#/certificates', '.lms-empty, .lms-cert');
  await open('#/qna', '.lms-nobox, .lms-myqa');
  // 과제 제출
  await open('#/assignments', '.lms-taskcard'); await pg.locator('.lms-taskcard .lms-btn').first().click(); await pg.waitForSelector('.lms-taskform');
  await pg.locator('.lms-taskform textarea').fill('소감 ' + tag);
  await pg.locator('.lms-taskform input[type=file]').setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: Buffer.from('89504e470d0a1a0a', 'hex') }); // 파일도 같이 올려요
  await pg.waitForSelector('.lms-frow >> text=photo.png'); await pg.locator('.lms-tp__go').click(); await pg.click('[data-act=wingo]');
  await pg.waitForSelector('.lms-win >> text=/과제를 (제출|수정)했습니다/'); await pg.click('.lms-win [data-act=winclose]');
  assert.match(await pg.locator('.lms-taskform').innerText(), /photo\.png\s*낸 파일/);
  await shot('7-task');
  // 수료 시험: 남은 강의를 본 것으로 만든 뒤 시험 → 통과 → 수료증
  const tok = (await (await fetch(B + '/api/auth/session', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ memberCode: 'm20261205testmember001' }) })).json()).token;
  for (const n of [2, 3]) await fetch(B + '/api/student/progress', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + tok }, body: JSON.stringify({ lessonId: L(n), position: 62, watched: 62 }) });
  await open('#/quiz/' + C1, '.lms-quiz');
  await pg.locator('.lms-quiz button').click();
  assert.match(await pg.locator('.lms-quiz__msg').innerText(), /1번 문제/);
  await shot('8-quiz');
  await pg.locator('input[name=q0][value="0"]').check(); await pg.locator('input[name=q1][value="0"]').check();
  await pg.locator('.lms-quiz button').click();
  await pg.waitForSelector('.lms-empty__t');
  // 과제는 채점에서 합격해야 수료(그 전에는 '채점을 기다리고 있어요')
  const grade = (status) => fetch(B + '/api/admin/submissions/bbbbbbbb-bbbb-4bbb-8bbb-000000000001/m20261205testmember001', { method: 'PATCH', headers: { 'content-type': 'application/json', authorization: 'Bearer dev-admin' }, body: JSON.stringify({ status }) });
  await open('#/courses/' + C1, '.lms-finish >> visible=true'); if (tag === 'pc') assert.match(await pg.locator('.lms-finish >> visible=true').first().innerText(), /과제 채점을 기다리고 있어요/);
  await grade('passed'); await open('#/certificates', '.lms-cert'); await grade('returned'); // 다음 폭에서 다시 내요
  // 가로 넘침 없음
  assert.ok(await pg.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), tag + ' 가로 넘침');
  assert.deepEqual(errs, []);

  // 로그인 안 한 손님
  await pg.goto(B + '/guest'); await pg.waitForSelector('.lms-empty');
  assert.match(await pg.locator('.lms-empty').innerText(), /로그인이 필요합니다/);
  await shot('6-guest');
  await ctx.close();
}

// 관리자 화면: 만든 것이 수강생 화면까지 이어지는지(칸·문구·넘침의 자세한 점검은 test-admin1226.mjs)
const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } });
const pg = await ctx.newPage();
const errs = []; pg.on('pageerror', (e) => errs.push(e.message));
const snap = (n) => pg.screenshot({ path: path.join(out, 'lms-admin-' + n + '.png'), fullPage: true });
const view = async (h, wait) => { await pg.evaluate((x) => { document.querySelector('main').firstElementChild.dataset.old = 1; location.hash = x; }, h); await pg.waitForSelector('main [data-old]', { state: 'detached' }); await pg.waitForSelector(wait, { state: 'attached' }); }; // 새로 그려진 뒤에 찾아요
const said = (re) => pg.locator('.msg', { hasText: re }).last().waitFor();
const yes = async (re) => { const d = pg.locator('dialog.sure'); await d.waitFor(); assert.match(await d.innerText(), re); await d.locator('[data-ok]').click(); await d.waitFor({ state: 'detached' }); }; // 확인은 화면 안 창
const patched = (act) => Promise.all([pg.waitForResponse((r) => r.request().method() === 'PATCH' && r.ok()), act()]);
await pg.goto(B + '/admin/?api=/api');
await pg.fill('#pw', 'dev-admin'); await pg.click('#login button');
await pg.waitForSelector('.dsite');                                // 첫 화면 = 대시보드
await snap('0-dash');
// 12/6 런런과 같게: 왼쪽 메뉴 묶음(대시보드는 '홈')
assert.deepEqual((await pg.locator('#nav h2').allTextContents()).filter((t) => t !== '홈'), ['콘텐츠 관리', '회원', '소통', '설정']);
assert.equal(await pg.locator('#nav [data-tab]').count(), 17);
// 노출 섹션 저장 → 손님 목록에 묶음 제목
await view('expose', '#xsave'); await pg.click('#sadd'); await pg.fill('#ask0', '추천 강좌'); await pg.click('dialog [data-ok]'); await pg.locator('.sect [data-in="' + C1 + '"]').click(); await patched(() => pg.click('#xsave')); await snap('1-expose');
const sp = await ctx.newPage(); await sp.goto(B + '/#/courses'); await sp.waitForSelector('.lms-sec');
assert.match(await sp.locator('.lms-sec .lms-h2').first().innerText(), /추천 강좌/);
await sp.screenshot({ path: path.join(out, 'lms-pc-9-sections.png'), fullPage: true }); await sp.close();
await pg.click('[data-sdel]'); await yes(/섹션을 삭제/); await patched(() => pg.click('#xsave')); await pg.waitForTimeout(200);
// 영상 라이브러리: 파일 고르기 → 가짜 Vimeo 로 tus 전송 → 목록 → 강의 추가 창에서 골라 저장하면 길이도 채워져요
await view('videos', '#vf'); await pg.setInputFiles('#vf', { name: '3강 시니어 창업 사례.mp4', mimeType: 'video/mp4', buffer: Buffer.alloc(200000, 1) });
const vc = pg.locator('.vcd', { hasText: '3강 시니어 창업 사례' }); await vc.locator('.chip', { hasText: '사용 안 함' }).waitFor(); // 재생 가능해지면 사용 여부 배지
await snap('6-videos');
await view('course/' + C1, '#lcard .les'); const n0 = await pg.locator('.les').count();
assert.equal(await pg.locator('[data-pub]').count(), 3); assert.equal(await pg.getAttribute('[data-pub=on]', 'aria-checked'), 'true'); assert.match(await pg.innerText('#x1'), /공개 중/);
await pg.click('#addl'); await pg.fill('#l_t', '화면 안 레슨 추가 시험'); await pg.click('#vt_s'); await pg.locator('.vrow', { hasText: '3강 시니어 창업 사례' }).click(); await pg.click('dialog [data-ok]');
await pg.waitForFunction((k) => document.querySelectorAll('.les').length === k, n0 + 1); assert.match(await pg.locator('.les').last().innerText(), /화면 안 레슨 추가 시험[\s\S]*1:0\d분/);
// 순서: 끌어서 바꾸고 [순서 저장] → 되돌려 놓기
const names = () => pg.locator('.les .ln b').allInnerTexts(), pure = async () => (await names()).map((x) => x.replace(/^\d+강\. /, '')), was = await pure();
const move = async (from, to) => { const g = pg.locator('.les [data-grip]').nth(from); await g.scrollIntoViewIfNeeded(); const a = await g.boundingBox(), z = await pg.locator('.les').nth(to).boundingBox(); await pg.mouse.move(a.x + a.width / 2, a.y + a.height / 2); await pg.mouse.down(); await pg.mouse.move(a.x + 10, z.y + 5, { steps: 12 }); await pg.mouse.up(); };
await move(1, 0); assert.deepEqual((await pure()).slice(0, 2), [was[1], was[0]]); await pg.click('#osave'); await said(/순서가 저장/); await pg.waitForSelector('#osave', { state: 'hidden' }); assert.deepEqual((await pure()).slice(0, 2), [was[1], was[0]]);
await move(1, 0); await pg.click('#osave'); await pg.waitForSelector('#osave', { state: 'hidden' }); assert.deepEqual(await pure(), was);
// 강의에 자료 붙이기 · 기수 추가
await pg.locator('[data-le]').first().click(); await pg.setInputFiles('#l_f', { name: '1강 자료.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') }); await pg.locator('#l_ms .mline', { hasText: '1강 자료' }).waitFor(); await pg.locator('dialog [data-x]').last().click(); await pg.waitForSelector('dialog', { state: 'detached' });
await pg.click('#co_add'); await pg.fill('#c_n', '1기'); await pg.click('dialog [data-ok]'); await pg.waitForSelector('[data-cp="1기"]'); await snap('2-course');
await view('materials', '[data-pen]'); assert.match(await pg.innerText('main'), /1강 자료/); await snap('7-materials');
// 강사 추가 → 해제
await view('staff', '#sadd'); await pg.click('#sadd'); await pg.fill('#scode', '김시'); await pg.click('#sgo'); await pg.locator('.fres button').first().click(); await pg.click('dialog [data-ok]'); await pg.waitForSelector('[data-off]'); await snap('5-staff');
await pg.locator('[data-off]').first().click(); await yes(/권한을 해제/); await pg.waitForSelector('[data-off]', { state: 'detached' });
await view('students', '[data-mem]'); await snap('3-students'); await view('qa', '#fq'); await view('comments', '#fq'); await view('events', '#imc');
// 과제: 목록 검색 · 올린 파일 보기 · 문제 카드로 만들기(만점 자동 → 임시저장 → 고쳐서 출제)
await view('tasks', '[data-a]'); await pg.fill('#fq', '없는검색어zz'); await pg.keyboard.press('Enter'); await pg.waitForSelector('[data-a]', { state: 'detached' }); await pg.fill('#fq', ''); await pg.keyboard.press('Enter'); await pg.waitForSelector('[data-a]');
await pg.locator('[data-a]', { hasText: '제출' }).filter({ has: pg.locator('.sv') }).first().locator('.acts [data-go]').click(); await pg.locator('[data-s]').first().click();
const [fw] = await Promise.all([ctx.waitForEvent('page'), pg.locator('dialog.grade [data-f]').first().click()]); await fw.waitForURL(/dev-upload\/tasks\//); await fw.close(); await pg.keyboard.press('Escape'); await pg.waitForSelector('dialog', { state: 'detached' }); await snap('4-subs');
await view('tasks', '#newa'); await pg.click('#newa'); await pg.waitForSelector('#qbox [data-add=choice]'); await pg.click('[data-add=choice]'); await pg.click('[data-add=short]');
await pg.fill('#q0', '화면 시험 객관식'); await pg.fill('[data-q="0"] [data-opt="0"]', '가'); await pg.fill('[data-q="0"] [data-opt="1"]', '나'); await pg.check('[data-q="0"] [data-ans="1"]'); await pg.fill('#qp0', '10');
await pg.fill('#q1', '화면 시험 주관식'); await pg.fill('#qa1', '답'); await pg.fill('#qp1', '5'); assert.equal(await pg.inputValue('#t_max'), '15점'); await pg.fill('#t_pass', '10');
await pg.fill('#t_title', '화면에서 만든 과제'); await pg.locator('#t_lesson + .pick').click(); await pg.locator('.pop.list button', { hasText: '시니어 시장' }).first().click(); await pg.click('#t_draft');
const tc = pg.locator('[data-a]', { hasText: '화면에서 만든 과제' }).first(); await tc.waitFor(); assert.match(await tc.innerText(), /출제 중/);
await tc.locator('.acts [data-go]').click(); await pg.waitForSelector('[data-q="1"]'); assert.equal(await pg.isChecked('[data-q="0"] [data-ans="1"]'), true); await pg.click('#t_pub'); await pg.waitForSelector('#tl'); await tc.waitFor(); assert.match(await tc.innerText(), /출제 완료/);
// 그룹 · 카테고리 · 색 · 수료증 틀
await view('groups', '#gnew'); await pg.click('#gnew'); await pg.fill('#ask0', '화면 시험 그룹'); await pg.click('dialog [data-ok]'); await pg.waitForSelector('#gm_q'); await pg.keyboard.press('Escape'); await pg.waitForSelector('dialog', { state: 'detached' }); await pg.locator('main', { hasText: '화면 시험 그룹' }).waitFor(); await snap('8-groups');
await view('courses', '#catadd'); await pg.click('#catadd'); await pg.fill('#ask0', '시험 분류'); await pg.click('dialog [data-ok]'); await pg.waitForSelector('[data-cat="시험 분류"]');
await view('settings', '#thf'); await pg.click('label:has([name=th][value=green])'); await patched(() => pg.click('.phead [form=thf]')); await snap('9-settings');
await view('cert', '#pv'); await pg.click('[data-tp=C]'); assert.match(await pg.locator('#pv').getAttribute('class'), /C/); await patched(() => pg.click('.phead [form=tf]')); await snap('10-cert');
// 수강생 화면에 이어지는지
await pg.goto(B + '/#/learn/' + C1 + '/' + L(1)); await pg.waitForSelector('.lms-files a[data-file]');
await pg.waitForFunction(() => document.getElementById('sf-lms-app').style.getPropertyValue('--o') === '#3fa654'); // 테마 색이 손님 화면에
const [dl] = await Promise.all([pg.waitForEvent('download'), pg.locator('.lms-files a[data-file]', { hasText: '1강 자료' }).click()]); assert.equal(dl.suggestedFilename(), '1강 자료.pdf'); // 올린 자료는 새 창 없이 원래 이름으로 받아요(런런과 같음)
await pg.goto(B + '/#/assignments'); await pg.locator('.lms-taskcard', { hasText: '화면에서 만든 과제' }).waitFor();
await pg.goto(B + '/shop_view/?idx=103'); await pg.waitForSelector('.buy_btns .lms-go');                   // 상품 화면: 수강 중이면 [수강하기]만
assert.equal(await pg.locator('._btn_buy').isVisible(), false);
// 런런처럼 [새 강좌]는 바로 편집 화면: 이름을 적고 저장하면 그때 만들어져요
await pg.goto(B + '/admin/?api=/api'); await pg.waitForSelector('#logout', { state: 'visible' }); await pg.click('[data-tab=courses]'); await pg.click('#new'); await pg.waitForSelector('#cf');
assert.equal(await pg.locator('#tcard').count(), 0); await pg.fill('#title', '새 강좌 화면 시험'); await pg.locator('label:has(#o_cert)').click(); await pg.locator('#cf [data-save]').first().click(); await pg.waitForSelector('#tcard');
assert.equal(await pg.inputValue('#title'), '새 강좌 화면 시험'); assert.equal(await pg.isChecked('#o_cert'), false); assert.equal(await pg.getAttribute('[data-pub=off]', 'aria-checked'), 'true');
assert.deepEqual(errs, []);
await b.close();
console.log('✓ 화면 점검 통과');
