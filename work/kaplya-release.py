import json, shutil, sys, zipfile
from pathlib import Path
from PIL import Image, ImageDraw
site=sys.argv[1]
output=Path('outputs'); src=Path('work/kaplya-stations'); intermediate=Path('work/kaplya-qa')
guide=Path('work/kaplya-service-src/Начать-здесь.md').read_text()
pos=guide.index('## Открыть пульт на телефоне')
guide=guide[:pos]+f'## Попробовать по ссылке\n\n[Открыть свой пульт]({site}). Сайт опубликован с доступом владельца. Войди на телефоне в тот же аккаунт ChatGPT. На iPhone открой ссылку в Safari и выбери «Поделиться» → «На экран Домой». На Android в меню поддерживаемого браузера можно выбрать установку. Для второго независимого владельца воспользуйся домашней версией ниже. Локальная и опубликованная версии хранят профили и историю отдельно.\n\n'+guide[pos:].replace('## Открыть пульт на телефоне','## Запустить домашнюю версию',1)
zip_path=output/'Капля-Пульт-для-дома-и-теплицы.zip'
with zipfile.ZipFile(zip_path,'w',zipfile.ZIP_DEFLATED) as z:
    for p in sorted([*(src/'public').rglob('*'),*(src/'local').rglob('*'),src/'lib/stations.mjs']):
        if p.is_file(): z.write(p, 'Капля/'+p.relative_to(src).as_posix())
    z.writestr('Капля/Начать-здесь.md', guide)
matrix=json.loads((intermediate/'launch-matrix.json').read_text()); scale=8; pad=4; size=(len(matrix)+pad*2)*scale
code=Image.new('RGB',(size,size),'white'); draw=ImageDraw.Draw(code)
for i,row in enumerate(matrix):
    for j,dark in enumerate(row):
        if dark:
            x=(pad+j)*scale;y=(pad+i)*scale
            draw.rectangle((x,y,x+scale-1,y+scale-1),fill='#12382e')
code.save(output/'Капля-открыть-на-телефоне.png',optimize=True)
shutil.copyfile(intermediate/'mobile-pult.png',output/'Капля-мобильный-пульт.png')
with zipfile.ZipFile(zip_path) as z:
    assert z.testzip() is None
    assert len(z.namelist())==len(set(z.namelist()))
    assert z.getinfo('Капля/local/start-macos.command').external_attr >> 16 & 0o111
    assert all('/data/' not in n and 'credential' not in n for n in z.namelist())
print('Архив содержит',len(z.namelist()),'файлов. Размер QR',code.size)
