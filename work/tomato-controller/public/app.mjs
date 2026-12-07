const $ = id => document.getElementById(id);
const paths = {
  drop:'M12 2c-2.6 3.8-7 8.7-7 12.5a7 7 0 0 0 14 0C19 10.7 14.6 5.8 12 2ZM8.5 15a3.5 3.5 0 0 0 3.5 3.5', chart:'M3 3v18h18M7 16v-4m5 4V7m5 9v-6',
  calendar:'M4 5h16v15H4zM7 3v4m10-4v4M4 10h16m-12 4h3m2 3h3', journal:'M5 3h14v18H5zM8 8h8m-8 4h8m-8 4h5',
  sliders:'M3 7h6m4 0h8M3 17h9m4 0h5M9 4h4v6H9zM12 14h4v6h-4z', play:'m6 3 14 9-14 9z'
};
for (const el of document.querySelectorAll('[data-i]')) {
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');
  const path=document.createElementNS(svg.namespaceURI,'path');path.setAttribute('d',paths[el.dataset.i]);
  svg.append(path);el.replaceChildren(svg);
}
const pages = {water:['Полив томатов','Поливные зоны и подача воды'],charts:['Графики','Объём полива и история измерений'],plan:['План полива','Время и объём для выбранной зоны'],log:['Журнал','Запуски, остановки и срабатывания защит'],setup:['Наладка','Калибровка зон и проверка автоматики']};
const fmt = new Intl.NumberFormat('ru-RU',{maximumFractionDigits:2});
const amount = number => fmt.format(number);
const litersText = number => amount(number)+' л';
let station=null,selected=1,connected=false,busy=false,sequence=0,serverTime=0,seenAt=0,attempted=false;
let dirtyPlan=false,dirtySetup=false,dirtySoil=false,zoneSignature='',chartMode='days',chartPoint='',prepared=null,validationTimer;
const getZone=()=>station?.zones.find(z=>z.id===selected);
const currentView=()=>Object.hasOwn(pages,location.hash.slice(1))?location.hash.slice(1):'water';
function activate(){
  const id=currentView();
  if(!$('notice').classList.contains('error'))$('notice').hidden=true;
  for(const view of document.querySelectorAll('.view')) view.hidden=view.id!==id;
  for(const link of $('nav').querySelectorAll('a')){
    link.classList.toggle('active',link.hash==='#'+id);
    if(link.hash==='#'+id)link.setAttribute('aria-current','page');else link.removeAttribute('aria-current');
  }
  $('page-title').textContent=pages[id][0];$('subtitle').textContent=pages[id][1];
  $('zone-choice').hidden=id==='log';$('zone-purpose').textContent=id==='charts'?'Зона телеметрии':'Зона управления';document.title=pages[id][0]+' · Капля';
  render();window.scrollTo(0,0);
}
window.addEventListener('hashchange',activate);
function inform(msg,error=false){
  clearTimeout(validationTimer);
  $('notice').hidden=false;$('notice').textContent=msg;$('notice').className=error?'error':'';
  validationTimer=setTimeout(()=>{$('notice').hidden=true;},error?15000:6500);
}
function choose(id){
  if(!station?.zones.some(z=>z.id===id)) return;
  selected=id;dirtyPlan=dirtySetup=dirtySoil=false;
  $('dose').value=Math.min(getZone().cycleLimitL,getZone().schedule.liters);
  render();
}
$('zone').addEventListener('change',()=>choose(Number($('zone').value)));
$('zone-grid').addEventListener('click',e=>{const el=e.target.closest('[data-zone]');if(el)choose(Number(el.dataset.zone));});
function freshZoneOptions(){
  const signature=JSON.stringify(station.zones.map(z=>[z.id,z.name]));
  if(signature===zoneSignature)return;
  zoneSignature=signature;
  for(const [id,all] of [['zone',false],['chart-zone',true],['log-zone',true]]){
    const sel=$(id),old=sel.value||(all?'all':String(selected));
    const items=station.zones.map(z=>new Option(z.name,String(z.id)));
    if(all)items.unshift(new Option('Все зоны','all'));
    sel.replaceChildren(...items);sel.value=old;
  }
}
function formatTime(at,opts){return new Intl.DateTimeFormat('ru-RU',{timeZone:station?.timeZone||'Europe/Moscow',...opts}).format(new Date(at));}
function soilReason(zone){
  const {enabled,thresholdPct,readingPct}=zone.moisture;
  if(!enabled)return '';
  if(readingPct===null)return 'Пуск заблокирован: датчик влажности не отвечает.';
  if(readingPct>=thresholdPct)return 'Пуск заблокирован: влажность '+amount(readingPct)+' % достигла порога '+amount(thresholdPct)+' %.';
  return '';
}
function renderEvents(el,items){
  if(!items.length){el.replaceChildren();const p=document.createElement('p');p.className='small-muted';p.textContent='Событий пока нет.';el.append(p);return;}
  const content=items.map(e=>{
    const row=document.createElement('div'),time=document.createElement('time'),txt=document.createElement('p');
    row.className='event'+(['blocked','alarm','interrupted','skipped'].includes(e.type)?' warn':'');
    time.dateTime=new Date(e.at).toISOString();time.textContent=formatTime(e.at,{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'});
    txt.textContent=e.text+(Number.isFinite(e.liters)?' · '+litersText(e.liters):'');
    row.append(time,txt);return row;
  });
  el.replaceChildren(...content);
}
function render(){
  $('online').textContent=connected?'На связи':attempted?'Нет связи':'Подключение…';
  $('online').className='online '+(connected?'up':attempted?'down':'');
  if(seenAt)$('last-sync').textContent='Последняя связь в '+formatTime(seenAt,{hour:'2-digit',minute:'2-digit',second:'2-digit'})+' · '+station.timeZone;
  const blocked=!station||!connected||busy;
  for(const id of ['start','stop','save-plan','save-zone','save-soil','less','more'])$(id).disabled=blocked;
  $('zone').disabled=!station;
  for(const btn of document.querySelectorAll('[data-fault],[data-soil]'))btn.disabled=blocked;
  if(!station)return;
  freshZoneOptions();$('zone').value=String(selected);
  const trends=document.querySelector('kaplya-trends');
  if(trends.getAttribute('zone')!==String(selected))trends.setAttribute('zone',String(selected));
  const z=getZone(),r=station.run,ours=r?.zoneId===selected,soil=soilReason(z),fault=station.fault;
  $('fault-banner').hidden=fault==='none';
  $('fault-title').textContent=fault==='empty'?'Бак пуст':'Нет протока';
  $('fault-detail').textContent='Запуск всех зон заблокирован. После испытания восстанови подачу в разделе «Наладка».';
  $('console-name').textContent=z.name;
  $('console-state').textContent=!connected?'Последнее состояние':ours?'Идёт полив':fault!=='none'||soil?'Пуск заблокирован':r?'Поливается другая зона':'В ожидании полива';
  $('rate').textContent=connected?amount(ours?r.flowLpm:0):'—';
  $('today').textContent=amount(z.todayL);$('limit-val').textContent=litersText(z.dailyLimitL);
  $('limit-fill').style.width=Math.min(100,z.todayL/z.dailyLimitL*100)+'%';
  const reading=z.moisture.readingPct===null?'Нет показания':amount(z.moisture.readingPct)+' %';
  $('soil-state').textContent=soil||(z.moisture.enabled?'Влажность '+reading+' · ниже порога '+amount(z.moisture.thresholdPct)+' %':'Грунт · '+reading+' · допуск по датчику выключен');
  $('soil-state').classList.toggle('block',Boolean(soil));
  $('start-form').hidden=Boolean(r);$('running').hidden=!r;
  let actionReason='';
  if(fault!=='none')actionReason=fault==='empty'?'Пуск заблокирован. В баке нет воды.':'Пуск заблокирован. Нет протока.';
  else if(soil) actionReason=soil;
  else if(Number($('dose').value)>z.cycleLimitL)actionReason='Порция превышает лимит цикла '+litersText(z.cycleLimitL)+'.';
  else if(Number($('dose').value)+z.todayL>z.dailyLimitL+.000001)actionReason='Суточный остаток зоны · '+litersText(Math.max(0,z.dailyLimitL-z.todayL))+'.';
  $('start').disabled=blocked||Boolean(r)||Boolean(actionReason);
  $('start').title=actionReason;
  $('water-note').textContent=!connected?'Связь потеряна. Управление временно недоступно.':r?'Объём и расход учитывает виртуальный расходомер.':actionReason||'Показания расходомера рассчитаны моделью.';
  if(r){
    const active=station.zones.find(z=>z.id===r.zoneId);
    $('active-name').textContent=active.name+' · '+(r.source==='manual'?'ручной запуск':'по расписанию');
    $('run-amt').textContent=litersText(r.deliveredL)+' из '+litersText(r.targetL);
    $('run-fill').style.width=Math.min(100,r.deliveredL/r.targetL*100)+'%';
    $('stop').textContent='Остановить · '+active.name;
  }
  // Keep the focused zone button intact during polling for keyboard users.
  const zoneList=$('zone-grid');
  if(!zoneList.children.length){
    for(const zone of station.zones){
      const btn=document.createElement('button');btn.className='zone-btn';btn.type='button';btn.dataset.zone=String(zone.id);
      btn.append(document.createElement('strong'),document.createElement('span'));zoneList.append(btn);
    }
  }
  for(const [idx,zone] of station.zones.entries()){
    const btn=zoneList.children[idx];btn.classList.toggle('selected',zone.id===selected);btn.setAttribute('aria-pressed',String(zone.id===selected));
    btn.firstElementChild.textContent=zone.name;
    btn.lastElementChild.textContent=zone.id===r?.zoneId?'Идёт полив':soilReason(zone)?'Пуск заблокирован':litersText(zone.todayL)+' сегодня';
  }
  $('zone-count').textContent=String(station.zones.length);
  $('plan-zone').textContent=z.name;$('timezone').textContent='Часовой пояс станции · '+station.timeZone+'. Введи время через запятую, например 06:30, 09:00.';
  if(!dirtyPlan){$('schedule-enabled').checked=z.schedule.enabled;$('schedule-time').value=(z.schedule.times||[z.schedule.time]).join(', ');$('schedule-liters').value=z.schedule.liters;}
  if(!dirtySetup){$('zone-name').value=z.name;$('zone-rate').value=z.flowLpm;$('cycle-limit').value=z.cycleLimitL;$('day-limit').value=z.dailyLimitL;}
  if(!dirtySoil){$('soil-enabled').checked=z.moisture.enabled;$('soil-threshold').value=z.moisture.thresholdPct;$('soil-reading').value=z.moisture.readingPct??'';}
  for(const btn of document.querySelectorAll('[data-fault]'))btn.disabled=blocked||btn.dataset.fault===fault;
  $('save-zone').disabled=blocked||ours;
  const view=currentView();
  if(view==='water')renderEvents($('recent'),station.log.filter(e=>e.zoneId===undefined||e.zoneId===null||e.zoneId===selected).slice(0,3));
  if(view==='log'){const id=$('log-zone').value;renderEvents($('journal'),station.log.filter(e=>id==='all'||e.zoneId===Number(id)));}
  if(view==='charts')renderChart();
}
function dateKey(at){return new Intl.DateTimeFormat('sv-SE',{timeZone:station.timeZone,year:'numeric',month:'2-digit',day:'2-digit'}).format(at);}
const dayMillis=86400000;
const shortDate=key=>new Intl.DateTimeFormat('ru-RU',{day:'numeric',month:'short',timeZone:'UTC'}).format(new Date(key+'T12:00:00Z'));
let chartSignature='',csvRows=[],csvPeriod='';
function renderChart(){
  const sample=$('chart-source').value==='example';
  const days=sample?7:Number($('chart-period').value);
  if(sample)$('chart-period').value='7';
  $('chart-period').disabled=sample;
  $('chart-zone').disabled=chartMode==='zones';
  $('source-note').textContent=sample?'Учебные значения за семь завершённых дней. Они хранятся отдельно от поливов этой станции.':'Объём из виртуального расходомера. Переключи столбец, чтобы увидеть его значение.';
  const history=sample?station.exampleHistory:station.history;
  const end=sample&&history.length?history.reduce((s,r)=>r.date>s?r.date:s,''):dateKey(serverTime);
  const endMs=Date.parse(end+'T12:00:00Z');
  const dateKeys=Array.from({length:days},(_,i)=>new Date(endMs-(days-i-1)*dayMillis).toISOString().slice(0,10));
  const chosenZone=$('chart-zone').value;
  const rows=history.filter(r=>r.date>=dateKeys[0]&&r.date<=end&&(chartMode==='zones'||chosenZone==='all'||r.zoneId===Number(chosenZone)));
  csvRows=sample?[]:rows;
  csvPeriod=dateKeys[0]+'_'+end;
  $('export').disabled=!csvRows.length;
  $('export').title=sample?'Выгружаются только поливы станции.':rows.length?'Сохранить данные выбранного периода.':'В выбранном периоде пока нет записей станции.';
  const groups=chartMode==='days'?dateKeys.map(k=>({key:k,name:shortDate(k),axis:k.slice(8),liters:0,runs:0})):station.zones.map(z=>({key:String(z.id),name:z.name,axis:String(z.id),liters:0,runs:0}));
  const byKey=new Map(groups.map(g=>[g.key,g]));
  for(const row of rows){const g=byKey.get(chartMode==='days'?row.date:String(row.zoneId));if(g){g.liters+=row.liters;g.runs+=row.runs;}}
  $('chart-date').textContent=shortDate(dateKeys[0])+' — '+shortDate(end);
  $('chart-sum').textContent=litersText(groups.reduce((sum,g)=>sum+g.liters,0));
  $('chart-empty').hidden=rows.length>0;$('plot-wrap').hidden=!rows.length;
  if(!rows.length){chartSignature='';return;}
  const sig=JSON.stringify([groups,chartMode,chosenZone,sample]);
  if(chartSignature===sig)return;
  chartSignature=sig;
  const peak=Math.max(...groups.map(g=>g.liters),.1);
  const magnitude=10**Math.floor(Math.log10(peak)),scaled=peak/magnitude;
  const maxY=(scaled<=1?1:scaled<=2?2:scaled<=5?5:10)*magnitude;
  $('yaxis').replaceChildren(...[maxY,maxY/2,0].map(n=>{const el=document.createElement('span');el.textContent=amount(n);return el;}));
  const bars=$('bars');bars.style.gridTemplateColumns='repeat('+groups.length+',minmax(0,1fr))';
  let active=groups.find(g=>g.key===chartPoint)||[...groups].reverse().find(g=>g.liters>0)||groups[groups.length-1];
  function select(g){active=g;chartPoint=g.key;for(const b of bars.children){const yes=b.dataset.key===g.key;b.dataset.current=String(yes);b.setAttribute('aria-pressed',String(yes));}
    $('chart-readout').textContent=g.name+' · подано '+litersText(g.liters)+' · циклов с итогом '+g.runs;
  }
  const oldFocus=document.activeElement?.dataset.key;
  bars.replaceChildren(...groups.map((g,i)=>{
    const b=document.createElement('button'),column=document.createElement('i');b.type='button';b.className='bar';b.dataset.key=g.key;b.title=g.name+' · '+litersText(g.liters);
    b.setAttribute('aria-label',b.title);column.style.height=Math.max(g.liters>0?1:0,g.liters/maxY*100)+'%';b.append(column);
    if(groups.length<=10||i%5===0||i===groups.length-1){const label=document.createElement('span');label.textContent=g.axis;b.append(label);}
    b.addEventListener('click',()=>select(g));return b;
  }));
  select(active);if(oldFocus){[...bars.children].find(b=>b.dataset.key===oldFocus)?.focus({preventScroll:true});}
}
async function api(action,id){
  const aborter=new AbortController(),timer=setTimeout(()=>aborter.abort(),6500);
  const options={cache:'no-store',signal:aborter.signal};
  if(action)Object.assign(options,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id,action})});
  try{
    const response=await fetch('/api/station',options);
    const data=await response.json();
    if(!response.ok||!data.state){const e=new Error(data.error||'Станция отклонила команду.');e.status=response.status;throw e;}
    return data;
  }finally{clearTimeout(timer);}
}
function accept(data){station=data.state;serverTime=data.serverTime;seenAt=data.serverTime;connected=true;attempted=true;}
async function poll(){
  if(busy||document.hidden)return;
  const ticket=++sequence;
  try{const data=await api();if(ticket===sequence)accept(data);}
  catch{if(ticket===sequence){attempted=true;connected=false;}}
  finally{if(ticket===sequence)render();}
}
const requestId=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
async function send(action,success,after){
  if(busy||!connected||!station)return;
  ++sequence;busy=true;render();
  try{
    const data=await api(action,requestId());accept(data);if(after)after();inform(success);
  }catch(e){
    if(e.status&&e.status<500){inform(e.message,true);}
    else {connected=false;inform('Ответ станции не получен. Проверь связь и запись в журнале перед повторным запуском.',true);}
  }finally{busy=false;render();void poll();}
}
$('dose').addEventListener('input',render);
for(const [id,diff] of [['less',-1],['more',1]])$(id).onclick=()=>{$('dose').value=Math.min(getZone().cycleLimitL,Math.max(.1,Math.round(((Number($('dose').value)||1)+diff)*100)/100));render();};
$('start-form').onsubmit=e=>{
  e.preventDefault();if(!station||busy||$('start').disabled)return;
  prepared={type:'start',zoneId:selected,liters:Number($('dose').value)};
  $('confirm-info').textContent=getZone().name+' · порция '+litersText(prepared.liters)+'.';
  $('confirm').returnValue='';$('confirm').showModal();
};
$('confirm').addEventListener('close',()=>{const request=prepared;prepared=null;if(request&&$('confirm').returnValue==='start')void send(request,'Команда пуска принята станцией.');});
$('stop').onclick=()=>void send({type:'stop'},'Команда остановки принята станцией.');
$('plan-form').oninput=()=>{dirtyPlan=true;};
$('plan-form').onsubmit=e=>{
  e.preventDefault();
  const times=$('schedule-time').value.trim().split(/[,;\s]+/).filter(Boolean);
  if(!times.length||times.length>12||new Set(times).size!==times.length||times.some(t=>!/^([01]\d|2[0-3]):[0-5]\d$/.test(t))){
    inform('Введи до 12 разных времён в формате ЧЧ:ММ через запятую.',true);$('schedule-time').focus();return;
  }
  void send({type:'schedule',zoneId:selected,enabled:$('schedule-enabled').checked,times,liters:Number($('schedule-liters').value)},'Расписание сохранено на станции.',()=>{dirtyPlan=false;});
};
$('setup-form').oninput=()=>{dirtySetup=true;};
$('setup-form').onsubmit=e=>{
  e.preventDefault();const dailyLimitL=Number($('day-limit').value),cycleLimitL=Number($('cycle-limit').value);
  if(dailyLimitL<cycleLimitL){inform('Суточный лимит должен быть не меньше лимита одного цикла.',true);$('day-limit').focus();return;}
  void send({type:'configure',zoneId:selected,name:$('zone-name').value.trim(),flowLpm:Number($('zone-rate').value),cycleLimitL,dailyLimitL},'Параметры зоны сохранены.',()=>{dirtySetup=false;});
};
$('soil-form').oninput=()=>{dirtySoil=true;};
$('soil-form').onsubmit=e=>{
  e.preventDefault();
  void send({type:'moisture',zoneId:selected,enabled:$('soil-enabled').checked,thresholdPct:Number($('soil-threshold').value),readingPct:$('soil-reading').value===''?null:Number($('soil-reading').value)},'Условие полива сохранено.',()=>{dirtySoil=false;});
};
for(const btn of document.querySelectorAll('[data-soil]'))btn.onclick=()=>{
  const m=getZone().moisture,what=btn.dataset.soil;
  if(dirtySoil){inform('Сохрани изменения условий перед испытанием датчика.',true);return;}
  if(what==='dry'&&m.thresholdPct===0){inform('При нулевом пороге любое показание блокирует полив. Выбери больший тестовый порог.',true);return;}
  const readingPct=what==='disconnect'?null:what==='wet'?Math.min(100,m.thresholdPct+5):Math.max(0,m.thresholdPct-5);
  void send({type:'moisture',zoneId:selected,enabled:m.enabled,thresholdPct:m.thresholdPct,readingPct},'Показание модели изменено.');
};
for(const btn of document.querySelectorAll('[data-fault]'))btn.onclick=()=>void send({type:'fault',value:btn.dataset.fault},btn.dataset.fault==='none'?'Подача восстановлена.':'Станция приняла тест аварии.');
$('log-zone').onchange=render;
for(const id of ['chart-source','chart-period','chart-zone'])$(id).onchange=()=>{chartPoint='';chartSignature='';render();};
$('show-example').onclick=()=>{$('chart-source').value='example';chartSignature=chartPoint='';render();};
$('export').onclick=()=>{
  if(!csvRows.length||$('chart-source').value!=='station')return;
  function csvText(value){
    let text=String(value);
    if(/^[\s\uFEFF]*[=+\-@＝＋－＠]/u.test(text)||/^[\t\r\n]/.test(text))text="'"+text;
    return '"'+text.replaceAll('"','""')+'"';
  }
  const rows=[['Дата (МСК)','ID зоны','Название зоны','Подано, л','Циклы, включая прерванные'].map(csvText)];
  for(const row of [...csvRows].sort((a,b)=>a.date.localeCompare(b.date)||a.zoneId-b.zoneId)){
    const name=station.zones.find(z=>z.id===row.zoneId).name;
    rows.push([csvText(row.date),String(row.zoneId),csvText(name),String(row.liters).replace('.',','),String(row.runs)]);
  }
  const url=URL.createObjectURL(new Blob(['\uFEFF',rows.map(r=>r.join(';')).join('\r\n')+'\r\n'],{type:'text/csv;charset=utf-8'}));
  const link=document.createElement('a');link.href=url;link.download='Полив_'+csvPeriod+'.csv';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);
};
for(const b of document.querySelectorAll('[data-mode]'))b.onclick=()=>{
  chartMode=b.dataset.mode;chartPoint=chartSignature='';
  for(const x of document.querySelectorAll('[data-mode]'))x.setAttribute('aria-pressed',String(x===b));
  render();
};
async function loop(){await poll();setTimeout(loop,station?.run?1000:3500);}
document.addEventListener('visibilitychange',()=>{if(!document.hidden)void poll();});
activate();void loop();
