/** Contrôle de régression V6.1 : le composant d'arrêt ne doit plus planter avec
 * "isTramMode is not defined" au chargement de la carte ou en CSS v-bind().
 * Exécuter : node scripts/test-editor-stop-binding.mjs
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compileScript, compileStyle, compileTemplate, parse } from '@vue/compiler-sfc'

const file = 'components/editor/parts/elements/branch/children/stops/Stop.vue'
const source = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8')
const { descriptor, errors } = parse(source, { filename: file })
assert.equal(errors.length, 0, 'Erreur de parsing du composant Stop.vue')
const script = compileScript(descriptor, { id: 'test-editor-stop-binding' })
assert.equal(script.bindings.isTramMode, 'setup-ref', 'isTramMode doit être défini dans Stop.vue')
assert.equal(script.bindings.isTramHorizontal, 'setup-ref', 'Le mode tramway horizontal doit rester réactif')
assert.equal(script.bindings.angledLabelMinWidth, 'setup-ref', 'Le calcul de largeur doit être présent')
assert.match(script.content, /const isTramMode\s*=\s*computed\(/)
const template = compileTemplate({
  filename: file,
  id: 'test-editor-stop-binding',
  source: descriptor.template.content,
  compilerOptions: { bindingMetadata: script.bindings },
})
assert.deepEqual(template.errors, [], 'Erreur de compilation du template')
for (const style of descriptor.styles) {
  const compiledStyle = compileStyle({
    filename: file,
    id: 'test-editor-stop-binding',
    source: style.content,
    scoped: style.scoped,
    preprocessLang: style.lang,
  })
  assert.deepEqual(compiledStyle.errors, [], 'Erreur de compilation SCSS')
}
console.log('Stop.vue : isTramMode, script, template et SCSS vérifiés.')
