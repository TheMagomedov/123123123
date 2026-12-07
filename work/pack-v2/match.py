from pathlib import Path
import base64,json,os
project=Path(__file__).resolve().parents[2]
roots=(project/'media/originals', project/'outputs')
spool=Path(__file__).resolve().parent/'png'
spool.mkdir(exist_ok=True)
keys=json.loads((Path(__file__).resolve().parent/'sigs.json').read_text())
matches={}
for f in (image for root in roots for image in root.rglob('*.png')):
    if f.stat().st_size<10000:continue
    with f.open('rb') as raw:
        raw.seek(768)
        sig=base64.b64encode(raw.read(96)).decode()
    if sig in keys.values():
        key=next(key for key,val in keys.items() if val==sig)
        matches[key]=f
        dest=spool/(key+'.png')
        if not dest.exists():
            os.link(f,dest)
print('of',len(keys),'matched',sorted(matches),'missing',sorted(set(keys)-set(matches)))
