import {localAccessHTML} from '../server/local-access.mjs';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {DatabaseSync} from 'node:sqlite';
import worker,{Orders} from '../server/worker.mjs';
const root=process.cwd(),db=new DatabaseSync(':memory:');
const settings={window:{}};vm.runInNewContext(fs.readFileSync('checkout-config.js','utf8'),settings);
const bank=settings.window.IAD_CHECKOUT_CONFIG.bank;
const ctx={storage:{sql:{exec(query,...args){const s=db.prepare(query);if(/^\s*(SELECT|PRAGMA)/i.test(query))return {toArray:()=>s.all(...args)};s.run(...args);return {toArray:()=>[]};}},transactionSync(fn){db.exec('BEGIN');try{const result=fn();db.exec('COMMIT');return result;}catch(e){db.exec('ROLLBACK');throw e;}},async setAlarm(){/* Preview queues email content locally but never sends. */}}};
const previewEnv={ADMIN_EMAIL:'iad.og.2022@gmail.com',STOREFRONT_URL:'http://127.0.0.1:4173/',BUYER_EMAIL_ENABLED:'false',LINE_PAY_ENABLED:settings.window.IAD_CHECKOUT_CONFIG.linePayVerified?'true':'false',BANK_NAME:bank.name,BANK_CODE:bank.code,BANK_HOLDER:bank.holder,BANK_ACCOUNT:bank.account,ADMIN_TOKEN:'local-preview-admin-key',ALLOWED_ORIGINS:'http://127.0.0.1:4173,http://localhost:4173'};
const orders=new Orders(ctx,previewEnv);previewEnv.ORDERS={idFromName:v=>v,get:()=>({fetch:req=>orders.fetch(req)})};
const types={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.jpg':'image/jpeg','.jpeg':'image/jpeg','.png':'image/png','.webp':'image/webp','.avif':'image/avif','.mp4':'video/mp4'};
const publicFiles=new Set(['index.html','style.css','app.js','member-ui.js','catalog.js','commerce.js','commerce.css','checkout-config.js','shop-settings.js','collection-config.js','attribution.js','privacy-config.js','order-core.js','order-api.js','order-catalog-version.js','catalog-audit.json']);
const server=http.createServer(async(req,res)=>{try{
 const url=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
 if(url==='/__preview/v2-access'&&req.method==='GET'){if(!/^(127\.0\.0\.1|localhost):4173$/.test(req.headers.host||'')||req.headers.origin&&!['http://127.0.0.1:4173','http://localhost:4173'].includes(req.headers.origin)){res.writeHead(403).end();return;}const file=path.join(root,'.tools/v2-preview-admin.private.txt');if(!fs.existsSync(file)){res.writeHead(404).end();return;}const key=fs.readFileSync(file,'utf8').trim();if(!/^[a-f0-9]{64}$/.test(key))throw Error('Invalid preview credential');res.writeHead(200,{'Content-Type':'text/html;charset=utf-8','Cache-Control':'no-store','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer'}).end(localAccessHTML(key));return;}
 if(url.startsWith('/admin')||url==='/member'){let body='';for await(const chunk of req){body+=chunk;if(body.length>65536)throw Error('Too large');}const result=await worker.fetch(new Request('http://'+(req.headers.host||'127.0.0.1:4173')+req.url,{method:req.method,headers:req.headers,...(req.method==='POST'?{body}: {})}),previewEnv);res.writeHead(result.status,Object.fromEntries(result.headers));res.end(Buffer.from(await result.arrayBuffer()));return;}
 if(url==='/__preview/review'&&req.method==='GET'){const report=path.join(root,'.tools/performance/all-review-20261206.html');if(!fs.existsSync(report)){res.writeHead(404).end('Run node scripts/build-review.mjs');return;}res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}).end(fs.readFileSync(report));return;}
 if(url==='/__preview/orders'&&req.method==='POST'){
  let body='';for await(const chunk of req){body+=chunk;if(body.length>65536)throw Error('Too large');}
  try{const p=JSON.parse(body);if(!['createOrder','getOrder','reportPayment','lookupOrder','getStock','stopMarketing'].includes(p.action))throw Error('Invalid action');const result=await orders.perform(p.action,p);const data=p.action==='getStock'?result:p.action==='lookupOrder'?{...result,order:{...result.order,isPreview:true}}:{order:{...result,isPreview:true}};res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify({ok:true,...data}));}catch(e){res.writeHead(400,{'Content-Type':'application/json'}).end(JSON.stringify({ok:false,code:e.code||'INVALID_REQUEST',message:e.message}));}return;
 }
 if(!['GET','HEAD'].includes(req.method)){res.writeHead(405).end();return;}
 const relative=url==='/'||/^\/(collections|menu|my-iad|order-tracking|shopping-info|reviews)(?:\/|$)/.test(url)?'index.html':url.replace(/^\//,'');
 const file=path.resolve(root,relative),asset=/^(2026 1205-0228|首頁影片|assets)[/\\]/.test(relative)&&/\.(jpe?g|png|webp|avif|mp4)$/i.test(relative);
 if(!file.startsWith(root+path.sep)||(!publicFiles.has(relative)&&!asset)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404).end();return;}
 const size=fs.statSync(file).size;let start=0,end=size-1,status=200;
 const headers={'Content-Type':types[path.extname(file)]||'application/json','Accept-Ranges':'bytes','Cache-Control':'no-store'};
 if(req.headers.range){const m=/^bytes=(\d+)-(\d*)$/.exec(req.headers.range);if(!m){res.writeHead(416).end();return;}start=Number(m[1]);end=m[2]?Math.min(Number(m[2]),size-1):size-1;if(start>end){res.writeHead(416).end();return;}status=206;headers['Content-Range']=`bytes ${start}-${end}/${size}`;}
 res.writeHead(status,{...headers,'Content-Length':end-start+1});if(req.method==='HEAD')res.end();else fs.createReadStream(file,{start,end}).pipe(res);
 }catch{res.writeHead(400).end();}
});
server.on('error',e=>{console.error(e.code==='EADDRINUSE'?'4173 已被占用，請停止舊版預覽後再啟動。':e);process.exitCode=1;});
server.listen(4173,'127.0.0.1',()=>console.log('http://127.0.0.1:4173/ — LOCAL PREVIEW; isolated in-memory orders, no emails, no production API.'));
