/* Public operating settings; edit ABOUT here. Never put credentials in this file. */
globalThis.IAD_SHOP_SETTINGS = Object.freeze({
  shipping: {freeThreshold:999, fees:{STORE:70, HOME:150}},
  paymentWindowHours:6,
  orderSchemaVersion:'checkout2-20261207',
  about: {title:'IAD SHOP', paragraphs:[], links:[
    {label:'INSTAGRAM / 客服私訊',url:'https://www.instagram.com/iad.shop'},
    {label:'SHOPEE',url:'https://shopee.tw/iad.og.2019'}
  ]},
  supportUrl:'https://www.instagram.com/iad.shop'
});
if(typeof module!=='undefined')module.exports=globalThis.IAD_SHOP_SETTINGS;
