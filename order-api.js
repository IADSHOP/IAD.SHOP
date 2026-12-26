/* Public requests use capability tokens or order + phone. No merchant secret is shipped. */
window.IADOrderAPI={
 isPreview(){return window.IAD_CHECKOUT_CONFIG.previewMode===true||['localhost','127.0.0.1'].includes(location.hostname);},
 endpoint(){return ['localhost','127.0.0.1'].includes(location.hostname)?new URL('/__preview/orders',location.origin).href:window.IAD_CHECKOUT_CONFIG.orderApiUrl;},
 configured(){try{const u=new URL(this.endpoint());return u.protocol==='https:'||u.protocol==='http:'&&['localhost','127.0.0.1'].includes(u.hostname);}catch{return false;}},
 async call(action,payload={}){if(!this.configured())throw Error('目前尚未開放線上送單');const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),25000);try{const res=await fetch(this.endpoint(),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,...payload}),signal:controller.signal,credentials:'same-origin',cache:'no-store'});const data=await res.json();if(!res.ok||!data.ok){const e=Error(data.message||'訂單服務暫時無法使用，請重試原訂單');e.code=data.code;throw e;}return data;}catch(e){if(e.name==='AbortError')throw Error('尚未收到回覆，請重試原訂單，勿重新下單');throw e;}finally{clearTimeout(timer);}},
 async request(action,payload){const data=await this.call(action,payload);if(!data.order?.orderId)throw Error('服務回覆不完整，請重試原訂單');return data.order;},
 async stock(){const data=await this.call('getStock');if(data.catalogVersion!==window.IAD_ORDER_CATALOG_VERSION){const e=Error('商品資料已更新，請重新整理頁面');e.code='CATALOG_CHANGED';throw e;}return data;},
 async lookup(payload){return this.call('lookupOrder',payload);}
};
