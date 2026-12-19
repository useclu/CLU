import assert from 'node:assert/strict'
import fs from 'node:fs'
import {test} from 'node:test'
import load from './helpers/load-ts.cjs'
const {getPreset}=load('data/presets/index.ts')
const {TRAMTRAIN_LINES}=load('data/lines/tramtrain.ts')
const index=(mode,key)=>({mode,$builtinLineIndex:{index:key}})
const preset=(mode,key)=>getPreset(mode,index(mode,key))
const manifest=JSON.parse(fs.readFileSync('data/presets/bus/sources.json','utf8'))
test('all 21 bus entries load correctly, including the three blank templates',async()=>{
  for(const row of manifest.lines){
    const p=await preset('BUS',row.key)
    assert.ok(p,row.key)
    assert.equal(p.line.index.$builtinLineIndex.index,row.key)
    const elements=p.line.topology[0].$lineSection.elements
    const count=elements[0]?.$branch.elements.length??0
    assert.equal(count,row.stops_count,row.key)
  }
})
test('tram-trains reuse full routes without mutating original preset at selection',async()=>{
  assert.deepEqual(TRAMTRAIN_LINES.map(x=>x.label),['TT4','TT11','TT12','TT13'])
  for(const key of ['4','11','12','13']){
    const original=await preset('TRAM',key), before=JSON.stringify(original), result=await preset('TRAM_TRAIN',key)
    assert.ok(result.line.topology.length)
    assert.equal(result.line.mode,'TRAM_TRAIN')
    assert.deepEqual(result.line.index,index('TRAM_TRAIN',key))
    assert.deepEqual(result.line.topology,original.line.topology)
    assert.equal(JSON.stringify(original),before)
  }
  assert.equal(await preset('TRAM_TRAIN','99'),null)
})
test('historical and special modes are available',async()=>{
  for(const [mode,key] of [['METRO','1'],['RER','C'],['TRAIN','S'],['VAL','cdgval'],['VAL','orlyval'],['CABLE','1'],['FUNICULAR','montmartre']]) assert.equal((await preset(mode,key)).line.mode,mode)
})

test('all previous preset paths remain available and each load is independent', async()=>{
  const {hasPreset}=load('data/presets/index.ts')
  const source=fs.readFileSync('data/presets/index.ts','utf8')
  const mapped=[...source.matchAll(/^  ([A-Z_]+): \{\n([\s\S]*?)^  \},/gm)]
    .flatMap(([,mode,rows])=>[...rows.matchAll(/"([^"]+)": '([^']+)'/g)].map(([,key,path])=>({mode,key,path})))
  assert.equal(mapped.length,81)
  assert.equal(new Set(mapped.map(x=>x.path)).size,77)
  for(const {mode,key,path} of mapped){
    assert.equal(hasPreset(mode,index(mode,key)),true,`${mode}:${key}`)
    const expected=JSON.parse(fs.readFileSync('data/presets/'+path,'utf8'))
    if(['VAL','CABLE','FUNICULAR','TRAM_TRAIN'].includes(mode)||mode==='TRAIN'&&key==='S'){
      expected.line.mode=mode; expected.line.index=index(mode,key)
    }
    const result=await preset(mode,key)
    assert.deepEqual(result,expected,`${mode}:${key}`)
    result.line.topology.length=0
    assert.deepEqual(await preset(mode,key),expected,`mutation leak: ${mode}:${key}`)
  }
  assert.equal(hasPreset('METRO',index('METRO','constructor')),false)
  assert.equal(hasPreset('METRO',{mode:'METRO',$customLineIndex:{id:'custom'}}),false)
  assert.equal(await preset('METRO','missing'),null)
})

test('preset availability does not load payloads and stale selection has commit guards',()=>{
  const source=fs.readFileSync('data/presets/index.ts','utf8')
  assert.match(source,/import\.meta\.glob\(/)
  assert.doesNotMatch(source,/eager:\s*true/)
  const availability=source.slice(source.indexOf('export function hasPreset'),source.indexOf('export async function getPreset'))
  assert.doesNotMatch(availability,/files\[path\]\(/)
  const dialog=fs.readFileSync('components/navigation/dialogs/PresetSelector.vue','utf8')
  assert.match(dialog,/const preset = await getPreset\(mode, index\)\s+if \(!stillCurrent\(\)\) return/)
  assert.match(dialog,/accept: \(\) => \{\s+if \(!stillCurrent\(\)\) return/)
  assert.match(dialog,/line\.value === target/)
  assert.match(dialog,/props\.projectKey === projectKey/)
  assert.match(dialog,/onBeforeUnmount\(invalidateLoad\)/)
})
