import { strict as assert } from 'node:assert';
import { handle, enrollByOrder, cancelByOrder } from '../server/app.mjs';
import { shape } from '../server/imweb.mjs';
import { memoryStore } from '../server/memory-store.mjs';
import { seed,ENV,MEMBER } from './seed.mjs';
const store = memoryStore(seed()), id=seed().courses.find(c=>c.product_no===82).id;
const patch = (opts,env=ENV) => handle(new Request('http://localhost/admin/courses/'+id,{method:'PATCH',headers:{authorization:'Bearer '+env.ADMIN_TOKEN},body:JSON.stringify({opts})}),env,store);
const opts={cohorts:['13기','14기'],cohortRules:[{key:'A',cohort:'13기'},{key:'B',cohort:'14기'}]};
const field='productInfo.testOption',env={...ENV,IMWEB_COHORT_FIELD:field};
assert.equal((await patch(opts,{...ENV,IMWEB_COHORT_FIELD:undefined})).status,400);
assert.equal((await patch(opts,env)).status,200);
assert.equal((await patch({cohorts:['13기']},env)).status,400);
assert.equal((await patch({...opts,cohortRules:opts.cohortRules.map(r=>({...r,key:'A'}))},env)).status,400);
const section=(testOption,st='PRODUCT_PREPARATION')=>({orderSectionStatus:st,sectionItems:[{productInfo:{prodNo:82,testOption}}]});
const order=(...sections)=>shape({orderNo:92,memberCode:MEMBER,payments:[{paymentStatus:'PARTIAL_REFUND_COMPLETE'}],sections},field);
for(const sections of [[section('C')],[section('A'),section('B')],[section(null)]]){
  assert.match((await enrollByOrder(store,order(...sections)))[0],/보류/);
  assert.equal((await store.list('enrollments',{order_no:'92'})).length,0);
}
const o=order(section('B'),section('A','CANCEL_COMPLETE'));
assert.deepEqual(o.canceledNos,[]);
await enrollByOrder(store,o);
await enrollByOrder(store,o);
assert.deepEqual((await store.list('enrollments',{order_no:'92'})).map(e=>e.cohort),['14기']);
assert.equal(await cancelByOrder(store,'92',order(section('B','RETURN_COMPLETE')).canceledNos),'1건 제외');
console.log('✓ 옵션 매칭·미설정·모호한 기수 보류·중복 등록·동일 상품 부분 취소·반품 통과');

const auth = async verifyMember => handle(new Request('http://localhost/auth/session',{method:'POST',body:JSON.stringify({memberCode:MEMBER})}),{...ENV,LMS_AUTH_MODE:'supabase',verifyMember},store);
assert.equal((await auth()).status,503);
assert.equal((await auth(async()=> 'other')).status,401);
assert.equal((await auth(async()=>MEMBER)).status,200);
console.log('✓ 로그인 검증 미연결·다른 회원 차단, 검증된 회원 허용');

import { memberVerifier } from '../server/member-proof.mjs';
const settings={LMS_AUTH_MODE:'supabase', SUPABASE_URL:'https://example.invalid', SUPABASE_SERVICE_ROLE_KEY:'test'};
const verify = user=>memberVerifier(settings,async()=>Response.json(user));
assert.equal(await verify({id:'u',user_metadata:{imweb_member_code:MEMBER}})(null,'proof'),null);
assert.equal(await verify({id:'u',app_metadata:{imweb_member_code:MEMBER}})(null,'proof'),MEMBER);
assert.equal(await verify({id:'u',is_anonymous:true,app_metadata:{imweb_member_code:MEMBER}})(null,'proof'),null);
assert.equal(await verify({id:'u',app_metadata:{imweb_member_code:MEMBER}})(null,''),null);
console.log('✓ 인증 응답 모의 시험 통과');
