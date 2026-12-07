'use strict';
const $=id=>document.getElementById(id);
const fmt=new Intl.NumberFormat('ru-RU',{maximumFractionDigits:1});
const f=v=>Number.isFinite(v)?fmt.format(v):'—';
const ts=t=>t?new Date(t).toLocaleString('ru-RU',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit'}):'—';
const reasons={
  complete:'Заданная порция достигнута', operator_stop:'Остановка с телефона',
  stop_button:'Кнопка «Стоп» нажата или её цепь разомкнута', empty:'Недостаточно воды или разомкнута цепь поплавка',
  heartbeat_lost:'Пропала связь с мини-ПК', scale_lost:'Нет показания весов',
  no_gain:'Масса не увеличивается', timeout:'Истекло предельное время порции',
  weight_jump:'Резкое изменение массы', afterflow:'После закрытия поступила лишняя вода',
  unstable_final:'Итоговый вес не стабилизировался', busy:'Контроллер занят',
  uncalibrated:'Сначала откалибруйте весы', unstable:'Подождите, пока показания успокоятся',
  stale_boot:'Плата перезапустилась', stale_token:'Пуск устарел. Проверьте состояние платы.',
  interlock:'Дождитесь устойчивого замыкания цепей уровня и кнопки «Стоп»',
  load_range:'Масса платформы выходит за допустимые пределы', zero_first:'Сначала сохраните ноль пустой платформы',
  reference_range:'Масса калибровочного груза должна быть от 50 до 1000 г',
  dose_range:'Допустимая порция — целое число от 10 до 120 мл', cal_span:'Изменение сигнала весов слишком мало. Проверьте груз и крепление',
  storage:'Контроллер не смог сохранить калибровку', id_conflict:'Конфликт идентификаторов команд', unknown_op:'Неизвестная команда'
};
const reason=r=>reasons[r]||r||'Плата ещё не прислала итог';
let info=null,busy=false,stopping=false,webOK=false,prepared=null,seq=0;
function notice(message,error=false){$('message').textContent=message;$('message').className=error?'error':'';$('message').hidden=false;}
async function req(path,data){
  const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),5500);
  try{
    const options={cache:'no-store',signal:ctl.signal};
    if(data){options.method='POST';options.headers={'Content-Type':'application/json'};options.body=JSON.stringify(data);}
    const res=await fetch(path,options),obj=await res.json();
    if(!res.ok)throw Error(reason(obj.error));
    return obj;
  }finally{clearTimeout(timer);}
}
function uid(){return Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');}
function chart(points){
  const canvas=$('chart');if(!canvas.clientWidth)return;
  const w=canvas.clientWidth,h=130,s=window.devicePixelRatio||1;
  canvas.width=w*s;canvas.height=h*s;const c=canvas.getContext('2d');c.scale(s,s);
  const values=points.map(p=>p[1]).filter(Number.isFinite);
  const rows=points.filter(p=>Number.isFinite(p[1]));
  if(!values.length){c.fillStyle='#536a58';c.font='13px system-ui';c.fillText('Ожидание показаний весов',10,68);$('chart-note').textContent='Подключите ESP32 и проверьте калибровку.';return;}
  const lo=Math.floor(Math.min(...values)),hi=Math.max(lo+1,Math.ceil(Math.max(...values)));
  const t0=points[0][0],t1=Math.max(t0+1,points.at(-1)[0]),left=54,right=w-7;
  const x=t=>left+(right-left)*(t-t0)/(t1-t0),y=v=>112-95*(v-lo)/(hi-lo);
  c.font='11px system-ui';c.lineWidth=1;c.fillStyle='#586c59';
  for(const v of [lo,hi]){c.beginPath();c.strokeStyle='#d9e3d3';c.moveTo(left,y(v));c.lineTo(right,y(v));c.stroke();c.fillText(f(v),4,y(v)+3);}
  c.strokeStyle='#346a4e';c.lineWidth=2;c.beginPath();let prev=null;
  for(const [t,v] of points){if(!Number.isFinite(v)){prev=null;continue;}if(prev===null||t-prev>2500)c.moveTo(x(t),y(v));else c.lineTo(x(t),y(v));prev=t;}c.stroke();
  const end=rows.at(-1);c.beginPath();c.fillStyle='#27563e';c.arc(x(end[0]),y(end[1]),3,0,Math.PI*2);c.fill();
  $('chart-note').textContent=ts(points[0][0])+' — '+ts(points.at(-1)[0])+'.';
}
function result(row){
  if(!row)return 'Здесь появится результат первой порции.';
  if(!row.ended)return 'Задано '+f(row.target)+' мл. Подтверждённый итог ещё не получен.';
  const verdict=row.valid&&Number.isFinite(row.actual)?f(row.actual)+' г · примерно '+f(row.actual)+' мл воды':'Итоговая масса не подтверждена'+(Number.isFinite(row.lastReliable)?'. Последняя оценка '+f(row.lastReliable)+' г':'');
  return verdict+' · '+reason(row.reason);
}
function showState(){
  const b=info?.online&&webOK?info.board:null, current=b?.state||'';
  const startBlock=!b?'Требуется свежая связь с платой.':current!=='idle'?'Предыдущая порция ещё не закончилась.':!b.calibrated?'Калибровка весов ещё не выполнена.':!b.scaleOk?'Весы не отвечают.':!b.stable?'Дождитесь устойчивого веса.':!b.waterOk?'Бак пуст или цепь поплавка разомкнута.':!b.stopOk?'Кнопка «Стоп» нажата или её цепь разомкнута.':'Плата определит порцию по прибавке массы.';
  const ready=b&&current==='idle'&&b.calibrated&&b.scaleOk&&b.stable&&b.waterOk&&b.stopOk;
  $('start').disabled=!ready||busy;$('stop').disabled=!b||stopping;
  $('link').textContent=b?'Плата на связи':webOK?'Нет связи с платой':'Нет связи с ПК';$('link').className='link '+(b?'up':'down');
  $('fresh').textContent=info?.lastSeen?'Последний ответ платы · '+ts(info.lastSeen):'Состояние платы и измерения весов';
  $('boardState').textContent={idle:'Клапан закрыт',running:'Идёт полив',settling:'Взвешивание порции'}[current]||'Ожидание платы';
  $('mass').textContent=f(b?.calibrated&&b?.scaleOk?b.massG:null);
  $('delivered').textContent=f(current==='running'||current==='settling'?b.deliveredG:null);
  $('measurement').textContent=b?.calibrated?'1 г прибавки массы ≈ 1 мл чистой воды.':'Масса появляется после подключения и калибровки.';
  $('allow').textContent=startBlock;
  $('port-status').textContent=(info?.port?info.port+' · ':'')+(info?.message||'Порт не выбран.');
  const fields=[['Весы отвечают',b?.scaleOk],['Показание устойчиво',b?.stable],['Калибровка сохранена',b?.calibrated],['Уровень воды достаточен',b?.waterOk],['Кнопка «Стоп» отпущена',b?.stopOk]];
  $('sensors').replaceChildren(...fields.map(([n,v])=>{const el=document.createElement('li');el.textContent=n+' · '+(v===true?'да':v===false?'нет':'—');return el;}));
  $('zero').disabled=!b||busy||current!=='idle'||!b.scaleOk||!b.stable;
  $('cal').disabled=$('zero').disabled||!b?.zeroed;
  const history=info?.history||[];
  $('last').textContent=result(history[0]);
  const list=$('list');list.replaceChildren();
  history.forEach(row=>{const card=document.createElement('div'),lab=document.createElement('span'),txt=document.createElement('b');card.className='history-row';lab.textContent=ts(row.started||row.ended)+(row.target!=null?' · цель '+f(row.target)+' мл':'');txt.textContent=result(row);card.append(lab,txt);list.append(card);});
  if(!history.length)list.textContent='Порций пока нет.';
  chart(b?info.samples:[]);
}
async function refresh(){const ticket=++seq;try{const v=await req('/api/state');if(ticket!==seq)return;info=v;webOK=true;}catch{if(ticket!==seq)return;webOK=false;}showState();}
async function auto(){if(!document.hidden)await refresh();setTimeout(auto,750);}
async function ports(){
  try{const a=await req('/api/ports'),chosen=$('ports').value||info?.port||'';const options=[new Option('Выберите порт',''),...a.map(p=>new Option(p.port+' · '+p.name,p.port))];$('ports').replaceChildren(...options);if(a.some(p=>p.port===chosen))$('ports').value=chosen;else if(a.length===1)$('ports').value=a[0].port;}
  catch(e){notice(e.message,true);}
}
async function act(op,extra={},ticket=null){
  if(op==='stop'?stopping:busy)return;
  const session=ticket?.session||info?.session;if(!session){notice('Нет текущего подключения к плате.',true);return;}
  if(op==='stop')stopping=true;else busy=true;showState();
  try{await req('/api/action',{id:uid(),session,op,...extra});notice({start:'Плата приняла команду полива.',stop:'Плата приняла команду остановки.',zero:'Ноль сохранён.',calibrate:'Калибровка сохранена.'}[op]);}
  catch(e){notice(e.name==='AbortError'?'Ответ не получен. Перед новым пуском проверьте состояние и историю.':e.message,true);}
  finally{if(op==='stop')stopping=false;else busy=false;await refresh();}
}
function tab(id){document.querySelectorAll('.view').forEach(s=>s.hidden=s.id!==id);document.querySelectorAll('[data-tab]').forEach(x=>x.setAttribute('aria-selected',String(x.dataset.tab===id)));showState();if(id==='setup')ports();}
document.querySelectorAll('[data-tab]').forEach(x=>x.onclick=()=>tab(x.dataset.tab));
$('start').onclick=()=>{const ml=Number($('dose').value);if(!Number.isInteger(ml)||ml<10||ml>120){notice('Допустимая порция 10–120 мл, целое число.',true);return;}prepared={ml,session:info.session,token:info.board.startToken};$('confirm-text').textContent='Подать '+ml+' мл в ёмкость на весах. Проверьте, что трубка закреплена.';$('dialog').returnValue='';$('dialog').showModal();};
$('dialog').onclose=()=>{const prev=prepared;prepared=null;if($('dialog').returnValue==='start'&&prev)act('start',{ml:prev.ml,token:prev.token},prev);};
$('stop').onclick=()=>act('stop');
$('zero').onclick=()=>act('zero');
$('cal').onclick=()=>{const grams=Number($('cal-weight').value);if(!Number.isFinite(grams)||grams<50||grams>1000){notice('Масса груза должна быть от 50 до 1000 г.',true);return;}act('calibrate',{grams});};
$('refresh').onclick=ports;
$('connect').onclick=async()=>{if(!$('ports').value){notice('Выберите порт.',true);return;}try{await req('/api/connect',{port:$('ports').value});notice('Порт открыт. Ожидаем контроллер.');await refresh();}catch(e){notice(e.message,true);}};
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});window.addEventListener('resize',()=>chart(info?.online&&webOK?info.samples:[]));auto();
