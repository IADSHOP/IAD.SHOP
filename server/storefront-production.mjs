// The existing order Worker remains the data owner.
// Service binding keeps its SQLite namespace and sequence intact.
import site from './site-worker.mjs';
export default {async fetch(req,env,ctx){
 const url=new URL(req.url),path=url.pathname;
 if(path.startsWith('/admin')||path==='/orders'||path==='/member'||path==='/stock')return env.ORDER_SERVICE.fetch(req);
 // Historical order snapshots reference the previous public asset prefix.
 const old='/2026%201205-0228/';
 if(path.startsWith(old)&&/\.(jpe?g|png|webp|avif)$/i.test(path)){
  url.pathname='/'+encodeURIComponent('商品資訊')+'/'+path.slice(old.length);
  return env.ASSETS.fetch(new Request(url,req));
 }
 return site.fetch(req,env,ctx);
}};
