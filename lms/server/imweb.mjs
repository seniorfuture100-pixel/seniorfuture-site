// 아임웹 Open API 연결 — ⚠ 미검증: 아임웹 개발자센터에 앱을 등록한 뒤 실제 응답을 보고 맞춰야 해요.
// 주소·필드 이름은 developers-docs.imweb.me 문서(11/2 조사) 기준 추정이라, 바뀌는 부분을 이 파일 한 곳에 모았어요.
// app.mjs 는 아래 4개 함수가 돌려주는 '정리된 모양'만 써요:
//   getMember → { name, email, phone } | null
//   getOrder  → { orderNo, memberCode, name, email, phone, productNos:[번호], paid:bool, canceled:bool } | null
//   recentOrders → 위 모양의 배열 (최근 주문)
//   orderNoOf(webhookBody) → 주문 번호
// 필요한 env: IMWEB_API_BASE(기본 https://openapi.imweb.me), IMWEB_ACCESS_TOKEN
// shortcut: 토큰 자동 갱신 없음(Access 2시간·Refresh 90일) — 운영 전에 갱신 토큰 저장·교체를 넣어야 해요.

export const ready = (env) => !!env.IMWEB_ACCESS_TOKEN;

async function call(env, path) {
  const r = await fetch((env.IMWEB_API_BASE || 'https://openapi.imweb.me') + path, { headers: { authorization: 'Bearer ' + env.IMWEB_ACCESS_TOKEN } });
  if (!r.ok) return null;
  const j = await r.json();
  return j && j.data !== undefined ? j.data : j;
}

export async function getMember(env, code) {
  const d = await call(env, '/member-info/members/' + encodeURIComponent(code));
  return d ? { name: d.name || '', email: d.email || '', phone: d.callnum || d.phone || '' } : null;
}

const PAID = /PAY_COMPLETE|PAYMENT_COMPLETE|DEPOSIT_COMPLETE|PRODUCT_PREPARATION|STANDBY|SHIPPING|COMPLETE|TRADE_END/i;
const CANCELED = /CANCEL|REFUND|RETURN/i;
function shape(o) {
  if (!o) return null;
  const items = [].concat(...(o.sections || o.orderSections || []).map((s) => s.sectionItems || s.items || []), o.items || []);
  const status = String(o.orderStatus || o.status || '') + ' ' + (o.sections || []).map((s) => s.orderSectionStatus || '').join(' ');
  return {
    orderNo: String(o.orderNo || o.order_no || ''), memberCode: o.memberCode || o.memberUid || (o.orderer && o.orderer.memberCode) || '',
    name: o.ordererName || (o.orderer && o.orderer.name) || '', email: o.ordererEmail || (o.orderer && o.orderer.email) || '', phone: o.ordererCall || (o.orderer && o.orderer.call) || '',
    productNos: items.map((i) => +(i.prodNo || (i.productInfo && i.productInfo.prodNo) || 0)).filter(Boolean),
    canceled: CANCELED.test(status), paid: PAID.test(status) && !/DEPOSIT_WAIT|PAY_WAIT/i.test(status)
  };
}
export const getOrder = async (env, orderNo) => shape(await call(env, '/orders/' + encodeURIComponent(orderNo)));
export async function recentOrders(env) {
  const d = await call(env, '/orders?page=1&limit=50');
  return ((d && (d.list || d)) || []).map(shape).filter((o) => o && o.memberCode);
}
export const orderNoOf = (body) => String((body && (body.orderNo || (body.data && body.data.orderNo))) || '');
