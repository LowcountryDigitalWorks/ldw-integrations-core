// Local API facade only. Actual workerd is required to qualify the runtime.
import test from 'node:test';import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';import {mkdtempSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {createStorageJournal} from '../candidate/do-journal.mjs';
import {testJsonAmbiguity} from './standalone-json.mjs';
test('portable JSON runtime handler against actual SQLite facade',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'ldw-json-fixture-'));const db=new DatabaseSync(join(dir,'db'));t.after(()=>{db.close();rmSync(dir,{recursive:true,force:true})});
 const journal=createStorageJournal({sql:{exec(q,...v){const s=db.prepare(q);const rows=s.columns().length?s.all(...v):(s.run(...v),[]);return {toArray:()=>rows}}},transactionSync(fn){db.exec('BEGIN IMMEDIATE');try{const r=fn();db.exec('COMMIT');return r}catch(e){db.exec('ROLLBACK');throw e}}});
 const env={AUDIT:{getByName(name,options){assert.equal(name,'fixture:jsonfixture');assert.deepEqual(options,{retry:{maxRetries:0,timeoutMs:2000}});return {admit:async x=>journal.admit(x),finish:async(x,s)=>journal.finish(x,s)}}}};
 await testJsonAmbiguity.test(null,env);
 assert.deepEqual(db.prepare('SELECT state,count(*) AS n FROM calls GROUP BY state ORDER BY state').all().map(x=>[x.state,x.n]),[['OK',4],['UPSTREAM_REJECTED',7]]);
 assert.deepEqual(db.prepare('SELECT event,count(*) AS n FROM audit GROUP BY event ORDER BY event').all().map(x=>[x.event,x.n]),[['INTENT',11],['OK',4],['UPSTREAM_REJECTED',7]]);
 assert.doesNotMatch(JSON.stringify(db.prepare('SELECT * FROM calls').all()),/synthetic_only|json_read/);
});
