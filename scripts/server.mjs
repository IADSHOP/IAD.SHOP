import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {DatabaseSync} from 'node:sqlite';
import {Orders} from '../server/worker.mjs';
const root=process.cwd(),db=new DatabaseSync(':memory:');
const settings={window:{}};vm.runInNewContext(fs.readFileSync('checkout-config.js','utf8'),settings);
const bank=settings.window.IAD_CHECKOUT_CONFIG.bank;
const ctx={storage:{sql:{exec(query,...args){const s=db.prepare(query);if(/^\s*(SELECT|PRAGMA)/i.test(query))return {toArray:()=>s.all(...args)};s.run(...args);return {toArray:()=>[]};}},transactionSync(fn){db.exec('BEGIN');try{const result=fn();db.exec('COMMIT');return result;}catch(e){db.exec('ROLLBACK');throw e;}},async setAlarm(){/* Preview queues email content locally but never sends. */}}};
const orders=new Orders(ctx,{ADMIN_EMAIL:'iad.og.2022@gmail.com',STOREFRONT_URL:'http://127.0.0.1:4173/',BUYER_EMAIL_ENABLED:'false',LINE_PAY_ENABLED:settings.window.IAD_CHECKOUT_CONFIG.linePayVerified?'true':'false',BANK_NAME:bank.name,BANK_CODE:bank.code,BANK_HOLDER:bank.holder,BANK_ACCOUNT:bank.account});
const types={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.jpg':'image/jpeg','.jpeg':'image/jpeg','.png':'image/png','.webp':'image/webp','.avif':'image/avif','.mp4':'video/mp4'};
const publicFiles=new Set(['index.html','style.css','app.js','catalog.js','commerce.js','commerce.css','checkout-config.js','order-core.js','order-api.js','order-catalog-version.js','catalog-audit.json']);
const server=http.createServer(async(req,res)=>{try{
 const url=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
 if(url==='/__preview/review'&&req.method==='GET'){const report=path.join(root,'.tools/performance/all-review-20261206.html');if(!fs.existsSync(report)){res.writeHead(404).end('Run node scripts/build-review.mjs');return;}res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}).end(fs.readFileSync(report));return;}
 if(url==='/__preview/orders'&&req.method==='POST'){
  let body='';for await(const chunk of req){body+=chunk;if(body.length>65536)throw Error('Too large');}
  try{const p=JSON.parse(body);if(!['createOrder','getOrder','reportPayment'].includes(p.action))throw Error('Invalid action');const order=await orders.perform(p.action,p);res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify({ok:true,order:{...order,isPreview:true}}));}catch(e){res.writeHead(400,{'Content-Type':'application/json'}).end(JSON.stringify({ok:false,code:e.code||'INVALID_REQUEST',message:e.message}));}return;
 }
 if(!['GET','HEAD'].includes(req.method)){res.writeHead(405).end();return;}
 const relative=url==='/'?'index.html':url.replace(/^\//,'');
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
