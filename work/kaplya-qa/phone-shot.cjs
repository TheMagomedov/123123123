const path = require('node:path');
const { chromium } = require('playwright');
(async()=>{
 const browser = await chromium.launch();
 try {
  const context = await browser.newContext({locale:'ru-RU',viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true});
  const page = await context.newPage();
  await page.goto(process.env.KAPLYA_TEST_URL);
  await page.locator('#systems-short button').filter({hasText:'Томатная теплица'}).click();
  await page.locator('#zone').selectOption({index:2});
  await page.locator('#dose').fill('100');
  await page.locator('#start').click();
  await page.locator('#stop').waitFor();
  await page.evaluate(()=>window.scrollTo(0,0));
  await page.waitForFunction(()=>Number(document.querySelector('#metric-value').textContent.trim().replace(/\s/g,'').replace(',','.'))>=66,{},{timeout:42000});
  await page.screenshot({path:path.join(__dirname,'mobile-pult.png')});
  await page.locator('#stop').click();
  console.log('390×844, DPR 2, real mobile UI with live chart.');
 } finally {await browser.close();}
})().catch(err=>{console.error(err.message);process.exitCode=1;});
