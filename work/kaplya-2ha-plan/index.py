from pathlib import Path
from html import escape as E
from urllib.parse import urlparse
import json,re
d=Path('work/kaplya-2ha-plan');out=Path('outputs/Полив-2-га');f=lambda n:format(n,',.2f').replace(',',' ').replace('.',',').removesuffix(',00')
head='''<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Полив томатов | Кизляр</title><style>*{box-sizing:border-box}body{max-width:900px;margin:auto;padding:30px 5%;font:17px/1.53 -apple-system,Arial,sans-serif;color:#203b35;background:#fbfcf9}h1{font-size:clamp(34px,6vw,51px);line-height:1.04;margin:12px 0}h2{font-size:25px;line-height:1.2;color:#123e32;margin:32px 0 12px}summary{cursor:pointer;padding:12px 0;font-weight:600}details{border-top:1px solid #cedbd4}article{padding:9px 0;border-top:1px solid #dfe7df}h3{margin:0;font-size:17px}p{margin:7px 0}a{color:#14563e;text-underline-offset:3px}aside,small{color:#4b6258}strong{font-weight:680}table{border-collapse:collapse;font-size:14px}td,th{border-bottom:1px solid #cef0df;padding:5px;text-align:left}li{margin:6px 0}.art{margin:16px 0;max-width:100%;height:auto}.section{border-bottom:1px solid #c9d4cd;padding:10px 0}@media print{body{padding:0}article{break-inside:avoid}}</style><body>'''
txt=[head,'<small>Томаты / Кизляр, Дагестан / 4 декабря 2026</small><h1>Умный полив на 2 га</h1><p>Комнатный стенд, пилот в теплице и ещё семь зон. Сначала пройди короткий маршрут, затем открой ведомость материалов.</p>']
paths=[('01-Видео.html','Начать с видео','17 русскоязычных уроков. Вода, управление, проверка и масштабирование.'),('02-Смета-и-испытания.xlsx','Редактируемая смета','Ссылки на товары, расчёт окна полива и протокол на 16 точек.'),('05-Покупки.html','Материалы и ссылки для телефона','Сначала комплект для комнаты, затем общая станция и расходники восьми зон.'),('03-Порядок-работ.pdf','Порядок сборки и закупок','Шесть страниц с расчётом, приёмкой и заданием для продавцов.'),('04-Чертежи-и-фото/index.html','Чертежи и 15 иллюстраций','Стол для стенда, план теплицы, разрез одной зоны, путь воды и сигналы управления.'),('04-Чертежи-и-фото/Чертежи-и-наладка.pdf','Чертежи и наладка в PDF','Версия для печати и работы на участке.'),('06-Технические-заметки.html','Технические заметки','Подбор насоса и трубки, входы и выходы контроллера, кабели и автоматические остановки.')]
for link,title,description in paths:txt+=['<div class="section"><h3><a href="'+link+'">'+title+'</a></h3><p>'+description+'</p></div>']
txt+=['<p><a href="https://kaplya-control-systems.zesty-calf-1740.chatgpt.site">Открыть симулятор полива на телефоне</a></p></body></html>'];(out/'Начать-здесь.html').write_text(''.join(txt))
water=json.loads((d/'water.json').read_text());controls=json.loads((d/'controls.json').read_text());home=json.loads((d/'home.json').read_text())
txt=[head,'<a href="Начать-здесь.html">К комплекту проекта</a><h1>Что покупать по этапам</h1><p>Цены товаров до доставки в Кизляр. Для мастерской используй имеющийся компьютер. ПР103 и кнопку повторно покупать для поля не потребуется.</p>']
def sect(title,rows,open_all=False,field=False):
 txt.append('<details '+('open' if open_all else '')+'><summary>'+title+'</summary>')
 for row in rows:
  amt=(f(row['price'])+' ₽ за '+E(row['unit'])) if row['price'] is not None else 'По запросу'; total=(f(row['price']*row['qty'])+' ₽') if row['price'] is not None else 'По запросу'; link='<a href="'+E(row['url'],quote=True)+'">'+E(urlparse(row['url']).netloc)+'</a>' if row.get('url') else ''
  pilot=' • в пилот входит '+f(row['pilotQty'])+' '+E(row['unit']) if field else ''
  txt.append('<article><h3>'+E(row['item'])+'</h3><p>'+f(row['qty'])+' '+E(row['unit'])+' × '+amt+' • <strong>'+total+'</strong>'+pilot+'</p><p>'+E(row['note'])+'</p><small>'+E(row['quality'])+' · '+link+'</small></article>')
 txt.append('</details>')
sect('Первая покупка для комнаты',home,True)
sect('Инвентарь для замера', [x for x in water+controls if x['stage']=='trial'])
sect('Гидравлика одной и восьми зон',[x for x in water if x['stage']=='field'],field=True)
sect('Автоматика поля, включая существующие детали стенда',[x for x in controls if x['stage']=='field'],field=True)
sect('Опции после обследования',[x for x in water+controls if x['stage']=='extra'])
txt.append('<p><a href="02-Смета-и-испытания.xlsx">Открыть расчёт в Excel</a></p></body></html>');(out/'05-Покупки.html').write_text(''.join(txt))
def inline(s):
 s=E(s);s=re.sub(r'\[([^\]]+)\]\((https?://[^ )]+)\)',r'<a href="\2">\1</a>',s);s=re.sub(r'\*\*(.+?)\*\*',r'<b>\1</b>',s)
 return s
txt=[head,'<a href="Начать-здесь.html">К комплекту проекта</a><h1>Расчёты и сигналы</h1>']
for src in ['notes','controls']:
 table=False
 for line in (d/(src+'.md')).read_text().splitlines()+['']:
  line=line.strip()
  if line.startswith('|'):
   if set(line)<=set('|:- '):continue
   if not table:txt.append('<table>');table=True
   txt.append('<tr>'+''.join('<td>'+inline(c.strip())+'</td>' for c in line.strip('|').split('|'))+'</tr>');continue
  if table:txt.append('</table>');table=False
  if line.startswith('# '):txt.append('<h2>'+inline(line[2:])+'</h2>')
  elif line.startswith('## '):txt.append('<h3>'+inline(line[3:])+'</h3>')
  elif line:txt.append('<p>'+inline(line.removeprefix('* '))+'</p>')
txt.append('</body></html>');(out/'06-Технические-заметки.html').write_text(''.join(txt))
