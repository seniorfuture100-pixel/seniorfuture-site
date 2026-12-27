// 12/27 런런과 같게(G2): 화면 맞추기에 필요한 서버 값·경로 시험. 메모리 DB 와 실제형 DB(가짜 PostgREST) 두 곳에서 같은 시험을 돌려요. 실행: node lms/dev/test-g2.mjs
import assert from 'node:assert/strict';
import { mk, order } from './fake-pg.mjs';
import { MEMBER } from './seed.mjs';
import { fakeVimeo } from './fake-vimeo.mjs';
import { shape } from '../server/imweb.mjs';

const C1 = '11111111-1111-4111-8111-111111111111', C2 = '22222222-2222-4222-8222-222222222222', C3 = '33333333-3333-4333-8333-333333333333', L = (n) => 'aaaaaaaa-aaaa-4aaa-8aaa-00000000000' + n, TASK = 'bbbbbbbb-bbbb-4bbb-8bbb-000000000001';
const M2 = 'm20261227testmember002', M3 = 'm20261227testmember003', TEACH = 'm20261227teacher00001', FIELD = 'productInfo.optionDetailCode';
const person = (code, x) => ({ memberCode: code, name: '회원' + code.slice(-1), email: code.slice(-3) + '@example.com', callnum: '', group: [], joinTime: '2026-12-20T00:00:00.000Z', ...x });
const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

for (const pg of [false, true]) {
  const T = (s) => (pg ? '[실제형 DB] ' : '[메모리] ') + s;
  const at = async (s, code) => { const t = await s.login(code || MEMBER); return (m, p, b) => s.call(m, p, b, t); };
  const enroll = (s, code, course, x) => s.adm('POST', '/admin/enrollments', { member_code: code, course_id: course, ...x });

  { // 강좌 값: 길이·마지막 접속·본 시간 진도율·맛보기 수·신청일·회원 전용·강의 그림
    const s = mk({ pg }), me = await at(s);
    await me('POST', '/student/progress', { lessonId: L(2), watched: 31, position: 31 });
    await s.adm('PATCH', '/admin/courses/' + C1, { opts: { free_count: 2 } });
    await s.adm('PATCH', '/admin/lessons/' + L(1), { thumb: 'https://example.com/a.jpg' });
    let c = (await me('GET', '/student/courses/' + C1)).data;
    assert.deepEqual([c.duration, c.percent, c.doneCount, c.freeCount, !!c.lastSeenAt, c.lessons[1].watched, c.lessons[0].thumb], [186, 50, 1, 2, true, 31, 'https://example.com/a.jpg'], T('(62+31)/186 = 50%'));
    assert.equal((await s.adm('GET', '/admin/enrollments?course=' + C1)).data[0].percent, 50, T('관리 화면도 같은 진도율'));
    assert.deepEqual((await s.adm('GET', '/admin/dashboard')).data.perCourse.slice(0, 2).map((x) => [x.finished, x.doing, x.idle, x.percent]), [[0, 1, 0, 50], [0, 0, 0, 0]]);
    c = (await me('GET', '/student/courses/' + C2)).data; assert.deepEqual([c.membersOnly, c.requestedAt, c.lastSeenAt], [true, null, null]);
    await s.adm('PATCH', '/admin/courses/' + C2, { product_no: null, apply_open: true }); await me('POST', '/student/courses/' + C2 + '/apply');
    c = (await me('GET', '/student/courses/' + C2)).data; assert.ok(c.requestedAt && c.pending && !c.membersOnly, T('신청일 · 신청형은 회원 전용이 아님'));
    assert.equal((await s.adm('PATCH', '/admin/lessons/' + L(1), { thumb: 'data:image/png;base64,' + 'A'.repeat(90000) })).status, 400, T('강의 그림은 60KB 까지'));
  }

  { // 카테고리 여러 개 · 이름 바꾸기 · 지우기 · 섹션 · 섹션이 없으면 카테고리별
    const s = mk({ pg }), me = await at(s), list = async () => (await me('GET', '/student/courses?sections=1')).data;
    await s.adm('PATCH', '/admin/config', { categories: ['스터디', '세미나'] });
    const saved = (await s.adm('PATCH', '/admin/courses/' + C1, { categories: ['세미나', '무료', '세미나'], opts: { mode: 'seq' } })).data;
    assert.deepEqual([saved.category, saved.opts.categories, saved.opts.mode], ['세미나', ['세미나', '무료'], 'seq'], T('다른 옵션과 함께 저장'));
    let v = await list(); assert.deepEqual(v.sections.map((x) => [x.name, x.more, x.courses]), [['세미나', true, [C1]], ['무료', true, [C1]], ['기타', false, [C2]]]);
    assert.ok(Array.isArray((await me('GET', '/student/courses')).data), T('예전 화면은 그대로 배열'));
    assert.equal((await s.adm('POST', '/admin/categories/rename', { from: '세미나', to: '스터디' })).status, 409);
    assert.deepEqual((await s.adm('POST', '/admin/categories/rename', { from: '세미나', to: '월례 세미나' })).data, { categories: ['스터디', '월례 세미나'], courses: 1 });
    await s.adm('POST', '/admin/categories/delete', { name: '월례 세미나' }); assert.equal((await s.adm('POST', '/admin/categories/delete', { name: '없는 것' })).status, 404);
    const c1 = (await s.adm('GET', '/admin/courses')).data.find((c) => c.id === C1); assert.deepEqual([c1.categories, c1.category], [['무료'], '무료']);
    await s.adm('POST', '/admin/categories/delete', { name: '무료' }); v = await list(); assert.deepEqual(v.sections.map((x) => x.name), ['기타']);
    // 예전 강좌별 노출 섹션 칸 → 새 섹션을 저장하면 그것만
    await s.adm('PATCH', '/admin/courses/' + C2, { section: '추천' }); v = await list(); assert.deepEqual(v.sections.map((x) => [x.name, x.courses]), [['추천', [C2]], ['전체 강좌', [C1]]]);
    const one = (id, on) => ({ id, ...(on === undefined ? {} : { isVisible: on }) });
    assert.equal((await s.adm('PATCH', '/admin/config', { sections: [{ id: 's1', name: '새로', courses: [one(C2), one(C1, false), one(C3)] }, { id: 's2', name: '또', courses: [one(C2)] }] })).status, 200);
    v = await list(); assert.deepEqual(v.sections.map((x) => [x.id, x.name, x.courses]), [['s1', '새로', [C2]], ['s2', '또', [C2]]], T('끈 강좌·비공개는 빠짐, 한 강좌를 두 섹션에'));
    assert.equal((await s.adm('PATCH', '/admin/config', { sections: [{ id: 's1', name: 'x', courses: [{ id: 'abc' }] }] })).status, 400);
    await s.adm('PATCH', '/admin/config', { sections: [{ id: 's1', name: '빈 섹션', courses: [] }] }); assert.deepEqual((await list()).sections.map((x) => x.name), ['스터디', '기타'].slice(1), T('담긴 강좌가 없으면 카테고리별'));
  }

  { // 답글 · 답변한 사람 · 답변 사진 · 100자 · 읽음 · 쪽 나눔
    const s = mk({ pg }), me = await at(s); await enroll(s, M2, C1); const b = await at(s, M2), talk = '/student/lessons/' + L(1) + '/comments';
    const cm = (await me('POST', talk, { body: '첫 댓글' })).data[0];
    assert.equal((await me('POST', talk, { body: '가'.repeat(101) })).status, 400); assert.equal((await me('POST', talk, { body: '가'.repeat(100) })).status, 200, T('100자까지'));
    let v = (await b('POST', talk, { body: '답글이에요', parent: cm.id })).data; const rep = v.find((x) => x.id === cm.id).replies[0];
    assert.deepEqual([v.length, rep.body, rep.mine], [2, '답글이에요', true]);
    for (const x of [{ parent: rep.id }, { parent: 'abc' }, { parent: cm.id, kind: 'qa' }]) assert.equal((await b('POST', talk, { body: 'x', ...x })).status, 400, T('답글의 답글·없는 댓글'));
    assert.equal((await s.adm('GET', '/admin/alerts')).data.newComments, 3); await s.adm('POST', '/admin/comments/read'); await new Promise((r) => setTimeout(r, 5));
    assert.equal((await s.adm('GET', '/admin/alerts')).data.newComments, 0, T('읽음 처리')); await b('POST', talk, { body: '새 글', parent: cm.id }); assert.equal((await s.adm('GET', '/admin/dashboard')).data.alerts.newComments, 1);
    // 관리 화면 답글: 사진, 고치기, 남이 쓴 글은 못 고침
    const f = (await s.adm('POST', '/admin/comments/' + cm.id + '/image', { type: 'image/gif', size: 9 })).data.file; assert.match(f, /\/admin\/.*\.gif$/);
    const r1 = (await s.adm('POST', '/admin/comments/' + cm.id + '/replies', { body: '고맙습니다', images: [f] })).data; assert.equal(r1.member_code, null);
    assert.equal((await s.adm('PATCH', '/admin/comments/' + r1.id, { body: '고맙습니다!' })).status, 200); assert.equal((await s.adm('PATCH', '/admin/comments/' + cm.id, { body: '바꿔치기' })).status, 403);
    v = (await b('GET', talk)).data.find((x) => x.id === cm.id).replies.pop(); assert.deepEqual([v.body, v.name, v.role, v.images, v.edited], ['고맙습니다!', '시니어퓨처', 'admin', 1, true]);
    assert.equal((await b('GET', '/student/comments/' + r1.id + '/image')).status, 200);
    const pageC = (await b('GET', talk + '?page=1&size=1')).data; assert.deepEqual([pageC.total, pageC.pages, pageC.count, pageC.list.length], [2, 2, 5, 1]);
    const adminList = (await s.adm('GET', '/admin/comments')).data; assert.deepEqual([adminList.length, adminList.find((x) => x.id === cm.id).replies.length], [2, 3], T('답글은 원래 댓글 안에'));
    assert.deepEqual((await s.adm('GET', '/admin/comments?page=1&size=1&kind=comment&state=done')).data.total, 1);
    await s.adm('PATCH', '/admin/comments/' + cm.id, { hidden: true }); assert.equal((await b('GET', '/student/comments/' + r1.id + '/image')).status, 404, T('원래 댓글을 숨기면 답글 사진도 닫힘'));
    // 질문: 답변자·시각·사진, 답이 달린 뒤에는 못 고침
    const qa = (await me('POST', talk, { body: '질문', kind: 'qa' })).data.find((x) => x.kind === 'qa');
    const g = (await s.adm('POST', '/admin/comments/' + qa.id + '/image', { type: 'image/heic', size: 9 })).data.file; await s.adm('PATCH', '/admin/comments/' + qa.id, { answer: '답이에요', images: [g] });
    v = (await me('GET', '/student/qna')).data[0]; assert.deepEqual([v.course, v.answer, v.answerBy, v.answerRole, !!v.answerAt, v.answerImages], ['시니어 비즈니스 멤버십 세미나 다시보기', '답이에요', '시니어퓨처', 'admin', true, 1]);
    assert.equal((await me('GET', '/student/comments/' + qa.id + '/image?answer=1')).status, 200); assert.equal((await b('GET', '/student/comments/' + qa.id + '/image?answer=1')).status, 404, T('남의 질문의 답변 사진'));
    assert.equal((await me('PATCH', '/student/comments/' + qa.id, { body: '고침' })).status, 409); assert.equal((await me('POST', '/student/comments/' + qa.id + '/delete')).status, 409);
    await s.adm('PATCH', '/admin/comments/' + qa.id, { answer: '' }); assert.equal(s.db.comments.find((x) => x.id === qa.id).answer_by, null); assert.equal((await me('PATCH', '/student/comments/' + qa.id, { body: '고침' })).status, 200);
  }

  { // 과제: 기수 대상 · 표시 없는 늦은 제출 · 문항별 점수 · 정답은 통과 뒤에만 · 낸 파일 · 문제 잠금
    const s = mk({ pg }), me = await at(s), t = '/admin/assignments/' + TASK, a = '/student/assignments/' + TASK, get = async () => (await me('GET', a)).data;
    await s.adm('PATCH', '/admin/courses/' + C1, { opts: { cohorts: ['1기', '2기'] } });
    const qs = [{ type: 'choice', q: '고르기', options: ['가', '나'], answer: 1, points: 10 }, { type: 'short', q: '쓰기', answer: 'AI', points: 10 }, { type: 'essay', q: '서술', points: 20 }], past = new Date(Date.now() - 1000).toISOString();
    assert.equal((await s.adm('PATCH', t, { opts: { questions: qs, cohorts: ['3기'] } })).status, 400);
    let r = await s.adm('PATCH', t, { due_at: past, opts: { questions: qs, pass: 30, photos: 10, late: 'free', cohorts: ['2기'], lesson_id: L(1) } }); assert.deepEqual([r.data.opts.photos, r.data.opts.late, r.data.opts.cohorts], [10, 'free', ['2기']]);
    assert.equal((await me('GET', a)).status, 404); assert.equal((await me('GET', '/student/assignments')).data.length, 0, T('다른 기수 과제는 안 보임')); assert.equal((await me('GET', '/student/courses/' + C1)).data.finish.tasks, 0, T('수료 조건에도 안 셈'));
    await s.adm('PATCH', '/admin/enrollments/eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', { cohort: '2기' }); assert.equal((await get()).editable, true);
    assert.equal((await s.adm('PATCH', '/admin/courses/' + C1, { opts: { cohorts: ['1기'] } })).status, 400, T('과제가 쓰는 기수는 못 뺌'));
    const up = async (type, size) => me('POST', a + '/upload', { type, size }); assert.equal((await up(DOCX, 50 * 1048576)).status, 200); assert.equal((await up(DOCX, 51 * 1048576)).status, 400); assert.equal((await up('image/png', 11 * 1048576)).status, 400); assert.equal((await up('application/zip', 9)).status, 400);
    const file = (await up(DOCX, 1234)).data.file;
    assert.equal((await me('POST', a, { answers: ['1', 'ai', '길게'], files: [{ file, name: '사업 "계획"서.docx', size: 1234 }] })).data.score, 20);
    let v = (await get()).submission; assert.deepEqual([v.late, v.files, v.results, v.score], [false, [{ name: '사업 계획서.docx', size: 1234 }], null, 20], T('채점 전에는 맞음·틀림을 안 줌'));
    r = (await me('GET', a + '/file?n=0&download=1')).data; assert.equal(r.name, '사업 계획서.docx'); assert.match(r.url, /download=/); assert.equal((await me('GET', a + '/file?n=1')).status, 404);
    r = (await s.adm('GET', '/admin/submissions')).data[0]; assert.deepEqual([r.scores, r.qs[0].answer, r.qs[2].points, r.fileList[0].name, r.email], [[10, 10, null], 1, 20, '사업 계획서.docx', 'test@example.com']);
    const grade = (b) => s.adm('PATCH', '/admin/submissions/' + TASK + '/' + MEMBER, b); assert.equal((await grade({ scores: [0, 0, 21] })).status, 400); assert.equal((await grade({ scores: [0, 0, null] })).status, 400);
    r = (await grade({ scores: [0, 0, 5] })).data; assert.deepEqual([r.score, r.status, r.scores], [25, 'returned', [10, 10, 5]], T('자동 채점 문항은 보낸 값을 안 씀'));
    v = (await get()).submission.results; assert.deepEqual(v.map((x) => [x.correct, x.answer]), [[true, null], [true, null], [false, null]], T('다시 낼 수 있으면 정답은 안 줌'));
    await grade({ scores: [null, null, 15] }); v = await get(); assert.deepEqual([v.submission.status, v.submission.results.map((x) => x.answer), v.editable], ['passed', [1, 'AI', null], false]);
    // 낸 사람이 있으면 문제·종류·대상 기수는 잠겨요. 나머지는 바꿀 수 있어요
    const keep = { questions: qs, pass: 25, photos: 5, late: 'allow', cohorts: ['2기'] }; assert.equal((await s.adm('PATCH', t, { opts: keep, due_at: null })).status, 200, T('같은 문제면 설정은 바뀜'));
    for (const b of [{ opts: { ...keep, questions: qs.slice(1) } }, { opts: { ...keep, cohorts: [] } }, { kind: 'photo' }]) assert.equal((await s.adm('PATCH', t, b)).status, 409, T('제출 뒤 잠김'));
    const pq = (await s.adm('GET', '/admin/submissions?page=1&state=done&q=김시험')).data; assert.deepEqual([pq.total, pq.list.length], [1, 1]); assert.equal((await s.adm('GET', '/admin/submissions?page=1&state=wait')).data.total, 0);
    // 수강 전인 사람: 하나 읽기는 403, 목록은 제목·종류만(물어볼 때만). 기수 과제는 안 나와요
    const out = await at(s, M2); assert.equal((await out('GET', a)).status, 403); assert.deepEqual((await out('GET', '/student/assignments?lesson=' + L(1) + '&locked=1')).data, []);
    s.db.submissions.length = 0; await s.adm('PATCH', t, { kind: 'link', opts: { questions: [], files: false, cohorts: [], lesson_id: L(1), photos: 5 } });
    assert.deepEqual((await out('GET', '/student/assignments?lesson=' + L(1) + '&locked=1')).data, [{ id: TASK, courseId: C1, title: '세미나 소감 쓰기', kind: 'link', locked: true }]); assert.equal((await out('GET', '/student/assignments?lesson=' + L(1))).data.length, 0);
    assert.equal((await up('image/png', 9)).status, 400, T('링크만 받는 과제')); assert.equal((await s.adm('PATCH', t, { opts: { links: false, files: false } })).status, 400); assert.equal((await me('POST', a, { links: ['a.kr'] })).status, 200);
  }

  { // 규칙 스위치(기본 꺼짐): 켠 뒤에만 런런처럼 바뀌고, 이미 있는 기록은 그대로
    const s = mk({ pg }), me = await at(s), a = '/student/assignments/' + TASK; await enroll(s, M2, C1); const b = await at(s, M2);
    await s.adm('PATCH', '/admin/assignments/' + TASK, { opts: { questions: [{ type: 'short', q: '쓰기', answer: 'AI', points: 10 }], pass: 5 } });
    const save = (w) => me('POST', '/student/progress', { lessonId: L(2), watched: w, position: w }); assert.deepEqual((await s.adm('GET', '/admin/config')).data.rules, { teacherAdmin: false, assistantAll: false, lockTasks: false, certRequest: false, fullWatch: false });
    assert.equal((await b('POST', a, { answers: ['AI'] })).data.status, 'passed');
    await s.adm('PATCH', '/admin/config', { rules: { lockTasks: true, fullWatch: true, certRequest: true, 엉뚱: true } });
    assert.equal((await b('GET', a)).data.submission.status, 'passed', T('이미 통과한 제출은 그대로'));
    assert.deepEqual((await me('POST', a, { answers: ['틀림'] })).data, { ok: true, status: 'submitted', score: null }); assert.equal((await me('POST', a, { answers: ['AI'] })).status, 409);
    let v = (await me('GET', a)).data; assert.deepEqual([v.submission.score, v.submission.results, v.editable], [null, null, false], T('채점 완료 전에는 점수를 숨김'));
    const mark = (status) => s.adm('PATCH', '/admin/submissions/' + TASK + '/' + MEMBER, { status }); await mark('returned'); assert.equal((await me('POST', a, { answers: ['AI'] })).status, 409, T('불합격도 다시 못 냄'));
    v = (await me('GET', a)).data; assert.deepEqual([v.editable, v.submission.results[0].answer], [false, 'AI'], T('다시 못 내니 정답을 보여 줌')); await mark('passed'); // 재채점으로 풀어 줘요
    const sv = (await s.adm('POST', '/admin/courses/' + C1 + '/assignments', { title: '설문' })).data.id; await s.adm('PATCH', '/admin/assignments/' + sv, { kind: 'survey', opts: { questions: [{ type: 'essay', q: '소감' }] } }); const say = (x) => me('POST', '/student/assignments/' + sv, { answers: [x] });
    assert.equal((await say('좋아요')).status, 200); assert.equal((await say('또')).status, 409, T('설문은 한 번만')); assert.equal((await me('GET', '/student/assignments/' + sv)).data.submission.answers[0], '좋아요');
    assert.equal((await save(58)).data.done, false, T('93%는 아직')); assert.equal((await save(59)).data.done, true, T('3초 이하로 남으면 완료'));
    await me('POST', '/student/progress', { lessonId: L(3), watched: 62 }); await me('POST', '/student/courses/' + C1 + '/quiz', { answers: [0, 0] });
    assert.deepEqual((await me('GET', '/student/certificates')).data, []); assert.deepEqual((await me('GET', '/student/certificates/available')).data.map((x) => x.courseId), [C1]);
    assert.equal((await b('POST', '/student/certificates/' + C1 + '/issue')).status, 403); assert.equal((await me('GET', '/student/certificates/' + C1 + '/issue')).status, 404);
    v = (await me('POST', '/student/certificates/' + C1 + '/issue')).data; assert.match(v[0].no, /^CERT-103-\d{6}-00001$/); assert.deepEqual((await me('GET', '/student/certificates/available')).data, []);
    // 다음 사람은 다음 번호, 강좌 전용 로고
    const png = 'data:image/png;base64,iVBORw0KGgo=', big = 'data:image/png;base64,' + 'A'.repeat(680000);
    assert.equal((await s.adm('PATCH', '/admin/config', { cert: { logo: big, seal: big } })).status, 200, T('500KB 두 장을 함께')); assert.equal((await s.adm('PATCH', '/admin/config', { cert: { logo: big + 'A'.repeat(20000) } })).status, 400);
    await s.adm('PATCH', '/admin/courses/' + C1, { opts: { cert_tpl: { template: 'C', logo: png } } }); assert.deepEqual([(await s.adm('GET', '/admin/courses/' + C1 + '/cert')).data.logo, s.db.courses.find((c) => c.id === C1).opts.cert_tpl.logo], [png, undefined]);
    for (const n of [1, 2, 3]) await b('POST', '/student/progress', { lessonId: L(n), watched: 62 }); await b('POST', '/student/courses/' + C1 + '/quiz', { answers: [0, 0] });
    assert.equal((await b('POST', '/student/certificates/' + C1 + '/issue')).status, 403, T('설문에 답해야 수료')); await b('POST', '/student/assignments/' + sv, { answers: ['네'] });
    v = (await b('POST', '/student/certificates/' + C1 + '/issue')).data[0]; assert.match(v.no, /-00002$/); assert.deepEqual([v.cert.logo, v.cert.seal, v.cert.template], [png, big, 'C'], T('전용 로고, 나머지는 기본'));
  }

  { // 자료: 형식·크기, 받은 횟수, 자료 이름으로 저장
    const s = mk({ pg }), me = await at(s), up = await s.adm('POST', '/admin/courses/' + C1 + '/materials/upload', { type: DOCX, size: 40 * 1048576 }); assert.equal(up.status, 200);
    await s.adm('PATCH', '/admin/courses/' + C1, { materials: [{ title: '강의/안', file: up.data.file, size: 2048 }] });
    const m = (await me('GET', '/student/courses/' + C1)).data.materials[0]; assert.deepEqual([m.type, m.size], ['DOCX', 2048]);
    let r; for (let i = 0; i < 2; i++) r = (await me('POST', '/student/courses/' + C1 + '/materials', { title: '강의/안' })).data; assert.equal(r.name, '강의안.docx'); assert.match(r.url, /download=/);
    assert.equal((await s.adm('GET', '/admin/courses/' + C1 + '/materials/opens?title=' + encodeURIComponent('강의/안'))).data.got[0].times, 2);
    r = (await s.adm('GET', '/admin/members/' + MEMBER)).data; assert.deepEqual([r.totals, r.opens[0].times, r.courses[0].percent, !!r.lastSeenAt], [{ courses: 1, doneLessons: 1, watched: 62, materials: 1 }, 2, 33, true], T('수강현황 창'));
    assert.equal((await s.adm('GET', '/admin/members/' + M3)).status, 404);
  }

  { // 아임웹이 연결된 경우: 회원 전체 · 최근 가입 · 그룹 회원 · 상품 가격 · 옵션 · 기수를 정하지 못한 결제
    const s = mk({ pg, imweb: true, env: { IMWEB_COHORT_FIELD: FIELD } }), im = s.im;
    im.members[MEMBER] = person(MEMBER, { group: ['VIP'] }); im.members[M2] = person(M2, { joinTime: '2026-12-26T00:00:00.000Z' }); im.groups = [{ siteGroupCode: 'VIP', title: 'VIP 회원' }];
    im.products = [{ prodNo: 82, name: '스터디', prodStatus: 'nosale', price: 100000 }]; im.options[82] = [{ optionDetailCode: 'op1', isRequire: 'Y', status: 'SALE', optionDetailInfoList: [{ name: '기수', optionValue: { optionValueName: '1기' } }] }, { optionDetailCode: 'add', isRequire: 'N' }];
    let r = (await s.adm('GET', '/admin/members/list?size=10')).data; assert.deepEqual([r.total, r.list.map((x) => [x.code, x.courses])], [2, [[MEMBER, 1], [M2, 0]]], T('수강이 없는 회원도')); assert.deepEqual(r.list[0].groups, ['VIP']);
    assert.equal((await s.adm('GET', '/admin/members/list?q=002@')).data.list[0].code, M2); assert.deepEqual((await s.adm('GET', '/admin/members/recent')).data.map((x) => x.code), [M2, MEMBER], T('새로 가입한 순'));
    // 그룹: 아임웹 이름과 회원 0명 그룹까지, 이름·코드 두 가지로 적힌 같은 그룹은 한 줄로. 동기화 개수도 같은 수
    im.groups.push({ siteGroupCode: 'g0', title: '빈 그룹' }); im.members[MEMBER].group = [{ siteGroupCode: 'VIP', title: 'VIP 회원' }]; r = (await s.adm('POST', '/admin/sync', { groups: true })).data; assert.deepEqual([r.members, r.groups], [2, 2], T('동기화 개수'));
    assert.equal((await s.adm('PATCH', '/admin/courses/' + C3, { groups: ['g0'] })).status, 200, T('회원 0명 그룹도 아는 그룹')); assert.equal((await s.adm('PATCH', '/admin/courses/' + C3, { groups: ['오타'] })).status, 400);
    assert.deepEqual((await s.adm('GET', '/admin/groups')).data.map((g) => [g.code, g.name, g.members, g.courses.map((c) => c.id)]), [['VIP', 'VIP 회원', 1, []], ['g0', '빈 그룹', 0, [C3]]]); await s.adm('PATCH', '/admin/courses/' + C3, { groups: [] });
    im.apiFail = 500; assert.deepEqual((await s.adm('GET', '/admin/groups')).data.map((g) => g.code), ['VIP 회원', 'VIP'], T('아임웹이 답하지 않으면 본 값만')); im.apiFail = 0; im.members[MEMBER].group = ['VIP'];
    // 수강생 목록에는 운영진이 없어요(강사 지정 검색에는 그대로 나와요)
    await s.adm('PATCH', '/admin/config', { staff: [{ code: M2, role: 'ta', courses: [] }] }); r = (await s.adm('GET', '/admin/members/list?size=10')).data; assert.deepEqual([r.total, r.list.map((x) => x.code)], [1, [MEMBER]], T('운영진 제외')); assert.equal((await s.adm('GET', '/admin/members/list?q=002@')).data.total, 0); assert.equal((await s.adm('GET', '/admin/members?q=002@')).data.length, 1); await s.adm('PATCH', '/admin/config', { staff: [] });
    assert.deepEqual((await s.adm('GET', '/admin/groups/members?group=VIP')).data.list.map((x) => x.code), [MEMBER]); assert.equal((await s.adm('GET', '/admin/members/' + M2)).data.joinedAt, '2026-12-26T00:00:00.000Z');
    assert.deepEqual((await s.adm('GET', '/admin/products')).data, [{ no: 82, name: '스터디', status: 'nosale', price: 100000 }]); assert.deepEqual((await s.adm('GET', '/admin/products/82/options')).data, [{ key: 'op1', label: '기수: 1기', status: 'SALE' }]);
    await s.adm('PATCH', '/admin/courses/' + C2, { opts: { cohorts: ['1기', '2기'], cohortRules: [{ key: 'op1', cohort: '1기' }] } });
    const ord = (no, key, x) => { const o = order(no, M2, [82]); Object.assign(o.sections[0].sectionItems[0].productInfo, { optionDetailCode: key, optionInfo: { 기수: '2기' } }); im.orders[no] = Object.assign(o, x); };
    // 결제일: 결제한 때 → 없으면 주문한 때 → 읽을 수 없으면 빈칸
    const W = '2026-12-25T01:00:00.000Z', P = '2026-12-26T02:00:00.000Z', PAID = [{ paymentStatus: 'PAYMENT_COMPLETE', paymentCompleteTime: P }]; assert.deepEqual([{ wtime: W, payments: PAID }, { wtime: W }, { wtime: '이상한 값' }, {}].map((x) => shape({ orderNo: 1, ...x }).paidAt), [P, W, '', '']);
    ord('920001', 'op2', { wtime: W, payments: PAID }); await s.adm('POST', '/admin/sync', {}); r = (await s.adm('GET', '/admin/unset-orders')).data; assert.equal(r[0].at, P, T('결제일'));
    assert.deepEqual([r.length, r[0].name, r[0].cohorts, r[0].options], [1, '회원2', ['1기', '2기'], [{ key: 'op2', label: '기수: 2기' }]]); assert.equal((await s.adm('GET', '/admin/alerts')).data.unset, 1);
    const put = (b) => s.adm('POST', '/admin/unset-orders', { orderNo: '920001', courseId: C2, ...b }); assert.equal((await put({ cohort: '9기' })).status, 400); assert.equal((await put({ cohort: '1기', orderNo: 'x' })).status, 404);
    r = await put({ cohort: '2기' }); assert.deepEqual([r.data.cohort, r.data.source, r.data.status], ['2기', 'order', 'active']); assert.equal((await s.adm('GET', '/admin/alerts')).data.unset, 0); assert.equal((await put({ cohort: '2기' })).status, 404);
    assert.deepEqual((await s.adm('GET', '/admin/courses')).data.find((c) => c.id === C2).cohortCounts, { '2기': 1 });
    im.orders['920001'].payments[0].paymentStatus = 'REFUND_COMPLETE'; await s.adm('POST', '/admin/sync', {}); assert.equal(s.db.enrollments.find((e) => e.order_no === '920001').status, 'canceled', T('환불하면 자동으로 빠짐'));
    ord('920002', 'op3'); await s.adm('POST', '/admin/sync', {}); im.orders['920002'].payments[0].paymentStatus = 'REFUND_COMPLETE'; assert.equal((await put({ orderNo: '920002', cohort: '1기' })).status, 409, T('그사이 환불한 주문은 등록 안 됨'));
  }

  { // 알림의 가장 최근 시각(B11): 세는 글만, 없으면 null
    const s = mk({ pg }), ME = 'm20261227latest0000' + +pg, me = await at(s, ME), LA = async (p) => { const { data } = await s.adm('GET', '/admin/' + p), a = data.alerts || data; return [a.latestQAAt, a.latestSubmissionAt, a.latestCommentAt]; }, talk = '/student/lessons/' + L(1) + '/comments', same = (x, y) => Math.abs(Date.parse(x) - Date.parse(y)) < 1; await enroll(s, ME, C1);
    assert.deepEqual(await LA('alerts'), [null, null, null]);
    for (const n of ['1', '2']) await me('POST', talk, { body: '질문 ' + n, kind: 'qa' }); await me('POST', '/student/assignments/' + TASK, { body: '소감' }); await me('POST', talk, { body: '댓글' });
    const row = (x) => s.db.comments.find((y) => y.body === x); row('질문 1').created_at = '2026-12-01T00:00:00.000Z'; row('질문 2').created_at = '2026-12-02T00:00:00.000Z'; Object.assign(s.db.submissions[0], { created_at: '2026-12-03T00:00:00.000Z', updated_at: '2026-12-04T00:00:00.000Z' });
    for (const p of ['alerts', 'dashboard']) { const v = await LA(p); assert.ok(same(v[0], '2026-12-02') && same(v[1], '2026-12-04') && same(v[2], row('댓글').created_at), T(p + ' ' + v)); }
    await s.adm('PATCH', '/admin/comments/' + row('질문 2').id, { answer: '답' }); await s.adm('PATCH', '/admin/submissions/' + TASK + '/' + ME, { status: 'passed' }); await new Promise((r) => setTimeout(r, 5)); await s.adm('POST', '/admin/comments/read'); const v = await LA('alerts'); assert.ok(same(v[0], '2026-12-01'), T('답한 질문은 빠짐')); assert.deepEqual(v.slice(1), [null, null], T('채점한 것·읽은 댓글은 빠짐'));
  }

  { // 강사로 관리 화면: 맡은 강좌·기수만
    const s = mk({ pg }); await s.adm('PATCH', '/admin/courses/' + C1, { opts: { cohorts: ['1기', '2기'] } }); await enroll(s, M2, C1, { cohort: '2기' }); await enroll(s, M3, C2); s.db.members.push({ code: TEACH, name: '박강사', email: 't@example.com', phone: null, groups: null, created_at: new Date().toISOString() });
    const me = await at(s), b = await at(s, M2), d = await at(s, M3), say = async (f, n) => (await f('POST', '/student/lessons/' + L(n) + '/comments', { body: '질문', kind: 'qa' })).data.pop(), q1 = await say(me, 1), q2 = await say(b, 1), q3 = await say(d, 4);
    const staff = (x) => s.adm('PATCH', '/admin/config', { staff: [{ code: TEACH, role: 'instructor', name: '박 선생님', courses: [C1], ...x }] }); await staff();
    let tc = await at(s, TEACH); assert.equal((await tc('GET', '/admin/courses')).status, 401, T('스위치를 켜기 전에는 강사도 못 들어옴')); await s.adm('PATCH', '/admin/config', { rules: { teacherAdmin: true } });
    assert.deepEqual((await tc('GET', '/admin/me')).data, { name: '박 선생님', role: 'instructor', scoped: true, courses: [C1] });
    assert.equal((await me('GET', '/admin/me')).status, 401, T('수강생은 못 들어옴'));
    const see = async () => [(await tc('GET', '/admin/courses')).data.length, (await tc('GET', '/admin/enrollments')).data.length, (await tc('GET', '/admin/comments')).data.length, (await tc('GET', '/admin/alerts')).data.unanswered, (await tc('GET', '/admin/dashboard')).data.students];
    assert.deepEqual(await see(), [1, 2, 2, 2, 2], T('맡은 강좌만'));
    assert.equal((await tc('PATCH', '/admin/comments/' + q1.id, { answer: '답' })).status, 200); assert.deepEqual((await me('GET', '/student/qna')).data[0].answerBy, '박 선생님'); assert.equal((await tc('PATCH', '/admin/comments/' + q3.id, { answer: '답' })).status, 404, T('남의 강좌 질문'));
    for (const [m, p, x] of [['PATCH', '/admin/config', {}], ['PATCH', '/admin/config', { staff: [] }], ['PATCH', '/admin/config', { categories: [], rules: { assistantAll: true } }], ['PATCH', '/admin/config', { instructorScope: false }], ['GET', '/admin/members'], ['PATCH', '/admin/courses/' + C2, { title: 'x' }], ['POST', '/admin/courses/' + C2 + '/lessons', { title: 'x' }], ['POST', '/admin/courses/' + C2 + '/assignments', { title: 'x' }], ['POST', '/admin/courses/' + C2 + '/materials/upload', { type: 'image/png', size: 9 }], ['GET', '/admin/courses/' + C2 + '/cert'], ['PATCH', '/admin/courses/' + C1, { product_no: 82 }], ['PATCH', '/admin/courses/' + C1, { groups: ['g1'] }], ['PATCH', '/admin/courses/' + C1, { opts: { deleted: true } }], ['POST', '/admin/courses', { title: 'x', product_no: 1 }], ['GET', '/admin/groups'], ['GET', '/admin/products'], ['GET', '/admin/imweb'], ['POST', '/admin/sync', {}], ['GET', '/admin/events'], ['GET', '/admin/unset-orders'], ['GET', '/admin/videos/account'], ['POST', '/admin/videos/123456/delete', {}]]) assert.equal((await tc(m, p, x)).status, 403, T('운영자만 ' + p));
    assert.equal((await tc('GET', '/admin/members/' + M3)).status, 404); assert.equal((await tc('GET', '/admin/members/' + M2)).status, 200);
    await me('POST', '/student/assignments/' + TASK, { body: '소감' }); const fp = (n) => tc('GET', '/admin/file?path=' + encodeURIComponent(n)); assert.equal((await fp('tasks/' + TASK + '/' + MEMBER + '/a.pdf')).status, 200); assert.equal((await fp('materials/' + C2 + '/a.pdf')).status, 403);
    await staff({ cohorts: ['2기'] }); assert.deepEqual(await see(), [1, 1, 1, 1, 1], T('맡은 기수만')); assert.equal((await tc('GET', '/admin/submissions')).data.length, 0); assert.equal((await tc('PATCH', '/admin/submissions/' + TASK + '/' + MEMBER, { status: 'passed' })).status, 404); assert.equal((await tc('PATCH', '/admin/comments/' + q2.id, { answer: '답' })).status, 200);
    await staff({ courses: [] }); assert.deepEqual(await see(), [0, 0, 0, 0, 0], T('담당이 없으면 아무것도 못 봄'));
    await s.adm('PATCH', '/admin/config', { instructorScope: false }); assert.equal((await tc('GET', '/admin/enrollments')).data.length, 3, T('제한을 끄면 전체'));
    // 연동 배지: 참·거짓만. 끊겼으면 false
    const im = async (f) => (await f('GET', '/admin/dashboard')).data.imwebConnected; assert.deepEqual([await im(tc), await im(s.adm)], [false, false]); s.db.settings.push({ key: 'imweb', value: { refreshToken: 'dev' }, updated_at: new Date().toISOString() }); assert.deepEqual([await im(tc), await im(s.adm)], [true, true], T('연동됨')); const lost = async (f) => (await f('GET', '/admin/dashboard')).data.imwebLost; assert.deepEqual([await lost(tc), await lost(s.adm)], [false, false]); s.db.settings[s.db.settings.length - 1].value = { error: '끊김' }; assert.deepEqual([await lost(tc), await lost(s.adm), await im(tc)], [true, true, false], T('강사도 끊기면 imwebLost true')); s.db.settings.pop();
    await s.adm('PATCH', '/admin/config', { instructorScope: true });
    // 조교: 관리 화면 없음. 모든 강의 열람은 스위치를 켠 뒤에만
    await staff({ role: 'ta', courses: [] }); assert.equal((await tc('GET', '/admin/me')).status, 401); assert.equal((await tc('GET', '/student/lessons/' + L(1))).status, 403); await s.adm('PATCH', '/admin/config', { rules: { assistantAll: true } }); assert.equal((await tc('GET', '/student/lessons/' + L(1))).status, 200); assert.equal((await tc('POST', '/student/comments/' + q1.id + '/answer', { answer: 'x' })).status, 403, T('조교는 답변 못 함'));
    // 본인 확인이 없는 운영 서버에서는 강사 입장을 열지 않아요
    await staff(); s.env.DEV_LOGIN = ''; assert.equal((await tc('GET', '/admin/me')).status, 403, T('본인 확인을 켜기 전')); s.env.LMS_AUTH_MODE = 'supabase'; assert.equal((await tc('GET', '/admin/me')).status, 200);
    const cfg = (await s.adm('GET', '/admin/config')).data.staff[0]; assert.deepEqual([cfg.memberName, cfg.email], ['박강사', 't@example.com']); assert.equal(s.db.settings.find((x) => x.key === 'config').value.staff[0].email, undefined, T('연락처는 설정에 저장 안 함'));
  }

  { // 강사: 맡은 강좌의 내용·영상·수강생만. 공개 설정·강좌옵션·새 강좌·노출·카테고리·수강 등록과 취소는 범위 제한을 끈 뒤에만(12/27 채점 A42)
    const vf = fakeVimeo('http://x'), s = mk({ pg, env: { VIMEO_TOKEN: 'dev-vimeo', VIMEO_FETCH: vf } }), conf = (b) => s.adm('PATCH', '/admin/config', b), staff = (x) => conf({ staff: [{ code: TEACH, role: 'instructor', name: '박 선생님', courses: [C1], ...x }, { code: M3, role: 'ta', courses: [] }] });
    await staff(); await conf({ rules: { teacherAdmin: true }, categories: ['가', '나'], sections: [{ id: 's1', name: '추천', courses: [{ id: C2 }, { id: C1 }] }] }); await s.adm('PATCH', '/admin/courses/' + C2, { categories: ['나'] }); await s.adm('PATCH', '/admin/courses/' + C1, { opts: { cohorts: ['1기', '2기'] } }); await enroll(s, M2, C2); const e2 = s.db.enrollments.find((e) => e.course_id === C2).id;
    const tc = await at(s, TEACH), all = async () => (await s.adm('GET', '/admin/courses')).data; assert.deepEqual([(await tc('GET', '/student/config')).data.teacherAdmin, (await (await at(s))('GET', '/student/config')).data.teacherAdmin], [true, false], T('강사에게만 관리 화면 링크'));
    // 강좌·강의·과제
    const mine = (await s.adm('POST', '/admin/courses', { title: '강사 강좌' })).data; await staff({ courses: [C1, mine.id] }); assert.deepEqual((await tc('GET', '/admin/courses')).data.map((c) => c.id), [C1, mine.id]);
    const before = JSON.stringify([s.db.courses, s.db.enrollments, s.db.settings.find((x) => x.key === 'config')]), OWNER_DID = [['POST', '/admin/courses', { title: 'x' }], ...[{ published: false }, { published: true }, { open_at: null }, { opts: { cohorts: ['9기'] } }, { opts: { cert_tpl: null } }, { days: 3 }, { apply_open: true }, { approval: true }, { capacity: 1 }, { cohort: '1기' }, { sort: 1 }, { section: '추천' }].map((x) => ['PATCH', '/admin/courses/' + C1, { title: 'x', ...x }]), ['PATCH', '/admin/config', { sections: [] }], ['PATCH', '/admin/config', { categories: ['가', '나', '다'] }], ['POST', '/admin/categories/rename', { from: '가', to: '다' }], ['POST', '/admin/categories/delete', { name: '가' }], ['POST', '/admin/enrollments', { member_code: M2, course_id: C1 }]];
    for (const [m, p, x] of OWNER_DID) { const q = await tc(m, p, x); assert.deepEqual([q.status, q.data.error], [403, '운영자만 할 수 있습니다'], T(m + ' ' + p + ' ' + JSON.stringify(x))); } assert.equal(JSON.stringify([s.db.courses, s.db.enrollments, s.db.settings.find((x) => x.key === 'config')]), before, T('아무것도 바뀌지 않음'));
    assert.equal((await tc('PATCH', '/admin/courses/' + C1, { title: '고친 제목', summary: '소개', categories: ['가'], product_no: 103, groups: [] })).data.title, '고친 제목', T('상품·그룹이 그대로면 저장됨'));
    const l = (await tc('POST', '/admin/courses/' + mine.id + '/lessons', { title: '첫 강의' })).data; assert.equal((await tc('PATCH', '/admin/lessons/' + l.id, { title: '1강' })).data.title, '1강'); assert.equal((await tc('POST', '/admin/lessons/' + l.id + '/delete', {})).status, 200);
    assert.equal((await tc('PATCH', '/admin/lessons/' + L(4), { title: 'x' })).status, 404); assert.equal((await tc('POST', '/admin/lessons/' + L(4) + '/delete', {})).status, 404); assert.equal(s.db.lessons.find((x) => x.id === L(4)).title, '1주차. 오리엔테이션', T('남의 강의는 그대로'));
    const a = (await tc('POST', '/admin/courses/' + mine.id + '/assignments', { title: '과제' })).data; assert.equal((await tc('PATCH', '/admin/assignments/' + a.id, { title: '과제 1' })).status, 200);
    // 영상: 내가 올린 것과 맡은 강좌에 쓰는 것만
    const theirs = (await s.adm('POST', '/admin/videos', { name: '남의 영상', size: 3 })).data.id, own = (await tc('POST', '/admin/videos', { name: '내 영상', size: 3 })).data.id; assert.deepEqual((await tc('GET', '/admin/videos')).data.videos.map((x) => [x.id, x.by]), [[own, '박 선생님']]); assert.deepEqual([(await tc('GET', '/admin/videos/' + own)).status, (await tc('GET', '/admin/videos/' + theirs)).status], [200, 404]);
    // 수강생: 기간·진도 초기화만. 등록·취소는 끝나는 날로 돌려서도 못 해요. 남의 강좌 수강생은 못 보고 못 바꿔요
    const e = (await enroll(s, M2, C1)).data, set = async (x) => (await tc('PATCH', '/admin/enrollments/' + e.id, x)).status; assert.equal((await tc('PATCH', '/admin/enrollments/' + e.id, { days: 5 })).status, 200); assert.equal((await tc('POST', '/admin/enrollments/' + e.id + '/reset-progress', {})).status, 200);
    assert.deepEqual([(await tc('POST', '/admin/enrollments', { member_code: M2, course_id: C2 })).status, (await tc('PATCH', '/admin/enrollments/' + e2, { status: 'canceled' })).status, (await tc('POST', '/admin/enrollments/' + e2 + '/reset-progress', {})).status], [403, 404, 404]);
    assert.deepEqual((await tc('GET', '/admin/members/list')).data.list.map((x) => x.code).sort(), [MEMBER, M2].sort()); assert.deepEqual([await set({ status: 'canceled' }), await set({ status: 'canceled', reason: '기수에서 제외' }), await set({ status: 'expired' }), await set({ ends_at: '2026-01-01' })], [403, 403, 403, 403], T('수강 취소'));
    await s.adm('PATCH', '/admin/enrollments/' + e.id, { status: 'expired' }); assert.deepEqual([await set({ status: 'active' }), await set({ days: 5 })], [403, 403], T('다시 등록')); await s.adm('PATCH', '/admin/enrollments/' + e.id, { status: 'active', ends_at: '2026-01-01' }); assert.equal(await set({ days: 5 }), 403, T('끝나는 날이 지난 줄을 다시 열기')); await s.adm('PATCH', '/admin/enrollments/' + e.id, { status: 'canceled' });
    // 설정: 맡은 강좌의 것만 보이고, 범위 제한을 끄면 노출·카테고리·새 강좌·공개·옵션·수강 등록도 돼요(운영진·사이트 설정은 여전히 운영자만)
    let c = (await tc('GET', '/admin/config')).data; assert.deepEqual([c.staff, c.groups, c.origins, c.sections[0].courses], [[], [], undefined, [{ id: C1, isVisible: true }]]);
    await conf({ instructorScope: false }); assert.equal((await tc('GET', '/admin/me')).data.scoped, false);
    c = (await tc('PATCH', '/admin/config', { sections: [{ id: 's1', name: '바꾼 이름', courses: [{ id: C1, isVisible: false }, { id: C2 }] }] })).data; assert.equal(c.staff.length, 0);
    assert.deepEqual((await s.adm('GET', '/admin/config')).data.sections, [{ id: 's1', name: '추천', courses: [{ id: C1, isVisible: false }, { id: C2, isVisible: true }] }], T('섹션 이름은 그대로')); assert.equal((await tc('PATCH', '/admin/config', { sections: [{ id: 's9', name: '새', courses: [] }] })).status, 403);
    assert.deepEqual([(await tc('PATCH', '/admin/config', { categories: ['나', '라'] })).status, (await tc('POST', '/admin/categories/rename', { from: '라', to: '마' })).status], [200, 200]); assert.deepEqual((await s.adm('GET', '/admin/config')).data.categories, ['나', '마']);
    assert.ok((await tc('POST', '/admin/courses', { title: '새 강좌' })).data.id); assert.deepEqual([(await tc('PATCH', '/admin/courses/' + C1, { published: true, days: 30, opts: { show_count: true } })).status, (await tc('POST', '/admin/enrollments', { member_code: M2, course_id: C1 })).data.status, (await tc('PATCH', '/admin/enrollments/' + e2, { status: 'canceled' })).data.status], [200, 'active', 'canceled']); assert.equal((await s.adm('GET', '/admin/config')).data.staff.length, 2, T('운영진 목록은 그대로'));
    // 강좌 전용 수료증
    const logo = 'data:image/png;base64,AAAA'; assert.equal((await tc('PATCH', '/admin/courses/' + C1, { opts: { cert_tpl: { title: '수료', logo } } })).status, 200); assert.deepEqual([(await tc('GET', '/admin/courses/' + C1 + '/cert')).data.logo, (await tc('PATCH', '/admin/config', { cert: { title: 'x' } })).status], [logo, 403]); await conf({ instructorScope: true });
    // 기수만 맡은 강사: 그 기수 수강생만 관리하고, 강좌 내용은 못 바꿔요
    await staff({ cohorts: ['2기'] }); assert.deepEqual([(await tc('PATCH', '/admin/courses/' + C1, { title: 'x' })).status, (await tc('POST', '/admin/courses', { title: 'x' })).status, (await tc('PATCH', '/admin/lessons/' + L(1), { title: 'x' })).status, (await tc('GET', '/admin/videos')).status], [403, 403, 403, 403]);
    assert.equal((await tc('POST', '/admin/enrollments', { member_code: M3, course_id: C1, cohort: '2기' })).status, 403); const e3 = (await enroll(s, M3, C1, { cohort: '2기' })).data; assert.equal(e3.cohort, '2기'); assert.equal((await tc('PATCH', '/admin/enrollments/' + e3.id, { cohort: '1기' })).status, 403, T('다른 기수로 옮기지 못함'));
    assert.equal((await all()).find((x) => x.id === C1).title, '고친 제목'); assert.equal((await (await at(s, M3))('GET', '/admin/me')).status, 401, T('조교는 못 들어옴'));
  }

  { // 담당 구분: courses 에 있으면 기수 지정이 있어도 강좌 전체, cohorts 에만 있으면 그 강좌의 그 기수만
    const s = mk({ pg }), opts = { cohorts: ['1기', '2기'] }, who = (x) => s.adm('PATCH', '/admin/config', { staff: [{ code: TEACH, role: 'instructor', name: '박', ...x }], rules: { teacherAdmin: true } });
    for (const c of [C1, C2]) await s.adm('PATCH', '/admin/courses/' + c, { opts, categories: [c === C1 ? '가' : '나'] }); await s.adm('PATCH', '/admin/config', { categories: ['가', '나'] });
    for (const c of [C1, C2]) for (const [m, k] of [[M2, '1기'], [M3, '2기']]) assert.equal((await enroll(s, m, c, { cohort: k })).status, 200);
    const tc = await at(s, TEACH), seen = async () => (await tc('GET', '/admin/enrollments')).data.filter((e) => e.member_code !== MEMBER).map((e) => [e.course_id === C1 ? 1 : 2, e.cohort]).sort().join(' ');
    const saved = (await who({ courses: [C1], cohorts: { [C1]: ['1기'], [C2]: ['1기', ' ', ''], [C3]: [], 엉뚱: ['1기'] } })).data.staff[0]; assert.deepEqual([saved.courses, saved.cohorts], [[C1], { [C1]: ['1기'], [C2]: ['1기'] }], T('강좌별로 저장, 빈 것·없는 형식은 버림'));
    assert.equal(await seen(), '1,1기 1,2기 2,1기', T('강좌 담당은 전체, 기수 담당은 그 기수만')); assert.deepEqual((await tc('GET', '/admin/me')).data.courses.sort(), [C1, C2]);
    const teach = (await tc('GET', '/student/teach')).data; assert.deepEqual(teach.map((c) => [c.id, c.students.length]), [[C1, 3], [C2, 1]], T('강의 관리 화면도 같음'));
    // 통째로 맡은 강좌의 내용은 고치고, 기수만 맡은 강좌는 못 고쳐요
    assert.equal((await tc('PATCH', '/admin/courses/' + C1, { title: '내 강좌' })).status, 200); assert.equal((await tc('PATCH', '/admin/lessons/' + L(1), { title: '1강' })).status, 200);
    for (const [m, p, b] of [['PATCH', '', { title: 'x' }], ['POST', '/lessons', { title: 'x' }], ['POST', '/assignments', { title: 'x' }], ['POST', '/materials/upload', { type: 'application/pdf', size: 9 }], ['POST', '/materials/rename', { from: 'a', to: 'b' }], ['GET', '/cert']]) assert.equal((await tc(m, '/admin/courses/' + C2 + p, b)).status, 403, T('기수만 맡은 강좌: ' + m + p));
    assert.equal((await tc('PATCH', '/admin/lessons/' + L(4), { title: 'x' })).status, 403); assert.equal((await tc('POST', '/admin/lessons/' + L(4) + '/delete', {})).status, 403); 
    assert.equal((await tc('GET', '/admin/courses/' + C2 + '/materials/opens?title=x')).data.not.length, 1);
    // 수강생: 기수만 맡은 강좌는 그 기수 안에서만
    const row = (c, m) => s.db.enrollments.find((e) => e.course_id === c && e.member_code === m); assert.deepEqual([(await tc('PATCH', '/admin/enrollments/' + row(C2, M3).id, { days: 5 })).status, (await tc('PATCH', '/admin/enrollments/' + row(C2, M2).id, { cohort: '2기' })).status, (await tc('PATCH', '/admin/enrollments/' + row(C1, M2).id, { cohort: '2기' })).status], [404, 403, 200]);
    // 공지도 강좌마다
    const list = (await tc('GET', '/admin/notices')).data.courses; assert.deepEqual(list.map((c) => [c.id, c.cohorts, c.whole]), [[C1, ['1기', '2기'], true], [C2, ['1기'], false]]); const say = (course_id, cohort) => tc('POST', '/admin/notices', { course_id, cohort, title: 't', body: 'b' }); assert.deepEqual([(await say(C1, '')).status, (await say(C2, '2기')).status, (await say(C2, '')).status, (await say(C2, '1기')).data.editable], [200, 403, 400, true]);
    // 기수만 맡은 강좌뿐이면 새 강좌도 못 만들고, 맡지 않은 강좌는 안 보여요. 예전 배열은 맡은 강좌 모두에 그대로 걸려요
    await who({ courses: [], cohorts: { [C2]: ['2기'] } }); assert.equal(await seen(), '2,2기'); assert.deepEqual([(await tc('POST', '/admin/courses', { title: 'x' })).status, (await tc('PATCH', '/admin/courses/' + C1, { title: 'x' })).status, (await tc('GET', '/student/config')).data.teacherAdmin], [403, 403, true]);
    await who({ courses: [C1, C2], cohorts: ['2기'] }); assert.equal(await seen(), '1,2기 1,2기 2,2기', T('예전 배열')); await who({ role: 'ta', courses: [], cohorts: { [C2]: ['1기'] } }); assert.deepEqual([(await say(C2, '1기')).status, (await say(C1, '1기')).status, (await tc('GET', '/admin/enrollments')).status], [200, 403, 403], T('조교: 기수만 맡아도 그 기수 공지'));
  }

  { // 기수에서 제외: 옮기기 전에 듣던 기수가 있으면 취소하지 않고 그 상태로
    const s = mk({ pg }), day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10), LEAVE = { status: 'canceled', reason: '기수에서 제외' }, same = (a, b) => Date.parse(a) === Date.parse(b);
    await s.adm('PATCH', '/admin/courses/' + C1, { opts: { cohorts: ['1기', '2기', '3기'], periods: [{ cohort: '1기', start: day(-9), end: day(9) }, { cohort: '2기', start: day(-5), end: day(20) }] } });
    const e = (await enroll(s, M2, C1, { cohort: '1기' })).data, get = () => s.db.enrollments.find((x) => x.id === e.id), put = (b, by) => (by || s.adm)('PATCH', '/admin/enrollments/' + e.id, b);
    await put({ cohort: '2기' }); assert.deepEqual([get().prev.cohort, get().prev.source, same(get().prev.ends_at, e.ends_at), same(get().ends_at, e.ends_at)], ['1기', 'manual', true, false], T('이전 기수·기간·출처를 남김'));
    let r = (await put(LEAVE)).data; assert.deepEqual([r.status, r.cohort, same(r.starts_at, e.starts_at), same(r.ends_at, e.ends_at), r.source, r.prev, r.closed], ['active', '1기', true, true, 'manual', null, null], T('이전 기수로'));
    assert.equal((await put(LEAVE)).data.status, 'canceled', T('이전 기수가 없으면 취소')); await put({ status: 'active' }); assert.equal(get().prev || null, null);
    // 옮겼다가 도로 옮기면 남기지 않고, 그냥 수강 취소는 그대로 취소예요
    await put({ cohort: '2기' }); await put({ cohort: '1기' }); assert.equal(get().prev, null); await put({ cohort: '2기' }); r = (await put({ status: 'canceled', reason: '관리자 취소' })).data; assert.deepEqual([r.status, r.prev], ['canceled', null], T('수강 취소'));
    // 끝난 기수에서 옮겨 온 사람은 만료로, 없어진 기수면 취소
    await put({ status: 'active', cohort: '1기' }); get().ends_at = get().starts_at = '2026-12-01T00:00:00.000Z'; await put({ status: 'active', cohort: '2기' }); assert.equal(get().prev.cohort, '1기'); r = (await put(LEAVE)).data; assert.deepEqual([r.status, r.cohort], ['expired', '1기'], T('끝난 기수는 만료 상태로'));
    await put({ status: 'active', cohort: '2기' }); await s.adm('PATCH', '/admin/courses/' + C1, { opts: { cohorts: ['2기', '3기'], periods: [] } }); assert.equal((await put(LEAVE)).data.status, 'canceled', T('이전 기수가 강좌에서 없어짐'));
    // 기수만 맡은 강사는 빼지 못하고(수강 취소는 운영자만), 주문 수강은 되돌린 뒤에도 환불하면 닫혀요
    await s.adm('PATCH', '/admin/config', { staff: [{ code: TEACH, role: 'instructor', courses: [], cohorts: { [C1]: ['3기'] } }], rules: { teacherAdmin: true } }); await put({ status: 'active', cohort: '2기' }); await put({ cohort: '3기' }); const tc = await at(s, TEACH);
    assert.deepEqual([(await put(LEAVE, tc)).status, (await put(LEAVE)).data.cohort, (await put({ days: 3 }, tc)).status], [403, '2기', 404], T('기수 담당 강사'));
    const o = s.db.enrollments.find((x) => x.member_code === MEMBER); for (const k of ['2기', '3기']) await s.adm('PATCH', '/admin/enrollments/' + o.id, { cohort: k }); r = (await s.adm('PATCH', '/admin/enrollments/' + o.id, LEAVE)).data; assert.deepEqual([r.cohort, r.locked || false, r.order_no], ['2기', false, o.order_no]);
  }

  { // 기수로 쓸 옵션 이름 · 자료 이름 검사 · 사진 과제 한 번만
    const s = mk({ pg }), me = await at(s), put = (b) => s.adm('PATCH', '/admin/courses/' + C1, b), opt = (r) => r.data.opts.cohortOption;
    assert.equal(opt(await put({ opts: { cohortOption: ' 기수 선택 ' } })), '기수 선택'); assert.equal(opt(await put({ product_no: 103, opts: { mode: 'seq' } })), '기수 선택', T('같은 상품이면 그대로')); assert.equal((await s.adm('GET', '/admin/courses')).data.find((c) => c.id === C1).opts.cohortOption, '기수 선택');
    const c = (await put({ product_no: 104 })).data.opts; assert.deepEqual([c.cohortOption, c.mode], ['', 'seq'], T('상품이 바뀌면 비움')); assert.equal(opt(await put({ product_no: 105, opts: { cohortOption: '가'.repeat(80) } })).length, 60, T('새 상품과 함께 고른 값은 저장')); assert.equal(opt(await put({ product_no: null })), '');
    const file = 'materials/' + C1 + '/a.pdf', long = '가'.repeat(251), name = async (to) => { const r = await s.adm('POST', '/admin/courses/' + C1 + '/materials/rename', { from: '안내', to }); return r.data.error || r.status; }; await put({ materials: [{ title: '안내', file }] });
    assert.equal(await name('  '), '파일 이름을 입력해 주세요'); for (const x of '\\/:*?"<>|') assert.equal(await name('1주차' + x), '파일 이름에 \\ / : * ? " < > | 는 쓸 수 없습니다', T(x)); assert.equal(await name(long + '가'), '파일 이름이 너무 깁니다', T('확장자까지 256자')); assert.equal(await name(long), 200, T('255자'));
    assert.match(decodeURIComponent((await me('POST', '/student/courses/' + C1 + '/materials', { title: long })).data.url), /가\.pdf$/, T('긴 이름도 확장자까지 받음'));
    await s.adm('PATCH', '/admin/assignments/' + TASK, { kind: 'photo' }); const a = '/student/assignments/' + TASK, shot = { file: 'tasks/' + TASK + '/' + MEMBER + '/a.jpg' }; assert.equal((await me('POST', a, shot)).status, 200); assert.equal((await me('GET', a)).data.editable, true, T('스위치가 꺼져 있으면 채점 전까지 고침')); assert.equal((await me('POST', a, shot)).status, 200);
    await s.adm('PATCH', '/admin/config', { rules: { lockTasks: true } }); assert.equal((await me('GET', a)).data.editable, false); assert.equal((await me('POST', a, shot)).status, 409, T('사진 과제는 낸 뒤 닫힘'));
  }

  { // 과제 목록은 새것 먼저(강의 화면의 과제 탭도) · 관리 길의 오류 안내는 '~습니다'
    const s = mk({ pg }), me = await at(s); await s.adm('POST', '/admin/courses/' + C1 + '/assignments', { title: '나중 과제' });
    for (const q of ['', '?lesson=' + L(1)]) assert.deepEqual((await me('GET', '/student/assignments' + q)).data.map((x) => x.title), ['나중 과제', '세미나 소감 쓰기'], T('새 과제 먼저'));
    assert.match((await s.adm('PATCH', '/admin/courses/' + C2, { product_no: 103 })).data.error, /강좌에 연결된 상품입니다$/); assert.match((await s.adm('GET', '/admin/none')).data.error, /없는 주소입니다/);
    const get = s.store.list; s.store.list = async () => { throw new Error('일부러'); }; const log = console.error; console.error = () => {}; const r = await s.adm('GET', '/admin/courses'); console.error = log; s.store.list = get; assert.deepEqual([r.status, r.data.error], [500, '서버 오류가 발생했습니다']);
  }

  { // 설정: 도메인 20개 · 결제 후 문구 30자 · 구매 전 문구(비어 있으면 그대로) · 강사는 동시 재생 제한 없음 · 영상 용량·이어 읽기
    const vf = fakeVimeo('http://x'), s = mk({ pg, env: { VIMEO_TOKEN: 'dev-vimeo', VIMEO_FETCH: vf } }), o = (n) => Array.from({ length: n }, (_, i) => 'https://a' + i + '.kr'), conf = (b) => s.adm('PATCH', '/admin/config', b);
    assert.equal((await conf({ origins: o(20) })).status, 200); assert.equal((await conf({ origins: o(21) })).status, 400); assert.equal((await conf({ productText: '가'.repeat(40) })).data.productText.length, 30);
    assert.deepEqual((await s.call('GET', '/student/config?product=103')).data.before, ''); await conf({ productBefore: '강의 수강하기' }); assert.equal((await s.call('GET', '/student/config?product=103')).data.before, '강의 수강하기'); assert.equal((await s.call('GET', '/student/config?product=999')).data.before, '', T('강좌와 이어지지 않은 상품은 그대로')); await conf({ productButton: false }); assert.equal((await s.call('GET', '/student/config?product=103')).data.before, '', T('상품 버튼 바꾸기를 끄면 원래 버튼')); await conf({ productButton: true });
    await conf({ staff: [{ code: MEMBER, role: 'instructor', courses: [C1] }] }); const me = await at(s), play = (device) => me('POST', '/student/progress', { lessonId: L(1), watched: 1, device }); await play('a'); assert.equal((await play('b')).status, 200); await conf({ staff: [] }); await play('a'); assert.equal((await play('b')).status, 409);
    let id; for (let i = 0; i < 103; i++) id = (await s.adm('POST', '/admin/videos', { name: '영상' + i, size: 100 + i })).data.id;
    const vids = (await s.adm('GET', '/admin/videos')).data.videos; assert.equal(vids.length, 103, T('100개 넘게')); assert.deepEqual([vids.find((x) => x.id === id).size, vids[0].by], [202, '시니어퓨처']);
  }
  { // 영상 올리기 → 처리 상태 → 강의에 붙이면 길이·그림이 저절로, 강좌 그림이 비면 강의 그림, 미리보기 영상은 수강 중인 사람에게만
    const vf = fakeVimeo('http://x'), s = mk({ pg, env: { VIMEO_TOKEN: 'dev-vimeo', VIMEO_FETCH: vf } }), me = await at(s), other = await at(s, M2);
    const up = async (name) => { const v = (await s.adm('POST', '/admin/videos', { name, size: 3 })).data; assert.equal((await s.adm('GET', '/admin/videos/' + v.id)).data.state, 'uploading'); await vf(new Request(v.uploadLink, { method: 'PATCH', headers: { 'upload-offset': '0' }, body: 'abc' })); return v.id; };
    const a = await up('a.mp4'), b = await up('b.mp4'); assert.equal((await s.adm('GET', '/admin/videos/' + a)).data.state, 'encoding'); await s.adm('GET', '/admin/videos'); assert.equal((await s.adm('GET', '/admin/videos/' + a)).data.state, 'ready', T('처리 끝')); assert.equal((await s.adm('GET', '/admin/videos/123456')).status, 404);
    const pic = (id) => 'https://i.vimeocdn.com/video/' + id + '_640x360', l = (await s.adm('POST', '/admin/courses/' + C1 + '/lessons', { title: '올린 강의', vimeo: a })).data; assert.deepEqual([l.duration, l.thumb], [62, pic(a)], T('길이·그림 자동'));
    const swap = (await s.adm('PATCH', '/admin/lessons/' + l.id, { vimeo: b, duration: 0 })).data; assert.deepEqual([swap.duration, swap.thumb], [62, pic(b)], T('영상을 바꾸면 그림도'));
    await s.adm('PATCH', '/admin/lessons/' + l.id, { thumb: 'https://example.com/my.jpg' }); assert.equal((await s.adm('PATCH', '/admin/lessons/' + l.id, { vimeo: a })).data.thumb, 'https://example.com/my.jpg', T('직접 넣은 그림은 그대로'));
    await s.adm('PATCH', '/admin/courses/' + C1, { thumb: '' }); const c = (await me('GET', '/student/courses/' + C1)).data, o = (await other('GET', '/student/courses/' + C1)).data;
    assert.equal(c.thumb, 'https://example.com/my.jpg', T('강좌 그림이 비면 강의 그림')); assert.ok(/^\d{6,}$/.test(c.previewVideo), T('수강생은 미리보기')); assert.equal(o.previewVideo || '', '', T('수강 전에는 영상 번호를 안 줌')); assert.ok(!JSON.stringify(o).includes(a) && !JSON.stringify(c.lessons).includes(a));
    assert.equal((await s.call('GET', '/admin/videos/' + a)).status, 401);
  }
  { // Vimeo 요금제: 무료일 때도 Vimeo 에서 올린 영상을 골라 쓰고, 결제하면 코드 그대로 올리기·잠금이 켜져요. 강의에 안 쓰는 공개 영상은 안 건드려요
    const plan = { free: true }, vf = fakeVimeo('http://x', plan), s = mk({ pg, env: { ALLOW_ORIGINS: 'https://example.org', VIMEO_TOKEN: 'dev-vimeo', VIMEO_FETCH: vf } }), own = async (name) => (await (await vf(new Request('http://v/me/videos', { method: 'POST', headers: { authorization: 'bearer dev-vimeo' }, body: JSON.stringify({ name, upload: { approach: 'tus', size: 1 } }) }))).json()).uri.split('/').pop();
    assert.deepEqual((await mk({ pg }).adm('GET', '/admin/videos/account')).data, { connected: false }, T('토큰이 없을 때'));
    const a = await own('강의용'), b = await own('홍보용'), acct = async () => (await s.adm('GET', '/admin/videos/account')).data, sync = async () => { const r = (await s.adm('POST', '/admin/videos/domains')).data; return [r.locked, r.blocked]; }; await s.adm('POST', '/admin/courses/' + C1 + '/lessons', { title: 'Vimeo 에서 올린 강의', vimeo: a });
    let x = await acct(); assert.deepEqual([x.connected, x.free, x.open.map((o) => o.id)], [true, true, [a]]); const up = await s.adm('POST', '/admin/videos', { name: 'c', size: 5 }); assert.equal(up.status, 403); assert.match(up.data.error, /영상 선택/);
    assert.deepEqual(await sync(), [0, 1], T('무료: 잠그지 못한 수를 알려 줌'));
    plan.free = false; assert.equal((await s.adm('POST', '/admin/videos', { name: 'c', size: 5 })).status, 200, T('결제 뒤: 바로 올리기')); assert.deepEqual(await sync(), [1, 0]);
    x = await acct(); assert.deepEqual([x.free, x.open], [false, []]); assert.equal((await s.adm('GET', '/admin/videos/' + b)).data.locked, false, T('홍보용 공개 영상은 그대로'));
  }
  { // 결제하면 버튼을 누르지 않아도 정기 점검이 강의 영상만 잠가요
    const plan = { free: true }, vf = fakeVimeo('http://x', plan), s = mk({ pg, imweb: true, env: { ALLOW_ORIGINS: 'https://example.org', VIMEO_TOKEN: 'dev-vimeo', VIMEO_FETCH: vf } }), own = async (name) => (await (await vf(new Request('http://v/me/videos', { method: 'POST', headers: { authorization: 'bearer dev-vimeo' }, body: JSON.stringify({ name, upload: { approach: 'tus', size: 1 } }) }))).json()).uri.split('/').pop();
    const a = await own('강의용'), b = await own('홍보용'), cron = async () => (await s.call('POST', '/cron/sync', {}, 'dev-cron')).data.locked, is = async (id) => (await s.adm('GET', '/admin/videos/' + id)).data.locked; await s.adm('POST', '/admin/courses/' + C1 + '/lessons', { title: '강의', vimeo: a });
    assert.equal(await cron(), undefined, T('무료면 잠그지 않음')); plan.free = false; assert.equal(await cron(), 1, T('결제 뒤 자동 잠금')); assert.deepEqual([await is(a), await is(b), await cron()], [true, false, 0]);
    // 유료가 끊긴 동안 비공개(nobody)로 바뀐 영상: 다시 유료가 되면 강의에 쓰는 것만 점검이 되돌려요
    const hide = (id) => vf(new Request('http://v/videos/' + id, { method: 'PATCH', headers: { authorization: 'bearer dev-vimeo' }, body: JSON.stringify({ privacy: { view: 'nobody', embed: 'whitelist' } }) })), hid = async (id) => (await s.adm('GET', '/admin/videos/' + id)).data.hidden; await hide(a); await hide(b); plan.free = true; await cron(); assert.equal(await hid(a), true); plan.free = false;
    assert.deepEqual([await cron(), await hid(a), await is(a), await hid(b), await cron()], [1, false, true, true, 0], T('비공개로 바뀐 강의 영상'));
  }
  { // 잠그는 중에 한 번 실패한 영상은 다음 점검이 허용 도메인을 다시 넣어요(안 그러면 산 사람도 못 봐요). 하나가 실패해도 나머지는 잠그고, 허용 도메인이 없으면 잠그지 않아요
    const { resync } = await import('../server/vimeo.mjs'), fv = fakeVimeo('http://x'), puts = []; let failOn = null, hang = false;
    const vf = async (q) => { if (hang) return new Promise((_, no) => q.signal.addEventListener('abort', () => no(q.signal.reason))); if (q.method === 'PUT') { const id = q.url.split('/videos/')[1].split('/')[0]; puts.push(id); if (id === failOn) { failOn = null; return new Response('{}', { status: 429 }); } } return fv(q); };
    const s = mk({ pg, imweb: true, env: { ALLOW_ORIGINS: 'https://example.org', VIMEO_TOKEN: 'dev-vimeo', VIMEO_FETCH: vf } }), own = async (name) => (await (await fv(new Request('http://v/me/videos', { method: 'POST', headers: { authorization: 'bearer dev-vimeo' }, body: JSON.stringify({ name, upload: { approach: 'tus', size: 1 } }) }))).json()).uri.split('/').pop();
    const a = await own('첫째'), b = await own('둘째'), cron = async () => { puts.length = 0; const r = (await s.call('POST', '/cron/sync', {}, 'dev-cron')).data.locked; return [r, [...new Set(puts)].sort()]; }, mute = async (f) => { const log = console.error; console.error = () => {}; try { return await f(); } finally { console.error = log; } };
    assert.equal((await resync({ ...s.env, ALLOW_ORIGINS: 'http://localhost:1' }, new Set([a, b]), true, [], async () => {})).locked, 0, T('허용 도메인이 없으면 잠그지 않음')); assert.equal((await s.adm('GET', '/admin/videos/' + a)).data.locked, false);
    for (const vimeo of [a, b]) await s.adm('POST', '/admin/courses/' + C1 + '/lessons', { title: '강의', vimeo });
    failOn = b; assert.deepEqual(await mute(cron), [1, [a, b]], T('하나만 실패')); assert.deepEqual([await cron(), await cron()], [[0, [b]], [0, []]], T('다음 점검이 이어서 하고, 끝나면 그만'));
    failOn = a; const r = await mute(() => s.adm('POST', '/admin/videos/domains')); assert.equal(r.status, 502); assert.match(r.data.error, /1개의 재생 허용/); assert.deepEqual(await cron(), [0, [a]], T('버튼으로 하다 실패한 것도'));
    // Vimeo 가 답이 없으면 끊고 점검을 끝내요
    const real = AbortSignal.timeout; let alive; AbortSignal.timeout = () => real.call(AbortSignal, 30); hang = true;
    try { assert.equal(await mute(() => Promise.race([s.call('POST', '/cron/sync', {}, 'dev-cron').then((x) => x.status), new Promise((ok) => { alive = setTimeout(() => ok('답 없음'), 3000); })])), 200, T('Vimeo 무응답')); assert.equal((await s.adm('GET', '/admin/videos')).status, 502); } finally { AbortSignal.timeout = real; clearTimeout(alive); }
  }
  { // 처리 중에 붙인 영상의 길이는 정기 점검이 채우고, 비공개로 바뀐 영상은 관리자에게 알려요
    const plan = { free: true }, vf = fakeVimeo('http://x', plan), s = mk({ pg, imweb: true, env: { VIMEO_TOKEN: 'dev-vimeo', VIMEO_FETCH: vf } }), send = (m, p, b, h) => vf(new Request('http://v' + p, { method: m, headers: { authorization: 'bearer dev-vimeo', ...h }, body: b }));
    const j = await (await send('POST', '/me/videos', JSON.stringify({ name: '긴 강의', privacy: { view: 'nobody', embed: 'private' }, upload: { approach: 'tus', size: 1 } }))).json(), id = j.uri.split('/').pop();
    const L = (await s.adm('POST', '/admin/courses/' + C1 + '/lessons', { title: '처리 중', vimeo: id })).data; assert.equal(L.duration || 0, 0);
    await vf(new Request(j.upload.upload_link, { method: 'PATCH', headers: { 'Upload-Offset': '0', 'Tus-Resumable': '1.0.0' }, body: 'x' })); await s.call('POST', '/cron/sync', { quick: true }, 'dev-cron'); await s.call('POST', '/cron/sync', {}, 'dev-cron');
    assert.equal((await s.store.get('lessons', { id: L.id })).duration, 62, T('처리 끝난 길이')); const ac = (await s.adm('GET', '/admin/videos/account')).data; assert.deepEqual([ac.open, ac.hidden.map((x) => x.id)], [[], [id]]);
  }
  if (pg) console.log('실제형 DB 까지 통과');
}
console.log('test-g2 통과');