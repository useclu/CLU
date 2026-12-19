import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compileScript, compileStyle, compileTemplate, parse } from '@vue/compiler-sfc'

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

for (const filename of [
  'components/editor/LineCanvas.vue',
  'components/editor/picto/Mode.vue',
  'components/editor/picto/LineIndex.vue',
]) {
  const { descriptor, errors } = parse(read(filename), { filename })
  assert.deepEqual(errors, [], `Parsing de ${filename}`)
  const script = compileScript(descriptor, { id: 'tram-train-cover-test' })
  const template = compileTemplate({
    source: descriptor.template.content,
    filename,
    id: 'tram-train-cover-test',
    compilerOptions: { bindingMetadata: script.bindings },
  })
  assert.equal(template.errors.length, 0, `Template Vue de ${filename}`)
  for (const style of descriptor.styles) {
    const css = compileStyle({
      source: style.content,
      filename,
      id: 'tram-train-cover-test',
      scoped: style.scoped,
      preprocessLang: style.lang,
    })
    assert.equal(css.errors.length, 0, `Style de ${filename}`)
  }
  console.log(`OK compilation — ${filename}`)
}

const cover = read('components/editor/LineCanvas.vue')
const mode = read('components/editor/picto/Mode.vue')
const index = read('components/editor/picto/LineIndex.vue')
const lines = read('data/lines/tramtrain.ts')

assert.match(cover, /<div class="tram-mode">[\s\S]*?<Mode[\s\S]*?:mode="line\.mode"[\s\S]*?<\/div>/)
assert.doesNotMatch(cover, /v-if="line\.mode !== 'TRAM_TRAIN'"/)
assert.match(mode, /<MTram v-if="mode === 'TRAM'"/)
assert.match(mode, /<img v-if="mode === 'TRAM_TRAIN'" :src="tramTrainIcon"/)
assert.doesNotMatch(mode, /<span v-if="mode === 'TRAM_TRAIN'"/)
assert.match(index, /mode === 'TRAM_TRAIN'\) return `TT\$\{index\.replace/)
for (const line of ['4', '11', '12', '13']) {
  assert.ok(lines.includes(`index: '${line}'`), `indice TT${line} existant`)
}
console.log('OK : symbole dédié tram-train + TT4/TT11/TT12/TT13, sans doublon TT.')
