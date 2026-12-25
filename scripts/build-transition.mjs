import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
// Prepare a separate artifact only. Never replace the current Pages website before acceptance.
export function buildTransition(target,dest='_transition'){
if(!target||!/^https:\/\/[a-z0-9-]+\.iad-shop\.workers\.dev\/$/.test(target))throw Error('Supply the approved final HTTPS storefront root');
fs.mkdirSync(dest,{recursive:true});
const html=`<!doctype html><html lang="zh-Hant"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>IAD SHOP 新官網</title><script>const base=${JSON.stringify(target)};const url=new URL(base);const from=new URL(location.href);url.search=from.search;url.hash=from.hash;const path=from.pathname.startsWith('/IAD.SHOP/')?from.pathname.slice('/IAD.SHOP/'.length):'';const parts=path.split('/');if(parts[0]==='collections'&&['stussy','iad-originals','selected-goods','year-end-sale','all'].includes(parts[1])||['menu','my-iad','order-tracking','shopping-info','reviews'].includes(parts[0]))url.pathname='/'+path;location.replace(url.href);</script><p>IAD SHOP 已移至新官網。<a href="${target}">點此進入</a></p></html>`;
for(const file of ['index.html','404.html'])fs.writeFileSync(dest+'/'+file,html);
return html;
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){buildTransition(process.argv[2]);console.log('Prepared transition artifact: _transition (not published)');}
