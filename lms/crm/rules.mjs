// 고객 묶기 조건. 화면(index.html)과 서버(server/crm.mjs)가 같은 규칙을 써요.
// 고객 한 줄(row)의 모양은 server/crm.mjs 의 load() 가 만들어요. 조건 하나 = { f: 종류, ... }

const DAY = 864e5;
const DATES = { __proto__: null, join: 'joinedAt', login: 'loginAt', seen: 'seenAt', order: 'lastOrderAt' };
const TEXTS = { __proto__: null, name: 1, email: 1, phone: 1 };
const digits = (v) => String(v || '').replace(/\D/g, '');
const num = (v, max) => { const n = v === '' || v === null || v === undefined ? NaN : +v; return Number.isFinite(n) && n >= 0 && n <= max ? n : null; };
const one = (v, list) => (list.includes(v) ? v : null);
const text = (v, max) => String(v === null || v === undefined ? '' : v).trim().slice(0, max);

// 밖에서 온 조건을 아는 칸만 남겨 다시 만들어요. 값이 모자라면 null(아직 다 고르지 않은 조건)
export function clean(r) {
  if (!r || typeof r !== 'object') return null;
  const f = r.f;
  if (TEXTS[f]) { const v = text(r.v, 60); return v ? { f, v } : null; }
  if (f === 'sms' || f === 'mail') { const v = one(r.v, ['Y', 'N', '?']); return v && { f, v }; }
  if (f === 'kind') { const v = one(r.v, ['member', 'guest']); return v && { f, v }; }
  if (DATES[f]) {
    if (r.op === 'none') return { f, op: 'none' };
    if (r.op === 'from' || r.op === 'to') return /^\d{4}-\d\d-\d\d$/.test(r.d || '') && !isNaN(Date.parse(r.d)) ? { f, op: r.op, d: r.d } : null;
    const n = num(r.n, 3650); return one(r.op, ['in', 'over']) && n !== null ? { f, op: r.op, n } : null;
  }
  if (f === 'spent' || f === 'count') { const n = num(r.n, 1e10); return one(r.op, ['gte', 'lte']) && n !== null ? { f, op: r.op, n } : null; }
  if (f === 'product') { const v = one(r.v, ['any', 'free', 'paid', 'tried']) || (num(r.v, 1e9) ? String(+r.v) : null); return v && one(r.op, ['yes', 'no']) ? { f, v, op: r.op } : null; }
  if (f === 'course') {
    const x = { f, id: text(r.id, 36), st: one(r.st, ['any', 'active', 'wait', 'pending', 'ended', 'stopped', 'none']) || 'any' };
    if (x.st === 'none') return x;
    const min = num(r.min, 100), max = num(r.max, 100), co = text(r.co, 30);
    if (co && x.id) x.co = co;
    if (min !== null) x.min = min;
    if (max !== null) x.max = max;
    if ((min === null && text(r.min, 9)) || (max === null && text(r.max, 9))) return null;
    if (r.task === 'left') x.task = 'left';
    if (r.done === 'Y' || r.done === 'N') x.done = r.done;
    return x;
  }
  return null;
}

const HIT = {
  text: (row, r) => { const v = String(row[r.f] || '').toLowerCase(), q = r.v.toLowerCase(); return v.includes(q) || (r.f === 'phone' && /^[\d\s()+./\u2010-\u2015-]+$/.test(q) && !!digits(q) && digits(v).replace(/^82(?=1)/, '0').includes(digits(q).replace(/^82(?=10\d{6})/, '0'))); },
  agree: (row, r) => (r.v === '?' ? row[r.f] === null : row[r.f] === (r.v === 'Y')),
  date: (row, r, t) => {
    const at = Date.parse(row[DATES[r.f]] || '');
    if (r.op === 'none') return isNaN(at);
    if (isNaN(at)) return false; // 기록이 없는 분은 '기록 없음'으로만 골라요
    if (r.op === 'from') return at >= Date.parse(r.d + 'T00:00:00+09:00');
    if (r.op === 'to') return at < Date.parse(r.d + 'T00:00:00+09:00') + DAY;
    return r.op === 'in' ? t - at <= r.n * DAY : t - at > r.n * DAY;
  },
  // tried = 취소했거나 아직 입금 전인 주문까지 친 '주문한 적'
  product: (row, r) => (r.v === 'tried' ? row.orders.length + row.canceled + row.waiting > 0 : row.orders.some((o) => (r.v === 'any' ? true : r.v === 'free' ? o.free : r.v === 'paid' ? !o.free : o.items.includes(+r.v)))) === (r.op === 'yes'),
  course: (row, r) => {
    const mine = row.courses.filter((c) => !r.id || c.id === r.id);
    if (r.st === 'none') return !mine.length;
    return mine.some((c) => (r.st === 'any' || c.st === r.st) && (!r.co || c.cohort === r.co) && (r.min === undefined || c.percent >= r.min) && (r.max === undefined || c.percent <= r.max) && (!r.task || c.tasksLeft > 0) && (!r.done || c.done === (r.done === 'Y')));
  }
};
export function hit(row, r, t) {
  if (TEXTS[r.f]) return HIT.text(row, r);
  if (r.f === 'sms' || r.f === 'mail') return HIT.agree(row, r);
  if (r.f === 'kind') return row.guest === (r.v === 'guest');
  if (DATES[r.f]) return HIT.date(row, r, t);
  if (r.f === 'spent' || r.f === 'count') { const v = r.f === 'spent' ? row.spent : row.paidCount; return r.op === 'gte' ? v >= r.n : v <= r.n; }
  return HIT[r.f] ? HIT[r.f](row, r) : false;
}
// group = { any: 하나라도 맞으면 / 아니면 모두 맞아야, rules: [조건] }. 조건이 없으면 모두예요
export function pick(rows, group, t) {
  const rules = (group.rules || []).map(clean).filter(Boolean), at = t || Date.now();
  return !rules.length ? rows : rows.filter((row) => (group.any ? rules.some((r) => hit(row, r, at)) : rules.every((r) => hit(row, r, at))));
}

// 자주 쓰는 묶음(지우거나 고칠 수 없고, 눌러서 조건을 바꿔 새 이름으로 저장할 수 있어요)
export const PRESETS = [
  { id: 'p-free', name: '무료만 신청한 분', rules: [{ f: 'product', v: 'free', op: 'yes' }, { f: 'product', v: 'paid', op: 'no' }] },
  { id: 'p-paid', name: '유료로 산 분', rules: [{ f: 'product', v: 'paid', op: 'yes' }] },
  { id: 'p-again', name: '두 번 이상 산 분', rules: [{ f: 'count', op: 'gte', n: 2 }] },
  { id: 'p-never', name: '가입만 한 분', rules: [{ f: 'kind', v: 'member' }, { f: 'product', v: 'tried', op: 'no' }, { f: 'course', id: '', st: 'none' }] },
  { id: 'p-quiet', name: '다녀간 지 2주 넘은 수강생', rules: [{ f: 'course', id: '', st: 'active' }, { f: 'seen', op: 'over', n: 14 }] },
  { id: 'p-unseen', name: '한 번도 안 온 수강생', rules: [{ f: 'course', id: '', st: 'active' }, { f: 'seen', op: 'none' }] },
  { id: 'p-task', name: '과제가 남은 수강생', rules: [{ f: 'course', id: '', st: 'active', task: 'left' }] },
  { id: 'p-done', name: '수료한 분', rules: [{ f: 'course', id: '', st: 'any', done: 'Y' }] },
  { id: 'p-sms', name: '문자 수신에 동의한 분', rules: [{ f: 'sms', v: 'Y' }] }
];
