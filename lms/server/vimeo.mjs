// 영상 라이브러리: 사장님 Vimeo 계정에 영상을 올리고(tus 이어 올리기) 목록·처리 상태를 받아요.
// 런런도 같은 방식이에요(런런 관리자 화면 코드에 tus 업로드 + Vimeo 플레이어, 처리방침 위탁처 Vimeo — 12/5 확인).
// env: VIMEO_TOKEN (Vimeo 개인 토큰, 권한 public·private·upload·edit — 서버 Secrets 에만), ALLOW_ORIGINS (재생 허용 도메인으로도 써요)
// ⚠ 아래 API 주소·필드는 Vimeo 공개 문서 기준 기억이에요. 실제 토큰으로 처음 올릴 때 확인이 필요해요.
const API = 'https://api.vimeo.com';

export const configured = (env) => !!env.VIMEO_TOKEN;
// 강의실이 열리는 주소(https://seniorfuture.kr 등)에서만 영상이 재생되게 해요
export const domains = (env) => [...new Set(String(env.ALLOW_ORIGINS || '').split(',').map((s) => s.trim().replace(/^https?:\/\//, '').replace(/[:/].*$/, '')).filter((d) => d && d !== 'localhost'))];

async function call(env, method, path, body) {
  const r = await (env.VIMEO_FETCH || fetch)(new Request((env.VIMEO_API || API) + path, {
    method, body: body ? JSON.stringify(body) : undefined,
    headers: { authorization: 'bearer ' + env.VIMEO_TOKEN, accept: 'application/vnd.vimeo.*+json;version=3.4', 'content-type': 'application/json' }
  }));
  if (!r.ok) {
    const j = await r.json().catch(() => ({}));
    const bad = (j.invalid_parameters || []).map((x) => x.field).filter(Boolean); // 무료 요금제는 잠금(privacy)을 403 이 아니라 400 으로 거절해요(12/27 실제 응답)
    throw Object.assign(new Error('Vimeo ' + r.status + ' ' + (j.developer_message || j.error || '') + (bad.length ? ' [' + bad.join(', ') + ']' : '')), { vimeo: r.status === 400 && bad.some((f) => /^privacy/.test(f)) ? 403 : r.status });
  }
  return r.status === 204 ? null : r.json();
}

// Vimeo 상태 → 런런과 같은 네 가지 안내
const STATE = { available: 'ready', uploading: 'uploading', transcode_starting: 'encoding', transcoding: 'encoding', uploading_error: 'failed', transcoding_error: 'failed', quota_exceeded: 'failed', total_cap_exceeded: 'failed' };

const FIELDS = 'fields=uri,name,duration,status,created_time,pictures.base_link,privacy.embed,privacy.view';
const shape = (v) => ({ id: v.uri.split('/').pop(), name: v.name, duration: v.duration || 0, state: STATE[v.status] || 'checking', thumb: (v.pictures && v.pictures.base_link) || '', at: v.created_time, locked: ((v.privacy || {}).embed || '') === 'whitelist',
  hidden: (v.privacy || {}).view === 'nobody' || (v.privacy || {}).embed === 'private' }); // 수강생에게 안 보이는 영상. 유료 요금제가 끝나면 Vimeo 가 잠근 영상을 저절로 이렇게 바꿔요(다시 결제하면 돌아옴)

// 100개가 넘으면 쪽을 이어 읽어요. shortcut: 2,000개(20쪽)까지
export async function list(env) {
  const all = [];
  for (let page = 1; page <= 20; page++) {
    const j = await call(env, 'GET', '/me/videos?per_page=100&page=' + page + '&sort=date&direction=desc&' + FIELDS), rows = j.data || [];
    all.push(...rows);
    if (!rows.length || all.length >= (j.total || 0)) break;
  }
  return all.map(shape);
}
export const one = async (env, id) => shape(await call(env, 'GET', '/videos/' + id + '?' + FIELDS));

export async function allow(env, id) {
  for (const d of domains(env)) await call(env, 'PUT', '/videos/' + id + '/privacy/domains/' + encodeURIComponent(d));
}

// 새 영상 자리를 만들고 브라우저가 파일을 보낼 tus 주소를 돌려줘요. vimeo.com 에서는 숨기고, 허용 도메인에서만 재생
export async function create(env, name, size) {
  const j = await call(env, 'POST', '/me/videos', {
    name, upload: { approach: 'tus', size },
    privacy: { view: 'disable', embed: 'whitelist', download: false, comments: 'nobody', add: false },
    embed: { title: { name: 'hide', owner: 'hide', portrait: 'hide' }, buttons: { like: false, watchlater: false, share: false, embed: false }, logos: { vimeo: false } }
  });
  const id = j.uri.split('/').pop();
  try { await allow(env, id); } catch (e) { await remove(env, id).catch(() => {}); throw e; } // 도메인을 못 넣으면 방금 만든 빈 자리를 지워요(다시 누를 때마다 빈 영상이 쌓이지 않게)
  return { id, uploadLink: j.upload.upload_link };
}

// 영상 길이(초). 처리 중이면 0
export async function duration(env, id) { return Math.round((await call(env, 'GET', '/videos/' + id + '?fields=duration')).duration) || 0; }

export async function rename(env, id, name) { await call(env, 'PATCH', '/videos/' + id, { name }); }
// 지우면 Vimeo 에서 영상이 완전히 없어져요(되돌릴 수 없음) — 화면에서 한 번 더 물어요
export async function remove(env, id) { await call(env, 'DELETE', '/videos/' + id); }

// 계정 상태(환경설정 '영상(Vimeo) 연결'): 요금제 이름과 저장 용량. 결제하면 이 값이 바뀌고 나머지 기능은 저절로 켜져요
export async function account(env) { const j = await call(env, 'GET', '/me?fields=account,upload_quota.space'), s = (j.upload_quota || {}).space || {}; return { plan: j.account || '', free: /^(basic|free)$/i.test(j.account || ''), used: s.used || 0, max: s.max || 0 }; }

// Vimeo 에서 바로 올린 영상을 우리 사이트에서만 재생되게 잠가요(vimeo.com 에서도 안 보여요). 요금제가 안 되면 403
export async function lock(env, id) { await call(env, 'PATCH', '/videos/' + id, { privacy: { view: 'disable', embed: 'whitelist' } }); await allow(env, id); }

// 런런의 '영상 재생 허용 다시 맞추기': 허용 도메인을 다시 넣고, 강의에 쓰는데 아무 데서나 재생되는 영상(used)은 잠가요. 강의에 안 쓰는 공개 영상(홍보용 등)의 공개 범위는 건드리지 않아요
// onlyNew: 이미 잠긴 영상의 도메인은 다시 넣지 않아요(5분마다 도는 점검용)
export async function resync(env, used, onlyNew) {
  const vids = await list(env); let locked = 0, blocked = 0;
  for (const v of vids) {
    if (v.locked) { if (!onlyNew) await allow(env, v.id); }
    else if (used.has(v.id)) await lock(env, v.id).then(() => locked++, (e) => { if (e.vimeo !== 403) throw e; blocked++; });
  }
  return { videos: vids.length, locked, blocked, domains: domains(env) };
}