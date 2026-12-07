from pathlib import Path
from html import escape as E
folder=Path('outputs/Капля-комплектации')
sections=[]; serial=0
def field(label,hint='',lines=1):
 global serial
 serial+=1
 fid='f'+str(serial)
 ph=E(hint,quote=True)
 typ=f'<input type="text" id="{fid}" placeholder="{ph}" maxlength="100">' if lines==1 else f'<textarea id="{fid}" rows="{lines}" placeholder="{ph}" maxlength="260"></textarea>'
 return '<label class="fld"><span>'+E(label)+'</span>'+typ+'<span class="answer" aria-hidden="true"></span></label>'
def grid(*items,three=False):
 return '<div class="fg '+('three' if three else '')+'">'+''.join(items)+'</div>'
def title(num,name,sub):return '<header><p class="eyebrow">Карточка объекта · лист '+str(num)+' из 3</p><h1>'+E(name)+'</h1><p class="intro">'+E(sub)+'</p></header>'
def sec(name):return '<h2>'+E(name)+'</h2>'
def note(t):return '<p class="example">'+E(t)+'</p>'
s=title(1,'Обследование до заказа','Заполни на месте. Сначала определи получателя воды и доступный напор, затем выбирай насос, трубы и измерители.')
s+=grid(field('Объект / адрес'),field('Дата, ответственный и связь'))
s+=grid(field('Установка и культура','Дом / теплица, сорт, стадия'),field('Среда и способ контроля','Грунт, глубина корней / вид и объём субстрата'))
s+=sec('Источник и точки замера')
s+=grid(field('Источник и режим работы','Бак, скважина, водопровод, часы доступности'),field('Где измерялись расход и давление','После ввода / фильтра, отметка высоты'))
s+=grid(field('Уровни в баке или скважине, м','Минимум / максимум, статический / динамический'),field('Проба воды и фильтр','Дата анализа, взвесь, регламент промывки'))
s+=grid(field('Давление без разбора, бар'),field('Рабочая пара 1 · расход и давление','Например, 0,40 м³/ч при 1,4 бар'),field('Рабочая пара 2 · расход и давление','Другой устойчивый режим, в той же точке'),three=True)
s+=note('Измерь расход и давление одновременно в устойчивом режиме. Для бака и малой линии можно собрать известный объём за измеренное время. 10 л за 60 с дают 0,60 м³/ч. На объекте с насосом проверку выполняют в пределах его разрешённых режимов.')
s+=sec('План и трасса до дальней капельницы')
s+=grid(field('Площадь, число зон, режим очереди','Например, 8 × 2 500 м², одна открыта'),field('Ряды и растения одной типовой зоны','Количество рядов, длина ряда, шаг посадки'))
s+=grid(field('Перепад до верхней/нижней точки, м'),field('Маршрут и размеры труб','Длина, внутренний диаметр, повороты'),field('Выбор капельницы','Модель, л/ч, рабочее давление'),three=True)
s+=grid(field('Эскиз и номера фото','Присвой зону, подпиши начало и конец линий.'),field('Что измерить повторно до заказа','Сезонный дебит, перепад высот, дальний ряд…'))
sections.append(s)
s=title(2,'Расчёт и проверка зоны','Одна карточка на одну выбранную зону. Общие измерения переносят из листа 1. Для других зон лист можно распечатать ещё раз.')
s+=grid(field('Номер зоны / дата проверки'),field('Какие зоны открыты во время опыта'))
s+=sec('Исходные данные и выбор оборудования')
s+=grid(field('Эмиттеров всего, шт.'),field('Расход одного, л/ч'),field('Q зоны, м³/ч'),three=True)
s+=note('Q зоны = число капельниц × л/ч одной капельницы ÷ 1 000. Пример: 200 × 2 ÷ 1 000 = 0,40 м³/ч. Для общей трубы суммируй расход одновременно открытых зон.')
s+=grid(field('Требуемый напор в дальней точке, м'),field('Подъём, потери труб и фильтра, м'),field('Рабочая точка Q и H, источник кривой'),three=True)
s+=grid(field('Вода на зону за сутки, л; окно, ч','Объём задаётся агрономом.'),field('Подача за окно и резерв времени','Время зоны = объём, л ÷ расход, л/ч'))
s+=sec('Контрольный пролив и приёмка')
s+=grid(field('Цель опыта / допустимое отклонение','Записать критерий до запуска.'),field('Независимый прибор / цена деления','Мерная тара, весы, манометр, дата'))
s+=grid(field('Время опыта / задано, мл или л'),field('По датчику, мл или л'),field('Контрольная тара, мл или л'),three=True)
s+=grid(field('У входа / выхода фильтра, бар'),field('Давление или проливы в начале / середине / конце','Укажи одинаковое время сбора и единицы.'))
s+=grid(field('Субстрат: подача / дренаж одной группы','За одинаковый интервал, обе величины в литрах'),field('Грунт: влажность или ручная проверка','Место, глубина, способ, до и после пролива'))
s+=note('Пример учебной приёмки дома: цель 50 мл, заранее выбранный допуск ±3 мл. Сделай по три опыта при двух уровнях. Для каждого показание цилиндра сравни с целью, а показание пульта — отдельно с цилиндром. Допуск тепличного расходомера задают по паспорту и условиям объекта.')
s+=grid(field('Стоп, малый уровень, связь и возврат питания','Пройдено / замечание / причина'),field('Итог приёмки и подпись','Допуск к эксплуатации / повторный опыт'))
sections.append(s)
s=title(3,'Данные для разработки пульта','Этот лист используют для согласования команд и показаний с тем, кто будет собирать и налаживать объект.')
s+=grid(field('Имя объекта / номер зоны'),field('Контроллер, питание, сеть / место мини-ПК'))
s+=sec('Датчики и команды')
s+=grid(field('Масса или расход','Место, тип сигнала, единицы, диапазон, калибровка.',2),field('Давление, уровень, кнопка «Стоп»','Место, диапазон или нормальное состояние контакта.',2))
s+=grid(field('Клапан, насос и подтверждение действия','Выход, обратная связь, ожидаемая задержка.',2),field('Влагомер либо контрольный дренаж','Реперная точка, группа растений, единицы.',2))
s+=grid(field('Локальное расписание / повтор команды','Приоритет ручного стопа и правила повтора.',2),field('Доступ','Кто смотрит, запускает, меняет уставки, снимает блокировку.',2))
s+=sec('Поведение при отказах')
s+=grid(field('Обрыв связи телефон / мини-ПК / поле','Что продолжится локально, какие показания устареют.',2),field('Нет воды, давление вне допуска, обрыв датчика','Что отключается, причина и кому сообщить.',2))
s+=grid(field('Перезапуск после потери питания','Состояние выходов, сброс, условия следующего пуска.',2),field('Журнал события','Время, зона, режим, цель, замер, достоверность и причина.',2))
s+=note('Пример записи: «Зона А • ручной запуск • задано 50 мл • вес +49,6 г • около 49,6 мл • результат подтверждён • остановлено по дозе». При потере сигнала хранят последнее достоверное измерение с временем и отдельный статус «итог неизвестен».')
s+=grid(field('Открытые вопросы / кто уточнит'),field('Ответственный за согласование / дата'))
sections.append(s)
head='''<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Карточка объекта · Умный полив</title><link rel="stylesheet" href="стиль.css"><style>
.card-nav{display:flex;flex-wrap:wrap;gap:.7em 1.4em;align-items:center;margin-bottom:1em}.card-nav button{background:#164b3c;color:white;border:0;border-radius:4px;padding:.65rem 1rem;font:inherit;cursor:pointer}.formcard{max-width:1000px}.cardpage{border-top:2px solid #729785;padding-top:.7rem;margin:2.3em 0}.cardpage h1{font-size:clamp(28px,4.1vw,48px);margin:.1em 0}.cardpage h2{font-size:clamp(22px,2.4vw,27px);margin:.7em 0 .25em}.cardpage .intro{color:#405a4f;margin:.2rem 0 .55rem}.fg{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:.3rem .8rem}.fg.three{grid-template-columns:repeat(3,minmax(0,1fr))}.fld{display:block;color:#233e34;font-size:.91rem;margin:.28rem 0}.fld>span:first-child{display:block;font-weight:650}.fld input,.fld textarea{width:100%;padding:.46em .55em;color:#14251e;background:#fff;border:1px solid #b1c2b9;border-radius:3px;font:inherit;resize:vertical;min-height:2.25em}.fld textarea{display:block}.fld .answer{display:none}.example{padding:.45rem .7rem;border-left:3px solid #82a28d;background:#eef3ed;font-size:.91rem}.card-help{max-width:85ch;font-size:.95rem}@media(max-width:620px){.fg,.fg.three{grid-template-columns:1fr}}@media print{@page{size:A4;margin:11mm 13mm}body{max-width:none;padding:0}.card-help,.card-nav{display:none}.cardpage{margin:0;border:0;padding:0;break-before:page}.cardpage:first-child{break-before:auto}.cardpage h1{font-size:21pt;color:black}.cardpage h2{font-size:14pt;margin:3mm 0 1.1mm}.cardpage .eyebrow,.cardpage .intro{margin:0 0 1mm}.cardpage .intro,.example{font-size:9pt;line-height:1.28}.fg,.fg.three{display:grid;gap:0 3mm}.fg{grid-template-columns:repeat(2,minmax(0,1fr))}.fg.three{grid-template-columns:repeat(3,minmax(0,1fr))}.fld{font-size:9pt;margin:1.25mm 0;color:black;break-inside:avoid}.fld input,.fld textarea{display:none}.fld .answer{display:block;min-height:5.7mm;border-bottom:.2mm solid #aeb8b3;line-height:1.22;white-space:pre-wrap;overflow-wrap:anywhere;font-weight:400}.fld textarea+.answer{min-height:9mm}.example{margin:1.5mm 0;padding:1.5mm 2mm}.cardpage p,.cardpage li{orphans:1;widows:1}}
</style></head><body><nav class="card-nav"><a href="index.html">К началу</a><a href="Обучение.html">Учебник</a><button type="button" id="print">Печать</button></nav><p class="card-help">Заполняй в браузере или распечатай пустые бланки. Введённые данные остаются на открытой странице. Перед закрытием выбери «Печать» и принтер либо «Сохранить как PDF». Отключи колонтитулы браузера, если они занимают место вверху и внизу.</p><form class="formcard" autocomplete="off">'''
tail='''</form><script>const boxes=[...document.querySelectorAll('input,textarea')];function sync(){for(const f of boxes)f.nextElementSibling.textContent=f.value}document.querySelector('form').addEventListener('submit',e=>e.preventDefault());document.getElementById('print').addEventListener('click',()=>{sync();window.print()});window.addEventListener('beforeprint',sync);document.addEventListener('input',e=>{if(boxes.includes(e.target))e.target.nextElementSibling.textContent=e.target.value});</script></body></html>'''
(folder/'Карточка-объекта.html').write_text(head+'\n'.join('<section class="cardpage">'+s+'</section>' for s in sections)+tail)
print(serial)
