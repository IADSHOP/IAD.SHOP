/* Public merchandising only. No customer records. Add categories/assignments here. */
globalThis.IAD_COLLECTIONS = (()=>{
 const productTypes=[
  {slug:'tops',label:'TOPS',subtitle:'上衣',pattern:/上衣|短袖|長袖|襯衫|毛衣|衛衣|帽[ＴT]|背心|大學[ＴT]|polo|shirt|crewneck|sweatshirt|hoodie|knit|\b(?:tee|ls|vest)\b/i},
  {slug:'bottoms',label:'BOTTOMS',subtitle:'下著',pattern:/長褲|短褲|牛仔褲|褲|裙|pants|shorts|jeans|trousers|skirt/i},
  {slug:'outerwear',label:'OUTERWEAR',subtitle:'外套',pattern:/外套|夾克|風衣|羽絨|jacket|windbreaker|parka|overcoat|puffer|outerwear/i},
  {slug:'headwear',label:'HEADWEAR',subtitle:'帽款',pattern:/毛帽|冷帽|棒球帽|漁夫帽|帽款|skullcap|beanie|boonie|headwear|\b(?:hat|cap)\b/i},
  {slug:'footwear',label:'FOOTWEAR',subtitle:'鞋款',pattern:/球鞋|休閒鞋|拖鞋|鞋款|球靴|\b(?:sneakers?|shoes?|boots?|sandals?|dunk)\b/i},
  {slug:'accessories',label:'ACCESSORIES',subtitle:'配件',pattern:/配件|墨鏡|方巾|鞋帶|鞋.*清潔|包袋|皮包|錢包|皮夾|飾品|背包|提袋|wallet|shoelaces?|sunglasses|bandana|jewel|\b(?:bag|scarf|laces?)\b/i}
 ];
 const typeNavigation=[{slug:'all',label:'ALL',subtitle:'所有商品'},...productTypes];
 const definitions=[
  {slug:'stussy',label:'STÜSSY',brand:'STÜSSY'},
  {slug:'iad-originals',label:'IAD ORIGINALS',brands:['IAD','IAD SHOP','IAD ORIGINALS']},
  {slug:'selected-goods',label:'SELECTED GOODS',excludeBrands:['STÜSSY','STUSSY','IAD','IAD SHOP','IAD ORIGINALS']},
  {slug:'year-end-sale',label:'YEAR-END SALE',kind:'lucky-bag'},
  {slug:'all',label:'ALL PRODUCTS',all:true},
  ...productTypes
 ];
 const assignments={}; // Example after owner approval: 'iad-013':['year-end-sale']
 const menu={
  // Optional campaign artwork may use a hosted HTTPS URL or a file in assets/menu/.
  campaign:{label:'YEAR-END SALE',subtitle:'年末福袋',background:'#c3c8ac',image:'',href:'collections/year-end-sale/grid/'},
  categories:['all','stussy','iad-originals','selected-goods'],
  services:[
   {slug:'my-iad',label:'MY IAD',subtitle:'會員中心'},
   {slug:'order-tracking',label:'ORDER TRACKING',subtitle:'訂單查詢'},
   {slug:'shopping-info',label:'SHOPPING INFO',subtitle:'商店資訊'},
   {slug:'reviews',label:'CUSTOMER REVIEWS',subtitle:'顧客評價',hidden:true}
  ]
 };
 const normalize=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase();
 function resolveProductType(p,explicit=''){
  if(p.kind==='lucky-bag')return '';
  const aliases=value=>{
   const direct=productTypes.find(d=>[d.slug,d.label,d.subtitle].some(v=>normalize(v)===normalize(value)));
   return direct?.slug;
  };
  if(explicit)return aliases(explicit.trim().replace(/^(.*?)\s*[—｜|].*$/,'$1').trim())||'';
  const candidates=[p.productType,p.category,[p.name,p.nameZh,p.nameEn].filter(Boolean).join(' '),p.description];
  for(const candidate of candidates.filter(Boolean)){
   const direct=aliases(candidate);if(direct)return direct;
   if(/鞋帶|鞋.*清潔|shoe\s*(?:laces?|cleaner)|sneaker\s*cleaner/i.test(candidate))return 'accessories';
   const matches=productTypes.filter(d=>d.pattern.test(candidate));
   if(matches.length===1)return matches[0].slug;
   if(matches.length===2&&matches.some(d=>d.slug==='tops')&&matches.some(d=>d.slug==='outerwear'))return 'outerwear';
   if(matches.length>1)return '';
  }
  return '';
 }
 function includes(slug,p){
  const d=definitions.find(v=>v.slug===slug);
  if(!d)return false;
  if(d.all||p.id==='lucky-bag-2027')return true;
  if(d.kind)return p.kind===d.kind;
  if(d.pattern)return (p.productType??resolveProductType(p))===slug;
  if(assignments[p.id]?.includes(slug))return true;
  const brand=normalize(p.brand);
  return d.brand?brand===normalize(d.brand):d.brands?d.brands.some(v=>normalize(v)===brand):!d.excludeBrands.some(v=>normalize(v)===brand);
 }
 const luckyBagTemplate={id:'template-lucky-bag-599',name:'IAD YEAR-END LUCKY BAG',kind:'lucky-bag',price:599,currency:'TWD',status:'draft',purchasable:false,sizes:[],images:[],inventory:[],contents:'',pieceCount:null,preferences:{colorTone:['無偏好','深色系','淺色系'],fit:['無偏好','合身','寬鬆']},disclaimer:'色系與版型為選品偏好，不保證每件商品完全符合指定款式。',requiredBeforeSale:['實際商品內容','出貨件數','可售尺寸','各尺寸庫存','正式圖片']};
 return {definitions,typeNavigation,resolveProductType,assignments,includes,luckyBagTemplate,menu,defaultCollection:'stussy'};
})();
if(typeof module!=='undefined')module.exports=globalThis.IAD_COLLECTIONS;
