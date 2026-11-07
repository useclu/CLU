/**
 * Audit de non-régression du plan après la restauration V6.6.1.
 * Exécution sans Nuxt ni navigateur : node scripts/verify-editor-v662-restauration.cjs
 */
const fs = require('node:fs')
const path = require('node:path')
const assert = require('node:assert/strict')
const root = path.resolve(__dirname, '..')
const src = file => fs.readFileSync(path.join(root, file), 'utf8')
const editor = src('components/editor/MapEditor.vue')
const canvas = src('components/editor/LineCanvas.vue')
const branch = src('components/editor/parts/elements/sections/children/Branch.vue')
const modes = src('data/modes.ts')
const rer = src('data/lines/rer.ts')
const assertions = [
  ['aucun zoom dans le calcul des dimensions du plan', () => {
    assert.match(editor, /const effectiveBaseSize = computed\(\(\) => mapBaseSize\.value\)/)
    assert.doesNotMatch(editor, /manualViewZoom|editorDisplayScale|editorViewport|exportNativeScale|setViewZoom\(/)
  }],
  ['aucune transformation de la feuille ni commande de zoom instable', () => {
    assert.doesNotMatch(editor, /editor-zoom-controls|editor-zoom-label|editor-map-surface[^\n]*\{[^}]*transform\s*:/s)
    assert.doesNotMatch(editor, /<PreviewAnnotations/)
  }],
  ['annotations en coordonnées natives, indépendantes du zoom abandonné', () => {
    assert.doesNotMatch(canvas, /contentVisualScale/)
    assert.match(canvas, /annotationPositionInViewport\(canvasBounds, viewportBounds, getContentFontSize\(\)\)/)
  }],
  ['limitation du rail exclusivement au tram horizontal', () => {
    assert.match(branch, /if\s*\(\s*!isTramHorizontal\.value\s*\|\|/)
    assert.match(branch, /const isTramHorizontal = computed\(\(\) =>\s*\(\['TRAM','TRAM_TRAIN','FUNICULAR'\]/)
    assert.match(branch, /const startX\s*=\s*horizontalTerminusStartX\.value\s*\?\?\s*0/)
    assert.match(branch, /const endX\s*=\s*horizontalTerminusEndX\.value\s*\?\?\s*branchLength\.value/)
  }],
  ['RER C et autres lignes RER historiques préservés', () => {
    for (const i of ['A','B','C','D','E']) assert.match(rer, new RegExp(`index: '${i}'`))
    assert.match(modes, /\{ value: 'RER', label:/)
    assert.match(modes, /case 'RER':\s*case 'TRAIN':\s*case 'TRAIN_RER':\s*return 'ROUNDED_SQUARE'/)
  }],
  ['nouveaux transports conservés, sans redéfinir le mode RER', () => {
    for (const mode of ['VAL','TRAM_TRAIN','FUNICULAR']) {
      assert.match(modes, new RegExp(`value: '${mode}'`))
    }
    assert.match(modes, /case 'VAL':\s*return 'CIRCLE'/)
  }],
  ['pas de mutation du projet liée au changement d’échelle', () => {
    assert.doesNotMatch(editor, /watch\(viewZoom|line\.value\.mapSize\s*=/)
    assert.match(editor, /await exportMap\(el\.value\)/)
  }],
]
for (const [name, verify] of assertions) {
  verify()
  process.stdout.write(`✓ ${name}\n`)
}
process.stdout.write(`\n${assertions.length} contrôles de non-régression réussis.\n`)
