import fs from 'node:fs';
import path from 'node:path';

const origin = 'https://iad-shop-storefront.iad-shop.workers.dev';

export function stageShare(products, collections, variants, target) {
 const entries = {};
 const shareProduct = product => {
  const canonical = product.tiers ? 'year-end-sale' : 'all';
  const name = product.name;
  const cover = product.coverImage || product.images[0];
  // Share stable catalog facts. Product copy can contain dated offers and availability.
  const category = collections.definitions.find(d => d.slug === product.productType);
  return {
   title: name + ' | IAD SHOP',
   description: product.tiers ? '探索 IAD SHOP 2027 福袋，選擇適合你的價位與風格。'
    : [product.brand, category?.subtitle, '在 IAD SHOP 瀏覽商品照片與詳細規格。'].filter(Boolean).join(' · '),
   image: new URL(variants[cover]?.[1]?.replace(/-thumb\.webp$/,'-share.jpg') || cover || './首頁影片/summer-poster.jpg', origin).href,
   url: origin + '/collections/' + canonical + '/products/' + encodeURIComponent(product.id),
   type: 'product',
  };
 };
 for (const category of collections.definitions) {
  const items = products.filter(product => collections.includes(category.slug, product));
  const coverProduct = items.find(product => !product.tiers) || items[0];
  const url = origin + '/collections/' + category.slug + '/grid/';
  const entry = {
   title: category.label + ' | IAD SHOP',
   description: '探索 IAD SHOP ' + (category.subtitle || category.label) + '系列與精選商品。',
   image: coverProduct ? shareProduct(coverProduct).image : new URL('./首頁影片/summer-poster.jpg', origin).href,
   url,
   type: 'website',
  };
  entries['/collections/' + category.slug] = entry;
  entries['/collections/' + category.slug + '/grid'] = entry;
  for (const product of items) {
   for (const id of [product.id, ...(product.legacyIds || [])]) {
    entries['/collections/' + category.slug + '/products/' + encodeURIComponent(id)] = shareProduct(product);
   }
  }
 }
 fs.writeFileSync(path.join(target, 'assets', 'share-catalog.json'), JSON.stringify(entries));
}
