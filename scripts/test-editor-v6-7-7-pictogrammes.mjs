import assert from 'node:assert/strict'
import { readFileSync, statSync } from 'node:fs'
import { compileScript, compileStyle, compileTemplate, parse } from '@vue/compiler-sfc'

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const modePath = 'components/editor/picto/Mode.vue'
const presetPath = 'components/navigation/dialogs/PresetSelector.vue'

for (const path of [modePath, presetPath]) {
  const { descriptor, errors } = parse(read(path), { filename: path })
  assert.deepEqual(errors, [], `Parsing ${path}`)
  const compiledScript = compileScript(descriptor, { id: 'official-mode-icons' })
  const compiledTemplate = compileTemplate({
    source: descriptor.template.content,
    filename: path,
    id: 'official-mode-icons',
    compilerOptions: { bindingMetadata: compiledScript.bindings },
  })
  assert.deepEqual(compiledTemplate.errors, [], `Template ${path}`)
  for (const style of descriptor.styles) {
    const css = compileStyle({
      source: style.content,
      filename: path,
      id: 'official-mode-icons',
      scoped: style.scoped,
      preprocessLang: style.lang,
    })
    assert.deepEqual(css.errors, [], `Styles ${path}`)
  }
  console.log(`OK compilation — ${path}`)
}

const mode = read(modePath)
const preset = read(presetPath)
assert.match(mode, /import tramTrainIcon from '~\/assets\/svg\/modes\/tram_train\.png'/)
assert.match(mode, /import valIcon from '~\/assets\/svg\/modes\/val\.png'/)
assert.match(mode, /<img v-if="mode === 'TRAM_TRAIN'" :src="tramTrainIcon"/)
assert.match(mode, /<img v-if="mode === 'VAL'" :src="valIcon"/)
assert.match(mode, /<MTram v-if="mode === 'TRAM'"/)
assert.doesNotMatch(mode, /cdgval\.svg/)
assert.match(mode, /customModePictograms\?\.\[mode\]\?\.image/)

const icons = [
  ['metroModeIcon', 'metro.svg'],
  ['rerModeIcon', 'rer.svg'],
  ['transilienModeIcon', 'train.svg'],
  ['tramModeIcon', 'tram.svg'],
  ['tramTrainModeIcon', 'tram_train.png'],
]
for (const [name, file] of icons) {
  assert.ok(preset.includes(`import ${name} from '~/assets/svg/modes/${file}'`))
  assert.ok(preset.includes(`:src="${name}"`))
  assert.ok(statSync(new URL(`../assets/svg/modes/${file}`, import.meta.url)).size > 100)
}
assert.doesNotMatch(preset, /i-tabler-train|i-tabler-letter-r/)
assert.ok(!preset.includes("loadPreset('VAL'"), 'Ne pas inventer de préréglage VAL')
assert.ok(!preset.includes("loadPreset('BUS'"), 'Pas de nouveaux préréglages Bus')
console.log('OK icônes officielles (5 catégories), VAL et tram-train, sans nouveaux préréglages.')
