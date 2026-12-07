const assert = require('node:assert/strict');
const {randomUUID} = require('node:crypto');
const base = new URL(process.env.KAPLYA_TEST_URL || 'http://127.0.0.1:8782/').origin;
function device() {
  let cookie;
  return {async json(path, data) {
    const headers={Accept:'application/json'};
    if(cookie) headers.Cookie=cookie;
    if(data!==undefined) Object.assign(headers,{'Content-Type':'application/json',Origin:base});
    const result=await fetch(base+path,{method:data===undefined?'GET':'POST',headers,body:data===undefined?undefined:JSON.stringify(data)});
    const session=result.headers.getSetCookie().at(-1);
    if(session) cookie=session.split(';')[0];
    const json=await result.json();
    return {ok:result.ok,status:result.status,data:json};
  }};
}
async function ok(client,route,data){const res=await client.json(route,data);assert.ok(res.ok,route+' '+res.status+' '+(res.data.message||''));return res.data;}
async function refused(client,route,data){const res=await client.json(route,data);assert.ok(res.status>=400&&res.status<500,'must reject '+route+' ('+res.status+')');return res;}
async function test(){
 const a=device(), b=device(), c=device();
 const [startA,startB]=await Promise.all([ok(a,'/api/session',{}),ok(b,'/api/session',{})]);
 assert.notEqual(startA.account.id,startB.account.id);
 const home=startA.systems.find(s=>s.kind==='home');
 const flow=route=>'/api/systems/'+home.id+'/'+route;
 const req={zoneId:home.zones[0].id,target:90,version:home.version,requestId:randomUUID()};
 await refused(b,flow('start'),req);
 const started=await ok(a,flow('start'),req);
 const active=started.systems.find(s=>s.id===home.id).active;
 assert.ok(active);
 const dup=await ok(a,flow('start'),req);
 assert.equal(dup.systems.find(s=>s.id===home.id).active.id,active.id);
 await refused(b,flow('stop'),{runId:active.id,requestId:randomUUID()});
 const stopped=await ok(a,flow('stop'),{runId:active.id,requestId:randomUUID()});
 const current=stopped.systems.find(s=>s.id===home.id);
 assert.equal(current.active,null);
 assert.equal(current.history.filter(r=>r.id===active.id).length,1);
 assert.equal(current.history.find(r=>r.id===active.id).status,'stopped');
 await refused(a,flow('start'),{...req,requestId:randomUUID()});
 const replay=await a.json(flow('start'),req);assert.ok(replay.status<500);
 const checkpoint=await ok(a,'/api/state');
 assert.equal(checkpoint.systems.find(s=>s.id===home.id).active,null);
 const next=await ok(a,flow('start'),{...req,version:current.version,requestId:randomUUID()});
 const nextRun=next.systems.find(s=>s.id===home.id).active;
 await a.json(flow('stop'),{runId:active.id,requestId:randomUUID()});
 assert.equal((await ok(a,'/api/state')).systems.find(s=>s.id===home.id).active.id,nextRun.id);
 await ok(a,flow('stop'),{runId:nextRun.id,requestId:randomUUID()});
 // Two genuine accounts may try to claim one test passport at the same time.
 const passport=await ok(a,'/api/kits',{kind:'greenhouse'});
 assert.ok(passport.code&&passport.expiresAt>Date.now());
 const results=await Promise.all([a.json('/api/claim',{code:passport.code}),b.json('/api/claim',{code:passport.code})]);
 assert.equal(results.filter(r=>r.ok).length,1);
 assert.equal(results.filter(r=>r.status>=400&&r.status<500).length,1);
 const [endA,endB]=await Promise.all([ok(a,'/api/state'),ok(b,'/api/state')]);
 assert.equal(endA.systems.length+endB.systems.length,5);
 assert.ok(endA.systems.every(s=>!endB.systems.some(t=>t.id===s.id)));
 if(startA.account.auth==='local'){
   const old=await ok(a,'/api/recovery',{}), fresh=await ok(a,'/api/recovery',{});
   assert.notEqual(old.key,fresh.key);
   await refused(c,'/api/login',{key:old.key});
   const restored=await ok(c,'/api/login',{key:fresh.key});
   assert.equal(restored.account.id,startA.account.id);
   assert.deepEqual(restored.systems.map(s=>s.id).sort(),endA.systems.map(s=>s.id).sort());
 }
 console.log(JSON.stringify({ok:true,perOwnerAccess:true,repeatStart:true,staleStart:true,staleStop:true,atomicClaim:true,recovery:startA.account.auth==='local'}));
}
test().catch(err=>{console.error(err.message);process.exitCode=1;});
