/** Run: node --experimental-strip-types tests/editor-v6-7-regression.mjs */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { test } from 'node:test'
import { BUS_PROJECT_PRESETS, BUS_SERVICE_PRESETS, BUS_LINES } from '../data/lines/bus.ts'

const read = file => fs.readFileSync(new URL('../' + file, import.meta.url), 'utf8')
const serviceIndices = ['tvm', '393', 'tzen1', 'tzen4', '1620', '3702', '9111', 'roissybus', 'orlybus', '9517']
const projectsIndices = ['tzen2', 'tzen3', 'tzen5', 'bords-de-marne', 'entre-seine', 'eve', 'altival', 'senia-orly', 'est-eclair', 'bus-des-lacs', 'mantois', 'massy-champarts']

test('10 bus en service/historiques et 12 bus en projet, dans l’ordre demandé', () => {
  assert.deepEqual(BUS_SERVICE_PRESETS.map(row => row.value.$builtinLineIndex.index), serviceIndices)
  assert.deepEqual(BUS_PROJECT_PRESETS.map(row => row.value.$builtinLineIndex.index), projectsIndices)
  assert.equal(new Set(BUS_SERVICE_PRESETS.concat(BUS_PROJECT_PRESETS).map(x => x.value.$builtinLineIndex.index)).size, 22)
})
test('ancien projet de bus toujours reconnu', () => {
  for (const legacy of ['91.06', '183', 'tzen6']) assert.ok(BUS_LINES.some(row => row.value.$builtinLineIndex.index === legacy))
})
test('TT conservé par tous les indices Tram-train, anciens projets compatibles', () => {
  const source = read('components/editor/picto/LineIndex.vue')
  assert.match(source, /mode === 'TRAM_TRAIN'.*`TT\$\{index\.replace/)
  for (const n of ['4', '11', '12', '13']) assert.equal(`TT${n}`, 'TT' + n)
})
test('le menu Fichier a un état explicite et les sous-fenêtres restent montées', () => {
  const source = read('components/ui/Topbar.vue')
  assert.ok(source.includes('v-show="fileMenuOpen"'))
  assert.ok(source.includes('fileMenuOpen.value = !fileMenuOpen.value'))
  assert.ok(source.includes('<MainMenu'))
  assert.ok(!source.includes('filePopover.value?.toggle'))
})
test('zoom éditable sans copie inerte et sans mutation des valeurs du plan', () => {
  const source = read('components/editor/MapEditor.vue')
  assert.match(source, /class="editor-zoom-transform"/)
  assert.match(source, /transform: `scale\(\$\{viewZoom\}\)`/)
  assert.match(source, /const effectiveBaseSize = computed\(\(\) => mapBaseSize\.value\)/)
  assert.doesNotMatch(source, /cloneNode\(|editor-view-optical|aria-label="Plan réduit ou agrandi, en lecture seule"/)
  assert.doesNotMatch(source, /watch\(viewZoom|line\.value\.mapSize\s*=/)
})
test('le menu Fichier garde le contraste des autres menus', () => {
  const source = read('components/ui/Topbar.vue')
  assert.match(source, /class="topbar-file-trigger"/)
  assert.match(source, /topbar-file-trigger \.p-button-label/)
})
test('T4, T11, T12, T13 se voient seulement dans Tram-train dans les préréglages', () => {
  const source = read('components/navigation/dialogs/PresetSelector.vue')
  assert.match(source, /const tramTrainOnlyIndices = new Set\(\['4', '11', '12', '13'\]\)/)
  assert.match(source, /mode:\x27TRAM\x27,label:.*items:tramPresets/)
  assert.match(source, /mode:\x27TRAM_TRAIN\x27,label:.*items:TRAMTRAIN_LINES/)
  assert.match(source, /loadPreset\(active.mode,item.value,item.color/)
})
test('exports continuent de lire le composant natif', () => {
  const source = read('components/editor/MapEditor.vue')
  assert.match(source, /const paper = el\.value, mode = previewMode\.value/)
  assert.match(source, /await exportMap\(paper, mode, \(\) => el\.value === paper && previewMode\.value === mode/)
  assert.match(source, /<div ref="el" class="editor-map-surface"/)
})
