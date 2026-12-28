import '../shop-settings.js';
const supplyLabel=item=>({IN_STOCK:'現貨',ON_ORDER:'預訂',PRE_ORDER:'預購'}[item.fulfillmentType]||'');
import '../order-core.js';
export const labels={BANK_TRANSFER:'銀行匯款',CASH_DEPOSIT:'無卡存款',LINE_PAY:'LINE Pay 線上付款',STORE:'店到店',HOME:'宅配',SEVEN_ELEVEN:'7-ELEVEN',FAMILYMART:'全家'};
const money=n=>'NT$'+Number(n).toLocaleString('en-US');
export function orderNumber(sequence,now=new Date()){
 const parts=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now).map(p=>[p.type,p.value]));
 return `IAD-${parts.year}-${parts.month}${parts.day}-${String(sequence).padStart(3,'0')}`;
}
export function reportLink(env,order,token){const url=new URL(env.STOREFRONT_URL);url.hash=new URLSearchParams({order:order.orderId,token}).toString();return url.href;}
export function buyerStatusEmail(o,event,env){
 const title={paid:'付款確認',shipped:'商品已出貨',cancelled:'訂單取消'}[event];
 const d=o.delivery;
 const items=o.items.map(i=>[i.productName,i.color,i.size,supplyLabel(i),'× '+i.quantity].filter(Boolean).join('　')).join('\n');
 const delivery=d.method==='STORE'?[labels[d.storeType],d.storeName,d.storeCode].join(' '):[d.postalCode,d.address].join(' ');
 const details=[`訂單編號：${o.orderId}`,`商品明細\n${items}`,`訂單總額：${money(o.total)}`,`付款狀態：${o.paymentStatus==='PAID'?'已收款':o.paymentStatus==='FAILED'?'付款失敗':'未確認收款'}`,`配送：${labels[d.method]} ${delivery}`,o.trackingNumber&&`物流單號：${o.trackingNumber}`,event==='cancelled'&&o.cancellationReason&&`取消原因：${o.cancellationReason}`,event==='cancelled'&&o.refund?.status==='PENDING'&&'退款待店家處理。',`私人訂單連結（請勿轉傳）\n${o.buyerPrivateLink}`].filter(Boolean);
 return {to:o.contact.email,subject:`IAD SHOP｜${title}｜${o.orderId}`,text:details.join('\n\n'),button:{label:'查看訂單',url:o.buyerPrivateLink}};
}
export function newOrderEmails(order,token,env){
 const o=order,link=reportLink(env,o,token),d=o.delivery;
 const items=o.items.map(p=>`${p.productName}\n商品編號 ${p.productNumber||p.productId}\n${p.preferences?'選品偏好 '+Object.entries(p.preferences).map(([k,v])=>k+': '+v).join(' / ')+'\n':''}顏色 ${p.color||'—'} / 尺寸 ${p.size||'—'} / 數量 ${p.quantity}${supplyLabel(p)?' / '+supplyLabel(p):''}\n單價 ${money(p.unitPrice)} / 小計 ${money(p.subtotal)}`).join('\n\n');
 const address=d.method==='STORE'?`${labels[d.storeType]} ${d.storeName} / 門市代碼 ${d.storeCode}`:`${d.postalCode} ${d.address}`;
 const created=new Date(o.createdAt).toLocaleString('zh-TW',{timeZone:'Asia/Taipei',hour12:false});
 const text=`IAD SHOP\n訂單編號：${o.orderId}\n建立時間：${created}（台灣時間）\n付款截止時間：${new Date(o.expiresAt||Date.parse(o.createdAt)+OrderCore.settings.paymentWindowHours*3600000).toLocaleString('zh-TW',{timeZone:'Asia/Taipei',hour12:false})}\n付款方式：${labels[o.paymentMethod]}\n訂單狀態：${OrderCore.statusLabels[OrderCore.status(o)]}\n\n購買人：${o.contact.name}\n手機：${o.contact.phone}\nEmail：${o.contact.email}\n\n配送方式：${labels[d.method]}\n收件人：${d.receiverName}\n收件電話：${d.receiverPhone}\n配送資訊：${address}\n\n${items}\n\n商品總額：${money(o.subtotal)}\n運費：${money(o.shippingFee)}\n折扣：${money(0)}\n訂單總額：${money(o.total)}\n備註：${o.buyerNote||'—'}\n\nIAD SHOP 採先付款後出貨，完成付款並確認款項後才會安排出貨。`;
 const bank=['BANK_TRANSFER','CASH_DEPOSIT'].includes(o.paymentMethod)?`\n\n${labels[o.paymentMethod]}付款資訊\n${env.BANK_NAME} (${env.BANK_CODE})\n戶名：${env.BANK_HOLDER}\n帳號：${env.BANK_ACCOUNT}\n應付金額：${money(o.total)}\n銀行匯款請保留帳號末五碼；無卡存款可提供交易序號，沒有序號時請提供 ATM／分行等可協助對帳的資訊。`:'\n\n請依訂單頁提供的 LINE Pay 付款資訊操作。請自行核對應付金額；付款後回報資訊，店家人工確認收款。';
 return [{to:env.ADMIN_EMAIL,subject:`[IAD SHOP 新訂單] ${o.orderId}｜${money(o.total)}`,text}, {to:o.contact.email,subject:`IAD SHOP｜訂單成立｜${o.orderId}`,text:text+bank+'\n\n回報付款（請勿轉傳此私人連結）：\n'+link,button:{label:'回報付款',url:link}}];
}
export function reportEmail(o,r,env){return {to:env.ADMIN_EMAIL,subject:`[IAD SHOP 付款回報] ${o.orderId}｜${money(r.amount)}`,text:`IAD SHOP 付款回報\n訂單編號：${o.orderId}\n買家姓名：${o.contact.name}\n買家手機：${o.contact.phone}\n買家 Email：${o.contact.email}\n付款方式：${labels[o.paymentMethod]||'原訂單付款方式'}\n原訂單應付金額：${money(o.total)}\n買家回報付款金額：${money(r.amount)}${r.amount!==o.total?'\n注意：回報金額與應付金額不符，請人工核對。':''}\n付款時間：${new Date(r.paidAt).toLocaleString('zh-TW',{timeZone:'Asia/Taipei',hour12:false})}\n付款識別資訊／帳號末五碼：${r.reference||'—'}\n備註：${r.note||'—'}\n回報提交時間：${r.createdAt}\n訂單狀態：${OrderCore.statusLabels['PAYMENT_REPORTED']}（等待人工對帳）\n\n付款回報不代表付款已確認，IAD SHOP 將於實際確認款項後處理訂單。`};}
const esc=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export async function sendEmail(message,key,env,transport=fetch){
 const html=`<div style="font-family:Arial,sans-serif;max-width:620px;margin:auto;color:#30362d"><h2>IAD SHOP</h2><div style="white-space:pre-wrap;line-height:1.8">${esc(message.text)}</div>${message.button?`<p><a style="display:inline-block;padding:12px 20px;background:#30362d;color:white;text-decoration:none" href="${esc(message.button.url)}">${esc(message.button.label)}</a></p>`:''}</div>`;
 if(env.MAIL_RELAY_URL){const relay=await transport(env.MAIL_RELAY_URL,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify({secret:env.MAIL_RELAY_SECRET,key,message:{...message,html}}),signal:AbortSignal.timeout(20000)});const result=await relay.json();if(!relay.ok||!result.ok)throw new Error('Mail relay rejected request');return;}
 const res=await transport('https://api.resend.com/emails',{method:'POST',headers:{Authorization:`Bearer ${env.RESEND_API_KEY}`,'Content-Type':'application/json','Idempotency-Key':key},body:JSON.stringify({from:env.EMAIL_FROM,to:[message.to],reply_to:env.ADMIN_EMAIL,subject:message.subject,text:message.text,html})});
 if(!res.ok)throw new Error('Email provider rejected request');
}
