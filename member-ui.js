/* Same-origin member panel. Authentication stays in an HttpOnly cookie. */
window.IADMemberUI=(()=>{
 let shop, activePanel, challengeId;
 async function call(action,payload={}){
  const res=await fetch('/member',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,...payload})});
  const result=await res.json().catch(()=>null);
  if(!result?.ok)throw Error(result?.message||'顧客中心目前無法使用。');
  return result;
 }
 function panel(title,html){
  shop.openModal(`<section class="checkout-content member-panel"><h2 id="modal-title">${title}</h2>${html}<p role="status" data-member-status></p></section>`,'checkout');
  activePanel=document.querySelector('.member-panel');
 }
 function display(data){
  const {esc,money}=shop;
  if(!data.signedIn){
   if(!data.enabled){
    panel('MY IAD','<p>Email 驗證尚未開放。</p><button data-order class="overlay-action">訂單查詢 →</button>');
    return;
   }
   panel('MY IAD','<form data-member-form="send"><label class="field"><span>Email</span><input name="email" type="email" required maxlength="254" autocomplete="email"></label><button class="overlay-action">寄出驗證碼</button></form>');
   return;
  }
  const orders=data.orders.map(o=>`<details><summary>${esc(o.orderId)} · ${esc(OrderCore.statusLabels[o.status])} · ${money(o.total)}</summary>
   <p>${esc(new Date(o.createdAt).toLocaleDateString('zh-TW'))}${o.trackingNumber?' · 物流單號 '+esc(o.trackingNumber):''}</p>
   <ul>${o.items.map(i=>`<li>${esc(i.productName)} · ${esc(i.color||'')} ${esc(i.size||'')} × ${i.quantity}</li>`).join('')}</ul>
   <button type="button" class="text-action" data-member-order="${esc(o.orderId)}">查看訂單及付款狀態 →</button>
   ${o.canReview?`<form data-member-form="review"><input type="hidden" name="orderId" value="${esc(o.orderId)}"><label class="field"><span>商品</span><select name="productId">${o.reviewProducts.map(([id,name])=>`<option value="${esc(id)}">${esc(name)}</option>`).join('')}</select></label><p>評價預設不公開，店家審核後可選擇公開展示。</p><label class="field"><span>星等</span><select name="rating">${[5,4,3,2,1].map(n=>`<option value="${n}">${n} 星</option>`).join('')}</select></label><label class="field"><span>購買心得（請勿填寫個人資料）</span><textarea name="body" required minlength="3" maxlength="500" rows="3"></textarea></label><button class="overlay-action">送出評價</button></form>`:''}</details>`).join('');
  let recent=false;
  try{recent=!!JSON.parse(localStorage.getItem('iad-last-order'))?.accessToken;}catch{}
  panel('MY IAD',`<p>${esc(data.email)}${data.profile?.name?' · '+esc(data.profile.name):''}${data.profile?.phone?' · '+esc(data.profile.phone):''}</p><p>累積消費 ${money(data.spend)} · 有效購買 ${data.paidCount} 筆</p>${orders||'<p>目前沒有已連結的訂單。</p>'}
   <form data-member-form="claim"><label class="field"><span>原始私人回報連結</span><input type="url" name="link" maxlength="500" placeholder="貼上訂單成立時保存的私人連結"></label><button class="overlay-action">連結訂單</button>${recent?'<button type="button" class="text-action" data-member-recent>連結這台裝置的最近訂單</button>':''}</form>
   <button class="text-action" data-member-logout>登出</button>`);
 }
 async function load(target='my-iad'){
  const current=activePanel;
  if(target==='reviews'){
   const {reviews}=await call('publicReviews');
   if(current!==activePanel||!current?.isConnected)return;
   panel('CUSTOMER FEEDBACK｜精選顧客回饋',reviews.map(r=>`<article class="member-review"><p aria-label="${r.rating} 星">${'★'.repeat(r.rating)} · 已驗證購買</p><p>${shop.esc(r.body)}</p></article>`).join('')||'<p>目前還沒有刊登的購買評價。</p>');
  }else{
   const data=await call('memberStatus');
   if(current===activePanel&&current?.isConnected)display(data);
  }
 }
 function message(text){const el=activePanel?.querySelector('[data-member-status]');if(el)el.textContent=text;}
 document.addEventListener('submit',async event=>{
  const form=event.target,action=form.dataset.memberForm;
  if(!action)return;
  event.preventDefault();
  const data=Object.fromEntries(new FormData(form)),button=form.querySelector('button[type=submit],button');
  if(button.disabled)return;
  button.disabled=true;
  try{
   if(action==='send'){
    const result=await call('memberSend',{email:data.email});
    if(!form.isConnected)return;
    challengeId=result.challengeId;
    panel('MY IAD','<p>請查看 Email，驗證碼 10 分鐘內有效。</p><form data-member-form="verify"><label class="field"><span>8 位驗證碼</span><input name="code" inputmode="numeric" autocomplete="one-time-code" required pattern="[0-9]{8}" maxlength="8"></label><button class="overlay-action">確認並登入</button></form><button class="text-action" data-member-restart>重新輸入 Email</button>');
   }
   if(action==='verify'){await call('memberVerify',{challengeId,code:data.code});if(form.isConnected)await load();}
   if(action==='claim'){
    const link=new URL(data.link,location.origin),params=new URLSearchParams(link.hash.slice(1));
    await call('memberClaim',{orderId:params.get('order'),accessToken:params.get('token')});
    if(form.isConnected){await load();message('已連結訂單。');}
   }
   if(action==='review'){await call('memberReview',{orderId:data.orderId,productId:data.productId,rating:Number(data.rating),body:data.body});if(form.isConnected){await load();message('評價已提交，等待內容審核。');}}
  }catch(error){if(form.isConnected)message(error.message);}
  finally{button.disabled=false;}
 });
 document.addEventListener('click',async event=>{
  const button=event.target.closest('[data-member-logout],[data-member-recent],[data-member-restart],[data-member-order]');
  if(!button)return;
  button.disabled=true;
  try{
   if(button.hasAttribute('data-member-order')){
    const grant=await call('memberOpenOrder',{orderId:button.dataset.memberOrder});
    if(button.isConnected){
     shop.go(shop.basePath);
     location.hash=new URLSearchParams({order:grant.orderId,token:grant.accessToken});
    }
    return;
   }
   if(button.hasAttribute('data-member-logout'))await call('memberLogout');
   if(button.hasAttribute('data-member-recent')){
    const order=JSON.parse(localStorage.getItem('iad-last-order'));
    await call('memberClaim',{orderId:order?.orderId,accessToken:order?.accessToken});
   }
   if(button.isConnected)await load();
  }catch(error){if(button.isConnected)message(error.message);}
  finally{button.disabled=false;}
 });
 return {
  async productFeedback(productId,host){
   try{
    const {reviews}=await call('publicReviews',{productId});
    if(!host?.isConnected||!reviews.length)return;
    const section=document.createElement('section');
    section.className='info-section';
    const title=document.createElement('h3');title.textContent='CUSTOMER FEEDBACK｜精選顧客回饋';section.append(title);
    for(const review of reviews){
     const caption=document.createElement('p');caption.textContent=review.rating+' / 5 星 · 已驗證購買';
     const body=document.createElement('p');body.textContent=review.body;section.append(caption,body);
    }
    host.append(section);
   }catch{/* Reviews must not block product information. */}
  },
  open(target,bridge){
   shop=bridge;
   const title=target==='reviews'?'CUSTOMER FEEDBACK｜精選顧客回饋':'MY IAD';
   panel(title,'<p>載入中…</p>');
   const pending=activePanel;
   load(target).catch(error=>{
    if(pending===activePanel&&pending.isConnected)panel(title,'<p>'+shop.esc(error.message)+'</p><button data-order class="overlay-action">訂單查詢 →</button>');
   });
  },
  async linkNewOrder(orderId,accessToken){
   // The server checks the order capability and verified email before linking.
   await call('memberClaim',{orderId,accessToken});
  }
 };
})();
