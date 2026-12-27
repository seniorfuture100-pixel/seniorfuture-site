// 12/26 결함 수정 점검. 실행: node lms/dev/test-fix1226.mjs
// 같은 시험을 시험용 DB(메모리)와 실제 supabase-store + 가짜 PostgREST 두 가지로 돌려요.
import assert from 'node:assert/strict';
import { mk, order } from './fake-pg.mjs';
import { MEMBER } from './seed.mjs';

const C1 = '11111111-1111-4111-8111-111111111111', C2 = '22222222-2222-4222-8222-222222222222', C3 = '33333333-3333-4333-8333-333333333333';
const L = (n) => 'aaaaaaaa-aaaa-4aaa-8aaa-00000000000' + n, A1 = 'bbbbbbbb-bbbb-4bbb-8bbb-000000000001';
const M2 = 'm20261226fixmember002', M3 = 'm20261226fixmember003', M4 = 'm20261226fixmember004';
console.error = () => {}; // 일부러 낸 장애의 서버 기록은 숨겨요
const live = (db, code, course) => db.enrollments.filter((e) => e.member_code === code && e.course_id === course && (e.status === 'active' || e.status === 'pending'));

for (const pg of [false, true]) {
  const tag = pg ? '[실제형 DB] ' : '[시험 DB] ';

  // ── 로그인·주문 맞추기 ──
  {
    const s = mk({ pg: pg && { latency: 2 }, imweb: true });
    s.im.members[M2] = { memberCode: M2, name: '이회원', email: 'm2@example.com', callnum: '' };
    s.im.orders.O1 = order('O1', M2, [82]);
    // B4-01 로그인 요청 두 개가 동시에 와도 수강 줄은 하나
    const two = await Promise.all([s.call('POST', '/auth/session', { memberCode: M2 }), s.call('POST', '/auth/session', { memberCode: M2 })]);
    assert.deepEqual(two.map((r) => r.status), [200, 200], tag + '동시 로그인');
    assert.equal(live(s.db, M2, C2).length, 1, tag + '동시 로그인 → 수강 1줄');
    const t2 = two[0].data.token;
    // B4-02 화면이 보낸 이름으로 회원 이름을 바꾸지 못해요
    await s.call('POST', '/auth/session', { memberCode: M2, name: '가짜이름' });
    assert.equal(s.db.members.find((m) => m.code === M2).name, '이회원');
    // B4-09 아임웹이 답하지 않으면: 왔던 회원은 들어오고, 처음 온 회원은 503(없는 회원 401 과 구분)
    s.im.apiFail = 500;
    assert.equal((await s.call('POST', '/auth/session', { memberCode: M2 })).status, 200);
    assert.equal((await s.call('POST', '/auth/session', { memberCode: M3 })).status, 503);
    // B7 정기 점검은 아임웹이 죽어도 200 으로 끝나고 까닭을 남겨요
    s.im.netFail = true;
    const cron = await s.call('POST', '/cron/sync', {}, 'dev-cron');
    assert.equal(cron.status, 200); assert.ok(cron.data.error, tag + '점검 오류 기록');
    s.im.netFail = false; s.im.apiFail = 0;
    assert.equal((await s.call('POST', '/auth/session', { memberCode: M3 })).status, 401);
    // B5-03 결제 뒤 다시 로그인하지 않아도 [다시 확인]으로 열려요 + 강좌와 무관한 주문은 회원·수강 줄을 만들지 않아요
    s.im.members[M3] = { memberCode: M3, name: '삼회원', email: 'm3@example.com', callnum: '' };
    const t3 = (await s.call('POST', '/auth/session', { memberCode: M3 })).data.token;
    s.im.orders.O2 = order('O2', M3, [103]);
    s.im.orders.O9 = order('O9', M4, [555]);
    assert.equal((await s.call('GET', '/student/lessons/' + L(1), null, t3)).status, 403);
    assert.equal((await s.call('POST', '/student/sync', {}, t3)).status, 200);
    assert.equal((await s.call('GET', '/student/lessons/' + L(1), null, t3)).status, 200);
    // 비회원이 강좌 상품을 사면 등록은 못 하지만 '보류'로 관리자에게 알려요(두 번 돌아도 기록은 한 줄)
    s.im.orders.G1 = order('G1', 'gu20261227guest', [103]);
    const c1 = (await s.call('POST', '/cron/sync', {}, 'dev-cron')).data; await s.call('POST', '/cron/sync', {}, 'dev-cron');
    assert.match(c1.held.join(), /G1: 비회원 주문 — 자동 등록 보류/); assert.ok(c1.linked >= 2); assert.equal(s.db.order_events.filter((e) => /비회원/.test(e.result)).length, 1); delete s.im.orders.G1;
    assert.ok(!s.db.members.some((m) => m.code === M4 || !m.code), tag + '무관한 주문자는 회원 표에 안 쌓여요');
    // 재구매: 기간제 강좌(C1 30일)는 줄을 늘리지 않고 기간만 연장, 그 주문이 취소되면 되돌려요
    const end0 = Date.parse(live(s.db, M3, C1)[0].ends_at);
    s.im.orders.O3 = order('O3', M3, [103]);
    await s.call('POST', '/student/sync', {}, t3);
    assert.equal(live(s.db, M3, C1).length, 1);
    assert.equal(Math.round((Date.parse(live(s.db, M3, C1)[0].ends_at) - end0) / 864e5), 30, tag + '재구매 30일 연장');
    s.im.orders.O3 = order('O3', M3, [103], 'REFUND_COMPLETE');
    await s.call('POST', '/student/sync', {}, t3);
    assert.equal(Math.round((Date.parse(live(s.db, M3, C1)[0].ends_at) - end0) / 864e5), 0, tag + '연장 취소');
    // B4-28 관리자가 손으로 다시 등록한 줄은 환불 점검이 되돌리지 않아요
    s.im.orders.O1 = order('O1', M2, [82], 'REFUND_COMPLETE');
    await s.call('POST', '/cron/sync', {}, 'dev-cron');
    const e1 = s.db.enrollments.find((e) => e.member_code === M2 && e.course_id === C2);
    assert.equal(e1.status, 'canceled');
    assert.equal((await s.adm('PATCH', '/admin/enrollments/' + e1.id, { status: 'active', ends_at: null, reason: '보상' })).status, 200);
    await s.call('POST', '/cron/sync', {}, 'dev-cron');
    assert.equal(live(s.db, M2, C2).length, 1, tag + '손으로 되살린 줄 유지');
    assert.equal((await s.call('GET', '/student/lessons/' + L(4), null, t2)).status, 200);
    // 30초마다 도는 가벼운 점검: 새 주문은 바로 등록, 한 달 전 주문도 '취소를 접수한 때'로 찾아 바로 중지. 5분이 지나면 전체를 다시 봐요
    {
      const quick = () => s.call('POST', '/cron/sync', { quick: true }, 'dev-cron'), old = new Date(Date.now() - 30 * 864e5).toISOString();
      s.im.members[M4] = { memberCode: M4, name: '사회원', email: 'm4@example.com', callnum: '' };
      s.im.orders.Q1 = { ...order('Q1', M4, [82]), wtime: new Date().toISOString() }; s.im.orderReads = [];
      const q1 = (await quick()).data; assert.equal(live(s.db, M4, C2).length, 1, tag + '30초 점검: 새 주문 바로 등록'); assert.match(q1.orders.join(), /Q1: 상품 82: 등록/); assert.equal(s.im.orderReads.length, 3);
      s.im.orders.Q1 = { ...order('Q1', M4, [82], 'REFUND_COMPLETE'), wtime: old, cancelAt: new Date().toISOString() };
      await Promise.all([quick(), quick()]); assert.equal(live(s.db, M4, C2).length, 0, tag + '30초 점검: 오래된 주문의 취소도 바로 중지');
      s.db.settings.find((x) => x.key === 'order_recheck').value.startedAt = new Date(Date.now() - 3e5).toISOString(); s.im.orderReads = [];
      await quick(); assert.equal(s.im.orderReads.length, 1, tag + '5분이 지나면 전체 점검');
    }
    // 토큰 갱신 실패는 연결 상태에 보여요
    s.im.tokenFail = true;
    s.db.settings.find((x) => x.key === 'imweb').value.at = 0;
    await s.call('POST', '/cron/sync', {}, 'dev-cron');
    assert.match((await s.adm('GET', '/admin/imweb')).data.error, /토큰/);
  }
  // 아임웹 키는 있는데 연결 전이고 시험 모드가 아니면 로그인을 받지 않아요(형식만 맞는 코드로 들어오던 길)
  {
    const s = mk({ pg, env: { DEV_LOGIN: '', IMWEB_CLIENT_ID: 'cid', IMWEB_CLIENT_SECRET: 'cs' } });
    assert.equal((await s.call('POST', '/auth/session', { memberCode: MEMBER })).status, 503);
  }

  // ── 강좌·상품 연결 (B4-08) ──
  {
    const s = mk({ pg });
    assert.equal((await s.adm('POST', '/admin/courses', { title: '겹침', product_no: 82 })).status, 409);
    await s.adm('PATCH', '/admin/courses/' + C2, { opts: { deleted: true } });
    const nu = (await s.adm('POST', '/admin/courses', { title: '새 강좌', product_no: 82, published: true })).data;
    assert.equal(nu.sort, 4, tag + '새 강좌는 맨 뒤');
    const { enrollByOrder } = await import('../server/app.mjs');
    assert.match((await enrollByOrder(s.store, { orderNo: 'B1', memberCode: M2, productNos: [82, 82] }))[0], /: 등록$/);
    assert.equal(live(s.db, M2, nu.id).length, 1); assert.equal(live(s.db, M2, C2).length, 0);
    assert.equal((await s.adm('PATCH', '/admin/courses/' + C2, { opts: { deleted: false } })).status, 409); // 되살릴 때도 겹침 확인
    assert.deepEqual(await enrollByOrder(s.store, { orderNo: 'B2', memberCode: '', productNos: [82] }), ['비회원 주문 — 자동 등록 보류(회원 가입 뒤 관리자 화면에서 손으로 등록)']);
    // 입력 검사: DB 오류(500) 대신 400
    for (const b of [{ title: '  ' }, { title: 'x', days: -3 }, { title: 'x', product_no: 99999999999 }, { title: 'x', sort: 'abc' }]) assert.equal((await s.adm('POST', '/admin/courses', b)).status, 400, tag + JSON.stringify(b));
    assert.equal((await s.adm('POST', '/admin/courses/' + C1 + '/lessons', { title: '강', vimeo: '주소아님' })).status, 400);
    assert.equal((await s.adm('POST', '/admin/courses/99999999-9999-4999-8999-999999999999/lessons', { title: '강' })).status, 404);
    assert.equal((await s.adm('PATCH', '/admin/lessons/abc', { title: 'x' })).status, 404);
    assert.equal((await s.adm('PATCH', '/admin/lessons/' + L(1), {})).status, 200, tag + '빈 수정은 지금 줄을 돌려줘요');
    assert.equal((await s.adm('PATCH', '/admin/config', { theme: { width: 99 } })).status, 400);
    assert.equal((await s.call('POST', '/admin/courses', null, 'dev-admin', { raw: '{"title":"' + 'x'.repeat(1600000) + '"}' })).status, 413);
    // 강의 지우기(보관)·되살리기
    assert.equal((await s.adm('POST', '/admin/lessons/' + L(3) + '/delete', {})).status, 200);
    assert.equal((await s.adm('GET', '/admin/courses')).data.find((c) => c.id === C1).lessons.length, 2);
    assert.equal((await s.adm('GET', '/admin/courses?deleted=1')).data.find((c) => c.id === C1).lessons.length, 3);
    assert.equal((await s.adm('POST', '/admin/lessons/' + L(3) + '/delete', { restore: true })).data.deleted_at, null);
  }

  // ── 권한·공개 범위, 진도 ──
  {
    const s = mk({ pg, env: { SKIP_WATCH_CHECK: '' } });
    const me = await s.login(), other = await s.login(M2);
    const prog = (b, tk) => s.call('POST', '/student/progress', { lessonId: L(2), position: 0, watched: 0, ...b }, tk || me);
    // B4-06 수강생이 보낸 길이로 강의 길이가 바뀌지 않고, 한 번에 '다 봤다'고 해도 30초까지만 인정
    assert.equal((await prog({ watched: 62, duration: 1 })).data.done, false);
    assert.equal(s.db.lessons.find((l) => l.id === L(2)).duration, 62);
    assert.equal((await prog({ watched: 62 })).data.watched <= 40, true);
    assert.equal((await prog({ lessonId: 'abc' })).status, 404);                       // B4-15 형식이 틀린 번호
    assert.equal((await s.call('GET', '/student/courses/abc', null, me)).status, 404);
    assert.equal((await prog({}, other)).status, 403);                                 // 수강 전
    // 댓글 읽기도 수강생만(맛보기 강의 제외)
    assert.equal((await s.call('GET', '/student/lessons/' + L(2) + '/comments', null, other)).status, 403);
    const cm = (await s.call('POST', '/student/lessons/' + L(2) + '/comments', { body: '첫 글' }, me)).data[0];
    assert.equal((await s.call('PATCH', '/student/comments/' + cm.id, { body: '고친 글' }, other)).status, 404);
    assert.equal((await s.call('PATCH', '/student/comments/' + cm.id, { body: '고친 글' }, me)).status, 200);
    assert.equal((await s.call('GET', '/student/lessons/' + L(2) + '/comments', null, me)).data[0].body, '고친 글');
    assert.equal((await s.call('POST', '/student/comments/' + cm.id + '/delete', {}, me)).status, 200);
    assert.equal((await s.call('GET', '/student/lessons/' + L(2) + '/comments', null, me)).data.length, 0);
    // 숨긴 강의·예약 공개 전 강좌는 수강생이어도 진도·댓글·과제·자료가 모두 닫혀요
    await s.adm('PATCH', '/admin/lessons/' + L(2), { published: false });
    assert.equal((await prog({})).status, 404);
    assert.equal((await s.call('GET', '/student/lessons/' + L(2) + '/comments', null, me)).status, 404);
    await s.adm('PATCH', '/admin/lessons/' + L(2), { published: true });
    await s.adm('PATCH', '/admin/courses/' + C1, { published: false, materials: [{ title: '강의안', url: 'https://example.com/a' }] });
    // 비공개로 바꾼 강좌는 이미 수강 중인 사람만 계속 봐요(12/27 런런과 같게)
    assert.equal((await s.call('GET', '/student/courses/' + C1, null, me)).data.hidden, true); assert.equal((await s.call('GET', '/student/lessons/' + L(1), null, me)).status, 200);
    assert.equal((await s.call('GET', '/student/courses/' + C1, null, await s.login('m20261227notenrolled1'))).status, 404);
    await s.adm('PATCH', '/admin/courses/' + C1, { published: true, open_at: new Date(Date.now() + 864e5).toISOString() });
    assert.equal((await prog({})).status, 404);
    const soon = await s.call('GET', '/student/lessons/' + L(1), null, me); assert.deepEqual([soon.status, !!soon.data.startsAt, JSON.stringify(soon.data).includes('vimeo')], [403, true, false], tag + '산 사람에게는 개강 예정으로');
    assert.equal((await s.call('GET', '/student/lessons/' + L(1), null, other)).status, 404); assert.equal((await s.call('GET', '/student/lessons/' + L(1) + '/comments', null, me)).status, 404);
    assert.equal((await s.call('POST', '/student/assignments/' + A1, { body: '글' }, me)).status, 404);
    assert.equal((await s.call('POST', '/student/courses/' + C1 + '/materials', { title: '강의안' }, me)).status, 404);
    assert.equal((await s.call('GET', '/student/assignments', null, me)).data.length, 0);
    await s.adm('PATCH', '/admin/courses/' + C1, { open_at: null, opts: { mode: 'seq' } });
    // 순차 수강: 앞 강의를 안 끝냈으면 뒤 강의의 진도 저장도 막혀요
    assert.equal((await prog({ lessonId: L(3) })).status, 403);
    // 아임웹 연결용 서명 같은 '회원 코드가 아닌' 토큰은 강의실에서 안 받아요
    const { signToken } = await import('../server/app.mjs');
    assert.equal((await s.call('GET', '/student/courses', null, await signToken(s.env, 'imweb-oauth'))).status, 401);
  }

  // ── 과제·시험·수료증 ──
  {
    const s = mk({ pg });
    const me = await s.login();
    const up = (await s.call('POST', '/student/assignments/' + A1 + '/upload', { type: 'image/png', size: 10 }, me)).data.file;
    assert.equal((await s.call('POST', '/student/assignments/' + A1 + '/upload', { type: 'constructor', size: 10 }, me)).status, 400);
    assert.equal((await s.call('POST', '/student/assignments/' + A1, { body: '글', file: 'tasks/' + A1 + '/' + M2 + '/x.png' }, me)).status, 400); // 남의 파일 경로
    assert.equal((await s.call('POST', '/student/assignments/' + A1, { body: '글', file: up }, me)).status, 200);
    await s.adm('PATCH', '/admin/submissions/' + A1 + '/' + MEMBER, { status: 'returned', feedback: '다시' });
    assert.equal((await s.call('POST', '/student/assignments/' + A1, { body: '고친 글', file: '' }, me)).status, 200);
    const sub = s.db.submissions[0];
    assert.equal(sub.file, up, tag + '새 파일이 없으면 먼저 낸 파일 유지');                // B1-06
    assert.equal(sub.feedback, null, tag + '다시 내면 앞 채점은 지워요');
    assert.equal((await s.adm('PATCH', '/admin/submissions/' + A1 + '/' + MEMBER, { status: '' })).status, 400);
    // 수료 시험: 정수가 아닌 답은 오답
    for (const n of [2, 3]) await s.call('POST', '/student/progress', { lessonId: L(n), position: 60, watched: 60 }, me);
    const qz = (await s.call('POST', '/student/courses/' + C1 + '/quiz', { answers: [false, []] }, me)).data;
    assert.equal(qz.score, 0, tag + 'false·[] 는 1번 보기가 아니에요');
    const ok = (await s.call('POST', '/student/courses/' + C1 + '/quiz', { answers: [0, 0] }, me)).data;
    assert.equal(ok.passed, true); assert.equal(ok.best, 100);
    assert.equal((await s.call('GET', '/student/certificates', null, me)).data.length, 0, tag + '채점 전에는 수료증이 안 나와요');
    assert.deepEqual((({ tasks, tasksLeft, tasksWait, done }) => [tasks, tasksLeft, tasksWait, done])((await s.call('GET', '/student/courses/' + C1, null, me)).data.finish), [1, 1, 1, false]);
    await s.adm('PATCH', '/admin/submissions/' + A1 + '/' + MEMBER, { status: 'passed' });
    // 수료증: 한 번 발급되면 수강 기간이 끝나거나 강의가 더해져도 번호·날짜 그대로
    const c0 = (await s.call('GET', '/student/certificates', null, me)).data;
    assert.equal(c0.length, 1); assert.match(c0[0].no, /^CERT-103-\d{6}-00001$/); assert.equal(c0[0].no.slice(9, 15), c0[0].doneDay.replace(/-/g, '').slice(0, 6));
    await s.adm('POST', '/admin/courses/' + C1 + '/lessons', { title: '새 강의', vimeo: '76979871', duration: 60 });
    await s.adm('PATCH', '/admin/enrollments/' + s.db.enrollments[0].id, { status: 'expired' });
    const c1 = (await s.call('GET', '/student/certificates', null, me)).data;
    assert.equal(c1.length, 1); assert.equal(c1[0].no, c0[0].no); assert.equal(c1[0].doneAt, c0[0].doneAt);
  }

  // ── 관리자 수강 관리 ──
  {
    const s = mk({ pg });
    assert.equal((await s.adm('POST', '/admin/enrollments', { course_id: C2, member_code: '홍길동' })).status, 400);            // B3-03 유령 회원
    assert.ok(!s.db.members.some((m) => m.code === '홍길동'));
    assert.equal((await s.adm('POST', '/admin/enrollments', { course_id: C2, email: 'TEST@Example.com' })).status, 200);       // B3-17 대소문자
    assert.equal((await s.adm('POST', '/admin/enrollments', { course_id: C2, member_code: MEMBER })).status, 409);
    // B3-01 승인 대기 줄이 있으면 그 줄을 승인(두 줄이 되지 않아요)
    await s.adm('PATCH', '/admin/courses/' + C3, { published: true, apply_open: true, approval: true, days: 10 });
    const me = await s.login();
    assert.equal((await s.call('POST', '/student/courses/' + C3 + '/apply', {}, me)).status, 200);
    assert.equal((await s.call('POST', '/student/courses/' + C3 + '/apply', {}, me)).status, 409);
    assert.equal((await s.adm('POST', '/admin/enrollments', { course_id: C3, member_code: MEMBER })).status, 200);
    const rows = s.db.enrollments.filter((e) => e.course_id === C3);
    assert.equal(rows.length, 1); assert.equal(rows[0].status, 'active');
    // B3-02 다시 등록하면 기간을 오늘부터 다시 세요 · 기간만 바꾸기 · 틀린 날짜는 400
    await s.adm('PATCH', '/admin/enrollments/' + rows[0].id, { status: 'canceled' });
    const back = (await s.adm('PATCH', '/admin/enrollments/' + rows[0].id, { status: 'active', ends_at: null })).data;
    assert.equal(Math.round((Date.parse(back.ends_at) - Date.now()) / 864e5), 10);
    assert.equal(Math.round((Date.parse((await s.adm('PATCH', '/admin/enrollments/' + rows[0].id, { days: 40 })).data.ends_at) - Date.now()) / 864e5), 40);
    assert.equal((await s.adm('PATCH', '/admin/enrollments/' + rows[0].id, { ends_at: '어제쯤' })).status, 400);
    assert.equal((await s.adm('PATCH', '/admin/enrollments/' + rows[0].id, {})).status, 400);
    // B3-06 그룹과 강좌의 연결을 끊으면 그 자동 수강만 풀려요
    await s.adm('PATCH', '/admin/config', { groups: [{ id: 'lg-fix0001', name: '모임', members: [M2] }] });
    await s.adm('PATCH', '/admin/courses/' + C1, { groups: ['lg-fix0001'] });
    const t2 = await s.login(M2);
    assert.equal(live(s.db, M2, C1).length, 1);
    await s.adm('PATCH', '/admin/courses/' + C1, { groups: [] });
    await s.call('POST', '/student/sync', {}, t2);
    assert.equal(live(s.db, M2, C1).length, 0, tag + '그룹 연결 해제');
    assert.equal(live(s.db, MEMBER, C1).length, 1);
    // 관리자 암호를 여러 번 틀리면 잠깐 막혀요(맞는 암호도)
    for (let i = 0; i < 11; i++) await s.call('GET', '/admin/dashboard', null, 'wrong', { headers: { 'x-forwarded-for': '9.9.9.9' } });
    assert.equal((await s.call('GET', '/admin/dashboard', null, 'dev-admin', { headers: { 'x-forwarded-for': '9.9.9.9' } })).status, 429);
    assert.equal((await s.adm('GET', '/admin/dashboard')).status, 200);
    assert.equal((await s.call('GET', '/health')).data.v.length > 0, true);
  }
}

// ── 12/27 흐름 검수: 예약 공개 · 보류 알림 · 환불 · 신청 중 결제 · 설정 동시 저장 · 횟수 제한 ──
for (const pg of [false, true]) {
  const tag = pg ? '[실제형 DB] ' : '[시험 DB] ', DAY = 864e5, near = (x, ms) => Math.abs(Date.parse(x) - ms) < 60000;
  { // 예약 공개 강좌를 산 사람: 구매 버튼 대신 개강 예정, 기간은 공개일부터
    const s = mk({ pg, imweb: true }), open = Date.now() + 10 * DAY;
    s.im.members[M2] = { memberCode: M2, name: '이회원', email: 'm2@example.com', callnum: '' };
    await s.adm('PATCH', '/admin/courses/' + C1, { open_at: new Date(open).toISOString() });
    const t = await s.login(M2), prod = async () => (await s.call('GET', '/student/product/103', null, t)).data;
    assert.deepEqual([(await prod()).courseId, (await prod()).startsAt], [null, null]); assert.equal((await s.call('GET', '/student/courses/' + C1, null, t)).status, 404, tag + '안 산 사람에게는 없는 강좌');
    // 결제하고 같은 탭으로 돌아오면(앞 확인에서 1분 뒤부터) 다시 로그인하지 않아도 바뀌어요
    s.im.orders.S1 = order('S1', M2, [103]); const real = Date.now; Date.now = () => real() + 61000;
    let p; try { p = await prod(); } finally { Date.now = real; }
    assert.deepEqual([p.button, p.courseId, near(p.startsAt, open)], [false, C1, true], tag + '상품 화면');
    const e = live(s.db, M2, C1)[0]; assert.ok(near(e.starts_at, open) && near(e.ends_at, open + 30 * DAY), tag + '30일은 공개일부터');
    const v = (await s.call('GET', '/student/courses/' + C1, null, t)).data; assert.deepEqual([v.enrolled, near(v.startsAt, open)], [false, true]);
    assert.ok((await s.call('GET', '/student/courses', null, t)).data.some((c) => c.id === C1), tag + '내 학습에도 보여요');
    // 공개 시각을 바꾸면 시작·끝도 따라와요
    await s.adm('PATCH', '/admin/courses/' + C1, { open_at: new Date(open - 4 * DAY).toISOString() }); assert.ok(near(live(s.db, M2, C1)[0].starts_at, open - 4 * DAY) && near(live(s.db, M2, C1)[0].ends_at, open + 26 * DAY));
    await s.adm('PATCH', '/admin/courses/' + C1, { open_at: null }); assert.ok(near(live(s.db, M2, C1)[0].ends_at, Date.now() + 30 * DAY)); assert.equal((await s.call('GET', '/student/lessons/' + L(1), null, t)).status, 200); assert.equal((await prod()).button, true);
  }
  { // 끝난 기수·다른 기수를 산 결제도 알림에 나와요. 기수를 옮기거나 등록하면 사라져요
    const s = mk({ pg, imweb: true }), day = (n) => new Date(Date.now() + n * DAY).toISOString().slice(0, 10), unset = async () => (await s.adm('GET', '/admin/unset-orders')).data, per = (a, b) => ({ cohorts: ['1기', '2기'], periods: [{ cohort: '1기', start: day(-9), end: day(9) }, { cohort: '2기', start: day(a), end: day(b) }] });
    await s.adm('PATCH', '/admin/courses/' + C1, { cohort: '2기', opts: per(-5, 20) });
    const e = live(s.db, MEMBER, C1)[0]; await s.adm('PATCH', '/admin/enrollments/' + e.id, { cohort: '1기' });
    s.im.orders.K1 = order('K1', MEMBER, [103]); await s.call('POST', '/cron/sync', {}, 'dev-cron');
    assert.deepEqual((await unset()).map((x) => [x.orderNo, x.why, x.cohort, x.current]), [['K1', 'other', '2기', '1기']], tag + '다른 기수'); assert.equal((await s.adm('GET', '/admin/dashboard')).data.alerts.unset, 1);
    await s.adm('PATCH', '/admin/enrollments/' + e.id, { cohort: '2기' }); assert.equal((await unset()).length, 0);
    s.im.members[M2] = { memberCode: M2, name: '이회원', email: 'm2@example.com', callnum: '' }; s.im.orders.K2 = order('K2', M2, [103]);
    await s.adm('PATCH', '/admin/courses/' + C1, { opts: per(-9, -2) });
    await s.call('POST', '/cron/sync', {}, 'dev-cron'); const mine = async () => (await unset()).filter((x) => x.memberCode === M2); assert.deepEqual((await mine()).map((x) => [x.why, x.cohort]), [['ended', '2기']], tag + '끝난 기수');
    assert.equal((await s.adm('POST', '/admin/unset-orders', { orderNo: 'K2', courseId: C1, cohort: '1기' })).status, 200); assert.equal((await mine()).length, 0);
  }
  { // 환불: 기간만 늘려 준 수강은 닫히고, 다 지난 연장의 환불은 새로 산 수강에 손대지 않아요. 신청 대기 중 결제하면 그 줄이 주문 수강이 돼요
    const { enrollByOrder, cancelByOrder } = await import('../server/app.mjs'), s = mk({ pg }), past = (n) => new Date(Date.now() - n * DAY).toISOString(), buy = (no, pn = 103) => enrollByOrder(s.store, { orderNo: no, memberCode: M2, productNos: [pn] }), row = (no) => s.db.enrollments.find((e) => e.order_no === no);
    await buy('A'); await buy('B'); Object.assign(row('A'), { starts_at: past(70), ends_at: past(5) }); Object.assign(row('B'), { starts_at: past(35), ends_at: past(5) }); await buy('C');
    const end = row('C').ends_at; await cancelByOrder(s.store, 'B'); assert.deepEqual([row('B').status, row('C').status, row('C').ends_at], ['canceled', 'active', end], tag + '지난 연장 환불');
    Object.assign(row('C'), { status: 'expired', ends_at: past(1) }); await s.adm('PATCH', '/admin/enrollments/' + row('C').id, { days: 10 }); assert.equal(row('C').status, 'active');
    assert.equal(await cancelByOrder(s.store, 'C'), '1건 제외', tag + '기간만 늘린 수강 환불'); assert.equal(row('C').status, 'canceled');
    await s.adm('PATCH', '/admin/enrollments/' + row('C').id, { status: 'active' }); assert.match(await cancelByOrder(s.store, 'C'), /손으로 바꾼 수강 1건/);
    await s.adm('PATCH', '/admin/courses/' + C3, { published: true, apply_open: true, approval: true, product_no: 555 }); await s.call('POST', '/student/courses/' + C3 + '/apply', {}, await s.login(M2)); await s.adm('PATCH', '/admin/courses/' + C3, { approval: false });
    await buy('D', 555); assert.deepEqual(s.db.enrollments.filter((e) => e.member_code === M2 && e.course_id === C3).map((e) => [e.order_no, e.source, e.status]), [['D', 'order', 'active']], tag + '신청 대기 중 결제');
  }
  // ── 12/27 결제·환불 점검에서 나온 문제(orders-1 ~ 13) ──
  {
    const world = (o) => { const s = mk({ pg, imweb: true, ...o }), who = (c) => { s.im.members[c] = s.im.members[c] || { memberCode: c, name: '시험회원', email: c + '@example.com', callnum: '' }; return c; }; [M2, M3, M4].forEach(who);
      const chk = () => s.db.settings.find((x) => x.key === 'order_recheck').value, rows = (c) => s.db.enrollments.filter((e) => e.member_code === c && e.course_id === C2).map((e) => [e.order_no, e.status]).sort();
      return { ...s, who, chk, rows, full: async () => (await s.call('POST', '/cron/sync', {}, 'dev-cron')).data, quick: async () => (await s.call('POST', '/cron/sync', { quick: true }, 'dev-cron')).data, watch: async (t) => (await s.call('GET', '/student/lessons/' + L(4), null, t)).status, unset: async () => (await s.adm('GET', '/admin/unset-orders')).data }; };
    const at = (d) => new Date(Date.now() - d * DAY).toISOString(), dead = (no, c, x) => order(no, c, [{ no: 82, st: 'CANCEL_COMPLETE' }], 'REFUND_COMPLETE', { cancelAt: at(0), ...x });
    { // 1 비회원 주문: 회원에게 잇거나 주문 번호를 적어 손으로 등록하면, 환불할 때 함께 내려가요
      const s = world(), put = (b) => s.adm('POST', '/admin/unset-orders', { courseId: C2, ...b }), hand = (c, no) => s.adm('POST', '/admin/enrollments', { course_id: C2, member_code: c, order_no: no });
      for (const no of ['G1', 'G2', 'G3']) s.im.orders[no] = order(no, 'gu20261227guest', [82]);
      await hand(M3); await hand(M4, 'G3'); await s.quick(); await s.quick();
      assert.deepEqual((await s.unset()).map((x) => [x.orderNo, x.why, x.memberCode, x.name]).sort(), [['G1', 'guest', '', '주문자이름'], ['G2', 'guest', '', '주문자이름']], tag + '비회원 보류 목록');
      assert.equal((await put({ orderNo: 'G1' })).status, 400); assert.equal((await put({ orderNo: 'G1', member_code: 'm20261227nobody00001' })).status, 400, tag + '없는 회원');
      assert.equal((await put({ orderNo: 'G1', member_code: M2 })).status, 200); assert.equal((await put({ orderNo: 'G2', member_code: M3 })).status, 200);
      assert.deepEqual([s.rows(M2), s.rows(M3), (await s.unset()).length], [[['G1', 'active']], [['G2', 'active']], 0]);
      for (const no of ['G1', 'G2', 'G3']) s.im.orders[no] = dead(no, 'gu20261227guest'); await s.quick();
      assert.deepEqual([M2, M3, M4].map(s.rows), [[['G1', 'canceled']], [['G2', 'canceled']], [['G3', 'canceled']]], tag + '손으로 등록한 비회원 주문의 환불');
      await s.adm('PATCH', '/admin/enrollments/' + s.db.enrollments.find((e) => e.order_no === 'G3').id, { status: 'active' }); await s.quick(); assert.deepEqual(s.rows(M4), [['G3', 'active']], tag + '환불 뒤 관리자가 다시 연 수강은 그대로');
    }
    { // 2 아임웹이 답을 안 주면 기다리다 끊고, 이미 수강 중인 사람은 들여보내요
      const s = world(); s.im.orders.W1 = order('W1', M2, [82]); await s.login(M2);
      const real = AbortSignal.timeout; let alive; AbortSignal.timeout = () => real.call(AbortSignal, 30);
      s.im.handler = (u, i) => new Promise((ok, no) => { if (i.signal) i.signal.addEventListener('abort', () => no(i.signal.reason)); });
      try { assert.equal(await Promise.race([s.login(M2).then(s.watch), new Promise((ok) => { alive = setTimeout(() => ok('답 없음'), 3000); })]), 200, tag + '아임웹 무응답'); } finally { AbortSignal.timeout = real; clearTimeout(alive); }
    }
    { // 3 전체 목록의 한 쪽이 429 여도 읽은 만큼 맞추고 빠른 점검을 이어서 해요. 목록에 없다고 수강을 끊지 않고, 점검이 늦은 것은 관리자에게 보여요
      const s = world(); s.im.orders.P1 = order('P1', M2, [82]); await s.full(); assert.equal((await s.adm('GET', '/admin/dashboard')).data.syncLate, false);
      const inner = s.im.handler; let asked = 0;
      s.im.handler = async (u, i) => { const whole = u.pathname === '/orders' && Date.parse(u.searchParams.get('startWtime')) < Date.now() - 30 * DAY; if (!whole) return inner(u, i); if (u.searchParams.get('page') === '2') { asked++; return new Response('{}', { status: 429 }); } return Response.json({ data: { totalPage: 2, list: [order('P9', M4, [555])] } }); };
      Object.assign(s.chk(), { startedAt: at(1), completedAt: at(1) }); s.im.orders.P2 = order('P2', M3, [82]); const r = await s.quick(), d = (await s.adm('GET', '/admin/dashboard')).data;
      assert.ok(r.error); assert.equal(asked, 3, tag + '429 는 두 번 더 물어요'); assert.deepEqual([s.rows(M2), s.rows(M3)], [[['P1', 'active']], [['P2', 'active']]], tag + '일부만 읽은 점검'); assert.deepEqual([d.syncLate, !!d.syncError], [true, true]);
      s.im.handler = inner; await s.full(); const d2 = (await s.adm('GET', '/admin/imweb')).data; assert.deepEqual([d2.syncLate, d2.syncError], [false, '']);
    }
    { // 4 주문 하나의 오류가 뒤 주문을 막지 않아요
      const s = world(), up = s.store.upsert; await s.full(); s.store.upsert = function (t, row, k) { if (t === 'members' && row.code === M2) throw new Error('일부러 낸 오류'); return up.call(this, t, row, k); };
      s.im.orders.E1 = order('E1', M2, [82]); s.im.orders.E2 = order('E2', M3, [82]); const r = await s.quick(); await s.quick();
      assert.deepEqual([r.failed, s.rows(M2), s.rows(M3)], [1, [], [['E2', 'active']]], tag + '오류 난 주문 뒤'); assert.equal(s.db.order_events.filter((e) => /처리하지 못함/.test(e.result)).length, 1);
      s.store.upsert = up; await s.quick(); assert.deepEqual([s.rows(M2), s.chk().held], [[['E1', 'active']], []]);
    }
    { // 5 서버 두 대가 같은 순간 토큰을 갱신해도(옛 토큰은 바로 죽음) 산 토큰이 남아요
      const { handle } = await import('../server/app.mjs'), s = world(); await Promise.all([M2, M3].map((c) => s.login(c))); const inner = s.im.handler; let n = 0, ref = 'r', acc = '없음';
      s.im.handler = async (u, i) => { await new Promise((ok) => setTimeout(ok, 5)); if (u.pathname === '/oauth2/token') { if (new URLSearchParams(i.body).get('refreshToken') !== ref) return new Response('{}', { status: 400 }); ref = 'r' + ++n; acc = 'a' + n; return Response.json({ data: { accessToken: acc, refreshToken: ref } }); } return i.headers.authorization === 'Bearer ' + acc ? inner(u, i) : new Response('{}', { status: 401 }); };
      const other = { ...s.store }, go = (store, c) => handle(new Request('http://x/auth/session', { method: 'POST', body: JSON.stringify({ memberCode: c }) }), s.env, store);
      const r = await Promise.all([go(s.store, M2), go(s.store, M3), go(other, M2), go(other, M3)]), c = s.db.settings.find((x) => x.key === 'imweb').value;
      assert.deepEqual([r.map((x) => x.status), c.refreshToken, c.error, n], [[200, 200, 200, 200], ref, '', 1], tag + '토큰 동시 갱신');
    }
    { // 6 결제 내역이 빈 주문: 총액이 0원이라고 적혀 있을 때만 등록, 아니면 관리자에게
      const s = world(); s.im.orders.Z1 = order('Z1', M2, [82], null, { totalPrice: 0 }); s.im.orders.Z2 = order('Z2', M3, [82], null, { totalPrice: 1000 }); s.im.orders.Z3 = order('Z3', M4, [82], null); await s.quick();
      assert.deepEqual([s.rows(M2), s.rows(M3), s.rows(M4), (await s.unset()).map((x) => [x.orderNo, x.why]).sort()], [[['Z1', 'active']], [], [], [['Z2', 'nopay'], ['Z3', 'nopay']]], tag + '빈 결제 내역');
      assert.equal((await s.adm('POST', '/admin/unset-orders', { orderNo: 'Z2', courseId: C2 })).status, 409, tag + '결제를 확인하지 못한 주문은 등록 못 함'); assert.equal((await s.call('GET', '/student/product/82', null, await s.login(M3))).data.paidHold, '');
    }
    { // 7 결제했는데 기수를 몰라 보류된 사람: 빠른 점검에서 바로 알림, 본인에게는 안내 글
      const s = world({ env: { IMWEB_COHORT_FIELD: 'productInfo.opt' } }); await s.adm('PATCH', '/admin/courses/' + C2, { opts: { cohorts: ['1기'], cohortRules: [{ key: 'A', cohort: '1기' }] } }); await s.full();
      s.im.orders.O1 = order('O1', M2, [82]); await s.quick(); assert.equal((await s.adm('GET', '/admin/alerts')).data.unset, 1, tag + '빠른 점검의 보류 알림');
      const t = await s.login(M2), text = '결제를 확인했어요. 기수를 배정하고 있어요', see = async () => [(await s.call('GET', '/student/lessons/' + L(4), null, t)).data.paidHold, (await s.call('GET', '/student/product/82', null, t)).data.paidHold, (await s.call('POST', '/student/sync', {}, t)).data.paidHold, (await s.call('GET', '/student/courses', null, t)).data.find((c) => c.id === C2).paidHold];
      assert.deepEqual(await see(), [text, text, text, text]); assert.equal((await s.call('GET', '/student/product/82', null, await s.login(M3))).data.paidHold, '', tag + '다른 회원에게는 안 보여요');
      await s.adm('POST', '/admin/unset-orders', { orderNo: 'O1', courseId: C2, cohort: '1기' }); assert.deepEqual((await see()).slice(1), ['', '', '']);
    }
    { // 8 두 번 산 사람을 관리자가 중지하면 다른 결제로 되살아나지 않고 보류돼요 → 관리자가 등록하면 열려요
      const s = world(); s.im.orders.H1 = order('H1', M2, [82]); await s.quick(); s.im.orders.H2 = order('H2', M2, [82]); await s.quick();
      await s.adm('PATCH', '/admin/enrollments/' + s.db.enrollments.find((e) => e.order_no === 'H1').id, { status: 'canceled' }); await s.quick(); await s.full();
      assert.deepEqual([s.rows(M2), (await s.unset()).map((x) => [x.orderNo, x.why])], [[['H1', 'canceled']], [['H2', 'stopped']]], tag + '관리자 중지 유지');
      assert.equal((await s.adm('POST', '/admin/unset-orders', { orderNo: 'H2', courseId: C2 })).status, 200); assert.deepEqual(s.rows(M2), [['H1', 'canceled'], ['H2', 'active']]);
    }
    { // 9 두 번 사고 하나만 환불: 남은 결제(목록에 없는 90일 전 주문)로 그 점검에서 바로 이어져요
      const s = world(); s.im.orders.D1 = order('D1', M2, [82], 'PAYMENT_COMPLETE', { wtime: at(100) }); const t = await s.login(M2); s.im.orders.D2 = order('D2', M2, [82], 'PAYMENT_COMPLETE', { wtime: at(130) }); await s.login(M2);
      s.im.orders.D1 = dead('D1', M2, { wtime: at(100) }); await s.quick(); assert.deepEqual([s.rows(M2), await s.watch(t)], [[['D1', 'canceled'], ['D2', 'active']], 200], tag + '남은 결제로 이어짐');
    }
    { // 10 강좌의 상품 번호를 바꾼 뒤에도 예전 번호로 산 주문의 부분 취소가 먹어요
      const s = world(); s.im.orders.U1 = order('U1', M2, [82, 103]); await s.quick(); await s.adm('PATCH', '/admin/courses/' + C2, { product_no: 900 }); await s.adm('PATCH', '/admin/courses/' + C2, { opts: { mode: 'seq' } });
      s.im.orders.U1 = order('U1', M2, [{ no: 82, st: 'CANCEL_COMPLETE' }, 103], 'PARTIAL_REFUND_COMPLETE'); await s.quick(); assert.deepEqual([s.rows(M2), live(s.db, M2, C1).length], [[['U1', 'canceled']], 1], tag + '번호를 바꾼 강좌의 부분 취소');
    }
    { // 11 강좌와 이어지지 않은 상품의 결제 수 · 12 전체 점검은 겹치지 않아요 · 13 열흘 전에 접수한 취소도 빠른 점검에서
      const s = world(); s.im.orders.N1 = order('N1', M3, [555]); s.im.orders.N2 = order('N2', M4, [555]); s.im.orders.N3 = order('N3', M4, [556], 'PAYMENT_PREPARATION'); s.im.orders.N4 = order('N4', M2, [82], 'PAYMENT_COMPLETE', { wtime: at(60) }); await s.full();
      const sold = async () => (await s.adm('GET', '/admin/dashboard')).data.unlinked.map((x) => [x.productNo, x.count]); assert.deepEqual(await sold(), [[555, 2]], tag + '연결 안 된 상품'); await s.adm('PATCH', '/admin/courses/' + C3, { product_no: 555 }); assert.deepEqual(await sold(), []);
      Object.assign(s.chk(), { startedAt: at(1), completedAt: at(1) }); s.im.orderReads = []; await Promise.all([s.quick(), s.quick(), s.quick()]); assert.equal(s.im.orderReads.filter((q) => Date.parse(new URLSearchParams(q).get('startWtime')) < Date.now() - 30 * DAY).length, 1, tag + '전체 점검은 하나만');
      s.im.orders.N4 = dead('N4', M2, { wtime: at(60), cancelAt: at(10) }); await s.quick(); assert.deepEqual(s.rows(M2), [['N4', 'canceled']], tag + '열흘 전 접수한 취소');
    }
  }
  // ── 12/27 수강생 관리 점검에서 나온 문제(students) ──
  {
    const MOVED = '다른 분이 먼저 바꿨습니다. 새로 고친 뒤 다시 해주세요', day = (n) => new Date(Date.now() + n * DAY).toISOString().slice(0, 10), CO = { cohorts: ['1기', '2기'], periods: [{ cohort: '1기', start: day(-9), end: day(9) }, { cohort: '2기', start: day(-5), end: day(20) }] };
    const world = () => { const s = mk({ pg, imweb: true }); for (const c of [M2, M3, M4]) s.im.members[c] = { memberCode: c, name: '시험회원', email: c + '@example.com', callnum: '01022223333' }; return { ...s, sync: () => s.call('POST', '/cron/sync', {}, 'dev-cron'), row: (c) => s.db.enrollments.filter((e) => e.member_code === c && e.course_id === C2).pop(), set: (id, b) => s.adm('PATCH', '/admin/enrollments/' + id, b), add: (b) => s.adm('POST', '/admin/enrollments', { course_id: C2, ...b }) }; };
    const dead = (no, c) => order(no, c, [{ no: 82, st: 'CANCEL_COMPLETE' }], 'REFUND_COMPLETE'), STOP = { status: 'canceled', reason: '관리자 취소' };
    { // 1 취소 되돌리기: 같은 줄·기수·기간·주문 그대로 → 나중에 환불하면 빠지고, 환불된 뒤에는 되돌리지 못해요
      const s = world(); await s.adm('PATCH', '/admin/courses/' + C2, { cohort: '2기', opts: CO }); s.im.orders.O1 = order('O1', M2, [82]); await s.sync(); await s.adm('PATCH', '/admin/courses/' + C2, { cohort: '1기' });
      const was = { ...s.row(M2) }, back = () => s.set(was.id, { restore: true }); assert.equal((await back()).status, 409, tag + '수강 중인 줄'); await s.set(was.id, STOP); assert.equal(s.row(M2).locked, true);
      s.im.apiFail = 500; assert.equal((await back()).status, 502, tag + '환불 여부를 모르면 되돌리지 않음'); s.im.apiFail = 0; assert.equal(s.row(M2).status, 'canceled');
      assert.equal((await back()).status, 200); const e = s.row(M2); assert.deepEqual([e.id, e.status, e.cohort, Date.parse(e.starts_at), Date.parse(e.ends_at), e.order_no, e.source, e.locked, e.closed, e.reason], [was.id, 'active', '2기', Date.parse(was.starts_at), Date.parse(was.ends_at), 'O1', 'order', false, null, null], tag + '취소 되돌리기');
      await s.sync(); assert.equal(s.row(M2).status, 'active'); s.im.orders.O1 = dead('O1', M2); await s.sync(); assert.deepEqual([s.row(M2).status, s.row(M2).closed], ['canceled', 'refund'], tag + '되돌린 뒤 환불'); assert.match((await back()).data.error, /환불된 주문/);
      s.im.orders.O2 = order('O2', M3, [82]); await s.sync(); await s.set(s.row(M3).id, STOP); s.im.orders.O2 = dead('O2', M3); assert.match((await s.set(s.row(M3).id, { restore: true })).data.error, /환불된 주문/, tag + '취소해 둔 사이 환불'); assert.equal(s.row(M3).status, 'canceled');
    }
    { // 1 거절한 신청은 대기로, 그룹에서 빠진 수강과 이미 다시 등록한 사람은 까닭을 알려요
      const s = world(), put = (x) => s.db.enrollments.push({ id: crypto.randomUUID(), course_id: C2, status: 'canceled', starts_at: new Date().toISOString(), ends_at: null, order_no: null, source: 'manual', cohort: null, reason: null, closed: 'removed', locked: null, created_at: new Date().toISOString(), ...x });
      put({ member_code: M2, source: 'apply', closed: 'rejected' }); put({ member_code: M3, source: 'group', closed: 'group' }); put({ member_code: M4, ends_at: '2026-12-01T00:00:00.000Z' });
      assert.equal((await s.set(s.row(M2).id, { restore: true })).data.status, 'pending'); assert.match((await s.set(s.row(M3).id, { restore: true })).data.error, /그룹/); assert.equal((await s.set(s.row(M4).id, { restore: true })).data.status, 'expired', tag + '기간이 지난 수강');
      const old = s.row(M3).id; await s.add({ member_code: M3 }); s.db.enrollments.find((e) => e.id === old).closed = 'removed'; assert.equal((await s.set(old, { restore: true })).status, 409, tag + '이미 다시 등록함');
    }
    { // 1 취소한 결제자를 손으로 다시 등록해도 주문이 이어져 환불하면 빠져요. 이미 환불된 주문은 잇지 않아요(관리자가 따로 준 수강)
      const s = world(); for (const [no, c] of [['P1', M2], ['P2', M3]]) s.im.orders[no] = order(no, c, [82]); await s.sync(); for (const c of [M2, M3]) await s.set(s.row(c).id, STOP);
      s.im.orders.P2 = dead('P2', M3); assert.deepEqual([(await s.add({ member_code: M2 })).data.order_no, (await s.add({ member_code: M3 })).data.order_no], ['P1', null], tag + '다시 등록'); s.im.orders.P1 = dead('P1', M2); await s.sync(); assert.deepEqual([s.row(M2).status, s.row(M3).status], ['canceled', 'active']);
    }
    { // 1 [다시 등록](끝난 수강·취소한 수강)으로 연 결제자도 나중에 환불하면 빠져요. 이미 환불된 주문을 관리자가 일부러 연 것은 남아요
      const s = world(), open = (c) => s.set(s.row(c).id, { status: 'active', ends_at: null }); for (const [no, c] of [['R1', M2], ['R2', M3], ['R3', M4]]) s.im.orders[no] = order(no, c, [82]); await s.sync();
      Object.assign(s.row(M2), { status: 'expired', ends_at: '2026-12-01T00:00:00.000Z' }); await s.set(s.row(M3).id, STOP); s.im.orders.R3 = dead('R3', M4); await s.sync(); for (const c of [M2, M3, M4]) assert.equal((await open(c)).data.status, 'active');
      await s.sync(); assert.deepEqual([M2, M3, M4].map((c) => s.row(c).status), ['active', 'active', 'active']); s.im.orders.R1 = dead('R1', M2); s.im.orders.R2 = dead('R2', M3); await s.sync(); assert.deepEqual([M2, M3, M4].map((c) => s.row(c).status), ['canceled', 'canceled', 'active'], tag + '다시 연 수강의 환불');
    }
    { // 2 그사이 다른 사람이 바꾼 설정·기수는 덮지 않아요. 판 값을 안 보내는 옛 요청은 그대로 저장돼요
      const s = world(), g = (k, name = k) => ({ id: 'lg-' + k.repeat(6), name, members: [] }), save = (b) => s.adm('PATCH', '/admin/config', b), names = async () => (await s.adm('GET', '/admin/config')).data.groups.map((x) => x.name);
      const v0 = (await s.adm('GET', '/admin/config')).data.ver; assert.equal(v0, ''); const v1 = (await save({ ver: v0, groups: [g('a')] })).data.ver; assert.equal((await s.adm('GET', '/admin/config')).data.ver, v1); assert.equal((await save({ ver: v1, groups: [g('a'), g('b')] })).status, 200);
      for (const b of [{ groups: [g('a', '고침')] }, { staff: [] }]) { const r = await save({ ver: v1, ...b }); assert.deepEqual([r.status, r.data.error], [409, MOVED], tag + '옛 판'); } assert.equal((await save({ ver: v0, groups: [] })).status, 409); assert.deepEqual(await names(), ['a', 'b']);
      assert.equal((await save({ groups: [g('a', '긴'.repeat(100))] })).status, 200); assert.deepEqual(await names(), ['긴'.repeat(100)], tag + '그룹 이름 100자'); assert.equal((await save({ groups: [g('a', '긴'.repeat(101))] })).status, 400);
      const p = '/admin/courses/' + C2, co = async () => (await s.adm('GET', '/admin/courses')).data.find((c) => c.id === C2), k1 = (await co()).cohortVer, r = await s.adm('PATCH', p, { cohortVer: k1, opts: { cohorts: ['1기', '3기'] } }); assert.equal(r.data.cohortVer, (await co()).cohortVer);
      const late = await s.adm('PATCH', p, { cohortVer: k1, opts: { cohorts: ['1기', '4기'] } }); assert.deepEqual([late.status, late.data.error], [409, MOVED], tag + '기수 옛 판'); await s.add({ member_code: M2, cohort: '3기' });
      assert.match((await s.adm('PATCH', p, { opts: { cohorts: ['1기'] } })).data.error, /3기에 수강생 1명/, tag + '수강생이 있는 기수'); assert.deepEqual((await co()).opts.cohorts, ['1기', '3기']); await s.set(s.row(M2).id, STOP); assert.equal((await s.adm('PATCH', p, { opts: { cohorts: ['1기'] } })).status, 200);
    }
    { // 3 없는 기수로 등록·이동 거절 · 6 취소된 수강의 기간·기수 거절 · 4·5 기수 없는 강좌도 명단이 나와요
      const s = world(); await s.add({ member_code: M3 }); assert.deepEqual((await s.adm('GET', '/admin/enrollments?course=' + C2)).data.map((e) => [e.member.code, e.member.name, e.live, e.percent]), [[M3, '시험회원', true, 0]], tag + '강좌 전체 명단');
      s.row(M3).cohort = '옛 기수'; await s.adm('PATCH', '/admin/courses/' + C2, { opts: CO }); const e = (await s.add({ member_code: M2, cohort: '1기' })).data; assert.deepEqual([(await s.set(e.id, { cohort: '2 기' })).status, (await s.add({ member_code: M4, cohort: '2 기' })).status, s.row(M2).cohort], [400, 400, '1기'], tag + '기수 오타');
      assert.deepEqual([(await s.set(s.row(M3).id, { cohort: '옛 기수' })).status, (await s.set(s.row(M3).id, { cohort: '' })).status, (await s.set(e.id, { cohort: '2기' })).status], [200, 200, 200]);
      await s.set(e.id, STOP); const kept = JSON.stringify(s.row(M2)); for (const b of [{ days: 9 }, { ends_at: '2027-12-31' }, { cohort: '1기' }, STOP]) assert.equal((await s.set(e.id, b)).status, 409, tag + '취소된 수강'); assert.equal(JSON.stringify(s.row(M2)), kept); assert.equal((await s.set(e.id, { status: 'active' })).status, 200);
    }
    { // 8 아임웹에만 있는 이메일 · 9 없는 회원 코드(아임웹이 답이 없으면 등록하지 않고 다시 해 달라고 해요) · 10 줄표를 넣은 전화번호
      const s = world(); assert.equal((await s.add({ email: M2.toUpperCase() + '@example.com' })).data.member_code, M2, tag + '아임웹 이메일'); assert.equal(s.db.members.find((m) => m.code === M2).name, '시험회원'); assert.equal((await s.add({ email: 'nobody@example.com' })).status, 400);
      const NO = 'm20261227nobody00001'; assert.equal((await s.add({ member_code: NO })).status, 400, tag + '없는 회원'); assert.ok(!s.db.members.some((m) => m.code === NO)); s.im.apiFail = 503; const no = await s.add({ member_code: NO }); assert.deepEqual([no.status, no.data.error], [502, '지금은 확인할 수 없습니다. 잠시 뒤 다시 해주세요'], tag + '아임웹 무응답'); assert.ok(!s.db.members.some((m) => m.code === NO)); assert.notEqual((await s.add({ member_code: M2 })).status, 502, tag + '이미 있는 회원'); s.im.apiFail = 0;
      const n = async (p, q) => { const d = (await s.adm('GET', p + encodeURIComponent(q))).data; return (d.list || d).map((x) => x.code).sort(); }; for (const p of ['/admin/members?q=', '/admin/members/list?q=']) { assert.deepEqual(await n(p, '010-2222-3333'), [M2, M3, M4], tag + '줄표 전화번호'); assert.deepEqual(await n(p, '김 0102'), []); }
      const [a, k] = [(await s.adm('GET', '/admin/courses')).data.find((c) => c.id === C1).assignments[0].id, await s.login(MEMBER).catch(() => '')]; s.im.members[MEMBER] = { memberCode: MEMBER, name: '김시험', email: 'test@example.com', callnum: '010-7777-8888' }; const t = k || await s.login(); await s.call('POST', '/student/assignments/' + a, { body: '소감' }, t); assert.equal((await s.adm('GET', '/admin/submissions?page=1&q=01077778888')).data.total, 1, tag + '제출물 전화 검색');
    }
    { // (가) 손님: 열린 강좌의 무료 강의만. 나머지는 모두 401 이고 답에 영상 번호·자료·다른 강의 소개가 섞이지 않아요
      const s = mk({ pg }), go = (p, m = 'GET', b) => s.call(m, '/student/' + p, b), L4 = L(4); assert.equal((await go('courses')).status, 401, tag + '무료 강의가 없으면 로그인 안내');
      await s.adm('PATCH', '/admin/courses/' + C1, { materials: [{ title: '비밀자료', url: 'https://example.com/secret' }], opts: { free_count: 2, mode: 'seq' } }); await s.adm('PATCH', '/admin/lessons/' + L(3), { summary: '유료 소개', vimeo_id: '99999999' });
      const list = await go('courses'), c = await go('courses/' + C1), l = (await go('lessons/' + L(2))).data; assert.deepEqual([list.data.map((x) => x.id), list.data[0].freeCount, list.data[0].lessonCount, 'lessons' in list.data[0]], [[C1], 2, 3, false], tag + '손님 목록');
      assert.deepEqual([c.data.guest, c.data.enrolled, c.data.materials, c.data.lessons.map((x) => [x.preview, x.locked])], [true, false, [], [[true, false], [true, false], [false, true]]]); assert.deepEqual([l.vimeoId, l.guest, l.courseId, l.done], ['76979871', true, C1, false], tag + '순차 수강이어도 무료 강의는 열림');
      const seen = JSON.stringify([list.data, c.data]); for (const x of ['비밀자료', 'secret', '유료 소개', '99999999', '76979871']) assert.ok(!seen.includes(x), tag + '새면 안 되는 값 ' + x);
      const shut = async (x) => { for (const p of x) assert.equal((await go(p)).status, 401, tag + '손님 ' + p); }; await shut(['lessons/' + L(3), 'lessons/' + L4, 'courses/' + C2, 'courses/' + C3, 'me/courses', 'assignments', 'courses/' + C1 + '/notices', 'courses/' + C1 + '/quiz', 'lessons/' + L(1) + '/comments', 'lessons/' + crypto.randomUUID(), 'product/103']);
      assert.equal((await go('progress', 'POST', { lessonId: L(1), position: 9, watched: 9 })).status, 401); assert.equal((await s.call('GET', '/student/lessons/' + L(1), null, 'bad.token.x')).status, 401, tag + '틀린 토큰은 손님이 아님');
      for (const b of [{ published: false }, { published: true, open_at: new Date(Date.now() + DAY).toISOString() }, { open_at: null, groups: ['g1'], groupsForce: true }, { groups: [], opts: { deleted: true } }]) { assert.equal((await s.adm('PATCH', '/admin/courses/' + C1, b)).status, 200); await shut(['courses', 'courses/' + C1, 'lessons/' + L(1)]); }
      await s.adm('PATCH', '/admin/courses/' + C1, { published: true, opts: { deleted: false } }); await s.adm('PATCH', '/admin/courses/' + C1, { published: true }); assert.equal((await go('lessons/' + L(1))).status, 200); await s.adm('PATCH', '/admin/lessons/' + L(1), { published: false }); await shut(['lessons/' + L(1)]);
    }
    { // (나) 틀린 회원 코드 1분 20번. 맞는 로그인은 몇 번이든 세지 않고, 막힌 동안에도 왔던 회원과 다른 인터넷은 들어와요
      const s = world(), ip = pg ? '7.7.7.8' : '7.7.7.7', go = async (c, at = ip) => (await s.call('POST', '/auth/session', { memberCode: c }, null, { headers: { 'cf-connecting-ip': at } })).status; for (let i = 0; i < 40; i++) assert.equal(await go(M2), 200);
      for (let i = 0; i < 20; i++) assert.equal(await go('m20261227wrong000' + i), 401); assert.deepEqual([await go('m20261227wrong00099'), await go(M2), await go(M3), await go(M3, ip + '1')], [429, 200, 429, 200], tag + '틀린 코드 20번 뒤');
    }
  }
  // ── 12/27 저녁 검토에서 나온 문제 ──
  {
    const day = (n) => new Date(Date.now() + n * DAY).toISOString().slice(0, 10), STOP = { status: 'canceled', reason: '관리자 취소' }, left = (e) => Math.round((Date.parse(e.ends_at) - Date.now()) / DAY);
    const world = (o) => { const s = mk({ pg, imweb: true, ...o }); s.im.members[M2] = { memberCode: M2, name: '시험회원', email: 'm2@example.com', callnum: '' };
      const rows = () => s.db.enrollments.filter((e) => e.member_code === M2 && e.course_id === C2); return { ...s, rows, see: () => rows().map((e) => [e.order_no, e.status]).sort(), live: () => rows().find((e) => e.status === 'active'), sync: () => s.call('POST', '/cron/sync', {}, 'dev-cron'), set: (id, b) => s.adm('PATCH', '/admin/enrollments/' + id, b), course: (b, c = C2) => s.adm('PATCH', '/admin/courses/' + c, b), dead: (no) => { s.im.orders[no] = order(no, M2, [{ no: 82, st: 'CANCEL_COMPLETE' }], 'REFUND_COMPLETE'); } }; };
    { // 예전 상품 번호를 다른 강좌가 쓰는 동안 둘을 한 주문에 사고 하나만 환불. 번호를 바꾸기 전에 산 주문의 부분 환불도 그대로
      const s = world(); s.im.orders.S0 = order('S0', M2, [82, 555]); await s.sync(); await s.course({ product_no: 900 }); await s.course({ product_no: 82 }, C1);
      s.im.orders.S0 = order('S0', M2, [{ no: 82, st: 'CANCEL_COMPLETE' }, 555], 'PARTIAL_REFUND_COMPLETE'); await s.sync(); assert.deepEqual(s.see(), [['S0', 'canceled']], tag + '번호를 바꾸기 전 주문');
      s.im.orders.S1 = order('S1', M2, [82, 900]); await s.sync(); assert.deepEqual(s.see(), [['S0', 'canceled'], ['S1', 'active']]);
      s.im.orders.S1 = order('S1', M2, [82, { no: 900, st: 'CANCEL_COMPLETE' }], 'PARTIAL_REFUND_COMPLETE'); await s.sync(); assert.deepEqual([s.see()[1], live(s.db, M2, C1).length], [['S1', 'canceled'], 1], tag + '다시 쓴 상품 번호의 부분 환불');
    }
    for (const open of ['add', 'set']) { // 중지한 회원의 새 결제를 [수강등록]·[다시 등록]으로 열어 줘도 그 결제에 이어져요: 기간은 한 번만, 환불하면 닫힘
      const s = world(); await s.course({ days: 30 }); s.im.orders.P1 = order('P1', M2, [82]); await s.sync(); const id = s.rows()[0].id; await s.set(id, STOP); s.dead('P1'); await s.sync(); s.im.orders.P2 = order('P2', M2, [82]); await s.sync(); assert.equal(s.live(), undefined);
      const r = open === 'add' ? await s.adm('POST', '/admin/enrollments', { course_id: C2, member_code: M2 }) : await s.set(id, { status: 'active' }); assert.deepEqual([r.status, r.data.order_no], [200, 'P2'], tag + '보류 중인 결제에 이음 ' + open);
      await s.sync(); assert.deepEqual([left(s.live()), s.rows().length], [30, open === 'add' ? 2 : 1], tag + '한 번 낸 돈은 한 번만'); s.dead('P2'); await s.sync(); assert.equal(s.live(), undefined, tag + '새 결제 환불 ' + open);
    }
    { // 취소해 둔 사이 둘째 결제를 환불하고 되돌리면 30일만
      const s = world(); await s.course({ days: 30 }); s.im.orders.E1 = order('E1', M2, [82]); await s.sync(); s.im.orders.E2 = order('E2', M2, [82]); await s.sync(); assert.equal(left(s.live()), 60);
      const id = s.live().id; await s.set(id, STOP); s.dead('E2'); await s.sync(); await s.sync(); assert.equal((await s.set(id, { restore: true })).status, 200); assert.equal(left(s.live()), 30, tag + '환불한 기간은 되살아나지 않음');
    }
    for (const open of ['add', 'set']) for (const gone of ['E1', 'E2']) { // 두 번 산 사람을 취소했다가 새 기간으로 다시 열면, 하나만 환불해도 그 기간은 그대로이고 둘 다 환불하면 닫혀요
      const s = world(); await s.course({ days: 30 }); for (const no of ['E1', 'E2']) { s.im.orders[no] = order(no, M2, [82]); await s.sync(); } const id = s.live().id, both = ['E1', 'E2'];
      await s.set(id, STOP); await (open === 'add' ? s.adm('POST', '/admin/enrollments', { course_id: C2, member_code: M2 }) : s.set(id, { status: 'active' })); assert.equal(left(s.live()), 30); await s.sync(); assert.equal(left(s.live()), 30);
      s.dead(gone); await s.sync(); await s.sync(); assert.ok(s.live(), tag + '남은 결제로 계속 봄 ' + open + ' ' + gone); assert.equal(left(s.live()), 30); s.dead(both.find((x) => x !== gone)); await s.sync(); assert.equal(s.live(), undefined, tag + '둘 다 환불 ' + open + ' ' + gone);
    }
    { // [기수에서 제외]한 사람이 다른 기수를 사면 바로 열리고, 같은 기수의 다른 결제로는 되살아나지 않아요. 다른 기수의 결제는 예전 기수를 다시 열어도 보류 목록에 남아요
      const s = world({ env: { IMWEB_COHORT_FIELD: 'productInfo.opt' } }), buy = (no, opt) => { const o = order(no, M2, [82]); for (const x of o.sections) for (const y of x.sectionItems) y.productInfo.opt = opt; s.im.orders[no] = o; }, LEAVE = { status: 'canceled', reason: '기수에서 제외' };
      await s.course({ opts: { cohorts: ['1기', '2기'], cohortRules: [{ key: 'A', cohort: '1기' }, { key: 'B', cohort: '2기' }], periods: [{ cohort: '1기', start: day(-9), end: day(9) }, { cohort: '2기', start: day(-1), end: day(20) }] } });
      buy('K1', 'A'); await s.sync(); const id = s.rows()[0].id; s.rows()[0].created_at = day(-8) + 'T00:00:00.000Z'; await s.set(id, LEAVE); buy('K2', 'A'); await s.sync(); assert.equal(s.live(), undefined, tag + '같은 기수는 관리자에게');
      delete s.im.orders.K2; buy('K3', 'B'); await s.sync(); assert.deepEqual([s.live().order_no, s.live().cohort], ['K3', '2기'], tag + '다음 기수 결제');
      const chk = s.db.settings.find((x) => x.key === 'order_recheck').value; chk.unset = chk.unset.filter((x) => x.orderNo !== 'K2'); // K2 는 여기서 끝(아래는 K4 만 봐요)
      await s.set(s.live().id, STOP); buy('K4', 'B'); await s.sync(); await s.set(id, { status: 'active' }); assert.equal(s.live().order_no, 'K1'); await s.sync(); assert.deepEqual((await s.adm('GET', '/admin/unset-orders')).data.map((x) => [x.orderNo, x.why]), [['K4', 'other']], tag + '다른 기수를 산 결제는 남음');
    }
    { // 손님 목록은 강좌가 늘어도 표마다 한 번만 읽어요
      const s = mk({ pg }), c0 = s.db.courses.find((c) => c.id === C1), l0 = s.db.lessons.find((l) => l.id === L(1)); for (let i = 0; i < 8; i++) { const id = crypto.randomUUID(); s.db.courses.push({ ...c0, id, product_no: null, opts: { free_count: 1 } }); s.db.lessons.push({ ...l0, id: crypto.randomUUID(), course_id: id }); }
      const list = s.store.list, asked = []; s.store.list = function (t, ...a) { asked.push(t); return list.call(this, t, ...a); }; assert.equal((await s.call('GET', '/student/courses')).data.length, 8); assert.equal(asked.filter((t) => t === 'enrollments').length, 1, tag + '손님 목록이 수강 표를 읽는 횟수');
    }
  }
  // ── 12/27 두 번째 재점검: 두 번 산 사람 · 비회원 결제 · 그룹 · 겹친 저장 ──
  {
    const STOP = { status: 'canceled', reason: '관리자 취소' }, left = (e) => Math.round((Date.parse(e.ends_at) - Date.now()) / DAY), day = (n) => new Date(Date.now() + n * DAY).toISOString().slice(0, 10), iso = (ms) => new Date(ms).toISOString();
    const world = async (days, o) => { const s = mk({ pg, imweb: true, ...o }), rows = () => s.db.enrollments.filter((e) => e.member_code === M2 && e.course_id === C2), sync = () => s.call('POST', '/cron/sync', {}, 'dev-cron'); s.im.members[M2] = { memberCode: M2, name: '시험회원', email: 'm2@example.com', callnum: '', group: [] }; const course = (b) => s.adm('PATCH', '/admin/courses/' + C2, b); if (days) await course({ days });
      return { ...s, rows, sync, course, live: () => rows().find((e) => e.status === 'active'), set: (id, b) => s.adm('PATCH', '/admin/enrollments/' + id, b), add: (b) => s.adm('POST', '/admin/enrollments', { course_id: C2, member_code: M2, ...b }), unset: async () => (await s.adm('GET', '/admin/unset-orders')).data.map((x) => [x.orderNo, x.why]), link: (no, b) => s.adm('POST', '/admin/unset-orders', { orderNo: no, courseId: C2, ...b }),
        buy: async (no, who = M2) => { s.im.orders[no] = order(no, who, [82]); await sync(); }, refund: async (no) => { s.im.orders[no] = order(no, s.im.orders[no].memberCode, [{ no: 82, st: 'CANCEL_COMPLETE' }], 'REFUND_COMPLETE'); await sync(); await sync(); } }; };
    for (const how of ['add', 'link']) { // 두 번 산 사람을 중지하고 한 건만 환불: 남은 결제가 보류로 보이고, 등록하면 그 주문에 이어져 환불하면 닫혀요
      const s = await world(30); await s.buy('E1'); await s.buy('E2'); assert.equal(left(s.live()), 60); const id = s.live().id; await s.set(id, STOP); await s.refund('E1');
      assert.deepEqual([await s.unset(), (await s.call('GET', '/student/product/82', null, await s.login(M2))).data.paidHold], [[['E2', 'stopped']], '결제를 확인했어요. 운영자가 확인하고 있어요'], tag + '묻힌 결제가 보류로 보임');
      assert.equal((await s.set(id, { restore: true })).status, 409); const r = how === 'add' ? await s.add() : await s.link('E2'); assert.deepEqual([r.status, r.data.order_no, r.data.status, left(s.live()), s.rows().length, await s.unset()], [200, 'E2', 'active', 30, 2, []], tag + '남은 결제에 이음 ' + how);
      await s.sync(); assert.equal(left(s.live()), 30); await s.refund('E2'); assert.equal(s.live(), undefined, tag + '남은 결제도 환불 ' + how);
    }
    for (const [d, want] of [[0, null], [20, 20], [100, 100]]) for (const [a, b] of [['E1', 'E2'], ['E2', 'E1']]) { // 관리자가 정한 기간은 한 건을 환불해도 그대로, 둘 다 환불하면 닫힘
      const s = await world(30); await s.buy('E1'); await s.buy('E2'); await s.set(s.live().id, { days: d }); await s.refund(a);
      assert.ok(s.live(), tag + '기간 ' + d + ' ' + a + ' 환불'); assert.equal(s.live().ends_at && left(s.live()), want); await s.refund(b); assert.equal(s.live(), undefined, tag + '둘 다 환불 ' + d);
    }
    { // 다 지난 재구매 줄은 그 뒤 새로 산 수강을 환불할 때 되살아나지 않아요
      const s = await world(30); await s.buy('E1'); await s.buy('E2'); for (const e of s.rows()) { e.starts_at = iso(Date.parse(e.starts_at) - 70 * DAY); e.ends_at = iso(Date.parse(e.ends_at) - 70 * DAY); }
      await s.buy('E3'); assert.equal(s.live().order_no, 'E3'); await s.refund('E3'); assert.equal(s.live(), undefined, tag + '지난 연장이 되살아나지 않음');
    }
    { // 그룹으로 듣던 사람이 결제도 했으면 그룹에서 빠져도 들어온 바로 그때 열려요([이 회원 지금 맞추기]도 같아요)
      for (const how of ['login', 'sync']) {
        const s = await world(); s.db.courses.find((c) => c.id === C2).groups = ['g1']; s.im.members[M2].group = ['g1']; await s.login(M2); await s.buy('G1'); assert.deepEqual(s.rows().map((e) => e.source), ['group']);
        s.im.members[M2].group = []; const r = how === 'login' ? await s.login(M2) : (await s.adm('POST', '/admin/sync', { member_code: M2 })).data.changed; assert.deepEqual([s.live().order_no, s.live().source], ['G1', 'order'], tag + '그룹에서 빠짐 ' + how); if (how === 'sync') assert.match(r.join(), /: 등록/);
      }
    }
    { // 연장 결제 두 건을 겹친 점검이 함께 처리해도 90일
      const s = await world(30, { pg: pg && { latency: 2 } }); await s.buy('E1'); for (const no of ['E2', 'E3']) s.im.orders[no] = order(no, M2, [82]);
      await Promise.all([s.sync(), s.login(M2), s.adm('POST', '/admin/sync', {})]); assert.equal(left(s.live()), 90, tag + '겹친 연장');
    }
    { // [다시 확인]: 아임웹이 답하지 않으면 확인했다고 하지 않아요. 로그인과 목록은 그대로 열려요
      const s = await world(), who = 'm20261227sync0000' + +pg; s.im.members[who] = { ...s.im.members[M2], memberCode: who }; // 1분에 6번 제한은 서버 하나가 함께 세니 따로 만든 회원으로
      const t = await s.login(who), im = s.im.handler; let down = true; s.im.orders.E1 = order('E1', who, [82]); s.im.handler = (u, i) => (down && u.pathname === '/orders' ? new Response('{}', { status: 429 }) : im(u, i));
      const r = await s.call('POST', '/student/sync', {}, t); assert.deepEqual([r.status, r.data.error, (await s.call('GET', '/student/courses', null, t)).status], [503, '지금 결제를 확인하지 못했어요. 잠시 뒤 다시 눌러 주세요', 200], tag + '확인 못 함'); assert.ok(await s.login(who));
      down = false; assert.equal((await s.call('POST', '/student/sync', {}, t)).status, 200); assert.equal(live(s.db, who, C2)[0].order_no, 'E1');
    }
    for (const days of [0, 30]) { // 같은 사람의 둘째 비회원 결제: 회원 재구매처럼 이어져요
      const s = await world(days), n = () => s.live() && s.live().ends_at && left(s.live()), two = days ? days * 2 : null, one = days || null; await s.buy('N1', ''); await s.buy('N2', '');
      for (const no of ['N1', 'N2']) assert.equal((await s.link(no, { member_code: M2 })).status, 200, tag + '비회원 결제 잇기 ' + no); await s.sync(); assert.deepEqual([n(), await s.unset(), s.rows().map((e) => e.status)], [two, [], ['active', 'extended']]);
      await s.refund('N1'); assert.deepEqual([s.live().order_no, n()], ['N2', one], tag + '첫 결제 환불'); await s.refund('N2'); assert.equal(s.live(), undefined);
    }
    { // 비회원 결제에 고른 기수가 지금 듣는 기수와 다르면 예전처럼 거절
      const s = await world(); await s.course({ opts: { cohorts: ['1기', '2기'] } }); await s.add({ cohort: '1기', order_no: 'X' }); await s.buy('N1', ''); assert.equal((await s.link('N1', { member_code: M2, cohort: '2기' })).status, 409, tag + '다른 기수'); assert.equal((await s.link('N1', { member_code: M2, cohort: '1기' })).data.status, 'extended');
    }
    { // 취소한 사이 바뀐 기수: 늘어난 날짜는 되돌리면 따라오고(따로 늘려 준 사람은 그대로), 지운 기수로는 되돌아가지 않아요
      const s = await world(), P = (end) => ({ opts: { cohorts: ['1기', '3기'], periods: end ? [{ cohort: '1기', start: day(-9), end }] : [] } }), end = (d) => Date.parse(d + 'T00:00:00+09:00') + DAY; await s.course(P(day(9)));
      const id = (await s.add({ cohort: '1기' })).data.id; await s.set(id, STOP); await s.course(P(day(40))); assert.equal(s.rows()[0].status, 'canceled'); await s.set(id, { restore: true }); assert.equal(Date.parse(s.live().ends_at), end(day(40)), tag + '되돌리면 늘어난 기간');
      await s.course(P(day(50))); assert.equal(Date.parse(s.live().ends_at), end(day(50))); await s.set(id, { days: 70 }); await s.set(id, STOP); await s.course(P(day(60))); await s.set(id, { restore: true }); assert.equal(left(s.live()), 70, tag + '따로 늘려 준 기간');
      await s.set(id, { cohort: '3기' }); await s.set(id, STOP); assert.equal((await s.course({ opts: { cohorts: ['1기'] } })).status, 200); const r = await s.set(id, { restore: true }); assert.equal(r.status, 409); assert.match(r.data.error, /^삭제된 기수\(3기\)/, tag + '지운 기수'); assert.equal(s.rows()[0].status, 'canceled');
    }
    { // 읽은 뒤 바뀐 수강 기간·기수는 덮어쓰지 않아요(was 를 안 보내면 예전처럼)
      const s = await world(30); await s.buy('E1'); const e = (await s.adm('GET', '/admin/members/' + M2)).data.courses[0], was = { ends_at: e.endsAt, cohort: e.cohort }; await s.buy('E2');
      const r = await s.set(e.id, { days: 10, was }); assert.deepEqual([r.status, r.data.error, left(s.live())], [409, '다른 분이 먼저 바꿨습니다. 새로 고친 뒤 다시 해주세요', 60], tag + '그사이 재구매');
      assert.equal((await s.set(e.id, { days: 10, was: { ends_at: s.live().ends_at, cohort: null } })).status, 200); assert.equal((await s.set(e.id, { days: 12 })).status, 200); assert.equal(left(s.live()), 12);
      const w2 = { ends_at: s.live().ends_at, cohort: null }, st = (await Promise.all([13, 14, 15, 16, 17, 18].map((days) => s.set(e.id, { days, was: w2 })))).map((x) => x.status).sort(); assert.deepEqual(st, [200, 409, 409, 409, 409, 409], tag + '같은 화면에서 동시에 여섯 번');
    }
    { // 중지한 뒤 보류에서 다시 열기: 남은 연장 결제는 새 기간에 더하고, 하나를 환불하면 그 몫만 빠져요
      const s = await world(30); await s.buy('E1'); await s.buy('E2'); await s.set(s.live().id, STOP); await s.buy('E3'); assert.equal((await s.link('E3')).status, 200); assert.deepEqual([left(s.live()), await s.unset()], [60, []], tag + '남은 연장 결제도 새 기간에');
      await s.refund('E2'); assert.deepEqual([s.live() && s.live().order_no, s.live() && left(s.live())], ['E3', 30], tag + '연장 결제 환불'); await s.refund('E3'); assert.equal(s.live(), undefined, tag + '새 결제 환불');
    }
    { // 연장 결제를 따로 연 뒤 환불하고 처음 결제를 되돌리면 한 건 몫만
      const s = await world(30); await s.buy('E1'); const id = s.live().id; await s.buy('E2'); await s.set(id, STOP); await s.link('E2'); await s.refund('E2'); assert.equal((await s.set(id, { restore: true })).status, 200); assert.equal(left(s.live()), 30, tag + '두 번 세지 않음');
    }
    { // 중지한 사람의 남은 결제는 셋 중 둘을 환불해도, 회원에 이어 둔 비회원 결제여도 보류에 보이고 등록할 수 있어요
      const s = await world(30); for (const no of ['E1', 'E2', 'E3']) await s.buy(no); await s.set(s.live().id, STOP); await s.refund('E3'); await s.refund('E1'); assert.deepEqual(await s.unset(), [['E2', 'stopped']], tag + '남은 결제가 보류에');
      const g = await world(30); for (const no of ['N1', 'N2']) { await g.buy(no, ''); await g.link(no, { member_code: M2 }); } await g.set(g.live().id, STOP); await g.refund('N1'); assert.deepEqual(await g.unset(), [['N2', 'stopped']], tag + '남은 비회원 결제가 보류에');
      const r = await g.link('N2'); assert.deepEqual([r.status, g.live().order_no, left(g.live()), await g.unset()], [200, 'N2', 30, []]); await g.refund('N2'); assert.equal(g.live(), undefined, tag + '비회원 결제 환불');
    }
    { // 옵션별 기수: 1기를 두 번 산 사람을 기수에서 빼고 2기를 사면(자동), 1기 둘째 결제를 환불해도 2기는 그대로
      const s = await world(30, { env: { IMWEB_COHORT_FIELD: 'productInfo.opt' } }), buy = async (no, opt) => { const o = order(no, M2, [82]); o.sections[0].sectionItems[0].productInfo.opt = opt; s.im.orders[no] = o; await s.sync(); }; await s.course({ opts: { cohorts: ['1기', '2기'], cohortRules: [{ key: 'A', cohort: '1기' }, { key: 'B', cohort: '2기' }] } });
      await buy('K1', 'A'); await buy('K2', 'A'); await s.set(s.live().id, { status: 'canceled', reason: '기수에서 제외' }); await buy('K3', 'B'); assert.deepEqual([s.live().order_no, left(s.live())], ['K3', 30]); await s.refund('K2'); const e = s.live() || {}; assert.deepEqual([e.order_no, e.cohort, left(e)], ['K3', '2기', 30], tag + '1기 환불이 2기를 막지 않음');
    }
    for (const how of ['move', 'date']) for (const gone of ['E1', 'E2']) { // 두 번 산 사람을 날짜 있는 기수로 옮기거나 그 기수에 날짜를 정한 뒤 한 건을 환불해도 그 기수 끝까지 봐요. 둘 다 환불하면 닫힘
      const s = await world(30), P = (k) => ({ cohort: '1기', opts: { cohorts: ['1기', '2기'], periods: k ? [{ cohort: k, start: day(-5), end: day(20) }] : [] } }); await s.course(P(how === 'move' && '2기')); await s.buy('E1'); await s.buy('E2');
      if (how === 'move') await s.set(s.live().id, { cohort: '2기' }); else await s.course(P('1기')); const { ends_at: end, cohort: k } = s.live(); assert.ok(left(s.live()) < 25);
      await s.refund(gone); const e = s.live() || {}; assert.deepEqual([e.ends_at, e.cohort], [end, k], tag + how + ' ' + gone + ' 환불'); await s.refund(gone === 'E1' ? 'E2' : 'E1'); assert.equal(s.live(), undefined, tag + '둘 다 환불 ' + how);
    }
    { // 끝난 기수: 듣는 동안 겹쳐 산 결제는 조용히, 끝난 뒤에 산 결제는 예전에 들은 사람이어도 보류로 알려요
      const s = await world(0), P = (a, b) => ({ cohort: '1기', opts: { cohorts: ['1기'], periods: [{ cohort: '1기', start: day(a), end: day(b) }] } }); await s.course(P(-40, 5)); await s.buy('E1'); await s.buy('E2'); for (const no of ['E1', 'E2']) s.im.orders[no].wtime = iso(Date.now() - 20 * DAY);
      await s.course(P(-40, -3)); await s.sync(); assert.deepEqual([s.live(), await s.unset()], [undefined, []], tag + '겹쳐 산 결제'); await s.buy('E3'); assert.deepEqual(await s.unset(), [['E3', 'ended']], tag + '끝난 뒤 다시 산 결제');
    }
    { // 기간을 정해 준 그룹 수강 중에 결제하고 그룹에서 빠지면 그 결제로 이어 봐요. 환불하면 닫힘. 관리자가 중지한 결제는 그룹에서 빠져도 열리지 않아요
      const start = async () => { const s = await world(30); s.db.courses.find((c) => c.id === C2).groups = ['g1']; return { ...s, grp: async (g) => { await new Promise((r) => setTimeout(r, 5)); s.im.members[M2].group = g; await s.login(M2); await new Promise((r) => setTimeout(r, 5)); } }; }; // 5ms: 그룹 수강과 결제의 앞뒤를 시각으로 가려요
      const s = await start(); await s.grp(['g1']); await s.set(s.live().id, { days: 20 }); await s.buy('E1'); assert.equal(left(s.live()), 50); await s.grp([]); const e = s.live() || {}; assert.deepEqual([e.order_no, left(e)], ['E1', 30], tag + '그룹에서 빠진 뒤 결제로 봄'); await s.refund('E1'); assert.equal(s.live(), undefined);
      const t = await start(); await t.buy('E1'); await t.buy('E2'); await t.set(t.live().id, STOP); await t.grp(['g1']); assert.equal(t.live().source, 'group'); await t.grp([]); assert.equal(t.live(), undefined, tag + '중지한 결제는 그대로'); await t.sync(); assert.deepEqual(await t.unset(), [['E2', 'stopped']]);
    }
    for (const days of [0, 30]) { // [기간 비우기]: 그 기수의 끝 날을 따르던 사람은 날짜 없는 기수처럼 풀리고, 따로 정해 준 사람은 그대로. 날짜를 다시 넣으면 다시 따라가요
      const s = await world(days), P = (end) => ({ opts: { cohorts: ['1기'], periods: end ? [{ cohort: '1기', start: day(-9), end }] : [] } }), other = () => s.db.enrollments.find((e) => e.member_code === M3 && e.course_id === C2); s.im.members[M3] = { ...s.im.members[M2], memberCode: M3 };
      await s.course(P(day(9))); await s.add({ cohort: '1기' }); await s.add({ member_code: M3, cohort: '1기' }); await s.set(other().id, { days: 70 });
      await s.course(P(day(-2))); assert.equal(s.rows().some((e) => Date.parse(e.ends_at) > Date.now()), false); await s.course(P()); const e = s.live() || {}; assert.deepEqual([e.ends_at && left(e), left(other())], [days || null, 70], tag + '기간 비우기 ' + days);
      await s.course(P(day(12))); assert.equal(Date.parse(s.live().ends_at), Date.parse(day(12) + 'T00:00:00+09:00') + DAY, tag + '날짜를 다시 넣음');
    }
  }
  { // 설정을 동시에 저장해도 서로 지우지 않아요
    const s = mk({ pg }); await Promise.all([{ categories: ['가'] }, { productText: '나' }, { rules: { lockTasks: true } }].map((b) => s.adm('PATCH', '/admin/config', b)));
    const c = (await s.adm('GET', '/admin/config')).data; assert.deepEqual([c.categories, c.productText, c.rules.lockTasks], [['가'], '나', true], tag + '동시 저장');
  }
  { // 주소를 꾸며 가며(x-forwarded-for) 틀려도 암호 횟수 제한이 걸려요. 전에 맞게 들어온 주소는 그동안에도 들어와요
    const s = mk({ pg }), real = Date.now; Date.now = () => real() + (pg ? 4 : 2) * 3600e3;
    try {
      const go = (ip, k, h) => s.call('GET', '/admin/dashboard', null, k, { headers: { 'x-forwarded-for': ip, ...h } });
      assert.equal((await go('8.8.8.8', 'dev-admin')).status, 200); let last; for (let i = 0; i < 302; i++) last = await go('10.1.' + (i >> 7) + '.' + (i & 127), 'wrong');
      assert.equal(last.status, 429, tag + '주소를 바꿔 가며 틀려도 막힘'); assert.equal((await go('8.8.8.8', 'dev-admin')).status, 200);
    } finally { Date.now = real; }
  }
}
{ // 도메인을 못 넣으면 방금 만든 빈 영상을 지워요
  const { fakeVimeo } = await import('./fake-vimeo.mjs'), vf = fakeVimeo('http://x'), gone = [];
  const s = mk({ env: { ALLOW_ORIGINS: 'https://example.org', VIMEO_TOKEN: 'dev-vimeo', VIMEO_FETCH: async (r, i) => { const q = new Request(r, i); if (q.url.includes('/privacy/domains/')) return new Response('{}', { status: 500 }); if (q.method === 'DELETE') gone.push(q.url); return vf(q); } } });
  assert.equal((await s.adm('POST', '/admin/videos', { name: '영상', size: 5 })).status, 502); assert.equal(gone.length, 1);
}

// ── 실제형 DB 만: 1,000줄 넘는 표를 끝까지 읽어요 (B4-12) ──
{
  const s = mk({ pg: true });
  for (let i = 0; i < 2300; i++) s.db.members.push({ code: 'm2026bulk' + String(i).padStart(6, '0'), name: '회원' + i, email: null, phone: null, groups: null, created_at: new Date().toISOString() });
  assert.equal((await s.store.list('members')).length, 2301);
  assert.equal((await s.store.list('members', {}, { order: 'code.desc', limit: 5 })).length, 5);
  assert.equal((await s.adm('GET', '/admin/members?q=' + encodeURIComponent('회원2299'))).data.length, 1);
  // 같은 키로 동시에 넣어도 오류 없이 한 줄
  await Promise.all([1, 2, 3].map((n) => s.store.upsert('settings', { key: 'k', value: { n }, updated_at: new Date().toISOString() }, ['key'])));
  assert.equal(s.db.settings.filter((x) => x.key === 'k').length, 1);
  assert.deepEqual(s.pg.errors, []);
}
console.log('✓ 12/26 결함 수정 점검 통과');
