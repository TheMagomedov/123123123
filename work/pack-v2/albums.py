from pathlib import Path
from html import escape
import json
base=Path('outputs/Капля-комплектации')
art=json.loads(Path('work/pack-v2/art.json').read_text())
families={'h':('01-Дом','Домашние стенды','На балконе или рабочем столе можно измерить воду в одном приёмнике. Снимки показывают, как меняется оборудование при переходе от самотёка к управлению клапаном и к насосу с нижним баком.'),'g':('02-Теплицы','Полив в теплицах','Пройди вдоль пути воды от источника до последней капельницы. С ростом числа зон добавляются насос, коллектор, учёт фактического расхода и контроль давления.')}
for k,(folder,title,subtitle) in families.items():
    directory=base/folder
    prompts=[]
    content=[f'''<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>{title} — фотоальбом</title><link href="../стиль.css" rel="stylesheet"></head><body>
<nav class="top"><strong>Капля · Альбом</strong><a href="../index.html">Начало</a><a href="Комплектации.html">Комплектации</a><a href="../Обучение.html">Учебник</a></nav>
<main><header class="hero"><p class="eyebrow">Фотоальбом · 15 кадров</p><h1>{title}</h1><p class="lead">{subtitle}</p></header>
<p>Открой кадр, чтобы рассмотреть деталь целиком. Изображения созданы встроенным генератором ImageGen для объяснения компоновки. Для подключения сверяй маркировку, паспорт выбранного изделия и таблицу соединений.</p>
<div class="photo-grid">''']
    for i,(name,caption,fam,prompt) in enumerate(art['rows'][k],1):
        src='Фото/'+f'{i:02d}-'+name.replace(' ','-')+'.jpg'
        fam={'A':'Д1','B':'Д2','C':'Д3'}.get(fam,fam)
        content.append(f'<figure id="фото-{i}"><a href="{escape(src)}"><img src="{escape(src)}" loading="lazy" decoding="async" width="1536" height="1024" alt="{escape(name)}"></a><figcaption><span class="eyebrow">{i:02d} · {fam}</span><strong>{escape(name)}</strong>{escape(caption)}</figcaption></figure>')
        prompts.append(f'{i:02d}. {name}\n{art["style"][k]}{prompt}')
    content.append('</div></main><footer><a href="Комплектации.html">Открыть схемы, материалы и цены</a> · <a href="О-кадрах.txt">Запросы к генератору</a></footer></body></html>')
    (directory/'Фото.html').write_text('\n'.join(content))
    (directory/'О-кадрах.txt').write_text('Кадры созданы встроенным генератором ImageGen для наглядной демонстрации принципа работы. Запросы приведены на языке генерации. Иллюстрации для каталога самостоятельные, все фотографии в альбоме доступны в папке Фото.\n\n'+'\n\n'.join(prompts)+'\n')
