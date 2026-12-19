import test from 'node:test'
import assert from 'node:assert/strict'
import {cleanSchematicPath,samplePath,pathLength,pathD,nearestFraction,pointAt,cloneNativeBranch,detachRemovedAnchors,redrawFreeBranch,stationFraction,placeBranchElement,pruneBranchPositions,dependentAnchorIds} from '../core/schematic/freePath.ts'
import {createNativeBranch,createNativeElement,createNativeSection,findNativeSlot,placeNativeOnFreeBranch,subtreeIds,removeEmptyAttachedSections} from '../core/schematic/nativeBranch.ts'
import {junctionId,resolvePlacedPoints} from '../core/schematic/freePathPlacement.ts'
import {copyPlacement} from '../core/schematic/placementSimulation.ts'
const P=(x,y)=>({x,y})
const model=(points,closed=false)=>({points,closed,rounding:18,snap:true,positions:{},placement:{}})
function rng(seed){return ()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)}
test('unusual freehand shapes: figure eights, retracing, tight spirals, long zigzags, repeated points, closed and open at extreme zooms',()=>{
 const shapes=[Array.from({length:301},(_,i)=>P(100*Math.sin(i*.07),100*Math.sin(i*.14))),Array.from({length:900},(_,i)=>P((i%2)*40,i%40)),Array.from({length:1500},(_,i)=>P(i*.17*Math.cos(i*.06),i*.17*Math.sin(i*.06))),Array.from({length:250},(_,i)=>P(Math.floor(i/5)*10,Math.floor(i/5)%2*30)),[P(0,0),P(100,0),P(0,0),P(-100,0),P(0,0)],[P(-9000,-500),P(1,500),P(2000,500),P(2000,-500),P(-9000,-500)]]
 for(const zoom of [.1,.25,.43,1,2])for(const shape of shapes)for(const closed of [false,true])for(const snap of [false,true]){
  const raw=shape.map(p=>P(p.x*zoom,p.y*zoom));const points=cleanSchematicPath(raw,snap,closed).map(p=>P(p.x/zoom,p.y/zoom));if(points.length<(closed?3:2))continue // editor rejects these proposals
  for(const rounding of [0,18,50,500]){const sampled=samplePath(points,rounding,closed);assert.ok(Number.isFinite(pathLength(sampled)));assert.doesNotMatch(pathD(sampled),/NaN|Infinity/);if(closed)assert.deepEqual(sampled[0],sampled.at(-1));for(const fraction of [0,.01,.25,.5,.99,1]){const p=pointAt(sampled,fraction);assert.ok(Number.isFinite(p.x)&&Number.isFinite(p.y));assert.ok(nearestFraction(sampled,p)>=0&&nearestFraction(sampled,p)<=1+1e-12)}}
 }
})
test('mixed stress: 1600 deterministic edits across independent projects, nested native objects, save/restore and undo',()=>{
 const random=rng(481516);let counter=0;const id=()=>`r17-${++counter}`;const projects=Array.from({length:4},()=>{const a=createNativeBranch(id,model([P(0,0),P(150,0),P(150,150),P(0,150)]));return {topology:[createNativeSection(id,0,[a])],root:a.id,history:[]}})
 for(let i=0;i<1600;i++){
  const project=projects[Math.floor(random()*projects.length)],others=projects.filter(p=>p!==project).map(p=>JSON.stringify(p.topology));let root=findNativeSlot(project.topology,project.root);assert.ok(root);let b=root.items[root.index];const before=JSON.stringify(project.topology),r=random();project.history.push(before);if(project.history.length>6)project.history.shift();const path=b.$branch.freePath,items=b.$branch.elements
  if(r<.27){const t=['STOP','AREA_SEPARATOR','ONE_WAY_LOOP','SPACER'][Math.floor(random()*4)];const item=createNativeElement(t,id);assert.equal(placeNativeOnFreeBranch(project.topology,b.id,item,random(),id),true);assert.equal(placeNativeOnFreeBranch(project.topology,b.id,item,random(),id),false)}
  else if(r<.38&&items.length){const item=items[Math.floor(random()*items.length)];placeBranchElement(path,items,item.id,random())}
  else if(r<.48&&items.length){const ix=Math.floor(random()*items.length),removed=items.splice(ix,1)[0];detachRemovedAnchors(project.topology,subtreeIds(removed));pruneBranchPositions(path,items)}
  else if(r<.58){const raw=Array.from({length:10},(_,k)=>P(k*22,Math.sin(k*.75+random())*100));const points=cleanSchematicPath(raw,true,false);redrawFreeBranch(b,{...path,points,positions:{}})}
  else if(r<.69){const t=['FORK','PARALLEL_BRANCHES','LOOP','BRANCH'][Math.floor(random()*4)];assert.ok(placeNativeOnFreeBranch(project.topology,b.id,createNativeElement(t,id),random(),id))}
  else if(r<.76){const child=createNativeBranch(id,model([P(0,0),P(0,80),P(50,80)]));child.$branch.freePath.placement.startId=junctionId(b.id,random());const section=project.topology[0].$lineSection.elements;section.push(child);const station=createNativeElement('STOP',id);placeNativeOnFreeBranch(project.topology,child.id,station,.5,id);assert.ok(dependentAnchorIds(project.topology,b.id).includes(station.id));const copy=cloneNativeBranch(child,id);assert.ok([...subtreeIds(copy)].every(x=>!subtreeIds(child).has(x)));section.push(copy);section.splice(section.indexOf(child),1);detachRemovedAnchors(project.topology,subtreeIds(child));section.splice(section.indexOf(copy),1)}
  else if(r<.82){const sections=b.$branch.sections??[];if(sections.length){const section=sections[Math.floor(random()*sections.length)];const removed=section.$lineSection.elements.pop();if(removed)detachRemovedAnchors(project.topology,subtreeIds(removed));removeEmptyAttachedSections(project.topology)}}
  else if(r<.9){project.topology=copyPlacement(project.topology);assert.equal(JSON.stringify(project.topology),before)}
  else if(project.history.length>1){const old=project.history[Math.floor(random()*project.history.length)];project.topology=JSON.parse(old)}
  root=findNativeSlot(project.topology,project.root);assert.ok(root);b=root.items[root.index];const ids=b.$branch.elements.map(e=>e.id),g=b.$branch.freePath;assert.equal(new Set(ids).size,ids.length);const fractions=ids.map(x=>stationFraction(g,ids,x));assert.ok(fractions.every((v,j)=>Number.isFinite(v)&&v>=0&&v<=1&&(!j||v>=fractions[j-1])));assert.ok(Object.keys(g.positions).every(x=>ids.includes(x)));assert.doesNotMatch(pathD(samplePath(g.points,g.rounding,g.closed)),/NaN|Infinity/);assert.deepEqual(projects.filter(p=>p!==project).map(p=>JSON.stringify(p.topology)),others)
 }
})
test('moving or deleting anchor stations does not mutate stored geometry; surviving endpoint remains exact',()=>{
 const points=[P(0,0),P(100,0),P(100,100)],original=JSON.stringify(points),placement={startId:'a',endId:'b'}
 for(let i=0;i<100;i++){const a={id:'a',...P(0-i,i*3)},b={id:'b',...P(100+i,0-i*2)};for(const anchors of [[a,b],[a],[b],[]]){const result=resolvePlacedPoints(points,placement,anchors);if(anchors.includes(a))assert.deepEqual(result[0],P(a.x,a.y));if(anchors.includes(b))assert.deepEqual(result.at(-1),P(b.x,b.y));assert.equal(JSON.stringify(points),original)}}
})
