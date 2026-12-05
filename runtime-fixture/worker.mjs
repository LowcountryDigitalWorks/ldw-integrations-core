// SYNTHETIC LOCAL TEST ONLY. No real identity, secrets, upstream, or deploy authority.
import {DurableObject} from 'cloudflare:workers';
import {createStorageJournal} from '../candidate/do-journal.mjs';
import {openGateway} from '../candidate/gateway.mjs';
import {manifestBytes,approvedDigest} from './manifest-fixture.mjs';
export class AuditObject extends DurableObject {
 #journal;
 constructor(ctx,env){super(ctx,env);this.#journal=createStorageJournal(ctx.storage)}
 admit(x){return this.#journal.admit(x)}
 finish(x,state){return this.#journal.finish(x,state)}
}
export default {async fetch(request,env){
 // No general routing or user-authentication boundary: closed fixture cases only.
 const path=new URL(request.url).pathname;
 if(request.method!=='POST'||!['/first','/second','/revoked','/beta'].includes(path))return new Response(null,{status:404});
 const tenant=path==='/beta'?'beta':'alpha';const principal='reviewer';
 const requestId=path==='/revoked'?'revoked-1':'same-1';let checks=0,calls=0;
 // Explicit zero transport retries; support must be qualified for actual runtime version.
 const stub=env.AUDIT.getByName('fixture:'+tenant,{retry:{maxRetries:0,timeoutMs:2000}});
 const g=await openGateway({manifestBytes,approvedDigest,approvedOrigin:'https://fixture.example',
 journal:{admit:x=>stub.admit(x),finish:(x,s)=>stub.finish(x,s)},
 grants:(tenant,principal,connector,operation)=>({tenant,principal,connector,operation,revision:1,allowed:path!=='/revoked'||++checks<3,credentialRef:tenant+'_read'}),
 resolveCredential:ref=>({tenant,connector:'synthetic',ref,token:'synthetic_only'}),
 fetcher:()=>{calls++;return new Response('{"state":"ready","extra":"not_returned"}',{headers:{'content-type':'application/json'}})}
 });
 const result=await g.invoke({tenant,principal},'status',{},requestId);
 return Response.json({result,calls});
}};
