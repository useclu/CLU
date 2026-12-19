"""Production CSS, splitter handler and fit math in Chromium, not mounted Vue."""
from pathlib import Path
import os, subprocess
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[2]
css=(ROOT/'src/workspace/classic-workspace.css').read_text()
workspace=(ROOT/'src/workspace/ClassicWorkspace.vue').read_text()
# Use production handler, not a second implementation of pointer movement.
handler=workspace[workspace.index('function resetSplit()'):workspace.index('function registerEditor')]
js=subprocess.check_output(['node','--input-type=module','-e',"import{stripTypeScriptTypes}from'node:module';import{readFileSync}from'node:fs';console.log(stripTypeScriptTypes(readFileSync('src/workspace/split-workspace.ts','utf8')+'\\n'+readFileSync('core/schematic/editorViewportZoom.ts','utf8')+'\\n'+process.argv[1]).replace(/^export /gm,''))",handler],cwd=ROOT,text=True)
# Reuse the actual workspace shape from the original stacked layout regression.
base=(ROOT/'tests/browser/stacked-workspace-r25.py').read_text();markup=base.split("markup='''",1)[1].split("'''",1)[0]
setup='''const canvas=document.querySelector('.classic-canvas'),sep=canvas.querySelector('.project-divider');let ratio={get value(){return Number(canvas.style.getPropertyValue('--r25-top-track').replace('fr',''))},set value(n){canvas.style.setProperty('--r25-top-track',n+'fr');canvas.style.setProperty('--r25-bottom-track',(100-n)+'fr')}};const placement={pointerId:null},freeDrawing={value:false};function schedule(){};sep.tabIndex=0;sep.addEventListener('pointerdown',startResize);sep.addEventListener('keydown',resizeSplitKey);sep.addEventListener('dblclick',resetSplit);window.fitPair=(papers,manual=false)=>{const a=canvas.querySelector('.project-active-pane'),b=canvas.querySelector('.pane-bottom');const v=[a,b].map(e=>({width:e.clientWidth-20,height:e.clientHeight-46}));const caps=v.map((x,i)=>fitSplitWorkingZoom(x,papers[i]));return {v,caps,zooms:manual?[.3,caps[1]]:caps}};'''
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox']);page=b.new_page();count=0
 for width,height in [(1440,900),(1280,720),(1024,768),(800,700)]:
  for dock in ['left','right','bottom']:
   page.close();page=b.new_page(viewport={'width':width,'height':height});page.on('pageerror',lambda error: print('PAGE ERROR',error,flush=True));page.set_content('<style>'+css+'</style>'+markup)
   if dock!='left':page.evaluate('''dock=>{document.querySelector('main').classList.add('tools-'+dock);document.querySelector('#clu-shared-tool-dock').classList.add('classic-tools-'+dock)}''',dock)
   page.add_script_tag(content='(()=>{'+js+'\n'+setup+'})()')
   def bounds():return page.evaluate('''()=>{const g=s=>{const e=document.querySelector(s),r=e.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,b:r.bottom}};return {a:g('.project-active-pane'),b:g('.pane-bottom'),sep:g('.project-divider'),canvas:g('.classic-canvas'),dock:g('#clu-shared-tool-dock')}}''')
   def check(expected):
    r=bounds();a,c,sep=r['a'],r['b'],r['sep'];assert abs(a['h']/(a['h']+c['h'])*100-expected)<1.5,r;assert abs(a['w']-c['w'])<1,r;assert abs(a['b']+6-sep['y'])<1,r;assert abs(sep['b']+6-c['y'])<1,r
    if dock=='bottom':assert abs(r['dock']['b']-r['canvas']['b'])<1 and abs(c['b']+6-r['dock']['y'])<1,r
    else:assert abs(c['b']-r['canvas']['b'])<1,r
    return r
   r=check(50);count+=1
   total=r['a']['h']+r['b']['h'];x=r['sep']['x']+r['sep']['w']/2;y=r['sep']['y']+r['sep']['h']/2
   page.mouse.move(x,y);page.mouse.down();page.mouse.move(x,y+total*.15,steps=6);page.mouse.up();check(65);count+=1
   page.locator('.project-divider').focus();page.keyboard.press('ArrowUp');check(60);count+=1
   page.keyboard.press('Home');check(50);count+=1
   r=check(50);x=r['sep']['x']+r['sep']['w']/2;y=r['sep']['y']+r['sep']['h']/2;page.mouse.move(x,y);page.mouse.down();page.mouse.move(x,y-total*.4,steps=4);page.mouse.up();check(25);count+=1
   page.locator('.project-divider').dblclick();check(50);count+=1
   for papers in [[{'width':6500,'height':420},{'width':1000,'height':650}],[{'width':6000,'height':300},{'width':5500,'height':320}],[{'width':400,'height':1600},{'width':1800,'height':600}]]:
    res=page.evaluate('p=>fitPair(p)',papers);assert res['zooms']==res['caps'],res
    for v,paper,z in zip(res['v'],papers,res['zooms']):assert paper['height']*z<=v['height']+.01,res
    assert page.evaluate('p=>fitPair(p,true).zooms[1]',papers)==res['zooms'][1];count+=1
 b.close();print(f'{count} R25.2 layout, pointer and zoom scenarios passed in Chromium (isolated fixture)')
