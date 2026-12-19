import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
import { createNativeBranch, createNativeSection, createNativeElement, findNativeSlot } from '../core/schematic/nativeBranch.ts'
import { stopTopologyForDrop } from '../core/schematic/placementSimulation.ts'
const source=readFileSync(new URL('../components/editor/MapEditor.vue',import.meta.url),'utf8')
const code=stripTypeScriptTypes(source.slice(source.indexOf('function directStopAnchor('),source.indexOf('\nconst directUp=')))
let serial=0;const id=()=>`snap-${++serial}`
function setup({free=false}={}){
 const a=createNativeBranch(id,free?{points:[{x:0,y:0},{x:100,y:0}],positions:{},snap:true,rounding:8,closed:false,placement:{}}:undefined),b=createNativeBranch(id),stop=createNativeElement('STOP',id)
 if(!free)a.$branch.elements.push(createNativeElement('STOP',id),createNativeElement('STOP',id))
 const line={value:{topology:[createNativeSection(id,0,[a,b])]}};const ownerA={dataset:{branchId:a.id},isConnected:true,closest:()=>null},ownerB={dataset:{branchId:b.id},isConnected:true,closest:()=>null};let nextTarget=null,visibleTarget=null,inside=true,locked=false,lookups=0;const simulations=[];const simulation={value:null},simulationResult={value:null},simulationViewport={value:null};const draft={};
 const target=(branch=a,index=1,fraction=.35)=>({kind:branch===a&&free?'free':'classic',owner:branch===a?ownerA:ownerB,ownerId:branch.id,index,fraction,point:{x:100,y:100}})
 const directTarget=()=>{lookups++;return inside&&!locked?nextTarget:null}
 const params={line,el:{value:{contains:o=>o===ownerA||o===ownerB,querySelectorAll:()=>[ownerA,ownerB]}},placementSurfaceAt:()=>inside,layerBlocked:()=>locked,directTarget,toIntent:(t,item)=>({kind:t.kind,ownerId:t.ownerId,index:t.index,fraction:t.kind==='free'?t.fraction:undefined,item}),stopTopologyForDrop,uuidv4:id,activateSession:()=>true,clearClassicPreview:()=>{},releaseTool:()=>{},sharedPlacement:true,simulation,simulationResult,simulationViewport,resolveToolTarget:()=>visibleTarget,viewZoom:{value:1},capturePlacementView:()=>null,grabTool:()=>{},classicDropPreview:{value:null},requestSimulation:(t,item,intent)=>simulations.push(intent),initial:{id:1,active:true,type:'STOP',item:stop,start:{x:0,y:0},target:null,source:{}}}
 const fn=new Function(...Object.keys(params),`let toolGesture=initial,placementView=null;${code};return {directMove,finishDirect,get anchor(){return toolGesture?.stopAnchor}}`)(...Object.values(params))
 const event=(x=100,y=100)=>({pointerId:1,clientX:x,clientY:y,preventDefault(){}})
 const move=(x,y)=>fn.directMove(event(x,y)),release=(x,y)=>fn.finishDirect(event(x,y),true)
 const slot=branch=>{const s=findNativeSlot(line.value.topology,branch.id);return s?.items[s.index].$branch}
 return {a,b,stop,line,ownerA,ownerB,fn,target,move,release,slot,simulations,show(t){visibleTarget={...t,owner:{dataset:{branchId:t.ownerId}}};simulation.value={token:1};simulationResult.value={token:1};simulationViewport.value={querySelector:()=>draft}},pending(){simulation.value={token:2};simulationResult.value=null},set next(t){nextTarget=t},set inside(v){inside=v},set locked(v){locked=v},get lookups(){return lookups}}
}
test('a valid preview commits the exact visible insertion despite a missed release hit',()=>{const f=setup();f.next=f.target();f.move(100,100);const original=f.slot(f.a).elements.map(x=>x.id);const shown=f.fn.anchor.intent;f.next=null;const n=f.lookups;f.release(112,113);assert.equal(f.lookups,n+1);assert.equal(shown.index,1);assert.deepEqual(f.slot(f.a).elements.map(x=>x.id),[original[0],f.stop.id,original[1]])})
test('the shown free-path fraction is retained instead of recomputing it on release',()=>{const f=setup({free:true});f.next=f.target(f.a,0,.35);f.move(100,100);f.next=f.target(f.a,0,.8);f.release(103,101);assert.equal(f.slot(f.a).freePath.positions[f.stop.id],.35)})
test('short missed moves keep the anchor, but cannot accumulate unlimited drift',()=>{const f=setup();f.next=f.target();f.move(100,100);f.next=null;f.move(115,100);assert.equal(f.fn.anchor.cursor.x,100);f.move(127,100);assert.equal(f.fn.anchor.cursor.x,100);f.move(129,100);assert.equal(f.fn.anchor,null);f.release(130,100);assert.equal(f.slot(f.a).elements.length,2)})
test('moving to another branch replaces the anchor and commits there only',()=>{const f=setup();f.next=f.target();f.move(100,100);f.next=f.target(f.b,0);f.move(108,120);f.next=null;f.release(109,124);assert.equal(f.slot(f.a).elements.length,2);assert.deepEqual(f.slot(f.b).elements.map(x=>x.id),[f.stop.id])})
test('retention cannot place outside the project, on a protected layer, or after owner detachment',()=>{for(const reject of [f=>f.inside=false,f=>f.locked=true,f=>f.ownerA.isConnected=false,f=>{f.ownerA.closest=()=>({})}]){const f=setup();f.next=f.target();f.move(100,100);f.next=null;reject(f);f.release(101,100);assert.equal(f.slot(f.a).elements.length,2)}})
test('retention rejects a topology changed since the preview; a fresh target may still be used',()=>{for(const fresh of [false,true]){const f=setup();f.next=f.target();f.move(100,100);f.a.$branch.elements.push(createNativeElement('STOP',id));f.next=fresh?f.target(f.a,3):null;f.release(101,100);assert.equal(f.slot(f.a).elements.length,fresh?4:3);if(fresh)assert.equal(f.slot(f.a).elements.at(-1).id,f.stop.id)}})
test('a large last pointer movement resolves a new insertion instead of using the old preview',()=>{const f=setup();f.next=f.target();f.move(100,100);f.next=f.target(f.b,0);f.release(170,100);assert.equal(f.slot(f.a).elements.length,2);assert.equal(f.slot(f.b).elements[0].id,f.stop.id)})
test('a rapid drop with no preview and a cancelled gesture still work as before',()=>{const f=setup();f.next=f.target();f.release(100,100);assert.equal(f.slot(f.a).elements.length,3);const g=setup();g.next=g.target();g.move(100,100);g.fn.finishDirect(undefined,false);g.release(100,100);assert.equal(g.slot(g.a).elements.length,2)})

// R4: the rendered simulation must never change the stop hit geometry.
test('a fake draft cannot create a hit outside the live rail',()=>{const f=setup();f.next=f.target();f.move(100,100);f.show(f.target(f.a,2));f.next=null;f.release(250,100);assert.equal(f.slot(f.a).elements.length,2);assert.equal(f.simulations.length,1)})
test('a deliberate move to a new live gap commits that model index',()=>{const f=setup();f.next=f.target();f.move(100,100);f.show(f.target(f.a,0));f.next=f.target(f.a,2);f.move(250,100);assert.equal(f.fn.anchor.target.owner,f.ownerA);assert.equal(f.fn.anchor.intent.index,2);assert.equal(f.simulations.length,2);f.release(250,100);assert.equal(f.slot(f.a).elements[2].id,f.stop.id)})
test('a branch switch requires a genuine editable live hit, not a simulated branch',()=>{for(const locked of [false,true]){const f=setup();f.next=f.target();f.move(100,100);f.show(f.target(f.b,0));f.next=locked?null:f.target(f.b,0);f.release(250,100);assert.equal(f.slot(f.a).elements.length,2);assert.equal(f.slot(f.b).elements.length,locked?0:1)}})
test('pending draft never overrides the live gap, even during a small deliberate crossing',()=>{const f=setup();f.next=f.target();f.move(100,100);f.pending();f.next=f.target(f.a,2);f.move(104,100);assert.equal(f.fn.anchor.intent.index,2);f.release(104,100);assert.equal(f.slot(f.a).elements[2].id,f.stop.id)})

test('R3 release tolerates a slightly larger final movement without losing a validated preview',()=>{const f=setup();f.next=f.target();f.move(100,100);f.next=null;f.release(134,100);assert.equal(f.slot(f.a).elements[1].id,f.stop.id)});
test('a distant genuine live hit may switch to another branch regardless of stale draft',()=>{for(const same of [true,false]){const f=setup();f.next=f.target();f.move(100,100);f.next=f.target(same?f.a:f.b,same?1:0);f.show({...f.target(f.a,1),ownerId:'missing'});f.release(150,100);assert.equal(f.slot(f.a).elements.length,same?3:2);assert.equal(f.slot(f.b).elements.length,same?0:1)}});

test('final release across a marker wins even without a last pointermove',()=>{
 for(const [from,to,dx] of [[2,1,-14],[1,0,-5],[0,1,5],[1,2,17]]){
  const f=setup();f.next=f.target(f.a,from);f.move(100,100);f.next=f.target(f.a,to);f.release(100+dx,100)
  assert.equal(f.slot(f.a).elements[to].id,f.stop.id)
 }
})
