import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {Workbook,SpreadsheetFile} from '@oai/artifact-tool';
const dir=path.dirname(fileURLToPath(import.meta.url));
const out=path.resolve(dir,'../../outputs/Полив-2-га');
const rows=[];
for(const [file,group] of [['water','Вода'],['controls','Управление']]){
  for(const entry of JSON.parse(await fs.readFile(path.join(dir,file+'.json'),'utf8')))rows.push({...entry,group});
}
const home=JSON.parse(await fs.readFile(path.join(dir,'home.json'),'utf8'));
for(const entry of home.filter(x=>x.stage==='trial'))rows.push({...entry,group:'Комната'});
const wb=Workbook.create();
const s=wb.worksheets.add('Смета'), h=wb.worksheets.add('Расход'), a=wb.worksheets.add('Испытание зоны');
const get=(sh,cell)=>sh.getRange(cell);
const val=(sh,cell,v)=>get(sh,cell).values=[[v]];
const fx=(sh,cell,f)=>get(sh,cell).formulas=[[f]];
function setup(sh,title,last,widths,limit){
  sh.showGridLines=false;
  const all=get(sh,'A1:'+last+limit);
  all.format.font={name:'Helvetica Neue',size:10,color:'#20382f'};all.format.verticalAlignment='center';
  widths.forEach((v,i)=>{const c=String.fromCharCode(65+i);get(sh,c+'1:'+c+limit).format.columnWidth=v});
  val(sh,'B2',title);val(sh,'B3',sh.name);get(sh,'B2').format.font={name:'Helvetica Neue',size:14,bold:true,color:'#153e33'};
  get(sh,'B2:'+last+'2').format.borders={bottom:{style:'thin',color:'#b8c9c4'}};
  get(sh,'B2').format.rowHeight=22;
}
function header(sh,range){const g=get(sh,range);g.format.fill='#F2F2F2';g.format.font.bold=true;g.format.horizontalAlignment='center';g.format.wrapText=true;g.format.rowHeight=28}
function input(sh,range){get(sh,range).format.fill='#fff3d4';get(sh,range).format.font.color='#1b5082'}
const first=15, last=first+rows.length-1, money='#,##0.00;[Red](#,##0.00);0.00';
setup(s,'Материалы и закупка по этапам, ₽','O',[2.83203125,46,16,15,10,9,10,14,16,15,15,16,3,24,80],last);
val(s,'B5','База, оценённые позиции');val(s,'B6','Из базы для первой зоны');val(s,'B7','Из базы для остальных семи зон');val(s,'B8','Опции, оценённые позиции');val(s,'B9','Отдельные пробы, оценённые позиции');val(s,'B10','Базовые строки без цены, шт.');
for(const [r,c,stage] of [[5,'I','База'],[6,'J','База'],[7,'K','База'],[8,'I','Опция'],[9,'I','Проба']])fx(s,'C'+r,'=SUMIF(D'+first+':D'+last+',"'+stage+'",'+c+first+':'+c+last+')');
fx(s,'C10','=COUNTIFS(D'+first+':D'+last+',"База",L'+first+':L'+last+',"Нет цены")');
get(s,'C5:C9').setNumberFormat(money);get(s,'B5:C7').format.font.bold=true;get(s,'B5:C10').format.rowHeight=14;
val(s,'B12','Цена и наличие на 04.12.2026');val(s,'N12','Цены по ссылкам');val(s,'O12','За доставку, работы, источник, анализ и пусконаладку запросите отдельные предложения.');
get(s,'B14:O14').values=[['Позиция','Раздел','Состав','Кол-во всего','Ед.','Из них пилот','Цена за ед., ₽','Сумма, ₽','Пилот, ₽','Остаток, ₽','Цена','','Источник','Уточнить перед оплатой']];
header(s,'B14:O14');s.freezePanes.freezeRows(14);
const urls=[];
for(const [idx,o] of rows.entries()){
  let r=first+idx;
  if(o.qty<=0 || (o.price!==null && (!Number.isFinite(o.price)||o.price<0)))throw Error('Строка '+idx);
  const trial=o.pilotQty??(o.stage==='trial'?o.qty:0);
  if(trial<0||trial>o.qty)throw Error('Пилот '+o.item);
  const stage={field:'База',extra:'Опция',trial:'Проба'}[o.stage];
  if(!stage)throw Error('Этап '+o.item);
  get(s,'B'+r+':H'+r).values=[[o.item,o.group,stage,o.qty,o.unit,trial,o.price]];
  fx(s,'I'+r,'=IF(COUNT(H'+r+')=0,"",E'+r+'*H'+r+')');
  fx(s,'J'+r,'=IF(COUNT(H'+r+')=0,"",G'+r+'*H'+r+')');
  fx(s,'K'+r,'=IF(COUNT(H'+r+')=0,"",I'+r+'-J'+r+')');
  fx(s,'L'+r,'=IF(COUNT(H'+r+')=0,"Нет цены","Указана")');
  val(s,'N'+r,o.url?o.quality+' ↗':o.quality);val(s,'O'+r,o.note||'');
  if(o.url){urls.push({cell:'N'+r,url:o.url});get(s,'N'+r).format.font={name:'Helvetica Neue',size:10,color:'#17564a',underline:'single'};}
  get(s,'B'+r+':O'+r).format.wrapText=true;
  get(s,'B'+r+':O'+r).format.rowHeight= Math.max(34,Math.ceil((o.note||'').length/62)*14+6,Math.ceil(o.item.length/39)*14+6);
}
input(s,'E'+first+':E'+last);input(s,'G'+first+':H'+last);get(s,'H'+first+':K'+last).setNumberFormat(money);
get(s,'G'+first+':G'+last).dataValidation={rule:{type:'decimal',operator:'greaterThanOrEqual',formula1:0}};
setup(h,'Расход одной зоны и доступное окно полива','D',[2.83203125,49,17,89],27);
get(h,'B5:D5').values=[['Параметр','Значение','Как использовать']];header(h,'B5:D5');
const hyd=[
['Площадь теплицы, м²',20000,'Площадь, на которую пересчитывается проектный объём.'],
['Зон на объекте, шт.',8,'Последовательное включение.'],
['Рядов в зоне, шт.',16,'Каждый ряд запитан от середины.'],
['Длина ряда, м',100,'У двух симметричных плеч длина равна половине ряда.'],
['Шаг излучателей, м',0.5,'Уточнить по паспорту выбранного изделия.'],
['Расход одного излучателя, л/ч',2,'При номинальном давлении по паспорту.'],
['Доступное окно работы в сутки, ч',12,'Вычесть запланированные промывки и технологические паузы.'],
['Проверяемая подача на площадь, мм/сут',4,'Пример для проверки мощности. Агроном задаёт целевую подачу в пиковый день.'],
['Длина капельных линий всего, м','=C7*C8*C9','Без запаса и длины магистралей.'],
['Излучателей в одной зоне, шт.','=C8*ROUNDDOWN(C9/C10,0)','При раскладке концы согласуют с положением первого излучателя.'],
['Номинальный расход одной зоны, м³/ч','=C15*C11/1000','Рабочий расход при одной открытой зоне.'],
['Емкость окна по воде, м³/сут','=C16*C12','Теоретически, при полной подаче в течение окна.'],
['Емкость окна по слою, мм/сут','=C17*1000/C6','Один миллиметр на одном квадратном метре равен одному литру.'],
['Вода по тестовому сценарию, м³/сут','=C6*C13/1000','Вода на подачу по выбранному сценарию.'],
['Для сценария потребуется, ч/сут','=C19/C16','Сравнить с доступным окном.'],
['Разница окна и потребности, ч/сут','=C12-C20','Отрицательное значение требует пересмотра производительности.'],
['Пример длительности зоны, мин',10,'Технический опыт, не расписание для томатов.'],
['Порция за опыт на зону, л','=C16*1000*C22/60','Для проверки масштаба показаний.'],
['Время восьми зон за круг, мин','=C7*C22','Без времени переключений и промывок.']];
hyd.forEach(([label,v,n],j)=>{const r=j+6;val(h,'B'+r,label);if(typeof v==='string'&&v.startsWith('='))fx(h,'C'+r,v);else{val(h,'C'+r,v);input(h,'C'+r)}val(h,'D'+r,n);});
get(h,'C6:C24').setNumberFormat('#,##0.##');get(h,'B6:D24').format.rowHeight=14;get(h,'C21').conditionalFormats.add('cellIs',{operator:'lessThan',formula:0,format:{fill:'#ffeac9',font:{bold:true,color:'#713917'}}});
setup(a,'Протокол измерения одной зоны','E',[2.83203125,30,18,21,62],29);
get(a,'B5:E5').values=[['Зона и дата','','','Заполнять после выхода давления на рабочий режим.']];input(a,'C5:D5');
val(a,'B6','Время сбора, минут');val(a,'C6',10);input(a,'C6');
get(a,'B8:E8').values=[['Точка отбора','Объём, мл','Расход, л/ч','Место / наблюдение']];header(a,'B8:E8');
for(let i=0;i<16;i++){const r=9+i;val(a,'B'+r,'Точка '+(i+1));fx(a,'D'+r,'=IF(OR(COUNT(C'+r+')=0,$C$6<=0),"",C'+r+'*0.06/$C$6)');}
input(a,'C9:C24');input(a,'E9:E24');get(a,'D9:D24').setNumberFormat('0.00');get(a,'B9:E24').format.rowHeight=14;
val(a,'B26','Средний расход, л/ч');fx(a,'C26','=IF(COUNT(D9:D24)=16,AVERAGE(D9:D24),"")');
val(a,'B27','Равномерность DU нижней четверти');fx(a,'C27','=IF(COUNT(D9:D24)=16,IFERROR((SMALL(D9:D24,1)+SMALL(D9:D24,2)+SMALL(D9:D24,3)+SMALL(D9:D24,4))/4/AVERAGE(D9:D24),"n.a."),"n.a.")');get(a,'C26').setNumberFormat('0.00');get(a,'C27').setNumberFormat('0.0%');
val(a,'E26','Обойти ближние, дальние, высокие и низкие участки.');val(a,'E27','Проектная цель DU ≥ 90 %. Согласовать с заказчиком.');
get(a,'B26:B27').format.wrapText=true;get(a,'B26:E27').format.rowHeight=29;
const expected=rows.filter(o=>o.stage==='field').reduce((n,o)=>n+o.qty*(o.price??0),0);
wb.recalculate();
const equal=(v,n)=>Math.abs(v-n)<.005;
if(!equal(get(s,'C5').values[0][0],expected)||!equal(get(h,'C16').values[0][0],6.4))throw Error('Контроль сумм');
const priced=rows.findIndex(o=>o.price>0&&o.stage==='field');const pos='H'+(first+priced),original=rows[priced].price;
val(s,pos,original+100);wb.recalculate();if(!equal(get(s,'C5').values[0][0],expected+100*rows[priced].qty))throw Error('Пересчет');
val(s,pos,original);get(a,'C9:C24').values=Array.from({length:16},()=>[300]);wb.recalculate();if(!equal(get(a,'C27').values[0][0],1))throw Error('DU');
get(a,'C9:C24').clear({applyTo:'contents'});wb.recalculate();
for(const [sheet,range,name] of [[s,'B2:L18','budget'],[h,'B5:D24','hydro'],[a,'B5:E27','test']]){
  const img=await wb.render({sheetName:sheet.name,range,scale:.9,format:'png'});await fs.writeFile(path.join(dir,name+'.png'),new Uint8Array(await img.arrayBuffer()));
}
const checks=await wb.inspect({kind:'match',searchTerm:'#REF!|#DIV/0!|#VALUE!|#NAME\\?|#NUM!|#SPILL!',options:{useRegex:true,maxResults:6}});console.log(checks.ndjson);
await (await SpreadsheetFile.exportXlsx(wb)).save(path.join(out,'02-Смета-и-испытания.xlsx'));
await fs.writeFile(path.join(dir,'source-links.json'),JSON.stringify(urls));
console.log({rows:rows.length,expected});
