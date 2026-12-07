// All water, readings and actuators in this station are simulated.
const TIME_ZONE = 'Europe/Moscow';
const DAY = 86_400_000;
const MINUTE = 60_000;
const MAX_TICK_GAP = 90_000;
const clock = new Intl.DateTimeFormat('sv-SE', {
  timeZone: TIME_ZONE, year:'numeric', month:'2-digit', day:'2-digit',
  hour:'2-digit', minute:'2-digit', hourCycle:'h23'
});
function localClock(at) {
  const parts = Object.fromEntries(clock.formatToParts(at).map(p => [p.type, p.value]));
  return {date: parts.year+'-'+parts.month+'-'+parts.day, time:parts.hour+':'+parts.minute};
}
const roundL = liters => Math.round(liters * 1000) / 1000;
const localDay = at => localClock(at).date;
function inRange(value, min, max) {
  return Number.isFinite(value) && value >= min && value <= max &&
    Math.abs(value * 100 - Math.round(value * 100)) < 0.000001;
}
function log(state, at, type, text, zoneId, liters) {
  state.log.unshift({at,type,text,zoneId,liters});
  if (state.log.length > 200) state.log.length = 200;
}
export function createState(now=Date.now()) {
  return {
    version:1, timeZone:TIME_ZONE, updatedAt:now, lastMinute:Math.floor(now/MINUTE),
    zones:Array.from({length:8},(_,i) => ({
      id:i+1,name:'Зона '+(i+1),flowLpm:8,cycleLimitL:20,dailyLimitL:80,
      moisture:{enabled:false,thresholdPct:65,readingPct:48},
      schedule:{enabled:false,time:String(6+i).padStart(2,'0')+':00',times:[String(6+i).padStart(2,'0')+':00'],liters:2},
      lastScheduleSlot:''
    })),
    run:null, fault:'none', history:[], log:[{at:now,type:'ready',text:'Симулятор станции запущен'}]
  };
}
function findZone(state,id) {
  const zone=state.zones.find(z=>z.id===id);
  if (!zone) throw new Error('Выберите зону от 1 до 8.');
  return zone;
}
function historyRow(state,date,id) {
  let row=state.history.find(row=>row.zoneId===id && row.date===date);
  if (!row) {
    row={date,zoneId:id,liters:0,runs:0};
    state.history.push(row);
  }
  return row;
}
function todayLiters(state, id, today) {
  return state.history.find(row=>row.zoneId===id && row.date===today)?.liters ?? 0;
}
function moistureBlock(zone) {
  if (!zone.moisture.enabled) return '';
  if (zone.moisture.readingPct===null) return 'Нет показания датчика влажности.';
  if (zone.moisture.readingPct>=zone.moisture.thresholdPct) return 'Влажность достигла порога допуска.';
  return '';
}
function blockReason(state,zone,liters,at) {
  if (state.fault==='empty') return 'Бак пуст.';
  if (state.fault==='noFlow') return 'Нет протока.';
  if (state.run) return 'Другая команда полива уже выполняется.';
  if (liters>zone.cycleLimitL) return 'Порция выше лимита одного цикла.';
  if (roundL(todayLiters(state,zone.id,localDay(at))+liters)>zone.dailyLimitL) return 'Превышен суточный лимит зоны.';
  return moistureBlock(zone);
}
function start(state, zone, liters, source, at) {
  if (!inRange(liters,0.1,50000)) throw new Error('Задайте порцию от 0,1 до 50 000 л с точностью до 0,01 л.');
  const reason=blockReason(state,zone,liters,at);
  if (reason) throw new Error(reason);
  state.run={zoneId:zone.id,source,startedAt:at,targetL:liters,deliveredL:0,flowLpm:zone.flowLpm};
  log(state,at,'started',(source==='schedule'?'По расписанию':'Ручной запуск')+' · '+zone.name,zone.id);
}
function finish(state,at,type,message) {
  if (!state.run) return;
  const r=state.run;
  historyRow(state,localDay(at),r.zoneId).runs++;
  log(state,at,type,message+' · '+findZone(state,r.zoneId).name,r.zoneId,r.deliveredL);
  state.run=null;
}
function addVolume(state,date,id,liters) {
  if (liters<=0) return;
  const row=historyRow(state,date,id);
  row.liters=roundL(row.liters+liters);
}
function volumeAt(run,at) {
  return Math.min(run.targetL,Math.floor(Math.max(0,at-run.startedAt)*run.flowLpm*1000/MINUTE)/1000);
}
function pumpThrough(state,from,until) {
  const r=state.run;
  if (!r) return;
  const end=r.startedAt+Math.ceil(r.targetL*MINUTE/r.flowLpm);
  const through=Math.min(end,until);
  const firstDay=localDay(from), lastDay=localDay(through);
  const total=through>=end?r.targetL:volumeAt(r,through);
  if (firstDay!==lastDay) {
    // At most one midnight occurs within a running tick. Find it in station time.
    let lo=from,hi=through;
    while (hi-lo>1) {
      const mid=Math.floor((lo+hi)/2);
      if (localDay(mid)===firstDay) lo=mid; else hi=mid;
    }
    const before=volumeAt(r,hi);
    addVolume(state,firstDay,r.zoneId,roundL(before-r.deliveredL));
    addVolume(state,lastDay,r.zoneId,roundL(total-before));
  } else addVolume(state,firstDay,r.zoneId,roundL(total-r.deliveredL));
  r.deliveredL=total;
  if (until>=end) finish(state,end,'completed','Полив завершён');
}
function dailyStarts(state,at) {
  const {date,time}=localClock(at);
  for (const zone of state.zones) {
    const slot=date+' '+time;
    if (!zone.schedule.enabled || !zone.schedule.times.includes(time) || zone.lastScheduleSlot>=slot) continue;
    zone.lastScheduleSlot=slot;
    try { start(state,zone,zone.schedule.liters,'schedule',at); }
    catch(e) { log(state,at,'skipped','Пропуск · '+zone.name+' · '+e.message,zone.id); }
  }
}
export function recover(state,at=Date.now(),reason='Перезапуск станции') {
  // Neither generate a catch-up run nor estimate water after the last saved sample.
  if (state.run) finish(state,state.updatedAt,'interrupted',reason+' · цикл прерван по последнему замеру');
  state.updatedAt=at;
  state.lastMinute=Math.floor(at/MINUTE);
  state.history=state.history.filter(r=>r.date>=localDay(at-31*DAY));
  log(state,at,'restart',reason+' · пропущенные запуски не выполняются');
}
export function advance(state,at=Date.now()) {
  if (!Number.isSafeInteger(at)) throw new Error('Некорректное время станции.');
  const from=state.updatedAt;
  if (at<from || at-from>MAX_TICK_GAP) {
    recover(state,at,'Перерыв в работе часов контроллера');
    return;
  }
  let cursor=from;
  const last=Math.floor(at/MINUTE);
  for (let minute=state.lastMinute+1;minute<=last;minute++) {
    const instant=minute*MINUTE;
    pumpThrough(state,cursor,instant);
    dailyStarts(state,instant);
    cursor=instant;
  }
  pumpThrough(state,cursor,at);
  state.lastMinute=last;
  state.updatedAt=at;
  if (localDay(from)!==localDay(at)) {
    const cutoff=localDay(at-31*DAY);
    state.history=state.history.filter(r=>r.date>=cutoff);
  }
}
export function command(state,a,at=Date.now()) {
  if (!a || typeof a!=='object') throw new Error('Некорректная команда.');
  switch (a.type) {
    case 'start': {
      const zone=findZone(state,a.zoneId);
      try { start(state,zone,a.liters,'manual',at); }
      catch(e) { log(state,at,'blocked','Запуск отклонён · '+zone.name+' · '+e.message,zone.id); throw e; }
      break;
    }
    case 'stop':
      finish(state,at,'stopped','Остановлено оператором');
      break;
    case 'fault':
      if (!['empty','noFlow','none'].includes(a.value)) throw new Error('Неизвестный режим проверки.');
      if (state.fault===a.value) break;
      state.fault=a.value;
      if (a.value==='none') log(state,at,'cleared','Авария снята оператором');
      else {
        const reason=a.value==='empty'?'Бак пуст':'Нет протока';
        log(state,at,'alarm',reason+' · пуск заблокирован');
        finish(state,at,'interrupted',reason+' · полив остановлен');
      }
      break;
    case 'schedule': {
      const zone=findZone(state,a.zoneId);
      const times=a.times===undefined?[a.time]:a.times;
      if (typeof a.enabled!=='boolean' || !Array.isArray(times) || times.length<1 || times.length>12 ||
          times.some(t=>typeof t!=='string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(t)) ||
          new Set(times).size!==times.length ||
          !inRange(a.liters,0.1,50000) || a.liters>zone.cycleLimitL)
        throw new Error('Нужно от 1 до 12 разных времён ЧЧ:ММ и порция в пределах лимита цикла.');
      const sorted=[...times].sort();
      zone.schedule={enabled:a.enabled,time:sorted[0],times:sorted,liters:a.liters};
      log(state,at,'schedule',(a.enabled?'Расписание сохранено':'Расписание выключено')+' · '+zone.name,zone.id);
      break;
    }
    case 'configure': {
      const zone=findZone(state,a.zoneId);
      if (state.run?.zoneId===zone.id) throw new Error('Остановите эту зону перед изменением параметров.');
      if (typeof a.name!=='string' || !a.name.trim() || a.name.trim().length>40 ||
          !inRange(a.flowLpm,0.1,1000) || !inRange(a.cycleLimitL,0.1,50000) ||
          !inRange(a.dailyLimitL,a.cycleLimitL,100000)) throw new Error('Проверьте название, расход и лимиты зоны.');
      if (zone.schedule.enabled && zone.schedule.liters>a.cycleLimitL) throw new Error('Сначала уменьшите порцию действующего расписания.');
      Object.assign(zone,{name:a.name.trim(),flowLpm:a.flowLpm,cycleLimitL:a.cycleLimitL,dailyLimitL:a.dailyLimitL});
      log(state,at,'settings','Настройки зоны сохранены · '+zone.name,zone.id);
      break;
    }
    case 'moisture': {
      const zone=findZone(state,a.zoneId);
      if (typeof a.enabled!=='boolean' || !inRange(a.thresholdPct,0,100) ||
          !(a.readingPct===null || inRange(a.readingPct,0,100))) throw new Error('Проверьте настройки датчика влажности.');
      zone.moisture={enabled:a.enabled,thresholdPct:a.thresholdPct,readingPct:a.readingPct};
      log(state,at,'settings','Параметры виртуального датчика сохранены · '+zone.name,zone.id);
      const reason=moistureBlock(zone);
      if (state.run?.zoneId===zone.id && reason) finish(state,at,'interrupted',reason);
      break;
    }
    default: throw new Error('Неизвестная команда.');
  }
}
let examplesDate, examples;
export function view(state,at=state.updatedAt) {
  const today=localDay(at);
  if (examplesDate!==today) {
    examples=[];
    for (let back=7;back>=1;back--) {
      const date=localDay(at-back*DAY);
      for (let id=1;id<=8;id++) {
        const runs=2+(id+back)%3;
        const liters=roundL(runs*(1.9+(id%3)*0.4+((back*id)%5)*0.3));
        examples.push({date,zoneId:id,liters,runs});
      }
    }
    examplesDate=today;
  }
  return {timeZone:TIME_ZONE,updatedAt:state.updatedAt,run:state.run,fault:state.fault,
    zones:state.zones.map(({lastScheduleSlot,...z})=>({...z,todayL:todayLiters(state,z.id,today)})),
    history:state.history,exampleHistory:examples,log:state.log};
}
