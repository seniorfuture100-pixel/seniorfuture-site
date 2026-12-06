// 화면 깜빡임 점검 (12/6): node tools/check/flash.js [경로 ...]
//   손님(비로그인)으로 각 화면을 휴대폰(390, 느린 4G·CPU 4배)과 PC(1280)로 열고, 크롬이 실제로 그린 장면(screencast)을 전부 받아
//   '처음 그림이 뜬 뒤 화면이 크게 바뀐 순간'을 찾아요. 옛 화면(꾸밈 전 아임웹 원본)이 잠깐 비치면 여기서 큰 변화로 잡혀요.
//   결과: report/flash/result.json, 바뀐 순간의 앞뒤 장면 report/flash/<화면>-<폭>-<ms>.jpg
//   SITE_URL(기본 https://seniorfuture.kr), PW_CHANNEL=chrome, ONLY=m|p(한쪽 폭만), OUT=폴더 이름
//   STAGE=1 이면 저장 전 새 연결 코드(site/dist/stage-loader.txt)를 시험 모드로 넣어서 재요(운영에 올리기 전 확인)
const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
const out = path.resolve(__dirname, '..', '..', 'report', process.env.OUT || 'flash');
const SITE = process.env.SITE_URL || 'https://seniorfuture.kr';
const PAGES = process.argv.slice(2).length ? process.argv.slice(2) : ['/', '/course', '/live', '/insight', '/community', '/business', '/about', '/help', '/partner', '/experts', '/review', '/news', '/terms', '/shop_view/?idx=82', '/login', '/learn-run'];
const MODES = [{ k: 'm', w: 390, h: 844, mobile: true }, { k: 'p', w: 1280, h: 800, mobile: false }].filter((m) => !process.env.ONLY || process.env.ONLY === m.k);
const STAGE = process.env.STAGE ? fs.readFileSync(path.resolve(__dirname, '..', '..', 'site', 'dist', 'stage-loader.txt'), 'utf8') : '';
const BIG = 0.08; // 화면 칸의 8% 넘게 바뀌면 '큰 변화'

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const br = await chromium.launch(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {});
  const lab = await (await br.newContext()).newPage(); // 장면 비교용 빈 화면
  // 장면(jpeg)들을 48×N 칸 밝기로 줄여, 앞 장면과 다른 칸의 비율을 돌려줘요
  const one = (b64, reset) => lab.evaluate(async ([b, rs]) => { // 한 장씩(한꺼번에 보내면 비교용 화면이 죽어요)
    const W = 48, H = 80, c = window.__c || (window.__c = Object.assign(document.createElement('canvas'), { width: W, height: H }));
    const g = c.getContext('2d', { willReadFrequently: true }); if (rs) window.__prev = null;
    const im = new Image(); im.src = 'data:image/jpeg;base64,' + b; await im.decode();
    g.drawImage(im, 0, 0, W, H); const d = g.getImageData(0, 0, W, H).data, cur = new Uint8Array(W * H), prev = window.__prev; let white = 0, ch = 0;
    for (let i = 0; i < W * H; i++) { cur[i] = (d[i * 4] * 3 + d[i * 4 + 1] * 6 + d[i * 4 + 2]) / 10; if (cur[i] > 245) white++; }
    if (prev) for (let i = 0; i < W * H; i++) if (Math.abs(cur[i] - prev[i]) > 28) ch++;
    window.__prev = cur; return { ch: prev ? ch / (W * H) : 1, white: white / (W * H) };
  }, [b64, reset]);
  const diffs = async (frames) => { const r = []; for (let i = 0; i < frames.length; i++) r.push(await one(frames[i], i === 0)); return r; };

  const all = [];
  for (const m of MODES) for (const p of PAGES) {
    const ctx = await br.newContext({ viewport: { width: m.w, height: m.h }, locale: 'ko-KR', isMobile: m.mobile, hasTouch: m.mobile, userAgent: m.mobile ? 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36' : undefined });
    if (STAGE) await ctx.addInitScript((code) => { try { sessionStorage.setItem('sf_stage', '1'); sessionStorage.setItem('sf_stage_code', code); } catch (e) {} }, STAGE);
    const page = await ctx.newPage(), cdp = await ctx.newCDPSession(page), fr = [];
    if (m.mobile) {
      await cdp.send('Network.enable');
      await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 1.6e6 / 8, uploadThroughput: 750e3 / 8 });
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    }
    cdp.on('Page.screencastFrame', (e) => { fr.push({ t: e.metadata.timestamp * 1000, d: e.data }); cdp.send('Page.screencastFrameAck', { sessionId: e.sessionId }).catch(() => {}); });
    await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 60, everyNthFrame: 1 });
    const t0 = Date.now();
    await page.goto(SITE + p, { waitUntil: 'load', timeout: 90000 }).catch(() => {});
    await page.waitForTimeout(m.mobile ? 5000 : 3500);
    await cdp.send('Page.stopScreencast').catch(() => {});
    const info = await page.evaluate(() => ({
      path: location.pathname, title: document.title.slice(0, 30),
      fcp: Math.round((performance.getEntriesByName('first-contentful-paint')[0] || {}).startTime || 0),
      early: Math.round((performance.getEntriesByName('sf-early-init')[0] || {}).startTime || 0),
      ver: ((document.documentElement.innerHTML.match(/cdn-v[\d.]+/) || [])[0] || '')
    })).catch(() => ({}));
    const d = fr.length ? await diffs(fr.map((f) => f.d)) : [];
    // 첫 그림 = 처음으로 흰 칸이 97% 아래로 내려간 장면
    const first = d.findIndex((x) => x.white < 0.97), name = (p.replace(/[^\w]+/g, '_') || '_home') + '-' + m.k, changes = [];
    for (let i = first + 1; i < d.length && first >= 0; i++) if (d[i].ch >= BIG) {
      const ms = Math.round(fr[i].t - fr[first].t);
      changes.push({ after: ms, ch: +d[i].ch.toFixed(2) });
      if (ms <= 4000) { fs.writeFileSync(path.join(out, name + '-' + String(ms).padStart(5, '0') + 'a.jpg'), Buffer.from(fr[i - 1].d, 'base64')); fs.writeFileSync(path.join(out, name + '-' + String(ms).padStart(5, '0') + 'b.jpg'), Buffer.from(fr[i].d, 'base64')); }
    }
    if (first >= 0) fs.writeFileSync(path.join(out, name + '-00000first.jpg'), Buffer.from(fr[first].d, 'base64'));
    if (fr.length) fs.writeFileSync(path.join(out, name + '-99999last.jpg'), Buffer.from(fr[fr.length - 1].d, 'base64'));
    const rec = { page: p, mode: m.k, ...info, frames: fr.length, firstPaint: first >= 0 ? Math.round(fr[first].t - t0) : null, changes };
    all.push(rec);
    console.log(m.k, p, 'first', rec.firstPaint, 'fcp', info.fcp, 'early', info.early, '|', changes.map((c) => c.after + 'ms:' + Math.round(c.ch * 100) + '%').join(' ') || '변화 없음');
    await ctx.close();
    await new Promise((r) => setTimeout(r, 1500)); // 아임웹 요청 간격
  }
  fs.writeFileSync(path.join(out, 'result.json'), JSON.stringify(all, null, 1));
  await br.close();
})().catch((e) => { console.error(e); process.exit(1); });
