/* BAG → CHECKOUT → ORDER. Existing viewer, grid and option overlay stay in app.js. */
(() => {
  const shop = window.IADShopBridge, core = OrderCore, api = window.IADOrderAPI, config = window.IAD_CHECKOUT_CONFIG;
  const $ = s => document.querySelector(s), esc = shop.esc, money = shop.money;
  const products = Object.values(shop.catalog).flat();
  const labels = {BANK_TRANSFER:'銀行匯款',CASH_DEPOSIT:'無卡存款',LINE_PAY:'LINE Pay 線上付款',STORE:'店到店',HOME:'宅配',SEVEN_ELEVEN:'7-ELEVEN',FAMILYMART:'FamilyMart'};
  let deliveryMethod = read('iad-delivery','STORE');
  if (!['STORE','HOME'].includes(deliveryMethod)) deliveryMethod='STORE';
  let step=0, busy=false, receipt=read('iad-last-order',null), pending=read('iad-pending-order',null)||readSession('iad-pending-order',null), reportId='', reportSignature='';
  let draft={contact:{name:'',phone:'',email:''},delivery:{method:deliveryMethod,receiverName:'',receiverPhone:'',storeType:'SEVEN_ELEVEN',storeName:'',storeCode:'',postalCode:'',address:''},paymentMethod:'BANK_TRANSFER',buyerNote:''};
  function read(key,fallback){try{return JSON.parse(localStorage.getItem(key))??fallback;}catch{return fallback;}}
  function readSession(key,fallback){try{return JSON.parse(sessionStorage.getItem(key))??fallback;}catch{return fallback;}}
  function store(key,value){try{localStorage.setItem(key,JSON.stringify(value));}catch{}}
  const rawItems = () => shop.getBag().map(p=>({productId:p.id,season:p.season,color:p.color||'',size:p.size||'',quantity:p.qty}));
  function quote(){return core.quote(rawItems(),products,deliveryMethod);}
  function synchronizeBag(){
    const updated=shop.getBag().map(item=>{const p=products.find(p=>p.id===item.id&&p.season===item.season);return p?{...item,name:p.name,price:Number(p.salePrice||p.price),image:p.coverImage||p.images[0]}:item;});
    shop.setBag(updated);
  }
  function shippingMarkup(){return `<fieldset class="delivery-choices"><legend>DELIVERY / 配送方式</legend>${['STORE','HOME'].map(method=>`<label><input type="radio" name="deliveryMethod" value="${method}" ${deliveryMethod===method?'checked':''}><span>${labels[method]}<small>${method==='STORE'?'滿 NT$599 免運；未滿 NT$70':'滿 NT$1,499 免運；未滿 NT$150'}</small></span></label>`).join('')}</fieldset>`;}
  function totals(q){return `<dl class="checkout-totals"><div><dt>SUBTOTAL / 商品小計</dt><dd>${money(q.subtotal)}</dd></div><div><dt>SHIPPING / 運費</dt><dd>${q.shippingFee?money(q.shippingFee):'免運'}</dd></div><div class="grand-total"><dt>TOTAL</dt><dd>${money(q.total)}</dd></div></dl>`;}
  function showBag(){
    synchronizeBag();const bag=shop.getBag();let q,error='';try{if(bag.length)q=quote();}catch(e){error=e.message;}
    shop.openModal(`<div class="bag-content commerce-bag"><h2 id="modal-title">BAG</h2>${bag.length?bag.map((p,i)=>`<article class="bag-row">${p.image?`<img src="${esc(p.image)}" alt="${esc(p.name)}">`:""}<div><strong>${esc(p.name)}</strong><p>${esc(p.color||'—')} / ${esc(p.size||'—')}</p><span>單價 ${money(p.price)}</span><div class="quantity"><button data-cqty="${i}" data-delta="-1" aria-label="減少 ${esc(p.name)} 數量">−</button><span>${p.qty}</span><button data-cqty="${i}" data-delta="1" aria-label="增加 ${esc(p.name)} 數量" ${p.qty>=core.availableUnits(products.find(v=>v.id===p.id&&v.season===p.season),p.color,p.size)?'disabled':''}>+</button><button data-cremove="${i}" class="remove">刪除</button></div><p class="line-subtotal">小計 ${money(p.price*p.qty)}</p></div></article>`).join(''):'<p class="bag-note">購物袋還是空的。</p>'}${bag.length?shippingMarkup():''}<div id="bag-amounts" aria-live="polite">${q?totals(q):''}</div>${error?`<p class="checkout-error">${esc(error)}；請移除後重新選擇。</p>`:''}<button class="overlay-action" data-start-checkout ${!q?'disabled':''}>前往結帳 →</button>${pending?'<button class="text-action" data-resume>繼續處理上次送單</button>':''}${receipt?'<button class="text-action" data-recent>最近訂單 / 付款回報</button>':''}</div>`,'bag');
  }
  function input(label,name,value,type='text',attributes='') {return `<label class="field"><span>${label}</span><input name="${name}" type="${type}" value="${esc(value||'')}" ${attributes}></label>`;}
  function saveStep(){
    const form=$('#checkout-form');if(!form)return;const data=Object.fromEntries(new FormData(form));
    if(step===0)draft.contact={name:data.name||'',phone:data.phone||'',email:data.email||''};
    if(step===1)Object.assign(draft.delivery,{method:deliveryMethod},Object.fromEntries(['receiverName','receiverPhone','storeType','storeName','storeCode','postalCode','address'].filter(k=>k in data).map(k=>[k,data[k]])));
    if(step===2)draft.paymentMethod=data.paymentMethod||draft.paymentMethod;
    if(step===3)draft.buyerNote=data.buyerNote||'';
  }
  function validateStep(){if(step===0)draft.contact=core.contact(draft.contact);if(step===1)core.delivery(draft.delivery);if(step===2&&!core.paymentMethods.includes(draft.paymentMethod))throw new Error('請選擇付款方式');}
  function paymentMarkup(method,afterOrder=false){
    if(!afterOrder)return '<p class="muted">請先確認訂單，取得訂單編號與應付總額後再付款。</p>';
    if(['BANK_TRANSFER','CASH_DEPOSIT'].includes(method))return `<section class="payment-instructions"><h3>${method==='CASH_DEPOSIT'?'CASH DEPOSIT / 無卡存款':'BANK TRANSFER / 銀行匯款'}</h3><p>${esc(config.bank.name)} · 銀行代碼 ${esc(config.bank.code)}</p><p>戶名：${esc(config.bank.holder)}</p><p class="account-number">${esc(config.bank.account)}</p><button type="button" class="text-action" data-copy-account>COPY ACCOUNT / 複製帳號</button><p>應付總額：${money(receipt.total)}</p><p>先付款後出貨；完成${method==='CASH_DEPOSIT'?'無卡存款後，請提供交易序號；沒有序號時可填 ATM／分行等其他對帳資訊':'匯款後，請回報匯款帳號末五碼'}。</p></section>`;
    if(method==='LINE_PAY'&&config.linePayVerified)return `<section class="payment-instructions"><h3>LINE PAY / 線上付款</h3><p>應付總額：${money(receipt.total)}</p><a class="overlay-action" href="${esc(config.linePayUrl)}" target="_blank" rel="noopener noreferrer">開啟 LINE Pay 付款 →</a><img class="payment-qr" src="${esc(config.qr.LINE_PAY)}" alt="IAD SHOP 原有 LINE Pay 付款 QR Code"><a class="text-action" href="${esc(config.qr.LINE_PAY)}" target="_blank" rel="noopener">開啟完整付款圖</a><a class="text-action" href="${esc(config.qr.LINE_PAY)}" download>儲存付款圖</a><p>此付款入口不會自動帶入金額，請自行輸入 ${money(receipt.total)} 並核對收款對象。付款後返回此頁，送出付款資訊；若頁面關閉，可由私人付款回報連結或 BAG → 最近訂單返回。</p><p class="muted">店家將人工核對，此頁不會自動判定付款成功。</p></section>`;
    return '<p class="payment-notice">此訂單付款入口目前無法使用，請聯絡店家確認；請勿自行使用其他付款資料。</p>';
  }
  function recoveryLink(){const url=new URL(location.pathname,location.origin);url.hash=new URLSearchParams({order:receipt.orderId,token:receipt.accessToken}).toString();return url.href;}
  function saveReceipt(value){receipt=value;try{localStorage.setItem('iad-last-order',JSON.stringify(value));return true;}catch{return false;}}

  function itemSummary(items){return `<div class="order-items">${items.map(p=>`<div><span>${esc(p.productName)}<small>${esc(p.color||'—')} / ${esc(p.size||'—')} × ${p.quantity}</small></span><strong>${money(p.subtotal)}</strong></div>`).join('')}</div>`;}
  function checkout(){
    if(!shop.getBag().length){showBag();return;}
    let q;try{q=quote();}catch(e){showBag();return;}
    let content='';const c=draft.contact,d=draft.delivery;
    if(step===0)content=`<p class="form-intro">訂單聯絡資料</p>${input('姓名','name',c.name,'text','required maxlength="100" autocomplete="name"')}${input('手機','phone',c.phone,'tel','required maxlength="30" autocomplete="tel" inputmode="tel" placeholder="09xxxxxxxx"')}${input('Email','email',c.email,'email','required maxlength="254" autocomplete="email"')}<p class="muted">僅用於處理本次訂單及聯絡，不需要註冊會員。</p>`;
    if(step===1)content=`${shippingMarkup()}<button type="button" class="text-action" data-use-contact>帶入聯絡人姓名與手機</button>${input(d.method==='STORE'?'取件人姓名':'收件人姓名','receiverName',d.receiverName,'text','required maxlength="100" autocomplete="shipping name"')}${input(d.method==='STORE'?'取件人手機':'收件人手機','receiverPhone',d.receiverPhone,'tel','required maxlength="30" autocomplete="shipping tel"')}${deliveryMethod==='STORE'?`<label class="field"><span>超商類型</span><select name="storeType"><option value="SEVEN_ELEVEN" ${d.storeType==='SEVEN_ELEVEN'?'selected':''}>7-ELEVEN</option><option value="FAMILYMART" ${d.storeType==='FAMILYMART'?'selected':''}>FamilyMart</option></select></label>${input('門市名稱','storeName',d.storeName,'text','required maxlength="100"')}${input('門市代碼','storeCode',d.storeCode,'text','required maxlength="12" inputmode="numeric"')}<p class="muted">請手動確認門市名稱與代碼；此版本不會查詢超商地圖。</p>`:`${input('郵遞區號','postalCode',d.postalCode,'text','required maxlength="6" inputmode="numeric" autocomplete="shipping postal-code"')}${input('完整地址','address',d.address,'text','required maxlength="300" autocomplete="shipping street-address"')}`}<div aria-live="polite">${totals(q)}</div>`;
    if(step===2)content=`<fieldset class="payment-choices"><legend>PAYMENT / 付款方式</legend>${core.paymentMethods.map(method=>`<label><input type="radio" name="paymentMethod" value="${method}" ${draft.paymentMethod===method?'checked':''} ${method==='LINE_PAY'&&!config.linePayVerified?'disabled':''}><span>${labels[method]}</span></label>`).join('')}</fieldset><p class="payment-notice">請先完成下一步「確認訂單」，取得訂單編號後再付款。</p><div id="payment-preview">${paymentMarkup(draft.paymentMethod)}</div>`;
    if(step===3)content=`${itemSummary(q.items)}<section class="confirm-info"><h3>CONTACT</h3><p>${esc(c.name)} · ${esc(c.phone)}<br>${esc(c.email)}</p><h3>DELIVERY / ${labels[deliveryMethod]}</h3><p>${esc(d.receiverName)} · ${esc(d.receiverPhone)}<br>${deliveryMethod==='STORE'?`${labels[d.storeType]} ${esc(d.storeName)}<br>門市代碼 ${esc(d.storeCode)}`:`${esc(d.postalCode)} ${esc(d.address)}`}</p><h3>PAYMENT</h3><p>${labels[draft.paymentMethod]}</p></section>${totals(q)}<p class="screenshot-reminder">確認訂單成功後會產生訂單編號，請於訂單成立頁截圖保存。</p><label class="field"><span>訂單備註（選填）</span><textarea name="buyerNote" maxlength="500" rows="3">${esc(draft.buyerNote)}</textarea></label><p class="muted">${api.isPreview()?'本機測試訂單，不會送至正式官網、不會寄信，請勿付款。':'確認後建立訂單，付款需由店家人工核對。'}</p>${!api.configured()?'<p class="checkout-error">目前尚未開放線上送單。表單可先檢查，尚不會建立訂單。</p>':''}`;
    shop.openModal(`<div class="checkout-content"><h2 id="modal-title">CHECKOUT</h2><ol class="checkout-steps" aria-label="結帳進度">${['CONTACT','DELIVERY','PAYMENT','CONFIRM'].map((label,i)=>`<li ${i===step?'aria-current="step"':''}><span>0${i+1}</span>${label}</li>`).join('')}</ol><form id="checkout-form">${content}<p class="checkout-error" id="checkout-error" role="alert"></p><div class="checkout-actions"><button type="button" class="secondary-action" data-checkout-back>${step?'上一步':'返回 BAG'}</button><button class="overlay-action" type="submit" ${step===3&&!api.configured()?'disabled':''}>${step===3?'確認訂單':'下一步 →'}</button></div></form></div>`,'checkout');
  }
  const randomToken=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');
  function persistPending(value){if(value){try{localStorage.setItem('iad-pending-order',JSON.stringify(value));try{sessionStorage.setItem('iad-pending-order',JSON.stringify(value));}catch{}} catch{throw new Error('瀏覽器無法暫存送單識別資料，請允許此網站儲存資料後再試。');}}else{try{localStorage.removeItem('iad-pending-order');sessionStorage.removeItem('iad-pending-order');}catch{}}pending=value;}
  function lockUI(locked){busy=locked;$('#modal').querySelectorAll('button,input,select,textarea').forEach(el=>el.disabled=locked);$('#modal').setAttribute('aria-busy',locked);}
  async function sendPending(){
    if(!pending||busy)return;
    const errorEl=$('#checkout-error');if(errorEl)errorEl.textContent='正在建立訂單，請稍候…';
    lockUI(true);
    try{
      const order=await api.request('createOrder',pending);
      const sent=pending;if(!saveReceipt({...order,accessToken:sent.accessToken})){lockUI(false);showReceipt();$('#order-feedback').textContent='瀏覽器無法保存完成頁；請立即複製私人回報連結。原送單識別仍保留，勿重新下單。';return;}
      // Remove only submitted quantities, preserving any additions made in another flow.
      const remaining=shop.getBag().map(item=>{const product=products.find(p=>p.id===item.id);const sentItem=sent.items.find(p=>(p.productId===item.id&&p.season===item.season||product?.legacyIds?.includes(p.productId))&&p.color===(item.color||'')&&p.size===(item.size||''));return {...item,qty:item.qty-(sentItem?.quantity||0)};}).filter(p=>p.qty>0);
      shop.setBag(remaining);persistPending(null);lockUI(false);showReceipt();
    }catch(e){lockUI(false);if(['PRICE_CHANGED','CATALOG_CHANGED','INVALID_FIELD','INVALID_PHONE','INVALID_EMAIL','INVALID_DELIVERY','INVALID_STORE','INVALID_ADDRESS','INVALID_PAYMENT','INVALID_ITEMS','UNKNOWN_PRODUCT','INVALID_QUANTITY','INVALID_OPTION','DUPLICATE_ITEM','UNAVAILABLE_PRODUCT','OUT_OF_STOCK','INVALID_TOTAL','RATE_LIMIT'].includes(e.code)){persistPending(null);step=3;checkout();$('#checkout-error').textContent=e.message;}else{if(errorEl)errorEl.textContent=e.message;showPending(e.message);}}
  }
  function showPending(message='上次送單尚未收到明確回覆。請先重試查明結果，以免重複下單。'){
    shop.openModal(`<div class="checkout-content"><h2 id="modal-title">訂單處理中</h2><p class="form-intro">${esc(message)}</p><p class="muted">重試會沿用同一筆送單識別碼；伺服器只會保存一筆訂單。請勿先付款。</p><p id="checkout-error" class="checkout-error" role="alert"></p><button class="overlay-action" data-retry-order>重試原訂單</button><button class="text-action" data-pending-edit>返回檢查原資料</button></div>`,'checkout');
  }
  async function submitCheckout(e){
    e.preventDefault();if(busy)return;
    try{saveStep();validateStep();if(step<3){step++;checkout();return;}
      const q=quote();const payload={items:rawItems(),contact:draft.contact,delivery:draft.delivery,paymentMethod:draft.paymentMethod,buyerNote:draft.buyerNote,expectedTotal:q.total,catalogVersion:window.IAD_ORDER_CATALOG_VERSION};
      core.validateOrder(payload,products);
      if(!api.configured())throw new Error('目前尚未開放線上送單');
      pending=pending||read('iad-pending-order',null);if(pending){showPending();return;}
      persistPending({...payload,requestId:crypto.randomUUID(),accessToken:randomToken()});await sendPending();
    }catch(error){$('#checkout-error').textContent=error.message;}
  }
  function showReceipt(){
    if(!receipt){showBag();return;}store('iad-order-view',true);
    const status={PENDING:'等待付款',PAYMENT_REPORTED:'等待人工確認',PAID:'已確認收款',FAILED:'付款失敗',REFUNDED:'已退款'};
    const closed=['CANCELLED','SHIPPED','COMPLETED'].includes(receipt.orderStatus)||['PAID','FAILED','REFUNDED'].includes(receipt.paymentStatus);
    shop.openModal(`<div class="checkout-content order-receipt"><span class="eyebrow">IAD SHOP / ORDER</span><h2 id="modal-title">${receipt.isPreview?'測試訂單成立':'訂單成立'}</h2><p class="screenshot-reminder"><strong>請截圖保存訂單資訊</strong>請保留訂單編號、應付金額與付款方式，方便後續查詢、付款及對帳。</p><p class="order-id">${esc(receipt.orderId)}</p><button class="text-action" data-copy-order>COPY ORDER ID / 複製訂單編號</button><dl class="checkout-totals"><div><dt>TOTAL</dt><dd>${money(receipt.total)}</dd></div><div><dt>PAYMENT</dt><dd>${labels[receipt.paymentMethod]||'原訂單付款方式'}</dd></div><div><dt>STATUS</dt><dd>${receipt.orderStatus==='CANCELLED'?'訂單已取消':status[receipt.paymentStatus]||esc(receipt.paymentStatus)}</dd></div><div><dt>ORDER</dt><dd>${({NEW:"已建立訂單",PREPARING:"備貨中",SHIPPED:"已出貨",COMPLETED:"已完成",CANCELLED:"已取消"})[receipt.orderStatus]||esc(receipt.orderStatus)}</dd></div></dl><button class="text-action" data-refresh-order>更新訂單狀態</button><button class="text-action" data-copy-report-link>複製私人付款回報連結</button><p class="muted">請保存此連結供離開付款 App 後返回；連結含私人驗證碼，請勿轉傳。</p><p class="muted">IAD SHOP 採先付款後出貨，完成付款並確認款項後才會安排出貨。請保存訂單編號；可從此瀏覽器的 BAG → 最近訂單返回付款頁。</p>${receipt.paymentStatus==='PAYMENT_REPORTED'?'<p class="payment-notice">您的付款資訊已送出，我們將於確認款項後安排出貨。<br>目前狀態：等待人工對帳，尚未確認收款。請勿重複付款。</p>':''}${!closed&&receipt.paymentStatus!=='PAYMENT_REPORTED'?paymentMarkup(receipt.paymentMethod,true):''}${!closed&&receipt.paymentStatus!=='PAYMENT_REPORTED'?`<section class="report-section"><h3>PAYMENT REPORT / 付款回報</h3><button class="overlay-action" data-open-report>完成付款後回報付款 →</button><form id="report-form" hidden>${input('訂單編號','orderId',receipt.orderId,'text','readonly')}${input('付款方式','paymentMethod',labels[receipt.paymentMethod],'text','readonly')}${receipt.paymentMethod==='BANK_TRANSFER'?input('匯款帳號末五碼','reference','','text','required pattern="[0-9]{5}" minlength="5" maxlength="5" inputmode="numeric"'):input(receipt.paymentMethod==='CASH_DEPOSIT'?'存款交易序號（如有）':'LINE Pay 交易序號（如有）','reference','','text','maxlength="100"')}${input('實際付款金額','amount',receipt.total,'number','required min="1" step="1"')}${input('付款時間','paidAt','','datetime-local','required')}<label class="field"><span>付款備註${receipt.paymentMethod==='CASH_DEPOSIT'?'（無交易序號時請填 ATM／分行等識別資訊）':'（選填）'}</span><textarea name="note" maxlength="300" rows="2" ></textarea></label><p class="muted">付款回報不代表付款已確認，IAD SHOP 將於實際確認款項後處理訂單。</p><p id="report-error" class="checkout-error" role="alert"></p><button class="overlay-action" type="submit">送出付款資訊</button></form></section>`:''}<p id="order-feedback" role="status" class="muted"></p></div>`,'checkout');
  }
  async function report(e){e.preventDefault();if(busy)return;const errorEl=$('#report-error');try{
    const values=Object.fromEntries(new FormData(e.target));values.amount=Number(values.amount);
    if(values.paidAt)values.paidAt=new Date(values.paidAt).toISOString();
    core.paymentReport(values,receipt.paymentMethod);if(!values.paidAt)throw new Error('請填付款時間');if(!Number.isSafeInteger(values.amount)||values.amount<1||values.amount>1000000)throw new Error('請填有效的實際付款金額');
    const signature=JSON.stringify(values);if(signature!==reportSignature){reportId=crypto.randomUUID();reportSignature=signature;}
    lockUI(true);errorEl.textContent='正在提交付款回報…';
    const order=await api.request('reportPayment',{...values,orderId:receipt.orderId,accessToken:receipt.accessToken,reportRequestId:reportId});
    saveReceipt({...order,accessToken:receipt.accessToken});lockUI(false);showReceipt();
  }catch(error){lockUI(false);errorEl.textContent=error.message;}}
  async function refreshOrder(){if(busy||!receipt)return;if(!$('#order-feedback'))showReceipt();lockUI(true);try{const order=await api.request('getOrder',{orderId:receipt.orderId,accessToken:receipt.accessToken});saveReceipt({...order,accessToken:receipt.accessToken});lockUI(false);showReceipt();}catch(error){lockUI(false);$('#order-feedback').textContent=error.message;}}
  async function copy(value){try{await navigator.clipboard.writeText(value);const feedback=$('#order-feedback')||$('#checkout-error');if(feedback)feedback.textContent='已複製';else shop.notify('已複製');}catch{const feedback=$('#order-feedback')||$('#checkout-error');if(feedback)feedback.textContent='無法自動複製，請長按選取上方內容。';}}
  document.addEventListener('submit',e=>{if(e.target.id==='checkout-form')submitCheckout(e);if(e.target.id==='report-form')report(e);});
  document.addEventListener('change',e=>{
    if(e.target.name==='deliveryMethod'){saveStep();deliveryMethod=e.target.value;draft.delivery.method=deliveryMethod;store('iad-delivery',deliveryMethod);if($('#checkout-form'))checkout();else showBag();}
    if(e.target.name==='paymentMethod'){draft.paymentMethod=e.target.value;$('#payment-preview').innerHTML=paymentMarkup(draft.paymentMethod);}
  });
  document.addEventListener('click',e=>{
    const b=e.target.closest('button');if(!b||b.disabled||busy)return;if(b.classList.contains('close')||['data-back','data-add','data-buy','data-start-checkout'].some(k=>b.hasAttribute(k)))store('iad-order-view',false);
    if(b.hasAttribute('data-cqty')){const next=shop.getBag(),i=+b.dataset.cqty;if(+b.dataset.delta>0&&next[i].qty>=core.availableUnits(products.find(v=>v.id===next[i].id&&v.season===next[i].season),next[i].color,next[i].size)){shop.notify('此規格庫存不足');return;}next[i].qty+=+b.dataset.delta;shop.setBag(next.filter(p=>p.qty>0));showBag();}
    if(b.hasAttribute('data-cremove')){const next=shop.getBag();next.splice(+b.dataset.cremove,1);shop.setBag(next);showBag();}
    if(b.hasAttribute('data-start-checkout')){if(pending){showPending();return;}step=0;checkout();}
    if(b.hasAttribute('data-checkout-back')){saveStep();if(step){step--;checkout();}else showBag();}
    if(b.hasAttribute('data-use-contact')){saveStep();draft.delivery.receiverName=draft.contact.name;draft.delivery.receiverPhone=draft.contact.phone;checkout();}
    if(b.hasAttribute('data-copy-account'))copy(config.bank.account);
    if(b.hasAttribute('data-copy-order'))copy(receipt.orderId);if(b.hasAttribute('data-copy-report-link'))copy(recoveryLink());
    if(b.hasAttribute('data-recent'))showReceipt();
    if(b.hasAttribute('data-refresh-order'))refreshOrder();
    if(b.hasAttribute('data-open-report')){b.hidden=true;$('#report-form').hidden=false;$('#report-form input[name=amount]').focus();}
    if(b.hasAttribute('data-resume'))showPending();
    if(b.hasAttribute('data-retry-order'))sendPending();
    if(b.hasAttribute('data-pending-edit')){draft={contact:pending.contact,delivery:pending.delivery,paymentMethod:pending.paymentMethod,buyerNote:pending.buyerNote};deliveryMethod=draft.delivery.method;step=3;checkout();}
  });
  $('#modal').addEventListener('cancel',e=>{if(busy)e.preventDefault();else store('iad-order-view',false);});
  async function openReportLink(){const params=new URLSearchParams(location.hash.slice(1));const orderId=params.get('order'),token=params.get('token');if(!orderId||!token)return;history.replaceState({},'',location.pathname+location.search);try{const order=await api.request('getOrder',{orderId,accessToken:token});saveReceipt({...order,accessToken:token});showReceipt();}catch(e){shop.notify(e.message);}}
  window.addEventListener('hashchange',openReportLink);
  if(new URLSearchParams(location.hash.slice(1)).has('order'))openReportLink();
  else if(pending)showPending();
  else if(receipt&&read('iad-order-view',false)&&!!receipt.isPreview===api.isPreview())refreshOrder();
  window.IADCommerce={showBag};
})();
