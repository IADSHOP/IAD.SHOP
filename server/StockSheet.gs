/**
 * Bound to the owner's existing IAD STOCK spreadsheet. Only public stock is read.
 * @OnlyCurrentDoc
 */
const IAD_STOCK_URL = 'https://iad-shop-storefront.iad-shop.workers.dev/stock';
const IAD_STOCK_COLUMNS = {
  STOCK:['商品編號','商品名稱','品牌','官網售價','可售件數','狀態','同步時間','商品分類','預定剩餘','預購剩餘','訂單保留現貨','訂單保留預定','訂單保留預購'],
  SKU:['商品編號','顏色','尺寸','可售件數','狀態','同步時間','可預定','預定剩餘','可預購','預購剩餘','訂單保留現貨','訂單保留預定','訂單保留預購'],
  'SOLD OUT':['商品編號','商品名稱','狀態','同步時間'],
  HISTORY:['時間（台灣）','商品編號','顏色','尺寸','欄位','異動前','異動後','目錄版本','紀錄鍵']
};

function setupIadStock() {
  syncIadStock();
  const prior=ScriptApp.getProjectTriggers().filter(t=>t.getHandlerFunction()==='syncIadStock');
  ScriptApp.newTrigger('syncIadStock').timeBased().everyMinutes(15).create();
  prior.forEach(t=>ScriptApp.deleteTrigger(t));
}

function syncIadStock() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return;
  const props=PropertiesService.getScriptProperties();
  try {
    const secret=props.getProperty('STOCK_SYNC_TOKEN');
    if(!secret)throw Error('缺少 STOCK_SYNC_TOKEN');
    const response=UrlFetchApp.fetch(IAD_STOCK_URL,{muteHttpExceptions:true,headers:{Authorization:'Bearer '+secret}});
    if (response.getResponseCode()!==200) throw Error('庫存服務 HTTP '+response.getResponseCode());
    const data=JSON.parse(response.getContentText());
    if (!data.ok||!data.catalogVersion||!Array.isArray(data.products)||!data.products.length) throw Error('庫存資料格式有誤');
    const book=SpreadsheetApp.getActiveSpreadsheet();
    if(!book)throw Error('請從 IAD STOCK 的擴充功能開啟此指令碼');
    const time=Utilities.formatDate(new Date(),'Asia/Taipei','yyyy-MM-dd HH:mm:ss');
    const stock=[],sku=[],sold=[];
    for (const p of data.products) {
      const no=String(p.number||p.id);
      const available=p.inventoryKnown?p.inventory.reduce((n,v)=>n+v.quantity,0):'';
      const onOrder=p.inventory.reduce((n,v)=>n+(v.onOrder||0),0),preOrder=p.inventory.reduce((n,v)=>n+(v.preOrder||0),0);
      const status=p.stockMode==='manual'?'店家人工安排':!p.inventoryKnown?'庫存待確認':p.purchasable?[available>0?'現貨':'',onOrder>0?'預訂':'',preOrder>0?'預購':''].filter(Boolean).join(' / '):available===0?'售罄':'暫停販售';
      const reserved=p.inventory.reduce((n,v)=>[n[0]+(v.reserved?.physical||0),n[1]+(v.reserved?.onOrder||0),n[2]+(v.reserved?.preOrder||0)],[0,0,0]);
      stock.push([no,p.name,p.brand||'',p.salePrice||p.price||'',available,status,time,p.category||'',onOrder,preOrder,...reserved]);
      if (status==='售罄') sold.push([no,p.name,status,time]);
      for (const color of p.colors||[]) for (const size of p.sizes||[]) {
        const variant=p.inventory.find(v=>v.color===color&&v.size===size);
        sku.push([no,color,size,variant?variant.quantity:'',!variant?'待確認':[variant.quantity>0?'現貨':'',variant.onOrder>0?'預訂':'',variant.preOrder>0?'預購':''].filter(Boolean).join(' / ')||'售罄',time,variant?.onOrder!==undefined&&(!p.supplyMode||['STOCK_AND_ORDER','ORDER_ONLY'].includes(p.supplyMode))?'是':'否',variant?.onOrder??'',variant?.preOrder!==undefined&&(!p.supplyMode||p.supplyMode==='PREORDER')?'是':'否',variant?.preOrder??'',variant?.reserved?.physical??'',variant?.reserved?.onOrder??'',variant?.reserved?.preOrder??'']);
      }
    }
    for (const p of data.retired||[]) sold.push([String(p.number),p.name,'已售出／下架',time]);
    const sheets=Object.fromEntries(Object.entries(IAD_STOCK_COLUMNS).map(([name,columns])=>[name,iadStockTab(book,name,columns)]));
    const previous=iadStockState(iadStockRows(sheets.STOCK,13),iadStockRows(sheets.SKU,13),iadStockRows(sheets['SOLD OUT'],4));
    const next=iadStockState(stock,sku,sold);
    const changes=[];
    const oldToken=JSON.stringify([...previous.entries()].sort());
    const newToken=JSON.stringify([...next.entries()].sort());
    if(oldToken!==newToken){
      const properties=PropertiesService.getScriptProperties();
      const stamp=properties.getProperty('IAD_STOCK_SYNC_ID')||Utilities.getUuid();
      properties.setProperty('IAD_STOCK_SYNC_ID',stamp);
      const history=sheets.HISTORY,last=history.getLastRow();
      const maxChanges=previous.size+next.size;
      const tail=last>1?new Set(history.getRange(Math.max(2,last-maxChanges+1),9,Math.min(maxChanges,last-1),1).getValues().flat()):new Set();
      for(const key of new Set([...previous.keys(),...next.keys()])){
        const before=previous.get(key),after=next.get(key);
        if(before===after)continue;
        const [no,color,size,field]=JSON.parse(key);
        const event=stamp+'-'+Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,key)).slice(0,16);
        if(!tail.has(event))changes.push([time,no,color,size,field,before??'',after??'',data.catalogVersion,event]);
      }
      if(changes.length){
        iadEnsureRows(history,last+changes.length);
        history.getRange(last+1,1,changes.length,9).setValues(iadSafeRows(changes));
      }
    }
    iadWriteStockRows(sheets.STOCK,stock,13);
    iadWriteStockRows(sheets.SKU,sku,13);
    iadWriteStockRows(sheets['SOLD OUT'],sold,4);
    SpreadsheetApp.flush();
    props.setProperty('IAD_STOCK_LAST_SUCCESS',time);
    props.deleteProperty('IAD_STOCK_LAST_ERROR');
    props.deleteProperty('IAD_STOCK_SYNC_ID');
  } catch(error) {
    props.setProperty('IAD_STOCK_LAST_ERROR',new Date().toISOString()+' '+String(error.message).slice(0,300));
    throw error;
  } finally { lock.releaseLock(); }
}

function iadStockState(stock,sku,sold) {
  const state=new Map();
  const put=(no,color,size,field,v)=>state.set(JSON.stringify([String(no),color,size,field]),v);
  for(const [no,name,,price,qty,status] of stock){
    put(no,'','','商品名稱',name);put(no,'','','官網售價',price);
    put(no,'','','可售件數',qty);put(no,'','','商品狀態',status);
  }
  for(const [no,color,size,qty,,,,onOrder,,preOrder,held,onHeld,preHeld] of sku){put(no,color,size,'規格庫存',qty);put(no,color,size,'預定剩餘',onOrder??'');put(no,color,size,'預購剩餘',preOrder??'');put(no,color,size,'保留現貨',held??'');put(no,color,size,'保留預定',onHeld??'');put(no,color,size,'保留預購',preHeld??'');}
  for(const [no,,status] of sold)put(no,'','','售罄清單',status);
  return state;
}

function iadStockTab(book,name,columns){
  const sheet=book.getSheetByName(name)||book.insertSheet(name);
  const existing=sheet.getLastRow()?sheet.getRange(1,1,1,columns.length).getValues()[0]:[];
  if(existing.some((value,index)=>value!==''&&value!==columns[index])){
    throw Error(name+' 已有其他欄位，請先保留原資料再重新命名該分頁。');
  }
  if(existing.length===0||existing.includes('')){
    sheet.getRange(1,1,1,columns.length).setValues([columns]).setFontWeight('bold').setBackground('#27342e').setFontColor('#ffffff').setWrap(true);
    sheet.setFrozenRows(1);
    sheet.setColumnWidths(1,columns.length,110);
    const numberColumn=name==='HISTORY'?2:1;
    sheet.getRange(2,numberColumn,sheet.getMaxRows()-1,1).setNumberFormat('@');
    if(name==='STOCK'||name==='SOLD OUT')sheet.setColumnWidth(2,250);
    if(name==='HISTORY')sheet.hideColumns(9);
  }
  return sheet;
}

function iadStockRows(sheet,width){
  const count=sheet.getLastRow()-1;
  return count>0?sheet.getRange(2,1,count,width).getValues().filter(r=>r[0]!==''):[];
}
function iadEnsureRows(sheet,count){
  if(count>sheet.getMaxRows())sheet.insertRowsAfter(sheet.getMaxRows(),count-sheet.getMaxRows());
}
function iadSafeRows(rows){
  return rows.map(row=>row.map(value=>typeof value==='string'&&/^[=+\-@]/.test(value)?"'"+value:value));
}
function iadWriteStockRows(sheet,rows,width){
  const previous=sheet.getLastRow()-1;
  if(rows.length){
    iadEnsureRows(sheet,rows.length+1);
    sheet.getRange(2,1,rows.length,width).setValues(iadSafeRows(rows));
  }
  if(previous>rows.length)sheet.getRange(rows.length+2,1,previous-rows.length,width).clearContent();
}
