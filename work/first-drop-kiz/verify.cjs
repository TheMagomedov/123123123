const { chromium } = require('../kaplya-2ha-plan/node_modules/playwright');
const path = require('node:path');
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
(async () => {
  const file = path.resolve('outputs/Кизляр — первая капельница.html');
  const browser = await chromium.launch();
  try {
    for (const width of [375, 860]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } });
      const errors = [];
      page.on('pageerror', err => errors.push(err.message));
      await page.goto(pathToFileURL(file).href);
      assert.equal(await page.locator('.items li').count(), 29);
      assert.equal(await page.locator('.hero img').evaluate(img=>img.naturalWidth>0), true);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth), true, 'horizontal overflow');
      assert.equal(await page.locator('a[href^="#"]').evaluateAll(links => links.every(a => document.querySelector(a.getAttribute('href')))), true);
      assert.equal(await page.locator('pre').count(), 1);
      const volume = page.getByLabel('Вода, мл, проба 1');
      await page.getByLabel('Время, с, проба 1').fill('60');
      await volume.fill('42');
      assert.match(await page.locator('#flow').innerText(), /2,52 л\/ч/);
      await volume.fill('0');
      assert.match(await page.locator('#flow').innerText(), /0 мл\/мин/);
      await volume.fill('42,5');
      await page.getByLabel('Время, с, проба 2').fill('30');
      await page.getByLabel('Вода, мл, проба 2').fill('20,5');
      assert.match(await page.locator('#flow').innerText(), /42 мл\/мин/);
      await page.reload();
      assert.equal(await volume.inputValue(), '42,5');
      await page.getByLabel('Время, с, проба 3').fill('-1');
      assert.match(await page.locator('#flow').innerText(), /незавершённые/);
      assert.deepEqual(errors, []);
      await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
      await page.screenshot({path:path.resolve('work/first-drop-kiz/check-'+width+'.png')});
      await page.close();
    }
    console.log('29 purchase rows, mobile/desktop layout, anchors, image, controller code, measurements and persistence OK');
  } finally { await browser.close(); }
})().catch(err => {console.error(err); process.exit(1);});
