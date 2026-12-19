"""Optional Chromium checks on actual R24 fit and hit-test functions in a DOM fixture.
This does not load the full Vue application. Run from CLU with Python Playwright.
"""
from pathlib import Path
import os, subprocess
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[2]
source=subprocess.check_output(['node','--input-type=module','-e','''
import {stripTypeScriptTypes} from 'node:module';
import {readFileSync} from 'node:fs';
const s=readFileSync('components/editor/LineCanvas.vue','utf8');
console.log(stripTypeScriptTypes(s.slice(s.indexOf('function measureClassicSheetFit('),s.indexOf('function scheduleClassicSheetFit('))));
for(const f of ['core/schematic/dropRail.ts','core/schematic/toolPlacement.ts']) console.log(stripTypeScriptTypes(readFileSync(f,'utf8')).replace(/^import .*$/gm,'').replace(/^export /gm,''));
'''],cwd=ROOT,text=True)
html='''<style>
body{margin:0;background:#222;font:32px Arial,sans-serif}
.editor-zoom-transform{position:absolute;left:60px;top:80px;transform-origin:top left;width:max-content}
.editor-map-surface{position:relative;display:inline-block;width:max-content}
.content{position:relative;box-sizing:content-box;width:240px;min-height:200px;overflow:hidden;background:white;font-size:32px}
.sections-group{width:240px;height:200px;position:relative}
.branch-wrapper{position:absolute;left:20px;top:60px;width:170px;height:90px}
.branch-elements{position:relative;display:flex;align-items:center;justify-content:flex-end;height:90px;z-index:2}
.branch-elements.emphasize:after{content:'';position:absolute;top:50%;transform:translateY(-50%);left:0;right:0;height:max(50%,5em);box-sizing:border-box;border:2px dashed blue;pointer-events:none}
.stop-wrapper{position:relative;width:20px;height:20px;flex:none}
.names{position:absolute;left:0;top:0;height:0}
.regular-label{width:max-content;transform:rotate(-30deg);transform-origin:left bottom;white-space:nowrap;font-size:20px;font-weight:bold}
.dot .branch-element-handle{width:20px;height:20px;background:#fc0;border-radius:50%}
.line{position:absolute;top:50%;left:0;width:100%;height:20px;transform:translateY(-50%)}
.export-hide{opacity:.5}.toolbar{position:absolute;left:800px;top:0;width:200px;height:20px}
.placement-viewport{position:absolute;inset:0;z-index:20;overflow:hidden;pointer-events:none;contain:layout paint}
.placement-viewport *{pointer-events:none!important}.placement-source-hidden{opacity:0}
[data-clu-layer-hidden],[data-clu-layer-hidden] *{visibility:hidden!important;pointer-events:none!important}
</style><div id="zoom" class="editor-zoom-transform" data-view-zoom="1"><div id="paper" class="editor-map-surface"><div class="content"><div class="sections-group"><div class="branch-wrapper" data-branch-id="main"><div class="branch-elements open emphasize"><div class="stop-wrapper" data-id="s"><div class="names"><div class="regular-label export-hide"><span>Arrêt sans nom</span></div></div><div class="dot"><div class="branch-element-handle"></div></div><div class="dot-connections"><div class="toolbar export-hide"></div></div></div></div><div class="line"><svg width="170" height="20"><g data-line-id="primary" transform="translate(0 10)"><path d="M 0 0 L 170 0" stroke="#fc0" stroke-width="4"/></g></svg></div></div></div></div></div><div class="placement-viewport"><div class="draft" style="width:700px;height:400px;background:white"></div></div>'''
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':1300,'height':900})
    page.set_content(html)
    page.add_script_tag(content=source+'''
const sheet=document.querySelector('.content');let classicFitFrame=null;const content={value:sheet},isPreviewing={value:false},fittedContentWidthPx={value:null};
const editorViewZoom=el=>Number(el.closest('.editor-zoom-transform').dataset.viewZoom);
window.runFit=({zoom,hidden,named})=>{
 const wrapper=document.querySelector('#zoom'),stop=sheet.querySelector('.stop-wrapper'),label=sheet.querySelector('.regular-label');
 wrapper.dataset.viewZoom=String(zoom);wrapper.style.transform=`scale(${zoom})`;
 sheet.style.width='240px';stop.toggleAttribute('data-clu-layer-hidden',hidden);label.classList.toggle('export-hide',!named);fittedContentWidthPx.value=null;
 measureClassicSheetFit();const fit=fittedContentWidthPx.value,span=label.querySelector('span');
 const before=span.getBoundingClientRect().right>sheet.getBoundingClientRect().right;
 if(fit!==null)sheet.style.width=fit+'px';
 return {fit,before,after:span.getBoundingClientRect().right<=sheet.getBoundingClientRect().right+1};
};
window.transparentHit=zoom=>{
 const wrapper=document.querySelector('#zoom'),paper=document.querySelector('#paper');wrapper.dataset.viewZoom=String(zoom);wrapper.style.transform=`scale(${zoom})`;
 sheet.querySelector('.stop-wrapper').removeAttribute('data-clu-layer-hidden');paper.classList.add('placement-source-hidden');
 const r=paper.querySelector('path').getBoundingClientRect(),point={x:r.left+r.width/2,y:r.top};
 const target=resolveToolTarget(paper,point,'STOP'),under=document.elementFromPoint(point.x,point.y);
 return {target:target?.owner.dataset.branchId,under:paper.contains(under)};
};''')
    count=0
    for zoom in (.25,.68,1):
        for named in (False,True):
            result=page.evaluate('runFit',{'zoom':zoom,'hidden':False,'named':named});assert result['before'] and result['after'] and 240<result['fit']<600,result;count+=1
        result=page.evaluate('transparentHit',zoom);assert result=={'target':'main','under':True},result;count+=1
        page.evaluate("document.querySelector('#paper').classList.remove('placement-source-hidden')")
    result=page.evaluate('runFit',{'zoom':1,'hidden':True,'named':False});assert 240<result['fit']<600,result;count+=1
    browser.close()
    print(f'{count} R24 Chromium scenarios passed (isolated fixture)')
