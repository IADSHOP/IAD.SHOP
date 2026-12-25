/* Public merchandising only. No customer records. Add categories/assignments here. */
globalThis.IAD_COLLECTIONS = (()=>{
 const definitions=[
  {slug:'stussy',label:'STÜSSY',brand:'STÜSSY'},
  {slug:'iad-originals',label:'IAD ORIGINALS',brands:['IAD','IAD SHOP','IAD ORIGINALS']},
  {slug:'selected-goods',label:'SELECTED GOODS',excludeBrands:['STÜSSY','STUSSY','IAD','IAD SHOP','IAD ORIGINALS']},
  {slug:'year-end-sale',label:'YEAR-END SALE',discounted:true},
  {slug:'all',label:'ALL PRODUCTS',all:true}
 ];
 const assignments={}; // Example after owner approval: 'iad-013':['year-end-sale']
 const menu={
  // Optional campaign artwork may use a hosted HTTPS URL or a file in assets/menu/.
  campaign:{label:'YEAR-END SALE',subtitle:'年末福袋',background:'#c3c8ac',image:'',href:'collections/year-end-sale/'},
  categories:['all','stussy','iad-originals','selected-goods'],
  services:[
   {slug:'my-iad',label:'MY IAD',subtitle:'會員中心'},
   {slug:'order-tracking',label:'ORDER TRACKING',subtitle:'訂單查詢'},
   {slug:'shopping-info',label:'SHOPPING INFO',subtitle:'商店資訊'},
   {slug:'reviews',label:'CUSTOMER REVIEWS',subtitle:'顧客評價',hidden:true}
  ]
 };
 const normalize=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase();
 function includes(slug,p){
  const d=definitions.find(v=>v.slug===slug);
  if(!d)return false;
  if(d.all)return true;
  if(d.discounted)return p.purchasable===true&&(p.kind==='lucky-bag'||assignments[p.id]?.includes(slug)||p.salePrice>0&&p.price>p.salePrice);
  if(assignments[p.id]?.includes(slug))return true;
  const brand=normalize(p.brand);
  return d.brand?brand===normalize(d.brand):d.brands?d.brands.some(v=>normalize(v)===brand):!d.excludeBrands.some(v=>normalize(v)===brand);
 }
 const luckyBagTemplate={id:'template-lucky-bag-599',name:'IAD YEAR-END LUCKY BAG',kind:'lucky-bag',price:599,currency:'TWD',status:'draft',purchasable:false,sizes:[],images:[],inventory:[],contents:'',pieceCount:null,preferences:{colorTone:['無偏好','深色系','淺色系'],fit:['無偏好','合身','寬鬆']},disclaimer:'色系與版型為選品偏好，不保證每件商品完全符合指定款式。',requiredBeforeSale:['實際商品內容','出貨件數','可售尺寸','各尺寸庫存','正式圖片']};
 return {definitions,assignments,includes,luckyBagTemplate,menu,defaultCollection:'stussy'};
})();
if(typeof module!=='undefined')module.exports=globalThis.IAD_COLLECTIONS;
