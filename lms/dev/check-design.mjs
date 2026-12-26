// 런런 UI 기록(docs/런런-베타/런런-UIUX-설계-1105.md 3절 '시니어퓨처 적용' 값)과 우리 화면의 실제 값을 재서 비교해요.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW_PATH);
const B = process.env.LMS_URL || 'http://localhost:4610', C1 = '11111111-1111-4111-8111-111111111111', L2 = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000002';
const b = await chromium.launch({ channel: 'chrome' });
const rows = [];
for (const [w, h, tag] of [[1280, 900, 'PC'], [375, 812, '휴대폰']]) {
  const pg = await (await b.newContext({ viewport: { width: w, height: h } })).newPage();
  const css = (sel, prop) => pg.evaluate(([s, p]) => { const e = document.querySelector(s); return e ? getComputedStyle(e)[p] : '없음'; }, [sel, prop]);
  const box = (sel) => pg.evaluate((s) => { const e = document.querySelector(s); return e ? Math.round(e.getBoundingClientRect().height) : -1; }, sel);
  const add = (name, want, got) => rows.push([tag, name, want, got, String(got).replace(/\s/g, '') === String(want).replace(/\s/g, '') ? '같음' : '다름']);
  await pg.goto(B + '/#/my'); await pg.waitForSelector('.lms-mycard');
  add('위 메뉴 글자', '16px', await css('.lms-gnb__link', 'fontSize'));
  add('위 메뉴 지금 칸 굵기', '700', await css('.lms-gnb__link.is-active', 'fontWeight'));
  add('화면 제목', '24px', await css('.lms-h1', 'fontSize'));
  add('카드 제목', '18px', await css('.lms-card__title', 'fontSize'));
  add('맨 위 버튼 높이', 48, await box('.lms-mycard .lms-btn'));
  add('맨 위 버튼 색(주황)', 'rgb(255,111,15)', await css('.lms-mycard .lms-btn--main', 'backgroundColor'));
  add('진도 막대 두께', 8, await box('.lms-bar'));
  add('글자색', 'rgb(33,33,36)', await css('.lms-h1', 'color'));
  add('보조 글자색', 'rgb(85,93,109)', await css('.lms-meta', 'color'));
  add('글꼴 첫째', 'Pretendard', (await css('#sf-lms-app', 'fontFamily')).split(',')[0].replace(/"/g, '').replace(' Variable', ''));
  const small = await pg.evaluate(() => Math.min(...[...document.querySelectorAll('#sf-lms-app *')].filter((e) => e.children.length === 0 && e.textContent.trim() && e.getClientRects().length).map((e) => parseFloat(getComputedStyle(e).fontSize))));
  rows.push([tag, '가장 작은 글자(내 학습)', '13px 이상', small + 'px', small >= 13 ? '같음' : '다름']);
  await pg.goto(B + '/#/learn/' + C1 + '/' + L2); await pg.waitForSelector('.lms-video');
  add('레슨 제목', '22px', await css('.lms-lesson-title', 'fontSize'));
  const small2 = await pg.evaluate(() => Math.min(...[...document.querySelectorAll('#sf-lms-app *')].filter((e) => e.children.length === 0 && e.textContent.trim() && e.getClientRects().length).map((e) => parseFloat(getComputedStyle(e).fontSize))));
  rows.push([tag, '가장 작은 글자(레슨)', '13px 이상', small2 + 'px', small2 >= 13 ? '같음' : '다름']);
  const tap = await pg.evaluate(() => Math.min(...[...document.querySelectorAll('#sf-lms-app a.lms-btn, #sf-lms-app button, #sf-lms-app .lms-gnb__link, #sf-lms-app .lms-lesson')].filter((e) => e.getClientRects().length).map((e) => Math.round(e.getBoundingClientRect().height))));
  rows.push([tag, '누르는 곳 최소 높이', '44px 이상', tap + 'px', tap >= 44 ? '같음' : '다름']);
}
await b.close();
for (const r of rows) console.log(r.join(' | '));
console.log(rows.filter((r) => r[4] === '다름').length + '개 다름 / ' + rows.length + '개');
