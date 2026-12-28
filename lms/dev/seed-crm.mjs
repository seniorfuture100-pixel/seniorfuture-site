// 고객 관리 시험용 세상: 가짜 아임웹 회원·주문 + 강의실 자료. 모두 지어낸 이름이에요.
import { mk, order } from './fake-pg.mjs';
import { MEMBER, seed } from './seed.mjs';

export const C1 = '11111111-1111-4111-8111-111111111111', C2 = '22222222-2222-4222-8222-222222222222';
export const [FREE, PAID, NONE, GONE] = ['m20261228free000001', 'm20261228paid000001', 'm20261228none000001', 'm20261228gone000001'];
export const ago = (d) => new Date(Date.now() - d * 864e5).toISOString();
export const buy = (no, member, prods, amount, day, x) => order(no, member, prods, amount ? 'PAYMENT_COMPLETE' : null, { totalPrice: amount, totalPaymentPrice: amount, wtime: ago(day), ...x });

export function crmWorld(o) {
  const sd = seed();
  sd.members[0].seen_at = ago(20);
  sd.enrollments.push({ id: 'eeeeeeee-eeee-4eee-8eee-000000000001', member_code: PAID, course_id: C2, status: 'active', cohort: '12기', starts_at: ago(3), ends_at: null, order_no: 'P1', source: 'order', created_at: ago(3) },
    { id: 'eeeeeeee-eeee-4eee-8eee-000000000002', member_code: PAID, course_id: C1, status: 'canceled', starts_at: ago(30), ends_at: null, order_no: null, source: 'admin', created_at: ago(30) },
    { id: 'eeeeeeee-eeee-4eee-8eee-000000000003', member_code: PAID, course_id: C1, status: 'active', starts_at: ago(-5), ends_at: null, order_no: null, source: 'admin', created_at: ago(2) });
  const s = mk({ imweb: true, seed: sd, ...o }), im = s.im;
  const who = (memberCode, name, x) => { im.members[memberCode] = { memberCode, uid: name + '@uid', name, email: memberCode.slice(9, 13) + '@example.com', callnum: '010-0000-0000', joinTime: ago(10), lastLoginTime: ago(1), smsAgree: 'Y', emailAgree: 'N', point: 0, ...x }; };
  im.groups = [{ siteGroupCode: 'g1', title: '수강생' }];
  who(MEMBER, '김시험', { callnum: '010-1111-0001', joinTime: ago(100), group: ['g1'], point: 3000 });
  who(FREE, '이무료', { callnum: '010-1111-0002', smsAgree: 'N', emailAgree: 'Y' });
  who(PAID, '박유료', { callnum: '010-1111-0003', joinTime: ago(40), emailAgree: 'Y' });
  who(NONE, '최가입', { callnum: '010-1111-0004', smsAgree: undefined, emailAgree: undefined, lastLoginTime: null, point: undefined });
  im.products = [{ prodNo: 82, name: '12기 비즈니스 스터디' }, { prodNo: 103, name: '멤버십 세미나' }, { prodNo: 116, name: '무료 라이브' }];
  const named = (o2, names) => { o2.sections.forEach((x) => x.sectionItems.forEach((i) => { i.productInfo.prodName = names[i.productInfo.prodNo]; })); im.orders[o2.orderNo] = o2; }, N = { 82: '12기 비즈니스 스터디', 103: '멤버십 세미나', 116: '무료 라이브' };
  named(buy('202612050000001', MEMBER, [103], 33000, 90), N);
  named(buy('F1', FREE, [116], 0, 2), N);
  named(buy('P1', PAID, [82], 200000, 3), N);
  named(buy('P2', PAID, [116], 0, 5), N);
  named(buy('P3', PAID, [103], 33000, 60, { payments: [{ paymentStatus: 'PARTIAL_REFUND_COMPLETE' }], totalRefundedPrice: 10000 }), N);
  named(buy('P4', PAID, [103], 33000, 50, { payments: [{ paymentStatus: 'REFUND_COMPLETE' }], totalRefundedPrice: 33000 }), N);
  named(buy('X1', GONE, [82], 200000, 70), N); // 탈퇴한 회원
  named(buy('W1', NONE, [82], 200000, 1, { payments: [{ paymentStatus: 'PAYMENT_PREPARATION' }] }), N); // 입금 전
  const guest = (no, name, call, amount, day) => named(buy(no, 'gu' + no, [116], amount, day, { isMember: 'N', ordererName: name, ordererCall: call, ordererEmail: 'guest@example.com' }), N);
  guest('G1', '정비회원', '010-2222-0001', 0, 4); guest('G2', '정비회원', '01022220001', 0, 1); guest('G3', '정가족', '010-2222-0001', 0, 1);
  return s;
}
