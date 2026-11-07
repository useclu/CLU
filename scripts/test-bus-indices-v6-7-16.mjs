import fs from 'node:fs'
import assert from 'node:assert/strict'
import path from 'node:path'
import { referencedCustomIndexIds, removeUntouchedAutomaticBusIndices } from '../utils/busPresetIndexMigration.ts'
import { createRequire } from 'node:module'

const root = process.cwd()
const requireFromDependencies = createRequire(path.resolve('package.json'))
const compiler = requireFromDependencies('@vue/compiler-sfc')
const ts = requireFromDependencies('typescript')
const presetSelector = fs.readFileSync('components/navigation/dialogs/PresetSelector.vue', 'utf8')
const customDialog = fs.readFileSync('components/navigation/dialogs/CustomLineIndexDirectoryDialog.vue', 'utf8')
const store = fs.readFileSync('stores/useCustomLineIndices.ts', 'utf8')
const presetIndex = fs.readFileSync('data/presets/index.ts', 'utf8')
const busPresets = fs.readFileSync('data/presets/bus/index.ts', 'utf8')
let count = 0

for (const name of ['components/navigation/dialogs/PresetSelector.vue','components/navigation/dialogs/CustomLineIndexDirectoryDialog.vue']) {
  const s = fs.readFileSync(name,'utf8')
  const { descriptor, errors } = compiler.parse(s, {filename:name})
  assert.deepEqual(errors, [],`${name} parsing`)
  const script = compiler.compileScript(descriptor, {id:name})
  const js = ts.transpileModule(script.content,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext},fileName:name})
  assert.ok(js.outputText.length>0)
  const template = compiler.compileTemplate({source:descriptor.template.content,filename:name,id:name})
  assert.deepEqual(template.errors,[],`template ${name}`)
  if (descriptor.styles.length) for (const style of descriptor.styles) {
    const css = await compiler.compileStyleAsync({source:style.content,filename:name,id:name,preprocessLang:style.lang||undefined})
    assert.deepEqual(css.errors,[],`styles ${name}`)
  }
  count++
}
assert.ok(!presetSelector.includes('addBusIndexToPersonalLibrary'))
assert.ok(!presetSelector.includes('personalIndices.value.push'))
assert.ok(presetSelector.includes('isBlankBusTemplate'))
assert.ok(customDialog.includes('cleanLegacyAutomaticBusIndices'))
assert.ok(store.includes('referencedCustomIndexIds(currentLine)'))
assert.ok(store.includes('removeUntouchedAutomaticBusIndices('))
count+=6
for(const [key,name] of [['est-eclair','bus_est_eclair'],['bus-des-lacs','bus_des_lacs'],['massy-champarts','bus_massy_champarts']]){
  const preset=JSON.parse(fs.readFileSync(`data/presets/bus/${name}.json`))
  assert.equal(preset.line.mode,'BUS')
  assert.equal(preset.line.index.$builtinLineIndex.index,key)
  assert.equal(preset.line.topology[0].$lineSection.elements.length,0,'No false official stops')
  assert.equal(preset.customIndices.length,0,'No injected personal indices')
  assert.ok(presetIndex.includes(`case '${key}'`))
  assert.ok(busPresets.includes(name))
  count+=6
}
const personalIndices = JSON.parse(fs.readFileSync('BUS_INDICES_PERSONNALISES.json'))
assert.equal(personalIndices.length,21)
const original = structuredClone(personalIndices)
const changed = structuredClone(original[0]); changed.color='#123456'
const currentReferenced = structuredClone(original[1]);
const custom = {id:'new-manual-id',mode:'BUS',shape:'RECTANGLE',prefix:'',index:'MYBUS',suffix:'',color:'#111111',image:null}
const usedLine = {topology:[{$stop:{connections:[{$modeConnection:{elements:[{$modeConnectionElement:{lineIndex:{$customLineIndex:{id:currentReferenced.id}}}}]}}]}}]}
const referenced=referencedCustomIndexIds(usedLine)
assert.ok(referenced.has(currentReferenced.id))
const result=removeUntouchedAutomaticBusIndices(
  [...original.slice(0,3),changed,custom],original,referenced
)
assert.equal(result.length,3,'keeps active, modified, and personal indices')
assert.ok(result.some(item=>item.id===currentReferenced.id))
assert.ok(result.some(item=>item.color==='#123456'))
assert.ok(result.some(item=>item.id===custom.id))
count+=5
const setAgain=removeUntouchedAutomaticBusIndices(result,original,referenced)
assert.deepEqual(setAgain,result,'idempotent across repeated dialog openings')
count++
console.log(`OK: ${count} checks - no BUS auto-injection, 3 editable blank templates, preserved custom/manual indices, SFC compilation`)
