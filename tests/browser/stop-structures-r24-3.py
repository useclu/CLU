"""Test real production DOM hit-testing in representative nested SVG layouts.
This fixture does not mount the Vue app. Native topology persistence is tested
separately by stop-structures-r24-3.mjs.
"""
from pathlib import Path
import os, subprocess
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[2]
source=subprocess.check_output(['node','--input-type=module','-e','''
import {stripTypeScriptTypes} from 'node:module';import {readFileSync} from 'node:fs';
for(const f of ['core/schematic/dropRail.ts','core/schematic/toolPlacement.ts']) console.log(stripTypeScriptTypes(readFileSync(f,'utf8')).replace(/^import .*$/gm,'').replace(/^export /gm,''));
'''],cwd=ROOT,text=True)
html='''<style>
*{box-sizing:border-box}body{margin:0;font:16px sans-serif}.pane{position:absolute;left:30px;top:30px;width:500px;height:720px;transform-origin:top left}#p2{left:630px}.elements.open{position:relative;width:500px;height:850px}.branch-wrapper{position:relative;height:60px;width:270px}.branch-elements{position:relative;height:60px;z-index:10}.branch-elements.emphasize:after{content:'';position:absolute;left:0;right:0;top:50%;height:max(50%,5em);transform:translateY(-50%);border:2px dashed blue;box-sizing:border-box;pointer-events:none}.line{position:absolute;left:0;top:20px}.line svg{overflow:visible}.stop{position:absolute;top:25px;width:10px;height:10px}.branch-element-handle{width:10px;height:10px}.one-way-loop-wrapper{position:absolute;left:75px;top:-30px;width:120px;height:120px}.one-way-loop{position:relative;width:100%;height:100%}.one-way-loop-track{position:absolute;inset:0;width:100%;height:100%;overflow:visible}.one-way-loop-stops{position:absolute;left:0;right:0;height:0}.one-way-loop-stops-main{top:50%}.one-way-loop-stops-detour{top:14%}.placement-bottom .one-way-loop-stops-detour{top:86%}.one-way-loop-stop-slot{position:absolute;top:0;width:8px;height:8px;transform:translate(-50%,-50%)}.free-path-branch{position:absolute;left:0;width:270px;height:80px}.free-path-rail{fill:none;stroke:black}.free-path-branch svg{overflow:visible}[data-clu-layer-hidden]{visibility:hidden!important}
</style><div class="pane" id="p1"></div><div class="pane" id="p2"></div>'''
js='''
function branch(id,top,extra='',empty=false){return `<div class="branch-wrapper" data-branch-id="${id}" style="position:absolute;top:${top}px"><div class="branch-elements emphasize"><div class="stop" data-id="a" style="left:35px"><div class="dot"><div class="branch-element-handle"></div></div></div>${extra}<div class="stop" data-id="b" style="left:235px"><div class="dot"><div class="branch-element-handle"></div></div></div></div><div class="line"><svg width="270" height="20"><g data-line-id="primary" transform="translate(0 10)">${empty?'':'<path d="M 0 0 L 270 0" stroke="black"/>'}</g></svg></div></div>`}
function loop(id,bottom=false){return `<div class="one-way-loop-wrapper" data-id="${id}"><div class="one-way-loop ${bottom?'placement-bottom':'placement-top'}"><svg class="one-way-loop-track" viewBox="0 0 100 100" preserveAspectRatio="none"><path class="one-way-loop-detour-path" d="M 2 50 C 8 50 8 ${bottom?86:14} 20 ${bottom?86:14} L 80 ${bottom?86:14} C 92 ${bottom?86:14} 92 50 98 50" fill="none" stroke="black"/></svg><div class="one-way-loop-stops one-way-loop-stops-main"><div class="one-way-loop-stop-slot" data-id="m1" style="left:28%"></div><div class="one-way-loop-stop-slot" data-id="new" style="left:50%"></div><div class="one-way-loop-stop-slot" data-id="m2" style="left:72%"></div></div><div class="one-way-loop-stops one-way-loop-stops-detour"><div class="one-way-loop-stop-slot" data-id="d1" style="left:28%"></div><div class="one-way-loop-stop-slot" data-id="d2" style="left:72%"></div></div></div></div>`}
function free(id,top,d){return `<div class="free-path-branch branch-wrapper" data-branch-id="${id}" style="top:${top}px"><svg width="270" height="80"><path class="free-path-rail" d="${d}"/></svg></div>`}
function fixture(pane){pane.innerHTML=`<div class="elements open" data-native-section-id="root"><div class="section-element" data-section-element-kind="BRANCH">${branch('classic',0)}</div><div class="fork" data-fork-id="f"><div class="fork-sections"><div class="fork-section">${branch('fork-upper',95)}</div><div class="fork-section">${branch('fork-lower',119)}</div></div></div><div class="parallel-branches"><div class="child-branch">${branch('parallel-upper',190)}</div><div class="child-branch">${branch('parallel-lower',214,'',true)}</div></div><div class="loop" style="position:absolute;top:300px;left:275px"><svg width="60" height="70"><path d="M0 0 Q100 35 0 70" stroke="black" fill="none"/></svg></div>${branch('turn-upper',270)}${branch('turn-lower',340)}${branch('loop-parent',435,loop('loop-top'))}${branch('loop-parent2',570,loop('loop-bottom',true))}${free('free',655,'M 0 0 L 40 0 L 40 15 L 100 15 L 160 65 L 220 25 L 270 25')}${free('free-closed',745,'M 0 0 L 70 0 L 70 40 L 0 40 L 0 0')}</div>`}
function onPath(path,f){const q=path.getPointAtLength(path.getTotalLength()*f).matrixTransform(path.getScreenCTM());return {x:q.x,y:q.y}}
function branchPoint(pane,id,x=150,dy=0){const owner=pane.querySelector(`[data-branch-id="${id}"]`),g=owner.querySelector('g[data-line-id]'),q=new DOMPoint(x,0).matrixTransform(g.getScreenCTM());return {x:q.x,y:q.y+dy}}
function loopPoint(pane,id,side,x=50){const owner=pane.querySelector(`.one-way-loop-wrapper[data-id="${id}"]`),m=owner.querySelector('path').getScreenCTM(),q=new DOMPoint(x,side==='mainStops'?50:id==='loop-bottom'?86:14).matrixTransform(m);return {x:q.x,y:q.y}}
function target(pane,p,type='STOP',options={}){const t=resolveToolTarget(pane,p,type,options);return t?{id:t.kind==='loop'?t.owner.dataset.id:t.owner.dataset.branchId??t.owner.dataset.nativeSectionId,kind:t.kind,index:t.index??null,side:t.loopSide??null}:null}
window.run=({paneId,zoom,mode})=>{const pane=document.getElementById(paneId);fixture(pane);pane.style.transform=`scale(${zoom})`;if(mode==='classic')return target(pane,branchPoint(pane,'classic'));
 if(mode.startsWith('fork-')||mode.startsWith('parallel-')||mode.startsWith('turn-'))return target(pane,branchPoint(pane,mode));
 if(mode==='close-free'){pane.insertAdjacentHTML('beforeend',free('near-free',42,'M 0 0 L 270 0'));const path=pane.querySelector('[data-branch-id="near-free"] path');return target(pane,onPath(path,.5))}
 if(mode.startsWith('loop-')){const [,location,side]=mode.split('-'),id='loop-'+location;return target(pane,loopPoint(pane,id,side), 'STOP',{excludeId:'new'})}
 if(mode==='free'||mode==='free-closed'){const path=pane.querySelector(`[data-branch-id="${mode}"] path`);return target(pane,onPath(path,.39))}
 if(mode==='locked'){const owner=pane.querySelector('[data-branch-id="fork-upper"]');owner.setAttribute('data-clu-layer-locked','');return target(pane,branchPoint(pane,'fork-lower'))}
 if(mode==='spacer'||mode==='separator'||mode==='one-way-tool'){return target(pane,branchPoint(pane,'classic'),{spacer:'SPACER',separator:'AREA_SEPARATOR','one-way-tool':'ONE_WAY_LOOP'}[mode])}
 if(mode==='structural'){const p=branchPoint(pane,'classic');return ['FORK','PARALLEL_BRANCHES','LOOP'].map(t=>target(pane,p,t)?.kind)}
 if(mode==='free-tools'){const p=onPath(pane.querySelector('[data-branch-id="free"] path'),.4);return ['STOP','BRANCH','FORK','PARALLEL_BRANCHES','LOOP','ONE_WAY_LOOP','SPACER','AREA_SEPARATOR'].map(t=>target(pane,p,t)?.kind)}
 if(mode==='outside')return target(pane,{x:10,y:10});
};'''
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox']);page=b.new_page(viewport={'width':1600,'height':1250});page.set_content(html);page.add_script_tag(content=source+js)
    count=0
    for pane in ('p1','p2'):
        for zoom in (.5,.68,1):
            for mode in ('classic','fork-upper','fork-lower','parallel-upper','parallel-lower','turn-upper','turn-lower','free','free-closed','close-free','locked','loop-top-mainStops','loop-top-stops','loop-bottom-mainStops','loop-bottom-stops','spacer','separator','one-way-tool','structural','free-tools','outside'):
                r=page.evaluate('run',{'paneId':pane,'zoom':zoom,'mode':mode})
                if mode=='outside': assert r is None,(pane,zoom,mode,r)
                elif mode=='structural': assert r==['section']*3,(pane,zoom,mode,r)
                elif mode=='free-tools': assert r==['free']*8,(pane,zoom,mode,r)
                elif mode.startswith('loop-'):
                    _,location,side=mode.split('-');assert r['id']=='loop-'+location and r['side']==side and r['index']==1,(pane,zoom,mode,r)
                else:
                    expected={'close-free':'near-free','locked':'fork-lower','spacer':'classic','separator':'classic','one-way-tool':'classic'}.get(mode,mode);assert r and r['id']==expected,(pane,zoom,mode,r)
                count+=1
    b.close();print(f'{count} R24.3 structure/tool targeting scenarios passed in Chromium (isolated fixture)')
