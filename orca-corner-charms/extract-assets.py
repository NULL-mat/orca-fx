from pathlib import Path
from PIL import Image
import argparse
p=argparse.ArgumentParser()
p.add_argument('atlas')
p.add_argument('--out',default='assets')
args=p.parse_args()
im=Image.open(args.atlas).convert('RGBA')
if im.size!=(1536,1024): raise SystemExit('Expected 1536×1024 atlas')
regions=[
 ('santa',(0,0,535,512)), ('bell',(535,0,970,512)), ('seal',(970,0,1536,512)),
 ('pixelcat',(0,512,520,1024)), ('moon',(520,512,995,1024)), ('pine',(995,512,1536,1024)),
]
out=Path(args.out);out.mkdir(parents=True,exist_ok=True)
for name,region in regions:
    crop=im.crop(region)
    alpha=crop.getchannel('A')
    mask=alpha.point(lambda v: 255 if v>=12 else 0)
    bbox=mask.getbbox()
    if bbox is None: raise SystemExit(f'{name}: empty asset')
    x0,y0,x1,y1=bbox
    crop=crop.crop((max(0,x0-7),max(0,y0-7),min(crop.width,x1+7),min(crop.height,y1+7)))
    crop.putalpha(crop.getchannel('A').point(lambda v: 0 if v<4 else min(255,round(v*255/254))))
    crop.save(out/f'{name}.webp','WEBP',lossless=True,method=6,exact=False)
    print(name,crop.size,crop.getchannel('A').getextrema())
