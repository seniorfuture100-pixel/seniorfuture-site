// 운영 DB(Supabase PostgREST). 12/5 실제 서버에서 읽기·쓰기·파일 올리기 확인(파일 내려받기 주소는 관리자 화면에서 확인 필요).
// env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (서버 환경 변수에만 — 저장소·브라우저에 넣지 않아요)
// ⚠ 12/26 에 바꾼 부분(쪽 나눠 읽기·겹침 무시 넣기)은 가짜 PostgREST(dev/fake-pg.mjs)로만 확인했어요. 실제 서버 확인 필요.
const KEY = { members: 'code', settings: 'key', progress: 'member_code,lesson_id', quiz_results: 'member_code,course_id', submissions: 'assignment_id,member_code', material_opens: 'member_code,course_id,title', certificates: 'member_code,course_id', crm_notes: 'code' }; // 쪽을 나눠 읽을 때 줄 순서가 흔들리지 않게 하는 정렬 칸(나머지 표는 id)
const PAGE = 1000;
export function supabaseStore(env) {
  const base = env.SUPABASE_URL + '/rest/v1/';
  const h = { apikey: env.SUPABASE_SERVICE_ROLE_KEY, authorization: 'Bearer ' + env.SUPABASE_SERVICE_ROLE_KEY, 'content-type': 'application/json' };
  const qs = (where) => Object.keys(where || {}).map((k) => k + '=eq.' + encodeURIComponent(where[k])).join('&');
  async function call(method, path, body, prefer) {
    const r = await fetch(base + path, { method, headers: prefer ? { ...h, prefer } : h, body: body ? JSON.stringify(body) : undefined });
    if (!r.ok) {
      const t = (await r.text()).slice(0, 200), bad = r.status === 400 && /"(22\w{3}|23502)"/.test(t);
      if (bad && method === 'GET') return []; // 조건 값의 형식이 틀리면(uuid 자리에 abc 등) '그런 줄 없음'과 같아요
      const e = new Error('DB ' + r.status + ' ' + t);
      e.dup = r.status === 409 && t.includes('23505'); // 고유 조건에 걸림(이미 있는 줄)
      e.input = bad;                                   // 넣은 값의 형식·범위가 틀림 → 서버가 400 으로 답해요
      throw e;
    }
    if (r.status === 204) return [];
    const rows = await r.json();
    if (Array.isArray(rows)) rows.total = +String(r.headers.get('content-range') || '').split('/')[1]; // count=exact 로 물었을 때 전체 줄 수
    return rows;
  }
  // 과제 파일: 비공개 버킷 lms-tasks. 서명된 주소로만 올리고(브라우저 → 저장소 직접) 내려받아요
  async function sign(path, body, key) {
    const r = await fetch(env.SUPABASE_URL + '/storage/v1/object/' + path, { method: 'POST', headers: h, body: JSON.stringify(body || {}) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j[key]) throw new Error('저장소 ' + r.status + ' ' + (j.message || ''));
    return env.SUPABASE_URL + '/storage/v1' + j[key];
  }
  return {
    signUpload: (path) => sign('upload/sign/lms-tasks/' + path, {}, 'url'),
    signDownload: async (path, name) => (await sign('sign/lms-tasks/' + path, { expiresIn: 600 }, 'signedURL')) + (name ? '&download=' + encodeURIComponent(name) : ''), // name 을 주면 그 이름으로 바로 저장돼요(실제 저장소에서 확인 필요)
    // opt: { order: 'created_at.desc', limit: 100 } 를 주면 그만큼만, 안 주면 끝까지(서버가 한 번에 1,000줄까지만 줘서 쪽을 나눠 읽어요)
    async list(table, where, opt) {
      const q = table + '?' + qs(where) + '&order=' + ((opt && opt.order) || KEY[table] || 'id');
      if (opt && opt.limit) return call('GET', q + '&limit=' + opt.limit);
      const out = [];
      for (;;) {
        const page = await call('GET', q + '&limit=' + PAGE + '&offset=' + out.length, null, 'count=exact');
        out.push(...page);
        if (!page.length || !(page.total > out.length)) return out;
      }
    },
    get: async (table, where) => (await call('GET', table + '?' + qs(where) + '&limit=1'))[0] || null,
    insert: async (table, row) => (await call('POST', table, row, 'return=representation'))[0],
    // 바꿀 칸이 없으면 지금 줄을 그대로 돌려줘요(빈 PATCH 는 PostgREST 가 빈 목록을 줘서 '없는 줄'로 보였어요)
    update(table, where, patch) { return Object.keys(patch).length ? call('PATCH', table + '?' + qs(where), patch, 'return=representation') : this.list(table, where); },
    // memory-store 와 같게: 있으면 고치되 null 로 기존 값을 지우지 않고 created_at 은 그대로
    async upsert(table, row, keys) {
      const where = Object.fromEntries(keys.map((k) => [k, row[k]]));
      let old = await this.get(table, where);
      if (!old) { // 두 요청이 동시에 넣어도 한쪽만 들어가고 오류가 나지 않게, 겹치면 넣지 않고 아래에서 고쳐요
        const made = await call('POST', table + '?on_conflict=' + keys.join(','), row, 'resolution=ignore-duplicates,return=representation');
        if (made[0]) return made[0];
        old = (await this.get(table, where)) || {};
      }
      const patch = {};
      for (const k of Object.keys(row)) if (k !== 'created_at' && !keys.includes(k) && (row[k] !== null || old[k] == null) && JSON.stringify(row[k]) !== JSON.stringify(old[k])) patch[k] = row[k]; // 같은 값은 다시 쓰지 않아요
      return Object.keys(patch).length ? (await this.update(table, where, patch))[0] : old;
    }
  };
}
