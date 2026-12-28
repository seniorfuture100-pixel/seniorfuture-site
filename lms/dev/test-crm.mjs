// 고객 관리(CRM) 서버와 묶기 조건 시험. 메모리 DB 와 실제형 DB 두 곳에서 돌려요. 실행: node lms/dev/test-crm.mjs
import assert from 'node:assert/strict';
import { MEMBER } from './seed.mjs';
import { crmWorld, C1, C2, FREE, PAID, NONE, GONE, ago } from './seed-crm.mjs';
import { clean, hit, pick, PRESETS } from '../crm/rules.mjs';

const P = '/admin/crm', names = (l) => l.map((r) => r.name).sort();
for (const pg of [false, true]) {
  const T = (s) => (pg ? '[실제형 DB] ' : '[메모리] ') + s;
  const s = crmWorld({ pg }), get = async () => (await s.adm('GET', P + '?fresh=1')).data, row = (d, name) => d.list.find((r) => r.name === name);

  { // 한 사람에 동의·구매·수강·진도가 모임
    const d = await get(), a = row(d, '김시험'), b = row(d, '박유료'), c = row(d, '최가입'), f = row(d, '이무료');
    assert.deepEqual(names(d.list), ['김시험', '박유료', '이무료', '정가족', '정비회원', '최가입'], T('회원 4 + 비회원 2'));
    assert.deepEqual([a.sms, a.mail, a.point, a.groups, a.spent, a.paidCount], [true, false, 3000, ['수강생'], 33000, 1]);
    assert.deepEqual([c.sms, c.mail, c.point, c.loginAt], [null, null, null, null], T('값이 오지 않은 동의는 모름'));
    assert.deepEqual([b.spent, b.paidCount, b.canceled, b.orders.map((o) => [o.no, o.amount, o.free])], [223000, 2, 1, [['P1', 200000, false], ['P2', 0, true], ['P3', 23000, false]]], T('돌려준 돈은 빼고, 전액 환불은 구매에서 뺌'));
    assert.deepEqual(b.courses.map((x) => [x.id, x.st, x.cohort]).sort(), [[C1, 'wait', ''], [C2, 'active', '12기']], T('같은 강좌의 중지된 줄 대신 지금 줄'));
    assert.deepEqual([a.courses[0].percent, a.courses[0].tasksLeft, a.courses[0].done], [33, 1, false]); assert.ok(Date.parse(a.seenAt) > Date.parse(ago(30)));
    assert.deepEqual([f.spent, f.paidCount, f.orders.length, d.products[116], d.left], [0, 0, 1, '무료 라이브', 1]);
    assert.equal(JSON.stringify(d).includes(GONE), false, T('탈퇴한 회원은 어디에도 없음')); assert.equal(JSON.stringify(d).includes('@uid'), false); assert.equal(d.warn, '');
    assert.deepEqual(names(pick(d.list, PRESETS.find((p) => p.id === 'p-quiet'))), ['김시험']);
    const g = row(d, '정비회원'); assert.deepEqual([g.guest, g.code, g.orders.length, row(d, '정가족').orders.length], [true, '', 2, 1], T('번호가 같아도 이름이 다르면 다른 분'));
  }

  { // 입금 전 주문 · 낸 과제
    const d = await get(), c = row(d, '최가입'); assert.deepEqual([c.waiting, c.orders.length, c.canceled], [1, 0, 0], T('입금 전 주문'));
    const left = async () => row(await get(), '김시험').courses[0].tasksLeft, A = 'bbbbbbbb-bbbb-4bbb-8bbb-000000000001';
    s.db.submissions = s.db.submissions || []; const x = { assignment_id: A, member_code: MEMBER, body: 'x', status: 'submitted', created_at: ago(1), updated_at: ago(1) }; s.db.submissions.push(x); assert.equal(await left(), 0, T('내고 채점을 기다리면 남은 과제가 아님')); x.status = 'returned'; assert.equal(await left(), 1); s.db.submissions.length = 0;
    const opts = s.db.courses[0].opts; s.db.courses[0].opts = { need_tasks: false }; assert.equal(await left(), 1, T('필수가 아닌 과제도 셈')); s.db.courses[0].opts = opts;
  }

  { // 탈퇴·동의 철회는 다시 읽으면 바로 반영
    s.im.members[FREE].emailAgree = 'N'; const keep = s.im.members[NONE]; delete s.im.members[NONE];
    assert.equal(row((await s.adm('GET', P)).data, '이무료').mail, true, T('60초 동안은 기억')); const d = await get(); assert.equal(row(d, '이무료').mail, false); assert.equal(row(d, '최가입'), undefined);
    s.im.members[NONE] = keep; await get(); await s.adm('PATCH', P + '/members/' + NONE, { memo: '상담함' }); const memo = () => s.db.crm_notes.find((x) => x.code === NONE).memo; await get(); assert.equal(memo(), '상담함'); const all = s.im.members; s.im.members = {}; await get(); assert.equal(memo(), '상담함', T('회원 목록이 비어 오면 메모를 지우지 않음')); s.im.members = all; delete s.im.members[NONE]; await get(); assert.equal(memo(), '', T('탈퇴한 분의 메모는 지움')); s.im.members[NONE] = keep; s.im.members[FREE].emailAgree = 'Y'; await get();
  }

  { // 아임웹이 답하지 않으면 반쪽 목록을 보이지 않아요
    s.im.apiFail = 500; assert.equal((await s.adm('GET', P + '?fresh=1')).status, 502); s.im.apiFail = 0; assert.equal((await get()).list.length, 6, T('실패는 기억하지 않음'));
  }

  { // 메모·장바구니
    const M = P + '/members/' + PAID, q = async () => row((await s.adm('GET', P)).data, '박유료').memo;
    assert.equal((await s.adm('PATCH', M, { memo: ' 전화 상담함 ' })).data.memo, '전화 상담함'); assert.equal(await q(), '전화 상담함'); await s.adm('PATCH', M, { memo: '' }); assert.equal(await q(), '');
    assert.equal((await s.adm('PATCH', M, { memo: 'x'.repeat(2001) })).status, 400); assert.equal((await s.adm('PATCH', M, {})).status, 400); assert.equal((await s.adm('PATCH', P + '/members/' + GONE, { memo: 'x' })).status, 404);
    assert.deepEqual((await s.adm('GET', M)).data, { cart: null, wish: null }, T('장바구니를 못 읽어도 화면은 열림'));
    s.im.baskets = { carts: [{ prodNo: 82, prodName: '12기', itemPrice: 1000, addTime: ago(1) }], 'wish-list': [] };
    const b = (await s.adm('GET', M)).data; assert.deepEqual([b.cart[0].name, b.cart[0].price, b.wish], ['12기', 1000, []]);
  }

  { // 묶음 저장
    const G = P + '/groups', rules = [{ f: 'sms', v: 'Y' }];
    assert.equal((await s.adm('POST', G, { name: '', rules })).status, 400); assert.equal((await s.adm('POST', G, { name: 'x', rules: [] })).status, 400); assert.equal((await s.adm('POST', G, { name: 'x', rules: [...rules, { f: 'sms' }] })).status, 400, T('덜 고른 조건')); assert.equal((await s.adm('POST', G, { name: 'x', rules: Array(11).fill(rules[0]) })).status, 400);
    const g = (await s.adm('POST', G, { name: '문자 되는 분', any: true, rules: [{ f: 'sms', v: 'Y', evil: 1 }] })).data; assert.deepEqual([g.any, g.rules], [true, rules]);
    assert.equal((await s.adm('POST', G, { name: '문자 되는 분', rules })).status, 409); assert.equal((await s.adm('POST', G, { id: g.id, name: '새 이름', rules })).data.name, '새 이름');
    assert.deepEqual((await s.adm('GET', P)).data.groups, [{ id: g.id, name: '새 이름', any: false, rules }]);
    assert.equal((await s.adm('POST', G + '/' + g.id + '/delete')).status, 200); assert.equal((await s.adm('POST', G + '/' + g.id + '/delete')).status, 404); assert.deepEqual((await s.adm('GET', P)).data.groups, []);
  }

  { // 들어올 수 있는 사람 · 남는 기록 · 점검
    await s.adm('PATCH', '/admin/config', { rules: { teacherAdmin: true }, staff: [{ code: MEMBER, role: 'instructor', courses: [C1] }] }); const t = await s.login(MEMBER);
    for (const [m, p] of [['GET', P], ['GET', P + '/members/' + PAID], ['PATCH', P + '/members/' + PAID], ['POST', P + '/groups'], ['POST', P + '/export']]) { assert.equal((await s.call(m, p, m === 'GET' ? null : {}, t)).status, 403, T('강사 ' + p)); assert.equal((await s.call(m, p, m === 'GET' ? null : {})).status, 401, T('로그인 없음 ' + p)); }
    await s.adm('POST', P + '/export', { count: 3, name: '문자 되는 분' }); const logs = s.db.admin_log.filter((x) => x.action === 'crm').map((x) => x.detail);
    assert.ok(logs.some((x) => x.what === 'export' && x.count === 3) && logs.some((x) => x.what === 'member' && x.code === PAID)); assert.equal(/박유료|010-/.test(JSON.stringify(logs)), false, T('기록에 이름·번호 없음'));
    assert.equal((await s.call('POST', '/cron/crm-check')).status, 401); const c = (await s.call('POST', '/cron/crm-check', null, s.env.CRON_SECRET)).data;
    assert.deepEqual([c.members, c.guests, c.sms, c.free, c.paid, c.withCourse, c.left], [4, 2, { yes: 2, no: 1, unknown: 1 }, 4, 2, 2, 1]); assert.equal(/박유료|@|010/.test(JSON.stringify(c)), false, T('점검에는 숫자만'));
    if (pg) assert.deepEqual(s.pg.errors, []);
  }

  { // 조건으로 묶기
    const { list } = await get(), by = (rules, any) => names(pick(list, { rules, any })), preset = (id) => names(pick(list, PRESETS.find((p) => p.id === id)));
    assert.deepEqual(preset('p-free'), ['이무료', '정가족', '정비회원']); assert.deepEqual(preset('p-paid'), ['김시험', '박유료']); assert.deepEqual(preset('p-again'), ['박유료']); assert.deepEqual(preset('p-never'), [], T('입금 전 주문이 있으면 가입만 한 분이 아님')); assert.deepEqual(preset('p-unseen'), ['박유료']); assert.deepEqual(preset('p-task'), ['김시험']); assert.deepEqual(preset('p-done'), []); assert.deepEqual(preset('p-sms'), ['김시험', '박유료']);
    assert.deepEqual(by([]).length, 6); assert.deepEqual(by([{ f: 'sms', v: '?' }, { f: 'kind', v: 'member' }]), ['최가입']); assert.deepEqual(by([{ f: 'phone', v: '01022220001' }]), ['정가족', '정비회원']);
    for (const v of ['nobody1@example.com', '없는사람2']) assert.deepEqual(by(['name', 'phone', 'email'].map((f) => ({ f, v })), true), [], T('숫자가 든 메일·이름을 번호로 보지 않음')); assert.ok(hit({ phone: '+82 10-7777-8888' }, { f: 'phone', v: '010-7777-8888' }));
    for (const v of ['+821077778888', '821077778888', '+82 10 7777 8888', '010–7777–8888']) assert.ok(hit({ phone: '+82 10-7777-8888' }, { f: 'phone', v }), v);
    assert.deepEqual(by([{ f: 'spent', op: 'gte', n: 200000 }, { f: 'name', v: '최' }], true), ['박유료', '최가입'], T('하나라도 맞으면'));
    assert.deepEqual(by([{ f: 'course', id: C1, st: 'active', max: 50 }]), ['김시험']); assert.deepEqual(by([{ f: 'course', id: C2, st: 'any', co: '12기' }]), ['박유료']); assert.deepEqual(by([{ f: 'course', id: C2, st: 'none' }, { f: 'course', id: '', st: 'active' }]), ['김시험']);
    assert.deepEqual(by([{ f: 'product', v: '103', op: 'yes' }]), ['김시험', '박유료']); assert.deepEqual(by([{ f: 'product', v: '82', op: 'no' }, { f: 'product', v: '103', op: 'yes' }]), ['김시험']);
    assert.deepEqual(by([{ f: 'login', op: 'none' }, { f: 'kind', v: 'member' }]), ['최가입']); assert.deepEqual(by([{ f: 'join', op: 'over', n: 30 }]), ['김시험', '박유료']); assert.deepEqual(by([{ f: 'join', op: 'in', n: 30 }]), ['이무료', '최가입']);
  }
}

// 날짜 조건은 한국 날짜로(그날 0시부터 24시 전까지)
const day = { joinedAt: '2026-12-27T15:00:00.000Z' }; assert.equal(hit(day, { f: 'join', op: 'from', d: '2026-12-28' }), true); assert.equal(hit(day, { f: 'join', op: 'to', d: '2026-12-27' }), false); assert.equal(hit(day, { f: 'join', op: 'to', d: '2026-12-28' }), true);
for (const r of [null, {}, { f: 'toString' }, { f: 'constructor', v: 'x' }, { f: 'spent', op: 'gte', n: '' }, { f: 'join', op: 'from', d: '2026-13-01' }, { f: 'product', v: '-1', op: 'yes' }, { f: 'course', id: '', st: 'any', min: 150 }, { f: 'course', id: { x: 1 }, st: 'none', evil: 1 }]) { const c = clean(r); assert.ok(c === null || (c.f === 'course' && !('evil' in c)), JSON.stringify(r)); }
console.log('고객 관리 시험 통과');
