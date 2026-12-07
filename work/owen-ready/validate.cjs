const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const {pathToFileURL} = require('node:url');
(async () => {
  const dir=path.resolve(__dirname, '../../outputs/ПР103 — первый проект');
  const viz=path.resolve(__dirname, '../../visualizations/pr103-first-cycle.html');
  const browser=await chromium.launch();
  try {
    const page=await browser.newPage({viewport:{width:320,height:780}});
    const errors=[];
    page.on('pageerror', e=>errors.push(e.message));
    await page.goto(pathToFileURL(path.join(dir,'Начать здесь.html')).href);
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    const links=await page.locator('a').evaluateAll(t=>t.map(a=>a.getAttribute('href')));
    for (const link of links) {
      if (link.startsWith('#')) assert(await page.locator(link).count());
      else if (!link.startsWith('https://')) assert(fs.existsSync(path.join(dir,link)));
    }
    const source=fs.readFileSync(path.join(dir,'DropBench.st'),'utf8');
    assert(fs.readFileSync(path.join(dir,'Промт для Codex на Windows.txt'),'utf8').endsWith(source));
    await page.setContent(fs.readFileSync(viz,'utf8'));
    for (let i=0;i<4;i++){
      await page.locator('select').selectOption({index:i});
      assert(await page.locator('[data-back]').isDisabled());
      let j=0;
      while(await page.locator('[data-next]').isEnabled()){
        await page.locator('[data-next]').click();
        assert(++j<=7);
      }
      assert(j>=3);
      await page.locator('[data-back]').click();
      assert(await page.locator('[data-next]').isEnabled());
    }
    assert.deepEqual(errors,[]);
    console.log('Mobile guide links, embedded ST and 4 interactive scenarios passed.');
  }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exit(1)});
