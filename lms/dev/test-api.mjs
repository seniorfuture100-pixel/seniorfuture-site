// 서버 본체 자가 점검: node lms/dev/test-api.mjs
import assert from 'node:assert/strict';
import { handle, enrollByOrder, cancelByOrder } from '../server/app.mjs';
import { memoryStore } from '../server/memory-store.mjs';
import { ENV, MEMBER, seed } from './seed.mjs';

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

// 강좌 목록: 공개 강좌만, 영상 번호는 안 나가요
const list = (await call('GET', '/student/courses', null, token)).data;
assert.equal(list.length, 2);
assert.ok(!JSON.stringify(list).includes('76979871'));
const mine = (await call('GET', '/student/me/courses', null, token)).data;
assert.deepEqual(mine.map((c) => c.id), [C1]);
assert.equal(mine[0].percent, 33);
assert.equal(mine[0].resumeLessonId, L(2));
const detail = (await call('GET', '/student/courses/' + C1, null, token)).data;
assert.ok(!JSON.stringify(detail).includes('76979871'));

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
assert.equal((await call('GET', '/student/certificates', null, token)).data.length, 1);
await call('PATCH', '/admin/submissions/' + task.id + '/' + MEMBER, { status: 'returned', feedback: '조금 더 써 주세요' }, 'dev-admin');
assert.equal((await call('GET', '/student/certificates', null, token)).data.length, 0); // 다시 내기 = 미제출
assert.equal((await call('GET', '/admin/submissions', null, 'dev-admin')).data[0].assignment, '소감 쓰기');
assert.equal((await call('GET', '/student/courses/' + C2 + '/quiz', null, token)).status, 404);

console.log('✓ 서버 본체 점검 통과');
