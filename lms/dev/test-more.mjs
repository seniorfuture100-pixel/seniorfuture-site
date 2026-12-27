// 12/7 런런 대조에서 더한 것 자가 점검: node lms/dev/test-more.mjs
// 과제(레슨 연결·P/F·만점·마감 뒤 막기) · 자료(강의 연결·올린 날) · 자체 그룹 · 허용 도메인 · 카테고리 · 강좌 지움(보관) · 영상 이름 수정/삭제
import assert from 'node:assert/strict';
import { handle } from '../server/app.mjs';
import { memoryStore } from '../server/memory-store.mjs';
import { ENV, MEMBER, seed } from './seed.mjs';
import { fakeVimeo } from './fake-vimeo.mjs';

const store = memoryStore(seed());
const env = { ...ENV, VIMEO_TOKEN: 'dev-vimeo', VIMEO_API: 'http://v', VIMEO_FETCH: fakeVimeo('http://v') };
const call = async (method, path, body, token, origin) => {
  const r = await handle(new Request('http://x' + path, { method, headers: { 'content-type': 'application/json', ...(origin ? { origin } : {}), ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined }), env, store);
  return { status: r.status, data: await r.json().catch(() => null), allow: r.headers.get('access-control-allow-origin') };
};
const adm = (m, p, b) => call(m, p, b, ENV.ADMIN_TOKEN);
const login = async () => (await call('POST', '/auth/session', { memberCode: MEMBER })).data.token;
let token = await login();
const C1 = '11111111-1111-4111-8111-111111111111';
const course = async () => (await adm('GET', '/admin/courses')).data.find((c) => c.id === C1);
const L1 = (await course()).lessons[0].id;
const mine = async (id) => (await call('GET', '/student/assignments', null, token)).data.find((x) => x.id === id);

// 과제: 레슨 연결 + 문제 없는 과제의 만점·합격 기준 → 강사가 점수로 채점
const a = (await adm('POST', '/admin/courses/' + C1 + '/assignments', { title: '사진 과제' })).data;
await adm('PATCH', '/admin/assignments/' + a.id, { kind: 'photo', opts: { questions: [], max: 50, pass: 30, photos: 3, lesson_id: L1 } });
let v = await mine(a.id);
assert.deepEqual([v.total, v.pass, v.photos, v.grade, v.closed, !!v.lesson], [50, 30, 3, 'score', false, true]);
await call('POST', '/student/assignments/' + a.id, { link: 'https://example.com/p' }, token);
assert.equal((await adm('PATCH', '/admin/submissions/' + a.id + '/' + MEMBER, { score: 20 })).data.status, 'returned');
assert.equal((await adm('PATCH', '/admin/submissions/' + a.id + '/' + MEMBER, { score: 40 })).data.status, 'passed');
// P/F: 점수 없이 통과·다시 내기만
await adm('PATCH', '/admin/assignments/' + a.id, { opts: { questions: [], max: 50, grade: 'pf' } });
assert.deepEqual([(await mine(a.id)).total, (await mine(a.id)).grade], [0, 'pf']);
// 마감 뒤 막기
const b = (await adm('POST', '/admin/courses/' + C1 + '/assignments', { title: '마감 과제' })).data;
await adm('PATCH', '/admin/assignments/' + b.id, { due_at: new Date(Date.now() - 1000).toISOString(), opts: { questions: [], late: 'block' } });
assert.equal((await mine(b.id)).closed, true);
assert.equal((await call('POST', '/student/assignments/' + b.id, { body: '늦었어요' }, token)).status, 403);
await adm('PATCH', '/admin/assignments/' + b.id, { opts: { questions: [], late: 'allow' } });
assert.equal((await call('POST', '/student/assignments/' + b.id, { body: '늦었어요' }, token)).status, 200);

// 자료: 붙은 강의와 올린 날이 남아요
await adm('PATCH', '/admin/courses/' + C1, { materials: [{ title: '1강 자료', url: 'https://example.com/a', lesson_id: L1 }, { title: '공통', url: 'https://example.com/b', lesson_id: '나쁜 값!' }] });
const mats = (await course()).materials;
assert.equal(mats[0].lesson_id, L1); assert.ok(mats[0].at); assert.equal(mats[1].lesson_id, undefined);
assert.equal((await call('GET', '/student/courses/' + C1, null, token)).data.materials[0].lessonId, L1);

// 자체 그룹: 그룹에 넣은 회원은 그 그룹에 연결된 강좌에 자동 등록(다음에 들어올 때), 빼면 해제
const C3 = (await adm('POST', '/admin/courses', { title: '그룹 강좌', published: true })).data.id;
assert.equal((await adm('PATCH', '/admin/config', { groups: [{ id: 'bad', name: 'x', members: [] }] })).status, 400);
await adm('PATCH', '/admin/config', { groups: [{ id: 'lg-test01', name: '1기 모임', desc: '설명', members: [MEMBER] }] });
await adm('PATCH', '/admin/courses/' + C3, { groups: ['lg-test01'] });
const g = (await adm('GET', '/admin/groups')).data.find((x) => x.code === 'lg-test01');
assert.deepEqual([g.own, g.name, g.members, g.courses[0].id], [true, '1기 모임', 1, C3]);
token = await login();
assert.equal((await call('GET', '/student/courses/' + C3, null, token)).data.enrolled, true);
await adm('PATCH', '/admin/config', { groups: [{ id: 'lg-test01', name: '1기 모임', members: [] }] });
token = await login();
assert.equal((await call('GET', '/student/courses/' + C3, null, token)).data.locked, 'group'); // 그룹 전용 강좌라 이제 제목만 보여요

// 강좌 지움(보관): 손님에게 안 보이고, 되살릴 수 있어요
await adm('PATCH', '/admin/courses/' + C3, { groups: [] });
assert.equal((await call('GET', '/student/courses/' + C3, null, token)).status, 200);
assert.equal((await adm('PATCH', '/admin/courses/' + C3, { opts: { deleted: true } })).data.published, false);
assert.equal((await call('GET', '/student/courses/' + C3, null, token)).status, 404);
await adm('PATCH', '/admin/courses/' + C3, { published: true, opts: { deleted: false } });
assert.equal((await call('GET', '/student/courses/' + C3, null, token)).status, 200);
// 기수 목록
assert.deepEqual((await adm('PATCH', '/admin/courses/' + C3, { opts: { cohorts: ['1기', ' 2기 ', '1기', ''] } })).data.opts.cohorts, ['1기', '2기']);

// 허용 도메인·카테고리·전체 폭
assert.equal((await adm('PATCH', '/admin/config', { origins: ['http://evil.example'] })).status, 400);
assert.equal((await call('GET', '/health', null, null, 'https://new.example')).allow === 'https://new.example', false);
await adm('PATCH', '/admin/config', { origins: ['https://new.example/'], categories: ['창업', ' 창업 ', '재취업'] });
assert.equal((await call('GET', '/health', null, null, 'https://new.example')).allow, 'https://new.example');
const cfg = (await adm('GET', '/admin/config')).data;
assert.deepEqual(cfg.categories, ['창업', '재취업']); assert.ok(cfg.domains.includes('new.example'));
assert.equal((await adm('PATCH', '/admin/config', { theme: { width: 'full' } })).data.theme.width, 'full');

// 대시보드: 과제별 현황·회원 기준 Top 5
const d = (await adm('GET', '/admin/dashboard')).data;
assert.ok(d.taskRows.some((t) => t.title === '사진 과제' && t.submitted === 1 && t.graded === 1)); assert.ok(d.topMembers[0].count >= 1);

// 영상: 이름 수정, 강의에 쓰는 영상은 못 지움, 안 쓰는 영상은 지움
const vid = (await adm('POST', '/admin/videos', { name: '원래 이름', size: 10 })).data.id;
assert.equal((await adm('PATCH', '/admin/videos/' + vid, { name: '새 이름' })).status, 200);
assert.equal((await adm('GET', '/admin/videos')).data.videos[0].name, '새 이름');
await adm('PATCH', '/admin/lessons/' + L1, { vimeo: vid });
assert.equal((await adm('POST', '/admin/videos/' + vid + '/delete')).status, 409);
await adm('PATCH', '/admin/lessons/' + L1, { vimeo: '' });
assert.equal((await adm('POST', '/admin/videos/' + vid + '/delete')).status, 200);
assert.equal((await adm('GET', '/admin/videos')).data.videos.length, 0);

// 댓글 배지: 운영진이 쓴 글에는 역할이 붙어요
await adm('PATCH', '/admin/config', { staff: [{ code: MEMBER, role: 'instructor', courses: [C1] }] });
const cm = (await call('POST', '/student/lessons/' + L1 + '/comments', { body: '강사 안내' }, token)).data;
assert.equal(cm[cm.length - 1].role, 'instructor');
console.log('✓ 12/7 추가 기능 점검 통과');
