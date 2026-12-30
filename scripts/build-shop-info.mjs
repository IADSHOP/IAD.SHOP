import fs from 'node:fs';
import path from 'node:path';

const source='官網重要資訊';
const read=name=>fs.readFileSync(path.join(source,name+'.txt'),'utf8').replace(/^\uFEFF/,'').replace(/\r\n/g,'\n').trim();
const shippingSource=read('運費狀況');
function amount(pattern,label){
 const value=Number(shippingSource.match(pattern)?.[1]?.replaceAll(',',''));
 if(!Number.isSafeInteger(value)||value<1)throw Error('運費狀況.txt 缺少：'+label);
 return value;
}
const shipping={
 firstStoreThreshold:amount(/首(?:單|次購物).*?\$\s*([\d,]+).*?免運/,'首購門檻'),
 repeatStoreThreshold:amount(/(?:全店|全站|回購).*?\$\s*([\d,]+).*?免運/,'回購門檻'),
 fees:{STORE:amount(/店到店\s*\$?\s*([\d,]+)/,'店到店費用'),HOME:amount(/宅配(?:需)?\s*\+?\$?\s*([\d,]+)/,'宅配費用')}
};
if(shipping.repeatStoreThreshold<=shipping.firstStoreThreshold)throw Error('回購門檻必須高於首購門檻');
const lines=read('關於我們').split('\n').map(v=>v.trim()).filter(Boolean);
const links=[];
for(const [i,line] of lines.entries()){
 const match=/^(.*?)\s*(https:\/\/\S+)$/.exec(line);
 if(match)links.push({label:match[1].trim()||lines[i-1]||match[2],url:match[2]});
}
const product=read('商品葉面固定資訊');
const heading=product.match(/^NOTICE[^\n]*$/m);
if(!heading||!/^SHIPPING[^\n]*$/m.test(product))throw Error('商品葉面固定資訊.txt 缺少配送或購物須知標題');
const shippingHeading=product.match(/^SHIPPING[^\n]*$/m);
const shippingDetails=product.slice(shippingHeading.index+shippingHeading[0].length,heading.index).trim();
const content={
 about:{title:'IAD SHOP',links},
 productHeading:heading[0],productNotice:product.slice(heading.index+heading[0].length).trim(),
 luckyBagNotice:read('福袋頁面商品資訊'),
 shippingHeading:shippingHeading[0],
 shippingDetails,
 shippingNotice:`首次購物滿 NT$${shipping.firstStoreThreshold.toLocaleString('en-US')} 店到店免運\n第二次購物起，滿 NT$${shipping.repeatStoreThreshold.toLocaleString('en-US')} 店到店免運\n未滿運費 店到店 NT$${shipping.fees.STORE}\n宅配運費 NT$${shipping.fees.HOME}`
};
const settings=fs.readFileSync('shop-settings.js','utf8');
if(!/^  shipping: .*,$/m.test(settings))throw Error('Cannot locate generated shipping settings');
fs.writeFileSync('shop-settings.js',settings.replace(/^  shipping: .*,$/m,'  shipping: '+JSON.stringify(shipping)+','));
fs.writeFileSync('shop-info.js','// Generated from the four operating information files.\nglobalThis.IAD_SHOP_INFO = '+JSON.stringify(content,null,2)+';\n');
