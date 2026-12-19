import test from 'node:test';import assert from 'node:assert/strict';
import { copyPlacement,placementKey,simulateRailPlacement,canCommitPlacement } from '../core/schematic/placementSimulation.ts';
import { createNativeBranch,createNativeSection,createNativeElement,findNativeSlot } from '../core/schematic/nativeBranch.ts';
let n=0;const id=()=>`id-${++n}`;
const free=()=>({points:[{x:0,y:0},{x:100,y:100}],positions:{},snap:true,rounding:8,closed:false,placement:{}});
test('preview insertion does not modify original model or toolbox item, commit uses same cloned result',()=>{
 const branch=createNativeBranch(id),first=createNativeElement('STOP',id),last=createNativeElement('STOP',id);branch.$branch.elements.push(first,last);const original=[createNativeSection(id,0,[branch])];const before=JSON.stringify(original),item=createNativeElement('STOP',id),intent={kind:'classic',ownerId:branch.id,index:1,item},draft=copyPlacement(original);
 assert.equal(simulateRailPlacement(draft,intent,id),true);assert.equal(JSON.stringify(original),before);assert.deepEqual(draft[0].$lineSection.elements[0].$branch.elements.map(e=>e.id),[first.id,item.id,last.id]);assert.notEqual(findNativeSlot(draft,item.id).items[1],item);assert.equal(canCommitPlacement(before,original,draft,item.id),true);
 assert.equal(simulateRailPlacement(draft,intent,id),false);assert.equal(JSON.stringify(original),before);
});
test('cancel or stale snapshot cannot commit, placement identity includes native target',()=>{
 const a=createNativeBranch(id),b=createNativeBranch(id),model=[createNativeSection(id,0,[a,b])],item=createNativeElement('STOP',id),base=JSON.stringify(model),draft=copyPlacement(model);const target={kind:'classic',ownerId:a.id,index:0,item};
 assert.equal(simulateRailPlacement(draft,target,id),true);assert.notEqual(placementKey(target),placementKey({...target,ownerId:b.id}));assert.notEqual(placementKey(target),placementKey({...target,index:1}));assert.equal(canCommitPlacement(base,model,model,item.id),false);b.$branch.elements.push(createNativeElement('STOP',id));assert.equal(canCommitPlacement(base,model,draft,item.id),false);
});
test('all content and structural native items keep their identity in the free branch draft',()=>{
 const branch=createNativeBranch(id,free()),original=[createNativeSection(id,0,[branch])],base=JSON.stringify(original);
 for(const type of ['STOP','ONE_WAY_LOOP','AREA_SEPARATOR','SPACER','FORK','PARALLEL_BRANCHES','LOOP','BRANCH']){const item=createNativeElement(type,id),draft=copyPlacement(original),intent={kind:'free',ownerId:branch.id,index:0,fraction:.67,item};assert.equal(simulateRailPlacement(draft,intent,id),true);assert.ok(findNativeSlot(draft,item.id));assert.equal(JSON.stringify(original),base);assert.ok(canCommitPlacement(base,original,draft,item.id));assert.notEqual(placementKey(intent),placementKey({...intent,fraction:.68}));}
});
