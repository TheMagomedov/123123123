const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const {spawn}=require('node:child_process');
const {chromium}=require('playwright');
async function main(){
  const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'tomato-proof-'));
  const copy=path.join(tmp,'station');
  await fs.cp(path.resolve(__dirname,'../tomato-controller'),copy,{recursive:true,filter:f=>path.basename(f)!=='data'});
  const port=39596, url='http://127.0.0.1:'+port;
  const proc=spawn(process.execPath,['server.mjs'],{cwd:copy,env:{...process.env,PORT:String(port)},stdio:['ignore','pipe','inherit']});
  let browser;
  try {
    const password=await new Promise((ok,fail)=>{
      let output='';
      proc.stdout.on('data',data=>{output+=data;const m=output.match(/Пароль: ([\w-]+)/);if(m)ok(m[1]);});
      proc.once('exit',code=>fail(Error('Сервер остановился: '+code)));
    });
    browser=await chromium.launch();
    const context=await browser.newContext({httpCredentials:{username:'kaplya',password},viewport:{width:390,height:844},isMobile:true,hasTouch:true,locale:'ru-RU',acceptDownloads:true});
    const page=await context.newPage(), errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.goto(url);
    await page.locator('#online.up').waitFor();
    await page.locator('#dose').fill('0.4');
    await page.locator('#start').click();
    await page.locator('#confirm button[value=start]').click();
    await page.locator('#stop').waitFor();
    await page.waitForFunction(()=>document.querySelector('#today').textContent==='0,4' && !document.querySelector('#start-form').hidden);
    await page.locator('a[href="#charts"]').click();
    await page.locator('#plot-wrap').waitFor();
    await page.locator('kaplya-trends').scrollIntoViewIfNeeded();
    await page.locator('kaplya-trends #reading').filter({hasText:'л/мин'}).waitFor();
    const t=page.locator('kaplya-trends');
    assert.ok(await t.locator('#picker').evaluate(el=>Number(el.max)>=2));
    await t.getByRole('button',{name:'Влажность'}).click();
    await t.locator('#reading').filter({hasText:'48 %'}).waitFor();
    await t.locator('#interval').selectOption('24');
    await t.locator('#status').filter({hasText:'контрольную'}).waitFor();
    await page.locator('a[href="#setup"]').click();
    await page.locator('#soil-enabled').check();
    await page.locator('#save-soil').click();
    await page.locator('[data-soil=disconnect]').click();
    await page.locator('nav a[href="#water"]').click();
    await page.waitForFunction(()=>document.querySelector('#start').disabled && /не отвечает/.test(document.body.innerText));
    await page.locator('nav a[href="#log"]').click();
    await page.locator('#journal').filter({hasText:'Полив завершён'}).waitFor();
    await page.locator('a[href="#charts"]').click();
    const receiving=page.waitForEvent('download');
    await page.locator('#export').click();
    const download=await receiving;
    const bytes=await fs.readFile(await download.path());
    assert.equal(bytes.subarray(0,3).toString('hex'),'efbbbf');
    assert.match(bytes.toString('utf8'),/0[,.]4/);
    await page.locator('#chart-source').selectOption('example');
    assert.ok(await page.locator('#export').isDisabled());
    await page.locator('#plot-wrap').waitFor();
    await page.evaluate(()=>window.scrollTo(0,0));
    await page.screenshot({path:path.join(__dirname,'mobile-chart.png')});
    await page.setViewportSize({width:360,height:740});
    for (const id of ['water','charts','plan','log','setup']){
      await page.goto(url+'/#'+id);
      await page.locator('#online.up').waitFor();
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth),'overflow '+id);
    }
    await page.setViewportSize({width:1280,height:840});
    await page.goto(url+'/#charts');
    await page.locator('#online.up').waitFor();
    await page.locator('#chart-source').selectOption('example');
    await page.locator('#plot-wrap').waitFor();
    await page.screenshot({path:path.join(__dirname,'desktop-chart.png')});
    assert.deepEqual(errors,[]);
    console.log('Passed: dose via mobile, actual chart, sensor history and window change, moisture fault, journal, empty/filled sources, phone widths, desktop, no page errors.');
  } finally {
    if(browser) await browser.close();
    if(proc.exitCode===null){const exited=new Promise(done=>proc.once('exit',done));proc.kill();await exited;}
    await fs.rm(tmp,{recursive:true,force:true});
  }
}
main().catch(e=>{console.error(e);process.exitCode=1;});
