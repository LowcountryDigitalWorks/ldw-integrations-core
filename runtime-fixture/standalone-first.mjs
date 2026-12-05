// Synthetic tests only; exact gateway and storage modules are unchanged.
import worker, {AuditObject} from './worker.mjs';
import {openGateway} from '../candidate/gateway.mjs';
import {manifestBytes,approvedDigest} from './manifest-fixture.mjs';
export {AuditObject};
function check(condition, message){if(!condition)throw new Error(message);}
function equal(a,b,message){check(JSON.stringify(a)===JSON.stringify(b),message);}
async function call(env,p){const r=await worker.fetch(new Request('https://fixture.invalid/'+p,{method:'POST'}),env);check(r.status===200,'fixture status');return r.json();}
export const testIntegrated={async test(_ctrl,env){
 const both=await Promise.all([call(env,'first'),call(env,'second')]);
 check(both.filter(x=>x.result.ok).length===1,'exactly one admission');
 check(both.reduce((n,x)=>n+x.calls,0)===1,'exactly one synthetic provider call');
 equal(both.find(x=>x.result.ok).result,{ok:true,data:{state:'ready'}},'projection');
 equal(await call(env,'beta'),{result:{ok:true,data:{state:'ready'}},calls:1},'tenant isolation');
 equal(await call(env,'revoked'),{result:{ok:false,code:'DENIED'},calls:0},'revocation after admission');
 console.log('LDW_PASS integrated_concurrent_projection_tenant_revocation');
}};
export const testReceiptAmbiguity={async test(_ctrl,env){
 const tenant='gamma',principal='reviewer';let calls=0;
 const stub=env.AUDIT.getByName('fixture:'+tenant,{retry:{maxRetries:0,timeoutMs:2000}});
 const build=async journal=>openGateway({manifestBytes,approvedDigest,approvedOrigin:'https://fixture.example',journal,
 grants:(tenant,principal,connector,operation)=>({tenant,principal,connector,operation,revision:1,allowed:true,credentialRef:'gamma_read'}),
 resolveCredential:ref=>({tenant,connector:'synthetic',ref,token:'synthetic_only'}),
 fetcher:()=>{calls++;return new Response('{"state":"ready"}',{headers:{'content-type':'application/json'}})}});
 const good={admit:x=>stub.admit(x),finish:(x,s)=>stub.finish(x,s)};
 const lost=await build({...good,admit:async x=>{check(await stub.admit(x)===true,'commit before simulated loss');throw Error('SIMULATED_LOST_REPLY');}});
 equal(await lost.invoke({tenant,principal},'status',{},'lost-admit'),{ok:false,code:'OUTCOME_UNKNOWN'},'uncertain admission');
 check(calls===0,'no provider after uncertain admission');
 const normal=await build(good);
 equal(await normal.invoke({tenant,principal},'status',{},'lost-admit'),{ok:false,code:'DENIED'},'committed intent blocks replay');
 check(calls===0,'no replay after uncertain admission');
 const lostFinish=await build({...good,finish:async(x,s)=>{check(await stub.finish(x,s)===true,'terminal commit before simulated loss');throw Error('SIMULATED_LOST_REPLY');}});
 equal(await lostFinish.invoke({tenant,principal},'status',{},'lost-finish'),{ok:false,code:'OUTCOME_UNKNOWN'},'uncertain terminal');
 check(calls===1,'one synthetic provider call');
 equal(await normal.invoke({tenant,principal},'status',{},'lost-finish'),{ok:false,code:'DENIED'},'committed terminal blocks replay');
 check(calls===1,'no replay after terminal loss');
 console.log('LDW_PASS simulated_receipt_loss_over_real_storage_rpc');
}};
export const testRetryOptionValidation={async test(_ctrl,env){
 let refused=false;try{env.AUDIT.getByName('invalid-retry',{retry:{maxRetries:-1,timeoutMs:2000}});}catch(e){refused=e instanceof RangeError;}
 check(refused,'negative retry option must be rejected; silent ignored options not accepted');
 console.log('LDW_PASS retry_option_negative_control');
}};

export {testJsonAmbiguity} from './standalone-json.mjs';
