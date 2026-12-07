from pathlib import Path
import json,zipfile,os
from lxml import etree as ET
src=Path('outputs/Полив-2-га/02-Смета-и-испытания.xlsx');tmp=src.with_suffix('.tmp')
u='http://schemas.openxmlformats.org/spreadsheetml/2006/main';r='http://schemas.openxmlformats.org/officeDocument/2006/relationships';rel='http://schemas.openxmlformats.org/package/2006/relationships'
p='xl/worksheets/sheet1.xml';rp='xl/worksheets/_rels/sheet1.xml.rels'
with zipfile.ZipFile(src) as z, zipfile.ZipFile(tmp,'w',zipfile.ZIP_DEFLATED) as out:
 sh=ET.fromstring(z.read(p));rs=ET.fromstring(z.read(rp)) if rp in z.namelist() else ET.Element('{%s}Relationships'%rel,nsmap={None:rel})
 hl=ET.Element('{%s}hyperlinks'%u);succ={'printOptions','pageMargins','pageSetup','headerFooter','drawing','extLst'}
 at=next((i for i,n in enumerate(sh) if ET.QName(n.tag).localname in succ),len(sh));sh.insert(at,hl)
 for i,o in enumerate(json.load(open('work/kaplya-2ha-plan/source-links.json'))):
  key=f'webLink{i+1}';ET.SubElement(hl,'{%s}hyperlink'%u,{'ref':o['cell'],'{%s}id'%r:key});ET.SubElement(rs,'{%s}Relationship'%rel,Id=key,Type=r+'/hyperlink',Target=o['url'],TargetMode='External')
 for name in z.namelist():
  if name not in (p,rp):out.writestr(name,z.read(name))
 for name,obj in ((p,sh),(rp,rs)):out.writestr(name,ET.tostring(obj,encoding='utf-8',xml_declaration=True,standalone=True))
os.replace(tmp,src)
