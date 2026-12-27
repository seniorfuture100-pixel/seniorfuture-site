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
    throw Object.assign(new Error('Vimeo ' + r.status + ' ' + (j.developer_message || j.error || '')), { vimeo: r.status });
  }
  return r.status === 204 ? null : r.json();
}

// Vimeo 상태 → 런런과 같은 네 가지 안내
const STATE = { available: 'ready', uploading: 'uploading', transcode_starting: 'encoding', transcoding: 'encoding', uploading_error: 'failed', transcoding_error: 'failed', quota_exceeded: 'failed', total_cap_exceeded: 'failed' };

const FIELDS = 'fields=uri,name,duration,status,created_time,pictures.base_link';
const shape = (v) => ({ id: v.uri.split('/').pop(), name: v.name, duration: v.duration || 0, state: STATE[v.status] || 'checking', thumb: (v.pictures && v.pictures.base_link) || '', at: v.created_time });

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
  await allow(env, id);
  return { id, uploadLink: j.upload.upload_link };
}

// 영상 길이(초). 처리 중이면 0
export async function duration(env, id) { return Math.round((await call(env, 'GET', '/videos/' + id + '?fields=duration')).duration) || 0; }

export async function rename(env, id, name) { await call(env, 'PATCH', '/videos/' + id, { name }); }
// 지우면 Vimeo 에서 영상이 완전히 없어져요(되돌릴 수 없음) — 화면에서 한 번 더 물어요
export async function remove(env, id) { await call(env, 'DELETE', '/videos/' + id); }

// 런런의 '영상 재생 허용 다시 맞추기': 라이브러리의 모든 영상에 허용 도메인을 다시 넣어요
export async function resync(env) {
  const vids = await list(env);
  for (const v of vids) await allow(env, v.id);
  return { videos: vids.length, domains: domains(env) };
}
