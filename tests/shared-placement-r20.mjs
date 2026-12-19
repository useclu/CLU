import test from 'node:test'
import assert from 'node:assert/strict'
import { createSharedPlacement } from '../src/workspace/shared-placement.ts'
import { fitSplitPaperZoom } from '../core/schematic/editorViewportZoom.ts'
import { readFileSync } from 'node:fs'

function fixture() {
 const log=[], models={left:[],right:[]}, enabled={left:true,right:true}
 const editors=Object.fromEntries(['left','right'].map(id=>{let armed=null;return [id,{
  armPlacement(g){assert.equal(armed,null);armed=g;log.push([id,'arm']);return true},
  movePlacement(){assert.ok(armed);log.push([id,'preview'])},
  finishPlacement(){assert.ok(armed);models[id].push(armed.item.id);log.push([id,'commit']);armed=null},
  cancelPlacement(){assert.ok(armed);log.push([id,'cancel']);armed=null},
 }]}))
 const router=createSharedPlacement(p=>{const id=p.x>=0&&p.x<100?'left':p.x>110&&p.x<=200?'right':null;return id&&enabled[id]?{id,editor:editors[id]}:null})
 const pointer=(x,id=1)=>({pointerId:id,clientX:x,clientY:20,preventDefault(){}})
 const begin=(item,id=1)=>router.begin({id,type:'STOP',item:{id:item},start:{x:-20,y:20},source:{}})
 return {router,pointer,begin,models,log,enabled}
}
test('two independent projects: a shared tool can alternate without preselecting tabs',()=>{
 const f=fixture();for(const [id,x] of [['a',150],['b',40],['c',160],['d',60]]){assert.ok(f.begin(id));f.router.move(f.pointer(x));f.router.finish(f.pointer(x))}
 assert.deepEqual(f.models,{left:['b','d'],right:['a','c']})
 assert.equal(f.log.filter(e=>e[1]==='commit').length,4)
})
test('crossing the divider cancels the old preview before arming the other pane',()=>{
 const f=fixture();f.begin('a');f.router.move(f.pointer(40));f.router.move(f.pointer(105));f.router.move(f.pointer(150));f.router.finish(f.pointer(150));
 assert.deepEqual(f.log,[['left','arm'],['left','preview'],['left','cancel'],['right','arm'],['right','preview'],['right','commit']]);assert.deepEqual(f.models,{left:[],right:['a']})
})
test('pointer release outside the current pane, preview-only pane, cancellation and foreign pointers never commit',()=>{
 const f=fixture();f.begin('a');f.router.move(f.pointer(40));f.router.finish(f.pointer(105));f.enabled.right=false;f.begin('b');f.router.move(f.pointer(150));f.router.finish(f.pointer(150));f.begin('c');f.router.move(f.pointer(40,2));f.router.finish(f.pointer(40,2));assert.equal(f.router.pointerId,1);f.router.move(f.pointer(40));f.router.cancel();assert.equal(f.router.pointerId,null);assert.deepEqual(f.models,{left:[],right:[]})
})
test('existing projects and repeated single/split transitions preserve each model',()=>{
 const f=fixture();f.models.left.push('original-left');f.models.right.push('original-right');
 // The visible pane changes; an armed gesture must be cancelled at each switch.
 for(let i=0;i<3;i++){
  f.enabled.right=false;f.begin('single-'+i);f.router.move(f.pointer(40));f.router.finish(f.pointer(40));
  f.enabled.right=true;f.begin('split-'+i);f.router.move(f.pointer(150));f.router.finish(f.pointer(150));
  f.begin('aborted-'+i);f.router.move(f.pointer(150));f.router.cancel();
 }
 assert.deepEqual(f.models.left,['original-left','single-0','single-1','single-2']);assert.deepEqual(f.models.right,['original-right','split-0','split-1','split-2'])
})
test('split fit uses the available size independently and can fit long plans below manual minimum',()=>{
 const left={width:220,height:400},right={width:520,height:400},paper={width:3500,height:600};const a=fitSplitPaperZoom(left,paper),b=fitSplitPaperZoom(right,paper);assert.ok(a<.1&&b>=.1);assert.ok(a*paper.width<=left.width&&b*paper.width<=right.width);assert.equal(fitSplitPaperZoom({width:0,height:200},paper),null);assert.equal(fitSplitPaperZoom({width:600,height:600},{width:200,height:200}),1)
})
test('workspace routes shared pointer once and editor exposes independent placement/fit operations',()=>{
 const workspace=readFileSync(new URL('../src/workspace/ClassicWorkspace.vue',import.meta.url),'utf8'),editor=readFileSync(new URL('../components/editor/MapEditor.vue',import.meta.url),'utf8');assert.match(workspace,/beginPlacement:beginSharedPlacement/);assert.doesNotMatch(workspace,/for\(const id of paneIds\.value\)sessions\.get\(id\)\?\.editor\?\.beginPlacement/);assert.match(editor,/if\(sharedPlacement\)return;window\.addEventListener\('pointermove',directMove/);assert.match(editor,/props\.split\?fitSplitWorkingZoom:fitNativePaperZoom/);assert.match(editor,/\(!activateSession\|\|activateSession\(\)\)/)
})
