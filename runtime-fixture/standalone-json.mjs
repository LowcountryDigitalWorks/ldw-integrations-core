// Exact pre1.4 JSON case vectors; portable runtime test, no node imports.
import {openGateway,sha256} from '../candidate/gateway.mjs';
import {manifestBytes as raw,approvedDigest} from './manifest-fixture.mjs';
const who={tenant:'jsonfixture',principal:'reviewer'};
function equal(a,b,name){if(JSON.stringify(a)!==JSON.stringify(b))throw new Error(name+': unexpected result');}
export const testJsonAmbiguity={async test(_ctrl,env){
  equal(await sha256(raw),approvedDigest,'exact fixture digest');
  const stub=env.AUDIT.getByName('fixture:jsonfixture',{retry:{maxRetries:0,timeoutMs:2000}});
  let index=0;
  async function fixture(manifestBytes,body){
    let dispatches=0,admissions=0;const outcomes=[];
    const config={manifestBytes,approvedDigest:await sha256(manifestBytes),approvedOrigin:'https://fixture.example',
      grants:(tenant,principal,connector,operation)=>({tenant,principal,connector,operation,revision:1,allowed:true,credentialRef:'json_read'}),
      resolveCredential:()=>({tenant:who.tenant,connector:'synthetic',ref:'json_read',token:'synthetic_only'}),
      fetcher:()=>{dispatches++;return new Response(body,{headers:{'content-type':'application/json'}})},
      journal:{admit:async x=>{admissions++;return stub.admit(x)},finish:async(x,state)=>{const receipt=await stub.finish(x,state);if(receipt===true)outcomes.push(state);return receipt}}};
    return {config,counts:()=>({dispatches,admissions}),outcomes};
  }
  for(const [name,bytes] of [
 ['duplicate top-level schema',raw.replace('"schema":1','"schema":999,"schema":1')],
 ['escaped duplicate schema',raw.replace('"schema":1','"\\u0073chema":999,"schema":1')],
 ['duplicate operation method',raw.replace('"method":"GET"','"method":"POST","method":"GET"')],
 ['duplicate nested output type',raw.replace('"state":"string"','"state":"number","state":"string"')],
 ['duplicate identical value',raw.replace('"revision":1','"revision":1,"revision":1')],
 ['duplicate origin',raw.replace('"origin":"https://fixture.example"','"origin":"https://other.invalid","origin":"https://fixture.example"')]
]){
    if(bytes===raw)throw Error('mutation missing: '+name);
    const f=await fixture(bytes,'{"state":"ready"}');let rejected=false;
    try{await openGateway(f.config)}catch{rejected=true}
    equal(rejected,true,name);equal(f.counts(),{dispatches:0,admissions:0},name);
    equal(f.outcomes,[],name);index++;console.log('LDW_JSON_PASS '+name);
  }
  for(const [name,body] of [
 ['duplicate projected key','{"state":"wrong","state":"ready"}'],
 ['escaped duplicate projected key','{"\\u0073tate":"wrong","state":"ready"}'],
 ['duplicate identical projected value','{"state":"ready","state":"ready"}'],
 ['duplicate ignored nested key','{"state":"ready","other":{"x":1,"x":2}}'],
 ['duplicate nested array-object key','{"state":"ready","other":[{"x":1,"\\u0078":2}]}'],
 ['malformed trailing content','{"state":"ready"} []'],
 ['excess nesting', '{"state":"ready","other":'+'['.repeat(33)+'0'+']'.repeat(33)+'}']
]){
    const f=await fixture(raw,body);const g=await openGateway(f.config);const id='json-'+index;
    equal(await g.invoke(who,'status',{},id),{ok:false,code:'UPSTREAM_REJECTED'},name);
    equal(f.counts(),{dispatches:1,admissions:1},name);equal(f.outcomes,['UPSTREAM_REJECTED'],name);
    equal(await g.invoke(who,'status',{},id),{ok:false,code:'DENIED'},name+' replay');
    equal(f.counts(),{dispatches:1,admissions:2},name+' replay');equal(f.outcomes,['UPSTREAM_REJECTED'],name+' replay');index++;console.log('LDW_JSON_PASS '+name);
  }
  for(const [name,body,expected] of [
 ['same key in separate objects','{"state":"ready","other":[{"x":1},{"x":2}]}','ready'],
 ['escaped quote and structural characters',JSON.stringify({state:'quote " brace } [ backslash \\',other:{'x:y,z':'ok'}}),'quote " brace } [ backslash \\'],
 ['escaped unique key','{"\\u0073tate":"ready","other":null}','ready'],
 ['valid numbers, booleans, null and arrays','{"state":"ready","other":[-1.25e+2,true,false,null,[],{}]}','ready']
]){
    const f=await fixture(raw,body);const g=await openGateway(f.config);const id='json-'+index;
    equal(await g.invoke(who,'status',{},id),{ok:true,data:{state:expected}},name);
    equal(f.counts(),{dispatches:1,admissions:1},name);equal(f.outcomes,['OK'],name);
    equal(await g.invoke(who,'status',{},id),{ok:false,code:'DENIED'},name+' replay');
    equal(f.counts(),{dispatches:1,admissions:2},name+' replay');equal(f.outcomes,['OK'],name+' replay');index++;console.log('LDW_JSON_PASS '+name);
  }
  equal(index,17,'exact case count');console.log('LDW_PASS json_ambiguity_17_cases');
}};
