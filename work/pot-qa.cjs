const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({headless:true});
 try {
 const uid='qa-'+Date.now();
 const makePage=async width=>{
  const ctx=await browser.newContext({viewport:{width,height:850},extraHTTPHeaders:{'oai-authenticated-user-id':uid}});
  const tab=await ctx.newPage(); tab.on('pageerror',e=>console.error('UI error',e.message));
  await tab.goto('http://127.0.0.1:8793/');
  await tab.getByText('Станция синхронизирована').waitFor();
  return tab;
 };
 const mobile=await makePage(375),desktop=await makePage(1280);
 assert.equal(await mobile.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 await mobile.screenshot({path:'work/pot-mobile.png',fullPage:true});
 await desktop.screenshot({path:'work/pot-desktop.png',fullPage:true});
 await mobile.getByRole('button',{name:'100 мл',exact:true}).click();
 await mobile.getByRole('button',{name:'Запустить полив'}).click();
 await desktop.getByRole('button',{name:'Остановить полив'}).waitFor();
 await desktop.getByRole('button',{name:'Остановить полив'}).click();
 await mobile.getByRole('button',{name:'Запустить полив'}).waitFor();
 await mobile.getByRole('button',{name:'Опустошить бак'}).click();
 await mobile.getByRole('button',{name:'Недостаточно воды'}).waitFor();
 assert(await mobile.getByRole('button',{name:'Недостаточно воды'}).isDisabled());
 await mobile.getByRole('button',{name:'Наполнить бак'}).click();
 await mobile.getByRole('button',{name:'Запустить полив'}).waitFor();
 await mobile.getByRole('button',{name:'Расписание',exact:true}).click();
 await mobile.locator('#enabled').check();await mobile.locator('#time').fill('16:17');
 await mobile.getByRole('button',{name:'Сохранить расписание'}).click();await mobile.getByText('Расписание сохранено.',{exact:true}).waitFor();
 await desktop.getByRole('button',{name:'Расписание',exact:true}).click();
 await desktop.getByText(/Действующее расписание.*16:17/).waitFor();
 await desktop.reload(); await desktop.getByText(/Действующее расписание.*16:17/).waitFor();
 await desktop.getByRole('button',{name:'Журнал',exact:true}).click();
 await desktop.locator('.record').filter({hasText:'Полив остановлен'}).first().waitFor();
 console.log('PASS mobile layout, manual dose, cross-device stop, dry protection, refill, schedule, persistence, history');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
