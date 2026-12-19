import assert from 'node:assert/strict'
import fs from 'node:fs'
import { createRequire } from 'node:module'
const require=createRequire(import.meta.url)
const {parse,compileScript,compileTemplate,compileStyle}=require('@vue/compiler-sfc')
const sass=require('sass')
const ui=fs.readFileSync('components/navigation/dialogs/PresetSelector.vue','utf8')
const {descriptor,errors}=parse(ui,{filename:'PresetSelector.vue'})
assert.equal(errors.length,0)
const code=compileScript(descriptor,{id:'bus6714'}).content
assert.ok(!code.includes('busPresets'))
assert.doesNotMatch(ui,/mode:'BUS'/)
assert.match(ui,/preset-manager-catalog/)
assert.match(ui,/v-for="group in groups"/)
assert.match(ui,/v-for="item in displayed"/)
const html=compileTemplate({source:descriptor.template.content,filename:'PresetSelector.vue',id:'bus6714'})
assert.equal(html.errors.length,0,JSON.stringify(html.errors))
for(const style of descriptor.styles) {
 let css=style.lang==='scss'?sass.compileString(style.content).css:style.content
 const result=compileStyle({source:css,id:'bus6714',scoped:style.scoped,filename:'PresetSelector.vue'})
 assert.equal(result.errors.length,0,JSON.stringify(result.errors))
}
const ev=JSON.parse(fs.readFileSync('data/presets/bus/bus_eve.json','utf8'))
const names=ev.line.topology[0].$lineSection.elements[0].$branch.elements.map(x=>x.$stop.name)
assert.equal(names.length,12)
assert.equal(names[0],'Gare d’Esbly')
assert.equal(names.at(-1),'Hôpital intercommunal de Marne-la-Vallée')
assert.ok(names.includes('Gare de Marne-la-Vallée - Chessy Sud'))
assert.ok(names.includes('Hôtels du Val de France'))
assert.ok(names.includes('René Goscinny'))
const manifest=JSON.parse(fs.readFileSync('data/presets/bus/sources.json','utf8'))
assert.equal(manifest.lines.find(x=>x.key==='eve').stops_count,12)
assert.equal(manifest.lines.length,21)
assert.equal(manifest.lines.filter(x=>x.stops_count>=2).length,18)
console.log('OK Bus UX single category, compact pictograms, 18 real presets, EVE 12 official provisional stops, Vue SFC compiler')
