// 시험용 가짜 Vimeo: 영상 만들기·목록·도메인 허용·tus 이어 올리기만 흉내 내요. 운영에는 쓰지 않아요.
// uploadBase = 브라우저가 파일을 보낼 주소 앞부분(시험 서버의 /dev-vimeo)
export function fakeVimeo(uploadBase) {
  const vids = new Map(); let n = 900000000;
  const res = (status, body, headers) => new Response(body == null ? null : JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });
  const view = (v) => ({ uri: '/videos/' + v.id, name: v.name, duration: v.offset >= v.size ? 62 : 0, created_time: v.created, status: v.status, pictures: { base_link: v.offset >= v.size ? 'https://i.vimeocdn.com/video/' + v.id : '' }, privacy: { embed: 'whitelist' } });
  return async function (req) {
    const u = new URL(req.url), p = u.pathname.replace(/^.*?(\/me\/|\/videos\/|\/tus\/)/, '$1'), m = req.method;
    if (!/^\/tus\//.test(p) && req.headers.get('authorization') !== 'bearer dev-vimeo') return res(401, { error: '토큰이 틀렸어요' });
    if (p === '/me/videos' && m === 'POST') {
      const b = await req.json(); const id = String(++n);
      if (!(b.upload && b.upload.approach === 'tus' && b.upload.size > 0)) return res(400, { error: 'upload.size 가 필요해요' });
      vids.set(id, { id, name: b.name || '제목 없음', size: b.upload.size, offset: 0, status: 'uploading', created: new Date().toISOString(), domains: [], privacy: b.privacy });
      return res(201, { uri: '/videos/' + id, upload: { approach: 'tus', upload_link: uploadBase + '/tus/' + id } });
    }
    if (p === '/me/videos' && m === 'GET') {
      for (const v of vids.values()) if (v.status === 'transcoding') v.status = 'available'; // 한 번 더 보면 처리가 끝난 것으로 쳐요
      const per = +u.searchParams.get('per_page') || 25, pg = +u.searchParams.get('page') || 1;
      return res(200, { total: vids.size, data: [...vids.values()].reverse().slice((pg - 1) * per, pg * per).map(view) });
    }
    let mm = p.match(/^\/videos\/(\d+)\/privacy\/domains\/([^/]+)$/);
    if (mm && m === 'PUT') { const v = vids.get(mm[1]); if (!v) return res(404, { error: '없는 영상' }); if (!v.domains.includes(mm[2])) v.domains.push(mm[2]); return res(204); }
    mm = p.match(/^\/videos\/(\d+)$/);
    if (mm && m === 'GET') { const v = vids.get(mm[1]); return v ? res(200, view(v)) : res(404, { error: '없는 영상' }); }
    if (mm && m === 'PATCH') { const v = vids.get(mm[1]); if (!v) return res(404, { error: '없는 영상' }); v.name = (await req.json()).name; return res(200, view(v)); }
    if (mm && m === 'DELETE') { return vids.delete(mm[1]) ? res(204) : res(404, { error: '없는 영상' }); }
    mm = p.match(/^\/tus\/(\d+)$/);
    if (mm) {
      const v = vids.get(mm[1]); if (!v) return res(404);
      const h = { 'Tus-Resumable': '1.0.0', 'Upload-Offset': String(v.offset), 'Upload-Length': String(v.size) };
      if (m === 'HEAD') return new Response(null, { status: 200, headers: h });
      if (m === 'PATCH') {
        if (+req.headers.get('upload-offset') !== v.offset) return new Response(null, { status: 409, headers: h });
        v.offset += (await req.arrayBuffer()).byteLength;
        if (v.offset >= v.size) v.status = 'transcoding';
        return new Response(null, { status: 204, headers: { ...h, 'Upload-Offset': String(v.offset) } });
      }
    }
    return res(404, { error: '시험용 가짜 Vimeo 가 모르는 주소: ' + m + ' ' + p });
  };
}
