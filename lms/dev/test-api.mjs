// 서버 본체 자가 점검: node lms/dev/test-api.mjs
import assert from 'node:assert/strict';
import { handle, enrollByOrder, cancelByOrder } from '../server/app.mjs';
import { memoryStore } from '../server/memory-store.mjs';
import { ENV, MEMBER, seed } from './seed.mjs';
import { fakeVimeo } from './fake-vimeo.mjs';

const store = memoryStore(seed());
const call = async (method, path, body, token) => {
  const r = await handle(new Request('http://x' + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined }), ENV, store);
  return { status: r.status, data: await r.json() };
};
const C1 = '11111111-1111-4111-8111-111111111111', C2 = '22222222-2222-4222-8222-222222222222';
const L = (n) => 'aaaaaaaa-aaaa-4aaa-8aaa-00000000000' + n;

// 로그인 없이는 못 봐요
assert.equal((await call('GET', '/student/courses')).status, 401);
assert.equal((await call('POST', '/auth/session', { memberCode: 'x' })).status, 401);
const { token } = (await call('POST', '/auth/session', { memberCode: MEMBER })).data;
assert.ok(token);
assert.equal((await call('GET', '/student/courses', null, token + 'x')).status, 401); // 서명이 틀린 토큰

// 강좌 목록: 공개 강좌만. 영상 번호는 수강 중인 강좌의 미리보기(previewVideo) 한 칸에만 나가요
const list = (await call('GET', '/student/courses', null, token)).data;
assert.equal(list.length, 2);
assert.ok(list.every((c) => !JSON.stringify({ ...c, previewVideo: c.enrolled ? '' : c.previewVideo }).includes('76979871')));
const mine = (await call('GET', '/student/me/courses', null, token)).data;
assert.deepEqual(mine.map((c) => c.id), [C1]);
assert.equal(mine[0].percent, 33);
assert.equal(mine[0].resumeLessonId, L(2));
const detail = (await call('GET', '/student/courses/' + C1, null, token)).data;
assert.ok(!JSON.stringify({ ...detail, previewVideo: '' }).includes('76979871'));

// 수강 중인 레슨만 영상 번호를 받아요
assert.equal((await call('GET', '/student/lessons/' + L(2), null, token)).data.vimeoId, '76979871');
const locked = await call('GET', '/student/lessons/' + L(4), null, token);
assert.equal(locked.status, 403);
assert.equal(locked.data.productNo, 82);

// 진도: 건너뛰기(본 시간 10초)로는 완료 안 됨 → 90% 이상 보면 완료
assert.equal((await call('POST', '/student/progress', { lessonId: L(2), position: 60, watched: 10 }, token)).data.done, false);
assert.equal((await call('POST', '/student/progress', { lessonId: L(2), position: 60, watched: 56 }, token)).data.done, true);
assert.equal((await call('POST', '/student/progress', { lessonId: L(2), position: 5, watched: 5 }, token)).data.done, true); // 다시 봐도 완료 유지
assert.equal((await call('POST', '/student/progress', { lessonId: L(4), position: 5, watched: 5 }, token)).status, 403);

// 주문 → 등록(두 번 와도 한 번만) → 취소하면 잠김
const order = { orderNo: 'T-1', memberCode: MEMBER, productNos: [82, 999] };
assert.deepEqual(await enrollByOrder(store, order), ['상품 82: 등록', '상품 999: 연결된 강좌 없음']);
assert.deepEqual(await enrollByOrder(store, order), ['상품 82: 이미 등록됨', '상품 999: 연결된 강좌 없음']);
assert.equal((await call('GET', '/student/lessons/' + L(4), null, token)).status, 200);
assert.equal(await cancelByOrder(store, 'T-1'), '1건 제외');
assert.equal((await call('GET', '/student/lessons/' + L(4), null, token)).status, 403);

// 기간이 끝난 수강은 정기 점검에서 닫혀요
store.db.enrollments.push({ id: 'old', member_code: MEMBER, course_id: C2, status: 'active', starts_at: '2026-01-01T00:00:00Z', ends_at: '2026-02-01T00:00:00Z', order_no: 'T-2', source: 'order', created_at: '2026-01-01T00:00:00Z' });
assert.equal((await call('GET', '/student/lessons/' + L(4), null, token)).status, 403);
assert.equal((await call('POST', '/cron/sync', {}, 'dev-cron')).data.expired, 1);

// 댓글·Q&A
assert.equal((await call('POST', '/student/lessons/' + L(2) + '/comments', { body: '잘 봤어요', kind: 'qa' }, token)).data[0].name, '김*험');
assert.equal((await call('GET', '/student/qna', null, token)).data.length, 1);

// 관리자: 토큰 없으면 거절, 강좌·레슨 만들기, 손으로 등록·제외
assert.equal((await call('GET', '/admin/courses')).status, 401);
const nc = (await call('POST', '/admin/courses', { title: '새 강좌', product_no: '105', days: '7', published: true }, 'dev-admin')).data;
const nl = (await call('POST', '/admin/courses/' + nc.id + '/lessons', { title: '1강', vimeo: 'https://vimeo.com/76979871' }, 'dev-admin')).data;
assert.equal(nl.vimeo_id, '76979871');
const en = await call('POST', '/admin/enrollments', { course_id: nc.id, member_code: MEMBER }, 'dev-admin');
assert.equal(en.status, 200);
assert.ok(en.data.ends_at);
assert.equal((await call('POST', '/admin/enrollments', { course_id: nc.id, member_code: MEMBER }, 'dev-admin')).status, 409);
assert.equal((await call('GET', '/student/lessons/' + nl.id, null, token)).status, 200);
await call('PATCH', '/admin/enrollments/' + en.data.id, { status: 'canceled', reason: '시험' }, 'dev-admin');
assert.equal((await call('GET', '/student/lessons/' + nl.id, null, token)).status, 403);
assert.ok((await call('GET', '/admin/enrollments?course=' + C1, null, 'dev-admin')).data[0].percent >= 66);

// 수료: 모든 레슨 완료
await call('POST', '/student/progress', { lessonId: L(3), position: 62, watched: 62 }, token);
assert.equal((await call('GET', '/student/certificates', null, token)).data.length, 0); // 시험 자료에 수료 시험·과제가 있어 아직 수료 전
await call('PATCH', '/admin/assignments/bbbbbbbb-bbbb-4bbb-8bbb-000000000001', { published: false }, 'dev-admin');

// 수료 시험·과제가 붙으면 그것까지 끝나야 수료
await call('PATCH', '/admin/courses/' + C1, { quiz: [{ q: '1+1', options: ['1', '2'], answer: 1 }, { q: '2+2', options: ['4', '5'], answer: 0 }], pass_score: 60 }, 'dev-admin');
assert.equal((await call('PATCH', '/admin/courses/' + C1, { quiz: [{ q: 'x', options: ['1'], answer: 0 }] }, 'dev-admin')).status, 400);
const task = (await call('POST', '/admin/courses/' + C1 + '/assignments', { title: '소감 쓰기', body: '한 줄 소감' }, 'dev-admin')).data;
assert.equal((await call('GET', '/student/certificates', null, token)).data.length, 0);
const quiz = (await call('GET', '/student/courses/' + C1 + '/quiz', null, token)).data;
assert.equal(quiz.questions.length, 2);
assert.equal(quiz.questions[0].answer, undefined);          // 정답은 내려가지 않아요
assert.equal((await call('POST', '/student/courses/' + C1 + '/quiz', { answers: [0, 0] }, token)).data.passed, false);
assert.deepEqual((await call('POST', '/student/courses/' + C1 + '/quiz', { answers: [1, 0] }, token)).data.wrong, []);
assert.equal((await call('GET', '/student/certificates', null, token)).data.length, 0); // 과제가 남았어요
assert.equal((await call('POST', '/student/assignments/' + task.id, { link: 'javascript:1' }, token)).status, 400);
assert.equal((await call('POST', '/student/assignments/' + task.id, { body: '좋았어요' }, token)).status, 200);
assert.equal((await call('GET', '/student/assignments', null, token)).data[0].submission.status, 'submitted');
assert.equal((await call('GET', '/student/certificates', null, token)).data.length, 0); // 채점 전에는 아직
await call('PATCH', '/admin/submissions/' + task.id + '/' + MEMBER, { status: 'passed' }, 'dev-admin');
assert.equal((await call('GET', '/student/certificates', null, token)).data.length, 1);
await call('PATCH', '/admin/submissions/' + task.id + '/' + MEMBER, { status: 'returned', feedback: '조금 더 써 주세요' }, 'dev-admin');
assert.equal((await call('GET', '/student/certificates', null, token)).data.length, 0); // 다시 내기 = 미제출
assert.equal((await call('GET', '/admin/submissions', null, 'dev-admin')).data[0].assignment, '소감 쓰기');
assert.equal((await call('GET', '/student/courses/' + C2 + '/quiz', null, token)).status, 404);

// 동시 재생 제한: 재생을 누른 기기가 자리를 가져가고, 먼저 보던 기기는 저장이 막혀요. 끄면 둘 다 돼요
const play = (device, claim) => call('POST', '/student/progress', { lessonId: L(2), position: 5, watched: 5, device, claim }, token);
assert.equal((await play('pc', true)).status, 200);
assert.equal((await play('pc')).status, 200);
assert.equal((await play('phone')).data.elsewhere, true);      // 재생을 안 누른 다른 기기
assert.equal((await play('phone', true)).status, 200);          // 폰에서 재생 → 폰이 가져감
assert.equal((await play('pc')).status, 409);
assert.equal((await call('PATCH', '/admin/config', { singlePlay: false }, 'dev-admin')).data.singlePlay, false);
assert.equal((await play('pc')).status, 200);
await call('PATCH', '/admin/config', { singlePlay: true }, 'dev-admin');

// 강의 자료: 수강 중인 사람에게만, http 주소만
assert.equal((await call('PATCH', '/admin/courses/' + C1, { materials: [{ title: '나쁜 주소', url: 'javascript:1' }] }, 'dev-admin')).status, 400);
for (const c of [C1, C2]) await call('PATCH', '/admin/courses/' + c, { materials: [{ title: '강의안', url: 'https://example.com/a.pdf' }] }, 'dev-admin');
assert.equal((await call('GET', '/student/courses/' + C1, null, token)).data.materials[0].title, '강의안');
// 예약 공개: 시각이 안 됐으면 손님 목록에서 빠지고, 지우면 다시 보여요
await call('PATCH', '/admin/courses/' + C2, { open_at: new Date(Date.now() + 3600e3).toISOString() }, 'dev-admin');
assert.equal((await call('GET', '/student/courses', null, token)).data.some((c) => c.id === C2), false);
assert.equal((await call('GET', '/student/courses/' + C2, null, token)).status, 404);
assert.equal((await call('PATCH', '/admin/courses/' + C2, { open_at: '엉뚱한 값' }, 'dev-admin')).status, 400);
await call('PATCH', '/admin/courses/' + C2, { open_at: null }, 'dev-admin');
assert.equal((await call('GET', '/student/courses', null, token)).data.some((c) => c.id === C2), true);
// 카테고리: 저장하면 손님 강좌 목록에 내려가요
await call('PATCH', '/admin/courses/' + C1, { category: ' 창업 ' }, 'dev-admin');
assert.equal((await call('GET', '/student/courses', null, token)).data.find((c) => c.id === C1).category, '창업');
assert.deepEqual((await call('GET', '/student/courses/' + C2, null, token)).data.materials, []); // 수강 전 강좌

// 대시보드 숫자
const dash = (await call('GET', '/admin/dashboard', null, 'dev-admin')).data;
assert.equal(dash.courses, 4);
assert.equal(dash.students, 1);
assert.equal(dash.todayActive, 1);
assert.equal(dash.unanswered, 1);
assert.equal(dash.pendingTasks, 0); // 위에서 '다시 내기'로 돌려보냄
assert.equal(dash.perCourse.find((c) => c.id === C1).percent, 100);

// 아임웹 연동(가짜 아임웹으로): 연결 동의 → 들어올 때 회원 확인·주문 등록 → 환불되면 정기 점검이 제외
{
  const E2 = { ...ENV, IMWEB_CLIENT_ID: 'cid', IMWEB_CLIENT_SECRET: 'cs', IMWEB_REDIRECT_URI: 'http://x/oauth/imweb/callback', IMWEB_SITE_CODE: 'S1' };
  const call2 = async (method, p, body, tok) => { const r = await handle(new Request('http://x' + p, { method, headers: { 'content-type': 'application/json', ...(tok ? { authorization: 'Bearer ' + tok } : {}) }, body: body ? JSON.stringify(body) : undefined }), E2, store); return { status: r.status, data: await r.json().catch(() => null) }; };
  const BUYER = 'm20261205buyer00000001';
  let payStatus = 'PAYMENT_COMPLETE', refreshes = 0;
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (u, init) => {
    const url = new URL(u), J = (d, st) => new Response(JSON.stringify({ statusCode: st || 200, data: d }), { status: st || 200 });
    if (url.pathname === '/oauth2/token') { refreshes++; return J({ accessToken: 'at' + refreshes, refreshToken: 'rt' + refreshes }); }
    if (init.headers.authorization !== 'Bearer at' + refreshes) return J(null, 401);
    if (url.pathname === '/site-info/integration-complete') return J({}, init.method === 'PATCH' && !init.body ? 200 : 400);
    if (url.pathname === '/site-info') return J({ unitList: [{ unitCode: 'u1' }] });
    if (url.pathname === '/member-info/members' && !url.searchParams.get('memberCode')) return J({ totalPage: 1, list: [{ memberCode: 'm20261206teacher0009', name: '최강사', email: 't@example.com' }, { memberCode: BUYER, name: '박구매', email: 'b@example.com' }] });
    if (url.pathname === '/member-info/members') return J({ list: url.searchParams.get('memberCode') === BUYER && url.searchParams.get('unitCode') === 'u1' ? [{ memberCode: BUYER, name: '박구매', email: 'b@example.com', callnum: '' }] : [] });
    if (url.pathname === '/orders') return J({ totalPage: 1, list: [{ orderNo: 2026120599, memberCode: BUYER, ordererName: '박구매', payments: [{ paymentStatus: payStatus }], sections: [{ orderSectionStatus: 'PRODUCT_PREPARATION', sectionItems: [{ productInfo: { prodNo: 82 } }] }] }] });
    return J(null, 404);
  };
  assert.equal((await call2('POST', '/auth/session', { memberCode: BUYER })).status, 200);           // 연결 전에는 형식만 봐요
  const link = (await call2('POST', '/admin/imweb/connect', {}, 'dev-admin')).data.url;
  assert.match(link, /^https:\/\/openapi\.imweb\.me\/oauth2\/authorize\?.*clientId=cid.*siteCode=S1/);
  assert.equal((await handle(new Request('http://x/oauth/imweb/callback?code=abc&state=bad'), E2, store)).status, 400);
  assert.equal((await handle(new Request('http://x/oauth/imweb/callback?code=abc&state=' + new URL(link).searchParams.get('state')), E2, store)).status, 200);
  assert.equal((await call2('GET', '/admin/imweb', null, 'dev-admin')).data.connected, true);
  assert.equal((await call2('GET', '/admin/imweb', null, 'dev-admin')).data.completed, true);        // 연결하면 '연동 완료'도 알려요
  assert.equal((await call2('POST', '/auth/session', { memberCode: 'm20261205nobody0000001' })).status, 401); // 아임웹에 없는 회원
  const bt = (await call2('POST', '/auth/session', { memberCode: BUYER })).data.token;
  assert.equal((await call2('GET', '/student/lessons/' + L(4), null, bt)).status, 200);             // 들어오자마자 주문이 등록돼요
  assert.deepEqual((await call2('GET', '/admin/members?q=' + encodeURIComponent('최강'), null, 'dev-admin')).data.map((x) => x.code), ['m20261206teacher0009']); // 강의실에 안 들어온 아임웹 회원도 검색돼요
  assert.equal((await call2('GET', '/admin/members?q=' + encodeURIComponent('박구'), null, 'dev-admin')).data.length, 1);                              // 이미 있는 회원은 한 번만
  payStatus = 'REFUND_COMPLETE';
  assert.match((await call2('POST', '/cron/sync', {}, 'dev-cron')).data.orders[0], /1건 제외/);
  assert.equal((await call2('GET', '/student/lessons/' + L(4), null, bt)).status, 403);
  globalThis.fetch = realFetch;
}

// ── 런런과 같은 운영 기능: 운영진 열람·답변, 승인제, 정원, 그룹 공개, 섹션, 자료 열람 기록, 과제 마감 ──
{
  const st = memoryStore(seed()), C3 = '33333333-3333-4333-8333-333333333333', A1 = 'bbbbbbbb-bbbb-4bbb-8bbb-000000000001';
  const c3 = async (method, path, body, token) => { const r = await handle(new Request('http://x' + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined }), ENV, st); return { status: r.status, data: await r.json() }; };
  const adm = (method, path, body) => c3(method, path, body, 'dev-admin');
  const tk = async (code) => (await c3('POST', '/auth/session', { memberCode: code })).data.token;
  const TA = 'm20261205staffta00001', NEW = 'm20261205newbuyer0001', me = await tk(MEMBER), ta = await tk(TA);
  // 운영진: 조교는 맡은 강좌(C2)와 비공개 강좌(C3)를 결제 없이 보고 Q&A 에 답해요
  assert.equal((await adm('PATCH', '/admin/config', { staff: [{ code: 'bad', role: 'ta' }] })).status, 400);
  assert.equal((await adm('PATCH', '/admin/config', { staff: [{ code: TA, role: 'ta', courses: [C2, C3] }] })).status, 200);
  const seenTa = (await c3('GET', '/student/courses', null, ta)).data;
  assert.deepEqual(seenTa.map((c) => c.id).sort(), [C1, C2, C3].sort().filter((x) => x !== C1).concat(C1).sort());
  assert.equal(seenTa.find((c) => c.id === C2).staffView, true);
  assert.equal(seenTa.find((c) => c.id === C1).enrolled, false);                                   // 맡지 않은 강좌는 그대로 잠김
  assert.equal((await c3('GET', '/student/lessons/' + L(1), null, ta)).status, 403);
  assert.equal((await c3('GET', '/student/lessons/' + L(4), null, ta)).data.staff, false);                // 조교는 열람만(답변 칸 없음)
  const q = (await c3('POST', '/student/lessons/' + L(1) + '/comments', { body: '질문이에요', kind: 'qa' }, me)).data[0];
  assert.equal((await c3('POST', '/student/comments/' + q.id + '/answer', { answer: 'x' }, ta)).status, 403); // C1 은 맡지 않았어요
  await adm('PATCH', '/admin/config', { staff: [{ code: TA, role: 'admin' }] });
  assert.equal((await c3('POST', '/student/comments/' + q.id + '/answer', { answer: '답변이에요' }, ta)).status, 200);
  assert.equal((await c3('POST', '/student/comments/' + q.id + '/answer', { answer: 'x' }, me)).status, 403);
  assert.equal((await c3('GET', '/student/qna', null, me)).data[0].answer, '답변이에요');
  // 승인제: 결제해도 승인 대기 → 관리자가 승인하면 그날부터 수강
  await adm('PATCH', '/admin/courses/' + C2, { approval: true, days: 10 });
  assert.match((await enrollByOrder(st, { orderNo: 'A1', memberCode: NEW, productNos: [82] }))[0], /승인 대기/);
  const nw = await tk(NEW);
  const lock = (await c3('GET', '/student/lessons/' + L(4), null, nw));
  assert.equal(lock.status, 403); assert.equal(lock.data.pending, true);
  const pend = (await adm('GET', '/admin/enrollments?course=' + C2)).data.find((e) => e.status === 'pending');
  assert.equal((await adm('GET', '/admin/dashboard')).data.pendingEnrolls, 1);
  assert.ok((await adm('PATCH', '/admin/enrollments/' + pend.id, { status: 'active', ends_at: null })).data.ends_at); // 기간은 승인한 날부터
  assert.equal((await c3('GET', '/student/lessons/' + L(4), null, nw)).status, 200);
  await enrollByOrder(st, { orderNo: 'A2', memberCode: 'm20261205waiting00001', productNos: [82] });
  assert.equal(await cancelByOrder(st, 'A2'), '1건 제외');                                          // 승인 대기 중 환불도 제외돼요
  // 정원: 찬 강좌는 승인 대기로 받아요
  await adm('PATCH', '/admin/courses/' + C1, { capacity: 1, section: '추천 강좌', materials: [{ title: '강의안', url: 'https://example.com/a' }] });
  assert.match((await enrollByOrder(st, { orderNo: 'A3', memberCode: NEW, productNos: [103] }))[0], /정원 초과/);
  const v1 = (await c3('GET', '/student/courses/' + C1, null, nw)).data;
  assert.equal(v1.full, true); assert.equal(v1.pending, true); assert.equal(v1.section, '추천 강좌');
  // 그룹별 공개: 그 그룹 회원과 이미 수강 중인 사람에게만 열리고, 그 밖의 회원에게는 소개와 강의 제목만 보여요(12/27 런런과 같게)
  await adm('PATCH', '/admin/courses/' + C2, { groups: ['VIP', ' '], groupsForce: true }); // 처음 보는 그룹 값은 확인했을 때만 받아요
  assert.equal((await c3('GET', '/student/courses', null, me)).data.find((c) => c.id === C2).locked, 'group');
  const shut = (await c3('GET', '/student/courses/' + C2, null, me)).data; assert.deepEqual([shut.locked, shut.lessons.map((l) => [l.title, l.duration, l.locked]), shut.lessonCount, shut.summary, shut.materials, shut.productNo], ['group', [['1주차. 오리엔테이션', 62, true]], 1, st.db.courses.find((c) => c.id === C2).summary, [], null]); assert.ok(!JSON.stringify(shut).includes(st.db.lessons.find((l) => l.id === L(4)).vimeo_id), '영상 번호는 안 줘요');
  assert.equal((await c3('GET', '/student/courses/' + C2, null, nw)).status, 200);                  // 수강 중
  st.db.members.find((m) => m.code === MEMBER).groups = ['VIP'];
  assert.equal((await c3('GET', '/student/courses', null, me)).data.find((c) => c.id === C2).locked, null);
  // 자료 열람 기록
  assert.equal((await c3('POST', '/student/courses/' + C1 + '/materials', { title: '없는 자료' }, me)).status, 404);
  await c3('POST', '/student/courses/' + C1 + '/materials', { title: '강의안' }, me);
  await c3('POST', '/student/courses/' + C1 + '/materials', { title: '강의안' }, me);
  assert.deepEqual((await adm('GET', '/admin/courses')).data.find((c) => c.id === C1).opens, [1]);
  // 과제 종류·마감: 사진 과제는 주소가 있어야 하고, 마감 뒤 제출은 지각으로 표시
  assert.equal((await adm('PATCH', '/admin/assignments/' + A1, { kind: 'video' })).status, 400);
  await adm('PATCH', '/admin/assignments/' + A1, { kind: 'photo', due_at: '2026-01-01T00:00:00Z' });
  assert.equal((await c3('POST', '/student/assignments/' + A1, { body: '사진이에요' }, me)).status, 400);
  assert.equal((await c3('POST', '/student/assignments/' + A1, { link: 'https://example.com/p.jpg' }, me)).status, 200);
  const task = (await c3('GET', '/student/assignments', null, me)).data[0];
  assert.equal(task.kind, 'photo'); assert.equal(task.submission.late, true);
  // 과제 파일 올리기: 사진·PDF 10MB 까지, 내가 이 과제에 올린 파일만 제출돼요
  assert.equal((await c3('POST', '/student/assignments/' + A1 + '/upload', { type: 'application/zip', size: 10 }, me)).status, 400);
  assert.equal((await c3('POST', '/student/assignments/' + A1 + '/upload', { type: 'image/png', size: 11 * 1048576 }, me)).status, 400);
  assert.equal((await c3('POST', '/student/assignments/' + A1 + '/upload', { type: 'image/png', size: 10 }, nw)).status, 403); // 수강생이 아니에요
  const up = (await c3('POST', '/student/assignments/' + A1 + '/upload', { type: 'image/png', size: 1000 }, me)).data;
  assert.match(up.file, new RegExp('^tasks/' + A1 + '/' + MEMBER + '/[\\w-]+\\.png$')); assert.ok(up.url.endsWith(up.file));
  assert.equal((await c3('POST', '/student/assignments/' + A1, { file: up.file.replace(MEMBER, NEW) }, me)).status, 400);
  assert.equal((await c3('POST', '/student/assignments/' + A1, { file: up.file }, me)).status, 200);          // 사진 과제는 파일만으로도 제출돼요
  assert.equal((await c3('GET', '/student/assignments', null, me)).data[0].submission.file, true);
  assert.equal((await adm('GET', '/admin/submissions')).data[0].file, up.file);
  assert.ok((await adm('GET', '/admin/file?path=' + encodeURIComponent(up.file))).data.url);
  assert.equal((await adm('GET', '/admin/file?path=../secrets')).status, 400);
  // 수료증 틀 · 상품 동기화(아임웹 연결 전에는 안내)
  assert.equal((await adm('PATCH', '/admin/config', { cert: { title: '수료증', org: '시니어퓨처 아카데미', x: 1 } })).data.cert.org, '시니어퓨처 아카데미');
  assert.equal((await adm('GET', '/admin/config')).data.staff[0].role, 'admin');
  assert.equal((await adm('GET', '/admin/products')).status, 400);
}

// 영상 라이브러리: 토큰 없으면 안내, 있으면 Vimeo 에 자리 만들기 → tus 로 이어 올리기 → 목록 상태 → 재생 허용 도메인
{
  const st = memoryStore(seed()), fv = fakeVimeo('http://up');
  const venv = { ...ENV, ALLOW_ORIGINS: 'https://seniorfuture.kr,http://localhost:4610', VIMEO_TOKEN: 'dev-vimeo', VIMEO_API: 'http://vimeo', VIMEO_FETCH: fv };
  const va = async (method, path, body, env) => { const r = await handle(new Request('http://x' + path, { method, headers: { 'content-type': 'application/json', authorization: 'Bearer dev-admin' }, body: body ? JSON.stringify(body) : undefined }), env || venv, st); return { status: r.status, data: await r.json() }; };
  assert.equal((await va('GET', '/admin/videos', null, ENV)).status, 400);                                   // 토큰 없음
  assert.equal((await va('GET', '/admin/videos', null, { ...venv, VIMEO_TOKEN: 'wrong' })).status, 502);    // 토큰 틀림
  assert.equal((await va('POST', '/admin/videos', { name: '1강', size: 0 })).status, 400);
  const v = (await va('POST', '/admin/videos', { name: '1강 오리엔테이션', size: 10 })).data;
  assert.ok(v.id && v.uploadLink.startsWith('http://up/tus/'));
  let d = (await va('GET', '/admin/videos')).data;
  assert.deepEqual(d.domains, ['seniorfuture.kr']);                                                        // localhost 는 빼요
  assert.equal(d.videos[0].state, 'uploading');
  const tus = (method, off, bytes) => fv(new Request(v.uploadLink, { method, headers: { 'tus-resumable': '1.0.0', 'upload-offset': String(off) }, body: bytes }));
  assert.equal((await tus('PATCH', 0, new Uint8Array(4))).headers.get('upload-offset'), '4');
  assert.equal((await tus('HEAD')).headers.get('upload-offset'), '4');                                    // 끊겨도 4바이트부터 이어서
  assert.equal((await tus('PATCH', 0, new Uint8Array(6))).status, 409);                                    // 틀린 위치는 거절
  assert.equal((await tus('PATCH', 4, new Uint8Array(6))).headers.get('upload-offset'), '10');
  d = (await va('GET', '/admin/videos')).data;
  assert.equal(d.videos[0].state, 'ready');
  assert.equal((await va('POST', '/admin/videos/domains')).data.videos, 1);
}

// ── 12/6 런런과 같게: 그룹 = 자동 수강, 수강 신청형, 기수, 자료 파일, 테마·수료증, 상품 화면 [수강하기] ──
{
  const s = memoryStore(seed());
  const c = async (method, path, body, token) => { const r = await handle(new Request('http://x' + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined }), ENV, s); return { status: r.status, data: await r.json() }; };
  const a = (method, path, body) => c(method, path, body, 'dev-admin');
  const login = async () => (await c('POST', '/auth/session', { memberCode: MEMBER })).data.token;
  // 그룹: 강좌 2 에 그룹을 걸면 그 그룹 회원은 들어올 때 자동 등록, 그룹에서 빠지면 해제
  await a('PATCH', '/admin/courses/' + C2, { groups: ['g1'], cohort: '12기', opts: { cohorts: ['12기', '13기'] }, groupsForce: true });
  let tk = await login();
  assert.equal((await c('GET', '/student/courses/' + C2, null, tk)).data.locked, 'group'); // 그룹 밖 회원에게는 제목만
  s.db.members[0].groups = ['g1'];
  tk = await login();
  let v = (await c('GET', '/student/courses/' + C2, null, tk)).data;
  assert.equal(v.enrolled, true);
  let row = s.db.enrollments.find((e) => e.course_id === C2);
  assert.equal(row.source, 'group'); assert.equal(row.cohort, '12기');
  await login();
  assert.equal(s.db.enrollments.filter((e) => e.course_id === C2).length, 1);              // 두 번 들어와도 한 줄
  assert.deepEqual((await a('GET', '/admin/groups')).data, [{ code: 'g1', members: 1, courses: [{ id: C2, title: s.db.courses[1].title }] }]);
  s.db.members[0].groups = [];
  await login();
  assert.equal(s.db.enrollments.find((e) => e.course_id === C2).status, 'canceled');
  s.db.members[0].groups = ['g1'];
  await login();
  assert.equal(s.db.enrollments.find((e) => e.course_id === C2).status, 'active');         // 다시 들어오면 같은 줄을 되살려요
  // 기수만 바꾸기
  assert.equal((await a('PATCH', '/admin/enrollments/' + row.id, { cohort: '13기' })).data.cohort, '13기');
  // 수강 신청형: 상품·그룹이 없는 강좌만. 신청 → 승인 대기 → 승인
  const C3 = '33333333-3333-4333-8333-333333333333';
  await a('PATCH', '/admin/courses/' + C3, { published: true, apply_open: true, capacity: 1 });
  tk = await login();
  assert.equal((await c('GET', '/student/courses/' + C3, null, tk)).data.apply, true);
  assert.equal((await c('POST', '/student/courses/' + C1 + '/apply', {}, tk)).status, 404); // 상품에 묶인 강좌는 신청 불가
  assert.equal((await c('POST', '/student/courses/' + C3 + '/apply', {}, tk)).status, 200);
  assert.equal((await c('POST', '/student/courses/' + C3 + '/apply', {}, tk)).status, 409);
  v = (await c('GET', '/student/courses/' + C3, null, tk)).data;
  assert.equal(v.pending, true); assert.equal(v.enrolled, false);
  row = s.db.enrollments.find((e) => e.course_id === C3);
  await a('PATCH', '/admin/enrollments/' + row.id, { status: 'active' });
  assert.equal((await c('GET', '/student/courses/' + C3, null, tk)).data.enrolled, true);
  // 자료 파일: 관리자가 올릴 자리를 받고, 수강생은 누를 때 10분짜리 주소를 받아요(경로는 안 내려가요)
  assert.equal((await a('POST', '/admin/courses/' + C1 + '/materials/upload', { type: 'text/html', size: 10 })).status, 400);
  const up = (await a('POST', '/admin/courses/' + C1 + '/materials/upload', { type: 'application/pdf', size: 1000 })).data;
  assert.match(up.file, new RegExp('^materials/' + C1 + '/[\\w-]+\\.pdf$'));
  assert.equal((await a('PATCH', '/admin/courses/' + C2, { materials: [{ title: '남의 자리', file: up.file }] })).status, 400); // 다른 강좌 자리의 파일은 거절
  assert.equal((await a('PATCH', '/admin/courses/' + C1, { materials: [{ title: '강의안', file: up.file }, { title: '링크', url: 'https://example.com/a' }] })).status, 200);
  v = (await c('GET', '/student/courses/' + C1, null, tk)).data;
  assert.deepEqual(v.materials, [{ title: '강의안', url: '', file: true, lessonId: '', type: 'PDF', size: 0 }, { title: '링크', url: 'https://example.com/a', file: false, lessonId: '', type: '', size: 0 }]);
  assert.equal((await c('POST', '/student/courses/' + C1 + '/materials', { title: '강의안' }, tk)).data.url, '/dev-upload/' + up.file + '?download=' + encodeURIComponent('강의안.pdf')); // 자료 이름으로 저장
  assert.equal((await c('POST', '/student/courses/' + C1 + '/materials', { title: '링크' }, tk)).data.url, 'https://example.com/a');
  // 테마·수료증·상품 화면 버튼 설정
  const png = 'data:image/png;base64,iVBORw0KGgo=';
  await a('PATCH', '/admin/config', { theme: { preset: 'blue', color: '#1d4ed8', bg: '', width: 1200, css: '.x{color:red}</style><script>' }, cert: { title: '수료증', template: 'B', color: '#123456', logo: png, seal: 'javascript:alert(1)' } });
  let cfg = (await a('GET', '/admin/config')).data;
  assert.equal(cfg.theme.css, '.x{color:red}/style>script>');                               // 태그는 못 넣어요
  assert.equal(cfg.cert.logo, png); assert.equal(cfg.cert.seal, ''); assert.equal(cfg.cert.template, 'B');
  assert.equal(s.db.settings.find((x) => x.key === 'config').value.cert.logo, undefined);   // 그림은 설정과 따로 둬요
  assert.deepEqual((await c('GET', '/student/config', null, tk)).data.theme, { preset: 'blue', color: '#1d4ed8', bg: '', width: 1200, css: '.x{color:red}/style>script>' });
  assert.deepEqual((await c('GET', '/student/product/103', null, tk)).data, { button: true, pending: false, paidHold: '', startsAt: null, courseId: C1, text: '', before: '' });
  assert.equal((await c('GET', '/student/product/999', null, tk)).data.button, false);
  await a('PATCH', '/admin/config', { productButton: false });
  assert.equal((await c('GET', '/student/product/103', null, tk)).data.button, false);
  // 대시보드 추가 숫자
  const d = (await a('GET', '/admin/dashboard')).data;
  assert.ok(d.setup.course && d.setup.video && d.setup.product);
  assert.equal(typeof d.perCourse[0].doing, 'number'); assert.equal(typeof d.tasks.submitted, 'number');
}

// ── 강의 관리(강사·조교): 회원 로그인만으로 맡은 강좌의 과제 확인·진도. 남의 강좌는 못 봐요 ──
{
  const st = memoryStore(seed());
  const c = async (method, path, body, token) => { const r = await handle(new Request('http://x' + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined }), ENV, st); return { status: r.status, data: await r.json() }; };
  const adm = (method, path, body) => c(method, path, body, 'dev-admin');
  const tk = async (code) => (await c('POST', '/auth/session', { memberCode: code })).data.token;
  const T = 'm20261206teacher0001', me = await tk(MEMBER), t = await tk(T);
  const task = (await adm('POST', '/admin/courses/' + C1 + '/assignments', { title: '강사 확인 과제' })).data;
  assert.equal((await c('POST', '/student/assignments/' + task.id, { body: '냈어요' }, me)).status, 200);
  assert.equal((await c('GET', '/student/teach', null, me)).status, 403);                        // 운영진이 아니면 못 봐요
  assert.equal((await c('GET', '/student/config', null, me)).data.teach, false);
  await adm('PATCH', '/admin/config', { staff: [{ code: T, role: 'instructor', courses: [C2] }] });
  assert.deepEqual((await c('GET', '/student/teach', null, t)).data.map((x) => x.id), [C2]);       // 맡은 강좌만
  assert.equal((await c('POST', '/student/teach/submissions/' + task.id + '/' + MEMBER, { status: 'passed' }, t)).status, 403);
  assert.equal((await c('GET', '/student/teach/file?path=tasks/' + task.id + '/' + MEMBER + '/a.pdf', null, t)).status, 403);
  await adm('PATCH', '/admin/config', { staff: [{ code: T, role: 'instructor', courses: [C1] }] });
  const mine = (await c('GET', '/student/teach', null, t)).data[0];
  assert.equal(mine.submissions[0].key, task.id + '/' + MEMBER);
  assert.ok(mine.students.length && !JSON.stringify(mine).includes('@') && !('email' in mine.students[0])); // 이메일·전화는 안 내려가요
  assert.equal((await c('POST', '/student/teach/submissions/' + mine.submissions[0].key, { status: 'returned', feedback: '조금 더요' }, t)).data.status, 'returned');
  assert.equal((await c('GET', '/student/assignments', null, me)).data.find((a) => a.id === task.id).submission.feedback, '조금 더요');
  assert.equal((await c('GET', '/student/config', null, t)).data.teach, true);
  assert.equal((await c('GET', '/admin/courses', null, t)).status, 401);
  // 강사에게 맡은 기수를 정하면 그 기수 수강생만 보여요
  await adm('PATCH', '/admin/config', { staff: [{ code: T, role: 'instructor', courses: [C1], cohorts: ['없는 기수'] }] });
  const lim = (await c('GET', '/student/teach', null, t)).data[0];
  assert.equal(lim.students.length, 0); assert.equal(lim.submissions.length, 0);
  assert.equal((await c('POST', '/student/teach/submissions/' + task.id + '/' + MEMBER, { status: 'passed' }, t)).status, 403);
  await adm('PATCH', '/admin/config', { staff: [{ code: T, role: 'ta', courses: [C1], cohorts: ['없는 기수'] }] });
  assert.equal((await c('GET', '/student/teach', null, t)).status, 403);                           // 조교는 열람만: 채점·진도 화면은 못 봐요
  assert.equal((await c('GET', '/student/config', null, t)).data.teach, false);
}

console.log('✓ 서버 본체 점검 통과');
