import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { createProject, applyAction, renderComposition, geographicExport, defaultComposition } from '../core/index.ts'
import { CATALOG_SERVICES, CATALOG_TRANSPORT_MODES, historicalFunicularLineGroup } from '../src/workspace/catalog-services.ts'

const station = (id, x, color) => ({ id, name: `Gare ${id} <&>`, position: { x, y: x % 3 }, coordinates: { lat: 48, lng: x }, connections: [color] })
const project = () => ({...createProject(), stations: [station('a', 1, 'M1'), station('b', 2, 'M2'), station('c', 3, 'M3')], lines: [
  {id:'first', name:'L1',color:'#123456',mode:'METRO',stationIds:['a','b']},
  {id:'second',name:'L2',color:'#fedcba',mode:'METRO',stationIds:['b','c']},
]})
test('CLU Core facade exposes project commands and composition without mutating the model',()=>{
  const initial=project(); const renamed=applyAction(initial,{type:'project.rename',name:'Nouvelle ligne'});
  assert.equal(renamed.name,'Nouvelle ligne');assert.notEqual(initial.name,renamed.name)
  const snapshot=JSON.stringify(initial), svg=renderComposition(initial,defaultComposition)
  assert.match(svg,/Gare b &lt;&amp;&gt;/);assert.equal(JSON.stringify(initial),snapshot)
  const shared=svg.match(/<g transform="translate\([^)]*\)"><circle[^>]+stroke="#123456"[^>]*\/><text[^>]*>Gare b/)
  assert.ok(shared);assert.doesNotMatch(renderComposition(initial,defaultComposition,['first']),/Gare a /)
  assert.match(renderComposition(initial,defaultComposition,['first']),/stroke="#fedcba"/)
})
test('geographic export keeps station order and longitude-latitude order',()=>{
  const output=geographicExport(project());assert.equal(output.features.length,5)
  assert.deepEqual(output.features[3].geometry.coordinates,[[1,48],[2,48]])
  assert.deepEqual(output.features[4].geometry.coordinates,[[2,48],[3,48]])
})
test('large composition renders all stations without spread argument overflow',()=>{
  const count=150_000
  const p={...createProject(),stations:Array.from({length:count},(_,i)=>({id:`s${i}`,name:`S${i}`,position:{x:i,y:0},connections:[]})),lines:[{id:'line',name:'L',color:'#123456',mode:'METRO',stationIds:Array.from({length:count},(_,i)=>`s${i}`)}]}
  const svg=renderComposition(p,{...defaultComposition,labels:false,connections:false});assert.equal((svg.match(/<circle /g)||[]).length,count);assert.doesNotMatch(svg,/NaN|Infinity/)
})
test('catalogue removes duplicate funicular while retaining historical references',()=>{
  assert.equal(CATALOG_TRANSPORT_MODES.some(x=>x.id==='FUNICULAIRE'),false)
  assert.equal(CATALOG_SERVICES.some(x=>x.id==='FUNICULAIRE'),true)
  assert.equal(historicalFunicularLineGroup('service:FUNICULAIRE','FUNICULAR'),true)
  assert.equal(historicalFunicularLineGroup('service:FUNICULAIRE','TRAM'),false)
  assert.equal(historicalFunicularLineGroup('service:TGV','FUNICULAR'),false)
  assert.match(readFileSync(new URL('../components/navigation/dialogs/TransportManager.vue',import.meta.url),'utf8'),/historicalFunicularLineGroup\(i.transportModeId,active.value.mode\)/)
})
test('application core and icon collection are CLU-owned paths, legal attribution retained',()=>{
  assert.ok(existsSync(new URL('../src/app/install.ts',import.meta.url)))
  assert.ok(!existsSync(new URL('../src/legacy',import.meta.url)))
  assert.ok(!existsSync(new URL('../core/recovered',import.meta.url)))
  assert.ok(!existsSync(new URL('../editor',import.meta.url)))
  assert.equal(JSON.parse(readFileSync(new URL('../public/assets/icons/clu.json',import.meta.url),'utf8')).prefix,'clu')
  assert.match(readFileSync(new URL('../LICENSE',import.meta.url),'utf8'),/notKamui/)
})
