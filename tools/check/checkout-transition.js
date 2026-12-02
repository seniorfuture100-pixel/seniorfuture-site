// 로컬 주문서와 영수증으로 결제 상태별 표시 및 이벤트를 검사한다. 외부 요청은 막는다.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const root = path.join(__dirname, '../..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const css = read('dist/sf.min.css');
const receipt = read('site/src/js/patch/25-iife.js');
const analytics = read('site/src/js/r3/03-iife.js');
const checkout = read('site/src/js/r3/07-iife.js');
const navigation = read('site/src/js/r3b/05-iife.js');
const origin = 'https://checkout.test';
const number = '202612020000001';
const row = (name, value) => '<div><span>' + name + '</span><span>' + value + '</span></div>';
const box = (title, html) => '<div><div><header>' + title + '</header>' + html + '</div></div>';
const form = '<h2>결제하기</h2><div><div>' +
  box('주문 상품', '<a href="/shop_view/?idx=115"><p>검증 강의</p><p>1개</p><p>990,000원</p></a>') +
  box('결제 수단', '<label><input type="radio" name="pay" checked>신용/체크카드</label><label><input type="radio" name="pay">토스페이</label>') +
  '</div><div><div>' + box('주문 요약', row('상품가격','990,000원') + row('총 주문금액','990,000원')) +
  '<button type="submit">결제하기</button></div></div></div>';
function html(host, script) {
  return '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>' + css +
    '</style><body><main class="section_wrap"><div id="' + host + '"></div></main>' +
    '<script>window.SFUI={register:function(n,f){f()},shopItems:function(){return {}}};</script><script>' +
    script + '</script></body>';
}
async function verifyMenus(ctx, page) {
  let releaseLive, requested;
  const holding = new Promise(resolve=>{releaseLive=resolve;});
  const received = new Promise(resolve=>{requested=resolve;});
  await ctx.route(origin+'/menu-script.js',r=>r.fulfill({contentType:'text/javascript',body:navigation}));
  await ctx.route(/^https:\/\/checkout\.test\/(course|live|community)$/,async route=>{
    const name=new URL(route.request().url()).pathname.slice(1);
    if(name==='live'){ requested();await holding; }
    const nav='<header id="doz_header_wrap"><a href="/course">교육</a><a href="/live">라이브</a><a href="/community">커뮤니티</a></header>';
    await route.fulfill({contentType:'text/html',body:'<meta charset=utf-8><title>'+name+'</title>'+nav+'<main><h1>'+name+'</h1></main><footer id="doz_footer_wrap"></footer><script src="/menu-script.js"></script>'});
  });
  await page.goto(origin+'/course');
  const live=page.getByRole('link',{name:'라이브'});
  await live.click();await received;
  assert.equal(await live.getAttribute('aria-busy'),'true');
  try {
    await page.getByRole('link',{name:'커뮤니티'}).click();
    await page.getByRole('heading',{name:'community'}).waitFor({timeout:5000});
  } finally { releaseLive(); }
  await page.waitForFunction(()=>document.querySelectorAll('a[aria-busy]').length===0);
  assert.equal(new URL(page.url()).pathname,'/community');
  await page.goBack();
  await page.getByRole('heading',{name:'course'}).waitFor();
  await page.goForward();
  await page.getByRole('heading',{name:'community'}).waitFor();
}
async function verify(width, browser) {
  const ctx = await browser.newContext({viewport:{width, height:850},isMobile:width===390,hasTouch:width===390});
  try {
    await ctx.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      const done = url.pathname === '/shop_payment_complete';
      return route.fulfill({contentType:'text/html',body:html(done?'oms-shop-payment-complete':'oms-shop-payment',
        done ? receipt + ';' + analytics : analytics + ';' + checkout)});
    });
    const page = await ctx.newPage(), errors=[];
    page.on('pageerror', e=>errors.push(e.message));
    await page.goto(origin+'/shop_payment');
    const set = (id, markup) => page.locator('#'+id).evaluate((el, value)=>{el.innerHTML=value;},markup);
    const events = name => page.evaluate(key=>window.dataLayer.filter(e=>e.event==='sf_'+key),name);
    const pay='oms-shop-payment', done='oms-shop-payment-complete';
    await set(pay,'<h2>주문결제</h2>');
    assert.equal(await page.locator('#'+pay).evaluate(el=>getComputedStyle(el).opacity),'1');
    assert.equal((await events('begin_checkout')).length,0);
    await set(pay,form);
    await page.getByRole('radio',{name:'토스페이',exact:true}).click();
    assert.equal(await page.getByRole('radio',{name:'토스페이',exact:true}).getAttribute('aria-checked'),'true');
    let started=await events('begin_checkout');
    assert.deepEqual(started.map(e=>[e.items[0].item_id,e.value,e.currency]),[['115',990000,'KRW']]);
    await set(pay,form);
    assert.equal((await events('begin_checkout')).length,1);
    assert.equal((await events('purchase')).length,0);
    await page.evaluate(()=>{sessionStorage.setItem('sf-live-order','course|'+Date.now()+'|115');sessionStorage.setItem('sf-pay-free','1');document.cookie='_imweb_login_state=Y;path=/';});
    await page.goto(origin+'/shop_payment_complete?order_no='+number);
    const status=(heading,amount)=>'<h2>'+heading+'</h2>'+row('주문번호',number)+row('결제 금액',amount);
    for(const content of ['',row('주문번호',number),status('입금 대기','990,000원')+row('입금 계좌','테스트 계좌'),status('결제 취소','990,000원'),status('결제 실패','990,000원')]){
      await set(done,content);
      assert.equal(await page.locator('.sf-done').count(),0);
      assert.equal((await events('purchase')).length,0);
      assert.equal(await page.locator('#'+done).evaluate(el=>getComputedStyle(el).visibility),'visible');
    }
    await set(done,status('주문이 완료되었습니다','990,000원'));
    assert.equal(await page.getByRole('link',{name:'나의 강의실',exact:true}).getAttribute('href'),'/shop_mypage/?sf=room');
    assert.equal(await page.locator('.sf-done').count(),0);
    assert.equal((await events('purchase')).length,0);
    const paid=status('결제가 완료되었습니다.','990,000원')+row('결제 정보','신용카드');
    await set(done,paid);
    const room=page.getByRole('link',{name:'강의실 바로 가기'});
    await room.waitFor();
    assert.equal(await room.getAttribute('href'),'/shop_mypage/?sf=room');
    assert.deepEqual((await events('purchase')).map(e=>[e.transaction_id,e.value,e.currency]),[[number,990000,'KRW']]);
    await set(done,paid+row('배송주소','테스트 배송지'));
    assert.equal(await page.locator('.sf-done').count(),0);
    assert.equal(await page.getByText('테스트 배송지').isVisible(),true);
    await page.reload();await set(done,paid);await room.waitFor();
    assert.equal((await events('purchase')).length,0);
    for(const free of [true,false]){
      await page.evaluate(isFree=>sessionStorage.setItem('sf-pay-free',isFree?'1':'0'),free);
      await page.reload();
      const id=free?'202612020000002':'202612020000003';
      await set(done,status('신청이 완료되었습니다','0원').replace(number,id));
      assert.equal(await page.locator('.sf-done-info dd').last().innerText(),free?'무료':'0원');
      assert.deepEqual((await events('purchase')).map(e=>[e.transaction_id,e.value]),[[id,0]]);
    }
    await verifyMenus(ctx,page);
    assert.deepEqual(errors,[]);
    console.log(width+'px 통과 · 주문서, 결제수단 변경, 재렌더, 대기/취소/실패, 결제 완료, 강의실 링크, 배송, 재방문, 무료 및 전액 할인, 연속 메뉴 선택과 뒤로/앞으로');
  } finally { await ctx.close(); }
}
(async()=>{
  const browser=await chromium.launch({channel:process.env.PW_CHANNEL || 'chrome'});
  try { for(const width of [1440,390]) await verify(width,browser); }
  finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
