import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {defaultToolbar,visibleToolbar,toolbarZones,toolbarRuns,islandDockOrigin} from '../src/workspace/preferences.ts'
test('local swaps preserve the three positional toolbar zones in all modes',()=>{
 for(const mode of ['schematic','geographic','service']){
  const standard=visibleToolbar(defaultToolbar,mode)
  const original=toolbarZones(defaultToolbar,mode)
  for(let i=0;i<standard.length-1;i++){
   const next=[...standard]
   ;[next[i],next[i+1]]=[next[i+1],next[i]]
   const zones=toolbarZones(next,mode)
   assert.deepEqual(zones.map(a=>a.length),original.map(a=>a.length))
   assert.deepEqual(zones.flatMap(z=>toolbarRuns(z).flatMap(r=>r.ids)),next)
   for(let z=0;z<3;z++)if(!original[z].includes(standard[i])&&!original[z].includes(standard[i+1]))assert.deepEqual(zones[z],original[z])
  }
  assert.deepEqual(toolbarZones([...defaultToolbar].reverse(),mode).flat(),[...standard].reverse())
 }
})
test('free positioning starts at the selected corner or center',()=>{
 assert.deepEqual(islandDockOrigin('top-right'),{x:100,y:0})
 assert.deepEqual(islandDockOrigin('bottom-left'),{x:0,y:100})
 assert.deepEqual(islandDockOrigin('bottom'),{x:50,y:100})
 assert.deepEqual(islandDockOrigin('top'),{x:50,y:0})
})
test('crop stays applied, only the Rogner dialog modifies it',()=>{
 const source=readFileSync(new URL('../components/editor/MapEditor.vue',import.meta.url),'utf8')
 assert.doesNotMatch(source,/fullPaper|editor-crop-view-toggle|Afficher le plan entier|Afficher le cadre rogné/)
 assert.match(source,/const cropActive=hasCrop/)
 assert.match(source,/editor-cropped-paper/)
})
test('editor-specific creation tools keep complete, unique orders',async()=>{
 const {geographicToolbarTools,serviceToolbarTools,orderedEditorTools,normalizePreferences}=await import('../src/workspace/preferences.ts')
 const p=normalizePreferences({geoToolOrder:['center','draw','draw','unknown'],serviceToolOrder:['delete','center']})
 assert.deepEqual(p.geoToolOrder,['center','draw','select','branch','delete'])
 assert.deepEqual(p.serviceToolOrder,['delete','center','select','stop'])
 assert.deepEqual(orderedEditorTools(geographicToolbarTools,p.geoToolOrder).map(t=>t.id),p.geoToolOrder)
 assert.deepEqual(orderedEditorTools(serviceToolbarTools,p.serviceToolOrder).map(t=>t.id),p.serviceToolOrder)
})
