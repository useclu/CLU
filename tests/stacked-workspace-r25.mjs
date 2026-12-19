import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { chooseSplitSlot, splitRatioAt, splitTargets } from '../src/workspace/split-workspace.ts'
import { createSharedPlacement } from '../src/workspace/shared-placement.ts'
import { parseClassicState } from '../src/workspace/classic-storage.ts'
import { createBlankLine } from '../src/workspace/classic-library.ts'
const open=['a','b','c','d','e']
test('any ordered pair of five open projects can be displayed without changing the open list',()=>{
 for(const a of open)for(const b of open.filter(id=>id!==a)){
  let pair=chooseSplitSlot(open,['a','b'],0,a);pair=chooseSplitSlot(open,pair,1,b);assert.deepEqual(pair,[a,b])
 }
 assert.deepEqual(open,['a','b','c','d','e'])
})
test('choosing an already displayed project swaps slots, and unknown ids are ignored',()=>{
 const pair=['d','e'];assert.deepEqual(chooseSplitSlot(open,pair,0,'e'),['e','d']);assert.deepEqual(chooseSplitSlot(open,pair,1,'d'),['e','d']);assert.deepEqual(chooseSplitSlot(open,pair,1,'absent'),pair);assert.deepEqual(pair,['d','e'])
})
test('vertical divider uses height, starts at half, clamps and rejects invalid dimensions',()=>{
 assert.equal(splitRatioAt(400,100,600),50);assert.equal(splitRatioAt(280,100,600),30);assert.equal(splitRatioAt(0,100,600),25);assert.equal(splitRatioAt(800,100,600),75);assert.equal(splitRatioAt(400,100,0),null)
})
test('view commands target the ordered pair, either pane, or only the single active project',()=>{
 assert.deepEqual(splitTargets(['d','e'],'e',true,'both'),['d','e']);assert.deepEqual(splitTargets(['d','e'],'e',true,'top'),['d']);assert.deepEqual(splitTargets(['d','e'],'d',true,'bottom'),['e']);assert.deepEqual(splitTargets(['d','e'],'c',false,'both'),['c'])
})
test('local recovery preserves arbitrary pair, ratio, independent previews and all five projects',()=>{
 const entries=open.map(id=>({id,name:id,updatedAt:1,project:{version:'1.0.0',presetBased:false,line:createBlankLine(),customIndices:[]}}));const state={schema:2,activeId:'e',entries,drafts:[],openIds:open,workspace:{split:true,splitIds:['d','e'],ratio:62,views:{d:{zoom:.5,fit:true,preview:'RATP'},e:{zoom:.8,fit:false,preview:null}}}};const saved=parseClassicState(JSON.parse(JSON.stringify(state)));assert.deepEqual(saved.openIds,open);assert.deepEqual(saved.workspace.splitIds,['d','e']);assert.equal(saved.workspace.ratio,62);assert.equal(saved.workspace.views.d.preview,'RATP');assert.equal(saved.workspace.views.e.zoom,.8);assert.equal(saved.entries.length,5)
})
test('all creation tools route once to the intended upper or lower editor; separator cancels',()=>{
 const kinds=['BRANCH','FORK','PARALLEL_BRANCHES','LOOP','ONE_WAY_LOOP','STOP','SPACER','AREA_SEPARATOR'];const result=[];const editors=Object.fromEntries(['d','e'].map(id=>{let armed;return [id,{armPlacement(g){armed=g;return true},movePlacement(){assert.ok(armed)},finishPlacement(){result.push([id,armed.type]);armed=null},cancelPlacement(){armed=null}}]}));const router=createSharedPlacement(p=>{const id=p.y<100?'d':p.y>110&&p.y<210?'e':null;return id?{id,editor:editors[id]}:null});let n=0;for(const kind of kinds)for(const [id,y] of [['d',50],['e',160]]){n++;router.begin({id:n,type:kind,item:{},start:{x:0,y:0},source:{}});const e={pointerId:n,clientX:50,clientY:y,preventDefault(){}};router.move(e);router.finish(e);assert.deepEqual(result.at(-1),[id,kind])}assert.equal(result.length,16);router.begin({id:++n,type:'STOP',item:{},start:{x:0,y:0},source:{}});router.move({pointerId:n,clientX:50,clientY:50,preventDefault(){}});router.finish({pointerId:n,clientX:50,clientY:105,preventDefault(){}});assert.equal(result.length,16)
})
test('production template uses horizontal divider, one shared dock, independent zoom and no pane titles',()=>{
 const read=f=>readFileSync(new URL(f,import.meta.url),'utf8');const workspace=read('../src/workspace/ClassicWorkspace.vue'),pane=read('../src/workspace/ProjectPane.vue'),editor=read('../components/editor/MapEditor.vue');assert.match(workspace,/aria-orientation="horizontal"/);assert.match(workspace,/id="clu-shared-tool-dock"/);assert.match(workspace,/!split\|\|id===paneIds\[0\]/);assert.match(pane,/:zoom-target="zoomTarget"/);assert.match(workspace,/:zoom-target="!geoMode&&id===activeId&&!split\?/);assert.match(editor,/v-else-if="!drawingFree" class="editor-view-controls"/);assert.match(editor,/<Teleport v-if="props.zoomTarget && !drawingFree"/);assert.doesNotMatch(pane,/project-pane-label/);assert.match(editor,/<Teleport :to="props.sharedDockTarget/)
})
