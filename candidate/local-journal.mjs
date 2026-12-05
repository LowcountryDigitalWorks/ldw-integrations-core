// Node-only local qualification adapter. Not a Workers/D1/DO implementation.
import {DatabaseSync} from 'node:sqlite';
const fields=['tenant','principal','requestId','connector','revision','digest','operation'];
const values=x=>fields.map(k=>x[k]);
export class LocalJournal {
  constructor(path){
    this.db=new DatabaseSync(path);this.db.exec(`PRAGMA synchronous=FULL; PRAGMA busy_timeout=30;
      CREATE TABLE IF NOT EXISTS calls(tenant TEXT NOT NULL,principal TEXT NOT NULL,requestId TEXT NOT NULL,connector TEXT NOT NULL,revision INTEGER NOT NULL,digest TEXT NOT NULL,operation TEXT NOT NULL,state TEXT NOT NULL CHECK(state IN ('INTENT','OK','DENIED','REVOKED','UPSTREAM_REJECTED','UNKNOWN')),PRIMARY KEY(tenant,principal,requestId));
      CREATE TABLE IF NOT EXISTS audit(seq INTEGER PRIMARY KEY,tenant TEXT NOT NULL,principal TEXT NOT NULL,requestId TEXT NOT NULL,event TEXT NOT NULL CHECK(event IN ('INTENT','OK','DENIED','REVOKED','UPSTREAM_REJECTED','UNKNOWN')));`);
  }
  tx(fn){this.db.exec('BEGIN IMMEDIATE');try{const value=fn();this.db.exec('COMMIT');return value;}catch(e){try{this.db.exec('ROLLBACK');}catch{}throw e;}}
  event(x,event){this.db.prepare('INSERT INTO audit(tenant,principal,requestId,event) VALUES(?,?,?,?)').run(x.tenant,x.principal,x.requestId,event);}
  admit(x){return this.tx(()=>{const r=this.db.prepare("INSERT INTO calls VALUES(?,?,?,?,?,?,?,'INTENT') ON CONFLICT(tenant,principal,requestId) DO NOTHING").run(...values(x));if(r.changes===0)return false;if(r.changes!==1)throw Error('INVALID_RECEIPT');this.event(x,'INTENT');return true;});}
  finish(x,state){if(!['OK','DENIED','REVOKED','UPSTREAM_REJECTED'].includes(state))throw Error('BAD_STATE');return this.tx(()=>{const result=this.db.prepare("UPDATE calls SET state=? WHERE tenant=? AND principal=? AND requestId=? AND connector=? AND revision=? AND digest=? AND operation=? AND state='INTENT'").run(state,...values(x));if(result.changes!==1)throw Error('NOT_CURRENT');this.event(x,state);return true;});}
  // Offline recovery fixture only. Caller must independently prove there are no active executors.
  recoverQuiescent(){return this.tx(()=>{const rows=this.db.prepare("SELECT tenant,principal,requestId FROM calls WHERE state='INTENT'").all();for(const x of rows){this.db.prepare("UPDATE calls SET state='UNKNOWN' WHERE tenant=? AND principal=? AND requestId=? AND state='INTENT'").run(x.tenant,x.principal,x.requestId);this.event(x,'UNKNOWN');}return rows.length;});}
  close(){this.db.close();}
}
