import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {buildCatalog,normalizeOptions,catalogAudit,SOURCE_FOLDER,retiredProductNumbers} from './build-catalog.mjs';
import '../collection-config.js';
import {luckyBagOffers,makeUnifiedBag} from '../server/lucky-bag-offers.mjs';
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
test('curated photos, Chinese copy and separate size references exclude archived assets',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'iad-guides-'));
 try{
  const folder=path.join(root,SOURCE_FOLDER,'101 WORK SHIRT');
  fs.mkdirSync(path.join(folder,'封存','舊圖'),{recursive:true});
  for(const file of ['10.webp','02.PNG','01.JPG','S.JPG','s1.png','S2.jpg','S10.jpg','封存/舊圖/00.jpg','封存/假資料.txt'])fs.writeFileSync(path.join(folder,file),'fixture');
  fs.writeFileSync(path.join(folder,'商品.txt'),[
   '商品名稱：工作襯衫','品牌：IAD','分類：上衣','商品類型：現貨＋預訂','原價：498','官網價：390','顏色：黑／白','尺寸：S／M','現貨：','黑10','白01','預訂：全色全尺寸，每 SKU 50件',
   '商品介紹：工作襯衫','第二行介紹','材質：棉','尺寸表：','S 胸寬58 衣長68','參考圖片 S2、S','FIT REPORT：MODEL 170/65 穿 M','參考圖片 S1','備註：店家備註'
  ].join('\n'));
  let p=buildCatalog(root,{onlyNumbers:[101]}).all[0];
  const names=files=>files.map(file=>decodeURIComponent(file).split('/').at(-1));
  assert.deepEqual(names(p.images),['01.JPG','02.PNG','10.webp']);
  assert.equal(p.coverImage,p.images[0]);assert.deepEqual(p.sourceFiles,['商品.txt']);
  assert.deepEqual(names(p.sizeGuideImages),['S2.jpg','S.JPG']);assert.deepEqual(names(p.fitReportImages),['s1.png']);
  assert.equal(p.sizeGuide,'S 胸寬58 衣長68');assert.equal(p.fitReport,'MODEL 170/65 穿 M');
  assert.equal(p.description,'工作襯衫\n第二行介紹');assert.equal(p.notes,'店家備註');assert.equal(p.material,'棉');
  assert.equal(p.productType,'tops');assert.equal(p.supplyMode,'STOCK_AND_ORDER');assert.equal(p.price,498);assert.equal(p.salePrice,390);assert.equal(p.purchasable,true);assert.ok(p.inventory.every(v=>v.onOrder===50));
  fs.writeFileSync(path.join(folder,'商品.txt'),'商品名稱：工作襯衫\n尺寸表：參考圖片');
  p=buildCatalog(root,{onlyNumbers:[101]}).all[0];
  assert.deepEqual(names(p.sizeGuideImages),['S.JPG','s1.png','S2.jpg','S10.jpg']);assert.equal(p.fitReportImages,undefined);assert.equal(p.purchasable,false);
 }finally{assert.ok(root.startsWith(os.tmpdir()+path.sep));fs.rmSync(root,{recursive:true});}
});
test('ALL reflects real numbered folders, source assets and incomplete data',()=>{
 const c=catalog(),dirs=fs.readdirSync(SOURCE_FOLDER).filter(f=>/^\d{3,}\s/.test(f)).filter(f=>!retiredProductNumbers.includes(String(parseInt(f)).padStart(3,'0'))).sort((a,b)=>parseInt(a)-parseInt(b));
 const bag=makeUnifiedBag();
 const bagFolder=bag.source.split('/').at(-1);
 assert.deepEqual(Object.keys(c),['all']);
 assert.deepEqual(c.all.filter(p=>p.source&&p.id!==bag.id).map(p=>p.source.split('/').at(-1)).sort(),dirs.filter(d=>d!==bagFolder).sort());
 if(fs.existsSync(path.join(SOURCE_FOLDER,bagFolder)))assert.ok(fs.statSync(path.join(SOURCE_FOLDER,bagFolder)).isDirectory());
 assert.deepEqual(c.all.filter(p=>p.stockMode!=='bag-quota').map(p=>p.sort),dirs.filter(d=>d!==bagFolder).map(d=>parseInt(d)));
 assert.deepEqual(c.all.filter(p=>p.stockMode==='bag-quota'),[bag]);
 for(const p of c.all){assert.equal(p.season,'all');assert.equal(p.id,luckyBagOffers.find(o=>o.number===p.number)?.slug||(p.stockMode==='bag-quota'?makeUnifiedBag().id:null)||'iad-'+p.number);for(const file of [...p.images,p.coverImage].filter(Boolean))assert.ok(fs.existsSync(decodeURIComponent(file)));}
 const hasSourceNotes=dirs.some(d=>fs.readdirSync(path.join(SOURCE_FOLDER,d)).some(f=>/\.txt$/i.test(f)));
 if(hasSourceNotes){
  // The published snapshot may omit extra source photos and auto-generated tags.
  // Verify all published photos are still present and in the source order.
  const rebuilt=buildCatalog(process.cwd(),{includeLaunchBags:true});
  assert.deepEqual(rebuilt.all.map(p=>p.id),c.all.map(p=>p.id));
  for(const [i,published] of c.all.entries()){
   const source=rebuilt.all[i];
   assert.deepEqual(source.images.filter(image=>published.images.includes(image)),published.images,published.id+' gallery');
   for(const tag of published.searchTags||[])assert.ok(source.searchTags?.includes(tag),published.id+' '+tag);
   const normalized={...source,images:published.images};
   if(source.images.length!==published.images.length)normalized.warnings=source.warnings.filter(w=>!w.startsWith('圖片檔名未統一編號'));
   if(published.searchTags)normalized.searchTags=published.searchTags;
   else delete normalized.searchTags;
   assert.deepEqual(normalized,published,published.id);
  }
 }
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
