import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
import { createNativeBranch, createNativeElement, createNativeSection, findNativeSlot } from '../core/schematic/nativeBranch.ts'
import { stopTopologyForDrop, copyPlacement } from '../core/schematic/placementSimulation.ts'
import { createSharedPlacement } from '../src/workspace/shared-placement.ts'

let serial=0
const id=()=>`r21-${++serial}`
const free=()=>({points:[{x:0,y:0},{x:100,y:100}],positions:{},snap:true,rounding:8,closed:false,placement:{}})
const model=(geometry)=>{const branch=createNativeBranch(id,geometry);return {branch,topology:[createNativeSection(id,0,[branch])]}}
const stop=()=>createNativeElement('STOP',id)
const intent=(branch,item,index=0)=>({kind:branch.$branch.freePath?'free':'classic',ownerId:branch.id,index,...(branch.$branch.freePath?{fraction:.65}:{}),item})
const ids=(topology,branch)=>findNativeSlot(topology,branch.id).items[findNativeSlot(topology,branch.id).index].$branch.elements.map(x=>x.id)

test('stop drop needs no preview, inserts into an empty or populated classic rail',()=>{
 const {branch,topology}=model(),a=stop(),b=stop(),c=stop();const first=stopTopologyForDrop(topology,intent(branch,a),id);const second=stopTopologyForDrop(first,intent(branch,b,1),id);const third=stopTopologyForDrop(second,intent(branch,c,1),id)
 assert.deepEqual(ids(third,branch),[a.id,c.id,b.id]);assert.deepEqual(ids(topology,branch),[]);assert.deepEqual(ids(first,branch),[a.id]);assert.notEqual(findNativeSlot(first,a.id).items[0],a)
})
test('free rail drop preserves geometry and existing station positions',()=>{
 const {branch,topology}=model(free()),a=stop(),b=stop();let next=stopTopologyForDrop(topology,{...intent(branch,a),fraction:.8},id);next=stopTopologyForDrop(next,{...intent(branch,b),fraction:.2},id)
 const out=findNativeSlot(next,branch.id).items[0].$branch;assert.deepEqual(ids(next,branch),[b.id,a.id]);assert.deepEqual(out.freePath.positions,{[a.id]:.8,[b.id]:.2});assert.deepEqual(out.freePath.points,branch.$branch.freePath.points);assert.deepEqual(branch.$branch.freePath.positions,{})
})
test('duplicate, deleted branch, invalid fraction, wrong rail kind and structural item are rejected',()=>{
 const {branch,topology}=model(),a=stop(),i=intent(branch,a),next=stopTopologyForDrop(topology,i,id);assert.equal(stopTopologyForDrop(next,i,id),null);assert.equal(stopTopologyForDrop(topology,{...i,ownerId:'deleted'},id),null);assert.equal(stopTopologyForDrop(topology,{...i,kind:'free',fraction:.5},id),null);assert.equal(stopTopologyForDrop(topology,{...i,kind:'section'},id),null);assert.equal(stopTopologyForDrop(topology,{...i,item:createNativeElement('FORK',id)},id),null);assert.equal(stopTopologyForDrop(topology,{...i,index:NaN},id),null)
 const f=model(free());assert.equal(stopTopologyForDrop(f.topology,{...intent(f.branch,stop()),fraction:NaN},id),null)
})

// Exercise the actual release handler with a small DOM/gesture boundary stub.
// This catches a reintroduced preview gate even when the pure model tests pass.
const source=readFileSync(new URL('../components/editor/MapEditor.vue',import.meta.url),'utf8');const start=source.indexOf('function directStopAnchor('),end=source.indexOf('\nconst directUp=',start)
const build=new Function('line','simulation','simulationResult','directTarget','toIntent','stopTopologyForDrop','uuidv4','activateSession','clearClassicPreview','releaseTool','initialGesture',`return (${stripTypeScriptTypes(`function make(){let toolGesture=initialGesture;let placementView={};const sharedPlacement=true;${source.slice(start,end)};return {finishDirect,get gesture(){return toolGesture}}}`)})()`)
function handler(m,options={}){
 const item=options.item??stop(),line={value:{topology:m.topology}},simulation={value:options.preview??null},simulationResult={value:options.result??null};let activated=0,cleared=0,released=0;
 const h=build(line,simulation,simulationResult,p=>options.invalid||p.x<0?null:{kind:'classic',ownerId:m.branch.id,index:options.index??0},(t,i)=>({...t,item:i}),stopTopologyForDrop,id,()=>{activated++;return !options.rejectActivation},()=>{cleared++;simulation.value=null;simulationResult.value=null},()=>released++,{id:1,active:true,type:'STOP',item,target:null,source:{}})
 return {h,line,item,get counts(){return [activated,cleared,released]}}
}
const event=(x=10,pointerId=1)=>({clientX:x,clientY:0,pointerId,preventDefault(){}})
test('actual release handler commits with absent, pending, failed or stale preview',()=>{
 for(const options of [{},{preview:{token:1}},{preview:null,result:null},{preview:{token:1},result:{token:2,topology:[]}}]){
  const m=model(),f=handler(m,options);f.h.finishDirect(event(),true);assert.deepEqual(ids(f.line.value.topology,m.branch),[f.item.id]);assert.deepEqual(f.counts,[1,1,1]);assert.equal(f.h.gesture,null);f.h.finishDirect(event(),true);assert.deepEqual(ids(f.line.value.topology,m.branch),[f.item.id])
 }
})
test('actual release respects final target, current topology, cancellation and rejected activation',()=>{
 const m=model(),existing=stop(),f=handler(m,{index:1,preview:{token:1,key:'old'},result:{token:1,topology:[]}});m.branch.$branch.elements.push(existing);f.h.finishDirect(event(),true);assert.deepEqual(ids(f.line.value.topology,m.branch),[existing.id,f.item.id]);
 for(const options of [{invalid:true},{rejectActivation:true}]){const m=model(),f=handler(m,options);f.h.finishDirect(event(),true);assert.deepEqual(ids(f.line.value.topology,m.branch),[]);assert.equal(f.h.gesture,null)}
 const g=handler(model());g.h.finishDirect(event(10,2),true);assert.ok(g.h.gesture);g.h.finishDirect(undefined,false);assert.equal(g.h.gesture,null);assert.deepEqual(g.counts,[0,1,1]);
 const a=model(),z=handler(a);z.h.finishDirect(event(-1),true);assert.deepEqual(ids(z.line.value.topology,a.branch),[])
})
test('shared router alternates real stop release handlers with no preview result',()=>{
 const panes={left:model(),right:model()};let active='left';const editors=Object.fromEntries(Object.entries(panes).map(([key,m])=>{let f;return [key,{armPlacement(g){f=handler(m,{item:g.item});return true},movePlacement(){},finishPlacement(e){f.h.finishDirect(e,true);m.topology=f.line.value.topology;active=key;f=null},cancelPlacement(){f=null}}]}));const router=createSharedPlacement(p=>{const key=p.x<100?'left':'right';return {id:key,editor:editors[key]}})
 const expected={left:[],right:[]};for(const key of ['right','left','right','left']){const item=stop(),x=key==='left'?50:150;router.begin({id:1,type:'STOP',item,start:{x:-30,y:0},source:{}});router.move(event(x));router.finish(event(x));expected[key].unshift(item.id);assert.equal(active,key)}
 for(const [key,m] of Object.entries(panes))assert.deepEqual(ids(m.topology,m.branch),expected[key])
})
