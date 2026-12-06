// 강좌 옵션(순차 수강·수료 기준·수강생 수 표시·무료 공개 수) 자가 점검: node lms/dev/test-opts.mjs
import assert from 'node:assert/strict';
import { handle } from '../server/app.mjs';
import { memoryStore } from '../server/memory-store.mjs';
import { ENV, MEMBER, seed } from './seed.mjs';

const store = memoryStore(seed());
const call = async (method, path, body, token) => {
  const r = await handle(new Request('http://x' + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined }), ENV, store);
  return { status: r.status, data: await r.json() };
};
const C1 = '11111111-1111-4111-8111-111111111111', C2 = '22222222-2222-4222-8222-222222222222';
const L = (n) => 'aaaaaaaa-aaaa-4aaa-8aaa-00000000000' + n;
const { token } = (await call('POST', '/auth/session', { memberCode: MEMBER })).data;
const adm = (m, p, b) => call(m, p, b, ENV.ADMIN_TOKEN);

// 옵션이 없으면 예전 그대로: 자율 수강, 잠긴 레슨 없음, 수강생 수 보임
let d = (await call('GET', '/student/courses/' + C1, null, token)).data;
assert.equal(d.mode, 'free'); assert.ok(d.lessons.every((l) => !l.locked)); assert.equal(typeof d.students, 'number');
assert.equal(d.finish.lessonsDone, false);

// 순차 수강: 1강만 끝낸 상태라 3강은 잠겨요. 수강생 수는 숨겨요
assert.equal((await adm('PATCH', '/admin/courses/' + C1, { opts: { mode: 'seq', show_count: false } })).status, 200);
d = (await call('GET', '/student/courses/' + C1, null, token)).data;
assert.equal(d.mode, 'seq'); assert.equal(d.students, null);
assert.deepEqual(d.lessons.map((l) => l.locked), [false, false, true]);
const lk = await call('GET', '/student/lessons/' + L(3), null, token);
assert.equal(lk.status, 403); assert.equal(lk.data.seq, true);
assert.equal((await call('GET', '/student/lessons/' + L(2), null, token)).status, 200);

// 수료 기준 30%: 3개 중 1개(33%)만 봐도 강의 조건은 채워져요. 다른 옵션(순차)은 그대로 남아요
await adm('PATCH', '/admin/courses/' + C1, { opts: { done_rate: 30 } });
d = (await call('GET', '/student/courses/' + C1, null, token)).data;
assert.equal(d.finish.lessonsDone, true); assert.equal(d.finish.rate, 30); assert.equal(d.mode, 'seq');

// 무료 공개 강의 수 1: 수강 전인 강좌의 첫 레슨이 열려요
assert.equal((await call('GET', '/student/lessons/' + L(4), null, token)).status, 403);
await adm('PATCH', '/admin/courses/' + C2, { opts: { free_count: 1 } });
assert.equal((await call('GET', '/student/lessons/' + L(4), null, token)).status, 200);
console.log('✓ 강좌 옵션 점검 통과');
