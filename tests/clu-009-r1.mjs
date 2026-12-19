import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { emptyGeography, defaultGeographicCamera, geographicFeatures, validateGeography, normalizeGeographicCamera } from '../core/geographic/model.ts'
import { classic } from '../core/index.ts'
const source = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const fixture = () => ({schema:1,nodes:[{id:'a',coordinates:[2.2,48.8],station:{name:'A'}},{id:'v',coordinates:[2.3,48.8]},{id:'b',coordinates:[2.4,48.9],station:{name:'B'}},{id:'c',coordinates:[2.5,48.85],station:{name:'C'}}],lines:[{id:'red',name:'Fictive A',color:'#aa3344'},{id:'blue',name:'Fictive B',color:'#3344aa'}],paths:[{id:'path1',lineId:'red',nodeIds:['a','v','b']},{id:'path2',lineId:'blue',nodeIds:['c','b']}]})
const entry = (id, line=classic.createBlankLine()) => ({id,name:id,updatedAt:1,project:{version:'1.0.0',presetBased:false,line,customIndices:[]}})

test('geographic coordinates and camera are independent of schematic zoom', () => {
  assert.deepEqual(normalizeGeographicCamera(defaultGeographicCamera()),defaultGeographicCamera())
  assert.deepEqual(normalizeGeographicCamera({center:[180,90],zoom:99}),{center:[180,85.051129],zoom:20})
  assert.equal(normalizeGeographicCamera({center:[181,1],zoom:10}),undefined)
  assert.equal(normalizeGeographicCamera({center:[0,0],zoom:NaN}),undefined)
  assert.equal(normalizeGeographicCamera({center:['2',48],zoom:1}),undefined)
})
test('geographic nodes preserve stations and geometry vertices without treating crossings as stations', () => {
  const network=fixture(), original=JSON.stringify(network);validateGeography(network)
  const features=geographicFeatures(network)
  assert.deepEqual(features.features.find(f=>f.id==='path1').geometry.coordinates,[[2.2,48.8],[2.3,48.8],[2.4,48.9]])
  assert.equal(features.features.filter(f=>f.geometry.type==='Point').length,3)
  assert.equal(features.features.find(f=>f.id==='v'),undefined)
  assert.equal(features.features.find(f=>f.id==='path2').properties.lineId,'blue')
  features.features[0].geometry.coordinates[0][0]=17
  assert.equal(JSON.stringify(network),original)
  assert.deepEqual(geographicFeatures(emptyGeography()).features,[])
})
test('invalid geographic data are rejected instead of silently erasing a network', () => {
  for (const modify of [n=>n.nodes[0].coordinates=[200,0],n=>n.nodes.push(n.nodes[0]),n=>n.paths[0].nodeIds.push('missing'),n=>n.paths[0].lineId='missing',n=>n.lines[0].color='url(example)',n=>n.schema=2,n=>n.nodes[0].station={name:42}]) {
    const network=fixture();modify(network);assert.throws(()=>validateGeography(network));assert.throws(()=>classic.normalizeProjectForLoad(entry('x',{...classic.createBlankLine(),cluGeography:network}).project))
  }
})
test('geographic project exports roundtrip alongside unchanged schematic topology and copy independently', () => {
  const line=classic.createBlankLine(),original=JSON.stringify(line),network=fixture();line.cluGeography=network
  const e=entry('x',line), archived=JSON.parse(classic.serializeProject(e)), loaded=classic.normalizeProjectForLoad(archived).project
  assert.deepEqual(loaded.line.cluGeography,network);assert.deepEqual(loaded.line.topology,line.topology)
  const {cluGeography,...schematic}=loaded.line;assert.equal(JSON.stringify(schematic),original)
  const copy=classic.copyProject(e,'Copy');copy.project.line.cluGeography.nodes[0].station.name='Changed';assert.equal(network.nodes[0].station.name,'A')
  const legacy=classic.normalizeProjectForLoad(entry('legacy').project).project
  assert.equal(Object.hasOwn(legacy.line,'cluGeography'),false)
})
test('a single workspace geographic mode saves independent cameras and keeps existing schematic view', () => {
  const a=entry('a'),b=entry('b'),state={schema:2,activeId:'a',entries:[a,b],drafts:[],openIds:['a','b'],workspace:{split:true,splitIds:['a','b'],ratio:44,mode:'geographic',geographicStyle:'dark',views:{a:{...classic.defaultSessionView(),zoom:.5,geographicCamera:{center:[2,48],zoom:11}},b:{...classic.defaultSessionView(),zoom:2,geographicCamera:{center:[-6,34],zoom:13}}}}}
  const restored=classic.parseClassicState(state);assert.deepEqual(restored,state)
  assert.notEqual(restored.workspace.views.a.geographicCamera, state.workspace.views.a.geographicCamera)
  state.workspace.geographicStyle='not-allowed';state.workspace.views.b.geographicCamera={center:[0,999],zoom:3}
  const repaired=classic.parseClassicState(state);assert.equal(repaired.workspace.geographicStyle,undefined);assert.equal(repaired.workspace.views.b.geographicCamera,undefined);assert.equal(repaired.workspace.views.b.zoom,2)
})
test('the geographic renderer is lazy and there is one mode and one geographic toolbar for both panes', () => {
  const workspace=source('src/workspace/ClassicWorkspace.vue'),geo=source('src/workspace/geographic/GeographicWorkspace.vue'),map=source('src/workspace/geographic/GeographicPane.vue'),install=source('src/app/install.ts')
  assert.match(workspace,/defineAsyncComponent\(\(\) => import\('\.\/geographic\/GeographicWorkspace\.vue'\)\)/)
  assert.match(workspace,/<GeographicWorkspace v-if="!serviceMode&&geoMode"/);assert.match(workspace,/<div v-else-if="!serviceMode" class="classic-body"/)
  assert.equal((geo.match(/class="geo-toolbar/g)||[]).length,1);assert.match(geo,/v-for="\(session,i\) in sessions"/)
  assert.doesNotMatch(install,/maplibre|GeographicWorkspace/);assert.match(map,/from 'maplibre-gl'/);assert.match(map,/map\?\.remove\(\)/)
  assert.match(map,/openstreetmap\.org\/copyright/);assert.doesNotMatch(map,/styleId === 'blank'/);assert.doesNotMatch(workspace,/geoWorkspace\?\.zoomIn\(\)/)
  assert.match(workspace,/id==='undo'&&!?\(?\s*!?project\.canUndo/);assert.doesNotMatch(workspace,/geoMode\.value\|\|!project\.canUndo/)
})
