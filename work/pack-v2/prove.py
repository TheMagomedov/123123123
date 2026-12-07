from pathlib import Path
from lxml import html
from PIL import Image,ImageDraw,ImageFont
from urllib.parse import urlsplit,unquote
from hashlib import sha256
import zipfile,unicodedata
base=Path('outputs/Капля-комплектации').resolve()
docs={p:html.fromstring(p.read_text()) for p in base.rglob('*.html')}
bad=[]
for p,doc in docs.items():
    for value in doc.xpath('//@href|//@src'):
        url=urlsplit(value)
        if url.scheme or url.netloc:continue
        dst=(p.parent/unquote(url.path)).resolve() if url.path else p
        if not dst.exists():bad.append((p.name,value));continue
        fragment=unquote(url.fragment)
        if fragment and dst in docs and not docs[dst].xpath('//*[@id=$a or @name=$a]',a=fragment):bad.append((p.name,value))
print('html',len(docs),'local link defects',bad)
assert not bad
photos=sorted(base.glob('*/Фото/*.jpg'));assert len(photos)==30
seen=set()
for k in ['01-Дом','02-Теплицы']:
    album=docs[base/k/'Фото.html']
    assert len(album.xpath('//figure'))==15
    piclist=sorted((base/k/'Фото').glob('*.jpg'));assert len(piclist)==15
    contact=Image.new('RGB',(960,760),(240,243,235))
    draw=ImageDraw.Draw(contact)
    for i,photo in enumerate(piclist):
        digest=sha256(photo.read_bytes()).digest();assert digest not in seen;seen.add(digest)
        with Image.open(photo) as im:
            im.load()
            assert im.width>=1000 and im.height>=800
            im.thumbnail((186,133))
            x=(i%5)*192;y=(i//5)*250
            contact.paste(im,(x,y+18));draw.text((x+3,y+1),f'{i+1:02d}',fill='black')
    contact=contact.crop((0,0,960,660))
    contact.save(Path('work/pack-v2')/(k+'-contact.jpg'),quality=80)
course=docs[base/'Обучение.html']
youtube=set(u for u in course.xpath('//a/@href') if 'youtube.com/watch' in u or 'youtu.be/' in u);assert len(youtube)>=15
print('unique photos',len(seen),'YouTube',len(youtube))
dest=base.parent/'Капля-дом-и-теплицы.zip'
with zipfile.ZipFile(dest,'w',zipfile.ZIP_DEFLATED,compresslevel=5) as z:
    for p in sorted(base.rglob('*')):
        if p.is_file() and not p.name.startswith('.'):
            z.write(p,p.relative_to(base.parent))
with zipfile.ZipFile(dest) as z:
    assert z.testzip() is None
    print(dest,len(z.namelist()),dest.stat().st_size)
