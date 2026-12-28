// 시험용 DB(메모리). supabase-store.mjs 와 같은 함수를 가져요.
const match = (row, where) => Object.keys(where || {}).every((k) => row[k] === where[k]);
// schema.sql 의 기본 키·고유 색인과 같은 규칙(겹치면 e.dup 오류) — 시험 DB 에서도 '같은 줄 두 번'이 막히게
const live = (r) => r.status === 'active' || r.status === 'pending';
const UNIQUE = {
  members: [{ keys: ['code'] }], crm_notes: [{ keys: ['code'] }], settings: [{ keys: ['key'] }], progress: [{ keys: ['member_code', 'lesson_id'] }], quiz_results: [{ keys: ['member_code', 'course_id'] }],
  submissions: [{ keys: ['assignment_id', 'member_code'] }], material_opens: [{ keys: ['member_code', 'course_id', 'title'] }], certificates: [{ keys: ['member_code', 'course_id'] }, { keys: ['no'], when: (r) => /^CERT-/.test(r.no) }],
  enrollments: [{ keys: ['member_code', 'course_id'], when: live }, { keys: ['order_no', 'course_id'], when: (r) => r.source === 'order' && r.order_no != null }],
  webinar_applicants: [{ keys: ['webinar_id', 'phone'], when: (r) => r.phone != null }],
  courses: [{ keys: ['product_no'], when: (r) => r.product_no != null && !(r.opts && r.opts.deleted) }]
};
// schema.sql 의 lms_capacity 트리거와 같은 규칙: 주문 등록을 넣는 순간 정원이 찼으면 '승인 대기'로
export function isFull(row, courses, rows) {
  if (row.status !== 'active' || row.source !== 'order') return false;
  const c = courses.find((x) => x.id === row.course_id), t = Date.now();
  return !!c && c.capacity > 0 && rows.filter((e) => e.course_id === row.course_id && e.status === 'active' && (!e.ends_at || Date.parse(e.ends_at) > t)).length >= c.capacity;
}
export function memoryStore(seed) {
  const db = seed || {};
  const t = (name) => (db[name] = db[name] || []);
  const check = (name, next, self) => {
    for (const u of UNIQUE[name] || []) if ((!u.when || u.when(next)) && t(name).some((r) => r !== self && (!u.when || u.when(r)) && u.keys.every((k) => r[k] === next[k]))) { const e = new Error('DB 409 23505 ' + name + ' ' + u.keys.join(',')); e.dup = true; throw e; }
  };
  return {
    db,
    // 시험용: 진짜 저장소 대신 시험 서버의 /dev-upload/ 주소를 돌려줘요
    async signUpload(path) { return '/dev-upload/' + path; },
    async signDownload(path, name) { return '/dev-upload/' + path + (name ? '?download=' + encodeURIComponent(name) : ''); },
    // opt: { order: 'created_at.desc', limit: 100 }
    async list(table, where, opt) {
      let rows = t(table).filter((r) => match(r, where)).map((r) => ({ ...r }));
      if (opt && opt.order) { const [k, dir] = opt.order.split('.'), s = dir === 'desc' ? -1 : 1; rows.sort((a, b) => (a[k] < b[k] ? -s : a[k] > b[k] ? s : 0)); }
      return opt && opt.limit ? rows.slice(0, opt.limit) : rows;
    },
    async get(table, where) { const r = t(table).find((x) => match(x, where)); return r ? { ...r } : null; },
    async insert(table, row) { if (table === 'enrollments' && isFull(row, t('courses'), t(table))) row = { ...row, status: 'pending' }; check(table, row); t(table).push({ ...row }); return { ...row }; },
    async update(table, where, patch) { const hit = t(table).filter((r) => match(r, where)); for (const r of hit) check(table, { ...r, ...patch }, r); return hit.map((r) => ({ ...Object.assign(r, patch) })); },
    // 있으면 고치고(만든 시각은 그대로) 없으면 넣어요
    async upsert(table, row, keys) {
      const old = t(table).find((r) => keys.every((k) => r[k] === row[k]));
      if (!old) return this.insert(table, row);
      const { created_at, ...rest } = row;
      for (const k of Object.keys(rest)) if (rest[k] !== null || old[k] == null) old[k] = rest[k];
      return { ...old };
    }
  };
}
