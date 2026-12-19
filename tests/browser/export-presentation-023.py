from pathlib import Path
import subprocess,os
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[2]
source=subprocess.check_output(['node','--input-type=module','-e', '''import {stripTypeScriptTypes} from 'node:module';import {readFileSync} from 'node:fs';for(const f of ['core/export-presentation.ts','src/workspace/export-presentation.ts'])console.log(stripTypeScriptTypes(readFileSync(f,'utf8')).replace(/^import .*$/gm,'').replace(/^export /gm,''));'''],cwd=root,text=True)
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox']);page=b.new_page();page.set_content('<html><body></body></html>');page.add_script_tag(content=source);count=0
 for bg in ['white','transparent','custom']:
  for title in [False,True]:
   for margin in [0,16,64]:
    result=page.evaluate('''async ({bg,title,margin})=>{const f={margin,background:bg,color:'#ff0000',title};const svg=frameSvg('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100"><rect width="200" height="100" fill="#00ff00"/></svg>',f,'A & B');const d=presentationDimensions(200,100,f);const doc=new DOMParser().parseFromString(svg,'image/svg+xml');if(doc.querySelector('parsererror'))throw Error(svg);const img=await svgToPng(svg,2);const decoded=await imageReady(img.data);const c=document.createElement('canvas');c.width=img.width;c.height=img.height;const ctx=c.getContext('2d');ctx.drawImage(decoded,0,0);const inner=Array.from(ctx.getImageData((d.x+50)*2,(d.y+50)*2,1,1).data);const outer=Array.from(ctx.getImageData(0,0,1,1).data);const source=document.createElement('canvas');source.width=200;source.height=100;source.getContext('2d').fillRect(0,0,200,100);const raster=frameCanvas(source,f,'A & B');const wrapper=rasterSvg(raster.data,raster.width,raster.height);const loaded=await imageReady(svgData(wrapper));return {valid:doc.documentElement.localName==='svg',width:img.width,height:img.height,inner,outer,wrapper:loaded.naturalWidth===raster.width&&loaded.naturalHeight===raster.height,expected:[d.width*2,d.height*2]}}''',{'bg':bg,'title':title,'margin':margin})
    assert result['valid'] and result['wrapper'] and [result['width'],result['height']]==result['expected'] and result['inner']==[0,255,0,255],result
    if margin or title: assert result['outer']=={'white':[255,255,255,255],'transparent':[0,0,0,0],'custom':[255,0,0,255]}[bg],result
    count+=1
 b.close();print(f'{count} isolated export render scenarios passed in Chromium')
