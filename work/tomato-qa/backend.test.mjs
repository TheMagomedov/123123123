import assert from 'node:assert/strict';
import test from 'node:test';
import { spawn } from 'node:child_process';
import { cp, mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

test('локальный API, устойчивость к дублям, SQLite, автономная подача и история датчиков',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'tomato-irrigation-test-'));
  await cp(fileURLToPath(new URL('../tomato-controller',import.meta.url)),dir,{recursive:true,filter:f=>!f.endsWith('/data')});
  const socket=createServer();
  await new Promise(resolve=>socket.listen(0,'127.0.0.1',resolve));
  const port=socket.address().port;
  await new Promise(resolve=>socket.close(resolve));
  const base='http://127.0.0.1:'+port;
  let proc,auth;
  async function boot() {
    proc=spawn(process.execPath,['server.mjs'],{cwd:dir,env:{...process.env,PORT:String(port)}});
    const ready=await new Promise((resolve,reject)=>{
      let output='';
      proc.stdout.on('data',data=>{output+=data;if(output.includes('Ctrl+C'))resolve(output);});
      proc.stderr.on('data',data=>output+=data);
      proc.once('exit',code=>reject(new Error('Сервер завершился '+code+' '+output)));
    });
    auth='Basic '+Buffer.from('kaplya:'+ready.match(/Пароль: ([\w-]+)/)[1]).toString('base64');
  }
  async function stop() {
    if (proc && proc.exitCode===null && !proc.killed) {
      await new Promise(resolve=>{proc.once('exit',resolve);proc.kill();});
    }
  }
  t.after(async()=>{await stop();await rm(dir,{recursive:true,force:true});});
  async function api(action,id=randomUUID(),extra={}) {
    const req={method:action?'POST':'GET',headers:{Authorization:auth,'Content-Type':'application/json',...extra}};
    if(action) req.body=JSON.stringify({id,action});
    const res=await fetch(base+'/api/station',req);
    return [res.status,await res.json()];
  }
  await boot();
  assert.equal((await fetch(base+'/api/station')).status,401);
  assert.equal((await api({type:'stop'},randomUUID(),{Origin:'http://different.invalid'}))[0],403);
  const id=randomUUID(),action={type:'start',zoneId:1,liters:0.1};
  const dup=await Promise.all([api(action,id),api(action,id)]);
  assert.deepEqual(dup.map(([code])=>code),[200,200]);
  assert.equal(dup[1][1].state.log.filter(e=>e.type==='started').length,1);
  assert.equal((await api({type:'start',zoneId:2,liters:0.1},id))[0],409);
  // No browser or API poll drives this timed completion.
  await delay(2400);
  const external=new DatabaseSync(join(dir,'data','irrigation.sqlite'),{readOnly:true});
  const snapshot=JSON.parse(external.prepare('SELECT snapshot FROM station').get().snapshot);
  external.close();
  assert.equal(snapshot.run,null);
  assert.equal(snapshot.history[0].liters,0.1);
  const telemetry=await fetch(base+'/api/telemetry?zone=1&hours=1',{headers:{Authorization:auth}}).then(r=>r.json());
  assert.equal(telemetry.samples.at(-1).flowLpm,0);
  assert(telemetry.samples.some(s=>s.flowLpm===8));
  assert.equal((await fetch(base+'/api/telemetry?zone=9&hours=1',{headers:{Authorization:auth}})).status,400);
  const plan={type:'schedule',zoneId:2,enabled:true,times:['03:00','04:00'],liters:2};
  assert.equal((await api(plan))[0],200);
  assert.equal((await api({type:'start',zoneId:2,liters:10}))[0],200);
  await stop();
  await boot();
  const [,response]=await api(action,id);
  assert.equal(response.state.run,null);
  assert.deepEqual(response.state.zones[1].schedule.times,['03:00','04:00']);
  assert.equal(response.state.log.filter(e=>e.type==='started' && e.zoneId===1).length,1);
  assert(response.state.log.some(e=>e.type==='interrupted' && e.zoneId===2));
  const blockedId=randomUUID();
  await api({type:'fault',value:'empty'});
  const denied=await api(action,blockedId);
  assert.equal(denied[0],409);
  await api({type:'fault',value:'none'});
  assert.deepEqual(await api(action,blockedId),denied);
  assert.equal((await api())[1].state.run,null);
});
