const assert = require('node:assert/strict');
const path = require('node:path');
const {chromium, webkit} = require('playwright');
const {PNG} = require('pngjs');
const readQR = require('./jsQR.js');
const base = new URL(process.env.KAPLYA_TEST_URL || 'http://127.0.0.1:8782/').origin;
const browserType = process.env.KAPLYA_TEST_WEBKIT === '1' ? webkit : chromium;

async function requestUI(page, testURL = base) {
  await page.goto(testURL);
  await page.locator('#workspace').waitFor();
}
async function layout(page) {
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), 'document must fit phone');
}
async function roomIds(page) {
  return page.locator('#systems-short button[data-id]').evaluateAll(nodes => nodes.map(n => n.dataset.id).sort());
}
async function visibleButton(page, selector) { await page.locator(selector+':visible').first().click(); }
async function openTab(page, tab) {await visibleButton(page, 'nav button[data-page="'+tab+'"]');}

(async()=>{
  const browser = await browserType.launch();
  const errors = [];
  const devices = [];
  async function phone() {
    const ctx = await browser.newContext({locale:'ru-RU',viewport:{width:360,height:800},deviceScaleFactor:1,isMobile:true,hasTouch:true});
    const p = await ctx.newPage();
    p.on('pageerror', error => errors.push(error.message));
    p.setDefaultTimeout(7500);
    devices.push(ctx);
    return p;
  }
  try {
    const a=await phone(), b=await phone();
    await Promise.all([requestUI(a),requestUI(b)]);
    await Promise.all([a.locator('#systems-short button[data-id]').first().waitFor(),b.locator('#systems-short button[data-id]').first().waitFor()]);
    const aBefore=await roomIds(a), bBefore=await roomIds(b);
    assert.equal(aBefore.length,2);
    assert.equal(bBefore.length,2);
    assert.ok(aBefore.every(id=>!bBefore.includes(id)),'distinct account IDs');
    await layout(a);
    await a.screenshot({path:path.join(__dirname,'mobile-home.png')});
    await a.locator('#systems-short button[data-id]').filter({hasText:/теплица/i}).click();
    assert.equal(await a.locator('#zone option').count(),8);
    await a.locator('#zone').selectOption({index:7});
    await a.locator('#dose').fill('40');
    await a.locator('#start').click();
    // Some releases can confirm the pending dose in a modal before sending it.
    if(await a.locator('#modal').isVisible()) {
      const approve=a.locator('#modal').getByRole('button',{name:/подтвердить|запустить|начать/i}).first();
      if(await approve.isVisible()) await approve.click();
    }
    await a.locator('#stop').waitFor();
    await a.waitForFunction(()=>Number(document.querySelector('#metric-value').textContent.trim().replace(/\s/g,'').replace(',','.'))>0,{},{timeout:5800});
    await a.screenshot({path:path.join(__dirname,'mobile-greenhouse-live.png')});
    await a.locator('#stop').click();
    await a.locator('#start').waitFor();
    await openTab(a,'history');await layout(a);
    await a.waitForFunction(()=>/останов|прерван/i.test(document.querySelector('#all-events').textContent));
    await openTab(a,'systems');await layout(a);
    await a.locator('#open-kit').click();
    await a.locator('#kit-kind').selectOption('home');
    const issued=a.waitForResponse(r=>new URL(r.url()).pathname==='/api/kits'&&r.request().method()==='POST');
    await a.locator('#kit-submit').click();
    assert.ok((await issued).ok(),'kit created');
    await a.locator('#passport-code').waitFor();
    const code=(await a.locator('#passport-code').innerText()).trim();
    const qr=a.locator('#modal-content .qr svg');
    const {width,height,data}=PNG.sync.read(await qr.screenshot());
    const decoded=readQR(new Uint8ClampedArray(data),width,height);
    assert.ok(decoded,'passport QR must decode at an actual mobile size');
    const url=new URL(decoded.data);
    assert.equal(url.origin,base);
    assert.equal(url.hash.slice(1,6),'pair=');
    assert.equal(decodeURIComponent(url.hash.slice(6)).replace(/[\s-]/g,''),code.replace(/[\s-]/g,''));
    await a.locator('#modal-close').click();
    await requestUI(b, url.href);
    await b.locator('#pair-code').waitFor();
    assert.equal((await b.locator('#pair-code').inputValue()).replace(/[\s-]/g,''),code.replace(/[\s-]/g,''));
    const claimed=b.waitForResponse(r=>new URL(r.url()).pathname==='/api/claim'&&r.request().method()==='POST');
    await b.locator('#claim-submit').click();
    assert.ok((await claimed).ok(),'first claim');
    await b.waitForFunction(()=>document.querySelectorAll('#systems-short button[data-id]').length===3);
    const bAfter=await roomIds(b);
    await a.reload();
    await a.locator('#systems-short button[data-id]').first().waitFor({state:'attached'});
    assert.deepEqual(await roomIds(a),aBefore);
    await openTab(a,'systems');await a.locator('#open-claim').click();
    await a.locator('#pair-code').fill(code);
    const repeat=a.waitForResponse(r=>new URL(r.url()).pathname==='/api/claim'&&r.request().method()==='POST');
    await a.locator('#claim-submit').click();
    assert.ok(!(await repeat).ok(),'single-use claim');
    await a.locator('#dialog-message').waitFor();await layout(a);
    await a.locator('#modal-close').click();
    await openTab(a,'overview');
    await a.locator('#systems-short button[data-id]').filter({hasText:/дом/i}).first().click();
    assert.equal(await a.locator('#zone option').count(),1);
    await a.setViewportSize({width:1280,height:850});await layout(a);
    await a.screenshot({path:path.join(__dirname,'desktop.png')});
    await a.locator('#account-open').click();
    await a.getByRole('button',{name:'Создать ключ входа'}).click();
    await a.getByRole('button',{name:'Выпустить новый ключ'}).click();
    const key=await a.locator('#account-key').innerText();
    const c=await phone(); await requestUI(c);
    await c.locator('#account-open').click();
    await c.getByRole('button',{name:'Войти по ключу'}).click();
    await c.locator('#login-key').fill(key);
    await c.locator('#login-submit').click();
    await c.getByRole('button',{name:'Открыть пульт'}).click();
    assert.deepEqual(await roomIds(c),aBefore);
    await layout(c);
    assert.deepEqual(errors,[]);
    console.log(JSON.stringify({ok:true,secure:await a.evaluate(()=>window.isSecureContext),telemetry:true,stopped:true,ownerSystems:aBefore.length,secondOwnerSystems:bAfter.length,qrDecoded:true,singleUse:true,accountRecovered:true,errors:errors.length}));
  } finally {for(const d of devices) await d.close(); await browser.close();}
})().catch(err=>{console.error(err.message);process.exitCode=1;});
