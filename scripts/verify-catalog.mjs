import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {PRODUCTS,CATALOG_VERSION,RULES} from '../server/catalog.mjs';
import '../shop-settings.js';
import '../order-core.js';
import crypto from 'node:crypto';
const c={window:{}};vm.runInNewContext(fs.readFileSync('catalog.js','utf8'),c);const products=c.window.CATALOG.all;
assert.ok(products.length);assert.equal(new Set(products.map(p=>p.id)).size,products.length);
assert.deepEqual(Array.from(products,p=>p.sort),Array.from(products,p=>p.sort).sort((a,b)=>a-b));
for(const p of products){assert.equal(p.season,'all');if(p.purchasable){assert.ok(Number.isSafeInteger(p.salePrice||p.price)&&(p.salePrice||p.price)>0);assert.ok(p.stockMode==='manual'?globalThis.OrderCore.availableUnits(p,'','')>0:p.inventory.some(v=>Number.isSafeInteger(v.quantity)&&(v.quantity>0||v.onOrder>0||v.preOrder>0)));assert.equal(p.missingRequired.length,0);}for(const image of [...p.images,p.coverImage,p.cutoutImage,...(p.sizeGuideImages||[]),...(p.fitReportImages||[])].filter(Boolean))assert.ok(fs.existsSync(decodeURIComponent(image))||!!process.env.IAD_PENDING_ASSETS&&fs.existsSync(process.env.IAD_PENDING_ASSETS+'/'+decodeURIComponent(image).replace(/^\.\/商品資訊\//,'')),image);for(const variant of p.tiers||[p]){const server=PRODUCTS.find(v=>v.id===variant.id);assert.ok(server);for(const field of ['price','salePrice','inventory','colors','sizes','purchasable','stockMode','supplyMode'])assert.equal(JSON.stringify(server[field]),JSON.stringify(variant[field]),variant.id+' '+field);}}
assert.equal(JSON.stringify(RULES.shipping),JSON.stringify(globalThis.IAD_SHOP_SETTINGS.shipping));assert.equal(RULES.paymentWindowHours,globalThis.IAD_SHOP_SETTINGS.paymentWindowHours);assert.equal(RULES.schema,globalThis.IAD_SHOP_SETTINGS.orderSchemaVersion);assert.equal(crypto.createHash('sha256').update(JSON.stringify({products:PRODUCTS,rules:RULES})).digest('hex').slice(0,20),CATALOG_VERSION);const version={window:{}};vm.runInNewContext(fs.readFileSync('order-catalog-version.js','utf8'),version);assert.equal(version.window.IAD_ORDER_CATALOG_VERSION,CATALOG_VERSION);
console.log('Verified public catalog and API version:',products.length,'products,',CATALOG_VERSION);
