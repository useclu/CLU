import { test } from 'node:test'
import assert from 'node:assert/strict'
import { labelQuad,labelPairGap } from '../core/schematic/label-spacing.ts'
import { railTopologyForDrop } from '../core/schematic/placementSimulation.ts'
import { createNativeElement,createNativeSection,createNativeBranch,findNativeSlot } from '../core/schematic/nativeBranch.ts'
const identity={a:1,b:0,c:0,d:1}
test('horizontal names reserve measured width and a visible margin',()=>{
 const a=labelQuad(0,0,100,20,identity),b=labelQuad(0,0,50,20,identity)
 assert.equal(labelPairGap(a,b,4),104)
 assert.equal(labelPairGap(a,b.map(p=>({...p,y:p.y+30})),4),0)
})
test('diagonal names need perpendicular padding, not their full horizontal length',()=>{
 const m={a:Math.sqrt(3)/2,b:-.5,c:.5,d:Math.sqrt(3)/2}
 const a=labelQuad(0,0,200,24,m),b=labelQuad(0,0,200,24,m)
 assert.ok(Math.abs(labelPairGap(a,b,4)-56)<.01)
})
test('rail placement of a structure or spacer does not depend on a rendered preview',()=>{
 let n=0;const id=()=>String(++n)
 const branch=createNativeBranch(id),topology=[createNativeSection(id,0,[branch])]
 for(const type of ['SPACER','AREA_SEPARATOR','ONE_WAY_LOOP']){
  const item=createNativeElement(type,id),intent={kind:'classic',ownerId:branch.id,index:0,item},next=railTopologyForDrop(topology,intent,id)
  assert.ok(findNativeSlot(next,item.id));assert.equal(findNativeSlot(topology,item.id),undefined)
 }
 assert.equal(railTopologyForDrop(topology,{kind:'classic',ownerId:branch.id,index:0,item:createNativeElement('FORK',id)},id),null)
})
