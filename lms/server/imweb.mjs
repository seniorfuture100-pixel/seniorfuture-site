// 아임웹 Open API 연결. 주소·필드 이름은 공식 문서(developers-docs.imweb.me/reference/openapi.json, 12/5 확인) 기준이에요.
// ⚠ 실제 호출은 아직 못 해 봤어요(개발자센터 앱 등록 뒤 확인). 바뀌는 부분은 이 파일 한 곳에 모았어요.
// app.mjs 는 아래 함수가 돌려주는 '정리된 모양'만 써요:
//   getMember → { name, email, phone, groups } | null(없는 회원). 아임웹이 답하지 못하면 오류를 던져요
//   주문 → { orderNo, memberCode, name, email, phone, productNos:[살아 있는 상품], canceledNos:[취소·반품 끝난 상품], options:[{ no, key }], names:{ 상품 번호: 이름 }, paid, unsure(결제 내역이 비어 결제했는지 알 수 없음), canceled }
// env(서버에만): IMWEB_CLIENT_ID, IMWEB_CLIENT_SECRET, IMWEB_REDIRECT_URI, IMWEB_SITE_CODE, (선택) IMWEB_UNIT_CODE, IMWEB_API_BASE, IMWEB_COHORT_FIELD(주문 품목에서 옵션 값이 든 칸, productInfo.optionDetailCode — 12/27 실제 주문에 이 칸이 있는 것 확인, supabase-entry 의 기본값)
// 토큰(Access 2시간·Refresh 90일, 갱신할 때마다 둘 다 바뀜)은 DB settings 표의 'imweb' 줄에 둬요.

const BASE = (env) => env.IMWEB_API_BASE || 'https://openapi.imweb.me';
// site-info 는 아임웹이 write 를 필수로 요구해요(실제 응답 오류 30156, 12/5 확인). 우리는 읽기만 해요.
// product:read(상품 목록에서 고르기)는 12/6 개발자센터 앱 권한에 넣었어요. 권한이 늘었으니 [다시 연결]을 한 번 해야 토큰에 들어가요.
const SCOPE = 'site-info:write member-info:read order:read product:read';
const conf = async (store) => { const r = await store.get('settings', { key: 'imweb' }); return r ? r.value : null; };
const save = (store, value) => store.upsert('settings', { key: 'imweb', value, updated_at: new Date().toISOString() }, ['key']);
// 토큰이 아닌 칸만 고치기: 읽고 쓰는 사이에 새 토큰이 저장됐으면 옛 토큰으로 덮어쓰지 않게 그만둬요
const tweak = async (store, x) => { const r = await store.get('settings', { key: 'imweb' }); if (r) await store.update('settings', { key: 'imweb', updated_at: r.updated_at }, { value: { ...r.value, ...x }, updated_at: new Date().toISOString() }); };
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
// 아임웹이 답을 안 줄 때 기다리는 시간. 화면이 기다리는 요청은 짧게, 주문 목록(정기 점검)은 길게. 토큰은 끊으면 새 토큰을 잃을 수 있어 조금 더 기다려요
const WAIT = 5000, WAIT_TOKEN = 10000, WAIT_LIST = 15000;

export const configured = (env) => !!(env.IMWEB_CLIENT_ID && env.IMWEB_CLIENT_SECRET);
export async function status(env, store) { const c = await conf(store); return { configured: configured(env), connected: !!(c && c.refreshToken), lost: !!c && (!c.refreshToken || !!c.error), error: (c && c.error) || '', errorAt: c && c.errorAt ? new Date(c.errorAt).toISOString() : null, refreshedAt: c && c.at ? new Date(c.at).toISOString() : null, completed: !!(c && c.completed), completeStatus: (c && c.completeStatus) || 0, completeMsg: (c && c.completeMsg) || '' }; }
export async function ready(env, store) { return configured(env) && !!((await conf(store)) || {}).refreshToken; }
export const authorizeUrl = (env, state) => BASE(env) + '/oauth2/authorize?' + new URLSearchParams({ responseType: 'code', clientId: env.IMWEB_CLIENT_ID, redirectUri: env.IMWEB_REDIRECT_URI, scope: env.IMWEB_SCOPE || SCOPE, siteCode: env.IMWEB_SITE_CODE || '', state });

async function token(env, store, body) {
  const r = await fetch(BASE(env) + '/oauth2/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ clientId: env.IMWEB_CLIENT_ID, clientSecret: env.IMWEB_CLIENT_SECRET, ...body }), signal: AbortSignal.timeout(WAIT_TOKEN) });
  const j = await r.json().catch(() => ({}));
  const d = j.data || j;
  if (!r.ok || !d.accessToken) {
    // 다른 서버가 같은 토큰으로 먼저 갱신했으면(토큰은 한 번만 쓸 수 있어요) 그쪽이 저장한 새 토큰을 써요. 저장이 조금 늦을 수 있어 1초까지 다시 읽어요
    for (let i = 0; body.refreshToken && i < 5; i++) { const n = await conf(store); if (n && n.refreshToken && n.refreshToken !== body.refreshToken) return n; await wait(200); }
    const msg = '아임웹 토큰 발급 실패 ' + r.status + ' ' + String(j.message || '').slice(0, 100);
    if (((await conf(store)) || {}).refreshToken) await tweak(store, { error: msg, errorAt: Date.now() }).catch(() => {}); // 관리자 화면(연결 상태)에 보이게 적어 두고, 성공하면 지워요
    throw new Error(msg);
  }
  const old = (await conf(store)) || {};
  const c = { ...old, accessToken: d.accessToken, refreshToken: d.refreshToken, at: Date.now(), error: '', errorAt: 0 };
  await save(store, c);
  return c;
}
// 사장님이 '아임웹 연결'에서 동의하면 돌아오는 인가 코드 → 토큰 저장
// 토큰을 받은 뒤 '연동 완료'를 아임웹에 알려요(앱 승인 요청의 조건: 사이트 상태가 테스트연동 → 연동완료). 실패해도 연결은 그대로 둬요.
export async function connect(env, store, code) {
  const c = await token(env, store, { grantType: 'authorization_code', redirectUri: env.IMWEB_REDIRECT_URI, code });
  await complete(env, store);
  return c;
}
// configData 는 '아임웹과 협의된 앱만' 보내라고 문서에 있어서 본문 없이 보내요(빈 configData 는 400, 12/6 확인). 관리자 화면에서 다시 보낼 수도 있어요.
export async function complete(env, store) {
  const c = await refresh(env, store, 110);
  if (!c) return null;
  const r = await fetch(BASE(env) + '/site-info/integration-complete', { method: 'PATCH', headers: { authorization: 'Bearer ' + c.accessToken }, signal: AbortSignal.timeout(WAIT) }).catch(() => null);
  const j = r ? await r.json().catch(() => ({})) : {};
  await tweak(store, { completed: !!(r && r.ok), completeStatus: r ? r.status : 0, completeMsg: r && !r.ok ? String((j.error && (j.error.message || j.error.errorCode)) || j.message || '').slice(0, 200) : '' });
  return status(env, store);
}
// 토큰은 갱신할 때마다 옛것이 죽어요 → 한 서버 안에서는 갱신을 하나로 묶고(renewing), 다른 서버와 겹친 것은 token() 이 저장된 새 토큰을 다시 읽어요. bad: 방금 401 을 받은 접근 토큰
const renewing = new WeakMap();
export async function refresh(env, store, maxAgeMin, bad) {
  const good = (c) => (bad ? c.accessToken !== bad : c.accessToken && Date.now() - c.at < maxAgeMin * 60e3), c = await conf(store);
  if (!c || !c.refreshToken) return null;
  if (good(c)) return c;
  if (!renewing.has(store)) renewing.set(store, (async () => { const n = (await conf(store)) || c; return good(n) ? n : token(env, store, { grantType: 'refresh_token', refreshToken: n.refreshToken }); })().finally(() => renewing.delete(store)));
  return renewing.get(store);
}
// strict: 아임웹이 답하지 못하면(5xx·429 등) null 대신 오류를 던져요 — '없는 회원'과 '아임웹 장애'를 구분할 때 써요
async function call(env, store, path, retried, strict, ms) {
  const c = await refresh(env, store, 110);
  if (!c) return null;
  const r = await fetch(BASE(env) + path, { headers: { authorization: 'Bearer ' + c.accessToken }, signal: AbortSignal.timeout(ms || WAIT) });
  if (r.status === 401 && !retried) { await refresh(env, store, 0, c.accessToken); return call(env, store, path, true, strict, ms); }
  if (!r.ok) { if (strict) throw Object.assign(new Error('아임웹 응답 ' + r.status), { status: r.status }); return null; }
  const j = await r.json();
  return j && j.data !== undefined ? j.data : j;
}
async function unit(env, store) {
  if (env.IMWEB_UNIT_CODE) return env.IMWEB_UNIT_CODE;
  const c = await conf(store);
  if (c && c.unitCode) return c.unitCode;
  const d = await call(env, store, '/site-info');
  const u = d && (((d.unitList || d.units || [])[0] || {}).unitCode || d.unitCode);
  if (u) await tweak(store, { unitCode: u });
  return u || '';
}

export async function getMember(env, store, code, sure) {
  const d = await call(env, store, '/member-info/members?' + new URLSearchParams({ page: 1, limit: 1, unitCode: await unit(env, store), memberCode: code }), false, true);
  if (sure && !(d && Array.isArray(d.list))) throw new Error('회원 정보를 읽지 못했습니다'); // sure: 답의 모양이 이상하면 '없는 회원'(null)으로 보지 않아요
  const m = d && (d.list || [])[0];
  return m && m.memberCode === code ? person(m) : null;
}
// ⚠ group 항목의 모양은 문서에 자세히 없어요(실제 응답으로 확인 필요) → 글자·객체 둘 다 받아 그룹 이름·코드를 모아요
const groupsOf = (m) => [].concat(m.group || []).reduce((a, g) => a.concat(typeof g === 'string' ? [g] : [g && g.title, g && g.siteGroupCode]), []).filter(Boolean).map(String);
const person = (m) => ({ code: m.memberCode, name: m.name || '', email: m.email || '', phone: m.callnum || '', groups: groupsOf(m), joinedAt: m.joinTime || null, lastLogin: m.lastLoginTime || null });
const box = (d) => (Array.isArray(d) ? d[0] : d) || {}; // 상품 쪽 응답은 문서에 data 가 [{ list }] 로 적혀 있어요
// 회원 목록 한 쪽(관리자 '수강생 관리': 수강이 없는 회원도) → { total, pages, list }. 읽지 못하면 null
export async function memberPage(env, store, page, limit) {
  const d = await call(env, store, '/member-info/members?' + new URLSearchParams({ page, limit, unitCode: await unit(env, store) }));
  return d && Array.isArray(d.list) ? { total: d.totalCount || d.list.length, pages: d.totalPage || 1, list: d.list.filter((m) => m && m.memberCode).map(person) } : null;
}
// 최근 30일에 가입한 회원, 새로 가입한 순서로 20명. shortcut: 300명(3쪽)까지만 훑어요
export async function recentMembers(env, store) {
  const out = [], unitCode = await unit(env, store);
  for (let page = 1; page <= 3; page++) {
    const d = await call(env, store, '/member-info/members?' + new URLSearchParams({ page, limit: 100, unitCode, joinTimeRangeType: 'GTE', joinTimeRangeValue: new Date(Date.now() - 30 * 864e5).toISOString() }));
    if (!d) return page === 1 ? null : out;
    out.push(...(d.list || []).filter((m) => m && m.memberCode).map(person));
    if (page >= (d.totalPage || 1)) break;
  }
  return out.sort((a, b) => (String(a.joinedAt) < String(b.joinedAt) ? 1 : -1)).slice(0, 20);
}
// 회원 그룹 [{ code, name }] / 그 그룹의 회원(이름이나 코드로 찾아요). 읽지 못하면 null
export async function groups(env, store) {
  const d = await call(env, store, '/member-info/groups?' + new URLSearchParams({ page: 1, limit: 100 }));
  return d ? (d.list || []).map((g) => ({ code: g.siteGroupCode, name: g.title || g.siteGroupCode })) : null;
}
export async function groupMembers(env, store, key) {
  const g = ((await groups(env, store)) || []).find((x) => x.code === key || x.name === key), out = [];
  if (!g) return null;
  for (let page = 1; page <= 20; page++) {
    const d = await call(env, store, '/member-info/groups/' + encodeURIComponent(g.code) + '/members?' + new URLSearchParams({ page, limit: 100, unitCode: await unit(env, store) }));
    if (!d) return null;
    out.push(...(d.list || []).filter((m) => m && m.memberCode).map(person));
    if (page >= (d.totalPage || 1)) break;
  }
  return out;
}
// 모든 회원의 그룹(관리자 '회원·그룹 동기화'). full = 고객 관리용으로 동의·적립금까지. 중간에 답이 없으면 오류를 던져요 — 반만 읽고 그룹에서 빠진 것으로 보지 않게
const yn = (v) => (v === 'Y' ? true : v === 'N' ? false : null); // 값이 오지 않으면 null(모름) — 동의한 것으로 보지 않아요
export async function allMembers(env, store, full) {
  const out = [], unitCode = await unit(env, store);
  for (let page = 1; page <= 200; page++) {
    const d = await call(env, store, '/member-info/members?' + new URLSearchParams({ page, limit: 100, unitCode }), false, true);
    if (!d || !Array.isArray(d.list)) throw new Error('회원 목록을 읽지 못했습니다');
    out.push(...d.list.filter((m) => m && m.memberCode).map((m) => (full ? { ...person(m), uid: m.uid || '', sms: yn(m.smsAgree), mail: yn(m.emailAgree), point: m.point == null ? null : +m.point || 0 } : { code: m.memberCode, groups: groupsOf(m) })));
    if (!d.list.length || page >= (d.totalPage || 1)) break;
  }
  return out;
}
// 검색: 글자가 들어 있는지 봐요. 전화번호를 찾는 것 같으면(숫자와 - 공백 등만) 숫자만 견줘요(010-1234-5678 = 01012345678)
export const found = (q, words, phone) => { const has = (v, x) => String(v || '').toLowerCase().includes(x), s = q.trim().toLowerCase(), n = /^[\d\s()+.-]+$/.test(s) ? s.replace(/\D/g, '') : ''; return words.concat(phone).some((v) => has(v, s)) || (!!n && has(String(phone || '').replace(/\D/g, ''), n)); };
// 회원 검색(강사 지정·손 등록용): 아임웹 회원 목록을 쪽마다 받아 이름·이메일·회원 코드에 글자가 든 사람을 찾아요
// shortcut: 아임웹에 검색 조건이 없어 앞에서부터 최대 2,000명(20쪽)만 훑어요. 회원이 더 많아지면 회원 표를 주기적으로 맞추는 방식으로 바꿔요
export async function searchMembers(env, store, q) {
  const out = [], unitCode = await unit(env, store);
  for (let page = 1; page <= 20 && out.length < 20; page++) {
    const d = await call(env, store, '/member-info/members?' + new URLSearchParams({ page, limit: 100, unitCode }));
    if (!d) break;
    out.push(...(d.list || []).filter((m) => m && m.memberCode && found(q, [m.memberCode, m.name, m.email], m.callnum)).map((m) => ({ code: m.memberCode, name: m.name || '', email: m.email || '', phone: m.callnum || '' })));
    if (page >= (d.totalPage || 1)) break;
  }
  return out;
}
// 상품 목록(상품 동기화). 권한(product:read)이 없으면 null. status: sale 판매 중 · soldout 품절 · nosale 판매 중지. 칸 이름은 공식 문서 기준(12/27), 실제 응답으로는 아직 확인 못 함
export async function products(env, store) {
  const out = [], unitCode = await unit(env, store);
  for (let page = 1; page <= 5; page++) {
    const r = await call(env, store, '/products?' + new URLSearchParams({ page, limit: 100, unitCode })), d = box(r);
    if (!r) return page === 1 ? null : out;
    out.push(...(d.list || []).map((x) => ({ no: +(x.prodNo || x.no) || 0, name: String(x.name || x.prodName || ''), status: String(x.prodStatus || ''), price: x.priceNone === 'Y' || x.price == null ? null : +x.price })).filter((x) => x.no));
    if (page >= (d.totalPage || 1)) break;
  }
  return out;
}
// 상품의 필수 옵션 값 [{ key, label:'기수: 1기', status }] — key 는 주문 품목의 productInfo.optionDetailCode 와 같은 값(공식 문서 기준, 실제 주문으로 확인 필요)
export async function options(env, store, no) {
  const r = await call(env, store, '/products/' + no + '/option-details?' + new URLSearchParams({ page: 1, limit: 100, unitCode: await unit(env, store) }));
  return r ? (box(r).list || []).filter((x) => x && x.optionDetailCode && x.isRequire !== 'N').map((x) => ({ key: String(x.optionDetailCode), label: (x.optionDetailInfoList || []).map((i) => i.name + ': ' + ((i.optionValue || {}).optionValueName || '')).join(' / '), status: String(x.status || '') })) : null;
}

const DEAD = /^(CANCEL_COMPLETE|RETURN_COMPLETE)$/;
const prodNos = (sections) => [].concat(...sections.map((s) => (s.sectionItems || []).map((i) => +((i.productInfo || {}).prodNo) || 0))).filter(Boolean);
// 주문 품목의 옵션 값: 서버에 적어 둔 칸(field) 하나만 읽어요
function optionKey(item, field) {
  if (!field || !/^[a-zA-Z0-9_.]+$/.test(field)) return '';
  const v = field.split('.').reduce((x, k) => (x && typeof x === 'object' && Object.hasOwn(x, k) ? x[k] : null), item);
  return typeof v === 'string' || typeof v === 'number' ? String(v).trim() : '';
}
// 사람이 읽을 옵션 글('기수: 1기'). optionInfo 는 문서에 '옵션 명, 옵션 값' 객체라고만 적혀 있어요(실제 주문으로 확인 필요)
const optionLabel = (item) => { const o = (item.productInfo || {}).optionInfo; return o && typeof o === 'object' ? Object.entries(o).filter(([, v]) => typeof v === 'string' || typeof v === 'number').map(([k, v]) => k + ': ' + v).join(' / ').slice(0, 200) : ''; };
export function shape(o, field) {
  if (!o || !o.orderNo) return null;
  const pays = [].concat(o.payments || []).filter((p) => p && p.paymentStatus), secs = o.sections || [], alive = secs.filter((s) => !DEAD.test(s.orderSectionStatus)), nos = prodNos(alive);
  // 결제 내역이 비어 온 주문: 총 주문 금액이 0원이라고 적혀 있을 때만 결제된 것으로 봐요. 금액이 있거나 모르면 unsure(등록하지 않고 관리자에게 알려요)
  const free = !pays.length && o.totalPrice != null && o.totalPrice !== '' && +o.totalPrice === 0 && !(+o.totalPaymentPrice > 0);
  const refunded = pays.length > 0 && pays.every((p) => /^(REFUND_COMPLETE|CANCELLED_BEFORE_DEPOSIT)$/.test(p.paymentStatus));
  const done = pays.filter((p) => /^(PAYMENT_COMPLETE|PARTIAL_REFUND_COMPLETE)$/.test(p.paymentStatus)), t = Date.parse((done.find((p) => p.paymentCompleteTime) || {}).paymentCompleteTime || o.wtime); // 결제한 때, 없으면 주문한 때(칸 이름은 공식 문서 기준, 실제 주문으로 확인 필요)
  return {
    orderNo: String(o.orderNo), memberCode: /^gu/.test(o.memberCode || '') ? '' : o.memberCode || '', // 아임웹은 비회원 주문에도 gu 로 시작하는 코드를 줘요(실제 주문으로 확인)
    name: o.ordererName || '', email: o.ordererEmail || '', phone: o.ordererCall || '',
    productNos: nos, canceledNos: prodNos(secs.filter((s) => DEAD.test(s.orderSectionStatus))).filter((n) => !nos.includes(n)), // 같은 상품을 2개 사서 1개만 취소했으면 수강은 그대로
    options: alive.flatMap((s) => (s.sectionItems || []).map((i) => ({ no: +((i.productInfo || {}).prodNo) || 0, key: optionKey(i, field), label: optionLabel(i) }))),
    names: Object.fromEntries(secs.flatMap((s) => (s.sectionItems || []).map((i) => i.productInfo || {})).filter((p) => p.prodNo).map((p) => [+p.prodNo, String(p.prodName || '')])),
    unsure: !pays.length && !free, paid: free || !refunded && pays.some((p) => /^(PAYMENT_COMPLETE|PARTIAL_REFUND_COMPLETE)$/.test(p.paymentStatus)), canceled: refunded, paidAt: t ? new Date(t).toISOString() : '',
    at: Date.parse(o.wtime) ? new Date(o.wtime).toISOString() : '', free: !(+o.totalPrice > 0) && !(+o.totalPaymentPrice > 0), amount: Math.max(0, (+o.totalPaymentPrice || 0) - (+o.totalRefundedPrice || 0)) // 고객 관리: 낸 돈 - 돌려준 돈
  };
}
// 없는 주문이면 null, 아임웹이 답하지 못하면 오류
export const getOrder = async (env, store, orderNo) => shape(await call(env, store, '/orders/' + encodeURIComponent(orderNo), false, true).catch((e) => { if (e.status === 404) return null; throw e; }), env.IMWEB_COHORT_FIELD);
// 주문 목록을 끝까지 읽어요(500쪽 = 25,000건까지) → { list, error }. 429(너무 자주 물음)는 cron 일 때 조금 쉬고 두 번 더 물어요
// 읽지 못한 쪽이 있으면 거기서 멈추고 그때까지 읽은 것과 까닭(error)을 돌려줘요. 목록에 없다고 '없는 주문'으로 보면 안 돼요
async function readPages(env, store, query, cron) {
  const seen = new Map(), done = (error) => ({ list: [...seen.values()], error });
  for (let page = 1, tries = 0; page <= 500; page++) {
    let d;
    try { d = await call(env, store, '/orders?' + new URLSearchParams({ page, limit: 50, ...query }), false, true, cron ? WAIT_LIST : 0); } catch (e) {
      if (cron && e.status === 429 && tries++ < 2) { await wait(500 * tries); page--; continue; }
      return done(e);
    }
    if (!d || !Array.isArray(d.list)) return done(new Error('주문 목록을 읽지 못했습니다'));
    for (const x of d.list) { const o = shape(x, env.IMWEB_COHORT_FIELD); if (o && !seen.has(o.orderNo)) seen.set(o.orderNo, o); }
    if (!d.list.length || page >= (d.totalPage || 1)) break;
  }
  return done(null);
}
// 한 회원의 주문(강의실에 들어올 때 바로 맞춰요). 끝까지 읽지 못하면 오류
export async function memberOrders(env, store, code) { const r = await readPages(env, store, { memberCode: code }); if (r.error) throw r.error; return r.list.filter((o) => o.memberCode === code); }
// 최근 90일 주문(정기 점검) → { list, error }. 테스트 연동 앱은 웹훅이 오지 않아서 이 길이 주문 연동의 본선이에요.
export const recentOrders = (env, store) => readPages(env, store, { startWtime: new Date(Date.now() - 90 * 864e5).toISOString() }, true);
// 지금까지의 모든 주문(고객 관리) → { list, error }
export const allOrders = (env, store) => readPages(env, store, {}, true);
// 한 회원의 장바구니(carts)·찜(wish-list)
export async function basket(env, store, uid, kind) {
  const d = await call(env, store, '/member-info/members/' + encodeURIComponent(uid) + '/' + kind + '?' + new URLSearchParams({ unitCode: await unit(env, store) }), false, true);
  return ((d && d.list) || []).map((x) => ({ no: +x.prodNo || 0, name: String(x.prodName || ''), price: x.itemPrice == null ? null : +x.itemPrice, at: x.addTime || null }));
}
// 새로 생긴 일만(30초마다) → { list, error }: 최근 일주일의 새 주문(무통장입금은 며칠 뒤 입금돼요) + 최근 2주에 접수된 취소(접수하고 며칠 뒤 끝나기도 해요) + 최근 일주일에 접수된 반품. 오래된 주문의 취소도 '접수한 때'로 찾아요
export async function freshOrders(env, store) {
  const ago = (d) => new Date(Date.now() - d * 864e5).toISOString();
  const r = await Promise.all([{ startWtime: ago(7) }, { startCancelRequestTime: ago(14) }, { startReturnRequestTime: ago(7) }].map((q) => readPages(env, store, q, true)));
  return { list: [...new Map(r.flatMap((x) => x.list).map((o) => [o.orderNo, o])).values()], error: (r.find((x) => x.error) || {}).error || null };
}
// 점검용: 아임웹이 실제로 준 응답을 상태 코드와 함께 그대로 돌려줘요(관리자만 불러요)
export async function probe(env, store, path) {
  const c = await conf(store); if (!c) return { status: 0, body: null };
  const r = await fetch(BASE(env) + path, { headers: { authorization: 'Bearer ' + c.accessToken }, signal: AbortSignal.timeout(WAIT_LIST) });
  let body = null; try { body = await r.json(); } catch (e) {}
  return { status: r.status, body };
}
export const orderNoOf = (body) => String((body && (body.orderNo || (body.data && body.data.orderNo))) || '');
