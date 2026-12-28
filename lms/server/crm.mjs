// 고객 관리(CRM) 화면의 서버. 보기만 하고 메시지는 보내지 않아요. 운영자 암호로만 들어와요(강사·조교는 app.mjs 의 허용 목록에 없어 403).
// 회원과 주문은 우리 DB 에 옮겨 두지 않고 볼 때마다 아임웹에서 읽어요 → 탈퇴·동의 철회가 바로 반영되고, 새로 보관하는 개인정보는 운영자가 적은 메모뿐이에요.
import * as imweb from './imweb.mjs';
import { clean } from '../crm/rules.mjs';
import { bad, config, enrollRows, gone, cohortsOf, log, now, staffOf, txt, uid } from './app.mjs';

const kept = new WeakMap(); // 저장소마다 60초 동안만 기억해요(화면을 옮길 때마다 아임웹에 다시 묻지 않게)
const digits = (v) => String(v || '').replace(/\D/g, '').replace(/^82(?=1)/, '0');
const latest = (list) => list.filter(Boolean).reduce((a, b) => (!a || Date.parse(b) > Date.parse(a) ? b : a), null);

// 수강 줄의 상태: 수강 중 · 개강 전 · 승인 대기 · 끝남 · 중지
const stateOf = (e) => (e.live ? 'active' : e.waiting ? 'wait' : e.status === 'pending' ? 'pending' : e.status === 'canceled' ? 'stopped' : 'ended');
const RANK = ['active', 'wait', 'pending', 'ended', 'stopped'];

async function read(env, store) {
  if (!(await imweb.ready(env, store))) bad(400, '아임웹 연결이 먼저 필요합니다');
  const people = await imweb.allMembers(env, store, true).catch((e) => { console.error('고객 목록 읽기 실패', e); bad(502, '아임웹에서 회원을 읽지 못했습니다. 잠시 뒤 다시 시도해 주세요'); });
  const [got, enrolls, courses, seen, cfg, groups] = await Promise.all([imweb.allOrders(env, store), enrollRows(store), store.list('courses'), store.list('members'), config(store), imweb.groups(env, store).catch(() => null)]);
  const gname = (k) => ((groups || []).find((g) => g.code === k) || {}).name || k, live = courses.filter((c) => !gone(c));
  const blank = { sms: null, mail: null, joinedAt: null, loginAt: null, seenAt: null, point: null, groups: [], role: '', guest: false };
  const rows = new Map(people.map((p) => [p.code, { ...blank, key: p.code, code: p.code, name: p.name, email: p.email, phone: p.phone, sms: p.sms, mail: p.mail, joinedAt: p.joinedAt, loginAt: p.lastLogin, point: p.point, groups: [...new Set(p.groups.map(gname))], role: (staffOf(cfg, p.code) || {}).role || '', orders: [], canceled: 0, waiting: 0, courses: [] }]));
  const products = {}; let left = 0; // left = 탈퇴한 회원의 주문 수(누구인지는 보이지 않아요)
  for (const o of got.list) {
    let row = rows.get(o.memberCode);
    if (!row && o.memberCode) { left++; continue; }
    if (!row) { // 비회원: 이름과 전화번호가 모두 같을 때만 같은 분으로 봐요(가족이 번호를 같이 쓸 수 있어요)
      const key = 'g:' + digits(o.phone) + ':' + o.name.trim() + (o.phone ? '' : ':' + o.orderNo);
      row = rows.get(key) || { ...blank, key, code: '', name: o.name, email: o.email, phone: o.phone, guest: true, orders: [], canceled: 0, waiting: 0, courses: [] };
      rows.set(key, row);
    }
    if (o.paid && o.productNos.length) { row.orders.push({ no: o.orderNo, at: o.paidAt || o.at, amount: o.amount, free: o.free, items: [...new Set(o.productNos)] }); for (const no of o.productNos) products[no] = o.names[no] || products[no] || '상품 ' + no; } else if (o.canceled || (!o.productNos.length && o.canceledNos.length)) row.canceled++; else row.waiting++; // 입금 전이거나 결제를 확인하지 못한 주문
  }
  // 한 강좌에 줄이 여럿이면(다시 등록·기간 이음) 지금 상태에 가까운 줄 하나만 보여요
  for (const e of enrolls.filter((x) => x.status !== 'extended')) {
    const row = rows.get(e.member_code), c = row && live.find((x) => x.id === e.course_id); if (!c) continue;
    const x = { id: c.id, st: stateOf(e), cohort: e.cohort || '', percent: e.percent, startsAt: e.starts_at, endsAt: e.ends_at, tasksLeft: e.tasksLeft, done: e.done, doneAt: e.doneAt, lastSeen: e.lastSeen };
    const i = row.courses.findIndex((y) => y.id === c.id); if (i < 0) row.courses.push(x); else if (RANK.indexOf(x.st) < RANK.indexOf(row.courses[i].st)) row.courses[i] = x;
  }
  const visit = Object.fromEntries(seen.map((x) => [x.code, x.seen_at]));
  const list = [...rows.values()].filter((r) => !r.guest || r.orders.length || r.canceled || r.waiting).map((r) => {
    r.orders.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
    const paid = r.orders.filter((o) => !o.free);
    return { ...r, seenAt: latest([visit[r.code], ...r.courses.map((c) => c.lastSeen)]), lastOrderAt: (r.orders[0] || {}).at || null, spent: paid.reduce((s, o) => s + o.amount, 0), paidCount: paid.length };
  }).sort((a, b) => Date.parse(b.joinedAt || b.lastOrderAt || 0) - Date.parse(a.joinedAt || a.lastOrderAt || 0));
  // 탈퇴한 분의 메모는 지워요. 목록에서 빠진 것만으로는 지우지 않고 그 회원이 정말 없는지 한 번 더 물어요
  if (people.length) for (const x of await store.list('crm_notes')) if (x.memo && !rows.has(x.code) && (await imweb.getMember(env, store, x.code, true).catch(() => undefined)) === null) await store.update('crm_notes', { code: x.code }, { memo: '', updated_at: now() });
  return { at: now(), list, left, products, courses: live.map((c) => ({ id: c.id, title: c.title, cohorts: cohortsOf(c) })), warn: got.error ? '주문을 일부만 읽었습니다. 구매 금액과 횟수가 실제보다 적게 보일 수 있습니다' : '', uids: new Map(people.map((p) => [p.code, p.uid])) };
}
// 같은 순간에 온 요청은 한 번만 읽어요. 실패한 것은 기억하지 않아요
function load(env, store, fresh) {
  const k = kept.get(store); if (k && (!k.done || (!fresh && Date.now() - k.done < 60000))) return k.p;
  const x = { p: read(env, store) }; kept.set(store, x);
  x.p.then(() => { x.done = Date.now(); }, () => { if (kept.get(store) === x) kept.delete(store); });
  return x.p;
}
const saved = async (store) => ((await store.get('settings', { key: 'crm_groups' })) || {}).value || { list: [] };
const save = (store, list) => store.upsert('settings', { key: 'crm_groups', value: { list }, updated_at: now() }, ['key']);
// 숫자만 돌려줘요(정기 작업의 비밀번호로 부르는 점검용 — 누가 있는지는 나가지 않아요)
export async function check(env, store) {
  const d = await load(env, store, true), n = (f) => d.list.filter(f).length;
  return { members: n((r) => !r.guest), guests: n((r) => r.guest), sms: { yes: n((r) => r.sms === true), no: n((r) => r.sms === false), unknown: n((r) => !r.guest && r.sms === null) }, joined: n((r) => r.joinedAt), login: n((r) => r.loginAt), free: n((r) => r.orders.some((o) => o.free)), paid: n((r) => r.paidCount), spent: d.list.reduce((s, r) => s + r.spent, 0), withCourse: n((r) => r.courses.length), left: d.left, warn: d.warn };
}

export async function admin(store, env, path, m, body, sp) {
  if (path === '/admin/crm' && m === 'GET') {
    const { uids, ...d } = await load(env, store, sp.get('fresh') === '1'), notes = Object.fromEntries((await store.list('crm_notes')).map((x) => [x.code, x.memo]));
    await log(store, 'crm', { what: 'list', count: d.list.length });
    return { ...d, list: d.list.map((r) => ({ ...r, memo: notes[r.code] || '' })), groups: (await saved(store)).list };
  }
  // 장바구니·찜은 한 분을 열 때만 아임웹에 물어요. 읽지 못하면 null
  let k = path.match(/^\/admin\/crm\/members\/(m[0-9a-zA-Z]{8,40})$/);
  if (k && m === 'GET') {
    const id = (await load(env, store)).uids.get(k[1]); if (!id) bad(404, '회원을 찾지 못했습니다');
    await log(store, 'crm', { what: 'member', code: k[1] });
    const [cart, wish] = await Promise.all(['carts', 'wish-list'].map((x) => imweb.basket(env, store, id, x).catch(() => null)));
    return { cart, wish };
  }
  if (k && m === 'PATCH') {
    if (!(await load(env, store)).uids.has(k[1])) bad(404, '회원을 찾지 못했습니다');
    if (typeof body.memo !== 'string') bad(400, '메모를 적어 주세요');
    if (body.memo.length > 2000) bad(400, '메모는 2,000자까지 적을 수 있습니다');
    return { memo: (await store.upsert('crm_notes', { code: k[1], memo: body.memo.trim(), updated_at: now() }, ['code'])).memo };
  }
  // 묶음 저장. shortcut: 목록을 통째로 읽고 써요 — 두 사람이 같은 순간에 저장하면 한쪽이 덮여요. 운영자가 여럿이 되면 표로 나눠요
  if (path === '/admin/crm/groups' && m === 'POST') {
    const name = txt(body.name, 40, '묶음 이름을 적어 주세요'), raw = Array.isArray(body.rules) ? body.rules : [], rules = raw.map(clean), { list } = await saved(store);
    if (!raw.length || raw.length > 10 || rules.some((r) => !r)) bad(400, '조건을 끝까지 골라 주세요(10개까지)');
    const old = body.id && list.find((g) => g.id === body.id); if (body.id && !old) bad(404, '묶음을 찾지 못했습니다');
    if (list.some((g) => g.name === name && g !== old)) bad(409, '같은 이름의 묶음이 있습니다');
    if (!old && list.length >= 50) bad(400, '묶음은 50개까지 만들 수 있습니다');
    const g = { id: old ? old.id : uid(), name, any: body.any === true, rules };
    await save(store, old ? list.map((x) => (x === old ? g : x)) : [...list, g]);
    return g;
  }
  k = path.match(/^\/admin\/crm\/groups\/([\w-]{36})\/delete$/);
  if (k && m === 'POST') { const { list } = await saved(store); if (!list.some((g) => g.id === k[1])) bad(404, '묶음을 찾지 못했습니다'); await save(store, list.filter((g) => g.id !== k[1])); return { ok: true }; }
  // 엑셀로 내려받은 기록(파일은 화면이 만들어요)
  if (path === '/admin/crm/export' && m === 'POST') { await log(store, 'crm', { what: 'export', count: Math.max(0, Math.round(+body.count)) || 0, name: txt(body.name, 40) }); return { ok: true }; }
  bad(404, '없는 주소입니다');
}
