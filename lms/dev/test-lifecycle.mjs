// No live API requests. Test our HTTP handlers against controlled Imweb and Supabase responses.
import assert from 'node:assert/strict';
import {handle} from '../server/app.mjs';
import {memoryStore} from '../server/memory-store.mjs';
import {memberVerifier} from '../server/member-proof.mjs';
import {seed,ENV,MEMBER} from './seed.mjs';

const st=memoryStore(seed());
const course=st.db.courses.find(c=>c.product_no===82);
const lesson=st.db.lessons.find(l=>l.course_id===course.id);
const env={...ENV,LMS_AUTH_MODE:'imweb-email',SUPABASE_URL:'https://auth.invalid',
  SUPABASE_SERVICE_ROLE_KEY:'fake',IMWEB_UNIT_CODE:'unit',IMWEB_COHORT_FIELD:'productInfo.optionDetailCode',
  IMWEB_CLIENT_ID:'test',IMWEB_CLIENT_SECRET:'fake',IMWEB_API_BASE:'https://shop.invalid'};
const email='sample@example.org';
env.verifyMember=memberVerifier(env,async (url,opts)=>Response.json({id:'demo',email:opts.headers.authorization==='Bearer valid'?email:'other@example.org',email_confirmed_at:'2026-01-01'}));
await st.upsert('settings',{key:'imweb',value:{at:Date.now(),accessToken:'fake',refreshToken:'fake'}},['key']);
const make=(orderNo,paymentStatus,orderSectionStatus='PRODUCT_PREPARATION')=>({
  memberCode:MEMBER,orderNo,payments:[{paymentStatus}],sections:[{orderSectionStatus,sectionItems:[{productInfo:{prodNo:82,optionDetailCode:'winter'}}]}]});
let current=make('123','PAYMENT_PREPARATION'), pages=0,missing=false;
globalThis.fetch=async path=>{
  const u=new URL(path);
  assert.equal(u.hostname,'shop.invalid');
  if(u.pathname==='/member-info/members')return Response.json({data:{list:[{memberCode:MEMBER,email}]}});
  if(u.pathname==='/orders'){
    pages++;
    const page=+u.searchParams.get('page');
    return Response.json({data:{totalPage:5,list:[page===5?current:make('extra'+page,'PAYMENT_PREPARATION')]}});
  }
  if(u.pathname==='/orders/'+current.orderNo && !missing)return Response.json({data:current});
  return new Response('',{status:404});
};
const request=async (path,body,token)=>{
  const res=await handle(new Request('https://test.invalid'+path,{method:body?'POST':'GET',
    headers:{authorization:'Bearer '+(token||'')},body:body?JSON.stringify(body):undefined}),env,st);
  return {status:res.status,...await res.json()};
};
const login=proof=>request('/auth/session',{memberCode:MEMBER,proof});
assert.equal((await login('wrong')).status,403);
const {token}=await login('valid');
assert.ok(token);
assert.equal(pages,5);
const read=async()=> (await request('/student/lessons/'+lesson.id,null,token)).status;
const hook=()=>request('/webhooks/imweb',{data:{orderNo:current.orderNo},paid:true,customer:'do not retain'});
const cron=()=>request('/cron/sync',{},env.CRON_SECRET);
assert.equal(await read(),403);
assert.equal((await hook()).status,200);
assert.equal(await read(),403);
assert.ok(!JSON.stringify(st.db.order_events).includes('do not retain'));
current=make('123','PAYMENT_COMPLETE');
await hook();await hook();await cron();
assert.equal(await read(),200);
assert.equal(st.db.enrollments.filter(e=>e.order_no==='123').length,1);
const notes='/student/lessons/'+lesson.id+'/comments';
const pic=await request(notes+'/image',{size:800,type:'image/png'},token);
assert.ok(pic.file);
assert.equal((await request(notes,{body:'자료',image:'../other.png'},token)).status,400);
const post=(await request(notes,{body:'사진 첨부',image:pic.file},token))[0];
assert.equal(post.hasImage,true);
const img='/student/comments/'+post.id+'/image';
assert.equal((await request(img,null,token)).status,200);
current=make('123','PAYMENT_COMPLETE','CANCEL_REQUEST');await hook();
assert.equal(await read(),200);
current=make('123','PAYMENT_COMPLETE','CANCEL_COMPLETE');await hook();
assert.equal(await read(),403);
assert.equal((await request(img,null,token)).status,403);
console.log('✓ 첨부 이미지 경로 검증, 환불 후 이미지 조회 차단');
current=make('124','PAYMENT_COMPLETE');await cron();assert.equal(await read(),200);
missing=true;assert.equal((await hook()).status,503);assert.equal(await read(),200);missing=false;
current=make('124','REFUND_COMPLETE');await cron();assert.equal(await read(),403);
current=make('125','PAYMENT_COMPLETE');await hook();
const manual={...st.db.enrollments.find(e=>e.order_no==='125'),source:'manual',order_no:null,id:'manual'}; // 주문 번호 없이 손으로 준 수강은 환불과 상관없이 그대로
st.db.enrollments.push(manual);
current=make('125','PARTIAL_REFUND_COMPLETE','RETURN_COMPLETE');await hook();
assert.equal(manual.status,'active');assert.equal(await read(),200);
manual.status='expired';
course.opts={cohorts:['겨울'],cohortRules:[{key:'winter',cohort:'겨울'}],periods:[{cohort:'겨울',start:'2099-01-01',end:'2099-01-10'}]};
current=make('126','PAYMENT_COMPLETE');await hook();
assert.equal(await read(),403);
const enrollment=st.db.enrollments.find(e=>e.order_no==='126');
assert.equal(enrollment.starts_at,'2098-12-31T15:00:00.000Z');
assert.equal(enrollment.ends_at,'2099-01-10T15:00:00.000Z');
assert.equal((await request('/student/courses/'+course.id,null,token)).startsAt,enrollment.starts_at);
console.log('✓ 모의 인증 일치·불일치, 5페이지, 입금 전, 중복 웹훅, 취소 요청·완료, 재결제, 조회 실패, 환불, 반품, 수동 권한 보호, 개강일 차단 통과');

const status=await request('/admin/imweb',null,env.ADMIN_TOKEN);
assert.ok(status.lastSync);
assert.ok(status.checked>=5);
assert.equal(status.authMode,'imweb-email');
assert.equal((await request('/admin/imweb')).status,401);
