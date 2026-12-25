// Prepared only. After approval the existing order Worker remains the data owner.
// Service binding keeps its SQLite namespace and sequence intact.
import site from './site-worker.mjs';
export default {async fetch(req,env,ctx){const path=new URL(req.url).pathname;if(path.startsWith('/admin')||path==='/orders'||path==='/member'||path==='/stock')return env.ORDER_SERVICE.fetch(req);return site.fetch(req,env,ctx);}};
