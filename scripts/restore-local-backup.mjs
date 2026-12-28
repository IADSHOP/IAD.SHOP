// Recovery rehearsal only: restores a private adminExport JSON into a NEW local SQLite file.
// Never connects to a remote API and never overwrites an existing database.
import fs from 'node:fs';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {Orders} from '../server/worker.mjs';
const input=process.argv[2],output=process.argv[3];if(!input||!output)throw Error('Usage: node scripts/restore-local-backup.mjs PRIVATE_BACKUP.json .tools/recovery/NEW.sqlite');
const target=path.resolve(output),privateRoot=path.resolve('.tools')+path.sep;
if(!target.startsWith(privateRoot)||fs.existsSync(target))throw Error('Recovery target must be a NEW file inside ignored .tools');
const raw=JSON.parse(fs.readFileSync(input,'utf8')),b=raw.backup||raw;if(b.schemaVersion!==2||!b.tables?.counter||!b.tables?.orders)throw Error('Unsupported backup');
fs.mkdirSync(path.dirname(target),{recursive:true});const db=new DatabaseSync(target),ctx={storage:{sql:{exec(q,...args){const p=db.prepare(q);if(/^\s*(SELECT|PRAGMA)/i.test(q))return {toArray:()=>p.all(...args)};p.run(...args);return {toArray:()=>[]};}}}};new Orders(ctx,{});
const allowed=['counter','orders','reports','outbox','rate','access_tokens','audit_events','admin_changes','customers','customer_orders','verified_identities','member_orders','member_reviews','product_reviews','review_display','supply_overrides'];db.exec('BEGIN');try{for(const table of allowed){const columns=db.prepare('PRAGMA table_info('+table+')').all().map(c=>c.name);if(['member_orders','member_reviews','product_reviews','review_display','supply_overrides'].includes(table)&&b.tables[table]===undefined)continue;if(!Array.isArray(b.tables[table]))throw Error('Missing backup table '+table);db.exec('DELETE FROM '+table);for(const row of b.tables[table]){const keys=Object.keys(row);if(keys.some(k=>!columns.includes(k)))throw Error('Unknown column');db.prepare('INSERT INTO '+table+' ('+keys.join(',')+') VALUES ('+keys.map(()=>'?').join(',')+')').run(...keys.map(k=>row[k]));}}db.exec('COMMIT');}catch(e){db.exec('ROLLBACK');throw e;}
if(db.prepare('PRAGMA quick_check').get().quick_check!=='ok')throw Error('Recovery integrity failed');console.log('Recovered private local snapshot. Orders:',db.prepare('SELECT COUNT(*) n FROM orders').get().n,'sequence:',db.prepare('SELECT value FROM counter').get().value);db.close();
