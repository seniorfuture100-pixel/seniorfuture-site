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
  await open('#/certificates', '.lms-cert');
  // 가로 넘침 없음
  assert.ok(await pg.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), tag + ' 가로 넘침');
  assert.deepEqual(errs, []);

  // 로그인 안 한 손님
  await pg.goto(B + '/guest'); await pg.waitForSelector('.lms-empty');
  assert.match(await pg.locator('.lms-empty').innerText(), /로그인이 필요합니다/);
  await shot('6-guest');
  await ctx.close();
}

// 관리자 화면
const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } });
const pg = await ctx.newPage();
const errs = []; pg.on('pageerror', (e) => errs.push(e.message));
await pg.goto(B + '/admin/?api=/api');
await pg.fill('#pw', 'dev-admin'); await pg.click('#login button');
await pg.waitForSelector('.phead');                                // 첫 화면 = 대시보드
await pg.screenshot({ path: path.join(out, 'lms-admin-0-dash.png'), fullPage: true });
await pg.click('[data-tab=courses]'); await pg.waitForSelector('[data-edit]');
await pg.screenshot({ path: path.join(out, 'lms-admin-1-courses.png'), fullPage: true });
await pg.locator('[data-edit]').first().click(); await pg.waitForSelector('#cf');
// 공개 상태 띠·공개 버튼 3개·화면 안 레슨 추가
assert.match(await pg.locator('#pubbar').innerText(), /공개 중|비공개|공개 예약/); assert.equal(await pg.locator('[data-pub]').count(), 3);
const nl0 = await pg.locator('tr[data-l]').count(); await pg.click('#addl'); await pg.fill('#nl_t', '화면 안 레슨 추가 시험'); await pg.click('#lform button.main'); await pg.waitForFunction((k) => document.querySelectorAll('tr[data-l]').length === k + 1, nl0);
await pg.screenshot({ path: path.join(out, 'lms-admin-2-course.png'), fullPage: true });
// 런런과 같은 운영 기능: 노출 섹션 저장 → 손님 목록에 묶음 제목, 레슨 끌어서 순서 바꾸기, 설정(운영진·수료증 틀)
await pg.fill('#section', '추천 강좌'); await pg.click('#cf button.main'); await pg.waitForSelector('.msg');
const sp = await ctx.newPage(); await sp.goto(B + '/#/courses'); await sp.waitForSelector('.lms-sec');
assert.match(await sp.locator('.lms-sec .lms-h2').first().innerText(), /추천 강좌/);
await sp.screenshot({ path: path.join(out, 'lms-pc-9-sections.png'), fullPage: true }); await sp.close();
await pg.fill('#section', ''); await pg.click('#cf button.main'); await pg.waitForSelector('.msg');
const first = () => pg.locator('tr[data-l] [data-f=title]').first().inputValue();
const before = await first();
await pg.locator('tr[data-l]').nth(1).dragTo(pg.locator('tr[data-l]').nth(0), { targetPosition: { x: 20, y: 5 } });
await pg.waitForFunction((t) => { const i = document.querySelector('tr[data-l] [data-f=title]'); return i && i.value !== t; }, before);
await pg.locator('tr[data-l]').nth(1).dragTo(pg.locator('tr[data-l]').nth(0), { targetPosition: { x: 20, y: 5 } }); // 되돌려 놓기
await pg.waitForFunction((t) => { const i = document.querySelector('tr[data-l] [data-f=title]'); return i && i.value === t; }, before);
// 영상 라이브러리: 파일 고르기 → 가짜 Vimeo 로 tus 전송 → 목록에 '재생 가능' → 레슨 영상 칸에서 골라 저장하면 길이도 채워져요
await pg.click('[data-tab=videos]'); await pg.waitForSelector('#vf', { state: 'attached' });
await pg.setInputFiles('#vf', { name: '3강 시니어 창업 사례.mp4', mimeType: 'video/mp4', buffer: Buffer.alloc(200000, 1) });
await pg.waitForSelector('#ups >> text=전송 완료');
await pg.waitForSelector('td >> text=3강 시니어 창업 사례'); await pg.waitForSelector('.chip.on >> text=재생 가능');
await pg.screenshot({ path: path.join(out, 'lms-admin-6-videos.png'), fullPage: true });
const vid = await pg.locator('tbody tr td:nth-child(3)').first().innerText();
await pg.click('[data-tab=courses]'); await pg.locator('[data-edit]').first().click(); await pg.waitForSelector('#cf');
assert.equal(await pg.locator('#vids option[value="' + vid + '"]').count(), 1);
await pg.locator('tr[data-l] [data-f=vimeo]').first().fill(vid); await pg.locator('tr[data-l] [data-save]').first().click();
await pg.waitForFunction((v) => { const i = document.querySelector('tr[data-l] [data-f=vimeo]'); return i && i.value === v && i.closest('td').innerText.includes('1분'); }, vid);
await pg.click('[data-tab=staff]'); await pg.waitForSelector('#sadd');
await pg.click('#sadd'); await pg.fill('#scode', '김시'); await pg.click('#sgo'); await pg.click('#sfind [data-pick]'); await pg.check('[name=sc]'); await pg.fill('#scoh', '12기'); await pg.click('#syes'); await pg.waitForSelector('[data-del]'); // 런런과 같은 순서: 강사 추가 → 회원 검색 → 고르기 → 지정
await pg.click('#sperm'); await pg.waitForSelector('#pdlg[open]'); await pg.click('#pno');
await pg.screenshot({ path: path.join(out, 'lms-admin-5-settings.png'), fullPage: true });
pg.once('dialog', (d) => d.accept()); await pg.click('[data-del]'); await pg.waitForFunction(() => !document.querySelector('[data-del]') && document.querySelector('#sadd'));
await pg.click('[data-tab=students]'); await pg.waitForSelector('#ef', { state: 'attached' });
await pg.screenshot({ path: path.join(out, 'lms-admin-3-students.png'), fullPage: true });
await pg.click('[data-tab=qa]'); await pg.waitForSelector('#st'); await pg.click('[data-tab=comments]'); await pg.waitForSelector('#st');
await pg.click('[data-tab=tasks]'); await pg.waitForSelector('[data-s=passed]');
await pg.fill('#fq', '없는검색어zz'); if (await pg.locator('tbody tr:not([hidden])').count()) throw new Error('목록 검색이 줄을 숨기지 않아요'); // 런런처럼 목록 검색
await pg.fill('#fq', ''); if (!(await pg.locator('tbody tr:not([hidden])').count())) throw new Error('검색을 지워도 줄이 안 돌아와요');
const [fw] = await Promise.all([ctx.waitForEvent('page'), pg.locator('[data-file]').first().click()]); await fw.waitForURL(/dev-upload\/tasks\//); await fw.close(); // 올린 파일 보기
await pg.screenshot({ path: path.join(out, 'lms-admin-4-tasks.png'), fullPage: true });
// 런런과 같은 「과제 생성」 화면: 문제 카드(객관식·주관식) → 만점 자동 → 임시저장 → 과제 목록에서 [편집] → 출제
await pg.click('#newa'); await pg.waitForSelector('#qbox [data-add=choice]'); await pg.click('[data-add=choice]'); await pg.click('[data-add=short]');
await pg.fill('#q0', '화면 시험 객관식'); await pg.fill('[data-q="0"] [data-opt="0"]', '가'); await pg.fill('[data-q="0"] [data-opt="1"]', '나'); await pg.check('[data-q="0"] [data-ans="1"]'); await pg.fill('#qp0', '10');
await pg.fill('#q1', '화면 시험 주관식'); await pg.fill('#qa1', '답'); await pg.fill('#qp1', '5'); assert.equal(await pg.inputValue('#t_total'), '15점');
await pg.fill('#t_title', '화면에서 만든 과제'); await pg.selectOption('#t_course', { index: 1 }); await pg.click('#t_draft');
const trow = pg.locator('tr', { hasText: '화면에서 만든 과제' }).first(); await trow.waitFor(); assert.match(await trow.innerText(), /출제 중/);
await trow.locator('[data-aedit]').click(); await pg.waitForSelector('[data-q="1"]'); assert.equal(await pg.isChecked('[data-q="0"] [data-ans="1"]'), true); await pg.click('#t_pub');
await pg.locator('tr', { hasText: '화면에서 만든 과제' }).first().waitFor(); assert.match(await pg.locator('tr', { hasText: '화면에서 만든 과제' }).first().innerText(), /출제 완료/);
await pg.click('[data-tab=events]'); await pg.waitForSelector('#imc');
// 12/6 런런과 같게: 왼쪽 메뉴 4묶음 14개 + 새 화면(노출·자료·그룹·환경설정·수료증 템플릿), 손님 화면 반영
assert.deepEqual(await pg.locator('#nav h2').allInnerTexts(), ['콘텐츠 관리', '회원', '소통', '설정']);
assert.equal(await pg.locator('#nav [data-tab]').count(), 14);
await pg.click('[data-tab=expose]'); await pg.waitForSelector('#xprev');
await pg.click('[data-tab=materials]'); await pg.waitForSelector('#cs'); await pg.selectOption('#cs', { index: 1 }); await pg.waitForSelector('#mf');
await pg.fill('#mt', '점검 자료'); await pg.setInputFiles('#mfile', { name: 'a.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') }); await pg.click('#mf button'); await pg.waitForSelector('[data-file^="materials/"]');
await pg.screenshot({ path: path.join(out, 'lms-admin-7-materials.png'), fullPage: true });
await pg.click('[data-tab=groups]'); await pg.waitForSelector('#gf'); await pg.fill('#gcode', 'gtest1'); await pg.selectOption('#cs', C2); pg.once('dialog', (d) => d.accept()); await pg.click('#gf button'); await pg.waitForSelector('[data-ung=gtest1]');
await pg.screenshot({ path: path.join(out, 'lms-admin-8-groups.png'), fullPage: true });
await pg.click('[data-ung=gtest1]'); await pg.waitForFunction(() => document.querySelector('#gf') && !document.querySelector('[data-c]'));
// 12/7 런런 대조: 화면 안 창(새 그룹·글자 수) · 카테고리 추가 · 강의 첨부 자료 · 영상 거르기·정렬 · 수강생 회원 기준 목록
await pg.click('#gnew'); await pg.fill('#ask0', '화면 시험 그룹'); await pg.fill('#ask1', '설명'); assert.equal(await pg.innerText('#ask1_n'), '2/100'); await pg.click('dialog.dlg .main'); await pg.waitForSelector('[data-gm]');
await pg.click('[data-gm]'); await pg.waitForSelector('#gm_q');
await pg.click('[data-tab=courses]'); await pg.click('#catadd'); await pg.fill('#ask0', '시험 분류'); await pg.click('dialog.dlg .main'); await pg.waitForSelector('[data-cat="시험 분류"]');
await pg.click('[data-cat=""]'); await pg.waitForSelector('[data-trash]'); await pg.click('[data-edit]'); await pg.waitForSelector('[data-lmat]'); await pg.click('[data-lmat]'); await pg.fill('#lm_n', '1강 자료'); await pg.fill('#lm_u', 'https://example.com/x'); await pg.click('#lmf .main');
await pg.waitForFunction(() => /첨부 자료 1/.test((document.querySelector('[data-lmat]') || {}).textContent || ''));
await pg.fill('#co_new', '1기'); await pg.click('#co_add'); await pg.waitForSelector('[data-codel="1기"]');
await pg.click('[data-tab=videos]'); await pg.waitForSelector('#vfl'); await pg.selectOption('#vfl', 'unused'); await pg.waitForSelector('#vso');
await pg.click('[data-tab=students]'); await pg.waitForSelector('[data-mrow]'); await pg.click('[data-mrow]'); await pg.waitForSelector('[data-goc]'); await pg.click('[data-goc]'); await pg.waitForSelector('[data-ck]');
await pg.click('[data-ck]'); await pg.fill('#ask0', '1기'); await pg.click('dialog.dlg .main'); await pg.waitForFunction(() => /1기/.test((document.querySelector('[data-ck]') || {}).textContent || ''));
await pg.screenshot({ path: path.join(out, 'lms-admin-9-students-course.png'), fullPage: true });
await pg.click('[data-tab=settings]'); await pg.waitForSelector('#thf'); await pg.click('label:has([name=th][value=green])'); await pg.click('[data-w="1200"]'); assert.equal(await pg.inputValue('#thw'), '1200'); await pg.click('[data-w=""]'); await pg.click('[form=thf]'); await pg.waitForSelector('.msg');
await pg.screenshot({ path: path.join(out, 'lms-admin-9-settings.png'), fullPage: true });
await pg.click('[data-tab=cert]'); await pg.waitForSelector('#pv'); await pg.click('label:has([name=tp][value=C])'); assert.match(await pg.locator('#pv').getAttribute('class'), /C/); await pg.click('#creset'); assert.match(await pg.locator('#pv').getAttribute('class'), /A/); await pg.click('label:has([name=tp][value=C])'); await pg.click('[form=tf]');
await pg.screenshot({ path: path.join(out, 'lms-admin-10-cert.png'), fullPage: true });
await pg.goto(B + '/#/courses/' + C1); await pg.waitForSelector('.lms-files a[data-file]');
await pg.waitForFunction(() => document.getElementById('sf-lms-app').style.getPropertyValue('--o') === '#0a7a4b'); // 테마 색이 손님 화면에
const [dl] = await Promise.all([pg.waitForEvent('download'), pg.click('.lms-files a[data-file]')]); assert.equal(dl.suggestedFilename(), '점검 자료.pdf'); // 올린 자료는 새 창 없이 원래 이름으로 받아요(런런과 같음)
await pg.goto(B + '/shop_view/?idx=103'); await pg.waitForSelector('.buy_btns .lms-go');                   // 상품 화면: 수강 중이면 [수강하기]만
assert.equal(await pg.locator('._btn_buy').isVisible(), false);
// 런런처럼 [새 강좌]는 바로 편집 화면: 이름·상품을 적고 저장하면 그때 만들어져요
await pg.goto(B + '/admin/?api=/api'); await pg.click('[data-tab=courses]'); await pg.click('#new'); await pg.waitForSelector('#drop');
assert.equal(await pg.locator('#pubbar').count(), 0); await pg.fill('#title', '새 강좌 화면 시험'); await pg.click('#o_cert'); await pg.click('#cf button.main'); await pg.waitForSelector('#pubbar');
assert.equal(await pg.inputValue('#title'), '새 강좌 화면 시험'); assert.equal(await pg.isChecked('#o_cert'), false); assert.match(await pg.locator('#pubbar').innerText(), /비공개/);
assert.deepEqual(errs, []);
await b.close();
console.log('✓ 화면 점검 통과');
