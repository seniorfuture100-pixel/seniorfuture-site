// 시험용 자료 — 실제 회원 정보가 아니에요.
const t = '2026-12-01T00:00:00.000Z';
// DEV_LOGIN: 아임웹 연결 없이 회원 코드 형식만 보고 로그인(운영 서버에는 넣지 않아요). SKIP_WATCH_CHECK: '본 시간은 흐른 시간보다 빨리 늘 수 없다' 검사를 꺼요(시험은 한 번에 완료를 보내요)
export const ENV = { SESSION_SECRET: 'dev-only-secret', ADMIN_TOKEN: 'dev-admin', CRON_SECRET: 'dev-cron', ALLOW_ORIGINS: 'http://localhost:4610', DEV_LOGIN: '1', SKIP_WATCH_CHECK: '1' };
export const MEMBER = 'm20261205testmember001';
export function seed() {
  const C1 = '11111111-1111-4111-8111-111111111111', C2 = '22222222-2222-4222-8222-222222222222', C3 = '33333333-3333-4333-8333-333333333333';
  const L = (n) => 'aaaaaaaa-aaaa-4aaa-8aaa-00000000000' + n;
  return {
    members: [{ code: MEMBER, name: '김시험', email: 'test@example.com', phone: null, created_at: t }],
    courses: [
      { id: C1, title: '시니어 비즈니스 멤버십 세미나 다시보기', summary: '멤버십 월례 세미나 다시보기예요. 세미나가 끝나면 영상과 자료를 올려요.', thumb: '', product_no: 103, days: 30, published: true, sort: 1, created_at: t, pass_score: 60, quiz: [{ q: '시니어 시장을 볼 때 가장 먼저 살필 것은?', options: ['고객이 겪는 불편', '요즘 유행'], answer: 0 }, { q: '이 강좌는 무엇의 다시보기인가요?', options: ['월례 세미나', '공개 방송'], answer: 0 }] },
      { id: C2, title: '시니어퓨처 12기 비즈니스 스터디', summary: '4주 실전 스터디의 다시보기·자료실이에요. 회차가 끝나면 올라와요.', thumb: '', product_no: 82, days: null, published: true, sort: 2, created_at: t },
      { id: C3, title: '(비공개) 준비 중인 강좌', summary: '', thumb: '', product_no: null, days: null, published: false, sort: 3, created_at: t }
    ],
    lessons: [
      { id: L(1), course_id: C1, sort: 1, title: '1강. 시니어 시장, 어디서부터 볼까', summary: '강의실 시청 확인용 예시 영상이에요.', vimeo_id: '76979871', duration: 62, published: true, preview: false, created_at: t },
      { id: L(2), course_id: C1, sort: 2, title: '2강. 내 사업과 연결하는 방법', summary: '', vimeo_id: '76979871', duration: 62, published: true, preview: false, created_at: t },
      { id: L(3), course_id: C1, sort: 3, title: '3강. 다음 달 세미나 안내', summary: '', vimeo_id: '76979871', duration: 62, published: true, preview: false, created_at: t },
      { id: L(4), course_id: C2, sort: 1, title: '1주차. 오리엔테이션', summary: '', vimeo_id: '76979871', duration: 62, published: true, preview: false, created_at: t }
    ],
    enrollments: [{ id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', member_code: MEMBER, course_id: C1, status: 'active', starts_at: t, ends_at: null, order_no: '202612050000001', source: 'order', created_at: t }],
    progress: [{ member_code: MEMBER, lesson_id: L(1), position: 62, watched: 62, done: true, done_at: t, updated_at: t }],
    comments: [], order_events: [], admin_log: [], quiz_results: [], submissions: [],
    assignments: [{ id: 'bbbbbbbb-bbbb-4bbb-8bbb-000000000001', course_id: C1, sort: 1, title: '세미나 소감 쓰기', body: '세미나에서 가장 기억에 남는 점을 3줄로 적어 주세요.', published: true, created_at: t }]
  };
}
