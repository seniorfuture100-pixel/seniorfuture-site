// 12/27 공지·웨비나·메시지 서버 시험. 메모리 DB 와 실제형 DB(가짜 PostgREST) 두 곳에서 같은 시험을 돌려요. 실행: node lms/dev/test-n1227.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mk, SCHEMA } from './fake-pg.mjs';
import { MEMBER } from './seed.mjs';

const C1 = '11111111-1111-4111-8111-111111111111', C2 = '22222222-2222-4222-8222-222222222222', NONE = '99999999-9999-4999-8999-999999999999';
const M2 = 'm20261227testmember002', TEACH = 'm20261227teacher00001', TA = 'm20261227assist000001', SITE = 'http://localhost:4610';
const soon = (h) => new Date(Date.now() + h * 3600e3).toISOString(), wait = () => new Promise((r) => setTimeout(r, 3));
let ipNo = 0;

for (const pg of [false, true]) {
  const T = (s) => (pg ? '[실제형 DB] ' : '[메모리] ') + s;
  const at = async (s, code) => { const t = await s.login(code || MEMBER); return (m, p, b) => s.call(m, p, b, t); };

  { // 공지: 쓰기·고치기·삭제·고정 순서·기수·수강생 읽기
    const s = mk({ pg }), me = await at(s), other = await at(s, M2), N = '/admin/notices', mine = async () => (await me('GET', '/student/courses/' + C1 + '/notices')).data;
    await s.adm('PATCH', '/admin/courses/' + C1, { opts: { cohorts: ['1기', '2기'] } });
    assert.equal((await s.adm('POST', N, { title: 'x', body: 'y' })).data.error, '강좌를 골라 주세요.');
    for (const b of [{ body: 'y' }, { title: 'x' }, { title: ' ', body: 'y' }]) assert.equal((await s.adm('POST', N, { course_id: C1, ...b })).data.error, '제목과 내용을 넣어 주세요.');
    for (const b of [{ title: 'x'.repeat(201), body: 'y' }, { title: 'x', body: 'y'.repeat(5001) }, { title: 'x', body: 'y', cohort: '없는 기수' }]) assert.equal((await s.adm('POST', N, { course_id: C1, ...b })).status, 400);
    assert.equal((await s.adm('POST', N, { course_id: NONE, title: 'x', body: 'y' })).status, 404);
    const a = (await s.adm('POST', N, { course_id: C1, title: ' 첫 공지 ', body: '내용\n둘째 줄', pinned: true })).data; await wait();
    const b = (await s.adm('POST', N, { course_id: C1, title: '둘째', body: '내용' })).data; await wait();
    const c = (await s.adm('POST', N, { course_id: C1, title: '2기에게', body: '내용', cohort: '2기' })).data;
    await s.adm('POST', N, { course_id: C2, title: '다른 강좌', body: '내용' });
    assert.deepEqual([a.title, a.body, a.pinned, a.author, a.cohort, a.editable], ['첫 공지', '내용\n둘째 줄', true, '시니어퓨처', '', true]);
    const all = (await s.adm('GET', N)).data; assert.deepEqual([all.total, all.list[0].id, all.courses.find((x) => x.id === C1).cohorts, all.courses[0].whole], [4, a.id, ['1기', '2기'], true], T('고정한 공지가 맨 위'));
    assert.deepEqual((await s.adm('GET', N + '?course=' + C1 + '&size=2')).data.pages, 2);
    assert.deepEqual((await mine()).map((x) => x.id), [a.id, b.id], T('기수가 없는 수강생에게 2기 공지는 안 보임')); assert.deepEqual(Object.keys((await mine())[0]).sort(), ['at', 'author', 'body', 'cohort', 'id', 'pinned', 'title']);
    s.db.enrollments[0].cohort = '2기'; assert.deepEqual((await mine()).map((x) => x.id), [a.id, c.id, b.id], T('고정 다음 최신순'));
    assert.equal((await other('GET', '/student/courses/' + C1 + '/notices')).status, 403, T('수강하지 않는 회원')); assert.equal((await s.call('GET', '/student/courses/' + C1 + '/notices')).status, 401);
    const e = (await s.adm('PATCH', N + '/' + b.id, { title: '고친 제목', pinned: true, course_id: C2 })).data; assert.deepEqual([e.title, e.body, e.pinned, e.course_id], ['고친 제목', '내용', true, C1], T('강좌는 바꾸지 못함'));
    assert.equal((await s.adm('PATCH', N + '/' + b.id, { title: '' })).status, 400);
    await s.adm('PATCH', '/admin/courses/' + C1, { opts: { cohorts: ['1기'] } }); assert.equal((await s.adm('PATCH', N + '/' + c.id, { body: '기수가 빠진 뒤', cohort: '2기' })).status, 200, T('빠진 기수의 공지도 글은 고칠 수 있음'));
    assert.equal((await s.adm('POST', N + '/' + a.id + '/delete')).status, 200); assert.equal((await mine()).some((x) => x.id === a.id), false); assert.equal((await s.adm('PATCH', N + '/' + a.id, { title: 'x' })).status, 404); assert.equal((await s.adm('POST', N + '/' + a.id + '/delete')).status, 404);
    assert.equal((await me('GET', N)).status, 401, T('수강생은 관리 경로를 못 씀'));
  }

  { // 공지 권한: 강사·조교는 맡은 강좌(맡은 기수)에만
    const s = mk({ pg }), N = '/admin/notices', staff = (list, x) => s.adm('PATCH', '/admin/config', { rules: { teacherAdmin: true, ...x }, staff: list }), note = (x) => ({ course_id: C1, title: '제목', body: '내용', ...x });
    const teach = await at(s, TEACH), ta = await at(s, TA); await s.adm('PATCH', '/admin/courses/' + C1, { opts: { cohorts: ['1기', '2기'] } });
    const own = (await s.adm('POST', N, note())).data, far = (await s.adm('POST', N, note({ course_id: C2 }))).data, two = (await s.adm('POST', N, note({ cohort: '2기' }))).data;
    await staff([{ code: TEACH, role: 'instructor', name: '박 선생님', courses: [C1] }, { code: TA, role: 'ta', courses: [C1] }]);
    for (const [who, name] of [[teach, '박 선생님'], [ta, '조교']]) {
      const v = (await who('GET', N)).data; assert.deepEqual([v.total, v.courses.map((x) => x.id)], [2, [C1]], T('맡은 강좌 것만'));
      const x = await who('POST', N, note()); assert.deepEqual([x.status, x.data.author], [200, name]);
      assert.equal((await who('POST', N, note({ course_id: C2 }))).status, 403); assert.equal((await who('PATCH', N + '/' + far.id, { title: 'x' })).status, 404); assert.equal((await who('POST', N + '/' + far.id + '/delete')).status, 404);
      assert.equal((await who('POST', N + '/' + x.data.id + '/delete')).status, 200);
      for (const p of ['/admin/webinars', '/admin/messaging', '/admin/webinars/consent']) assert.equal((await who('GET', p)).status, 403, T('웨비나·메시지는 운영자만'));
    }
    assert.equal((await ta('GET', '/admin/me')).data.role, 'ta'); assert.equal((await teach('GET', '/admin/me')).data.role, 'instructor'); assert.equal((await ta('GET', '/student/config')).data.teacherAdmin, true);
    for (const p of ['/admin/courses', '/admin/config', '/admin/enrollments', '/admin/members/list', '/admin/dashboard']) assert.equal((await ta('GET', p)).status, 403, T('조교는 공지만'));
    // 모든 강의 열람을 켜도 조교가 쓰는 것은 맡은 강좌에만
    await staff([{ code: TA, role: 'ta', courses: [C1] }], { assistantAll: true }); assert.equal((await ta('POST', N, note({ course_id: C2 }))).status, 403);
    // 맡은 기수가 정해진 사람
    await staff([{ code: TEACH, role: 'instructor', courses: [C1], cohorts: ['1기'] }, { code: TA, role: 'ta', courses: [C1], cohorts: ['1기'] }]);
    for (const who of [teach, ta]) {
      const v = (await who('GET', N)).data; assert.deepEqual([v.list.map((x) => [x.id, x.editable]), v.courses[0].cohorts, v.courses[0].whole], [[[own.id, false]], ['1기'], false], T('강좌 전체 공지는 보기만'));
      assert.equal((await who('POST', N, note())).status, 400, T('강좌 전체에는 못 씀')); assert.equal((await who('POST', N, note({ cohort: '2기' }))).status, 403); assert.equal((await who('PATCH', N + '/' + own.id, { title: 'x' })).status, 403); assert.equal((await who('PATCH', N + '/' + two.id, { title: 'x' })).status, 404);
      const x = await who('POST', N, note({ cohort: '1기' })); assert.equal(x.status, 200); assert.equal((await who('PATCH', N + '/' + x.data.id, { cohort: '' })).status, 400); assert.equal((await who('PATCH', N + '/' + x.data.id, { cohort: '2기' })).status, 403); assert.equal((await who('POST', N + '/' + x.data.id + '/delete')).status, 200);
    }
    await staff([{ code: TA, role: 'ta', courses: [] }]); assert.equal((await ta('GET', N)).status, 401, T('맡은 강좌가 없는 조교'));
    await staff([{ code: TA, role: 'ta', courses: [C1] }], { teacherAdmin: false }); assert.equal((await ta('GET', N)).status, 401, T('스위치가 꺼져 있으면'));
  }

  { // 웨비나: 만들기·동의문·공개 안내·신청·정원·마감·신청자·CSV·파기·삭제
    const s = mk({ pg }), W = '/admin/webinars', base = { title: '무료 웨비나', instructor: '시험 강사', starts_at: soon(24) }, SECRET = { live_url: 'https://live.example.com/secret-room', chat_url: 'https://chat.example.com/secret-chat', chat_password: 'secret-pass', youtube_url: 'https://www.youtube.com/live/secret-tube', completion_code: 'secret-code' };
    const ask = (id, x, h) => s.call('POST', '/public/webinars/' + id + '/apply', x, null, { headers: { origin: SITE, 'x-forwarded-for': '10.1.0.' + (++ipNo), ...h } }), see = (id, h) => s.call('GET', '/public/webinars/' + id, null, null, { headers: h || { origin: SITE } });
    for (const b of [{}, { ...base, title: '' }, { ...base, instructor: ' ' }, { ...base, starts_at: '' }]) assert.equal((await s.adm('POST', W, b)).data.error, '강의명·강사명·일시는 꼭 넣어 주세요.');
    for (const b of [{ starts_at: '언젠가' }, { ends_at: soon(23) }, { live_url: 'http://a.kr' }, { info_url: 'javascript:alert(1)' }, { capacity: 0 }, { entry_minutes: -1 }, { thumb: 'webinars/../x.jpg' }]) assert.equal((await s.adm('POST', W, { ...base, ...b })).status, 400, T(JSON.stringify(b)));
    const up = (await s.adm('POST', W + '/upload', { type: 'image/png', size: 100 })).data; assert.match(up.file, /^webinars\/[\w-]{36}\.png$/); for (const b of [{ type: 'image/gif', size: 1 }, { type: 'image/png', size: 10485761 }]) assert.equal((await s.adm('POST', W + '/upload', b)).status, 400);
    const w = (await s.adm('POST', W, { ...base, ...SECRET, info_url: 'https://example.com/info', ends_at: soon(26), capacity: 2, thumb: up.file })).data;
    assert.deepEqual([w.entry_minutes, w.place, w.open, w.state, w.applicants, w.live_url], [15, '온라인 라이브', true, 'open', 0, SECRET.live_url]);
    assert.equal((await s.adm('POST', W, { ...base, starts_at: '2027-01-25T19:30' })).data.starts_at.slice(0, 16), '2027-01-25T10:30', T('시간대 없는 값은 한국 시각'));

    // 동의문이 없으면 신청을 받지 않아요
    let v = (await see(w.id)).data; assert.deepEqual([v.ready, v.isOpen, v.consent], [false, false, null]); assert.equal((await ask(w.id, {})).status, 409);
    const blank = (await s.adm('GET', W + '/consent')).data; assert.deepEqual([blank.current, blank.items.map((x) => [x.key, x.required])], [null, [['age14', true], ['privacy', true], ['marketing', false], ['ad', false]]]);
    assert.equal((await s.adm('PATCH', W + '/consent', { items: blank.items })).status, 400, T('전문이 비어 있으면'));
    const items = blank.items.map((x) => ({ ...x, detail: x.label + ' 전문' })), c1 = (await s.adm('PATCH', W + '/consent', { items })).data; assert.deepEqual([c1.created, c1.versions.length], [true, 1]);
    assert.equal((await s.adm('PATCH', W + '/consent', { items })).data.created, false, T('바뀐 게 없으면 새 판을 만들지 않음'));

    // 공개 안내: 입장 링크·비밀번호·코드·신청자 수는 없어요
    const pub = await see(w.id); v = pub.data; assert.deepEqual([v.title, v.isOpen, v.state, v.consent.version, v.infoUrl], ['무료 웨비나', true, 'open', c1.current.id, 'https://example.com/info']); assert.ok(v.thumb.includes(up.file), T('그림은 볼 수 있는 주소로'));
    assert.doesNotMatch(JSON.stringify(v), /secret|capacity|applicants/); assert.equal(pub.headers['access-control-allow-origin'], SITE);
    assert.equal((await see(w.id, { origin: 'https://evil.example' })).status, 403); assert.equal((await see(w.id, {})).status, 200); assert.equal((await see(NONE)).status, 404);

    const ok = { name: '홍 시험', phone: '010-0000-0001', agree: { age14: true, privacy: true, ad: false, hack: true }, consentVersion: c1.current.id };
    for (const [x, status] of [[{ name: '홍' }, 400], [{ name: 'x'.repeat(51) }, 400], [{ phone: '02-000-0000' }, 400], [{ phone: '010123' }, 400], [{ agree: { age14: true } }, 400], [{ agree: { age14: true, privacy: 'true' } }, 400], [{ agree: null }, 400], [{ consentVersion: 'x' }, 409]]) assert.equal((await ask(w.id, { ...ok, ...x })).status, status, T(JSON.stringify(x)));
    assert.equal((await ask(w.id, ok, { origin: 'https://evil.example' })).status, 403); assert.equal((await s.call('POST', '/public/webinars/' + w.id + '/apply', ok)).status, 403, T('origin 이 없으면 신청 못 함')); assert.equal((s.db.webinar_applicants || []).length, 0);
    const first = await ask(w.id, ok), again = await ask(w.id, { ...ok, name: '남의 이름', phone: '01000000001', agree: { ...ok.agree, ad: true } });
    assert.deepEqual([first.status, first.data], [again.status, again.data], T('이미 신청한 번호도 같은 답')); assert.doesNotMatch(JSON.stringify(first.data), /secret|0000|시험/);
    const A = W + '/' + w.id + '/applicants', row = () => s.db.webinar_applicants[0]; assert.deepEqual([s.db.webinar_applicants.length, row().name, row().phone, row().agree], [1, '홍 시험', '01000000001', { age14: true, privacy: true, marketing: false, ad: false }], T('남이 이름·동의를 못 바꿈'));
    const both = await Promise.all([ask(w.id, { ...ok, phone: '01000000002', name: '=둘 시험' }), ask(w.id, { ...ok, phone: '01000000002', name: '=둘 시험' })]); assert.deepEqual(both.map((r) => r.status), [200, 200]); assert.equal(s.db.webinar_applicants.length, 2, T('동시에 눌러도 한 줄'));
    // 정원이 차면 이미 신청한 번호에도 같은 답
    const f1 = await ask(w.id, ok), f2 = await ask(w.id, { ...ok, phone: '01000000003' }); assert.deepEqual([f1.status, f1.data], [f2.status, f2.data]); assert.equal(f1.data.error, '신청이 마감되었습니다.'); assert.equal((await see(w.id)).data.state, 'closed');

    // 신청자 목록·검색·참석·취소
    s.db.members.find((x) => x.code === MEMBER).phone = '010-0000-0001'; let l = (await s.adm('GET', A)).data; assert.deepEqual([l.total, l.summary, l.list.map((x) => x.member)], [2, { applicants: 2, members: 1, attended: 0, canceled: 0 }, l.list.map((x) => x.phone === '01000000001')]);
    assert.equal((await s.adm('GET', A + '?q=0001')).data.total, 1); assert.equal((await s.adm('GET', A + '?q=' + encodeURIComponent('둘'))).data.total, 1); assert.equal((await s.adm('GET', A + '?q=' + encodeURIComponent('없음'))).data.total, 0);
    const p1 = A + '/' + row().id; assert.equal((await s.adm('PATCH', p1, { attended: true })).data.attended, true); assert.equal((await s.adm('PATCH', p1, { attended: 'yes' })).status, 400); assert.equal((await s.adm('GET', A)).data.summary.attended, 1); assert.equal((await s.adm('PATCH', p1, { attended: null })).data.attended, null);
    assert.ok((await s.adm('POST', p1 + '/cancel')).data.canceled_at); l = (await s.adm('GET', A)).data; assert.deepEqual([l.total, l.summary.applicants, l.summary.canceled], [2, 1, 1]);
    assert.equal((await ask(w.id, { ...ok, name: '홍 다시' })).status, 200); assert.deepEqual([row().name, row().canceled_at, s.db.webinar_applicants.length], ['홍 시험', null, 2], T('취소한 번호는 다시 신청하면 되살아나지만 이름·동의는 처음 것 그대로'));
    const csv = (await s.adm('GET', A + '/csv')).data; assert.deepEqual([csv.name, csv.lines.length, csv.lines[0].slice(0, 6)], ['웨비나신청자_무료 웨비나.csv', 3, ['이름', '휴대폰', '회원', '신청 일시', '상태', '참석']]); assert.ok(csv.lines.some((x) => x[0] === '홍 시험' && x[2] === '회원' && x[6] === '동의'));

    // 개인정보 파기 · 발송은 연결 전
    assert.equal((await s.adm('POST', p1 + '/purge')).status, 200); assert.deepEqual([row().name, row().phone, row().agree], [null, null, null]); assert.equal((await s.adm('GET', A)).data.total, 1); assert.equal((await s.adm('PATCH', p1, { attended: true })).status, 404);
    const n0 = s.db.admin_log.length, th = await s.adm('POST', W + '/' + w.id + '/thanks'); assert.deepEqual([th.status, th.data.error, th.data.connected, s.db.admin_log.length], [409, '아직 발송이 연결되지 않아 보내지 않습니다', false, n0], T('보낸 기록을 남기지 않음'));
    assert.doesNotMatch(JSON.stringify(s.db.admin_log), /0100000|홍|둘 시험|secret/, T('작업 기록에 신청자 정보 없음'));

    // 고치기(보낸 칸만) · 마감 · 종료 · 목록 · 삭제
    let e = (await s.adm('PATCH', W + '/' + w.id, { open: false })).data; assert.deepEqual([e.state, e.title, e.live_url, e.capacity], ['closed', '무료 웨비나', SECRET.live_url, 2]); assert.equal((await ask(w.id, ok)).status, 409);
    assert.equal((await s.adm('PATCH', W + '/' + w.id, { ends_at: soon(1) })).status, 400); e = (await s.adm('PATCH', W + '/' + w.id, { open: true, capacity: '', starts_at: soon(-1), ends_at: '' })).data; assert.deepEqual([e.state, e.capacity, e.ends_at], ['ended', null, null]); assert.equal((await ask(w.id, ok)).status, 409);
    l = (await s.adm('GET', W)).data; assert.deepEqual([l.length, l.find((x) => x.id === w.id).applicants], [2, 1]); assert.equal('live_url' in l[0], false);
    assert.equal((await s.adm('POST', W + '/' + w.id + '/delete')).status, 200); assert.ok(s.db.webinar_applicants.every((x) => !x.name && !x.phone && !x.agree), T('신청자 기록도 지움')); assert.equal((await see(w.id)).status, 404); assert.equal((await s.adm('GET', W + '/' + w.id)).status, 404); assert.equal((await s.adm('GET', W)).data.length, 1);
    // 짧은 시간 되풀이 막기
    const w2 = (await s.adm('POST', W, base)).data; let last; for (let i = 0; i < 21; i++) last = await ask(w2.id, { ...ok, name: '' }, { 'x-forwarded-for': pg ? '10.9.9.1' : '10.9.9.2' }); assert.deepEqual([last.status, last.data.error], [429, '잠시 뒤 다시 시도해 주세요.']);
    if (pg) assert.deepEqual(s.pg.errors.filter((x) => !/webinar_applicants → 409 23505/.test(x)), [], 'DB 오류 없음');
  }

  { // 메시지 관리: 설정만 저장되고 아무것도 보내지 않아요
    const s = mk({ pg }), P = '/admin/messaging'; let v = (await s.adm('GET', P)).data;
    assert.deepEqual([v.connected, v.message, v.settings], [false, '아직 발송이 연결되지 않아 보내지 않습니다', { adminPhones: [], requireSmsAgree: true, enabled: [], fallback: [] }]); assert.ok(v.catalog.every((x) => x.label && x.preview.body && x.approved === false));
    v = (await s.adm('PATCH', P, { adminPhones: ['010-0000-0009', '01000000009', ''], enabled: ['class_start', '없는 것'], fallback: ['class_start'], requireSmsAgree: false })).data; const want = { adminPhones: ['01000000009'], requireSmsAgree: false, enabled: ['class_start'], fallback: ['class_start'] };
    assert.deepEqual(v.settings, want); assert.deepEqual((await s.adm('PATCH', P, {})).data.settings, want); assert.deepEqual((await s.adm('GET', P)).data.settings, want);
    assert.equal((await s.adm('PATCH', P, { adminPhones: ['123'] })).status, 400); assert.equal((await s.adm('PATCH', P, { adminPhones: [1, 2, 3, 4, 5, 6].map((n) => '0100000000' + n) })).status, 400);
    const n = s.db.admin_log.length, t = await s.adm('POST', P + '/test', { to: '01000000009' }); assert.deepEqual([t.status, t.data.connected, s.db.admin_log.length], [409, false, n]);
    v = (await s.adm('GET', P + '/logs')).data; assert.deepEqual([v.total, v.list, v.summary.total], [0, [], 0]); assert.equal((await s.adm('GET', P + '/credit')).data.connected, false); assert.equal((await s.call('GET', P)).status, 401);
  }
}

// schema.sql: 새 표의 칸이 시험용 표 정의와 같고, RLS 켜기·여러 번 실행해도 되는 문장인지(실제 DB 에서 돌려 본 것은 아니에요)
const sql = readFileSync(new URL('../server/schema.sql', import.meta.url), 'utf8').split('12/27 공지·웨비나·메시지')[1].split('── 확인(')[0];
for (const t of ['notices', 'webinars', 'webinar_applicants']) {
  const cols = sql.match(new RegExp('create table if not exists ' + t + ' \\(([\\s\\S]*?)\\n\\);'))[1].split('\n').map((x) => (x.match(/^\s+(\w+) /) || [])[1]).filter(Boolean);
  assert.deepEqual(cols.sort(), Object.keys(SCHEMA[t].cols).sort(), t); assert.match(sql, new RegExp('alter table ' + t + ' enable row level security'));
}
assert.doesNotMatch(sql, /create (unique )?(table|index) (?!if not exists)/);
console.log('test-n1227 통과');
