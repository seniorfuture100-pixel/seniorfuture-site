// 12/26 합치기(G1)에서 고친 서버 결함과 새 기능 시험. 메모리 DB 와 실제형 DB(가짜 PostgREST) 두 곳에서 같은 시험을 돌려요. 실행: node lms/dev/test-g1.mjs
import assert from 'node:assert/strict';
import { mk, order } from './fake-pg.mjs';
import { MEMBER } from './seed.mjs';
import { fakeVimeo } from './fake-vimeo.mjs';

const C1 = '11111111-1111-4111-8111-111111111111', C2 = '22222222-2222-4222-8222-222222222222', L = (n) => 'aaaaaaaa-aaaa-4aaa-8aaa-00000000000' + n, TASK = 'bbbbbbbb-bbbb-4bbb-8bbb-000000000001';
const M2 = 'm20261226testmember002', M3 = 'm20261226testmember003', KEEP = { SKIP_WATCH_CHECK: '' };
const day = (n) => new Date(Date.now() + 9 * 3600e3 + n * 864e5).toISOString().slice(0, 10); // 한국 날짜
const person = (code, groups) => ({ memberCode: code, name: '회원' + code.slice(-1), email: code.slice(-3) + '@example.com', callnum: '', group: groups || [] });

for (const pg of [false, true]) {
  const T = (s) => (pg ? '[실제형 DB] ' : '[메모리] ') + s;
  const at = async (s, code) => { const t = await s.login(code || MEMBER); return (m, p, b) => s.call(m, p, b, t); };

  { // 썸네일: 올린 그림이 잘리지 않아요(500자 회귀)
    const s = mk({ pg }), big = 'data:image/jpeg;base64,' + 'A'.repeat(73320);
    const made = await s.adm('POST', '/admin/courses', { title: '새 강좌', thumb: big });
    assert.equal(made.data.thumb, big, T('만들 때 그림 그대로'));
    assert.equal((await s.adm('PATCH', '/admin/courses/' + C1, { thumb: big })).data.thumb, big);
    assert.ok(!JSON.stringify(s.db.admin_log).includes('AAAA'), T('그림은 관리자 기록에 쌓지 않음'));
    for (const v of ['data:image/jpeg;base64,' + 'A'.repeat(300000), 'data:text/html;base64,AAAA', 'https://a.kr/' + 'x'.repeat(600)]) assert.equal((await s.adm('PATCH', '/admin/courses/' + C1, { thumb: v })).status, 400, T('자르지 않고 거절'));
    assert.equal((await s.adm('PATCH', '/admin/courses/' + C1, { thumb: '' })).data.thumb, '');
  }

  { // 정원 1명에 두 주문이 동시에: 한 명만 수강, 한 명은 승인 대기
    const s = mk({ pg: pg ? { latency: 3 } : false, imweb: true });
    await s.adm('PATCH', '/admin/courses/' + C2, { capacity: 1 });
    for (const [i, m] of [M2, M3].entries()) { s.im.members[m] = person(m); s.im.orders['90' + i + '0001'] = order('90' + i + '0001', m, [82]); }
    await Promise.all([s.login(M2), s.login(M3)]);
    assert.deepEqual(s.db.enrollments.filter((e) => e.course_id === C2).map((e) => e.status).sort(), ['active', 'pending'], T('정원 경쟁'));
  }

  { // 진도: 저장을 되풀이해도 공짜 시간이 없어요 · 길이를 모르는 강의는 수강생 값으로 완료되지 않아요
    const s = mk({ pg, env: KEEP }), me = await at(s), save = (id, b) => me('POST', '/student/progress', { lessonId: id, ...b });
    for (let i = 0; i < 8; i++) await save(L(2), { watched: 62, position: 62 });
    assert.equal((await save(L(2), { watched: 62, position: 62 })).data.done, false, T('연달아 저장해도 완료 안 됨'));
    s.db.lessons.find((l) => l.id === L(3)).duration = 0;
    assert.equal((await save(L(3), { watched: 1, position: 1, duration: 1 })).data.done, false, T('1초라고 속여도 완료 안 됨'));
    const p = s.db.progress.find((x) => x.lesson_id === L(3)); p.watched = 60; // 끝까지 본 것으로 치고
    await s.adm('PATCH', '/admin/lessons/' + L(3), { duration: 62 });
    assert.equal(p.done, true, T('길이를 넣으면 끝까지 본 사람이 완료로 바뀜'));
    // Vimeo 토큰이 있으면 서버가 길이를 직접 물어봐요
    const vf = fakeVimeo('http://x'), v = mk({ pg, env: { VIMEO_TOKEN: 'dev-vimeo', VIMEO_FETCH: vf } });
    const up = await v.adm('POST', '/admin/videos', { name: '영상', size: 5 }); await vf(new Request(up.data.uploadLink, { method: 'PATCH', headers: { 'upload-offset': '0' }, body: 'aaaaa' }));
    const vl = pg ? L(3) : L(2); // 길이 조회는 강의마다 10분에 한 번이라 두 번째 바퀴는 다른 강의로
    Object.assign(v.db.lessons.find((l) => l.id === vl), { duration: 0, vimeo_id: up.data.id });
    await (await at(v))('POST', '/student/progress', { lessonId: vl, watched: 1, duration: 1 });
    assert.equal(v.db.lessons.find((l) => l.id === vl).duration, 62, T('Vimeo 길이로 채움'));
  }

  { // 영상 없는 레슨은 진도·수료·순서 잠금에서 빼요
    const s = mk({ pg }), me = await at(s);
    s.db.lessons.find((l) => l.id === L(2)).vimeo_id = '';
    await s.adm('PATCH', '/admin/courses/' + C1, { opts: { mode: 'seq' } });
    let c = (await me('GET', '/student/courses/' + C1)).data;
    assert.deepEqual(c.lessons.map((l) => l.locked), [false, false, false], T('영상 없는 레슨이 다음 강의를 막지 않음'));
    await me('POST', '/student/progress', { lessonId: L(3), watched: 62, duration: 62 });
    c = (await me('GET', '/student/courses/' + C1)).data;
    assert.deepEqual([c.percent, c.lessonCount, c.finish.lessonsDone], [100, 2, true], T('100%'));
    // 수료 칸: 시험·과제까지 끝나면 done + 수료일, 채점 전 과제 수
    await me('POST', '/student/courses/' + C1 + '/quiz', { answers: [0, 0] });
    await me('POST', '/student/assignments/' + TASK, { body: '소감' });
    let row = (await s.adm('GET', '/admin/enrollments?course=' + C1)).data[0];
    assert.deepEqual([row.percent, row.done, row.quizScore, row.ungraded, !!row.doneAt], [100, false, 100, 1, false], T('채점 전에는 수료 아님'));
    await s.adm('PATCH', '/admin/submissions/' + TASK + '/' + MEMBER, { status: 'passed' }); row = (await s.adm('GET', '/admin/enrollments?course=' + C1)).data[0];
    assert.deepEqual([row.percent, row.done, row.quizScore, row.ungraded, !!row.doneAt], [100, true, 100, 0, true], T('수료·수료일·점수'));
    const d = (await s.adm('GET', '/admin/dashboard')).data; assert.deepEqual([d.completed, d.perCourse[0].completed], [1, 1], T('수료 인원'));
    // 진도 초기화: 본 기록만 처음으로, 시험·과제는 그대로
    assert.equal((await s.adm('POST', '/admin/enrollments/' + row.id + '/reset-progress')).data.ok, true);
    row = (await s.adm('GET', '/admin/enrollments?course=' + C1)).data[0];
    assert.deepEqual([row.percent, row.done, row.quizScore], [0, false, 100], T('진도 초기화'));
    assert.equal(s.db.progress[0].done_at, null);
  }

  { // 닫힌 까닭·승인 대기: 수강생에게는 어느 경우인지만, 관리자 메모는 안 보여요
    const s = mk({ pg }), me = await at(s), view = async (id) => (await me('GET', '/student/courses/' + id)).data, id = s.db.enrollments[0].id;
    await s.adm('PATCH', '/admin/enrollments/' + id, { status: 'canceled', reason: '메모비밀' });
    let v = await view(C1); assert.equal(v.closed, 'removed', T('제외')); assert.ok(!JSON.stringify(v).includes('메모비밀'));
    assert.equal((await s.adm('GET', '/admin/enrollments')).data[0].reason, '메모비밀');
    await s.adm('PATCH', '/admin/enrollments/' + id, { status: 'active' }); v = await view(C1); assert.deepEqual([v.closed, v.enrolled], [null, true]);
    await s.adm('PATCH', '/admin/courses/' + C2, { product_no: null, apply_open: true });
    await me('POST', '/student/courses/' + C2 + '/apply'); assert.equal((await view(C2)).pending, true);
    await s.adm('PATCH', '/admin/enrollments/' + s.db.enrollments.find((e) => e.course_id === C2).id, { status: 'canceled' });
    v = await view(C2); assert.deepEqual([v.pending, v.closed], [false, 'rejected'], T('거절'));
    await s.adm('PATCH', '/admin/courses/' + C2, { product_no: 82, apply_open: false, approval: true });
  }

  { // 상품 화면: 승인 대기·개강 전이면 그렇게 알려 줘요 / 환불 표시
    const s = mk({ pg, imweb: true }); s.im.members[MEMBER] = person(MEMBER);
    await s.adm('PATCH', '/admin/courses/' + C2, { approval: true });
    s.im.orders['910001'] = order('910001', MEMBER, [82]);
    const me = await at(s), pd = async () => (await me('GET', '/student/product/82')).data;
    assert.deepEqual([(await pd()).button, (await pd()).pending], [false, true], T('승인 대기 중에 또 사지 않게'));
    s.im.orders['910001'] = order('910001', MEMBER, [82], 'REFUND_COMPLETE'); await me('POST', '/student/sync');
    assert.equal((await me('GET', '/student/courses/' + C2)).data.closed, 'refund', T('취소·환불'));
  }

  { // 웹훅: 아임웹이 모르는 주문은 기록하지 않아요. 답이 없으면 503(다시 보내게)
    const s = mk({ pg, imweb: true }), hook = (no, x) => s.call('POST', '/webhooks/imweb' + (x || ''), { data: { orderNo: no } });
    for (let i = 0; i < 30; i++) assert.equal((await hook('fake' + i)).status, 503);
    assert.equal((s.db.order_events || []).length, 0, T('가짜 알림은 한 줄도 안 남음'));
    s.im.orders['920001'] = order('920001', MEMBER, [82]);
    assert.equal((await hook('920001')).status, 200); assert.equal(s.db.order_events.length, 1);
    s.im.apiFail = 500; assert.equal((await hook('920001')).status, 503); s.im.apiFail = 0;
    const ev = (await s.adm('GET', '/admin/events')).data[0]; assert.deepEqual([ev.name, ev.course, ev.orderNo], ['김시험', '시니어퓨처 12기 비즈니스 스터디', '920001'], T('기록에 회원·강좌 이름'));
    const k = mk({ pg, imweb: true, env: { WEBHOOK_SECRET: 'hook-test' } }); k.im.orders['920002'] = order('920002', MEMBER, [82]);
    assert.equal((await k.call('POST', '/webhooks/imweb', { data: { orderNo: '920002' } })).status, 401);
    assert.equal((await k.call('POST', '/webhooks/imweb?key=hook-test', { data: { orderNo: '920002' } })).status, 200);
  }

  { // 정기 점검: 보류는 한 번만 기록 · 90일 지난 주문의 환불도 반영 · 손으로 맞추기
    const s = mk({ pg, imweb: true, env: { IMWEB_COHORT_FIELD: 'productInfo.opt' } }), cron = () => s.call('POST', '/cron/sync', {}, s.env.CRON_SECRET);
    await s.adm('PATCH', '/admin/courses/' + C2, { opts: { cohorts: ['1기', '2기'], cohortRules: [{ key: 'A', cohort: '1기' }] } });
    s.im.members[M2] = person(M2, ['grp1']); s.im.orders['930001'] = order('930001', M2, [82]);
    await cron(); await cron();
    assert.equal(s.db.order_events.length, 1, T('보류 기록은 처음 한 번만'));
    const st = (await s.adm('GET', '/admin/imweb')).data; assert.equal(st.held.length, 1); assert.ok(st.lastSync);
    // 목록(최근 90일)에 안 나오는 옛 주문: 하나씩 다시 물어서 환불을 반영해요
    const old = '202612050000001'; s.im.orders[old] = order(old, MEMBER, [103], 'REFUND_COMPLETE');
    const h = s.im.handler; s.im.handler = async (u, i) => (u.pathname === '/orders' ? new Response(JSON.stringify({ data: { list: [], totalPage: 1 } })) : h(u, i));
    await cron(); assert.equal(s.db.enrollments[0].status, 'canceled', T('옛 주문 환불')); s.im.handler = h;
    // 그룹 동기화: 강의실에 들어온 적 있는 회원만
    await s.login(M2);
    assert.equal((await s.adm('PATCH', '/admin/courses/' + C1, { groups: ['오타그룹'] })).status, 400, T('모르는 그룹 값'));
    assert.equal((await s.adm('PATCH', '/admin/courses/' + C1, { groups: ['오타그룹'], groupsForce: true })).status, 200);
    assert.equal((await s.adm('PATCH', '/admin/courses/' + C1, { groups: ['grp1'] })).status, 200);
    let g = (await s.adm('POST', '/admin/sync', { groups: true })).data; assert.deepEqual([g.ok, g.members], [true, 1]);
    const auto = () => s.db.enrollments.find((e) => e.member_code === M2 && e.source === 'group'); assert.equal(auto().status, 'active', T('그룹 자동 수강'));
    s.im.members[M2] = person(M2, []); await s.adm('POST', '/admin/sync', { groups: true }); assert.deepEqual([auto().status, auto().closed], ['canceled', 'group']);
    s.im.orders['930002'] = order('930002', M2, [103]); g = (await s.adm('POST', '/admin/sync', { member_code: M2 })).data;
    assert.ok(g.changed.some((x) => /930002: .*: 등록$/.test(x)), T('회원 한 명 맞추기'));
    assert.equal((await s.adm('POST', '/admin/sync', {})).data.checked, 3);
    s.im.apiFail = 500; assert.equal((await s.adm('POST', '/admin/sync', {})).status, 502);
    assert.equal((await s.call('POST', '/admin/sync', {})).status, 401);
  }

  { // 기수 날짜: 개강 전 잠금, 날짜를 바꾸면 수강생도 따라감, 끝난 기수는 등록 안 됨
    const s = mk({ pg, imweb: true }); s.im.members[MEMBER] = person(MEMBER);
    const set = (start, end) => s.adm('PATCH', '/admin/courses/' + C2, { cohort: '1기', opts: { cohorts: ['1기'], periods: [{ cohort: '1기', start, end }] } });
    assert.equal((await set(day(5), day(3))).status, 400); assert.equal((await set('2026-02-31', '2026-03-01')).status, 400);
    assert.equal((await set(day(3), day(10))).status, 200);
    s.im.orders['940001'] = order('940001', MEMBER, [82]);
    const me = await at(s), v = async () => (await me('GET', '/student/courses/' + C2)).data;
    let c = await v(); assert.deepEqual([c.enrolled, !!c.startsAt, c.pending, c.expired, c.closed], [false, true, false, false, null], T('개강 전'));
    assert.equal((await me('GET', '/student/lessons/' + L(4))).status, 403);
    assert.ok((await me('GET', '/student/me/courses')).data.some((x) => x.id === C2)); assert.ok((await me('GET', '/student/product/82')).data.startsAt);
    await set(day(-1), day(20)); c = await v(); assert.equal(c.enrolled, true, T('개강일을 당기면 바로 열림'));
    assert.equal(Date.parse(c.endsAt), Date.parse(day(20) + 'T00:00:00+09:00') + 864e5, T('끝나는 날 밤 12시까지'));
    await set(day(-9), day(-2)); assert.equal((await v()).enrolled, false);
    assert.equal((await s.adm('POST', '/admin/enrollments', { member_code: M2, course_id: C2 })).status, 400, T('끝난 기수'));
    s.im.members[M2] = person(M2); s.im.orders['940002'] = order('940002', M2, [82]); await s.login(M2);
    assert.ok(!s.db.enrollments.some((e) => e.order_no === '940002'), T('끝난 기수 주문은 보류'));
  }

  { // 설문형·링크 3개·보기 번호 검사
    const s = mk({ pg }), me = await at(s), t = '/admin/assignments/' + TASK, send = (b) => me('POST', '/student/assignments/' + TASK, b);
    assert.equal((await s.adm('PATCH', t, { kind: 'survey', opts: { questions: [] } })).status, 400);
    const sv = await s.adm('PATCH', t, { kind: 'survey', opts: { questions: [{ type: 'choice', q: '좋았나요', options: ['네', '아니요'] }, { type: 'short', q: '한마디' }] } });
    assert.deepEqual([sv.status, sv.data.opts.questions[0].answer, sv.data.opts.questions[0].points, sv.data.opts.photos], [200, null, 0, 0], T('설문형'));
    for (const a of ['2', '0.0', '-1', '네']) assert.equal((await send({ answers: [a, '좋아요'] })).status, 400);
    assert.deepEqual((await send({ answers: ['0', '좋아요'] })).data, { ok: true, status: 'passed', score: null });
    assert.equal((await send({ answers: ['1', '고쳐요'] })).status, 200, T('설문은 다시 낼 수 있음'));
    s.db.submissions.length = 0; await s.adm('PATCH', t, { kind: 'link', opts: { questions: [], photos: 5 } });
    for (const l of [['https://a.kr', 'b.kr', 'c.kr', 'd.kr'], ['javascript:alert(1)'], ['https://user:pw@a.kr'], ['https://a.kr/ b'], ['그냥 글자'], ['https://a.kr/' + 'x'.repeat(500)]]) assert.equal((await send({ links: l })).status, 400, T('나쁜 링크 ' + String(l).slice(0, 30)));
    assert.equal((await send({ links: ['example.com/test', '', 'http://b.kr'] })).status, 200);
    const mine = (await me('GET', '/student/assignments?lesson=' + L(1))).data[0]; assert.deepEqual(mine.submission.links, ['https://example.com/test', 'http://b.kr'], T('https 붙임')); assert.equal(mine.submission.link, 'https://example.com/test');
    assert.equal((await me('GET', '/student/assignments?lesson=' + L(4))).data.length, 0); assert.deepEqual((await s.adm('GET', '/admin/submissions')).data[0].links.length, 2);
  }

  { // 댓글·질문: 사진, 남의 것 못 보기, 답변 지우기, 지운 글 목록, 대시보드 숫자
    const s = mk({ pg }), a = await at(s); await s.adm('POST', '/admin/enrollments', { member_code: M2, course_id: C1 }); const b = await at(s, M2), talk = '/student/lessons/' + L(1) + '/comments';
    for (const x of [{ type: 'application/pdf', size: 9 }, { type: 'image/svg+xml', size: 9 }, { type: 'constructor', size: 9 }, { type: 'image/png', size: 11 * 1048576 }, { type: 'image/png', size: 0 }]) assert.equal((await a('POST', talk + '/image', x)).status, 400, T('사진 형식·크기'));
    const f = (await a('POST', talk + '/image', { type: 'image/png', size: 900 })).data.file; assert.ok(!f.includes(MEMBER), T('사진 주소에 회원 코드 없음'));
    assert.equal((await b('POST', talk, { body: '남의 사진', images: [f] })).status, 400, T('남이 올린 사진은 못 붙임'));
    assert.equal((await a('POST', '/student/lessons/' + L(2) + '/comments', { body: '다른 강의', images: [f] })).status, 400);
    await a('POST', talk, { body: '질문', kind: 'qa', images: [f] }); await a('POST', talk, { body: '댓글', images: [f] });
    const mine = (await a('GET', talk)).data, others = (await b('GET', talk)).data; assert.equal(mine.length, 2); assert.deepEqual(others.map((x) => x.body), ['댓글'], T('남의 질문은 안 보임'));
    const qa = mine.find((x) => x.kind === 'qa'), cm = mine.find((x) => x.kind !== 'qa');
    assert.equal(qa.images, 1); assert.equal((await a('GET', '/student/comments/' + qa.id + '/image')).status, 200); assert.equal((await b('GET', '/student/comments/' + qa.id + '/image')).status, 404, T('남의 질문 사진'));
    assert.equal((await b('GET', '/student/comments/' + cm.id + '/image')).status, 200); assert.equal((await b('GET', '/student/comments/' + cm.id + '/image?n=1')).status, 404);
    assert.equal((await b('PATCH', '/student/comments/' + cm.id, { body: '남의 글' })).status, 404); await a('PATCH', '/student/comments/' + cm.id, { body: '고침' });
    assert.equal((await a('GET', talk)).data.find((x) => x.id === cm.id).edited, true);
    // 강사가 답하고 지우기
    await s.adm('PATCH', '/admin/config', { staff: [{ code: M2, role: 'instructor', courses: [C1] }] });
    assert.equal((await b('GET', talk)).data.length, 2, T('강사는 질문도 봄')); await b('POST', '/student/comments/' + qa.id + '/answer', { answer: '답' }); assert.equal((await b('POST', '/student/comments/' + qa.id + '/answer', { remove: true })).status, 200);
    assert.equal(s.db.comments.find((x) => x.id === qa.id).answer, null, T('답변 지우기')); assert.equal((await a('POST', '/student/comments/' + qa.id + '/answer', { remove: true })).status, 403);
    // 지운 글: 목록·사진·대시보드에서 빠지고, 관리자는 지운 글만 따로 봐요
    await a('POST', '/student/comments/' + cm.id + '/delete', {}); assert.equal((await b('GET', '/student/comments/' + cm.id + '/image')).status, 404);
    assert.equal((await s.adm('GET', '/admin/dashboard')).data.newComments, 1, T('지운 댓글은 안 셈'));
    assert.deepEqual((await s.adm('GET', '/admin/comments?deleted=1')).data.map((x) => x.id), [cm.id]); assert.equal((await s.adm('GET', '/admin/comments')).data.length, 1);
    assert.equal((await s.adm('GET', '/admin/file?path=' + encodeURIComponent(f))).status, 200); assert.equal((await s.adm('GET', '/admin/file?path=' + encodeURIComponent('comments/../x/y/z.png'))).status, 400);
    // 순서대로 듣는 강좌의 잠긴 강의는 글도 못 봐요
    await s.adm('PATCH', '/admin/courses/' + C1, { opts: { mode: 'seq' } }); assert.equal((await a('GET', '/student/lessons/' + L(3) + '/comments')).status, 403, T('잠긴 강의 댓글'));
    // 지운 강좌는 대시보드 어디에도 안 셈
    await s.adm('PATCH', '/admin/courses/' + C1, { opts: { deleted: true } }); const d = (await s.adm('GET', '/admin/dashboard')).data;
    assert.deepEqual([d.students, d.newComments, d.unanswered, d.topMembers.length, d.pendingTasks], [0, 0, 0, 0, 0], T('지운 강좌'));
  }

  { // 로그인 전 테마 · 본인 확인(LMS_AUTH_MODE)은 넣었을 때만
    const s = mk({ pg, imweb: true }); s.im.members[MEMBER] = person(MEMBER); await s.adm('PATCH', '/admin/config', { theme: { color: '#112233' }, staff: [] });
    const cf = (await s.call('GET', '/student/config')).data; assert.deepEqual([cf.theme.color, cf.auth, Object.keys(cf).length], ['#112233', '', 2], T('로그인 전 테마')); assert.equal((await s.call('GET', '/student/courses')).status, 401);
    const auth = (body) => s.call('POST', '/auth/session', { memberCode: MEMBER, ...body });
    assert.equal((await auth()).status, 200, T('안 켜면 지금 방식 그대로'));
    s.env.LMS_AUTH_MODE = 'imweb-email'; assert.equal((await auth()).status, 503, T('켰는데 준비가 안 됐으면 아무도 못 들어옴'));
    s.env.verifyMember = async (req, p) => (p === 'boom' ? Promise.reject(Error('x')) : p === 'ok' ? { confirmedEmail: s.im.members[MEMBER].email } : p === 'other' ? { confirmedEmail: 'other@example.com' } : p === 'bound' ? MEMBER : null);
    for (const [p, st] of [[undefined, 401], ['bad', 401], ['other', 403], ['boom', 503], ['ok', 200], ['bound', 200]]) assert.equal((await auth({ proof: p })).status, st, T('본인 확인 ' + p));
    await s.adm('PATCH', '/admin/config', { staff: [{ code: MEMBER, role: 'admin' }] }); assert.equal((await auth({ proof: 'ok' })).status, 403, T('운영진은 이메일만으로 안 됨')); assert.equal((await auth({ proof: 'bound' })).status, 200);
    s.im.apiFail = 500; await s.adm('PATCH', '/admin/config', { staff: [] }); assert.equal((await auth({ proof: 'ok' })).status, 503, T('아임웹이 멈추면 이메일을 견줄 수 없음'));
  }
}
console.log('✓ 합치기(G1): 썸네일·정원 경쟁·진도·영상 없는 레슨·닫힌 까닭·웹훅·점검·기수 날짜·설문·링크·사진·본인 확인 통과');
