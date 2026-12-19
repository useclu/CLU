import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {importDessertePreset} from '../core/desserte/import.ts'
import {layoutServicePreset,planServicePreset} from '../core/desserte/preset-layout.ts'
import {copy,makeMission,dropGridStation,swapGridStations,validateServiceProject,createServiceProject} from '../core/desserte/model.ts'
import {serviceLayout} from '../core/desserte/layout.ts'
import {serviceTable} from '../core/desserte/table.ts'
import {defaultServiceDisplay} from '../core/desserte/presentation.ts'
const preset=index=>importDessertePreset(JSON.parse(readFileSync(new URL('../data/presets/rer/rer_'+index.toLowerCase()+'.json',import.meta.url))), 'RER '+index,'RER',index)[0]
const find=(l,name)=>l.stations.find(s=>s.name.includes(name))
const pos=(l,name)=>{const s=find(l,name);return [s.displayRow,s.displaySide]}
test('032 R3 RER B starts both upper arms in parallel, leaves one separator, starts both lower arms after junction',()=>{
 const l=preset('B')
 assert.deepEqual(pos(l,'de Gaulle 2'),[0,'left']);assert.deepEqual(pos(l,'Mitry'),[0,'right'])
 assert.deepEqual(pos(l,'Beaudottes'),[4,'left'])
 assert.deepEqual(pos(l,'Aulnay'),[6,'right'])
 assert.ok(!l.stations.some(s=>s.displayRow===5))
 const junction=find(l,'Bourg-la-Reine').displayRow
 for(const [i,left,right] of [[1,'Sceaux','Parc de Sceaux'],[2,'Fontenay-aux-Roses','La Croix de Berny'],[3,'Robinson','Antony']]){
  const a=l.stations.find(s=>s.name===left),b=find(l,right)
  assert.deepEqual([a.displayRow,a.displaySide],[junction+i,'left'])
  assert.deepEqual([b.displayRow,b.displaySide],[junction+i,'right'])
 }
 assert.equal(l.stations.length,47);assert.equal(Math.max(...l.stations.map(s=>s.displayRow))+1,41)
})
test('032 R3 all arm starts match, including asymmetric lower branches; trunk unchanged',()=>{
 for(const id of ['B','E']){
  const l=preset(id),p=planServicePreset(l),byId=new Map(l.stations.map(s=>[s.id,s]))
  for(const arms of [p.upper,p.lower])if(arms.length===2)for(let i=0;i<Math.min(arms[0].length,arms[1].length);i++){
   assert.equal(byId.get(arms[0][i]).displayRow,byId.get(arms[1][i]).displayRow)
   assert.equal(byId.get(arms[0][i]).displaySide,'right');assert.equal(byId.get(arms[1][i]).displaySide,'left')
  }
  assert.ok(p.trunk.every(id=>byId.get(id).displaySide==='right'))
  const project=createServiceProject();project.lines=[l];validateServiceProject(project)
 }
})
test('032 R3 swapping paired labels and realigning a previously edited line preserves missions, topology and metadata',()=>{
 const l=preset('B'),r1=l.routes[0],r2=l.routes.at(-1)
 for(const [i,r] of [r1,r2].entries()){const m=makeMission(l,r.id,r.stationIds[0],r.stationIds.at(-1),'M'+i);m.color=i?'#008d59':'#3478cf'}
 const before=copy({routes:l.routes,missions:l.missions})
 const left=find(l,'de Gaulle 2'),right=find(l,'Mitry')
 const original=copy(l.stations)
 swapGridStations(l,left.id,right.id);assert.deepEqual(pos(l,'de Gaulle 2'),[0,'right']);assert.deepEqual(pos(l,'Mitry'),[0,'left'])
 dropGridStation(l,right.id,'left',90);assert.deepEqual(pos(l,'Mitry'),[90,'left'])
 assert.ok(layoutServicePreset(l,false))
 assert.deepEqual(l.stations,original);assert.deepEqual({routes:l.routes,missions:l.missions},before)
 const p=createServiceProject();p.lines=[l];validateServiceProject(p)
 const t=serviceTable(l,p.periods[0].id),grid=serviceLayout(t.rows.map(r=>({name:r.station.name,side:r.side,row:r.row,badges:[]})),t.missions.map(m=>({code:m.code,origin:'A',destination:'Z'})),{...defaultServiceDisplay,rowHeight:30},l.name)
 assert.equal(grid.slots.length,41);assert.ok(grid.slots[0].height>=38);assert.equal(grid.slots[5].height,30)
})
