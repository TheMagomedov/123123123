const assert = require('node:assert/strict');
const path = require('node:path');
const {chromium} = require('playwright');
(async()=>{
  const base = new URL(process.env.KAPLYA_TEST_URL).origin;
  const browser = await chromium.launch();
  try {
    const context=await browser.newContext({viewport:{width:360,height:800},isMobile:true,hasTouch:true,locale:'ru-RU'});
    const p=await context.newPage();await p.goto(base);
    await p.locator('#workspace').waitFor();
    assert.ok(await p.evaluate(()=>window.isSecureContext),'PWA test expects loopback or HTTPS');
    const manifest=await p.evaluate(async()=>{const l=document.querySelector('[rel=manifest]');return (await fetch(l.href)).json();});
    assert.equal(manifest.display,'standalone');
    for(const i of manifest.icons){assert.ok((await context.request.get(new URL(i.src,base).href)).ok());}
    await p.waitForFunction(()=>navigator.serviceWorker.controller, {}, {timeout:8000});
    await context.setOffline(true);
    await p.reload({waitUntil:'domcontentloaded'});
    await p.getByRole('heading',{name:'Нет связи с пультом'}).waitFor();
    assert.equal(await p.locator('#start').count(),0);
    await context.setOffline(false);
    await p.getByRole('link',{name:'Проверить связь'}).click();
    await p.locator('#workspace').waitFor();
    const cacheEntries=await p.evaluate(async()=>{const keys=await caches.keys();return (await Promise.all(keys.map(async k=>(await (await caches.open(k)).keys()).map(q=>new URL(q.url).pathname)))).flat();});
    assert.ok(cacheEntries.includes('/offline.html'));assert.ok(cacheEntries.every(s=> !s.startsWith('/api/')));
    console.log(JSON.stringify({ok:true,PWA:true,icons:manifest.icons.length,offlineView:true,noApiCaching:true,restored:true}));
  }finally{await browser.close();}
})().catch(err=>{console.error(err.message);process.exitCode=1;});
