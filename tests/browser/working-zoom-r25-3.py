"""Exercise real CSS scrolling + production fit handler in isolated Chromium."""
from pathlib import Path
import os, subprocess
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[2]
editor=(ROOT/'components/editor/MapEditor.vue').read_text()
workspace_css=(ROOT/'src/workspace/classic-workspace.css').read_text()
# Use actual MapEditor style blocks and workspace CSS; only fixture dimensions are added.
import re
css='\n'.join(re.findall(r'<style(?:\s[^>]*)?>(.*?)</style>',editor,re.S))+workspace_css
handler=editor[editor.index('function fitToViewport()'):editor.index('function scheduleFit()')]
js=subprocess.check_output(['node','--input-type=module','-e',"import{stripTypeScriptTypes}from'node:module';import{readFileSync}from'node:fs';console.log(stripTypeScriptTypes(readFileSync('core/schematic/editorViewportZoom.ts','utf8')+'\\n'+process.argv[1]).replace(/^export /gm,''))",handler],cwd=ROOT,text=True)
fixture='''<main class="classic-workspace" style="display:block"><div class="classic-canvas project-split" style="display:block">'''+''.join('''<div class="project-active-pane" style="height:340px;width:100%%;box-sizing:border-box"><div class="map-editor classic-docked" style="height:100%%;width:100%%"><div class="editor-content"><div class="dead-zone"><div class="editor-zoom-space"><div class="editor-zoom-transform"><div class="editor-map-surface" style="width:%dpx;height:%dpx;background:white;position:relative"><b class="end" style="position:absolute;right:0;top:50%%;width:20px;height:20px;background:red"></b></div></div></div></div></div></div></div>'''%p for p in [(11500,850),(7600,650)])+'''</div></main>'''
setup='''window.editors=[...document.querySelectorAll('.project-active-pane')].map(pane=>{const viewport=pane.querySelector('.editor-content'),paper=pane.querySelector('.editor-map-surface'),space=pane.querySelector('.editor-zoom-space'),transform=pane.querySelector('.editor-zoom-transform');const editorContent={value:viewport},el={value:paper},nativeDragActive={value:false},drawingFree={value:false},toolGesture=null,props={split:true};let z=1,auto=true;const viewZoom={get value(){return z},set value(n){z=n;space.style.width=paper.offsetWidth*n+'px';space.style.height=paper.offsetHeight*n+'px';transform.style.transform=`scale(${n})`;transform.dataset.viewZoom=n}};const refit=()=>{if(auto){FIT}};const observer=new ResizeObserver(refit);observer.observe(viewport);refit();return {pane,viewport,paper,fit:refit,manual(n){auto=false;viewZoom.value=n},automatic(){auto=true;refit()},get zoom(){return z}}});window.measure=()=>editors.map(e=>{const v=e.viewport,p=e.paper,r=p.getBoundingClientRect(),vr=v.getBoundingClientRect(),end=p.querySelector('.end').getBoundingClientRect();return {z:e.zoom,w:v.clientWidth,h:v.clientHeight,sw:v.scrollWidth,sh:v.scrollHeight,x:v.scrollLeft,pr:r.right,vr:vr.right,end:end.right,pl:r.left,vl:vr.left}});'''.replace('FIT',handler+'\nfitToViewport()')
# handler uses TS generic querySelector, so substitute its stripped JS.
stripped=js[js.index('function fitToViewport()'):]
setup=setup.replace(handler,stripped)
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox']);page=b.new_page();count=0
 for width in [800,1200,1600]:
  page.close();page=b.new_page(viewport={'width':width,'height':900});page.set_content('<style>'+css+'\nhtml,body{margin:0;width:100%;height:100%}.classic-workspace{width:100%;height:100%}.classic-canvas{width:100%;height:100%;overflow:visible!important}.project-active-pane,.map-editor,.editor-content{display:block!important;visibility:visible!important}.project-active-pane{position:relative!important}.map-editor{position:relative!important}</style>'+fixture)
  page.add_script_tag(content=js+'\n'+setup);page.wait_for_timeout(80)
  m=page.evaluate('measure()');assert all(x['sw']>x['w'] for x in m),m;assert m[0]['z']!=m[1]['z'],m;count+=1
  page.evaluate('editors.forEach(e=>e.viewport.scrollLeft=e.viewport.scrollWidth)');m=page.evaluate('measure()');assert all(x['end']<=x['vr']+1 and x['x']>0 for x in m),m;count+=1
  page.evaluate('editors.forEach(e=>e.viewport.scrollLeft=100);editors.forEach(e=>e.fit())');m=page.evaluate('measure()');assert all(x['x']==100 for x in m),m;count+=1
  prior=m[1]['z'];page.evaluate('editors[0].manual(.31)');assert page.evaluate('measure()[1].z')==prior;count+=1
  page.evaluate("editors[0].pane.style.height='500px';editors[1].pane.style.height='180px'");page.wait_for_timeout(100);m=page.evaluate('measure()');assert m[0]['z']==.31 and m[1]['z']<prior,m;count+=1
  page.evaluate('editors[0].automatic()');m=page.evaluate('measure()');assert m[0]['z']>.20 and m[0]['z']!=m[1]['z'],m;count+=1
 b.close();print(f'{count} R25.3 Chromium working zoom and scroll scenarios passed (isolated fixture)')
