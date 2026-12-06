// Vimeo API 점검 (12/6). 토큰은 환경변수로만 받아요 — 이 공개 저장소에 토큰을 적지 마세요.
//   VIMEO_TOKEN=... node tools/check/vimeo-api.js me                 계정·요금제·남은 용량
//   VIMEO_TOKEN=... node tools/check/vimeo-api.js check <영상번호>     공개 설정·허용 도메인
//   VIMEO_TOKEN=... node tools/check/vimeo-api.js protect <영상번호>   숨김 + 우리 사이트에서만 재생
//   VIMEO_TOKEN=... node tools/check/vimeo-api.js upload <파일> [제목]  올리면서 바로 보호(작은 시험 파일용)
// 토큰 권한(scope): public private edit upload
const fs = require('fs');
const path = require('path');
const API = 'https://api.vimeo.com';
const DOMAINS = ['seniorfuture.kr', 'seniorfuture.imweb.me'];
const T = process.env.VIMEO_TOKEN;
if (!T) { console.error('VIMEO_TOKEN 환경변수가 없어요'); process.exit(1); }
const H = { Authorization: 'bearer ' + T, Accept: 'application/vnd.vimeo.*+json;version=3.4', 'Content-Type': 'application/json' };

async function v(method, url, body) {
  const r = await fetch(url.startsWith('http') ? url : API + url, { method, headers: H, body: body && JSON.stringify(body) });
  const t = await r.text();
  if (!r.ok) throw new Error(method + ' ' + url + ' → ' + r.status + ' ' + t.slice(0, 300));
  return t ? JSON.parse(t) : {};
}

async function protect(id) {
  // view:'disable' = Vimeo 사이트에서 숨김, embed:'whitelist' = 허용 도메인에서만 재생 (Core 이상)
  await v('PATCH', '/videos/' + id, { privacy: { view: 'disable', embed: 'whitelist' } });
  for (const d of DOMAINS) await v('PUT', '/videos/' + id + '/privacy/domains/' + d);
}

async function check(id) {
  const x = await v('GET', '/videos/' + id + '?fields=name,link,player_embed_url,privacy,status,duration');
  const d = await v('GET', '/videos/' + id + '/privacy/domains');
  console.log({ 제목: x.name, 상태: x.status, 길이초: x.duration, 공개: x.privacy, 허용도메인: (d.data || []).map(z => z.domain), 강의실주소: x.player_embed_url });
}

(async () => {
  const [cmd, a, b] = process.argv.slice(2);
  if (cmd === 'me') {
    const m = await v('GET', '/me?fields=name,account,upload_quota');
    console.log({ 이름: m.name, 요금제: m.account, 용량: m.upload_quota && m.upload_quota.space });
  } else if (cmd === 'check') await check(a);
  else if (cmd === 'protect') { await protect(a); await check(a); }
  else if (cmd === 'upload') {
    const buf = fs.readFileSync(a);
    const made = await v('POST', '/me/videos', {
      name: b || path.basename(a),
      upload: { approach: 'tus', size: buf.length },
      privacy: { view: 'disable', embed: 'whitelist' }
    });
    // shortcut: 파일을 한 번에 보내요, 큰 강의 영상(수 GB)은 나눠 보내기로 바꿔야 해요
    const r = await fetch(made.upload.upload_link, { method: 'PATCH', body: buf, headers: { 'Tus-Resumable': '1.0.0', 'Upload-Offset': '0', 'Content-Type': 'application/offset+octet-stream' } });
    if (!r.ok) throw new Error('업로드 실패 ' + r.status);
    const id = made.uri.split('/').pop();
    for (const d of DOMAINS) await v('PUT', '/videos/' + id + '/privacy/domains/' + d);
    console.log('올림:', id, '→ 상품 [강의 영상] 칸에: 1회차 ' + made.link);
    await check(id);
  } else console.log('사용법: me | check <영상번호> | protect <영상번호> | upload <파일> [제목]');
})().catch(e => { console.error(e.message); process.exit(1); });
