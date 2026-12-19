"""Optional integration fixture for real browser layout (Python Playwright + Chromium).
Run from CLU: python tests/browser/stop-zone-r23.py
Exercises the production TypeScript hit test, not the full Vue application.
"""
from pathlib import Path
import os, subprocess
from playwright.sync_api import sync_playwright
ROOT = Path(__file__).resolve().parents[2]
source = subprocess.check_output(['node','--input-type=module','-e', '''
import {stripTypeScriptTypes} from 'node:module';
import {readFileSync} from 'node:fs';
for (const f of ['core/schematic/dropRail.ts','core/schematic/toolPlacement.ts']) {
 console.log(stripTypeScriptTypes(readFileSync(f,'utf8')).replace(/^import .*$/gm,'').replace(/^export /gm,''));
}
const map=readFileSync('components/editor/MapEditor.vue','utf8');
const target=map.slice(map.indexOf('function placementSurfaceAt('),map.indexOf('// Simulate the full plan'));
const snap=map.slice(map.indexOf('function directStopAnchor('),map.indexOf('function directMove('));
console.log(stripTypeScriptTypes(target+snap));
'''], cwd=ROOT, text=True)
# Keep the actual highlighted geometry in sync with Branch.vue.
branch = (ROOT/'components/editor/parts/elements/sections/children/Branch.vue').read_text()
assert 'height: max(50%, 5em);' in branch and 'box-sizing: border-box;' in branch
html = '''<style>
* {box-sizing:border-box} body{margin:0;font:16px sans-serif}
.pane{position:absolute;left:100px;top:100px;transform-origin:top left;width:400px}
#right{left:650px}
.branch-wrapper{position:relative;width:300px;height:80px;margin:30px}
.branch-elements{position:relative;display:flex;justify-content:space-evenly;align-items:center;height:80px;transform:translateY(8px);z-index:10;}
.branch-elements.emphasize{margin:0 -2em;padding:0 2em}
.branch-elements:after{position:absolute;pointer-events:none;content:'';top:50%;left:0;right:0;transform:translateY(-50%);border:2px dashed #649aff;box-sizing:border-box;bottom:auto;height:max(50%,5em);min-height:0}
.line{position:absolute;left:0;top:50%;width:100%;transform:translateY(-50%)}
.stop{width:20px;height:20px}.branch-element-handle{width:10px;height:10px}
.free-path-branch{position:absolute;width:100px;height:40px;top:300px;left:30px}
[data-clu-layer-hidden]{display:none}
</style><div id="left" class="pane"></div><div id="right" class="pane"></div>'''
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.environ.get('CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox'])
    page = browser.new_page(viewport={'width':1300,'height':900})
    page.set_content(html)
    page.add_script_tag(content=source+'\nwindow.resolveToolTarget=resolveToolTarget;window.railAt=railAt;window.classicStopZone=classicStopZone;')
    page.evaluate('''() => {for (const id of ['left','right']) document.getElementById(id).innerHTML=`<div class="branch-wrapper" data-branch-id="${id}-classic"><div class="branch-elements open emphasize"><div class="stop" data-id="a"><div class="dot"><div class="branch-element-handle"></div></div></div><div class="stop" data-id="b"><div class="dot"><div class="branch-element-handle"></div></div></div></div><div class="line"><svg width="300" height="20"><g data-line-id="main" transform="translate(0 10)"><path d="M 0 0 L 300 0" stroke="black"/></g></svg></div></div>`;}''')
    test = '''({id,mode,zoom})=>{const pane=document.getElementById(id),owner=pane.querySelector('.branch-wrapper'),list=owner.querySelector('.branch-elements');pane.style.transform=`scale(${zoom})`;const zone=classicStopZone(list),r=owner.getBoundingClientRect();let x=(r.left+r.right)/2,y=zone.bottom-1;if(mode==='outside') y=zone.bottom+25;if(mode==='leftEdge')x=zone.left+1;if(mode==='locked')owner.setAttribute('data-clu-layer-locked','');if(mode==='empty'){list.innerHTML='';owner.querySelector('path').remove()};if(mode==='hidden')owner.setAttribute('data-clu-layer-hidden','');const p={x,y},hit=railAt(pane,p),target=resolveToolTarget(pane,p,'STOP');owner.removeAttribute('data-clu-layer-locked');owner.removeAttribute('data-clu-layer-hidden');return {old:hit?.id??null,id:target?.owner.dataset.branchId??null,index:target?.index??null,point:target?.point??null,railY:owner.querySelector('g').getScreenCTM().f,scope:id}}'''
    count=0
    for zoom in (0.5,1,1.5):
        a=page.evaluate(test,{'id':'left','mode':'inside','zoom':zoom});assert a['old'] is None and a['id']=='left-classic' and a['index']==1 and abs(a['point']['y']-a['railY'])<.1,a;count+=1
    for mode,expected in [('leftEdge','left-classic'),('outside',None),('locked',None),('hidden',None),('empty','left-classic')]:
        a=page.evaluate(test,{'id':'left','mode':mode,'zoom':1});assert a['id']==expected,a
        if mode=='empty': assert a['index']==0,a
        count+=1
    a=page.evaluate(test,{'id':'right','mode':'inside','zoom':1});assert a['id']=='right-classic',a;count+=1
    a=page.evaluate('''()=>{const pane=document.getElementById('right');pane.insertAdjacentHTML('beforeend','<div class="free-path-branch branch-wrapper" data-branch-id="free"><svg width="100" height="40"><path class="free-path-rail" d="M 0 0 L 100 40" stroke="black"/></svg></div>');const r=pane.querySelector('.free-path-rail').getBoundingClientRect();return resolveToolTarget(pane,{x:r.left+r.width/2,y:r.top+r.height/2},'STOP')?.owner.dataset.branchId}''');assert a=='free',a;count+=1
    print(f'{count} R23 scenarios passed in Chromium')
    page.evaluate("""()=>{const pane=document.getElementById('left');pane.querySelector('.branch-elements').innerHTML='<div class="stop" data-id="a"><div class="dot"><div class="branch-element-handle"></div></div></div><div class="stop" data-id="b"><div class="dot"><div class="branch-element-handle"></div></div></div>';pane.querySelector('g').innerHTML='<path d="M 0 0 L 300 0" stroke="black"/>';pane.style.height='250px';}""")
    snap_count=0
    for zoom in (.25,.68,1):
        result=page.evaluate('''({zoom})=>{const pane=document.getElementById('left');pane.style.transform=`scale(${zoom})`;const list=pane.querySelector('.branch-elements'),zone=classicStopZone(list),r=pane.querySelector('.branch-wrapper').getBoundingClientRect(),p={x:(r.left+r.right)/2,y:zone.bottom+7};return {hit:resolveToolTarget(pane,p,'STOP')?.owner.dataset.branchId,far:resolveToolTarget(pane,{x:p.x,y:zone.bottom+55},'STOP')?.owner.dataset.branchId??null,spacer:resolveToolTarget(pane,p,'SPACER')?.owner.dataset.branchId??null}}''',{'zoom':zoom})
        assert result=={'hit':'left-classic','far':None,'spacer':None},result;snap_count+=1
    # Execute the actual MapEditor retention/target functions against real DOM
    # geometry. The model insertion itself is exercised by the Node suite.
    page.evaluate("""()=>{window.runSnap=new Function('pane','mode',`const simulation={value:null},simulationResult={value:null},simulationViewport={value:null},el={value:pane},editorContent={value:pane},line={value:{topology:[]}},toolGesture={type:'STOP',item:{id:'s'}};const layerBlocked=o=>!!o.closest('[data-clu-layer-hidden],[data-clu-layer-locked]'),toIntent=(t,item)=>({ownerId:t.owner.dataset.branchId,index:t.index,item});${placementSurfaceAt.toString()};${directTarget.toString()};${directStopAnchor.toString()};const zone=classicStopZone(pane.querySelector('.branch-elements')),r=pane.querySelector('.branch-wrapper').getBoundingClientRect(),p={x:(r.left+r.right)/2,y:zone.bottom-1},q={x:p.x,y:zone.bottom+(mode==='far'?45:16)};const previous=directStopAnchor(p);toolGesture.stopAnchor=previous;const fresh=directTarget(q);if(mode==='locked')previous.target.owner.setAttribute('data-clu-layer-locked','');const actual=directStopAnchor(q,true);previous.target.owner.removeAttribute('data-clu-layer-locked');return {old:previous?.intent.index,fresh:fresh?.intent??fresh?.index??null,result:actual?.intent.index??null};`);}""")
    for mode in ('near','far','locked'):
        result=page.evaluate("mode=>{const pane=document.getElementById('left');pane.style.transform='scale(1)';return runSnap(pane,mode)}",mode)
        assert result['old']==1 and result['fresh'] is None and result['result']==(1 if mode=='near' else None),result;snap_count+=1
    result=page.evaluate("""()=>{const pane=document.getElementById('right'),r=pane.querySelector('.free-path-rail').getBoundingClientRect(),p={x:r.left+r.width/2,y:r.top+r.height/2+21};return {stop:resolveToolTarget(pane,p,'STOP')?.owner.dataset.branchId,spacer:resolveToolTarget(pane,p,'SPACER')?.owner.dataset.branchId??null};}""")
    assert result=={'stop':'free','spacer':None},result;snap_count+=1
    browser.close()
    print(f'{snap_count} R24.1 magnetic placement scenarios passed in Chromium')
