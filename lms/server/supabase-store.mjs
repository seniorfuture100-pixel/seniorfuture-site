// 운영 DB(Supabase PostgREST). 12/5 실제 서버에서 읽기·쓰기·파일 올리기 확인(파일 내려받기 주소는 관리자 화면에서 확인 필요).
// env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (서버 환경 변수에만 — 저장소·브라우저에 넣지 않아요)
export function supabaseStore(env) {
  const base = env.SUPABASE_URL + '/rest/v1/';
  const h = { apikey: env.SUPABASE_SERVICE_ROLE_KEY, authorization: 'Bearer ' + env.SUPABASE_SERVICE_ROLE_KEY, 'content-type': 'application/json' };
  const qs = (where) => Object.keys(where || {}).map((k) => k + '=eq.' + encodeURIComponent(where[k])).join('&');
  async function call(method, path, body, prefer) {
    const r = await fetch(base + path, { method, headers: prefer ? { ...h, prefer } : h, body: body ? JSON.stringify(body) : undefined });
    if (!r.ok) throw new Error('DB ' + r.status + ' ' + (await r.text()).slice(0, 200));
    return r.status === 204 ? [] : r.json();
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
    signDownload: (path) => sign('sign/lms-tasks/' + path, { expiresIn: 600 }, 'signedURL'),
    list: (table, where) => call('GET', table + '?' + qs(where)),
    get: async (table, where) => (await call('GET', table + '?' + qs(where) + '&limit=1'))[0] || null,
    insert: async (table, row) => (await call('POST', table, row, 'return=representation'))[0],
    update: (table, where, patch) => call('PATCH', table + '?' + qs(where), patch, 'return=representation'),
    // memory-store 와 같게: 있으면 고치되 null 로 기존 값을 지우지 않고 created_at 은 그대로
    async upsert(table, row, keys) {
      const where = Object.fromEntries(keys.map((k) => [k, row[k]]));
      const old = await this.get(table, where);
      if (!old) return this.insert(table, row);
      const patch = {};
      for (const k of Object.keys(row)) if (k !== 'created_at' && !keys.includes(k) && (row[k] !== null || old[k] == null)) patch[k] = row[k];
      return Object.keys(patch).length ? (await this.update(table, where, patch))[0] : old;
    }
  };
}
