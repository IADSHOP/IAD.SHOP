/* First-party, per-tab source context. Never save raw query strings or private order tokens. */
globalThis.IADAttribution=(()=>{
 const keys=['utm_source','utm_medium','utm_campaign','utm_content','utm_term'];
 function sanitize(value){const out={};for(const key of keys)if(typeof value?.[key]==='string')out[key]=value[key].replace(/[\u0000-\u001f<>]/g,'').slice(0,100);if(typeof value?.landingPath==='string'&&/^\/[a-zA-Z0-9/_-]*$/.test(value.landingPath))out.landingPath=value.landingPath.slice(0,200);if(typeof value?.category==='string'&&/^[a-z0-9-]{1,40}$/.test(value.category))out.category=value.category;return out;}
 function capture(){try{const url=new URL(location.href),saved=JSON.parse(sessionStorage.getItem('iad-source-v2')||'null'),incoming=Object.fromEntries(keys.map(k=>[k,url.searchParams.get(k)]));if(!saved||keys.some(k=>incoming[k]))sessionStorage.setItem('iad-source-v2',JSON.stringify(sanitize({...incoming,landingPath:url.pathname,category:url.pathname.match(/\/collections\/([a-z0-9-]+)/)?.[1]})));}catch{}}
 function get(){try{return sanitize(JSON.parse(sessionStorage.getItem('iad-source-v2')||'{}'));}catch{return {};}}
 if(typeof window!=='undefined')capture();return {sanitize,get};
})();
if(typeof module!=='undefined')module.exports=globalThis.IADAttribution;
