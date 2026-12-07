const assert = require('node:assert/strict');
const fs = require('node:fs');
const { spawn } = require('node:child_process');
const path = require('node:path');
const { chromium } = require('playwright');
const source = path.join(__dirname,'Капля');
const temp = fs.mkdtempSync(path.join(__dirname,'qa-'));
fs.cpSync(source,temp,{recursive:true});
let proc, browser, auth;
const base = 'http://127.0.0.1:39581';
async function start(){
 proc = spawn(process.execPath,['server.mjs'],{cwd:temp,env:{...process.env,PORT:'39581'}});
 const text = await new Promise((resolve,reject)=>{let buf='';proc.stdout.on('data',c=>{buf+=c;if(buf.includes('Ctrl+C'))resolve(buf)});proc.on('exit',c=>reject(Error('server exit '+c)));});
 auth=text.match(/Пароль: ([\w-]+)/)[1];
}
async function stop() { if (proc&&!proc.killed) await new Promise(done=>{proc.once('exit',done);proc.kill()}) }
async function api(action,id='1234567812345678') {
 const r=await fetch(base+'/api/station',{method:action?'POST':'GET',headers:{Authorization:'Basic '+Buffer.from('kaplya:'+auth).toString('base64'),'Content-Type':'application/json'},body:action?JSON.stringify({id,action}):undefined});
 return [r.status,await r.json()];
}
(async()=>{
 await start();
 assert.equal((await fetch(base+'/api/station')).status,401);
 let x=await api({type:'start',doseMl:100});assert.equal(x[0],200);
 x=await api({type:'start',doseMl:100});assert.equal(x[1].state.log.filter(z=>z.type==='started').length,1);
 await api({type:'stop'},'aaaaaaaaaaaaaaaa');
 await api({type:'empty'},'bbbbbbbbbbbbbbbb');
 assert.equal((await api({type:'start',doseMl:100},'cccccccccccccccc'))[0],409);
 await api({type:'refill'},'dddddddddddddddd');
 await api({type:'schedule',enabled:true,time:'11:37',timeZone:'Europe/Moscow',doseMl:25},'eeeeeeeeeeeeeeee');
 await stop();await start();
 x=await api({type:'start',doseMl:100});assert.equal(x[1].state.run,null);assert.equal(x[1].state.schedule.time,'11:37');
 browser=await chromium.launch();
 const ctx=await browser.newContext({httpCredentials:{username:'kaplya',password:auth},viewport:{width:360,height:800}});
 const page=await ctx.newPage();await page.goto(base);await page.getByText('Станция синхронизирована').waitFor();
 await page.getByRole('button',{name:'Запустить полив'}).click();await page.getByRole('button',{name:'Остановить полив'}).waitFor();
 assert.equal((await api())[1].state.run.doseMl,50);
 await page.getByRole('button',{name:'Остановить полив'}).click();await page.getByRole('button',{name:'Запустить полив'}).waitFor();
 await page.getByRole('button',{name:'Журнал',exact:true}).click();
 await page.getByText('Ручной запуск · 50 мл').waitFor();
 console.log('PASS auth, mobile Chromium action and journal, dose, duplicate after restart, persisted schedule, dry protection.');
})().catch(err=>{console.error(err);process.exitCode=1}).finally(async()=>{if(browser)await browser.close();await stop();fs.rmSync(temp,{recursive:true,force:true})});
