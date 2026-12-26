import {CATALOG_VERSION,PRODUCTS} from './catalog.mjs';

import {luckyBagOffers} from './lucky-bag-offers.mjs';

export const PREVIEW_BAGS=luckyBagOffers.filter(offer=>!PRODUCTS.some(p=>p.id===offer.slug&&p.stockMode!=='manual')).map(({slug,...offer})=>{
 const sizes=['M','L'],color='測試規格',image='./assets/qa/lucky-bag.svg';
 return {
  ...offer,id:slug,sort:Number(offer.number),season:'all',kind:'lucky-bag',testOnly:true,
  description:'測試用商品。圖片、尺寸、偏好及庫存僅供流程驗收，正式內容由店家確認。',
  legacyIds:[],missingRequired:[],salePrice:null,purchasable:true,
  colors:[color],sizes,inventory:sizes.map(size=>({color,size,quantity:3})),
  preferenceOptions:{colorTone:['無偏好','深色系','淺色系'],fit:['無偏好','寬鬆','合身']},
  images:[image],coverImage:image
 };
});
export const PREVIEW_PRODUCTS=[...PRODUCTS.filter(p=>!PREVIEW_BAGS.some(bag=>bag.id===p.id)),...PREVIEW_BAGS];
// Increment the fixture revision whenever test SKUs/options/stock rules change.
export const PREVIEW_CATALOG_VERSION=CATALOG_VERSION+'-qa-bags-1';
