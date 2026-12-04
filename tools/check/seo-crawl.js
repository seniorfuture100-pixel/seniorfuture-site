// 런칭 QA SEO 전수 긁기 (12/4): node tools/check/seo-crawl.js <결과 폴더> [상품 최대 번호=135]
//   손님(로그아웃) HTML 로 페이지·상품·게시물의 title/description/canonical/og/robots/h1 을 표(CSV)로 만들어요.
//   아임웹 요청은 1.5초 간격. 읽기만 해요.
const fs = require('fs'), path = require('path');
const OUT = process.argv[2] || 'docs/검수/런칭QA-1204';
const MAXP = +(process.argv[3] || 135);
const O = 'https://seniorfuture.kr';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';
const BOARDS = { insight: '인사이트', review: '후기', help: '공지', faq: 'FAQ', experts: '전문가', projects: '기업협업', news: '언론보도' };
const PAGES = ['/', '/index', '/course', '/live', '/community', '/insight', '/review', '/partners', '/partner', '/partner-apply', '/business', '/about',
  '/help', '/faq', '/experts', '/projects', '/news', '/terms', '/privacy', '/login', '/site_join', '/site_join_agree', '/shop_mypage', '/shop_cart', '/classroom', '/search', '/30', '/sf-no-such-page-qa'];
let last = 0;
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function get(u, opt) {
  const w = 1500 - (Date.now() - last); if (w > 0) await sleep(w); last = Date.now();
  try {
    const r = await fetch(u, Object.assign({ headers: { 'user-agent': UA }, redirect: 'manual' }, opt || {}));
    const loc = r.headers.get('location') || '';
    const body = (r.status === 200 && !(opt && opt.method === 'HEAD')) ? await r.text() : '';
    return { status: r.status, loc, body };
  } catch (e) { return { status: 0, loc: String(e.message || e), body: '' }; }
}
// 넘김(최대 3번)을 따라가 마지막 응답을 줘요
async function follow(u) {
  const chain = []; let cur = u, r;
  for (let i = 0; i < 4; i++) {
    r = await get(cur); chain.push(r.status);
    if (r.status >= 300 && r.status < 400 && r.loc) cur = new URL(r.loc, cur).href; else break;
  }
  return { status: r.status, final: cur, chain: chain.join('>'), body: r.body };
}
const dec = s => String(s || '').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
function attr(h, key, val, want) {
  const re = new RegExp('<(?:meta|link)\\b[^>]*\\b' + key + '=["\']' + val + '["\'][^>]*>', 'ig'); const out = []; let m;
  while ((m = re.exec(h))) { const c = new RegExp('\\b' + want + '=["\']([^"\']*)["\']', 'i').exec(m[0]); out.push(c ? c[1] : ''); }
  return out;
}
function parse(h) {
  const t = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(h);
  const h1 = []; let m; const re = /<h1\b[^>]*>([\s\S]*?)<\/h1>/ig;
  while ((m = re.exec(h))) h1.push(dec(m[1].replace(/<[^>]+>/g, ' ')));
  const ld = (h.match(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/ig) || []);
  const ldTypes = ld.map(s => { const x = /"@type"\s*:\s*"([^"]+)"/.exec(s); return x ? x[1] : '?'; });
  const d = attr(h, 'name', 'description', 'content');
  return {
    titleRaw: t ? t[1].trim() : '', title: dec(t ? t[1] : ''),
    descRaw: d[0] || '', desc: dec(d[0]), descCount: d.length,
    canonical: attr(h, 'rel', 'canonical', 'href')[0] || '',
    ogTitle: dec(attr(h, 'property', 'og:title', 'content')[0]), ogDesc: dec(attr(h, 'property', 'og:description', 'content')[0]),
    ogImage: attr(h, 'property', 'og:image', 'content')[0] || '', ogUrl: attr(h, 'property', 'og:url', 'content')[0] || '',
    robots: attr(h, 'name', 'robots', 'content').join(' | '),
    h1Count: h1.length, h1: h1.join(' / ').slice(0, 120), ld: ldTypes.join(','),
    naver: attr(h, 'name', 'naver-site-verification', 'content').length, google: attr(h, 'name', 'google-site-verification', 'content').length,
    ga: (h.match(/G-[A-Z0-9]{8,12}/g) || []).filter((v, i, a) => a.indexOf(v) === i).join(' '),
    point: (h.replace(/<script[\s\S]*?<\/script>/ig, '').match(/포인트/g) || []).length
  };
}
const imgCache = {};
async function head(u) {
  if (!u) return ''; u = u.replace(/^\/\//, 'https://'); if (u[0] === '/') u = O + u;
  if (imgCache[u] != null) return imgCache[u];
  const im = /imweb|seniorfuture\.kr/.test(u);
  try {
    if (im) { const w = 1500 - (Date.now() - last); if (w > 0) await sleep(w); last = Date.now(); }
    let r = await fetch(u, { method: 'HEAD', headers: { 'user-agent': UA } });
    if (r.status === 405 || r.status === 403) r = await fetch(u, { headers: { 'user-agent': UA, range: 'bytes=0-0' } });
    return (imgCache[u] = r.status);
  } catch (e) { return (imgCache[u] = 0); }
}
function flags(p, kind, r) {
  const q = [];
  if (r.status !== 200) q.push('상태 ' + r.chain);
  if (r.status !== 200) return q;
  if (!p.title) q.push('title 없음'); else if (p.title.length > 65) q.push('title 김(' + p.title.length + ')');
  if (!p.desc) q.push('description 없음'); else if (p.desc.length > 170) q.push('description 김(' + p.desc.length + ')'); else if (p.desc.length < 30) q.push('description 짧음(' + p.desc.length + ')');
  if (p.descCount > 1) q.push('description ' + p.descCount + '개');
  if (/&amp;(amp|quot|gt|lt|#)/.test(p.titleRaw + p.descRaw) || /&(quot|gt|lt|amp);/.test(p.title + p.desc + p.ogTitle + p.ogDesc)) q.push('깨진 글자');
  if (!p.canonical) q.push('canonical 없음'); else if (/imweb\.me|\/\/www\./.test(p.canonical)) q.push('canonical 주소 다름');
  if (/imweb\.me|\/\/www\./.test(p.ogUrl)) q.push('og:url 주소 다름');
  if (!p.ogTitle) q.push('og:title 없음'); if (!p.ogDesc) q.push('og:description 없음');
  if (!p.ogImage) q.push('og:image 없음'); else if (p.ogImageStatus !== 200) q.push('og:image ' + p.ogImageStatus);
  if (p.h1Count !== 1) q.push('h1 ' + p.h1Count + '개');
  if (/^\s*\[/.test(p.desc)) q.push('설명이 본문 첫머리');
  if (/\[틀\]|\[예시\]|테스트|test|lorem|샘플/i.test(p.title + ' ' + p.desc)) q.push('견본·시험 문구');
  if (p.point) q.push("'포인트' " + p.point + '곳');
  if (/noindex/i.test(p.robots) && kind !== 'page') q.push('noindex');
  return q;
}
const csv = rows => '﻿' + rows.map(r => r.map(v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"').join(',')).join('\r\n');
const save = (n, v) => fs.writeFileSync(path.join(OUT, n), typeof v === 'string' ? v : JSON.stringify(v, null, 1));
const links = {}; // 내부 링크 → 처음 나온 화면
function collect(h, from) {
  const re = /href=["']([^"'#]+)["']/ig; let m;
  while ((m = re.exec(h))) {
    let u = m[1].replace(/&amp;/g, '&'); if (/^(javascript|mailto|tel|data):/i.test(u)) continue;
    try { u = new URL(u, O + '/').href; } catch (e) { continue; }
    if (!/^https?:\/\/(www\.)?seniorfuture\.(kr|imweb\.me)\//.test(u)) continue;
    if (/\.(css|js|png|jpe?g|gif|svg|ico|woff2?|webp)(\?|$)/i.test(u) || /\/(admin|logout)/.test(u)) continue;
    if (!links[u]) links[u] = from;
  }
}
async function row(u, kind) {
  const r = await follow(u); const p = r.status === 200 ? parse(r.body) : {};
  if (r.status === 200) { p.ogImageStatus = await head(p.ogImage); collect(r.body, u); }
  p.url = u; p.status = r.status; p.chain = r.chain; p.final = r.final; p.flags = flags(p, kind, r).join('; '); p._body = r.body;
  return p;
}
const COLS = ['url', 'status', 'chain', 'final', 'title', 'desc', 'canonical', 'ogTitle', 'ogDesc', 'ogImage', 'ogImageStatus', 'ogUrl', 'robots', 'h1Count', 'h1', 'ld', 'flags'];
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const log = s => { console.log(s); fs.appendFileSync(path.join(OUT, 'seo-crawl.log'), s + '\n'); };
  // ① 사이트 전체
  const site = [];
  for (const u of ['http://seniorfuture.kr/', 'https://www.seniorfuture.kr/', 'http://www.seniorfuture.kr/', 'https://seniorfuture.imweb.me/', 'https://seniorfuture.imweb.me/course',
    O + '/sf-no-such-page-qa', O + '/shop_view/?idx=99999', O + '/insight/?bmode=view&idx=99999999', O + '/robots.txt', O + '/sitemap.xml', O + '/llms.txt']) {
    const r = await follow(u); site.push([u, r.chain, r.final, r.body.length, /<title[^>]*>([^<]*)/i.test(r.body) ? dec(RegExp.$1) : '']); log('site ' + u + ' ' + r.chain + ' → ' + r.final);
    if (/robots|sitemap|llms/.test(u)) save(u.split('/').pop(), r.body);
  }
  save('seo-1-site.csv', csv([['주소', '응답', '마지막 주소', '본문 길이', 'title']].concat(site)));
  // ② 페이지
  const sm = fs.readFileSync(path.join(OUT, 'sitemap.xml'), 'utf8'); const smUrls = (sm.match(/<loc>([^<]+)/g) || []).map(s => s.slice(5));
  const pageSet = PAGES.map(p => O + p); smUrls.forEach(u => { if (pageSet.indexOf(u) < 0) pageSet.push(u); });
  const pages = []; let home;
  for (const u of pageSet) { const p = await row(u, 'page'); p.inSitemap = smUrls.indexOf(u) >= 0 ? 'Y' : ''; if (u === O + '/') home = p; pages.push(p); log('page ' + u + ' ' + p.chain + ' | ' + p.flags); }
  save('seo-2-pages.csv', csv([COLS.concat(['inSitemap', 'naver', 'google', 'ga'])].concat(pages.map(p => COLS.concat(['inSitemap', 'naver', 'google', 'ga']).map(c => p[c])))));
  // ③ 상품 전수 (번호 1~MAXP)
  const prods = [];
  for (let i = 1; i <= MAXP; i++) {
    const u = O + '/shop_view/?idx=' + i; const p = await row(u, 'prod'); p.idx = i;
    if (p.status === 200) {
      const b = p._body;
      p.name = dec((/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']*)/i.exec(b) || [])[1]);
      const pr = /"price"\s*:\s*"?([\d.]+)/.exec(b); p.ldPrice = pr ? pr[1] : '';
      p.soldout = /품절|sold\s*out/i.test(b.replace(/<script[\s\S]*?<\/script>/ig, '')) ? '품절 문구' : '';
      if (home && p.title === home.title) p.flags += '; title 이 사이트 기본값';
      if (home && p.desc && p.desc === home.desc) p.flags += '; description 이 사이트 기본값';
    }
    prods.push(p); log('prod ' + i + ' ' + p.chain + ' ' + (p.title || '').slice(0, 30) + ' | ' + p.flags);
  }
  const live = prods.filter(p => p.status === 200);
  ['title', 'desc'].forEach(k => { const c = {}; live.forEach(p => { if (p[k]) (c[p[k]] = c[p[k]] || []).push(p.idx); }); live.forEach(p => { if (p[k] && c[p[k]].length > 1) p.flags += '; ' + k + ' 중복(' + c[p[k]].join(',') + ')'; }); });
  const PC = ['idx'].concat(COLS, ['ldPrice', 'soldout']);
  save('seo-3-products.csv', csv([PC].concat(prods.map(p => PC.map(c => p[c])))));
  // ④ 게시물 전수
  const posts = [];
  for (const b of Object.keys(BOARDS)) {
    const ids = [], cards = {};
    for (let pg = 1; pg <= 40; pg++) {
      const r = await follow(O + '/' + b + '/?page=' + pg); if (r.status !== 200) break; collect(r.body, O + '/' + b);
      const re = /bmode=view(?:&amp;|&)idx=(\d+)/g; let m, add = 0;
      while ((m = re.exec(r.body))) if (ids.indexOf(m[1]) < 0) { ids.push(m[1]); add++; }
      log('board ' + b + ' p' + pg + ' +' + add); if (!add) break;
    }
    for (const id of ids) {
      const u = O + '/' + b + '/?bmode=view&idx=' + id; const p = await row(u, 'post'); p.board = BOARDS[b]; p.idx = id;
      if (p.status === 200) {
        const body = p._body.replace(/<script[\s\S]*?<\/script>/ig, '');
        const imgs = []; const re = /<img\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/ig; let m, noAlt = 0;
        while ((m = re.exec(body))) { if (/github\.io|cdn\.imweb\.me\/upload|\/upload\//.test(m[1])) { imgs.push(m[1]); if (!/\balt=["'][^"']+["']/.test(m[0])) noAlt++; } }
        p.imgCount = imgs.length; p.noAlt = noAlt; let bad = 0;
        for (const s of imgs.slice(0, 4)) { const st = await head(s); if (st !== 200) bad++; }
        p.imgBad = bad; if (bad) p.flags += '; 본문 이미지 깨짐 ' + bad;
        if (/imweb\.me\//.test(body.replace(/cdn\.imweb\.me|static\.imweb\.me|vendor-cdn\.imweb\.me/g, ''))) p.flags += '; imweb.me 주소 남음';
        if (home && p.title === home.title) p.flags += '; title 이 사이트 기본값';
        if (home && p.desc && p.desc === home.desc) p.flags += '; description 이 사이트 기본값';
      }
      posts.push(p); log('post ' + b + ' ' + id + ' ' + p.chain + ' ' + (p.title || '').slice(0, 30) + ' | ' + p.flags);
    }
  }
  ['title', 'desc'].forEach(k => { const c = {}; posts.forEach(p => { if (p[k]) (c[p[k]] = c[p[k]] || []).push(p.board + p.idx); }); posts.forEach(p => { if (p[k] && c[p[k]].length > 1) p.flags += '; ' + k + ' 중복(' + c[p[k]].slice(0, 6).join(',') + ')'; }); });
  const BC = ['board', 'idx'].concat(COLS, ['imgCount', 'noAlt', 'imgBad']);
  save('seo-4-posts.csv', csv([BC].concat(posts.map(p => BC.map(c => p[c])))));
  // 내부 링크 전수(이미 본 주소 빼고)
  const seen = {}; pages.concat(prods, posts).forEach(p => { seen[p.url] = p.status; });
  const lk = [];
  for (const u of Object.keys(links)) {
    if (seen[u] != null || /bmode=view|shop_view/.test(u) && seen[u.replace('seniorfuture.imweb.me', 'seniorfuture.kr')] != null) continue;
    if (lk.length >= 250) break;
    const r = await follow(u); lk.push([u, r.chain, r.final, links[u]]); if (r.status >= 400 || r.status === 0) log('LINK ' + r.chain + ' ' + u + ' ← ' + links[u]);
  }
  save('seo-links.csv', csv([['링크', '응답', '마지막 주소', '처음 나온 화면']].concat(lk)));
  [pages, prods, posts].forEach(a => a.forEach(p => { delete p._body; }));
  save('seo-all.json', { at: new Date().toISOString(), site, pages, prods, posts, links: lk });
  log('끝: 페이지 ' + pages.length + ' / 상품 200응답 ' + live.length + ' / 게시물 ' + posts.length + ' / 링크 ' + lk.length);
})();
