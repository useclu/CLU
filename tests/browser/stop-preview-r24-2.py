"""R4: live stop geometry must be independent of a structural simulation.
Run from CLU with Python Playwright/Chromium. This is an isolated DOM fixture,
not the complete Vue editor; model commits are covered by the Node tests.
"""
from pathlib import Path
import os, subprocess
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[2]
source=subprocess.check_output(['node','--input-type=module','-e','''
import {stripTypeScriptTypes} from 'node:module';
import {readFileSync} from 'node:fs';
for(const f of ['core/schematic/dropRail.ts','core/schematic/toolPlacement.ts']) console.log(stripTypeScriptTypes(readFileSync(f,'utf8')).replace(/^import .*$/gm,'').replace(/^export /gm,''));
const map=readFileSync('components/editor/MapEditor.vue','utf8');
console.log(stripTypeScriptTypes(map.slice(map.indexOf('function placementSurfaceAt('),map.indexOf('// Simulate the full plan'))+map.slice(map.indexOf('function directStopAnchor('),map.indexOf('function directMove('))));
'''],cwd=ROOT,text=True)
html='''<style>
*{box-sizing:border-box}body{margin:0;font:16px sans-serif}
.editor-content{position:absolute;left:30px;top:20px;width:1000px;height:700px;background:#222}
.paper,.simulation-paper{position:absolute;left:100px;top:80px;transform-origin:top left;width:440px;height:350px}
.placement-simulation{position:absolute;left:30px;top:20px;width:1000px;height:700px;pointer-events:none}
.placement-simulation *{pointer-events:none!important}.paper.hide{opacity:0}
.branch-wrapper{position:relative;height:80px;margin-bottom:80px}
.branch-elements{position:relative;height:80px;z-index:10}.branch-elements:after{content:'';position:absolute;top:50%;transform:translateY(-50%);left:0;right:0;height:max(50%,5em);border:2px dashed blue;pointer-events:none;box-sizing:border-box}
.stop{position:absolute;top:35px;width:10px;height:10px}.branch-element-handle{width:10px;height:10px}
.line{position:absolute;left:0;top:30px;width:100%;height:20px}.line svg{overflow:visible}
[data-clu-layer-hidden]{visibility:hidden!important}
</style><div class="editor-content"><div id="live" class="paper"></div></div><div id="overlay" class="placement-simulation placement-ready"><div class="simulation-paper" id="draft"></div></div>'''
script='''
const el={value:document.getElementById('live')},editorContent={value:document.querySelector('.editor-content')};
const simulationViewport={value:{querySelector:s=>document.querySelector(s)}},simulation={value:null},simulationResult={value:null};
const line={value:{topology:[]}};let toolGesture;
const layerBlocked=o=>!!o.closest('[data-clu-layer-hidden],[data-clu-layer-locked]');
const toIntent=(t,item)=>({kind:t.kind,ownerId:t.owner.dataset.branchId,index:t.index??0,item});
function branch(id,width,items){return `<div class="branch-wrapper" data-branch-id="${id}" style="width:${width}px"><div class="branch-elements emphasize">${items.map(([id,x])=>`<div class="stop" data-id="${id}" style="left:${x-5}px"><div class="dot"><div class="branch-element-handle"></div></div></div>`).join('')}</div><div class="line"><svg width="${width}" height="20"><g data-line-id="primary" transform="translate(0 10)"><path d="M 0 0 L ${width} 0" stroke="black"/></g></svg></div></div>`}
function setup(zoom){
 el.value.innerHTML=branch('a',180,[['s1',45],['s2',130]])+branch('b',180,[['s3',45],['s4',130]]);
 const draft=document.getElementById('draft');draft.innerHTML=branch('a',400,[['s1',45],['new',175],['s2',320]])+branch('b',400,[['s3',45],['s4',320]]);
 for(const paper of [el.value,draft])paper.style.transform=`scale(${zoom})`;
 line.value.topology=[];toolGesture={type:'STOP',item:{id:'new'}};simulation.value=null;simulationResult.value=null;el.value.classList.remove('hide');
 const position=(x,y=40)=>{const r=el.value.getBoundingClientRect();return {x:r.left+x*zoom,y:r.top+y*zoom}};
 const first=directStopAnchor(position(85));toolGesture.stopAnchor=first;
 simulation.value={token:1};simulationResult.value={token:1};// live paper remains visible;
 return {position,first,draft};
}
window.run=({zoom,mode})=>{
 const {position,first,draft}=setup(zoom);let anchor;
 if(mode==='leftEnd'||mode==='rightEnd'){
  el.value.classList.add('hide'); // native preview visually replaces the paper, never its hit surface
  const p=position(mode==='leftEnd'?12:170);anchor=directStopAnchor(p);toolGesture.stopAnchor=anchor;
  const release=directStopAnchor({x:p.x+2,y:p.y+1},true);
  return {index:anchor?.intent.index,release:release?.intent.index,owner:release?.target.owner.closest('#live')?.id};
 }
 if(mode==='grow'){const p=position(280);const live=resolveToolTarget(el.value,p,'STOP');anchor=directStopAnchor(p,true);return {live:live?.owner.dataset.branchId??null,index:anchor?.intent.index,owner:anchor?.target.owner.closest('#live')?.id}}
 if(mode==='newExcluded'){anchor=directStopAnchor(position(85));return {index:anchor?.intent.index,owner:anchor?.intent.ownerId}}
 if(mode==='cross'){anchor=directStopAnchor(position(155));return {index:anchor?.intent.index,owner:anchor?.intent.ownerId}}
 if(mode==='hysteresis'){anchor=directStopAnchor(position(45-4/zoom));return {index:anchor?.intent.index}}
 if(mode==='other'){anchor=directStopAnchor(position(85,200));return {owner:anchor?.intent.ownerId,index:anchor?.intent.index,live:anchor?.target.owner.closest('#live')?.id}}
 if(mode==='locked'){el.value.querySelector('[data-branch-id="a"]').setAttribute('data-clu-layer-locked','');anchor=directStopAnchor(position(250),true);return {index:anchor?.intent.index??null}}
 if(mode==='lockedOther'){el.value.querySelector('[data-branch-id="b"]').setAttribute('data-clu-layer-locked','');anchor=directStopAnchor(position(85,200),true);return {owner:anchor?.intent.ownerId??null}}
 if(mode==='far'){anchor=directStopAnchor(position(250,320),true);return {index:anchor?.intent.index??null}}
 if(mode==='stale'){simulationResult.value={token:0};anchor=directStopAnchor(position(280),true);return {index:anchor?.intent.index??null}}
 if(mode==='switchRelease'){anchor=directStopAnchor(position(85,200),true);return {owner:anchor?.intent.ownerId,index:anchor?.intent.index}}
 if(mode==='oldExcluded'){return {normal:resolveToolTarget(draft,position(250),'STOP')??null,explicit:resolveToolTarget(draft,position(250),'STOP',{draft:true,excludeId:'new'})?.index}}
};'''
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':1300,'height':900});page.set_content(html);page.add_script_tag(content=source+script)
    count=0
    cases={'leftEnd':{'index':0,'release':0,'owner':'live'},'rightEnd':{'index':2,'release':2,'owner':'live'},'grow':{'live':None,'index':None,'owner':None},'newExcluded':{'index':1,'owner':'a'},'cross':{'index':2,'owner':'a'},'hysteresis':{'index':1},'other':{'owner':'b','index':1,'live':'live'},'locked':{'index':None},'lockedOther':{'owner':None},'far':{'index':None},'stale':{'index':None},'switchRelease':{'owner':'b','index':1},'oldExcluded':{'normal':None,'explicit':1}}
    for zoom in (.5,.68,1):
        for mode,expected in cases.items():
            result=page.evaluate('run',{'zoom':zoom,'mode':mode});assert result==expected,(zoom,mode,result,expected);count+=1
    browser.close();print(f'{count} R24.2 preview-geometry scenarios passed in Chromium')
