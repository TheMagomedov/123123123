from pathlib import Path
from decimal import Decimal
from html import escape
from base64 import b64encode
import json
import subprocess

work = Path(__file__).resolve().parent
output = work.parents[1] / 'outputs' / 'Кизляр — первая капельница.html'
def read(name): return (work / name).read_text(encoding='utf-8')
def amount(value):
    s = f"{value:,.2f}".replace(',', ' ').replace('.', ',')
    return (s[:-3] if s.endswith(',00') else s) + ' ₽'
def cost(row): return Decimal(str(row['price'])) * Decimal(str(row['qty']))
def sumrows(rows): return sum((cost(x) for x in rows), Decimal(0))
def items(rows):
    parts = ['<ul class="items">']
    for row in rows:
        label = escape(row['name'])
        if row.get('url'):
            label = f'<a href="{escape(row["url"],quote=True)}">{label}</a>'
        parts.append(f'<li><span>{label}</span><strong>{row["qty"]} {escape(row["unit"])} × {amount(Decimal(str(row["price"])))} = {amount(cost(row))}</strong><small>{escape(row["note"])}</small></li>')
    parts.append('</ul><p class="subtotal">Всего ' + amount(sumrows(rows)) + '</p>')
    return ''.join(parts)
def md(name):
    renderer = work.parent / 'kaplya-2ha-plan/node_modules/marked/bin/marked.js'
    return subprocess.run(['node',str(renderer)],input=read(name),capture_output=True,check=True,text=True).stdout
panel = json.loads(read('panel.json'))
water = json.loads(read('water.json'))
total = sumrows(panel) + sumrows(water)
image = 'data:image/jpeg;base64,' + b64encode((work/'reference.jpeg').read_bytes()).decode('ascii')
body = read('body.part').replace('{CIRCUIT}',read('circuit.part'))
program = md('logic.md')
program = program.replace('<h1>', '<h3>').replace('</h1>', '</h3>')
document = f'''<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Первая капельница · Кизляр</title><style>{read("style.css")}</style></head>
<body><main><div class="hero"><header><small>Домашний стенд • Кизляр • 4 декабря 2026 г.</small><h1>Первая капельница</h1><p>Один выход шкафа, одна команда с телефона и одна измеренная порция воды.</p><p class="cost">{amount(total)}</p><small>Ориентир на комплект с корпусом. Расчёт предполагает, что роутер и Windows‑компьютер уже есть. Доставка, инструменты и работа электрика считаются отдельно.</small></header><figure><img src="{image}" alt="Эскиз настольного шкафа на восемь зон с мини-ПК, баком, телефоном и приёмным стаканом"><figcaption>Визуализация будущего шкафа. Для первого опыта монтируется лампа Z1. Фактическое положение бака определяется высотой капельницы.</figcaption></figure></div>
<nav aria-label="Разделы"><a href="#buy">Что заказать</a><a href="#assembly">Шкаф</a><a href="#water">Бак и трубки</a><a href="#program">Настройка с телефона</a><a href="#test">Первый запуск</a><a href="#measure">Журнал объёма</a></nav>
<section id="buy"><h2>Заказ в Кизляр</h2><p>Сначала собери у поставщика автоматики позиции для сухого испытания. Параллельно проверь комплектность клапана и закажи водяную ветку. Попроси дать две суммы: за детали и за доставку до пункта выдачи. ПР103 и индикатор MEYERTEC можно запросить у одного поставщика ОВЕН. Мелкий крепёж, бак и поддон можно подобрать в городе по указанным размерам.</p>
<h3>Шкаф и питание</h3>{items(panel)}<h3>Одна ветка с водой</h3>{items(water)}
<p class="notice"><strong>С отдельным мини-ПК — {amount(total + Decimal(35500))}.</strong> Карточка Beelink Mini S12 показывает 35 500 ₽. Выбирай исполнение N95 / 8 ГБ / 256 ГБ, Ethernet, Windows и штатный адаптер. При первом запуске нужен компьютер для загрузки программы. После записи проекта и подключения ПР103 к OwenCloud выключение компьютера не отключает таймер. <a href="https://bee-link.ru/mini-s12">Карточка мини-ПК</a>.</p>
<p>Цены из открытых карточек и расчётные резервы указаны по строкам. Для доставки выбери «Кизляр, Республика Дагестан», запроси сумму до выбранного пункта и уточни комплектацию перед оплатой. Цена пересылки зависит в том числе от склада и упакованного корпуса. <a href="https://www.cdek.ru/ru/">Калькулятор СДЭК</a>.</p>
<p>Подготовь отвёртки, мультиметр для прозвонки и проверки полярности, инструмент для снятия изоляции и обжима наконечников, дрель и оснастку для корпуса и бака. Их можно одолжить или дать изготовителю шкафа разметку для отверстий. Для крепления шкафа и бака нужны подходящие стене анкеры или имеющаяся устойчивая опора. Если у клапана отдельно продаётся штекер с прокладкой для катушки, попроси добавить его в счёт. Семь следующих клапанов, магистральный насос и тепличные трубы выбираются после замеров на участке.</p></section>
{body}<section id="program"><h2>Как включить зону с телефона</h2>{program}</section>
<section id="test"><h2>Первый запуск</h2><ol>
<li><strong>Только лампа, кран закрыт.</strong> Посмотри, что после подачи питания Z1 погашена. Пройди один цикл с телефона по инструкции выше. Проверь сначала таймер на 60 с, затем отдельной пробой нажми красный «Стоп» прямо во время выполнения. Лампа должна немедленно погаснуть.</li>
<li><strong>Проверь повтор и потерю связи.</strong> Два одинаковых пуска подряд должны дать один цикл в пределах местного разрешения. Выключи Wi-Fi телефона после начала отдельной пробы: лампа должна погаснуть по таймеру ПР103. Проверь возврат после «Стоп» и перезапуска питания: до нового подтверждённого запуска выход должен быть выключен. Для следующей пробы дождись очистки очереди команд и отпусти кнопки.</li>
<li><strong>Подключи воду.</strong> После проверки PE специалистом, при снятом питании, подключи собранный клапан параллельно лампе Z1. Поставь цилиндр в поддон. Открой ручной кран, сделай короткий пробный выпуск в поддон с остановкой красной кнопкой. Прочие семь зон оставь свободными.</li>
<li><strong>Сними показание.</strong> После заполнения трубок поставь пустой цилиндр и прогони полные 60 с. Если сосуд близок к полному, останови красной кнопкой. Запиши время и фактические мл. После выключения могут стечь остатки из трубки. Непрерывное течение после этого означает, что нужно закрыть ручной кран и проверить клапан и направление стрелки. После опытов закрой кран и зафиксируй «Стоп».</li></ol></section>
{read("measure.part")}
<section><h2>Если первая попытка не удалась</h2><p><strong>«Нет связи».</strong> Проверь внешнее питание, Ethernet, интернет роутера, регистрацию ПР103 и время обновления статуса. Оставь исполнительную ветвь на «Стоп», пока в облаке есть незавершённые команды.</p><p><strong>Команда записана, лампа погашена.</strong> Посмотри состояние локального разрешения, положение красной кнопки и состояние DO1 в Owen Logic. Если DO1 включён, проследи цепь 24 В от предохранителя до индикатора.</p><p><strong>Лампа горит, воды нет.</strong> Проверь уровень над врезкой, перепад высоты, ручной кран и стрелку клапана. Осмотри магистраль на перегибы и фильтр на загрязнение. Над поддоном проверь проток до капельницы. Запиши ноль как результат опыта.</p></section></main>
<script>{read("measure.js")}</script></body></html>'''
output.write_text(document,encoding='utf-8')
print(output, amount(sumrows(panel)), amount(sumrows(water)), amount(total), amount(total+Decimal(35500)), sep='\n')
