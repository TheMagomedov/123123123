const assert = require('node:assert/strict');
const fs = require('node:fs');
const {spawn} = require('node:child_process');
const path = require('node:path');
const {DatabaseSync} = require('node:sqlite');
const {chromium} = require('playwright');
const source = path.join(__dirname, 'Капля');
const temp = fs.mkdtempSync(path.join(__dirname, 'climate-qa-'));
fs.cpSync(source, temp, {recursive:true});
const dbFile = path.join(temp,'data','station.sqlite');
const base='http://127.0.0.1:39582';
let proc, password, browser;
async function start() {
  proc=spawn(process.execPath,['server.mjs'],{cwd:temp,env:{...process.env,PORT:'39582'}});
  const banner = await new Promise((resolve,reject)=>{
    let output='';
    proc.stdout.on('data', chunk=>{output+=chunk;if(output.includes('Ctrl+C'))resolve(output)});
    proc.on('exit',code=>reject(Error('server exit '+code)));
  });
  password=banner.match(/Пароль: ([\w-]+)/)[1];
}
async function stop() {
  if(proc&&!proc.killed) await new Promise(done=>{proc.once('exit',done);proc.kill()});
}
async function request(action,id=crypto.randomUUID()) {
  const headers={Authorization:'Basic '+Buffer.from('kaplya:'+password).toString('base64'),'Content-Type':'application/json'};
  const response=await fetch(base+'/api/station',{method:action?'POST':'GET',headers,body:action?JSON.stringify({id,action}):undefined});
  return {status:response.status, data:await response.json()};
}
(async()=>{
  const {createState,command}=await import('../pot-x86/Капля/engine.mjs');
  const now=Date.now();
  const old=createState(now);
  command(old,{type:'schedule',enabled:false,doseMl:45,time:'16:18',timeZone:'Europe/Moscow'},now);
  command(old,{type:'start',doseMl:150},now);
  fs.mkdirSync(path.dirname(dbFile));
  const db=new DatabaseSync(dbFile);
  db.exec('CREATE TABLE station(id INTEGER PRIMARY KEY CHECK(id=1), snapshot TEXT NOT NULL)');
  const previousID='old-command-seen-0123';
  db.prepare('INSERT INTO station VALUES(1,?)').run(JSON.stringify({state:old,ids:[previousID]}));
  db.close();
  await start();
  const migrated=(await request()).data.state;
  assert.equal(migrated.run.doseMl,150);
  assert.equal(migrated.schedule.time,'16:18');
  assert.equal(migrated.log[0].text,old.log[0].text);
  assert.equal(migrated.climate.temperatureC,26);
  assert.equal((await request({type:'empty'},previousID)).data.state.tankMl>0,true);
  await request({type:'stop'});
  const tempSet=celsius=>request({type:'airTemperature',celsius});
  assert.equal((await tempSet('29')).status,409);
  assert.equal((await tempSet(27.9)).data.state.climate.fanOn,false);
  assert.equal((await tempSet(28)).data.state.climate.fanOn,true);
  assert.equal((await tempSet(25.1)).data.state.climate.fanOn,true);
  assert.equal((await tempSet(25)).data.state.climate.fanOn,false);
  const errors=[];
  browser=await chromium.launch();
  async function tab(width){
    const page=await (await browser.newContext({httpCredentials:{username:'kaplya',password},viewport:{width,height:844},isMobile:width<600,hasTouch:width<600})).newPage();
    page.on('pageerror',err=>errors.push(err.message));
    await page.goto(base+'/#climate');
    await page.getByText('Датчик на связи',{exact:true}).waitFor();
    return page;
  }
  const phone=await tab(390), pc=await tab(1280);
  const air=(page,name)=>page.getByRole('button',{name:name+' °C',exact:true});
  async function state(page,expect){await page.locator('#fanState').filter({hasText:new RegExp('^'+expect+'$')}).waitFor()}
  await air(phone,29).click();await state(phone,'Включён');await state(pc,'Включён');
  await air(phone,26).click();await phone.locator('#airTemperature').filter({hasText:'26'}).waitFor();await state(phone,'Включён');
  await air(phone,24).click();await state(phone,'Выключен');
  await air(phone,26).click();await phone.locator('#airTemperature').filter({hasText:'26'}).waitFor();await state(phone,'Выключен');
  await air(phone,29).click();await state(phone,'Включён');
  assert.equal(await phone.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await phone.screenshot({path:path.join(__dirname,'climate-normal.png'),fullPage:true});
  await phone.getByRole('button',{name:'Отключить датчик'}).click();await state(phone,'Выключен');
  await pc.getByText('Обрыв датчика',{exact:true}).waitFor();
  assert.equal(await phone.locator('#airTemperature').innerText(),'—');
  assert.equal(await air(phone,29).isDisabled(),true);
  assert.equal((await tempSet(24)).status,409);
  const count=(await request()).data.state.log.length;
  await request({type:'airSensor',online:false});
  assert.equal((await request()).data.state.log.length,count);
  await phone.getByRole('button',{name:'Восстановить датчик'}).click();await state(phone,'Включён');
  await phone.getByRole('button',{name:'Журнал',exact:true}).click();
  await phone.getByText('Авария · обрыв датчика воздуха').waitFor();
  await phone.getByText('Вентилятор выключен · обрыв датчика').waitFor();
  await phone.getByText('Связь с датчиком воздуха восстановлена').waitFor();
  for(const name of ['Обзор','Расписание','Журнал','Климат']){
    await phone.getByRole('button',{name,exact:true}).click();
    assert.equal(await phone.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  }
  assert.deepEqual(errors,[]);
  await browser.close();browser=null;await stop();await start();
  const reread=(await request()).data.state;
  assert.deepEqual(reread.climate,{temperatureC:29,sensorOnline:true,fanOn:true});
  assert.equal(reread.schedule.time,'16:18');
  console.log('PASS old SQLite upgrade and ids, persistence, invalid values, boundary hysteresis, dry simulations, 390px mobile with 4 tabs, desktop sync, sensor/alarm/recovery and preserved irrigation.');
})().catch(err=>{console.error(err);process.exitCode=1}).finally(async()=>{if(browser)await browser.close();await stop();fs.rmSync(temp,{recursive:true,force:true})});
