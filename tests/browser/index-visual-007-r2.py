"""Render the production SVGs in Chromium; no Vue mount."""
import json, subprocess, os
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[2]
data=json.loads(subprocess.check_output(['node','--experimental-strip-types','--input-type=module','-e', '''import {INDEX_VISUAL_SHAPES,indexGraphic,normalizeIndexVisual} from './src/workspace/index-visual.ts'; console.log(JSON.stringify(INDEX_VISUAL_SHAPES.flatMap(shape=>['1','15','Express 100'].map(label=>({shape,label,...indexGraphic(label,'#a65d43',normalizeIndexVisual({shape}))})))));'''],cwd=root,text=True))
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox','--disable-dev-shm-usage'])
    page=b.new_page()
    page.set_content('<div id="root"></div>')
    for x in data:
        result=page.evaluate('''async (g)=>{const root=document.getElementById('root');root.innerHTML=g.svg;const svg=root.firstElementChild,t=svg.querySelector('text'),bb=t.getBBox();const im=new Image();im.src=g.src;await im.decode();return {width:im.naturalWidth,height:im.naturalHeight,inside:bb.x>=-1&&bb.y>=-1&&bb.x+bb.width<=g.width+1&&bb.y+bb.height<=g.height+1}}''',x)
        assert result['width']==x['width'] and result['height']==x['height'],(x['shape'],x['label'],result)
        assert result['inside'],(x['shape'],x['label'],result)
    print(f'{len(data)} SVGs decoded and text inside the viewport')
    b.close()
