import {initMembers,cleanMembers,memberAction,memberActions,reviewAdminActions,readMemberCookie,verifiedShippingIdentity} from './members.mjs';
import '../attribution.js';
import '../privacy-config.js';
import {initializeCustomers,syncCustomer,retentionSweep,customerAction} from './customer-records.mjs';
import '../shop-settings.js';
import '../order-core.js';
import {PRODUCTS,CATALOG_VERSION} from './catalog.mjs';
import {PREVIEW_PRODUCTS,PREVIEW_CATALOG_VERSION} from './preview-catalog.mjs';
import {orderNumber,newOrderEmails,reportEmail,sendEmail} from './email.mjs';
import {buyerStatusEmail} from './email.mjs';
import {digest,issueSession,sessionValid,sessionCookie,passwordMatches} from './admin-auth.mjs';
import {adminPage} from './admin-ui.mjs';
const core=globalThis.OrderCore,TTL=core.settings.paymentWindowHours*3600000;
const fail=(code,message)=>{const e=new Error(message);e.code=code;throw e;};
const validToken=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const validId=v=>typeof v==='string'&&/^[a-zA-Z0-9-]{16,80}$/.test(v);
const short=(v,max=500)=>typeof v==='string'?v.trim().slice(0,max):'';
const randomToken=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),v=>v.toString(16).padStart(2,'0')).join('');
const mobileKey=v=>v?.replace(/^\+886/,'0');
export class Orders {
 constructor(ctx,env,products,clock=Date.now){this.ctx=ctx;this.env=env;const usePreviewCatalog=!products&&env.PREVIEW_MODE==='true';this.products=products||(usePreviewCatalog?PREVIEW_PRODUCTS:PRODUCTS);this.catalogVersion=usePreviewCatalog?PREVIEW_CATALOG_VERSION:CATALOG_VERSION;this.clock=clock;this.sql=ctx.storage.sql;
  for(const q of ['CREATE TABLE IF NOT EXISTS counter (id INTEGER PRIMARY KEY,value INTEGER NOT NULL)','INSERT OR IGNORE INTO counter VALUES (1,87)','CREATE TABLE IF NOT EXISTS orders (id TEXT PRIMARY KEY,request_id TEXT UNIQUE NOT NULL,request_hash TEXT NOT NULL,token_hash TEXT NOT NULL,data TEXT NOT NULL)','CREATE TABLE IF NOT EXISTS reports (request_id TEXT PRIMARY KEY,order_id TEXT NOT NULL,signature TEXT NOT NULL,data TEXT NOT NULL)',"CREATE TABLE IF NOT EXISTS outbox (id TEXT PRIMARY KEY,data TEXT NOT NULL,state TEXT NOT NULL DEFAULT 'PENDING',attempts INTEGER NOT NULL DEFAULT 0,created_at INTEGER NOT NULL,next_at INTEGER NOT NULL DEFAULT 0)",'CREATE TABLE IF NOT EXISTS rate (ip TEXT NOT NULL,time INTEGER NOT NULL)','CREATE INDEX IF NOT EXISTS rate_ip ON rate(ip)','CREATE TABLE IF NOT EXISTS access_tokens (token_hash TEXT PRIMARY KEY,order_id TEXT NOT NULL,expires_at INTEGER NOT NULL)','CREATE TABLE IF NOT EXISTS audit_events (id INTEGER PRIMARY KEY AUTOINCREMENT,order_id TEXT NOT NULL,event TEXT NOT NULL,data TEXT NOT NULL,time INTEGER NOT NULL)','CREATE TABLE IF NOT EXISTS admin_changes (request_id TEXT PRIMARY KEY,order_id TEXT NOT NULL,signature TEXT NOT NULL)'])this.sql.exec(q);
  initializeCustomers(this);
  initMembers(this);
  this.sql.exec('CREATE TABLE IF NOT EXISTS supply_overrides (product_id TEXT PRIMARY KEY, revision INTEGER NOT NULL, data TEXT NOT NULL)');
  if(!this.rows('PRAGMA table_info(outbox)').some(v=>v.name==='next_at'))this.sql.exec('ALTER TABLE outbox ADD COLUMN next_at INTEGER NOT NULL DEFAULT 0');
 }
 rows(q,...args){return this.sql.exec(q,...args).toArray();}
 now(){return this.clock();}
 all(){return this.rows('SELECT data FROM orders').map(v=>JSON.parse(v.data));}
 expiry(o){return Number.isFinite(Date.parse(o.expiresAt))?Date.parse(o.expiresAt):Date.parse(o.createdAt)+TTL;}
 write(o){this.sql.exec('UPDATE orders SET data=? WHERE id=?',JSON.stringify(o),o.orderId);syncCustomer(this,o);}
 audit(o,event,data={}){this.sql.exec('INSERT INTO audit_events (order_id,event,data,time) VALUES (?,?,?,?)',o.orderId,event,JSON.stringify(data),this.now());}
 consumes(o){if(o.stockState)return o.stockState!=='RELEASED';return !(o.orderStatus==='CANCELLED'&&!['PAID','REFUNDED'].includes(o.paymentStatus)||o.paymentStatus==='FAILED');}
 shippingThreshold(phone,identity){
  const blocked=this.all().some(o=>{
   const same=mobileKey(o.contact?.phone)===phone||identity&&(o.shippingIdentity===identity.identityHash||identity.orderIds.has(o.orderId));
   if(!same)return false;
   return core.netSpend(o)>0||o.firstShippingClaim===true&&['PENDING','PAYMENT_REPORTED'].includes(core.status(o));
  });
  return blocked?core.settings.shipping.repeatStoreThreshold:core.settings.shipping.firstStoreThreshold;
 }
 expire(){const now=this.now();for(const o of this.all()){if(core.status(o)==='PENDING'&&now>=this.expiry(o)){o.orderStatus='CANCELLED';o.stockState='RELEASED';o.cancelledAt=new Date(now).toISOString();o.cancellationReason='超過六小時未完成付款回報，系統自動取消';o.cancellationCode='PAYMENT_EXPIRED';this.write(o);this.audit(o,'AUTO_EXPIRED');this.notifyBuyer(o,'cancelled');}}}
 public(o){return {...(this.env.PREVIEW_MODE==='true'?{isPreview:true}:{}),orderId:o.orderId,createdAt:o.createdAt,expiresAt:new Date(this.expiry(o)).toISOString(),serverNow:this.now(),items:o.items,subtotal:o.subtotal,shippingFee:o.shippingFee,total:o.total,paymentMethod:o.paymentMethod,paymentStatus:o.paymentStatus,orderStatus:o.orderStatus,status:core.status(o),deliveryMethod:o.delivery?.method,trackingNumber:o.trackingNumber||'',cancellationReason:o.cancellationReason||'',paymentReportedAt:o.paymentReportedAt||null};}
 stockConfiguration(){
  const overrides=new Map(this.rows('SELECT * FROM supply_overrides').map(row=>[row.product_id,row]));
  return this.products.map(p=>{
   const row=overrides.get(p.id);
   if(!row||p.stockMode==='manual'||p.kind==='lucky-bag'&&p.stockMode!=='bag-quota')return p;
   const {supplyMode,inventory,searchTags,shippingWindow}=JSON.parse(row.data);
   const edits=new Map(inventory.map(v=>[JSON.stringify([v.color,v.size]),v]));
   const variants=(p.stockMode==='bag-quota'?['']:p.colors).flatMap(color=>p.sizes.map(size=>{
    const original=p.inventory.find(v=>v.color===color&&v.size===size);
    const edit=edits.get(JSON.stringify([color,size]));
    return edit?{...original,...edit}:original;
   })).filter(Boolean);
   return {...p,supplyMode,inventory:variants,searchTags,...(p.stockMode==='bag-quota'?{shippingWindow,purchasable:!!shippingWindow}:{})};
  });
 }
 stock(configured=this.stockConfiguration()){
  const reserved=new Map();
  for(const order of this.all().filter(o=>this.consumes(o)))for(const i of order.items){
   const key=JSON.stringify([i.productId,i.season,i.color,i.size,i.fulfillmentType||'IN_STOCK']);
   reserved.set(key,(reserved.get(key)||0)+i.quantity);
  }
  return configured.map(p=>({...p,supplyMode:core.supplyMode(p),inventory:(p.inventory||[]).map(v=>{
   const allowed=core.supplyOptions(p);
   const left=(quantity,type)=>allowed.length&&!allowed.includes(type)?0:Math.max(0,quantity-(reserved.get(JSON.stringify([p.id,p.season,v.color,v.size,type]))||0));
   const {onOrder,preOrder,...variant}=v;
   return {...variant,quantity:left(v.quantity,'IN_STOCK'),
    ...(onOrder!==undefined&&(!allowed.length||allowed.includes('ON_ORDER'))?{onOrder:left(onOrder,'ON_ORDER')}:{}),
    ...(preOrder!==undefined&&(!allowed.length||allowed.includes('PRE_ORDER'))?{preOrder:left(preOrder,'PRE_ORDER')}:{})};
  })}));
 }
 enqueue(id,message){if(this.env.PREVIEW_MODE==='true')return;this.sql.exec('INSERT OR IGNORE INTO outbox (id,data,created_at,next_at) VALUES (?,?,?,?)',id,JSON.stringify(message),this.now(),this.now()+1000);}
 notifyBuyer(order,event){
  if(this.env.BUYER_EMAIL_ENABLED==='true'&&order.contact?.email&&order.buyerPrivateLink)this.enqueue(order.orderId+'-buyer-'+event,buyerStatusEmail(order,event,this.env));
 }
 limit(key,max,window){this.sql.exec('DELETE FROM rate WHERE time<?',this.now()-3600000);if(this.rows('SELECT count(*) AS n FROM rate WHERE ip=? AND time>?',key,this.now()-window)[0].n>=max)fail('RATE_LIMIT','查詢或操作過於頻繁，請稍後再試');this.sql.exec('INSERT INTO rate VALUES (?,?)',key,this.now());}
 async schedule(){const due=[];for(const o of this.all())if(core.status(o)==='PENDING')due.push(this.expiry(o));for(const m of this.rows("SELECT next_at FROM outbox WHERE state='PENDING'"))due.push(Math.max(this.now()+1000,m.next_at||0));if(!due.length){if(this.ctx.storage.deleteAlarm)await this.ctx.storage.deleteAlarm();return;}const next=Math.max(this.now()+1000,Math.min(...due));const current=this.ctx.storage.getAlarm?await this.ctx.storage.getAlarm():null;if(!current||current>next||current<=this.now())await this.ctx.storage.setAlarm(next);}
 async authorized(row,token){if(!validToken(token))return false;const hashed=await digest(token);return row.token_hash===hashed||this.rows('SELECT token_hash FROM access_tokens WHERE order_id=? AND token_hash=? AND expires_at>?',row.id,hashed,this.now()).length>0;}
 async grantOrderAccess(id){
  const token=randomToken();
  const hash=await digest(token),now=this.now();
  this.sql.exec('DELETE FROM access_tokens WHERE expires_at<=?',now);
  this.sql.exec('INSERT INTO access_tokens VALUES (?,?,?)',hash,id,now+86400000);
  return token;
 }
 async perform(action,p={},ip='test'){
  if(memberActions.includes(action)||reviewAdminActions.includes(action))return memberAction(this,action,p,ip);
  const customerResult=customerAction(this,action,p);if(customerResult!==undefined)return customerResult;
  if(action==='adminLoginAttempt'){this.limit('admin-login:'+ip,5,900000);return {accepted:!!p.success};}
  if(action==='sweep'){this.ctx.storage.transactionSync(()=>this.expire());retentionSweep(this);cleanMembers(this);await this.schedule();return {scheduled:true};}
  if(action==='adminSupplyList'){
   const configured=this.stockConfiguration(),available=this.stock(configured);
   const revisions=new Map(this.rows('SELECT product_id, revision FROM supply_overrides').map(row=>[row.product_id,row.revision]));
   return {products:configured.map((product,index)=>({
    id:product.id,name:product.name,colors:product.colors,sizes:product.sizes,inventory:product.inventory,
    available:available[index].inventory,searchTags:product.searchTags,supplyMode:core.supplyMode(product),revision:revisions.get(product.id)||0,
    stockMode:product.stockMode,shippingWindow:product.shippingWindow,editable:product.stockMode==='bag-quota'||product.purchasable&&!!core.supplyMode(product)
   }))};
  }
  if(action==='adminSaveSupply')return this.ctx.storage.transactionSync(()=>{
   const product=this.products.find(product=>product.id===p.productId);
   const bag=product?.stockMode==='bag-quota',colors=bag?['']:product?.colors;
   if(!product||!bag&&(!core.supplyMode(product)||!product.purchasable||!Object.hasOwn(core.supplyModes,p.supplyMode)))fail('INVALID_OPTION','此商品無法變更供貨類型');
   const current=this.rows('SELECT * FROM supply_overrides WHERE product_id=?',p.productId)[0];
   const revision=current?.revision||0;
   if(p.revision!==revision)fail('STOCK_CHANGED','其他操作已更新設定，請重新載入後再儲存');
   if(!Array.isArray(p.inventory)||p.inventory.length>colors.length*product.sizes.length)fail('INVALID_OPTION','規格庫存無效');
   const edits=new Map((current?JSON.parse(current.data).inventory:[]).map(v=>[JSON.stringify([v.color,v.size]),v]));
   const updated=new Set();
   for(const v of p.inventory){
    if(!v||!colors.includes(v.color)||!product.sizes.includes(v.size))fail('INVALID_OPTION','規格庫存無效');
    const key=JSON.stringify([v.color,v.size]);
    if(updated.has(key))fail('INVALID_OPTION','規格庫存重複');
    updated.add(key);
    const row={...edits.get(key),color:v.color,size:v.size};
    for(const field of bag?['quantity']:Object.values(core.fulfillmentFields)){
     if(v[field]===undefined)continue;
     if(!Number.isSafeInteger(v[field])||v[field]<0||v[field]>999999)fail('INVALID_QUANTITY','庫存請填 0 至 999999 的整數');
     row[field]=v[field];
    }
    if(row.quantity===undefined&&!product.inventory.some(base=>base.color===v.color&&base.size===v.size))row.quantity=0;
    edits.set(key,row);
   }
   const searchTags=p.searchTags===undefined?JSON.parse(current?.data||'{}').searchTags:p.searchTags;
   if(searchTags!==undefined&&(!Array.isArray(searchTags)||searchTags.length>60||searchTags.some(tag=>typeof tag!=='string'||!tag.trim()||tag.length>80)))fail('INVALID_OPTION','搜尋標籤最多 60 個，每個最多 80 字');
   this.sql.exec('INSERT INTO supply_overrides VALUES (?,?,?) ON CONFLICT(product_id) DO UPDATE SET revision=excluded.revision,data=excluded.data',p.productId,revision+1,JSON.stringify({supplyMode:bag?null:p.supplyMode,inventory:[...edits.values()],searchTags,...(bag?{shippingWindow:short(p.shippingWindow,120)}:{})}));
   return {revision:revision+1};
  });
  if(action==='getStock'){
   this.ctx.storage.transactionSync(()=>this.expire());await this.schedule();
   return {catalogVersion:p.legacyStorefront&&this.env.LEGACY_CATALOG_VERSION||this.catalogVersion,serverNow:this.now(),
   retired:[{number:'011',name:'Carhartt WIP Script Bucket Hat'}],products:this.stock().map(p=>({
    id:p.id,number:p.number,season:p.season,name:p.name,brand:p.brand,price:p.price,salePrice:p.salePrice,
    colors:p.colors,sizes:p.sizes,inventory:p.inventory,stockMode:p.stockMode,shippingWindow:p.shippingWindow,category:p.category,searchTags:p.searchTags,supplyMode:core.supplyMode(p),
    inventoryKnown:p.stockMode!=='manual'&&p.inventory.length>0,
    purchasable:p.stockMode==='manual'?core.availableUnits(p,'','')>0:p.inventory.some(v=>core.availableUnits(p,v.color,v.size)>0)
   }))};
  }
  if(action==='stockSync'){
   const snapshot=await this.perform('getStock');
   const reserved=new Map();
   for(const order of this.all().filter(o=>['PENDING','PAYMENT_REPORTED'].includes(core.status(o))))for(const item of order.items){
    const key=JSON.stringify([item.productId,item.color,item.size,item.fulfillmentType||'IN_STOCK']);
    reserved.set(key,(reserved.get(key)||0)+item.quantity);
   }
   // The existing stock sheet counts quantity as physical units. Bag quotas stay in admin.
   snapshot.products=snapshot.products.filter(p=>p.stockMode!=='bag-quota');
   for(const p of snapshot.products)for(const v of p.inventory){
    const count=type=>reserved.get(JSON.stringify([p.id,v.color,v.size,type]))||0;
    v.reserved={physical:count('IN_STOCK'),onOrder:count('ON_ORDER'),preOrder:count('PRE_ORDER')};
   }
   return snapshot;
  }
  if(action==='quoteOrder'){
   if(p.catalogVersion!==this.catalogVersion)fail('CATALOG_CHANGED','商品資料已更新，請重新整理');
   const phone=mobileKey(core.phone(p.phone,'手機'));
   const identity=await verifiedShippingIdentity(this,p.session);
   return this.ctx.storage.transactionSync(()=>{
    this.expire();this.limit('shipping-quote:'+ip,35,900000);
    const {subtotal,shippingFee,total,items}=core.quote(p.items,this.stock(),p.method,this.shippingThreshold(phone,identity));
    return {subtotal,shippingFee,total,fulfillment:items.map(v=>v.fulfillmentType||null)};
   });
  }
  if(action==='lookupOrder'){
   this.limit('lookup-ip:'+ip,10,900000);let phone;try{phone=core.phone(p.phone,'手機');}catch{fail('ORDER_NOT_FOUND','訂單編號或手機號碼不正確');}
   const id=short(p.orderId,80).toUpperCase();if(!/^IAD-\d{4}-\d{4}-\d{3,}$/.test(id))fail('ORDER_NOT_FOUND','訂單編號或手機號碼不正確');this.limit('lookup-order:'+id,30,3600000);
   this.ctx.storage.transactionSync(()=>this.expire());const row=this.rows('SELECT * FROM orders WHERE id=?',id)[0];let o=row&&JSON.parse(row.data);if(!o||o.contact.phone.replace(/^\+886/,'0')!==phone.replace(/^\+886/,'0'))fail('ORDER_NOT_FOUND','訂單編號或手機號碼不正確');
   const accessToken=await this.grantOrderAccess(id);await this.schedule();return {order:this.public(o),accessToken};
  }
  if(action==='createOrder'){
   if(!validId(p.requestId)||!validToken(p.accessToken))fail('INVALID_REQUEST','送單識別格式錯誤');
   const prior=this.rows('SELECT * FROM orders WHERE request_id=?',p.requestId)[0];
   if(prior){const o=JSON.parse(prior.data);
    const itemIdentity=v=>({productId:v.productId,season:v.season,color:v.color||'',size:v.size||'',quantity:v.quantity,...(v.preferences&&Object.keys(v.preferences).length?{preferences:v.preferences}:{})});
    const items=o.items.map(itemIdentity),incoming=Array.isArray(p.items)?p.items.map(v=>itemIdentity(v.productId?.startsWith('lucky-bag-2027-')?{...v,preferences:core.bagPreferences(v.size,v.preferences)}:v)):null;
    const sameSupply=incoming?.length===items.length&&p.items.every((v,i)=>o.explicitSupply
     ?(v.fulfillmentType??null)===o.explicitSupply[i]
     :v.fulfillmentType===undefined||v.fulfillmentType===o.items[i].fulfillmentType);
    const canonical={items:o.items,subtotal:o.subtotal,shippingFee:o.shippingFee,total:o.total,contact:core.contact(p.contact),delivery:core.delivery(p.delivery),paymentMethod:p.paymentMethod,buyerNote:short(p.buyerNote),...(o.contextVersion===2?{contextVersion:2,attribution:globalThis.IADAttribution.sanitize(p.attribution),privacy:{version:globalThis.IAD_PRIVACY.version,marketingConsent:p.marketingConsent===true}}:{})};
    if(!sameSupply||prior.token_hash!==await digest(p.accessToken)||JSON.stringify(items)!==JSON.stringify(incoming)||p.expectedTotal!==o.total||prior.request_hash!==await digest(JSON.stringify(canonical)))fail('IDEMPOTENCY_CONFLICT','原訂單識別或內容不一致');this.ctx.storage.transactionSync(()=>this.expire());await this.schedule();return this.public(JSON.parse(this.rows('SELECT data FROM orders WHERE id=?',o.orderId)[0].data));}
   const isLegacy=p.legacyStorefront&&this.env.LEGACY_CATALOG_VERSION&&p.catalogVersion===this.env.LEGACY_CATALOG_VERSION;
   if(p.catalogVersion!==this.catalogVersion&&!isLegacy)fail('CATALOG_CHANGED','商品資料已更新，請重新整理');
   const legacyThreshold=Number(this.env.LEGACY_FREE_SHIPPING_THRESHOLD);
   const legacyShipping=isLegacy&&Number.isSafeInteger(legacyThreshold)&&legacyThreshold>0?legacyThreshold:null;
   if(p.paymentMethod==='LINE_PAY'&&this.env.LINE_PAY_ENABLED!=='true')fail('INVALID_PAYMENT','LINE Pay 付款入口目前暫停');
   const phone=mobileKey(core.phone(p.contact?.phone,'手機'));
   const identity=await verifiedShippingIdentity(this,p.session);
   // The submitted total can match only one set of resulting order amounts. Hash it
   // before the transaction, then recalculate stock and eligibility under the lock.
   const upper=core.settings.shipping.repeatStoreThreshold;
   const initial=core.quote(p.items,this.stockConfiguration(),p.delivery?.method,legacyShipping??upper);
   const threshold=legacyShipping??(p.expectedTotal===initial.total?upper:core.settings.shipping.firstStoreThreshold);
   const available=this.ctx.storage.transactionSync(()=>{this.expire();return this.stock();});
   const explicitSupply=p.items.map(v=>v.fulfillmentType??null);
   const validated=core.validateOrder(p,available,threshold);
   const [signature,tokenHash]=await Promise.all([digest(JSON.stringify(validated)),digest(p.accessToken)]);
   const order=this.ctx.storage.transactionSync(()=>{this.expire();const old=this.rows('SELECT * FROM orders WHERE request_id=?',p.requestId)[0];if(old){if(old.request_hash!==signature||old.token_hash!==tokenHash||JSON.stringify(JSON.parse(old.data).explicitSupply??explicitSupply)!==JSON.stringify(explicitSupply))fail('IDEMPOTENCY_CONFLICT','原訂單識別或內容不一致');return JSON.parse(old.data);}
    const current=core.quote(p.items,this.stock(),validated.delivery.method,legacyShipping??this.shippingThreshold(phone,identity));
    if(current.total!==validated.total)fail('PRICE_CHANGED','配送金額已更新，請重新確認後送單');
    const fulfillment=current.items.map(v=>v.fulfillmentType||null);
    if(JSON.stringify(fulfillment)!==JSON.stringify(validated.items.map(v=>v.fulfillmentType||null))||
       p.expectedFulfillment!==undefined&&JSON.stringify(p.expectedFulfillment)!==JSON.stringify(fulfillment))
     fail('FULFILLMENT_CHANGED','商品出貨狀態已更新，請重新確認後送單');
    this.limit('order:'+ip,10,3600000);this.sql.exec('UPDATE counter SET value=value+1 WHERE id=1');const sequence=this.rows('SELECT value FROM counter WHERE id=1')[0].value,now=this.now();
    const firstShippingClaim=!legacyShipping&&validated.delivery.method==='STORE'&&current.shippingFee===0&&current.subtotal<upper;
    const o={...validated,explicitSupply,...(firstShippingClaim?{firstShippingClaim}:{}),...(identity?{shippingIdentity:identity.identityHash}:{}),orderId:orderNumber(sequence,new Date(now)),createdAt:new Date(now).toISOString(),expiresAt:new Date(now+TTL).toISOString(),paymentStatus:'PENDING',orderStatus:'NEW',stockState:'RESERVED'};
    const emails=newOrderEmails(o,p.accessToken,this.env);
    if(this.env.BUYER_EMAIL_ENABLED==='true'&&o.contact.email)o.buyerPrivateLink=emails[1].button.url;
    this.sql.exec('INSERT INTO orders VALUES (?,?,?,?,?)',o.orderId,p.requestId,signature,tokenHash,JSON.stringify(o));syncCustomer(this,o);this.audit(o,'CREATED');this.enqueue(o.orderId+'-new-0',emails[0]);if(o.buyerPrivateLink)this.enqueue(o.orderId+'-new-1',emails[1]);return o;});await this.schedule();return this.public(order);
  }
  if(action==='adminEmails')return {emails:this.rows('SELECT id,state,attempts,next_at FROM outbox ORDER BY created_at DESC LIMIT 100')};
  if(action==='adminRetryEmail'){const mail=this.rows('SELECT * FROM outbox WHERE id=?',p.id)[0];if(!mail||mail.state!=='FAILED')fail('INVALID_REQUEST','只能重送失敗通知');this.sql.exec("UPDATE outbox SET state='PENDING',attempts=0,created_at=?,next_at=? WHERE id=?",this.now(),this.now()+1000,p.id);await this.schedule();return {queued:true};}
  if(action==='adminList'){this.ctx.storage.transactionSync(()=>this.expire());const ranks={PAYMENT_REPORTED:0,PAID:1,PENDING:2,SHIPPED:3,COMPLETED:4,CANCELLED:5},search=short(p.search,80).toUpperCase(),status=short(p.status,30),offset=Number.isSafeInteger(p.offset)&&p.offset>=0?p.offset:0;
   const orders=this.all().filter(o=>(!search||o.orderId.includes(search))&&(!status||core.status(o)===status)).sort((a,b)=>ranks[core.status(a)]-ranks[core.status(b)]||Date.parse(b.createdAt)-Date.parse(a.createdAt));await this.schedule();return {total:orders.length,orders:orders.slice(offset,offset+50).map(({buyerPrivateLink,...o})=>({...o,status:core.status(o),expiresAt:new Date(this.expiry(o)).toISOString(),reports:this.rows('SELECT data FROM reports WHERE order_id=? ORDER BY rowid',o.orderId).map(v=>JSON.parse(v.data)),history:this.rows('SELECT event,data,time FROM audit_events WHERE order_id=? ORDER BY id DESC LIMIT 30',o.orderId).map(v=>({...v,data:JSON.parse(v.data)}))})),serverNow:this.now()};}
  if(action==='adminUpdate'||action==='adminStatus'){
   if(action==='adminStatus'&&(p.paymentStatus&&p.paymentStatus!=='PAID'||p.orderStatus&&!['CANCELLED','SHIPPED','COMPLETED'].includes(p.orderStatus)))fail('INVALID_STATUS','請使用新版管理頁面處理付款、退款或訂單狀態');
   const target=p.target||(p.orderStatus==='CANCELLED'?'CANCELLED':p.orderStatus==='SHIPPED'?'SHIPPED':p.orderStatus==='COMPLETED'?'COMPLETED':p.paymentStatus==='PAID'?'PAID':'NOTE');
   const signature=await digest(JSON.stringify({...p,ip:undefined,legacyStorefront:undefined}));if(action==='adminUpdate'&&!validId(p.requestId))fail('INVALID_REQUEST','管理操作識別錯誤');
   const result=this.ctx.storage.transactionSync(()=>{this.expire();const row=this.rows('SELECT data FROM orders WHERE id=?',p.orderId)[0];if(!row)fail('UNKNOWN_ORDER','找不到訂單');const o=JSON.parse(row.data),state=core.status(o);if(action==='adminUpdate'){const prior=this.rows('SELECT * FROM admin_changes WHERE request_id=?',p.requestId)[0];if(prior){if(prior.signature!==signature||prior.order_id!==o.orderId)fail('IDEMPOTENCY_CONFLICT','管理操作內容不一致');return o;}}
    if(target==='PAID'){if(!['PENDING','PAYMENT_REPORTED','PAID'].includes(state))fail('INVALID_STATUS','取消或出貨訂單不能直接恢復付款，請先確認庫存與退款處理');o.paymentStatus='PAID';o.stockState='SOLD';o.paidAt=o.paidAt||new Date(this.now()).toISOString();}
    else if(target==='SHIPPED'){if(!['PAID','SHIPPED'].includes(state))fail('INVALID_STATUS','請先確認收款後再出貨');o.orderStatus='SHIPPED';o.stockState='SOLD';o.trackingNumber=short(p.trackingNumber,100);if(!o.trackingNumber)fail('INVALID_FIELD','請輸入物流單號');o.shippedAt=o.shippedAt||new Date(this.now()).toISOString();}
    else if(target==='COMPLETED'){if(!['SHIPPED','COMPLETED'].includes(state))fail('INVALID_STATUS','請先標記寄送中');o.orderStatus='COMPLETED';o.completedAt=o.completedAt||new Date(this.now()).toISOString();}
    else if(target==='PAYMENT_FAILED'){
     if(!['PENDING','PAYMENT_REPORTED'].includes(state)||p.confirmUnpaid!==true||!short(p.reason))fail('CONFIRM_REQUIRED','請確認未收到款項並填寫付款失敗原因');
     o.paymentStatus='FAILED';o.orderStatus='CANCELLED';o.stockState='RELEASED';o.cancellationReason=short(p.reason);o.cancelledAt=new Date(this.now()).toISOString();
    }
    else if(target==='CANCELLED'&&state!=='CANCELLED'){const reason=short(p.reason);if(!reason)fail('INVALID_FIELD','請填取消原因');if(state==='PAYMENT_REPORTED'&&!p.confirmUnpaid)fail('CONFIRM_REQUIRED','此單已回報付款，請先核對並確認未收款再取消');const paid=['PAID','SHIPPED','COMPLETED'].includes(state)||o.stockState==='SOLD';o.orderStatus='CANCELLED';o.cancellationReason=reason;o.cancelledAt=new Date(this.now()).toISOString();o.stockState=paid?'SOLD':'RELEASED';if(paid)o.refund=o.refund||{status:'PENDING',amount:o.total,note:'已取消，待店家人工處理退款'};}
    else if(target==='LATE_PAYMENT'){if(state!=='CANCELLED'||o.refund)fail('INVALID_STATUS','僅可補登已取消且未登記收款的訂單');if(!p.confirmReceived||!Number.isSafeInteger(p.lateAmount)||p.lateAmount<1||p.lateAmount>1000000||!short(p.lateNote))fail('CONFIRM_REQUIRED','請先核對實際收款，填寫金額與識別說明');o.stockState=this.consumes(o)?'SOLD':'RELEASED';o.latePayment={amount:p.lateAmount,note:short(p.lateNote),confirmedAt:new Date(this.now()).toISOString()};o.paymentStatus='PAID';o.refund={status:'PENDING',amount:p.lateAmount,note:'取消後店家確認已收款，待人工安排退款或另行處理'};}
    else if(target==='REFUND'){if(state!=='CANCELLED'||!o.refund)fail('INVALID_STATUS','僅可記錄已收款取消訂單的退款');if(!['PENDING','REFUNDED'].includes(p.refundStatus))fail('INVALID_FIELD','請選擇退款狀態');if(o.refund.status==='REFUNDED'&&(p.refundStatus!=='REFUNDED'||p.refundAmount<o.refund.amount))fail('INVALID_STATUS','已完成的退款不可改回待處理');const received=o.latePayment?.amount||o.total;if(!Number.isSafeInteger(p.refundAmount)||p.refundAmount<1||p.refundAmount>received||!short(p.refundNote))fail('INVALID_FIELD','請填正確退款金額及人工處理說明');o.refund={status:p.refundStatus,amount:p.refundAmount,note:short(p.refundNote),updatedAt:new Date(this.now()).toISOString()};if(p.restockConfirmed&&o.stockState!=='RELEASED'){if(p.refundStatus!=='REFUNDED'||p.refundAmount!==received)fail('CONFIRM_REQUIRED','全額退款完成並確認商品已退回可售後才可釋回庫存');o.stockState='RELEASED';o.restockedAt=new Date(this.now()).toISOString();}}
    else if(!['NOTE','CANCELLED'].includes(target))fail('INVALID_STATUS','無效訂單狀態');
    if(p.notes!==undefined)o.adminNote=short(p.notes,2000);this.write(o);this.audit(o,'ADMIN_'+target,{reason:short(p.reason),note:short(p.notes,2000),refund:o.refund||null,stockState:o.stockState});if(action==='adminUpdate')this.sql.exec('INSERT INTO admin_changes VALUES (?,?,?)',p.requestId,o.orderId,signature);
    const next=core.status(o),event={PAID:'paid',SHIPPED:'shipped',CANCELLED:'cancelled'}[next];
    if(next!==state&&event)this.notifyBuyer(o,event);
    return o;});await this.schedule();return this.public(result);
  }
  if(!validToken(p.accessToken)||typeof p.orderId!=='string')fail('INVALID_ACCESS','訂單驗證失敗');const row=this.rows('SELECT * FROM orders WHERE id=?',p.orderId)[0];if(!row||!await this.authorized(row,p.accessToken))fail('INVALID_ACCESS','訂單驗證失敗');
  this.ctx.storage.transactionSync(()=>this.expire());const order=JSON.parse(this.rows('SELECT data FROM orders WHERE id=?',p.orderId)[0].data);
  if(action==='stopMarketing'){order.privacy={version:globalThis.IAD_PRIVACY.version,marketingConsent:false};this.write(order);this.audit(order,'MARKETING_OPT_OUT');return this.public(order);}
  if(action==='getOrder'){await this.schedule();return this.public(order);}
  if(action!=='reportPayment')fail('INVALID_REQUEST','無效操作');if(!validId(p.reportRequestId))fail('INVALID_REQUEST','付款回報識別格式錯誤');const report=core.paymentReport(p,order.paymentMethod);if(!report.paidAt)fail('INVALID_TIME','請填付款時間');if(!Number.isSafeInteger(p.amount)||p.amount<1||p.amount>1000000)fail('INVALID_TOTAL','請填有效的實際付款金額');
  const signature=await digest(JSON.stringify({...report,amount:p.amount,orderId:p.orderId}));
  const updated=this.ctx.storage.transactionSync(()=>{this.expire();const o=JSON.parse(this.rows('SELECT data FROM orders WHERE id=?',p.orderId)[0].data),old=this.rows('SELECT * FROM reports WHERE request_id=?',p.reportRequestId)[0];if(old){if(old.signature!==signature||old.order_id!==p.orderId)fail('IDEMPOTENCY_CONFLICT','原付款回報內容不一致');return o;}
   if(!['PENDING','PAYMENT_REPORTED'].includes(core.status(o)))fail(o.cancellationCode==='PAYMENT_EXPIRED'?'ORDER_EXPIRED':'ORDER_CLOSED','訂單已取消或不接受付款回報；若已付款請聯絡客服，請勿重複付款');if(core.status(o)==='PAYMENT_REPORTED')return o;
   const r={...report,amount:p.amount,createdAt:new Date(this.now()).toISOString()};this.sql.exec('INSERT INTO reports VALUES (?,?,?,?)',p.reportRequestId,p.orderId,signature,JSON.stringify(r));o.paymentStatus='PAYMENT_REPORTED';o.paymentReportedAt=r.createdAt;o.stockState='RESERVED';this.write(o);this.audit(o,'PAYMENT_REPORTED');this.enqueue(o.orderId+'-report',reportEmail(o,r,this.env));return o;});await this.schedule();return this.public(updated);
 }
 async alarm(){this.ctx.storage.transactionSync(()=>this.expire());for(const row of this.rows("SELECT * FROM outbox WHERE state='PENDING' AND next_at<=?",this.now())){if(row.attempts>=8||this.now()-row.created_at>23*3600000){this.sql.exec("UPDATE outbox SET state='FAILED' WHERE id=?",row.id);continue;}this.sql.exec('UPDATE outbox SET attempts=attempts+1,next_at=? WHERE id=?',this.now()+600000,row.id);try{await sendEmail(JSON.parse(row.data),row.id,this.env);this.sql.exec("UPDATE outbox SET state='SENT' WHERE id=?",row.id);}catch{console.error('Email delivery retry',row.id);}}this.ctx.storage.transactionSync(()=>this.expire());await this.schedule();}
 async fetch(req){try{const p=await req.json(),result=await this.perform(p.action,p,p.ip);return Response.json({ok:true,...([...memberActions,...reviewAdminActions,'getStock','stockSync','adminSupplyList','adminSaveSupply','quoteOrder','lookupOrder','adminList','adminEmails','adminRetryEmail','adminLoginAttempt','adminCustomers','adminAttribution','adminExport'].includes(p.action)?result:{order:result})});}catch(e){return Response.json({ok:false,code:e.code||'SERVER_ERROR',message:e.code?e.message:'訂單服務暫時無法使用，請重試原訂單。'},{status:e.code?400:503});}}
}
export default {async scheduled(event,env,ctx){const stub=env.ORDERS.get(env.ORDERS.idFromName(env.ORDER_OBJECT_NAME||'iad-orders-production'));ctx.waitUntil(stub.fetch(new Request('https://internal/',{method:'POST',body:JSON.stringify({action:'sweep'})})));},async fetch(req,env){
 const url=new URL(req.url),origin=req.headers.get('Origin'),allowed=(env.ALLOWED_ORIGINS||'').split(',').map(s=>s.trim()),admin=url.pathname.startsWith('/admin');
 const cors={'Access-Control-Allow-Origin':allowed.includes(origin)?origin:'null',Vary:'Origin','Access-Control-Allow-Headers':'Content-Type','Access-Control-Allow-Methods':'POST,GET,OPTIONS','Cache-Control':'no-store'};
 const stub=()=>env.ORDERS.get(env.ORDERS.idFromName(env.ORDER_OBJECT_NAME||'iad-orders-production'));
 const ip=await digest(req.headers.get('CF-Connecting-IP')||'unknown');
 const internal=p=>stub().fetch(new Request('https://internal/',{method:'POST',body:JSON.stringify({...p,ip,legacyStorefront:origin==='https://iadshop.github.io'})}));
 if(req.method==='OPTIONS')return new Response(null,{status:allowed.includes(origin)?204:403,headers:cors});
 if(admin&&req.method==='GET'){const authenticated=await sessionValid(req.headers.get('Cookie'),env.ADMIN_TOKEN);const nonce=crypto.randomUUID();return new Response(adminPage(authenticated,nonce),{headers:{'Content-Type':'text/html;charset=utf-8','Cache-Control':'no-store','X-Frame-Options':'DENY','X-Content-Type-Options':'nosniff','Content-Security-Policy':`default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; connect-src 'self'; img-src https: data:; form-action 'self'; base-uri 'none'; frame-ancestors 'none'`}});}
 if(url.pathname==='/stock'&&req.method==='GET'){
  const authorized=env.STOCK_SYNC_TOKEN&&req.headers.get('Authorization')===`Bearer ${env.STOCK_SYNC_TOKEN}`;
  if(req.headers.has('Authorization')&&!authorized)return new Response('Unauthorized',{status:401,headers:{'Cache-Control':'no-store'}});
  const r=await internal({action:authorized?'stockSync':'getStock'});return new Response(r.body,{status:r.status,headers:{...cors,'Access-Control-Allow-Origin':'*','Content-Type':'application/json'}});
 }
 if(req.method!=='POST')return new Response('IAD SHOP ORDERS',{headers:{'Cache-Control':'no-store'}});
 if(url.pathname==='/admin/logout'){if(origin!==url.origin)return new Response('Forbidden',{status:403});return Response.json({ok:true},{headers:{'Set-Cookie':'iad_admin=; Path=/admin; Secure; HttpOnly; SameSite=Strict; Max-Age=0','Cache-Control':'no-store'}});}
 if(Number(req.headers.get('Content-Length'))>65536)return new Response('Too large',{status:413,headers:cors});let p;try{const raw=await req.text();if(raw.length>65536)throw Error();p=JSON.parse(raw);}catch{return Response.json({ok:false,code:'INVALID_REQUEST',message:'格式錯誤'},{status:400,headers:cors});}
 if(url.pathname==='/member'){
  if(origin!==url.origin||!allowed.includes(url.origin)||!memberActions.includes(p?.action))return new Response('Forbidden',{status:403});
  const session=readMemberCookie(req.headers.get('Cookie'));
  const result=await internal({...p,session}),data=await result.json();
  const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
  if(result.ok&&data.sessionToken){
   headers['Set-Cookie']='iad_member='+data.sessionToken+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=28800';
   delete data.sessionToken;
  }else if(result.ok&&p.action==='memberLogout'){
   headers['Set-Cookie']='iad_member=; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=0';
  }
  return Response.json(data,{status:result.status,headers});
 }
 if(url.pathname==='/admin/login'){
  if(origin!==url.origin)return new Response('Forbidden',{status:403});const success=await passwordMatches(p.password,env.ADMIN_TOKEN),limited=await internal({action:'adminLoginAttempt',success});if(!limited.ok)return limited;if(!success)return Response.json({ok:false,message:'登入資料不正確'},{status:401});return Response.json({ok:true},{headers:{'Set-Cookie':sessionCookie(await issueSession(env.ADMIN_TOKEN)),'Cache-Control':'no-store'}});
 }
 if(admin){const bearer=env.ADMIN_TOKEN&&req.headers.get('Authorization')===`Bearer ${env.ADMIN_TOKEN}`,cookie=origin===url.origin&&await sessionValid(req.headers.get('Cookie'),env.ADMIN_TOKEN);if(!bearer&&!cookie)return new Response('Unauthorized',{status:401});if(![...reviewAdminActions,'getStock','adminSupplyList','adminSaveSupply','adminList','adminUpdate','adminStatus','adminEmails','adminRetryEmail','adminCustomers','adminAttribution','adminExport'].includes(p.action))return new Response('Invalid action',{status:400});}
 else{if(url.pathname!=='/orders'||!allowed.includes(origin))return new Response('Forbidden',{status:403,headers:cors});if(!['createOrder','quoteOrder','getOrder','lookupOrder','reportPayment','getStock','stopMarketing'].includes(p.action))return new Response('Invalid action',{status:400,headers:cors});if(p.action==='createOrder'&&env.PREVIEW_MODE!=='true'&&!(env.MAIL_RELAY_URL&&env.MAIL_RELAY_SECRET)&&!(env.RESEND_API_KEY&&env.EMAIL_FROM))return Response.json({ok:false,code:'NOT_CONFIGURED',message:'尚未開放線上收單'},{status:503,headers:cors});}
 const result=await internal({...p,session:origin===url.origin?readMemberCookie(req.headers.get('Cookie')):undefined});return new Response(result.body,{status:result.status,headers:{...cors,'Content-Type':'application/json','X-Content-Type-Options':'nosniff'}});
}};
