/** Régression V6.2 : lancement avec `node scripts/test-editor-v6-2.mjs`. */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parse, compileScript, compileTemplate, compileStyleAsync } from '@vue/compiler-sfc'

const editor = readFileSync('components/editor/LineCanvas.vue', 'utf8')
const stop = readFileSync('components/editor/parts/elements/branch/children/stops/Stop.vue', 'utf8')
const layout = readFileSync('utils/editorLayout.ts', 'utf8')
assert.match(editor, /annotationPositionInViewport\(canvasBounds, viewportBounds, getContentFontSize\(\)\)/)
assert.match(editor, /class="free-annotation"[\s\S]{0,250}:data-annotation-id="annotation.id"/)
assert.match(editor, /sncfStandaloneOneWayLoop/)
assert.match(editor, /fork.loopId \? \.43/)
assert.match(editor, /const baseGap = sncfStandaloneOneWayLoop.value \? 15\.5/)
assert.match(stop, /stop-wrapper\.tram-angled \.stop-direction-indicator/)
assert.doesNotMatch(stop, /stop-direction-indicator[^\n]*[\s\S]{0,100}transform: rotate\(-45deg\)/)
assert.match(layout, /export function annotationPositionInViewport/)

const files = [
  'components/editor/LineCanvas.vue',
  'components/editor/parts/elements/branch/children/stops/Stop.vue',
  'components/editor/MapEditor.vue',
]
for (const filename of files) {
  const { descriptor, errors } = parse(readFileSync(filename, 'utf8'), { filename })
  assert.deepEqual(errors, [], `Erreur dans ${filename}`)
  const script = compileScript(descriptor, { id: `v62-${filename}` })
  if (filename.endsWith('/Stop.vue')) {
    assert.equal(script.bindings.isTramMode, 'setup-ref')
  }
  const template = compileTemplate({
    filename,
    id: `v62-${filename}`,
    source: descriptor.template.content,
    compilerOptions: { bindingMetadata: script.bindings },
  })
  assert.deepEqual(template.errors, [], `Template invalide dans ${filename}`)
  for (const style of descriptor.styles) {
    const result = await compileStyleAsync({
      filename, id: `v62-${filename}`, source: style.content,
      scoped: style.scoped, preprocessLang: style.lang ?? undefined,
    })
    assert.deepEqual(result.errors, [], `Style invalide dans ${filename}`)
  }
}
console.log('V6.2 : liaisons annotation, boucles, terminus + 3 composants Vue valides.')
