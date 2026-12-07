import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
const root=process.cwd(),target=path.resolve(root,'_site');
if(target!==path.join(root,'_site'))throw Error('Unsafe staging path');
if(fs.existsSync(target))fs.rmSync(target,{recursive:true});fs.mkdirSync(target);
const context={window:{}};vm.runInNewContext(fs.readFileSync('catalog.js','utf8'),context);
const files=new Set(['index.html','style.css','app.js','catalog.js','commerce.js','commerce.css','checkout-config.js','shop-settings.js','order-core.js','order-api.js','order-catalog-version.js','.nojekyll','首頁影片/summer-web.mp4','首頁影片/winter-web.mp4','首頁影片/summer-poster.jpg','首頁影片/winter-poster.jpg','assets/payment/line-pay.jpg']);
for(const p of context.window.CATALOG.all)for(const file of [...p.images,p.coverImage,p.cutoutImage].filter(Boolean))files.add(decodeURIComponent(file).replace(/^\.\//,''));
for(const file of files){const source=path.resolve(root,file);if(!source.startsWith(root+path.sep))throw Error('Invalid public asset');const dest=path.join(target,file);fs.mkdirSync(path.dirname(dest),{recursive:true});fs.copyFileSync(source,dest);}
console.log('Pages staged:',files.size,'public files; original videos, source notes, secrets and server excluded.');
