// 관리 화면 결함 수정(12/26 F2) 점검: 새로 켠 시험 서버에서  LMS_URL=http://localhost:4642 node lms/dev/test-admin1226.mjs <캡처 폴더>
// (처음 상태의 자료를 기대해요. 플레이라이트 위치는 PW_PATH)
import assert from 'node:assert/strict';
import http from 'node:http';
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
pg.on('pageerror', (e) => errs.push(e.message));
pg.on('dialog', (d) => { dlg.push(d.message()); return accept ? d.accept() : d.dismiss(); });
const asked = (re) => { const m = dlg.splice(0).join('\n'); assert.match(m, re); };
const quietly = () => assert.deepEqual(dlg.splice(0), []);
const said = (re) => pg.locator('.msg', { hasText: re }).first().waitFor();
const tab = async (t, sel) => { await pg.evaluate(() => { document.querySelector('main').firstElementChild.dataset.old = 1; }); await pg.click(`#nav [data-tab=${t}]`); await pg.waitForSelector('main [data-old]', { state: 'detached' }); await pg.waitForSelector(sel); }; // 화면마다 #cs 가 있어 새로 그려진 뒤에 찾아요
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
await pg.fill('#pw', 'wrong'); await pg.click('#login button'); await pg.waitForFunction(() => /맞지 않아요/.test(document.getElementById('lerr').textContent));
await pg.fill('#pw', 'dev-admin'); await pg.click('#login button'); await pg.waitForSelector('.tile2');
accept = false; await pg.goto(B + '/admin/?api=' + EVIL); await pg.waitForSelector('#pw'); asked(/서버 주소를/); accept = true; // 모르는 서버: 묻고, 취소하면 그대로 + 암호는 지움
assert.deepEqual(got, []); assert.equal(await pg.evaluate(() => localStorage.getItem('sf_lms_admin_api')), '/api');
await pg.goto(B + '/admin/?api=//' + EVIL.slice(7)); await pg.waitForSelector('#pw'); assert.deepEqual(got, []); quietly(); evil.close();
await pg.fill('#pw', 'dev-admin'); await pg.click('#login button'); await pg.waitForSelector('.tile2');
assert.match(await pg.innerText('.d5'), /아임웹 연결 필요/);
await tab('students', '#fq'); await pg.reload(); await pg.waitForSelector('#ef', { state: 'attached' }); // 새로고침해도 보던 메뉴
await pg.goBack().catch(() => {}); await pg.waitForSelector('.tile2, #ef', { state: 'attached' });
await pg.click('#logout'); await pg.waitForSelector('#pw'); await pg.reload(); await pg.waitForSelector('#pw');
await pg.fill('#pw', 'dev-admin'); await pg.click('#login button'); await pg.waitForFunction(() => !document.getElementById('logout').hidden);
step('로그인');

// ── 강좌·강의 ──
await pg.route('**/api/admin/**', async (r) => { if (r.request().method() !== 'GET') await new Promise((k) => setTimeout(k, 300)); await r.continue().catch(() => {}); }); // 저장을 늦춰 두 번 누르기를 확인
await tab('courses', '#new'); await pg.click('#new'); await pg.waitForSelector('#cf');
await pg.fill('#title', '   '); await pg.click('#cf button.main'); await said(/강좌명을 적어/);
await pg.fill('#title', '두 번 누르기 강좌'); for (const [k, v] of [['#days', '-5'], ['#days', '1.5'], ['#o_free', '999'], ['#capacity', '0'], ['#product_no', '가나']]) { await pg.fill(k, v); await pg.click('#cf button.main'); await said(/숫자로 적어/); await pg.fill(k, ''); await pg.waitForFunction(() => !document.querySelector('.msg'), null, { timeout: 5000 }); }
calls.length = 0; await pg.fill('#capacity', '1'); await pg.click('#cf button.main'); await pg.waitForTimeout(100); await pg.click('#cf button.main'); await pg.waitForSelector('#pubbar');
assert.equal((await adm('GET', '/courses')).filter((c) => c.title === '두 번 누르기 강좌').length, 1); assert.equal(await pg.locator('.msg').count(), 1);
assert.equal(await pg.isVisible('#lform'), false); await pg.click('#addl'); await pg.click('#nl_x'); assert.equal(await pg.isVisible('#lform'), false); // [닫기]
await pg.click('#addl'); await pg.fill('#nl_t', '한 번만'); await pg.fill('#nl_v', 'https://youtu.be/abcDEF'); await pg.keyboard.press('Enter'); await said(/Vimeo|영상/); assert.equal(await pg.locator('tr[data-l]').count(), 0);
await pg.fill('#nl_v', ''); const add = pg.locator('#lform .main'); await add.click(); await add.click(); await pg.waitForSelector('tr[data-l]'); await pg.waitForTimeout(500); assert.equal(await pg.locator('tr[data-l]').count(), 1);
await pg.fill('tr[data-l] [data-f=title]', ''); await pg.click('[data-save]'); await said(/강의 이름을 적어/);
await pg.fill('tr[data-l] [data-f=title]', '고친 이름'); await pg.fill('#summary', '저장 안 한 설명'); // 다른 칸에 안 저장한 내용
dlg.length = 0; accept = false; await pg.click('[data-save]'); await pg.waitForTimeout(100); asked(/저장하지 않은/); await pg.click('#nav [data-tab=dash]'); asked(/저장하지 않은/); assert.equal(await pg.inputValue('#summary'), '저장 안 한 설명'); accept = true;
await pg.press('tr[data-l] [data-f=title]', 'Enter'); await pg.waitForFunction(() => (document.getElementById('summary') || {}).value === ''); dlg.length = 0;
assert.equal(await pg.inputValue('tr[data-l] [data-f=title]'), '고친 이름');
await pg.click('[data-ldel]'); await pg.waitForSelector('[data-undo]', { state: 'attached' }); asked(/지울까요/); await pg.click('details:has([data-undo]) summary'); await pg.click('[data-undo]'); await pg.waitForSelector('tr[data-l]');
await pg.focus('[data-pub=off]'); await pg.keyboard.press('ArrowRight'); assert.equal(await pg.getAttribute('[data-pub=on]', 'aria-checked'), 'true'); assert.equal(await pg.evaluate(() => document.activeElement.dataset.pub), 'on');
await pg.click('[data-pub=later]'); await pg.fill('#open_at', '2020-01-01T00:00'); accept = false; await pg.click('#cf button.main'); await pg.waitForTimeout(100); asked(/이미 지났어요/); accept = true;
await pg.click('#nav [data-tab=dash]'); await pg.waitForSelector('.tile2'); dlg.length = 0;
// 썸네일을 안 바꿨으면 보내지 않아요(그림이 든 긴 값이 저장할 때마다 다시 처리되지 않게)
await adm('PATCH', '/courses/' + C2, { thumb: 'https://example.com/t.jpg' }); await tab('courses', '[data-edit]'); await pg.click(`[data-edit="${C2}"]`); await pg.waitForSelector('#cf'); await pg.fill('#summary', '설명만 고침');
const pr = await saved('/courses/' + C2, () => pg.click('#cf button.main')); assert.equal('thumb' in pr.request().postDataJSON(), false); assert.equal((await adm('GET', '/courses')).find((c) => c.id === C2).thumb, 'https://example.com/t.jpg'); dlg.length = 0;
step('강좌·강의');

// ── 수강생: 승인·거절·정원·기간·다시 등록 ──
await adm('PATCH', '/courses/' + C2, { product_no: null, apply_open: true, capacity: 1 });
for (const n of [2, 3]) await stu(await login('m20261205testmember00' + n), 'POST', '/courses/' + C2 + '/apply');
await adm('POST', '/enrollments', { course_id: C2, member_code: 'm20261205testmember004' });
await tab('students', '#cs'); await pg.selectOption('#cs', C2); await pg.waitForSelector('[data-no]');
assert.match(await pg.innerText('main'), /정원 1명 · 수강 중 1명 · 승인 대기 2명/);
await pg.locator('[data-no]').first().click(); await pg.click('dialog.dlg .main'); await said(/거절했어요/); await pg.waitForFunction(() => document.querySelectorAll('[data-no]').length === 1);
accept = false; await pg.click('[data-say="승인했어요"]'); asked(/정원 1명이 이미/); accept = true;
await pg.click('[data-say="승인했어요"]'); await said(/승인했어요/); asked(/정원/);
await pg.selectOption('#cs', C1); await pg.waitForSelector('[data-end]'); await pg.click('[data-end]'); await pg.fill('#ask0', '2027-03-31'); await pg.click('dialog.dlg .main'); await pg.locator('td', { hasText: '~2027-03-31' }).waitFor();
await pg.click('[data-off]'); await pg.click('dialog.dlg .main'); await pg.click('[data-say="다시 등록했어요"]'); await pg.waitForSelector('[data-end]');
assert.doesNotMatch(await pg.innerText('tbody tr'), /제한 없음/); // 30일 강좌 → 무기한이 되지 않음
await pg.fill('#fq', '없는사람'); assert.match(await pg.innerText('tfoot'), /검색 결과가 없어요/);
step('수강생');

// ── 그룹 ──
await tab('groups', '#gf'); const mk = async (n) => { await pg.click('#gnew'); await pg.fill('#ask0', n); await pg.click('dialog.dlg .main'); };
await mk('F2 그룹'); await pg.waitForSelector('[data-gm]'); await mk('F2 그룹'); await said(/같은 이름의 그룹/);
await pg.fill('#gcode', '없는 그룹 이름'); await pg.selectOption('#cs', C2); await pg.click('#gf button'); await said(/그룹을 찾지 못했어요/);
await pg.fill('#gcode', 'F2 그룹'); await pg.click('#gf button'); await pg.waitForSelector('[data-ung^="lg-"]'); // 이름 → 그 그룹의 코드로 연결
await adm('PATCH', '/courses/' + C2, { groups: [] });
step('그룹');

// ── 자료 ──
await tab('materials', '#cs'); await pg.selectOption('#cs', C1); await pg.waitForSelector('#mf'); await pg.fill('#mt', '주소 자료'); await pg.fill('#murl', 'https://example.com/a'); await pg.click('#mf .main'); await pg.waitForSelector('[data-rm]');
await pg.click('[data-who]'); await pg.click('#who_x'); assert.equal(await pg.isVisible('#who'), false);
dlg.length = 0; accept = false; await pg.click('[data-rm]'); asked(/뺄까요/); accept = true; assert.equal(await pg.locator('[data-rm]').count(), 1);
step('자료');

// ── 댓글·질문: 답변·삭제 ──
const me = await login('m20261205testmember001');
for (const kind of ['comment', 'qa']) await stu(me, 'POST', '/lessons/' + L(1) + '/comments', { kind, body: 'F2 ' + kind });
await tab('dash', '.tile2'); assert.match(await pg.locator('.arow', { hasText: '새 댓글' }).innerText(), /1건/); // 질문은 빼고
await pg.locator('.arow', { hasText: '새 댓글' }).click(); await pg.waitForSelector('[data-ans]'); assert.equal(await pg.locator('tbody tr').count(), 1);
await pg.click('[data-ans]'); await pg.fill('#ask0', '   '); await pg.click('dialog.dlg .main'); assert.equal(await pg.isVisible('dialog.dlg'), true); await pg.fill('#ask0', '고마워요'); await pg.click('dialog.dlg .main'); await pg.locator('td', { hasText: '고마워요' }).waitFor();
await pg.click('[data-hide]'); await said(/숨겼어요/); await pg.locator('[data-del]').click(); await pg.waitForFunction(() => !document.querySelector('[data-del]')); asked(/지울까요/);
step('댓글');

// ── 과제: 채점·값 검사·삭제 ──
await adm('PATCH', '/assignments/' + TASK, { kind: 'link', opts: { max: 100, pass: 60, questions: [] } }); await stu(me, 'POST', '/assignments/' + TASK, { body: '제출', links: ['example.com'] }); // 낸 뒤에는 과제 종류를 못 바꿔서 먼저 정해요
await tab('tasks', '[data-sc]'); await pg.click('[data-sc]'); await pg.fill('#ask0', '9999'); await pg.click('dialog.dlg .main'); assert.equal(await pg.isVisible('dialog.dlg'), true); // 범위 밖이면 창이 안 닫혀요
await pg.fill('#ask0', '55'); await pg.fill('#ask1', '조금만 더'); await pg.click('dialog.dlg .main'); await pg.locator('td', { hasText: '조금만 더' }).waitFor();
await pg.click('[data-sc]'); assert.equal(await pg.inputValue('#ask1'), '조금만 더'); await pg.fill('#ask0', '80'); await pg.click('dialog.dlg .main'); await pg.locator('td', { hasText: '80 / 100점' }).waitFor(); assert.match(await pg.locator('tr:has([data-sc])').innerText(), /조금만 더/);
await pg.click('#newa'); await pg.waitForSelector('#t_title'); await pg.fill('#t_title', 'F2 과제'); await pg.selectOption('#t_course', C1); await pg.click('[data-kind=photo]'); await pg.fill('#t_total', '50'); await pg.fill('#t_pass', '80'); await pg.click('#t_pub'); await said(/만점\(50점\)보다/);
await pg.fill('#t_pass', '30'); accept = false; dlg.length = 0; await pg.click('#t_x'); asked(/저장하지 않은/); accept = true;
await pg.click('#t_pub'); await pg.waitForTimeout(100); await pg.click('#t_pub'); await pg.waitForSelector('[data-adel]'); assert.equal((await adm('GET', '/courses')).find((c) => c.id === C1).assignments.filter((a) => a.title === 'F2 과제').length, 1);
dlg.length = 0; await pg.locator('tr', { hasText: 'F2 과제' }).locator('[data-adel]').click(); await pg.waitForFunction(() => !/F2 과제/.test(document.querySelector('main').innerText)); asked(/지울까요/);
step('과제');

// ── 강사 추가 창 · 환경설정 · 수료증 ──
await tab('staff', '#sadd'); await pg.click('#sadd'); await pg.click('#syes'); await pg.locator('#sdlg .msg').waitFor(); // 안내가 창 안에
await pg.fill('#scode', '김시'); await pg.click('#sgo'); await pg.click('[data-pick]'); await pg.click('#syes'); await said(/맡을 강좌를 골라/); await pg.click('#sno'); await pg.click('#sadd'); assert.equal(await pg.innerText('#sfind'), ''); assert.equal(await pg.inputValue('#scode'), ''); await pg.click('#sno');
await tab('settings', '#thf'); for (const w of ['500', 'abc']) { await pg.fill('#thw', w); await pg.click('[form=thf]'); await said(/720 ~ 1600/); } await pg.fill('#thw', '');
await pg.evaluate(() => { const c = document.getElementById('thc'); c.value = '#ffee55'; c.dispatchEvent(new Event('input', { bubbles: true })); }); accept = false; dlg.length = 0; await pg.click('[form=thf]'); asked(/밝아서/); accept = true;
await pg.click('label:has([name=th][value=orange])'); await saved('/config', () => pg.click('[form=thf]')); assert.ok(!(await adm('GET', '/config')).theme.color); // 기본 주황은 색을 비워요
await tab('cert', '#tf'); await pg.fill('#ct', '수료증서'); await pg.fill('#co', 'F2 교육원'); await saved('/config', () => pg.click('[form=tf]')); quietly();
await pg.selectOption('#ctg', C1); await pg.waitForFunction((c) => document.getElementById('ctg').value === c && document.querySelector('#clogo').disabled, C1); quietly();
assert.match(await pg.innerText('#pv'), /수료증서[\s\S]*F2 교육원/); // 빈 칸은 사이트 기본 값으로(실제 수료증과 같게)
await pg.fill('#ct', '강좌 수료증'); accept = false; await pg.selectOption('#ctg', ''); asked(/저장하지 않은/); assert.equal(await pg.inputValue('#ctg'), C1); accept = true;
await pg.click('#nav [data-tab=events]'); await pg.waitForSelector('#imc'); dlg.length = 0; await pg.click('#imc'); await said(/앱 정보/); // 서버가 거절해도 처리 안 된 오류 없음
step('강사·설정·수료증');

// ── 8개 폭: 화면마다 가로 넘침 없음 · 줄 끝 버튼이 보임 · 강의 순서·이름 칸 ──
await adm('PATCH', '/config', { groups: [] });
const bad = [], VIEW = [['dash', '.tile2'], ['courses', '[data-edit]'], ['course/' + C1, '#lform'], ['expose', '#xprev'], ['tasks', '#sst'], ['task', '#t_title'], ['materials', '#cs'], ['videos', '#vfl'], ['students', '[data-mrow]'], ['students1', '[data-off]'], ['groups', '#gf'], ['staff', '#sadd'], ['qa', '[data-ans]'], ['comments', '#st'], ['settings', '#thf'], ['cert', '#pv'], ['events', '#imc']];
for (const w of [360, 390, 768, 820, 1024, 1280, 1440, 1920]) {
  await pg.setViewportSize({ width: w, height: w < 800 ? 844 : 900 });
  for (const [v, sel] of VIEW) {
    if (v.startsWith('course/')) { await tab('courses', '[data-edit]'); await pg.click(`[data-edit="${C1}"]`); } else if (v === 'task') { await tab('tasks', '#newa'); await pg.locator('[data-aedit]').first().click(); } else if (v === 'students1') { await tab('students', '#cs'); await pg.selectOption('#cs', C1); } else await tab(v, 'main > *');
    await pg.waitForSelector(sel, { state: 'attached' }); await pg.waitForTimeout(80);
    const r = await pg.evaluate(() => ({ over: document.documentElement.scrollWidth - innerWidth, off: [...document.querySelectorAll('main td.nw:last-child .btn')].filter((x) => x.offsetParent && innerWidth <= 900 && x.getBoundingClientRect().right > innerWidth).length, sort: [...document.querySelectorAll('tr[data-l]')].map((t) => ['sort', 'title'].map((k) => { const i = t.querySelector('[data-f=' + k + ']'), c = getComputedStyle(i); return i.getBoundingClientRect().width - parseFloat(c.paddingLeft) - parseFloat(c.paddingRight) - 2; })).filter(([s, n]) => s < 20 || n < 150).length, cover: innerWidth < 768 ? [...document.querySelectorAll('tr[data-l] input:not([type=checkbox])')].filter((i) => { i.scrollIntoView({ block: 'center' }); const q = i.getBoundingClientRect(); return document.elementFromPoint(q.right - 4, q.top + q.height / 2) !== i; }).length : 0 }));
    if (r.over > 0 || r.off || r.sort || r.cover) bad.push([w, v, r]);
    if (w === 390 || w === 1440 || w === 1024) await pg.screenshot({ path: path.join(out, `f2-${w}-${v.replace(/\/.*/, '')}.png`), fullPage: true });
  }
}
assert.deepEqual(bad, []);
assert.deepEqual(errs, []);
await b.close();
console.log('✓ 관리 화면 점검 통과(8개 폭 · ' + VIEW.length + '개 화면)');
