import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {buildCatalog,normalizeOptions,catalogAudit,SOURCE_FOLDER,retiredProductNumbers} from './build-catalog.mjs';
import '../collection-config.js';
import {luckyBagOffers} from '../server/lucky-bag-offers.mjs';
const catalog=()=>JSON.parse(fs.readFileSync('catalog.js','utf8').replace(/^window\.CATALOG = /,'').replace(/;\s*$/,''));
test('TXT supply declaration accepts shortcuts and separates physical counts and per-SKU quotas',async()=>{
 const {parseSupplyText}=await import('./build-catalog.mjs');
 const text='商品類型：現貨+預定\n顏色：黑／白／灰／咖\n尺寸：S／M／L\n現貨：\n黑120\n白020\n灰111\n咖001\n預訂：全色全尺寸，每 SKU 50件\n預購：全色全尺寸，每 SKU 30件';
 const inventory=[],warnings=[];
 assert.equal(parseSupplyText(text,['黑','白','灰','咖'],['S','M','L'],inventory,warnings),'STOCK_AND_ORDER');
 assert.equal(inventory.length,12);assert.deepEqual(warnings,[]);
 assert.deepEqual(inventory.slice(0,3).map(v=>v.quantity),[1,2,0]);
 assert.ok(inventory.every(v=>v.onOrder===50&&v.preOrder===undefined));
 const pre=[];
 assert.equal(parseSupplyText('商品類型：預購商品\n預購：黑 S*2',['黑'],['S','M'],pre,[]),'PREORDER');
 assert.deepEqual(pre,[{color:'黑',size:'S',quantity:0,preOrder:2}]);
});
test('ALL reflects real numbered folders, source assets and incomplete data',()=>{
 const c=catalog(),dirs=fs.readdirSync(SOURCE_FOLDER).filter(f=>/^\d{3,}\s/.test(f)).filter(f=>!retiredProductNumbers.includes(String(parseInt(f)).padStart(3,'0'))).sort((a,b)=>parseInt(a)-parseInt(b));
 assert.deepEqual(Object.keys(c),['all']);assert.deepEqual(c.all.filter(p=>p.stockMode!=='manual').map(p=>p.sort),dirs.map(d=>parseInt(d)));
 for(const p of c.all){assert.equal(p.season,'all');assert.equal(p.id,luckyBagOffers.find(o=>o.number===p.number)?.slug||'iad-'+p.number);for(const file of [...p.images,p.coverImage].filter(Boolean))assert.ok(fs.existsSync(decodeURIComponent(file)));}
 const hasSourceNotes=dirs.some(d=>fs.readdirSync(path.join(SOURCE_FOLDER,d)).some(f=>/\.txt$/i.test(f)));
 if(hasSourceNotes)assert.deepEqual(c,buildCatalog(process.cwd(),{includeLaunchBags:true}));
 for(const p of c.all){if(p.purchasable){assert.equal(p.missingRequired.length,0);assert.ok(p.stockMode==='manual'||p.inventory.some(v=>v.quantity>0||v.onOrder>0||v.preOrder>0));assert.ok((p.salePrice||p.price)>0);}if(p.referencePrice?.currency==='USD'&&!p.price)assert.equal(p.discountPercent,null);}

});
test('new folder numbers, alternate notes, zero-based images and incomplete products need no HTML changes',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'iad-all-'));
 try{
  const base=path.join(root,SOURCE_FOLDER);fs.mkdirSync(base);
  function product(folder,notes,files,meta){const dir=path.join(base,folder);fs.mkdirSync(dir);if(notes)fs.writeFileSync(path.join(dir,'商品.txt'),notes);for(const f of files){fs.mkdirSync(path.dirname(path.join(dir,f)),{recursive:true});fs.writeFileSync(path.join(dir,f),'fixture');}if(meta)fs.writeFileSync(path.join(dir,'product.json'),JSON.stringify(meta));}
  product('013 NEW BRAND','商品名稱 Future Polo\n商品分類：配件\n顏色 黑色\n尺寸 M / L\n官網售價 $900\n\n庫存:\nM*1\nL*0',['02.jpg','00.jpg','01.jpg'],{id:'winter-99',sort:1});
  product('002 Missing',null,['nested/z.webp','nested/a.webp']);
  const before=fs.readFileSync(path.join(base,'013 NEW BRAND','商品.txt'),'utf8');
  const c=buildCatalog(root);assert.deepEqual(c.all.map(p=>p.sort),[2,13]);assert.equal(c.all[1].id,'iad-013');assert.equal(c.all[1].productType,'accessories');assert.equal(c.all[1].purchasable,true);assert.equal(c.all[1].price,null);assert.equal(c.all[1].salePrice,900);assert.equal(c.all[1].discountPercent,null);assert.equal(c.all[1].stockCount,1);assert.deepEqual(c.all[1].images.map(f=>decodeURIComponent(f).split('/').at(-1)),['00.jpg','01.jpg','02.jpg']);assert.equal(c.all[0].purchasable,false);assert.equal(c.all[0].description,'');assert.equal(c.all[0].price,null);assert.ok(c.all[0].warnings.includes('商品大分類待確認'));assert.equal(fs.readFileSync(path.join(base,'013 NEW BRAND','商品.txt'),'utf8'),before);
 }finally{assert.ok(root.startsWith(os.tmpdir()+path.sep));fs.rmSync(root,{recursive:true});}
});
test('option labels retain ONE SIZE and split actual delimiters',()=>{assert.deepEqual(normalizeOptions('S / M / L'),['S','M','L']);assert.deepEqual(normalizeOptions('ONE SIZE'),['ONE SIZE']);assert.deepEqual(normalizeOptions('NONE'),[]);assert.deepEqual(normalizeOptions('黑色／白色'),['黑色','白色']);});
test('ambiguous stock never becomes a purchasable variant',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'iad-stock-'));try{const dir=path.join(root,SOURCE_FOLDER,'001 Ambiguous');fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(path.join(dir,'商品資訊.txt'),'Test\n顏色 黑色 / 白色\n尺寸 M / L\n售價$100\n庫存:\nM*2');fs.writeFileSync(path.join(dir,'01.jpg'),'fixture');const p=buildCatalog(root).all[0];assert.equal(p.purchasable,false);assert.deepEqual(p.inventory,[]);assert.ok(p.warnings.some(v=>v.includes('庫存規格待確認')));}finally{assert.ok(root.startsWith(os.tmpdir()+path.sep));fs.rmSync(root,{recursive:true});}
});
test('lucky bags require approval, contents, piece count and explicit variant stock before entering sale',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'iad-lucky-approval-'));
 try{
  const dir=path.join(root,SOURCE_FOLDER,'901 Test Lucky Bag');
  fs.mkdirSync(dir,{recursive:true});
  fs.writeFileSync(path.join(dir,'01.jpg'),'fixture');
  fs.writeFileSync(path.join(dir,'商品資訊.txt'),'商品名稱 測試福袋\n官網售價 599\n顏色 隨機\n尺寸 M / L\n庫存：\nM*1\nL*0');
  const meta={kind:'lucky-bag',status:'draft',preferenceOptions:{colorTone:['深色系']}};
  const load=()=>{
   fs.writeFileSync(path.join(dir,'product.json'),JSON.stringify(meta));
   return buildCatalog(root).all[0];
  };
  assert.equal(load().purchasable,false);
  Object.assign(meta,{status:'approved',pieceCount:2,description:'測試內容'});
  const approved=load();
  assert.equal(approved.purchasable,true);
  assert.equal(approved.id,'iad-lucky-bag-599');
  assert.equal(approved.pieceCount,2);
  assert.equal(approved.stockCount,1);
  assert.equal(IAD_COLLECTIONS.includes('year-end-sale',approved),true);
 }finally{assert.ok(root.startsWith(os.tmpdir()+path.sep));fs.rmSync(root,{recursive:true});}
});
