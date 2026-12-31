const $ = s => document.querySelector(s);
const catalog = window.CATALOG;
const webMedia = window.IAD_PRODUCT_MEDIA || {};
const detailImage = src => webMedia[src]?.[0] || src;
const thumbnail = p => {
 const cover = p.coverImage || p.images[0];
 return webMedia[cover]?.[1] || cover;
};
const unifiedBag=catalog.all.find(p=>p.id==='lucky-bag-2027');
const orderProducts=catalog.all.flatMap(p=>p.tiers||[p]);
const retiredIds=new Set(['iad-011','summer-3']);
const oldBagIds=new Set(['iad-lucky-bag-599','iad-lucky-bag-888','stussy-lucky-bag-8888']);
const collections=globalThis.IAD_COLLECTIONS,basePath=window.IAD_BASE_PATH||"/";
for(const d of collections.definitions)if(d.slug!=="all")catalog[d.slug]=catalog.all.filter(p=>collections.includes(d.slug,p));
const esc = v => String(v ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money = n => `NT$${Number(n).toLocaleString('en-US')}`;
const priceNumber = n => Number(n).toLocaleString('en-US');
const productPrices = p => {if(p.tiers)return money(p.price)+' 起';const actual=p.salePrice||p.price;if(!actual)return "DETAILS PENDING";return `${p.salePrice&&p.price&&p.salePrice<p.price?`<del>${priceNumber(p.price)}</del> `:""}${priceNumber(actual)}${p.discountPercent?`<span class="price-discount">${p.discountPercent}% OFF</span>`:""}`;};
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const choices = new Map(), photos = new Map();
let photoTransition;
const viewerTransitionTime=300;
const wheelQuietTime=280;
let photoSettlesAt=0;
let wheelGesture={lastEvent:-Infinity,axis:null,distance:0,consumed:false};
const viewerBusy=()=>switching||performance.now()<photoSettlesAt;
const count=n=>String(n).padStart(2,'0');
let collection='all', index=0, view='home', switching=false, run=0, toastTimer, purchaseIntent=null, gateMode='pending';
let bag=[];try{const saved=JSON.parse(localStorage.getItem('iad-bag')||'[]');if(Array.isArray(saved))bag=saved.filter(p=>p&&typeof p.name==='string'&&Number.isFinite(Number(p.price))&&Number.isInteger(p.qty)&&p.qty>0);}catch{}
bag=bag.filter(item=>!retiredIds.has(item.id)&&!oldBagIds.has(item.id)&&orderProducts.some(p=>p.id===item.id||p.legacyIds.includes(item.id))).map(item=>{const p=orderProducts.find(p=>p.id===item.id||p.legacyIds.includes(item.id));return p?{...item,id:p.id,season:'all',key:['all',p.id,item.color,item.size].join('|'),name:p.name,price:p.salePrice||p.price,image:p.coverImage}:{...item,image:null};});
const listedProduct=()=>catalog[collection][index];
const key=()=>collection+'/'+listedProduct().id;
const current=()=>listedProduct()?.tiers?.find(tier=>tier.id===choices.get(key())?.tier)||listedProduct()?.tiers?.[0]||listedProduct();
const selection=()=>{if(!choices.has(key()))choices.set(key(),{color:current().colors.length===1?current().colors[0]:'',size:current().sizes.length===1?current().sizes[0]:''});return choices.get(key());};
const photoIndex=()=>photos.get(key())||0;
const productImage=p=>detailImage(p.cutoutImage||p.images[0]);
const galleryImages=p=>p.cutoutImage?[p.cutoutImage,...p.images.filter(src=>src!==p.cutoutImage)]:p.images;
const displayedImage=()=>detailImage(galleryImages(current())[photoIndex()]);
const route=()=>listedProduct()===unifiedBag?basePath+'collections/year-end-sale/products/lucky-bag-2027':`${basePath}collections/${collection}/products/${encodeURIComponent(current()?.id||"")}`;
function notify(message){$('#toast').textContent=message;$('#toast').classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').classList.remove('show'),2300);}
function updateBag(){const n=bag.reduce((a,p)=>a+p.qty,0);document.querySelectorAll('.bag-count').forEach(e=>e.textContent=`(${n})`);try{localStorage.setItem('iad-bag',JSON.stringify(bag));}catch{}}

// Both videos stay concealed until the pair is playable. Fallback remains a pair of posters.
const videos=[...document.querySelectorAll('.hero-panel video')];
videos.forEach(v=>{v.muted=true;v.pause();});
function waitPlayable(video){return new Promise(resolve=>{
 let timer;const finish=ok=>{clearTimeout(timer);video.removeEventListener('canplay',ready);video.removeEventListener('error',failed);resolve(ok);};
 const ready=()=>finish(true),failed=()=>finish(false);
 if(video.readyState>=3){resolve(true);return;}if(video.error){resolve(false);return;}
 video.addEventListener('canplay',ready,{once:true});video.addEventListener('error',failed,{once:true});timer=setTimeout(()=>finish(false),9000);video.load();
});}
async function playPair(){videos.forEach(v=>{v.pause();try{v.currentTime=0;}catch{}});const results=await Promise.race([Promise.all(videos.map(v=>v.play().then(()=>true,()=>false))),new Promise(resolve=>setTimeout(()=>resolve([false,false]),1500))]);return results.every(Boolean);}
let gatePreparing=false;
async function prepareGate(){
 gatePreparing=true;
 const ready=await Promise.all(videos.map(waitPlayable));
 const playable=ready.every(Boolean)&&view==='home' ? await playPair() : ready.every(Boolean);
 gateMode=playable?'video':'poster';
 gatePreparing=false;
 if(!playable)videos.forEach(v=>v.pause());
 $('#opening').classList.toggle('poster-mode',!playable);

 // Reveal the gate as one composited layer, never each collection separately.
 await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
 if(view==='home')$('#loading').hidden=true;
 $('#opening').classList.remove('gate-pending');$('#opening').removeAttribute('aria-hidden');$('#opening').inert=false;
}
async function showGate(loadVideos=true){
 $('#shop').hidden=true;$('#opening').hidden=false;document.body.dataset.view='home';delete document.body.dataset.collection;
 placeUtility();
 if(!loadVideos){
  $('#loading').hidden=true;
  $('#opening').classList.add('poster-mode');
  $('#opening').classList.remove('gate-pending');
  $('#opening').removeAttribute('aria-hidden');
  $('#opening').inert=false;
  videos.forEach(v=>v.pause());
  return;
 }
 $('#loading').hidden=gateMode!=='pending';
 if(gateMode==='pending'&&!gatePreparing){
  videos.forEach(v=>{v.src=v.dataset.src;});
  prepareGate();return;
 }
 $('#opening').classList.toggle('poster-mode',gateMode!=='video');
 if(gateMode==='video'&&!await playPair()){gateMode='poster';videos.forEach(v=>v.pause());$('#opening').classList.add('poster-mode');}
}
function productArrow(direction){
 const previous=direction<0;
 return `<button class="product-arrow ${previous?'previous-product':'next-product'}" data-step="${direction}" aria-label="${previous?'上一件商品':'下一件商品'}"><svg viewBox="0 0 48 48" aria-hidden="true"><path d="M26 7 45 24 26 41 19 34 28 26H3l5-9h20l-9-8z"/></svg></button>`;
}

function photoControl(total){
 const position=photoIndex()+1;
 return `<div class="photo-control" role="group" aria-label="商品照片控制">
  <button type="button" data-photo="-1" aria-label="上一張商品照片"><svg viewBox="0 0 16 10" aria-hidden="true"><path d="m2 8 6-6 6 6"/></svg></button>
  <input class="photo-slider" type="range" min="1" max="${total}" value="${position}" aria-label="選擇商品照片" aria-orientation="vertical" aria-valuetext="第 ${position} 張，共 ${total} 張">
  <button type="button" data-photo="1" aria-label="下一張商品照片"><svg viewBox="0 0 16 10" aria-hidden="true"><path d="m2 2 6 6 6-6"/></svg></button>
 </div>`;
}

function renderViewer(){
 const p=current();view='browse';$('#product').className='viewer-host';$('#shop').setAttribute('aria-label','商品瀏覽');
 $('#product').innerHTML=`<article class="product-browser" aria-label="${esc(p.name)}，左右切換商品，上下切換照片">
  <div class="product-visual ${p.cutoutImage&&photoIndex()===0?'has-cutout':''}" aria-label="商品主視覺"><img src="${esc(displayedImage())}" alt="${esc(p.name)} 商品照片 ${photoIndex()+1}" draggable="false" fetchpriority="high">
   <div class="product-arrows">${index>0?productArrow(-1):''}${index<catalog[collection].length-1?productArrow(1):''}</div>
   ${galleryImages(p).length>1?photoControl(galleryImages(p).length):''}
   <button class="info-trigger" data-info aria-label="INFO"><span aria-hidden="true">ⓘ</span> INFO</button>
  </div>
  ${galleryImages(p).length>1?`<span class="image-index" aria-label="圖片位置" aria-live="polite">${count(photoIndex()+1)} / ${count(galleryImages(p).length)}</span>`:""}
  <div class="viewer-footer"><span class="viewer-price"><span data-viewer-price>${productPrices(listedProduct()===unifiedBag&&!selection().tier?unifiedBag:p)}</span>${p.testOnly?` <small>TEST</small>`:''}</span><div class="purchase"><button data-add ${p.purchasable||listedProduct()===unifiedBag?"":"disabled"}><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M5 7h14l1 14H4L5 7Z M8 7V5a4 4 0 0 1 8 0v2"/></svg>加入</button><button class="primary" data-buy ${p.purchasable||listedProduct()===unifiedBag?"":"disabled"}>立即購買 <span>→</span></button></div></div>
 </article>`;
 bindGestures($('.product-visual'));
 bindWheel($('.product-visual'));
 bindPhotoSlider($('.photo-slider'),galleryImages(p).length);
 fitProductImage();
 placeUtility();
 const next=catalog[collection][index+1];if(next)warmImage(productImage(next));
 warmNextPhoto();
}
function warmImage(src){const image=new Image();image.fetchPriority='low';image.src=src;}
function warmNextPhoto(){const images=galleryImages(current());if(images.length>1)warmImage(detailImage(images[(photoIndex()+1)%images.length]));}
function fitProductImage(){const image=$('.product-visual img');const fit=()=>{if(!image.naturalWidth)return;const ratio=image.naturalWidth/image.naturalHeight,box=image.clientWidth/image.clientHeight;const cover=Math.abs(ratio/box-1)<.005;image.style.objectFit=cover?'cover':'contain';const visual=image.parentElement,width=cover?image.clientWidth:Math.min(image.clientWidth,image.clientHeight*ratio),height=cover?image.clientHeight:Math.min(image.clientHeight,image.clientWidth/ratio);visual.style.setProperty('--info-top',`${image.offsetTop+(image.clientHeight-height)/2+16}px`);visual.style.setProperty('--info-right',`${visual.clientWidth-image.offsetLeft-image.clientWidth+(image.clientWidth-width)/2+16}px`);};image.onload=fit;fit();}
function renderGrid(){
  view='grid';
  const host=$('#product'),sale=collection==='year-end-sale';
  host.className=sale?'grid-host sale-host':'grid-host';
  $('#shop').setAttribute('aria-label',collections.definitions.find(d=>d.slug===collection).label+' 商品牆');
  const hasBag=catalog[collection].some(p=>p.kind==='lucky-bag');
  const cards=catalog[collection].map((p,i)=>`<button class="grid-item" data-jump="${i}"><div class="grid-cover"><img src="${esc(thumbnail(p))}" alt="" loading="lazy"></div><span class="grid-name">${esc(p.name)}</span><small>${productPrices(p)}${p.testOnly?` · TEST`:''}</small>${productStatus(p)?`<span class="grid-status">${productStatus(p)}</span>`:""}${!p.purchasable&&p.stockMode!=='bag-quota'?'<span class="grid-status">'+(p.missingRequired?.length?'資料確認中':'已售完')+'</span>':''}</button>`).join('');
  const template=collections.luckyBagTemplate;
  host.innerHTML=(sale?`<section class="sale-hero"><p>IAD SHOP</p><h1>YEAR-END<br>SALE</h1><p>年末福袋</p></section>`:'')
   +(cards?'<div class="collection-grid">'+cards+'</div>':emptyCollection())
   +(sale&&!hasBag?`<aside class="sale-preview"><h2>年末福袋預告</h2><p>NT$${template.price} · 尚未開放購買</p><p>內容、件數與可售尺寸確認後公布。</p></aside>`:'');
 }
function placeUtility(){const nav=$('.site-utility');if(!nav)return;if(view==='browse'&&$('.purchase')){nav.style.top=($('.purchase').getBoundingClientRect().top-$('#screen').getBoundingClientRect().top)+'px';nav.style.bottom='auto';nav.style.transform='translate(-50%,-50%)';}else{nav.style.removeProperty('top');nav.style.removeProperty('bottom');nav.style.removeProperty('transform');}}
const typeNavigation=$('#type-navigation'),typeToggle=$('#collection-name');
function toggleTypeNavigation(open,focus=false){
 typeNavigation.hidden=!open;
 typeToggle.setAttribute('aria-expanded',String(open));
 if(focus)typeToggle.focus({preventScroll:true});
}
function render(){
 if(!catalog[collection].length)view='grid';
 document.body.dataset.view=view;document.body.dataset.collection='all';
 const type=collections.typeNavigation.find(d=>d.slug===collection);
 typeToggle.firstElementChild.textContent=type?.label||(collection==='year-end-sale'?'SALE':'ALL');
 typeNavigation.innerHTML=collections.typeNavigation.map(d=>`<a href="${basePath}collections/${d.slug}/grid/" data-menu-route ${type===d?'aria-current="true"':''}><span>${d.label}</span><small>${d.subtitle}</small></a>`).join('');
 $('[data-back]').setAttribute('aria-label','返回 IAD SHOP 首頁');
 if(view==='grid'){renderGrid();$('#product').scrollTop=history.state?.gridScroll||0;}
 else renderViewer();
 updateBag();placeUtility();
}
function emptyCollection(){return '<div class="empty-collection"><h2>目前沒有可選商品</h2><button data-collection="all" class="text-action">瀏覽全部商品 →</button></div>';}
function applyRoute(){toggleTypeNavigation(false);run++;switching=false;photoSettlesAt=0;photoTransition?.cancel();wheelGesture.lastEvent=-Infinity;purchaseIntent=null;if($('#modal').open)$('#modal').close();$('#toast').classList.remove('show');const parts=location.hash.slice(1).split('/'),path=location.pathname.slice(basePath.length).split('/').filter(Boolean);let id='',grid=false,legacy=false;
 if(['all','summer','winter',...collections.definitions.map(d=>d.slug)].includes(parts[0])){collection=['summer','winter'].includes(parts[0])?'all':parts[0];try{id=decodeURIComponent(parts[1]||'');}catch{}grid=parts[2]==='grid';legacy=true;}
 else if(path[0]==='collections'&&collections.definitions.some(d=>d.slug===path[1])){collection=path[1];try{id=decodeURIComponent(path[3]||'');}catch{}grid=path[4]==='grid'||path[2]==='grid'||!id;}
 else if(path[0]==='menu'){view='home';showGate(false);queueMicrotask(showMenu);return;}
 else if(['my-iad','order-tracking','shopping-info','reviews'].includes(path[0])){view='home';showGate(false);(window.IADCommerce?document.dispatchEvent(new CustomEvent('iad:service',{detail:path[0]})):window.addEventListener('iad:commerce-ready',()=>document.dispatchEvent(new CustomEvent('iad:service',{detail:path[0]})),{once:true}));return;}
 else{view='home';showGate(path.length===0&&!parts[0]);return;}
 if(unifiedBag&&unifiedBag.legacyIds.includes(id)){
  const tier=unifiedBag.tiers.find(t=>t.id===id||t.legacyIds.includes(id));
  const from=collection;
  id=unifiedBag.id;grid=false;legacy=false;
  history.replaceState({...history.state,bagCollection:from},'',basePath+'collections/year-end-sale/products/'+id+location.search);
  if(tier)choices.set(from+'/'+id,{tier:tier.id,color:'',size:'',qty:1});
 }
 if(id===unifiedBag?.id&&history.state?.bagCollection&&catalog[history.state.bagCollection]?.includes(unifiedBag))collection=history.state.bagCollection;
 if(!unifiedBag&&oldBagIds.has(id)){
  const replacement=catalog.all.find(p=>p.legacyIds.includes(id));
  if(replacement){collection='year-end-sale';id=replacement.id;grid=false;legacy=false;history.replaceState(history.state,'',basePath+'collections/year-end-sale/products/'+id+location.search);}
 }
 if(retiredIds.has(id)){grid=true;history.replaceState({},'',basePath+'collections/'+collection+'/grid/'+location.search);legacy=false;}
 index=Math.max(0,catalog[collection].findIndex(p=>p.id===id||p.legacyIds.includes(id)));view=grid||!catalog[collection].length?'grid':'browse';
 if(legacy)history.replaceState({},'',location.pathname.slice(0,basePath.length)+location.search+'#'+collection+'/'+(current()?.id||'')+(grid?'/grid':''));
 $('#opening').hidden=true;$('#loading').hidden=true;$('#shop').hidden=false;videos.forEach(v=>v.pause());render();
}
function go(target,replace=false,state={}){
 if(view==='grid'&&!replace)history.replaceState({...history.state,gridScroll:$('#product').scrollTop},'');
 if($('#modal').open)$('#modal').close();
 history[replace?'replaceState':'pushState'](state,'',target||basePath);applyRoute();
 (view==='home'?$('[data-explore]'):$('[data-back]')).focus({preventScroll:true});
}
function showMenu(){
 const {campaign,categories,services}=collections.menu;
 const bilingual=(label,subtitle)=>`<span>${esc(label)}</span>${subtitle?`<small lang="zh-Hant">${esc(subtitle)}</small>`:''}`;
 const destination=new URL(campaign.href,new URL(basePath,location.origin));
 const background=/^#[a-f0-9]{6}$/i.test(campaign.background)?campaign.background:'#c3c8ac';
 const campaignImage=campaign.image?`<img src="${esc(campaign.image)}" alt="">`:'';
 const campaignLink=`<a class="menu-campaign" href="${esc(destination.href)}" ${destination.origin===location.origin?'data-menu-route':''} style="--campaign-background:${background}">${campaignImage}<span class="menu-campaign-copy">${bilingual(campaign.label,campaign.subtitle)}</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h13m-5-5 5 5-5 5"/></svg></a>`;
 const categoryLinks=categories.map(slug=>{
  const category=collections.definitions.find(item=>item.slug===slug);
  return `<a href="${basePath}collections/${slug}/grid/" data-menu-route>${bilingual(category.label,slug==='all'?'所有商品':'')}</a>`;
 }).join('');
 const serviceLinks=services.filter(item=>!item.hidden).map(item=>`<a href="${basePath}${item.slug}/" data-menu-route>${bilingual(item.label,item.subtitle)}</a>`).join('');
 openModal(`<nav class="menu-panel" aria-labelledby="modal-title"><h2 id="modal-title">MENU</h2>${campaignLink}<div class="menu-group">${categoryLinks}</div><div class="menu-group menu-services">${serviceLinks}</div><a class="menu-home" href="${basePath}" data-menu-route>返回首頁</a></nav>`,'menu');
}

document.addEventListener('click',event=>{
 const link=event.target.closest('[data-menu-route]');
 if(!link||event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
 event.preventDefault();
 const url=new URL(link.href);
 go(url.pathname+url.search+url.hash);
});
async function step(delta){if(view!=='browse'||viewerBusy()||$('#modal').open)return;const target=index+delta;if(target<0||target>=catalog[collection].length)return;switching=true;const activeRun=++run;
 const exitDuration=105;
 const el=$('.product-browser');if(!reduced.matches)await el.animate([{opacity:1,transform:'translateX(0)'},{opacity:0,transform:`translateX(${-delta*16}px)`}],{duration:exitDuration,fill:'forwards',easing:'ease-in'}).finished.catch(()=>{});
 if(activeRun!==run)return;index=target;history.replaceState(listedProduct()===unifiedBag?{bagCollection:collection}:{},'',route());render();
 if(!reduced.matches)await $('.product-browser').animate([{opacity:0,transform:`translateX(${delta*16}px)`},{opacity:1,transform:'translateX(0)'}],{duration:viewerTransitionTime-exitDuration,easing:'cubic-bezier(.2,.7,.3,1)'}).finished.catch(()=>{});
 else photoSettlesAt=performance.now()+viewerTransitionTime;
 if(activeRun===run)switching=false;
}
function changePhoto(delta){
 if(view!=='browse'||viewerBusy()||$('#modal').open)return;
 const total=galleryImages(current()).length;
 showPhoto((photoIndex()+delta+total)%total);
}

function showPhoto(next){
 if(view!=='browse'||viewerBusy()||$('#modal').open||next===photoIndex())return false;
 const p=current(),total=galleryImages(p).length;
 if(next<0||next>=total)return false;
 photoSettlesAt=performance.now()+viewerTransitionTime;
 const direction=Math.sign(next-photoIndex());
 photos.set(key(),next);
 const slider=$('.photo-slider');
 slider.value=String(next+1);
 slider.setAttribute('aria-valuetext',`第 ${next+1} 張，共 ${total} 張`);
 $('.image-index').textContent=`${count(next+1)} / ${count(total)}`;
 const image=$('.product-visual img');
 image.src=displayedImage();
 image.alt=`${p.name} 商品照片 ${next+1}`;
 warmNextPhoto();
 $('.product-visual').classList.toggle('has-cutout',!!p.cutoutImage&&next===0);
 fitProductImage();
 photoTransition?.cancel();
 if(!reduced.matches)photoTransition=image.animate([
  {opacity:.48,transform:`translateY(${direction*15}px)`},
  {opacity:1,transform:'translateY(0)'}
 ],{duration:viewerTransitionTime,easing:'cubic-bezier(.2,.7,.3,1)'});
 return true;
}
function bindPhotoSlider(slider,total){
 if(!slider)return;
 let pointerId=null,consumed=false;
 const adjust=requested=>{
  const position=photoIndex()+1;
  const next=position+Math.sign(requested-position);
  if(next>=1&&next<=total&&(!consumed||pointerId===null)&&showPhoto(next-1))consumed=true;
  slider.value=String(photoIndex()+1);
 };
 slider.addEventListener('pointerdown',event=>{
  if(!event.isPrimary||event.button!==0)return;
  pointerId=event.pointerId;
  consumed=viewerBusy();
 });
 const release=event=>{if(event.pointerId===pointerId)pointerId=null;};
 slider.addEventListener('pointerup',release);
 slider.addEventListener('pointercancel',release);
 slider.addEventListener('lostpointercapture',release);
 slider.addEventListener('input',()=>adjust(Number(slider.value)));
 slider.addEventListener('keydown',event=>{
  const delta={ArrowUp:-1,ArrowLeft:-1,PageUp:-1,Home:-1,ArrowDown:1,ArrowRight:1,PageDown:1,End:1}[event.key];
  if(delta===undefined)return;
  event.preventDefault();
  event.stopPropagation();
  if(!event.repeat)adjust(photoIndex()+1+delta);
 });
}
function bindGestures(el){let start=null,axis=null,suppressUntil=0;const reset=()=>{start=null;axis=null;el.classList.remove('dragging');el.style.removeProperty('--drag-x');el.style.removeProperty('--drag-y');};
 el.addEventListener('pointerdown',e=>{if(viewerBusy()||!e.isPrimary||e.button!==0||e.target.closest('button,input'))return;start={x:e.clientX,y:e.clientY};axis=null;el.setPointerCapture(e.pointerId);});
 el.addEventListener('pointermove',e=>{if(!start)return;const dx=e.clientX-start.x,dy=e.clientY-start.y;if(!axis){if(Math.max(Math.abs(dx),Math.abs(dy))<12)return;if(Math.abs(dx)>Math.abs(dy)*1.35)axis='x';else if(Math.abs(dy)>Math.abs(dx)*1.35)axis='y';else return;}el.classList.add('dragging');el.style.setProperty('--drag-'+axis,`${Math.max(-35,Math.min(35,(axis==='x'?dx:dy)*.16))}px`);});
 el.addEventListener('pointerup',e=>{if(!start)return;const dx=e.clientX-start.x,dy=e.clientY-start.y,locked=axis;reset();if(locked)suppressUntil=Date.now()+400;if(locked==='x'&&Math.abs(dx)>45)step(dx<0?1:-1);if(locked==='y'&&Math.abs(dy)>45)changePhoto(dy<0?1:-1);});
 el.addEventListener('pointercancel',reset);el.addEventListener('lostpointercapture',reset);el.addEventListener('click',e=>{if(Date.now()<suppressUntil){e.preventDefault();e.stopImmediatePropagation();}},true);
}
function bindWheel(el){
 el.addEventListener('wheel',event=>{
  if(event.ctrlKey||(!event.deltaX&&!event.deltaY))return;
  event.preventDefault();
  const now=performance.now();
  if(now-wheelGesture.lastEvent>=wheelQuietTime){
   wheelGesture={lastEvent:now,axis:null,distance:0,consumed:viewerBusy()};
  }
  wheelGesture.lastEvent=now;
  if(wheelGesture.consumed)return;
  const x=Math.abs(event.deltaX),y=Math.abs(event.deltaY);
  if(!wheelGesture.axis){
   if(x>y*1.35)wheelGesture.axis='x';
   else if(y>x*1.35)wheelGesture.axis='y';
   else return;
  }
  const delta=wheelGesture.axis==='x'?event.deltaX:event.deltaY;
  const pixels=delta*(event.deltaMode===1?16:event.deltaMode===2?el.clientHeight:1);
  if(Math.sign(pixels)!==Math.sign(wheelGesture.distance))wheelGesture.distance=0;
  wheelGesture.distance+=pixels;
  if(Math.abs(wheelGesture.distance)<48)return;
  // Trackpad momentum remains part of the same gesture, even across a product render.
  wheelGesture.consumed=true;
  const direction=Math.sign(wheelGesture.distance);
  if(wheelGesture.axis==='x')step(direction);
  else changePhoto(direction);
 },{passive:false});
}

function placeModal(){
 const r=$('#screen').getBoundingClientRect(),position={left:r.left+'px',top:r.top+'px',width:r.width+'px',height:Math.min(r.height,$('#modal').dataset.mode==='search'&&window.visualViewport?Math.max(140,window.visualViewport.height-r.top+window.visualViewport.offsetTop):r.height)+'px'};
 for(const dialog of [$('#modal'),$('#size-guide')])Object.assign(dialog.style,position);
}
let modalRevision=0;
function openModal(content,mode='info'){modalRevision++;const modal=$('#modal');modal.dataset.mode=mode;$('#modal-content').innerHTML=content;placeModal();if(!modal.open)modal.showModal();$('#modal-content').scrollTop=0;}
function productStatus(p){
 if(p.stockMode==='bag-quota')return (p.purchasable||p.tiers?.some(t=>t.purchasable))?'限量福袋':p.shippingWindow?'SOLD OUT':'開賣時間待確認';
 if(p.stockMode==='manual'||!p.inventory.length)return '';
 const states=new Set(Object.keys(OrderCore.fulfillmentTypes).filter(type=>p.inventory.some(v=>OrderCore.fulfillment(p,v.color,v.size,type))));
 return Object.keys(OrderCore.fulfillmentTypes).filter(v=>states.has(v)).map(v=>OrderCore.fulfillmentTypes[v].label.split('｜')[0]).join(' / ')||'SOLD OUT';
}
function syncSelection(p,s,priority='color'){
 if(p.stockMode==='manual')return;
 if(p.stockMode==='bag-quota'&&!p.purchasable){s.qty=1;return;}
 const modes=OrderCore.supplyOptions(p);
 if(!modes.length)delete s.fulfillmentType;
 else if(!modes.includes(s.fulfillmentType))s.fulfillmentType=modes.find(mode=>p.inventory.some(v=>OrderCore.availableUnits(p,v.color,v.size,mode)))||modes[0];
 const variants=p.inventory.filter(v=>OrderCore.availableUnits(p,v.color,v.size,s.fulfillmentType)>0);
 const other=priority==='color'?'size':'color';
 if(s[priority]&&!variants.some(v=>v[priority]===s[priority]))s[priority]='';
 if(s[other]&&!variants.some(v=>(!s[priority]||v[priority]===s[priority])&&v[other]===s[other]))s[other]='';
 for(const [field,values] of [['color',p.colors],['size',p.sizes]]){
  if(values.length===1&&variants.some(v=>v[field]===values[0]))s[field]=values[0];
 }
 s.qty=Math.min(s.qty||1,Math.max(1,OrderCore.availableUnits(p,s.color,s.size,s.fulfillmentType)));
}
function supplyMarkup(p,s){
 const modes=OrderCore.supplyOptions(p);
 if(!modes.length)return '';
 return `<section class="info-options" data-supply-options><div class="option-buttons" role="group" aria-label="供貨方式">${modes.map(type=>`<button type="button" class="choice" data-supply="${type}" aria-pressed="${s.fulfillmentType===type}">${OrderCore.fulfillmentTypes[type].label.split('｜')[1]}</button>`).join('')}</div></section>`;
}
function optionAvailable(p,s,field,value){
 if(p.stockMode==='bag-quota'&&!p.purchasable)return true;
 return p.inventory.some(v=>v[field]===value&&(field!=='size'||!s.color||v.color===s.color)&&OrderCore.availableUnits(p,v.color,v.size,s.fulfillmentType)>0);
}
function optionsMarkup(guide=false){const p=current(),s=selection();return [['COLOR',p.colors,'color'],['SIZE',p.sizes,'size']].filter(([,items,field])=>items.length||guide&&field==='size').map(([label,items,field])=>`<section class="info-options"><div class="option-heading"><h3>${label}</h3>${guide&&field==='size'?'<button type="button" class="guide-link" data-size-guide>ⓘ SIZE GUIDE</button>':''}</div><div class="option-buttons">${items.map(value=>`<button class="choice ${s[field]===value?'selected':''}" data-${field}="${esc(value)}" ${optionAvailable(p,s,field,value)?"":"disabled title=\"庫存待確認或無可售庫存\""} aria-pressed="${s[field]===value}">${esc(value)}</button>`).join('')}</div>${p.stockMode==='bag-quota'&&field==='size'?'<p class="bag-size-note" data-bag-size-note hidden>尺寸僅供配貨參考，恕無法保證完全符合。</p>':''}</section>`).join('');}
function info(){if(view!=='browse'||switching)return;purchaseIntent=null;const p=current();syncSelection(p,selection());const facts=[['DESCRIPTION',p.description],['MATERIAL',p.material],['PIECES',p.pieceCount?`每袋 ${p.pieceCount} 件`:''],['FIT',p.fit],['DELIVERY',p.delivery||p.shipping],['NOTES',p.notes]].filter(([,v])=>v);
 const fixed=IAD_SHOP_INFO;
 if(p.stockMode==='bag-quota'){
  facts.push(['LUCKY BAG｜福袋購買須知',p.luckyBagNotice],['SHIPPING｜配送資訊',p.luckyBagShipping]);
 }else{
 facts.push([fixed.shippingHeading,fixed.shippingDetails||fixed.shippingNotice+"\n\n"+Object.values(OrderCore.fulfillmentTypes).map(v=>v.label.split("｜")[1]+"商品｜"+v.eta).join("\n")+"\n\n出貨時間皆自付款完成後起算，不含例假日及國定假日。"]);
 facts.push(p.kind==='lucky-bag'?['福袋購物須知',fixed.luckyBagNotice]:[fixed.productHeading,fixed.productNotice]);
 }
 openModal(`<div class="info-editorial"><h2 id="modal-title">${esc(listedProduct().name)}</h2><div class="info-price">${productPrices(p)}</div>${p.stockMode==='bag-quota'?`<p>商品總價值超過 ${money(p.guaranteedValue)}</p>${p.minimumStussy?`<p>必含至少 ${p.minimumStussy} 樣 STÜSSY 商品</p>`:''}<p>${esc(p.shippingWindow||'出貨時間待確認')}</p>`:''}${purchaseMarkup(p,selection(),guideSections(p).length>0)}<div class="info-actions"><button class="overlay-action" data-info-purchase="add">加入購物袋</button><button class="overlay-action" data-info-purchase="buy">立即購買 →</button></div><p class="selection-note" role="status"></p>${!p.purchasable?'<p class="stock-note">商品資料尚待確認，暫不開放購買。</p>':''}${facts.map(([label,text])=>`<section class="info-section"><h3>${label}</h3><p>${esc(text)}</p></section>`).join('')}</div>`);
 updateOptionControls(p,selection());
 window.IADMemberUI?.productFeedback(p.id,$('#modal-content .info-editorial'));
}
function bagPreferenceMarkup(s){
 const field=(key,label,attrs='')=>`<label class="preference-field">${label}<input data-preference="${key}" value="${esc(s.preferences?.[key])}" ${attrs}></label>`;
 return `<label class="preference-field">STYLE｜風格偏好（必選）<select data-preference="style"><option value="">請選擇</option>${['女性','中性','男性'].map(style=>`<option ${s.preferences?.style===style?'selected':''}>${style}</option>`).join('')}</select></label><div data-body-measurements ${s.size==='F'?'hidden':''}>${field('height','HEIGHT｜身高（cm）','inputmode="decimal" maxlength="12"')}${field('weight','WEIGHT｜體重（kg）','inputmode="decimal" maxlength="12"')}${field('bottomSize','BOTTOM SIZE｜平常褲款尺寸（選填）','maxlength="30" placeholder="M、L、W30"')}</div>${field('remarks','REMARKS｜其他備註（選填）','maxlength="300"')}<p class="selection-note">備註僅供配貨參考，不保證指定商品、顏色及款式。</p>`;
}
function preferenceMarkup(p,s){if(p.stockMode==='bag-quota')return bagPreferenceMarkup(s);const options=Object.entries(p.preferenceOptions||{});if(p.kind!=="lucky-bag"||!options.length)return "";return options.map(([key,values])=>`<label class="preference-field">${key==="colorTone"?"色系偏好":"版型偏好"}<select data-preference="${esc(key)}">${values.map(v=>`<option ${s.preferences?.[key]===v?"selected":""}>${esc(v)}</option>`).join("")}</select></label>`).join("")+'<p class="selection-note">色系與版型為選品偏好，不保證每件商品完全符合。</p>';}
function guideSections(p){
 return [
  {label:'SIZE CHART｜尺寸表',text:p.sizeGuide||p.sizeInfo,images:p.sizeGuideImages||[]},
  {label:'FIT REPORT｜實穿報告',text:p.fitReport||p.tryOn,images:p.fitReportImages||[]}
 ].filter(section=>section.text||section.images.length);
}
function openSizeGuide(){
 const guide=$('#size-guide'),body=$('#size-guide-content');
 body.innerHTML='<h2 id="size-guide-title">SIZE GUIDE</h2>'+guideSections(current()).map(section=>`<section class="info-section"><h3>${section.label}</h3>${section.text?`<p>${esc(section.text)}</p>`:''}${section.images.map((image,index)=>`<div class="guide-image"><button type="button" data-guide-zoom aria-pressed="false" aria-label="放大${section.label}圖片 ${index+1}"><img src="${esc(image)}" alt="${section.label} ${index+1}"></button></div>`).join('')}</section>`).join('');
 placeModal();
 guide.showModal();
 body.scrollTop=0;
}
function quantityMarkup(){
 return '<section class="info-options"><h3>QUANTITY / 數量</h3><div class="option-quantity"><button data-option-qty="-1" aria-label="減少數量">−</button><span id="option-quantity"></span><button data-option-qty="1" aria-label="增加數量">+</button></div></section>';
}
function purchaseMarkup(p,s,guide=false){
 return `${listedProduct()===unifiedBag?`<label class="preference-field">PRICE｜福袋價位<select data-bag-tier>${unifiedBag.tiers.map(tier=>`<option value="${tier.id}" ${tier===p?'selected':''}>${money(tier.price)}</option>`).join('')}</select></label><p class="selection-note" data-tier-stock></p>`:''}<div data-supply-host>${supplyMarkup(p,s)}</div>${p.stockMode==='bag-quota'?preferenceMarkup(p,s)+optionsMarkup(guide):optionsMarkup(guide)+preferenceMarkup(p,s)}${quantityMarkup()}`;
}
function optionOverlay(intent){
 purchaseIntent=intent;
 const p=current(),s=selection();
 syncSelection(p,s);
 openModal(`<div class="info-editorial option-editorial"><h2 id="modal-title">SELECT OPTION</h2><p class="option-product">${esc(listedProduct().name)} · ${money(p.salePrice||p.price)}</p>${listedProduct()===unifiedBag?`<p>商品總價值超過 ${money(p.guaranteedValue)}</p>${p.minimumStussy?`<p>必含至少 ${p.minimumStussy} 樣 STÜSSY 商品</p>`:''}<p>${esc(p.shippingWindow||'出貨時間待確認')}</p>`:''}${purchaseMarkup(p,s)}<button class="overlay-action" data-confirm>${intent==='buy'?'立即購買 →':'加入購物袋 →'}</button><p class="selection-note" role="status"></p></div>`,'options');
 updateOptionControls(p,s);
}
function updateOptionControls(p,s){
 const host=$('#modal-content');
 host.querySelectorAll('[data-color],[data-size],[data-supply]').forEach(b=>{
  const field=b.hasAttribute('data-color')?'color':b.hasAttribute('data-size')?'size':'fulfillmentType';
  const value=field==='fulfillmentType'?b.dataset.supply:b.dataset[field],active=s[field]===value;
  b.classList.toggle('selected',active);
  b.setAttribute('aria-pressed',active);
  if(field!=='fulfillmentType')b.disabled=!optionAvailable(p,s,field,value);
 });
 const sizeNote=host.querySelector('[data-bag-size-note]');if(sizeNote)sizeNote.hidden=!s.size;
 const measurements=host.querySelector('[data-body-measurements]');if(measurements)measurements.hidden=s.size==='F';
 const tierStock=host.querySelector('[data-tier-stock]');
 if(tierStock)tierStock.textContent=!p.purchasable?(p.shippingWindow?'此價位目前無可售額度':'此價位尚未開放購買'):s.size?'此尺寸可購買 '+OrderCore.availableUnits(p,'',s.size)+' 件':'請選擇尺寸查看可購買額度';
 const qty=host.querySelector('#option-quantity');
 if(!qty)return;
 const stock=OrderCore.availableUnits(p,s.color,s.size,s.fulfillmentType);
 qty.textContent=String(s.qty||1);
 host.querySelector('[data-option-qty="-1"]').disabled=(s.qty||1)<=1;
 host.querySelector('[data-option-qty="1"]').disabled=(s.qty||1)>=stock;
 host.querySelectorAll('[data-confirm],[data-info-purchase]').forEach(b=>b.disabled=!stock);
}
function select(field,value){
 const p=current(),s=selection();s[field]=value;
 syncSelection(p,s,field==='size'?'size':'color');
 updateOptionControls(p,s);
}
let submittingPurchase=false;
let purchaseRequest=0;
async function add(intent,confirmed=false){
 if(view!=='browse'||switching||submittingPurchase)return;
 const modal=$('#modal'),p=current(),selectionBefore=selection();
 if(confirmed&&(!modal.open||!(modal.dataset.mode==='info'||modal.dataset.mode==='options'&&purchaseIntent===intent)))return;
 const request=++purchaseRequest,revision=modalRevision,routeRun=run;
 const stillCurrent=()=>request===purchaseRequest&&revision===modalRevision&&routeRun===run&&view==='browse'&&!switching&&current()===p&&modal.open===confirmed;
 const {color,size,qty=1,fulfillmentType}=selectionBefore;
 const oldOffer=OrderCore.fulfillment(p,color,size,fulfillmentType)?.type;
 if(confirmed)submittingPurchase=true;
 try{
  await window.IADCommerce.refreshStock();
  if(!stillCurrent())return;
  if(!confirmed){
   if(!p.purchasable&&listedProduct()!==unifiedBag){notify(p.availability==='sold-out'?'此商品已售完':'商品資料尚待確認，暫不開放購買');return;}
   optionOverlay(intent);return;
  }
  if(color!==selectionBefore.color||size!==selectionBefore.size||qty!==(selectionBefore.qty||1)||fulfillmentType!==selectionBefore.fulfillmentType)return;
  if((p.colors.length&&!color)||(p.sizes.length&&!size))throw Error('請先選擇顏色與尺寸');
  const offer=OrderCore.fulfillment(p,color,size,fulfillmentType);
  if(oldOffer!==offer?.type)throw Error('此規格出貨狀態已更新，請確認顯示的交期後再操作。');
  let preferences=p.kind==='lucky-bag'?Object.fromEntries([...modal.querySelectorAll('[data-preference]')].map(el=>[el.dataset.preference,el.value])):null;
  if(p.stockMode==='bag-quota')preferences=OrderCore.bagPreferences(size,preferences);
  const itemKey=JSON.stringify(['all',p.id,color,size,offer?.type,p.stockMode==='bag-quota'?preferences:null]);
  const sameSku=v=>v.season==='all'&&v.id===p.id&&v.color===color&&v.size===size&&(v.fulfillmentType||oldOffer)===offer?.type;
  const found=bag.find(v=>sameSku(v)&&(p.stockMode!=='bag-quota'||JSON.stringify(v.preferences)===JSON.stringify(preferences)));
  if((p.stockMode==='bag-quota'?bag.filter(sameSku).reduce((sum,v)=>sum+v.qty,0):found?.qty||0)+qty>OrderCore.availableUnits(p,color,size,fulfillmentType))throw Error('此規格可購庫存不足，請調整數量');
  if(found){
   if(offer)found.fulfillmentType=offer.type;
   if(preferences&&Object.keys(preferences).some(k=>preferences[k]!==found.preferences?.[k]))throw Error('同一規格的選品偏好不同，請先調整購物袋中的品項。');
   found.qty+=qty;
  }else{
   bag.push({...(preferences?{preferences}:{}),fulfillmentType:offer?.type,key:itemKey,id:p.id,season:'all',name:p.name,color,size,qty,price:Number(p.salePrice||p.price),image:productImage(p)});
  }
  updateBag();purchaseIntent=null;
  if(intent==='add'&&modal.dataset.mode==='info'){
   modal.querySelector('.selection-note[role="status"]').textContent='已加入購物袋';return;
  }
  modal.close();
  if(intent==='buy')void window.IADCommerce.startCheckout(stillOnProduct);
  else notify('已加入購物袋');
 }catch(e){
  if(!stillCurrent())return;
  if(confirmed){syncSelection(p,selectionBefore);updateOptionControls(p,selectionBefore);}
  const note=modal.querySelector('.selection-note[role="status"]');
  if(note)note.textContent=e.message;else notify(e.message);
 }finally{if(confirmed)submittingPurchase=false;}
 function stillOnProduct(){return request===purchaseRequest&&revision===modalRevision&&routeRun===run&&view==='browse'&&!switching&&current()===p&&!modal.open;}
}
function refreshAvailability(){
 if(view!=='browse')return;
 const p=current(),modal=$('#modal');
 document.querySelectorAll('[data-add],[data-buy]').forEach(b=>b.disabled=!p.purchasable&&listedProduct()!==unifiedBag);
 if(modal.open&&['options','info'].includes(modal.dataset.mode)&&!submittingPurchase){
  const s=selection();
  syncSelection(p,s);
  const group=modal.querySelector('[data-supply-host]');
  const modes=OrderCore.supplyOptions(p).join(',');
  if(group&&[...group.querySelectorAll('[data-supply]')].map(b=>b.dataset.supply).join(',')!==modes)group.innerHTML=supplyMarkup(p,s);
  updateOptionControls(p,s);
 }
}

function showSearch(saved={query:'',scroll:0}){
 const modal=$('#modal');
 openModal('<h2 id="modal-title" class="search-title">SEARCH｜搜尋商品</h2><div class="search-bar"><input id="product-query" type="search" autocomplete="off" aria-labelledby="modal-title" maxlength="160" placeholder="SEARCH｜搜尋商品"><button type="button" data-search-clear>清除</button></div><div class="search-results"></div>','search');
 const input=$('#product-query'),results=modal.querySelector('.search-results');
 const more=document.createElement('button');
 more.type='button';more.className='search-more';more.textContent='查看全部結果';
 results.before(more);
 const eligible=value=>{const text=value.normalize('NFKC');return /\p{Script=Han}/u.test(text)||(text.match(/[a-z0-9]/gi)||[]).length>=2;};
 let full=saved.full===true,timer,composing=false,lastQuery;
 input.value=saved.query;
 let find=IADSearch.create(catalog.all.filter(p=>!retiredIds.has(p.id)),collections);
 function renderResults(scroll=0){
  if(!modal.open||!input.isConnected)return;
  lastQuery=input.value;
  const ready=eligible(lastQuery);
  const matches=ready?find(lastQuery):[];
  const products=full?matches:matches.slice(0,6);
  more.hidden=full||!matches.length;
  results.innerHTML=products.length?`<div class="collection-grid">${products.map(p=>`<a class="grid-item" data-search-result href="${basePath}collections/${p.tiers?'year-end-sale':'all'}/products/${encodeURIComponent(p.id)}"><div class="grid-cover"><img src="${esc(thumbnail(p))}" alt="" loading="lazy"></div><span class="grid-name">${esc(p.name)}</span><small>${productPrices(p)}</small><span class="grid-status">${esc(p.purchasable||p.stockMode==='bag-quota'?productStatus(p):p.missingRequired?.length?'資料確認中':'已售完')}</span></a>`).join('')}</div>`:ready?'<p class="search-empty" role="status">NO RESULTS｜找不到符合的商品</p>':'';
  results.scrollTop=scroll;
 }
 function schedule(){
  clearTimeout(timer);lastQuery=undefined;full=false;more.hidden=true;results.replaceChildren();
  if(composing)return;
  if(eligible(input.value))timer=setTimeout(renderResults,300);
 }
 function showAll(){
  if(composing||!eligible(input.value))return;
  clearTimeout(timer);full=true;renderResults();input.blur();
 }
 input.addEventListener('compositionstart',()=>{composing=true;schedule();});
 input.addEventListener('compositionend',()=>{composing=false;schedule();});
 input.addEventListener('input',schedule);
 input.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.isComposing&&e.keyCode!==229){e.preventDefault();showAll();}});
 more.addEventListener('click',showAll);
 modal.querySelector('[data-search-clear]').addEventListener('click',()=>{input.value='';schedule();input.focus();});
 results.addEventListener('click',e=>{
  const link=e.target.closest('[data-search-result]');
  if(!link||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;
  e.preventDefault();
  history.replaceState({...history.state,productSearch:{query:input.value,scroll:results.scrollTop,full}},'');
  go(link.href);
 });
 renderResults(saved.scroll);input.focus({preventScroll:true});
 window.IADCommerce?.refreshStock()?.then(()=>{
  if(!modal.open||!input.isConnected)return;
  find=IADSearch.create(catalog.all.filter(p=>!retiredIds.has(p.id)),collections);
  if(!composing&&lastQuery===input.value)renderResults(results.scrollTop);
 }).catch(()=>{});
}
function showBag(){window.IADCommerce.showBag();}
document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b||b.disabled)return;
 if(b.hasAttribute('data-explore')){collection=collections.defaultCollection;index=0;go(route());}
 if(b.hasAttribute('data-back'))go(basePath);
 if(b.hasAttribute('data-menu'))showMenu();if(b.hasAttribute('data-collection'))go(basePath+'collections/'+b.dataset.collection+'/grid/');
 if(b.hasAttribute('data-overview'))toggleTypeNavigation(typeNavigation.hidden);
 if(b.hasAttribute('data-jump')){index=Number(b.dataset.jump);go(route(),false,listedProduct()===unifiedBag?{bagCollection:collection}:{});}
 if(b.hasAttribute('data-step'))step(Number(b.dataset.step));
 if(b.hasAttribute('data-search'))showSearch();
 if(b.hasAttribute('data-info'))info();
 if(b.hasAttribute('data-size-guide'))openSizeGuide();
 if(b.hasAttribute('data-guide-zoom'))b.setAttribute('aria-pressed',String(b.getAttribute('aria-pressed')!=='true'));
 if(b.hasAttribute('data-info-purchase'))add(b.dataset.infoPurchase,true);
 if(b.hasAttribute('data-photo'))changePhoto(Number(b.dataset.photo));
 if(b.hasAttribute('data-supply'))select('fulfillmentType',b.dataset.supply);
 if(b.hasAttribute('data-color'))select('color',b.dataset.color);
 if(b.hasAttribute('data-size'))select('size',b.dataset.size);
 if(b.hasAttribute('data-add'))add('add');if(b.hasAttribute('data-buy'))add('buy');
 if(b.hasAttribute('data-confirm')&&purchaseIntent)add(purchaseIntent,true);if(b.hasAttribute('data-option-qty')){const s=selection(),p=current(),stock=OrderCore.availableUnits(p,s.color,s.size,s.fulfillmentType),next=Math.max(1,(s.qty||1)+Number(b.dataset.optionQty));if(next<=Math.max(1,stock)){s.qty=next;updateOptionControls(p,s);}}
 if(b.hasAttribute('data-bag'))showBag();
 if(b.hasAttribute('data-remove')){bag.splice(Number(b.dataset.remove),1);updateBag();showBag();}
 if(b.hasAttribute('data-qty')){const item=bag[Number(b.dataset.qty)];item.qty=Math.max(1,item.qty+Number(b.dataset.delta));updateBag();showBag();}

});
document.addEventListener('pointerdown',e=>{
 if(!typeNavigation.hidden&&!typeNavigation.contains(e.target)&&!typeToggle.contains(e.target))toggleTypeNavigation(false);
},true);
document.addEventListener('focusin',e=>{
 if(!typeNavigation.hidden&&!typeNavigation.contains(e.target)&&!typeToggle.contains(e.target))toggleTypeNavigation(false);
});
document.addEventListener('keydown',e=>{
 if(!typeNavigation.hidden){
  if(e.key==='Escape'){e.preventDefault();toggleTypeNavigation(false,true);}
  return;
 }
 if(view!=='browse'||$('#modal').open||e.altKey||e.ctrlKey||e.metaKey||e.repeat)return;
 if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();step(e.key==='ArrowRight'?1:-1);}
 if(['ArrowUp','ArrowDown'].includes(e.key)){e.preventDefault();changePhoto(e.key==='ArrowDown'?1:-1);}
});
$('#modal').addEventListener('close',()=>{if(!$('#modal').open){if(history.state?.productSearch&&$('#modal').dataset.mode==='search'){const {productSearch,...state}=history.state;history.replaceState(state,'');}purchaseIntent=null;if($('#size-guide').open)$('#size-guide').close();}});
$('#size-guide').addEventListener('close',()=>$('#modal [data-size-guide]')?.focus({preventScroll:true}));
$('#modal').addEventListener('change',e=>{
 if(!e.target.matches('[data-bag-tier]'))return;
 const s=selection();s.tier=e.target.value;
 const p=current(),modal=$('#modal'),intent=purchaseIntent,scroll=$('#modal-content').scrollTop;
 if(intent&&modal.dataset.mode==='options')optionOverlay(intent);else info();
 $('#modal-content').scrollTop=scroll;
 modal.querySelector('[data-bag-tier]')?.focus({preventScroll:true});
 const price=$('[data-viewer-price]');if(price)price.innerHTML=productPrices(p);
 refreshAvailability();
});
$('#modal').addEventListener('input',e=>{if(e.target.matches('[data-preference]')){const s=selection();(s.preferences??={})[e.target.dataset.preference]=e.target.value;}});
window.addEventListener('resize',()=>{if($('#modal').open)placeModal();if(view==='browse')fitProductImage();placeUtility();});
window.visualViewport?.addEventListener('resize',()=>{if($('#modal').open)placeModal();});
window.addEventListener('popstate',()=>{applyRoute();if(history.state?.productSearch)showSearch(history.state.productSearch);});window.addEventListener('hashchange',applyRoute);
applyRoute();updateBag();

window.IADShopBridge = {catalog, orderProducts, thumbnail, esc, money, go, basePath, notify, openModal, refreshAvailability, getBag:()=>bag.map(item=>({...item})), setBag:items=>{bag=items;updateBag();}};
