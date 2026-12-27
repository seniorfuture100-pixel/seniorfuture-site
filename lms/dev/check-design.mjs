// 런런 실측값(2026-12-27, side-session-notes 의 D2 차이 목록·C 실측)과 우리 화면의 실제 값을 재서 비교해요. 다른 것이 있으면 실패(끝 코드 1)
//   LMS_URL=http://localhost:4610 PW_PATH=… node lms/dev/check-design.mjs   (새로 켠 시험 서버)
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW_PATH || 'playwright');
const B = process.env.LMS_URL || 'http://localhost:4610', C1 = '11111111-1111-4111-8111-111111111111', C2 = '22222222-2222-4222-8222-222222222222', L2 = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000002', TASK = 'bbbbbbbb-bbbb-4bbb-8bbb-000000000001';
const b = await chromium.launch({ channel: 'chrome' });
const rows = [];
for (const [w, h, tag] of [[1440, 900, 'PC'], [390, 844, '휴대폰']]) {
  const pg = await (await b.newContext({ viewport: { width: w, height: h } })).newPage(), pc = w > 767;
  const css = (sel, prop) => pg.evaluate(([s, p]) => { const e = document.querySelector(s); return e ? getComputedStyle(e)[p] : '없음'; }, [sel, prop]);
  const box = (sel, k) => pg.evaluate(([s, p]) => { const e = document.querySelector(s); return e ? Math.round(e.getBoundingClientRect()[p]) : -1; }, [sel, k || 'height']);
  const add = (name, want, got) => rows.push([tag, name, want, got, String(got).replace(/\s/g, '') === String(want).replace(/\s/g, '') ? '같음' : '다름']);
  const open = async (hash, wait) => { await pg.goto(B + '/' + hash); await pg.waitForSelector(wait); };
  await open('#/my', '.lms-mycard');
  add('위 메뉴 글자', pc ? '16px' : '14px', await css('.lms-gnb__link', 'fontSize'));
  add('위 메뉴 지금 칸 굵기', '700', await css('.lms-gnb__link.is-active', 'fontWeight'));
  add('위 메뉴 밑줄 두께', pc ? '6px' : '1px', await css('.lms-gnb__link.is-active span', 'borderBottomWidth'));
  add('위 메뉴 밑줄 색(주황)', 'rgb(255,111,15)', await css('.lms-gnb__link.is-active span', 'borderBottomColor'));
  add('화면 제목', '24px', await css('.lms-h1', 'fontSize'));
  add('화면 좌우 여백', pc ? '40px' : '16px', await css('#sf-lms-app', 'paddingLeft'));
  add('머리글 높이', pc ? 169 : 117, await box('.lms-pagehead')); // 고르기 상자가 있는 화면은 173
  add('카드 제목', '18px', await css('.lms-mycard .lms-card__title', 'fontSize'));
  add('카드 모서리', '12px', await css('.lms-mycard', 'borderRadius'));
  add('진도 막대 두께', 8, await box('.lms-bar'));
  add('글자색', 'rgb(33,33,36)', await css('.lms-h1', 'color'));
  add('글꼴 첫째', 'Pretendard', (await css('#sf-lms-app', 'fontFamily')).split(',')[0].replace(/"/g, '').replace(' Variable', ''));
  if (pc) add('숫자 상자 높이', 132, await box('.lms-nums li')); else { add('이어보기 버튼 높이', 48, await box('.lms-mycard .lms-btn')); add('이어보기 버튼 색(주황)', 'rgb(255,111,15)', await css('.lms-mycard .lms-btn--main', 'backgroundColor')); }
  await open('#/courses', '.lms-card');
  if (pc) add('검색 줄 높이', 56, await box('.lms-find'));
  add('강좌 카드 제목', '16px', await css('.lms-card .lms-card__title', 'fontSize'));
  add('강좌 카드 모서리', '12px', await css('.lms-card', 'borderRadius'));
  await open('#/courses/' + C2, '.lms-lock');
  add('잠김 상자 버튼 높이', 48, await box('.lms-lock .lms-btn--main')); add('잠김 상자 제목', '18px 700 28.8px', [await css('.lms-lock__t', 'fontSize'), await css('.lms-lock__t', 'fontWeight'), await css('.lms-lock__t', 'lineHeight')].join(' '));
  add('잠김 상자 설명', '15px 24px', [await css('.lms-lock', 'fontSize'), await css('.lms-lock', 'lineHeight')].join(' ')); add('잠김 상자 바탕·여백', 'rgb(242,243,246) 32px', [await css('.lms-locked', 'backgroundColor'), await css('.lms-lock', 'padding')].join(' ')); add('잠김 상자 비율(16:9 그대로)', '1.78', (await box('.lms-locked', 'width') / await box('.lms-locked')).toFixed(2));
  if (pc) { add('강좌 상세 머리글 높이', 141, await box('.lms-pagehead')); add('강좌 상세 왼쪽 비율', '0.634', (await box('.lms-learn__main', 'width') / (await box('.lms-learn__main', 'width') + await box('.lms-side', 'width'))).toFixed(3)); }
  await open('#/learn/' + C1 + '/' + L2, '.lms-video');
  if (pc) { add('커리큘럼 카드 높이', 106, await box('.lms-lesson')); add('커리큘럼 그림 폭', 135, await box('.lms-lesson__pic', 'width')); add('탭 높이', 40, await box('.lms-tabs button:not([hidden])')); }
  else { add('레슨 제목', '22px', await css('.lms-lesson-title', 'fontSize')); add('접는 칸 높이', 84, await box('.lms-fold__h button')); }
  await open('#/assignments', '.lms-taskcard');
  add('과제 카드 높이', 260, await box('.lms-taskcard')); add('과제 카드 버튼 높이', 48, await box('.lms-taskcard .lms-btn')); add('과제 카드 꼬리표', '14px', await css('.lms-taskcard .lms-chip', 'fontSize'));
  await open('#/assignments/' + TASK, '.lms-taskform');
  add('과제 상세 머리글 높이', pc ? 121 : 81, await box('.lms-pagehead'));
  add('제출 버튼 높이', 64, await box('.lms-tp__go')); add('제출 버튼 글자', '15px', await css('.lms-tp__go', 'fontSize')); add('제출 버튼 모서리', '8px', await css('.lms-tp__go', 'borderRadius'));
  if (pc) add('과제 왼쪽 칸 폭', 400, await box('.lms-tp', 'width'));
}
await b.close();
for (const r of rows) console.log(r.join(' | '));
const bad = rows.filter((r) => r[4] === '다름').length;
console.log(bad + '개 다름 / ' + rows.length + '개');
process.exit(bad ? 1 : 0);
