const {chromium}=require('playwright');
const http=require('node:http'),fs=require('node:fs/promises'),p=require('node:path');
const assert=require('node:assert/strict');
const root=p.resolve('work/kaplya-front-src'),q=p.resolve('work/kaplya-front-check');
const assets={'/assets/home.jpg':p.resolve('outputs/Капля-комплектации/01-Дом/Фото/01-Самотёк-в-сборе.jpg'),'/assets/greenhouse.jpg':p.resolve('outputs/Капля-комплектации/02-Теплицы/Фото/11-Масштаб-двух-гектаров.jpg'),'/assets/qrcode.js':p.resolve('work/kaplya-front-extra/assets/qrcode.js')};
const systems=['home','greenhouse'].map((kind,i)=>({kind,name:i?'Теплица':'Дом',id:kind,version:1,zones:Array.from({length:i?8:1},(_,j)=>({id:j+1,name:j===0&&!i?'Томат':'Зона '+(j+1)})),unit:i?'л':'мл',limits:{min:i?1:10,max:i?2500:120,step:1,default:i?100:50},active:null,history:[]}));
const snap=()=>({account:{id:'guest',auth:'local'},systems,serverTime:Date.now()});let failures=[];
const server=http.createServer(async(req,res)=>{try{
 const path=new URL(req.url,'http://localhost').pathname;
 if(path.startsWith('/api/')){res.setHeader('content-type','application/json');let b='';for await(const s of req)b+=s;const parsed=b?JSON.parse(b):{};
 if(path==='/api/kits')res.end(JSON.stringify({kind:parsed.kind,expiresAt:Date.now()+10000,code:'DEMO-0123-4567-89AB'}));else if(path.includes('/start')){
 const s=systems.find(s=>path.includes(s.id));const start=Date.now()-4000;s.active={id:'a',target:parsed.target,delivered:12,zoneId:parsed.zoneId,zoneName:'Зона '+parsed.zoneId,status:'running',startedAt:start,durationMs:12000,samples:[{t:start,value:0},{t:start+4000,value:12}]};res.end(JSON.stringify(snap()));}
 else if(path.includes('/stop')){const s=systems.find(s=>path.includes(s.id));s.history=[{...s.active,status:'stopped',endedAt:Date.now()}];s.active=null;res.end(JSON.stringify(snap()));}else res.end(JSON.stringify(snap()));return;}
 const file=assets[path]||p.join(root,path==='/'?'index.html':path);const bytes=await fs.readFile(file);res.setHeader('content-type',file.endsWith('.html')?'text/html; charset=utf-8':file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':'image/jpeg');res.end(bytes);
 }catch{res.statusCode=404;res.end();}});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch();
try{const page=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block'});page.on('pageerror',e=>failures.push(e.message));const url='http://127.0.0.1:'+server.address().port;
await page.goto(url);await page.locator('#start').waitFor();
for(const width of [360,390,1280]){await page.setViewportSize({width,height:width>500?850:820});const wide=await page.evaluate(()=>document.documentElement.scrollWidth);assert.ok(wide<=width,wide+'>'+width);await page.screenshot({path:p.join(q,'overview-'+width+'.png')});}
await page.setViewportSize({width:390,height:844});await page.locator('#systems-short button').nth(1).click();await page.selectOption('#zone','4');await page.locator('#dose').fill('140');await page.waitForTimeout(3000);assert.equal(await page.locator('#dose').inputValue(),'140');await page.locator('#start').click();await page.locator('#stop').waitFor();await page.screenshot({path:p.join(q,'running-390.png')});await page.locator('#stop').click();await page.getByText('Остановлен',{exact:true}).first().waitFor();
await page.locator('.mobile-nav [data-page="systems"]').click();await page.locator('#open-kit').click();await page.locator('#kit-submit').click();await page.locator('#passport-code').waitFor();assert.equal(await page.locator('.qr svg').count(),1);await page.close();assert.deepEqual(failures,[]);console.log('mobile, desktop, focus/poll, simulation start/stop, QR smoke OK');}finally{await browser.close();server.close();}})().catch(e=>{console.error(e);process.exit(1);});
