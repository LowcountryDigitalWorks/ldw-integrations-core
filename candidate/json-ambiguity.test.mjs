import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {openGateway,sha256} from './gateway.mjs';
const raw=await readFile(new URL('./manifest.json',import.meta.url),'utf8');
const who={tenant:'alpha',principal:'reviewer'};
async function fixture(manifestBytes=raw,body='{"state":"ready"}'){
 let dispatches=0, admissions=0;const outcomes=[];
 const config={manifestBytes,approvedDigest:await sha256(manifestBytes),approvedOrigin:'https://fixture.example',
 grants:(tenant,principal,connector,operation)=>({tenant,principal,connector,operation,revision:1,allowed:true,credentialRef:'alpha_read'}),
 resolveCredential:()=>({tenant:'alpha',connector:'synthetic',ref:'alpha_read',token:'fixture_only'}),
 fetcher:()=>{dispatches++;return new Response(body,{headers:{'content-type':'application/json'}})},
 journal:{admit:()=>{admissions++;return true},finish:(_intent,state)=>{outcomes.push(state);return true}}};
 return {config,counts:()=>({dispatches,admissions}),outcomes};
}
for(const [name,bytes] of [
 ['duplicate top-level schema',raw.replace('"schema":1','"schema":999,"schema":1')],
 ['escaped duplicate schema',raw.replace('"schema":1','"\\u0073chema":999,"schema":1')],
 ['duplicate operation method',raw.replace('"method":"GET"','"method":"POST","method":"GET"')],
 ['duplicate nested output type',raw.replace('"state":"string"','"state":"number","state":"string"')],
 ['duplicate identical value',raw.replace('"revision":1','"revision":1,"revision":1')],
 ['duplicate origin',raw.replace('"origin":"https://fixture.example"','"origin":"https://other.invalid","origin":"https://fixture.example"')]
]) test('manifest rejects '+name,async()=>{assert.notEqual(bytes,raw);const f=await fixture(bytes);await assert.rejects(openGateway(f.config));assert.deepEqual(f.counts(),{dispatches:0,admissions:0});});
for(const [name,body] of [
 ['duplicate projected key','{"state":"wrong","state":"ready"}'],
 ['escaped duplicate projected key','{"\\u0073tate":"wrong","state":"ready"}'],
 ['duplicate identical projected value','{"state":"ready","state":"ready"}'],
 ['duplicate ignored nested key','{"state":"ready","other":{"x":1,"x":2}}'],
 ['duplicate nested array-object key','{"state":"ready","other":[{"x":1,"\\u0078":2}]}'],
 ['malformed trailing content','{"state":"ready"} []'],
 ['excess nesting', '{"state":"ready","other":'+'['.repeat(33)+'0'+']'.repeat(33)+'}']
])test('upstream rejects '+name,async()=>{const f=await fixture(raw,body);const g=await openGateway(f.config);assert.deepEqual(await g.invoke(who,'status',{},'req'),{ok:false,code:'UPSTREAM_REJECTED'});assert.deepEqual(f.counts(),{dispatches:1,admissions:1});assert.deepEqual(f.outcomes,['UPSTREAM_REJECTED']);});
for(const [name,body,expected] of [
 ['same key in separate objects','{"state":"ready","other":[{"x":1},{"x":2}]}','ready'],
 ['escaped quote and structural characters',JSON.stringify({state:'quote " brace } [ backslash \\',other:{'x:y,z':'ok'}}),'quote " brace } [ backslash \\'],
 ['escaped unique key','{"\\u0073tate":"ready","other":null}','ready'],
 ['valid numbers, booleans, null and arrays','{"state":"ready","other":[-1.25e+2,true,false,null,[],{}]}','ready']
])test('accept unambiguous JSON '+name,async()=>{const f=await fixture(raw,body);const g=await openGateway(f.config);assert.deepEqual(await g.invoke(who,'status',{},'req'),{ok:true,data:{state:expected}});assert.deepEqual(f.counts(),{dispatches:1,admissions:1});assert.deepEqual(f.outcomes,['OK']);});
