import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {buildTransition} from './build-transition.mjs';
test('prepared QR transition preserves old hashes, private report capabilities, UTM and allowed category paths',()=>{
 const destination='https://iad-shop-v2-preview.iad-shop.workers.dev/';buildTransition(destination);const html=fs.readFileSync('_transition/index.html','utf8'),js=html.match(/<script>([\s\S]*?)<\/script>/)[1];
 for(const suffix of ['','?utm_source=ig#winter/winter-06','#summer/summer-3','#order=IAD-2026-1225-090&token='+'a'.repeat(64),'collections/year-end-sale/?utm_campaign=TEST']){const old=new URL('https://iadshop.github.io/IAD.SHOP/'+suffix);let redirect;vm.runInNewContext(js,{URL,location:{href:old.href,replace:v=>redirect=v}});const url=new URL(redirect);assert.equal(url.origin,new URL(destination).origin);assert.equal(url.hash,old.hash);assert.equal(url.search,old.search);if(suffix.startsWith('collections/'))assert.equal(url.pathname,'/collections/year-end-sale/');}
 assert.ok(html.includes('點此進入'));assert.equal(fs.readFileSync('_transition/404.html','utf8'),html);
});
