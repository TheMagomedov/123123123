from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
import json
from lxml import etree as ET

output = Path("outputs/Смета-умной-теплицы.xlsx")
linkmap = json.loads(Path("work/green-cost/sources.json").read_text())
sheet_ns = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
office = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
package = "http://schemas.openxmlformats.org/package/2006/relationships"
def qualified(space, tag):
    return "{%s}%s" % (space, tag)
def xml(root):
    return ET.tostring(root, encoding="UTF-8", xml_declaration=True, standalone=True)

with ZipFile(output) as source:
    parts = {p: source.read(p) for p in source.namelist()}
for i, (sheetname, links) in enumerate(linkmap.items(), 1):
    path = f"xl/worksheets/sheet{i}.xml"
    rel_path = f"xl/worksheets/_rels/sheet{i}.xml.rels"
    root = ET.fromstring(parts[path])
    relroot = ET.fromstring(parts[rel_path]) if rel_path in parts else ET.Element(qualified(package,"Relationships"),nsmap={None:package})
    node = ET.Element(qualified(sheet_ns,"hyperlinks"))
    following = {"printOptions","pageMargins","pageSetup","headerFooter","rowBreaks","colBreaks","customProperties","cellWatches","ignoredErrors","smartTags","drawing","legacyDrawing","legacyDrawingHF","picture","oleObjects","controls","webPublishItems","tableParts","extLst"}
    index = next((idx for idx,e in enumerate(root) if ET.QName(e).localname in following),len(root))
    root.insert(index,node)
    for j,(cell,url) in enumerate(links.items(),1):
        rid=f"rIdSource{j}"
        ET.SubElement(node,qualified(sheet_ns,"hyperlink"),{"ref":cell, qualified(office,"id"):rid})
        ET.SubElement(relroot,qualified(package,"Relationship"),{"Id":rid,"Type":office+"/hyperlink","Target":url,"TargetMode":"External"})
    parts[path] = xml(root)
    parts[rel_path] = xml(relroot)
with ZipFile(output,"w",compression=ZIP_DEFLATED) as out:
    for p,data in parts.items():out.writestr(p,data)
