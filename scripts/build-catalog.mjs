import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {luckyBagOffers,makeUnifiedBag} from '../server/lucky-bag-offers.mjs';
import '../collection-config.js';
import '../search.js';
export const SOURCE_FOLDER='商品資訊';
export function normalizeOptions(value){
 const values=Array.isArray(value)?value:[String(value??'')];
 return [...new Set(values.flatMap(v=>/^ONE\s+SIZE$/i.test(String(v).trim())?['ONE SIZE']:String(v).split(/[\/／,，、;；|\n]+/).flatMap(t=>/^ONE\s+SIZE$/i.test(t.trim())?['ONE SIZE']:t.trim().split(/\s+/))).filter(v=>v&&!/^NONE$/i.test(v)))];
}
const aliases={1:['winter-06'],2:['winter-07'],3:['winter-08'],4:['winter-09'],5:['winter-11'],6:['summer-4'],9:['summer-5'],11:['summer-3']};
export const retiredProductNumbers=['011'];
const natural=(a,b)=>a.localeCompare(b,'en',{numeric:true});
export function parseSupplyText(raw,colors,sizes,inventory,warnings){
 const label=raw.match(/^[ \t]*商品類型[ \t]*[：:][ \t]*(.+)$/m)?.[1]?.trim().replace(/[ \t]/g,'').replace('＋','+').replace('預定','預訂').replace(/商品$/,'');
 if(label===undefined)return undefined;
 const modes={'預訂':'ORDER_ONLY','現貨':'STOCK','現貨+預訂':'STOCK_AND_ORDER','預購':'PREORDER'};
 if(!Object.hasOwn(modes,label)){warnings.push('商品供貨類型待確認');return undefined;}
 const mode=modes[label], rows=new Map(inventory.map(v=>[JSON.stringify([v.color,v.size]),v]));
 function update(color,size,field,value){
  const key=JSON.stringify([color,size]);
  const row=rows.get(key)||{color,size,quantity:0};
  row[field]=value;rows.set(key,row);
 }
 const lines=raw.split('\n').map(line=>line.trim());
 const heading=/^(現貨|預訂|預定|預購)[ \t]*[：:][ \t]*(.*)$/;
 const blocks=new Map();
 let active;
 for(const line of lines){
  const match=line.match(heading);
  if(match){
   active=match[1]==='預定'?'預訂':match[1];
   const block=blocks.get(active)||[];
   if(match[2])block.push(match[2]);
   blocks.set(active,block);
  }else if(line&&/^[^：:]+[：:]/.test(line)){active=undefined;}
  else if(line&&active)blocks.get(active).push(line);
 }
 const skuColors=colors.length?colors:[''],skuSizes=sizes.length?sizes:[''];
 for(const [title,field,enabled] of [['現貨','quantity',mode==='STOCK'||mode==='STOCK_AND_ORDER'],['預訂','onOrder',['STOCK_AND_ORDER','ORDER_ONLY'].includes(mode)],['預購','preOrder',mode==='PREORDER']]){
  if(!enabled)continue;
  const block=blocks.get(title);
  if(!block)continue;
  for(const line of block){
   const bulk=field!=='quantity'&&line.match(/^全色全尺寸\s*[，,、]?\s*每\s*SKU\s*(\d+)\s*件?$/i);
   if(bulk&&Number.isSafeInteger(Number(bulk[1]))){
    for(const color of skuColors)for(const size of skuSizes)update(color,size,field,Number(bulk[1]));
    continue;
   }
   const compact=skuColors.map(color=>[color,line.startsWith(color)?line.slice(color.length).trim():null]).filter(([,value])=>value!==null&&/^\d+$/.test(value)&&value.length===skuSizes.length);
   if(compact.length===1){const [color,values]=compact[0];skuSizes.forEach((size,index)=>update(color,size,field,Number(values[index])));continue;}
   const exact=skuColors.flatMap(color=>skuSizes.map(size=>({color,size,labels:[color+' '+size,color+'/'+size,skuSizes.length===1?color:'',skuColors.length===1?size:''].filter(Boolean)})));
   const entry=line.match(/^(.+?)\s*[*×x]\s*(\d+)\s*件?$/i),selected=entry&&exact.filter(v=>v.labels.includes(entry[1].trim()));
   if(selected?.length===1&&Number.isSafeInteger(Number(entry[2])))update(selected[0].color,selected[0].size,field,Number(entry[2]));
   else warnings.push(title+'規格待確認：'+line);
  }
 }
 inventory.splice(0,inventory.length,...rows.values());
 return mode;
}
const picture=/\.(jpe?g|png|webp|avif)$/i;
const guidePicture=/^s\d*\.(jpe?g|png|webp|avif)$/i;
function guideContent(text,pictures,warnings){
 const referenced=[];
 const plain=text.split('\n').filter(line=>{
  const match=line.trim().match(/^(?:請\s*)?(?:參考圖片|見圖片|看圖片|請見圖片)(?:\s*[：:]?\s*(.*))?$/);
  if(!match)return true;
  const names=match[1]?.trim().split(/[、，,／/\s]+/).filter(Boolean)||[];
  if(!names.length){referenced.push(...pictures);return false;}
  for(const name of names){
   const candidates=pictures.filter(file=>[file,path.basename(file,path.extname(file))].some(value=>value.toLowerCase()===name.toLowerCase()));
   if(candidates.length===1)referenced.push(candidates[0]);
   else warnings.push('尺寸參考圖片待確認：'+name);
  }
  return false;
 }).join('\n').trim();
 return {text:plain,images:[...new Set(referenced)]};
}
export function buildCatalog(root=process.cwd(),{includeLaunchBags=false,onlyNumbers,additionalSource}={}){
 const group=path.join(root,SOURCE_FOLDER);
 const readDirs=base=>fs.readdirSync(base,{withFileTypes:true}).filter(d=>d.isDirectory()&&/^\d{3,}(?:\s|$)/.test(d.name)&&parseInt(d.name)!==904&&!retiredProductNumbers.includes(String(parseInt(d.name)).padStart(3,'0'))).map(d=>({name:d.name,base}));
 const dirs=[...readDirs(group),...(additionalSource?readDirs(additionalSource):[])].filter(d=>!onlyNumbers||onlyNumbers.includes(parseInt(d.name))).sort((a,b)=>parseInt(a.name)-parseInt(b.name));
 const used=new Set();let previous=[];try{previous=JSON.parse(fs.readFileSync(path.join(root,'catalog.js'),'utf8').replace(/^window\.CATALOG = /,'').replace(/;\s*$/,'')).all||[];}catch{}
 const products=dirs.map(d=>{
  const sort=parseInt(d.name),number=String(sort).padStart(3,'0');
  if(used.has(sort))throw Error('Duplicate product number: '+number);used.add(sort);
  const base=path.join(d.base,d.name),entries=[];
  function collect(dir,prefix=''){for(const e of fs.readdirSync(dir,{withFileTypes:true})){const relative=prefix+e.name;if(e.isDirectory()&&e.name!=='封存')collect(path.join(dir,e.name),relative+'/');else if(e.isFile())entries.push(relative);}}collect(base);
  const notes=entries.filter(f=>/\.txt$/i.test(f)).sort(natural);
  let raw=notes.map(f=>fs.readFileSync(path.join(base,f),'utf8').replace(/^\uFEFF/,'').replace(/\r/g,'')).join('\n\n');
  const meta=entries.includes('product.json')?JSON.parse(fs.readFileSync(path.join(base,'product.json'),'utf8').replace(/^\uFEFF/,'')):{};
  const explicitType=raw.match(/^\s*(?:商品大分類|商品分類|大分類|分類)\s*[：:]\s*(\S[^\n]*)/m)?.[1]?.trim();
  const rawSupply=raw;
  if(meta.normalizedText)raw=meta.normalizedText;
  const lines=raw.split('\n').map(s=>s.trim());
  const line=key=>{const v=lines.find(s=>s.slice(0,key.length).toUpperCase()===key.toUpperCase()&&/^[：:\s$]/.test(s.slice(key.length)));return v?v.slice(key.length).replace(/^[：:\s]+/,'').trim():'';};
  const heading=/^(商品名稱|中文名稱|英文名稱|商品大分類|商品分類|大分類|分類|品牌|商品類型|現貨|預訂|預定|預購|顏色|尺寸|尺寸表|實穿報告|穿著報告|試穿報告|FIT REPORT|商品介紹|簡介|商品描述|原價|官網價|官網售價|售價|備註|搜尋標籤|材質|版型|出貨資訊|備貨資訊|庫存|內容補充)(?:[：:]|$|\s)/i;
  const section=key=>{const start=lines.findIndex(s=>new RegExp('^'+key+'[：:]?$').test(s));if(start<0)return '';let end=start+1;while(end<lines.length&&!heading.test(lines[end]))end++;return lines.slice(start+1,end).join('\n').trim();};
  const content=(...keys)=>{
   for(const key of keys){
    const start=lines.findIndex(s=>s.slice(0,key.length).toUpperCase()===key.toUpperCase()&&(!s.slice(key.length)||/^[：:\s]/.test(s.slice(key.length))));
    if(start<0)continue;
    let end=start+1;
    while(end<lines.length&&!heading.test(lines[end]))end++;
    const text=[lines[start].slice(key.length).replace(/^[：:\s]+/,''),...lines.slice(start+1,end)].join('\n').trim();
    if(text)return text;
   }
   return '';
  };
  const price=keys=>{for(const key of keys){const value=line(key);if(!value||/美金|美元|USD|日[圓元]|JPY/i.test(value))continue;const match=value.match(/(?:NT\$?|\$)?\s*([\d,]+)(?:\s*元)?/);if(match){const n=Number(match[1].replaceAll(',',''));if(Number.isSafeInteger(n)&&n>0)return n;}}return null;};
  const name=line('商品名稱')||meta.name||lines.find(s=>s&&s!=='商品')||d.name.replace(/^\d+\s*/,''),nameZh=line('中文名稱')||d.name.replace(/^\d+\s*/,''),nameEn=line('英文名稱')||name;
  const brand=line('品牌')||meta.brand||(/ST[ÜU]SSY/i.test(d.name+' '+name)?'STÜSSY':/CARHARTT\s*WIP/i.test(d.name+' '+name)?'CARHARTT WIP':/SUPREME/i.test(d.name+' '+name)?'SUPREME':/YSL|SAINT LAURENT/i.test(d.name+' '+name)?'SAINT LAURENT':/ADIDAS/i.test(d.name+' '+name)?'ADIDAS':/NIKE/i.test(d.name+' '+name)?'NIKE':'');
  let colors=normalizeOptions(line('顏色')||meta.colors);
  if(!colors.length){const header=raw.split(/(?:原價|售價|官網售價)/)[0].trim().split('\n').map(s=>s.trim()).filter(Boolean);const last=header.at(-1)||'';if(/^[\u4e00-\u9fff]{1,8}(?:綠|藍|黑|灰|粉|黃|白|棕|紫|紅|色)$/.test(last))colors=[last];}
  const sizeText=line('尺寸');
  const shoeStock=lines.map(s=>s.match(/^(?:尺寸[：:\s]+)?(US\s*\d+(?:\.\d+)?\s*[（(]\d+(?:\.\d+)?\s*cm[）)])\s*[*×x]\s*(\d+)$/i)).find(Boolean);
  const shoeSize=shoeStock?.[1];
  const sizes=shoeSize?[shoeSize]:normalizeOptions(/胸寬|衣長|厘米|公分|\d+\s*[x×]/i.test(sizeText)?'':sizeText||meta.sizes);
  let originalPrice=price(['專櫃定價','原價','售價']),salePrice=price(['官網售價','官網價']);
  if(originalPrice&&salePrice&&originalPrice<=salePrice){originalPrice=salePrice;salePrice=null;}
  const foreign=lines.find(s=>/原價.*(?:美金|美元|USD)/i.test(s));
  const referencePrice=foreign?{amount:Number(foreign.match(/[\d,]+/)?.[0].replaceAll(',','')),currency:'USD',source:foreign}:null;
  const rawSizeGuide=content('尺寸表')||section('尺寸')||lines.find(s=>/^尺寸[：:]\s*\d+.*(?:厘米|公分|cm|吋)/i.test(s))?.replace(/^尺寸[：:]\s*/,'')||(/厘米|公分/.test(sizeText)?sizeText:'')||lines.find(s=>/頭圍.*\d+\s*cm/i.test(s))||meta.sizeGuide||'';
  const description=content('商品介紹')||line('商品描述')||section('商品描述')||line('簡介')||section('簡介')||section('內容補充')||meta.description||'';
  const material=line('材質')||section('材質')||lines.find(s=>/^(小牛皮|牛皮|羊皮)$/.test(s))||meta.material||'';
  const fit=line('版型')||section('版型')||meta.fit||'',rawFitReport=content('實穿報告','穿著報告','FIT REPORT','試穿報告')||meta.fitReport||'',delivery=line('出貨資訊')||section('出貨資訊')||line('備貨資訊')||meta.delivery||'';
  const guidePictures=entries.filter(f=>!f.includes('/')&&guidePicture.test(f)).sort(natural);
  const guideWarnings=[];
  const chart=guideContent(rawSizeGuide,guidePictures,guideWarnings);
  const report=guideContent(rawFitReport,guidePictures,guideWarnings);
  if(!chart.images.length&&!report.images.length&&!guideWarnings.length)chart.images=guidePictures;
  const sizeGuide=chart.text,fitReport=report.text,remarks=content('備註');
  const found=entries.filter(f=>picture.test(f)&&!guidePicture.test(path.posix.basename(f)));
  const curated=found.filter(f=>/^\d+\.[a-z]+$/i.test(f)).sort(natural);
  const newPhotos=!curated.some(f=>/^0+\./.test(f))&&curated.some(f=>/^01\./i.test(f))&&curated.length===found.filter(f=>!f.includes('/')).length;
  const numbered=found.every(f=>/^\d+(?=[ ._-])/.test(path.posix.basename(f)));
  let files=newPhotos?curated:Array.isArray(meta.images)&&meta.images.length?meta.images.filter(f=>found.includes(f)):numbered?found.sort((a,b)=>parseInt(path.posix.basename(a))-parseInt(path.posix.basename(b))||natural(a,b)):found.sort(natural);
  if(!newPhotos&&!numbered&&!meta.images?.length){const old=previous.find(p=>p.number===number),approved=(old?.images||[]).map(f=>{try{return decodeURIComponent(f).split('/').slice(2).join('/');}catch{return '';}}).filter(f=>files.includes(f));files=[...approved,...files.filter(f=>!approved.includes(f))];}
  const asset=f=>{if(typeof f!=='string'||!entries.includes(f)||!/\.(jpe?g|png|webp|avif)$/i.test(f))throw Error('Invalid image: '+d.name+'/'+f);return './'+[SOURCE_FOLDER,d.name,...f.split('/')].map(encodeURIComponent).join('/');};
  const inventory=[];const inventoryWarnings=[];
  const stockRows=section('庫存').split('\n').filter(Boolean);if(shoeStock&&!stockRows.length)stockRows.push(shoeSize+'*'+shoeStock[2]);
  for(const row of stockRows){
   const match=row.match(/^(.+?)\s*[*×x]\s*(\d+)$/i);if(!match){inventoryWarnings.push('無法辨識庫存：'+row);continue;}
   const label=match[1].trim(),quantity=Number(match[2]);let color='',size='';if(!Number.isSafeInteger(quantity)){inventoryWarnings.push('庫存數量格式待確認：'+row);continue;}
   if(colors.length===1&&sizes.includes(label)){color=colors[0];size=label;}
   else if(sizes.length===1&&(colors.includes(label)||number==='002'&&label==='酒紅')){color=label;size=sizes[0];if(!colors.includes(color))colors.push(color);}
   else{const combinations=colors.flatMap(color=>sizes.map(size=>({color,size}))).filter(v=>[v.color+' '+v.size,v.color+'/'+v.size,v.color+' '+v.size+'碼'].includes(label));if(combinations.length===1)({color,size}=combinations[0]);}
   if(!color||!size||inventory.some(v=>v.color===color&&v.size===size)){inventoryWarnings.push('庫存規格待確認：'+row);continue;}
   inventory.push({color,size,quantity});
  }
  for(const v of meta.inventory||[]){
   if(!colors.includes(v.color)||!sizes.includes(v.size)||inventory.some(i=>i.color===v.color&&i.size===v.size)||
      ![v.quantity,v.onOrder??0,v.preOrder??0].every(n=>Number.isSafeInteger(n)&&n>=0))throw Error('Invalid structured stock: '+d.name);
   inventory.push(v);
  }
  const supplyMode=meta.kind==='lucky-bag'?undefined:parseSupplyText(rawSupply,colors,sizes,inventory,inventoryWarnings);
  const unknownVariants=colors.flatMap(color=>sizes.map(size=>({color,size}))).filter(v=>!inventory.some(s=>s.color===v.color&&s.size===v.size));
  const missingRequired=[];if(!notes.length||name===brand||name==='NIKE')missingRequired.push('完整商品名稱／商品資訊');if(!files.length)missingRequired.push('商品圖片');if(!(salePrice||originalPrice))missingRequired.push('官網售價');if(!colors.length)missingRequired.push('顏色');if(!sizes.length)missingRequired.push('購買尺寸');if(!inventory.length)missingRequired.push(stockRows.length?'庫存規格對應需確認':'明確的規格庫存數量');
  const warnings=[...inventoryWarnings,...guideWarnings];if(!newPhotos&&!numbered&&files.length&&(!meta.images?.length||!meta.inventory))warnings.push('圖片檔名未統一編號，目前依既有 metadata 或檔名自然順序；請確認主圖與順序');if(unknownVariants.length)warnings.push('部分規格庫存未提供，該規格停用購買');
  const luckyBag=meta.kind==='lucky-bag';
  const reservedOffer=luckyBagOffers.find(offer=>offer.number===number);
  if(reservedOffer&&!luckyBag)throw Error('Reserved lucky bag number: '+number);
  if(luckyBag){
   if(meta.status!=='approved')missingRequired.push('福袋上架確認');
   if(!description.trim())missingRequired.push('福袋內容');
   if(!Number.isSafeInteger(meta.pieceCount)||meta.pieceCount<1)missingRequired.push('福袋件數');
   if(unknownVariants.length||inventoryWarnings.length)missingRequired.push('完整的福袋規格庫存');
   if(reservedOffer&&(salePrice||originalPrice)!==reservedOffer.price)missingRequired.push('確認福袋售價');
  }
  const purchasable=!missingRequired.length&&inventory.some(v=>(supplyMode!=='PREORDER'&&v.quantity>0)||((!supplyMode||['STOCK_AND_ORDER','ORDER_ONLY'].includes(supplyMode))&&v.onOrder>0)||((!supplyMode||supplyMode==='PREORDER')&&v.preOrder>0));
  const productType=globalThis.IAD_COLLECTIONS.resolveProductType({kind:meta.kind,category:meta.category,name,nameZh,nameEn,description},explicitType||line('商品大分類')||line('商品分類')||line('大分類')||line('分類'));
  if(!luckyBag&&!productType)warnings.push('商品大分類待確認');
  const code=line('編號')||meta.code;
  const searchTags=[...globalThis.IADSearch.words(content('搜尋標籤')),...globalThis.IADSearch.automaticTags({name,nameEn,nameZh,category:meta.category,description})];
  return {...(code?{code}:{}),...(searchTags.length?{searchTags:[...new Set(searchTags)]}:{}),...(supplyMode?{supplyMode}:{}),...(luckyBag?{kind:'lucky-bag',pieceCount:Number.isSafeInteger(meta.pieceCount)&&meta.pieceCount>0?meta.pieceCount:null,preferenceOptions:meta.preferenceOptions||{}}:{}),...(meta.category?{category:meta.category}:{}),...(!luckyBag?{productType}:{}),id:reservedOffer?.slug||'iad-'+number,number,sort,season:'all',brand,name,nameZh,nameEn,price:originalPrice,salePrice,referencePrice,discountPercent:originalPrice&&salePrice&&salePrice<originalPrice?Math.round((1-salePrice/originalPrice)*100):null,colors,sizes,inventory,stockCount:inventory.length?inventory.reduce((n,v)=>n+v.quantity,0):null,unknownVariants,purchasable,missingRequired,warnings,description,material,fit,delivery,sizeGuide,sizeInfo:sizeGuide,fitReport,tryOn:fitReport,...(chart.images.length?{sizeGuideImages:chart.images.map(asset)}:{}),...(report.images.length?{fitReportImages:report.images.map(asset)}:{}),...(remarks?{notes:remarks}:{}),condition:lines.includes('全新品')?'全新品':'',images:files.map(asset),coverImage:files.length?asset(newPhotos?files.find(f=>/^01\./i.test(f)):files.includes(meta.coverImage)?meta.coverImage:files[0]):null,cutoutImage:found.includes(meta.cutoutImage)?asset(meta.cutoutImage):null,source:[SOURCE_FOLDER,d.name].join('/'),sourceFiles:notes,legacyIds:[...new Set([...(aliases[sort]||[]),...(meta.id?[meta.id]:[])])],missingOptional:[!description&&'商品介紹',!material&&'材質',!sizeGuide&&!chart.images.length&&'尺寸表',!fit&&'版型',!fitReport&&!report.images.length&&'試穿資訊',!delivery&&'備貨／配送說明'].filter(Boolean)};
 });
 const launchBags=includeLaunchBags?[makeUnifiedBag()]:[];
 return {all:[...products,...launchBags].sort((a,b)=>a.sort-b.sort)};
}
export function catalogAudit(catalog){
 const sourceProducts=catalog.all.filter(p=>p.source);
 const missingNumbers=Array.from({length:Math.max(0,...sourceProducts.filter(p=>!luckyBagOffers.some(offer=>offer.number===p.number)).map(p=>p.sort))},(_,i)=>i+1)
  .filter(n=>!sourceProducts.some(p=>p.sort===n)).map(n=>String(n).padStart(3,'0'));
 return {source:SOURCE_FOLDER,count:catalog.all.length,missingNumbers,products:catalog.all.map(p=>({number:p.number,name:p.name,brand:p.brand,productType:p.productType,source:p.source,sourceFiles:p.sourceFiles,images:p.images.length,coverImage:p.coverImage,price:p.price,salePrice:p.salePrice,colors:p.colors,sizes:p.sizes,inventory:p.inventory,stockMode:p.stockMode,supplyMode:p.supplyMode,purchasable:p.purchasable,missingRequired:p.missingRequired,missingOptional:p.missingOptional,warnings:p.warnings}))};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const catalog=buildCatalog(process.cwd(),{includeLaunchBags:true});fs.writeFileSync('catalog.js','window.CATALOG = '+JSON.stringify(catalog,null,2)+';\n');fs.writeFileSync('catalog-audit.json',JSON.stringify(catalogAudit(catalog),null,2)+'\n');console.log('ALL catalog:',catalog.all.length,'products; purchase-ready:',catalog.all.filter(p=>p.purchasable).length);
}
