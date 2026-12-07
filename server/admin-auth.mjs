const encoder=new TextEncoder();
const hex=bytes=>Array.from(new Uint8Array(bytes),v=>v.toString(16).padStart(2,'0')).join('');
export async function digest(value){return hex(await crypto.subtle.digest('SHA-256',encoder.encode(value)));}
async function sign(value,secret){const key=await crypto.subtle.importKey('raw',encoder.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);return hex(await crypto.subtle.sign('HMAC',key,encoder.encode(value)));}
export async function passwordMatches(value,secret){return !!secret&&typeof value==='string'&&value.length<=300&&await digest(value)===await digest(secret);}
export async function issueSession(secret,now=Date.now()){const value=String(now+8*3600000)+'.'+crypto.randomUUID();return value+'.'+await sign(value,secret);}
export async function sessionValid(cookie,secret,now=Date.now()){if(!secret)return false;const token=cookie?.match(/(?:^|;\s*)iad_admin=([^;]+)/)?.[1];if(!token)return false;const parts=token.split('.');if(parts.length!==3||!/^\d+$/.test(parts[0])||Number(parts[0])<=now||Number(parts[0])>now+8*3600000)return false;return parts[2]===await sign(parts.slice(0,2).join('.'),secret);}
export const sessionCookie=value=>'iad_admin='+value+'; Path=/admin; HttpOnly; Secure; SameSite=Strict; Max-Age=28800';
