// Derived from exact Manifest Lab v0.1; local audit-contract candidate only. No deployment entry point.
// Inputs to openGateway other than manifest bytes are trusted host configuration.
const fail = () => { throw new Error('REJECTED'); };
const plain = x => x !== null && typeof x === 'object' && Object.getPrototypeOf(x) === Object.prototype;
const shape = (x, keys) => plain(x) && Object.keys(x).length === keys.length && keys.every(k => Object.hasOwn(x,k));
const ident = x => typeof x === 'string' && /^[a-z][a-z0-9_-]{0,39}$/.test(x) && !['constructor','prototype','__proto__'].includes(x);
const freeze = x => { if (x && typeof x === 'object') { Object.values(x).forEach(freeze); Object.freeze(x); } return x; };
// JSON.parse accepts repeated object keys (last value wins). Reject ambiguity in
// every object, including ignored upstream fields, before using parsed data.
// JSON.parse validates the grammar; this bounded scanner compares decoded keys.
function parseUnambiguousJson(text){
  const parsed=JSON.parse(text);let i=0;
  const ws=()=>{while(i<text.length&&(' \t\r\n'.includes(text[i])))i++;};
  const string=()=>{const start=i;if(text[i++]!=='"')fail();while(i<text.length){const c=text[i++];if(c==='\\'){i++;continue;}if(c==='"')return text.slice(start,i);}fail();};
  const visit=(depth)=>{ws();const c=text[i];
    if(c==='{'||c==='['){if(depth>=32)fail();i++;ws();const end=c==='{'?'}':']';if(text[i]===end){i++;return;}
      const keys=c==='{'?new Set():null;
      for(;;){if(keys){ws();const key=JSON.parse(string());if(keys.has(key))fail();keys.add(key);ws();if(text[i++]!==':')fail();}
        visit(depth+1);ws();if(text[i]===end){i++;return;}if(text[i++]!==',')fail();}
    }
    if(c==='"'){string();return;}
    const start=i;while(i<text.length&&!(' \t\r\n,]}'.includes(text[i])))i++;if(i===start)fail();
  };
  visit(0);ws();if(i!==text.length)fail();return parsed;
}
export async function sha256(s) { return [...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)))].map(x=>x.toString(16).padStart(2,'0')).join(''); }
export async function openGateway({manifestBytes, approvedDigest, approvedOrigin, grants, resolveCredential, fetcher=fetch, journal, invocationTimeoutMs=2000}) {
  if(!Number.isSafeInteger(invocationTimeoutMs)||invocationTimeoutMs<20||invocationTimeoutMs>10000) fail();
  if(!journal || typeof journal.admit!=='function' || typeof journal.finish!=='function') fail();
  // The expected digest and origin are supplied from a trusted registry, never by a tool caller.
  if(typeof manifestBytes!=='string'||new TextEncoder().encode(manifestBytes).length>16384||!/^([a-f0-9]{64})$/.test(approvedDigest)||await sha256(manifestBytes)!==approvedDigest) fail();
  const m=parseUnambiguousJson(manifestBytes);
  if(!shape(m,['schema','connector','revision','origin','operations'])||m.schema!==1||!ident(m.connector)||!Number.isSafeInteger(m.revision)||m.revision<1||m.origin!==approvedOrigin) fail();
  const u=new URL(m.origin); if(u.protocol!=='https:'||u.origin!==m.origin||u.username||u.password||u.port) fail();
  if(!Array.isArray(m.operations)||m.operations.length<1||m.operations.length>20) fail();
  const ops=new Map();
  for(const op of m.operations){
    if(!shape(op,['id','method','path','argument','output'])||!ident(op.id)||ops.has(op.id)||op.method!=='GET'||!['none','id'].includes(op.argument)||typeof op.path!=='string'||op.path.length>160) fail();
    const pattern=op.argument==='id'? /^\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-]+\/\{id\}$/ : /^\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-]+$/;
    if(!pattern.test(op.path)||!plain(op.output)||Object.keys(op.output).length<1||Object.keys(op.output).length>16||Object.entries(op.output).some(([k,v])=>!ident(k)||!['string','boolean','number'].includes(v))) fail();
    ops.set(op.id,freeze(op));
  }
  freeze(m);
  // Identity object is created by the host authentication boundary; this module is not an authenticator.
  return Object.freeze({async invoke(identity, operation, args, requestId){
    const expires=performance.now()+invocationTimeoutMs;
    const deadlineError=Symbol('DEADLINE');
    const within=async(fn,until=expires)=>{
      if(performance.now()>=until) throw deadlineError;
      let t;
      try{
        const value=await Promise.race([new Promise((_,reject)=>{
          // JS timers can fire early because fractional delays are truncated. Only
          // the monotonic deadline is authoritative; rearm if not yet expired.
          const tick=()=>{const remaining=until-performance.now();if(remaining<=0)reject(deadlineError);else t=setTimeout(tick,Math.max(1,Math.ceil(remaining)));};
          tick();
        }),Promise.resolve().then(()=>{if(performance.now()>=until)throw deadlineError;return fn();})]);
        if(performance.now()>=until)throw deadlineError;
        return value;
      }finally{clearTimeout(t);}
    };
    let result='DENIED'; let response; let reader; let timer; let intent; let admitted=false; let admissionStarted=false; let admissionUncertain=false; let ac; let output; let admittedCredentialRef; let permitted;
    // requestId and identity originate at the trusted host, not MCP tool arguments.
    try {
      if(!shape(identity,['tenant','principal'])||!ident(identity.tenant)||!ident(identity.principal)||!ops.has(operation)||!plain(args)||typeof requestId!=='string'||! /^[A-Za-z0-9_-]{1,64}$/.test(requestId)) fail();
      identity=Object.freeze({tenant:identity.tenant,principal:identity.principal});
      const op=ops.get(operation);
      if(op.argument==='none'?!shape(args,[]):!shape(args,['id'])||typeof args.id!=='string'||!/^[a-zA-Z0-9_-]{1,40}$/.test(args.id)) fail();
      args=Object.freeze(op.argument==='id'?{id:args.id}:{});
      permitted=async()=>{
        const g=await within(()=>grants(identity.tenant,identity.principal,m.connector,operation));
        return shape(g,['tenant','principal','connector','operation','revision','allowed','credentialRef'])&&g.tenant===identity.tenant&&g.principal===identity.principal&&g.connector===m.connector&&g.operation===operation&&g.revision===m.revision&&g.allowed===true&&ident(g.credentialRef)?g:null;
      };
      const g=await permitted(); if(!g) fail();
      admittedCredentialRef=g.credentialRef;
      const cred=await within(()=>resolveCredential(admittedCredentialRef));
      if(!shape(cred,['tenant','connector','ref','token'])||cred.tenant!==identity.tenant||cred.connector!==m.connector||cred.ref!==admittedCredentialRef||typeof cred.token!=='string'||!/^[A-Za-z0-9._~-]{1,512}$/.test(cred.token)) fail();
      const token=cred.token;
      // Recheck after credential lookup. Does not make revocation atomic with network I/O.
      const latest=await permitted(); if(!latest||latest.credentialRef!==admittedCredentialRef) fail();
      const url=new URL(op.argument==='id'?op.path.replace('{id}',encodeURIComponent(args.id)):op.path,m.origin);
      if(url.origin!==m.origin) fail();
      intent=Object.freeze({tenant:identity.tenant,principal:identity.principal,requestId,connector:m.connector,revision:m.revision,digest:approvedDigest,operation});
      // A committed admission receipt is required before any outbound call.
      admissionStarted=true;
      const receipt=await within(()=>journal.admit(intent));
      // Only an explicit negative receipt proves admission was rejected. Any
      // transport exception or malformed receipt may conceal a committed intent.
      if(receipt===false){admissionStarted=false;fail();}
      if(receipt!==true)fail();
      admitted=true;
      // Recheck after durable admission, as the journal callback may yield.
      const dispatchGrant=await permitted(); if(!dispatchGrant||dispatchGrant.credentialRef!==admittedCredentialRef){result='REVOKED';fail();}
      ac=new AbortController(); const upstreamExpires=Math.min(expires,performance.now()+1000); const abortAtDeadline=()=>{const remaining=upstreamExpires-performance.now();if(remaining<=0)ac.abort();else timer=setTimeout(abortAtDeadline,Math.max(1,Math.ceil(remaining)));};abortAtDeadline();
      result='UPSTREAM_REJECTED';
      response=await within(()=>fetcher(url,{method:'GET',redirect:'manual',headers:{accept:'application/json',authorization:'Bearer '+token},signal:ac.signal}),upstreamExpires);
      if(response.status!==200||!/^application\/json(?:\s*;|$)/i.test(response.headers.get('content-type')||'')) fail();
      const len=response.headers.get('content-length'); if(len!==null&&(!/^\d+$/.test(len)||Number(len)>4096)) fail();
      if(!response.body) fail();
      reader=response.body.getReader();const chunks=[];let size=0;
      for(;;){const {done,value}=await within(()=>reader.read(),upstreamExpires);if(done)break;size+=value.byteLength;if(size>4096)fail();chunks.push(value);}
      const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
      const data=parseUnambiguousJson(new TextDecoder('utf-8',{fatal:true}).decode(bytes));if(!plain(data))fail();
      output={};for(const [k,t] of Object.entries(op.output)){const v=data[k];if(!Object.hasOwn(data,k)||typeof v!==t||(t==='string'&&v.length>512)||(t==='number'&&!Number.isFinite(v)))fail();output[k]=v;}
      // Never return even projected data after a known policy revocation.
      const end=await permitted();if(!end||end.credentialRef!==admittedCredentialRef){result='REVOKED';fail();}
      result='OK';
    } catch(e) { if(admissionStarted&&!admitted)admissionUncertain=true; }
    finally {clearTimeout(timer);if(ac)ac.abort();
      // Cleanup must not extend the deadline; handle late rejection without waiting.
      try{if(reader)void Promise.resolve(reader.cancel()).catch(()=>{});else if(response?.body)void Promise.resolve(response.body.cancel()).catch(()=>{});}catch{}
    }
    if(!admitted) return {ok:false,code:admissionUncertain?'OUTCOME_UNKNOWN':'DENIED'};
    if(result==='OK'){try{const latest=await permitted();if(!latest||latest.credentialRef!==admittedCredentialRef)result='REVOKED';}catch{result='REVOKED';}}
    // Commit the exact terminal disposition before releasing data. Never retry on uncertain commit.
    try{if(await within(()=>journal.finish(intent,result))!==true)return {ok:false,code:'OUTCOME_UNKNOWN'};}catch{return {ok:false,code:'OUTCOME_UNKNOWN'};}
    // The store and external call are not one transaction. A post-commit grant check
    // narrows the result-release race but cannot eliminate it.
    if(result==='OK'){try{const latest=await permitted();if(!latest||latest.credentialRef!==admittedCredentialRef)return {ok:false,code:'DENIED'};}catch{return {ok:false,code:'DENIED'};}return {ok:true,data:output};}
    return {ok:false,code:result==='UPSTREAM_REJECTED'?'UPSTREAM_REJECTED':'DENIED'};
  }});
}
