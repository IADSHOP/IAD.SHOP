/* Search uses only the storefront catalog and its public stock metadata. */
globalThis.IADSearch=(()=>{
 const simplified={'针':'針','织':'織','卫':'衛','宽':'寬','松':'鬆','连':'連','蓝':'藍','绿':'綠','红':'紅','顶':'頂','裤':'褲','衬':'襯','夹':'夾','纤':'纖','绒':'絨','双':'雙','长':'長','号':'號','风':'風','罗':'羅','纹':'紋','线':'線','选':'選','带':'帶','包':'包','肤':'膚','色':'色'};
 const normalize=value=>String(value??'').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[\u3400-\u9fff]/g,c=>simplified[c]||c).replace(/[^\p{L}\p{N}]+/gu,' ').trim();
 const groups=[
  ['短袖','短t','t恤','tee','t shirt'],['素t','基本款'],
  ['毛帽','冷帽','針織帽','beanie','skullcap'],['帽子','帽款','headwear'],
  ['連帽','帽t','連帽衛衣','連帽上衣','hoodie','hood'],['大學t','大學衛衣','衛衣','crewneck','sweatshirt'],
  ['短版','cropped'],['寬鬆','oversized','loose fit'],
  ['星星','star'],['針織','knit'],['外套','夾克','jacket','outerwear'],
  ['黑色','黑','black'],['白色','白','white'],['灰色','灰','gray','grey'],['藍色','藍','blue'],
  ['咖啡色','咖色','咖','brown']
 ].map(g=>g.map(normalize));
 const words=value=>String(value??'').split(/[、，,\s]+/u).filter(Boolean);
 const match=(text,word)=>/^[a-z0-9 ]+$/.test(word)?new RegExp('(?:^| )'+word+'(?: |$)').test(text):text.includes(word);
 const codes=p=>[p.id,p.number,p.code,...(p.legacyIds||[]),...(String(p.nameZh||'').match(/\b[a-z]{2,}\d+\b/gi)||[])].filter(Boolean);
 function automaticTags(p){
  const names=normalize([p.name,p.nameEn,p.nameZh,p.category,p.description].filter(Boolean).join(' '));
  const tags=groups.filter(g=>g.some(w=>w.length>1&&match(names,w))).flat();
  if(match(names,'basic')&&['tee','t恤','短袖'].some(w=>match(names,w)))tags.push('素T','基本款','basic tee');
  return tags;
 }
 function create(products,collections){
  const entries=products.filter(p=>!p.testOnly&&!p.hidden&&!p.retired&&!p.archived&&!p.unlisted).map(p=>{
   const names=[p.name,p.nameEn,p.nameZh].map(normalize).filter(Boolean),ids=codes(p).map(normalize);
   const labels=[...collections.typeNavigation,...collections.definitions.filter(v=>!collections.typeNavigation.some(t=>t.slug===v.slug))]
    .filter(v=>v.slug!=='all'&&collections.includes(v.slug,p)).flatMap(v=>[v.label,v.subtitle,v.slug]);
   const fields=[names.join(' '),normalize([...automaticTags(p),...(p.searchTags||[]),...(p.liveSearchTags||[])].join(' ')),
    normalize([p.brand,p.category,...labels,...(p.colors||[]),...(p.sizes||[]),...ids].join(' ')),
    normalize([p.description,p.material,p.fit].join(' '))];
   return {p,names,ids,fields};
  });
  const lexicon=[...new Set(groups.flat().filter(w=>/^\p{Script=Han}+$/u.test(w)))].sort((a,b)=>b.length-a.length);
  function split(word){
   if(!/^\p{Script=Han}+$/u.test(word))return [word];
   const terms=[];let remaining=word;
   while(remaining){const part=lexicon.find(term=>remaining.startsWith(term));if(!part)return [word];terms.push(part);remaining=remaining.slice(part.length);}
   return terms;
  }
  return query=>{
   const normalized=normalize(query);if(!normalized)return [];
   const phrases=groups.flat().filter(word=>word.includes(' '));
   const tokens=normalized.replace(new RegExp('(?:^| )('+phrases.join('|')+')(?= |$)','g'),part=>part.replace(/\S(?:.*\S)?/,phrase=>phrase.replaceAll(' ','_'))).split(' ').map(word=>word.replaceAll('_',' '));
   const results=[];
   for(const e of entries){
    if(e.names.includes(normalized)||e.ids.includes(normalized)){results.push([0,e.p]);continue;}
    const score=term=>{
     const aliases=groups.find(g=>g.includes(term))||[];
     const field=e.fields.findIndex(text=>text.includes(term)||aliases.some(alias=>match(text,alias)));
     return field<0?Infinity:field+1;
    };
    const scores=tokens.map(term=>Math.min(score(term),Math.max(...split(term).map(score))));
    if(scores.every(Number.isFinite))results.push([e.names.some(name=>name.includes(normalized))?1:Math.max(...scores)+(scores.reduce((a,b)=>a+b,0)/scores.length)/100,e.p]);
   }
   return results.sort((a,b)=>a[0]-b[0]).map(([,p])=>p);
  };
 }
 return {create,automaticTags,words};
})();
