// 시험용 서버: node lms/dev/dev-server.mjs  →  http://localhost:4610/ (강의실) · /admin/ (관리자, 암호 dev-admin)
// 서버 본체(app.mjs)를 메모리 DB 로 돌리고, 화면 파일을 같이 내줘요. 운영에는 쓰지 않아요.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { handle } from '../server/app.mjs';
import { memoryStore } from '../server/memory-store.mjs';
import { ENV, MEMBER, seed } from './seed.mjs';
import { fakeVimeo } from './fake-vimeo.mjs';

const PORT = +process.env.PORT || 4610; // 4610 을 다른 창이 쓰고 있으면 PORT=4611 처럼 바꿔 켜요
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const store = memoryStore(seed());
const vimeoFake = fakeVimeo('http://localhost:' + PORT + '/dev-vimeo'); // 영상 라이브러리 시험용 가짜 Vimeo
const env = { ...ENV, ALLOW_ORIGINS: 'http://localhost:' + PORT, IMWEB_COHORT_FIELD: 'productInfo.testOption', VIMEO_TOKEN: 'dev-vimeo', VIMEO_API: 'http://localhost:' + PORT + '/dev-vimeo', VIMEO_FETCH: vimeoFake };
const toRequest = async (req, url) => { const chunks = []; for await (const c of req) chunks.push(c); return new Request(url, { method: req.method, headers: req.headers, body: chunks.length ? Buffer.concat(chunks) : undefined }); };
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };
// 아임웹 /learn-run 화면 흉내: 로그인 회원 코드가 적힌 스크립트 + 런런 자리(#learnrun-app)
const PAGE = (guest) => `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>강의실 시험</title>
<link rel="stylesheet" href="/web/sf-lms.css"><style>body{margin:0;font-family:sans-serif}.hd{height:64px;border-bottom:1px solid #eee;display:flex;align-items:center;padding:0 20px;font-weight:700}</style></head>
<body><div class="hd">시니어퓨처 (시험 화면)</div>
<script>var SITE = { siteCode: 'S0000', memberCode: "${guest ? '' : MEMBER}" };</script>
<div id="learnrun-app" data-site-code="S0000">런런 자리</div>
<script>window.SF_LMS = { api: '/api' };</script><script src="/web/sf-lms.js"></script></body></html>`;

http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost:' + PORT);
    if (url.pathname.startsWith('/api/')) {
      const r = await handle(await toRequest(req, url), env, store);
      res.writeHead(r.status, Object.fromEntries(r.headers)); res.end(await r.text()); return;
    }
    if (url.pathname.startsWith('/dev-vimeo/')) { const r = await vimeoFake(await toRequest(req, url)); res.writeHead(r.status, Object.fromEntries(r.headers)); res.end(r.body ? Buffer.from(await r.arrayBuffer()) : undefined); return; }
    if (url.pathname.startsWith('/dev-upload/')) { for await (const c of req) c; res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' }); res.end('시험 서버: 파일을 받은 것으로 쳐요'); return; }
    if (url.pathname === '/shop_view/') { // 아임웹 상품 화면 흉내: 구매 버튼 줄(.buy_btns) + 상품 번호로 강의실 스크립트를 불러요
      res.writeHead(200, { 'content-type': TYPES['.html'] });
      res.end(`<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>상품 화면 시험</title><link rel="stylesheet" href="/web/sf-lms.css"></head><body><h1>상품 ${+url.searchParams.get('idx')}</h1>
<script>var SITE = { siteCode: 'S0000', memberCode: "${MEMBER}" };</script><div class="buy_btns pc"><a class="_btn_buy" href="#">수강 신청하기</a><a class="_btn_cart" href="#">장바구니</a></div>
<script>window.SF_LMS = { api: '/api', product: ${+url.searchParams.get('idx')} };</script><script src="/web/sf-lms.js"></script></body></html>`); return;
    }
    if (url.pathname === '/' || url.pathname === '/guest') { res.writeHead(200, { 'content-type': TYPES['.html'] }); res.end(PAGE(url.pathname === '/guest')); return; }
    const file = path.join(root, url.pathname.endsWith('/') ? url.pathname + 'index.html' : url.pathname);
    if (!file.startsWith(root)) throw new Error('bad path');
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' }); res.end(await readFile(file));
  } catch (e) { if (e.code !== 'ENOENT') console.error(req.method, req.url, e); if (!res.headersSent) res.writeHead(404); res.end('not found'); }
}).listen(PORT, 'localhost', () => console.log('강의실 시험 서버: http://localhost:' + PORT + '/  (관리자 /admin/?api=/api , 암호 dev-admin)'));
