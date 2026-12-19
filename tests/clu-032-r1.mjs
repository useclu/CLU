import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,readdirSync} from 'node:fs'
import {importSchematicLines,importServicePreset} from '../core/desserte/import.ts'
import {layoutImportedServiceLine} from '../core/desserte/import-layout.ts'
import {createServiceLine,createServiceProject,validateServiceProject,makeAutomaticMission,toggleAutomaticStop,moveGridRelative} from '../core/desserte/model.ts'
const root=new URL('../data/presets/',import.meta.url)
const raw=p=>JSON.parse(readFileSync(new URL(p,root),'utf8'))
function check(l){
 const p=createServiceProject();p.lines=[l];validateServiceProject(p)
 const map=new Map(l.stations.map(s=>[s.id,s]))
 assert.equal(l.displayOrder.length,l.stations.length)
 assert.equal(new Set(l.stations.map(s=>s.displayRow+':'+s.displaySide)).size,l.stations.length)
 for(const r of l.routes)for(let i=1;i<r.stationIds.length;i++)assert.ok(map.get(r.stationIds[i]).displayRow>map.get(r.stationIds[i-1]).displayRow,l.name+' '+r.name)
}
test('032: every nonempty bundled preset fits a collision-free ordered service grid',()=>{
 let count=0
 for(const dir of readdirSync(root,{withFileTypes:true}).filter(e=>e.isDirectory()))for(const f of readdirSync(new URL(dir.name+'/',root)).filter(n=>n.endsWith('.json')&&n!=='sources.json')){
  const p=raw(dir.name+'/'+f),mode=p.line.mode,index=p.line.index?.$builtinLineIndex?.index
  if(['bus_des_lacs.json','bus_est_eclair.json','bus_massy_champarts.json'].includes(f)){assert.throws(()=>importServicePreset(p,f,mode,index),/ne contient/);continue}
  const original=JSON.stringify(p)
  const ls=importServicePreset(p,f,mode,index)
  for(const l of ls){assert.ok(l.stations.length);check(l);if(l.routes.length>1)assert.ok(l.stations.some(s=>s.displaySide==='right'),f)}
  assert.equal(JSON.stringify(p),original);count++
 }
 assert.ok(count>=60,count)
})
test('032: repeated junctions in H, J and D are unified only for bundled presets',()=>{
 for(const f of ['train/train_h.json','train/train_j.json','rer/rer_d.json']){
  const p=raw(f),[l]=importServicePreset(p,f,p.line.mode,p.line.index.$builtinLineIndex.index)
  assert.equal(new Set(l.stations.map(s=>s.name)).size,l.stations.length)
  const [generic]=importSchematicLines(p,f);assert.ok(generic.stations.length>l.stations.length)
  check(l)
 }
})
test('032: successive independent forks alternate columns and shared trunk waits for both branches',()=>{
 const l=createServiceLine('Test');l.stations='ABCDEFGHI'.split('').map(id=>({id,name:id}))
 l.routes=[['A','B','D','E','G','I'],['A','C','D','E','G','I'],['A','B','D','F','H','I'],['A','C','D','F','H','I']].map((stationIds,i)=>({id:'r'+i,name:'r'+i,stationIds}))
 assert.equal(layoutImportedServiceLine(l),true);check(l)
 const byId=id=>l.stations.find(s=>s.id===id)
 assert.notEqual(byId('B').displaySide,byId('C').displaySide)
 assert.notEqual(byId('E').displaySide,byId('F').displaySide)
 assert.equal(byId('B').displayRow,byId('C').displayRow)
 assert.equal(byId('G').displayRow,byId('H').displayRow)
 const m=makeAutomaticMission(l,'M1');for(const id of ['A','C','D','F','H','I'])toggleAutomaticStop(l,m,id)
 const original=JSON.stringify(l.routes);moveGridRelative(l,'C','left','B',true);assert.equal(JSON.stringify(l.routes),original)
})
test('032: cyclic/custom opposed paths retain all stops and original itineraries',()=>{
 const l=createServiceLine('Boucle');l.stations=['a','b','c'].map(id=>({id,name:id}));l.routes=[{id:'r1',name:'aller',stationIds:['a','b','c']},{id:'r2',name:'retour',stationIds:['c','b','a']}]
 const original=l.routes.map(r=>[...r.stationIds]);assert.equal(layoutImportedServiceLine(l),false)
 assert.deepEqual(l.routes.map(r=>r.stationIds),original);assert.match(l.importNote,/sens opposés/)
 const p=createServiceProject();p.lines=[l];validateServiceProject(p)
})
