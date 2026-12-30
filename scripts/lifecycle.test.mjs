import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import vm from 'node:vm';
import worker,{Orders} from '../server/worker.mjs';
import {CATALOG_VERSION} from '../server/catalog.mjs';
import {sessionValid,issueSession} from '../server/admin-auth.mjs';
import {adminPage} from '../server/admin-ui.mjs';
const core=globalThis.OrderCore,START=Date.UTC(2026,11,7,0),HOUR=3600000;
function setup({price=299,quantity=1}={}){
 let time=START,alarm=null;const db=new DatabaseSync(':memory:'),products=[{id:'TEST-001',number:'001',season:'all',name:'TEST 測試商品',price,salePrice:null,colors:['黑色'],sizes:['F'],inventory:[{color:'黑色',size:'F',quantity}],purchasable:true,images:['./test.jpg']}];
 const ctx={storage:{sql:{exec(q,...args){const s=db.prepare(q);if(/^\s*(SELECT|PRAGMA)/i.test(q))return {toArray:()=>s.all(...args)};s.run(...args);return {toArray:()=>[]};}},transactionSync(fn){db.exec('BEGIN');try{const value=fn();db.exec('COMMIT');return value;}catch(e){db.exec('ROLLBACK');throw e;}},async setAlarm(v){alarm=v;},async getAlarm(){return alarm;},async deleteAlarm(){alarm=null;}}};
 const env={ADMIN_TOKEN:'test-only-admin-secret-64-characters-not-a-real-production-credential',ADMIN_EMAIL:'iad.og.2022@gmail.com',STOREFRONT_URL:'https://iadshop.github.io/IAD.SHOP/',BANK_NAME:'TEST',BANK_CODE:'000',BANK_HOLDER:'TEST',BANK_ACCOUNT:'000',BUYER_EMAIL_ENABLED:'false',LINE_PAY_ENABLED:'true',MAIL_RELAY_URL:'https://mail.example.invalid',MAIL_RELAY_SECRET:'test-only',ALLOWED_ORIGINS:'https://iadshop.github.io'};
 const service=new Orders(ctx,env,products,()=>time);env.ORDERS={idFromName:v=>v,get:()=>({fetch:req=>service.fetch(req)})};
 function payload(){return {requestId:crypto.randomUUID(),accessToken:'a'.repeat(64),catalogVersion:CATALOG_VERSION,items:[{productId:'TEST-001',season:'all',color:'黑色',size:'F',quantity:1}],contact:{name:'TEST 買家',phone:'0912345678',email:''},delivery:{method:'STORE',receiverName:'TEST 收件人',receiverPhone:'0912345678',storeType:'SEVEN_ELEVEN',storeName:'TEST 門市',storeCode:'000000'},paymentMethod:'BANK_TRANSFER',buyerNote:'TEST 隔離資料，不寄信，不出貨',expectedTotal:core.shipping(price,'STORE')+price};}
 return {service,db,ctx,env,products,payload,advance:ms=>time+=ms,now:()=>time,alarm:()=>alarm};
}
async function withMail(fn){const old=globalThis.fetch;globalThis.fetch=async()=>Response.json({ok:true});try{return await fn();}finally{globalThis.fetch=old;}}
const report=(s,p,o)=>({orderId:o.orderId,accessToken:p.accessToken,reportRequestId:crypto.randomUUID(),reference:'12345',amount:o.total,paidAt:new Date(s.now()).toISOString(),note:'TEST 沒有實際付款'});
const admin=(orderId,target,extra={})=>({orderId,target,requestId:crypto.randomUUID(),...extra});
test('explicit supply choices reserve, pay and release independently with protected editing',async()=>{
 const s=setup({price:599,quantity:2}),p=s.payload();
 const save={productId:'TEST-001',revision:0,supplyMode:'STOCK_AND_ORDER',searchTags:['測試搜尋'],inventory:[{color:'黑色',size:'F',onOrder:3}]};
 const call=(action,payload,authorized=false)=>worker.fetch(new Request('https://iadshop.github.io/admin/api',{
  method:'POST',headers:authorized?{Authorization:'Bearer '+s.env.ADMIN_TOKEN}:{},body:JSON.stringify({action,...payload})
 }),s.env);
 assert.equal((await call('adminSaveSupply',save)).status,401);
 assert.equal((await call('adminSaveSupply',save,true)).status,200);
 assert.equal((await call('adminSaveSupply',save,true)).status,400);
 p.items[0].fulfillmentType='IN_STOCK';
 p.items.push({...p.items[0],quantity:2,fulfillmentType:'ON_ORDER'});
 p.expectedTotal=1797;p.expectedFulfillment=['IN_STOCK','ON_ORDER'];
 const order=await s.service.perform('createOrder',p);
 assert.equal((await s.service.perform('createOrder',p)).orderId,order.orderId);
 await assert.rejects(s.service.perform('createOrder',{...p,items:[{...p.items[0],fulfillmentType:'ON_ORDER'},p.items[1]]}),{code:'IDEMPOTENCY_CONFLICT'});
 assert.deepEqual((await s.service.perform('getStock')).products[0].searchTags,['測試搜尋']);
 const stock=async()=>(await s.service.perform('stockSync')).products[0].inventory[0];
 assert.deepEqual(await stock(),{color:'黑色',size:'F',quantity:1,onOrder:1,reserved:{physical:1,onOrder:2,preOrder:0}});
 const mail=JSON.parse(s.db.prepare('SELECT data FROM outbox').get().data);
 assert.match(mail.text,/現貨/);assert.match(mail.text,/預訂/);
 await s.service.perform('adminUpdate',admin(order.orderId,'PAID'));
 assert.deepEqual(await stock(),{color:'黑色',size:'F',quantity:1,onOrder:1,reserved:{physical:0,onOrder:0,preOrder:0}});
 const pending=s.payload();pending.items[0].fulfillmentType='ON_ORDER';pending.expectedTotal=669;
 await s.service.perform('createOrder',pending);
 assert.equal((await stock()).onOrder,0);
 s.advance(6*HOUR+1);
 assert.equal((await stock()).onOrder,1);
 assert.equal((await stock()).quantity,1);
 const toPre={...save,revision:1,supplyMode:'PREORDER',inventory:[{color:'黑色',size:'F',preOrder:4}]};
 assert.equal((await call('adminSaveSupply',toPre,true)).status,200);
 assert.equal((await stock()).quantity,0);assert.equal((await stock()).onOrder,undefined);assert.equal((await stock()).preOrder,4);
 const list=await s.service.perform('adminSupplyList');
 assert.equal(list.products[0].inventory[0].quantity,2);
 assert.throws(()=>core.quote([p.items[0]],s.service.stock(),'STORE'),{code:'OUT_OF_STOCK'});
 const pre=s.payload();pre.items[0].fulfillmentType='PRE_ORDER';pre.expectedTotal=669;
 const preorder=await s.service.perform('createOrder',pre);assert.equal(preorder.items[0].fulfillmentType,'PRE_ORDER');
 await s.service.perform('adminUpdate',admin(preorder.orderId,'CANCELLED',{reason:'隔離測試',confirmUnpaid:true}));
 assert.equal((await stock()).preOrder,4);
 const exported=await s.service.perform('adminExport');assert.equal(exported.backup.tables.supply_overrides.length,1);
 const html=adminPage(true,'test');new vm.Script(html.split('<script nonce="test">')[1].split('</script>')[0]);
});
test('2027 bags require shipping, enforce shared size quota and retain fit details',async()=>{
 const s=setup(),{make2027Bags}=await import('../server/lucky-bag-offers.mjs');
 const bags=make2027Bags(),bag=bags[0];s.products.push(...bags);
 assert.deepEqual(bags.map(p=>[p.price,p.guaranteedValue,p.minimumStussy]),[[699,1000,0],[1888,4000,1],[2980,7000,2],[6880,15000,3],[10000,30000,5]]);
 const line={productId:bag.id,season:'all',size:'M',color:'',quantity:1,preferences:{style:'中性',height:'170',weight:'65',bottomSize:'W30',remarks:'深色'}};
 const edit={productId:bag.id,inventory:[{color:'',size:'M',quantity:2},{color:'',size:'F',quantity:1}]};
 await s.service.perform('adminSaveSupply',{...edit,revision:0});
 assert.throws(()=>core.quote([line],s.service.stock(),'STORE'),{code:'UNAVAILABLE_PRODUCT'});
 await s.service.perform('adminSaveSupply',{...edit,revision:1,shippingWindow:'隔離測試出貨'});
 const other={...line,preferences:{...line.preferences,style:'男性'}};
 assert.throws(()=>core.quote([{...line,quantity:2},other],s.service.stock(),'STORE'),{code:'OUT_OF_STOCK'});
 assert.throws(()=>core.quote([{...line,preferences:{style:'中性'}}],s.service.stock(),'STORE'));
 const f=core.quote([{...line,size:'F'}],s.service.stock(),'STORE');
 assert.deepEqual(f.items[0].preferences,{style:'中性',remarks:'深色'});
 const p=s.payload();p.items=[line,other];p.expectedTotal=1398;
 const order=await s.service.perform('createOrder',p);assert.equal(order.items[0].preferences.height,'170 cm');
 assert.equal(order.items[0].guaranteedValue,1000);assert.equal(order.items[0].minimumStussy,0);
 assert.equal(order.items[0].shippingEstimate,'隔離測試出貨');assert.equal(order.items[1].preferences.style,'男性');
 assert.equal((await s.service.perform('createOrder',p)).orderId,order.orderId);
 assert.equal(s.service.stock().find(p=>p.id===bag.id).inventory.find(v=>v.size==='M').quantity,0);
 await s.service.perform('adminUpdate',admin(order.orderId,'CANCELLED',{reason:'隔離測試',confirmUnpaid:true}));
 assert.equal(s.service.stock().find(p=>p.id===bag.id).inventory.find(v=>v.size==='M').quantity,2);
 assert.ok(!(await s.service.perform('stockSync')).products.some(p=>p.id===bag.id));
});
test('298 / 299 / 300 shipping is identical in quote, saved order and notification',async()=>{
 for(const price of [298,299,300])for(const method of ['STORE','HOME']){const s=setup({price}),p=s.payload();p.delivery=method==='STORE'?p.delivery:{method:'HOME',receiverName:'TEST',receiverPhone:'0912345678',postalCode:'100',address:'TEST 非實際配送地址'};p.expectedTotal=price+(method==='HOME'?150:price<299?70:0);const q=core.quote(p.items,s.products,method),o=await s.service.perform('createOrder',p);assert.equal(q.total,p.expectedTotal);assert.equal(o.total,p.expectedTotal);const email=JSON.parse(s.db.prepare('SELECT data FROM outbox').get().data);assert.ok(email.text.includes('付款截止時間'));assert.ok(email.text.includes('訂單狀態：待付款'));}
});
test('first shipping is reserved once, released on an unpaid cancellation and consumed by a paid sale',async()=>{
 const s=setup({price:599,quantity:10});
 const quote=p=>s.service.perform('quoteOrder',{catalogVersion:p.catalogVersion,phone:p.contact.phone,items:p.items,method:'STORE'});
 const first=s.payload(),second=s.payload();
 second.contact.phone='+886912345678';
 assert.equal((await quote(first)).shippingFee,0);
 const attempts=await Promise.allSettled([first,second].map(p=>s.service.perform('createOrder',p)));
 assert.equal(attempts.filter(r=>r.status==='fulfilled').length,1);
 assert.equal(attempts.find(r=>r.status==='rejected').reason.code,'PRICE_CHANGED');
 const initial=attempts.find(r=>r.status==='fulfilled').value;
 assert.equal((await quote(first)).shippingFee,70);
 s.advance(6*HOUR+1);
 assert.equal((await quote(first)).shippingFee,0);
 const paid=await s.service.perform('createOrder',s.payload());
 await s.service.perform('adminUpdate',admin(paid.orderId,'PAID'));
 assert.equal((await quote(second)).shippingFee,70);
 const repeat=s.payload();repeat.expectedTotal=669;
 assert.equal((await s.service.perform('createOrder',repeat)).shippingFee,70);
 assert.equal((await s.service.perform('getOrder',{orderId:initial.orderId,accessToken:first.accessToken})).total,599);
});
test('bag quotes do not reserve stock; create reserves once with fixed server deadline',async()=>{
 const s=setup(),p=s.payload();for(let i=0;i<3;i++)core.quote(p.items,s.products,'STORE');let stock=await s.service.perform('getStock');assert.equal(stock.products[0].inventory[0].quantity,1);assert.equal(s.db.prepare('SELECT value FROM counter').get().value,87);const o=await s.service.perform('createOrder',p);assert.equal(Date.parse(o.expiresAt),START+6*HOUR);assert.equal(o.status,'PENDING');stock=await s.service.perform('getStock');assert.equal(stock.products[0].inventory[0].quantity,0);assert.equal(stock.products[0].purchasable,false);s.advance(HOUR);const restored=await s.service.perform('getOrder',{orderId:o.orderId,accessToken:p.accessToken});assert.equal(restored.expiresAt,o.expiresAt);assert.equal(restored.serverNow,START+HOUR);
});
test('buyer lifecycle notifications queue once and the protected stock feed omits personal data',async()=>{
 const s=setup({price:599,quantity:3});
 Object.assign(s.env,{BUYER_EMAIL_ENABLED:'true',STOCK_SYNC_TOKEN:'dedicated-fixture-token'});
 const make=()=>{const p=s.payload();p.contact.email='buyer@example.invalid';return p;};
 const p=make(),o=await s.service.perform('createOrder',p);
 const stock=authorization=>worker.fetch(new Request('https://iadshop.github.io/stock',{headers:authorization?{Authorization:authorization}:{}}),s.env);
 const pub=await (await stock()).json();
 assert.equal(pub.products[0].inventory[0].reserved,undefined);
 assert.equal((await stock('Bearer wrong')).status,401);
 const sync=await (await stock('Bearer '+s.env.STOCK_SYNC_TOKEN)).json();
 assert.equal(sync.products[0].inventory[0].reserved.physical,1);
 assert.doesNotMatch(JSON.stringify(sync),/buyer@example|0912345678/);
 const paid=admin(o.orderId,'PAID'),shipped=admin(o.orderId,'SHIPPED',{trackingNumber:'FIXTURE'});
 await s.service.perform('adminUpdate',paid);
 await s.service.perform('adminUpdate',paid);
 await s.service.perform('adminUpdate',shipped);
 const cancelled=await s.service.perform('createOrder',{...make(),expectedTotal:669});
 await s.service.perform('adminUpdate',admin(cancelled.orderId,'CANCELLED',{reason:'Fixture'}));
 const mails=s.db.prepare('SELECT id,data FROM outbox').all().filter(m=>m.id.includes('-buyer-')||m.id.endsWith('-new-1'));
 assert.equal(mails.length,5);
 assert.ok(mails.every(m=>JSON.parse(m.data).to===p.contact.email&&JSON.parse(m.data).button.url.includes('#order=')));
});
test('separate stock pools switch by SKU and release only the pool used by the order',async()=>{
 const s=setup({price:1280});
 Object.assign(s.products[0].inventory[0],{onOrder:1,preOrder:2});
 const order=async(type)=>s.service.perform('createOrder',{...s.payload(),expectedFulfillment:[type]});
 const first=await order('IN_STOCK');
 await assert.rejects(()=>order('IN_STOCK'),{code:'FULFILLMENT_CHANGED'});
 const second=await order('ON_ORDER');
 const third=await order('PRE_ORDER');
 assert.equal(first.items[0].fulfillmentType,'IN_STOCK');
 assert.equal(second.items[0].fulfillmentType,'ON_ORDER');
 assert.equal(third.items[0].shippingEstimate,'約 15–30 個工作日寄出');
 await s.service.perform('adminUpdate',admin(second.orderId,'CANCELLED',{reason:'Fixture'}));
 const [{quantity,onOrder,preOrder}]=(await s.service.perform('getStock')).products[0].inventory;
 assert.deepEqual([quantity,onOrder,preOrder],[0,1,1]);
 assert.equal((await order('ON_ORDER')).items[0].fulfillmentType,'ON_ORDER');
});
test('backend alarm expires at six hours without a buyer, releases once and retains record',async()=>withMail(async()=>{
 const s=setup(),p=s.payload(),o=await s.service.perform('createOrder',p);s.advance(6*HOUR-1);assert.equal((await s.service.perform('getStock')).products[0].inventory[0].quantity,0);s.advance(1);await s.service.alarm();let expired=await s.service.perform('getOrder',{orderId:o.orderId,accessToken:p.accessToken});assert.equal(expired.status,'CANCELLED');assert.ok(expired.cancellationReason.includes('六小時'));for(let i=0;i<3;i++)await s.service.alarm();assert.equal((await s.service.perform('getStock')).products[0].inventory[0].quantity,1);assert.equal(s.db.prepare("SELECT count(*) AS n FROM audit_events WHERE event='AUTO_EXPIRED'").get().n,1);assert.equal(s.db.prepare('SELECT count(*) AS n FROM orders').get().n,1);await assert.rejects(()=>s.service.perform('reportPayment',report(s,p,o)),e=>e.code==='ORDER_EXPIRED');
}));
test('timely report survives later expiry; paid transition never deducts reserved stock twice',async()=>withMail(async()=>{
 const s=setup(),p=s.payload(),o=await s.service.perform('createOrder',p);s.advance(6*HOUR-1);const r=report(s,p,o);await s.service.perform('reportPayment',r);s.advance(12*HOUR);await s.service.alarm();assert.equal((await s.service.perform('getOrder',{orderId:o.orderId,accessToken:p.accessToken})).status,'PAYMENT_REPORTED');const change=admin(o.orderId,'PAID');await s.service.perform('adminUpdate',change);await s.service.perform('adminUpdate',change);assert.equal((await s.service.perform('getStock')).products[0].inventory[0].quantity,0);assert.equal(s.db.prepare("SELECT count(*) AS n FROM audit_events WHERE event='ADMIN_PAID'").get().n,1);await assert.rejects(()=>s.service.perform('createOrder',{...p,requestId:crypto.randomUUID()}),e=>e.code==='OUT_OF_STOCK');
}));
test('report exactly at deadline loses to expiry consistently, before-deadline report retains stock',async()=>{
 for(const boundary of [-1,0]){const s=setup(),p=s.payload(),o=await s.service.perform('createOrder',p);s.advance(6*HOUR+boundary);const results=await Promise.allSettled([s.service.perform('reportPayment',report(s,p,o)),s.service.perform('getStock')]);const state=await s.service.perform('getOrder',{orderId:o.orderId,accessToken:p.accessToken});assert.equal(state.status,boundary<0?'PAYMENT_REPORTED':'CANCELLED');if(boundary===0)assert.equal(results[0].reason.code,'ORDER_EXPIRED');}
});
test('last-unit concurrent orders accept one, expired reservation permits exactly one replacement',async()=>{
 const s=setup(),p=s.payload();const first=await Promise.allSettled(Array.from({length:8},()=>s.service.perform('createOrder',{...p,requestId:crypto.randomUUID()})));assert.equal(first.filter(v=>v.status==='fulfilled').length,1);s.advance(6*HOUR);const next=await Promise.allSettled(Array.from({length:8},()=>s.service.perform('createOrder',{...p,requestId:crypto.randomUUID()})));assert.equal(next.filter(v=>v.status==='fulfilled').length,1);assert.equal(s.db.prepare('SELECT value FROM counter').get().value,89);
});
test('order + phone query is rate limited, redacts private fields and issues scoped recovery capability',async()=>{
 const s=setup(),p=s.payload(),o=await s.service.perform('createOrder',p);await assert.rejects(()=>s.service.perform('lookupOrder',{orderId:o.orderId,phone:'0900000000'},'wrong'),e=>e.code==='ORDER_NOT_FOUND');const found=await s.service.perform('lookupOrder',{orderId:o.orderId,phone:'+886912345678'},'right');assert.equal(found.order.contact,undefined);assert.equal(found.order.delivery,undefined);assert.equal(found.order.buyerNote,undefined);assert.equal(found.order.adminNote,undefined);assert.match(found.accessToken,/^[a-f0-9]{64}$/);assert.notEqual(found.accessToken,p.accessToken);const restored=await s.service.perform('getOrder',{orderId:o.orderId,accessToken:found.accessToken});assert.equal(restored.expiresAt,o.expiresAt);assert.equal(restored.total,o.total);assert.equal(s.db.prepare('SELECT value FROM counter').get().value,88);await s.service.perform('reportPayment',{...report(s,p,o),accessToken:found.accessToken});s.advance(86400001);await assert.rejects(()=>s.service.perform('getOrder',{orderId:o.orderId,accessToken:found.accessToken}),e=>e.code==='INVALID_ACCESS');for(let i=0;i<10;i++)await s.service.perform('lookupOrder',{orderId:o.orderId,phone:'0900000000'},'brute').catch(()=>{});await assert.rejects(()=>s.service.perform('lookupOrder',{orderId:o.orderId,phone:p.contact.phone},'brute'),e=>e.code==='RATE_LIMIT');
});
test('paid cancellation does not restore stock; confirmed full refund and returned goods restore only once',async()=>{
 const s=setup(),p=s.payload(),o=await s.service.perform('createOrder',p);await s.service.perform('adminUpdate',admin(o.orderId,'PAID'));await s.service.perform('adminUpdate',admin(o.orderId,'CANCELLED',{reason:'TEST 人工取消已收款訂單'}));assert.equal((await s.service.perform('getStock')).products[0].inventory[0].quantity,0);await assert.rejects(()=>s.service.perform('adminUpdate',admin(o.orderId,'PAID')),e=>e.code==='INVALID_STATUS');await assert.rejects(()=>s.service.perform('adminUpdate',admin(o.orderId,'REFUND',{refundStatus:'PENDING',refundAmount:o.total,refundNote:'TEST 尚未退款',restockConfirmed:true})),e=>e.code==='CONFIRM_REQUIRED');const refund=admin(o.orderId,'REFUND',{refundStatus:'REFUNDED',refundAmount:o.total,refundNote:'TEST 人工退款紀錄，未執行真實退款',restockConfirmed:true});await s.service.perform('adminUpdate',refund);await s.service.perform('adminUpdate',refund);assert.equal((await s.service.perform('getStock')).products[0].inventory[0].quantity,1);assert.equal(s.db.prepare("SELECT count(*) AS n FROM audit_events WHERE event='ADMIN_REFUND'").get().n,1);assert.ok((await s.service.perform('adminList')).orders[0].refund);
});
test('reported cancellations require explicit unpaid verification; tracking and status are visible to buyer',async()=>{
 const s=setup(),p=s.payload(),o=await s.service.perform('createOrder',p);await s.service.perform('reportPayment',report(s,p,o));await assert.rejects(()=>s.service.perform('adminUpdate',admin(o.orderId,'CANCELLED',{reason:'TEST'})),e=>e.code==='CONFIRM_REQUIRED');await s.service.perform('adminUpdate',admin(o.orderId,'PAID'));await s.service.perform('adminUpdate',admin(o.orderId,'SHIPPED',{trackingNumber:'TEST-TRACK-123',notes:'TEST 私人店家備註'}));let result=await s.service.perform('getOrder',{orderId:o.orderId,accessToken:p.accessToken});assert.equal(result.status,'SHIPPED');assert.equal(result.trackingNumber,'TEST-TRACK-123');assert.equal(result.adminNote,undefined);await s.service.perform('adminUpdate',admin(o.orderId,'COMPLETED'));assert.equal((await s.service.perform('getOrder',{orderId:o.orderId,accessToken:p.accessToken})).status,'COMPLETED');
});
test('mail retry does not move the six-hour alarm or lose saved orders',async()=>{
 const s=setup(),p=s.payload(),o=await s.service.perform('createOrder',p),old=globalThis.fetch;try{s.advance(5*HOUR+59*60000);globalThis.fetch=async()=>{throw Error('TEST unavailable');};await s.service.alarm();assert.equal(s.alarm(),Date.parse(o.expiresAt));const retry=s.db.prepare('SELECT next_at FROM outbox').get().next_at;s.advance(100);await s.service.perform('getStock');assert.equal(s.db.prepare('SELECT next_at FROM outbox').get().next_at,retry);assert.equal(s.db.prepare('SELECT count(*) AS n FROM orders').get().n,1);}finally{globalThis.fetch=old;}
});
test('scheduled fallback expires orders independently of page visits',async()=>{
 const s=setup(),p=s.payload(),o=await s.service.perform('createOrder',p);s.advance(6*HOUR+1);const tasks=[];await worker.scheduled({},s.env,{waitUntil:p=>tasks.push(p)});await Promise.all(tasks);assert.equal(JSON.parse(s.db.prepare('SELECT data FROM orders WHERE id=?').get(o.orderId).data).orderStatus,'CANCELLED');
});
test('late confirmed payment on an expired order never takes replacement stock back',async()=>{
 const s=setup(),p=s.payload(),o=await s.service.perform('createOrder',p);s.advance(6*HOUR);await s.service.perform('getStock');const replacement=await s.service.perform('createOrder',{...p,requestId:crypto.randomUUID()});await s.service.perform('adminUpdate',admin(o.orderId,'LATE_PAYMENT',{confirmReceived:true,lateAmount:o.total,lateNote:'TEST 逾期後核對舊款項，沒有實際付款'}));assert.equal((await s.service.perform('getOrder',{orderId:o.orderId,accessToken:p.accessToken})).status,'CANCELLED');assert.equal((await s.service.perform('getOrder',{orderId:replacement.orderId,accessToken:p.accessToken})).status,'PENDING');await s.service.perform('adminUpdate',admin(o.orderId,'REFUND',{refundStatus:'REFUNDED',refundAmount:o.total,refundNote:'TEST 已取消舊單退款記錄',restockConfirmed:true}));assert.equal((await s.service.perform('getStock')).products[0].inventory[0].quantity,0);
});
test('admin sessions, origin checks, failed-login limits and escaped management page',async()=>{
 const s=setup(),p=s.payload(),o=await s.service.perform('createOrder',p),url='https://test-worker.example';
 const req=(path,data,headers={})=>new Request(url+path,{method:'POST',headers:{Origin:url,'Content-Type':'application/json',...headers},body:JSON.stringify(data)});
 assert.equal((await worker.fetch(req('/admin/api',{action:'adminList'}),s.env)).status,401);assert.equal((await worker.fetch(req('/admin/login',{password:'wrong'}),s.env)).status,401);
 const login=await worker.fetch(req('/admin/login',{password:s.env.ADMIN_TOKEN}),s.env);assert.equal(login.status,200);const cookie=login.headers.get('Set-Cookie');assert.ok(cookie.includes('HttpOnly')&&cookie.includes('Secure')&&cookie.includes('SameSite=Strict'));assert.ok(await sessionValid(cookie,s.env.ADMIN_TOKEN));assert.equal(await sessionValid(cookie,s.env.ADMIN_TOKEN,Date.now()+8*HOUR+100),false);
 const data=await worker.fetch(req('/admin/api',{action:'adminList'},{Cookie:cookie}),s.env);assert.equal(data.status,200);assert.equal((await data.json()).orders[0].contact.name,p.contact.name);assert.equal((await worker.fetch(req('/admin/api',{action:'adminList'},{Cookie:cookie,Origin:'https://evil.invalid'}),s.env)).status,401);
 const logout=await worker.fetch(req('/admin/logout',{}, {Cookie:cookie}),s.env);assert.ok(logout.headers.get('Set-Cookie').includes('Max-Age=0'));
 const html=adminPage(true,'TEST-NONCE');assert.ok(!html.includes(s.env.ADMIN_TOKEN));const script=html.match(/<script[^>]*>([\s\S]*)<\/script>/)[1];assert.doesNotThrow(()=>new vm.Script(script));
 const fresh=setup();for(let i=0;i<5;i++)await worker.fetch(req('/admin/login',{password:'wrong'}),fresh.env);assert.equal((await worker.fetch(req('/admin/login',{password:'wrong'}),fresh.env)).status,400);
});
