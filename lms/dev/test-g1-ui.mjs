// 12/26 합치기(G1) 화면 시험: 강의 아래 탭·사진·링크 3개·설문·이메일 본인 확인·수료증 그림·개강 전·지운 글 되살리기. 새로 켠 시험 서버에서  node lms/dev/test-g1-ui.mjs [캡처 폴더]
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
    const ctx = await b.newContext({ viewport: { width: w, height: 844 }, isMobile: w === 390, hasTouch: w === 390 }), pg = await ctx.newPage(), errs = [];
    pg.setDefaultTimeout(8000); pg.on('pageerror', (e) => errs.push(e.message));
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

    // 탭: PC 는 한 칸만 보이고(휴대폰은 접는 칸), 쓰던 글이 남아요
    const tab = (k) => pg.locator('[data-panel=' + k + ']:visible').click(), ok = async (t) => { await pg.locator('.lms-win', { hasText: t }).waitFor(); await pg.click('.lms-win [data-act=winclose]'); await pg.waitForSelector('.lms-win', { state: 'detached' }); };
    task = await newTask({ title: '링크 과제 ' + tag, kind: 'link', published: true, opts: { questions: [], photos: 2, lesson_id: L(1) } });
    await open('#/learn/' + C1 + '/' + L(1), '.lms-video'); await pg.locator('.lms-taskrow', { hasText: '링크 과제 ' + tag }).waitFor({ state: 'attached' }); if (tag === 'pc') assert.equal(await pg.locator('[data-box]:visible').count(), 1);
    await tab('qa'); await pg.fill('#lms-in-qa', '쓰던 글'); await tab('comment'); if (tag === 'pc') { assert.equal(await pg.locator('[data-box]:visible').count(), 1); await tab('qa'); } assert.equal(await pg.inputValue('#lms-in-qa'), '쓰던 글');
    // 사진 붙인 질문 → 사진이 바로 보임 → ⋯ 에서 고치기
    await pg.locator('[data-kind=qa] input[type=file]').setInputFiles([PNG, PNG]); assert.match(await pg.locator('[data-kind=qa] .lms-photo').innerText(), /사진 2\/3장/);
    await wide('질문 칸'); await pg.click('[data-kind=qa] [type=submit]'); await ok('등록했습니다'); await pg.locator('[data-kind=qa] .lms-photo').getByText('사진 0/3장').waitFor();
    await pg.waitForFunction(() => document.querySelectorAll('[data-box=qa] .lms-qa:first-child .lms-pic img').length === 2);
    await pg.locator('[data-box=qa] [data-act=menu]').first().click(); await pg.locator('[data-box=qa] [data-act=cedit]:visible').click(); await pg.fill('.lms-edit textarea', '고친 질문'); await pg.click('.lms-edit [type=submit]'); await pg.locator('[data-box=qa] .lms-post__t', { hasText: '고친 질문' }).first().waitFor(); await ok('고쳤습니다'); await shot('qa');
    await pg.locator('[data-kind=qa] input[type=file]').setInputFiles([PNG, PNG, PNG, PNG]); await pg.getByText('사진은 3장까지 첨부할 수 있습니다.').waitFor(); assert.match(await pg.locator('[data-kind=qa] .lms-photo').innerText(), /사진 3\/3장/);
    // 과제 줄을 누르면 과제 화면. 링크 3개
    await tab('task'); await pg.locator('.lms-taskrow', { hasText: '링크 과제 ' + tag }).click(); await pg.waitForSelector('.lms-taskform'); const add = pg.locator('[data-act=addlink]:visible'); while (await add.count()) await add.click();
    for (const i of [0, 1, 2]) await pg.locator('[data-f=link]').nth(i).fill('example.com/' + tag + i);
    const send = async () => { await pg.click('.lms-tp__go'); await pg.click('[data-act=wingo]'); };
    await wide('과제'); await send(); await ok('과제를 제출했습니다'); await shot('task'); assert.match(await pg.innerText('.lms-tp__go'), /수정해서 다시 제출하기/); assert.equal(await pg.locator('[data-f=link]').nth(2).inputValue(), 'https://example.com/' + tag + 2);
    // 설문형: 점수가 없고 한 번만 응답해요
    await adm('PATCH', '/assignments/' + task.id, { published: false }); task = await newTask({ title: '설문 ' + tag, kind: 'survey', published: true, opts: { questions: [{ type: 'choice', q: '좋았나요', options: ['네', '아니요'] }] } });
    await open('#/assignments/' + task.id, '.lms-tq'); assert.doesNotMatch(await pg.locator('.lms-taskform').innerText(), /만점|링크/); await pg.locator('.lms-tq input').first().check(); await send(); await pg.waitForSelector('.lms-win [data-act=winclose]'); await pg.click('.lms-win [data-act=winclose]'); await pg.waitForSelector('.lms-tp >> text=응답 완료'); assert.equal(await pg.locator('.lms-tp__go').count(), 0); await adm('PATCH', '/assignments/' + task.id, { published: false });
    // 개강 전 → 언제부터인지, 상품 화면도 구매 대신 안내
    await adm('PATCH', '/courses/' + C2, { cohort: '1기', opts: { cohorts: ['1기'], periods: [{ cohort: '1기', start: day(3), end: day(9) }] } });
    let en = (await adm('GET', '/enrollments?course=' + C2))[0]; if (!en) en = await adm('POST', '/enrollments', { member_code: MEMBER, course_id: C2 }); else await adm('PATCH', '/enrollments/' + en.id, { status: 'active', cohort: '1기' });
    await open('#/learn/' + C2 + '/' + L(4), '.lms-locked'); assert.match(await pg.locator('.lms-locked').innerText(), /부터 수강할 수 있습니다/); await shot('before');
    await open('#/my', '.lms-wait'); assert.match(await pg.locator('.lms-wait').innerText(), /개강 예정/);
    await pg.goto(B + '/shop_view/?idx=82'); await pg.waitForSelector('.lms-go'); assert.match(await pg.locator('.lms-go').innerText(), /개강 예정/); assert.equal(await pg.locator('._btn_buy').isVisible(), false);
    // 관리자가 제외하면 까닭이 보이고 메모는 안 보여요
    await adm('PATCH', '/enrollments/' + en.id, { status: 'canceled', reason: '비밀메모' }); await open('#/courses/' + C2, '.lms-lock'); assert.match(await pg.locator('.lms-locked').innerText(), /수강 등록이 해제됐어요/); assert.doesNotMatch(await pg.content(), /비밀메모/);
    // 수료증 그림 저장
    if (tag === 'pc') { await adm('PATCH', '/config', { rules: { certRequest: true } }); for (const n of [1, 2, 3]) await req('POST', '/student/progress', { lessonId: L(n), watched: 62, position: 62 }, tok); await req('POST', '/student/courses/' + C1 + '/quiz', { answers: [0, 0] }, tok); }
    await open('#/certificates', '.lms-cert'); if (tag === 'pc') { await pg.click('[data-act=issue]'); await pg.waitForSelector('.lms-win'); await pg.click('.lms-win [data-act=winclose]'); } await pg.click('[data-act=cert]'); await wide('수료증'); const [dl] = await Promise.all([pg.waitForEvent('download'), pg.click('[data-act=certpng]')]); assert.match(dl.suggestedFilename(), /\.png$/); if (out) await dl.saveAs(out + '/g1-' + tag + '-cert.png');
    assert.deepEqual(errs, []); await ctx.close();
  }

  // 관리 화면: 지운 글 되살리기(다른 칸은 test-ui.mjs·test-admin1226.mjs, 진도 초기화·기수·그룹 확인은 test-g1.mjs·test-g2.mjs 가 봐요)
  const pg = await b.newPage({ viewport: { width: 1280, height: 900 } }), errs = [];
  pg.setDefaultTimeout(8000); pg.on('pageerror', (e) => errs.push(e.message));
  const q = (await adm('GET', '/comments')).find((c) => c.kind === 'qa'); await adm('POST', '/comments/' + q.id + '/delete', {});
  await pg.goto(B + '/admin/?api=/api'); await pg.fill('#pw', 'dev-admin'); await pg.click('#login button'); await pg.waitForSelector('.dsite'); await pg.click('#nav [data-tab=qa]');
  await pg.click('#pgone'); await pg.locator('dialog button[value="' + q.id + '"]').click(); await pg.locator('.msg', { hasText: '되살렸습니다' }).waitFor(); assert.ok((await adm('GET', '/comments')).some((c) => c.id === q.id && c.hidden));
  assert.deepEqual(errs, []);
  console.log('✓ 합치기(G1) 화면 통과');
} finally { await b.close(); }