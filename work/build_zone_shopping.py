from html import escape as h
from pathlib import Path

OUT = Path("outputs/Одна-зона-покупки.html")
links = {
"pc":("Неватека","https://nevateka.ru/catalog/product/2269736/"),
"pc2":("GMKtec Россия","https://www.gmktec.ru/gmktec-nucbox-g3-plus"),
"usb":("Амперка","https://amperka.ru/product/usb-cable-micro"),
"kit":("СадХозТорг","https://sadhoztorg.ru/catalog/tovary_dlya_sada_01/tovary_dlya_poliva/kapelnyy_poliv_1/146440/"),
"zhuk":("Инструкция производителя","https://xn--f1ai0a.xn--p1ai/poliv-zhuk"),
"nipple":("Tavago","https://tavago.ru/armatura-dlya-obvyazki-truboprovodov/rezbovye-fitingi/nippeli/rezbovye-fitingi-valtec-nippel-perekhodnoy-1-2-kh-1-4.html"),
"barb":("Порядок","https://poryadok.ru/catalog/fiting_polivochnyy/803754/"),
"tank":("Петрович","https://petrovich.ru/product/997299/"),
"tray":("ЦСК","https://c-s-k.ru/catalog/tovary_dlya_dachi_otdykha_i_aksessuary/vse_dlya_rassady/ukhod_za_rasteniyami_i_aksessuary/vse_dlya_rassady/138975/"),
"valve":("Карточка DN.ru","https://dn.ru/klapan/klapan-elektromagnitnyi/muftovyi/latunnyi/dn/vs100-et-nc-24vac/dn8"),
"date":("Цена в каталоге DN.ru","https://dn.ru/klapan/klapan-elektromagnitnyi/russia"),
"pass":("Паспорт клапана, п. 5.3","https://dn.ru/storage/certificates/dn/klapan_elektromagnitnyj/vs2w-100-101-300-301/3klapan_yelektromagnitnyj_dn_ru_vs1x_xt_nc_x_du6_50_ru10_pryamogo_dejstviya_atun_nerzhaveyushhaya_stal_ezbovoj.pdf#page=8"),
"supply":("ОЭК24","https://oek24.ru/sredstva-i-sistemy-okhranno-pozharnoj-signalizatsii/istochniki-elektropitaniya/besperebojnye-s-vykhodnym-napryazheniem-24-v/blok-pitaniya-ulichnyj-rezerv-24-3u-ac-detail.html"),
"mks":("Параметры завода","https://r-bp.ru/catalog.html"),
"stop":("Энергоград","https://energogradek.ru/products/knopka-avarijnogo-ostanova-vozvrat-povorotom-2nz"),
"relay":("Амперка","https://amperka.ru/product/troyka-relay"),
"esp":("Амперка","https://amperka.ru/product/esp32-wroom-wifi-devkit-v1"),
"weigh":("АмперКот","https://amperkot.ru/products/diy_nabor_dlya_sborki_vesov_hx711_s_tenzodatchikom_56_kg/24327384.html"),
"float":("Амперка","https://amperka.ru/product/water-level-sensor-straight"),
"r":("Амперка","https://amperka.ru/product/resistor-10k"),
"ff":("Амперка","https://amperka.ru/product/wire-ff"),
"meas":("Позитрон-Кип","https://pozitron-kip.com/plastikovyij-czilindr-250-ml-kartell"),
"mass":("Белапекс","https://belapex.ru/catalog/giri_kalibrovochnye_laboratornye/girya_torgovaya_100_g_m2_nerzh_abs_futlyar/"),
"wood":("Пример заготовки","https://www.ozon.ru/product/fanera-berezovaya-dlya-tvorchestva-naturalnyy-6-mm-20-h-20-sm-1-sht-1594360748/"),
"box":("Корпус IP65","https://ielectrik.ru/product/g2120c/"),
"terminal":("Клеммы","https://www.tinko.ru/catalog/product/247500/"),
"protoboard":("Монтажная плата","https://ampero.ru/product/plata-pechatnaya-maketnaya-5h7sm-zelenaya-maska"),
"fuse":("Держатель предохранителя","https://dinistor.ru/product/630"),
"seal":("Лента ФУМ","https://petrovich.ru/product/104508/"),
"shelf":("Атеси","https://atesy.ru/catalog/12_neytralnoe_oborudovanie/12_06_polki/12_06_02_polka_nastennaya_kukhonnaya_seriya_standart_pnk_s_p/polka_pnk_s_500_300_02_p/"),
"other":("Legrand Shop","https://tumen.legrand-shop.com/silovoe-oborudovanie/transformatory/transformator-obespecheniya-bezopasnosti---230-v12-v-ili-24-v----63-va"),
}
def link(k):
    t, u = links[k]
    return f'<a href="{h(u)}">{h(t)}</a>'
def rub(n):
    return f'{n:,}'.replace(',',' ') + ' ₽'
groups = [
("Компьютер и связь", [
("Мини-ПК GMKtec NucBox G3 Plus","Intel N150, 16 ГБ оперативной памяти, SSD 512 ГБ, Windows 11 Pro. Цена розничная. Для телефона понадобится действующая домашняя сеть Wi-Fi.","1 шт.",44268,["pc"]),
("Кабель USB-A → micro-USB B","Передаёт данные и питает ESP32 от ПК. Длина кабеля 0,8 м.","1 шт.",340,["usb"])]),
("Бак и капельная линия", [
("«Жук» 4725-00, от ёмкости на 30 растений","Магистраль, фильтр, ручной кран, ввод в бак, тройники, капельницы и заглушки. На стенде работает одна стрелка. Второй выход малого тройника заглушают по инструкции.","1 наб.",1999,["kit","zhuk"]),
("Ниппель Valtec VTr.580.N.0402","Наружная G¼″ в клапан, наружная G½″ в штуцер. Для подключения с двух сторон клапана. По 93 ₽ за штуку.","2 шт.",186,["nipple"]),
("Штуцеры «Жук» 330153-00","Внутренняя резьба G½″, ступенчатый наконечник под шланг ½″ или ¾″. В одной упаковке две штуки.","1 уп.",58,["barb"]),
("Контейнер «Кристалл», 5 л с крышкой","Бак 330×190×120 мм. Для пробы налить 2–3 л. Врезку разместить на плоской стенке, выше дна, с доступом к гайке.","1 шт.",402,["tank"]),
("Поддон для рассады, 60×40×6 см","Для сбора воды под стендом. До работы проверить герметичность и вместимость на весь объём заливки. На весы ставится собственное блюдце горшка.","1 шт.",109,["tray"])]),
("Клапан, питание и остановка", [
("Клапан DN.ru D130-05581","VS100-ET-NC-24VAC, нормально закрытый, 24 В переменного тока, входы G¼″, прямого действия от 0 бар. Цена-ориентир по каталогу на 23.11.2026. Согласовать стоимость до оплаты.","1 шт.",2856,["valve","date"]),
("Источник «Резерв-24/3У-АС»","Арт. 227478, закрытый корпус IP56, 24 В переменного тока, 3 А непрерывно, до 3,5 А на 60 секунд. До заказа согласовать применимость узла, см. ниже.","1 шт.",5180,["supply","mks"]),
("Реле Troyka AMP-B010","Питание V от линии 5 В, сигнальный вход S принимает высокий уровень 3,3 В от ESP32. Силовые контакты COM–NO коммутируют цепь клапана.","1 шт.",910,["relay"]),
("Кнопка «Стоп» с фиксацией, возврат поворотом","Две независимые нормально замкнутые группы (2НЗ): одна разрывает питание клапана, вторая передаёт состояние на ESP32. Проверить наличие у продавца.","1 шт.",1695,["stop"])]),
("Контроллер и датчики", [
("ESP-WROOM-32 DevKit v1","Арт. AMP-X414, классический ESP32 с micro-USB. У платы две гребёнки по 15 контактов.","1 шт.",1200,["esp"]),
("Балочный тензодатчик с АЦП HX711","Комплект на 5 или 6 кг по поставке. До монтажа сверить маркировку. Во взвешиваемую массу входят площадка, полный горшок и его поддон.","1 наб.",420,["weigh"]),
("Вертикальный поплавок минимального уровня","Установить так, чтобы при достаточном уровне цепь была замкнута. Проверить состояние мультиметром до установки в бак.","1 шт.",370,["float"]),
("Резисторы 10 кОм, 0,25 Вт","Упаковка на 10 шт. Один резистор удерживает вход реле в состоянии «закрыто» при перезапуске.","1 уп.",60,["r"]),
("Провода Dupont «мама–мама»","Упаковка 20 проводов для проверок плат. В рабочем корпусе закрепить проводку и разгрузить кабели у вводов.","1 уп.",590,["ff"])]),
("Измерение и весовая платформа", [
("Мерный цилиндр Kartell 250 мл","Цена деления 2 мл. Собирает воду из капельницы для независимой проверки показаний с телефона.","1 шт.",1027,["meas"]),
("Гиря 100 г, класс М2","Белапекс, арт. 71038400, с футляром. Для калибровки и повторной проверки весов.","1 шт.",2310,["mass"]),
("Две жёсткие площадки и крепёж","Плановый бюджет. Для малого горшка подойдут заготовки около 20×20 см, проставки и 4 винта под резьбу балки. Один конец балки крепят к основанию, другой к верхней площадке.","1 компл.",800,["wood"])]),
("Монтажные материалы", [
("Корпус, вводы и расходники","Плановый бюджет. Один корпус IP65 около 200×150×75 мм для плат, подходящие гермовводы для каждого кабеля, клеммы, монтажная плата, стойки, провод, наконечники, защита вторичной цепи по проекту электрика, лента ФУМ, стяжки и фиксаторы трубки. Сечения, номинал защиты и количество вводов согласовать с исполнителем.","1 компл.",2500,["box","terminal","protoboard","fuse","seal"])])]
summary = [sum(r[3] for r in rows) for _, rows in groups]
total = sum(summary)
assert (total, total - 44268, total + 2450) == (67280, 23012, 69730)
def group(idx):
    name, rows = groups[idx]
    parts = [f'<section class="items"><h2><span>{h(name)}</span><b>{rub(summary[idx])}</b></h2><table><colgroup><col><col class="qty"><col class="cost"></colgroup><thead><tr><th>Что купить и где</th><th>Кол-во</th><th>За позицию</th></tr></thead><tbody>']
    for name, note, qty, price, refs in rows:
        sources = ' · '.join(link(i) for i in refs)
        parts.append(f'<tr><td><strong>{h(name)}</strong><small>{h(note)}</small><div class="sources">{sources}</div></td><td>{h(qty)}</td><td>{rub(price)}</td></tr>')
    parts.append('</tbody></table></section>')
    return ''.join(parts)

style = """
*{box-sizing:border-box}html{background:#edf1ed}body{max-width:880px;margin:24px auto;color:#18322d;font:16px/1.44 'Segoe UI',system-ui,sans-serif}
article{background:white;padding:32px 38px;margin-bottom:16px;border:1px solid #d5dfd9}
h1{font-size:clamp(28px,5vw,41px);line-height:1.04;margin:6px 0 12px;letter-spacing:-.04em}
h2{font-size:20px;line-height:1.16;margin:18px 0 4px;display:flex;justify-content:space-between;align-items:baseline;gap:12px}
h2 b{font-size:16px;white-space:nowrap}h3{font-size:16px;margin:12px 0 3px}p{margin:5px 0 10px}.kicker{color:#496059;font-size:13px;font-weight:600;letter-spacing:.025em}
.intro{max-width:690px;color:#425650}.totals{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin:18px 0}
.card{background:#eef5ef;padding:12px 15px;border:1px solid #d7e3d9;border-radius:4px}.card span{font-size:13px}.card b{display:block;color:#154a37;font-size:23px}
table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums;table-layout:fixed}col.qty{width:76px}col.cost{width:105px}td{vertical-align:top;padding:8px 0;border-bottom:1px solid #d4dfd9;overflow-wrap:anywhere}td:first-child{padding-right:12px}th{text-align:left;font-size:12px;font-weight:600;color:#52655e;border-bottom:1px solid #71877d;padding:4px 0}
td:not(:first-child),th:not(:first-child){text-align:right;font-size:14px}td:last-child{font-weight:600;white-space:nowrap}td small, .sources{display:block;font-size:13px;line-height:1.35}.sources{margin-top:3px}a{color:#12624b;text-decoration:underline;text-underline-offset:2px}.callout{border-left:3px solid #42785e;padding:3px 0 3px 14px;margin:15px 0}.callout p:last-child{margin-bottom:3px}
footer{margin-top:19px;border-top:1px solid #d4dfd9;padding-top:8px;font-size:12px;color:#52655e}
@media(max-width:580px){body{margin:0 auto}article{padding:18px 14px}.totals{grid-template-columns:1fr;gap:5px}.card{display:flex;align-items:center;justify-content:space-between;padding:6px 10px}.card b{font-size:20px}col.qty{width:42px}col.cost{width:68px}td:not(:first-child),th:not(:first-child){font-size:12px}.sources,td small{font-size:13px}}
@page{size:A4;margin:13mm 14mm 12mm}
@media print{html{background:white}body{max-width:none;margin:0;font:10pt/1.28 'Segoe UI',Arial,sans-serif}article{padding:0;margin:0;border:0;break-after:page}article:last-child{break-after:auto}.kicker,footer{font-size:8pt}h1{font-size:27pt}h2{font-size:15pt;margin:11px 0 3px}h2 b{font-size:12pt}h3{font-size:11pt}th,td:not(:first-child),th:not(:first-child){font-size:9pt}td small,.sources{font-size:8.7pt}.sources{margin-top:2px}.totals{gap:7px;margin:12px 0}.card{padding:7px 10px}.card span{font-size:9pt}.card b{font-size:16pt}td{padding:4px 0}tr{break-inside:avoid}h2,h3{break-after:avoid}.callout{margin:11px 0}.intro{margin-bottom:4px}thead{display:table-header-group}}
"""
page1 = f"""<article><header><div class="kicker">Смета для закупки · 4 декабря 2026 г.</div><h1>Одна зона капельного полива</h1><p class="intro">Домашний стенд для одного томата. Вода идёт самотёком из бака через фильтр и клапан. Телефон отдаёт команду через мини-ПК. Весы показывают, сколько воды дошло до приёмника.</p></header>
<div class="totals"><div class="card"><span>С новым мини-ПК</span><b>{rub(total)}</b></div><div class="card"><span>Со своим ПК</span><b>{rub(total-44268)}</b></div><div class="card"><span>С новым ПК и полкой</span><b>{rub(total+2450)}</b></div></div>
{group(0)}{group(1)}<footer>Суммы указаны в рублях за нужное количество. Ссылки открывают карточки товаров. В бюджет входят 3 300 ₽ оценочных затрат на платформу и монтажные материалы. Итог зависит от города, наличия и цены при заказе.</footer></article>"""
page2 = f"""<article><div class="kicker">Одна зона · оборудование управления</div>{group(2)}
<div class="callout"><h3>До заказа клапана и источника</h3><p>У катушки рабочая мощность 15 ВА. Запросите у DN.ru пусковую мощность именно D130-05581. Электрик сверит её с источником (72 ВА непрерывно, 84 ВА до 60 с), проверит диапазон входа 210–230 В в месте установки, допустимое напряжение на катушке и подготовит подключение с защитным проводником PE. Первое включение выполняют после этой проверки. {link("pass")} · {link("mks")}</p></div>
{group(3)}<footer>Бак ставят на отдельную устойчивую опору. Мини-ПК, его блок питания и сетевые соединения размещают в сухом месте выше возможного разлива.</footer></article>"""
page3 = f"""<article><div class="kicker">Одна зона · наладка и дополнительные расходы</div>{group(4)}{group(5)}
<h2>Дополнительно</h2><h3>Полка для бака · {rub(2450)}</h3><p>Атеси ПНК-С-500.300-02-П, 50×30 см. Производитель указывает 25 кг равномерно распределённой нагрузки. Подберите крепёж под стену. Большой поддон 60×40 см ставят внизу под стендом. При наличии подходящей опоры покупка полки отпадает. {link("shelf")}</p>
<h3>Альтернативный источник · {rub(11998)}</h3><p>Legrand 413098, 230 В → 12/24 В, 63 ВА, на DIN-рейку. У указанного продавца товара нет в наличии. Замена требует проверки пусковой мощности и подходящего шкафа. Расчёт выше использует «Резерв-24/3У-АС». {link("other")}</p>
<h3>Доставка, работа и инструмент</h3><p>Оплата доставки из нескольких магазинов, работа электрика и крепление полки зависят от адреса и условий монтажа. Для самостоятельной механической части понадобятся дрель со сверлом под фактическую врезку, отвёртки, ключи, мультиметр и, для плат без припаянных контактов, паяльник с припоем. Затраты на эти работы и инструменты добавляют к смете отдельно.</p>
<h3>Первая покупка</h3><p>Если дома уже есть компьютер, начните с ESP32, кабеля USB, весов и гири. На сухом столе можно проверить показания и связь с телефоном до монтажа воды. Для полного комплекта со своим ПК, включая защиту, измерение и гидравлику, заложено {rub(total-44268)}.</p>
<footer>Телефон, домашний роутер и горшок с собственным поддоном предполагаются имеющимися. Для заполнения бака и измерения использовать чистую воду. Актуальные условия и наличие подтверждает каждый продавец.</footer></article>"""
OUT.write_text('<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Одна зона капельного полива — смета закупки</title><style>'+style+'</style></head><body>'+page1+page2+page3+'</body></html>',encoding='utf-8')
print(OUT.resolve())
