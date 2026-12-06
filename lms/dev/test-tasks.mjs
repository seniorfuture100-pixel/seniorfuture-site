// 과제 문제·점수·임시저장·파일 수, 자료 받은 기록·이름 수정 자가 점검: node lms/dev/test-tasks.mjs
import assert from 'node:assert/strict';
import { handle } from '../server/app.mjs';
import { memoryStore } from '../server/memory-store.mjs';
import { ENV, MEMBER, seed } from './seed.mjs';

const store = memoryStore(seed());
const call = async (method, path, body, token) => {
  const r = await handle(new Request('http://x' + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined }), ENV, store);
  return { status: r.status, data: await r.json() };
};
const C1 = '11111111-1111-4111-8111-111111111111';
const { token } = (await call('POST', '/auth/session', { memberCode: MEMBER })).data;
const adm = (m, p, b) => call(m, p, b, ENV.ADMIN_TOKEN);
const mine = async (id) => (await call('GET', '/student/assignments', null, token)).data.find((x) => x.id === id);

// 임시저장: 만들 때 published:false 면 수강생에게 안 보여요
const a = (await adm('POST', '/admin/courses/' + C1 + '/assignments', { title: '문제 과제', published: false })).data;
assert.equal(await mine(a.id), undefined);

// 문제 형식이 틀리면 거절(객관식에 정답 없음)
assert.equal((await adm('PATCH', '/admin/assignments/' + a.id, { opts: { questions: [{ type: 'choice', q: 'q', options: ['a', 'b'], answer: -1 }] } })).status, 400);

// 출제: 객관식 10 + 주관식 10, 합격 15 → 자동 채점
const Q = [{ type: 'choice', q: '첫째', options: ['가', '나'], answer: 1, points: 10 }, { type: 'short', q: '둘째', answer: 'Seoul', points: 10 }];
assert.equal((await adm('PATCH', '/admin/assignments/' + a.id, { published: true, opts: { questions: Q, pass: 15, photos: 2 } })).status, 200);
let v = await mine(a.id);
assert.equal(v.total, 20); assert.equal(v.pass, 15); assert.equal(v.photos, 2);
assert.ok(v.questions.every((q) => !('answer' in q)), '정답은 내려가면 안 돼요');
assert.equal((await call('POST', '/student/assignments/' + a.id, { answers: ['1'] }, token)).status, 400); // 답 빠짐
let r = (await call('POST', '/student/assignments/' + a.id, { answers: ['1', 'tokyo'] }, token)).data;
assert.deepEqual([r.status, r.score], ['returned', 10]);
r = (await call('POST', '/student/assignments/' + a.id, { answers: ['1', ' seoul '] }, token)).data;
assert.deepEqual([r.status, r.score], ['passed', 20]);
assert.equal((await mine(a.id)).submission.score, 20);

// 서술형이 있으면 강사가 점수를 줘요. 합격 기준 미만이면 다시 내기
const b = (await adm('POST', '/admin/courses/' + C1 + '/assignments', { title: '서술형' })).data;
await adm('PATCH', '/admin/assignments/' + b.id, { opts: { questions: [{ type: 'essay', q: '써 보세요', points: 30 }], pass: 20 } });
r = (await call('POST', '/student/assignments/' + b.id, { answers: ['제 생각은…'] }, token)).data;
assert.equal(r.status, 'submitted');
assert.equal((await adm('PATCH', '/admin/submissions/' + b.id + '/' + MEMBER, { score: 31 })).status, 400);
assert.equal((await adm('PATCH', '/admin/submissions/' + b.id + '/' + MEMBER, { score: 10 })).data.status, 'returned');
assert.equal((await adm('PATCH', '/admin/submissions/' + b.id + '/' + MEMBER, { score: 25 })).data.status, 'passed');
const row = (await adm('GET', '/admin/submissions')).data.find((s) => s.assignment_id === b.id);
assert.deepEqual([row.total, row.pass, row.score, row.qs.length], [30, 20, 25, 1]);

// 파일 수: 기본 1개까지, 남의 경로는 거절
const c = (await adm('POST', '/admin/courses/' + C1 + '/assignments', { title: '사진' })).data, pre = 'tasks/' + c.id + '/' + MEMBER + '/';
assert.equal((await call('POST', '/student/assignments/' + c.id, { file: pre + 'a.jpg\n' + pre + 'b.jpg' }, token)).status, 400);
assert.equal((await call('POST', '/student/assignments/' + c.id, { file: 'tasks/x/y/a.jpg' }, token)).status, 400);
assert.equal((await call('POST', '/student/assignments/' + c.id, { file: pre + 'a.jpg' }, token)).status, 200);

// 자료: 받은 기록(누가 언제) + 이름 수정이 기록을 따라가요
await adm('PATCH', '/admin/courses/' + C1, { materials: [{ title: '강의안', url: 'https://example.com/a.pdf' }] });
assert.equal((await call('POST', '/student/courses/' + C1 + '/materials', { title: '강의안' }, token)).status, 200);
let o = (await adm('GET', '/admin/courses/' + C1 + '/materials/opens?title=' + encodeURIComponent('강의안'))).data;
assert.equal(o.got.length, 1); assert.ok(o.got[0].at);
assert.equal((await adm('POST', '/admin/courses/' + C1 + '/materials/rename', { from: '강의안', to: '1주차 강의안' })).status, 200);
assert.equal((await adm('POST', '/admin/courses/' + C1 + '/materials/rename', { from: '없는 것', to: 'x' })).status, 400);
o = (await adm('GET', '/admin/courses/' + C1 + '/materials/opens?title=' + encodeURIComponent('1주차 강의안'))).data;
assert.equal(o.got.length, 1);

// 테마 배경 색: 색 모양이 아니면 비워요
assert.equal((await adm('PATCH', '/admin/config', { theme: { color: '#112233', bg: 'red' } })).data.theme.bg, '');
assert.equal((await adm('PATCH', '/admin/config', { theme: { color: '#112233', bg: '#fafafa' } })).data.theme.bg, '#fafafa');
console.log('✓ 과제·자료 점검 통과');
