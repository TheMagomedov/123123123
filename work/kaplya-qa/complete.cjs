const assert = require('node:assert/strict');
const {randomUUID}=require('node:crypto');
async function main(){
 const base=new URL(process.env.KAPLYA_TEST_URL).origin;
 let cookie;
 async function call(path, body) {
   const headers={'Accept':'application/json'};if(body)Object.assign(headers,{Origin:base,'Content-Type':'application/json'});if(cookie)headers.Cookie=cookie;
   const response=await fetch(base+path,{method:body?'POST':'GET',headers,body:body?JSON.stringify(body):undefined});assert.ok(response.ok,response.status);
   const fresh=response.headers.getSetCookie().at(-1);if(fresh)cookie=fresh.split(';')[0];
   return response.json();
 }
 const owner=await call('/api/session',{});const station=owner.systems.find(s=>s.kind==='greenhouse');
 const state=()=>call('/api/state').then(v=>v.systems.find(s=>s.id===station.id));
 const started=await call('/api/systems/'+station.id+'/start',{zoneId:1,target:1,version:station.version,requestId:randomUUID()});
 const run=started.systems.find(s=>s.id===station.id).active;assert.ok(run);
 const deadline=Date.now()+run.durationMs+5000;
 let snapshot, previous=0;
 while(Date.now()<deadline){
   await new Promise(resolve=>setTimeout(resolve,450));snapshot=await state();
   if(!snapshot.active)break;
   assert.ok(snapshot.active.delivered>=previous);previous=snapshot.active.delivered;
 }
 assert.equal(snapshot.active,null);
 const completed=snapshot.history.find(r=>r.id===run.id);
 assert.equal(completed.status,'completed');
 assert.ok(Math.abs(completed.delivered-1)<.05);
 assert.ok(completed.samples.length>=2);
 assert.ok(completed.samples.every((sample,i,all)=>!i||sample.value>=all[i-1].value&&sample.t>=all[i-1].t));
 console.log('Timed completion and monotonic sample stream, HTTP reload preserving final state: OK');
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
