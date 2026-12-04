// Workers storage-shaped implementation; no deployment configuration.
// The DO instance is chosen by trusted host code, not by tool arguments.
const keys=['tenant','principal','requestId','connector','revision','digest','operation'];
const ident=x=>typeof x==='string'&&/^[a-z][a-z0-9_-]{0,39}$/.test(x)&&!['constructor','prototype','__proto__'].includes(x);
const terminal=new Set(['OK','DENIED','REVOKED','UPSTREAM_REJECTED']);
function checked(x){if(!x||typeof x!=='object'||Array.isArray(x)||Object.keys(x).length!==keys.length||!keys.every(k=>Object.hasOwn(x,k))||!['tenant','principal','connector','operation'].every(k=>ident(x[k]))||typeof x.requestId!=='string'||!/^[A-Za-z0-9_-]{1,64}$/.test(x.requestId)||!Number.isSafeInteger(x.revision)||x.revision<1||typeof x.digest!=='string'||!/^[a-f0-9]{64}$/.test(x.digest))throw Error('INVALID_INTENT');return keys.map(k=>x[k]);}
export function createStorageJournal(storage){
 const sql=storage.sql;
 storage.transactionSync(()=>{
 sql.exec("CREATE TABLE IF NOT EXISTS calls(tenant TEXT NOT NULL,principal TEXT NOT NULL,requestId TEXT NOT NULL,connector TEXT NOT NULL,revision INTEGER NOT NULL,digest TEXT NOT NULL,operation TEXT NOT NULL,state TEXT NOT NULL CHECK(state IN ('INTENT','OK','DENIED','REVOKED','UPSTREAM_REJECTED')),PRIMARY KEY(tenant,principal,requestId))");
 sql.exec("CREATE TABLE IF NOT EXISTS audit(seq INTEGER PRIMARY KEY,tenant TEXT NOT NULL,principal TEXT NOT NULL,requestId TEXT NOT NULL,event TEXT NOT NULL CHECK(event IN ('INTENT','OK','DENIED','REVOKED','UPSTREAM_REJECTED')))");
 });
 const event=(v,state)=>sql.exec('INSERT INTO audit(tenant,principal,requestId,event) VALUES(?,?,?,?)',...v.slice(0,3),state);
 return Object.freeze({
 admit(x){const v=checked(x);return storage.transactionSync(()=>{const rows=sql.exec("INSERT INTO calls VALUES(?,?,?,?,?,?,?,'INTENT') ON CONFLICT(tenant,principal,requestId) DO NOTHING RETURNING state",...v).toArray();if(rows.length===0)return false;if(rows.length!==1||rows[0].state!=='INTENT')throw Error('INVALID_RECEIPT');event(v,'INTENT');return true;});},
 finish(x,state){const v=checked(x);if(!terminal.has(state))throw Error('INVALID_STATE');return storage.transactionSync(()=>{const changed=sql.exec("UPDATE calls SET state=? WHERE tenant=? AND principal=? AND requestId=? AND connector=? AND revision=? AND digest=? AND operation=? AND state='INTENT' RETURNING state",state,...v).toArray();if(changed.length!==1||changed[0].state!==state)throw Error('NOT_CURRENT');event(v,state);return true;});}
 });
}
