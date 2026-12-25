import orderWorker,{Orders} from './worker.mjs';
export {Orders};
export default {
 scheduled(event,env,ctx){return orderWorker.scheduled(event,env,ctx);},
 async fetch(req,env,ctx){const url=new URL(req.url);
  if(url.pathname.startsWith('/admin')||url.pathname==='/orders'||url.pathname==='/member'||url.pathname==='/stock')return orderWorker.fetch(req,env,ctx);
  // Workers Static Assets does not serve byte ranges itself. Safari requires them for video.
  if(/\.mp4$/i.test(url.pathname)&&req.headers.has('Range')){
   const source=new Request(req);source.headers.delete('Range');const result=await env.ASSETS.fetch(source);if(!result.ok)return result;const bytes=await result.arrayBuffer(),size=bytes.byteLength,match=/^bytes=(\d*)-(\d*)$/.exec(req.headers.get('Range'));
   if(!match||!match[1]&&!match[2])return new Response(null,{status:416,headers:{'Content-Range':`bytes */${size}`}});
   const start=match[1]?Number(match[1]):Math.max(0,size-Number(match[2])),end=match[1]?(match[2]?Math.min(size-1,Number(match[2])):size-1):size-1;
   if(start>end||start>=size)return new Response(null,{status:416,headers:{'Content-Range':`bytes */${size}`}});
   return new Response(req.method==='HEAD'?null:bytes.slice(start,end+1),{status:206,headers:{'Content-Type':'video/mp4','Content-Range':`bytes ${start}-${end}/${size}`,'Content-Length':String(end-start+1),'Accept-Ranges':'bytes','Cache-Control':'public,max-age=3600'}});
  }
  const res=await env.ASSETS.fetch(req),headers=new Headers(res.headers);headers.set('X-Content-Type-Options','nosniff');headers.set('Referrer-Policy','strict-origin-when-cross-origin');if(env.PREVIEW_MODE==='true')headers.set('X-Robots-Tag','noindex, nofollow');return new Response(res.body,{status:res.status,headers});
 }
};
