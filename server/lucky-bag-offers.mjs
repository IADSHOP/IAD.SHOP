// Stable IDs and prices approved for the year-end launch.
export const luckyBagOffers=[
 {number:'901',slug:'iad-lucky-bag-599',name:'IAD LUCKY BAG',brand:'IAD',price:599},
 {number:'902',slug:'iad-lucky-bag-888',name:'IAD LUCKY BAG',brand:'IAD',price:888},
 {number:'903',slug:'stussy-lucky-bag-8888',name:'STÜSSY LUCKY BAG',brand:'STÜSSY',price:8888}
];

export const luckyBagNotice2027="・福袋內容包含服飾、品牌商品、配件及各類選物，依實際庫存隨機搭配。\n・部分商品為過季、零碼及庫存出清商品。\n・依照您提供的尺寸、身高、體重及風格偏好安排商品，實際商品標示尺寸可能有所不同。\n・F 尺寸以帽款、包包、配件及無固定服飾尺寸的商品為主。\n・商品喜好及其他備註僅供配貨參考，不保證指定商品、顏色及款式。\n・商品總價值以各商品實際原售價計算。\n・福袋為隨機優惠組合，下單前請確認可接受商品內容的隨機性。\n・退換貨依相關法令辦理。\n・數量有限，售完為止。";
export const luckyBagShipping2027='首次購物滿 NT$299 店到店免運\n第二次購物起，滿 NT$999 店到店免運\n未滿免運門檻：店到店 NT$70\n宅配運費 NT$150\n\n出貨時間依商品頁面標示為準，自付款完成後起算，不含例假日及國定假日。';
export function make2027Bags(){
 const sizes=['S','M','L','XL','XXL','F'];
 return [[699,1000,0],[1888,3500,1],[2980,6000,2],[6880,15000,4],[10000,25000,8]].map(([price,guaranteedValue,minimumStussy],index)=>{
  const level=String(index+1).padStart(2,'0'),image='./assets/menu/lucky-bag-2027.png';
  return {number:String(904+index),id:'lucky-bag-2027-lv'+level,sort:904+index,season:'all',kind:'lucky-bag',stockMode:'bag-quota',
   name:'2027 LUCKY BAG — LV.'+level,brand:'IAD',price,salePrice:null,guaranteedValue,minimumStussy,
   colors:[],sizes,inventory:sizes.map(size=>({color:'',size,quantity:0})),purchasable:false,
   legacyIds:luckyBagOffers[index]?[luckyBagOffers[index].slug]:[],missingRequired:[],
   luckyBagNotice:luckyBagNotice2027,luckyBagShipping:luckyBagShipping2027,images:[image],coverImage:image};
 });
}

export function makeUnifiedBag(tiers=make2027Bags()){
 const first=tiers[0];
 return {...first,id:'lucky-bag-2027',name:'2027 LUCKY BAG',sort:0,source:'商品資訊/904 2027 LUCKY BAG',tiers,
  legacyIds:[...tiers.map(tier=>tier.id),...tiers.flatMap(tier=>tier.legacyIds)]};
}

export function makeManualLuckyBag({slug,...offer}) {
 const image='./assets/menu/lucky-bag.svg';
 return {
  ...offer,id:slug,sort:Number(offer.number),season:'all',kind:'lucky-bag',
  stockMode:'manual',purchasable:true,salePrice:null,colors:[],sizes:[],inventory:[],
  legacyIds:[],missingRequired:[],images:[image],coverImage:image
 };
}
