const {chromium}=require('playwright');
const assert=require('node:assert/strict');const path=require('node:path');
(async()=>{const browser=await chromium.launch();
try{const ctx=await browser.newContext({httpCredentials:{username:'kaplya',password:process.env.REAL_PROOF_PASSWORD},viewport:{width:390,height:844},isMobile:true,hasTouch:true,locale:'ru-RU'});const p=await ctx.newPage();const errors=[];p.on('pageerror',e=>errors.push(e.message));await p.goto(process.env.REAL_PROOF_URL);await p.locator('#link.up').waitFor();
await p.locator('#dose').fill('10');await p.locator('#start').click();await p.locator('#dialog button[value=start]').click();await p.locator('#boardState').filter({hasText:'Идёт полив'}).waitFor();
await p.waitForTimeout(1700);await p.screenshot({path:path.join(__dirname,'mobile-pulse.png')});
await p.locator('#stop').click();await p.locator('#last').filter({hasText:'Остановка с телефона'}).waitFor();
await p.locator('[data-tab=history]').click();assert.ok(await p.getByText('Итоговая масса не подтверждена',{exact:false}).count());
await p.locator('[data-tab=setup]').click();await p.getByText('Калибровка весов',{exact:true}).waitFor();await p.setViewportSize({width:360,height:740});for(const tab of ['water','setup','history']){await p.locator('[data-tab='+tab+']').click();assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth));}
assert.deepEqual(errors,[]);console.log('mobile Chrome OK: dose, hardware ack, actual graphic, stop, history, calibration, 360px.');}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
