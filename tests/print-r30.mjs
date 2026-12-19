import test from 'node:test'
import assert from 'node:assert/strict'
import { schematicPrintScale, signatureFooterHeight } from '../core/schematic/paper-identity.ts'
import { geographicPrintMetrics,segmentCoversLabel } from '../core/geographic/export-layout.ts'
import { readFileSync } from 'node:fs'
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8')
test('schematic export enhancement is bounded and only grows long sheets',()=>{
 assert.deepEqual(schematicPrintScale(2400,32),{rail:1,label:1})
 const m=schematicPrintScale(20000,56);assert.ok(m.rail>=1.21&&m.label>=1.19)
 assert.deepEqual(m,schematicPrintScale(90000,56))
 assert.ok(signatureFooterHeight(20000,3000,true)<=3000*.075)
})
test('geographic print ink grows with output resolution while preserving spacing ratios',()=>{
 const small=geographicPrintMetrics(1),large=geographicPrintMetrics(2.4)
 assert.ok(large.track>3);assert.ok(large.station>2.5)
 assert.ok(large.label>=45);assert.ok(large.badge>=33)
 assert.ok(large.minimumLabel<large.label&&large.gap>small.gap)
})
test('geographic export style is copied before applying print-only metrics, not saved into the project',()=>{
 const source=read('src/workspace/geographic/export-map.ts')
 assert.match(source,/const copy:StyleSpecification=JSON.parse\(JSON.stringify\(style\)\)/)
 assert.match(source,/properties.width\*=ink.track;feature.properties.offset\*=ink.track/)
 assert.match(source,/placeLabels/);assert.match(read('src/workspace/geographic/print-layout.ts'),/stationOverlap/)
})
test('ordinary RER dots stay inside the rail; correspondence retains its original style',()=>{
 const source=read('components/editor/parts/elements/branch/children/stops/StopDot.vue')
 assert.match(source,/rer-mode \.dot:not\(\.terminus\):not\(\.connection\):not\(\.future\) \{[\s\S]+?width:calc\(v-bind\(railSize\) \* \.80\)/)
 const print=read('src/workspace/schematic-print.ts');assert.match(print,/new DOMParser/);assert.match(print,/XMLSerializer/)
})

test('export label placement avoids crossing the route where room exists',()=>{
 assert.equal(segmentCoversLabel(0,50,100,50,20,45,30,10,3),true)
 assert.equal(segmentCoversLabel(0,50,100,50,20,10,30,10,3),false)
 assert.equal(segmentCoversLabel(0,0,100,100,0,80,10,10,3),false)
 assert.equal(segmentCoversLabel(10,0,10,100,13,30,20,10,4),true)
})
