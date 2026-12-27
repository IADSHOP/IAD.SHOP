// Gmail notification relay only: no SpreadsheetApp, no order storage here.
// Set RELAY_SECRET in Script Properties. Deploy as Me / Anyone.
function doPost(e) {
 const respond=value=>ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);
 let lock;
 try {
  const p=JSON.parse(e.postData.contents),props=PropertiesService.getScriptProperties(),secret=props.getProperty('RELAY_SECRET');
  if(!secret||p.secret!==secret)return respond({ok:false});
  const otp=p.kind==='member-code';
  const buyer=/^IAD-\d{4}-\d{4}-\d+-(?:new-1|buyer-(?:paid|shipped|cancelled))$/.test(p.key);
  const email=v=>typeof v==='string'&&v.length<=254&&/^[\w.!#$%&'*+/=?^`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(v);
  if(otp){
   if(props.getProperty('MEMBER_MAIL_ENABLED')!=='true'||!/^otp-[a-f0-9-]{36}$/.test(p.key)||!/^\d{8}$/.test(p.code)||typeof p.to!=='string'||p.to.length>254||!/^[\w.!#$%&'*+/=?^`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(p.to))return respond({ok:false});
  }else if(buyer){if(props.getProperty('BUYER_EMAIL_ENABLED')!=='true')return respond({ok:false});}
  else if(!/^IAD-\d{4}-\d{4}-\d+-(new-0|report)$/.test(p.key))return respond({ok:false});
  const m=p.message;
  // Only mail the shop. Buyer emails stay disabled until an approved sender exists.
  if(!otp&&(!m||(buyer?!email(m.to):m.to!=='iad.og.2022@gmail.com')||typeof m.subject!=='string'||m.subject.length>200||typeof m.text!=='string'||m.text.length>30000))return respond({ok:false});
  lock=LockService.getScriptLock();if(!lock.tryLock(10000))return respond({ok:false});
  const key='sent:'+p.key;
  if(props.getProperty(key))return respond({ok:true});
  const stored=props.getProperties();Object.keys(stored).filter(k=>k.startsWith('sent:')&&Number(stored[k])<Date.now()-172800000).forEach(k=>props.deleteProperty(k));
  const quota=MailApp.getRemainingDailyQuota();
  if(otp){
   const now=Date.now(),recent=Object.keys(stored).filter(k=>k.startsWith('sent:otp-')&&Number(stored[k])>now-86400000);
   if(quota<=30||recent.length>=20)return respond({ok:false});
   MailApp.sendEmail({to:p.to,subject:'IAD SHOP｜Email 驗證碼',body:'您的驗證碼是 '+p.code+'，10 分鐘內有效。請勿分享。如果您沒有要求驗證，可以忽略這封信。',name:'IAD SHOP'});
  }else{
   if(quota<1||buyer&&quota<=30)return respond({ok:false});
   MailApp.sendEmail({to:m.to,subject:m.subject,body:m.text,htmlBody:m.html||m.text,name:'IAD SHOP'});
  }
  props.setProperty(key,String(Date.now()));return respond({ok:true});
 } catch (_) {return respond({ok:false});} finally {if(lock)lock.releaseLock();}
}
function authorizeMail(){MailApp.getRemainingDailyQuota();}
function doGet(){return ContentService.createTextOutput('IAD SHOP Gmail relay');}
