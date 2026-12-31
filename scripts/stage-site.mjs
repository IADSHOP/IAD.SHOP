import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {PREVIEW_BAGS,PREVIEW_CATALOG_VERSION} from '../server/preview-catalog.mjs';
import {stageProductMedia} from './stage-product-media.mjs';
import {stageShare} from './stage-share.mjs';
const root=process.cwd(),target=path.resolve(root,'_site');
if(target!==path.join(root,'_site'))throw Error('Unsafe staging path');
if(fs.existsSync(target))fs.rmSync(target,{recursive:true});fs.mkdirSync(target);
const context={window:{}};vm.runInNewContext(fs.readFileSync('catalog.js','utf8'),context);
const preview=process.argv.includes('--preview');
if(preview)context.window.CATALOG.all=[...context.window.CATALOG.all.filter(p=>!PREVIEW_BAGS.some(bag=>bag.id===p.id)),...PREVIEW_BAGS];
const files=new Set(['index.html','search.js','style.css','app.js','member-ui.js','catalog.js','commerce.js','commerce.css','checkout-config.js','shop-settings.js','shop-info.js','collection-config.js','attribution.js','privacy-config.js','order-core.js','order-api.js','order-catalog-version.js','.nojekyll','首頁影片/summer-web.mp4','首頁影片/winter-web.mp4','首頁影片/summer-poster.jpg','首頁影片/winter-poster.jpg','assets/payment/line-pay.jpg','assets/menu/lucky-bag.svg']);
vm.runInNewContext(fs.readFileSync('collection-config.js','utf8'),context);
const menuImage=context.IAD_COLLECTIONS.menu.campaign.image;
if(menuImage&&!menuImage.startsWith('https://')){
 const file=decodeURIComponent(menuImage.replace(/^\.\//,''));
 if(!/^assets\/menu\/[a-z0-9 _-]+\.(png|jpe?g|webp|avif|svg)$/i.test(file))throw Error('Campaign image must be a supported file in assets/menu/ or an HTTPS URL');
 files.add(file);
}
for(const p of context.window.CATALOG.all)for(const file of [...p.images,p.coverImage,p.cutoutImage,...(p.sizeGuideImages||[]),...(p.fitReportImages||[])].filter(Boolean))files.add(decodeURIComponent(file).replace(/^\.\//,''));
for(const file of files){if(file.split(/[/\\]/).includes('封存'))throw Error('Archived asset cannot be deployed');const original=path.resolve(root,file);const source=fs.existsSync(original)?original:path.resolve(process.env.IAD_PENDING_ASSETS||root,file.replace(/^商品資訊\//,""));if(!source.startsWith(root+path.sep))throw Error('Invalid public asset');const actual=fs.realpathSync(source);if(!actual.startsWith(root+path.sep)||actual.split(path.sep).includes('封存'))throw Error('Archived or external asset cannot be deployed');const dest=path.join(target,file);fs.mkdirSync(path.dirname(dest),{recursive:true});fs.copyFileSync(source,dest);}
console.log('Pages staged:',files.size,'public files; original videos, source notes, secrets and server excluded.');

if(process.argv.includes('--storefront'))fs.appendFileSync(path.join(target,'checkout-config.js'),`\nwindow.IAD_CHECKOUT_CONFIG=Object.freeze({...window.IAD_CHECKOUT_CONFIG,orderApiUrl:location.origin+'/orders'});\n`);

if(process.argv.includes('--storefront')&&!preview){
 const {variants,stats}=await stageProductMedia(context.window.CATALOG.all,target);
 fs.appendFileSync(path.join(target,'catalog.js'),'window.IAD_PRODUCT_MEDIA = '+JSON.stringify(variants)+';\n');
 stageShare(context.window.CATALOG.all,context.IAD_COLLECTIONS,variants,target);
 console.log('WebP derivatives:',stats.length,'details,',stats.filter(v=>v.thumb).length,'thumbnails');
}

if(preview){
 fs.writeFileSync(path.join(target,'catalog.js'),'window.CATALOG = '+JSON.stringify(context.window.CATALOG)+';\n');
 fs.writeFileSync(path.join(target,'order-catalog-version.js'),'window.IAD_ORDER_CATALOG_VERSION = '+JSON.stringify(PREVIEW_CATALOG_VERSION)+';\n');
 const config=path.join(target,'checkout-config.js');fs.appendFileSync(config,`\nwindow.IAD_CHECKOUT_CONFIG=Object.freeze({...window.IAD_CHECKOUT_CONFIG,orderApiUrl:location.origin+'/orders',previewMode:true,disableActualPayments:true});\n`);const html=path.join(target,'index.html');let content=fs.readFileSync(html,'utf8');content=content.replace('<body>','<body><div class="preview-banner">TEST / 2.0 測試站 · 請勿付款或輸入真實個資</div>');fs.writeFileSync(html,content);fs.writeFileSync(path.join(target,'robots.txt'),'User-agent: *\nDisallow: /\n');fs.writeFileSync(path.join(target,'_headers'),'/*\n  X-Robots-Tag: noindex, nofollow\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: strict-origin-when-cross-origin\n');}
