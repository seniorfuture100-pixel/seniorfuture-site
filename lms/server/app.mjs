// 시니어퓨처 자체 강의실 서버 본체.
// 웹 표준(Request/Response/fetch/WebCrypto)만 써서 Node(시험용 dev-server.mjs)와 Supabase Edge(Deno) 양쪽에서 같은 코드가 돌아요.
// handle(request, env, store) — env: 비밀값·설정, store: DB(memory-store 또는 supabase-store)
import * as imweb from './imweb.mjs';
import * as vimeo from './vimeo.mjs';
import * as crm from './crm.mjs';

const enc = new TextEncoder();
const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const now = () => new Date().toISOString();
export const uid = () => crypto.randomUUID();
export const VERSION = 'lms-1228c1'; // /health 에 나와요. 서버 코드를 바꿔 올릴 때 같이 올려요(env.LMS_VERSION 이 있으면 그 값)
const MEMBER_RE = /^m[0-9a-zA-Z]{8,40}$/; // 아임웹 회원 코드
const isId = (v) => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
// 글자 하나씩 끝까지 비교(어디서 틀렸는지 시간으로 새지 않게)
const same = (a, b) => { a = String(a || ''); b = String(b || ''); let d = a.length ^ b.length; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ (b.charCodeAt(i) || 0); return d === 0; };
// 횟수 제한. shortcut: 서버 한 대의 메모리에만 세요(Edge 가 여러 대로 늘면 대마다 따로) — 더 엄격히 하려면 DB 에 세요
const hits = new Map();
function over(key, max, ms, peek) {
  const t = Date.now(), a = (hits.get(key) || []).filter((x) => t - x < ms);
  if (!peek && a.length <= max) a.push(t); // 막힌 요청은 더 세지 않아요(계속 두드려도 막힌 시간이 늘지 않게)
  hits.delete(key); hits.set(key, a); // 방금 쓴 것을 맨 뒤로 → 넘치면 가장 오래 안 쓴 것부터 지워요
  if (hits.size > 5000) hits.delete(hits.keys().next().value);
  return a.length > max;
}
const adminIps = new Set(); // 맞는 암호로 들어온 적이 있는 주소

async function hmac(secret, text) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64u(await crypto.subtle.sign('HMAC', key, enc.encode(text)));
}
// 강의실 세션 토큰 = 회원코드.만료시각.서명 (서버만 만들 수 있어요)
export async function signToken(env, code, hours) {
  const body = code + '.' + (Date.now() + (hours || 12) * 3600e3);
  return body + '.' + await hmac(env.SESSION_SECRET, body);
}
export async function readToken(env, token) {
  const p = String(token || '').split('.');
  if (p.length !== 3 || !(+p[1] > Date.now())) return null;
  return (await hmac(env.SESSION_SECRET, p[0] + '.' + p[1])) === p[2] ? p[0] : null;
}

class Err extends Error { constructor(status, msg, extra) { super(msg); this.status = status; this.extra = extra; } }
export const bad = (s, m, x) => { throw new Err(s, m, x); };

const allowed = (env) => String(env.ALLOW_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
function cors(env, req) {
  const o = req.headers.get('origin') || '', allow = allowed(env);
  return {
    'access-control-allow-origin': allow.includes(o) ? o : (allow[0] || ''),
    'access-control-allow-headers': 'authorization,content-type',
    'access-control-allow-methods': 'GET,POST,PATCH,OPTIONS',
    'access-control-max-age': '600',
    'vary': 'origin'
  };
}
const json = (data, status, headers) => new Response(JSON.stringify(data), { status: status || 200, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers } });

// ── 수강 판단 ──────────────────────────────────────────────
// 자리를 차지한 수강(개강 전 포함) / 지금 볼 수 있는 수강. DB 가 시각을 '+00:00' 꼴로도 줘서 글자가 아니라 시각으로 견줘요
const reserved = (e) => e.status === 'active' && (!e.ends_at || Date.parse(e.ends_at) > Date.now());
const isActive = (e) => reserved(e) && !(Date.parse(e.starts_at) > Date.now());
// 수강 기간: 기수에 날짜가 정해져 있으면 그 날짜(한국 시각, 끝나는 날 밤 12시까지), 아니면 오늘부터 강좌의 수강 일수만큼. 예약 공개 강좌는 공개되는 때부터 세요
const openFrom = (c) => Math.max(Date.now(), Date.parse(c.open_at) || 0);
const periodOf = (c, cohort) => (((c.opts || {}).periods) || []).find((p) => p.cohort === cohort) || null;
function windowFor(c, cohort) {
  const p = periodOf(c, cohort), at = (d) => Date.parse(d + 'T00:00:00+09:00'), from = openFrom(c);
  if (!p) return { starts_at: iso(from), ends_at: c.days > 0 ? iso(from + c.days * 864e5) : null };
  return { starts_at: iso(Math.max(from, at(p.start))), ends_at: iso(at(p.end) + 864e5) };
}
const ended = (w) => !!w.ends_at && Date.parse(w.ends_at) <= Date.now();
// 강좌의 기수 이름 전부(목록 + 새 결제를 받는 기수) / 기수 설정의 지금 모습: 화면이 읽은 것(cohortVer)과 다르면 그사이 다른 사람이 바꾼 거예요
export const cohortsOf = (c) => [...new Set((((c.opts || {}).cohorts) || []).concat(c.cohort || []))];
const cohortVer = (c) => { const o = c.opts || {}; return JSON.stringify([c.cohort || '', o.cohorts || [], (o.periods || []).map((p) => [p.cohort, p.start, p.end]), (o.cohortRules || []).map((r) => [r.key, r.cohort])]); };
const MOVED = '다른 분이 먼저 바꿨습니다. 새로 고친 뒤 다시 해주세요';
// 진도를 세는 레슨: 영상이 없는 레슨은 볼 것이 없어 완료할 수 없으니 빼요(모두 영상이 없으면 그대로 세요)
const counted = (ls) => { const v = ls.filter((l) => l.vimeo_id); return v.length ? v : ls; };
const isOpen = (c) => !!(c && c.published && !(c.opts && c.opts.deleted) && (!c.open_at || Date.parse(c.open_at) <= Date.now())); // 손님에게 열린 강좌: 공개 + 지우지 않음 + (예약 공개 시각이 없거나 지났음)
export const gone = (c) => !c || !!(c.opts && c.opts.deleted); // 지운(보관) 강좌
const iso = (ms) => new Date(ms).toISOString();
const laterOf = (a, b) => (b && Date.parse(b) > Date.parse(a) ? b : a);
// 순서 값이 같으면 만든 순서로(DB 가 주는 줄 순서에 기대지 않아요)
const bySort = (a, b) => a.sort - b.sort || (a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : 0) || (a.id < b.id ? -1 : 1);
async function activeEnroll(store, code, courseId) {
  const list = await store.list('enrollments', { member_code: code, course_id: courseId });
  return list.find(isActive) || null;
}
// 수강 줄 넣기. 한 회원은 한 강좌에 '수강 중·대기' 줄이 하나뿐이라(schema.sql enroll_one_live), 요청이 겹쳐 이미 들어갔으면 null
async function addEnroll(store, row, rows) {
  try { const r = await store.insert('enrollments', { id: uid(), status: 'active', starts_at: now(), ends_at: null, order_no: null, cohort: null, created_at: now(), ...row }); if (rows) rows.push(r); return r; } catch (e) { if (e.dup) return null; throw e; }
}
// 날짜가 지났는데 아직 active 로 남은 줄(5분 점검 전)을 먼저 '만료'로 바꿔요 — 새 줄이 고유 조건에 걸리지 않게
async function expireStale(store, rows) {
  for (const e of rows) if (e.status === 'active' && !reserved(e)) { await store.update('enrollments', { id: e.id }, { status: 'expired' }); e.status = 'expired'; }
}
const newest = (rows) => [...rows].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))[0];
// 주문을 맞출 때 한 번만 읽어 두는 자료: 강좌 전부 + 관련 수강 줄(all: 수강 줄 전부를 읽어 둠)
const orderCtx = async (store, where) => ({ courses: await store.list('courses'), rows: await store.list('enrollments', where || {}), all: !where });
// 상품 번호 → 강좌: 지운 강좌는 빼고, (옛 자료에 겹친 게 있으면) 열려 있는 강좌 먼저
const courseOf = (courses, no) => courses.filter((c) => c.product_no === no && !gone(c)).sort((a, b) => isOpen(b) - isOpen(a) || bySort(a, b))[0];
// 이 강좌를 판 상품 번호 전부(지금 번호 + 바꾸기 전 번호 opts.pastNos) — 번호를 바꾼 뒤에도 예전 주문의 부분 취소를 알아봐요
const prodsOf = (c) => (c ? [c.product_no, ...((c.opts || {}).pastNos || [])] : []);
// 한 주문의 상품(sold) 가운데 이 강좌 몫. 지금 번호가 주문에 있으면, 예전 번호 중 지금 다른 강좌가 쓰는 것은 그 강좌 몫이에요
// shortcut: 번호를 맞바꾸기 전에 두 강좌를 한 주문에 산 것은 구별하지 못해요 — 그런 부분 환불이 생기면 수강 줄에 산 번호를 적도록
const soldAs = (courses, c, sold) => prodsOf(c).filter((n) => sold.includes(n) && (n === c.product_no || !sold.includes(c.product_no) || !courses.some((x) => x.id !== c.id && x.product_no === n && !gone(x))));
// 주문 → 수강 등록 (같은 주문·강좌로 두 번 등록하지 않아요)
export async function enrollByOrder(store, order, ctx) {
  const out = [];
  ctx = ctx || await orderCtx(store, order.memberCode ? { member_code: order.memberCode } : { order_no: order.orderNo });
  // 등록하지 못한 결제: 대시보드 알림과 강좌 편집에 보여요. why = 까닭(없음 기수를 모름 · ended 끝난 기수 · other 다른 기수 수강 중 · guest 비회원 주문 · stopped 관리자가 중지한 회원 · nopay 결제 내역이 비어 있음)
  const hold = (no, course, why, cohort, code) => (ctx.unset = ctx.unset || []).push({ orderNo: order.orderNo, productNo: no, courseId: course.id, memberCode: code || order.memberCode, at: order.paidAt || '', options: (order.options || []).filter((x) => x.no === no).map((x) => ({ key: x.key, label: x.label || '' })), ...(why ? { why, cohort: cohort || null } : {}) });
  const has = (course) => ctx.rows.some((e) => e.order_no === order.orderNo && e.course_id === course.id);
  // 기간만 늘려 둔 결제(extended)는 원래 수강을 관리자가 중지하면 함께 묻히니 보류로 알려요 → 묻혔으면 중지된 그 줄. 환불·그룹 해제로 닫힌 줄은 중지한 줄을 가리지 않게 빼고 봐요
  const buried = (course) => {
    const x = ctx.rows.find((e) => e.order_no === order.orderNo && e.course_id === course.id && e.status === 'extended');
    const top = x && newest(ctx.rows.filter((e) => e.member_code === x.member_code && e.course_id === course.id && e.status !== 'extended' && !['refund', 'group'].includes(e.closed)));
    return top && top.status === 'canceled' && top.closed === 'removed' && !ended(top) ? top : null;
  };
  if (!order.memberCode) { // 비회원 주문: 관리자가 회원을 골라 이어 줄 때까지 보류 목록에 둬요(POST /admin/unset-orders). 주문 번호를 적어 손으로 등록했으면 끝난 일이에요
    const sold = [...new Set(order.productNos)].map((no) => [no, courseOf(ctx.courses, no)]).filter((x) => x[1]), left = sold.filter((x) => !has(x[1]));
    for (const [no, course] of left) hold(no, course, 'guest');
    let lost = false; for (const [no, course] of sold) { const b = buried(course); if (b) { hold(no, course, 'stopped', b.cohort, b.member_code); lost = true; } } // 회원에 이어 둔 비회원 결제
    return [lost ? '비회원 주문 — 관리자가 중지한 회원 — 자동 등록 보류' : sold.length && !left.length ? '비회원 주문 — 이미 등록됨' : '비회원 주문 — 자동 등록 보류(회원 가입 뒤 관리자 화면에서 손으로 등록)'];
  }
  let member = false;
  for (const no of [...new Set(order.productNos)]) {
    const course = courseOf(ctx.courses, no);
    if (!course) { out.push('상품 ' + no + ': 연결된 강좌 없음'); continue; }
    const mine = ctx.rows.filter((e) => e.member_code === order.memberCode && e.course_id === course.id), last = newest(mine.filter((e) => e.status !== 'extended'));
    if (has(course)) {
      const b = buried(course); if (b) hold(no, course, 'stopped', b.cohort);
      out.push('상품 ' + no + (b ? ': 관리자가 중지한 회원 — 자동 등록 보류' : ': 이미 등록됨')); continue;
    }
    if (order.unsure) { hold(no, course, 'nopay'); out.push('상품 ' + no + ': 결제 내역이 비어 있어 결제를 확인하지 못함 — 자동 등록 보류'); continue; }
    // 옵션으로 기수를 고르는 강좌: 주문한 옵션 값과 이어진 기수가 하나로 정해질 때만 등록해요(모르겠으면 넣지 않고 관리자에게 알려요)
    const rules = (course.opts || {}).cohortRules || []; let cohort = course.cohort || null;
    if (rules.length) {
      const hit = [...new Set((order.options || []).filter((x) => x.no === no).map((x) => (rules.find((r) => r.key === x.key) || {}).cohort || ''))];
      if (hit.length !== 1 || !hit[0]) { hold(no, course); out.push('상품 ' + no + ': 옵션과 기수 연결 확인 필요 — 자동 등록 보류'); continue; }
      cohort = hit[0];
    }
    const win = windowFor(course, cohort), fixed = !!periodOf(course, cohort);
    // 그 기수를 듣는 동안 겹쳐 산 결제는 알리지 않아요(아래 '이미 수강 중 — 건너뜀'과 같은 것). 끝난 뒤에 산 결제는 예전에 들은 사람이어도 알려요
    if (fixed && ended(win)) { if (!(Date.parse(order.paidAt) < Date.parse(win.ends_at) && mine.some((e) => e.cohort === cohort))) hold(no, course, 'ended', cohort); out.push('상품 ' + no + ': 이미 끝난 기수 — 자동 등록 보류'); continue; }
    // 회원 줄은 강좌와 이어진 주문일 때만, 아직 없을 때만 만들어요(이미 있는 회원의 이름·연락처를 주문자 값으로 덮어쓰지 않아요)
    if (!member && !(await store.get('members', { code: order.memberCode }))) await store.upsert('members', { code: order.memberCode, name: order.name || null, email: order.email || null, phone: order.phone || null, created_at: now() }, ['code']);
    member = true;
    const span = course.days > 0 ? course.days * 864e5 : 0;
    await expireStale(store, mine);
    const live = mine.find(reserved), base = { member_code: order.memberCode, course_id: course.id, order_no: order.orderNo, source: 'order', cohort };
    const wait = live ? null : mine.find((e) => e.status === 'pending'), asked = wait && wait.source === 'apply' ? wait : null; // asked: 수강 신청만 해 두고 결제한 사람 → 그 줄을 이 주문의 수강으로 바꿔요
    const held = live || (asked ? null : wait);
    if (held) {
      if ((rules.length || fixed) && (held.cohort || null) !== cohort) { hold(no, course, 'other', cohort); out.push('상품 ' + no + ': 다른 기수 수강 중 — 자동 등록 보류'); continue; }
      // 수강(대기) 중에 또 샀어요 → 줄을 하나 더 만들지 않고, 기간제 강좌면 끝나는 날을 그만큼 늘려요(extended = 늘린 기록). 날짜가 정해진 기수는 늘리지 않아요
      if (!(live && live.ends_at && span && !fixed)) { out.push('상품 ' + no + ': 이미 수강 중 — 건너뜀'); continue; }
      const to = iso(Date.parse(live.ends_at) + span);
      if (!(await addEnroll(store, { ...base, status: 'extended', starts_at: live.ends_at, ends_at: to }, ctx.rows))) { out.push('상품 ' + no + ': 이미 등록됨'); continue; }
      live.ends_at = await stretch(store, live.id, span);
      out.push('상품 ' + no + ': 등록(수강 기간 ' + course.days + '일 연장)'); continue;
    }
    // 관리자가 중지한 회원은 다른 결제가 있어도 저절로 다시 열지 않고 관리자에게 맡겨요. 기수에서만 뺀 사람(끝난 기수 정리 등)이 다른 기수를 산 것은 그대로 열어요
    if (!asked && last && last.status === 'canceled' && last.closed === 'removed' && !(last.reason === LEAVE && (last.cohort || null) !== cohort)) { hold(no, course, 'stopped', cohort); out.push('상품 ' + no + ': 관리자가 중지한 회원 — 자동 등록 보류'); continue; }
    // 승인제 강좌이거나 정원이 찼으면 '승인 대기'로 넣고, 관리자가 승인하면 수강이 시작돼요
    // 두 주문이 동시에 와서 여기서 둘 다 '자리 있음'으로 봐도 DB 가 넣는 순간 다시 세요(schema.sql lms_capacity) → 넣고 받은 상태를 믿어요
    const full = course.capacity > 0 && (ctx.all ? ctx.rows : await store.list('enrollments', { course_id: course.id })).filter((e) => e.course_id === course.id && reserved(e)).length >= course.capacity;
    // 중지한 수강에 붙어 있던 연장 결제는 새 수강의 기간에 들어 있지 않아요 → 0일로 바꿔 나중에 환불해도 새 수강에서 빼지 않게(restart 와 같은 뜻)
    for (const x of mine) if (x.status === 'extended' && Date.parse(x.ends_at) > Date.now()) { await store.update('enrollments', { id: x.id }, { ends_at: x.starts_at }); x.ends_at = x.starts_at; }
    const set = { ...base, ...win, status: course.approval || full ? 'pending' : 'active' }, row = asked ? Object.assign(asked, (await store.update('enrollments', { id: asked.id }, set))[0]) : await addEnroll(store, set, ctx.rows);
    out.push('상품 ' + no + (!row ? ': 이미 등록됨' : ': 등록' + (row.status !== 'pending' ? '' : full || !course.approval ? '(정원 초과 — 승인 대기)' : '(승인 대기)')));
  }
  return out;
}
// 끝나는 날을 span 만큼 옮겨요. 겹친 점검이 그사이 옮겼으면 다시 읽어 그 값에서 더해요(한쪽 결제의 기간이 사라지지 않게)
async function stretch(store, id, span) {
  for (let i = 0; i < 20; i++) {
    const { ends_at } = (await store.get('enrollments', { id })) || {}, to = ends_at && iso(Date.parse(ends_at) + span);
    if (!ends_at || (await store.update('enrollments', { id, ends_at }, { ends_at: to })).length) return to;
  }
  throw new Error('수강 기간을 고치지 못함 ' + id);
}
const LEAVE = '기수에서 제외'; // 관리 화면의 「기수에서 제외」가 보내는 까닭(reason)
const spanOf = (x) => Date.parse(x.ends_at) - Date.parse(x.starts_at);
// 연장 결제 x 의 기간이 들어 있는, 관리자가 중지한 줄
const stoppedBy = (rows, x) => newest(rows.filter((e) => e.status === 'canceled' && e.closed === 'removed' && e.ends_at && Date.parse(e.starts_at) < Date.parse(x.ends_at)));
// 닫힌 수강 e 를 기간만 늘려 둔 다른 결제(extended)가 이어받아요: 남은 기간(제한 없음이면 제한 없이)만큼 그 기수로
async function inherit(store, e, sib) {
  const ext = sib.filter((x) => x.status === 'extended' && (!spanOf(x) || Date.parse(x.ends_at) > Date.parse(e.starts_at))); // 늘린 기간이 다 지난 뒤 새로 산 수강은 이어받지 않아요. shortcut: 0일로 바꾼 줄(restart)은 지났는지 몰라 그대로 이어받아요
  const same = ext.find((x) => !spanOf(x)), next = same || ext[0]; // same: 새 기간으로 다시 열기 전에 산 주문(restart) → 지금 기간을 그대로 이어받아요
  if (next) { const more = ext.reduce((s, x) => s + spanOf(x), 0), end = Date.parse(e.ends_at); await store.update('enrollments', { id: next.id }, { status: 'active', cohort: e.cohort, starts_at: now(), ends_at: !e.ends_at ? null : iso(!same && end - more > Date.now() ? Date.now() + more : end) }); }
}
// 주문 취소로 수강 줄 하나를 내려요. 재구매로 기간을 늘린 경우(extended) 남아 있는 주문의 몫은 지켜요
async function dropEnroll(store, e) {
  const sib = (await store.list('enrollments', { member_code: e.member_code, course_id: e.course_id })).filter((x) => x.id !== e.id);
  if (!(await store.update('enrollments', { id: e.id, status: e.status }, { status: 'canceled', closed: 'refund' })).length) return; // 다른 점검이 방금 내린 줄이면 기간을 두 번 빼지 않게 그만둬요
  if (e.status === 'extended') { // 늘린 주문이 취소됨 → 늘렸던 만큼 되돌려요
    const live = sib.find((x) => x.status === 'active' && x.ends_at && Date.parse(x.starts_at) < Date.parse(e.ends_at)); // 늘린 기간이 다 지난 뒤 새로 산 수강에서는 빼지 않아요
    // 관리자가 취소해 둔 동안의 환불이면 그 줄에서 빼 둬요(나중에 [취소 되돌리기] 해도 환불한 기간이 살아나지 않게)
    const cut = live || stoppedBy(sib, e);
    if (cut) await stretch(store, cut.id, -spanOf(e));
  } else if (e.status === 'active') await inherit(store, e, sib); // 처음 주문이 취소됨
  e.status = 'canceled'; e.closed = 'refund';
}
// 관리자가 새 기간으로 다시 열거나 기간을 정하면 예전 재구매가 늘린 몫은 그 기간에 들어 있지 않아요 → 0일로 바꿔 나중에 환불해도 새 기간에서 빼지 않게 해요
async function restart(store, e) { for (const x of await store.list('enrollments', { member_code: e.member_code, course_id: e.course_id, status: 'extended' })) await store.update('enrollments', { id: x.id }, { ends_at: x.starts_at }); }
// 이 주문이 취소되면 내릴 줄. nos 를 주면 그 상품의 강좌만(부분 취소). alive: 같은 주문에서 아직 살아 있는 상품 — 그 상품의 강좌는 내리지 않아요
// 손으로 등록한 줄도 주문 번호가 적혀 있으면 그 주문을 따라가요
const rowsToDrop = (ctx, orderNo, nos, alive) => ctx.rows.filter((e) => { if (e.order_no !== orderNo || !['active', 'pending', 'extended'].includes(e.status)) return false; const of = nos && soldAs(ctx.courses, ctx.courses.find((c) => c.id === e.course_id), nos.concat(alive || [])); return !nos || (of.some((n) => nos.includes(n)) && !of.some((n) => (alive || []).includes(n))); });
// 주문 취소·환불 → 수강 제외. 관리자가 손으로 바꾼 줄(locked)은 건드리지 않아요
export async function cancelByOrder(store, orderNo, nos, ctx, alive) {
  ctx = ctx || await orderCtx(store, { order_no: orderNo });
  let n = 0, kept = 0;
  for (const e of rowsToDrop(ctx, orderNo, nos, alive)) {
    if (e.locked) { kept++; continue; }
    await dropEnroll(store, e); n++;
  }
  return n + '건 제외' + (kept ? ' / 관리자가 손으로 바꾼 수강 ' + kept + '건 — 자동 제외 보류' : '');
}
// 아임웹 주문 하나를 수강 상태에 맞춰요: 결제된 상품은 등록, 취소·환불된 상품은 제외. others: 이 회원의 주문을 이미 다 읽어 뒀으면 그것
async function syncOrder(env, store, o, ctx, others) {
  const r = [], all = o.canceled || !o.productNos.length, nos = all ? null : o.canceledNos; // all: 살아 있는 상품이 없으면 주문 전체 취소
  if ((o.paid || o.unsure) && !o.canceled && o.productNos.length) r.push(...await enrollByOrder(store, o, ctx));
  if (o.canceled || o.canceledNos.length) {
    // 같은 강좌를 두 번 산 사람: 내리자마자 남은 결제로 이어 줘요. 끊기는 시간이 없게 그 회원의 주문을 먼저 받아 두고 내려요
    // shortcut: 이때 아임웹이 답하지 않으면 남은 결제는 다음 점검(90일 안 주문)이나 본인이 들어올 때 이어져요
    const rest = [];
    for (const code of new Set(rowsToDrop(ctx, o.orderNo, nos, o.productNos).filter((e) => !e.locked).map((e) => e.member_code))) rest.push(...(others || await imweb.memberOrders(env, store, code).catch((e) => { console.error('남은 결제 확인 실패', e); return []; })));
    const cut = await cancelByOrder(store, o.orderNo, nos, ctx, o.productNos); r.push(cut);
    if (CHANGED.test(cut)) for (const x of rest) if (x.orderNo !== o.orderNo && x.paid && !x.canceled) r.push(...(await enrollByOrder(store, x, ctx)).filter((t) => CHANGED.test(t)).map((t) => '남은 결제 ' + x.orderNo + ' ' + t));
  }
  return r.join(' / ') || '결제 전 주문 — 건너뜀';
}
// 정기 점검 기록(settings 의 order_recheck 한 줄) 고치기. 두 점검이 겹쳐도 서로의 기록을 지우지 않게, 그사이 바뀌었으면 다시 읽어 고쳐요. edit 이 null 을 주면 그만둬요 → 고쳤으면 true
async function recheck(store, edit) {
  for (let i = 0; i < 5; i++) {
    const key = 'order_recheck', r = await store.get('settings', { key }), value = edit((r && r.value) || {});
    if (!value) return false;
    if (r ? (await store.update('settings', { key, updated_at: r.updated_at }, { value, updated_at: iso(Math.max(Date.now(), (Date.parse(r.updated_at) || 0) + 1)) })).length : await store.insert('settings', { key, value, updated_at: now() }).catch((e) => { if (e.dup) return null; throw e; })) return true;
  }
  return false;
}
const FAILED = '처리하지 못함 — 보류(다음 점검에서 다시 시도)';
// 이번에 본 주문(seen)의 보류만 새것으로 바꾸고, 못 읽은 주문의 보류는 그대로 둬요 → 처음 나온 보류는 주문 연동 기록에 한 번만 적어요. more: 전체 점검이 함께 적는 값
async function noteHolds(store, seen, held, unset, more) {
  const mine = [...new Map((unset || []).map((x) => [x.orderNo + '/' + x.courseId, x])).values()], sig = (v) => JSON.stringify([v.held || [], (v.unset || []).map((x) => [x.orderNo, x.courseId, x.why, x.cohort, (x.options || []).map((y) => y.key)])]);
  let fresh = [];
  const saved = await recheck(store, (v) => {
    const was = v.held || [], nx = { ...v, held: was.filter((x) => !seen.has(x.split(': ')[0])).concat(held).slice(-300), unset: (v.unset || []).filter((x) => !seen.has(x.orderNo)).concat(mine).slice(-300), ...more };
    fresh = was.length < 300 ? held.filter((x) => !was.includes(x) && !CHANGED.test(x)) : []; // 보류가 아주 많으면 같은 글이 되풀이해 쌓이지 않게 기록은 쉬어요
    return more || sig(nx) !== sig(v) ? nx : null;
  });
  if (saved) for (const x of fresh) await store.insert('order_events', { id: uid(), payload: { orderNo: x.split(': ')[0], via: 'sync' }, result: x.slice(x.indexOf(': ') + 2), created_at: now() });
}
// 결제는 확인했지만 등록을 보류한 이 회원의 주문(결제 자체를 확인하지 못한 nopay 는 빼요) / 그 강좌 화면에 보일 글(없으면 ''). mine: 이 강좌의 내 수강 줄
const paidHolds = async (store, code) => ((((await store.get('settings', { key: 'order_recheck' })) || {}).value || {}).unset || []).filter((x) => x.memberCode === code && x.why !== 'nopay');
const holdText = (holds, courseId, mine) => { const x = !mine.some((e) => reserved(e) || e.status === 'pending') && holds.find((h) => h.courseId === courseId && !mine.some((e) => e.order_no === h.orderNo && e.status !== 'extended')); return !x ? '' : x.why ? '결제를 확인했어요. 운영자가 확인하고 있어요' : '결제를 확인했어요. 기수를 배정하고 있어요'; };

// 그룹 = 자동 수강(런런과 같게): 강좌에 적힌 회원 그룹에 든 사람은 자동 등록, 그룹에서 빠지거나 강좌와 그룹의 연결이 끊기면 그 자동 등록만 해제해요
// pre: 여러 회원을 한꺼번에 맞출 때 미리 읽어 둔 [회원, 설정, 강좌, 그 회원의 수강 줄]
// 그룹 수강을 해제했으면 true → 그룹 수강 중이라 건너뛴 본인 결제가 있을 수 있으니 주문을 한 번 더 맞춰요
export async function syncGroups(store, code, pre) {
  const [me, cfg, courses, rows] = pre || await Promise.all([store.get('members', { code }), config(store), store.list('courses'), store.list('enrollments', { member_code: code })]);
  const mine = ((me && me.groups) || []).concat(ownGroups(cfg, code)); let left = false;
  for (const c of courses) {
    const cr = rows.filter((e) => e.course_id === c.id), auto = cr.find((e) => e.source === 'group'), linked = !gone(c) && Array.isArray(c.groups) && c.groups.length > 0;
    if ((!linked && !auto) || (auto && auto.locked)) continue; // 관리자가 손으로 바꾼 자동 수강 줄은 그대로 둬요
    const inGroup = linked && c.groups.some((g) => mine.includes(g));
    if (inGroup && !cr.some((e) => reserved(e) || e.status === 'pending')) {
      const win = periodOf(c, c.cohort) ? windowFor(c, c.cohort) : { starts_at: now(), ends_at: null }; // 그룹 수강은 기간이 없지만, 날짜가 정해진 기수면 그 날짜를 따라요
      if (ended(win)) continue;
      await expireStale(store, cr);
      if (auto) await store.update('enrollments', { id: auto.id }, { status: 'active', cohort: c.cohort || null, closed: null, reason: null, ...win }).catch((e) => { if (!e.dup) throw e; });
      else await addEnroll(store, { member_code: code, course_id: c.id, source: 'group', cohort: c.cohort || null, ...win });
    } else if (!inGroup && auto && auto.status === 'active') {
      left = true; // 그룹 수강 중에 산 결제가 기간만 늘려 뒀으면 그 결제로 이어 줘요(그 전에 관리자가 중지한 결제는 빼고)
      if ((await store.update('enrollments', { id: auto.id, status: 'active' }, { status: 'canceled', closed: 'group' })).length) await inherit(store, auto, cr.filter((x) => Date.parse(x.created_at) > Date.parse(auto.starts_at)));
    }
  }
  return left;
}
// 들어올 때·강좌 목록을 열 때 이 회원의 주문과 그룹을 다시 맞춰요(웹훅이 안 와도 결제 직후 새로고침하면 열리게). 목록에서는 1분에 한 번만
const synced = new Map();
async function resync(env, store, code, force, noOrders) {
  if (!force && Date.now() - (synced.get(code) || 0) < 60000) return;
  if (synced.size > 5000) synced.clear();
  synced.set(code, Date.now());
  const orders = async () => { // 실패해도 강의실은 열려요
    if (!noOrders) try { if (await imweb.ready(env, store)) await memberOrders(env, store, code); } catch (e) { console.error('주문 맞추기 실패', e); return false; }
    return true;
  };
  const ok = await orders();
  return await syncGroups(store, code) ? orders() : ok; // 주문을 확인하지 못했으면 false
}
const CHANGED = /: 등록|[1-9]\d*건 제외/; // 실제로 수강이 바뀐 결과 글
// 한 회원의 주문을 모두 맞춰요 → { orders: 읽은 주문 수, changed: [바뀐 결과] }
async function memberOrders(env, store, code) {
  const orders = await imweb.memberOrders(env, store, code), changed = [], held = [];
  if (!orders.length) return { orders: 0, changed };
  const ctx = await orderCtx(store, { member_code: code });
  for (const o of orders) {
    const line = o.orderNo + ': ' + await syncOrder(env, store, o, ctx, orders).catch((e) => { console.error('주문 하나 맞추기 실패', o.orderNo, e); return FAILED; });
    if (/보류/.test(line)) held.push(line);
    if (/보류/.test(line) || CHANGED.test(line)) changed.push(line);
  }
  await noteHolds(store, new Set(orders.map((o) => o.orderNo)), held, ctx.unset);
  return { orders: orders.length, changed };
}
// 관리자 [이 회원 지금 맞추기]: 그룹과 주문을 아임웹에서 다시 받아 맞춰요
async function syncMember(env, store, code) {
  const info = await imweb.getMember(env, store, code);
  if (info) await store.update('members', { code }, { groups: info.groups || [] });
  const r = await memberOrders(env, store, code);
  if (await syncGroups(store, code)) r.changed.push(...(await memberOrders(env, store, code)).changed);
  return { ok: true, ...r };
}
// 아임웹의 회원 그룹 [{ code, name }]. 연결이 없거나 답이 없으면 null
const liveGroups = async (env, store) => { const l = await imweb.ready(env, store) ? await imweb.groups(env, store).catch(() => null) : null; return l && l.filter((g) => g.code); };
// 관리자 [회원·그룹 동기화]: 강의실에 들어온 적이 있는 회원 모두의 그룹을 다시 받아 자동 수강을 맞춰요(처음 오는 회원은 들어올 때 맞춰져요)
async function syncAllGroups(env, store) {
  const list = await imweb.allMembers(env, store), now2 = new Map(list.map((x) => [x.code, x.groups]));
  const [ms, cfg, courses, rows] = await Promise.all([store.list('members'), config(store), store.list('courses'), store.list('enrollments')]);
  let changed = 0;
  for (const me of ms) {
    const g = now2.get(me.code);
    if (g && JSON.stringify(g) !== JSON.stringify(me.groups || [])) { await store.update('members', { code: me.code }, { groups: g }); me.groups = g; changed++; }
    await syncGroups(store, me.code, [me, cfg, courses, rows.filter((e) => e.member_code === me.code)]);
  }
  const site = await liveGroups(env, store);
  return { ok: true, members: list.length, groups: site ? site.length : new Set(list.flatMap((x) => x.groups)).size, changed };
}
// 최근 90일 주문 + 그보다 오래된 수강 주문을 돌아가며 10건씩 다시 확인해요(오래전 주문의 환불도 결국 반영되게).
// 목록에서 안 보인다는 것만으로는 수강을 닫지 않아요(목록을 일부만 받아도 그만큼만 맞추고 error 를 남겨요). 확인한 때·실패·보류는 settings 의 order_recheck 줄에 남아요
async function syncAll(env, store, quick) {
  const res = { orders: [], checked: 0, linked: 0, failed: 0, held: [] }; // linked = 강좌와 이어진 주문 수
  if (!(await imweb.ready(env, store))) return res;
  await imweb.refresh(env, store, 60); // 토큰은 여기서 미리 새로 받아 둬요
  const { list: orders, error } = await (quick ? imweb.freshOrders : imweb.recentOrders)(env, store);
  if (error && !orders.length) throw error;
  if (error) res.error = '주문 목록을 일부만 읽었습니다: ' + String(error.message).slice(0, 150);
  const ctx = await orderCtx(store), prev = ((await store.get('settings', { key: 'order_recheck' })) || {}).value || {}, whole = !quick && !error;
  const got = new Set(orders.map((o) => o.orderNo)), old = ctx.rows.filter((e) => e.order_no && ['active', 'pending', 'extended'].includes(e.status)).map((e) => e.order_no).concat((prev.unset || []).filter((x) => x.why !== 'guest').map((x) => x.orderNo));
  const batch = whole ? [...new Set(old)].filter((id) => !got.has(id) && id > (prev.after || '')).sort().slice(0, 10) : [];
  for (const id of batch) { const o = await imweb.getOrder(env, store, id).catch(() => null); if (o && o.orderNo === id) orders.push(o); else res.failed++; }
  // 강좌·수강 줄을 한 번만 읽어 두고, 강좌와 이어진 상품이 없는 주문은 DB 를 건드리지 않아요(강의와 무관한 쇼핑 주문자를 회원 표에 쌓지 않아요)
  const ours = (o) => o.productNos.concat(o.canceledNos).some((n) => ctx.courses.some((c) => c.product_no === n)) || ctx.rows.some((e) => e.order_no === o.orderNo);
  for (const order of orders.filter(ours)) {
    res.linked++;
    try { // 주문 하나가 잘못돼도 뒤 주문은 계속 맞춰요
      const r = await syncOrder(env, store, order, ctx), line = order.orderNo + ': ' + r;
      if (/보류/.test(r)) res.held.push(line);
      if (CHANGED.test(r)) { res.orders.push(line); await store.insert('order_events', { id: uid(), payload: { orderNo: order.orderNo, via: 'sync' }, result: r, created_at: now() }); }
    } catch (e) { console.error('주문 하나 맞추기 실패', order.orderNo, e); res.failed++; res.held.push(order.orderNo + ': ' + FAILED); }
  }
  res.checked = orders.length;
  const seen = new Set(orders.map((o) => o.orderNo)), cnt = {};
  if (whole) { // 90일이 지난 비회원 보류는 목록에서 내려요. 강좌와 이어지지 않은 상품의 결제 수도 세어 둬요
    for (const x of prev.unset || []) if (x.why === 'guest') seen.add(x.orderNo);
    for (const o of orders) if (o.paid) for (const no of new Set(o.productNos)) if (!courseOf(ctx.courses, no)) (cnt[no] = cnt[no] || { productNo: no, name: o.names[no] || '', count: 0 }).count++;
  }
  await noteHolds(store, seen, res.held, ctx.unset, quick ? null : error ? { error: res.error } : { after: batch.length === 10 ? batch[9] : '', completedAt: now(), checked: res.checked, failed: res.failed, error: '', unlinked: Object.values(cnt).sort((x, y) => y.count - x.count).slice(0, 30) });
  return res;
}
// 관리자에게 보일 점검 상태: syncLate = 연결돼 있는데 전체 점검이 10분 넘게 성공하지 못함, unlinked = 강좌와 이어지지 않은 상품의 최근 90일 결제 수(그 뒤에 이은 상품은 빼요)
const syncState = (chk, im, courses) => { const v = (chk || {}).value || {}; return { lastSync: v.completedAt || null, syncLate: im.connected && !(Date.now() - Date.parse(v.completedAt) < 600000), syncError: v.error || '', unlinked: (v.unlinked || []).filter((x) => !courseOf(courses, x.productNo)) }; };
// 완료 = 본 시간이 강의 길이의 90% 이상(환경설정 rules.fullWatch 를 켜면 런런처럼 거의 전부: 98% 이상이거나 3초 이하로 남음). 길이를 나중에 알게 된 강의는 그동안 끝까지 본 사람도 여기서 완료로 바꿔요
const enough = (watched, dur, full) => dur > 0 && watched > 0 && (full ? watched >= dur * 0.98 || dur - watched <= 3 : watched >= dur * 0.9);
async function settle(store, l) { const full = rulesOf(await config(store)).fullWatch; for (const p of await store.list('progress', { lesson_id: l.id })) if (!p.done && enough(p.watched, l.duration, full)) await store.update('progress', { member_code: p.member_code, lesson_id: l.id }, { done: true, done_at: p.updated_at || now() }); }
// 진도율(런런과 같게) = 본 시간 합 ÷ 강의 길이 합. 끝낸 강의는 다 본 것으로, 길이를 모르는 강의가 섞이면 강의마다 같은 무게로 세요. 다 끝내기 전에는 99까지예요
function pctOf(ls, progOf) {
  const even = ls.some((l) => !(l.duration > 0)); let sum = 0, all = 0, left = 0;
  for (const l of ls) { const p = progOf(l.id), w = even ? 1 : l.duration; all += w; if (p && p.done) sum += w; else { left++; if (p && l.duration > 0) sum += w * Math.min(1, p.watched / l.duration); } }
  return !ls.length ? 0 : !left ? 100 : Math.min(99, Math.round(sum / all * 100));
}
// 과제 링크: 3개까지, 줄바꿈으로 이어 한 칸(submissions.link)에 둬요. http(s) 를 안 적으면 https 를 붙이고, 이상한 주소는 받지 않아요
const linksOf = (s) => { const links = String(s.link || '').split('\n').filter(Boolean); return { link: links[0] || '', links }; };
function linksIn(body) {
  const raw = (Array.isArray(body.links) ? body.links : [body.link]).map((x) => (typeof x === 'string' ? x.trim() : '')).filter(Boolean);
  if (raw.length > 3) bad(400, '링크는 3개까지 넣을 수 있어요');
  return raw.map((x) => {
    const s = !/^https?:\/\//i.test(x) && /^[^\s/:?#@]+\.[^\s/:?#@]+([/?#:].*)?$/.test(x) ? 'https://' + x : x;
    let u = null; try { u = new URL(s); } catch (e) { /* 아래에서 안내해요 */ }
    if (!u || !/^https?:$/.test(u.protocol) || !/^https?:\/\//i.test(s) || u.username || u.password || /\s/.test(s) || s.length > 500) bad(400, '링크 주소를 확인해 주세요');
    return s;
  });
}
// 수강 신청형(런런과 같게): 상품·그룹에 묶이지 않은 강좌만. 신청 → 승인 대기 → 관리자 승인
const canApply = (c) => !!(c.apply_open && !c.product_no && !(Array.isArray(c.groups) && c.groups.length));

// ── 수료 조건: 모든 레슨 완료 + (있으면) 수료 시험 통과 + (있으면) 과제 모두 합격(설문은 내기만 하면 돼요) ──
const quizOf = (c) => (Array.isArray(c.quiz) ? c.quiz : []);
// 강좌 옵션(런런과 같게 12/6). 값이 없으면 예전 동작 그대로예요: 자율 수강 · 완료율 100% · 수강생 수 표시 · 수료증 발급 · 과제 필수
const optsOf = (c) => { const o = (c && c.opts) || {}; return { mode: o.mode === 'seq' ? 'seq' : 'free', done_rate: o.done_rate >= 1 && o.done_rate <= 100 ? Math.round(o.done_rate) : 100, show_count: o.show_count !== false, cert: o.cert !== false, need_tasks: o.need_tasks !== false, free_count: o.free_count > 0 ? Math.min(50, Math.round(o.free_count)) : 0, cert_tpl: o.cert_tpl || null }; };
// 강좌의 카테고리(여러 개). 예전 자료는 category 한 칸만 있어요
const catsOf = (c) => { const l = (c.opts || {}).categories; return Array.isArray(l) && l.length ? l : c.category ? [c.category] : []; };
// 과제 옵션: 문제(객관식 choice · 주관식 short · 서술형 essay)와 배점, 합격 기준 점수, 첨부할 수 있는 파일 수. 문제가 없으면 예전처럼 '제출 → 통과/다시 내기'
const taskOpts = (a) => { const o = (a && a.opts) || {}, questions = Array.isArray(o.questions) ? o.questions : [], grade = o.grade === 'pf' ? 'pf' : 'score', total = questions.length ? questions.reduce((s, q) => s + (q.points || 0), 0) : grade === 'score' && o.max > 0 ? o.max : 0; return { questions, total, pass: Math.min(total, o.pass > 0 ? o.pass : 0), photos: o.photos >= 0 && o.photos <= 10 && o.photos !== null && o.photos !== undefined ? o.photos : 1, grade, late: ['block', 'free'].includes(o.late) ? o.late : 'allow', links: o.links !== false, files: o.files !== false, cohorts: Array.isArray(o.cohorts) ? o.cohorts : [], lesson_id: o.lesson_id || null }; };
// 이 기수에게 낸 과제인지(대상 기수를 안 정했으면 모두에게)
const forCohort = (a, cohort) => { const l = taskOpts(a).cohorts; return !l.length || l.includes(cohort); };
// 문항별 점수: 객관식·주관식은 서버가 채점하고 서술형은 null(사람이 줄 점수)
const autoScores = (qs, ans) => qs.map((q, i) => (q.type === 'essay' ? null : (q.type === 'choice' ? +ans[i] === q.answer : String(ans[i]).toLowerCase() === String(q.answer).toLowerCase()) ? q.points : 0));
// 제출물에 딸린 파일: 원래 이름과 크기(예전 제출물은 이름이 없어 '파일 1.pdf' 로)
const filesOf = (s) => String(s.file || '').split('\n').filter(Boolean).map((file, i) => { const x = (Array.isArray(s.files) ? s.files : []).find((y) => y.file === file) || {}; return { file, name: x.name || '파일 ' + (i + 1) + '.' + file.split('.').pop(), size: x.size || 0 }; });
const cleanName = (v) => String(v || '').replace(/[\u0000-\u001f\\/:*?"<>|]/g, '').trim().slice(0, 255);
// 채점 화면에 줄 문제·답·문항별 점수(운영진만)
const gradeView = (s, a) => { const o = taskOpts(a), survey = a.kind === 'survey'; return { total: o.total, pass: o.pass, grade: o.grade, qs: o.questions.map((q) => ({ type: q.type, q: q.q, options: q.options, answer: survey ? null : q.answer, points: q.points })), scores: survey || !o.questions.length || !s.answers ? null : s.scores || autoScores(o.questions, s.answers), fileList: filesOf(s) }; };
const pubLessons = async (store, courseId) => (await store.list('lessons', { course_id: courseId })).filter((l) => l.published).sort(bySort);
// 수강 전에도 볼 수 있는 레슨: 맛보기 표시가 있거나, 강좌의 '무료 공개 강의 수' 안에 드는 앞쪽 레슨
async function isFree(store, l, c) { if (l.preview) return true; const k = optsOf(c).free_count; if (!k) return false; const i = (await pubLessons(store, l.course_id)).findIndex((x) => x.id === l.id); return i >= 0 && i < k; }
async function finish(store, course, code, lessonCount, doneCount, cohort) {
  const tasks = (await store.list('assignments', { course_id: course.id })).filter((a) => a.published && forCohort(a, cohort));
  return judge(course, tasks, tasks.length ? await store.list('submissions', { member_code: code }) : [], quizOf(course).length ? await store.get('quiz_results', { member_code: code, course_id: course.id }) : null, lessonCount, doneCount);
}
// 수료 판단만(DB 를 읽지 않아요) — 관리자 표·대시보드도 같은 규칙을 써요
function judge(course, tasks, subs, qr, lessonCount, doneCount) {
  const o = optsOf(course);
  const must = o.need_tasks ? tasks : [], sent = (a) => subs.find((s) => s.assignment_id === a.id), left = must.filter((a) => { const s = sent(a); return !s || !(a.kind === 'survey' || s.status === 'passed'); }), tasksLeft = left.length;
  const waits = (a) => (sent(a) || {}).status === 'submitted', tasksWait = left.filter(waits).length; // 냈고 채점을 기다리는 과제
  const tasksClosed = left.filter((a) => !waits(a) && a.due_at && a.due_at < now() && taskOpts(a).late === 'block').length; // 남은 과제 중 마감돼 더는 낼 수 없는 것(화면 안내용)
  const lessonsDone = lessonCount > 0 && doneCount / lessonCount * 100 >= o.done_rate;
  const quiz = !quizOf(course).length ? 'none' : qr && qr.passed ? 'passed' : 'todo';
  return { lessonsDone, quiz, quizScore: qr ? qr.score : null, tasks: must.length, tasksLeft, tasksWait, tasksClosed, rate: o.done_rate, cert: o.cert, done: lessonsDone && quiz !== 'todo' && !tasksLeft };
}

// ── 화면에 내려 줄 모양 ────────────────────────────────────
// 영상 번호(vimeo_id)는 강의 줄에 절대 내려 주지 않아요 — 수강 확인 뒤 /student/lessons/:id 와 수강 중인 강좌의 previewVideo(첫 강의)에서만.
// 운영진(관리자·강사·조교): 설정의 staff 목록에 있는 회원. 관리자는 모든 강좌, 강사·조교는 맡은 강좌를 결제 없이 열람하고 Q&A 에 답해요
export const staffOf = (cfg, code) => (Array.isArray(cfg.staff) ? cfg.staff : []).find((s) => s.code === code) || null;
// 런런 권한 표(12/6 확인): 조교는 강의 열람만, Q&A 답변·과제 채점·수강생 진도는 강사·관리자만
const canRun = (who, courseId) => canStaff(who, courseId) && who.staff.role !== 'ta';
const canStaff = (who, courseId) => !!(who && who.staff && (who.staff.role === 'admin' || who.staff.all || dutyIds(who.staff).includes(courseId)));
// 운영진 권한: 강사는 '열람 범위 제한'(기본 켬)을 끄면, 조교는 rules.assistantAll(기본 끔)을 켜면 모든 강좌를 봐요
const staffIn = (cfg, code) => { const s = staffOf(cfg, code); return s && { ...s, all: s.role === 'instructor' ? cfg.instructorScope === false : s.role === 'ta' && rulesOf(cfg).assistantAll }; };
// 담당: courses = 통째로 맡은 강좌(기수 지정이 있어도 강좌 전체), cohorts = 기수만 맡은 강좌 { 강좌 id: [기수 이름] }
// 예전에 저장된 배열은 어느 강좌의 기수인지 알 수 없어서 맡은 강좌 모두에 그대로 걸어요(볼 수 있는 사람이 저절로 늘지 않게)
const perCourse = (s) => !!s.cohorts && !Array.isArray(s.cohorts);
const dutyIds = (s) => (s.courses || []).concat(perCourse(s) ? Object.keys(s.cohorts) : []);
const cohortsIn = (s, courseId) => (perCourse(s) ? ((s.courses || []).includes(courseId) ? null : s.cohorts[courseId] || null) : (s.cohorts || []).length ? s.cohorts : null);
const onlyCohorts = (s) => !s.all && (perCourse(s) ? !(s.courses || []).length && dutyIds(s).length > 0 : (s.cohorts || []).length > 0);
const cohortLimit = (s, courseId) => (s.role === 'instructor' && !s.all ? cohortsIn(s, courseId) : null); // 이 강좌에서 기수만 맡은 강사는 그 기수 수강생만
// 그룹별 공개: 강좌에 그룹이 적혀 있으면 그 회원 그룹에 든 사람에게만 보여요
const ownGroups = (cfg, code) => (Array.isArray(cfg.groups) ? cfg.groups : []).filter((g) => (g.members || []).includes(code)).map((g) => g.id);
const groupOk = (c, who) => !Array.isArray(c.groups) || !c.groups.length || ((who && who.groups) || []).some((g) => c.groups.includes(g));
const lessonPublic = (l, p) => ({ id: l.id, sort: l.sort, title: l.title, summary: l.summary, duration: l.duration, preview: l.preview, video: !!l.vimeo_id, done: !!(p && p.done), position: p ? p.position : 0, watched: p ? p.watched : 0, thumb: l.thumb || '' });
// 그룹 전용 강좌를 그룹 밖 회원에게 보일 때(v = courseView): 소개와 강의 제목·길이까지만. 강의는 모두 잠겨 있고 영상·자료·상품 번호는 주지 않아요
const groupLocked = (c, v) => ({ id: c.id, title: c.title, category: c.category || '', categories: catsOf(c), section: c.section || '', summary: v.summary, thumb: c.thumb, productNo: null, enrolled: false, staffView: false, locked: 'group', membersOnly: true, pending: false, paidHold: v.paidHold, closed: null, expired: false, apply: false, full: false, capacity: null, endsAt: null, startsAt: null, lessonCount: v.lessonCount, doneCount: 0, percent: 0, duration: v.duration, freeCount: 0, resumeLessonId: null, finish: null, materials: [], students: null, lessons: v.lessons.map((l) => ({ id: l.id, sort: l.sort, title: l.title, summary: '', duration: l.duration, preview: false, video: l.video, done: false, position: 0, watched: 0, thumb: '', locked: true })) });
const matFile = (x) => { const ext = x.file ? '.' + x.file.split('.').pop() : ''; return x.title.toLowerCase().endsWith(ext) ? x.title : x.title + ext; }, matName = (x) => cleanName(matFile(x));
// pre: 목록처럼 강좌 여러 개를 한꺼번에 볼 때 미리 읽어 둔 표({ lessons, prog, mine, all }) — 강좌마다 DB 를 다시 읽지 않아요
async function courseView(store, course, code, who, pre) {
  pre = pre || {};
  const mineOf = (rows) => rows.filter((x) => x.course_id === course.id);
  const lessons = (pre.lessons ? mineOf(pre.lessons) : await store.list('lessons', { course_id: course.id })).filter((l) => l.published).sort(bySort);
  const prog = pre.prog || (code ? await store.list('progress', { member_code: code }) : []);
  const pmap = Object.fromEntries(prog.map((p) => [p.lesson_id, p]));
  const mine = pre.mine ? mineOf(pre.mine) : code ? await store.list('enrollments', { member_code: code, course_id: course.id }) : [];
  const soon = Date.parse(course.open_at) > Date.now(), enroll = (!soon && mine.find(isActive)) || null, staff = canStaff(who, course.id); // soon: 예약 공개 전이면 산 사람도 아직 못 봐요
  const future = !enroll && !staff && mine.filter(reserved).sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at))[0] || null; // 개강 전: 자리는 있지만 아직 볼 수 없어요
  const pending = !enroll && !future && mine.some((e) => e.status === 'pending'), out = !enroll && !future && !pending;
  // 왜 닫혔는지(refund 취소·환불 / rejected 거절 / removed 제외 / group 그룹에서 빠짐). 관리자가 적은 메모(reason)는 내려 주지 않아요
  const last = out ? mine.filter((e) => e.status !== 'extended').sort((a, b) => (a.created_at < b.created_at ? 1 : -1))[0] : null, closed = last && last.status === 'canceled' ? last.closed || null : null;
  const o = optsOf(course);
  const all = course.capacity > 0 || o.show_count ? (pre.all ? mineOf(pre.all) : await store.list('enrollments', { course_id: course.id })).filter(reserved).length : 0;
  const must = counted(lessons), left = (l) => !(pmap[l.id] && pmap[l.id].done), done = must.filter((l) => !left(l)).length;
  // 이어보기: 가장 최근에 본 '아직 안 끝난' 레슨, 없으면 첫 안 본 레슨
  const recent = must.filter((l) => pmap[l.id] && left(l)).sort((a, b) => (pmap[b.id].updated_at > pmap[a.id].updated_at ? 1 : -1))[0];
  const next = recent || must.find(left) || lessons[0], paidHold = out && code ? holdText(pre.holds || await paidHolds(store, code), course.id, mine) : ''; // 돈은 냈는데 등록을 보류한 강좌: 구매 버튼 대신 이 글을 보여 줘요
  return {
    id: course.id, title: course.title, category: course.category || '', categories: catsOf(course), summary: course.summary, thumb: course.thumb || (lessons.find((l) => l.thumb) || {}).thumb || '', productNo: course.product_no, // 강좌 그림이 비어 있으면 강의 영상 그림
    previewVideo: enroll || staff ? (lessons.find((l) => l.vimeo_id) || {}).vimeo_id || '' : '', // 카드에 마우스를 올리면 소리 없이 보여 줄 영상 — 수강 중인 사람과 운영진에게만
    section: course.section || '', enrolled: !!enroll || staff, staffView: staff && !enroll, endsAt: enroll ? enroll.ends_at : null,
    startsAt: future ? laterOf(future.starts_at, soon && course.open_at) : null, pending, paidHold, closed, expired: out && !closed && mine.some((e) => e.status === 'expired' || (e.status === 'active' && e.ends_at)),
    apply: canApply(course), capacity: course.capacity || null, full: course.capacity > 0 && all >= course.capacity,
    lessonCount: must.length, doneCount: done, percent: pctOf(must, (id) => pmap[id]),
    duration: lessons.reduce((n, l) => n + (l.duration || 0), 0), lastSeenAt: lessons.map((l) => (pmap[l.id] || {}).updated_at).filter(Boolean).sort((a, b) => Date.parse(a) - Date.parse(b)).pop() || null,
    requestedAt: pending ? mine.find((e) => e.status === 'pending').created_at : null, freeCount: lessons.filter((l, i) => l.preview || i < o.free_count).length,
    membersOnly: !enroll && !staff && !canApply(course) && !!(course.product_no || (course.groups || []).length), hidden: !course.published, locked: null,
    resumeLessonId: next ? next.id : null,
    finish: enroll ? await finish(store, course, code, must.length, done, enroll.cohort) : null,
    materials: (enroll || staff) && Array.isArray(course.materials) ? course.materials.map((x) => ({ title: x.title, url: x.url || '', file: !!x.file, lessonId: x.lesson_id || '', type: x.file ? x.file.split('.').pop().toUpperCase() : '', size: x.size || 0 })) : [], // 강의 자료 주소는 수강 중인 사람에게만
    mode: o.mode, students: o.show_count ? all : null,
    // 순차 수강: 앞 레슨을 끝내야 다음 레슨이 열려요(운영진은 제외)
    lessons: lessons.map((l, i) => ({ ...lessonPublic(l, pmap[l.id]), preview: l.preview || i < o.free_count, locked: o.mode === 'seq' && !staff && lessons.slice(0, i).some((x) => must.includes(x) && left(x)) }))
  };
}
// 로그인하지 않은 손님: 누구에게나 열린 강좌(공개·그룹 전용 아님)의 무료 강의만. 볼 수 없는 것은 모두 null → 지금처럼 401(비공개 강좌가 있는지도 알려 주지 않아요)
// 목록은 무료 강의가 있는 강좌만, 상세에서 나머지 강의는 제목·길이만(groupLocked 와 같게). 진도를 남길 수 없어 순차 수강이어도 무료 강의는 바로 열려요
async function guestView(store, path) {
  const open = (c) => isOpen(c) && !(c.groups || []).length, k = path.match(/^\/student\/(?:courses|(lessons))(?:\/([0-9a-fA-F-]{36}))?$/);
  if (!k || (k[1] && !k[2])) return null;
  if (k[1]) {
    const l = await store.get('lessons', { id: k[2] }), c = l && l.published ? await store.get('courses', { id: l.course_id }) : null;
    return c && open(c) && await isFree(store, l, c) ? { ...lessonPublic(l), guest: true, staff: false, courseId: c.id, courseTitle: c.title, vimeoId: l.vimeo_id } : null;
  }
  const view = async (c, pre) => { const v = await courseView(store, c, '', null, pre), g = groupLocked(c, v); return v.freeCount && { ...g, guest: true, locked: null, membersOnly: v.membersOnly, productNo: v.productNo, apply: v.apply, full: v.full, freeCount: v.freeCount, lessons: v.lessons.map((l, i) => (l.preview ? { ...l, locked: false } : g.lessons[i])) }; };
  if (k[2]) { const c = await store.get('courses', { id: k[2] }); return c && open(c) ? await view(c) || null : null; }
  const [cs, lessons, all] = await Promise.all(['courses', 'lessons', 'enrollments'].map((t) => store.list(t))), list = (await Promise.all(cs.filter(open).sort(bySort).map((c) => view(c, { lessons, all })))).filter(Boolean).map(({ lessons, ...v }) => v);
  return list.length ? list : null;
}

// ── 관리자 ─────────────────────────────────────────────────
const PHOTOS = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/heic': 'heic', 'image/heif': 'heic' }, OOXML = 'application/vnd.openxmlformats-officedocument.';
const DOCS = { 'application/pdf': 'pdf', 'application/msword': 'doc', [OOXML + 'wordprocessingml.document']: 'docx', 'application/vnd.ms-excel': 'xls', [OOXML + 'spreadsheetml.sheet']: 'xlsx', 'application/vnd.ms-powerpoint': 'ppt', [OOXML + 'presentationml.presentation']: 'pptx' };
// 올릴 파일 검사 → 확장자. 사진 10MB · 문서 50MB (schema.sql 의 버킷 허용 목록과 같아야 해요)
function extOf(body, photoOnly) {
  const t = String(body.type), doc = !photoOnly && Object.hasOwn(DOCS, t), ext = doc ? DOCS[t] : Object.hasOwn(PHOTOS, t) && PHOTOS[t];
  if (!ext) bad(400, photoOnly ? '사진(JPG·PNG·GIF·WEBP·HEIC)만 올릴 수 있습니다' : 'PDF·워드·엑셀·파워포인트 문서나 사진(JPG·PNG·GIF·WEBP·HEIC)만 올릴 수 있습니다');
  if (!(+body.size > 0 && +body.size <= (doc ? 50 : 10) * 1048576)) bad(400, doc ? '문서는 50MB 까지 올릴 수 있습니다' : '사진은 한 장에 10MB 까지 올릴 수 있습니다');
  return ext;
}
const PIC = /^[0-9a-f-]{36}\.(jpg|png|webp|gif|heic)$/;
// 내가 올린 사진 자리(dir)의 것만, 3장까지 → 줄바꿈으로 이은 한 칸
const picsIn = (list, dir) => { const l = (Array.isArray(list) ? list : [list]).filter(Boolean).map(String); if (l.length > 3 || l.some((p) => !p.startsWith(dir) || !PIC.test(p.slice(dir.length)))) bad(400, '사진을 다시 올려주세요(3장까지)'); return l.join('\n') || null; };
const countPics = (v) => String(v || '').split('\n').filter(Boolean).length;
// 목록을 쪽으로 나눠요: ?page=1&size=20 → { list, total, page, pages }
function paged(rows, sp, size) {
  const n = Math.min(100, Math.max(1, Math.round(+sp.get('size')) || size || 20)), pages = Math.max(1, Math.ceil(rows.length / n)), page = Math.min(pages, Math.max(1, Math.round(+sp.get('page')) || 1));
  return { list: rows.slice((page - 1) * n, page * n), total: rows.length, page, pages };
}
const pick = (o, keys) => Object.fromEntries(keys.filter((k) => o[k] !== undefined).map((k) => [k, o[k]]));
const vimeoId = (v) => { const m = String(v || '').match(/(\d{6,})/); return m ? m[1] : ''; };
// 입력 검사: 틀리면 400 과 안내(DB 까지 가서 500 이 나지 않게)
export const txt = (v, max, need) => { const s = typeof v === 'string' || typeof v === 'number' ? String(v).trim().slice(0, max) : ''; if (!s && need) bad(400, need); return s; };
const int = (v, min, max, msg) => { const n = v === null || v === '' || typeof v === 'boolean' ? NaN : +v; if (!Number.isInteger(n) || n < min || n > max) bad(400, msg); return n; };
const intOr = (v, min, max, msg) => (v === null || v === undefined || v === '' ? null : int(v, min, max, msg));
const ord = (v) => { const n = Math.round(+v); if (!(Math.abs(n) <= 1e6)) bad(400, '순서는 숫자로 입력해주세요'); return n; };
// 강의 영상 잠그기·허용 도메인 넣기. 끝내지 못한 영상 번호는 settings 의 vimeo_lock 에 남아 다음 점검이 이어서 해요
async function lockVideos(env, store, used, onlyNew) {
  const key = 'vimeo_lock', doing = (((await store.get('settings', { key })) || {}).value || {}).ids || [];
  return vimeo.resync(env, used, onlyNew, doing, (ids) => store.upsert('settings', { key, value: { ids }, updated_at: now() }, ['key']));
}
// 강의에 영상을 붙일 때 비어 있는 길이·썸네일을 Vimeo 값으로 채워요(런런과 같게). 영상을 바꾸면 예전 영상 그림도 바꿔요. 못 읽으면 그대로 저장해요
const VCDN = /^https:\/\/i\.vimeocdn\.com\//;
async function fillVideo(env, row, old) {
  const id = row.vimeo_id, own = row.thumb !== undefined ? row.thumb : (old || {}).thumb;
  if (!id || !vimeo.configured(env) || (row.duration && own && !VCDN.test(own))) return row;
  const v = await vimeo.one(env, id).catch(() => null);
  if (v && !row.duration && v.duration) row.duration = v.duration;
  if (v && v.thumb && (!own || VCDN.test(own))) row.thumb = v.thumb + '_640x360';
  return row;
}
const vimeoOf = (v) => { const id = vimeoId(v); if (!id && String(v || '').trim()) bad(400, 'Vimeo 주소나 영상 번호가 아닙니다'); return id; };
const DAYS = '수강 기간은 1일 이상(최대 36500일)으로 입력해주세요', DUR = '강의 길이는 0 ~ 86400초 사이로 입력해주세요';
// 과제 확인(관리자·강사 공용): 통과 / 다시 내기 + 한마디, 또는 점수(합격 기준 이상이면 통과, 아니면 다시 내기)
async function gradeSub(store, aid, member, body) {
  if ('status' in body && !['submitted', 'passed', 'returned'].includes(body.status)) bad(400, '상태 값이 올바르지 않습니다');
  const patch = pick(body, ['status', 'feedback']);
  if ('feedback' in patch) patch.feedback = String(patch.feedback || '').slice(0, 2000);
  if ('scores' in body) { // 문항별 점수: 서술형 칸만 읽고, 객관식·주관식은 서버가 채점한 값을 써요
    const o = taskOpts(await store.get('assignments', { id: aid })), s = await store.get('submissions', { assignment_id: aid, member_code: member }) || bad(404, '제출물이 없습니다');
    if (!Array.isArray(body.scores) || !o.questions.length || !Array.isArray(s.answers)) bad(400, '문항별 점수를 줄 수 없는 과제입니다');
    patch.scores = autoScores(o.questions, s.answers).map((auto, i) => (auto === null ? int(body.scores[i], 0, o.questions[i].points, (i + 1) + '번 점수는 0 ~ ' + o.questions[i].points + '점 사이로 입력해주세요') : auto));
    patch.score = patch.scores.reduce((a, b) => a + b, 0); patch.status = patch.score >= o.pass ? 'passed' : 'returned';
  } else if ('score' in body) {
    const o = taskOpts(await store.get('assignments', { id: aid }));
    if (!o.total || !(+body.score >= 0 && +body.score <= o.total)) bad(400, '점수는 0 ~ ' + o.total + '점 사이로 입력해주세요');
    patch.score = Math.round(+body.score); patch.scores = null; if (!patch.status || o.pass > 0) patch.status = patch.score >= o.pass ? 'passed' : 'returned'; // 합격 기준이 있으면 점수가 상태를 정해요
  }
  return (await store.update('submissions', { assignment_id: aid, member_code: member }, patch))[0] || bad(404, '제출물이 없습니다');
}
export async function log(store, action, detail) { await store.insert('admin_log', { id: uid(), action, detail, created_at: now() }); }

// 운영 설정(settings 표의 config 줄). singlePlay: 한 계정은 한 기기에서만 재생(기본 켬)
export async function config(store) { return ((await store.get('settings', { key: 'config' })) || {}).value || {}; }
// 런런과 같게 바꾸는 규칙 스위치. 모두 기본 꺼짐 = 지금 동작 그대로(사장님이 정하면 PATCH /admin/config { rules: {…} } 로 켜요)
// assistantAll 조교가 모든 강의 열람 · lockTasks 채점 뒤와 문제형·설문은 다시 못 내고 채점 완료 전까지 점수 숨김 · certRequest 수료증은 수강생이 눌러야 발급 · fullWatch 거의 끝까지 봐야 완료
// teacherAdmin 강사가 관리 화면에 들어옴(맡은 강좌만)
const RULES = ['teacherAdmin', 'assistantAll', 'lockTasks', 'certRequest', 'fullWatch'];
const rulesOf = (cfg) => Object.fromEntries(RULES.map((k) => [k, !!(cfg.rules || {})[k]]));
// 설정 저장: change(지금 설정) 이 돌려준 칸만 바꿔요. 읽고 쓰는 사이 다른 사람이 저장했으면(updated_at 이 달라짐) 새 값을 다시 읽어 그 위에 써요
// ver: 화면이 설정을 읽을 때 받은 판. 그룹·강사처럼 목록을 통째로 보내는 화면이 다른 사람이 더한 것을 지우지 않게, 지금 판과 다르면 저장하지 않아요(안 보내면 예전처럼 저장)
const verOf = (row) => (row ? iso(Date.parse(row.updated_at) || 0) : '');
async function saveConfig(store, change, ver) {
  for (let i = 0; i < 10; i++) {
    const old = await store.get('settings', { key: 'config' }); if (ver !== undefined && ver !== verOf(old)) bad(409, MOVED);
    const at = iso(Math.max(Date.now(), old ? (Date.parse(old.updated_at) || 0) + 1 : 0)), cur = (old || {}).value || {}, value = { ...cur, ...(await change(cur)) };
    if (!old) { if (await store.insert('settings', { key: 'config', value, updated_at: at }).catch((e) => { if (e.dup) return null; throw e; })) return { value, ver: at }; continue; }
    if ((await store.update('settings', { key: 'config', updated_at: old.updated_at }, { value, updated_at: at })).length) return { value, ver: at };
  }
  bad(409, '다른 곳에서 설정을 저장하고 있습니다. 잠시 뒤 다시 저장해주세요');
}
// 허용 도메인: 서버 설정(ALLOW_ORIGINS) + 환경설정 화면에서 더한 주소. 1분마다 다시 읽어요
let originCache = { at: 0, list: [] };
async function withOrigins(env, store) { if (Date.now() - originCache.at > 60000) { try { originCache = { at: Date.now(), list: (await config(store)).origins || [] }; } catch (e) { /* DB 가 잠깐 안 되면 서버 설정만 써요 */ } } return originCache.list.length ? { ...env, ALLOW_ORIGINS: [env.ALLOW_ORIGINS].concat(originCache.list).filter(Boolean).join(',') } : env; }
const certImg = async (store, courseId) => ((await store.get('settings', { key: 'cert_img' + (courseId ? ':' + courseId : '') })) || {}).value || {}; // 사이트 기본 / 강좌 전용(cert_img:강좌ID)
const saveCertImg = async (store, c, courseId) => { if ('logo' in c || 'seal' in c) { const one = (v) => dataImg(v, 690000) || (/^data:image\//.test(v || '') && v.length > 690000 ? bad(400, '이미지는 500KB 이하만 업로드 가능합니다') : ''); await store.upsert('settings', { key: 'cert_img' + (courseId ? ':' + courseId : ''), value: { ...(await certImg(store, courseId)), ...('logo' in c ? { logo: one(c.logo) } : {}), ...('seal' in c ? { seal: one(c.seal) } : {}) }, updated_at: now() }, ['key']); } };
const hex = (v) => (/^#[0-9a-fA-F]{6}$/.test(v || '') ? v : '');
const dataImg = (v, max) => (/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(v || '') && v.length <= max ? v : '');
// 강좌 썸네일: 올린 그림(data 주소)이거나 웹 주소. 너무 길면 자르지 않고 알려요 — 자르면 그림이 깨져요
// shortcut: 강의 그림(kb 60)은 강좌 목록을 읽을 때마다 함께 읽혀서 작게만 받아요 — 큰 그림이 필요하면 저장소 파일로 옮겨요
const thumbOf = (v, kb) => { const s = String(v || '').trim(); if (/^data:/i.test(s)) return dataImg(s, (kb || 200) * 1400) || bad(400, '썸네일은 ' + (kb || 200) + 'KB 이하의 PNG·JPG·WEBP 그림만 넣을 수 있습니다'); if (s.length > 500) bad(400, '썸네일 주소가 너무 깁니다(500자까지)'); return s; };
const kst = (iso) => new Date(Date.parse(iso) + 9 * 3600e3).toISOString(); // 날짜는 한국 시각으로 세요

// ── 강사로 들어온 관리 화면 ──
// 런런과 같게 맡은 강좌에서: 강좌 내용 고치기, 강의에 쓸 영상 올리기, 수강생 보기, 답변·채점. 새 강좌·수강 등록·카테고리·노출은 '강사 열람 범위 제한'을 끈 때만(TEACHER_ALL). 운영진 지정·환경설정·그룹·상품 연결·주문은 운영자 암호로만
const TEACHER_CAN = [/^GET \/admin\/(me|alerts|dashboard|config|courses|submissions|enrollments|comments|file)$/, /^GET \/admin\/members\/(list|m[0-9a-zA-Z]{8,40})$/, /^GET \/admin\/courses\/[\w-]{36}\/materials\/opens$/, /^PATCH \/admin\/submissions\/[\w-]{36}\/\w+$/, /^PATCH \/admin\/(comments|enrollments)\/[\w-]{36}$/, /^POST \/admin\/comments\/([\w-]{36}\/(replies|image|delete)|read)$/, /^POST \/admin\/enrollments\/[\w-]{36}\/reset-progress$/];
// 강좌를 통째로 맡은 강사만(기수만 맡은 강사는 다른 기수 수강생에게도 보이는 것을 바꾸지 않아요)
const TEACHER_COURSE = [/^POST \/admin\/courses\/[\w-]{36}\/(lessons|assignments|materials\/(upload|rename))$/, /^PATCH \/admin\/(courses|lessons|assignments)\/[\w-]{36}$/, /^POST \/admin\/(lessons|assignments)\/[\w-]{36}\/delete$/, /^GET \/admin\/courses\/[\w-]{36}\/cert$/, /^GET \/admin\/videos(\/\d+)?$/, /^POST \/admin\/videos$/];
// 범위 제한이 꺼진 강사만. 강좌에서는 공개 설정·강좌옵션·기수·노출 순서(ALL_KEYS)도 이때만 바꿔요
const TEACHER_ALL = [/^POST \/admin\/(courses|enrollments|categories\/(rename|delete))$/, /^PATCH \/admin\/config$/], ALL_KEYS = ['published', 'open_at', 'opts', 'days', 'apply_open', 'approval', 'capacity', 'cohort', 'sort', 'section'];
// 공지: 강사는 기수만 맡았어도 쓸 수 있고, 조교가 관리 화면에서 쓰는 것은 공지뿐이에요
const NOTICES = [/^(GET|POST) \/admin\/notices$/, /^PATCH \/admin\/notices\/[\w-]{36}$/, /^POST \/admin\/notices\/[\w-]{36}\/delete$/], TA_CAN = [/^GET \/admin\/me$/, ...NOTICES];
const readKey = (me) => 'comments_read' + (me ? ':' + me.code : '');
// 강사가 볼 수 있는 줄만 나오고 맡은 줄만 바뀌는 DB. 관리 화면 경로가 모두 이것을 거치므로 경로마다 따로 막지 않아도 범위 밖 자료가 새지 않아요(전체를 봐야 하는 몇 곳만 me.store 를 써요)
async function teacherStore(store, me) {
  const [cs, ls, as, es] = await Promise.all(['courses', 'lessons', 'assignments', 'enrollments'].map((t) => store.list(t)));
  const courses = new Set(cs.filter((c) => !gone(c) && canStaff(me, c.id)).map((c) => c.id)), limOf = (cid) => cohortLimit(me.staff, cid);
  const inLim = (cid, cohort) => !limOf(cid) || limOf(cid).includes(cohort), seatRow = (e) => courses.has(e.course_id) && ['active', 'pending', 'expired', 'extended'].includes(e.status) && inLim(e.course_id, e.cohort);
  const seats = new Set(es.filter(seatRow).map((e) => e.member_code + e.course_id)), people = new Set(es.filter(seatRow).map((e) => e.member_code));
  const courseBy = (rows) => { const x = new Map(rows.map((r) => [r.id, r.course_id])); return (id) => x.get(id); }, ofLesson = courseBy(ls), ofTask = courseBy(as);
  const may = (cid, member) => courses.has(cid) && (!limOf(cid) || !member || seats.has(member + cid));
  const ok = {
    courses: (x) => courses.has(x.id), lessons: (x) => may(x.course_id), assignments: (x) => may(x.course_id), enrollments: seatRow, members: (x) => people.has(x.code),
    progress: (x) => may(ofLesson(x.lesson_id), x.member_code), comments: (x) => may(ofLesson(x.lesson_id), x.member_code), submissions: (x) => may(ofTask(x.assignment_id), x.member_code),
    material_opens: (x) => may(x.course_id, x.member_code), quiz_results: (x) => may(x.course_id, x.member_code), certificates: (x) => may(x.course_id, x.member_code),
    notices: (x) => courses.has(x.course_id) && noticeFor(me, x)
  };
  const no = () => bad(403, '운영자만 할 수 있습니다'), ownCert = (k) => /^cert_img:/.test(k) && !limOf(k.slice(9)) && courses.has(k.slice(9)), WHOLE = ['courses', 'lessons', 'assignments', 'material_opens'], list = async (t, where, opt) => (ok[t] ? (await store.list(t, where, opt && { order: opt.order })).filter(ok[t]) : []);
  const get = async (t, where) => (t !== 'settings' ? (await list(t, where))[0] || null : ['config', 'cert_img', readKey(me)].includes(where.key) || ownCert(where.key) ? store.get(t, where) : null);
  return {
    list, get, signUpload: store.signUpload, signDownload: store.signDownload,
    insert: (t, row) => (t === 'admin_log' || (['comments', 'enrollments', 'notices'].includes(t) || (['lessons', 'assignments'].includes(t) && !limOf(row.course_id))) && ok[t](row) ? store.insert(t, row) : no()),
    update: async (t, where, patch) => {
      if (!['comments', 'submissions', 'enrollments', 'progress', 'notices'].includes(t) && !WHOLE.includes(t)) no();
      const rows = await store.list(t, where); if (!rows.some(ok[t])) return [];
      if (!rows.every(ok[t]) || (WHOLE.includes(t) && rows.some((r) => limOf(t === 'courses' ? r.id : r.course_id))) || (t === 'enrollments' && 'cohort' in patch && !rows.every((r) => inLim(r.course_id, patch.cohort)))) no(); // 기수만 맡은 강좌의 내용은 못 바꾸고, 맡지 않은 기수로 옮기지 못해요
      return store.update(t, where, patch);
    },
    upsert: (t, row, keys) => (t === 'settings' && (row.key === readKey(me) || ownCert(row.key)) ? store.upsert(t, row, keys) : no())
  };
}
// 메뉴 숫자: 지운 강좌·강의·과제에 딸린 것은 세지 않아요. 새 댓글 = 댓글 관리를 마지막으로 연 뒤의 댓글(연 적이 없으면 최근 7일)
function alertCounts(t, readAt, unset) {
  const ids = (rows) => new Set(rows.map((x) => x.id)), cs = ids(t.courses.filter((c) => !gone(c))), on = (rows) => ids(rows.filter((x) => !x.deleted_at && cs.has(x.course_id))), ls = on(t.lessons), as = on(t.assignments), last = (rows, k) => rows.map((x) => x[k]).sort().pop() || null; // 가장 최근 시각(없으면 null)
  const talk = t.comments.filter((c) => !c.deleted_at && !c.hidden && ls.has(c.lesson_id)), from = readAt ? Date.parse(readAt) : Date.now() - 7 * 864e5;
  const qa = talk.filter((c) => c.kind === 'qa' && !c.answer), subs = t.submissions.filter((s) => s.status === 'submitted' && as.has(s.assignment_id)), fresh = talk.filter((c) => c.kind !== 'qa' && c.member_code && Date.parse(c.created_at) > from);
  return {
    unanswered: qa.length, ungraded: subs.length, newComments: fresh.length,
    latestQAAt: last(qa, 'created_at'), latestSubmissionAt: last(subs, 'updated_at'), latestCommentAt: last(fresh, 'created_at'), // 다시 낸 과제는 다시 낸 시각
    pending: t.enrollments.filter((e) => e.status === 'pending' && cs.has(e.course_id)).length, unset
  };
}
// 기수를 정하지 못한 결제: 마지막 점검 때 남은 것 중 아직 등록되지 않은 것만. 다른 기수를 듣는 중에 산 것(other)은 그 기수로 옮길 때까지 남아요
const unsetRows = (chk, courses, enrolls) => (((chk || {}).value || {}).unset || []).filter((x) => courses.some((c) => c.id === x.courseId && !gone(c)) && !enrolls.some((e) => e.course_id === x.courseId && ((e.order_no === x.orderNo && !(x.why === 'stopped' && e.status === 'extended')) || (e.member_code === x.memberCode && (reserved(e) || e.status === 'pending') && (x.why !== 'other' || e.cohort === x.cohort)))));

// ── 공지 · 웨비나 · 메시지(12/27, 런런 기록 기준) ──
// 맡은 기수가 정해진 운영진(강사·조교)은 그 기수 공지와 강좌 전체 공지만 보고, 쓰는 것은 그 기수에만
const noticeCohorts = (who, courseId) => (who && who.staff && who.staff.role !== 'admin' && !who.staff.all ? cohortsIn(who.staff, courseId) : null);
const noticeFor = (who, x) => { const lim = noticeCohorts(who, x.course_id); return !lim || !x.cohort || lim.includes(x.cohort); };
const byNotice = (a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || Date.parse(b.created_at) - Date.parse(a.created_at) || (a.id < b.id ? -1 : 1); // 고정 먼저, 그다음 최신순

// 시각: 시간대가 없는 값(datetime-local)은 한국 시각으로 읽어요
const timeOf = (v) => { if (!v) return null; const s = String(v), t = Date.parse(/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(s) ? s + ':00+09:00' : s); return isNaN(t) ? bad(400, '일시를 다시 확인해주세요') : iso(t); };
const httpsOf = (v) => { const s = String(v == null ? '' : v).trim(); if (s && (s.length > 500 || !/^https:\/\/[^\s"'<>]+$/.test(s))) bad(400, '주소는 https://로 시작해야 합니다(500자까지)'); return s; };
const WEB_PIC = /^webinars\/[0-9a-f-]{36}\.(jpg|png)$/; // 우리 저장소에 올린 그림 자리(볼 때마다 10분짜리 주소로 바꿔 줘요)
const picOf = (v) => (WEB_PIC.test(v || '') ? v : httpsOf(v));
const picUrl = async (store, v) => (WEB_PIC.test(v || '') ? store.signDownload(v).catch(() => '') : v || '');
const WEB_TEXT = { subtitle: 200, category: 40, place: 100, chat_password: 100, completion_code: 100 }, WEB_URL = ['info_url', 'live_url', 'chat_url', 'youtube_url'];
// 웨비나 만들기(old 없음)·고치기: 보낸 칸만 바꿔요
function webinarIn(b, old) {
  const has = (k) => !old || k in b, need = '강의명·강사명·일시는 꼭 넣어 주세요.', row = {}, o = { ...((old || {}).opts || {}) };
  if (has('title')) row.title = txt(b.title, 200, need);
  if (has('instructor')) row.instructor = txt(b.instructor, 100, need);
  if (has('starts_at')) row.starts_at = timeOf(b.starts_at) || bad(400, need);
  if (has('ends_at')) row.ends_at = timeOf(b.ends_at);
  const s = row.starts_at || old.starts_at, e = 'ends_at' in row ? row.ends_at : old.ends_at;
  if (e && Date.parse(e) <= Date.parse(s)) bad(400, '끝 시각은 시작보다 뒤여야 합니다.');
  if (has('entry_minutes')) { const n = intOr(b.entry_minutes, 0, 1440, '입장 가능 시간은 0 ~ 1440분 사이로 입력해주세요'); row.entry_minutes = n === null ? 15 : n; }
  if (has('capacity')) row.capacity = intOr(b.capacity, 1, 100000, '정원은 1명 이상으로 입력해주세요(비우면 제한 없음)');
  if (has('open')) row.open = b.open !== false;
  for (const k of ['thumb', 'onepaper']) if (has(k)) row[k] = picOf(b[k]);
  for (const k of Object.keys(WEB_TEXT)) if (has(k)) o[k] = txt(k === 'place' && b[k] === undefined ? '온라인 라이브' : b[k], WEB_TEXT[k]);
  for (const k of WEB_URL) if (has(k)) o[k] = httpsOf(b[k]);
  return { ...row, opts: o };
}
const applied = (rows) => rows.filter((a) => a.phone && !a.canceled_at); // 지금 신청한 사람(취소·파기 제외)
// 상태 셋: ended 종료(시작 시각이 지남) · open 신청 받는 중 · closed 신청 마감(끔 또는 정원이 참)
const webinarState = (w, n) => (Date.parse(w.starts_at) <= Date.now() ? 'ended' : w.open && !(w.capacity > 0 && n >= w.capacity) ? 'open' : 'closed');
const webinarRow = ({ opts, deleted_at, ...w }, n) => ({ ...w, ...(opts || {}), applicants: n, state: webinarState(w, n) });
const BLANK = () => ({ name: null, phone: null, agree: null, consent_version: null, attended: null, canceled_at: now() }); // 개인정보 파기: 이름·번호·동의를 지우고 빈 줄만 남겨요(되돌릴 수 없어요)

// 신청 동의문: settings 의 webinar_consent 한 줄에 판마다 쌓아요(맨 뒤가 지금 쓰는 판). 신청 기록에는 동의한 판 번호가 남아요
const CONSENTS = [['age14', true, '만 14세 이상'], ['privacy', true, '개인정보 수집·이용'], ['marketing', false, '마케팅 활용'], ['ad', false, '광고성 정보 수신']];
const consents = async (store) => ((await store.get('settings', { key: 'webinar_consent' })) || { value: {} }).value.versions || [];

// 메시지 관리: 설정 저장·미리보기까지만이에요. 카카오·문자·메일을 보내는 코드는 없어요(연결하기 전까지 아무것도 나가지 않고, 보낸 기록도 만들지 않아요)
const NOT_SENT = '아직 발송이 연결되지 않아 보내지 않습니다';
// 런런 화면에서 확인된 항목만. no 는 번호까지 확인된 것만 적었고, 미리보기 글은 카카오 승인을 받지 않은 초안이에요
const msg = (key, no, group, label, audience, when, body, button, x) => ({ key, no, group, label, audience, when, mode: 'auto', note: '', ...x, preview: { title: label, body, button: button || '' }, approved: false });
const MESSAGES = [
  msg('webinar_applied', '', '웨비나', '신청 완료', '신청자', '신청하면 바로', '#{이름}님, 웨비나 신청이 완료되었습니다.\n\n강의명: #{강의명}\n일시: #{일시}', '안내 보기'),
  msg('webinar_d1', '', '웨비나', 'D-1 안내', '신청자', '시작 하루 전에', '#{이름}님, 신청하신 웨비나가 내일 열립니다.\n\n강의명: #{강의명}\n일시: #{일시}', '안내 보기'),
  msg('webinar_1h', '', '웨비나', '1시간 전 안내', '신청자', '시작 1시간 전에', '#{이름}님, 신청하신 웨비나가 1시간 뒤에 시작합니다.\n\n강의명: #{강의명}\n일시: #{일시}', '입장하기'),
  msg('webinar_thanks', '08', '웨비나', '참여 감사', '참석자', '운영자가 [참여 감사 보내기]를 누르면', '#{이름}님, 웨비나에 참여해 주셔서 감사합니다.\n\n강의명: #{강의명}', '안내 보기', { mode: 'manual' }),
  msg('class_start', '04', '수업', '수업 시작 전', '수강생', '각 회차 2시간 전에', '#{이름}님, 오늘 수업이 2시간 뒤에 시작합니다.\n\n강좌: #{강좌명}\n일시: #{일시}', '강의실 가기'),
  msg('enroll_end_d5', '', '수강', '수강 종료 5일 전', '수강생', '수강 만료 5일 전에', '#{이름}님, 수강 기간이 5일 남았습니다.\n\n강좌: #{강좌명}\n만료일: #{만료일}', '강의실 가기', { note: '만료일이 있는 수강에만 해당합니다.' }),
  msg('pay_request', '', '수강', '입금 안내', '주문자', '무통장 입금 · 가상계좌로 주문하면', '#{이름}님, 주문하신 강좌의 입금을 기다리고 있습니다.\n\n상품: #{상품명}\n금액: #{금액}', '', { note: '무통장 입금 · 가상계좌 주문에만 해당합니다.' })
];
const MAX_PHONES = 5, PHONE = /^01[016789]\d{7,8}$/, digits = (v) => String(v == null ? '' : v).replace(/\D/g, '');

// 수강 줄마다 진도·수료·과제를 붙인 목록(수강생 관리와 고객 관리가 같이 써요)
export async function enrollRows(store, courseId) {
  const on = courseId ? { course_id: courseId } : {};
  const [enrolls, members, lessons, prog, courses, tasks, subs, qrs, certs] = await Promise.all([store.list('enrollments', on), store.list('members'), store.list('lessons', on), store.list('progress'), store.list('courses'), store.list('assignments', on), store.list('submissions'), store.list('quiz_results', on), store.list('certificates', on)]);
  const mmap = Object.fromEntries(members.map((x) => [x.code, x]));
  return enrolls.sort((a, b) => (a.created_at < b.created_at ? 1 : -1)).map((e) => {
    const pub = lessons.filter((l) => l.course_id === e.course_id && l.published), ls = counted(pub), of = (x) => x.member_code === e.member_code && x.course_id === e.course_id;
    const seen = prog.filter((p) => p.member_code === e.member_code && pub.some((l) => l.id === p.lesson_id)), did = seen.filter((p) => p.done && ls.some((l) => l.id === p.lesson_id));
    const last = seen.map((p) => p.updated_at).sort().pop() || null;
    // 수료 여부·수료한 날(수료증을 받은 날, 아직 안 받았으면 마지막 강의를 끝낸 날)·시험 점수·채점을 기다리는 과제 수
    const ts = tasks.filter((a) => a.course_id === e.course_id && a.published && forCohort(a, e.cohort)), sub = subs.filter((s) => s.member_code === e.member_code && ts.some((a) => a.id === s.assignment_id));
    const cert = certs.find(of), fin = judge(courses.find((c) => c.id === e.course_id) || {}, ts, sub, qrs.find(of), ls.length, did.length), done = !!cert || fin.done;
    return { ...e, live: isActive(e), waiting: reserved(e) && !isActive(e), member: mmap[e.member_code] || { code: e.member_code }, percent: pctOf(ls, (id) => seen.find((p) => p.lesson_id === id)), lastSeen: last, doneLessons: did.length, lessonCount: ls.length,
      done, doneAt: done ? (cert && cert.issued_at) || did.map((p) => p.done_at).filter(Boolean).sort().pop() || null : null, quizScore: fin.quizScore, tasksLeft: ts.filter((a) => !sub.some((s) => s.assignment_id === a.id && s.status !== 'returned')).length, ungraded: sub.filter((s) => s.status === 'submitted').length };
  });
}

// me: 강사로 들어왔으면 { code, name, staff, store: 거르지 않은 DB }, 운영자(암호)면 없음
async function admin(store, env, req, path, body, me) {
  const m = req.method, sp = new URL(req.url).searchParams, by = me ? { name: me.name, role: me.staff.role } : { name: '시니어퓨처', role: 'admin' }, full = me ? me.store : store, scoped = !!me && !me.staff.all, whole = (c) => !me || !cohortLimit(me.staff, c.id); // scoped: 열람 범위가 제한된 강사. whole: 강좌 내용까지 바꿀 수 있는 강좌(기수만 맡은 강좌가 아님)
  { const c = me && path.match(/^\/admin\/courses\/([\w-]{36})(\/|$)/); const x = c && (await store.get('courses', { id: c[1] }) || bad(403, '맡은 강좌가 아닙니다')); if (x && !whole(x) && !/\/materials\/opens$/.test(path)) bad(403, '강좌 전체를 맡은 강사만 할 수 있습니다'); }
  // 강사에게 주는 설정: 카테고리·맡은 강좌의 노출 자리·수료증 양식만(운영진 연락처·그룹 회원·테마 등은 빼요)
  const teacherCfg = async (c) => { const ids = new Set((await store.list('courses')).map((x) => x.id)); return { categories: c.categories || [], sections: (c.sections || []).map((x) => ({ ...x, courses: x.courses.filter((y) => ids.has(y.id)) })), rules: rulesOf(c), instructorScope: c.instructorScope !== false, staff: [], groups: [], cert: { ...(c.cert || {}), ...(await certImg(store)) }, domains: vimeo.domains(env) }; };
  if (path === '/admin/me' && m === 'GET') return { ...by, role: me ? me.staff.role : 'owner', scoped, courses: me ? (await store.list('courses')).map((c) => c.id) : null };
  if (path === '/admin/alerts' && m === 'GET') {
    const names = ['courses', 'lessons', 'assignments', 'comments', 'submissions', 'enrollments'], rows = await Promise.all(names.map((t) => store.list(t))), t = Object.fromEntries(names.map((k, i) => [k, rows[i]]));
    const [seen, chk] = await Promise.all([store.get('settings', { key: readKey(me) }), store.get('settings', { key: 'order_recheck' })]);
    return alertCounts(t, seen && seen.value.at, unsetRows(chk, t.courses, t.enrollments).length);
  }
  if (path === '/admin/comments/read' && m === 'POST') { const at = now(); await store.upsert('settings', { key: readKey(me), value: { at }, updated_at: at }, ['key']); return { ok: true, at }; }
  if (path === '/admin/dashboard' && m === 'GET') {
    const [courses0, enrolls0, lessons0, prog0, cs0, subs0, cfg, tasks0, ms, qrs, seenAt, chk] = await Promise.all([store.list('courses'), store.list('enrollments'), store.list('lessons'), store.list('progress'), store.list('comments'), store.list('submissions'), config(store), store.list('assignments'), store.list('members'), store.list('quiz_results'), store.get('settings', { key: readKey(me) }), store.get('settings', { key: 'order_recheck' })]), im = await imweb.status(env, full);
    const alerts = alertCounts({ courses: courses0, lessons: lessons0, assignments: tasks0, comments: cs0, submissions: subs0, enrollments: enrolls0 }, seenAt && seenAt.value.at, unsetRows(chk, courses0, enrolls0).length), progAt = new Map(prog0.map((p) => [p.member_code + p.lesson_id, p]));
    // 지운 강좌와 거기 딸린 것, 지운 레슨·과제·글은 어떤 숫자에도 넣지 않아요
    const courses = courses0.filter((c) => !gone(c)), perMember = {}, keep = (rows, key, on) => { const ids = new Set(on.map((x) => x.id)); return rows.filter((x) => !x.deleted_at && ids.has(x[key])); };
    const enrolls = keep(enrolls0, 'course_id', courses), lessons = keep(lessons0, 'course_id', courses), tasks = keep(tasks0, 'course_id', courses);
    const prog = keep(prog0, 'lesson_id', lessons), cs = keep(cs0, 'lesson_id', lessons), subs = keep(subs0, 'assignment_id', tasks);
    const live = enrolls.filter(reserved), today = kst(now()).slice(0, 10), week = new Date(Date.now() - 7 * 864e5).toISOString();
    const perCourse = courses.sort(bySort).map((c) => {
      const ls = counted(lessons.filter((l) => l.course_id === c.id && l.published)), ids = new Set(ls.map((l) => l.id)), ts = tasks.filter((a) => a.course_id === c.id && a.published), mine = live.filter((e) => e.course_id === c.id);
      const doneOf = {}; prog.forEach((p) => { if (p.done && ids.has(p.lesson_id)) doneOf[p.member_code] = (doneOf[p.member_code] || 0) + 1; });
      const pcts = mine.map((e) => pctOf(ls, (id) => progAt.get(e.member_code + id))), idle = mine.filter((e, i) => pcts[i] < 100 && !ls.some((l) => (progAt.get(e.member_code + l.id) || {}).watched > 0)).length, finished = pcts.filter((p) => p >= 100).length;
      const completed = mine.filter((e) => judge(c, ts.filter((a) => forCohort(a, e.cohort)), subs.filter((s) => s.member_code === e.member_code), qrs.find((q) => q.member_code === e.member_code && q.course_id === c.id), ls.length, doneOf[e.member_code] || 0).done).length;
      return { id: c.id, title: c.title, published: c.published, students: mine.length, completed, finished, doing: mine.length - finished - idle, idle, percent: pcts.length ? Math.round(pcts.reduce((a, b) => a + b, 0) / pcts.length) : 0 };
    });
    return {
      completed: perCourse.reduce((n, c) => n + c.completed, 0),
      courses: courses.length, students: new Set(live.map((e) => e.member_code)).size,
      alerts, setupChecked: !!cfg.setupChecked, imwebLost: im.lost, imwebConnected: im.connected && !im.lost, ...(me ? {} : syncState(chk, im, courses0)),
      monthNew: enrolls.filter((e) => e.status !== 'extended' && kst(e.created_at).slice(0, 7) === today.slice(0, 7)).length,
      todayActive: new Set(prog.filter((p) => kst(p.updated_at).slice(0, 10) === today).map((p) => p.member_code)).size,
      unanswered: cs.filter((c) => c.kind === 'qa' && !c.answer && !c.hidden).length,
      pendingTasks: subs.filter((s) => s.status === 'submitted').length,
      pendingEnrolls: enrolls.filter((e) => e.status === 'pending').length,
      newComments: cs.filter((c) => c.created_at > week).length,
      singlePlay: cfg.singlePlay !== false,
      weekActive: new Set(prog.filter((p) => p.updated_at > week).map((p) => p.member_code)).size,
      tasks: { submitted: subs.filter((s) => s.status === 'submitted').length, passed: subs.filter((s) => s.status === 'passed').length, returned: subs.filter((s) => s.status === 'returned').length },
      taskRows: tasks.filter((a) => a.published).map((a) => { const mine = subs.filter((s) => s.assignment_id === a.id); return { title: a.title, students: live.filter((e) => e.course_id === a.course_id).length, submitted: mine.length, graded: mine.filter((s) => s.status !== 'submitted').length }; }).slice(0, 8),
      topMembers: (live.forEach((e) => { perMember[e.member_code] = (perMember[e.member_code] || 0) + 1; }), Object.keys(perMember).sort((a, b) => perMember[b] - perMember[a]).slice(0, 5).map((k) => ({ code: k, name: (ms.find((x) => x.code === k) || {}).name || '이름 없음', count: perMember[k] }))),
      setup: { course: courses.length > 0, video: lessons.some((l) => l.vimeo_id), product: courses.some((c) => c.product_no), open: courses.some((c) => c.published) },
      perCourse
    };
  }
  if (path === '/admin/config' && m === 'GET') {
    const row = await store.get('settings', { key: 'config' }), c = (row || {}).value || {}, ver = verOf(row); if (me) return { ...(await teacherCfg(c)), ver };
    const ms = (c.staff || []).length ? await store.list('members') : [];
    const staff = (c.staff || []).map((s) => { const x = ms.find((y) => y.code === s.code) || {}; return { ...s, memberName: x.name || '', email: x.email || '', phone: x.phone || '' }; }); // 이름·이메일·연락처는 보여 주기만 하고 설정에는 저장하지 않아요
    return { ...c, ver, staff, rules: rulesOf(c), instructorScope: c.instructorScope !== false, cert: { ...(c.cert || {}), ...(await certImg(store)) }, domains: vimeo.domains(env) };
  }
  if (path === '/admin/groups/members' && m === 'GET') { // 그룹 하나의 회원: 아임웹 그룹이면 아임웹에서, 연결이 없으면 강의실에 들어온 회원에서
    const g = txt(sp.get('group'), 60, '그룹을 선택해주세요'), own = ((await config(store)).groups || []).find((x) => x.id === g), ms = await store.list('members');
    const local = ms.filter((x) => (own ? own.members.includes(x.code) : (x.groups || []).includes(g))).map((x) => ({ code: x.code, name: x.name || '', email: x.email || '', phone: x.phone || '' }));
    const live = !own && await imweb.ready(env, store) ? await imweb.groupMembers(env, store, g).catch(() => null) : null;
    return paged(live ? live.map(({ code, name, email, phone }) => ({ code, name, email, phone })) : local, sp);
  }
  // 상품의 옵션 값 목록(기수와 잇기)
  { const om = path.match(/^\/admin\/products\/(\d{1,9})\/options$/); if (om && m === 'GET') { if (!(await imweb.ready(env, store))) bad(400, '아임웹 연결이 먼저 필요합니다 (주문 연동 기록 › 아임웹 연결)'); return (await imweb.options(env, store, +om[1])) || bad(502, '상품 옵션을 받지 못했습니다. 잠시 뒤 다시 시도해주세요'); } }
  // 카테고리 이름 바꾸기·지우기: 설정 목록과 강좌에 적힌 이름을 함께 바꿔요
  if ((path === '/admin/categories/rename' || path === '/admin/categories/delete') && m === 'POST') {
    const del = path.endsWith('delete'), from = txt(body.from || body.name, 30, '카테고리를 선택해주세요'), to = del ? '' : txt(body.to, 20, '카테고리 이름을 입력해주세요');
    const cfg = await config(store), list = cfg.categories || [], courses = (await store.list('courses')).filter((c) => whole(c) && catsOf(c).includes(from));
    if (!list.includes(from) && !courses.length) bad(404, '카테고리가 없습니다');
    if (!del && to !== from && list.includes(to)) bad(409, '이미 있는 카테고리입니다');
    if (me && (await full.list('courses')).some((c) => catsOf(c).includes(from) && !courses.some((x) => x.id === c.id))) bad(403, '다른 강좌에서도 쓰는 카테고리입니다. 운영자에게 요청해주세요');
    for (const c of courses) { const l = [...new Set(catsOf(c).map((x) => (x === from ? to : x)).filter(Boolean))]; await store.update('courses', { id: c.id }, { category: l[0] || null, opts: { ...(c.opts || {}), categories: l } }); }
    const { value: { categories } } = await saveConfig(full, (cur) => ({ categories: [...new Set((cur.categories || []).map((x) => (x === from ? to : x)).filter(Boolean))] }));
    await log(store, del ? 'category.delete' : 'category.rename', { from, to, courses: courses.length });
    return { categories, courses: courses.length };
  }
  // 등록하지 못한 결제: 목록 / 기수(기수가 있는 강좌)와 회원(비회원 주문)을 골라 등록(주문으로 들어온 수강이라 환불하면 자동으로 빠져요)
  if (path === '/admin/unset-orders') {
    const [chk, courses, enrolls, ms] = await Promise.all([store.get('settings', { key: 'order_recheck' }), store.list('courses'), store.list('enrollments'), store.list('members')]), rows = unsetRows(chk, courses, enrolls), live = await imweb.ready(env, store);
    if (m === 'GET') {
      const names = new Map(ms.map((x) => [x.code, x])), res = []; let ask = live ? 20 : 0; // 비회원 주문자는 아임웹에 물어 보여 주기만 해요(저장하지 않아요). 20건까지, 답이 없으면 그만 물어요
      for (const x of sp.get('course') ? rows.filter((r) => r.courseId === sp.get('course')) : rows) {
        const guest = x.why === 'guest' && ask-- > 0 ? await imweb.getOrder(env, store, x.orderNo).catch(() => { ask = 0; return null; }) : null;
        if (x.memberCode && !names.has(x.memberCode) && live && names.size < ms.length + 20) names.set(x.memberCode, await imweb.getMember(env, store, x.memberCode).catch(() => null) || {}); // 아직 안 들어온 회원은 20명까지만 물어봐요
        const c = courses.find((y) => y.id === x.courseId), who = guest || names.get(x.memberCode) || {};
        res.push({ orderNo: x.orderNo, courseId: c.id, course: c.title, cohorts: (c.opts || {}).cohorts || [], memberCode: x.memberCode, name: who.name || '', email: who.email || '', phone: who.phone || '', at: x.at || '', options: x.options || [], why: x.why || '', cohort: x.cohort || '', current: x.why === 'other' ? (enrolls.find((e) => e.course_id === c.id && e.member_code === x.memberCode && (reserved(e) || e.status === 'pending')) || {}).cohort || '' : '' });
      }
      return res;
    }
    if (m === 'POST') {
      const x = rows.find((r) => r.orderNo === String(body.orderNo || '') && r.courseId === body.courseId) || bad(404, '이미 등록했거나 없는 결제입니다'), c = courses.find((y) => y.id === x.courseId), list = (c.opts || {}).cohorts || [], cohort = list.length ? txt(body.cohort, 30) : null, code = x.memberCode || txt(body.member_code, 60);
      if (list.length && !list.includes(cohort)) bad(400, '기수를 선택해주세요');
      if (!MEMBER_RE.test(code)) bad(400, '비회원 주문입니다. 등록할 회원을 선택해주세요');
      const down = () => bad(502, '아임웹이 답하지 않아 결제를 확인하지 못했습니다. 잠시 뒤 다시 시도해주세요');
      const now2 = live ? await imweb.getOrder(env, store, x.orderNo).catch(down) : bad(400, '아임웹 연결이 먼저 필요합니다');
      if (!now2 || !now2.paid || (now2.memberCode || x.memberCode) !== x.memberCode || !now2.productNos.includes(x.productNo)) bad(409, '취소됐거나 결제가 끝나지 않은 주문입니다');
      const who = ms.some((y) => y.code === code) ? null : x.memberCode ? now2 : await imweb.getMember(env, store, code).catch(down) || bad(400, '회원을 찾지 못했습니다. 회원 코드를 다시 확인해주세요');
      const win = windowFor(c, cohort); if (ended(win)) bad(400, '이미 끝난 기수입니다. 다른 기수를 선택해주세요');
      if (who) await store.upsert('members', { code, name: who.name || null, email: who.email || null, phone: who.phone || null, created_at: now() }, ['code']);
      const mine = enrolls.filter((e) => e.member_code === code && e.course_id === c.id); await expireStale(store, mine);
      // 비회원 주문을 이미 손으로 등록해 준(또는 신청을 승인해 준) 회원이면 그 줄에 주문 번호만 이어요(환불하면 함께 내려가게)
      const byHand = x.why === 'guest' && mine.find((e) => reserved(e) && e.source !== 'group' && !e.order_no);
      // 기간만 늘려 뒀던 결제(extended)는 그 줄을 열어요. 이미 듣는 회원의 비회원 결제는 회원 재구매처럼 기간을 늘린 줄로 이어요(기간이 없거나 날짜가 정해진 기수면 0일)
      const ext = mine.find((e) => e.status === 'extended' && e.order_no === x.orderNo), cur = x.why === 'guest' && !byHand && mine.find((e) => reserved(e) && e.source !== 'group' && (!cohort || e.cohort === cohort)), span = cur && cur.ends_at && c.days > 0 && !periodOf(c, cur.cohort) ? c.days * 864e5 : 0, from = (cur && cur.ends_at) || now();
      const made = byHand ? (await store.update('enrollments', { id: byHand.id }, { order_no: x.orderNo }))[0] : ext ? (await store.update('enrollments', { id: ext.id }, { status: 'active', cohort, ...win }))[0] : cur ? await addEnroll(store, { member_code: code, course_id: c.id, order_no: x.orderNo, source: 'order', cohort: cur.cohort, status: 'extended', starts_at: from, ends_at: iso(Date.parse(from) + span) }) || bad(409, '이미 등록했거나 없는 결제입니다') : await addEnroll(store, { member_code: code, course_id: c.id, order_no: x.orderNo, source: 'order', cohort, ...win }) || bad(409, '이미 수강 중입니다');
      if (span) await stretch(store, cur.id, span);
      if (!byHand && !cur) { // 중지한 수강에 붙어 있던 결제들: 이 결제의 몫은 중지한 줄에서 빼고(되돌려도 두 번 안 세게), 남은 연장 결제는 새 수강에 기간을 더해요(날짜가 정해진 기수면 0일로) → 하나를 환불하면 그 몫만 빠져요
        const old = ext && stoppedBy(mine, ext); if (old) await stretch(store, old.id, -spanOf(ext));
        if (periodOf(c, cohort)) await restart(store, made);
        else for (const e of mine) if (e !== ext && e.status === 'extended' && Date.parse(e.ends_at) > Date.now()) made.ends_at = await stretch(store, made.id, spanOf(e));
      }
      await log(store, 'enroll.unset', { member: code, course: c.id, order: x.orderNo, cohort });
      return made;
    }
  }
  if (path === '/admin/groups' && m === 'GET') { // 그룹 관리: 아임웹 그룹(이름·회원 0명까지) + 회원·강좌에서 본 그룹 값, 그 그룹이 자동 수강되는 강좌
    const [members, courses, cfg, live] = await Promise.all([store.list('members'), store.list('courses'), config(store), liveGroups(env, store)]), own = cfg.groups || [], site = live || [];
    const has = (l, keys) => (l || []).some((g) => keys.includes(g)), cs = (...keys) => courses.filter((c) => has(c.groups, keys)).map((c) => ({ id: c.id, title: c.title }));
    // 회원·강좌에는 같은 그룹이 코드와 이름 두 가지로 적혀 있을 수 있어 한 줄로 묶어요(이름이 같은 그룹이 둘이면 코드로만). members 는 강의실에 들어온 회원 수예요(전체는 /admin/groups/members 의 total)
    const row = (code, ...keys) => ({ code, members: members.filter((x) => has(x.groups, keys)).length, courses: cs(...keys) }), known = new Set(site.flatMap((g) => [g.code, g.name]).concat(own.map((o) => o.id)));
    return site.map((g) => ({ ...(site.filter((x) => x.name === g.name).length > 1 ? row(g.code, g.code) : row(g.code, g.code, g.name)), name: g.name }))
      .concat([...new Set(members.flatMap((x) => x.groups || []).concat(courses.flatMap((c) => c.groups || [])))].filter((g) => !known.has(g)).map((g) => row(g, g)))
      .concat(own.map((o) => ({ code: o.id, own: true, name: o.name, desc: o.desc || '', at: o.at || null, members: (o.members || []).length, list: (o.members || []).map((k) => { const x = members.find((y) => y.code === k) || {}; return { code: k, name: x.name || '', email: x.email || '' }; }), courses: cs(o.id) })));
  }
  if (path === '/admin/products' && m === 'GET') { // 상품 동기화: 아임웹 상품 목록(번호·이름)
    if (!(await imweb.ready(env, store))) bad(400, '아임웹 연결이 먼저 필요합니다 (주문 연동 기록 › 아임웹 연결)');
    return (await imweb.products(env, store)) || bad(502, '상품 목록을 받지 못했습니다. 아임웹 앱 권한에 상품 읽기(product:read)를 넣고 [다시 연결]해주세요');
  }
  // 영상 라이브러리(런런과 같은 흐름): 관리자 화면이 자리를 받아 Vimeo 로 바로 올리고, 목록에서 처리 상태를 봐요
  if (path.startsWith('/admin/videos')) {
    const usedIds = async () => new Set((await store.list('lessons')).map((l) => l.vimeo_id).filter(Boolean));
    const uploads = async () => new Map((await full.list('admin_log', { action: 'video' })).map((x) => [String((x.detail || {}).id), x.detail])); // 우리 관리 화면에서 올릴 때 남긴 기록
    const seeVideo = async (up) => { const used = scoped ? await usedIds() : null; return (id) => !used || used.has(id) || (up.get(id) || {}).code === me.code; }; // 강사: 내가 올렸거나 맡은 강좌에 쓰는 영상만
    if (!vimeo.configured(env)) { if (path === '/admin/videos/account') return { connected: false }; bad(400, '서버에 Vimeo 토큰(VIMEO_TOKEN)이 아직 없습니다'); }
    try {
      if (path === '/admin/videos' && m === 'GET') { // 올린 사람·용량은 우리 관리 화면에서 올릴 때 남긴 기록에서(Vimeo 에서 바로 올린 영상은 비어 있어요)
        const [videos, up] = await Promise.all([vimeo.list(env), uploads()]), see = await seeVideo(up);
        return { videos: videos.filter((v) => see(v.id)).map((v) => ({ ...v, size: (up.get(v.id) || {}).size || null, by: up.has(v.id) ? up.get(v.id).by || '시니어퓨처' : '' })), domains: vimeo.domains(env) };
      }
      if (path === '/admin/videos' && m === 'POST') {
        const name = String(body.name || '').trim().slice(0, 128), size = Math.floor(+body.size);
        if (!name || !(size > 0 && size <= 50 * 1024 ** 3)) bad(400, '영상 이름과 크기(50GB 까지)가 필요합니다');
        const v = await vimeo.create(env, name, size);
        await log(store, 'video', { id: v.id, name, size, ...(me ? { by: me.name, code: me.code } : {}) });
        return v;
      }
      if (path === '/admin/videos/account' && m === 'GET') { const [a, vids, used] = await Promise.all([vimeo.account(env), vimeo.list(env), usedIds()]); return { connected: true, ...a, open: vids.filter((x) => used.has(x.id) && !x.locked && !x.hidden).map((x) => ({ id: x.id, name: x.name })), hidden: vids.filter((x) => used.has(x.id) && x.hidden).map((x) => ({ id: x.id, name: x.name })), domains: vimeo.domains(env) }; }
      if (path === '/admin/videos/domains' && m === 'POST') {
        if (!vimeo.domains(env).length) bad(400, '허용 도메인이 비어 있습니다. 사이트 주소를 먼저 넣어주세요');
        const r = await lockVideos(env, store, await usedIds()); await log(store, 'video.domains', { locked: r.locked, blocked: r.blocked, failed: r.failed });
        return r.failed ? bad(502, '영상 ' + r.failed + '개의 재생 허용을 끝내지 못했습니다. 잠시 뒤 다시 눌러주세요') : r;
      }
      let vm;
      if ((vm = path.match(/^\/admin\/videos\/(\d+)$/)) && m === 'GET') return me && !(await seeVideo(await uploads()))(vm[1]) ? bad(404, '영상을 찾지 못했습니다') : await vimeo.one(env, vm[1]); // 올린 영상 하나의 처리 상태(강의 추가 창이 처리가 끝날 때까지 물어봐요)
      if ((vm = path.match(/^\/admin\/videos\/(\d+)$/)) && m === 'PATCH') { const name = String(body.name || '').trim().slice(0, 128); if (!name) bad(400, '영상 이름을 입력해주세요'); await vimeo.rename(env, vm[1], name); await log(store, 'video.rename', { id: vm[1], name }); return { ok: true }; }
      if ((vm = path.match(/^\/admin\/videos\/(\d+)\/delete$/)) && m === 'POST') { const used = await store.list('lessons', { vimeo_id: vm[1] }); if (used.length) bad(409, '강의에 쓰는 영상입니다(' + used[0].title + '). 강의에서 먼저 빼주세요'); await vimeo.remove(env, vm[1]); await log(store, 'video.delete', { id: vm[1] }); return { ok: true }; }
    } catch (e) {
      if (!e.vimeo) throw e;
      bad([403, 404].includes(e.vimeo) ? e.vimeo : 502, e.vimeo === 401 ? 'Vimeo 토큰이 틀렸거나 권한(upload·edit)이 없습니다' : e.vimeo === 403 ? '지금 Vimeo 요금제로는 여기서 올릴 수 없습니다. Vimeo 에서 올린 영상은 [영상 선택]에서 골라 쓸 수 있고, Core 이상 요금제로 바꾸면 이 화면에서도 바로 올라갑니다' : '영상 서버(Vimeo) 응답 오류: ' + e.message);
    }
  }
  if (path === '/admin/config' && m === 'PATCH') {
    if (me && (!Object.keys(body).length || Object.keys(body).some((k) => !['categories', 'sections'].includes(k)))) bad(403, '운영자만 할 수 있습니다');
    const patch = pick(body, ['singlePlay', 'staff', 'cert', 'theme', 'productButton', 'categories', 'origins', 'groups', 'sections', 'instructorScope', 'setupChecked', 'rules']);
    if ('rules' in patch) { const r = patch.rules && typeof patch.rules === 'object' ? patch.rules : {}; patch.rules = Object.fromEntries(RULES.filter((k) => k in r).map((k) => [k, !!r[k]])); }
    for (const k of ['instructorScope', 'setupChecked']) if (k in patch) patch[k] = !!patch[k];
    if ('sections' in patch) { // 노출 섹션: 한 강좌를 여러 섹션에 담을 수 있어요. 순서는 보낸 그대로
      if (!Array.isArray(patch.sections) || patch.sections.length > 50 || patch.sections.some((x) => !x || !/^[\w-]{1,60}$/.test(x.id) || !Array.isArray(x.courses) || x.courses.length > 300 || x.courses.some((c) => !c || !isId(c.id))) || new Set(patch.sections.map((x) => x.id)).size !== patch.sections.length) bad(400, '섹션 형식이 올바르지 않습니다');
      patch.sections = patch.sections.map((x) => ({ id: x.id, name: txt(x.name, 60), courses: [...new Map(x.courses.map((c) => [c.id, { id: c.id, isVisible: c.isVisible !== false }])).values()] }));
    }
    if ('categories' in patch) patch.categories = [...new Set((Array.isArray(patch.categories) ? patch.categories : []).map((x) => String(x).trim().slice(0, 20)).filter(Boolean))].slice(0, 50);
    if ('origins' in patch) { if (!Array.isArray(patch.origins)) bad(400, '주소 목록이 올바르지 않습니다'); const l = patch.origins.map((x) => String(x).trim().replace(/\/+$/, '')); if (l.length > 20 || l.some((x) => !/^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(x))) bad(400, '주소는 https://도메인 모양으로 20개까지 넣을 수 있습니다'); patch.origins = [...new Set(l)]; originCache.at = 0; }
    if ('groups' in patch) {
      if (!Array.isArray(patch.groups) || patch.groups.length > 100 || patch.groups.some((g) => !g || !/^lg[\w-]{6,40}$/.test(g.id) || !String(g.name || '').trim() || !Array.isArray(g.members) || g.members.length > 2000 || g.members.some((k) => !/^m[0-9a-zA-Z]{8,40}$/.test(k)))) bad(400, '그룹은 이름과 회원 목록이 있어야 합니다');
      if (patch.groups.some((g) => String(g.name).trim().length > 100)) bad(400, '그룹 이름은 100자까지 쓸 수 있습니다');
      patch.groups = patch.groups.map((g) => ({ id: g.id, name: String(g.name).trim(), desc: String(g.desc || '').slice(0, 100), members: [...new Set(g.members)], at: g.at || now() }));
    }
    if ('staff' in patch) {
      if (!Array.isArray(patch.staff) || patch.staff.length > 50 || patch.staff.some((x) => !x || !/^m[0-9a-zA-Z]{8,40}$/.test(x.code) || !['admin', 'instructor', 'ta'].includes(x.role))) bad(400, '운영진은 회원 코드와 역할(관리자·강사·조교)이 있어야 합니다');
      const names = (l) => (Array.isArray(l) ? l : []).map((k) => String(k).trim().slice(0, 30)).filter(Boolean).slice(0, 20);
      patch.staff = patch.staff.map((x) => ({ code: x.code, role: x.role, name: String(x.name || '').slice(0, 40), courses: (Array.isArray(x.courses) ? x.courses : []).map(String), cohorts: x.cohorts && typeof x.cohorts === 'object' && !Array.isArray(x.cohorts) ? Object.fromEntries(Object.entries(x.cohorts).filter(([id]) => isId(id)).map(([id, l]) => [id, names(l)]).filter(([, l]) => l.length)) : names(x.cohorts) }));
    }
    if ('cert' in patch) {
      const c = patch.cert && typeof patch.cert === 'object' ? patch.cert : {};
      patch.cert = { ...Object.fromEntries(['title', 'body', 'org'].map((k) => [k, String(c[k] || '').slice(0, 200)])), template: ['A', 'B', 'C'].includes(c.template) ? c.template : 'A', color: hex(c.color) };
      await saveCertImg(store, c);
    }
    if ('productButton' in patch) patch.productButton = !!patch.productButton;
    if ('productText' in body) patch.productText = String(body.productText || '').trim().slice(0, 30);
    if ('productBefore' in body) patch.productBefore = String(body.productBefore || '').trim().slice(0, 30); // 구매 전 문구. 비어 있으면(기본) 아임웹 원래 버튼 글자 그대로
    if ('theme' in patch) { // 테마: 대표 색 · 콘텐츠 최대 너비 · 직접 쓰는 CSS(관리자만 넣어요. 태그는 못 넣게 < 를 지워요)
      const t = patch.theme && typeof patch.theme === 'object' ? patch.theme : {}, w = Math.round(+t.width);
      if (t.width !== 'full' && t.width != null && t.width !== '' && !(w >= 720 && w <= 1600)) bad(400, '콘텐츠 최대 너비는 720 ~ 1600 사이로 입력해주세요');
      patch.theme = { preset: String(t.preset || '').slice(0, 20), color: hex(t.color), bg: hex(t.bg), width: t.width === 'full' ? 'full' : w >= 720 && w <= 1600 ? w : null, css: String(t.css || '').replace(/</g, '').slice(0, 50000) };
    }
    const mine = me && new Set((await store.list('courses')).filter(whole).map((c) => c.id)), { value, ver } = await saveConfig(full, async (cur) => {
      if (patch.rules) return { ...patch, rules: { ...rulesOf(cur), ...patch.rules } };
      if (!me) return patch;
      // 강사: 맡은 강좌의 자리와 보임만 바꿔요. 다른 강좌의 자리·섹션 이름과 다른 강좌가 쓰는 카테고리는 그대로 둬요
      const sent = patch.sections, olds = cur.sections || [], out = { ...patch };
      if (sent) {
        if (sent.some((x) => !olds.some((y) => y.id === x.id))) bad(403, '섹션 추가는 운영자만 할 수 있습니다');
        out.sections = olds.map((x) => { const y = sent.find((z) => z.id === x.id); if (!y) return x; const q = y.courses.filter((c) => mine.has(c.id)), kept = x.courses.flatMap((c) => (mine.has(c.id) ? q.splice(0, 1) : [c])); return { ...x, courses: kept.concat(q) }; });
      }
      if (patch.categories) { const lost = (cur.categories || []).filter((x) => !patch.categories.includes(x)); if (lost.length && (await full.list('courses')).some((c) => !mine.has(c.id) && catsOf(c).some((x) => lost.includes(x)))) bad(403, '다른 강좌에서도 쓰는 카테고리입니다. 운영자에게 요청해주세요'); }
      return out;
    }, body.ver);
    await log(store, 'config.update', value);
    return { ...(me ? await teacherCfg(value) : value), ver };
  }
  if (path === '/admin/courses' && m === 'GET') {
    const [courses, enrolls, lessons, tasks, opens] = await Promise.all([store.list('courses'), store.list('enrollments'), store.list('lessons'), store.list('assignments'), store.list('material_opens')]);
    const keep = sp.get('deleted') === '1' ? () => true : (x) => !x.deleted_at; // 지운 강의·과제는 ?deleted=1 일 때만 함께 내려가요
    return courses.sort((a, b) => a.sort - b.sort || (a.created_at < b.created_at ? 1 : -1)).map((c) => ({
      ...c, cohortVer: cohortVer(c), categories: catsOf(c), students: enrolls.filter((e) => e.course_id === c.id && reserved(e)).length,
      cohortCounts: enrolls.filter((e) => e.course_id === c.id && e.cohort && reserved(e)).reduce((o, e) => ({ ...o, [e.cohort]: (o[e.cohort] || 0) + 1 }), {}), // 기수별 수강생 수
      opens: (c.materials || []).map((x) => opens.filter((o) => o.course_id === c.id && o.title === x.title).length), // 자료별 열어 본 사람 수
      lessons: lessons.filter((l) => l.course_id === c.id && keep(l)).sort(bySort),
      assignments: tasks.filter((a) => a.course_id === c.id && keep(a)).sort(bySort)
    }));
  }
  // 상품 1개 = 강좌 1개: 지우지 않은 다른 강좌가 같은 상품 번호를 쓰고 있으면 막아요
  const productFree = async (no, selfId) => { const used = no == null ? null : (await store.list('courses', { product_no: no })).find((c) => c.id !== selfId && !gone(c)); if (used) bad(409, '이미 「' + used.title + '」 강좌에 연결된 상품입니다'); };
  const PROD = '상품 번호를 다시 확인해주세요', OWNER = '상품 연결·그룹 지정·강좌 삭제는 운영자만 할 수 있습니다'; // 결제와 회원 전체에 닿는 일
  if (path === '/admin/courses' && m === 'POST') {
    if (me && body.product_no) bad(403, OWNER);
    const all = await full.list('courses');
    const row = { id: uid(), title: txt(body.title, 200, '강좌 제목을 입력해주세요'), summary: txt(body.summary, 2000), thumb: thumbOf(body.thumb), product_no: intOr(body.product_no || null, 1, 2147483647, PROD), days: intOr(body.days || null, 1, 36500, DAYS), published: !!body.published,
      sort: body.sort != null && body.sort !== '' ? ord(body.sort) : all.reduce((n, c) => Math.max(n, c.sort || 0), 0) + 1, created_at: now() }; // 새 강좌는 맨 뒤 순서로
    await productFree(row.product_no);
    const made = await full.insert('courses', row);
    await log(store, 'course.create', { id: row.id, title: row.title });
    return made;
  }
  let mm;
  if ((mm = path.match(/^\/admin\/courses\/([0-9a-fA-F-]{36})$/)) && m === 'PATCH') {
    const patch = pick(body, ['title', 'summary', 'thumb', 'product_no', 'days', 'published', 'sort', 'quiz', 'pass_score', 'materials', 'category', 'open_at', 'section', 'capacity', 'approval', 'groups', 'cohort', 'apply_open', 'opts']);
    const row = await store.get('courses', { id: mm[1] }) || bad(404, '강좌가 없습니다');
    if (me && (('product_no' in patch && +(patch.product_no || 0) !== (row.product_no || 0)) || ('groups' in patch && JSON.stringify(patch.groups || []) !== JSON.stringify(row.groups || [])) || (patch.opts || {}).deleted)) bad(403, OWNER);
    if (scoped && ALL_KEYS.some((k) => k in patch)) bad(403, '운영자만 할 수 있습니다');
    if ('title' in patch) patch.title = txt(patch.title, 200, '강좌 제목을 입력해주세요');
    if ('summary' in patch) patch.summary = txt(patch.summary, 2000);
    if ('thumb' in patch) patch.thumb = thumbOf(patch.thumb);
    if ('published' in patch) patch.published = !!patch.published;
    if ('sort' in patch) patch.sort = ord(patch.sort);
    if ('cohort' in patch) patch.cohort = String(patch.cohort || '').trim().slice(0, 30) || null;
    // shortcut: 강좌 줄에는 고친 시각 칸이 없어 읽은 직후 같은 순간(몇 ms)의 저장까지는 못 가려요 — 그런 일이 생기면 courses 에 updated_at 을 넣어요
    if (body.cohortVer !== undefined && body.cohortVer !== cohortVer(row)) bad(409, MOVED);
    if ('opts' in patch) { // 보낸 값만 바꾸고 나머지 옵션은 그대로 둬요
      const o = patch.opts && typeof patch.opts === 'object' ? patch.opts : {}, cur = row.opts || {}, nx = { ...cur };
      if ('mode' in o) nx.mode = o.mode === 'seq' ? 'seq' : 'free';
      if ('done_rate' in o) nx.done_rate = Math.min(100, Math.max(1, Math.round(+o.done_rate) || 100));
      for (const k of ['show_count', 'cert', 'need_tasks']) if (k in o) nx[k] = !!o[k];
      if ('free_count' in o) nx.free_count = Math.min(50, Math.max(0, Math.round(+o.free_count) || 0));
      if ('cohortOption' in o) nx.cohortOption = txt(o.cohortOption, 60); // 기수로 쓸 상품 옵션 이름
      if ('cohorts' in o) {
        nx.cohorts = [...new Set((Array.isArray(o.cohorts) ? o.cohorts : []).map((x) => String(x).trim().slice(0, 30)).filter(Boolean))].slice(0, 30);
        const drop = (cur.cohorts || []).filter((x) => !nx.cohorts.includes(x)), used = drop.length && (await store.list('assignments', { course_id: row.id })).find((a) => !a.deleted_at && taskOpts(a).cohorts.some((x) => drop.includes(x)));
        if (used) bad(400, '「' + used.title + '」 과제의 대상 기수입니다. 과제의 대상 기수를 먼저 바꿔주세요');
        // 수강생이 있는 기수는 못 빼요(명단에서 사라져요). 만료된 사람까지 세는 것은 관리 화면의 기수 수강생 수와 같아요
        const left = cohortsOf({ opts: nx, cohort: 'cohort' in patch ? patch.cohort : row.cohort }), lost = cohortsOf(row).filter((x) => !left.includes(x)), of = lost.length ? (await store.list('enrollments', { course_id: row.id })).filter((e) => lost.includes(e.cohort) && ['active', 'pending', 'expired'].includes(e.status)) : [];
        if (of.length) bad(409, of[0].cohort + '에 수강생 ' + of.filter((e) => e.cohort === of[0].cohort).length + '명이 있어 뺄 수 없습니다. 새로 고친 뒤 수강생을 모두 제외하고 다시 해주세요');
      }
      // 기수별 수강 기간(날짜)과 '상품 옵션 값 → 기수' 연결
      if ('periods' in o) {
        const day = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d || '') && !isNaN(Date.parse(d)) && new Date(d).toISOString().slice(0, 10) === d;
        if (!Array.isArray(o.periods) || o.periods.length > 30 || o.periods.some((p) => !p || !day(p.start) || !day(p.end) || p.start > p.end)) bad(400, '기수의 시작일과 종료일을 다시 확인해주세요');
        nx.periods = o.periods.map((p) => ({ cohort: String(p.cohort || '').trim(), start: p.start, end: p.end }));
      }
      if ('cohortRules' in o) {
        if (!Array.isArray(o.cohortRules) || o.cohortRules.length > 30 || o.cohortRules.some((r) => !r || !String(r.key == null ? '' : r.key).trim() || String(r.key).length > 120)) bad(400, '옵션 값을 다시 확인해주세요(최대 30개)');
        if (o.cohortRules.length && !env.IMWEB_COHORT_FIELD) bad(400, '주문에서 옵션 값을 읽을 칸(IMWEB_COHORT_FIELD)을 서버에 먼저 정해주세요');
        nx.cohortRules = o.cohortRules.map((r) => ({ key: String(r.key).trim(), cohort: String(r.cohort || '').trim() }));
      }
      const uniqIn = (rows, k) => new Set(rows.map((x) => x[k])).size === rows.length, known = (rows) => rows.every((x) => (nx.cohorts || []).includes(x.cohort));
      if (!known(nx.periods || []) || !uniqIn(nx.periods || [], 'cohort')) bad(400, '없는 기수이거나 기수가 겹칩니다. 지울 기수의 수강 기간을 먼저 빼주세요');
      if (!known(nx.cohortRules || []) || !uniqIn(nx.cohortRules || [], 'key') || !uniqIn(nx.cohortRules || [], 'cohort')) bad(400, '없는 기수이거나 옵션 값·기수가 겹칩니다. 지울 기수의 옵션 연결을 먼저 빼주세요');
      if ('deleted' in o) { nx.deleted = !!o.deleted; if (nx.deleted) patch.published = false; }
      if ('cert_tpl' in o) { const c = o.cert_tpl; nx.cert_tpl = c ? { ...Object.fromEntries(['title', 'body', 'org'].map((k) => [k, String(c[k] || '').slice(0, 200)])), template: ['A', 'B', 'C'].includes(c.template) ? c.template : 'A', color: hex(c.color) } : null; if (c) await saveCertImg(store, c, row.id); } // 강좌 전용 로고·직인은 settings 의 따로 된 줄에
      patch.opts = nx;
    }
    if ('apply_open' in patch) patch.apply_open = !!patch.apply_open;
    if ('section' in patch) patch.section = String(patch.section || '').trim().slice(0, 30) || null;
    if ('capacity' in patch) patch.capacity = +patch.capacity > 0 ? Math.min(1000000, Math.round(+patch.capacity)) : null;
    if ('approval' in patch) patch.approval = !!patch.approval;
    if ('groups' in patch) {
      patch.groups = [...new Set((Array.isArray(patch.groups) ? patch.groups : []).map((g) => String(g).trim().slice(0, 60)).filter(Boolean))].slice(0, 20);
      // 처음 보는 그룹 값은 오타일 때가 많아요. 그대로 저장하면 아무에게도 안 보이는 강좌가 되니, 확인(groupsForce)했을 때만 받아요
      const fresh = patch.groups.filter((g) => !(row.groups || []).includes(g));
      if (fresh.length && !body.groupsForce) {
        const [ms, cfg, live] = await Promise.all([store.list('members'), config(store), liveGroups(env, store)]), ok = new Set(ms.flatMap((x) => x.groups || []).concat((cfg.groups || []).map((g) => g.id), (live || []).flatMap((g) => [g.code, g.name])));
        const unknown = fresh.filter((g) => !ok.has(g));
        if (unknown.length) bad(400, '아직 본 적 없는 그룹입니다: ' + unknown.join(', '), { unknownGroups: unknown });
      }
    }
    if ('open_at' in patch) { if (patch.open_at && isNaN(Date.parse(patch.open_at))) bad(400, '예약 공개 시각을 다시 확인해주세요'); patch.open_at = patch.open_at ? new Date(patch.open_at).toISOString() : null; }
    if ('category' in patch || 'categories' in body) { // categories: 여러 개(첫 값이 category 칸에도 들어가요)
      const l = [...new Set((Array.isArray(body.categories) ? body.categories : [patch.category]).map((x) => String(x || '').trim().slice(0, 30)).filter(Boolean))].slice(0, 10);
      patch.category = l[0] || null; patch.opts = { ...(patch.opts || row.opts || {}), categories: l };
    }
    if ('materials' in patch) { // 자료 = 주소(구글 드라이브 등) 또는 올린 파일(이 강좌 자리에 올린 것만)
      const okFile = (p) => typeof p === 'string' && p.startsWith('materials/' + mm[1] + '/') && /^materials\/[\w-]+\/[\w-]+\.\w+$/.test(p);
      if (!Array.isArray(patch.materials) || patch.materials.length > 30 || patch.materials.some((x) => !x || !x.title || !(x.file ? okFile(x.file) : /^https?:\/\//i.test(x.url)))) bad(400, '자료는 이름과 http 로 시작하는 주소(또는 올린 파일)가 있어야 합니다(최대 30개)');
      patch.materials = patch.materials.map((x) => ({ title: String(x.title).slice(0, 255), ...(x.file ? { file: x.file, ...(+x.size > 0 ? { size: Math.min(52428800, Math.round(+x.size)) } : {}) } : { url: String(x.url).slice(0, 500) }), ...(/^[\w-]{1,60}$/.test(x.lesson_id || '') ? { lesson_id: x.lesson_id } : {}), at: !isNaN(Date.parse(x.at)) ? x.at : now() }));
    }
    if ('quiz' in patch) {
      if (!Array.isArray(patch.quiz) || patch.quiz.some((q) => !q || !q.q || !Array.isArray(q.options) || q.options.length < 2 || !(q.answer >= 0 && q.answer < q.options.length))) bad(400, '시험 문제 형식이 올바르지 않습니다(문제마다 보기 2개 이상, 정답 1개)');
      patch.quiz = patch.quiz.map((q) => ({ q: String(q.q), options: q.options.map(String), answer: +q.answer }));
    }
    if ('pass_score' in patch) patch.pass_score = Math.min(100, Math.max(0, +patch.pass_score || 0));
    if ('product_no' in patch) patch.product_no = intOr(patch.product_no || null, 1, 2147483647, PROD);
    { const was = (row.opts || {}).cohortOption, o = patch.opts || row.opts || {}; if (was && 'product_no' in patch && patch.product_no !== row.product_no && o.cohortOption === was) patch.opts = { ...o, cohortOption: '' }; } // 상품이 바뀌면 예전 상품의 옵션 이름은 비워요
    if ('product_no' in patch && row.product_no && patch.product_no !== row.product_no) { const o = patch.opts || row.opts || {}; patch.opts = { ...o, pastNos: [...new Set([...(o.pastNos || []), row.product_no])].slice(-20) }; } // 예전 번호로 산 주문의 부분 취소를 알아보려고 남겨요(prodsOf)
    if ('days' in patch) patch.days = intOr(patch.days || null, 1, 36500, DAYS);
    const after = { ...row, ...patch };
    if (!gone(after) && after.product_no != null && (after.product_no !== row.product_no || gone(row))) await productFree(after.product_no, row.id); // 상품을 바꾸거나 지운 강좌를 되살릴 때
    const saved = (await store.update('courses', { id: mm[1] }, patch))[0];
    await log(store, 'course.update', { id: mm[1], patch: /^data:/.test(patch.thumb || '') ? { ...patch, thumb: '(그림)' } : patch });
    // 예약 공개 시각을 바꾸면 공개를 기다리던 수강생의 기간도 그만큼 옮겨요(날짜가 정해진 기수는 끝나는 날은 그대로)
    const was = Date.parse(row.open_at);
    if ('open_at' in patch && was > Date.now()) {
      const rows = await store.list('enrollments', { course_id: saved.id }), move = (e, by) => store.update('enrollments', { id: e.id }, { starts_at: iso(Date.parse(e.starts_at) + by), ...(e.ends_at && !periodOf(saved, e.cohort) ? { ends_at: iso(Date.parse(e.ends_at) + by) } : {}) });
      for (const e of rows.filter((x) => ['active', 'pending'].includes(x.status) && Date.parse(x.starts_at) === was)) {
        const by = Date.parse(windowFor(saved, e.cohort).starts_at) - was;
        if (by) for (const x of [e, ...rows.filter((y) => y.status === 'extended' && y.member_code === e.member_code && Date.parse(y.starts_at) >= was)]) await move(x, by);
      }
    }
    // 기수의 날짜를 바꾸면 그 기수 수강생의 기간도 따라가요. 따로 날짜를 늘려 준 사람(끝나는 날이 예전 기수와 다름)은 그대로 둬요
    // 날짜를 비운 기수는 날짜 없는 기수로 옮긴 것과 같아요: 오늘부터 강좌의 수강 일수만큼(없으면 제한 없이)
    for (const k of patch.opts ? cohortsOf(saved) : []) {
      const was = periodOf(row, k), p = periodOf(saved, k); if (was ? p && was.start === p.start && was.end === p.end : !p) continue;
      const w = windowFor(saved, k), old = was && windowFor(row, k).ends_at, all = await store.list('enrollments', { course_id: saved.id });
      for (const e of all.filter((x) => x.cohort === k)) {
        const st = e.status === 'canceled' ? 'active' : e.status; // 취소한 줄도 날짜만 따라가요([취소 되돌리기] 하면 지금 기수 기간으로)
        if (!(was ? ['active', 'pending', 'expired'].includes(st) && Date.parse(e.ends_at) === Date.parse(old) : reserved({ ...e, status: st }) || st === 'pending')) continue;
        const future = Date.parse(w.starts_at) > Date.now() || Date.parse(e.starts_at) > Date.now();
        const up = await store.update('enrollments', { id: e.id }, { ends_at: w.ends_at, ...(future ? { starts_at: w.starts_at } : {}), ...(e.status === 'expired' && !ended(w) ? { status: 'active' } : {}) }).catch((x) => { if (!x.dup) throw x; });
        const sib = all.filter((x) => x.member_code === e.member_code && x.id !== e.id);
        if (up && sib.some((x) => x.status === 'extended') && !sib.some(reserved)) await restart(store, e); // 재구매가 늘린 몫은 새 날짜에 들어 있지 않아요
      }
    }
    return { ...saved, cohortVer: cohortVer(saved) };
  }
  if ((mm = path.match(/^\/admin\/courses\/([0-9a-fA-F-]{36})\/materials\/upload$/)) && m === 'POST') { // 자료 파일 올릴 자리(과제 파일과 같은 비공개 저장소)
    const file = 'materials/' + mm[1] + '/' + uid() + '.' + extOf(body);
    return { file, url: await store.signUpload(file) };
  }
  if ((mm = path.match(/^\/admin\/courses\/([0-9a-fA-F-]{36})\/cert$/)) && m === 'GET') { // 강좌 전용 수료증(없으면 tpl null) + 전용 로고·직인
    const c = await store.get('courses', { id: mm[1] }) || bad(404, '강좌가 없습니다'), img = await certImg(store, c.id);
    return { tpl: optsOf(c).cert_tpl, logo: img.logo || '', seal: img.seal || '' };
  }
  if ((mm = path.match(/^\/admin\/courses\/([0-9a-fA-F-]{36})\/materials\/opens$/)) && m === 'GET') { // 자료를 누가 언제 받았는지 + 아직 안 받은 수강생(지금 수강 중인 사람만 세요)
    const title = sp.get('title') || '';
    const [opens, enrolls, ms] = await Promise.all([store.list('material_opens', { course_id: mm[1] }), store.list('enrollments', { course_id: mm[1] }), store.list('members')]);
    const live = [...new Set(enrolls.filter(isActive).map((e) => e.member_code))], nm = (c) => { const x = ms.find((y) => y.code === c) || {}; return { name: x.name || '', email: x.email || '' }; };
    const got = opens.filter((o) => o.title === title && live.includes(o.member_code));
    return { got: got.map((o) => ({ ...nm(o.member_code), at: o.updated_at, times: o.times || 1 })), not: live.filter((c) => !got.some((o) => o.member_code === c)).map(nm) };
  }
  if ((mm = path.match(/^\/admin\/courses\/([0-9a-fA-F-]{36})\/materials\/rename$/)) && m === 'POST') { // 자료명만 바꿔요. 파일과 받은 기록은 그대로 따라가요
    const c = await store.get('courses', { id: mm[1] }) || bad(404, '강좌가 없습니다'), from = String(body.from || ''), to = String(body.to || '').trim(), mats = c.materials || [], x0 = mats.find((x) => x.title === from);
    if (!to) bad(400, '파일 이름을 입력해 주세요');
    if (/[\\/:*?"<>|]/.test(to)) bad(400, '파일 이름에 \\ / : * ? " < > | 는 쓸 수 없습니다');
    if (matFile({ ...x0, title: to }).length > 255) bad(400, '파일 이름이 너무 깁니다'); // 확장자까지 255자
    if (!x0 || mats.some((x) => x.title === to)) bad(400, '자료 이름을 다시 확인해주세요(같은 이름은 쓸 수 없습니다)');
    await store.update('courses', { id: c.id }, { materials: mats.map((x) => (x.title === from ? { ...x, title: to } : x)) });
    await store.update('material_opens', { course_id: c.id, title: from }, { title: to });
    return { ok: true };
  }
  const nextSort = (rows) => rows.reduce((n, x) => Math.max(n, x.sort || 0), 0) + 1; // 지운 줄이 있어도 순서가 겹치지 않게 가장 큰 값 + 1
  // 지우기(보관): 줄은 남기고 숨겨요. { restore: true } 를 보내면 되살려요(되살린 강의·과제는 숨김 상태로 돌아와요)
  if ((mm = path.match(/^\/admin\/(lessons|assignments|comments)\/([0-9a-fA-F-]{36})\/delete$/)) && m === 'POST') {
    const off = mm[1] === 'comments' ? { hidden: true } : { published: false };
    const r = (await store.update(mm[1], { id: mm[2] }, body.restore ? { deleted_at: null } : { deleted_at: now(), ...off }))[0] || bad(404, '지울 것을 찾지 못했습니다');
    await log(store, mm[1] + (body.restore ? '.restore' : '.delete'), { id: mm[2] });
    return r;
  }
  if ((mm = path.match(/^\/admin\/courses\/([0-9a-fA-F-]{36})\/lessons$/)) && m === 'POST') {
    if (gone(await store.get('courses', { id: mm[1] }))) bad(404, '강좌가 없습니다');
    const sib = await store.list('lessons', { course_id: mm[1] });
    return store.insert('lessons', await fillVideo(env, { id: uid(), course_id: mm[1], sort: body.sort != null && body.sort !== '' ? ord(body.sort) : nextSort(sib), title: txt(body.title, 200, '강의 제목을 입력해주세요'), summary: txt(body.summary, 2000), vimeo_id: vimeoOf(body.vimeo), duration: intOr(body.duration, 0, 86400, DUR) || 0, published: body.published !== false, preview: !!body.preview, thumb: thumbOf(body.thumb, 60), created_at: now() }));
  }
  if ((mm = path.match(/^\/admin\/lessons\/([0-9a-fA-F-]{36})$/)) && m === 'PATCH') {
    const patch = pick(body, ['title', 'summary', 'sort', 'duration', 'published', 'preview', 'thumb']);
    if ('thumb' in patch) patch.thumb = thumbOf(patch.thumb, 60);
    if ('title' in patch) patch.title = txt(patch.title, 200, '강의 제목을 입력해주세요');
    if ('summary' in patch) patch.summary = txt(patch.summary, 2000);
    if ('sort' in patch) patch.sort = ord(patch.sort);
    if ('duration' in patch) patch.duration = intOr(patch.duration, 0, 86400, DUR) || 0;
    for (const k of ['published', 'preview']) if (k in patch) patch[k] = !!patch[k];
    if (body.vimeo !== undefined) { patch.vimeo_id = vimeoOf(body.vimeo); const old = await store.get('lessons', { id: mm[1] }); if (old && (old.vimeo_id !== patch.vimeo_id || patch.thumb === '')) await fillVideo(env, patch, old); }
    const saved = (await store.update('lessons', { id: mm[1] }, patch))[0] || bad(404, '강의가 없습니다');
    if (patch.duration) await settle(store, saved);
    return saved;
  }
  if ((mm = path.match(/^\/admin\/courses\/([0-9a-fA-F-]{36})\/assignments$/)) && m === 'POST') {
    if (gone(await store.get('courses', { id: mm[1] }))) bad(404, '강좌가 없습니다');
    const sib = await store.list('assignments', { course_id: mm[1] });
    return store.insert('assignments', { id: uid(), course_id: mm[1], sort: nextSort(sib), title: txt(body.title, 200, '과제 제목을 입력해주세요'), body: txt(body.body, 20000), kind: 'text', due_at: null, published: body.published !== false, created_at: now() });
  }
  if ((mm = path.match(/^\/admin\/assignments\/([0-9a-fA-F-]{36})$/)) && m === 'PATCH') {
    const patch = pick(body, ['title', 'body', 'sort', 'published', 'kind', 'due_at', 'opts']);
    if ('title' in patch) patch.title = txt(patch.title, 200, '과제 제목을 입력해주세요');
    if ('body' in patch) patch.body = txt(patch.body, 20000);
    if ('sort' in patch) patch.sort = ord(patch.sort);
    if ('published' in patch) patch.published = !!patch.published;
    if ('opts' in patch) {
      const old = await store.get('assignments', { id: mm[1] }) || bad(404, '과제가 없습니다'), was = taskOpts(old), survey = (patch.kind || old.kind) === 'survey'; // 설문형: 정답·배점·점수가 없어요
      const o = patch.opts && typeof patch.opts === 'object' ? patch.opts : {}, qs = Array.isArray(o.questions) ? o.questions.slice(0, 50) : [];
      if (qs.some((q) => !q || !String(q.q || '').trim() || !['choice', 'short', 'essay'].includes(q.type) || (q.type === 'choice' && (!Array.isArray(q.options) || q.options.length < 2 || (!survey && !(Number.isInteger(+q.answer) && q.answer >= 0 && q.answer < q.options.length)))) || (!survey && q.type === 'short' && !String(q.answer == null ? '' : q.answer).trim()))) bad(400, survey ? '문항 형식이 올바르지 않습니다(객관식은 보기 2개 이상)' : '문제 형식이 올바르지 않습니다(객관식은 보기 2개 이상·정답 1개, 주관식은 정답 필요)');
      if (survey && !qs.length) bad(400, '설문 문항을 하나 이상 입력해주세요');
      const questions = qs.map((q) => ({ type: q.type, q: String(q.q).trim().slice(0, 500), options: q.type === 'choice' ? q.options.map((x) => String(x).slice(0, 200)) : [], answer: q.type === 'choice' ? +q.answer : q.type === 'short' ? String(q.answer).trim().slice(0, 200) : '', points: Math.max(1, Math.min(100, Math.round(+q.points) || 1)) }));
      patch.opts = { questions, pass: Math.max(0, Math.round(+o.pass) || 0), photos: o.photos === 0 || o.photos === '0' ? 0 : Math.max(1, Math.min(10, Math.round(+o.photos) || 1)), max: Math.max(0, Math.min(1000, Math.round(+o.max) || 0)), grade: o.grade === 'pf' ? 'pf' : 'score', late: ['block', 'free'].includes(o.late) ? o.late : 'allow', links: o.links !== false, files: o.files !== false, cohorts: 'cohorts' in o ? [...new Set((Array.isArray(o.cohorts) ? o.cohorts : []).map(String))].slice(0, 30) : was.cohorts, lesson_id: /^[\w-]{1,60}$/.test(o.lesson_id || '') ? o.lesson_id : null };
      if (survey) Object.assign(patch.opts, { questions: questions.map((q) => ({ ...q, answer: null, points: 0 })), pass: 0, photos: o.photos == null ? 0 : patch.opts.photos, max: 0, grade: 'pf' });
      if ((patch.kind || old.kind) === 'link' && !patch.opts.links && !patch.opts.files) bad(400, '링크와 파일 중 하나는 받아야 합니다');
      if (patch.opts.cohorts.length) { const known = ((await store.get('courses', { id: old.course_id }) || {}).opts || {}).cohorts || []; if (patch.opts.cohorts.some((x) => !known.includes(x))) bad(400, '없는 기수입니다. 대상 기수를 다시 선택해주세요'); }
    }
    if ('kind' in patch && !['text', 'link', 'photo', 'survey'].includes(patch.kind)) bad(400, '과제 종류가 올바르지 않습니다');
    if (('opts' in patch || 'kind' in patch) && (await store.list('submissions', { assignment_id: mm[1] })).length) { // 이미 낸 답과 문제가 어긋나지 않게: 낸 사람이 있으면 문제·종류·대상 기수는 못 바꿔요
      const old = await store.get('assignments', { id: mm[1] }) || {}, sig = (a) => { const o = taskOpts(a); return JSON.stringify([a.kind || 'text', o.questions.map((q) => [q.type, q.q, q.options || [], q.answer == null ? null : q.answer, q.points || 0]), [...o.cohorts].sort()]); };
      if (sig(old) !== sig({ ...old, ...patch })) bad(409, '제출된 답안이 있어 문제를 수정할 수 없습니다.');
    }
    if ('due_at' in patch) { if (patch.due_at && isNaN(Date.parse(patch.due_at))) bad(400, '마감 시각을 다시 확인해주세요'); patch.due_at = patch.due_at ? new Date(patch.due_at).toISOString() : null; }
    return (await store.update('assignments', { id: mm[1] }, patch))[0] || bad(404, '과제가 없습니다');
  }
  if (path === '/admin/submissions' && m === 'GET') {
    const [ss, as, ms, cs] = await Promise.all([store.list('submissions', {}, { order: 'updated_at.desc', limit: sp.has('page') ? 0 : 400 }), store.list('assignments'), store.list('members'), store.list('courses')]);
    const shown = (s) => { const a = as.find((x) => x.id === s.assignment_id); return !!a && !a.deleted_at && !gone(cs.find((c) => c.id === a.course_id)); }; // 지운 강좌·과제의 제출물은 빼요
    const view = (s) => { const a = as.find((x) => x.id === s.assignment_id) || {}, who = ms.find((x) => x.code === s.member_code) || {}; return { ...s, ...linksOf(s), kind: a.kind || 'text', ...gradeView(s, a), assignment: a.title, course_id: a.course_id, course: (cs.find((c) => c.id === a.course_id) || {}).title, name: who.name, email: who.email || '', phone: who.phone || '' }; };
    if (!sp.has('page')) return ss.filter(shown).slice(0, 200).map(view); // 예전 화면: 최근 200건을 배열로
    // ?page=&size=&course=&assignment=&state=wait|done&q= → 끝까지 쪽으로 나눠서
    const q = (sp.get('q') || '').trim(), is = (k, v) => !sp.get(k) || sp.get(k) === v;
    return paged(ss.filter(shown).map(view).filter((s) => is('course', s.course_id) && is('assignment', s.assignment_id) && is('state', s.status === 'submitted' ? 'wait' : 'done') && (!q || imweb.found(q, [s.name, s.email], s.phone))), sp);
  }
  if ((mm = path.match(/^\/admin\/submissions\/([0-9a-fA-F-]{36})\/(\w+)$/)) && m === 'PATCH') return gradeSub(store, mm[1], mm[2], body);
  if (path === '/admin/file' && m === 'GET') { // 과제 파일 보기: 10분짜리 주소
    const p = sp.get('path') || '', k = p.match(/^(tasks|materials|comments)\/([\w-]+)\/(?:([\w-]+)\/)?[\w-]+\.\w+$/);
    if (!k || !/^(tasks\/[\w-]+\/\w+|materials\/[\w-]+|comments\/[\w-]+\/[\w-]+)\/[\w-]+\.\w+$/.test(p)) bad(400, '파일 주소가 올바르지 않습니다');
    if (me && !(await (k[1] === 'tasks' ? store.get('submissions', { assignment_id: k[2], member_code: k[3] }) : store.get(k[1] === 'materials' ? 'courses' : 'lessons', { id: k[2] })))) bad(403, '맡은 강좌의 파일이 아닙니다');
    return { url: await store.signDownload(p, cleanName(sp.get('name'))) }; // name 을 주면 그 이름으로 바로 저장돼요
  }
  if (path === '/admin/enrollments' && m === 'GET') return enrollRows(store, sp.get('course'));
  // 이 수강의 주문이 취소·환불됐는지(점검이 수강을 내리는 규칙과 같게 봐요). 아임웹이 연결되지 않았거나 없는 주문 번호면 false, 답이 없으면 오류
  const refunded = async (e, c) => { const o = e.order_no && await imweb.ready(env, full) ? await imweb.getOrder(env, full, e.order_no) : null; return !!o && (o.canceled || o.canceledNos.length > 0) && rowsToDrop({ courses: await full.list('courses'), rows: [{ ...e, status: 'active' }] }, e.order_no, o.canceled || !o.productNos.length ? null : o.canceledNos, o.productNos).length > 0; };
  // 손으로 등록하거나 다시 열 때: 이 강좌에 보류 중인 이 회원의 결제가 있으면 그 주문 번호 → 줄에 이어 두면 기간이 두 번 붙지 않고 환불하면 함께 빠져요
  // 옵션·날짜로 나뉜 다른 기수를 산 결제는 잇지 않아요(그 기수로 등록할 때까지 보류 목록에 남아야 해요). 끝난 기수를 산 것은 다른 기수로 열어 줄 때 이어요
  const heldOrder = async (code, c, cohort) => {
    const rows = await full.list('enrollments', { member_code: code, course_id: c.id }), near = (h) => (h.cohort || null) === (cohort || null), split = (h) => ((c.opts || {}).cohortRules || []).length > 0 || !!periodOf(c, h.cohort);
    const list = (await paidHolds(full, code)).filter((h) => h.courseId === c.id && !rows.some((e) => e.order_no === h.orderNo) && (near(h) || !h.cohort || h.why === 'ended' || !split(h))).sort((a, b) => near(b) - near(a));
    for (const h of list) if (!(await refunded({ order_no: h.orderNo, course_id: c.id }, c).catch(() => false))) return h.orderNo;
    return null;
  };
  const cohortIn = (v, c, was) => { const k = txt(v, 30) || null; if (k && k !== was && !cohortsOf(c).includes(k)) bad(400, '이 강좌에 없는 기수입니다. 기수 이름을 다시 확인해주세요'); return k; }; // was: 이미 그 기수인 예전 줄은 그대로 둬요
  if (path === '/admin/enrollments' && m === 'POST') { // 손으로 수강 등록
    const course = (isId(body.course_id) && await store.get('courses', { id: body.course_id })) || bad(404, '강좌가 없습니다');
    const key = txt(body.member_code, 60), email = txt(body.email, 200).toLowerCase();
    let member = key ? await full.get('members', { code: key }) : null; // 강사도 회원 코드나 이메일을 정확히 알면 아직 내 수강생이 아닌 회원을 등록할 수 있어요
    const sameMail = (x) => String(x.email || '').toLowerCase() === email; // 이메일은 대소문자를 가리지 않아요
    if (!member && email) member = (await full.list('members')).find(sameMail);
    if (!member && (key || email)) { // 강의실에 아직 안 들어온 회원: 아임웹 회원인지 확인하고 새로 만들어요. 아임웹이 연결되지 않았으면 회원 코드 모양만 보고(이름 같은 글자로 유령 회원이 생기지 않게), 답이 없으면 등록하지 않아요
      const NONE = '회원을 찾지 못했습니다. 회원 코드를 다시 확인해주세요'; if (key && !MEMBER_RE.test(key)) bad(400, NONE);
      const live = await imweb.ready(env, full), who = !live ? undefined : key ? await imweb.getMember(env, full, key).catch(() => bad(502, '지금은 확인할 수 없습니다. 잠시 뒤 다시 해주세요')) : (await imweb.searchMembers(env, full, email).catch(() => [])).find(sameMail);
      if (key && who === null) bad(400, NONE);
      if (key || who) member = await full.upsert('members', { code: key || who.code, name: (who && who.name) || txt(body.name, 40) || null, email: (who && who.email) || email || null, phone: (who && who.phone) || null, created_at: now() }, ['code']);
    }
    if (!member) bad(400, '회원을 찾지 못했습니다. 회원 코드를 입력해주세요');
    const cohort = cohortIn(body.cohort || course.cohort, course), own = body.days != null && body.days !== '', days = own ? int(body.days, 0, 36500, DAYS) : 0; // days 0 = 제한 없음
    const win = own ? { starts_at: iso(openFrom(course)), ends_at: days ? iso(openFrom(course) + days * 864e5) : null } : windowFor(course, cohort);
    if (ended(win)) bad(400, '이미 끝난 기수입니다. 수강 기간(일)을 직접 넣거나 다른 기수를 선택해주세요');
    const rows = await store.list('enrollments', { member_code: member.code, course_id: course.id });
    await expireStale(store, rows);
    if (rows.some(reserved)) bad(409, '이미 수강 중입니다');
    // 결제한 옛 줄(관리자가 취소했거나 기간이 끝남)이 있으면 그 주문 번호를 이어 줘요 → 나중에 환불하면 이 수강도 함께 빠져요. 이미 환불된 주문은 잇지 않아요
    // 그 주문이 환불됐으면 기간만 늘려 둔 결제(extended)를 찾아 그 줄을 열어요
    const late = (e) => (e.status === 'extended' ? 1 : 0), paidRows = rows.filter((e) => e.order_no && ['canceled', 'expired', 'extended'].includes(e.status) && e.closed !== 'refund').sort((a, b) => late(a) - late(b) || Date.parse(b.created_at) - Date.parse(a.created_at));
    let orderNo = txt(body.order_no, 60) || await heldOrder(member.code, course, cohort);
    for (const e of paidRows) if (!orderNo && !(await refunded(e, course).catch(() => false))) orderNo = e.order_no;
    const set = { ...win, cohort, reason: txt(body.reason, 500) || null }, wait = rows.find((e) => e.status === 'pending') || (orderNo && rows.find((e) => e.status === 'extended' && e.order_no === orderNo));
    // 승인 대기 줄이 있으면 새 줄을 만들지 않고 그 줄을 승인해요(한 회원 = 한 줄)
    const made = wait ? (await store.update('enrollments', { id: wait.id }, { status: 'active', closed: null, ...set, ...(orderNo && !wait.order_no ? { order_no: orderNo } : {}) }))[0] : await addEnroll(store, { member_code: member.code, course_id: course.id, order_no: orderNo, source: 'manual', ...set }) || bad(409, '이미 수강 중입니다');
    await restart(store, made);
    await log(store, 'enroll.manual', { member: member.code, course: course.id, reason: txt(body.reason, 500) });
    return made;
  }
  // 상태 바꾸기(승인·제외·다시 등록) · 기간 바꾸기(ends_at 또는 days 만 보내도 돼요) · 기수 바꾸기
  if ((mm = path.match(/^\/admin\/enrollments\/([0-9a-fA-F-]{36})$/)) && m === 'PATCH') {
    const old = await store.get('enrollments', { id: mm[1] }) || bad(404, '수강 기록이 없습니다'), patch = {}, c = await store.get('courses', { id: old.course_id }) || {};
    const LIVE = '이 회원은 이 강좌에 이미 수강(대기) 중인 줄이 있습니다', read = Object.fromEntries(['status', 'ends_at', 'cohort'].filter((k) => old[k] != null).map((k) => [k, old[k]])), put = async (x) => (await store.update('enrollments', { id: old.id, ...read }, x).catch((e) => (e.dup ? bad(409, LIVE) : Promise.reject(e))))[0] || bad(409, MOVED); // 읽고 쓰는 사이 상태·끝나는 날·기수가 바뀐 줄(방금 환불된 수강 등)은 덮어쓰지 않아요. shortcut: 비어 있던 칸(제한 없음·기수 없음)이 그 순간 채워진 것은 못 가려요 — 필요해지면 저장소의 조건에 is.null 을 넣어요
    const alone = async () => { const sib = (await store.list('enrollments', { member_code: old.member_code, course_id: old.course_id })).filter((e) => e.id !== old.id); await expireStale(store, sib); if (sib.some((e) => reserved(e) || e.status === 'pending')) bad(409, LIVE); };
    if (body.restore) { // [취소 되돌리기]: 취소한 줄을 기수·기간·주문 연결 그대로 살려요. 자동 처리 제외 표시(locked)도 풀어 나중에 환불하면 다시 빠져요
      const paid = '취소·환불된 주문이라 되돌릴 수 없습니다';
      if (old.status !== 'canceled') bad(409, MOVED);
      if (old.closed === 'refund') bad(409, paid);
      if (old.closed === 'group') bad(409, '회원 그룹에서 빠져 해제된 수강입니다. 그룹에 다시 넣으면 자동으로 열립니다');
      if (await refunded(old, c).catch(() => bad(502, '아임웹이 답하지 않아 환불된 주문인지 확인하지 못했습니다. 잠시 뒤 다시 시도해주세요'))) bad(409, paid);
      if (old.cohort && !cohortsOf(c).includes(old.cohort)) bad(409, '삭제된 기수(' + old.cohort + ')의 수강이라 되돌릴 수 없습니다. [수강등록]에서 기수를 다시 골라 등록해주세요');
      await alone();
      const r = await put({ status: old.closed === 'rejected' ? 'pending' : ended(old) ? 'expired' : 'active', closed: null, reason: null, locked: false });
      await log(store, 'enroll.restore', { id: old.id, status: r.status });
      return r;
    }
    if (old.status === 'canceled' && body.status !== 'active') bad(409, '이미 취소된 수강입니다. 새로 고친 뒤 [취소 되돌리기]를 먼저 해주세요');
    if (body.was && ((Date.parse(body.was.ends_at) || 0) !== (Date.parse(old.ends_at) || 0) || (body.was.cohort || '') !== (old.cohort || ''))) bad(409, MOVED); // was: 화면이 읽은 기간·기수. 그사이 다른 사람이 바꿨거나 재구매로 늘었으면 덮어쓰지 않아요
    const hasEnd = ('ends_at' in body && body.ends_at !== null) || ('days' in body && body.days !== null && body.days !== '');
    if (body.status === undefined && !hasEnd && !('cohort' in body)) bad(400, '상태 값이 올바르지 않습니다');
    if (body.status !== undefined && !['active', 'canceled', 'expired'].includes(body.status)) bad(400, '상태 값이 올바르지 않습니다');
    if ('cohort' in body) patch.cohort = cohortIn(body.cohort, c, old.cohort);
    if (body.status !== undefined) patch.status = body.status;
    // 끝나는 날: days(오늘부터 N일, 0 = 제한 없음) 또는 ends_at(날짜)
    let end;
    if ('days' in body && body.days !== null && body.days !== '') { const d = int(body.days, 0, 36500, DAYS); end = d ? iso(Date.now() + d * 864e5) : null; }
    else if (hasEnd) { if (isNaN(Date.parse(body.ends_at))) bad(400, '끝나는 날을 다시 확인해주세요'); end = iso(Date.parse(body.ends_at)); }
    if (patch.status === undefined && old.status === 'expired' && (end === null || end > now())) patch.status = 'active'; // 만료된 수강의 기간을 늘리면 다시 열려요
    if (scoped && (patch.status !== undefined || (end !== undefined && ended({ ends_at: end }) !== ended(old)))) bad(403, '운영자만 할 수 있습니다'); // 수강 등록·취소. 끝나는 날로 닫거나 다시 여는 것도 같아요
    // 「기수에서 제외」: 옮기기 전에 듣던 기수가 있으면 취소하지 않고 그 기수·기간으로 되돌려요. locked 를 걸지 않아 환불·그룹 처리는 그대로 따라가요
    // shortcut: 바로 앞 기수 하나만, 옮길 때의 기간 그대로 되돌려요. 그 뒤 기수 날짜가 바뀌었거나 재구매로 늘었으면 기간을 손으로 맞춰야 해요 — 자주 생기면 기간을 다시 계산하도록
    if (patch.status === 'canceled' && body.reason === LEAVE && old.prev && ((c.opts || {}).cohorts || []).includes(old.prev.cohort)) {
      const back = { ...old.prev, status: ended(old.prev) ? 'expired' : old.prev.status, closed: null, reason: null, prev: null };
      const r = await put(back); if (r.ends_at !== old.ends_at) await restart(store, r);
      await log(store, 'enroll.status', { id: old.id, status: r.status, reason: LEAVE, cohort: r.cohort });
      return r;
    }
    if (patch.status === 'active' && !reserved(old)) { // 승인·다시 등록: 기간을 따로 안 주면 강좌의 수강 기간으로 오늘부터 다시 세요
      await alone();
      patch.starts_at = now(); patch.closed = null; patch.reason = null;
      if (end === undefined) Object.assign(patch, windowFor(c, 'cohort' in patch ? patch.cohort : old.cohort));
    } else if ('cohort' in patch && end === undefined && patch.cohort !== (old.cohort || null) && reserved(old) && (periodOf(c, patch.cohort) || periodOf(c, old.cohort))) Object.assign(patch, windowFor(c, patch.cohort)); // 날짜가 정해진 기수로(에서) 옮기면 기간도 따라가요
    if (end === undefined && patch.ends_at && ended(patch)) bad(400, '이미 끝난 기수입니다. 끝나는 날을 직접 정하거나 다른 기수를 선택해주세요');
    if (end !== undefined) patch.ends_at = end;
    if (patch.status === 'canceled') { patch.closed = old.status === 'pending' ? 'rejected' : 'removed'; patch.reason = txt(body.reason, 500) || null; } // 수강생에게는 어느 경우인지만 알려요(메모는 관리자만)
    // 기수를 옮기면 듣던 기수를 남겨요. 바로 그 기수로 다시 옮기면 옮긴 것을 되돌린 것이라 지워요
    const from = old.prev || null, moved = 'cohort' in patch && patch.cohort !== (old.cohort || null);
    if (moved && old.cohort && ['active', 'expired'].includes(old.status) && !(from && from.cohort === patch.cohort)) patch.prev = { cohort: old.cohort, status: old.status, starts_at: old.starts_at, ends_at: old.ends_at, source: old.source };
    else if (from && (moved || patch.status === 'canceled')) patch.prev = null;
    // 주문·그룹으로 들어온 줄의 상태를 관리자가 손으로 바꾸면(승인·거절 제외) 자동 처리(환불 취소·그룹 맞추기)가 되돌리지 않게 표시해요. 다시 연 줄은 표시하지 않아 나중에 환불하면 닫혀요(이미 환불된 주문·그룹에서 빠진 줄을 일부러 연 것만 표시)
    // 주문이 없거나 환불된 줄을 다시 열 때 보류 중인 새 결제가 있으면 그 주문의 수강으로 바꿔요
    const paid = patch.status === 'active' && !reserved(old) && (!old.order_no || old.closed === 'refund' || await refunded(old, c).catch(() => false)) ? await heldOrder(old.member_code, c, 'cohort' in patch ? patch.cohort : old.cohort) : null;
    if (paid) Object.assign(patch, { order_no: paid, source: 'order', locked: false });
    else if (body.status && old.status !== 'pending' && (old.order_no || ['order', 'group'].includes(old.source))) patch.locked = patch.status !== 'active' || ['refund', 'group'].includes(old.closed) || await refunded(old, c).catch(() => false);
    const saved = await put(patch);
    if ('ends_at' in patch) await restart(store, saved); // 관리자가 정한 기간(날짜가 있는 기수로 옮겨 바뀐 기간도)은 한 건을 환불해도 줄지 않아요
    if (patch.status) await log(store, 'enroll.status', { id: mm[1], status: patch.status, reason: txt(body.reason, 500) });
    return saved;
  }
  // 진도 초기화: 이 회원이 이 강좌에서 본 기록만 처음으로 돌려요. 시험 점수·과제·이미 받은 수료증은 그대로 둬요
  if ((mm = path.match(/^\/admin\/enrollments\/([0-9a-fA-F-]{36})\/reset-progress$/)) && m === 'POST') {
    const e = await store.get('enrollments', { id: mm[1] }) || bad(404, '수강 기록이 없습니다');
    const ids = new Set((await store.list('lessons', { course_id: e.course_id })).map((l) => l.id)), rows = (await store.list('progress', { member_code: e.member_code })).filter((p) => ids.has(p.lesson_id));
    for (const p of rows) await store.update('progress', { member_code: e.member_code, lesson_id: p.lesson_id }, { position: 0, watched: 0, done: false, done_at: null, updated_at: now() });
    await log(store, 'progress.reset', { member: e.member_code, course: e.course_id, lessons: rows.length });
    return { ok: true, lessons: rows.length };
  }
  if (path === '/admin/members/recent' && m === 'GET') { // 기수에 넣을 후보: 최근 가입한 20명(연결이 없으면 강의실에 최근 들어온 순)
    const live = await imweb.ready(env, store) ? await imweb.recentMembers(env, store).catch(() => null) : null;
    return (live || (await store.list('members', {}, { order: 'created_at.desc', limit: 20 }))).map((x) => ({ code: x.code, name: x.name || '', email: x.email || '', phone: x.phone || '', joinedAt: x.joinedAt || null }));
  }
  if (path === '/admin/members/list' && m === 'GET') { // 수강생 목록(수강이 없는 회원도, 강사·조교 같은 운영진은 빼고): 아임웹이 연결돼 있으면 아임웹 회원, 아니면 강의실에 들어온 회원. 강사에게는 맡은 수강생만. ?q= 검색 · ?page= · ?size=
    const q = (sp.get('q') || '').trim().toLowerCase(), [ms, es, cs, cfg] = await Promise.all([store.list('members'), store.list('enrollments'), store.list('courses'), config(store)]), live = !me && await imweb.ready(env, store), plain = (x) => !staffOf(cfg, x.code);
    const on = new Set(cs.filter((c) => !gone(c)).map((c) => c.id)), n = {}; es.filter((e) => on.has(e.course_id) && reserved(e)).forEach((e) => { n[e.member_code] = (n[e.member_code] || 0) + 1; });
    const row = (x) => ({ code: x.code, name: x.name || '', email: x.email || '', phone: x.phone || '', groups: x.groups || (ms.find((y) => y.code === x.code) || {}).groups || [], joinedAt: x.joinedAt || null, lastLoginAt: x.lastLogin || null, courses: n[x.code] || 0 });
    const local = ms.filter((x) => plain(x) && (!q || imweb.found(q, [x.code, x.name, x.email], x.phone))).sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
    // shortcut: 아임웹은 쪽마다 받아서, 운영진이 든 쪽은 그만큼 짧고 전체 수는 운영진 수를 뺀 값이에요(운영진이 모두 아임웹 회원일 때 맞아요)
    if (live && !q) { const size = Math.min(100, Math.max(1, Math.round(+sp.get('size')) || 10)), page = Math.max(1, Math.round(+sp.get('page')) || 1), r = await imweb.memberPage(env, store, page, size).catch(() => null); if (r) return { list: r.list.filter(plain).map(row), total: Math.max(0, r.total - (cfg.staff || []).length), page, pages: r.pages }; }
    const more = live && q.length >= 2 ? await imweb.searchMembers(env, store, q).catch(() => []) : [];
    const r = paged(local.concat(more.filter((x) => plain(x) && !local.some((y) => y.code === x.code))), sp, 10);
    return { ...r, list: r.list.map(row) };
  }
  if ((mm = path.match(/^\/admin\/members\/(m[0-9a-zA-Z]{8,40})$/)) && m === 'GET') { // 수강현황 창: 가입일·마지막 접속·강좌별 진도·자료 받음
    const code = mm[1], x = await store.get('members', { code }), info = !me && await imweb.ready(env, store) ? await imweb.getMember(env, store, code).catch(() => null) : null;
    if (!x && !info) bad(404, '회원을 찾지 못했습니다');
    const [es, cs, ls, pr, op, cfg] = await Promise.all([store.list('enrollments', { member_code: code }), store.list('courses'), store.list('lessons'), store.list('progress', { member_code: code }), store.list('material_opens', { member_code: code }), config(store)]);
    const last = (l) => l.filter(Boolean).sort((a, b) => Date.parse(a) - Date.parse(b)).pop() || null, title = (id) => (cs.find((c) => c.id === id) || {}).title || '', liveIds = new Set(cs.filter((c) => !gone(c)).map((c) => c.id));
    const rows = es.filter((e) => liveIds.has(e.course_id) && ['active', 'pending', 'expired'].includes(e.status)).sort((a, b) => (a.created_at < b.created_at ? 1 : -1)).map((e) => {
      const l = counted(ls.filter((y) => y.course_id === e.course_id && y.published)), of = (id) => pr.find((p) => p.lesson_id === id);
      return { id: e.id, courseId: e.course_id, course: title(e.course_id), status: e.status === 'active' && !reserved(e) ? 'expired' : e.status, live: isActive(e), source: e.source, cohort: e.cohort || '', startsAt: e.starts_at, endsAt: e.ends_at, createdAt: e.created_at, percent: pctOf(l, of), doneLessons: l.filter((y) => (of(y.id) || {}).done).length, lessonCount: l.length };
    });
    const mine = new Set(ls.filter((l) => liveIds.has(l.course_id)).map((l) => l.id)), seen = pr.filter((p) => mine.has(p.lesson_id));
    const opens = op.filter((o) => liveIds.has(o.course_id)).sort((a, b) => (a.updated_at < b.updated_at ? 1 : -1)).map((o) => ({ courseId: o.course_id, course: title(o.course_id), title: o.title, at: o.updated_at, times: o.times || 1 }));
    return { code, name: (info || x).name || '', email: (info || x).email || '', phone: (info || x).phone || '', groups: (info || x).groups || [], role: (staffOf(cfg, code) || {}).role || '', joinedAt: (info || {}).joinedAt || null, firstAt: x ? x.created_at : null, lastSeenAt: last([x && x.seen_at, ...seen.map((p) => p.updated_at)]),
      totals: { courses: rows.filter((r) => r.live).length, doneLessons: seen.filter((p) => p.done).length, watched: seen.reduce((s, p) => s + (p.watched || 0), 0), materials: opens.length }, courses: rows, opens };
  }
  if (path === '/admin/members' && m === 'GET') {
    const q = (sp.get('q') || '').trim();
    const local = (await store.list('members')).filter((x) => !q || imweb.found(q, [x.code, x.name, x.email], x.phone)).slice(0, 50);
    // 런런과 같게: 강의실에 아직 안 들어온 회원도 아임웹 회원이면 검색돼요(아임웹이 연결돼 있을 때, 두 글자 이상)
    const more = q.length >= 2 && await imweb.ready(env, store) ? await imweb.searchMembers(env, store, q).catch(() => []) : [];
    return local.concat(more.filter((x) => !local.some((y) => y.code === x.code))).slice(0, 50);
  }
  if (path === '/admin/comments' && m === 'GET') {
    const old = sp.get('deleted') === '1'; // 1 이면 지운 글만(되살리기용)
    const [cs, ls, ms, courses, cfg] = await Promise.all([store.list('comments', {}, { order: 'created_at.desc', limit: sp.has('page') ? 0 : 1000 }), store.list('lessons'), store.list('members'), store.list('courses'), config(store)]);
    const view = (c) => { const l = ls.find((x) => x.id === c.lesson_id) || {}, s = c.member_code ? staffOf(cfg, c.member_code) : null; return { ...c, lesson: l.title, course_id: l.course_id, course: (courses.find((x) => x.id === l.course_id) || {}).title || '', name: c.by_name || (s && s.name) || (ms.find((x) => x.code === c.member_code) || {}).name, role: c.by_role || (s && s.role) || '' }; };
    // 답글은 원래 댓글의 replies 에 오래된 순서로(지운 글 목록에서는 따로따로)
    const rows = cs.filter((c) => !!c.deleted_at === old && (old || !c.parent_id)), kids = (c) => (old ? [] : cs.filter((x) => x.parent_id === c.id && !x.deleted_at).reverse().map(view)), full = (c) => ({ ...view(c), replies: kids(c) });
    if (!sp.has('page')) return rows.slice(0, 200).map(full); // 예전 화면: 최근 200건을 배열로
    // ?page=&size=&kind=qa|comment&course=&state=wait|done|hidden&q=&sort=new|old|wait
    const q = (sp.get('q') || '').toLowerCase(), state = sp.get('state'), done = (c) => !!c.answer || c.replies.length > 0;
    const hit = rows.filter((c) => !sp.get('kind') || c.kind === sp.get('kind')).map(full).filter((c) => (!sp.get('course') || c.course_id === sp.get('course')) && (!state || (state === 'hidden' ? c.hidden : !c.hidden && done(c) === (state === 'done'))) && (!q || [c.body, c.name].some((v) => String(v || '').toLowerCase().includes(q))));
    if (sp.get('sort') === 'old') hit.reverse(); else if (sp.get('sort') === 'wait') hit.sort((a, b) => done(a) - done(b));
    return paged(hit, sp);
  }
  // 답변·답글에 넣을 사진 올릴 자리 / 댓글에 답글 달기(여러 개)
  if ((mm = path.match(/^\/admin\/comments\/([0-9a-fA-F-]{36})\/(image|replies)$/)) && m === 'POST') {
    const x = await store.get('comments', { id: mm[1] }) || bad(404, '글이 없습니다'), dir = 'comments/' + x.lesson_id + '/admin/';
    if (mm[2] === 'image') { const file = dir + uid() + '.' + extOf(body, true); return { file, url: await store.signUpload(file) }; }
    if (x.kind === 'qa' || x.parent_id || x.deleted_at) bad(400, '댓글에만 답글을 달 수 있습니다');
    const row = { id: uid(), lesson_id: x.lesson_id, member_code: null, parent_id: x.id, kind: 'comment', body: txt(body.body, 2000, '내용을 입력해주세요'), answer: null, hidden: false, image_path: picsIn(body.images, dir), by_name: by.name, by_role: by.role, created_at: now() };
    return store.insert('comments', row);
  }
  if ((mm = path.match(/^\/admin\/comments\/([0-9a-fA-F-]{36})$/)) && m === 'PATCH') {
    const patch = pick(body, ['hidden', 'answer']);
    if ('hidden' in patch) patch.hidden = !!patch.hidden;
    const x = await store.get('comments', { id: mm[1] }) || bad(404, '글이 없습니다'), dir = 'comments/' + x.lesson_id + '/admin/';
    if ('answer' in patch) { patch.answer = txt(patch.answer, 2000) || null; Object.assign(patch, patch.answer ? { answer_by: by.name, answer_role: by.role, answer_at: now(), ...('images' in body ? { answer_image: picsIn(body.images, dir) } : {}) } : { answer_by: null, answer_role: null, answer_at: null, answer_image: null }); }
    if ('body' in body) { // 답글 고치기: 관리 화면에서 쓴 답글만(수강생이 쓴 글은 고치지 않아요)
      if (x.member_code || !x.parent_id || (me && (x.by_role !== by.role || x.by_name !== by.name))) bad(403, '관리 화면에서 쓴 답글만 고칠 수 있습니다');
      Object.assign(patch, { body: txt(body.body, 2000, '내용을 입력해주세요'), edited_at: now(), ...('images' in body ? { image_path: picsIn(body.images, dir) } : {}) });
    }
    return (await store.update('comments', { id: mm[1] }, patch))[0] || bad(404, '글이 없습니다');
  }
  if (path === '/admin/imweb' && m === 'GET') {
    const [row, im, courses] = await Promise.all([store.get('settings', { key: 'order_recheck' }), imweb.status(env, store), store.list('courses')]), chk = (row || {}).value || {};
    return { ...im, ...syncState(row, im, courses), checked: chk.checked || 0, failed: chk.failed || 0, held: chk.held || [], authMode: env.LMS_AUTH_MODE || 'off', cohortField: !!env.IMWEB_COHORT_FIELD };
  }
  // 지금 맞추기: { member_code } 한 회원의 주문·그룹 / { groups: true } 모든 회원의 그룹 / 없으면 최근 90일 주문
  if (path === '/admin/sync' && m === 'POST') {
    if (!(await imweb.ready(env, store))) bad(400, '아임웹 연결이 먼저 필요합니다 (주문 연동 기록 › 아임웹 연결)');
    if (over('admin-sync', 10, 60000)) bad(429, '너무 자주 동기화하고 있습니다. 1분 뒤 다시 시도해주세요');
    const code = txt(body.member_code, 60);
    if (code && !(await store.get('members', { code }))) bad(404, '강의실에 들어온 적이 없는 회원입니다');
    try { return code ? await syncMember(env, store, code) : body.groups ? await syncAllGroups(env, store) : await syncAll(env, store); } catch (e) { console.error('손으로 맞추기 실패', e); bad(502, '아임웹이 답하지 않아 맞추지 못했습니다. 잠시 뒤 다시 시도해주세요'); }
  }
  if (path === '/admin/imweb/complete' && m === 'POST') return (await imweb.complete(env, store)) || bad(400, '아임웹 연결이 먼저 필요합니다'); // '연동 완료' 알림 다시 보내기
  if (path === '/admin/imweb/connect' && m === 'POST') { // 사장님이 열 동의 화면 주소(15분 동안만 유효한 서명 포함)
    if (!imweb.configured(env) || !env.IMWEB_REDIRECT_URI) bad(400, '서버에 아임웹 앱 정보(IMWEB_CLIENT_ID 등)가 아직 없습니다');
    return { url: imweb.authorizeUrl(env, await signToken(env, 'imweb-connect', 0.25)) };
  }
  // 공지 관리
  if (/^\/admin\/notices(\/|$)/.test(path)) {
    const cs = (await store.list('courses')).filter((c) => !gone(c)).sort(bySort), limOf = (id) => noticeCohorts(me, id), of = (id) => cs.find((c) => c.id === id);
    const view = (x) => ({ id: x.id, course_id: x.course_id, course: of(x.course_id).title, cohort: x.cohort || '', title: x.title, body: x.body, pinned: x.pinned, author: x.author, created_at: x.created_at, updated_at: x.updated_at, editable: !limOf(x.course_id) || limOf(x.course_id).includes(x.cohort) });
    const cohorts = (c) => ((c.opts || {}).cohorts || []).filter((k) => !limOf(c.id) || limOf(c.id).includes(k));
    const words = (v, max) => { const s = txt(v, max + 1, '제목과 내용을 넣어 주세요.'); return s.length > max ? bad(400, (max > 200 ? '내용은 ' : '제목은 ') + max + '자까지 쓸 수 있습니다') : s; };
    const cohortOf = (c, v) => { const k = txt(v, 30), lim = limOf(c.id); if (k ? !cohorts(c).includes(k) : lim) bad(lim && k ? 403 : 400, lim && k ? '맡은 기수에만 쓸 수 있습니다' : '받는 기수를 골라 주세요.'); return k || null; };
    if (path === '/admin/notices' && m === 'GET') { // ?course=강좌ID&page=. courses: 쓰기 창의 강좌·기수 고르기(whole = '강좌 전체'로 쓸 수 있음)
      const p = paged((await store.list('notices', sp.get('course') ? { course_id: sp.get('course') } : {})).filter((x) => !x.deleted_at && of(x.course_id)).sort(byNotice), sp, 20);
      return { ...p, list: p.list.map(view), courses: cs.map((c) => ({ id: c.id, title: c.title, cohorts: cohorts(c), whole: !limOf(c.id) })) };
    }
    if (path === '/admin/notices' && m === 'POST') {
      if (!body.course_id) bad(400, '강좌를 골라 주세요.');
      const c = of(body.course_id) || bad(me ? 403 : 404, me ? '맡은 강좌가 아닙니다' : '강좌를 찾지 못했습니다');
      const x = await store.insert('notices', { id: uid(), course_id: c.id, cohort: cohortOf(c, body.cohort), title: words(body.title, 200), body: words(body.body, 5000), pinned: !!body.pinned, author: by.name, author_code: me ? me.code : null, created_at: now(), updated_at: now(), deleted_at: null });
      await log(store, 'notice.add', { id: x.id, course: c.id, by: by.name });
      return view(x);
    }
    const k = path.match(/^\/admin\/notices\/([\w-]{36})(\/delete)?$/), old = k && await store.get('notices', { id: k[1] });
    if (k && (k[2] ? m === 'POST' : m === 'PATCH')) {
      if (!old || old.deleted_at || !of(old.course_id)) bad(404, '공지를 찾지 못했습니다');
      if (!view(old).editable) bad(403, '맡은 기수의 공지만 고칠 수 있습니다');
      if (k[2]) { await store.update('notices', { id: old.id }, { deleted_at: now() }); await log(store, 'notice.delete', { id: old.id, course: old.course_id, by: by.name }); return { ok: true }; }
      const patch = { updated_at: now() };
      if ('title' in body) patch.title = words(body.title, 200);
      if ('body' in body) patch.body = words(body.body, 5000);
      if ('pinned' in body) patch.pinned = !!body.pinned;
      if ('cohort' in body && (body.cohort || null) !== old.cohort) patch.cohort = cohortOf(of(old.course_id), body.cohort); // 기수가 강좌에서 빠졌어도 그대로 두면 다른 칸은 고칠 수 있어요
      return view((await store.update('notices', { id: old.id }, patch))[0]);
    }
  }
  // 웨비나 관리(운영자만)
  if (/^\/admin\/webinars(\/|$)/.test(path)) {
    if (path === '/admin/webinars' && m === 'GET') {
      const [ws, as] = await Promise.all([store.list('webinars'), store.list('webinar_applicants')]), on = applied(as);
      return ws.filter((w) => !w.deleted_at).sort((a, b) => Date.parse(b.starts_at) - Date.parse(a.starts_at)).map((w) => { const n = on.filter((a) => a.webinar_id === w.id).length; return { id: w.id, title: w.title, instructor: w.instructor, starts_at: w.starts_at, ends_at: w.ends_at, capacity: w.capacity, applicants: n, state: webinarState(w, n) }; });
    }
    if (path === '/admin/webinars' && m === 'POST') { const w = await store.insert('webinars', { id: uid(), ...webinarIn(body), created_at: now(), deleted_at: null }); await log(store, 'webinar.add', { id: w.id }); return webinarRow(w, 0); }
    if (path === '/admin/webinars/upload' && m === 'POST') { // 썸네일·원페이퍼 올릴 자리: 돌려준 url 로 PUT 한 뒤 file 을 thumb·onepaper 칸에 넣어 저장해요
      const ext = { 'image/jpeg': 'jpg', 'image/png': 'png' }[String(body.type)];
      if (!ext || !(+body.size > 0 && +body.size <= 10485760)) bad(400, 'JPG·PNG 10MB까지 올릴 수 있습니다');
      const file = 'webinars/' + uid() + '.' + ext; return { file, url: await store.signUpload(file) };
    }
    if (path === '/admin/webinars/consent') {
      const vs = await consents(store), cur = vs[vs.length - 1] || null, view = (l, made) => ({ ...(made === undefined ? {} : { created: made }), current: l[l.length - 1] || null, items: (l[l.length - 1] || { items: CONSENTS.map(([key, required, label]) => ({ key, label, summary: '', detail: '', required })) }).items, versions: l.map((v, i) => ({ id: v.id, from: v.from, to: l[i + 1] ? l[i + 1].from : null, items: v.items })).reverse() });
      if (m === 'GET') return view(vs);
      if (m === 'PATCH') {
        const items = CONSENTS.map(([key, required]) => {
          const x = (Array.isArray(body.items) ? body.items : []).find((y) => y && y.key === key) || {}, need = '항목 이름과 전문을 모두 넣어 주세요.';
          if (String(x.label || '').trim().length > 100 || String(x.summary || '').trim().length > 100 || String(x.detail || '').trim().length > 5000) bad(400, '항목 이름·요약은 100자, 전문은 5000자까지 쓸 수 있습니다');
          return { key, label: txt(x.label, 100, need), summary: txt(x.summary, 100), detail: txt(x.detail, 5000, need), required };
        });
        const sig = (l) => JSON.stringify(l.map((x) => [x.key, x.label, x.summary, x.detail])); // DB(jsonb)가 칸 순서를 바꿔 줘도 같은 글은 같게
        if (cur && sig(cur.items) === sig(items)) return view(vs, false);
        const next = vs.concat({ id: uid(), from: now(), items });
        await store.upsert('settings', { key: 'webinar_consent', value: { versions: next }, updated_at: now() }, ['key']);
        await log(store, 'webinar.consent', { version: next[next.length - 1].id });
        return view(next, true);
      }
    }
    const k = path.match(/^\/admin\/webinars\/([\w-]{36})(?:\/(delete|thanks|applicants))?(?:\/(csv|[\w-]{36})(?:\/(cancel|purge))?)?$/), w = k && await store.get('webinars', { id: k[1] });
    if (k && (!w || w.deleted_at)) bad(404, '웨비나를 찾지 못했습니다');
    const rows = w ? (await store.list('webinar_applicants', { webinar_id: w.id })).filter((a) => a.phone) : [], n = applied(rows).length;
    const full1 = async (x) => ({ ...webinarRow(x, n), thumb_url: await picUrl(store, x.thumb), onepaper_url: await picUrl(store, x.onepaper) });
    if (k && !k[2] && !k[3]) {
      if (m === 'GET') return full1(w);
      if (m === 'PATCH') { const r = (await store.update('webinars', { id: w.id }, webinarIn(body, w)))[0]; await log(store, 'webinar.edit', { id: w.id }); return full1(r); }
    }
    if (k && k[2] === 'thanks' && m === 'POST') bad(409, NOT_SENT, { connected: false });
    if (k && k[2] === 'delete' && m === 'POST') { // 신청자 기록(이름·번호·동의)도 함께 지워요
      await store.update('webinar_applicants', { webinar_id: w.id }, BLANK()); await store.update('webinars', { id: w.id }, { deleted_at: now() });
      await log(store, 'webinar.delete', { id: w.id, applicants: rows.length }); return { ok: true };
    }
    if (k && k[2] === 'applicants') {
      const phones = new Set((await store.list('members')).map((x) => digits(x.phone)).filter(Boolean));
      const view = (a) => ({ id: a.id, name: a.name, phone: a.phone, member: phones.has(a.phone), agree: a.agree || {}, consent_version: a.consent_version, created_at: a.created_at, applied_at: a.applied_at, canceled_at: a.canceled_at, attended: a.attended });
      const sorted = rows.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at) || (a.id < b.id ? -1 : 1));
      if (!k[3] && m === 'GET') { // ?q=이름·휴대폰&page=
        const q = (sp.get('q') || '').trim(), num = digits(q), on = applied(rows), p = paged(sorted.filter((a) => !q || a.name.includes(q) || (num && a.phone.includes(num))), sp, 20);
        return { ...p, list: p.list.map(view), summary: { applicants: on.length, members: on.filter((a) => phones.has(a.phone)).length, attended: on.filter((a) => a.attended).length, canceled: rows.length - on.length } };
      }
      if (k[3] === 'csv' && !k[4] && m === 'GET') { // 화면의 saveCsv(name, lines) 에 그대로 넣어요. 받은 기록은 남겨요
        await log(store, 'webinar.csv', { id: w.id, rows: rows.length });
        const t = (v) => (v ? kst(v).slice(0, 16).replace('T', ' ') : ''), yes = (a, key) => ((a.agree || {})[key] ? '동의' : '');
        return { name: '웨비나신청자_' + cleanName(w.title) + '.csv', lines: [['이름', '휴대폰', '회원', '신청 일시', '상태', '참석', ...CONSENTS.map((x) => x[2])], ...sorted.map((a) => [a.name, a.phone, phones.has(a.phone) ? '회원' : '비회원', t(a.created_at), a.canceled_at ? '취소' : '신청', a.attended === true ? '참석' : a.attended === false ? '불참' : '', ...CONSENTS.map((x) => yes(a, x[0]))])] };
      }
      const a = k[3] && rows.find((x) => x.id === k[3]);
      if (k[3] && k[3] !== 'csv') {
        if (!a) bad(404, '신청자를 찾지 못했습니다');
        const save = async (patch) => (await store.update('webinar_applicants', { id: a.id }, patch))[0];
        if (!k[4] && m === 'PATCH') return [true, false, null].includes(body.attended) ? view(await save({ attended: body.attended })) : bad(400, '참석 값이 올바르지 않습니다');
        if (k[4] === 'cancel' && m === 'POST') { const r = await save({ canceled_at: a.canceled_at || now() }); await log(store, 'webinar.cancel', { id: w.id, applicant: a.id }); return view(r); }
        if (k[4] === 'purge' && m === 'POST') { await save(BLANK()); await log(store, 'webinar.purge', { id: w.id, applicant: a.id }); return { ok: true }; }
      }
    }
  }
  // 메시지 관리(운영자만): 설정 저장·미리보기·발송 내역 화면까지. 보내는 자리는 모두 409 와 안내만 돌려줘요
  if (/^\/admin\/messaging(\/|$)/.test(path)) {
    if (path === '/admin/messaging') {
      const keys = MESSAGES.map((x) => x.key), cur = { adminPhones: [], requireSmsAgree: true, enabled: [], fallback: [], ...((await store.get('settings', { key: 'messaging' })) || {}).value }, some = (v) => keys.filter((x) => Array.isArray(v) && v.includes(x));
      const view = (settings) => ({ connected: false, message: NOT_SENT, status: { ready: false, sender: null, kakaoReady: false }, maxPhones: MAX_PHONES, catalog: MESSAGES, settings });
      if (m === 'GET') return view(cur);
      if (m === 'PATCH') {
        if ('adminPhones' in body) {
          const l = [...new Set((Array.isArray(body.adminPhones) ? body.adminPhones : []).map(digits).filter(Boolean))];
          if (l.length > MAX_PHONES) bad(400, '테스트 수신 번호는 ' + MAX_PHONES + '개까지 등록할 수 있습니다'); if (l.some((p) => !PHONE.test(p))) bad(400, '휴대폰 번호를 확인해 주세요.');
          cur.adminPhones = l;
        }
        if ('requireSmsAgree' in body) cur.requireSmsAgree = !!body.requireSmsAgree;
        for (const x of ['enabled', 'fallback']) if (x in body) cur[x] = some(body[x]);
        await store.upsert('settings', { key: 'messaging', value: cur, updated_at: now() }, ['key']); await log(store, 'messaging.edit', { enabled: cur.enabled });
        return view(cur);
      }
    }
    if (path === '/admin/messaging/logs' && m === 'GET') return { connected: false, message: NOT_SENT, summary: { days: 7, total: 0, delivered: 0, failed: 0 }, list: [], total: 0, page: 1, pages: 1 };
    if (path === '/admin/messaging/credit' && m === 'GET') return { connected: false, message: NOT_SENT };
    if (path === '/admin/messaging/test' && m === 'POST') bad(409, NOT_SENT, { connected: false });
  }
  // 점검용: 최근 주문을 아임웹에서 받아 '상태 값·상품 번호·우리가 읽은 결과'만 보여 줘요(이름·연락처는 안 내려가요). ?member=회원코드 를 주면 그 회원 것만
  if (path === '/admin/order-check' && m === 'GET') {
    const sp = new URL(req.url).searchParams, q = { page: 1, limit: 50 };
    for (const k of ['startCancelRequestTime', 'startReturnRequestTime', 'orderSectionStatus', 'paymentStatus']) if (sp.get(k)) q[k] = sp.get(k);
      if (sp.get('member')) q.memberCode = sp.get('member'); else if (Object.keys(q).length === 2) q.startWtime = new Date(Date.now() - 90 * 864e5).toISOString();
    if (sp.get('unit')) q.unitCode = sp.get('unit');
    const r = await imweb.probe(env, store, '/orders?' + new URLSearchParams(q)), d = r.body && (r.body.data !== undefined ? r.body.data : r.body), list = (d && d.list) || [];
    return { status: r.status, error: list.length ? undefined : r.body, total: d && (d.totalCount || d.totalPage), keys: list[0] ? Object.keys(list[0]) : [],
      orders: list.map((o) => { const s = imweb.shape(o, env.IMWEB_COHORT_FIELD) || {}; return { orderNo: o.orderNo, hasMember: !!o.memberCode, orderStatus: o.orderStatus, total: o.totalPrice, pay: [].concat(o.payments || []).map((p) => p.paymentStatus + '/' + (p.method || p.payType || '')), secs: (o.sections || []).map((x) => ({ st: x.orderSectionStatus, itemKeys: Object.keys(((x.sectionItems || [])[0]) || {}), prodKeys: Object.keys((((x.sectionItems || [])[0]) || {}).productInfo || {}) })), read: { productNos: s.productNos, options: s.options, paid: s.paid, unsure: s.unsure, canceled: s.canceled } }; }) };
  }
  if (path.startsWith('/admin/crm')) return crm.admin(store, env, path, m, body, sp);
  if (path === '/admin/events' && m === 'GET') { // 주문번호로 이어진 회원·강좌 이름을 붙여요(기록 자체에는 개인 정보를 남기지 않아요)
    const [evs, es, ms, cs] = await Promise.all([store.list('order_events', {}, { order: 'created_at.desc', limit: 100 }), store.list('enrollments', { source: 'order' }), store.list('members'), store.list('courses')]);
    return evs.map((ev) => { const no = String((ev.payload || {}).orderNo || ''), mine = no ? es.filter((e) => e.order_no === no) : []; return { ...ev, orderNo: no, name: mine.length ? (ms.find((x) => x.code === mine[0].member_code) || {}).name || '' : '', course: mine.map((e) => (cs.find((c) => c.id === e.course_id) || {}).title).filter(Boolean).join(', ') }; });
  }
  bad(404, '없는 주소입니다');
}

// ── 들어오는 요청 ──────────────────────────────────────────
export async function handle(req, env, store) {
  env = await withOrigins(env, store);
  const headers = cors(env, req);
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  try {
    const url = new URL(req.url);
    const path = url.pathname.replace(/^.*?(?=\/(auth|student|admin|public|webhooks|cron|oauth|health)(\/|$))/, '');
    // 본문: 크기 상한(관리자 1.5MB — 500KB 로고·직인 두 장이 함께 들어가게, 수강생 256KB, 그 밖 64KB)을 넘으면 거절하고, JSON 객체가 아니면 빈 값으로 다뤄요
    let body = {};
    if (/POST|PATCH/.test(req.method)) {
      const max = path.startsWith('/admin/') ? 1572864 : path.startsWith('/student/') ? 262144 : 65536;
      const big = +req.headers.get('content-length') > max, raw = big ? '' : await req.text();
      if (big || raw.length > max) bad(413, '보낸 내용이 너무 큽니다');
      try { body = JSON.parse(raw); } catch (e) { /* 깨진 JSON 은 빈 값 */ }
      if (!body || typeof body !== 'object' || Array.isArray(body)) body = {};
    }
    const bearer = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
    // 보낸 곳: Cloudflare 가 붙이는 값(손님이 못 바꿔요)을 먼저 써요. 없을 때 쓰는 x-forwarded-for 첫 값은 손님이 꾸밀 수 있어, 암호·신청에는 주소와 상관없는 한도를 하나 더 둬요
    const ip = (req.headers.get('cf-connecting-ip') || (req.headers.get('x-forwarded-for') || '').split(',')[0]).trim();
    const out = (d, s) => json(d, s, headers);

    if (path === '/health') return out({ ok: true, v: env.LMS_VERSION || VERSION });

    // 0) 아임웹 연결 동의 뒤 돌아오는 주소 — 관리자 화면이 만든 서명(state)이 있어야만 받아요
    if (path === '/oauth/imweb/callback') {
      const ok = (await readToken(env, url.searchParams.get('state'))) === 'imweb-connect' && url.searchParams.get('code');
      let msg = '연결하지 못했습니다. 관리자 화면에서 [아임웹 연결]을 다시 눌러주세요.';
      if (ok) try { await imweb.connect(env, store, url.searchParams.get('code')); msg = '아임웹 연결이 끝났습니다. 이 창은 닫아도 됩니다.'; } catch (e) { msg = '연결하지 못했습니다: ' + e.message; }
      return new Response(msg, { status: ok ? 200 : 400, headers: { 'content-type': 'text/plain; charset=utf-8' } });
    }

    // 1) 로그인 회원 확인 → 세션 토큰
    if (path === '/auth/session' && req.method === 'POST') {
      const code = String(body.memberCode || ''), old = MEMBER_RE.test(code) ? await store.get('members', { code }) : null;
      // 틀린 회원 코드를 거듭 보내는 것 막기: 한 곳(IP)의 '실패'만 세어 1분에 20번. 맞게 들어온 사람은 세지 않고, 막힌 동안에도 강의실에 왔던 회원은 들어와요(교육장처럼 한 인터넷을 여럿이 쓸 때)
      const tries = 'auth:' + ip, wrong = (...x) => { if (ip) over(tries, 19, 60000); bad(...x); };
      if (code && !old && ip && over(tries, 19, 60000, true)) bad(429, '잘못된 요청이 너무 많았어요. 1분 뒤에 다시 시도해 주세요');
      if (!MEMBER_RE.test(code)) (code ? wrong : bad)(401, '로그인이 필요해요');
      // 본인 확인(LMS_AUTH_MODE 를 넣었을 때만): 화면이 보낸 회원 코드가 정말 그 사람인지 로그인 증표(proof)로 확인해요. 안 넣으면 아래의 회원 조회만 해요
      let proved = '';
      if (env.LMS_AUTH_MODE) {
        if (typeof env.verifyMember !== 'function') bad(503, '본인 확인을 준비하고 있어요. 조금 뒤에 다시 시도해 주세요');
        const v = await Promise.resolve(env.verifyMember(req, body.proof)).catch((e) => { console.error('본인 확인 실패', e); bad(503, '본인 확인이 잠시 안 돼요. 조금 뒤에 다시 시도해 주세요'); });
        if (env.LMS_AUTH_MODE === 'imweb-email' && v && v.confirmedEmail) proved = v.confirmedEmail;
        else if (!v || v !== code) (body.proof ? wrong : bad)(401, '본인 확인이 필요해요', { auth: env.LMS_AUTH_MODE }); // 증표 없이 온 첫 요청은 정상 순서라 세지 않아요
      }
      // 아임웹 API 로 실제 회원인지 서버가 직접 확인해요. 아임웹이 연결되지 않았으면 로그인을 받지 않아요(시험 서버만 DEV_LOGIN=1 로 형식만 봐요)
      let info = null, down = false;
      if (await imweb.ready(env, store)) {
        try { info = await imweb.getMember(env, store, code); } catch (e) { down = true; console.error('아임웹 회원 확인 실패', e); }
        if (!down && !info) wrong(401, '회원을 확인하지 못했어요');
        if (down && (!old || proved)) bad(503, '회원 확인이 잠시 안 돼요. 조금 뒤에 다시 시도해 주세요'); // 아임웹 장애: 이미 강의실에 들어왔던 회원은 그대로 들여보내고 주문 맞추기만 건너뛰어요
      } else if (env.DEV_LOGIN !== '1') bad(503, '강의실을 준비하고 있어요. 조금 뒤에 다시 시도해 주세요');
      // 확인한 이메일이 아임웹에 가입한 이메일과 같아야 해요. 운영진은 권한이 커서 이메일만으로는 들여보내지 않아요(Supabase 계정에 회원 코드를 이어 둬야 함)
      if (proved && (!info || String(info.email || '').trim().toLowerCase() !== proved || staffOf(await config(store), code))) wrong(403, '시니어퓨처에 가입한 이메일로 확인해 주세요. 운영진 계정은 관리자에게 연결을 요청해 주세요', { auth: env.LMS_AUTH_MODE });
      // 이름·연락처는 아임웹이 준 값만 써요(화면이 보낸 name 은 시험 서버에서 새 회원을 만들 때만)
      const row = info ? { name: info.name || null, email: info.email || null, phone: info.phone || null, groups: info.groups || [] } : old ? null : { name: txt(body.name, 40) || null, email: null, phone: null };
      if (row) await store.upsert('members', { code, ...row, seen_at: now(), created_at: now() }, ['code']);
      else await store.update('members', { code }, { seen_at: now() }); // 마지막 접속
      await resync(env, store, code, true, down);
      return out({ token: await signToken(env, code), name: (info && info.name) || (old && old.name) || (row && row.name) || '' });
    }

    // 2) 아임웹 주문 웹훅 — 받은 내용은 믿지 않고, 주문 번호로 아임웹에 다시 물어봐요
    // 보낸 곳은 두 가지로 확인해요: ① 서버에 WEBHOOK_SECRET 을 넣으면 주소 뒤 ?key= 가 맞는 요청만 받고 ② 아임웹이 '있는 주문'이라고 답한 것만 처리·기록해요(가짜 알림은 한 줄도 안 남아요)
    // 저장하는 것은 주문 번호·이벤트 이름뿐이에요. 확인하지 못하면 503 → 아임웹이 다시 보내고, 못 받아도 5분 점검이 채워요
    // shortcut: 아임웹 웹훅 서명 확인은 승인 앱이 된 뒤에(지금은 테스트 연동이라 실제 웹훅이 오지 않아요)
    if (path === '/webhooks/imweb' && req.method === 'POST') {
      if (env.WEBHOOK_SECRET && !same(url.searchParams.get('key'), env.WEBHOOK_SECRET)) bad(401, '권한이 없어요');
      const orderNo = imweb.orderNoOf(body);
      if (!/^[\w-]{1,40}$/.test(orderNo)) return out({ ok: true, skipped: true });
      if (over('webhook', 120, 60000) || over('webhook:' + orderNo, 10, 60000)) return out({ ok: false }, 429);
      let result = '';
      try {
        const order = await imweb.ready(env, store) ? await imweb.getOrder(env, store, orderNo) : null;
        if (order && order.orderNo === orderNo) { const ctx = await orderCtx(store); result = await syncOrder(env, store, order, ctx); await noteHolds(store, new Set([orderNo]), /보류/.test(result) ? [orderNo + ': ' + result] : [], ctx.unset); }
      } catch (e) { console.error('웹훅 처리 실패', e); result = ''; }
      if (!result) return out({ ok: false }, 503);
      await store.insert('order_events', { id: uid(), payload: { orderNo, event: txt(body.eventName || body.event, 60), via: 'webhook' }, result, created_at: now() });
      return out({ ok: true });
    }

    // 3) 정기 점검(30초마다 { quick:true } 로 호출 — 새 주문·취소만 보고, 전체 확인한 지 5분이 다 되면 전체): 빠진 주문 채우기 + 기간 끝난 수강 닫기
    if (path === '/cron/sync' && req.method === 'POST') {
      if (!env.CRON_SECRET || !same(bearer, env.CRON_SECRET)) bad(401, '권한이 없어요');
      // 전체 점검은 시작한 때를 먼저 적고 해요 — 5분 안에 시작한 것이 있으면(아직 도는 중이거나 실패했어도) 겹쳐 돌지 않고 빠른 점검만 해요
      const t0 = Date.now(), res = { expired: 0, orders: [] }, quick = !(await recheck(store, (v) => (body.quick === true && Date.now() - Date.parse(v.startedAt || v.completedAt || 0) < 285000 ? null : { ...v, startedAt: now() })));
      if (!quick) for (const e of await store.list('enrollments', { status: 'active' })) {
        if (!reserved(e)) { await store.update('enrollments', { id: e.id }, { status: 'expired' }); res.expired++; }
      }
      // 아임웹이 답하지 않아도 점검은 200 으로 끝나고 error 에 까닭이 남아요
      const run = (q) => syncAll(env, store, q).catch((e) => { console.error('정기 점검 실패', e); return { error: String(e.message).slice(0, 200) }; });
      Object.assign(res, await run(quick));
      // 전체 점검이 다 끝나지 못했으면 까닭을 적고, 새 결제·환불은 빠른 점검으로 이어서 맞춰요
      if (!quick && res.error) { await recheck(store, (v) => ({ ...v, error: res.error })); const r = await run(true); res.orders = res.orders.concat(r.orders || []); }
      // 유료 Vimeo 면 강의에 쓰는 영상을 저절로 우리 사이트 전용으로 잠가요(결제한 뒤 5분 안에. 무료면 그대로 둬요)
      if (!quick && vimeo.configured(env)) try { if (!(await vimeo.account(env)).free) res.locked = (await lockVideos(env, store, new Set((await store.list('lessons')).map((l) => l.vimeo_id).filter(Boolean)), true)).locked; } catch (e) { console.error('영상 잠금 실패', e); }
      // 처리 중에 붙인 영상: 처리가 끝나면 길이·썸네일을 채워요(한 번에 10개까지)
      if (!quick && vimeo.configured(env)) try { for (const l of (await store.list('lessons')).filter((x) => x.vimeo_id && !x.duration && !x.deleted_at).slice(0, 10)) { if (Date.now() - t0 > 60000) break; const v = await fillVideo(env, { vimeo_id: l.vimeo_id }, l); if (v.duration) { await store.update('lessons', { id: l.id }, v); await settle(store, { ...l, ...v }); } } } catch (e) { console.error('영상 길이 채우기 실패', e); }
      return out(res);
    }

    // 고객 관리가 아임웹에서 제대로 읽는지 숫자로만 확인해요(정기 점검과 같은 비밀번호)
    if (path === '/cron/crm-check' && req.method === 'POST') { if (!env.CRON_SECRET || !same(bearer, env.CRON_SECRET)) bad(401, '권한이 없어요'); return out(await crm.check(env, store)); }

    // 3-1) 웨비나 신청 카드(로그인 없음): 허용 도메인에서 온 요청만. 입장 링크·채팅방·비밀번호·완주 코드·신청자 수는 내려 주지 않아요
    const web = path.match(/^\/public\/webinars\/([\w-]{36})(\/apply)?$/);
    if (web && req.method === (web[2] ? 'POST' : 'GET')) {
      const from = req.headers.get('origin'); if (from ? !allowed(env).includes(from) : web[2]) bad(403, '이 사이트에서는 신청할 수 없어요'); // 같은 사이트 안의 GET 은 브라우저가 origin 을 안 붙여요
      if (web[2] ? ip && over('apply:' + ip, 20, 600000) : ip && over('webinar:' + ip, 60, 60000)) bad(429, '잠시 뒤 다시 시도해 주세요.');
      const w = await store.get('webinars', { id: web[1] }); if (!w || w.deleted_at) bad(404, '웨비나를 찾지 못했어요');
      const vs = await consents(store), cur = vs[vs.length - 1], n = w.capacity > 0 ? applied(await store.list('webinar_applicants', { webinar_id: w.id })).length : 0, state = webinarState(w, n), o = w.opts || {};
      if (!web[2]) return out({ id: w.id, title: w.title, subtitle: o.subtitle || '', category: o.category || '', place: o.place || '', instructor: w.instructor, startsAt: w.starts_at, endsAt: w.ends_at, thumb: await picUrl(store, w.thumb), onepaper: await picUrl(store, w.onepaper), infoUrl: o.info_url || '', ready: !!cur, state, isOpen: !!cur && state === 'open', consent: cur ? { version: cur.id, items: cur.items } : null });
      // 정원·마감은 번호를 보기 전에 확인하고, 이미 신청한 번호에도 새 신청과 똑같이 답해요 — 누가 신청했는지 밖에서 알 수 없게
      // shortcut: 정원은 넣기 전에 한 번만 세요. 마지막 자리에 여러 명이 같은 순간에 오면 한두 명 넘을 수 있어요 — 꼭 막아야 하면 enroll_capacity 같은 트리거로
      if (!cur) bad(409, '신청 준비 중입니다. 잠시 뒤 다시 확인해 주세요.');
      if (state !== 'open') bad(409, '신청이 마감되었습니다.');
      const name = String(body.name || '').replace(/\s+/g, ' ').trim(), phone = digits(body.phone), agree = body.agree && typeof body.agree === 'object' ? body.agree : {};
      if (name.length < 2 || name.length > 50) bad(400, '이름을 두 글자 이상 입력해 주세요.');
      if (!PHONE.test(phone)) bad(400, '휴대전화 번호를 확인해 주세요.');
      if (body.consentVersion !== cur.id) bad(409, '동의 내용이 바뀌었어요. 화면을 새로 고친 뒤 다시 확인해 주세요.');
      const miss = cur.items.find((x) => x.required && agree[x.key] !== true); if (miss) bad(400, '필수 항목 「' + miss.label + '」에 동의해 주세요.');
      if (over('apply', 300, 60000)) bad(429, '잠시 뒤 다시 시도해 주세요.'); // 전체 한도는 내용이 맞는 신청만 세요(틀린 요청을 퍼부어 진짜 신청을 막지 못하게)
      const row = { name, agree: Object.fromEntries(cur.items.map((x) => [x.key, agree[x.key] === true])), consent_version: cur.id, applied_at: now() };
      try { await store.insert('webinar_applicants', { id: uid(), webinar_id: w.id, phone, ...row, attended: null, canceled_at: null, created_at: now() }); } catch (e) {
        if (!e.dup) throw e; // 이미 신청한 번호: 취소했으면 되살리되, 번호 주인인지 알 수 없으니 이름·동의는 처음 것을 그대로 둬요
        await store.update('webinar_applicants', { webinar_id: w.id, phone }, { applied_at: row.applied_at, canceled_at: null });
      }
      return out({ ok: true, message: '신청이 완료되었습니다.' });
    }

    // 4) 관리자. 암호를 1분에 10번 넘게 틀린 곳(IP)은 1분 동안 받지 않아요. 주소를 바꿔 가며 틀려도 모두 합쳐 1분에 300번까지(전에 맞게 들어온 주소는 그동안에도 들어와요)
    if (path.startsWith('/admin/')) {
      if (over('admin:' + ip, 10, 60000, true) || (!adminIps.has(ip) && over('admin', 300, 60000, true))) bad(429, '암호를 여러 번 틀렸습니다. 1분 뒤에 다시 시도해주세요');
      if (!env.ADMIN_TOKEN || !same(bearer, env.ADMIN_TOKEN)) {
        // rules.teacherAdmin 을 켜면 강사 회원의 강의실 토큰으로도 들어와요(기본 꺼짐). 회원 코드만으로는 본인인지 알 수 없어서, 본인 확인(LMS_AUTH_MODE)을 켠 서버에서만 열어요(시험 서버 DEV_LOGIN 은 예외)
        const code = await readToken(env, bearer), cfg = code && MEMBER_RE.test(code) ? await config(store) : null, staff = cfg && rulesOf(cfg).teacherAdmin ? staffIn(cfg, code) : null;
        const ta = !!staff && staff.role === 'ta' && dutyIds(staff).length > 0; if (ta) staff.all = false; // 조교: 맡은 강좌의 공지만(모든 강의 열람을 켜도 쓰기는 맡은 강좌에만)
        if (!staff || (staff.role !== 'instructor' && !ta)) { if (bearer) { over('admin:' + ip, 10, 60000); over('admin', 300, 60000); } bad(401, '관리자 로그인이 필요합니다'); }
        if (!env.LMS_AUTH_MODE && env.DEV_LOGIN !== '1') bad(403, '강사 로그인은 본인 확인을 켠 뒤에 쓸 수 있습니다');
        const what = req.method + ' ' + path; if (!(ta ? TA_CAN : TEACHER_CAN.concat(NOTICES, onlyCohorts(staff) ? [] : TEACHER_COURSE, staff.all ? TEACHER_ALL : [])).some((r) => r.test(what))) bad(403, '운영자만 할 수 있습니다');
        const me = { code, staff, store, name: staff.name || ((await store.get('members', { code })) || {}).name || (ta ? '조교' : '강사') };
        return out(await admin(await teacherStore(store, me), env, req, path, body, me));
      }
      if (adminIps.size < 1000) adminIps.add(ip);
      return out(await admin(store, env, req, path, body));
    }
    // 5) 수강생
    if (path.startsWith('/student/')) {
      // 구매 전 문구: 강좌와 이어진 상품 화면에서만, 관리자가 적어 둔 때만(비어 있거나 상품 버튼 바꾸기를 끄면 원래 버튼 글자)
      const beforeText = async (cfg, no) => { const c = cfg.productButton !== false && cfg.productBefore && no > 0 && no < 2147483648 ? courseOf(await store.list('courses', { product_no: no }), no) : null; return c && isOpen(c) ? cfg.productBefore : ''; };
      if (path === '/student/config' && !bearer) { const cfg = await config(store), no = Math.round(+url.searchParams.get('product')); return out({ theme: cfg.theme || {}, auth: env.LMS_AUTH_MODE || '', ...(no > 0 ? { before: await beforeText(cfg, no) } : {}) }); } // 로그인 전 화면에도 테마를 입혀요
      if (!bearer && req.method === 'GET') { const v = await guestView(store, path); if (v) return out(v); }
      const code = await readToken(env, bearer);
      if (!code || !MEMBER_RE.test(code)) bad(401, '로그인이 필요해요'); // 회원 코드로 만든 토큰만(아임웹 연결용 서명 같은 다른 용도의 토큰은 안 받아요)
      let [cfg, meRow, my] = await Promise.all([config(store), store.get('members', { code }), store.list('enrollments', { member_code: code })]); // my: 내 수강 줄
      const rules = rulesOf(cfg), who = { staff: staffIn(cfg, code), groups: ((meRow && meRow.groups) || []).concat(ownGroups(cfg, code)) };
      const access = async (courseId) => canStaff(who, courseId) || my.some((e) => e.course_id === courseId && isActive(e));
      // 볼 수 있는 강좌(강좌·강의·진도·댓글·과제·시험·자료가 모두 이 기준): 지운 강좌는 누구에게도 안 보이고, 비공개·예약 전 강좌는 운영진만 미리 봐요. 비공개로 바꾼 강좌도 이미 수강 중인 사람은 계속 봐요(예약 공개 전이면 막아요)
      const vis = (c) => !gone(c) && (canStaff(who, c.id) || isOpen(c) || (!c.published && !(Date.parse(c.open_at) > Date.now()) && my.some((e) => e.course_id === c.id && isActive(e))));
      // 강좌 목록·상세·상품 화면은 아직 열리지 않은(예약 공개 전) 강좌라도 이미 산 사람에게 '개강 예정'으로 보여 줘요. 강의·과제는 그대로 잠겨 있어요
      const holds = (c) => !gone(c) && my.some((e) => e.course_id === c.id && (reserved(e) || e.status === 'pending')), visMine = (c) => vis(c) || holds(c);
      // 이 강좌를 아직 못 보는 사람이면 주문을 한 번 더 맞춰요(결제하고 돌아온 탭에서 구매 버튼이 그대로 보이지 않게. 1분에 한 번만)
      const fresh = async (c) => { if (c && !holds(c) && !canStaff(who, c.id)) { await resync(env, store, code); my = await store.list('enrollments', { member_code: code }); } };
      // 그룹 공개 강좌는 그 그룹 회원과 이미 수강 중인 사람에게만(그 밖의 회원에게는 소개와 강의 제목만 — groupLocked)
      const seen = (c, v) => (canStaff(who, c.id) || groupOk(c, who) || !!(v && (v.enrolled || v.startsAt)));
      // 강의 하나를 열 때의 공통 확인: 공개된 강의 + 볼 수 있는 강좌(+ 그룹 공개 강좌는 그룹 회원·수강생만). peek: 산 사람에게 '개강 예정' 잠김 안내를 하려고 부를 때(강의실에서 강의를 누름)
      const openLesson = async (id, peek) => {
        const l = isId(id) ? await store.get('lessons', { id }) : null, c = l && l.published ? await store.get('courses', { id: l.course_id }) : null;
        if (!c || (!(peek && holds(c)) && (!vis(c) || (!groupOk(c, who) && !(await access(c.id)))))) bad(404, '강의를 찾지 못했어요');
        return { l, c };
      };
      // 순차 수강: 앞 강의를 끝내야 열려요(운영진 제외)
      const seqLocked = async (l, c) => {
        if (optsOf(c).mode !== 'seq' || canStaff(who, c.id)) return false;
        const [ls, pr] = await Promise.all([pubLessons(store, c.id), store.list('progress', { member_code: code })]);
        const must = counted(ls);
        return ls.slice(0, ls.findIndex((x) => x.id === l.id)).some((x) => must.includes(x) && !pr.some((p) => p.lesson_id === x.id && p.done));
      };
      // 강의의 댓글·질문·사진을 볼 때의 공통 확인: 수강생(또는 맛보기 강의) + 순차 수강에서 열린 강의. 쓰기는 수강생만(write)
      const openTalk = async (id, write) => {
        const { l, c } = await openLesson(id);
        if (!(await access(c.id)) && (write || !(await isFree(store, l, c)))) bad(403, '수강 등록이 필요합니다');
        if (await seqLocked(l, c)) bad(403, '앞 강의를 먼저 끝내 주세요', { seq: true, id: c.id, courseTitle: c.title });
        return { l, c };
      };
      // 질문은 쓴 사람과 운영진만, 댓글은 모두에게(런런과 같게). 숨기거나 지운 글은 안 보여요
      const talkOk = (x, courseId) => !x.hidden && !x.deleted_at && (x.kind !== 'qa' || x.member_code === code || canStaff(who, courseId));
      // 글 길이: 댓글·답글 100자, 질문 2000자. 예전에 길게 쓴 댓글은 그 길이까지는 고칠 수 있어요
      const talkText = (v, qa, was) => { const s = String(v || '').trim(), max = qa ? 2000 : Math.max(100, String(was || '').length); if (!s) bad(400, '내용을 적어 주세요'); if (s.length > max) bad(400, (qa ? '질문은 2000자' : '댓글은 100자') + '까지 적을 수 있어요'); return s; };
      const photoDir = async (lessonId) => 'comments/' + lessonId + '/' + await hmac(env.SESSION_SECRET, 'comment:' + lessonId + ':' + code) + '/'; // 내가 이 강의에 올린 사진 자리(회원 코드가 주소에 드러나지 않게)
      let mm;
      if (path === '/student/config') return out({ theme: cfg.theme || {}, teach: !!who.staff && who.staff.role !== 'ta', teacherAdmin: !!who.staff && (who.staff.role === 'instructor' || (who.staff.role === 'ta' && dutyIds(who.staff).length > 0)) && rules.teacherAdmin && !!(env.LMS_AUTH_MODE || env.DEV_LOGIN === '1') }); // teacherAdmin: 이 토큰으로 관리 화면에 들어갈 수 있는 강사(조교는 공지 관리만)
      if ((mm = path.match(/^\/student\/courses\/([0-9a-fA-F-]{36})\/notices$/)) && req.method === 'GET') { // 강좌 공지: 수강 중인 사람과 운영진만. 기수 공지는 그 기수에게만
        const c = await store.get('courses', { id: mm[1] });
        if (!c || !vis(c)) bad(404, '강좌를 찾지 못했어요');
        if (!(await access(c.id))) bad(403, '수강 등록이 필요합니다');
        const mine = my.filter((e) => e.course_id === c.id && isActive(e)).map((e) => e.cohort), to = (x) => !x.cohort || mine.includes(x.cohort) || (canStaff(who, c.id) && noticeFor(who, x));
        return out((await store.list('notices', { course_id: c.id })).filter((x) => !x.deleted_at && to(x)).sort(byNotice).map((x) => ({ id: x.id, title: x.title, body: x.body, pinned: x.pinned, author: x.author, cohort: x.cohort || '', at: x.created_at })));
      }
      // 강의 관리(강사·조교): 관리자 암호 없이 회원 로그인만으로, 맡은 강좌의 과제 확인과 수강생 진도만 봐요. 이메일·전화는 내려 주지 않아요
      // shortcut: 세션은 화면이 보낸 회원 코드를 아임웹 회원 조회로만 확인해요(본인 증명 아님). 강사 회원 코드를 아는 사람은 이 화면을 볼 수 있으니, 아임웹 로그인(OAuth) 확인을 붙이면 그때 바꿔요
      if (path.startsWith('/student/teach')) {
        if (!who.staff || who.staff.role === 'ta') bad(403, '강사·관리자만 볼 수 있어요');
        // 기수만 맡은 강좌에서는 그 기수 수강생만 보여요(강좌를 맡은 강사·관리자는 전체 기수)
        const limOf = (id) => cohortLimit(who.staff, id), inLim = (e) => isActive(e) && (!limOf(e.course_id) || limOf(e.course_id).includes(e.cohort));
        const mineA = async (aid, member) => { const a = await store.get('assignments', { id: aid }); if (!a || a.deleted_at || !canStaff(who, a.course_id)) bad(403, '맡은 강좌의 과제가 아니에요'); if (limOf(a.course_id) && !(await store.list('enrollments', { member_code: member, course_id: a.course_id })).some(inLim)) bad(403, '맡은 기수의 수강생이 아니에요'); return a; };
        if (path === '/student/teach') {
          const [cs, as, ss, es, ls, pr, ms] = await Promise.all(['courses', 'assignments', 'submissions', 'enrollments', 'lessons', 'progress', 'members'].map((t) => store.list(t)));
          const nm = Object.fromEntries(ms.map((x) => [x.code, x.name || '']));
          return out(cs.filter((c) => canStaff(who, c.id) && !gone(c)).sort(bySort).map((c) => {
            const pub = counted(ls.filter((l) => l.course_id === c.id && l.published)), ta = as.filter((a) => a.course_id === c.id && !a.deleted_at), mineE = es.filter((e) => e.course_id === c.id && inLim(e));
            return { id: c.id, title: c.title,
              students: mineE.map((e) => { const mine = pr.filter((p) => p.member_code === e.member_code && pub.some((l) => l.id === p.lesson_id)); return { name: nm[e.member_code] || '', cohort: e.cohort || '', percent: pctOf(pub, (id) => mine.find((p) => p.lesson_id === id)), lastSeen: mine.map((p) => p.updated_at).sort().pop() || null }; }),
              submissions: ss.filter((s) => ta.some((a) => a.id === s.assignment_id) && (!limOf(c.id) || mineE.some((e) => e.member_code === s.member_code))).sort((a, b) => (a.updated_at < b.updated_at ? 1 : -1)).slice(0, 200).map((s) => { const a = ta.find((x) => x.id === s.assignment_id); return { key: a.id + '/' + s.member_code, name: nm[s.member_code] || '', assignment: a.title, status: s.status, score: s.score == null ? null : s.score, ...gradeView(s, a), body: s.body || '', ...linksOf(s), kind: a.kind || 'text', files: String(s.file || '').split('\n').filter(Boolean), answers: s.answers || null, feedback: s.feedback || '', late: !!s.late, at: s.updated_at }; }) };
          }));
        }
        if ((mm = path.match(/^\/student\/teach\/submissions\/([0-9a-fA-F-]{36})\/(\w+)$/)) && req.method === 'POST') {
          await mineA(mm[1], mm[2]);
          const r = await gradeSub(store, mm[1], mm[2], body);
          await log(store, 'submission.grade', { by: code, assignment: mm[1], member: mm[2], status: r.status });
          return out({ ok: true, status: r.status });
        }
        if (path === '/student/teach/file') { // 과제 파일 보기(10분짜리 주소): 맡은 강좌의 과제에 올라온 파일만
          const p = url.searchParams.get('path') || '', k = p.match(/^tasks\/([0-9a-fA-F-]{36})\/(\w+)\/[\w-]+\.\w+$/);
          if (!k) bad(400, '파일 주소가 올바르지 않아요');
          await mineA(k[1], k[2]);
          return out({ url: await store.signDownload(p, cleanName(url.searchParams.get('name'))) });
        }
      }
      if (path === '/student/sync' && req.method === 'POST') { // [결제했는데 안 보여요 — 다시 확인]: 이 회원의 주문·그룹을 바로 다시 맞춰요(1분에 6번까지)
        if (over('sync:' + code, 6, 60000)) bad(429, '잠시 뒤에 다시 눌러 주세요');
        if (!(await resync(env, store, code, true))) bad(503, '지금 결제를 확인하지 못했어요. 잠시 뒤 다시 눌러 주세요');
        const [holds, rows] = await Promise.all([paidHolds(store, code), store.list('enrollments', { member_code: code })]);
        return out({ ok: true, paidHold: holds.map((x) => holdText(holds, x.courseId, rows.filter((e) => e.course_id === x.courseId))).find(Boolean) || '' });
      }
      if ((mm = path.match(/^\/student\/product\/(\d+)$/))) { // 상품 화면: 이 상품의 강좌를 수강 중이면 구매 대신 [수강하기]
        const c = courseOf(await store.list('courses', { product_no: +mm[1] }), +mm[1]);
        await fresh(c);
        // 비공개·예약 공개 전 강좌도 산 사람의 줄은 찾아요. pending·startsAt: 승인 대기·개강 전이면 화면이 구매 버튼 대신 그 안내를 보여 줘요(두 번 결제하지 않게)
        const mine = c ? my.filter((e) => e.course_id === c.id) : [], soon = !!c && Date.parse(c.open_at) > Date.now(), wait = mine.find((e) => reserved(e) && (soon || !isActive(e)));
        return out({ button: cfg.productButton !== false && !soon && mine.some(isActive), pending: mine.some((e) => e.status === 'pending'), paidHold: c ? holdText(await paidHolds(store, code), c.id, mine) : '', startsAt: wait ? laterOf(wait.starts_at, soon && c.open_at) : null, courseId: c && (isOpen(c) || holds(c)) ? c.id : null, text: cfg.productText || '', before: await beforeText(cfg, +mm[1]) });
      }
      if ((mm = path.match(/^\/student\/courses\/([0-9a-fA-F-]{36})\/apply$/)) && req.method === 'POST') {
        const c = await store.get('courses', { id: mm[1] });
        if (!c || !isOpen(c) || !canApply(c)) bad(404, '신청을 받는 강좌가 아니에요');
        const rows = await store.list('enrollments', { member_code: code, course_id: c.id });
        await expireStale(store, rows);
        if (rows.some((e) => reserved(e) || e.status === 'pending')) bad(409, '이미 신청했어요');
        if (c.capacity > 0 && (await store.list('enrollments', { course_id: c.id })).filter(reserved).length >= c.capacity) bad(409, '정원이 모두 찼어요');
        if (!(await addEnroll(store, { member_code: code, course_id: c.id, status: 'pending', source: 'apply', cohort: c.cohort || null }))) bad(409, '이미 신청했어요');
        return out({ ok: true });
      }
      if (path === '/student/courses' || path === '/student/me/courses') {
        await resync(env, store, code); // 열어 둔 탭에서도 결제·그룹 변경이 1분 안에 반영돼요
        const [all, lessons, prog, enrolls] = await Promise.all([store.list('courses'), store.list('lessons'), store.list('progress', { member_code: code }), store.list('enrollments')]);
        my = enrolls.filter((e) => e.member_code === code); // 방금 맞춘 주문·그룹까지 담긴 최신 줄
        const pre = { lessons, prog, all: enrolls, mine: my, holds: await paidHolds(store, code) }, views = [];
        for (const c of all.filter(visMine).sort(bySort)) {
          const v = await courseView(store, c, code, who, pre);
          const o = seen(c, v) ? v : groupLocked(c, v);
          delete o.lessons;
          views.push(o);
        }
        if (path !== '/student/courses') return out(views.filter((v) => v.enrolled || v.startsAt));
        if (!url.searchParams.has('sections')) return out(views);
        // ?sections=1 → { courses, sections:[{ id, name, more, courses:[강좌ID] }] }. 담긴 강좌가 보이는 섹션이 하나도 없으면 카테고리별로 자동으로 묶어요(분류 없는 것은 맨 뒤 '기타')
        const open = views.filter((v) => !v.hidden), ids = new Set(open.map((v) => v.id)), group = (names, of, more) => names.map((n) => ({ id: '', name: n, more, courses: open.filter((v) => of(v).includes(n)).map((v) => v.id) }));
        let sections = (cfg.sections || []).map((x) => ({ id: x.id, name: x.name, more: false, courses: x.courses.filter((c) => c.isVisible && ids.has(c.id)).map((c) => c.id) }));
        const rest = (name) => ({ id: '', name, more: false, courses: open.filter((v) => !sections.some((x) => x.courses.includes(v.id))).map((v) => v.id) }), some = () => sections.some((x) => x.courses.length);
        if (!cfg.sections && open.some((v) => v.section)) { sections = group([...new Set(open.map((v) => v.section).filter(Boolean))], (v) => [v.section], false); sections.push(rest('전체 강좌')); } // 새 섹션을 저장하기 전: 예전 강좌별 '노출 섹션' 칸
        else if (!some()) { sections = group([...new Set((cfg.categories || []).concat(open.flatMap((v) => v.categories)))], (v) => v.categories, true); sections.push(rest('기타')); }
        return out({ courses: views, sections: sections.filter((x) => x.courses.length) });
      }
      if ((mm = path.match(/^\/student\/courses\/([0-9a-fA-F-]{36})\/quiz$/))) { // 수료 시험: 정답은 내려 주지 않고 서버가 채점해요
        const c = await store.get('courses', { id: mm[1] });
        if (!c || !vis(c) || !quizOf(c).length) bad(404, '수료 시험이 없어요');
        if (!(await activeEnroll(store, code, c.id))) bad(403, '수강 등록이 필요합니다');
        const v = await courseView(store, c, code);
        if (!v.finish.lessonsDone) bad(403, '모든 강의를 다 본 뒤에 시험을 볼 수 있어요');
        const pass = c.pass_score == null ? 60 : c.pass_score;
        if (req.method !== 'POST') return out({ title: c.title, passScore: pass, passed: v.finish.quiz === 'passed', score: v.finish.quizScore, questions: quizOf(c).map((q) => ({ q: q.q, options: q.options })) });
        const ans = Array.isArray(body.answers) ? body.answers : [];
        const pickNo = (x) => (Number.isInteger(x) ? x : typeof x === 'string' && /^\d{1,3}$/.test(x) ? +x : -1); // 답은 0 이상의 정수만(false·[]·빈칸이 1번 보기로 채점되지 않게)
        const wrong = quizOf(c).map((q, i) => (pickNo(ans[i]) === q.answer ? -1 : i)).filter((i) => i >= 0);
        const score = Math.round((quizOf(c).length - wrong.length) / quizOf(c).length * 100);
        const old = await store.get('quiz_results', { member_code: code, course_id: c.id });
        const passed = !!(old && old.passed) || score >= pass, best = Math.max(score, old ? old.score : 0);
        await store.upsert('quiz_results', { member_code: code, course_id: c.id, score: best, passed, updated_at: now() }, ['member_code', 'course_id']);
        return out({ score, best, passed, passScore: pass, wrong }); // score = 이번 점수, best = 가장 높았던 점수, passed = 한 번이라도 통과
      }
      // 과제 한 줄. 점수·정답은 채점이 끝난 뒤에만: 문항별 맞음·틀림은 통과·다시 내기 모두, 정답은 다시 낼 수 없을 때만(통과했거나 rules.lockTasks)
      const taskView = (a, s, c, lesson) => {
        const o = taskOpts(a), survey = a.kind === 'survey', graded = !!s && !survey && s.status !== 'submitted', hide = !!s && rules.lockTasks && !survey && !graded, sc = graded && o.questions.length && s.answers ? s.scores || autoScores(o.questions, s.answers) : null;
        return { questions: o.questions.map((q) => ({ type: q.type, q: q.q, options: q.options, points: q.points })), total: o.total, pass: o.pass, photos: o.photos, links: o.links, files: o.files, grade: o.grade, closed: !!(a.due_at && a.due_at < now() && o.late === 'block'), lesson: lesson || '', lessonId: o.lesson_id, id: a.id, courseId: a.course_id, course: c.title, title: a.title, body: a.body, kind: a.kind || 'text', dueAt: a.due_at || null, editable: taskOpen(a, o, s),
          submission: s ? { score: hide || s.score == null ? null : s.score, answers: s.answers || null, body: s.body, ...linksOf(s), status: s.status, feedback: s.feedback, late: !!s.late, file: !!s.file, files: filesOf(s).map(({ name, size }) => ({ name, size })), at: s.updated_at, firstAt: s.created_at || s.updated_at,
            results: sc ? o.questions.map((q, i) => ({ score: sc[i], points: q.points, correct: sc[i] == null ? null : sc[i] >= q.points, answer: (s.status === 'passed' || rules.lockTasks) && q.type !== 'essay' ? q.answer : null })) : null } : null };
      };
      // 지금 (다시) 낼 수 있는지. rules.lockTasks 를 켜면(런런과 같게) 채점이 끝난 과제와 설문·사진 과제는 다시 못 내고, 채점 전에도 주관식·서술형이나 사진이 있는 문제형은 못 고쳐요
      const taskOpen = (a, o, s) => !(a.due_at && a.due_at < now() && o.late === 'block') && (!s || (rules.lockTasks ? !['survey', 'photo'].includes(a.kind) && s.status === 'submitted' && !(o.questions.length && (s.file || o.questions.some((q) => q.type !== 'choice'))) : a.kind === 'survey' || s.status !== 'passed'));
      if (path === '/student/assignments') { // 내 과제: 수강 중인(볼 수 있는) 강좌의 과제 + 내가 낸 것
        const [as, subs, cs, lsn, mine] = await Promise.all([store.list('assignments'), store.list('submissions', { member_code: code }), store.list('courses'), store.list('lessons'), store.list('enrollments', { member_code: code })]);
        const res = [], lid = url.searchParams.get('lesson'), at = lid && lsn.find((l) => l.id === lid); // ?lesson= 강의 화면의 과제 탭: 그 강의의 과제 + 강의를 정하지 않은 과제
        for (const a of as.filter((x) => x.published).sort((x, y) => bySort(y, x))) { // 새 과제 먼저
          if (lid && (!at || a.course_id !== at.course_id || ![null, lid].includes(taskOpts(a).lesson_id))) continue;
          const c = cs.find((x) => x.id === a.course_id);
          const seat = mine.find((e) => e.course_id === a.course_id && isActive(e));
          if (!vis(c) || (seat && !forCohort(a, seat.cohort))) continue;
          if (!seat) { if (lid && url.searchParams.get('locked') === '1' && !taskOpts(a).cohorts.length && groupOk(c, who)) res.push({ id: a.id, courseId: a.course_id, title: a.title, kind: a.kind || 'text', locked: true }); continue; } // ?lesson=&locked=1: 수강 전인 사람에게는 제목·종류만
          res.push(taskView(a, subs.find((x) => x.assignment_id === a.id), c, (lsn.find((l) => l.id === taskOpts(a).lesson_id) || {}).title));
        }
        return out(res);
      }
      // 과제 하나를 낼 때의 공통 확인: 공개된 과제 + 볼 수 있는 강좌 + 수강 중
      const openTask = async (id) => {
        const a = await store.get('assignments', { id });
        if (!a || !a.published || !vis(await store.get('courses', { id: a.course_id }))) bad(404, '과제를 찾지 못했어요');
        const seat = my.find((e) => e.course_id === a.course_id && isActive(e)) || bad(403, '수강 등록이 필요합니다');
        if (!forCohort(a, seat.cohort)) bad(404, '과제를 찾지 못했어요');
        return a;
      };
      if ((mm = path.match(/^\/student\/assignments\/([0-9a-fA-F-]{36})(\/file)?$/)) && req.method === 'GET') { // 과제 하나 보기 / 내가 낸 파일 다시 보기(?n=몇 번째 · &download=1 이면 원래 이름으로 저장)
        const a = await openTask(mm[1]), s = await store.get('submissions', { assignment_id: a.id, member_code: code });
        if (mm[2]) { const f = (s && filesOf(s)[+url.searchParams.get('n') || 0]) || bad(404, '파일을 찾지 못했어요'); return out({ name: f.name, url: await store.signDownload(f.file, url.searchParams.get('download') === '1' ? f.name : '') }); }
        const lid = taskOpts(a).lesson_id, [c, l] = await Promise.all([store.get('courses', { id: a.course_id }), isId(lid) ? store.get('lessons', { id: lid }) : null]);
        return out(taskView(a, s, c, (l || {}).title));
      }
      if ((mm = path.match(/^\/student\/assignments\/([0-9a-fA-F-]{36})\/upload$/)) && req.method === 'POST') { // 과제 파일 올릴 자리(10분짜리 올리기 주소)를 내줘요. 파일은 브라우저가 저장소로 바로 보내요
        const a = await openTask(mm[1]);
        if (a.kind === 'link' && !taskOpts(a).files) bad(400, '링크만 받는 과제예요');
        const file = 'tasks/' + a.id + '/' + code + '/' + uid() + '.' + extOf(body);
        return out({ file, url: await store.signUpload(file) });
      }
      if ((mm = path.match(/^\/student\/assignments\/([0-9a-fA-F-]{36})$/)) && req.method === 'POST') {
        const a = await openTask(mm[1]);
        const text = String(body.body || '').trim().slice(0, 5000), link = linksIn(body).join('\n');
        const o = taskOpts(a), qs = o.questions, survey = a.kind === 'survey', key = { assignment_id: a.id, member_code: code };
        if (a.due_at && a.due_at < now() && o.late === 'block') bad(403, '마감이 지나 제출할 수 없어요');
        const old = await store.get('submissions', key);
        if (old && old.status === 'passed' && !survey) bad(409, '이미 통과한 과제예요');
        if (!taskOpen(a, o, old)) bad(409, survey ? '이미 응답한 설문입니다.' : old.status === 'submitted' ? '제출 완료. 채점 결과를 기다려주세요.' : '채점이 끝난 과제는 다시 제출할 수 없습니다.');
        // 파일 여러 개는 files:[{ file, name, size }] 로(원래 이름이 남아요) 또는 예전처럼 줄바꿈으로 이은 글자로 보내요. 내가 이 과제에 올린 파일 경로만 받아요
        const named = (Array.isArray(body.files) ? body.files : []).filter((x) => x && x.file).slice(0, 20), sent = named.length ? named.map((x) => String(x.file)) : String(body.file || '').slice(0, 2000).split('\n').filter(Boolean), mineFile = new RegExp('^tasks/' + a.id + '/' + code + '/[\\w-]+\\.\\w+$');
        if (sent.some((p) => !mineFile.test(p))) bad(400, '파일을 다시 올려 주세요');
        // 새로 올린 파일이 없으면 먼저 낸 파일을 그대로 둬요(화면 안내 '새로 고르면 바뀌어요'). 비우려면 fileClear: true
        const file = sent.length ? sent.join('\n') : body.fileClear ? '' : (old && old.file) || '', files = file.split('\n').filter(Boolean);
        if (files.length > o.photos) bad(400, '파일은 ' + o.photos + '개까지 올릴 수 있어요');
        if (a.kind === 'link' && ((link && !o.links) || (files.length && !o.files))) bad(400, o.links ? '링크만 받는 과제예요' : '파일만 받는 과제예요');
        const names = named.concat(old && !sent.length ? filesOf(old) : []), kept = files.map((f) => { const x = names.find((y) => y.file === f) || {}; return { file: f, name: cleanName(x.name), size: Math.max(0, Math.min(52428800, Math.round(+x.size) || 0)) }; });
        const ans = qs.map((q, i) => String((Array.isArray(body.answers) ? body.answers[i] : '') == null ? '' : (Array.isArray(body.answers) ? body.answers[i] : '')).trim().slice(0, 3000));
        if (qs.length && ans.some((x) => !x)) bad(400, '모든 문제에 답해 주세요');
        if (!qs.length && !text && !link && !file) bad(400, '내용이나 링크·파일을 넣어 주세요');
        if (qs.some((q, i) => q.type === 'choice' && !q.options.some((x, k) => String(k) === ans[i]))) bad(400, '보기에 있는 답을 골라 주세요');
        // 객관식·주관식은 서버가 바로 채점해요. 서술형이 있으면 강사가 점수를 줄 때까지 '확인 전'. 설문형은 점수 없이 내면 끝이에요
        const scores = survey || !qs.length ? null : autoScores(qs, ans), score = scores && scores.reduce((n, x) => n + (x || 0), 0);
        const status = survey ? 'passed' : !qs.length || rules.lockTasks || qs.some((q) => q.type === 'essay') ? 'submitted' : score >= o.pass ? 'passed' : 'returned';
        if (['link', 'photo'].includes(a.kind) && !link && !file) bad(400, a.kind === 'photo' ? '사진·파일을 올려 주세요' : '링크나 파일을 넣어 주세요'); // 링크·파일 제출형은 둘 중 하나면 돼요
        // 다시 내면 앞 채점(점수·한마디)은 지워요. 마감 뒤에도 받되 '지각'으로 표시해요
        const row = { body: text, link, file: file || null, answers: qs.length ? ans : null, score, scores, files: kept.length ? kept : null, feedback: null, status, late: !!(a.due_at && a.due_at < now() && o.late !== 'free'), updated_at: now() };
        if (old) await store.update('submissions', key, row);
        else await store.insert('submissions', { ...key, ...row, created_at: now() }).catch((e) => (e.dup ? store.update('submissions', key, row) : Promise.reject(e))); // 두 번 눌러 겹친 제출
        return out({ ok: true, status, score: rules.lockTasks && status === 'submitted' ? null : score });
      }
      if ((mm = path.match(/^\/student\/courses\/([0-9a-fA-F-]{36})$/))) {
        const c = await store.get('courses', { id: mm[1] });
        await fresh(c);
        const v = c && visMine(c) && await courseView(store, c, code, who);
        if (!v) bad(404, '강좌를 찾지 못했어요');
        return out(seen(c, v) ? v : groupLocked(c, v));
      }
      if ((mm = path.match(/^\/student\/lessons\/([0-9a-fA-F-]{36})$/))) {
        const { l, c } = await openLesson(mm[1], true);
        if (!vis(c) || (!(await isFree(store, l, c)) && !(await access(l.course_id)))) {
          const v = await courseView(store, c, code, who);
          bad(403, '수강 등록이 필요합니다', { locked: true, id: c.id, productNo: c.product_no, courseTitle: c.title, startsAt: v.startsAt, closed: v.closed, pending: !!v.pending, paidHold: v.paidHold, expired: !!v.expired, full: !!v.full, apply: !!v.apply });
        }
        if (await seqLocked(l, c)) bad(403, '앞 강의를 먼저 끝내 주세요', { seq: true, id: c.id, courseTitle: c.title });
        const p = await store.get('progress', { member_code: code, lesson_id: l.id });
        return out({ ...lessonPublic(l, p), staff: canRun(who, l.course_id), courseId: l.course_id, courseTitle: c.title, vimeoId: l.vimeo_id, watched: p ? p.watched : 0 });
      }
      if (path === '/student/progress' && req.method === 'POST') {
        const { l, c } = await openLesson(body.lessonId);
        if (!(await isFree(store, l, c)) && !(await access(l.course_id))) bad(403, '수강 등록이 필요합니다');
        if (await seqLocked(l, c)) bad(403, '앞 강의를 먼저 끝내 주세요', { seq: true, id: c.id, courseTitle: c.title });
        // 동시 재생 제한: 재생을 누른 기기(claim)가 자리를 가져가고, 먼저 보던 기기는 다음 저장 때 멈춰요
        const dev = String(body.device || '').slice(0, 64);
        if (dev && cfg.singlePlay !== false && !(who.staff && who.staff.role !== 'ta')) { // 운영자·강사는 이 제한을 받지 않아요
          const cur = await store.get('settings', { key: 'play:' + code });
          if (body.claim || !cur) await store.upsert('settings', { key: 'play:' + code, value: { device: dev }, updated_at: now() }, ['key']);
          else if (cur.value.device !== dev) bad(409, '다른 기기에서 재생 중입니다', { elsewhere: true });
        }
        // 강의 길이는 관리자가 적은 값, Vimeo 가 알려 준 값, 운영진이 재생할 때의 플레이어 값만 믿어요. 수강생이 보낸 길이는 쓰지 않아요(1초라고 속여 완료하지 못하게)
        // 길이를 아직 모르면 본 시간만 쌓아 두고, 알게 되는 순간 끝까지 본 사람을 완료로 바꿔요(settle)
        let dur = l.duration > 0 ? l.duration : 0;
        if (!dur && l.vimeo_id) {
          const rep = Math.round(+body.duration);
          if (vimeo.configured(env) && !over('dur:' + l.id, 1, 600000)) dur = await vimeo.duration(env, l.vimeo_id).catch(() => 0);
          if (!dur && rep >= 1 && rep <= 86400 && canStaff(who, c.id)) dur = rep;
          if (dur) { await store.update('lessons', { id: l.id }, { duration: dur }); await settle(store, { ...l, duration: dur }); }
        }
        const old = await store.get('progress', { member_code: code, lesson_id: l.id });
        let seenSec = Math.min(Math.max(0, Math.round(+body.watched || 0)), dur || 86400);
        // 본 시간은 실제 흐른 시간보다 빨리 늘 수 없어요(화면은 10초마다 저장): 지난 저장 뒤 흐른 시간(최대 2분) × 2.2(2배속 + 시계 오차), 첫 저장은 30초까지만 받아요
        if (env.SKIP_WATCH_CHECK !== '1') seenSec = Math.min(seenSec, old ? old.watched + Math.floor(Math.min(120000, Math.max(0, Date.now() - Date.parse(old.updated_at))) / 1000 * 2.2) : 30);
        const watched = Math.max(old ? old.watched : 0, seenSec);
        // 완료 = 실제 본 시간으로만 판단해요 (건너뛰기만으로는 완료가 안 돼요). 이미 완료한 기록은 그대로 둬요
        const done = !!(old && old.done) || enough(watched, dur, rules.fullWatch);
        const row = { member_code: code, lesson_id: l.id, position: Math.min(Math.max(0, Math.round(+body.position || 0)), dur || 86400), watched, done, done_at: done ? ((old && old.done_at) || now()) : null, updated_at: now() };
        await store.upsert('progress', row, ['member_code', 'lesson_id']);
        return out({ done, watched });
      }
      if ((mm = path.match(/^\/student\/lessons\/([0-9a-fA-F-]{36})\/comments\/image$/)) && req.method === 'POST') { // 댓글·질문 사진 올릴 자리(10분짜리 올리기 주소)
        const { l } = await openTalk(mm[1], true);
        const ext = extOf(body, true);
        if (over('photo:' + code, 30, 600000)) bad(429, '사진을 너무 자주 올렸어요. 잠시 뒤에 다시 올려 주세요');
        const file = await photoDir(l.id) + uid() + '.' + ext;
        return out({ file, url: await store.signUpload(file) });
      }
      if ((mm = path.match(/^\/student\/lessons\/([0-9a-fA-F-]{36})\/comments$/))) {
        const { l, c } = await openTalk(mm[1], req.method === 'POST');
        if (req.method === 'POST') {
          const text = talkText(body.body, body.kind === 'qa'), pics = picsIn(Array.isArray(body.images) ? body.images : body.image, await photoDir(l.id)); // 내가 이 강의에 올린 사진만(3장까지)
          const up = body.parent ? (isId(body.parent) && await store.get('comments', { id: body.parent })) || null : null; // parent: 답글을 달 댓글
          if (body.parent && (!up || up.lesson_id !== l.id || up.kind === 'qa' || up.parent_id || !talkOk(up, c.id) || body.kind === 'qa')) bad(400, '답글을 달 댓글을 찾지 못했어요');
          if (over('comment:' + code, 10, 60000)) bad(429, '글을 너무 자주 올렸어요. 잠시 뒤에 다시 적어 주세요');
          await store.insert('comments', { id: uid(), lesson_id: l.id, member_code: code, kind: body.kind === 'qa' ? 'qa' : 'comment', body: text, answer: null, hidden: false, image_path: pics, ...(up ? { parent_id: up.id } : {}), created_at: now() });
        }
        const [cs, ms] = await Promise.all([store.list('comments', { lesson_id: l.id }), store.list('members')]);
        const nm = Object.fromEntries(ms.map((x) => [x.code, x.name]));
        const show = (x) => ({ id: x.id, kind: x.kind, body: x.body, answer: x.answer, at: x.created_at, edited: !!x.edited_at, images: countPics(x.image_path), hasImage: !!x.image_path, mine: x.member_code === code, name: x.by_name || (staffOf(cfg, x.member_code) || {}).name || maskName(nm[x.member_code]), role: x.by_role || (staffOf(cfg, x.member_code) || {}).role || '',
          answerBy: x.answer ? x.answer_by || '' : '', answerRole: x.answer ? x.answer_role || '' : '', answerAt: x.answer ? x.answer_at || null : null, answerImages: x.answer ? countPics(x.answer_image) : 0 });
        // 답글은 원래 댓글의 replies 에 달린 순서로. 원래 댓글이 숨겨지면 답글도 안 보여요
        const okAll = cs.filter((x) => talkOk(x, c.id)).sort((a, b) => (a.created_at > b.created_at ? 1 : -1)), tops = okAll.filter((x) => !x.parent_id).map((x) => ({ ...show(x), replies: okAll.filter((y) => y.parent_id === x.id).map(show) }));
        if (!url.searchParams.has('page')) return out(tops);
        const kind = url.searchParams.get('kind') === 'qa' ? 'qa' : 'comment', list = tops.filter((x) => x.kind === kind).reverse(); // ?page=1&size=20&kind= → 최신 먼저, count 는 답글까지 센 수
        return out({ ...paged(list, url.searchParams), count: list.reduce((n, x) => n + 1 + x.replies.length, 0) });
      }
      if ((mm = path.match(/^\/student\/comments\/([0-9a-fA-F-]{36})\/image$/)) && req.method === 'GET') { // 댓글·질문 사진 보기(?n=몇 번째, ?answer=1 이면 답변 사진, 10분짜리 주소): 그 글을 볼 수 있는 사람만
        const x = await store.get('comments', { id: mm[1] }) || bad(404, '사진을 찾지 못했어요');
        const { c } = await openTalk(x.lesson_id), up = x.parent_id ? await store.get('comments', { id: x.parent_id }) : null, p = talkOk(x, c.id) && (!x.parent_id || (up && talkOk(up, c.id))) && String((url.searchParams.get('answer') === '1' ? x.answer && x.answer_image : x.image_path) || '').split('\n')[+url.searchParams.get('n') || 0];
        return out({ url: await store.signDownload(p || bad(404, '사진을 찾지 못했어요')) });
      }
      if ((mm = path.match(/^\/student\/comments\/([0-9a-fA-F-]{36})\/answer$/)) && req.method === 'POST') { // 강사·조교·관리자가 강의 화면에서 바로 답해요
        const cm = await store.get('comments', { id: mm[1] }) || bad(404, '글을 찾지 못했어요');
        const l = await store.get('lessons', { id: cm.lesson_id });
        if (!l || !canRun(who, l.course_id)) bad(403, '답변 권한이 없어요');
        const answer = String(body.answer || '').trim().slice(0, 2000);
        if (!answer && !body.remove) bad(400, '답변을 적어 주세요');
        // { remove: true } = 답변 지우기. 답한 사람 이름은 운영진 목록의 표시 이름, 없으면 가린 회원 이름
        await store.update('comments', { id: cm.id }, body.remove ? { answer: null, answer_by: null, answer_role: null, answer_at: null, answer_image: null } : { answer, answer_by: who.staff.name || maskName((meRow || {}).name), answer_role: who.staff.role, answer_at: now(), ...('images' in body ? { answer_image: picsIn(body.images, await photoDir(l.id)) } : {}) });
        return out({ ok: true });
      }
      // 내가 쓴 댓글·질문 고치기(PATCH { body }) · 지우기(POST …/delete) — 런런과 같게. 지운 글은 보관돼요
      if ((mm = path.match(/^\/student\/comments\/([0-9a-fA-F-]{36})(\/delete)?$/)) && (mm[2] ? req.method === 'POST' : req.method === 'PATCH')) {
        const cm = await store.get('comments', { id: mm[1] });
        if (!cm || cm.member_code !== code || cm.hidden || cm.deleted_at) bad(404, '글을 찾지 못했어요');
        if (cm.kind === 'qa' && cm.answer) bad(409, '답변이 달린 질문은 고치거나 지울 수 없어요');
        const text = mm[2] ? '' : talkText(body.body, cm.kind === 'qa', cm.body);
        await store.update('comments', { id: cm.id }, mm[2] ? { hidden: true, deleted_at: now() } : { body: text, edited_at: now() });
        return out({ ok: true });
      }
      if ((mm = path.match(/^\/student\/courses\/([0-9a-fA-F-]{36})\/materials$/)) && req.method === 'POST') { // 자료를 누가 열어 봤는지(회원·자료마다 한 줄)
        const c = await store.get('courses', { id: mm[1] });
        const title = String(body.title || '').slice(0, 255), mat = c && vis(c) && (c.materials || []).find((x) => x.title === title);
        if (!mat || !(await access(c.id))) bad(404, '자료를 찾지 못했어요');
        const was = await store.get('material_opens', { member_code: code, course_id: c.id, title });
        await store.upsert('material_opens', { member_code: code, course_id: c.id, title, times: was ? (was.times || 1) + 1 : 1, created_at: now(), updated_at: now() }, ['member_code', 'course_id', 'title']);
        return out({ ok: true, download: !!mat.file, name: mat.file ? matName(mat) : mat.title, url: mat.file ? await store.signDownload(mat.file, matName(mat)) : mat.url }); // 올린 파일은 10분짜리 주소, 열면 자료 이름으로 저장돼요
      }
      if (path === '/student/qna') { // 내 Q&A (볼 수 있는 강좌의 공개된 강의에 쓴 것만)
        const [cs, ls, courses] = await Promise.all([store.list('comments', { member_code: code, kind: 'qa' }), store.list('lessons'), store.list('courses')]);
        const res = [];
        for (const x of cs.filter((q) => !q.hidden && !q.deleted_at).sort((a, b) => (a.created_at < b.created_at ? 1 : -1))) {
          const l = ls.find((y) => y.id === x.lesson_id);
          if (l && l.published && vis(courses.find((y) => y.id === l.course_id))) res.push({ id: x.id, body: x.body, answer: x.answer, at: x.created_at, lessonId: x.lesson_id, courseId: l.course_id, course: (courses.find((y) => y.id === l.course_id) || {}).title || '', lesson: l.title, images: countPics(x.image_path), edited: !!x.edited_at,
            answerBy: x.answer ? x.answer_by || '' : '', answerRole: x.answer ? x.answer_role || '' : '', answerAt: x.answer ? x.answer_at || null : null, answerImages: x.answer ? countPics(x.answer_image) : 0 });
        }
        return out(res);
      }
      // 내 수료증: 발급 기록. 아직 발급 전인 수료 강좌는 이때 발급해요. rules.certRequest 를 켜면 …/available(발급 가능 목록)에 두고 POST …/강좌ID/issue 를 눌러야 발급돼요
      const certAt = path.match(/^\/student\/certificates(?:\/(available)|\/([0-9a-fA-F-]{36})\/issue)?$/), certId = certAt && certAt[2];
      if (certAt && (!certId || req.method === 'POST')) {
        const base = { ...(cfg.cert || {}), ...(await certImg(store)) };
        const have = await store.list('certificates', { member_code: code }).catch(() => []); // 표가 아직 없으면(SQL 실행 전) 그때그때 계산한 값만 보여 줘요
        const [courses, rows, prog] = await Promise.all([store.list('courses'), store.list('enrollments', { member_code: code }), store.list('progress', { member_code: code })]);
        const ready = [];
        for (const c of courses) {
          // 수강 기간이 끝났거나 강좌가 비공개가 된 뒤에도, 수강했던 강좌를 수료했으면 발급해요(제외된 수강·지운 강좌는 빼요)
          if (gone(c) || !optsOf(c).cert || have.some((h) => h.course_id === c.id) ) continue;
          const took = rows.filter((e) => e.course_id === c.id && (e.status === 'active' || e.status === 'expired')), row = took.find(isActive) || took[0];
          if (!row) continue;
          const ls = counted(await pubLessons(store, c.id)), fin = prog.filter((p) => p.done && ls.some((l) => l.id === p.lesson_id));
          if (!(await finish(store, c, code, ls.length, fin.length, row.cohort)).done) continue;
          ready.push({ c, at: fin.map((p) => p.done_at).filter(Boolean).sort().pop() || now() });
        }
        if (certAt[1]) return out(rules.certRequest ? ready.map(({ c, at }) => ({ courseId: c.id, title: c.title, thumb: c.thumb, doneAt: at })) : []);
        if (certId && !ready.some((x) => x.c.id === certId) && !have.some((h) => h.course_id === certId)) bad(403, '수료 조건을 아직 채우지 못했어요');
        // 번호: CERT-상품 번호(없으면 0)-수료한 달(한국 시각)-그달 순번. 예전에 나간 SF- 번호는 그대로 둬요
        for (const { c, at } of certId ? ready.filter((x) => x.c.id === certId) : rules.certRequest ? [] : ready) {
          const head = 'CERT-' + (c.product_no || 0) + '-' + kst(at).slice(0, 7).replace('-', '') + '-', last = (await store.list('certificates').catch(() => [])).reduce((n, x) => (String(x.no).startsWith(head) ? Math.max(n, +x.no.slice(head.length) || 0) : n), 0);
          let row = null;
          for (let n = last + 1; !row && n <= last + 20; n++) { // 같은 순간에 다른 사람이 같은 번호를 받으면 다음 번호로
            const next = { member_code: code, course_id: c.id, no: head + String(n).padStart(5, '0'), title: c.title, issued_at: at, created_at: now() };
            row = await store.insert('certificates', next).catch(async (e) => (e.dup ? store.get('certificates', { member_code: code, course_id: c.id }) : next));
          }
          if (row) have.push(row);
        }
        // 강사가 과제를 돌려보내(다시 내기) 놓은 강좌의 수료증은 다시 낼 때까지 숨겨요
        const [tasks, subs] = have.length ? await Promise.all([store.list('assignments'), store.list('submissions', { member_code: code })]) : [[], []];
        const sentBack = (h) => { const c = courses.find((x) => x.id === h.course_id); return !!c && optsOf(c).need_tasks && subs.some((s) => s.status === 'returned' && tasks.some((a) => a.id === s.assignment_id && a.course_id === c.id && a.published)); };
        const imgs = new Map(await Promise.all(have.filter((h) => optsOf(courses.find((x) => x.id === h.course_id)).cert_tpl).map(async (h) => [h.course_id, await certImg(store, h.course_id)]))); // 강좌 전용 로고·직인
        return out(have.filter((h) => !sentBack(h) && (!certId || h.course_id === certId)).sort((a, b) => (a.issued_at < b.issued_at ? -1 : 1)).map((h) => {
          const c = courses.find((x) => x.id === h.course_id) || {}, tpl = optsOf(c).cert_tpl;
          // doneAt = 수료한 때(ISO), doneDay = 한국 날짜(YYYY-MM-DD) — 화면은 doneDay 를 그대로 쓰면 번호의 날짜와 같아요
          return { courseId: h.course_id, title: h.title || c.title || '', doneAt: h.issued_at, doneDay: kst(h.issued_at).slice(0, 10), name: (who.staff && who.staff.name) || (meRow && meRow.name) || '', no: h.no, cert: tpl ? { ...base, ...Object.fromEntries(Object.entries(tpl).concat(Object.entries(imgs.get(h.course_id) || {})).filter(([, x]) => x)) } : base };
        }));
      }
    }
    bad(404, '없는 주소예요');
  } catch (e) {
    if (e instanceof Err) return json({ error: e.message, ...e.extra }, e.status, headers);
    if (e && e.input) return json({ error: '넣은 값을 다시 확인해주세요' }, 400, headers); // DB 가 형식·범위가 틀렸다고 한 값
    if (e && e.dup) return json({ error: '이미 처리된 요청입니다' }, 409, headers);          // 같은 요청이 겹쳐 고유 조건에 걸림
    console.error(e);
    return json({ error: '서버 오류가 발생했습니다' }, 500, headers);
  }
}
// 댓글에 보이는 이름은 가운데를 가려요(김*호)
function maskName(n) { n = String(n || '수강생'); return n.length < 2 ? n : n[0] + '*'.repeat(Math.max(1, n.length - 2)) + (n.length > 2 ? n[n.length - 1] : ''); }
