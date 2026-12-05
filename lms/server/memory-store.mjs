// 시험용 DB(메모리). supabase-store.mjs 와 같은 5개 함수를 가져요.
const match = (row, where) => Object.keys(where || {}).every((k) => row[k] === where[k]);
export function memoryStore(seed) {
  const db = seed || {};
  const t = (name) => (db[name] = db[name] || []);
  return {
    db,
    // 시험용: 진짜 저장소 대신 시험 서버의 /dev-upload/ 주소를 돌려줘요
    async signUpload(path) { return '/dev-upload/' + path; },
    async signDownload(path) { return '/dev-upload/' + path; },
    async list(table, where) { return t(table).filter((r) => match(r, where)).map((r) => ({ ...r })); },
    async get(table, where) { const r = t(table).find((x) => match(x, where)); return r ? { ...r } : null; },
    async insert(table, row) { t(table).push({ ...row }); return { ...row }; },
    async update(table, where, patch) { return t(table).filter((r) => match(r, where)).map((r) => ({ ...Object.assign(r, patch) })); },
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
