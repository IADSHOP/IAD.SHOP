// The existing order Worker remains the data owner.
// Service binding keeps its SQLite namespace and sequence intact.
import site from './site-worker.mjs';
export default {async fetch(req,env,ctx){
 const url=new URL(req.url),path=url.pathname;
 if(path.startsWith('/admin')||path==='/orders'||path==='/member'||path==='/stock')return env.ORDER_SERVICE.fetch(req);
 if(path.startsWith('/collections/')&&['GET','HEAD'].includes(req.method)){
  const manifest=await env.ASSETS.fetch(new URL('/assets/share-catalog.json',url));
  const entry=manifest.ok&&(await manifest.json())[path.replace(/\/$/,'')];
  if(entry){
   const shell=await env.ASSETS.fetch(new Request(new URL('/',url),req));
   const attribute=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
   const tags=Object.entries(entry).map(([key,value])=>`<meta property="og:${key}" content="${attribute(value)}">`).join('');
   return new HTMLRewriter()
    .on('title',{element(element){element.setInnerContent(entry.title);}})
    .on('meta[name="description"]',{element(element){element.setAttribute('content',entry.description);}})
    .on('head',{element(element){element.append(tags+`<link rel="canonical" href="${attribute(entry.url)}">`,{html:true});}})
    .transform(shell);
  }
 }
 // Historical order snapshots reference the previous public asset prefix.
 const old='/2026%201205-0228/';
 if(path.startsWith(old)&&/\.(jpe?g|png|webp|avif)$/i.test(path)){
  url.pathname='/'+encodeURIComponent('商品資訊')+'/'+path.slice(old.length);
  return env.ASSETS.fetch(new Request(url,req));
 }
 return site.fetch(req,env,ctx);
}};
