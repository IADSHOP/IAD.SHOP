/* V2 contextual data is first-party and optional; prices remain server-authoritative. */
/* Shared validation and pricing, also copied to Apps Script Core.gs. */
globalThis.OrderCore = (() => {
  const settings=globalThis.IAD_SHOP_SETTINGS||(typeof require==='function'?require('./shop-settings.js'):null);
  if(!settings)throw new Error('Shop settings unavailable');
  const statusLabels={PENDING:'待付款',PAYMENT_REPORTED:'待確認付款',PAID:'付款完成',SHIPPED:'寄送中',COMPLETED:'完成',CANCELLED:'取消'};
  function status(order){return order.orderStatus==='CANCELLED'||['FAILED','REFUNDED'].includes(order.paymentStatus)?'CANCELLED':order.orderStatus==='COMPLETED'?'COMPLETED':order.orderStatus==='SHIPPED'?'SHIPPED':order.paymentStatus==='PAID'?'PAID':order.paymentStatus==='PAYMENT_REPORTED'?'PAYMENT_REPORTED':'PENDING';}
  const paymentMethods = ['BANK_TRANSFER', 'CASH_DEPOSIT', 'LINE_PAY'];
  const deliveryMethods = ['STORE', 'HOME'];
  function fail(code, message) { const e = new Error(message); e.code = code; throw e; }
  function text(value, label, max = 100, required = true) {
    if (typeof value !== 'string') value = '';
    value = value.trim();
    if ((required && !value) || value.length > max || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value)) fail('INVALID_FIELD', `${label}格式不正確`);
    return value;
  }
  function phone(value, label) {
    value = text(value, label, 30).replace(/[\s()-]/g, '');
    if (!/^(09\d{8}|\+8869\d{8})$/.test(value)) fail('INVALID_PHONE', `${label}請填台灣手機號碼`);
    return value;
  }
  function contact(value = {}) {
    const name = text(value.name, '姓名');
    const mobile = phone(value.phone, '手機');
    const email = text(value.email, 'Email', 254,false).toLowerCase();
    if (email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail('INVALID_EMAIL', '請填寫有效的 Email');
    if (value.website) fail('INVALID_REQUEST', '無法接受此筆訂單');
    return {name, phone:mobile, email};
  }
  function delivery(value = {}) {
    if (!deliveryMethods.includes(value.method)) fail('INVALID_DELIVERY', '請選擇配送方式');
    const result = {method:value.method, receiverName:text(value.receiverName, '收件人姓名'), receiverPhone:phone(value.receiverPhone, '收件人手機')};
    if (value.method === 'STORE') {
      if (!['SEVEN_ELEVEN','FAMILYMART'].includes(value.storeType)) fail('INVALID_STORE', '請選擇超商類型');
      Object.assign(result, {storeType:value.storeType, storeName:text(value.storeName,'門市名稱'), storeCode:text(value.storeCode,'門市代碼',12)});
      if (!/^[a-zA-Z0-9-]{4,12}$/.test(result.storeCode)) fail('INVALID_STORE', '請確認門市代碼');
    } else {
      Object.assign(result, {postalCode:text(value.postalCode,'郵遞區號',6), address:text(value.address,'完整地址',300)});
      if (!/^\d{3}(\d{2,3})?$/.test(result.postalCode)) fail('INVALID_ADDRESS','郵遞區號請填 3、5 或 6 碼');
    }
    return result;
  }
  function shipping(subtotal, method, storeThreshold=settings.shipping.firstStoreThreshold) {
    if (!Number.isSafeInteger(subtotal) || subtotal < 0) fail('INVALID_TOTAL','商品金額不正確');
    if (!deliveryMethods.includes(method)) fail('INVALID_DELIVERY','請選擇配送方式');
    if(method==='HOME')return settings.shipping.fees.HOME;
    return subtotal>=storeThreshold?0:settings.shipping.fees.STORE;
  }
  const maxItemQuantity=99;
  const fulfillmentTypes={
    IN_STOCK:{label:'IN STOCK｜現貨',eta:'2 個工作日內寄出'},
    ON_ORDER:{label:'ON ORDER｜預訂',eta:'約 7–14 個工作日寄出'},
    PRE_ORDER:{label:'PRE-ORDER｜預購',eta:'約 15–30 個工作日寄出'}
  };
  const fulfillmentFields={IN_STOCK:'quantity',ON_ORDER:'onOrder',PRE_ORDER:'preOrder'};
  const supplyModes={ORDER_ONLY:['ON_ORDER'],STOCK:['IN_STOCK'],STOCK_AND_ORDER:['IN_STOCK','ON_ORDER'],PREORDER:['PRE_ORDER']};
  function supplyMode(product){
    if(product.kind==='lucky-bag'||product.stockMode==='manual')return null;
    if(product.supplyMode===null||Object.hasOwn(supplyModes,product.supplyMode))return product.supplyMode;
    const variants=product.inventory||[];
    if(variants.some(v=>v.preOrder!==undefined)){
      return variants.some(v=>v.quantity>0||v.onOrder!==undefined)?null:'PREORDER';
    }
    return variants.some(v=>v.onOrder!==undefined)?'STOCK_AND_ORDER':'STOCK';
  }
  function supplyOptions(product){return supplyModes[supplyMode(product)]||[];}
  function fulfillment(product,color,size,requested){
    const v=product.inventory?.find(row=>row.color===color&&row.size===size);
    if(!v)return null;
    const allowed=supplyOptions(product);
    const types=allowed.length?allowed:Object.keys(fulfillmentFields);
    const type=requested===undefined?types.find(type=>v[fulfillmentFields[type]]>0):requested;
    return types.includes(type)&&v[fulfillmentFields[type]]>0?{type,quantity:v[fulfillmentFields[type]],...fulfillmentTypes[type]}:null;
  }
  function availableUnits(product, color, size, requested) {
    if (!product?.purchasable) return 0;
    if (product.kind==='lucky-bag' && product.stockMode==='manual') {
      return !color && !size && requested===undefined ? maxItemQuantity : 0;
    }
    return Math.min(maxItemQuantity,fulfillment(product,color,size,requested)?.quantity||0);
  }
  function netSpend(order) {
    if(order.paymentStatus!=='PAID')return 0;
    const received=order.latePayment?.amount??order.total;
    return Math.max(0,received-(order.refund?.status==='REFUNDED'?order.refund.amount:0));
  }
  function bagPreferences(size,raw={}){
    if(!raw||!['女性','中性','男性'].includes(raw.style))fail('INVALID_OPTION','請選擇風格偏好');
    const result={style:raw.style};
    if(size!=='F'){
      for(const [key,label,unit] of [['height','身高','cm'],['weight','體重','kg']]){
        const value=text(raw[key],label,12);
        const number=value.replace(new RegExp(' '+unit+'$'),'');
        if(!/^\d{1,3}(?:\.\d)?$/.test(number)||Number(number)<=0)fail('INVALID_OPTION',label+'請輸入有效數字');
        result[key]=Number(number)+' '+unit;
      }
      const bottom=text(raw.bottomSize,'褲款尺寸',30,false);if(bottom)result.bottomSize=bottom;
    }
    const remarks=text(raw.remarks,'福袋備註',300,false);if(remarks)result.remarks=remarks;
    return result;
  }
  function quote(rawItems, products, method, freeThreshold) {
    if (!Array.isArray(rawItems) || rawItems.length < 1 || rawItems.length > 50) fail('INVALID_ITEMS','購物袋需有 1–50 項商品');
    const seen = new Set(),used = new Map();
    const items = rawItems.map(item => {
      const p = products.find(p => p.id === item.productId && p.season === item.season);
      if (!p) fail('UNKNOWN_PRODUCT','商品已不存在，請重新加入購物袋');
      if (!p.purchasable) fail('UNAVAILABLE_PRODUCT',p.availability==='sold-out'?`${p.name} 已售完，請調整購物袋`:`${p.name} 資料尚待確認，暫不開放購買`);
      const quantity = item.quantity;
      if (!Number.isInteger(quantity) || quantity < 1 || quantity > maxItemQuantity) fail('INVALID_QUANTITY','每項商品數量需為 1–99');
      const color = typeof item.color === 'string' ? item.color : '';
      const size = typeof item.size === 'string' ? item.size : '';
      if ((p.colors.length ? !p.colors.includes(color) : color !== '') || (p.sizes.length ? !p.sizes.includes(size) : size !== '')) fail('INVALID_OPTION',`${p.name} 的顏色或尺寸無效，請重新選擇`);
      const requested=item.fulfillmentType;
      if(requested!==undefined&&(!Object.hasOwn(fulfillmentFields,requested)||p.stockMode==='manual'))fail('INVALID_OPTION','供貨方式無效');
      if (quantity > availableUnits(p,color,size,requested)) fail('OUT_OF_STOCK',`${p.name} 此供貨方式的規格庫存不足或尚待確認`);
      const offer=p.stockMode==='manual'?null:fulfillment(p,color,size,requested);
      const preferences=p.stockMode==='bag-quota'?bagPreferences(size,item.preferences):{};
      const sku = JSON.stringify([p.season,p.id,color,size,offer?.type]);
      const key = p.stockMode==='bag-quota'?JSON.stringify([sku,preferences]):sku;
      const allocated=(used.get(sku)||0)+quantity;
      if(allocated>availableUnits(p,color,size,requested))fail('OUT_OF_STOCK',p.name+' 此尺寸額度不足');
      used.set(sku,allocated);
      if (seen.has(key)) fail('DUPLICATE_ITEM','重複商品規格，請整理購物袋後重試');
      seen.add(key);
      const unitPrice = Number(p.salePrice || p.price);
      if (!Number.isSafeInteger(unitPrice) || unitPrice < 1) fail('UNAVAILABLE_PRODUCT',`${p.name} 尚未開放購買`);
      if(p.kind==='lucky-bag'&&p.stockMode!=='bag-quota'){for(const [key,allowed] of Object.entries(p.preferenceOptions||{})){const value=item.preferences?.[key];if(value!==undefined){if(!Array.isArray(allowed)||!allowed.includes(value))fail('INVALID_OPTION','福袋偏好選項無效');preferences[key]=value;}}}
      return {...(p.stockMode==='bag-quota'&&p.guaranteedValue!==undefined?{guaranteedValue:p.guaranteedValue,minimumStussy:p.minimumStussy}:{}),...(Object.keys(preferences).length?{preferences}:{}),...(offer?{fulfillmentType:offer.type,shippingEstimate:p.stockMode==='bag-quota'?p.shippingWindow:offer.eta}:{}),productId:p.id, productNumber:p.number||p.id, season:p.season, productName:p.name, color, size, quantity, unitPrice, subtotal:unitPrice * quantity, image:p.coverImage || p.images[0]};
    });
    const subtotal = items.reduce((sum,p) => sum + p.subtotal,0);
    const shippingFee = shipping(subtotal,method,freeThreshold), total = subtotal + shippingFee;
    if (!Number.isSafeInteger(total) || total > 1000000) fail('INVALID_TOTAL','訂單金額超過可接受範圍');
    return {items, subtotal, shippingFee, total};
  }
  function validateOrder(payload, products, freeThreshold) {
    if (!payload || typeof payload !== 'object') fail('INVALID_REQUEST','訂單格式不正確');
    const customer = contact(payload.contact), destination = delivery(payload.delivery);
    if (!paymentMethods.includes(payload.paymentMethod)) fail('INVALID_PAYMENT','請選擇付款方式');
    const amounts = quote(payload.items, products, destination.method,freeThreshold);
    if (payload.expectedTotal !== amounts.total) fail('PRICE_CHANGED','商品金額有變動，請重新整理並確認金額');
    return {...amounts, contact:customer, delivery:destination, paymentMethod:payload.paymentMethod, buyerNote:text(payload.buyerNote,'訂單備註',500,false),...(payload.contextVersion===2?{contextVersion:2,attribution:globalThis.IADAttribution.sanitize(payload.attribution),privacy:{version:globalThis.IAD_PRIVACY.version,marketingConsent:payload.marketingConsent===true}}:{})};
  }
  function paymentReport(payload, method) {
    const reference = text(payload.reference,'付款參考資訊',100,false);
    const paidAt = text(payload.paidAt,'付款時間',40,false);
    const note = text(payload.note,'付款備註',300,false);
    if (method === 'BANK_TRANSFER' && !/^\d{5}$/.test(reference)) fail('INVALID_REFERENCE','請填匯款帳號後五碼');
    if (method === 'CASH_DEPOSIT' && !reference && !note) fail('INVALID_REFERENCE','請填存款交易序號，或 ATM／分行等其他付款識別資訊');
    if (method === 'LINE_PAY' && !reference && !note) fail('INVALID_REFERENCE','請填 LINE Pay 交易序號或可協助對帳的付款資訊');
    if (paidAt && !Number.isFinite(Date.parse(paidAt))) fail('INVALID_TIME','付款時間格式不正確');
    return {reference, paidAt, note};
  }
  return {contact, delivery, shipping, netSpend, quote, validateOrder, paymentReport, paymentMethods, deliveryMethods, availableUnits, bagPreferences, fulfillment, fulfillmentTypes, fulfillmentFields, supplyModes, supplyMode, supplyOptions, settings, status, statusLabels, phone};
})();
if (typeof module !== 'undefined') module.exports = globalThis.OrderCore;
