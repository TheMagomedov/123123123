from pathlib import Path
from PIL import Image
import json
project=Path(__file__).resolve().parents[2]
base=project/'outputs/Капля-комплектации'
spool=Path(__file__).resolve().parent/'png'
rows=json.loads((Path(__file__).resolve().parent/'art.json').read_text())['rows']
for file in sorted(spool.glob('*.png')):
    if file.stat().st_size<12000: continue
    with file.open('rb') as raw:
        raw.seek(-12,2)
        if b'IEND' not in raw.read(): continue
    stem=file.stem
    family=stem[0]
    number=int(stem[1:])
    title=rows[family][number-1][0]
    dest=base/('01-Дом' if family=='h' else '02-Теплицы')/'Фото'/(f'{number:02d}-'+title.replace(' ','-')+'.jpg')
    with file.open("rb") as f: prefix=f.read(4096)
    src_pool=project/'media/originals'
    pool=[file]
    for alternate in src_pool.glob("*.png"):
        if alternate.stat().st_size>10000:
            with alternate.open("rb") as f:
                if f.read(4096)==prefix: pool.append(alternate)
    for source in pool:
        try:
            with Image.open(source) as im:
                im.load()
                assert im.width>=1000 and im.height>=800
                im.convert("RGB").save(dest,"JPEG",quality=90,optimize=True,subsampling=0)
            break
        except (OSError,ValueError) as err:
            print(stem,repr(err))
    else: continue
    with Image.open(dest) as out:
        out.verify()
    file.with_suffix('.b64').unlink(missing_ok=True)
    file.unlink()
    print(stem,end=" ")
print('ok, retained', len(list(base.glob('*/Фото/*.jpg'))))
