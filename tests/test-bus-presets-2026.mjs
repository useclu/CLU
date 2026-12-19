import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
const require=createRequire(import.meta.url)
const {parse, compileScript, compileTemplate, compileStyle} = require('@vue/compiler-sfc')
const sass = require('sass')
const root=process.cwd()
const src=fs.readFileSync('components/navigation/dialogs/PresetSelector.vue','utf8')
const {descriptor,errors}=parse(src,{filename:'PresetSelector.vue'})
assert.equal(errors.length,0)
const script=compileScript(descriptor,{id:'test-bus'})
const template=compileTemplate({source:descriptor.template.content,filename:'PresetSelector.vue',id:'test-bus'})
assert.equal(template.errors.length,0, JSON.stringify(template.errors))
for(const style of descriptor.styles){const css=style.lang==='scss' ? sass.compileString(style.content).css : style.content; const out=compileStyle({source:css,filename:'PresetSelector.vue',id:'test-bus',scoped:style.scoped});assert.equal(out.errors.length,0, JSON.stringify(out.errors))}
const sources=JSON.parse(fs.readFileSync('data/presets/bus/sources.json'))
const indices=JSON.parse(fs.readFileSync('data/migrations/legacy-bus-indices.json'))
assert.equal(sources.lines.length,21)
assert.equal(indices.length,21)
assert.ok(!sources.lines.some(l=>l.key==='grand-roissy'))
const keys=new Set()
for(const entry of sources.lines){
 assert.ok(!keys.has(entry.key));keys.add(entry.key)
 assert.ok(entry.label)
 assert.ok(entry.stops_count>=0)
 if(entry.stops_count>=2){
  const f=path.join('data/presets/bus', 'bus_'+entry.key.replaceAll('-','_')+'.json')
  const data=JSON.parse(fs.readFileSync(f,'utf8'))
  const line=data.line
  assert.equal(line.mode,'BUS')
  assert.equal(line.index.$builtinLineIndex.index,entry.key)
  const top=line.topology[0].$lineSection.elements[0].$branch.elements
  assert.equal(top.length,entry.stops_count)
  assert.equal(top[0].$stop.terminus,true)
  assert.equal(top.at(-1).$stop.terminus,true)
  for (const st of top) {
    assert.ok(st.$stop.name)
    for (const transfer of st.$stop.connections) {
      if (transfer.$modeConnection) assert.ok(transfer.$modeConnection.elements[0].$modeConnectionElement.lineIndex)
      else if (transfer.$serviceConnection) assert.ok(transfer.$serviceConnection.elements[0].$serviceConnectionElement.service)
      else assert.fail('Type de correspondance inconnu')
    }
  }
 } else assert.equal(entry.status,'unverified')
}
const complete=sources.lines.filter(e=>e.status==='complete')
assert.equal(complete.length,7)
assert.equal(complete.reduce((v,e)=>v+e.stops_count,0),138)
assert.ok(!src.includes('BUS_SERVICE_PRESETS'))
assert.ok(!src.includes('BUS_PROJECT_PRESETS'))
assert.ok(!script.content.includes('busIsAvailable'))
console.log('OK 21 lignes indexées, 18 schémas CLU, 7 listes intégrales, 138 arrêts de service, 3 non documentées, Vue compilé.')
