import './customer-records.mjs';
import {digest} from './admin-auth.mjs';

const minute=60_000, hour=60*minute, day=24*hour;
const encoder=new TextEncoder();
const invalidCode='驗證碼無效或已過期，請再試一次。';
export const memberActions=['memberStatus','memberSend','memberVerify','memberLogout','memberClaim','memberOpenOrder','memberReview','publicReviews'];
export const reviewAdminActions=['adminReviews','adminReviewModerate','adminReviewDisplay'];
const emailOf=value=>typeof value==='string'&&value.length<=254&&/^[\w.!#$%&'*+/=?^`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(value.trim())?value.trim().toLowerCase():'';
const tokenValid=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const randomToken=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),n=>n.toString(16).padStart(2,'0')).join('');
const configured=env=>env.MEMBER_MAIL_ENABLED==='true'&&env.MEMBER_CODE_SECRET?.length>=32&&!!env.MAIL_RELAY_URL&&!!env.MAIL_RELAY_SECRET;
export const readMemberCookie=cookie=>cookie?.match(/(?:^|;\s*)iad_member=([a-f0-9]{64})(?:;|$)/)?.[1];
export async function verifiedShippingIdentity(s,token){
 if(!configured(s.env)||!tokenValid(token))return null;
 const session=s.rows('SELECT email FROM member_sessions WHERE hash=? AND expires>?',await digest(token),s.now())[0];
 if(!session)return null;
 const identityHash=await digest(session.email);
 const member=s.rows('SELECT customer_id FROM verified_identities WHERE identity_hash=?',identityHash)[0];
 return {identityHash,orderIds:new Set(member?s.rows('SELECT order_id FROM member_orders WHERE customer_id=?',member.customer_id).map(r=>r.order_id):[])};
}
function reject(code,message){throw Object.assign(new Error(message),{code});}
function codeNumber(){
 const sample=new Uint32Array(1);
 do{crypto.getRandomValues(sample);}while(sample[0]>=4_200_000_000);
 return String(sample[0]%100_000_000).padStart(8,'0');
}
async function codeHash(secret,id,code){
 const key=await crypto.subtle.importKey('raw',encoder.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 return Array.from(new Uint8Array(await crypto.subtle.sign('HMAC',key,encoder.encode(id+':'+code))),n=>n.toString(16).padStart(2,'0')).join('');
}
const equal=(a,b)=>{let diff=a.length^b.length;for(let i=0;i<a.length;i++)diff|=a.charCodeAt(i)^b.charCodeAt(i);return diff===0;};
export function initMembers(s){
 s.sql.exec('CREATE TABLE IF NOT EXISTS member_challenges (id TEXT PRIMARY KEY,email TEXT NOT NULL, code_hash TEXT NOT NULL,expires INTEGER NOT NULL,attempts INTEGER NOT NULL,issued INTEGER NOT NULL)');
 s.sql.exec('CREATE TABLE IF NOT EXISTS member_sessions (hash TEXT PRIMARY KEY,email TEXT NOT NULL,expires INTEGER NOT NULL)');
 s.sql.exec('CREATE TABLE IF NOT EXISTS member_limits (scope TEXT PRIMARY KEY,reset INTEGER NOT NULL,count INTEGER NOT NULL)');
 s.sql.exec('CREATE TABLE IF NOT EXISTS member_orders (order_id TEXT PRIMARY KEY,customer_id TEXT NOT NULL)');
 s.sql.exec('CREATE INDEX IF NOT EXISTS member_owned_orders ON member_orders(customer_id)');
 s.sql.exec('CREATE TABLE IF NOT EXISTS member_reviews (id TEXT PRIMARY KEY,order_id TEXT UNIQUE NOT NULL,rating INTEGER NOT NULL,body TEXT NOT NULL,status TEXT NOT NULL,reason TEXT NOT NULL,created INTEGER NOT NULL)');
 s.sql.exec('CREATE TABLE IF NOT EXISTS product_reviews (id TEXT PRIMARY KEY,order_id TEXT NOT NULL,product_id TEXT NOT NULL,rating INTEGER NOT NULL,body TEXT NOT NULL,status TEXT NOT NULL,reason TEXT NOT NULL,created INTEGER NOT NULL,UNIQUE(order_id,product_id))');
 s.sql.exec('CREATE TABLE IF NOT EXISTS review_display (scope TEXT PRIMARY KEY, enabled INTEGER NOT NULL)');
}
export function cleanMembers(s){
 for(const table of ['member_challenges','member_sessions'])s.sql.exec('DELETE FROM '+table+' WHERE expires<=?',s.now());
 s.sql.exec('DELETE FROM member_limits WHERE reset<=?',s.now());
}
function limited(s,scope,max,period){
 const row=s.rows('SELECT reset,count FROM member_limits WHERE scope=?',scope)[0],now=s.now();
 if(row&&row.reset>now&&row.count>=max)reject('RATE_LIMIT','請稍後再試。');
 const existing=row&&row.reset>now;
 s.sql.exec('INSERT OR REPLACE INTO member_limits VALUES (?,?,?)',scope,existing?row.reset:now+period,existing?row.count+1:1);
}
async function sendCode(s,p,ip){
 if(!configured(s.env))reject('MEMBER_DISABLED','Email 驗證尚未開放。您仍可使用訂單查詢。');
 const email=emailOf(p.email);
 if(!email)reject('INVALID_EMAIL','請輸入有效的 Email。');
 const id=crypto.randomUUID(),code=codeNumber(),now=s.now();
 const [hash,emailKey]=await Promise.all([codeHash(s.env.MEMBER_CODE_SECRET,id,code),digest(email)]);
 s.ctx.storage.transactionSync(()=>{
  cleanMembers(s);
  limited(s,'send-ip:'+ip,5,hour);
  limited(s,'send-email:'+emailKey,3,hour);
  limited(s,'send-gap:'+emailKey,1,minute);
  limited(s,'send-global',20,day);
  s.sql.exec('DELETE FROM member_challenges WHERE email=?',email);
  s.sql.exec('INSERT INTO member_challenges VALUES (?,?,?,?,?,?)',id,email,hash,now+10*minute,0,now);
 });
 const relay=await fetch(s.env.MAIL_RELAY_URL,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify({
  secret:s.env.MAIL_RELAY_SECRET,kind:'member-code',key:'otp-'+id,to:email,code
 }),signal:AbortSignal.timeout(12000)}).then(r=>r.ok?r.json():null).catch(()=>null);
 if(!relay?.ok){
  s.sql.exec('DELETE FROM member_challenges WHERE id=?',id);
  reject('MAIL_UNAVAILABLE','目前無法寄出驗證碼，請稍後再試。');
 }
 return {challengeId:id};
}
async function verifyCode(s,p,ip){
 if(!configured(s.env)||typeof p.challengeId!=='string'||p.challengeId.length!==36||!/^\d{8}$/.test(p.code))reject('INVALID_CODE',invalidCode);
 limited(s,'verify-ip:'+ip,30,hour);
 const token=randomToken();
 const [hash,sessionHash]=await Promise.all([codeHash(s.env.MEMBER_CODE_SECRET,p.challengeId,p.code),digest(token)]);
 const accepted=s.ctx.storage.transactionSync(()=>{
  const row=s.rows('SELECT * FROM member_challenges WHERE id=?',p.challengeId)[0];
  if(!row||row.expires<=s.now()||row.attempts>=5)return false;
  if(!equal(hash,row.code_hash)){
   s.sql.exec('UPDATE member_challenges SET attempts=attempts+1 WHERE id=?',p.challengeId);
   return false;
  }
  s.sql.exec('DELETE FROM member_challenges WHERE id=?',p.challengeId);
  s.sql.exec('INSERT INTO member_sessions VALUES (?,?,?)',sessionHash,row.email,s.now()+8*hour);
  return true;
 });
 if(!accepted)reject('INVALID_CODE',invalidCode);
 return {sessionToken:token};
}
async function identity(s,email){
 const key=await digest(email);
 return s.ctx.storage.transactionSync(()=>{
  const row=s.rows('SELECT customer_id FROM verified_identities WHERE identity_hash=?',key)[0];
  if(row)return row.customer_id;
  const id='CUS-'+crypto.randomUUID();
  s.sql.exec('INSERT INTO customers VALUES (?,?)',id,JSON.stringify({customerId:id,email,identityVerified:true,createdAt:new Date(s.now()).toISOString(),consentHistory:[]}));
  s.sql.exec('INSERT INTO verified_identities VALUES (?,?,?)',key,id,s.now());
  return id;
 });
}
function linkedOrders(s,customer){
 return s.rows('SELECT orders.data FROM orders JOIN member_orders ON orders.id=member_orders.order_id WHERE member_orders.customer_id=? ORDER BY orders.id DESC',customer).map(row=>JSON.parse(row.data));
}
function history(s,orders){
 const core=globalThis.OrderCore;
 const completed=orders.filter(o=>core.status(o)==='COMPLETED');
 const valid=orders.filter(o=>core.status(o)!=='CANCELLED'&&core.netSpend(o)>0);
 const spend=valid.reduce((total,o)=>total+core.netSpend(o),0);
 const profile=orders.find(o=>!o.anonymizedAt)?.contact;
 return {spend,completedCount:completed.length,paidCount:valid.length,profile:{name:profile?.name||'',phone:profile?.phone||''},orders:orders.map(o=>{
  const reviewed=new Set(s.rows('SELECT product_id FROM product_reviews WHERE order_id=?',o.orderId).map(r=>r.product_id));
  const reviewProducts=completed.includes(o)&&o.paymentStatus==='PAID'?[...new Map(o.items.map(i=>[i.productId,i.productName])).entries()].filter(([id])=>!reviewed.has(id)):[];
  return {...s.public(o),reviewProducts,canReview:reviewProducts.length>0};
 })};
}
async function claim(s,p,email,customer,ip){
 limited(s,'claim:'+ip,18,hour);
 if(!tokenValid(p.accessToken)||typeof p.orderId!=='string'||p.orderId.length>80)reject('CLAIM_FAILED','請使用與此 Email 相符的原始私人訂單連結。');
 const hash=await digest(p.accessToken);
 s.ctx.storage.transactionSync(()=>{
  const row=s.rows('SELECT data,token_hash FROM orders WHERE id=?',p.orderId)[0];
  const order=row&&JSON.parse(row.data);
  // Phone-lookup grants deliberately cannot establish lasting customer ownership.
  if(!order||!equal(row.token_hash,hash)||emailOf(order.contact?.email)!==email)reject('CLAIM_FAILED','請使用與此 Email 相符的原始私人訂單連結。');
  const linked=s.rows('SELECT customer_id FROM member_orders WHERE order_id=?',p.orderId)[0];
  if(linked&&linked.customer_id!==customer)reject('CLAIM_FAILED','無法連結此訂單。');
  s.sql.exec('INSERT OR IGNORE INTO member_orders VALUES (?,?)',p.orderId,customer);
 });
 return history(s,linkedOrders(s,customer));
}
function review(s,p,customer){
 const body=typeof p.body==='string'?p.body.trim():'';
 if(!Number.isInteger(p.rating)||p.rating<1||p.rating>5||body.length<3||body.length>500||/@|https?:|[0-9０-９](?:[\s().+\-]*[0-9０-９]){7}/i.test(body))reject('INVALID_REVIEW','請填寫 3–500 字及 1–5 星，留言請勿包含聯絡資料或連結。');
 const order=linkedOrders(s,customer).find(o=>o.orderId===p.orderId);
 if(!order||globalThis.OrderCore.status(order)!=='COMPLETED'||order.paymentStatus!=='PAID')reject('REVIEW_NOT_ALLOWED','此訂單尚未符合評價資格。');
 const productId=p.productId;
 if(!order.items.some(i=>i.productId===productId))reject('REVIEW_NOT_ALLOWED','只能評價這筆訂單購買的商品。');
 if(s.rows('SELECT id FROM product_reviews WHERE order_id=? AND product_id=?',p.orderId,productId).length)reject('REVIEW_EXISTS','此商品已提交評價。');
 s.sql.exec('INSERT INTO product_reviews VALUES (?,?,?,?,?,?,?,?)',crypto.randomUUID(),p.orderId,productId,p.rating,body,'PENDING','',s.now());
 return {submitted:true};
}
export async function memberAction(s,action,p,ip){
 const displayed=scope=>s.rows('SELECT enabled FROM review_display WHERE scope=?',scope)[0]?.enabled===1;
 if(action==='publicReviews'){
  if(!displayed('*'))return {reviews:[]};
  const filters=p.productId?[' AND r.product_id=?',[p.productId]]:['',[]];
  const reviews=s.rows("SELECT r.product_id AS productId,r.rating,r.body,r.created FROM product_reviews r JOIN review_display d ON d.scope=r.product_id AND d.enabled=1 JOIN orders o ON o.id=r.order_id WHERE r.status='PUBLISHED' AND json_extract(o.data,'$.orderStatus')='COMPLETED' AND json_extract(o.data,'$.paymentStatus')='PAID'"+filters[0]+" ORDER BY r.created DESC LIMIT 60",...filters[1]);
  return {reviews};
 }
 if(action==='adminReviews')return {
  reviews:s.rows("SELECT id,order_id,product_id,rating,body,status,reason,created FROM product_reviews UNION ALL SELECT id,order_id,NULL,rating,body,status,reason,created FROM member_reviews ORDER BY created DESC LIMIT 100 OFFSET ?",Number.isSafeInteger(p.offset)&&p.offset>=0?p.offset:0),
  global:displayed('*'),products:s.products.map(v=>({id:v.id,name:v.name,enabled:displayed(v.id)}))
 };
 if(action==='adminReviewDisplay'){
  if(typeof p.enabled!=='boolean'||p.scope!=='*'&&!s.products.some(v=>v.id===p.scope))reject('INVALID_REVIEW','無效展示設定。');
  s.sql.exec('INSERT OR REPLACE INTO review_display VALUES (?,?)',p.scope,p.enabled?1:0);return {updated:true};
 }
 if(action==='adminReviewModerate'){
  if(!['PUBLISHED','HIDDEN'].includes(p.status)||typeof p.id!=='string'||p.id.length!==36)reject('INVALID_REVIEW','請選擇刊登或隱藏。');
  const reasons=['個人資料','垃圾或廣告','辱罵或不當內容'];
  if(p.status==='HIDDEN'&&!reasons.includes(p.reason))reject('INVALID_REVIEW','請選擇隱藏原因。');
  s.sql.exec('UPDATE member_reviews SET status=?,reason=? WHERE id=?',p.status,p.status==='HIDDEN'?p.reason:'',p.id);
  s.sql.exec('UPDATE product_reviews SET status=?,reason=? WHERE id=?',p.status,p.status==='HIDDEN'?p.reason:'',p.id);
  return {updated:true};
 }
 if(action==='memberSend')return sendCode(s,p,ip);
 if(action==='memberVerify')return verifyCode(s,p,ip);
 const hash=tokenValid(p.session)?await digest(p.session):null;
 const session=hash&&s.rows('SELECT email FROM member_sessions WHERE hash=? AND expires>?',hash,s.now())[0];
 if(action==='memberLogout'){if(hash)s.sql.exec('DELETE FROM member_sessions WHERE hash=?',hash);return {signedOut:true};}
 if(action==='memberStatus'&&!session)return {enabled:configured(s.env),signedIn:false};
 if(!session||!configured(s.env))reject('MEMBER_AUTH','請先完成 Email 驗證。');
 const customer=await identity(s,session.email);
 if(action==='memberClaim')return claim(s,p,session.email,customer,ip);
 if(action==='memberOpenOrder'){
  const linked=typeof p.orderId==='string'&&p.orderId.length<=80&&s.rows('SELECT order_id FROM member_orders WHERE order_id=? AND customer_id=?',p.orderId,customer)[0];
  if(!linked)reject('ORDER_NOT_FOUND','找不到此會員的訂單。');
  limited(s,'open-order:'+customer,30,hour);
  return {orderId:p.orderId,accessToken:await s.grantOrderAccess(p.orderId)};
 }
 if(action==='memberReview')return s.ctx.storage.transactionSync(()=>review(s,p,customer));
 return {enabled:true,signedIn:true,email:session.email,...history(s,linkedOrders(s,customer))};
}
