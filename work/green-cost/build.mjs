import fs from 'node:fs/promises';
import { Workbook, SpreadsheetFile } from '@oai/artifact-tool';
const book = Workbook.create();
const home = book.worksheets.add('Дом');
const farm = book.worksheets.add('Теплица');
const links = {Дом:{},Теплица:{}};
const name='Helvetica Neue';
const price='#,##0 "₽"';
const range=(s,addr)=>s.getRange(addr);
function val(s,addr,value){ range(s,addr).values=[[value]]; }
function form(s,addr,value){ range(s,addr).formulas=[[value]]; }
function row(s,i,first,items){ range(s,first+i).write([items]); }
function bold(s,addr){ range(s,addr).format.font.bold=true; }
function inp(s,addr){const a=range(s,addr);a.format.fill='#FFF3CD';a.format.font.color='#13439D';}
function link(s,addr,label,url){val(s,addr,label); links[s.name][addr]=url; const font=range(s,addr).format.font;font.color='#145880';font.underline='single';}
function title(s,title,last,rows,widths){
  s.showGridLines=false;
  const all=range(s,'A1:'+last+rows);all.format.font={name,size:10,color:'#202B33'};all.format.verticalAlignment='center';
  range(s,'B5:'+last+rows).format.rowHeight=14;
  for(const [col,width] of Object.entries(widths)) range(s,col+'1:'+col+rows).format.columnWidthPx=width;
  range(s,'A1:A'+rows).format.columnWidth=2.83203125;
  val(s,'B2',title);val(s,'B3',s.name);range(s,'B2').format.font={name,size:14,bold:true,color:'#233B50'};
  range(s,'B2:'+last+'2').format.borders={bottom:{style:'thin',color:'#9BB4C0'}};
  range(s,'B2').format.rowHeight=24;range(s,'B3').format.font.color='#526775';
}
function sect(s,r,label,last){
  val(s,'A'+r,'x');range(s,'A'+r).format.font.color='#B6BDC0';
  val(s,'B'+r,label);
  const part=range(s,'B'+r+':'+last+r);part.format.fill='#DFEBEF';part.format.font={name,size:10,bold:true,color:'#233B50'};
  range(s,'B'+(r+1)).format.rowHeight=6;
}
function headers(s,r,items){row(s,r,'B',items);const h=s.getRangeByIndexes(r-1,1,1,items.length);h.format.fill='#F2F2F2';h.format.font.bold=true;h.format.horizontalAlignment='center';}
function total(s,r,last){const a=range(s,'B'+r+':'+last+r);a.format.borders={top:{style:'thin',color:'#9BB4C0'}};a.format.font.bold=true;}
title(home,'Домашний стенд полива и климата','H',28,{B:425,C:72,D:61,E:103,F:110,G:18,H:335});
val(home,'B5','Оборудование стенда с мини-ПК');form(home,'F5','=SUM(F20,F27)');range(home,'F5').setNumberFormat(price);bold(home,'B5:F5');
val(home,'B6','Розничные ориентиры и резерв на комплектующие. Доставка и сборка оплачиваются отдельно.');
sect(home,8,'Управление и полив','F');headers(home,10,['Позиция','Ед.','Кол-во','Цена, ₽','Сумма, ₽']);
val(home,'H10','Карточка или основание цены');bold(home,'H10');
const homeItems=[
 [11,'Мини-ПК GMKtec G3 Plus, N150, 16/512 ГБ','шт.',40710,'Holding Trade','https://www.holding-trade.ru/product/gmk-technology-g3plus-n150-16-512gb-mini-pk-gmk-technology-nucbox-g3plus-n150-16-512gb-intel-n150-16gb-512gb-intel-graphics-win11-pro-nnlb11178168/'],
 [12,'Программируемое реле ОВЕН ПР205-24.1816.02.2.0','шт.',28841,'ОВЕН, прайс ПР205','https://owen.ru/product/pr205/price'],
 [13,'Блок питания ОВЕН БП60Б-Д4-24, 24 В DC','шт.',6832,'ОВЕН, прайс блоков питания','https://owen.ru/product/bloki_pitaniya_dlya_promishlennoj_avtomatiki/price'],
 [14,'Трансформатор Hunter 545700, 24 В AC','шт.',3480,'Rain Hunter','https://rain-hunter.ru/catalog/sistemy_upravleniya_polivom/aksessuary_i_zapasnye_chasti_dlya_sistem_upravleniya_polivom/transformatory/'],
 [15,'Клапан DN.ru ¼″, НЗ, VS100-ET-NC-24VAC','шт.',2856,'DN.ru, D130-05581','https://dn.ru/klapan/klapan-elektromagnitnyi/muftovyi/latunnyi/dn/vs100-et-nc-24vac/dn8'],
 [16,'Интерфейсное реле Phoenix Contact 2966171','шт.',2923,'Zener, реле канала полива','https://zener.ru/product/2966171/'],
 [17,'Щит IP65, клеммы, защита, кнопка, кабель и коммутация','компл.',12000,'Оценка комплекта с резервом'],
 [18,'Поплавковый датчик уровня воды','шт.',1000,'Оценка'],
 [19,'«Жук» 4725-00, бак 5–10 л, поддон, мерник, штуцеры ¼″','компл.',3500,'Cicle, «Жук». Комплект с баком — оценка','https://cicle.ru/catalog/kapelnyy_poliv/komplekt_dlya_kapelnogo_poliva_zhuk_30/'],
 [24,'Датчик воздуха Wiren Board WB-MSW4-TH, RS-485','шт.',4300,'Wiren Board, прайс','https://wirenboard.com/ru/catalog/pricelist/'],
 [25,'Вентилятор REXANT 72-4080, 24 В DC','шт.',900,'REXANT, карточка вентилятора','https://rex-shop.ru/product/rexant_72-4080/66804'],
 [26,'Лента SWG-312-24-NW, 2 решётки, профиль и крепёж','компл.',800,'SWG, 412 ₽ за ленту. Комплект — оценка','https://swgshop.ru/product/8329/']
];
for(const [r,label,units,cost,source,url] of homeItems){
  row(home,r,'B',[label,units,1,cost]);form(home,'F'+r,'=D'+r+'*E'+r);inp(home,'D'+r+':E'+r);range(home,'E'+r+':F'+r).setNumberFormat(price);
  if(url)link(home,'H'+r,source,url);else val(home,'H'+r,source);
}
val(home,'B20','Управление и полив, всего');form(home,'F20','=SUM(F11:F19)');total(home,20,'F');
sect(home,21,'Демонстрация управления климатом','F');headers(home,23,['Позиция','Ед.','Кол-во','Цена, ₽','Сумма, ₽']);
val(home,'B27','Демонстрация климата, всего');form(home,'F27','=SUM(F24:F26)');total(home,27,'F');
for (const r of [20,27])range(home,'F'+r).setNumberFormat(price);
val(home,'B28','Датчик WB-MSW4-TH рассчитан на сухое помещение.');
title(farm,'Расширение полива по зонам','J',42,{B:305,C:91,D:107,E:119,F:118,G:136,H:128,I:16,J:220});
val(farm,'B5','Первая зона и общий счётчик');form(farm,'C5','=F16');
val(farm,'B6','Остальные зоны с учётом остатка ленты');form(farm,'C6','=G16');
val(farm,'B7','Полевые материалы в таблице');form(farm,'C7','=H16');
val(farm,'B8','Стенд и учтённые полевые материалы');form(farm,'C8',"='Дом'!F5+C7");
range(farm,'C5:C8').setNumberFormat(price);bold(farm,'B7:C8');
headers(farm,10,['Позиция','Цена, ₽','Кол-во, 1-я','Кол-во, прочие','Первая зона, ₽','Остальные зоны, ₽','Все зоны, ₽']);val(farm,'J10','Основание цены');bold(farm,'J10');
const field=[
[11,'Счётчик «Пульсар М» Ду50, H00003980',27519,1,0,'Пульсар, 10 л/имп.','https://pulsarm.ru/products/pribory-ucheta/schetchik-vody/schetchik-kholodnoy-vody-pulsar-m-impulsnyy-vykhod-du50-qn-15-m3-ch/'],
[12,'Полевой клапан Hunter PGV-151-B, 1½″',13580,1,'=$C$21-D12','Ориентир 12,8–13,7 тыс. ₽','https://polivtorg.ru/catalog/landshaftnyy-poliv/klapany/hunter-pgv-151-b-e-m-klapan-s-regulyatorom-potoka-11-2-vr-24-v/'],
[13,'Дополнительное интерфейсное реле, шт.',"='Дом'!E16",0,'=E12','Первое реле куплено домой'],
[14,'Капельная лента VIOLA, бухты','=C26*C31','=ROUNDUP(C27/C26,0)','=ROUNDUP(MAX(0,C28-C29)/C26,0)','VIOLA, 16 мм','https://viola-rus.com/v-emitter-starndart-6-300.php'],
[15,'Стартовые фитинги для капельной ленты, шт.',33,'=C22','=C22*E12','Оценка 33 ₽ за шт.']
];
function put(s,c,x){if(typeof x==='string'&&x[0]==='=')form(s,c,x);else val(s,c,x);}
for(const [r,label,c,d,e,source,url] of field){val(farm,'B'+r,label);put(farm,'C'+r,c);put(farm,'D'+r,d);put(farm,'E'+r,e);if(typeof c==='number')inp(farm,'C'+r);if(url)link(farm,'J'+r,source,url);else val(farm,'J'+r,source);
  form(farm,'F'+r,'=C'+r+'*D'+r);form(farm,'G'+r,'=C'+r+'*E'+r);form(farm,'H'+r,'=SUM(F'+r+':G'+r+')');}
range(farm,'C13').format.font.color='#008050';
val(farm,'B16','Всего по закупке');for(const col of ['F','G','H'])form(farm,col+'16','=SUM('+col+'11:'+col+'15)');total(farm,16,'H');range(farm,'F11:H16').setNumberFormat(price);range(farm,'C11:C15').setNumberFormat(price);
sect(farm,18,'Условия расчёта','H');
const drivers=[
 [20,'Площадь объекта, га',2], [21,'Число равных зон',8], [22,'Линий с отдельными отводами в одной зоне',50], [23,'Средняя длина одной линии, м',50], [24,'Шаг капельниц, м',0.3], [25,'Расход одной капельницы, л/ч',1.6], [26,'Длина ленты в одной бухте, м',1000],
 [27,'Лента на одну зону, м','=C22*C23'],[28,'Лента на остальные зоны, м','=C27*E12'],[29,'Остаток после первой зоны, м','=D14*C26-C27'],[30,'Примерный расход открытой зоны, м³/ч','=C27/C24*C25/1000'],[31,'Цена метра капельной ленты, ₽',2.55],[32,'Площадь одной зоны, м²','=C20*10000/C21']];
for(const [r,key,v] of drivers){val(farm,'B'+r,key);put(farm,'C'+r,v);if(typeof v==='number')inp(farm,'C'+r);range(farm,'C'+r).setNumberFormat([24,25,30,31].includes(r)?'#,##0.00':'#,##0');}
for(const [address,type] of [['C20','decimal'],['C21:C22','whole'],['C23:C26','decimal']])farm.dataValidations.add({range:address,rule:{type,operator:'greaterThan',formula1:0}});
val(farm,'E20','Полив по очереди. Один общий счётчик учитывает активную зону.');
val(farm,'E22','Для примера в каждой зоне по одному стартовому фитингу на линию.');
val(farm,'E24','Геометрия рядов и номинал капельниц уточняются на объекте.');
val(farm,'E27','Закупка целыми бухтами. Остаток первой покупки идёт в следующие зоны.');
val(farm,'E30','Расход рассчитан по номиналу капельниц при рабочем давлении.');
val(farm,'E32','Площадь служит для проверки плотности посадки. Ленту считают по рядам.');
sect(farm,34,'Трубы ПЭ100 SDR 17, справочно','H');
headers(farm,36,['Наружный диаметр и стенка','Цена, ₽/м']);for(const [r,size,amount] of [[37,'63 × 3,8 мм',148],[38,'75 × 4,5 мм',209],[39,'90 × 5,4 мм',301]]){val(farm,'B'+r,size);val(farm,'C'+r,amount);range(farm,'C'+r).setNumberFormat(price);}
link(farm,'J37','ТД «Полимер»','https://td-polimer.ru/truba-pe100/sdr-17');
val(farm,'E37','Диаметр и длину выбирают по плану трасс, расходу и потерям давления.');
val(farm,'B41','Отдельно после замеров считают водозабор, насос, фильтр, регуляторы, магистрали, слив и промывку, электромонтаж, связь и пусконаладку.');
val(farm,'B42','Промышленное отопление, вентиляция, освещение, резервное питание, удобрения и монтаж в итог этих материалов не входят.');
book.recalculate();
const totals={home:home.getRange('F5').values[0][0],first:farm.getRange('C5').values[0][0],rest:farm.getRange('C6').values[0][0],field:farm.getRange('C7').values[0][0],all:farm.getRange('C8').values[0][0]};
console.log(totals);
if(JSON.stringify(Object.values(totals))!==JSON.stringify([108142,50399,170421,220820,328962]))throw Error('Incorrect totals');
for(const [s,area] of [[home,'A1:H28'],[farm,'A1:J42']]){
 const p=await book.render({sheetName:s.name,range:area,scale:1.0,format:'png'});await fs.writeFile('work/green-cost/'+s.name+'.png',new Uint8Array(await p.arrayBuffer()));
}
console.log((await book.inspect({kind:'match',searchTerm:'#REF!|#DIV/0!|#VALUE!|#NAME\\?|#N/A|#NUM!|#NULL!',options:{useRegex:true,maxResults:10},summary:'formula check'})).ndjson);
await (await SpreadsheetFile.exportXlsx(book)).save('outputs/Смета-умной-теплицы.xlsx');
await fs.writeFile('work/green-cost/sources.json',JSON.stringify(links));
