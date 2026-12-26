// Stable IDs and prices approved for the year-end launch.
export const luckyBagOffers=[
 {number:'901',slug:'iad-lucky-bag-599',name:'IAD LUCKY BAG',brand:'IAD',price:599},
 {number:'902',slug:'iad-lucky-bag-888',name:'IAD LUCKY BAG',brand:'IAD',price:888},
 {number:'903',slug:'stussy-lucky-bag-8888',name:'STÜSSY LUCKY BAG',brand:'STÜSSY',price:8888}
];

export function makeManualLuckyBag({slug,...offer}) {
 const image='./assets/menu/lucky-bag.svg';
 return {
  ...offer,id:slug,sort:Number(offer.number),season:'all',kind:'lucky-bag',
  stockMode:'manual',purchasable:true,salePrice:null,colors:[],sizes:[],inventory:[],
  legacyIds:[],missingRequired:[],images:[image],coverImage:image
 };
}
