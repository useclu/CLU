import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,readdirSync} from 'node:fs'
import {importServicePreset,importDessertePreset} from '../core/desserte/import.ts'
import {planServicePreset,layoutServicePreset} from '../core/desserte/preset-layout.ts'
import {servicePresetStatus} from '../core/desserte/preset-availability.ts'
import {createServiceLine,createServiceProject,validateServiceProject,makeAutomaticMission,toggleAutomaticStop,dropGridStation,swapGridStations,displayGrid,displayStationSide,copy,emptyServiceLibrary,parseServiceLibrary} from '../core/desserte/model.ts'
const root=new URL('../data/presets/',import.meta.url)
const raw=f=>JSON.parse(readFileSync(new URL(f,root),'utf8'))
function verifyGrid(l){
 const p=createServiceProject();p.lines=[l];validateServiceProject(p)
 const plan=planServicePreset(l);assert.ok(plan,l.name)
 assert.equal(new Set(l.stations.map(s=>s.displayRow+':'+s.displaySide)).size,l.stations.length)
 const top=Math.max(0,...plan.upper.map(a=>a.length)),bottom=Math.max(0,...plan.lower.map(a=>a.length)),gap=plan.upper.length===2?1:0
 assert.equal(Math.max(...l.stations.map(s=>s.displayRow))+1,top+gap+plan.trunk.length+bottom)
 const stations=new Map(l.stations.map(s=>[s.id,s]))
 for(const id of [...plan.trunk,...(plan.upper[0]??[]),...(plan.lower[0]??[])])assert.equal(stations.get(id).displaySide,'right')
 for(const id of [...(plan.upper[1]??[]),...(plan.lower[1]??[])])assert.equal(stations.get(id).displaySide,'left')
 for(const r of l.routes)for(let i=1;i<r.stationIds.length;i++)assert.ok(stations.get(r.stationIds[i]).displayRow>stations.get(r.stationIds[i-1]).displayRow,l.name)
}
test('R2: all bundled preset classifications agree with actual topology; only eligible lines load',()=>{
 let green=0,red=0
 for(const dir of readdirSync(root,{withFileTypes:true}).filter(e=>e.isDirectory()))for(const f of readdirSync(new URL(dir.name+'/',root)).filter(n=>n.endsWith('.json')&&n!=='sources.json')){
  const p=raw(dir.name+'/'+f),mode=p.line.mode,index=p.line.index?.$builtinLineIndex?.index,key=mode+':'+index
  const status=servicePresetStatus(key,true)
  const before=JSON.stringify(p)
  if(status==='empty'){assert.throws(()=>importDessertePreset(p,f,mode,index),/ne contient/);red++}
  else if(status==='complex'){
   const ls=importServicePreset(p,f,mode,index)
   assert.ok(ls.length!==1||!planServicePreset(ls[0]),key)
   assert.throws(()=>importDessertePreset(p,f,mode,index),/trop complexe/);red++
  }else{
   assert.equal(status,'available',key)
   const [l]=importDessertePreset(p,f,mode,index);verifyGrid(l);green++
  }
  assert.equal(JSON.stringify(p),before)
 }
 assert.equal(green,63);assert.equal(red,14)
 for(const key of ['TRAIN:H','TRAIN:J','TRAIN:L','TRAIN:N','TRAIN:P','TRAIN:R','RER:A','RER:C','RER:D'])assert.equal(servicePresetStatus(key,true),'complex')
 assert.equal(servicePresetStatus('custom:1',false),'missing')
})
test('R2: RER B has two distinct arms per end; RER E Chelles is right and Tournan left after main trunk',()=>{
 const [b]=importDessertePreset(raw('rer/rer_b.json'),'RER B','RER','B')
 const plan=planServicePreset(b);assert.equal(plan.upper.length,2);assert.equal(plan.lower.length,2);verifyGrid(b)
 const [e]=importDessertePreset(raw('rer/rer_e.json'),'RER E','RER','E')
 const byName=needle=>e.stations.find(s=>s.name.includes(needle))
 const chelles=byName('Chelles'),tournan=byName('Tournan'),noisy=byName('Noisy-le-Sec')
 assert.equal(chelles.displaySide,'right');assert.equal(tournan.displaySide,'left');assert.equal(noisy.displaySide,'right')
 assert.ok(noisy.displayRow<chelles.displayRow&&noisy.displayRow<tournan.displayRow)
 assert.equal(byName('Bondy').displayRow,byName('Rosny').displayRow)
 verifyGrid(e)
})
test('R2: four arms supported only if max two per end, no nested or internally rejoining paths',()=>{
 const make=paths=>{const l=createServiceLine('Test');l.stations=[...new Set(paths.flat())].map(id=>({id,name:id}));l.routes=paths.map((stationIds,i)=>({id:'r'+i,name:'r'+i,stationIds}));return l}
 const good=make([['A','T','X'],['B','T','Y'],['A','T','Y'],['B','T','X']])
 assert.ok(layoutServicePreset(good));verifyGrid(good)
 for(const paths of [[['A','T'],['B','T'],['C','T']],[['A','B','T'],['A','C','T']],[['A','B','T'],['A','C','T'],['A','D','T']],[['A','B'],['C','D']],[['A','B','C'],['C','B','A']]]){
  const l=make(paths),before=copy(l);assert.equal(layoutServicePreset(l),false);assert.deepEqual(l,before)
 }
})
test('R2: swapping occupied slots (same or opposite side) preserves all data, route and mission identities',()=>{
 const [l]=importDessertePreset(raw('rer/rer_e.json'),'RER E','RER','E')
 const p=createServiceProject();p.lines=[l]
 const a=l.stations.find(s=>s.displayRow===0),b=l.stations.find(s=>s.displayRow===3),c=l.stations.find(s=>s.displaySide==='left')
 const m=makeAutomaticMission(l,'TEST');for(const id of [a.id,b.id,c.id])toggleAutomaticStop(l,m,id)
 const routeBefore=copy(l.routes),missionBefore=copy(l.missions)
 const slots=()=>Object.fromEntries(l.stations.map(s=>[s.id,[s.displayRow,s.displaySide]]))
 const before=slots()
 dropGridStation(l,a.id,b.displaySide,b.displayRow)
 assert.deepEqual(slots(),{...before,[a.id]:before[b.id],[b.id]:before[a.id]})
 swapGridStations(l,a.id,c.id)
 assert.deepEqual(slots(),{...before,[a.id]:before[c.id],[b.id]:before[a.id],[c.id]:before[b.id]})
 const previous=slots();dropGridStation(l,a.id,a.displaySide,a.displayRow);assert.deepEqual(slots(),previous)
 dropGridStation(l,a.id,'left',100);assert.equal(displayGrid(l).get(a.id),100);assert.equal(displayStationSide(l,a.id),'left')
 assert.deepEqual(l.routes,routeBefore);assert.deepEqual(l.missions,missionBefore)
 validateServiceProject(p);const lib=emptyServiceLibrary();lib.projects=[p];assert.deepEqual(parseServiceLibrary(lib).projects[0].lines[0],l)
})
