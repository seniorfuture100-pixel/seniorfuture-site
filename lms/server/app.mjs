// 시니어퓨처 자체 강의실 서버 본체.
// 웹 표준(Request/Response/fetch/WebCrypto)만 써서 Node(시험용 dev-server.mjs)와 Supabase Edge(Deno) 양쪽에서 같은 코드가 돌아요.
// handle(request, env, store) — env: 비밀값·설정, store: DB(memory-store 또는 supabase-store)
import * as imweb from './imweb.mjs';
import * as vimeo from './vimeo.mjs';

const enc = new TextEncoder();
const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const now = () => new Date().toISOString();
const uid = () => crypto.randomUUID();

async function hmac(secret, text) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64u(await crypto.subtle.sign('HMAC', key, enc.encode(text)));
}
// 강의실 세션 토큰 = 회원코드.만료시각.서명 (서버만 만들 수 있어요)
export async function signToken(env, code, hours) {
  const body = code + '.' + (Date.now() + (hours || 12) * 3600e3);
  return body + '.' + await hmac(env.SESSION_SECRET, body);
}
export async function readToken(env, token) {
  const p = String(token || '').split('.');
  if (p.length !== 3 || !(+p[1] > Date.now())) return null;
  return (await hmac(env.SESSION_SECRET, p[0] + '.' + p[1])) === p[2] ? p[0] : null;
}

class Err extends Error { constructor(status, msg, extra) { super(msg); this.status = status; this.extra = extra; } }
const bad = (s, m, x) => { throw new Err(s, m, x); };

function cors(env, req) {
  const o = req.headers.get('origin') || '';
  const allow = String(env.ALLOW_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
  return {
    'access-control-allow-origin': allow.includes(o) ? o : (allow[0] || ''),
    'access-control-allow-headers': 'authorization,content-type',
    'access-control-allow-methods': 'GET,POST,PATCH,OPTIONS',
    'vary': 'origin'
  };
}
const json = (data, status, headers) => new Response(JSON.stringify(data), { status: status || 200, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers } });

// ── 수강 판단 ──────────────────────────────────────────────
const isActive = (e) => e.status === 'active' && (!e.ends_at || e.ends_at > now());
async function activeEnroll(store, code, courseId) {
  const list = await store.list('enrollments', { member_code: code, course_id: courseId });
  return list.find(isActive) || null;
}
// 주문 → 수강 등록 (같은 주문·강좌로 두 번 등록하지 않아요)
export async function enrollByOrder(store, order) {
  const out = [];
  await store.upsert('members', { code: order.memberCode, name: order.name || null, email: order.email || null, phone: order.phone || null, created_at: now() }, ['code']);
  for (const no of order.productNos) {
    const course = (await store.list('courses', { product_no: no }))[0];
    if (!course) { out.push('상품 ' + no + ': 연결된 강좌 없음'); continue; }
    const dup = (await store.list('enrollments', { order_no: order.orderNo, course_id: course.id }))[0];
    if (dup) { out.push('상품 ' + no + ': 이미 등록됨'); continue; }
    // 승인제 강좌이거나 정원이 찼으면 '승인 대기'로 넣고, 관리자가 승인하면 수강이 시작돼요
    const full = course.capacity > 0 && (await store.list('enrollments', { course_id: course.id })).filter(isActive).length >= course.capacity;
    const wait = !!course.approval || full;
    await store.insert('enrollments', {
      id: uid(), member_code: order.memberCode, course_id: course.id, status: wait ? 'pending' : 'active', starts_at: now(),
      ends_at: course.days ? new Date(Date.now() + course.days * 864e5).toISOString() : null,
      order_no: order.orderNo, source: 'order', cohort: course.cohort || null, created_at: now()
    });
    out.push('상품 ' + no + ': 등록' + (wait ? (full ? '(정원 초과 — 승인 대기)' : '(승인 대기)') : ''));
  }
  return out;
}
// productNos 를 주면 그 상품의 강좌만(부분 취소), 안 주면 그 주문 전부를 제외해요
export async function cancelByOrder(store, orderNo, productNos) {
  let n = 0;
  for (const e of (await store.list('enrollments', { order_no: orderNo })).filter((x) => x.status === 'active' || x.status === 'pending')) {
    if (productNos) { const c = await store.get('courses', { id: e.course_id }); if (!c || !productNos.includes(c.product_no)) continue; }
    await store.update('enrollments', { id: e.id }, { status: 'canceled' }); n++;
  }
  return n + '건 제외';
}
// 아임웹 주문 하나를 수강 상태에 맞춰요: 결제된 상품은 등록, 취소·환불된 상품은 제외
async function syncOrder(store, o) {
  const r = [];
  if (o.paid && o.productNos.length) r.push(...await enrollByOrder(store, o));
  if (o.canceled) r.push(await cancelByOrder(store, o.orderNo));
  else if (o.canceledNos.length) r.push(await cancelByOrder(store, o.orderNo, o.canceledNos));
  return r.join(' / ') || '결제 전 주문 — 건너뜀';
}

// 그룹 = 자동 수강(런런과 같게): 강좌에 적힌 회원 그룹에 든 사람은 들어올 때 자동 등록, 그룹에서 빠지면 그 자동 등록만 해제해요
export async function syncGroups(store, code) {
  const me = await store.get('members', { code }), mine = ((me && me.groups) || []).concat(ownGroups(await config(store), code));
  for (const c of (await store.list('courses')).filter((x) => Array.isArray(x.groups) && x.groups.length)) {
    const rows = await store.list('enrollments', { member_code: code, course_id: c.id });
    const inGroup = c.groups.some((g) => mine.includes(g)), auto = rows.find((e) => e.source === 'group');
    if (inGroup && !rows.some((e) => isActive(e) || e.status === 'pending')) {
      if (auto) await store.update('enrollments', { id: auto.id }, { status: 'active', starts_at: now(), ends_at: null });
      else await store.insert('enrollments', { id: uid(), member_code: code, course_id: c.id, status: 'active', starts_at: now(), ends_at: null, order_no: null, source: 'group', cohort: c.cohort || null, created_at: now() });
    } else if (!inGroup && auto && auto.status === 'active') await store.update('enrollments', { id: auto.id }, { status: 'canceled' });
  }
}
// 수강 신청형(런런과 같게): 상품·그룹에 묶이지 않은 강좌만. 신청 → 승인 대기 → 관리자 승인
const canApply = (c) => !!(c.apply_open && !c.product_no && !(Array.isArray(c.groups) && c.groups.length));

// ── 수료 조건: 모든 레슨 완료 + (있으면) 수료 시험 통과 + (있으면) 과제 모두 제출 ──
const quizOf = (c) => (Array.isArray(c.quiz) ? c.quiz : []);
// 강좌 옵션(런런과 같게 12/6). 값이 없으면 예전 동작 그대로예요: 자율 수강 · 완료율 100% · 수강생 수 표시 · 수료증 발급 · 과제 필수
const optsOf = (c) => { const o = (c && c.opts) || {}; return { mode: o.mode === 'seq' ? 'seq' : 'free', done_rate: o.done_rate >= 1 && o.done_rate <= 100 ? Math.round(o.done_rate) : 100, show_count: o.show_count !== false, cert: o.cert !== false, need_tasks: o.need_tasks !== false, free_count: o.free_count > 0 ? Math.min(50, Math.round(o.free_count)) : 0, cert_tpl: o.cert_tpl || null }; };
// 과제 옵션: 문제(객관식 choice · 주관식 short · 서술형 essay)와 배점, 합격 기준 점수, 첨부할 수 있는 파일 수. 문제가 없으면 예전처럼 '제출 → 통과/다시 내기'
const taskOpts = (a) => { const o = (a && a.opts) || {}, questions = Array.isArray(o.questions) ? o.questions : [], grade = o.grade === 'pf' ? 'pf' : 'score', total = questions.length ? questions.reduce((s, q) => s + (q.points || 0), 0) : grade === 'score' && o.max > 0 ? o.max : 0; return { questions, total, pass: Math.min(total, o.pass > 0 ? o.pass : 0), photos: o.photos >= 0 && o.photos <= 5 && o.photos !== null && o.photos !== undefined ? o.photos : 1, grade, late: o.late === 'block' ? 'block' : 'allow', lesson_id: o.lesson_id || null }; };
const pubLessons = async (store, courseId) => (await store.list('lessons', { course_id: courseId })).filter((l) => l.published).sort((a, b) => a.sort - b.sort);
// 수강 전에도 볼 수 있는 레슨: 맛보기 표시가 있거나, 강좌의 '무료 공개 강의 수' 안에 드는 앞쪽 레슨
async function isFree(store, l, c) { if (l.preview) return true; const k = optsOf(c).free_count; if (!k) return false; const i = (await pubLessons(store, l.course_id)).findIndex((x) => x.id === l.id); return i >= 0 && i < k; }
async function finish(store, course, code, lessonCount, doneCount) {
  const tasks = (await store.list('assignments', { course_id: course.id })).filter((a) => a.published);
  const subs = tasks.length ? await store.list('submissions', { member_code: code }) : [];
  const o = optsOf(course);
  const tasksLeft = !o.need_tasks ? 0 : tasks.filter((a) => !subs.some((s) => s.assignment_id === a.id && s.status !== 'returned')).length;
  const qr = quizOf(course).length ? await store.get('quiz_results', { member_code: code, course_id: course.id }) : null;
  const lessonsDone = lessonCount > 0 && doneCount / lessonCount * 100 >= o.done_rate;
  const quiz = !quizOf(course).length ? 'none' : qr && qr.passed ? 'passed' : 'todo';
  return { lessonsDone, quiz, quizScore: qr ? qr.score : null, tasks: tasks.length, tasksLeft, rate: o.done_rate, cert: o.cert, done: lessonsDone && quiz !== 'todo' && !tasksLeft };
}

// ── 화면에 내려 줄 모양 ────────────────────────────────────
// 영상 번호(vimeo_id)는 여기서 절대 내려 주지 않아요 — 수강 확인 뒤 /student/lessons/:id 에서만.
// 손님에게 열린 강좌: 공개 + (예약 공개 시각이 없거나 지났음)
const isOpen = (c) => !!(c && c.published && !(c.opts && c.opts.deleted) && (!c.open_at || Date.parse(c.open_at) <= Date.now()));
// 운영진(관리자·강사·조교): 설정의 staff 목록에 있는 회원. 관리자는 모든 강좌, 강사·조교는 맡은 강좌를 결제 없이 열람하고 Q&A 에 답해요
const staffOf = (cfg, code) => (Array.isArray(cfg.staff) ? cfg.staff : []).find((s) => s.code === code) || null;
// 런런 권한 표(12/6 확인): 조교는 강의 열람만, Q&A 답변·과제 채점·수강생 진도는 강사·관리자만
const canRun = (who, courseId) => canStaff(who, courseId) && who.staff.role !== 'ta';
const canStaff = (who, courseId) => !!(who && who.staff && (who.staff.role === 'admin' || (who.staff.courses || []).includes(courseId)));
// 그룹별 공개: 강좌에 그룹이 적혀 있으면 그 회원 그룹에 든 사람에게만 보여요
const ownGroups = (cfg, code) => (Array.isArray(cfg.groups) ? cfg.groups : []).filter((g) => (g.members || []).includes(code)).map((g) => g.id);
const groupOk = (c, who) => !Array.isArray(c.groups) || !c.groups.length || ((who && who.groups) || []).some((g) => c.groups.includes(g));
const lessonPublic = (l, p) => ({ id: l.id, sort: l.sort, title: l.title, summary: l.summary, duration: l.duration, preview: l.preview, done: !!(p && p.done), position: p ? p.position : 0 });
async function courseView(store, course, code, who) {
  const lessons = (await store.list('lessons', { course_id: course.id })).filter((l) => l.published).sort((a, b) => a.sort - b.sort);
  const prog = code ? await store.list('progress', { member_code: code }) : [];
  const pmap = Object.fromEntries(prog.map((p) => [p.lesson_id, p]));
  const mine = code ? await store.list('enrollments', { member_code: code, course_id: course.id }) : [];
  const enroll = mine.find(isActive) || null, staff = canStaff(who, course.id);
  const pending = !enroll && mine.some((e) => e.status === 'pending');
  const o = optsOf(course);
  const all = course.capacity > 0 || o.show_count ? (await store.list('enrollments', { course_id: course.id })).filter(isActive).length : 0;
  const done = lessons.filter((l) => pmap[l.id] && pmap[l.id].done).length;
  // 이어보기: 가장 최근에 본 '아직 안 끝난' 레슨, 없으면 첫 안 본 레슨
  const recent = lessons.filter((l) => pmap[l.id] && !pmap[l.id].done).sort((a, b) => (pmap[b.id].updated_at > pmap[a.id].updated_at ? 1 : -1))[0];
  const next = recent || lessons.find((l) => !(pmap[l.id] && pmap[l.id].done)) || lessons[0];
  return {
    id: course.id, title: course.title, category: course.category || '', summary: course.summary, thumb: course.thumb, productNo: course.product_no,
    section: course.section || '', enrolled: !!enroll || staff, staffView: staff && !enroll, endsAt: enroll ? enroll.ends_at : null,
    pending, expired: !enroll && !pending && mine.some((e) => e.status === 'expired' || (e.status === 'active' && e.ends_at)),
    apply: canApply(course), capacity: course.capacity || null, full: course.capacity > 0 && all >= course.capacity,
    lessonCount: lessons.length, doneCount: done, percent: lessons.length ? Math.round(done / lessons.length * 100) : 0,
    resumeLessonId: next ? next.id : null,
    finish: enroll ? await finish(store, course, code, lessons.length, done) : null,
    materials: (enroll || staff) && Array.isArray(course.materials) ? course.materials.map((x) => ({ title: x.title, url: x.url || '', file: !!x.file, lessonId: x.lesson_id || '' })) : [], // 강의 자료 주소는 수강 중인 사람에게만
    mode: o.mode, students: o.show_count ? all : null,
    // 순차 수강: 앞 레슨을 끝내야 다음 레슨이 열려요(운영진은 제외)
    lessons: lessons.map((l, i) => ({ ...lessonPublic(l, pmap[l.id]), preview: l.preview || i < o.free_count, locked: o.mode === 'seq' && !staff && lessons.slice(0, i).some((x) => !(pmap[x.id] && pmap[x.id].done)) }))
  };
}

// ── 관리자 ─────────────────────────────────────────────────
const FILE_TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf' }; // 과제로 올릴 수 있는 파일
const pick = (o, keys) => Object.fromEntries(keys.filter((k) => o[k] !== undefined).map((k) => [k, o[k]]));
const vimeoId = (v) => { const m = String(v || '').match(/(\d{6,})/); return m ? m[1] : ''; };
// 과제 확인(관리자·강사 공용): 통과 / 다시 내기 + 한마디, 또는 점수(합격 기준 이상이면 통과, 아니면 다시 내기)
async function gradeSub(store, aid, member, body) {
  if (body.status && !['submitted', 'passed', 'returned'].includes(body.status)) bad(400, '상태 값이 올바르지 않아요');
  const patch = pick(body, ['status', 'feedback']);
  if ('feedback' in patch) patch.feedback = String(patch.feedback || '').slice(0, 2000);
  if ('score' in body) {
    const o = taskOpts(await store.get('assignments', { id: aid }));
    if (!o.total || !(+body.score >= 0 && +body.score <= o.total)) bad(400, '점수는 0 ~ ' + o.total + '점 사이로 넣어 주세요');
    patch.score = Math.round(+body.score); if (!patch.status) patch.status = patch.score >= o.pass ? 'passed' : 'returned';
  }
  return (await store.update('submissions', { assignment_id: aid, member_code: member }, patch))[0] || bad(404, '제출물이 없어요');
}
async function log(store, action, detail) { await store.insert('admin_log', { id: uid(), action, detail, created_at: now() }); }

// 운영 설정(settings 표의 config 줄). singlePlay: 한 계정은 한 기기에서만 재생(기본 켬)
async function config(store) { return ((await store.get('settings', { key: 'config' })) || {}).value || {}; }
// 허용 도메인: 서버 설정(ALLOW_ORIGINS) + 환경설정 화면에서 더한 주소. 1분마다 다시 읽어요
let originCache = { at: 0, list: [] };
async function withOrigins(env, store) { if (Date.now() - originCache.at > 60000) { try { originCache = { at: Date.now(), list: (await config(store)).origins || [] }; } catch (e) { /* DB 가 잠깐 안 되면 서버 설정만 써요 */ } } return originCache.list.length ? { ...env, ALLOW_ORIGINS: [env.ALLOW_ORIGINS].concat(originCache.list).filter(Boolean).join(',') } : env; }
const certImg = async (store) => ((await store.get('settings', { key: 'cert_img' })) || {}).value || {};
const hex = (v) => (/^#[0-9a-fA-F]{6}$/.test(v || '') ? v : '');
const dataImg = (v) => (/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(v || '') && v.length <= 280000 ? v : ''); // 그림 한 장 약 200KB 까지
const kst = (iso) => new Date(Date.parse(iso) + 9 * 3600e3).toISOString(); // 날짜는 한국 시각으로 세요

async function admin(store, env, req, path, body) {
  const m = req.method;
  if (path === '/admin/dashboard' && m === 'GET') {
    const [courses0, enrolls, lessons, prog, cs, subs, cfg, tasks, ms] = await Promise.all([store.list('courses'), store.list('enrollments'), store.list('lessons'), store.list('progress'), store.list('comments'), store.list('submissions'), config(store), store.list('assignments'), store.list('members')]);
    const courses = courses0.filter((c) => !(c.opts && c.opts.deleted)), perMember = {};
    const live = enrolls.filter(isActive), today = kst(now()).slice(0, 10), week = new Date(Date.now() - 7 * 864e5).toISOString();
    return {
      courses: courses.length, students: new Set(live.map((e) => e.member_code)).size,
      monthNew: enrolls.filter((e) => kst(e.created_at).slice(0, 7) === today.slice(0, 7)).length,
      todayActive: new Set(prog.filter((p) => kst(p.updated_at).slice(0, 10) === today).map((p) => p.member_code)).size,
      unanswered: cs.filter((c) => c.kind === 'qa' && !c.answer && !c.hidden).length,
      pendingTasks: subs.filter((s) => s.status === 'submitted').length,
      pendingEnrolls: enrolls.filter((e) => e.status === 'pending').length,
      newComments: cs.filter((c) => c.created_at > week).length,
      singlePlay: cfg.singlePlay !== false,
      weekActive: new Set(prog.filter((p) => p.updated_at > week).map((p) => p.member_code)).size,
      tasks: { submitted: subs.filter((s) => s.status === 'submitted').length, passed: subs.filter((s) => s.status === 'passed').length, returned: subs.filter((s) => s.status === 'returned').length },
      taskRows: tasks.filter((a) => a.published && courses.some((c) => c.id === a.course_id)).map((a) => { const mine = subs.filter((s) => s.assignment_id === a.id); return { title: a.title, students: live.filter((e) => e.course_id === a.course_id).length, submitted: mine.length, graded: mine.filter((s) => s.status !== 'submitted').length }; }).slice(0, 8),
      topMembers: (live.forEach((e) => { perMember[e.member_code] = (perMember[e.member_code] || 0) + 1; }), Object.keys(perMember).sort((a, b) => perMember[b] - perMember[a]).slice(0, 5).map((k) => ({ name: (ms.find((x) => x.code === k) || {}).name || '이름 없음', count: perMember[k] }))),
      setup: { course: courses.length > 0, video: lessons.some((l) => l.vimeo_id), product: courses.some((c) => c.product_no), open: courses.some((c) => c.published) },
      perCourse: courses.sort((a, b) => a.sort - b.sort).map((c) => {
        const ls = lessons.filter((l) => l.course_id === c.id && l.published), mine = live.filter((e) => e.course_id === c.id);
        const pcts = mine.map((e) => (ls.length ? prog.filter((p) => p.member_code === e.member_code && p.done && ls.some((l) => l.id === p.lesson_id)).length / ls.length * 100 : 0));
        return { id: c.id, title: c.title, published: c.published, students: mine.length, finished: pcts.filter((p) => p >= 100).length, doing: pcts.filter((p) => p > 0 && p < 100).length, idle: pcts.filter((p) => !p).length, percent: pcts.length ? Math.round(pcts.reduce((a, b) => a + b, 0) / pcts.length) : 0 };
      })
    };
  }
  if (path === '/admin/config' && m === 'GET') { const c = await config(store); return { ...c, cert: { ...(c.cert || {}), ...(await certImg(store)) }, domains: vimeo.domains(env) }; }
  if (path === '/admin/groups' && m === 'GET') { // 그룹 관리: 회원에게서 본 그룹 코드와 그 그룹이 자동 수강되는 강좌
    const [members, courses] = await Promise.all([store.list('members'), store.list('courses')]);
    const codes = [...new Set(members.flatMap((x) => x.groups || []).concat(courses.flatMap((c) => c.groups || [])))];
    const own = (await config(store)).groups || [], cs = (g) => courses.filter((c) => (c.groups || []).includes(g)).map((c) => ({ id: c.id, title: c.title }));
    return codes.filter((g) => !own.some((o) => o.id === g)).map((g) => ({ code: g, members: members.filter((x) => (x.groups || []).includes(g)).length, courses: cs(g) }))
      .concat(own.map((o) => ({ code: o.id, own: true, name: o.name, desc: o.desc || '', at: o.at || null, members: (o.members || []).length, list: (o.members || []).map((k) => { const x = members.find((y) => y.code === k) || {}; return { code: k, name: x.name || '', email: x.email || '' }; }), courses: cs(o.id) })));
  }
  if (path === '/admin/products' && m === 'GET') { // 상품 동기화: 아임웹 상품 목록(번호·이름)
    if (!(await imweb.ready(env, store))) bad(400, '아임웹 연결이 먼저 필요해요 (주문 연동 기록 › 아임웹 연결)');
    return (await imweb.products(env, store)) || bad(502, '상품 목록을 받지 못했어요. 아임웹 앱 권한에 상품 읽기(product:read)를 넣고 [다시 연결]해 주세요');
  }
  // 영상 라이브러리(런런과 같은 흐름): 관리자 화면이 자리를 받아 Vimeo 로 바로 올리고, 목록에서 처리 상태를 봐요
  if (path.startsWith('/admin/videos')) {
    if (!vimeo.configured(env)) bad(400, '서버에 Vimeo 토큰(VIMEO_TOKEN)이 아직 없어요');
    try {
      if (path === '/admin/videos' && m === 'GET') return { videos: await vimeo.list(env), domains: vimeo.domains(env) };
      if (path === '/admin/videos' && m === 'POST') {
        const name = String(body.name || '').trim().slice(0, 128), size = Math.floor(+body.size);
        if (!name || !(size > 0 && size <= 50 * 1024 ** 3)) bad(400, '영상 이름과 크기(50GB 까지)가 필요해요');
        const v = await vimeo.create(env, name, size);
        await log(store, 'video', { id: v.id, name, size });
        return v;
      }
      if (path === '/admin/videos/domains' && m === 'POST') return vimeo.resync(env);
      let vm;
      if ((vm = path.match(/^\/admin\/videos\/(\d+)$/)) && m === 'PATCH') { const name = String(body.name || '').trim().slice(0, 128); if (!name) bad(400, '영상 이름을 적어 주세요'); await vimeo.rename(env, vm[1], name); await log(store, 'video.rename', { id: vm[1], name }); return { ok: true }; }
      if ((vm = path.match(/^\/admin\/videos\/(\d+)\/delete$/)) && m === 'POST') { const used = await store.list('lessons', { vimeo_id: vm[1] }); if (used.length) bad(409, '강의에 쓰는 영상이에요(' + used[0].title + '). 강의에서 먼저 빼 주세요'); await vimeo.remove(env, vm[1]); await log(store, 'video.delete', { id: vm[1] }); return { ok: true }; }
    } catch (e) {
      if (!e.vimeo) throw e;
      bad(502, e.vimeo === 401 ? 'Vimeo 토큰이 틀렸거나 권한(upload·edit)이 없어요' : e.vimeo === 403 ? 'Vimeo 요금제에서 허용되지 않는 설정이에요(숨김·도메인 제한은 유료 요금제)' : '영상 서버(Vimeo) 응답 오류: ' + e.message);
    }
  }
  if (path === '/admin/config' && m === 'PATCH') {
    const patch = pick(body, ['singlePlay', 'staff', 'cert', 'theme', 'productButton', 'categories', 'origins', 'groups']);
    if ('categories' in patch) patch.categories = [...new Set((Array.isArray(patch.categories) ? patch.categories : []).map((x) => String(x).trim().slice(0, 20)).filter(Boolean))].slice(0, 50);
    if ('origins' in patch) { const l = (Array.isArray(patch.origins) ? patch.origins : []).map((x) => String(x).trim().replace(/\/+$/, '')); if (l.length > 10 || l.some((x) => !/^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(x))) bad(400, '주소는 https://도메인 모양으로 10개까지 넣을 수 있어요'); patch.origins = [...new Set(l)]; originCache.at = 0; }
    if ('groups' in patch) {
      if (!Array.isArray(patch.groups) || patch.groups.length > 100 || patch.groups.some((g) => !g || !/^lg[\w-]{6,40}$/.test(g.id) || !String(g.name || '').trim() || !Array.isArray(g.members) || g.members.length > 2000 || g.members.some((k) => !/^m[0-9a-zA-Z]{8,40}$/.test(k)))) bad(400, '그룹은 이름과 회원 목록이 있어야 해요');
      patch.groups = patch.groups.map((g) => ({ id: g.id, name: String(g.name).trim().slice(0, 30), desc: String(g.desc || '').slice(0, 100), members: [...new Set(g.members)], at: g.at || now() }));
    }
    if ('staff' in patch) {
      if (!Array.isArray(patch.staff) || patch.staff.length > 50 || patch.staff.some((x) => !x || !/^m[0-9a-zA-Z]{8,40}$/.test(x.code) || !['admin', 'instructor', 'ta'].includes(x.role))) bad(400, '운영진은 회원 코드와 역할(관리자·강사·조교)이 있어야 해요');
      patch.staff = patch.staff.map((x) => ({ code: x.code, role: x.role, name: String(x.name || '').slice(0, 40), courses: (Array.isArray(x.courses) ? x.courses : []).map(String), cohorts: (Array.isArray(x.cohorts) ? x.cohorts : []).map((k) => String(k).trim().slice(0, 30)).filter(Boolean).slice(0, 20) }));
    }
    if ('cert' in patch) {
      const c = patch.cert || {};
      patch.cert = { ...Object.fromEntries(['title', 'body', 'org'].map((k) => [k, String(c[k] || '').slice(0, 200)])), template: ['A', 'B', 'C'].includes(c.template) ? c.template : 'A', color: hex(c.color) };
      if ('logo' in c || 'seal' in c) await store.upsert('settings', { key: 'cert_img', value: { ...(await certImg(store)), ...('logo' in c ? { logo: dataImg(c.logo) } : {}), ...('seal' in c ? { seal: dataImg(c.seal) } : {}) }, updated_at: now() }, ['key']);
    }
    if ('productButton' in patch) patch.productButton = !!patch.productButton;
    if ('productText' in body) patch.productText = String(body.productText || '').trim().slice(0, 20);
    if ('theme' in patch) { // 테마: 대표 색 · 콘텐츠 최대 너비 · 직접 쓰는 CSS(관리자만 넣어요. 태그는 못 넣게 < 를 지워요)
      const t = patch.theme || {}, w = Math.round(+t.width);
      patch.theme = { preset: String(t.preset || '').slice(0, 20), color: hex(t.color), bg: hex(t.bg), width: t.width === 'full' ? 'full' : w >= 720 && w <= 1600 ? w : null, css: String(t.css || '').replace(/</g, '').slice(0, 50000) };
    }
    const value = { ...(await config(store)), ...patch };
    await log(store, 'config.update', value);
    await store.upsert('settings', { key: 'config', value, updated_at: now() }, ['key']);
    return value;
  }
  if (path === '/admin/courses' && m === 'GET') {
    const [courses, enrolls, lessons, tasks, opens] = await Promise.all([store.list('courses'), store.list('enrollments'), store.list('lessons'), store.list('assignments'), store.list('material_opens')]);
    return courses.sort((a, b) => a.sort - b.sort || (a.created_at < b.created_at ? 1 : -1)).map((c) => ({
      ...c, students: enrolls.filter((e) => e.course_id === c.id && isActive(e)).length,
      opens: (c.materials || []).map((x) => opens.filter((o) => o.course_id === c.id && o.title === x.title).length), // 자료별 열어 본 사람 수
      lessons: lessons.filter((l) => l.course_id === c.id).sort((a, b) => a.sort - b.sort),
      assignments: tasks.filter((a) => a.course_id === c.id).sort((a, b) => a.sort - b.sort)
    }));
  }
  if (path === '/admin/courses' && m === 'POST') {
    if (!body.title) bad(400, '강좌 이름을 넣어 주세요');
    const row = { id: uid(), title: body.title, summary: body.summary || '', thumb: body.thumb || '', product_no: body.product_no ? +body.product_no : null, days: body.days ? +body.days : null, published: !!body.published, sort: +body.sort || 0, created_at: now() };
    await log(store, 'course.create', { id: row.id, title: row.title });
    return store.insert('courses', row);
  }
  let mm;
  if ((mm = path.match(/^\/admin\/courses\/([\w-]+)$/)) && m === 'PATCH') {
    const patch = pick(body, ['title', 'summary', 'thumb', 'product_no', 'days', 'published', 'sort', 'quiz', 'pass_score', 'materials', 'category', 'open_at', 'section', 'capacity', 'approval', 'groups', 'cohort', 'apply_open', 'opts']);
    if ('opts' in patch) { // 보낸 값만 바꾸고 나머지 옵션은 그대로 둬요
      const o = patch.opts || {}, cur = ((await store.get('courses', { id: mm[1] })) || {}).opts || {}, nx = { ...cur };
      if ('mode' in o) nx.mode = o.mode === 'seq' ? 'seq' : 'free';
      if ('done_rate' in o) nx.done_rate = Math.min(100, Math.max(1, Math.round(+o.done_rate) || 100));
      for (const k of ['show_count', 'cert', 'need_tasks']) if (k in o) nx[k] = !!o[k];
      if ('free_count' in o) nx.free_count = Math.min(50, Math.max(0, Math.round(+o.free_count) || 0));
      if ('cohorts' in o) nx.cohorts = [...new Set((Array.isArray(o.cohorts) ? o.cohorts : []).map((x) => String(x).trim().slice(0, 30)).filter(Boolean))].slice(0, 30);
      if ('deleted' in o) { nx.deleted = !!o.deleted; if (nx.deleted) patch.published = false; }
      if ('cert_tpl' in o) { const c = o.cert_tpl; nx.cert_tpl = c ? { ...Object.fromEntries(['title', 'body', 'org'].map((k) => [k, String(c[k] || '').slice(0, 200)])), template: ['A', 'B', 'C'].includes(c.template) ? c.template : 'A', color: hex(c.color) } : null; }
      patch.opts = nx;
    }
    if ('cohort' in patch) patch.cohort = String(patch.cohort || '').trim().slice(0, 30) || null;
    if ('apply_open' in patch) patch.apply_open = !!patch.apply_open;
    if ('section' in patch) patch.section = String(patch.section || '').trim().slice(0, 30) || null;
    if ('capacity' in patch) patch.capacity = +patch.capacity > 0 ? Math.round(+patch.capacity) : null;
    if ('approval' in patch) patch.approval = !!patch.approval;
    if ('groups' in patch) patch.groups = (Array.isArray(patch.groups) ? patch.groups : []).map((g) => String(g).trim().slice(0, 60)).filter(Boolean).slice(0, 20);
    if ('open_at' in patch) { if (patch.open_at && isNaN(Date.parse(patch.open_at))) bad(400, '예약 공개 시각을 다시 확인해 주세요'); patch.open_at = patch.open_at ? new Date(patch.open_at).toISOString() : null; }
    if ('category' in patch) patch.category = String(patch.category || '').trim().slice(0, 30) || null;
    if ('materials' in patch) { // 자료 = 주소(구글 드라이브 등) 또는 올린 파일(이 강좌 자리에 올린 것만)
      const okFile = (p) => typeof p === 'string' && p.startsWith('materials/' + mm[1] + '/') && /^materials\/[\w-]+\/[\w-]+\.\w+$/.test(p);
      if (!Array.isArray(patch.materials) || patch.materials.length > 30 || patch.materials.some((x) => !x || !x.title || !(x.file ? okFile(x.file) : /^https?:\/\//i.test(x.url)))) bad(400, '자료는 이름과 http 로 시작하는 주소(또는 올린 파일)가 있어야 해요(최대 30개)');
      patch.materials = patch.materials.map((x) => ({ title: String(x.title).slice(0, 100), ...(x.file ? { file: x.file } : { url: String(x.url).slice(0, 500) }), ...(/^[\w-]{1,60}$/.test(x.lesson_id || '') ? { lesson_id: x.lesson_id } : {}), at: !isNaN(Date.parse(x.at)) ? x.at : now() }));
    }
    if ('quiz' in patch) {
      if (!Array.isArray(patch.quiz) || patch.quiz.some((q) => !q || !q.q || !Array.isArray(q.options) || q.options.length < 2 || !(q.answer >= 0 && q.answer < q.options.length))) bad(400, '시험 문제 형식이 올바르지 않아요(문제마다 보기 2개 이상, 정답 1개)');
      patch.quiz = patch.quiz.map((q) => ({ q: String(q.q), options: q.options.map(String), answer: +q.answer }));
    }
    if ('pass_score' in patch) patch.pass_score = Math.min(100, Math.max(0, +patch.pass_score || 0));
    if ('product_no' in patch) patch.product_no = patch.product_no ? +patch.product_no : null;
    if ('days' in patch) patch.days = patch.days ? +patch.days : null;
    await log(store, 'course.update', { id: mm[1], patch });
    return (await store.update('courses', { id: mm[1] }, patch))[0] || bad(404, '강좌가 없어요');
  }
  if ((mm = path.match(/^\/admin\/courses\/([\w-]+)\/materials\/upload$/)) && m === 'POST') { // 자료 파일 올릴 자리(과제 파일과 같은 비공개 저장소)
    const ext = FILE_TYPES[body.type];
    if (!ext) bad(400, 'PDF 나 사진(JPG·PNG·WEBP) 파일만 올릴 수 있어요');
    if (!(+body.size > 0 && +body.size <= 10 * 1048576)) bad(400, '파일은 10MB 까지 올릴 수 있어요');
    const file = 'materials/' + mm[1] + '/' + uid() + '.' + ext;
    return { file, url: await store.signUpload(file) };
  }
  if ((mm = path.match(/^\/admin\/courses\/([\w-]+)\/materials\/opens$/)) && m === 'GET') { // 자료를 누가 언제 받았는지 + 아직 안 받은 수강생(지금 수강 중인 사람만 세요)
    const title = new URL(req.url).searchParams.get('title') || '';
    const [opens, enrolls, ms] = await Promise.all([store.list('material_opens', { course_id: mm[1] }), store.list('enrollments', { course_id: mm[1] }), store.list('members')]);
    const live = [...new Set(enrolls.filter(isActive).map((e) => e.member_code))], nm = (c) => { const x = ms.find((y) => y.code === c) || {}; return { name: x.name || '', email: x.email || '' }; };
    const got = opens.filter((o) => o.title === title && live.includes(o.member_code));
    return { got: got.map((o) => ({ ...nm(o.member_code), at: o.updated_at })), not: live.filter((c) => !got.some((o) => o.member_code === c)).map(nm) };
  }
  if ((mm = path.match(/^\/admin\/courses\/([\w-]+)\/materials\/rename$/)) && m === 'POST') { // 자료명만 바꿔요. 파일과 받은 기록은 그대로 따라가요
    const c = await store.get('courses', { id: mm[1] }) || bad(404, '강좌가 없어요'), from = String(body.from || ''), to = String(body.to || '').trim().slice(0, 100), mats = c.materials || [];
    if (!to || !mats.some((x) => x.title === from) || mats.some((x) => x.title === to)) bad(400, '자료 이름을 다시 확인해 주세요(같은 이름은 쓸 수 없어요)');
    await store.update('courses', { id: c.id }, { materials: mats.map((x) => (x.title === from ? { ...x, title: to } : x)) });
    await store.update('material_opens', { course_id: c.id, title: from }, { title: to });
    return { ok: true };
  }
  if ((mm = path.match(/^\/admin\/courses\/([\w-]+)\/lessons$/)) && m === 'POST') {
    if (!body.title) bad(400, '레슨 이름을 넣어 주세요');
    const sib = await store.list('lessons', { course_id: mm[1] });
    return store.insert('lessons', { id: uid(), course_id: mm[1], sort: body.sort != null ? +body.sort : sib.length + 1, title: body.title, summary: body.summary || '', vimeo_id: vimeoId(body.vimeo), duration: +body.duration || 0, published: body.published !== false, preview: !!body.preview, created_at: now() });
  }
  if ((mm = path.match(/^\/admin\/lessons\/([\w-]+)$/)) && m === 'PATCH') {
    const patch = pick(body, ['title', 'summary', 'sort', 'duration', 'published', 'preview']);
    if (body.vimeo !== undefined) patch.vimeo_id = vimeoId(body.vimeo);
    return (await store.update('lessons', { id: mm[1] }, patch))[0] || bad(404, '레슨이 없어요');
  }
  if ((mm = path.match(/^\/admin\/courses\/([\w-]+)\/assignments$/)) && m === 'POST') {
    if (!body.title) bad(400, '과제 이름을 넣어 주세요');
    const sib = await store.list('assignments', { course_id: mm[1] });
    return store.insert('assignments', { id: uid(), course_id: mm[1], sort: sib.length + 1, title: body.title, body: body.body || '', kind: 'text', due_at: null, published: body.published !== false, created_at: now() });
  }
  if ((mm = path.match(/^\/admin\/assignments\/([\w-]+)$/)) && m === 'PATCH') {
    const patch = pick(body, ['title', 'body', 'sort', 'published', 'kind', 'due_at', 'opts']);
    if ('opts' in patch) {
      const o = patch.opts || {}, qs = Array.isArray(o.questions) ? o.questions.slice(0, 50) : [];
      if (qs.some((q) => !q || !String(q.q || '').trim() || !['choice', 'short', 'essay'].includes(q.type) || (q.type === 'choice' && (!Array.isArray(q.options) || q.options.length < 2 || !(q.answer >= 0 && q.answer < q.options.length))) || (q.type === 'short' && !String(q.answer == null ? '' : q.answer).trim()))) bad(400, '문제 형식이 올바르지 않아요(객관식은 보기 2개 이상·정답 1개, 주관식은 정답 필요)');
      const questions = qs.map((q) => ({ type: q.type, q: String(q.q).trim().slice(0, 500), options: q.type === 'choice' ? q.options.map((x) => String(x).slice(0, 200)) : [], answer: q.type === 'choice' ? +q.answer : q.type === 'short' ? String(q.answer).trim().slice(0, 200) : '', points: Math.max(1, Math.min(100, Math.round(+q.points) || 1)) }));
      patch.opts = { questions, pass: Math.max(0, Math.round(+o.pass) || 0), photos: o.photos === 0 || o.photos === '0' ? 0 : Math.max(1, Math.min(5, Math.round(+o.photos) || 1)), max: Math.max(0, Math.min(1000, Math.round(+o.max) || 0)), grade: o.grade === 'pf' ? 'pf' : 'score', late: o.late === 'block' ? 'block' : 'allow', lesson_id: /^[\w-]{1,60}$/.test(o.lesson_id || '') ? o.lesson_id : null };
    }
    if ('kind' in patch && !['text', 'link', 'photo'].includes(patch.kind)) bad(400, '과제 종류가 올바르지 않아요');
    if ('due_at' in patch) { if (patch.due_at && isNaN(Date.parse(patch.due_at))) bad(400, '마감 시각을 다시 확인해 주세요'); patch.due_at = patch.due_at ? new Date(patch.due_at).toISOString() : null; }
    return (await store.update('assignments', { id: mm[1] }, patch))[0] || bad(404, '과제가 없어요');
  }
  if (path === '/admin/submissions' && m === 'GET') {
    const [ss, as, ms, cs] = await Promise.all([store.list('submissions'), store.list('assignments'), store.list('members'), store.list('courses')]);
    return ss.sort((a, b) => (a.updated_at < b.updated_at ? 1 : -1)).slice(0, 200).map((s) => { const a = as.find((x) => x.id === s.assignment_id) || {}; const o = taskOpts(a); return { ...s, total: o.total, pass: o.pass, grade: o.grade, qs: o.questions.map((q) => ({ type: q.type, q: q.q, options: q.options })), assignment: a.title, course_id: a.course_id, course: (cs.find((c) => c.id === a.course_id) || {}).title, name: (ms.find((x) => x.code === s.member_code) || {}).name }; });
  }
  if ((mm = path.match(/^\/admin\/submissions\/([\w-]+)\/(\w+)$/)) && m === 'PATCH') return gradeSub(store, mm[1], mm[2], body);
  if (path === '/admin/file' && m === 'GET') { // 과제 파일 보기: 10분짜리 주소
    const p = new URL(req.url).searchParams.get('path') || '';
    if (!/^(tasks\/[\w-]+\/\w+|materials\/[\w-]+)\/[\w-]+\.\w+$/.test(p)) bad(400, '파일 주소가 올바르지 않아요');
    return { url: await store.signDownload(p) };
  }
  if (path === '/admin/enrollments' && m === 'GET') {
    const courseId = new URL(req.url).searchParams.get('course');
    const [enrolls, members, lessons, prog] = await Promise.all([store.list('enrollments', courseId ? { course_id: courseId } : {}), store.list('members'), store.list('lessons', courseId ? { course_id: courseId } : {}), store.list('progress')]);
    const mmap = Object.fromEntries(members.map((x) => [x.code, x]));
    return enrolls.sort((a, b) => (a.created_at < b.created_at ? 1 : -1)).map((e) => {
      const ls = lessons.filter((l) => l.course_id === e.course_id && l.published);
      const mine = prog.filter((p) => p.member_code === e.member_code && ls.some((l) => l.id === p.lesson_id));
      const last = mine.map((p) => p.updated_at).sort().pop() || null;
      return { ...e, live: isActive(e), member: mmap[e.member_code] || { code: e.member_code }, percent: ls.length ? Math.round(mine.filter((p) => p.done).length / ls.length * 100) : 0, lastSeen: last };
    });
  }
  if (path === '/admin/enrollments' && m === 'POST') { // 손으로 수강 등록
    const course = await store.get('courses', { id: body.course_id }) || bad(404, '강좌가 없어요');
    let member = body.member_code ? await store.get('members', { code: body.member_code }) : null;
    if (!member && body.email) member = (await store.list('members', { email: body.email }))[0];
    if (!member && body.member_code) member = await store.insert('members', { code: body.member_code, name: body.name || null, email: body.email || null, phone: null, created_at: now() });
    if (!member) bad(400, '회원을 찾지 못했어요. 회원 코드를 넣어 주세요');
    if (await activeEnroll(store, member.code, course.id)) bad(409, '이미 수강 중이에요');
    const days = body.days != null && body.days !== '' ? +body.days : course.days;
    await log(store, 'enroll.manual', { member: member.code, course: course.id, reason: body.reason || '' });
    return store.insert('enrollments', { id: uid(), member_code: member.code, course_id: course.id, status: 'active', starts_at: now(), ends_at: days ? new Date(Date.now() + days * 864e5).toISOString() : null, order_no: body.order_no || null, source: 'manual', cohort: String(body.cohort || course.cohort || '').trim().slice(0, 30) || null, created_at: now() });
  }
  if ((mm = path.match(/^\/admin\/enrollments\/([\w-]+)$/)) && m === 'PATCH') {
    if (body.status === undefined && 'cohort' in body) return (await store.update('enrollments', { id: mm[1] }, { cohort: String(body.cohort || '').trim().slice(0, 30) || null }))[0] || bad(404, '수강 기록이 없어요'); // 기수만 바꾸기
    if (!['active', 'canceled', 'expired'].includes(body.status)) bad(400, '상태 값이 올바르지 않아요');
    await log(store, 'enroll.status', { id: mm[1], status: body.status, reason: body.reason || '' });
    const old = await store.get('enrollments', { id: mm[1] }) || bad(404, '수강 기록이 없어요');
    let patch = pick(body, ['status', 'ends_at']);
    if (old.status === 'pending' && body.status === 'active') { // 승인: 수강 기간은 승인한 날부터 세요
      const c = await store.get('courses', { id: old.course_id });
      patch = { status: 'active', starts_at: now(), ends_at: c && c.days ? new Date(Date.now() + c.days * 864e5).toISOString() : null };
    }
    return (await store.update('enrollments', { id: mm[1] }, patch))[0];
  }
  if (path === '/admin/members' && m === 'GET') {
    const q = (new URL(req.url).searchParams.get('q') || '').toLowerCase();
    const local = (await store.list('members')).filter((x) => !q || [x.code, x.name, x.email, x.phone].some((v) => String(v || '').toLowerCase().includes(q))).slice(0, 50);
    // 런런과 같게: 강의실에 아직 안 들어온 회원도 아임웹 회원이면 검색돼요(아임웹이 연결돼 있을 때, 두 글자 이상)
    const more = q.length >= 2 && await imweb.ready(env, store) ? await imweb.searchMembers(env, store, q).catch(() => []) : [];
    return local.concat(more.filter((x) => !local.some((y) => y.code === x.code))).slice(0, 50);
  }
  if (path === '/admin/comments' && m === 'GET') {
    const [cs, ls, ms] = await Promise.all([store.list('comments'), store.list('lessons'), store.list('members')]);
    return cs.sort((a, b) => (a.created_at < b.created_at ? 1 : -1)).slice(0, 200).map((c) => { const l = ls.find((x) => x.id === c.lesson_id) || {}; return { ...c, lesson: l.title, course_id: l.course_id, name: (ms.find((x) => x.code === c.member_code) || {}).name }; });
  }
  if ((mm = path.match(/^\/admin\/comments\/([\w-]+)$/)) && m === 'PATCH') return (await store.update('comments', { id: mm[1] }, pick(body, ['hidden', 'answer'])))[0] || bad(404, '글이 없어요');
  if (path === '/admin/imweb' && m === 'GET') return imweb.status(env, store);
  if (path === '/admin/imweb/complete' && m === 'POST') return (await imweb.complete(env, store)) || bad(400, '아임웹 연결이 먼저 필요해요'); // '연동 완료' 알림 다시 보내기
  if (path === '/admin/imweb/connect' && m === 'POST') { // 사장님이 열 동의 화면 주소(15분 동안만 유효한 서명 포함)
    if (!imweb.configured(env) || !env.IMWEB_REDIRECT_URI) bad(400, '서버에 아임웹 앱 정보(IMWEB_CLIENT_ID 등)가 아직 없어요');
    return { url: imweb.authorizeUrl(env, await signToken(env, 'imweb-connect', 0.25)) };
  }
  // 점검용: 최근 주문을 아임웹에서 받아 '상태 값·상품 번호·우리가 읽은 결과'만 보여 줘요(이름·연락처는 안 내려가요). ?member=회원코드 를 주면 그 회원 것만
  if (path === '/admin/order-check' && m === 'GET') {
    const sp = new URL(req.url).searchParams, q = { page: 1, limit: 50 };
    if (sp.get('member')) q.memberCode = sp.get('member'); else q.startWtime = new Date(Date.now() - 90 * 864e5).toISOString();
    if (sp.get('unit')) q.unitCode = sp.get('unit');
    const r = await imweb.probe(env, store, '/orders?' + new URLSearchParams(q)), d = r.body && (r.body.data !== undefined ? r.body.data : r.body), list = (d && d.list) || [];
    return { status: r.status, error: list.length ? undefined : r.body, total: d && (d.totalCount || d.totalPage), keys: list[0] ? Object.keys(list[0]) : [],
      orders: list.map((o) => { const s = imweb.shape(o) || {}; return { orderNo: o.orderNo, hasMember: !!o.memberCode, orderStatus: o.orderStatus, pay: (o.payments || []).map((p) => p.paymentStatus + '/' + (p.method || p.payType || '')), secs: (o.sections || []).map((x) => ({ st: x.orderSectionStatus, itemKeys: Object.keys(((x.sectionItems || [])[0]) || {}), prodKeys: Object.keys((((x.sectionItems || [])[0]) || {}).productInfo || {}) })), read: { productNos: s.productNos, paid: s.paid, canceled: s.canceled } }; }) };
  }
  if (path === '/admin/events' && m === 'GET') return (await store.list('order_events')).sort((a, b) => (a.created_at < b.created_at ? 1 : -1)).slice(0, 100);
  bad(404, '없는 주소예요');
}

// ── 들어오는 요청 ──────────────────────────────────────────
export async function handle(req, env, store) {
  env = await withOrigins(env, store);
  const headers = cors(env, req);
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  try {
    const url = new URL(req.url);
    const path = url.pathname.replace(/^.*?(?=\/(auth|student|admin|webhooks|cron|oauth|health)(\/|$))/, '');
    const body = /POST|PATCH/.test(req.method) ? await req.json().catch(() => ({})) : {};
    const bearer = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
    const out = (d, s) => json(d, s, headers);

    if (path === '/health') return out({ ok: true });

    // 0) 아임웹 연결 동의 뒤 돌아오는 주소 — 관리자 화면이 만든 서명(state)이 있어야만 받아요
    if (path === '/oauth/imweb/callback') {
      const ok = (await readToken(env, url.searchParams.get('state'))) === 'imweb-connect' && url.searchParams.get('code');
      let msg = '연결하지 못했어요. 관리자 화면에서 [아임웹 연결]을 다시 눌러 주세요.';
      if (ok) try { await imweb.connect(env, store, url.searchParams.get('code')); msg = '아임웹 연결이 끝났어요. 이 창은 닫아도 돼요.'; } catch (e) { msg = '연결하지 못했어요: ' + e.message; }
      return new Response(msg, { status: ok ? 200 : 400, headers: { 'content-type': 'text/plain; charset=utf-8' } });
    }

    // 1) 로그인 회원 확인 → 세션 토큰
    if (path === '/auth/session' && req.method === 'POST') {
      const code = String(body.memberCode || '');
      if (!/^m[0-9a-zA-Z]{8,40}$/.test(code)) bad(401, '로그인이 필요해요');
      // 아임웹 API 가 연결돼 있으면 실제 회원인지 서버가 직접 확인해요. 연결 전(시험)에는 형식만 봐요.
      let info = null;
      const linked = await imweb.ready(env, store);
      if (linked) info = await imweb.getMember(env, store, code) || bad(401, '회원을 확인하지 못했어요');
      await store.upsert('members', { code, name: (info && info.name) || body.name || null, email: (info && info.email) || null, phone: (info && info.phone) || null, ...(info ? { groups: info.groups || [] } : {}), created_at: now() }, ['code']);
      // 방금 결제한 사람도 바로 볼 수 있게, 들어올 때 이 회원의 주문을 맞춰요(실패해도 로그인은 돼요)
      if (linked) try { for (const o of await imweb.memberOrders(env, store, code)) await syncOrder(store, o); } catch (e) { console.error('주문 맞추기 실패', e); }
      await syncGroups(store, code);
      return out({ token: await signToken(env, code), name: (info && info.name) || body.name || '' });
    }

    // 2) 아임웹 주문 웹훅 — 받은 내용은 믿지 않고, 주문 번호로 아임웹에 다시 물어봐요
    if (path === '/webhooks/imweb' && req.method === 'POST') {
      const ev = { id: uid(), payload: body, result: '', created_at: now() };
      try {
        if (!(await imweb.ready(env, store))) ev.result = '아임웹 API 미연결 — 기록만 함';
        else {
          const orderNo = imweb.orderNoOf(body);
          const order = orderNo && await imweb.getOrder(env, store, orderNo);
          ev.result = order ? await syncOrder(store, order) : '주문 조회 실패';
        }
      } catch (e) { ev.result = '오류: ' + e.message; }
      await store.insert('order_events', ev);
      return out({ ok: true });
    }

    // 3) 정기 점검(5분마다 호출): 빠진 주문 채우기 + 기간 끝난 수강 닫기
    if (path === '/cron/sync' && req.method === 'POST') {
      if (!env.CRON_SECRET || bearer !== env.CRON_SECRET) bad(401, '권한이 없어요');
      const res = { expired: 0, orders: [] };
      for (const e of await store.list('enrollments', { status: 'active' })) {
        if (e.ends_at && e.ends_at <= now()) { await store.update('enrollments', { id: e.id }, { status: 'expired' }); res.expired++; }
      }
      if (await imweb.ready(env, store)) {
        await imweb.refresh(env, store, 60); // 토큰은 여기서 미리 새로 받아 둬요
        for (const order of await imweb.recentOrders(env, store)) {
          const r = await syncOrder(store, order);
          if (/: 등록|[1-9]\d*건 제외/.test(r)) { res.orders.push(order.orderNo + ': ' + r); await store.insert('order_events', { id: uid(), payload: { orderNo: order.orderNo, via: 'sync' }, result: r, created_at: now() }); }
        }
      }
      return out(res);
    }

    // 4) 관리자
    if (path.startsWith('/admin/')) {
      if (!env.ADMIN_TOKEN || bearer !== env.ADMIN_TOKEN) bad(401, '관리자 로그인이 필요해요');
      return out(await admin(store, env, req, path, body));
    }

    // 5) 수강생
    if (path.startsWith('/student/')) {
      const code = await readToken(env, bearer);
      if (!code) bad(401, '로그인이 필요해요');
      const [cfg, meRow] = await Promise.all([config(store), store.get('members', { code })]);
      const who = { staff: staffOf(cfg, code), groups: ((meRow && meRow.groups) || []).concat(ownGroups(cfg, code)) };
      const access = async (courseId) => canStaff(who, courseId) || !!(await activeEnroll(store, code, courseId));
      // 운영진은 비공개·예약 전 강좌도 미리 봐요. 그룹 공개 강좌는 그 그룹 회원과 이미 수강 중인 사람에게만
      const seen = (c, v) => canStaff(who, c.id) || (isOpen(c) && (groupOk(c, who) || !!(v && v.enrolled)));
      let mm;
      if (path === '/student/config') return out({ theme: cfg.theme || {}, teach: !!who.staff && who.staff.role !== 'ta' });
      // 강의 관리(강사·조교): 관리자 암호 없이 회원 로그인만으로, 맡은 강좌의 과제 확인과 수강생 진도만 봐요. 이메일·전화는 내려 주지 않아요
      // shortcut: 세션은 화면이 보낸 회원 코드를 아임웹 회원 조회로만 확인해요(본인 증명 아님). 강사 회원 코드를 아는 사람은 이 화면을 볼 수 있으니, 아임웹 로그인(OAuth) 확인을 붙이면 그때 바꿔요
      if (path.startsWith('/student/teach')) {
        if (!who.staff || who.staff.role === 'ta') bad(403, '강사·관리자만 볼 수 있어요');
        // 강사에게 맡은 기수가 정해져 있으면 그 기수 수강생만 보여요(조교·관리자는 전체 기수)
        const lim = who.staff.role === 'instructor' && (who.staff.cohorts || []).length ? who.staff.cohorts : null, inLim = (e) => isActive(e) && (!lim || lim.includes(e.cohort));
        const mineA = async (aid, member) => { const a = await store.get('assignments', { id: aid }); if (!a || !canStaff(who, a.course_id)) bad(403, '맡은 강좌의 과제가 아니에요'); if (lim && !(await store.list('enrollments', { member_code: member, course_id: a.course_id })).some(inLim)) bad(403, '맡은 기수의 수강생이 아니에요'); return a; };
        if (path === '/student/teach') {
          const [cs, as, ss, es, ls, pr, ms] = await Promise.all(['courses', 'assignments', 'submissions', 'enrollments', 'lessons', 'progress', 'members'].map((t) => store.list(t)));
          const nm = Object.fromEntries(ms.map((x) => [x.code, x.name || '']));
          return out(cs.filter((c) => canStaff(who, c.id)).sort((a, b) => a.sort - b.sort).map((c) => {
            const pub = ls.filter((l) => l.course_id === c.id && l.published), ta = as.filter((a) => a.course_id === c.id), mineE = es.filter((e) => e.course_id === c.id && inLim(e));
            return { id: c.id, title: c.title,
              students: mineE.map((e) => { const mine = pr.filter((p) => p.member_code === e.member_code && pub.some((l) => l.id === p.lesson_id)); return { name: nm[e.member_code] || '', cohort: e.cohort || '', percent: pub.length ? Math.round(mine.filter((p) => p.done).length / pub.length * 100) : 0, lastSeen: mine.map((p) => p.updated_at).sort().pop() || null }; }),
              submissions: ss.filter((s) => ta.some((a) => a.id === s.assignment_id) && (!lim || mineE.some((e) => e.member_code === s.member_code))).sort((a, b) => (a.updated_at < b.updated_at ? 1 : -1)).slice(0, 200).map((s) => { const a = ta.find((x) => x.id === s.assignment_id), o = taskOpts(a); return { key: a.id + '/' + s.member_code, name: nm[s.member_code] || '', assignment: a.title, status: s.status, score: s.score == null ? null : s.score, total: o.total, pass: o.pass, body: s.body || '', link: s.link || '', files: String(s.file || '').split('\n').filter(Boolean), answers: s.answers || null, qs: o.questions.map((q) => ({ type: q.type, q: q.q, options: q.options })), feedback: s.feedback || '', late: !!s.late, at: s.updated_at }; }) };
          }));
        }
        if ((mm = path.match(/^\/student\/teach\/submissions\/([\w-]+)\/(\w+)$/)) && req.method === 'POST') {
          await mineA(mm[1], mm[2]);
          const r = await gradeSub(store, mm[1], mm[2], body);
          await log(store, 'submission.grade', { by: code, assignment: mm[1], member: mm[2], status: r.status });
          return out({ ok: true, status: r.status });
        }
        if (path === '/student/teach/file') { // 과제 파일 보기(10분짜리 주소): 맡은 강좌의 과제에 올라온 파일만
          const p = url.searchParams.get('path') || '', k = p.match(/^tasks\/([\w-]+)\/(\w+)\/[\w-]+\.\w+$/);
          if (!k) bad(400, '파일 주소가 올바르지 않아요');
          await mineA(k[1], k[2]);
          return out({ url: await store.signDownload(p) });
        }
      }
      if ((mm = path.match(/^\/student\/product\/(\d+)$/))) { // 상품 화면: 이 상품의 강좌를 수강 중이면 구매 대신 [수강하기]
        const c = (await store.list('courses', { product_no: +mm[1] })).find(isOpen);
        return out({ button: !!(c && cfg.productButton !== false && await activeEnroll(store, code, c.id)), courseId: c ? c.id : null, text: cfg.productText || '' });
      }
      if ((mm = path.match(/^\/student\/courses\/([\w-]+)\/apply$/)) && req.method === 'POST') {
        const c = await store.get('courses', { id: mm[1] });
        if (!c || !isOpen(c) || !canApply(c)) bad(404, '신청을 받는 강좌가 아니에요');
        const rows = await store.list('enrollments', { member_code: code, course_id: c.id });
        if (rows.some((e) => isActive(e) || e.status === 'pending')) bad(409, '이미 신청했어요');
        if (c.capacity > 0 && (await store.list('enrollments', { course_id: c.id })).filter(isActive).length >= c.capacity) bad(409, '정원이 모두 찼어요');
        await store.insert('enrollments', { id: uid(), member_code: code, course_id: c.id, status: 'pending', starts_at: now(), ends_at: null, order_no: null, source: 'apply', cohort: c.cohort || null, created_at: now() });
        return out({ ok: true });
      }
      if (path === '/student/courses' || path === '/student/me/courses') {
        const courses = (await store.list('courses')).filter((c) => isOpen(c) || canStaff(who, c.id)).sort((a, b) => a.sort - b.sort);
        const enrolls = await store.list('enrollments');
        const views = [];
        for (const c of courses) {
          const v = await courseView(store, c, code, who);
          if (!seen(c, v)) continue;
          v.students = optsOf(c).show_count ? enrolls.filter((e) => e.course_id === c.id && isActive(e)).length : null;
          delete v.lessons;
          views.push(v);
        }
        return out(path === '/student/courses' ? views : views.filter((v) => v.enrolled));
      }
      if ((mm = path.match(/^\/student\/courses\/([\w-]+)\/quiz$/))) { // 수료 시험: 정답은 내려 주지 않고 서버가 채점해요
        const c = await store.get('courses', { id: mm[1] });
        if (!isOpen(c) || !quizOf(c).length) bad(404, '수료 시험이 없어요');
        if (!(await activeEnroll(store, code, c.id))) bad(403, '수강 등록이 필요합니다');
        const v = await courseView(store, c, code);
        if (!v.finish.lessonsDone) bad(403, '모든 강의를 다 본 뒤에 시험을 볼 수 있어요');
        const pass = c.pass_score == null ? 60 : c.pass_score;
        if (req.method !== 'POST') return out({ title: c.title, passScore: pass, passed: v.finish.quiz === 'passed', score: v.finish.quizScore, questions: quizOf(c).map((q) => ({ q: q.q, options: q.options })) });
        const ans = Array.isArray(body.answers) ? body.answers : [];
        const wrong = quizOf(c).map((q, i) => (+ans[i] === q.answer && ans[i] !== null && ans[i] !== '' ? -1 : i)).filter((i) => i >= 0);
        const score = Math.round((quizOf(c).length - wrong.length) / quizOf(c).length * 100);
        const old = await store.get('quiz_results', { member_code: code, course_id: c.id });
        const passed = !!(old && old.passed) || score >= pass;
        await store.upsert('quiz_results', { member_code: code, course_id: c.id, score: Math.max(score, old ? old.score : 0), passed, updated_at: now() }, ['member_code', 'course_id']);
        return out({ score, passed, passScore: pass, wrong });
      }
      if (path === '/student/assignments') { // 내 과제: 수강 중인 강좌의 과제 + 내가 낸 것
        const [as, subs, cs, lsn] = await Promise.all([store.list('assignments'), store.list('submissions', { member_code: code }), store.list('courses'), store.list('lessons')]);
        const res = [];
        for (const a of as.filter((x) => x.published).sort((x, y) => x.sort - y.sort)) {
          if (!(await activeEnroll(store, code, a.course_id))) continue;
          const s = subs.find((x) => x.assignment_id === a.id), o = taskOpts(a);
          res.push({ questions: o.questions.map((q) => ({ type: q.type, q: q.q, options: q.options, points: q.points })), total: o.total, pass: o.pass, photos: o.photos, grade: o.grade, closed: !!(a.due_at && a.due_at < now() && o.late === 'block'), lesson: (lsn.find((l) => l.id === o.lesson_id) || {}).title || '', id: a.id, courseId: a.course_id, course: (cs.find((c) => c.id === a.course_id) || {}).title, title: a.title, body: a.body, kind: a.kind || 'text', dueAt: a.due_at || null, submission: s ? { score: s.score == null ? null : s.score, answers: s.answers || null, body: s.body, link: s.link, status: s.status, feedback: s.feedback, late: !!s.late, file: !!s.file, at: s.updated_at } : null });
        }
        return out(res);
      }
      if ((mm = path.match(/^\/student\/assignments\/([\w-]+)\/upload$/)) && req.method === 'POST') { // 과제 파일 올릴 자리(10분짜리 올리기 주소)를 내줘요. 파일은 브라우저가 저장소로 바로 보내요
        const a = await store.get('assignments', { id: mm[1] });
        if (!a || !a.published) bad(404, '과제를 찾지 못했어요');
        if (!(await activeEnroll(store, code, a.course_id))) bad(403, '수강 등록이 필요합니다');
        const ext = FILE_TYPES[body.type];
        if (!ext) bad(400, '사진(JPG·PNG·WEBP)이나 PDF 파일만 올릴 수 있어요');
        if (!(+body.size > 0 && +body.size <= 10 * 1048576)) bad(400, '파일은 10MB 까지 올릴 수 있어요');
        const file = 'tasks/' + a.id + '/' + code + '/' + uid() + '.' + ext;
        return out({ file, url: await store.signUpload(file) });
      }
      if ((mm = path.match(/^\/student\/assignments\/([\w-]+)$/)) && req.method === 'POST') {
        const a = await store.get('assignments', { id: mm[1] });
        if (!a || !a.published) bad(404, '과제를 찾지 못했어요');
        if (!(await activeEnroll(store, code, a.course_id))) bad(403, '수강 등록이 필요합니다');
        const text = String(body.body || '').trim().slice(0, 5000), link = String(body.link || '').trim().slice(0, 500);
        const file = String(body.file || '');
        const o = taskOpts(a), qs = o.questions, files = file.split('\n').filter(Boolean);
        if (a.due_at && a.due_at < now() && o.late === 'block') bad(403, '마감이 지나 제출할 수 없어요'); // 파일 여러 개는 줄바꿈으로 이어서 보내요
        if (files.some((p) => !p.startsWith('tasks/' + a.id + '/' + code + '/'))) bad(400, '파일을 다시 올려 주세요'); // 내가 이 과제에 올린 파일만
        if (files.length > o.photos) bad(400, '파일은 ' + o.photos + '개까지 올릴 수 있어요');
        const ans = qs.map((q, i) => String((Array.isArray(body.answers) ? body.answers[i] : '') == null ? '' : (Array.isArray(body.answers) ? body.answers[i] : '')).trim().slice(0, 3000));
        if (qs.length && ans.some((x) => !x)) bad(400, '모든 문제에 답해 주세요');
        if (!qs.length && !text && !link && !file) bad(400, '내용이나 링크·파일을 넣어 주세요');
        // 객관식·주관식은 서버가 바로 채점해요. 서술형이 있으면 강사가 점수를 줄 때까지 '확인 전'
        const score = qs.reduce((n, q, i) => n + ((q.type === 'choice' ? +ans[i] === q.answer : q.type === 'short' ? ans[i].toLowerCase() === String(q.answer).toLowerCase() : false) ? q.points : 0), 0);
        const status = !qs.length || qs.some((q) => q.type === 'essay') ? 'submitted' : score >= o.pass ? 'passed' : 'returned';
        if (link && !/^https?:\/\//i.test(link)) bad(400, '링크는 http 로 시작해야 해요');
        if (a.kind && a.kind !== 'text' && !link && !file) bad(400, a.kind === 'photo' ? '사진·파일을 올려 주세요' : '링크나 파일을 넣어 주세요'); // 링크·파일 제출형은 둘 중 하나면 돼요
        const old = await store.get('submissions', { assignment_id: a.id, member_code: code });
        if (old && old.status === 'passed') bad(409, '이미 통과한 과제예요');
        await store.upsert('submissions', { assignment_id: a.id, member_code: code, body: text, link, file: file || null, ...(qs.length ? { answers: ans, score } : {}), status, late: !!(a.due_at && a.due_at < now()), created_at: now(), updated_at: now() }, ['assignment_id', 'member_code']); // 마감 뒤에도 받되 '지각'으로 표시해요
        return out({ ok: true, status, score: qs.length ? score : null });
      }
      if ((mm = path.match(/^\/student\/courses\/([\w-]+)$/))) {
        const c = await store.get('courses', { id: mm[1] });
        const v = c && await courseView(store, c, code, who);
        if (!c || !seen(c, v)) bad(404, '강좌를 찾지 못했어요');
        return out(v);
      }
      if ((mm = path.match(/^\/student\/lessons\/([\w-]+)$/))) {
        const l = await store.get('lessons', { id: mm[1] });
        if (!l || !l.published) bad(404, '레슨을 찾지 못했어요');
        const c = await store.get('courses', { id: l.course_id });
        if (!(await isFree(store, l, c)) && !(await access(l.course_id))) {
          const v = c ? await courseView(store, c, code, who) : {};
          bad(403, '수강 등록이 필요합니다', { locked: true, id: c && c.id, productNo: c && c.product_no, courseTitle: c && c.title, pending: !!v.pending, expired: !!v.expired, full: !!v.full, apply: !!v.apply });
        }
        if (optsOf(c).mode === 'seq' && !canStaff(who, l.course_id)) {
          const lk = (await courseView(store, c, code, who)).lessons.find((x) => x.id === l.id);
          if (lk && lk.locked) bad(403, '앞 강의를 먼저 끝내 주세요', { seq: true, id: c.id, courseTitle: c.title });
        }
        const p = await store.get('progress', { member_code: code, lesson_id: l.id });
        return out({ ...lessonPublic(l, p), staff: canRun(who, l.course_id), courseId: l.course_id, courseTitle: c.title, vimeoId: l.vimeo_id, watched: p ? p.watched : 0 });
      }
      if (path === '/student/progress' && req.method === 'POST') {
        const l = await store.get('lessons', { id: body.lessonId }) || bad(404, '레슨을 찾지 못했어요');
        if (!(await isFree(store, l, await store.get('courses', { id: l.course_id }))) && !(await access(l.course_id))) bad(403, '수강 등록이 필요합니다');
        // 동시 재생 제한: 재생을 누른 기기(claim)가 자리를 가져가고, 먼저 보던 기기는 다음 저장 때 멈춰요
        const dev = String(body.device || '').slice(0, 64);
        if (dev && (await config(store)).singlePlay !== false) {
          const cur = await store.get('settings', { key: 'play:' + code });
          if (body.claim || !cur) await store.upsert('settings', { key: 'play:' + code, value: { device: dev }, updated_at: now() }, ['key']);
          else if (cur.value.device !== dev) bad(409, '다른 기기에서 재생 중입니다', { elsewhere: true });
        }
        const dur = l.duration || Math.round(+body.duration || 0);
        if (!l.duration && dur) await store.update('lessons', { id: l.id }, { duration: dur }); // 길이를 안 적은 레슨은 플레이어가 알려 준 값으로 채워요
        const old = await store.get('progress', { member_code: code, lesson_id: l.id });
        const watched = Math.max(old ? old.watched : 0, Math.min(Math.round(+body.watched || 0), dur || 1e9));
        // 완료 = 실제 본 시간이 전체의 90% 이상 (건너뛰기만으로는 완료가 안 돼요)
        const done = !!(old && old.done) || (dur > 0 && watched >= dur * 0.9);
        const row = { member_code: code, lesson_id: l.id, position: Math.max(0, Math.round(+body.position || 0)), watched, done, done_at: done ? ((old && old.done_at) || now()) : null, updated_at: now() };
        await store.upsert('progress', row, ['member_code', 'lesson_id']);
        return out({ done, watched });
      }
      if ((mm = path.match(/^\/student\/lessons\/([\w-]+)\/comments$/))) {
        const l = await store.get('lessons', { id: mm[1] }) || bad(404, '레슨을 찾지 못했어요');
        if (req.method === 'POST') {
          if (!(await access(l.course_id))) bad(403, '수강 등록이 필요합니다');
          const text = String(body.body || '').trim().slice(0, 1000);
          if (!text) bad(400, '내용을 적어 주세요');
          await store.insert('comments', { id: uid(), lesson_id: l.id, member_code: code, kind: body.kind === 'qa' ? 'qa' : 'comment', body: text, answer: null, hidden: false, created_at: now() });
        }
        const [cs, ms] = await Promise.all([store.list('comments', { lesson_id: l.id }), store.list('members')]);
        const nm = Object.fromEntries(ms.map((x) => [x.code, x.name]));
        return out(cs.filter((c) => !c.hidden).sort((a, b) => (a.created_at > b.created_at ? 1 : -1)).map((c) => ({ id: c.id, kind: c.kind, body: c.body, answer: c.answer, at: c.created_at, mine: c.member_code === code, name: maskName(nm[c.member_code]), role: (staffOf(cfg, c.member_code) || {}).role || '' })));
      }
      if ((mm = path.match(/^\/student\/comments\/([\w-]+)\/answer$/)) && req.method === 'POST') { // 강사·조교·관리자가 강의 화면에서 바로 답해요
        const cm = await store.get('comments', { id: mm[1] }) || bad(404, '글을 찾지 못했어요');
        const l = await store.get('lessons', { id: cm.lesson_id });
        if (!l || !canRun(who, l.course_id)) bad(403, '답변 권한이 없어요');
        const answer = String(body.answer || '').trim().slice(0, 2000);
        if (!answer) bad(400, '답변을 적어 주세요');
        await store.update('comments', { id: cm.id }, { answer });
        return out({ ok: true });
      }
      if ((mm = path.match(/^\/student\/courses\/([\w-]+)\/materials$/)) && req.method === 'POST') { // 자료를 누가 열어 봤는지(회원·자료마다 한 줄)
        const c = await store.get('courses', { id: mm[1] });
        const title = String(body.title || '').slice(0, 100), mat = c && (c.materials || []).find((x) => x.title === title);
        if (!mat || !(await access(c.id))) bad(404, '자료를 찾지 못했어요');
        await store.upsert('material_opens', { member_code: code, course_id: c.id, title, created_at: now(), updated_at: now() }, ['member_code', 'course_id', 'title']);
        return out({ ok: true, url: mat.file ? await store.signDownload(mat.file) : mat.url }); // 올린 파일은 10분짜리 주소
      }
      if (path === '/student/qna') { // 내 Q&A
        const [cs, ls] = await Promise.all([store.list('comments', { member_code: code, kind: 'qa' }), store.list('lessons')]);
        return out(cs.filter((c) => !c.hidden).sort((a, b) => (a.created_at < b.created_at ? 1 : -1)).map((c) => { const l = ls.find((x) => x.id === c.lesson_id) || {}; return { id: c.id, body: c.body, answer: c.answer, at: c.created_at, lessonId: c.lesson_id, courseId: l.course_id, lesson: l.title }; }));
      }
      if (path === '/student/certificates') { // 모든 레슨을 마친 강좌
        const me = await store.get('members', { code }), cert = { ...(cfg.cert || {}), ...(await certImg(store)) };
        const res = [];
        for (const c of (await store.list('courses')).filter(isOpen)) {
          const v = await courseView(store, c, code);
          if (v.finish && v.finish.done && optsOf(c).cert) {
            const prog = await store.list('progress', { member_code: code });
            const at = prog.filter((p) => v.lessons.some((l) => l.id === p.lesson_id)).map((p) => p.done_at).sort().pop();
            res.push({ courseId: c.id, title: c.title, doneAt: at, name: (me && me.name) || '', no: 'SF-' + String(at || '').slice(0, 10).replace(/-/g, '') + '-' + (await hmac(env.SESSION_SECRET, code + c.id)).replace(/[^A-Za-z0-9]/g, '').slice(0, 6).toUpperCase(), cert: optsOf(c).cert_tpl ? { ...cert, ...Object.fromEntries(Object.entries(optsOf(c).cert_tpl).filter(([, x]) => x)) } : cert }); // 고유 번호: 같은 사람·강좌면 늘 같은 값
          }
        }
        return out(res);
      }
    }
    bad(404, '없는 주소예요');
  } catch (e) {
    if (e instanceof Err) return json({ error: e.message, ...e.extra }, e.status, headers);
    console.error(e);
    return json({ error: '서버 오류가 났어요' }, 500, headers);
  }
}
// 댓글에 보이는 이름은 가운데를 가려요(김*호)
function maskName(n) { n = String(n || '수강생'); return n.length < 2 ? n : n[0] + '*'.repeat(Math.max(1, n.length - 2)) + (n.length > 2 ? n[n.length - 1] : ''); }
