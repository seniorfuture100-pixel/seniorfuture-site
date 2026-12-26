// 12/26 합치기(G1) 화면 시험: 강의 아래 탭·사진·링크 3개·설문·이메일 본인 확인·수료증 그림·기수 기간·지운 글. 새로 켠 시험 서버에서  node lms/dev/test-g1-ui.mjs [캡처 폴더]
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(process.env.PW_PATH || 'playwright');
const B = process.env.LMS_URL || 'http://localhost:4610', out = process.argv[2];
const C1 = '11111111-1111-4111-8111-111111111111', C2 = '22222222-2222-4222-8222-222222222222', TASK = 'bbbbbbbb-bbbb-4bbb-8bbb-000000000001', L = (n) => 'aaaaaaaa-aaaa-4aaa-8aaa-00000000000' + n;
const PNG = { name: 'p.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64') };
const req = async (m, p, body, t) => { const r = await fetch(B + '/api' + p, { method: m, headers: { 'content-type': 'application/json', authorization: 'Bearer ' + t }, body: body && JSON.stringify(body) }), d = await r.json(); assert.ok(r.ok, m + ' ' + p + ' ' + r.status + ' ' + d.error); return d; };
const adm = (m, p, body) => req(m, '/admin' + p, body, 'dev-admin');
const MEMBER = 'm20261205testmember001', day = (n) => new Date(Date.now() + 9 * 3600e3 + n * 864e5).toISOString().slice(0, 10);
await adm('PATCH', '/assignments/' + TASK, { published: false }); // 폭마다 새 과제로 시험해요
let task; const newTask = async (x) => { const a = await adm('POST', '/courses/' + C1 + '/assignments', { title: x.title }); return adm('PATCH', '/assignments/' + a.id, x); };
const tok = (await req('POST', '/auth/session', { memberCode: MEMBER })).token;
const b = await chromium.launch({ channel: 'chrome' });
try {
  for (const [w, tag] of [[1280, 'pc'], [390, 'm']]) {
    const ctx = await b.newContext({ viewport: { width: w, height: 844 }, isMobile: w === 390, hasTouch: w === 390 }), pg = await ctx.newPage(), errs = [], dlg = [];
    pg.setDefaultTimeout(8000); pg.on('pageerror', (e) => errs.push(e.message)); pg.on('dialog', (d) => { dlg.push(d.message()); d.accept(); });
    const shot = (n) => out && pg.screenshot({ path: out + '/g1-' + tag + '-' + n + '.png', fullPage: true });
    const open = async (hash, sel) => { await pg.goto(B + '/' + hash); await pg.reload(); await pg.waitForSelector(sel); };
    const wide = async (n) => assert.ok(await pg.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 0, tag + ' ' + n + ' 가로 넘침');

    // 이메일 본인 확인: 서버가 요구할 때만 뜨고, 맞는 번호를 넣으면 보려던 화면이 열려요(인증 도구와 서버 답만 흉내)
    const mock = await b.newContext({ viewport: { width: w, height: 844 } }), mp = await mock.newPage();
    await mp.route('**/web/sf-lms.js', async (r) => { const x = await r.fetch(); await r.fulfill({ response: x, body: "SF_LMS.auth={getSession:async()=>({data:{}}),signInWithOtp:async()=>({}),verifyOtp:async(x)=>x.token==='123456'?{data:{session:{access_token:'ok'}}}:{error:{}}};" + await x.text() }); });
    await mp.route('**/api/auth/session', (r) => (r.request().postDataJSON().proof === 'ok' ? r.continue() : r.fulfill({ status: 401, json: { error: '본인 확인이 필요해요', auth: 'imweb-email' } })));
    await mp.goto(B + '/#/courses'); await mp.waitForSelector('.lms-auth'); assert.equal(await mp.locator('.lms-auth [type=text]').isVisible(), false);
    await mp.fill('.lms-auth [type=email]', 'test@example.com'); await mp.click('.lms-auth [type=submit]'); await mp.fill('.lms-auth [type=text]', '111111'); await mp.click('.lms-auth [type=submit]'); await mp.getByText('인증하지 못했어요').waitFor();
    if (out) await mp.screenshot({ path: out + '/g1-' + tag + '-auth.png' });
    await mp.fill('.lms-auth [type=text]', '123456'); await mp.click('.lms-auth [type=submit]'); await mp.waitForSelector('.lms-card'); await mock.close();

    // 로그인 전에도 테마 색이 나와요
    await adm('PATCH', '/config', { theme: { color: '#0a5c8f' } }); await pg.goto(B + '/guest'); await pg.waitForFunction(() => document.getElementById('sf-lms-app').style.getPropertyValue('--o') === '#0a5c8f'); await adm('PATCH', '/config', { theme: {} });

    // 탭: 한 칸만 보이고, 쓰던 글이 남아요
    task = await newTask({ title: '링크 과제 ' + tag, kind: 'link', published: true, opts: { questions: [], photos: 2 } });
    await open('#/learn/' + C1 + '/' + L(1), '[data-box=task] .lms-taskform'); assert.equal(await pg.locator('[data-box]:visible').count(), 1);
    await pg.click('[data-panel=qa]'); await pg.fill('#lms-in-qa', '쓰던 글'); await pg.click('[data-panel=task]'); await pg.click('[data-panel=qa]'); assert.equal(await pg.inputValue('#lms-in-qa'), '쓰던 글'); assert.equal(await pg.locator('[data-box]:visible').count(), 1);
    // 사진 붙인 질문 → 사진 보기 → 고치기(수정됨)
    await pg.locator('[data-kind=qa] input[type=file]').setInputFiles([PNG, PNG]); assert.match(await pg.locator('[data-kind=qa] .lms-photo').innerText(), /사진 2\/3장/);
    await wide('질문 칸'); await pg.click('[data-kind=qa] [type=submit]'); await pg.locator('[data-kind=qa] .lms-photo').getByText('사진 0/3장').waitFor(); await pg.waitForSelector('[data-box=qa] [data-act=pics]'); assert.match(await pg.locator('[data-panel=qa]').innerText(), /\(\d\)/);
    await pg.locator('[data-box=qa] [data-act=pics]').first().click(); await pg.waitForFunction(() => document.querySelectorAll('.lms-post__pics img').length === 2);
    await pg.locator('[data-box=qa] [data-act=cedit]').first().click(); await pg.fill('.lms-edit textarea', '고친 질문'); await pg.click('.lms-edit [type=submit]'); await pg.getByText('(수정됨)').first().waitFor(); await shot('qa');
    await pg.locator('[data-kind=qa] input[type=file]').setInputFiles([PNG, PNG, PNG, PNG]); await pg.fill('#lms-in-qa', '4장'); await pg.click('[data-kind=qa] [type=submit]'); await pg.waitForTimeout(200); assert.match(dlg.pop(), /3장까지/);
    // 링크 3개
    await pg.click('[data-panel=task]'); const add = pg.locator('[data-act=addlink]'); while (await add.count()) await add.click();
    for (const i of [0, 1, 2]) await pg.locator('[data-f=link]').nth(i).fill('example.com/' + tag + i);
    await shot('task'); await wide('과제 탭'); await pg.click('.lms-taskform [type=submit]'); await pg.waitForSelector('[data-box=task] .lms-task__ok'); assert.equal(await pg.locator('[data-f=link]').nth(2).inputValue(), 'https://example.com/' + tag + 2);
    // 설문형: 점수가 없고 다시 낼 수 있어요
    await adm('PATCH', '/assignments/' + task.id, { published: false }); task = await newTask({ title: '설문 ' + tag, kind: 'survey', published: true, opts: { questions: [{ type: 'choice', q: '좋았나요', options: ['네', '아니요'] }] } });
    await open('#/assignments', '.lms-tq'); assert.doesNotMatch(await pg.locator('.lms-task').innerText(), /점\)|만점|링크/); await pg.locator('.lms-tq input').first().check(); await pg.click('.lms-taskform [type=submit]'); await pg.waitForSelector('.lms-task__ok'); assert.equal(await pg.locator('.lms-taskform').count(), 1); await adm('PATCH', '/assignments/' + task.id, { published: false });
    // 개강 전 → 개강 예정, 상품 화면도 구매 대신 안내
    await adm('PATCH', '/courses/' + C2, { cohort: '1기', opts: { cohorts: ['1기'], periods: [{ cohort: '1기', start: day(3), end: day(9) }] } });
    let en = (await adm('GET', '/enrollments?course=' + C2))[0]; if (!en) en = await adm('POST', '/enrollments', { member_code: MEMBER, course_id: C2 }); else await adm('PATCH', '/enrollments/' + en.id, { status: 'active', cohort: '1기' });
    await open('#/learn/' + C2 + '/' + L(4), '.lms-locked'); assert.match(await pg.locator('.lms-locked').innerText(), /개강 예정/); await shot('before');
    await open('#/my', '.lms-mycard'); assert.match(await pg.locator('.lms-mylist').innerText(), /개강 예정/);
    await pg.goto(B + '/shop_view/?idx=82'); await pg.waitForSelector('.lms-go'); assert.match(await pg.locator('.lms-go').innerText(), /개강 예정/); assert.equal(await pg.locator('._btn_buy').isVisible(), false);
    // 관리자가 제외하면 까닭이 보이고 메모는 안 보여요
    await adm('PATCH', '/enrollments/' + en.id, { status: 'canceled', reason: '비밀메모' }); await open('#/courses/' + C2, '.lms-detail'); assert.match(await pg.locator('.lms-detail').innerText(), /수강 등록이 해제됐어요/); assert.doesNotMatch(await pg.content(), /비밀메모/);
    // 수료증 그림 저장
    if (tag === 'pc') { for (const n of [1, 2, 3]) await req('POST', '/student/progress', { lessonId: L(n), watched: 62, position: 62 }, tok); await req('POST', '/student/courses/' + C1 + '/quiz', { answers: [0, 0] }, tok); }
    await open('#/certificates', '[data-act=cert]'); await pg.click('[data-act=cert]'); await wide('수료증'); const [dl] = await Promise.all([pg.waitForEvent('download'), pg.click('[data-act=certpng]')]); assert.match(dl.suggestedFilename(), /\.png$/); if (out) await dl.saveAs(out + '/g1-' + tag + '-cert.png');
    assert.deepEqual(errs, []); await ctx.close();
  }

  // 관리 화면
  const pg = await b.newPage({ viewport: { width: 1280, height: 900 } }), errs = [], dlg = []; let accept = true;
  pg.setDefaultTimeout(8000); pg.on('pageerror', (e) => errs.push(e.message)); pg.on('dialog', (d) => { dlg.push(d.message()); accept ? d.accept() : d.dismiss(); });
  const shot = (n) => out && pg.screenshot({ path: out + '/g1-admin-' + n + '.png', fullPage: true }), said = (re) => pg.locator('.msg').filter({ hasText: re }).first().waitFor();
  const tab = async (k, sel) => { await pg.click('#nav [data-tab=' + k + ']'); await pg.waitForSelector(sel); };
  await pg.goto(B + '/admin/?api=/api'); await pg.fill('#pw', 'dev-admin'); await pg.click('#login button'); await pg.waitForSelector('.phead'); assert.match(await pg.locator('main').innerText(), /등록 \d+명 ㅣ 완료 \d+명/);
  // 기수 기간·옵션
  await tab('courses', '[data-edit]'); await pg.click('[data-edit="' + C2 + '"]'); await pg.waitForSelector('#cobox'); assert.equal(await pg.inputValue('[data-co="1기"] [data-f=start]'), day(3));
  await pg.fill('[data-co="1기"] [data-f=end]', day(1)); await pg.click('#co_save'); await said(/시작일과 종료일/);
  await pg.fill('[data-co="1기"] [data-f=end]', day(20)); await pg.fill('[data-co="1기"] [data-f=key]', 'A반'); await pg.click('#co_save'); await said(/저장했어요/); await pg.waitForSelector('#cobox');
  assert.deepEqual([await pg.inputValue('[data-co="1기"] [data-f=end]'), await pg.inputValue('[data-co="1기"] [data-f=key]')], [day(20), 'A반']); await shot('cohort');
  await pg.click('[data-codel="1기"]'); await pg.waitForSelector('#co_add'); await pg.waitForFunction(() => !document.getElementById('cobox')); assert.deepEqual((await adm('GET', '/courses')).find((c) => c.id === C2).opts.cohortRules, []);
  // 처음 보는 그룹: 물어본 뒤에만 저장
  await pg.fill('#product_no', ''); await pg.evaluate(() => { document.getElementById('groups').hidden = false; }); await pg.fill('#groups', 'g20269999'); accept = false; await pg.click('#cf .btn.main'); await said(/본 적 없는/); accept = true; await pg.click('#cf .btn.main'); await said(/수강생에게 보여요/); assert.match(dlg.pop(), /본 적 없는 그룹/); assert.deepEqual((await adm('GET', '/courses')).find((c) => c.id === C2).groups, ['g20269999']);
  // 수강생: 수료·점수 칸, 진도 초기화
  await tab('students', '#cs'); await pg.selectOption('#cs', C1); await pg.waitForSelector('[data-reset]'); assert.match(await pg.locator('main table').first().innerText(), /100%[\s\S]*100점/); await shot('students');
  await pg.click('[data-reset]'); await said(/되돌렸어요/); await pg.waitForFunction(() => /\b0%/.test(document.querySelector('main table').innerText));
  // 글: 답변 삭제, 지운 글 되살리기, 사진
  await tab('qa', '[data-ans]'); await pg.locator('[data-ans]').first().click(); await pg.fill('dialog textarea', '답변이에요'); await pg.click('dialog .main'); await pg.waitForSelector('[data-adel]'); await pg.click('[data-adel]'); await pg.waitForFunction(() => !document.querySelector('[data-adel]')); assert.equal(dlg.pop(), '답변을 삭제하시겠습니까?'); assert.ok(await pg.locator('[data-file]').count() >= 2);
  const n0 = await pg.locator('[data-del]').count(); await pg.locator('[data-del]').first().click(); await pg.waitForFunction((n) => document.querySelectorAll('[data-del]').length === n - 1, n0); await pg.selectOption('#st', 'gone'); await pg.waitForSelector('[data-res]'); await shot('gone'); await pg.locator('[data-res]').first().click(); await said(/되살렸어요/);
  // 설문형 과제 만들기
  await tab('tasks', '#newa'); assert.match(await pg.locator('main').innerText(), /응답 완료/); await pg.click('#newa'); await pg.waitForSelector('#t_title'); await pg.fill('#t_title', '화면 설문'); await pg.selectOption('#t_course', C1); await pg.click('[data-kind=survey]'); assert.equal(await pg.locator('#t_way').isVisible(), false); assert.equal(await pg.locator('#t_photos').isVisible(), false);
  await pg.click('[data-add=choice]'); assert.equal(await pg.locator('#qp0').isVisible(), false); await pg.fill('#q0', '만족했나요'); await pg.fill('[data-opt="0"]', '네'); await pg.fill('[data-opt="1"]', '아니요'); await shot('survey'); await pg.click('#t_pub'); await said(/출제했어요/); assert.ok((await adm('GET', '/courses')).find((c) => c.id === C1).assignments.some((a) => a.kind === 'survey' && a.title === '화면 설문'));
  await tab('events', '#osync'); await pg.click('#osync'); await said(/아임웹 연결이 먼저/); await shot('events');
  assert.deepEqual(errs, []);
  console.log('✓ 합치기(G1) 화면 통과');
} finally { await b.close(); }