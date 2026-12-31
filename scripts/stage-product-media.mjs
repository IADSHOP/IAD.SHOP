import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import sharp from 'sharp';

export async function stageProductMedia(products, target) {
 const out = path.join(target, 'assets', 'product-web');
 fs.mkdirSync(out, {recursive:true});
 const variants = {};
 const covers = new Set(products.map(product => product.coverImage || product.images[0]).filter(Boolean));
 const photos = new Set(products.flatMap(product => [...product.images, product.coverImage, product.cutoutImage]).filter(Boolean));
 const stats = [];
 for (const url of photos) {
  const original = fs.readFileSync(path.join(target, decodeURIComponent(url)));
  if (/\.svg$/i.test(url)) continue;
  const hash = createHash('sha256').update(original).digest('hex').slice(0, 20);
  const encode = async (kind, width, quality) => {
   const file = `${hash}-${kind}.webp`;
   const image = sharp(original).autoOrient().resize({width, height:width, fit:'inside', withoutEnlargement:true});
   let bytes = await image.webp({quality, effort:5}).toBuffer();
   if (kind === 'detail' && bytes.length > 350000) bytes = await image.webp({quality:82, effort:5}).toBuffer();
   fs.writeFileSync(path.join(out, file), bytes);
   return {url:'./assets/product-web/' + file, bytes:bytes.length};
  };
  const detail = await encode('detail', 1440, 88);
  const thumb = covers.has(url) ? await encode('thumb', 480, 82) : undefined;
  if (thumb) {
   // JPEG is widely accepted by link preview crawlers, including older clients.
   await sharp(original).autoOrient().resize({width:1200,height:1200,fit:'inside',withoutEnlargement:true})
    .flatten({background:'#eeeae2'}).jpeg({quality:85,mozjpeg:true}).toFile(path.join(out,hash+'-share.jpg'));
  }
  variants[url] = thumb ? [detail.url, thumb.url] : [detail.url];
  stats.push({url, original:original.length, detail:detail.bytes, ...(thumb ? {thumb:thumb.bytes} : {})});
 }
 return {variants, stats};
}
