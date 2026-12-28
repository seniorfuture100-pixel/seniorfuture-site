// 시험용 가짜 PostgREST + 가짜 아임웹. 실제 supabase-store.mjs 를 그대로 쓰고 그 아래 fetch 만 바꿔요(검수 때 쓰던 도구를 옮겨 왔어요).
// 실제 Supabase 와 같다고 보장하지는 않아요 — 형식 검사·기본 키·고유 색인·1,000줄 상한·쪽 나눔(order/offset/count)만 흉내 내요.
import * as app from '../server/app.mjs';
import { memoryStore, isFull } from '../server/memory-store.mjs';
import { supabaseStore } from '../server/supabase-store.mjs';
import { ENV, MEMBER, seed } from './seed.mjs';
const realFetch = globalThis.fetch;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ── schema.sql 을 손으로 옮긴 표 정의: [형식, NOT NULL?, 기본값, 외래 키] ──
const NOW = () => new Date().toISOString();
const c = (type, nn, def, fk) => ({ type, nn: !!nn, def, fk });
const ts = () => c('ts', true, NOW), id = () => c('uuid', true);
export const SCHEMA = {
  crm_notes: { pk: ['code'], cols: { code: c('text', true), memo: c('text', true, ''), updated_at: ts() } },
  members: { pk: ['code'], cols: { code: c('text', true), name: c('text'), email: c('text'), phone: c('text'), created_at: ts(), groups: c('jsonb'), seen_at: c('ts') } },
  courses: { pk: ['id'], cols: { id: id(), title: c('text', true), summary: c('text', true, ''), thumb: c('text', true, ''), product_no: c('int'), days: c('int'), published: c('bool', true, false), sort: c('int', true, 0), created_at: ts(), quiz: c('jsonb'), pass_score: c('int', true, 60), materials: c('jsonb'), category: c('text'), open_at: c('ts'), section: c('text'), capacity: c('int'), approval: c('bool', true, false), groups: c('jsonb'), cohort: c('text'), apply_open: c('bool', true, false), opts: c('jsonb') } },
  lessons: { pk: ['id'], cols: { id: id(), course_id: c('uuid', true, undefined, 'courses.id'), sort: c('int', true, 0), title: c('text', true), summary: c('text', true, ''), vimeo_id: c('text', true, ''), duration: c('int', true, 0), published: c('bool', true, true), preview: c('bool', true, false), created_at: ts(), deleted_at: c('ts'), thumb: c('text', true, '') } },
  enrollments: { pk: ['id'], cols: { id: id(), member_code: c('text', true, undefined, 'members.code'), course_id: c('uuid', true, undefined, 'courses.id'), status: c('text', true, 'active'), starts_at: ts(), ends_at: c('ts'), order_no: c('text'), source: c('text', true, 'order'), created_at: ts(), cohort: c('text'), locked: c('bool', true, false), closed: c('text'), reason: c('text'), prev: c('jsonb') } },
  progress: { pk: ['member_code', 'lesson_id'], cols: { member_code: c('text', true, undefined, 'members.code'), lesson_id: c('uuid', true, undefined, 'lessons.id'), position: c('int', true, 0), watched: c('int', true, 0), done: c('bool', true, false), done_at: c('ts'), updated_at: ts() } },
  comments: { pk: ['id'], cols: { id: id(), lesson_id: c('uuid', true, undefined, 'lessons.id'), member_code: c('text', false, undefined, 'members.code'), kind: c('text', true, 'comment'), body: c('text', true), answer: c('text'), hidden: c('bool', true, false), created_at: ts(), deleted_at: c('ts'), image_path: c('text'), edited_at: c('ts'), parent_id: c('uuid', false, undefined, 'comments.id'), by_name: c('text'), by_role: c('text'), answer_by: c('text'), answer_role: c('text'), answer_at: c('ts'), answer_image: c('text') } },
  order_events: { pk: ['id'], cols: { id: id(), payload: c('jsonb', true), result: c('text', true, ''), created_at: ts() } },
  admin_log: { pk: ['id'], cols: { id: id(), action: c('text', true), detail: c('jsonb'), created_at: ts() } },
  material_opens: { pk: ['member_code', 'course_id', 'title'], cols: { member_code: c('text', true, undefined, 'members.code'), course_id: c('uuid', true, undefined, 'courses.id'), title: c('text', true), created_at: ts(), updated_at: ts(), times: c('int', true, 1) } },
  quiz_results: { pk: ['member_code', 'course_id'], cols: { member_code: c('text', true, undefined, 'members.code'), course_id: c('uuid', true, undefined, 'courses.id'), score: c('int', true, 0), passed: c('bool', true, false), updated_at: ts() } },
  assignments: { pk: ['id'], cols: { id: id(), course_id: c('uuid', true, undefined, 'courses.id'), sort: c('int', true, 0), title: c('text', true), body: c('text', true, ''), published: c('bool', true, true), created_at: ts(), kind: c('text', true, 'text'), due_at: c('ts'), opts: c('jsonb'), deleted_at: c('ts') } },
  submissions: { pk: ['assignment_id', 'member_code'], cols: { assignment_id: c('uuid', true, undefined, 'assignments.id'), member_code: c('text', true, undefined, 'members.code'), body: c('text', true, ''), link: c('text', true, ''), status: c('text', true, 'submitted'), feedback: c('text'), created_at: ts(), updated_at: ts(), late: c('bool', true, false), file: c('text'), answers: c('jsonb'), score: c('int'), scores: c('jsonb'), files: c('jsonb') } },
  certificates: { pk: ['member_code', 'course_id'], cols: { member_code: c('text', true, undefined, 'members.code'), course_id: c('uuid', true, undefined, 'courses.id'), no: c('text', true), title: c('text', true, ''), issued_at: c('ts', true), created_at: ts() } },
  notices: { pk: ['id'], cols: { id: id(), course_id: c('uuid', true, undefined, 'courses.id'), cohort: c('text'), title: c('text', true), body: c('text', true), pinned: c('bool', true, false), author: c('text', true, ''), author_code: c('text'), created_at: ts(), updated_at: ts(), deleted_at: c('ts') } },
  webinars: { pk: ['id'], cols: { id: id(), title: c('text', true), instructor: c('text', true), starts_at: c('ts', true), ends_at: c('ts'), entry_minutes: c('int', true, 15), capacity: c('int'), open: c('bool', true, true), thumb: c('text', true, ''), onepaper: c('text', true, ''), opts: c('jsonb'), created_at: ts(), deleted_at: c('ts') } },
  webinar_applicants: { pk: ['id'], cols: { id: id(), webinar_id: c('uuid', true, undefined, 'webinars.id'), name: c('text'), phone: c('text'), agree: c('jsonb'), consent_version: c('text'), attended: c('bool'), canceled_at: c('ts'), created_at: ts(), applied_at: ts() } },
  settings: { pk: ['key'], cols: { key: c('text', true), value: c('jsonb', true), updated_at: ts() } }
};
// schema.sql 의 부분 고유 색인
const UNIQ = {
  webinar_applicants: [{ name: 'webinar_applicants_one', keys: ['webinar_id', 'phone'], when: (r) => r.phone !== null }],
  enrollments: [{ name: 'enroll_one_live', keys: ['member_code', 'course_id'], when: (r) => r.status === 'active' || r.status === 'pending' }, { name: 'enroll_order_once', keys: ['order_no', 'course_id'], when: (r) => r.source === 'order' && r.order_no != null }],
  certificates: [{ name: 'certificates_no_one', keys: ['no'], when: (r) => /^CERT-/.test(r.no) }],
  courses: [{ name: 'courses_product_one', keys: ['product_no'], when: (r) => r.product_no != null && !(r.opts && r.opts.deleted) }]
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
class PgErr extends Error { constructor(status, code, msg) { super(msg); this.status = status; this.code = code; } }
const pe = (s, code, msg) => { throw new PgErr(s, code, msg); };
// JSON 값 → 칸 형식 (Postgres 가 json 값을 칸에 넣을 때와 같은 규칙)
function cast(col, v) {
  if (v === null || v === undefined) return null;
  switch (col.type) {
    case 'uuid': if (typeof v !== 'string' || !UUID.test(v)) pe(400, '22P02', 'invalid input syntax for type uuid: "' + String(typeof v === 'object' ? JSON.stringify(v) : v).slice(0, 40) + '"'); return v.toLowerCase();
    case 'int': { const s = typeof v === 'object' ? JSON.stringify(v) : String(v).trim(); if (typeof v === 'boolean' || !/^[+-]?\d+$/.test(s)) pe(400, '22P02', 'invalid input syntax for type integer: "' + s.slice(0, 30) + '"'); if (Math.abs(+s) > 2147483647) pe(400, '22003', 'value "' + s.slice(0, 24) + '" is out of range for type integer'); return +s; }
    case 'bool': { if (typeof v === 'boolean') return v; const s = String(v).trim().toLowerCase(); if (['true', 't', 'yes', 'y', 'on', '1'].includes(s)) return true; if (['false', 'f', 'no', 'n', 'off', '0'].includes(s)) return false; pe(400, '22P02', 'invalid input syntax for type boolean: "' + s.slice(0, 30) + '"'); break; }
    case 'ts': { const d = typeof v === 'string' ? Date.parse(v) : NaN; if (isNaN(d)) pe(400, '22007', 'invalid input syntax for type timestamp with time zone: "' + String(v).slice(0, 40) + '"'); return new Date(d).toISOString(); }
    case 'jsonb': return JSON.parse(JSON.stringify(v));
    default: return typeof v === 'object' ? JSON.stringify(v) : String(v);
  }
}
const tzOut = (iso) => iso.replace(/\.(\d+)Z$/, (m, f) => { f = f.replace(/0+$/, ''); return (f ? '.' + f : '') + '+00:00'; });

// 가짜 PostgREST. opts: latency(ms) · maxRows(기본 1000) · order('insert' | 'heap' = 고친 줄은 맨 뒤로 | 'reverse')
export function fakePg(seedData, opts) {
  opts = opts || {};
  const db = {}, errors = [], st = { calls: 0, byTable: {}, writes: 0 };
  const rows = (t) => (db[t] = db[t] || []);
  const T = (name) => SCHEMA[name] || pe(404, 'PGRST205', "Could not find the table 'public." + name + "' in the schema cache");
  const outRow = (name, r) => { const t = T(name), o = {}; for (const k of Object.keys(t.cols)) o[k] = r[k] === undefined ? null : (t.cols[k].type === 'ts' && r[k] ? tzOut(r[k]) : t.cols[k].type === 'jsonb' && r[k] !== null ? JSON.parse(JSON.stringify(r[k])) : r[k]); return o; };
  function filter(name, sp) {
    const t = T(name), tests = [];
    for (const [k, raw] of sp) {
      if (k === 'limit' || k === 'select' || k === 'order' || k === 'offset' || k === 'on_conflict') continue;
      const col = t.cols[k] || pe(400, '42703', 'column ' + name + '.' + k + ' does not exist');
      if (!raw.startsWith('eq.')) pe(400, 'PGRST100', 'unexpected filter ' + raw.slice(0, 20));
      const s = raw.slice(3);
      const v = cast(col.type === 'jsonb' ? { type: 'text' } : col, s); // 조건 값은 글자로 와서 칸 형식으로 바뀌어요(형식이 틀리면 400)
      tests.push((r) => (col.type === 'ts' ? (r[k] ? Date.parse(r[k]) === Date.parse(v) : false) : r[k] === v));
    }
    return (r) => tests.every((f) => f(r));
  }
  function checked(name, body, isNew) {
    const t = T(name), o = {};
    if (!body || typeof body !== 'object' || Array.isArray(body)) pe(400, 'PGRST102', 'All object keys must match');
    for (const k of Object.keys(body)) { const col = t.cols[k] || pe(400, 'PGRST204', "Could not find the '" + k + "' column of '" + name + "' in the schema cache"); o[k] = cast(col, body[k]); if (o[k] === null && col.nn) pe(400, '23502', 'null value in column "' + k + '" of relation "' + name + '" violates not-null constraint'); }
    if (isNew) for (const k of Object.keys(t.cols)) if (!(k in o)) { const d = t.cols[k].def; o[k] = d === undefined ? null : typeof d === 'function' ? d() : d; if (o[k] === null && t.cols[k].nn) pe(400, '23502', 'null value in column "' + k + '" of relation "' + name + '" violates not-null constraint'); }
    for (const k of Object.keys(o)) { const fk = t.cols[k].fk; if (fk && o[k] !== null) { const [ft, fc] = fk.split('.'); if (!rows(ft).some((r) => r[fc] === o[k])) pe(409, '23503', 'insert or update on table "' + name + '" violates foreign key constraint "' + name + '_' + k + '_fkey"'); } }
    return o;
  }
  const J = (d, s, h) => new Response(JSON.stringify(d), { status: s || 200, headers: { 'content-type': 'application/json', ...h } });
  // 기본 키·고유 색인에 걸리면 409 23505
  const uniq = (name, o, self) => {
    const t = T(name), hit = (keys, when, label) => { if ((!when || when(o)) && rows(name).some((r) => r !== self && (!when || when(r)) && keys.every((k) => r[k] === o[k]))) pe(409, '23505', 'duplicate key value violates unique constraint "' + label + '"'); };
    hit(t.pk, null, name + '_pkey');
    for (const u of UNIQ[name] || []) hit(u.keys, u.when, u.name);
  };
  async function handler(url, init) {
    if (opts.latency) await sleep(opts.latency);
    const method = (init && init.method) || 'GET';
    if (url.pathname.startsWith('/storage/v1/object/')) { // 서명 주소
      const p = decodeURIComponent(url.pathname.slice('/storage/v1/object/'.length));
      if (!/^[\w./-]+$/.test(p)) return J({ message: 'Invalid key: ' + p.slice(0, 60) }, 400);
      return p.startsWith('upload/sign/') ? J({ url: '/object/' + p + '?token=t' }) : J({ signedURL: '/object/' + p + '?token=t' });
    }
    const name = url.pathname.replace(/^\/rest\/v1\//, '');
    st.calls++; st.byTable[name] = (st.byTable[name] || 0) + 1; if (method !== 'GET') st.writes++;
    try {
      const body = init && init.body ? JSON.parse(init.body) : undefined;
      if (method === 'GET') {
        let r = rows(name).filter(filter(name, url.searchParams));
        if (opts.order === 'reverse') r = r.slice().reverse();
        for (const o of (url.searchParams.get('order') || '').split(',').filter(Boolean).reverse()) { const [k, dir] = o.split('.'), s = dir === 'desc' ? -1 : 1; if (!T(name).cols[k]) pe(400, '42703', 'column ' + name + '.' + k + ' does not exist'); r = r.slice().sort((a, b) => (a[k] < b[k] ? -s : a[k] > b[k] ? s : 0)); }
        const lim = Math.min(+url.searchParams.get('limit') || Infinity, opts.maxRows || 1000), off = +url.searchParams.get('offset') || 0;
        const page = r.slice(off, off + lim);
        return J(page.map((x) => outRow(name, x)), 200, /count=exact/.test((init && init.headers && init.headers.prefer) || '') ? { 'content-range': (page.length ? off + '-' + (off + page.length - 1) : '*') + '/' + r.length } : {});
      }
      if (method === 'POST') {
        const o = checked(name, body, true), t = T(name);
        if (name === 'enrollments' && isFull(o, rows('courses'), rows(name))) o.status = 'pending'; // schema.sql 의 lms_capacity 트리거
        try { uniq(name, o); } catch (e) { if (/ignore-duplicates/.test((init.headers && init.headers.prefer) || '')) return J([], 201); throw e; }
        rows(name).push(o); return J([outRow(name, o)], 201);
      }
      if (method === 'PATCH') {
        const f = filter(name, url.searchParams);
        if (!body || !Object.keys(body).length) return J([]); // PostgREST: 바꿀 칸이 없으면 UPDATE 를 못 만들어 빈 결과를 돌려줘요(QueryBuilder 의 "WHERE false")
        const o = checked(name, body, false), hit = rows(name).filter(f);
        for (const r of hit) uniq(name, { ...r, ...o }, r);
        for (const r of hit) { Object.assign(r, o); if (opts.order === 'heap') { const a = rows(name); a.splice(a.indexOf(r), 1); a.push(r); } }
        return J(hit.map((x) => outRow(name, x)));
      }
      return J({ message: 'method' }, 405);
    } catch (e) {
      if (!(e instanceof PgErr)) throw e;
      errors.push(method + ' ' + name + ' → ' + e.status + ' ' + e.code + ' ' + e.message);
      return J({ code: e.code, details: null, hint: null, message: e.message }, e.status);
    }
  }
  // 시험 자료는 검사 없이 넣어요(시각만 표준 모양)
  for (const name of Object.keys(seedData || {})) for (const r of seedData[name]) { const t = SCHEMA[name]; if (!t) continue; const o = {}; for (const k of Object.keys(t.cols)) { const d = t.cols[k].def; o[k] = r[k] !== undefined ? (t.cols[k].type === 'ts' && r[k] ? new Date(r[k]).toISOString() : r[k]) : (d === undefined ? null : typeof d === 'function' ? d() : d); } rows(name).push(o); }
  return { db, errors, st, handler, opts };
}

// 가짜 아임웹
export function fakeImweb() {
  const im = { members: {}, orders: {}, products: [], options: {}, groups: [], tokenFail: false, apiFail: 0, netFail: false, calls: [] };
  im.handler = async (url, init) => {
    im.calls.push(((init && init.method) || 'GET') + ' ' + url.pathname + url.search);
    if (im.latency) await sleep(im.latency);
    const J = (d, s) => new Response(JSON.stringify(d), { status: s || 200, headers: { 'content-type': 'application/json' } });
    if (im.netFail) throw new TypeError('fetch failed');
    if (url.pathname === '/oauth2/token') return im.tokenFail ? J({ message: 'invalid_grant' }, 400) : J({ data: { accessToken: 'a' + Date.now(), refreshToken: 'r' + Date.now() } });
    if (im.apiFail) return J({ message: 'down' }, im.apiFail);
    if (url.pathname === '/member-info/members') { const code = url.searchParams.get('memberCode'); const list = code ? (im.members[code] ? [im.members[code]] : []) : Object.values(im.members); return J({ data: { list, totalPage: 1 } }); }
    if (url.pathname === '/member-info/groups') return J({ data: { list: im.groups, totalPage: 1 } });
    let g; if ((g = url.pathname.match(/^\/member-info\/groups\/(.+)\/members$/))) return J({ data: { list: Object.values(im.members).filter((x) => (x.group || []).includes(decodeURIComponent(g[1]))), totalPage: 1 } });
    if ((g = url.pathname.match(/^\/member-info\/members\/[^/]+\/(carts|wish-list)$/)) && im.baskets) return J({ data: { list: im.baskets[g[1]] } });
    if (url.pathname === '/products') return J({ data: [{ list: im.products, totalPage: 1 }] }); // 상품 쪽은 문서에 data 가 배열로 적혀 있어요
    if ((g = url.pathname.match(/^\/products\/(\d+)\/option-details$/))) return J({ data: [{ list: im.options[g[1]] || [], totalPage: 1 }] });
    if (url.pathname === '/orders') { const g = (k) => url.searchParams.get(k), code = g('memberCode'); im.orderReads = (im.orderReads || []).concat(url.search); // 시각이 적힌 주문만 시각 조건으로 걸러요(wtime 주문 · cancelAt 취소 접수)
      return J({ data: { list: Object.values(im.orders).filter((o) => (!code || o.memberCode === code) && (!g('startWtime') || !o.wtime || o.wtime >= g('startWtime')) && (!g('startCancelRequestTime') || (o.cancelAt || '') >= g('startCancelRequestTime')) && !g('startReturnRequestTime')), totalPage: 1 } }); }
    let m; if ((m = url.pathname.match(/^\/orders\/(.+)$/))) { const o = im.orders[decodeURIComponent(m[1])]; return o ? J({ data: o }) : J({ message: 'nf' }, 404); }
    if (url.pathname === '/site-info') return J({ data: { unitList: [{ unitCode: 'u1' }] } });
    return J({}, 404);
  };
  return im;
}
export const IMWEB_ENV = { IMWEB_CLIENT_ID: 'cid', IMWEB_CLIENT_SECRET: 'cs', IMWEB_API_BASE: 'http://imweb.fake', IMWEB_UNIT_CODE: 'u1' };
// 아임웹 주문 원본 모양. prods: 번호 또는 { no, st }
export const order = (no, member, prods, pay, extra) => ({ orderNo: no, memberCode: member, ordererName: '주문자이름', ordererEmail: 'orderer@example.com', ordererCall: '01000000000', payments: pay === null ? [] : [].concat(pay || 'PAYMENT_COMPLETE').map((p) => ({ paymentStatus: p })), sections: prods.map((p) => (typeof p === 'object' ? { orderSectionStatus: p.st, sectionItems: [{ productInfo: { prodNo: p.no } }] } : { orderSectionStatus: 'PRODUCT_PREPARATION', sectionItems: [{ productInfo: { prodNo: p } }] })), ...(extra || {}) });

// 전역 fetch 를 한 번만 바꿔서 pg.fake / imweb.fake 로 가는 요청만 가로채요
const routes = { pg: null, im: null };
globalThis.fetch = async (input, init) => {
  const url = new URL(typeof input === 'string' ? input : input.url);
  if (url.origin === 'http://pg.fake' && routes.pg) return routes.pg.handler(url, init);
  if (url.origin === 'http://imweb.fake' && routes.im) return routes.im.handler(url, init);
  return realFetch(input, init);
};

// 서버 한 벌. o: { pg: true | {latency, order, maxRows} (실제 supabase-store + 가짜 PostgREST) , imweb: true (가짜 아임웹 연결), env, seed }
export function mk(o) {
  o = o || {};
  const sd = o.seed === undefined ? seed() : o.seed;
  let store, pg = null, im = null;
  if (o.pg) { pg = fakePg(sd, o.pg === true ? {} : o.pg); routes.pg = pg; store = supabaseStore({ SUPABASE_URL: 'http://pg.fake', SUPABASE_SERVICE_ROLE_KEY: 'k' }); }
  else store = memoryStore(sd);
  const db = pg ? pg.db : store.db;
  const env = { ...ENV, ...(o.imweb ? IMWEB_ENV : {}), ...(o.env || {}) };
  if (o.imweb) { im = fakeImweb(); routes.im = im; (db.settings = db.settings || []).push({ key: 'imweb', value: { accessToken: 'a', refreshToken: 'r', at: Date.now() }, updated_at: NOW() }); }
  const call = async (method, p, body, token, x) => {
    x = x || {};
    const headers = { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}), ...(x.headers || {}) };
    const init = { method, headers };
    if (x.raw !== undefined) init.body = x.raw; else if (body !== undefined && body !== null) init.body = JSON.stringify(body);
    const r = await app.handle(new Request('http://x' + p, init), env, store);
    const text = await r.text(); let data = null; try { data = JSON.parse(text); } catch (e) { data = text; }
    return { status: r.status, data, headers: Object.fromEntries(r.headers) };
  };
  const adm = (m, p, b) => call(m, p, b, env.ADMIN_TOKEN);
  const login = async (code, name) => { const r = await call('POST', '/auth/session', { memberCode: code || MEMBER, ...(name ? { name } : {}) }); if (r.status !== 200) throw new Error('login ' + r.status + ' ' + JSON.stringify(r.data)); return r.data.token; };
  return { store, db, pg, im, env, call, adm, login };
}
