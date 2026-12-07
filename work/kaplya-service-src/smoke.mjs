import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { handleStations } from './stations.mjs';

const conn = new DatabaseSync(':memory:');
conn.exec('PRAGMA foreign_keys=ON');
conn.exec(readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'));
class Statement {
  constructor(sql, args=[]) {this.sql = sql; this.args = args;}
  bind(...args) {return new Statement(this.sql, args);}
  run() {return {meta:conn.prepare(this.sql).run(...this.args)};}
  first() {return conn.prepare(this.sql).get(...this.args) ?? null;}
  all() {return {results:conn.prepare(this.sql).all(...this.args)};}
}
const db = {prepare:sql=>new Statement(sql),batch(statements){
  conn.exec('BEGIN');try {const results=statements.map(x=>x.run());conn.exec('COMMIT');return results;}
  catch(e){conn.exec('ROLLBACK');throw e;}
}};
const url='https://demo.test';
async function req(p,data,jar,options,extra={}) {
  const request = new Request(url+p,{method:data===undefined?'GET':'POST',headers:{Origin:url,'Content-Type':'application/json',...(jar?.cookie?{Cookie:jar.cookie}:{}),...extra},body:data===undefined?undefined:JSON.stringify(data)});
  const res=await handleStations(request,db,options);
  const c=res.headers.get('Set-Cookie');
  if(c && jar) {assert.match(c,/HttpOnly/);assert.match(c,/Secure/);jar.cookie=c.split(';')[0];}
  return {status:res.status,json:await res.json()};
}
const A={},B={};
const a=(await req('/api/session',{},A)).json;
const b=(await req('/api/session',{},B)).json;
assert.equal(a.systems.length,2);
assert.equal(a.systems[1].zones.length,8);
assert.notEqual(a.account.id,b.account.id);
assert.equal((await req('/api/session',{},A)).json.account.id,a.account.id);
assert.equal((await req('/api/state',undefined,{})).status,401);
assert.equal((await req('/api/session',{},A,undefined,{Origin:'https://else.test'})).status,403);
const s=a.systems[0], command={zoneId:1,target:50,version:s.version,requestId:crypto.randomUUID()};
const start='/api/systems/'+s.id+'/start',stop='/api/systems/'+s.id+'/stop';
assert.equal((await req(start,command,B)).status,404);
const starts=await Promise.all([req(start,command,A),req(start,command,A)]);
assert.deepEqual(starts.map(x=>x.status),[200,200]);
const run=starts[0].json.systems[0].active;
assert.ok(run.id);
assert.equal(starts[1].json.systems[0].active.id,run.id);
assert.equal((await req(start,{...command,requestId:crypto.randomUUID()},A)).status,409);
assert.equal((await req(start,{...command,target:45},A)).status,409);
assert.equal((await req(stop,{runId:run.id,requestId:crypto.randomUUID()},B)).status,404);
// Shift the first virtual start for an immediate deterministic partial observation.
conn.prepare('UPDATE irrig_runs SET started_at=started_at-5000 WHERE id=?').run(run.id);
const stopped=await req(stop,{runId:run.id,requestId:crypto.randomUUID()},A);
const hist=stopped.json.systems[0].history[0];
assert.ok(hist.delivered>0&&hist.delivered<50);
assert.equal(hist.status,'stopped');
assert.equal((await req(start,command,A)).json.systems[0].active,null);
assert.equal((await req(start,{...command,requestId:crypto.randomUUID()},A)).status,409);
const newRun=(await req(start,{...command,version:2,requestId:crypto.randomUUID()},A)).json.systems[0].active;
assert.equal((await req(stop,{runId:run.id,requestId:crypto.randomUUID()},A)).json.systems[0].active.id,newRun.id);
conn.prepare('UPDATE irrig_runs SET started_at=started_at-60000 WHERE id=?').run(newRun.id);
const complete=(await req('/api/state',undefined,A)).json.systems[0];
assert.equal(complete.version,4);
assert.ok(complete.history[0].delivered>=50&&complete.history[0].delivered<51);
assert.equal(complete.history[0].status,'completed');
const kit=(await req('/api/kits',{kind:'greenhouse'},A)).json;
const claimed=await Promise.all([req('/api/claim',{code:kit.code},A),req('/api/claim',{code:kit.code},B)]);
assert.deepEqual(claimed.map(x=>x.status).sort(),[200,409]);
assert.equal((await req('/api/claim',{code:kit.code},A)).status,409);
const short=(await req('/api/kits',{kind:'home'},A)).json;
conn.prepare('UPDATE irrig_systems SET pairing_expires=0 WHERE owner_id IS NULL').run();
assert.equal((await req('/api/claim',{code:short.code},B)).status,409);
const recovery=(await req('/api/recovery',{},A)).json.key;
const copy={};
assert.equal((await req('/api/login',{key:recovery},copy)).json.account.id,a.account.id);
await req('/api/recovery',{},A);assert.equal((await req('/api/login',{key:recovery},{})).status,401);
const opts={subject:'site test identity'}, host=await Promise.all([req('/api/session',{}, {},opts),req('/api/session',{}, {},opts)]);
assert.equal(host[0].json.account.id,host[1].json.account.id);
assert.equal(host[0].json.systems.length,2);
assert.notEqual((await req('/api/session',{}, {},{subject:'other site identity'})).json.account.id,host[0].json.account.id);
assert.equal((await req('/api/recovery',{},A,opts)).status,403);
assert.equal((await req('/api/login',{key:'a'},B,opts)).status,403);
assert.equal((await req(start,command,A,opts)).status,404);
assert.equal((await req('/api/session',{}, {},{subject:''})).status,401);
console.log('PASS isolation / identity / CSRF / idempotence / stale starts / targeted stop / natural completion / one-time pairing / expiration / recovery / hosted first-use race.');
