/**
 * Non-regression: Tram-train must reuse full stored tram maps, without mutating them,
 * and use TTx for built-in labels/pictograms. No Nuxt server required.
 */
import assert from 'node:assert/strict'
import { readFileSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { pathToFileURL, fileURLToPath } from 'node:url'
import ts from 'typescript'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const tmp = mkdtempSync(path.join(tmpdir(), 'clu-tram-train-'))
const source = rel => readFileSync(path.join(root, rel), 'utf8')

async function runActualPresetSource() {
  // Replace only imports; execute the real TS function against the real JSON maps.
  let code = source('data/presets/index.ts')
  code = code.replace(/^import \* as (Metros|Rers|Trains) from .*$/gm, 'const $1 = {}')
  const maps = Object.fromEntries(['4', '11', '12', '13'].map(id => [
    `TRAM_${id}`, JSON.parse(source(`data/presets/tram/tram_${id}.json`)),
  ]))
  code = code.replace(/^import \* as Trams from .*$/m, `const Trams = ${JSON.stringify(maps)}`)
  code = code.replace(/^import \{ isCustom \} from .*$/m, "const isCustom = index => index !== null && '$customLineIndex' in index")
  const out = path.join(tmp, 'actual-presets.mjs')
  const transpiled = ts.transpileModule(code, { compilerOptions: {target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext}, reportDiagnostics:true })
  assert.equal(transpiled.diagnostics?.length ?? 0, 0, 'TypeScript syntax of presets')
  const { writeFileSync } = await import('node:fs')
  writeFileSync(out, transpiled.outputText)
  return import(pathToFileURL(out).href)
}

try {
  const { getPreset } = await runActualPresetSource()
  const { TRAMTRAIN_LINES } = await (async () => {
    const out = path.join(tmp, 'tramtrain-lines.mjs')
    const { writeFileSync } = await import('node:fs')
    writeFileSync(out, ts.transpileModule(source('data/lines/tramtrain.ts'), { compilerOptions: {target:ts.ScriptTarget.ES2022, module:ts.ModuleKind.ESNext} }).outputText)
    return import(pathToFileURL(out).href)
  })()
  const { parse, compileScript, compileTemplate, compileStyleAsync } = await import('@vue/compiler-sfc')
  const indices = ['4', '11', '12', '13']
  assert.deepEqual(TRAMTRAIN_LINES.map(l => l.label), indices.map(n => `TT${n}`))

  for (const id of indices) {
    const original = getPreset('TRAM', { mode: 'TRAM', $builtinLineIndex: { index: id } })
    const before = JSON.stringify(original)
    const result = getPreset('TRAM_TRAIN', { mode: 'TRAM_TRAIN', $builtinLineIndex: { index: id } })
    assert.ok(original && result, `full map must exist for TT${id}`)
    assert.equal(result.line.mode, 'TRAM_TRAIN')
    assert.deepEqual(result.line.index, { mode: 'TRAM_TRAIN', $builtinLineIndex: { index: id } })
    assert.ok(result.line.topology.length > 0, `TT${id} must have actual stops/rails`)
    assert.deepEqual(result.line.topology, original.line.topology, `TT${id} uses the existing map`)
    assert.equal(result.line.mapSize, original.line.mapSize)
    assert.equal(result.line.lineStyle, original.line.lineStyle)
    assert.equal(JSON.stringify(original), before, 'the original tram preset must stay unchanged')
    console.log(`OK TT${id}: full plan, source unchanged`)
  }
  assert.equal(getPreset('TRAM_TRAIN', {mode:'TRAM_TRAIN', $builtinLineIndex:{index:'99'}}), null)
  assert.equal(getPreset('TRAM_TRAIN', {mode:'TRAM_TRAIN', $customLineIndex:{id:'x'}}), null)

  const vueSource = source('components/navigation/dialogs/PresetSelector.vue')
  assert.match(vueSource, /tramtrain_description/)
  assert.match(vueSource, /hasFullPreset\('TRAM_TRAIN', tramtrain\.value\)/)
  assert.match(vueSource, /loadPreset\('TRAM_TRAIN', tramtrain\.value/)
  assert.doesNotMatch(vueSource, /plan à créer|additional-preset-label/)
  const filtered = /tramTrainOnlyIndices = new Set\(\['4', '11', '12', '13'\]\)/.test(vueSource)
  assert.ok(filtered, 'tram-train indices must not appear under Tramway presets')
  const pictoSource = source('components/editor/picto/LineIndex.vue')
  assert.match(pictoSource, /`TT\$\{index\.replace/)

  for (const file of ['components/navigation/dialogs/PresetSelector.vue', 'components/editor/picto/LineIndex.vue']) {
    const { descriptor, errors } = parse(source(file), { filename: file })
    assert.deepEqual(errors, [], `Vue parse: ${file}`)
    const script = compileScript(descriptor, { id: file })
    const transpiled = ts.transpileModule(script.content, {compilerOptions:{target:ts.ScriptTarget.ES2022, module:ts.ModuleKind.ESNext},reportDiagnostics:true})
    assert.equal(transpiled.diagnostics?.length ?? 0, 0, `Vue script TS: ${file}`)
    const template = compileTemplate({ source: descriptor.template.content, filename: file, id: file })
    assert.deepEqual(template.errors, [], `Vue template: ${file}`)
    for (const style of descriptor.styles) {
      const compiled = await compileStyleAsync({source:style.content, filename:file, id:file, scoped:style.scoped, preprocessLang:style.lang})
      assert.deepEqual(compiled.errors, [], `Vue styles: ${file}`)
    }
    console.log(`OK Vue SFC: ${file}`)
  }
  console.log('Tous les contrôles Tram-train ont réussi.')
} finally {
  rmSync(tmp, { recursive: true, force: true })
}
