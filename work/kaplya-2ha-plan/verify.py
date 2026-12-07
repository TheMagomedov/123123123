from pathlib import Path
from html.parser import HTMLParser
from urllib.parse import unquote,urlsplit
from zipfile import ZipFile,ZIP_DEFLATED
import json
from pypdf import PdfReader
from openpyxl import load_workbook
out=Path('outputs/Полив-2-га'); work=Path('work/kaplya-2ha-plan')
class Links(HTMLParser):
 def __init__(self):super().__init__();self.links=[]
 def handle_starttag(self,t,a):
  a=dict(a);self.links.extend([a[x] for x in ('href','src') if x in a])
for html in out.rglob('*.html'):
 p=Links();p.feed(html.read_text())
 for link in p.links:
  if not urlsplit(link).scheme and not link.startswith(('#','//')):assert (html.parent/unquote(urlsplit(link).path)).exists(),(html,link)
p=Links();p.feed((out/'01-Видео.html').read_text());print('Видео и зеркала:',len([x for x in p.links if ('youtube.com/watch' in x or 'rutube.ru/video/' in x)]))
for pdf,nn in [('01-Видео.pdf',4),('03-Порядок-работ.pdf',6),('04-Чертежи-и-фото/Чертежи-и-наладка.pdf',9)]:
 doc=PdfReader(str(out/pdf));assert len(doc.pages)==nn and min(len(p.extract_text()) for p in doc.pages)>100
 if 'Видео' in pdf: assert sum(len(p.get('/Annots',[])) for p in doc.pages)>=17
f=out/'02-Смета-и-испытания.xlsx';v=load_workbook(f,data_only=True)
for k,n in [('C5',953577.96),('C6',306865.06),('C7',646712.90)]:assert abs(v['Смета'][k].value-n)<.005
v2=load_workbook(f,data_only=False)
for o in json.loads((work/'source-links.json').read_text()):assert v2['Смета'][o['cell']].hyperlink.target==o['url']
assert len(list((out/'04-Чертежи-и-фото/assets').glob('*.jpg')))==15 and len(list((out/'04-Чертежи-и-фото/assets').glob('*.svg')))==5
assert json.loads((work/'style.json').read_text())['pass']
with ZipFile('outputs/Кизляр-умный-полив-2-га.zip','w',ZIP_DEFLATED,compresslevel=5) as z:
 for fp in sorted(out.rglob('*')):
  if fp.is_file() and not fp.name.startswith('.') and not fp.name.endswith('ndjson'):z.write(fp,'Полив-2-га/'+fp.relative_to(out).as_posix())
with ZipFile('outputs/Кизляр-умный-полив-2-га.zip') as z:assert z.testzip() is None;print('Архив:',len(z.namelist()),'файлов')
