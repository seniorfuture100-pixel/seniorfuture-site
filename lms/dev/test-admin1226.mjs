// 관리 화면 점검(12/26 결함 수정 + 12/27 런런 배치·문구 기준): 새로 켠 시험 서버에서  LMS_URL=http://localhost:4642 node lms/dev/test-admin1226.mjs <캡처 폴더>
// (처음 상태의 자료를 기대해요. 플레이라이트 위치는 PW_PATH)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import { createRequire } from 'node:module';
import path from 'node:path';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW_PATH || 'playwright');
const out = process.argv[2] || '.';
const B = process.env.LMS_URL || 'http://localhost:4610', A = B + '/admin/?api=/api';
const C1 = '11111111-1111-4111-8111-111111111111', C2 = '22222222-2222-4222-8222-222222222222', TASK = 'bbbbbbbb-bbbb-4bbb-8bbb-000000000001';
const L = (n) => 'aaaaaaaa-aaaa-4aaa-8aaa-00000000000' + n;
const adm = async (m, p, body) => { const r = await fetch(B + '/api/admin' + p, { method: m, headers: { 'content-type': 'application/json', authorization: 'Bearer dev-admin' }, body: body && JSON.stringify(body) }); assert.ok(r.ok, m + ' ' + p + ' ' + r.status); return r.json(); };
const login = async (code) => (await (await fetch(B + '/api/auth/session', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ memberCode: code }) })).json()).token;
const stu = async (tok, m, p, body) => { const r = await fetch(B + '/api/student' + p, { method: m, headers: { 'content-type': 'application/json', authorization: 'Bearer ' + tok }, body: body && JSON.stringify(body) }); return r.json(); };

const b = await chromium.launch({ channel: 'chrome' });
const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } }), pg = await ctx.newPage();
const errs = [], dlg = []; let accept = true;
pg.on('pageerror', (e) => errs.push(e.message)); pg.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push(m.text()); });
pg.on('dialog', (d) => { dlg.push(d.message()); return accept ? d.accept() : d.dismiss(); });
const native = (re) => assert.match(dlg.splice(0).join('\n'), re); // 브라우저 창은 서버 주소를 바꿀 때만
const sure = async (re, yes = true) => { const d = pg.locator('dialog.sure'); await d.waitFor(); assert.match(await d.innerText(), re); await d.locator(yes ? '[data-ok]' : '[data-x]').click(); await d.waitFor({ state: 'detached' }); }; // 확인은 화면 안 창
const quietly = async () => { await pg.waitForTimeout(150); assert.equal(await pg.locator('dialog.sure').count(), 0); assert.deepEqual(dlg, []); };
const said = (re) => pg.locator('.msg', { hasText: re }).first().waitFor();
const hush = () => pg.waitForFunction(() => !document.querySelector('.msg'), null, { timeout: 8000 });
const choose = (sel, v) => pg.evaluate(([s, x]) => { const e = document.querySelector(s); e.value = x; if (e.value !== x) throw new Error(s + ' 에 ' + x + ' 없음'); ['input', 'change'].forEach((k) => e.dispatchEvent(new Event(k, { bubbles: true }))); }, [sel, v]); // 고르기 칸은 숨은 select 를 버튼으로 다시 그려요
const pick = async (sel, text) => { await pg.locator(sel + ' + .pick').click(); await pg.locator('.pop.list button', { hasText: text }).first().click(); }; // 손으로 고르는 것과 같게
const tab = async (t, sel) => { await pg.evaluate(() => { document.querySelector('main').firstElementChild.dataset.old = 1; }); await pg.evaluate((k) => document.querySelector(`#nav [data-tab=${k}]`).click(), t); await pg.waitForSelector('main [data-old]', { state: 'detached' }); await pg.waitForSelector(sel, { state: 'attached' }); }; // 화면마다 같은 이름의 칸이 있어 새로 그려진 뒤에 찾아요(휴대폰은 메뉴가 서랍 안)
const hash = async (h, sel) => { await pg.evaluate((x) => { document.querySelector('main').firstElementChild.dataset.old = 1; location.hash = x; }, h); await pg.waitForSelector('main [data-old]', { state: 'detached' }); await pg.waitForSelector(sel, { state: 'attached' }); };
const calls = []; pg.on('request', (r) => { if (r.method() !== 'GET') calls.push(r.method() + ' ' + r.url().replace(/^.*\/api/, '')); });
const saved = async (p, act) => { const [r] = await Promise.all([pg.waitForResponse((x) => x.request().method() === 'PATCH' && x.url().endsWith('/admin' + p)), act()]); assert.equal(r.status(), 200); return r; }; // 앞 화면의 안내가 남아 있을 수 있어 저장은 응답으로 확인해요
const step = (t) => console.log('· ' + t);

// ── 로그인·서버 주소 ──
const got = []; const evil = http.createServer((q, r) => { got.push(q.headers.authorization || '-'); r.writeHead(200, { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'content-type': 'application/json' }); r.end('{}'); }).listen(0);
await new Promise((r) => evil.on('listening', r)); const EVIL = 'http://127.0.0.1:' + evil.address().port;
await pg.goto(A); await pg.waitForSelector('#pw');
assert.equal(await pg.evaluate(() => document.activeElement.id), 'pw');
assert.match(await pg.innerText('#login'), /\/api/);
await pg.fill('#pw', '틀린암호'); await pg.click('#login button'); assert.match(await pg.innerText('#lerr'), /한\/영/);
await pg.fill('#pw', 'wrong'); await pg.click('#login button'); await pg.waitForFunction(() => /맞지 않습니다/.test(document.getElementById('lerr').textContent));
await pg.fill('#pw', 'dev-admin'); await pg.click('#login button'); await pg.waitForSelector('.dsite');
accept = false; await pg.goto(B + '/admin/?api=' + EVIL); await pg.waitForSelector('#pw'); native(/서버 주소를/); accept = true; // 모르는 서버: 묻고, 취소하면 그대로 + 암호는 지움
assert.deepEqual(got, []); assert.equal(await pg.evaluate(() => localStorage.getItem('sf_lms_admin_api')), '/api');
await pg.goto(B + '/admin/?api=//' + EVIL.slice(7)); await pg.waitForSelector('#pw'); assert.deepEqual(got, []); assert.deepEqual(dlg, []); evil.close();
await pg.fill('#pw', 'dev-admin'); await pg.click('#login button'); await pg.waitForSelector('.dsite');
assert.match(await pg.innerText('.dsite'), /미연동/);
await tab('students', '[data-mem]'); await pg.reload(); await pg.waitForSelector('[data-mem]'); // 새로고침해도 보던 메뉴
await pg.goBack().catch(() => {}); await pg.waitForSelector('.dsite, [data-mem]');
await pg.click('#logout'); await pg.waitForSelector('#pw'); await pg.reload(); await pg.waitForSelector('#pw');
await pg.fill('#pw', 'dev-admin'); await pg.click('#login button'); await pg.waitForSelector('#logout', { state: 'visible' });
step('로그인');

// ── 강좌·강의 ──
await pg.route('**/api/admin/**', async (r) => { if (r.request().method() !== 'GET') await new Promise((k) => setTimeout(k, 300)); await r.continue().catch(() => {}); }); // 저장을 늦춰 두 번 누르기를 확인
const save1 = () => pg.locator('#cf [data-save]').first().click();
await tab('courses', '#new'); await pg.click('#new'); await pg.waitForSelector('#cf');
await pg.fill('#title', '   '); await save1(); await said(/강좌 제목을 입력해주세요/);
await pg.click('#cf details.more2 summary'); await pg.fill('#title', '두 번 누르기 강좌');
for (const [k, v, re] of [['#days', '-5', /사이로/], ['#days', '1.5', /사이로/], ['#o_free', '999', /0~50 사이로/], ['#capacity', '0', /사이로/], ['#o_rate', '101', /1~100 사이로/], ['#product_no', '가나', /숫자로/]]) { const was = await pg.inputValue(k); await hush(); await pg.fill(k, v); await save1(); await said(re); assert.equal(await pg.evaluate(() => '#' + document.activeElement.id), k); await pg.fill(k, was); }
await pg.evaluate(() => document.activeElement.blur()); await pg.fill('#capacity', '1'); await hush(); await save1(); await pg.waitForTimeout(100); await pg.evaluate(() => document.querySelector('#cf [data-save]').click()); await pg.waitForSelector('#tcard'); // 두 번 눌러도 하나만
assert.equal((await adm('GET', '/courses')).filter((c) => c.title === '두 번 누르기 강좌').length, 1); assert.equal(await pg.locator('.msg').count(), 1);
await pg.click('#addl'); await pg.waitForSelector('#l_t'); await pg.click('dialog [data-x]'); await pg.waitForSelector('dialog', { state: 'detached' }); assert.equal(await pg.locator('.les').count(), 0); // [취소]
await pg.click('#addl'); assert.equal(await pg.isDisabled('dialog [data-ok]'), true); await pg.fill('#l_t', '한 번만'); assert.equal(await pg.isDisabled('dialog [data-ok]'), true); // 제목·영상이 있어야 [추가]
assert.equal(await pg.getAttribute('#vt_u', 'aria-selected'), 'true'); await pg.click('#vt_s'); await pg.fill('#v_q', '76979871'); await pg.keyboard.press('Enter'); await pg.locator('.vrow').first().click(); const add = pg.locator('dialog [data-ok]'); await add.click(); await add.click({ timeout: 250 }).catch(() => {}); await pg.waitForSelector('.les'); await pg.waitForTimeout(500); assert.equal(await pg.locator('.les').count(), 1);
await pg.fill('#summary', '저장 안 한 설명'); // 다른 칸에 안 저장한 내용
await pg.click('[data-le]'); await pg.waitForSelector('#l_t'); await pg.fill('#l_t', ''); await pg.click('dialog [data-ok]'); await said(/강의 제목을 입력해주세요/); await pg.fill('#l_t', '고친 이름'); await pg.click('dialog [data-ok]'); await said(/강의가 수정되었습니다/); await pg.locator('.les', { hasText: '고친 이름' }).waitFor();
assert.equal(await pg.inputValue('#summary'), '저장 안 한 설명'); // 강의를 고쳐도 위 칸에 적던 글은 그대로
await pg.click('#nav [data-tab=dash]'); await sure(/저장하지 않은 변경사항/, false); assert.equal(await pg.inputValue('#summary'), '저장 안 한 설명');
await pg.click('[data-ld]'); await sure(/강의를 삭제하시겠습니까/); await pg.waitForSelector('.les', { state: 'detached' }); await pg.waitForSelector('[data-undo]', { state: 'attached' }); await pg.evaluate(() => { for (let e = document.querySelector('[data-undo]'); e; e = e.parentElement) if (e.tagName === 'DETAILS') e.open = true; }); await save1(); await said(/저장되었습니다/); await pg.click('[data-undo]'); await pg.waitForSelector('.les');
await pg.focus('[data-pub=off]'); await pg.keyboard.press('ArrowRight'); assert.equal(await pg.getAttribute('[data-pub=on]', 'aria-checked'), 'true'); assert.equal(await pg.evaluate(() => document.activeElement.dataset.pub), 'on');
await pg.click('[data-pub=later]'); await save1(); await said(/예약 공개 날짜를 선택해주세요/); await pg.click('#od'); await pg.click('.cal [data-m="-1"]'); await pg.locator('.cal [data-d]').first().click(); await save1(); await said(/지금보다 뒤여야/);
await pg.click('#nav [data-tab=dash]'); await sure(/저장하지 않은/); await pg.waitForSelector('.dsite');
// 썸네일을 안 바꿨으면 보내지 않아요(그림이 든 긴 값이 저장할 때마다 다시 처리되지 않게)
await adm('PATCH', '/courses/' + C2, { thumb: 'https://example.com/t.jpg' }); await hash('course/' + C2, '#lcard .les'); await pg.fill('#summary', '설명만 고침');
const pr = await saved('/courses/' + C2, save1); assert.equal('thumb' in pr.request().postDataJSON(), false); assert.equal((await adm('GET', '/courses')).find((c) => c.id === C2).thumb, 'https://example.com/t.jpg');
await tab('courses', '[data-open]'); await pg.locator('tr[data-open]').first().locator('td').nth(2).click(); await pg.waitForSelector('#cf'); // 줄 어디를 눌러도 편집
step('강좌·강의');

// ── 수강생: 승인·거절·정원·기간·다시 등록 ──
await adm('PATCH', '/courses/' + C2, { product_no: null, apply_open: true, capacity: 1 });
for (const n of [2, 3]) await stu(await login('m20261205testmember00' + n), 'POST', '/courses/' + C2 + '/apply');
await adm('POST', '/enrollments', { course_id: C2, member_code: 'm20261205testmember004' });
await tab('students', '[data-no]'); assert.match(await pg.innerText('main'), /수강 신청 대기\s*2건/);
await pg.locator('[data-no]').first().click(); await sure(/거절하시겠습니까[\s\S]*다시 신청해야/); await said(/거절했습니다/); await pg.waitForFunction(() => document.querySelectorAll('[data-no]').length === 1);
await pg.click('[data-on]'); await sure(/정원 1명 · 수강 중 1명/, false); await pg.click('[data-on]'); await sure(/정원/); await said(/수강 승인했습니다/); await pg.waitForSelector('[data-on]', { state: 'detached' });
const ME = 'm20261205testmember001', mine = async () => (await adm('GET', '/enrollments')).find((e) => e.course_id === C1 && e.member.code === ME), more = async (t) => { await pg.locator('.mc', { hasText: '시니어 비즈니스 멤버십' }).locator('[data-ed]').first().click(); await pg.locator('.pop button', { hasText: t }).click(); };
await pg.click(`[data-mem="${ME}"]`); await pg.waitForSelector('.mc'); await more('수강 기간 바꾸기'); await pg.fill('#ask0', '2027-03-31'); await pg.locator('dialog [data-ok]').last().click(); await said(/수강 기간이 수정/); assert.match((await mine()).ends_at, /2027-03-31/);
await more('수강 기간 바꾸기'); await pg.fill('#ask0', '2020-01-01'); await pg.locator('dialog [data-ok]').last().click(); await sure(/지난 날짜/); await pg.locator('.mc .chip', { hasText: '만료' }).waitFor(); await more('다시 등록'); await said(/다시 등록되었습니다/);
assert.ok((await mine()).ends_at > new Date().toISOString(), '30일 강좌를 다시 등록하면 무기한이 되지 않아요');
await pg.locator('dialog.mem [data-x]').last().click(); await pg.waitForSelector('dialog', { state: 'detached' });
await pg.fill('#fq', '없는사람'); await pg.keyboard.press('Enter'); await pg.locator('main', { hasText: '조건에 맞는 수강생이 없습니다' }).waitFor();
step('수강생');

// ── 그룹 ──
await tab('groups', '#gnew'); const mk = async (n) => { await pg.click('#gnew'); await pg.fill('#ask0', n); await pg.click('dialog [data-ok]'); };
await mk('F2 그룹'); await pg.waitForSelector('#gm_q'); await pg.keyboard.press('Escape'); await pg.waitForSelector('dialog', { state: 'detached' }); await mk('F2 그룹'); await said(/같은 이름의 그룹/); if (await pg.locator('dialog').count()) await pg.keyboard.press('Escape');
// 강좌 연결은 강좌 편집 › 공개 대상에서 이름으로 골라요 → 그 그룹의 코드로 저장
await hash('course/' + C2, '#gpick'); await pg.waitForFunction(() => document.querySelectorAll('#gpick option').length > 1); await pick('#gpick', 'F2 그룹'); assert.equal(await pg.inputValue('#capacity'), ''); await pg.evaluate(() => { const i = document.getElementById('apply_open'); if (i.checked) i.click(); }); await saved('/courses/' + C2, save1); assert.match((await adm('GET', '/courses')).find((c) => c.id === C2).groups[0], /^lg-/);
await tab('groups', '[data-gd]'); await pg.click('[data-gd]'); await said(/연결된 그룹입니다/); // 쓰는 그룹은 못 지움
await adm('PATCH', '/courses/' + C2, { groups: [] });
step('그룹');

// ── 자료 ──
await adm('PATCH', '/courses/' + C1, { materials: [{ title: '주소 자료', url: 'https://example.com/a' }] });
await tab('materials', '[data-pen]'); assert.equal(await pg.locator('[data-rm]').count(), 0); // 지우기는 강좌 편집에서
await pg.click('[data-pen]'); await pg.keyboard.press('Escape'); await pg.waitForSelector('[data-pen]'); await pg.locator('tr[data-open] .rowb').first().click(); await pg.waitForSelector('dialog.matd'); assert.match(await pg.innerText('dialog.matd'), /다운로드 기록/); await pg.keyboard.press('Escape'); await pg.waitForSelector('dialog', { state: 'detached' });
await hash('course/' + C1, '#x2'); await pg.waitForSelector('[data-md]', { state: 'attached' }); await pg.evaluate(() => { for (let e = document.querySelector('[data-md]'); e; e = e.parentElement) if (e.tagName === 'DETAILS') e.open = true; }); await pg.click('[data-md]'); await sure(/삭제하시겠습니까/, false); assert.equal((await adm('GET', '/courses')).find((c) => c.id === C1).materials.length, 1);
step('자료');

// ── 댓글·질문: 답변·삭제 ──
const me = await login(ME);
for (const kind of ['comment', 'qa']) await stu(me, 'POST', '/lessons/' + L(1) + '/comments', { kind, body: 'F2 ' + kind });
await tab('dash', '.dsite'); assert.match(await pg.locator('.arow', { hasText: '새 댓글' }).innerText(), /1건\s+방금$/); // 질문은 빼고, 있으면 최근 시각도
assert.deepEqual(await pg.evaluate(() => { const n = Date.now(); return [30e3, 5 * 6e4, 3 * 36e5, 50 * 36e5].map((x) => since(new Date(n - x).toISOString())); }), ['방금', '5분 전', '3시간 전', '2일 전']);
await pg.locator('.arow', { hasText: '새 댓글' }).click(); await pg.waitForSelector('.post .wr, .post [data-wr]'); assert.equal(await pg.locator('.post').count(), 1);
const box = pg.locator('.post [data-wr]').first(); assert.equal(await box.locator('.main').isDisabled(), true); await box.locator('textarea').fill('   '); assert.equal(await box.locator('.main').isDisabled(), true); await box.locator('textarea').fill('고마워요'); await box.locator('.main').click(); await pg.locator('.rep', { hasText: '고마워요' }).waitFor(); await said(/답변을 등록했습니다/);
await pg.click('[data-pm]'); await pg.locator('.pop button', { hasText: '숨기기' }).click(); await said(/숨겼습니다/); await pg.locator('.post .chip', { hasText: '숨김' }).waitFor(); await pg.click('[data-del]'); await sure(/댓글을 삭제하시겠습니까/); await pg.waitForSelector('.post', { state: 'detached' });
await tab('dash', '.dsite'); assert.match(await pg.locator('.arow', { hasText: '새 댓글' }).innerText(), /0건$/);
await tab('qa', '.post [data-wr]'); await pg.locator('.post [data-wr] textarea').first().fill('답변이에요'); await pg.keyboard.press('Control+Enter'); await pg.locator('.rep', { hasText: '답변이에요' }).waitFor(); assert.match(await pg.innerText('.post'), /답변완료/);
step('댓글');

// ── 과제: 채점·값 검사·삭제 ──
await adm('PATCH', '/assignments/' + TASK, { kind: 'link', opts: { max: 100, pass: 60, questions: [] } }); await stu(me, 'POST', '/assignments/' + TASK, { body: '제출', links: ['example.com'] }); // 낸 뒤에는 과제 종류를 못 바꿔서 먼저 정해요
const grade = async (n, f) => { await pg.locator('[data-s]').first().click(); await pg.waitForSelector('dialog.grade'); await pg.fill('#g_s', n); if (f) await pg.fill('#g_f', f); };
await hash('subs/' + TASK, '[data-s]'); await grade('9999'); assert.equal(await pg.inputValue('#g_s'), '100'); // 만점을 넘게 치면 만점으로
await pg.fill('#g_s', '55'); await pg.fill('#g_f', '조금만 더'); await pg.click('dialog [data-ok]'); await said(/채점 완료/); await pg.locator('[data-s]', { hasText: 'FAIL' }).waitFor();
await grade('80'); assert.equal(await pg.inputValue('#g_f'), '조금만 더'); await pg.click('dialog [data-ok]'); await pg.locator('[data-s]', { hasText: '80/100점' }).waitFor(); assert.match(await pg.locator('[data-s]').first().innerText(), /PASS/);
await tab('tasks', '#newa'); await pg.click('#newa'); await pg.waitForSelector('#t_title'); await pg.click('[data-kind=photo]'); await pg.click('#t_pub'); await said(/제목을 입력해주세요/); await pg.fill('#t_title', 'F2 과제'); await pg.click('#t_pub'); await said(/레슨을 선택해주세요/); await choose('#t_lesson', await pg.evaluate(() => document.querySelectorAll('#t_lesson option')[1].value)); await hush(); await pg.fill('#t_max', '50'); await pg.fill('#t_pass', '80'); await pg.click('#t_pub'); await said(/만점/);
await pg.fill('#t_pass', '30'); await pg.click('#t_x'); await sure(/저장하지 않은/, false); assert.equal(await pg.inputValue('#t_title'), 'F2 과제');
await pg.click('#t_pub'); await pg.waitForTimeout(100); await pg.evaluate(() => { const b = document.getElementById('t_pub'); if (b) b.click(); }); await pg.waitForSelector('#tl'); await said(/출제되었습니다/); const all = () => adm('GET', '/courses').then((l) => l.flatMap((c) => c.assignments).filter((a) => a.title === 'F2 과제').length); assert.equal(await all(), 1);
const made = pg.locator('.card', { hasText: 'F2 과제' }).locator('[data-rm]'); await made.first().click(); await sure(/과제를 삭제하시겠습니까/); await pg.waitForFunction(() => !/F2 과제/.test(document.querySelector('main').innerText)); assert.equal(await all(), 0);
step('과제');

// ── 강사 추가 창 · 환경설정 · 수료증 ──
await tab('staff', '#sadd'); await pg.click('#sadd'); assert.equal(await pg.isDisabled('dialog [data-ok]'), true); await pg.fill('#scode', '없는사람'); await pg.keyboard.press('Enter'); await pg.locator('#sfind', { hasText: '일치하는 회원이 없습니다' }).waitFor();
await pg.fill('#scode', '김시'); await pg.click('#sgo'); await pg.locator('.fres button').first().click(); assert.equal(await pg.isDisabled('dialog [data-ok]'), false); await pg.locator('dialog [data-x]').first().click(); await pg.waitForSelector('dialog', { state: 'detached' }); await pg.click('#sadd'); assert.equal(await pg.innerText('#sfind'), ''); assert.equal(await pg.inputValue('#scode'), ''); await pg.keyboard.press('Escape'); await pg.waitForSelector('dialog', { state: 'detached' });
const top = pg.locator('.phead [form=thf]'); await tab('settings', '#thf'); for (const w of ['500', '9999', 'abc']) { await hush(); await pg.fill('#thw', w); await top.click(); await said(/720 ~ 1600/); } await pg.fill('#thw', '');
await pg.fill('#thc_t', '#ffee55'); assert.equal(await pg.isChecked('[name=th][value=custom]'), true); assert.equal(await pg.inputValue('#thc'), '#ffee55'); await saved('/config', () => top.click()); assert.equal((await adm('GET', '/config')).theme.color.toLowerCase(), '#ffee55'); // 밝은 색은 수강생 화면이 글자를 진하게 바꿔요(되묻지 않음)
await pg.click('label:has([name=th][value=orange])'); await saved('/config', () => top.click()); assert.ok(!(await adm('GET', '/config')).theme.color); // 기본 주황은 색을 비워요
await pg.fill('#onew', '한글 주소'); await pg.click('#of button'); await said(/올바른 도메인/); await pg.fill('#onew', 'https://Example.com/a'); await pg.keyboard.press('Enter'); await saved('/config', () => pg.click('#dsave')); assert.deepEqual((await adm('GET', '/config')).origins, ['https://example.com']); await pg.click('[data-od]'); await saved('/config', () => pg.click('#dsave'));
assert.equal(await pg.isDisabled('#ssave'), true); await pg.click('#single'); await saved('/config', () => pg.click('#ssave')); assert.equal((await adm('GET', '/config')).singlePlay, false); await said(/껐습니다/); await pg.click('#single'); await saved('/config', () => pg.click('#ssave'));
await pg.fill('#ptxt', '계속 수강하기'); await saved('/config', () => pg.click('#psave')); assert.equal((await adm('GET', '/config')).productText, '계속 수강하기'); await pg.fill('#ptxt', ''); await saved('/config', () => pg.click('#psave'));
await tab('cert', '#tf'); await pg.click('#tf .exb summary'); await pg.fill('#ct', '수료증서'); await pg.fill('#co', 'F2 교육원'); await saved('/config', () => pg.click('.phead [form=tf]')); await quietly();
await pick('#ctg', '시니어 비즈니스 멤버십'); await pg.waitForSelector('#cmake'); await quietly(); assert.equal(await pg.isDisabled('.phead [form=tf]'), true);
await pg.locator('#pv', { hasText: /수료증서[\s\S]*F2 교육원/ }).waitFor(); // 전용이 없으면 사이트 기본 값으로(실제 수료증과 같게)
await pg.click('#cmake'); await pg.waitForSelector('#co'); assert.match(await pg.innerText('#pv'), /수료증서[\s\S]*F2 교육원/); await pg.fill('#co', '강좌 교육원'); await pick('#ctg', '사이트 기본'); await sure(/저장하지 않은/, false); await pg.waitForFunction((c) => document.getElementById('ctg').value === c, C1); assert.equal(await pg.inputValue('#co'), '강좌 교육원');
await saved('/courses/' + C1, () => pg.click('.phead [form=tf]')); await pg.waitForSelector('#cdrop'); await pg.click('#cdrop'); await sure(/전용 템플릿을 삭제/); await pg.waitForSelector('#cmake'); assert.equal((await adm('GET', '/config')).cert.org, 'F2 교육원');
await tab('events', '#imc'); await pg.click('#imc'); await said(/앱 정보/); // 서버가 거절해도 처리 안 된 오류 없음
step('강사·설정·수료증');

// ── 영상 올리기: 라이브러리(검색 줄 위 상자 · 취소 · 이어 올리기)와 강의 창([영상 업로드] → 처리가 끝나면 고른 영상) ──
const vfile = (n, size) => { const f = path.join(os.tmpdir(), 'sf-lms-' + process.pid + '-' + n); fs.writeFileSync(f, Buffer.alloc(size, 1)); return f; }, V1 = vfile('a.mp4', 9 << 20), V2 = vfile('b.mp4', 3000);
let free, gate = new Promise((y) => { free = y; }); await pg.route('**/tus/**', async (r) => { if (r.request().method() === 'PATCH') await gate; await r.continue().catch(() => {}); });
await tab('videos', '#vfl'); await pg.setInputFiles('#vf', { name: '그림.png', mimeType: 'image/png', buffer: Buffer.alloc(9) }); await said(/지원하지 않는 파일 형식입니다/); assert.equal(await pg.locator('.upbox').count(), 0);
await pg.setInputFiles('#vf', V1); await pg.locator('main .upbox', { hasText: /a\.mp4 업로드 중\.\.\./ }).waitFor(); await pg.click('.upbox button'); await pg.locator('.vcd', { hasText: /No Thumbnail[\s\S]*전송 미완료[\s\S]*다시 선택해 재개하세요/ }).waitFor(); assert.equal(await pg.locator('.upbox').count(), 0);
await pg.setInputFiles('#vf', V1); await pg.waitForSelector('.upbox'); await tab('courses', '[data-open]'); assert.equal(await pg.isVisible('.upbox'), true); await tab('videos', '#vfl'); free(); await said(/업로드 완료! .*a\.mp4/); await pg.locator('.vcd', { hasText: '사용 안 함' }).waitFor(); assert.equal((await adm('GET', '/videos')).videos.length, 1); // 이어 올려도 영상은 하나
await pg.click('[data-vm]'); assert.deepEqual(await pg.locator('.pop button').allInnerTexts(), ['영상번호 복사', '삭제']); await pg.keyboard.press('Escape');
await hash('course/' + C1, '#lcard .les'); const had = await pg.locator('.les').count(); await pg.click('#addl'); await pg.fill('#l_t', '올린 강의'); await pg.setInputFiles('#v_f', V2); await pg.locator('.vwait', { hasText: '처리 완료 후 길이가 자동 반영됩니다' }).waitFor(); assert.equal(await pg.isDisabled('dialog [data-ok]'), true); // 처리 중에는 [추가] 잠김
await adm('GET', '/videos'); await pg.locator('#v_sel', { hasText: /선택된 영상: .*b\.mp4\(\d+\)/ }).waitFor(); await pg.click('dialog [data-ok]'); await said(/강의가 추가되었습니다/); await pg.waitForFunction((n) => document.querySelectorAll('.les').length === n + 1, had); assert.match(await pg.locator('.les').last().innerText(), /올린 강의[\s\S]*1:02분/);
await pg.click('#addl'); await pg.setInputFiles('#v_f', V2); await pg.waitForSelector('#v_sel span'); await pg.click('dialog [data-x]'); await pg.waitForSelector('dialog', { state: 'detached' }); assert.equal((await adm('GET', '/videos')).videos.length, 2); // 이미 보낸 파일은 다시 보내지 않음
await pg.unroute('**/tus/**'); [V1, V2].forEach((f) => fs.unlinkSync(f)); await quietly();
step('영상 올리기');

// ── 공지 관리 ──
const okBtn = () => pg.click('dialog [data-ok]'), gone = () => pg.waitForSelector('dialog', { state: 'detached' });
await tab('notices', '#nnew'); await pg.locator('main', { hasText: '아직 공지가 없습니다' }).waitFor();
await pg.click('#nnew'); assert.equal(await pg.isDisabled('#nt_k'), true); await okBtn(); await said(/강좌를 골라 주세요/); await pick('#nt_c', '시니어 비즈니스 멤버십'); assert.equal(await pg.isDisabled('#nt_k'), false); assert.equal(await pg.locator('#nt_k option').first().innerText(), '강좌 전체');
await okBtn(); await said(/제목과 내용을 넣어 주세요/); await pg.fill('#nt_t', '첫 <b>공지</b>'); await pg.fill('#nt_b', '줄 하나\n줄 둘'); await okBtn(); await said(/공지를 저장했습니다/); await gone(); await pg.locator('.ml', { hasText: '첫 <b>공지</b>' }).filter({ hasText: /강좌 전체 · 시니어퓨처/ }).waitFor();
await pg.click('[data-ne]'); assert.equal(await pg.isDisabled('#nt_c'), true); assert.equal(await pg.inputValue('#nt_b'), '줄 하나\n줄 둘'); await pg.click('#nt_p'); await okBtn(); await gone(); await pg.locator('.ml .chip', { hasText: '고정' }).waitFor(); assert.equal((await adm('GET', '/notices')).list[0].pinned, true);
await choose('#cs', C2); await pg.locator('main', { hasText: '아직 공지가 없습니다' }).waitFor(); await choose('#cs', ''); await pg.waitForSelector('[data-nd]'); await pg.click('[data-nd]'); await sure(/공지를 지울까요\?[\s\S]*「첫 <b>공지<\/b>」이 수강생 강의실에서 사라집니다/); await pg.waitForSelector('[data-nd]', { state: 'detached' });
for (let i = 1; i <= 21; i++) await adm('POST', '/notices', { course_id: C1, cohort: '', title: '공지 ' + i, body: '내용', pinned: i === 1 });
await tab('notices', '.pager'); assert.match(await pg.innerText('.pager'), /1 \/ 2/); assert.match(await pg.locator('.ml').first().innerText(), /고정\s*공지 1/); await pg.locator('.pager [data-p="2"]').click(); await pg.waitForFunction(() => /2 \/ 2/.test(document.querySelector('.pager').innerText) && document.querySelectorAll('.ml').length === 1);
step('공지');

// ── 웨비나 관리: 동의문 → 만들기 → 신청자 ──
await tab('webinars', '#wnew'); await pg.locator('#csc', { hasText: '동의문이 없어 아직 신청을 받지 않습니다' }).waitFor(); await pg.locator('main', { hasText: '아직 만든 웨비나가 없습니다' }).waitFor();
await pg.click('#cse'); await pg.click('#csfm .main'); await said(/「만 14세 이상」의 체크 문구와 전문을 넣어 주세요/); for (const k of ['age14', 'privacy', 'marketing', 'ad']) await pg.fill('#cs_d_' + k, '시험 전문 ' + k);
await pg.click('#nav [data-tab=dash]'); await sure(/저장하지 않은/, false); await pg.click('#csfm .main'); await sure(/새 버전으로 저장할까요/); await said(/새 버전으로 저장했습니다/); assert.equal(await pg.locator('#csc details').count(), 4); await pg.click('#cse'); await pg.click('#csfm .main'); await sure(/새 버전/); await said(/바뀐 내용이 없어/); assert.equal((await adm('GET', '/webinars/consent')).versions.length, 1);
const soon0 = Date.now(), soon = (h) => new Date(soon0 + h * 36e5 + 9 * 36e5).toISOString().slice(0, 16); await hush(); await pg.click('#wnew'); assert.equal(await pg.inputValue('#wf_place'), '온라인 라이브'); await okBtn(); await said(/강의명·강사명·일시는 꼭/); await pg.fill('#wf_title', '시험 웨비나'); await pg.fill('#wf_instructor', '시험 강사'); await pg.fill('#wf_starts_at', soon(48)); await pg.fill('#wf_ends_at', soon(47)); await okBtn(); await said(/끝 시각은 시작보다 뒤여야/); await pg.fill('#wf_ends_at', soon(49)); await hush(); await pg.fill('#wf_info_url', 'http://a.kr'); await okBtn(); await said(/https:\/\/로 시작/); await pg.fill('#wf_info_url', 'https://example.com/webinar');
await pg.setInputFiles('[data-up=thumb]', { name: 'a.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64') }); await pg.waitForFunction(() => /^webinars\//.test(document.getElementById('wf_thumb').value)); assert.equal(await pg.isVisible('#wi_thumb'), true);
await okBtn(); await said(/웨비나를 만들었습니다/); await pg.waitForSelector('#wcode'); const W1 = (await adm('GET', '/webinars'))[0]; assert.equal(Date.parse(W1.starts_at), Date.parse(soon(48) + ':00+09:00')); assert.ok((await adm('GET', '/webinars/' + W1.id)).thumb_url); assert.match(await pg.innerText('.man pre'), new RegExp('data-webinar="' + W1.id)); await pg.locator('main', { hasText: '아직 신청자가 없습니다' }).waitFor();
const ver = (await adm('GET', '/webinars/consent')).current.id, join = async (name, phone) => { const r = await fetch(B + '/api/public/webinars/' + W1.id + '/apply', { method: 'POST', headers: { 'content-type': 'application/json', origin: B }, body: JSON.stringify({ name, phone, agree: { age14: true, privacy: true, marketing: phone.endsWith('1') }, consentVersion: ver }) }); assert.ok(r.ok, String(r.status)); }; await join('시험하나', '01000000001'); await join('시험둘', '01000000002');
await pg.click('#wedit'); assert.equal(await pg.inputValue('#wf_starts_at'), soon(48)); await pg.fill('#wf_capacity', '2'); await okBtn(); await said(/웨비나를 저장했습니다/); await pg.locator('#wl', { hasText: '시험하나' }).waitFor(); assert.match(await pg.innerText('main'), /신청 마감[\s\S]*정원 2명[\s\S]*신청 2명 \(회원 0\) · 참석 0명[\s\S]*010-0000-0002/); assert.doesNotMatch(await pg.innerText('main'), /자동|알림톡/);
const one = () => pg.locator('#wl tr', { hasText: '시험하나' }); assert.match(await one().innerText(), /비회원[\s\S]*마케팅 동의[\s\S]*정하지 않음/); await one().locator('.pick').click(); await pg.locator('.pop.list button', { hasText: /^참석$/ }).click(); await pg.locator('#wsum', { hasText: '참석 1명' }).waitFor();
await hush(); await pg.click('#wthx'); await said(/아직 발송이 연결되지 않아 보내지 않습니다/); const [csv] = await Promise.all([pg.waitForEvent('download'), pg.click('#wcsv')]); assert.match(csv.suggestedFilename(), /^웨비나신청자_시험 웨비나/);
await one().locator('[data-wc]').click(); await sure(/시험하나님의 신청을 취소할까요/); await one().filter({ hasText: '취소됨' }).waitFor(); assert.equal(await one().locator('[data-wc]').count(), 0); await one().locator('[data-wp]').click(); await sure(/개인정보를 지금 파기할까요[\s\S]*되돌릴 수 없습니다/); await said(/파기했습니다/); await one().waitFor({ state: 'detached' });
await pg.fill('#fq', '없는사람'); await pg.keyboard.press('Enter'); await pg.locator('#wl', { hasText: '검색 결과가 없습니다' }).waitFor();
await adm('POST', '/webinars', { title: '지울 웨비나', instructor: '강사', starts_at: soon(-1) }); await tab('webinars', '[data-w]'); assert.match(await pg.locator('tr', { hasText: '지울 웨비나' }).innerText(), /종료/); await pg.locator('tr', { hasText: '지울 웨비나' }).locator('td').nth(1).click(); await pg.waitForSelector('#wdel'); await pg.click('#wdel'); await sure(/웨비나를 삭제할까요[\s\S]*신청자 0명의 기록이 함께 지워지고 되돌릴 수 없습니다/); await said(/웨비나를 삭제했습니다/); await pg.waitForFunction(() => document.querySelectorAll('[data-w]').length === 1);
step('웨비나');

// ── 메시지 관리: 저장·미리보기만. 보내는 요청은 하나도 없어야 해요 ──
await tab('messaging', '#msave'); const sent = calls.length; assert.match(await pg.innerText('.note.or'), /아직 발송이 연결되지 않아 보내지 않습니다/); assert.equal(await pg.isDisabled('#msave'), true);
await pg.click('[data-en=webinar_d1]'); await pg.locator('#mhint', { hasText: '저장하지 않은 변경이 있습니다' }).waitFor(); await pg.click('#mundo'); assert.equal(await pg.isChecked('[data-en=webinar_d1]'), false); assert.equal(await pg.isDisabled('#msave'), true);
await pg.click('[data-en=webinar_d1]'); await pg.click('[data-fb=class_start]'); await pg.click('#mreq'); await pg.click('#madd'); await pg.fill('[data-ph]', '123'); await pg.click('#msave'); await said(/휴대폰 번호를 확인해 주세요/); await pg.fill('[data-ph]', '010-0000-0003'); assert.equal(await pg.isDisabled('.phr .btn:not(.del)'), true);
await pg.click('[data-mt=logs]'); await pg.locator('#mo', { hasText: /전체 0건[\s\S]*발송 내역이 없습니다/ }).waitFor(); await pg.click('[data-mt=credit]'); await pg.locator('#mo', { hasText: /메시지 크레딧[\s\S]*보내지 않습니다/ }).waitFor(); assert.equal(await pg.locator('#mo button, #mo input').count(), 0); await pg.click('[data-mt=set]'); assert.equal(await pg.inputValue('[data-ph]'), '010-0000-0003');
await pg.click('#nav [data-tab=dash]'); await sure(/저장하지 않은/, false); await saved('/messaging', () => pg.click('#msave')); await said(/메시지 설정을 저장했습니다/); assert.deepEqual((await adm('GET', '/messaging')).settings, { adminPhones: ['01000000003'], requireSmsAgree: false, enabled: ['webinar_d1'], fallback: ['class_start'] });
await pg.click('[data-pv=webinar_thanks]'); assert.match(await pg.innerText('dialog'), /08 참여 감사 미리보기[\s\S]*아직 승인받지 않은 초안입니다/); assert.ok(await pg.locator('dialog mark').count()); await pg.keyboard.press('Escape'); await gone(); assert.deepEqual([...new Set(calls.slice(sent))], ['PATCH /admin/messaging']); assert.equal((await adm('GET', '/messaging/logs')).total, 0);
step('메시지');

// ── 채점에서 모자랐던 것 ──
const J = (r, json, status = 200) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(json) }), only1 = async (re) => { await said(re); await pg.waitForTimeout(300); assert.equal(await pg.locator('.msg').count(), 1); };
const during = async (glob, fn, act) => { await pg.route(glob, fn); await act(); await pg.unroute(glob, fn); };
// 저장 실패는 알림 하나, 서버 속 오류 글은 안 보임
await adm('PATCH', '/config', { categories: ['가', '나'] }); await tab('courses', '.crow [data-grip]'); await hush();
await during('**/admin/config', (r) => (r.request().method() === 'PATCH' ? J(r, { error: 'boom' }, 500) : r.fallback()), async () => { await pg.locator('.crow [data-grip]').first().focus(); await pg.keyboard.press('ArrowDown'); await pg.locator('.msg').first().waitFor(); await pg.waitForTimeout(300); assert.equal(await pg.locator('.msg').count(), 1); assert.doesNotMatch(await pg.innerText('.msg'), /boom/); });
await hash('course/' + C1, '#lcard .les'); await hush(); await pg.fill('#summary', '실패할 저장');
await during('**/admin/courses/' + C1, (r) => (r.request().method() === 'PATCH' ? J(r, { error: 'boom' }, 500) : r.fallback()), async () => { await save1(); await only1(/저장에 실패했습니다/); });
await pg.evaluate(() => { location.hash = 'dash'; }); await sure(/저장하지 않은/); await pg.waitForSelector('.dsite');
// 강의 순서를 바꾸고 나가면 되물어요
await hash('course/' + C1, '#lcard .les'); await pg.locator('#lcard .les [data-grip]').first().focus(); await pg.keyboard.press('ArrowDown'); await pg.click('#nav [data-tab=dash]'); await sure(/저장하지 않은/); await pg.waitForSelector('.dsite');
// 연동이 끊기면 '미연동'보다 먼저 알려요
await during('**/admin/dash*', async (r) => { const x = await r.fetch(); return J(r, { ...await x.json(), imwebLost: true }); }, async () => { await tab('dash', '.dsite'); assert.match(await pg.innerText('.dsite'), /연동 끊김/); });
// '마감'은 아무것도 걸리지 않아요
await tab('tasks', '[data-a]'); await pick('#st', '마감'); await pg.waitForSelector('[data-a]', { state: 'detached' });
// 이미 처리된 신청은 건드리지 않아요
await adm('PATCH', '/courses/' + C2, { apply_open: true, capacity: null }); await stu(await login('m20261205testmember002'), 'POST', '/courses/' + C2 + '/apply'); await stu(await login('m20261205testmember003'), 'POST', '/courses/' + C2 + '/apply');
const wait1 = (await adm('GET', '/enrollments')).find((e) => e.course_id === C2 && e.status === 'pending'); assert.ok(wait1);
await tab('students', `[data-on="${wait1.id}"]`); await adm('PATCH', '/enrollments/' + wait1.id, { status: 'canceled' }); await pg.click(`[data-on="${wait1.id}"]`); await said(/이미 처리된 신청입니다/); assert.equal((await adm('GET', '/enrollments')).find((e) => e.id === wait1.id).status, 'canceled');
// 이미 멤버인 사람은 찾기 결과에 안 나와요
await tab('groups', '#gnew'); await pg.locator('main', { hasText: 'F2 그룹' }).waitFor(); await pg.click('#gnew'); await pg.fill('#ask0', '찾기 그룹'); await pg.click('dialog [data-ok]'); await pg.waitForSelector('#gm_q');
const seek = async () => { await pg.fill('#gm_q', '김시'); await Promise.all([pg.waitForResponse(/members\?q=/), pg.keyboard.press('Enter')]); await pg.waitForTimeout(200); return pg.locator('[data-gin]').count(); };
const found = await seek(); assert.ok(found); await pg.locator('[data-gin]').first().click(); await said(/멤버가 추가되었습니다/); assert.equal(await seek(), found - 1); await pg.keyboard.press('Escape'); await pg.waitForSelector('dialog', { state: 'detached' });
// 기수로 쓸 옵션을 고르면, 기수를 못 정한 결제의 옵션 값으로 기수를 만들어 그 옵션 결제를 모두 등록해요(아임웹 답은 흉내)
let coBody; const regs = [], K1 = { key: 'k1', label: '기수: 5기 / 교재: 포함' }, pend = [['T1', '시험1', [K1]], ['T2', '시험2', [K1]], ['T3', '시험3', []]].map(([orderNo, name, options]) => ({ orderNo, courseId: C1, course: '강좌 가', memberCode: ME, name, email: 'a@example.com', at: '2026-12-20T03:00:00Z', options })); const fake = [['**/admin/imweb', async (r) => J(r, { ...await (await r.fetch()).json(), connected: true })], ['**/admin/products/*/options*', (r) => J(r, [{ key: 'k1', label: '기수: 5기 / 교재: 포함' }, { key: 'k2', label: '기수: 6기 / 교재: 없음' }])],
  ['**/admin/unset-orders*', (r) => { if (r.request().method() === 'GET') return J(r, pend.filter((x) => !regs.some((y) => y.orderNo === x.orderNo))); regs.push(r.request().postDataJSON()); return J(r, {}); }], ['**/admin/courses/' + C1, (r) => { if (r.request().method() !== 'PATCH' || 'cohortOption' in r.request().postDataJSON().opts) return r.fallback(); coBody = r.request().postDataJSON(); return J(r, {}); }]]; // 고른 옵션 이름은 시험 서버에 진짜로 저장해요
for (const [g, f] of fake) await pg.route(g, f);
await hash('course/' + C1, '#oname'); await pg.waitForSelector('[data-ub]'); assert.equal(await pg.locator('[data-ul]').count(), 0); assert.equal(await pg.locator('#oname option').first().textContent(), '선택'); assert.equal(await pg.locator('.oerr').count(), 0); assert.ok(await pg.evaluate(() => [...document.querySelectorAll('[data-ub]')].every((e) => e.disabled))); assert.equal(await pg.locator('.ur small').first().textContent(), 'a@example.com · 2026.12.20 결제');
assert.equal(await pg.innerText('.uns>p'), '연결된 기수가 없는 옵션으로 결제됐거나, 옵션 없이 결제됐는데 진행 · 모집 중인 기수가 여러 개라 수강 등록을 보류했습니다. 기수를 골라 등록해 주세요.'); assert.deepEqual(await pg.evaluate(() => { const c = (q) => getComputedStyle(document.querySelector(q)), u = c('.uns'), r = c('.ur'); return [u.padding, u.borderRadius, u.borderTopWidth, u.backgroundColor, r.padding, r.backgroundColor, r.borderTopWidth, c('.uns>p').fontSize]; }), ['16px 20px', '12px', '1px', 'rgb(255, 247, 222)', '10px 14px', 'rgb(255, 255, 255)', '1px', '13px']);
await hush(); await pg.click('#oref'); await said(/^옵션을 불러왔습니다$/); await hush(); await during('**/admin/products/*/options*', (r) => J(r, { error: 'boom' }, 502), async () => { await pg.click('#oref'); await said(/^아임웹에서 옵션을 불러오지 못했습니다\. 연동 상태를 확인해 주세요$/); assert.equal(await pg.locator('.msg.bad').count(), 1); }); await pg.click('#oref'); await pg.waitForSelector('#oname', { state: 'attached' });
await pg.click('#oname + .pick'); assert.deepEqual(await pg.locator('.pop.list button').allInnerTexts(), ['선택', '기수 값 2개', '교재 값 2개']); await pg.keyboard.press('Escape'); await pick('#oname', '기수'); await pg.waitForSelector('.uh'); assert.equal(await pg.innerText('#oname + .pick'), '기수'); assert.match(await pg.innerText('.strip'), /값 2개/); assert.equal(await pg.locator('.ur [data-ul]').count(), 0); assert.match(await pg.innerText('.uh'), /^옵션 「5기 \(포함\)」에 연결된 기수가 없습니다\. 기수를 만들어 연결하면 위 2건도 함께 등록됩니다\.\s*5기 기수 만들기$/); await pg.locator('.uns').screenshot({ path: path.join(out, 'f3-unset.png') }); await pg.click('[data-ul]'); await pg.waitForSelector('dialog.cohd'); assert.deepEqual(await pg.evaluate(() => [document.querySelector('dialog h3').textContent, document.getElementById('c_n').value, document.getElementById('c_key').value]), ['기수 추가', '5기', 'k1']); await pg.screenshot({ path: path.join(out, 'f3-link.png') }); await pg.keyboard.press('Escape'); await pg.waitForSelector('dialog', { state: 'detached' }); assert.deepEqual([coBody, regs], [undefined, []]); // 창만 닫으면 아무 일도 없어요
await pg.click('[data-ul]'); await pg.click('dialog.cohd [data-ok]'); await said(/^보류 중이던 결제 2건도 5기에 등록되었습니다$/);
assert.ok(coBody.opts.cohorts.includes('5기')); assert.deepEqual(coBody.opts.cohortRules.at(-1), { key: 'k1', cohort: '5기' }); assert.deepEqual(regs, ['T1', 'T2'].map((orderNo) => ({ orderNo, courseId: C1, cohort: '5기' }))); // 옵션 없이 결제한 T3 은 남아요
const course1 = async () => (await adm('GET', '/courses')).find((c) => c.id === C1); assert.equal((await course1()).opts.cohortOption, '기수');
// 상품 목록을 못 읽으면 상품 전용 문구
await hush(); await during('**/admin/products', (r) => J(r, { error: 'boom' }, 500), async () => { await pg.click('#psync'); await said(/^아임웹 상품을 불러오지 못했습니다\. 연동 상태를 확인해 주세요$/); assert.equal(await pg.locator('.msg.bad').count(), 1); });
for (const [g, f] of fake) await pg.unroute(g, f);
// 정해 둔 옵션이 상품에서 사라지면 '다시 선택', 옵션을 바꿀 때 확인 둘째 줄
await during('**/admin/imweb', async (r) => J(r, { ...await (await r.fetch()).json(), connected: true }), () => during('**/admin/products/*/options*', (r) => J(r, [{ key: 'z', label: '반: 가 / 교재: 포함' }]), () => during('**/admin/courses', async (r) => J(r, (await (await r.fetch()).json()).map((c) => (c.id === C1 ? { ...c, opts: { ...c.opts, cohorts: ['1기'], cohortRules: [{ key: 'k1', cohort: '1기' }] } } : c))), async () => { await tab('dash', '.dsite'); await hash('course/' + C1, '#oname'); assert.equal(await pg.locator('#oname option').first().textContent(), '다시 선택'); assert.equal(await pg.innerText('.strip + .oerr'), '정해 둔 옵션을 아임웹에서 찾을 수 없습니다. 기수로 쓸 옵션을 다시 골라 주세요.'); await pick('#oname', '반'); await sure(/기수 1개에 연결한 옵션 값이 모두 해제됩니다\.\n바꾼 뒤 기수마다 옵션 값을 다시 연결해 주세요\./, false); })));
// 기수를 골라야 [등록]이 켜지고, 확인 글은 결제한 옵션과 수강 기간 두 줄
await adm('PATCH', '/courses/' + C1, { opts: { cohorts: ['1기'], cohortRules: [], periods: [] } }); await during('**/admin/imweb', async (r) => J(r, { ...await (await r.fetch()).json(), connected: true }), () => during('**/admin/unset-orders*', (r) => J(r, [{ ...pend[2], name: '' }]), async () => { await tab('dash', '.dsite'); await hash('course/' + C1, '[data-us]'); assert.equal(await pg.innerText('.ur b'), '이름 없음'); await pick('[data-us]', '1기'); assert.equal(await pg.isDisabled('[data-ub]'), false); await pg.click('[data-ub]'); await pg.waitForSelector('dialog.sure'); assert.equal(await pg.innerText('dialog.sure .ds'), '결제한 옵션: -\n1기는 수강 기간 제한이 없습니다.');
  const g = await pg.evaluate(() => { const r = (q) => document.querySelector('dialog.sure ' + q).getBoundingClientRect(), o = document.querySelector('dialog.sure [data-ok]'), c = getComputedStyle(o), i = r('.wi'), h = r('h3'), p = r('.ds'), f = r('.ft'); return [h.top - i.bottom, p.top - h.bottom, f.top - p.bottom, r('[data-ok]').height, c.fontWeight, c.backgroundColor].map((x) => (typeof x === 'number' ? Math.round(x) : x)); }); assert.deepEqual(g, [32, 16, 32, 40, '500', 'rgb(217, 44, 32)']); await pg.screenshot({ path: path.join(out, 'f3-sure.png') }); await sure(/등록/, false); }));
// 대시보드: 기수를 정하지 못한 결제는 강좌마다 한 줄, 1건이라도 있으면 붉은 줄, 누르면 그 강좌로
await during('**/admin/dash*', async (r) => { const x = await (await r.fetch()).json(); return J(r, { ...x, alerts: { ...x.alerts, unset: 3 } }); }, () => during('**/admin/unset-orders*', (r) => J(r, [...pend.slice(0, 2), { ...pend[2], courseId: C2, course: '강좌 나' }]), async () => { await tab('dash', '#unl .arow'); assert.deepEqual((await pg.locator('#unl .arow').allInnerTexts()).map((t) => t.replace(/\s+/g, ' ')), ['강좌 가 · 기수를 정하지 못한 결제 2건', '강좌 나 · 기수를 정하지 못한 결제 1건']); assert.deepEqual(await pg.evaluate(() => { const c = getComputedStyle(document.querySelector('#unl .arow')); return [c.backgroundColor, c.color]; }), ['rgb(253, 239, 236)', 'rgb(189, 44, 15)']); assert.ok(await pg.evaluate(() => [...document.querySelectorAll('.arow')].every((e) => e.classList.contains('hot') === (parseInt(e.querySelector('b').textContent) > 0)))); await pg.locator('#unl .arow').nth(1).click(); await pg.waitForFunction((c) => location.hash === '#course/' + c, C2); }));
// 담당: 강좌 전체와 기수를 따로 적어요. 예전 자료(기수 이름 목록)는 맡은 강좌마다 그 기수로만 읽어 넓어지지 않아요
const T4 = 'm20261205testmember004', duty = async () => { const s = (await adm('GET', '/config')).staff[0]; return [s.courses, s.cohorts]; };
await adm('PATCH', '/courses/' + C1, { opts: { cohorts: ['1기', '2기'], cohortRules: [], periods: [] } }); await adm('PATCH', '/enrollments/' + (await mine()).id, { cohort: '1기' }); await adm('PATCH', '/config', { staff: [{ code: T4, role: 'instructor', name: '시험 강사', courses: [C1, C2], cohorts: ['1기'] }] });
await tab('dash', '.dsite'); await hash('course/' + C1, '[data-cp="1기"]'); const co = (k) => pg.locator('#cocard tr', { hasText: k }), coMenu = async (k, t) => { await pg.click(`[data-cm="${k}"]`); await pg.locator('.pop button', { hasText: t }).click(); };
assert.match(await pg.innerText('.tinfo li:last-child'), /^두 곳에 모두 지정하면 강좌 전체가 적용돼요\.$/); assert.match(await co('1기').innerText(), /시험 강사/); assert.equal(await pg.locator('[data-toff]').count(), 0);
await coMenu('2기', '수정'); await pick('#c_t', '시험 강사 (강사)'); await saved('/config', () => pg.click('dialog [data-ok]')); assert.deepEqual(await duty(), [[], { [C1]: ['1기', '2기'], [C2]: ['1기'] }]); await pg.waitForSelector('dialog', { state: 'detached' });
await pick('#tpick', '시험 강사'); await pg.waitForSelector('[data-toff]'); assert.deepEqual(await duty(), [[C1], { [C1]: ['1기', '2기'], [C2]: ['1기'] }]); await coMenu('1기', '수정'); await pg.click('#c_tc [data-w]'); await saved('/config', () => pg.click('dialog [data-ok]')); await pg.waitForSelector('dialog', { state: 'detached' }); assert.deepEqual(await duty(), [[C1], { [C1]: ['2기'], [C2]: ['1기'] }]);
// 수강생이 있는 기수 지우기는 [취소][확인] · 제외 확인은 이전 기수로 돌아간다는 말까지
await coMenu('1기', '삭제'); assert.deepEqual(await pg.locator('dialog.sure button').allInnerTexts(), ['취소', '확인']); await sure(/1기를 삭제할 수 없습니다/);
await pg.click('[data-cp="1기"]'); await pg.click('[data-out]'); await sure(/수강 권한도 함께 없어집니다\. 이전에 들은 기수가 있으면 그 기수 상태로 돌아갑니다\./, false); await pg.keyboard.press('Escape'); await pg.waitForSelector('dialog', { state: 'detached' });
await tab('staff', '.stf'); assert.match(await pg.innerText('.stf'), /강좌 · 시니어 비즈니스 멤버십[^\n]*\n기수 · 시니어 비즈니스 멤버십[^\n]* 2기/);
// 자료 이름: 못 쓰는 글자·255자는 보내기 전에 막고 적던 칸은 그대로(자료 관리·강좌 편집 같은 검사)
const nerr = async (sel, re) => { await pg.locator('[role=alert]', { hasText: re }).waitFor(); assert.equal(await pg.getAttribute(sel, 'aria-invalid'), 'true'); assert.equal(await pg.locator('.msg').count(), 0); const c = await pg.evaluate(() => { const c = getComputedStyle(document.querySelector('.nerr')); return [c.fontSize, c.color, c.marginLeft]; }); assert.deepEqual(c, ['12px', 'rgb(217, 44, 32)', '4px']); }; // 칸 아래 빨간 글씨, 알림은 없음
await tab('materials', '[data-pen]'); await hush(); const n0 = calls.length; await pg.click('[data-pen]'); await pg.fill('.ren input', '이름/바꿈'); await pg.keyboard.press('Enter'); await nerr('.ren input', /^파일 이름에 \\ \/ : \* \? " < > \| 는 쓸 수 없습니다$/); assert.equal(await pg.inputValue('.ren input'), '이름/바꿈'); await pg.fill('.ren input', ' '); assert.equal(await pg.locator('.nerr').count(), 0); assert.equal(await pg.getAttribute('.ren input', 'aria-invalid'), null); await pg.keyboard.press('Enter'); await nerr('.ren input', /^파일 이름을 입력해 주세요$/); await pg.fill('.ren input', '...'); await pg.keyboard.press('Enter'); await nerr('.ren input', /^파일 이름을 입력해 주세요$/); await pg.keyboard.press('Escape');
await pg.locator('tr[data-open] .rowb').first().click(); await pg.click('dialog.matd [data-ok]'); await pg.fill('#ask0', 'a?b'); await pg.click('dialog [data-ok]'); await nerr('#ask0', /쓸 수 없습니다/); assert.equal(await pg.inputValue('#ask0'), 'a?b'); await pg.keyboard.press('Escape'); await pg.waitForSelector('dialog', { state: 'detached' });
await hash('course/' + C1, '[data-mr]'); await pg.evaluate(() => { for (let e = document.querySelector('[data-mr]'); e; e = e.parentElement) if (e.tagName === 'DETAILS') e.open = true; }); await pg.click('[data-mr]'); await pg.fill('.ren input', 'a:b'); await pg.keyboard.press('Enter'); await nerr('.ren input', /쓸 수 없습니다/); assert.equal(await pg.inputValue('.ren input'), 'a:b'); assert.ok(await pg.evaluate(() => { const a = document.querySelector('.ren>span').getBoundingClientRect(), p = document.querySelector('.nerr').getBoundingClientRect(); return p.top >= a.bottom && Math.abs(p.left - a.left - 4) <= 1; })); await pg.locator('.ren').screenshot({ path: path.join(out, 'f3-ren.png') }); await pg.keyboard.press('Escape'); assert.equal(calls.length, n0);
assert.deepEqual(await pg.evaluate(() => [251, 252].map((n) => { try { okName({ file: 'x.pdf', title: '전' }, 'ㄱ'.repeat(n), document.createElement('input')); return ''; } catch (e) { return e.message; } })), ['', '파일 이름이 너무 깁니다']);
await adm('PATCH', '/enrollments/' + (await mine()).id, { cohort: '' }); await adm('PATCH', '/config', { staff: [] });
// 대시보드 예시 그림: 설명은 런런과 같은 글 + ' · 누르면 크게', 번호는 그림마다 1부터이고 설명과 같음, 누르면 그 자리에서 하나만 커짐
await tab('dash', '.dsite'); const figs = await pg.evaluate(() => [...document.querySelectorAll('.fig')].map((f) => [f.querySelector('small').textContent, [...f.querySelectorAll('q')].map((q) => q.textContent).join('')])); assert.deepEqual(figs.map(([t]) => t.replace(/ · 누르면 크게$/, '')), ['① 공개 체크 → ② 저장', '① 새 강의 추가', '① 영상 업로드 또는 영상 선택', '미리 올려 두려면 ① 영상 업로드, ② 영상 번호', '① ≡ → ② 상단 메뉴 + 로 페이지 추가 (기존 페이지는 ③ 설정)', '① URL에 learn-run 입력 → 저장 → 게시하기', 'A. ① 공개 대상 → ② 그룹 선택 (그룹이 없으면 ③ 아임웹 회원·그룹 동기화)', 'B. ① 상품 동기화 → ② 상품 선택', 'C. ① 수강등록 → ② 강좌 선택 → 등록']); for (const [t, q] of figs) { assert.match(t, / · 누르면 크게$/); assert.equal(q, (t.match(/[①-④]/g) || []).map((x) => '①②③④'.indexOf(x) + 1).join(''), t); }
await pg.evaluate(() => { for (let e = document.querySelector('.fig'); e; e = e.parentElement) if (e.tagName === 'DETAILS') e.open = true; }); const big = () => pg.evaluate(() => [...document.querySelectorAll('.fig')].flatMap((f, i) => (f.getAttribute('aria-expanded') === 'true' ? [i] : []))), fig = (i) => pg.evaluate((n) => { const f = document.querySelectorAll('.fig')[n], c = getComputedStyle(f), m = f.querySelector('mark'), t = getComputedStyle(m), a = f.querySelector('span').getBoundingClientRect(), b = m.getBoundingClientRect(); return { end: f.querySelector('small').textContent.split(' · ').pop(), col: c.gridColumnStart + '/' + c.gridColumnEnd, tag: [m.textContent, t.fontSize, t.fontWeight, t.color, t.backgroundColor, Math.round(b.left - a.left), Math.round(b.top - a.top)] }; }, i);
await pg.evaluate(() => { for (let e = document.querySelectorAll('.fig')[1]; e; e = e.parentElement) if (e.tagName === 'DETAILS') e.open = true; }); await pg.locator('.fig').nth(1).click(); assert.deepEqual(await big(), [1]); await pg.locator('.fig').nth(2).click(); assert.deepEqual(await big(), [2]); assert.equal(await pg.locator('dialog').count(), 0); const f2 = await fig(2); assert.deepEqual([f2.end, f2.col], ['누르면 작게', '1/-1']); assert.deepEqual(f2.tag.slice(0, 5), ['예시 화면', '11px', '500', 'rgb(255, 255, 255)', 'rgba(31, 35, 48, 0.72)']); assert.ok(f2.tag.slice(5).every((x) => Math.abs(x - 8) <= 1), f2.tag.join()); assert.equal((await fig(1)).end, '누르면 크게'); await pg.screenshot({ path: path.join(out, 'f3-figs.png'), fullPage: true }); await pg.locator('.fig').nth(2).click(); assert.deepEqual(await big(), []);
// 강사는 강의실 토큰으로 들어오고, 못 쓰는 메뉴는 안 보여요
await adm('PATCH', '/config', { rules: { teacherAdmin: true }, staff: [{ code: 'm20261205testmember004', role: 'instructor', name: '시험 강사', courses: [C1], cohorts: [] }] });
const c2 = await b.newContext({ viewport: { width: 1440, height: 900 } }), tp = await c2.newPage(), terr = []; tp.on('pageerror', (e) => terr.push(e.message));
await tp.goto(A + '#t=' + await login('m20261205testmember004')); await tp.waitForSelector('.dsite'); assert.match(await tp.innerText('.phead h2'), /시험 강사님!/); assert.doesNotMatch(tp.url(), /#t=/); const tabs = await tp.locator('#nav [data-tab]').evaluateAll((l) => l.map((e) => e.dataset.tab)); for (const k of ['groups', 'staff', 'settings', 'events', 'webinars', 'messaging']) assert.ok(!tabs.includes(k), k); for (const k of ['notices', 'courses', 'students', 'tasks']) assert.ok(tabs.includes(k), k);
for (const k of tabs) { await tp.click(`#nav [data-tab=${k}]`); await tp.waitForTimeout(500); assert.ok((await tp.innerText('main')).length > 20, k); assert.equal(await tp.locator('.msg').count(), 0, k); } assert.deepEqual(terr, []);
// 범위가 제한된 강사(담당 강좌 하나): 운영자 화면은 주소로 열어도 안내만, 강좌 만들기·지우기·담당·기수·수강 등록과 취소는 안 보이고 공개 설정·강좌옵션은 잠겨요
await adm('PATCH', '/courses/' + C1, { opts: { cohorts: ['1기'], cohortRules: [], periods: [] } });
for (const k of ['expose', 'videos', 'cert']) assert.ok(!tabs.includes(k), k);
assert.match(await tp.evaluate(() => { go('dash'); return new Promise((r) => setTimeout(() => r(document.querySelector('.scope').textContent), 800)); }), /^담당 강좌·기수 기준 숫자입니다 · 시니어 비즈니스 멤버십.* \(강좌 전체\)$/); assert.match(await tp.innerText('.dsite'), /미연동/); assert.equal(await tp.evaluate(() => Math.round(document.querySelector('.dg').getBoundingClientRect().top - document.querySelector('.scope').getBoundingClientRect().bottom)), 20); await tp.screenshot({ path: path.join(out, 'f3-t-dash.png'), fullPage: true });
const th = async (h, sel) => { await tp.evaluate((x) => { document.querySelector('main').firstElementChild.dataset.old = 1; location.hash = x; }, h); await tp.waitForSelector('main [data-old]', { state: 'detached' }); await tp.waitForSelector(sel, { state: 'attached' }); }, noSel = async (...l) => { for (const x of l) assert.equal(await tp.locator(x).count(), 0, x); };
for (const k of ['expose', 'videos', 'groups', 'settings', 'cert', 'staff', 'events', 'webinars', 'messaging']) { await th(k, '#todash'); assert.match(await tp.innerText('.scope.no'), /^운영자만 사용할 수 있는 화면입니다\s+필요하면 운영자에게 요청해 주세요\.\s+대시보드로 이동$/, k); } await noSel('#sadd', '#xsave', '#thf'); await tp.screenshot({ path: path.join(out, 'f3-t-denied.png') }); await tp.click('#todash'); await tp.waitForSelector('.dsite');
await th('courses', '[data-open]'); await noSel('#new', '#catadd', '[data-trash]'); assert.match(await tp.innerText('.scope'), /담당 강좌와 담당 기수가 있는 강좌만 보입니다\. 수강생 수는 담당 강좌·기수 기준입니다/); await tp.screenshot({ path: path.join(out, 'f3-t-courses.png'), fullPage: true }); await tp.click('[data-edit]'); await tp.waitForSelector('#title', { state: 'attached' }).catch(() => tp.waitForSelector('#lcard'));
await th('course/new', 'main .muted'); assert.match(await tp.innerText('main'), /새 강좌 추가는 운영자만 할 수 있습니다\./);
await th('course/' + C1, '#lcard'); await noSel('#tcard', '#cocard'); assert.equal(await tp.evaluate(() => getComputedStyle(document.querySelector('#cf + h3.sec')).margin), '32px 0px 20px'); assert.deepEqual((await tp.locator('.lkc').allInnerTexts()).map((x) => x.trim()), ['운영자만 수정', '운영자만 수정할 수 있습니다']); assert.ok(await tp.evaluate(() => [...document.querySelectorAll('.lockset :is(input,select,button)')].every((e) => e.matches(':disabled')))); for (const x of ['#gsync', '#psync', '#tocert', '.lockset .more2', '.lockset [data-save]']) assert.equal(await tp.locator(x + ':visible').count(), 0, x); await tp.screenshot({ path: path.join(out, 'f3-t-course.png'), fullPage: true });
const [sv] = await Promise.all([tp.waitForRequest((r) => r.method() === 'PATCH' && r.url().endsWith('/admin/courses/' + C1)), tp.locator('[data-save]:visible').first().click()]); assert.deepEqual(Object.keys(sv.postDataJSON()).filter((k) => !['title', 'summary', 'categories', 'thumb'].includes(k)), []); assert.equal((await sv.response()).status(), 200); assert.ok((await adm('GET', '/courses')).find((c) => c.id === C1).published);
await th('students', '[data-mem]'); await noSel('#byhand', '[data-en]', '[data-on]', '.wl'); assert.match(await tp.innerText('.scope'), /담당 강좌·기수의 수강생만 보입니다/); await tp.locator('[data-mem]').first().click(); await tp.waitForSelector('dialog.mem .mc'); await noSel('dialog [data-cx]', 'dialog [data-ed]'); await tp.screenshot({ path: path.join(out, 'f3-t-mem.png') }); await tp.keyboard.press('Escape');
for (const [k, re] of [['comments', /수강생의 댓글만 보입니다/], ['qa', /수강생의 질문만 보입니다/], ['tasks', /과제와 제출물만 보입니다/], ['materials', /수강생의 다운로드만 집계됩니다/]]) { await th(k, '.scope'); assert.match(await tp.innerText('.scope'), re); }
assert.deepEqual(terr, []); await tp.setViewportSize({ width: 390, height: 844 }); for (const k of ['dash', 'courses', 'course/' + C1, 'students', 'expose']) { await th(k, k === 'expose' ? '.scope.no' : '.phead'); await tp.waitForTimeout(300); assert.ok(await tp.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 0, k); await tp.screenshot({ path: path.join(out, 'f3-t390-' + k.replace(/\/.*/, '') + '.png'), fullPage: true }); } await c2.close();
// 조교는 공지 관리만: 로고·주소로 다른 화면을 열어도 공지로, 숫자 배지도 부르지 않아요
await adm('PATCH', '/config', { rules: { teacherAdmin: true }, staff: [{ code: 'm20261205testmember004', role: 'ta', name: '시험 조교', courses: [C1], cohorts: [] }] }); const c3 = await b.newContext({ viewport: { width: 1440, height: 900 } }), ap = await c3.newPage(), denied = []; ap.on('response', (r) => { if (r.status() >= 400) denied.push(r.url()); });
await ap.goto(A + '#t=' + await login('m20261205testmember004')); await ap.waitForSelector('#nnew'); assert.deepEqual(await ap.locator('#nav [data-tab]').allInnerTexts(), ['공지 관리']); assert.equal(await ap.innerText('#whon'), '시험 조교님'); await ap.click('#side h1 button'); await ap.waitForSelector('#nnew'); await ap.evaluate(() => { location.hash = 'webinars'; }); await ap.waitForFunction(() => location.hash === '#notices'); await ap.waitForSelector('#nnew');
await ap.click('#nnew'); await ap.evaluate((c) => { const e = document.getElementById('nt_c'); e.value = c; e.dispatchEvent(new Event('change', { bubbles: true })); }, C1); await ap.fill('#nt_t', '조교 공지'); await ap.fill('#nt_b', '내용'); await ap.click('dialog [data-ok]'); await ap.locator('.ml', { hasText: /조교 공지[\s\S]*시험 조교/ }).waitFor(); assert.deepEqual(denied, []); await c3.close(); await adm('PATCH', '/config', { rules: {}, staff: [] });
step('채점에서 모자랐던 것');
// ── 키보드: 메뉴에서 본문까지 Tab, 초점 테두리가 보이고 숨은 칸에는 안 감 · ☰ 서랍과 목록은 Esc 로 닫힘 ──
await adm('PATCH', '/config', { groups: [] });
const VIEW = [['dash', '.dsite'], ['courses', '[data-open]'], ['course/' + C1, '#lcard .les'], ['expose', '#xsave'], ['tasks', '[data-a]'], ['task', '#t_title'], ['subs/' + TASK, '[data-s]'], ['materials', '[data-pen]'], ['videos', '#vfl'], ['students', '[data-mem]'], ['groups', '#gnew'], ['staff', '#sadd'], ['qa', '.post'], ['comments', '#pl'], ['notices', '[data-ne]'], ['webinars', '[data-w]'], ['webinar/' + W1.id, '#wl tr'], ['messaging', '#msave'], ['settings', '#thf'], ['cert', '#pv'], ['events', '#imc']];
const view = async (v, sel) => { if (v === 'task') { await tab('tasks', '#newa'); await pg.click('#newa'); await pg.waitForSelector(sel); } else if (v.includes('/')) await hash(v, sel); else await tab(v, sel); await pg.waitForTimeout(80); };
for (const [v, sel] of VIEW) {
  await view(v, sel); await pg.evaluate(() => { document.activeElement.blur(); const m = document.querySelector('main'); m.tabIndex = -1; m.focus({ preventScroll: true }); });
  for (let i = 0; i < 40; i++) { await pg.keyboard.press('Tab'); const r = await pg.evaluate(() => { const e = document.activeElement; if (!e || e === document.body || !e.closest('main')) return ''; const n = e.classList.contains('vh') && e.closest('label') ? e.closest('label') : e, q = n.getBoundingClientRect(), s = getComputedStyle(n), s2 = getComputedStyle(e), up = getComputedStyle(e.parentElement); if (q.width < 2 || q.height < 2) return 'hidden ' + e.outerHTML.slice(0, 120); if (s.outlineStyle === 'none' && s.boxShadow === 'none' && s2.outlineStyle === 'none' && s2.boxShadow === 'none' && up.boxShadow === 'none' && up.outlineStyle === 'none') return 'no ring ' + e.outerHTML.slice(0, 120); return ''; }); assert.equal(r, '', v + ' ' + r); }
}
await pg.setViewportSize({ width: 390, height: 844 }); await pg.click('#ham'); await pg.waitForSelector('#nav [data-tab=dash]', { state: 'visible' }); await pg.waitForFunction(() => document.activeElement === document.querySelector('#side h1 button')); await pg.keyboard.press('Escape'); await pg.waitForTimeout(400); assert.equal(await pg.evaluate(() => { const r = document.querySelector('#nav [data-tab=dash]').getBoundingClientRect(); return r.right > 0 && getComputedStyle(document.querySelector('#nav')).visibility !== 'hidden' && !!document.querySelector('#nav [data-tab=dash]').offsetParent; }), false);
step('키보드');

// ── 8개 폭: 화면마다 가로 넘침 없음 · 버튼과 칸이 화면 밖으로 안 나감 ──
const bad = [];
for (const w of [360, 390, 768, 820, 1024, 1280, 1440, 1920]) {
  await pg.setViewportSize({ width: w, height: w < 800 ? 844 : 900 });
  for (const [v, sel] of VIEW) {
    await view(v, sel);
    const r = await pg.evaluate(() => ({ over: document.documentElement.scrollWidth - innerWidth, off: [...document.querySelectorAll('main button,main input,main textarea,main a')].filter((x) => { if (!x.offsetParent || x.classList.contains('vh') || x.closest('.vh,.mock,.pfit')) return false; for (let e = x.parentElement; e && e.tagName !== 'MAIN'; e = e.parentElement) if (/auto|scroll/.test(getComputedStyle(e).overflowX) && e.scrollWidth > e.clientWidth) return false; const q = x.getBoundingClientRect(); return q.width && (q.right > innerWidth + 1 || q.left < -1); }).map((x) => x.outerHTML.slice(0, 90)) }));
    if (r.over > 0 || r.off.length) bad.push([w, v, r]);
    if (w === 390 || w === 1440 || w === 1024) await pg.screenshot({ path: path.join(out, `f2-${w}-${v.replace(/\/.*/, '')}.png`), fullPage: true });
  }
}
assert.deepEqual(bad, []);
assert.deepEqual(errs, []); assert.deepEqual(dlg, []);
await b.close();
console.log('✓ 관리 화면 점검 통과(8개 폭 · ' + VIEW.length + '개 화면)');