import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
const read = p => readFileSync(new URL(p, import.meta.url), 'utf8')
const branch = read('../components/editor/parts/elements/sections/children/Branch.vue')
const map = read('../components/editor/MapEditor.vue')
const canvas = read('../components/editor/LineCanvas.vue')
const simulation = read('../components/editor/PlacementSimulation.vue')
const extract = (s, first, last) => stripTypeScriptTypes(s.slice(s.indexOf('function '+first+'('),s.indexOf('function '+last+'(')))
const update = extract(branch,'updateHorizontalTerminusBounds','visibleRailBounds')
function rail({count=1,preset=false,terminal=false,connected=false,width=100,lastX=0}={}) {
 const stops=Array.from({length:count},(_,i)=>({id:`s${i}`,$stop:{terminus:terminal&&i===count-1}}));
 const a={value:999}, b={value:999};
 new Function('horizontalTerminusStartX','horizontalTerminusEndX','branchLines','isTramHorizontal','el','branchStops','line','editorLayoutRect','elements','isUnconnectedOuterBranchEnd','project','findStopElement','branchLength','stopAnchorX',update+'\nupdateHorizontalTerminusBounds()')(
 a,b,{value:[{}]},{value:false},{value:{}},{value:stops},{value:{querySelector:()=>({})}},()=>({left:0,top:0,width,height:20}),{value:stops},()=>!connected,{presetBased:preset},id=>({id}),{value:width},()=>lastX);
 return {start:a.value,end:b.value};
}
test('first non-terminal stop on a new standalone branch does not collapse the working rail',()=>{
 assert.deepEqual(rail(),{start:null,end:null});
 assert.deepEqual(rail({count:2,lastX:60}),{start:null,end:60});
 assert.deepEqual(rail({preset:true,lastX:20}),{start:null,end:20});
 assert.deepEqual(rail({terminal:true,lastX:20}),{start:20,end:20});
 assert.deepEqual(rail({connected:true,lastX:60}),{start:null,end:null});
 assert.match(branch,/watch\(branchLength, \(\) => scheduleConnectionBridgeUpdate\(\), \{ flush: 'post' \}\)/);
});
test('only an up-to-date full preview replaces the visual source; structural tools use it without intercepting pointer events; stops keep live geometry',()=>{
 assert.match(map,/placement-source-hidden': !!simulationResult && simulationResult\.token === simulation\?\.token/);
 assert.match(map,/\.placement-source-hidden\{opacity:0\}/);
 assert.match(map,/\.placement-viewport\{[^}]*pointer-events:none/);
 assert.match(map,/const target=resolveToolTarget\(paper,p,g.type,options\)/);
 assert.doesNotMatch(map,/resolveToolTarget\(draft,p,'STOP'/);
 assert.match(map,/v-if="classicDropPreview && !isPreviewing && !simulationResult"/);
 assert.match(map,/:hidden-ids="layerHidden"/);
 assert.match(simulation,/toggleAttribute\('data-clu-layer-hidden'/);
});
const measure=extract(canvas,'measureClassicSheetFit','scheduleClassicSheetFit');
function fit({placeholder=true,hidden=false,zoom=1,stop=true}={}){
 const current={value:null};
 const make=(right,name=false,exportHide=false,hidden=false)=>({getBoundingClientRect:()=>({width:10*zoom,height:10*zoom,right:100+right*zoom}),closest:sel=>sel==='.stop-wrapper .names'&&name||sel==='.export-hide'&&exportHide||sel==='[data-clu-layer-hidden]'&&hidden?{}:null});
 const sheet={querySelector:()=>({offsetWidth:2400,querySelectorAll:()=>stop?[{}]:[]}),getBoundingClientRect:()=>({left:100}),querySelectorAll:()=>[make(100),make(400,true,placeholder,hidden),make(999,false,true)]};
 new Function('classicFitFrame','content','isPreviewing','fittedContentWidthPx','topologyWidthEm','editorViewZoom','getComputedStyle',measure+'\nmeasureClassicSheetFit()')(null,{value:sheet},{value:false},current,{value:0},()=>zoom,()=>({fontSize:'32',paddingLeft:'0',paddingRight:'0'}));return current.value;
}
test('sheet fit includes temporary unnamed labels without including export-only controls',()=>{
 for(const zoom of [.25,.68,1,1.5]){assert.equal(fit({zoom}),490);assert.equal(fit({zoom,placeholder:false}),490);assert.equal(fit({zoom,hidden:true}),490);assert.equal(fit({zoom,stop:false}),null)}
});
