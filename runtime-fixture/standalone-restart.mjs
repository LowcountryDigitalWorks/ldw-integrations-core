import worker,{AuditObject} from './worker.mjs';
import {approvedDigest} from './manifest-fixture.mjs';
export {AuditObject};
export const testRestart={async test(_ctrl,env){
 const r=await worker.fetch(new Request('https://fixture.invalid/first',{method:'POST'}),env);
 const x=await r.json();if(r.status!==200||x.result.ok!==false||x.result.code!=='DENIED'||x.calls!==0)throw Error('restart replay not denied');
 const stub=env.AUDIT.getByName('fixture:gamma',{retry:{maxRetries:0,timeoutMs:2000}});
 for(const requestId of ['lost-admit','lost-finish']){
  if(await stub.admit({tenant:'gamma',principal:'reviewer',requestId,connector:'synthetic',revision:1,digest:approvedDigest,operation:'status'})!==false)throw Error('lost receipt state not durable');
 }
 console.log('LDW_PASS restart_persistence');
}};
