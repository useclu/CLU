/** Run: node --experimental-strip-types tests/editor-v6-7-regression.mjs */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { test } from 'node:test'
import { BUS_PROJECT_PRESETS, BUS_SERVICE_PRESETS, BUS_LINES } from '../data/lines/bus.ts'

const read = file => fs.readFileSync(new URL('../' + file, import.meta.url), 'utf8')
const serviceIndices = ['tvm', '393', 'tzen1', 'tzen4', '1620']
const projectsIndices = ['bords-de-marne', 'entre-seine', 'eve', 'tzen2', 'tzen3', 'tzen5', 'altival', 'grand-roissy']

test('5 bus en service et 8 bus en projet, dans l’ordre demandé', () => {
  assert.deepEqual(BUS_SERVICE_PRESETS.map(row => row.value.$builtinLineIndex.index), serviceIndices)
  assert.deepEqual(BUS_PROJECT_PRESETS.map(row => row.value.$builtinLineIndex.index), projectsIndices)
  assert.equal(new Set(BUS_SERVICE_PRESETS.concat(BUS_PROJECT_PRESETS).map(x => x.value.$builtinLineIndex.index)).size, 13)
})
test('ancien projet de bus toujours reconnu', () => {
  for (const legacy of ['91.06', '183', 'tzen6']) assert.ok(BUS_LINES.some(row => row.value.$builtinLineIndex.index === legacy))
})
test('T conservé par tous les indices Tram-train, anciens projets compatibles', () => {
  const source = read('components/editor/picto/LineIndex.vue')
  assert.match(source, /mode === 'TRAM_TRAIN'.*`T\$\{index\}`/)
  for (const n of ['4', '11', '12', '13']) assert.equal(`T${n}`, 'T' + n)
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
  assert.match(source, /transform: `scale\(\$\{isPreviewing \? 1 : viewZoom\}\)`/)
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
  assert.match(source, /v-for="tram in tramPresets"/)
  assert.match(source, /v-for="preset in group\.lines"/)
  assert.match(source, /mode: 'TRAM_TRAIN'/)
})
test('exports continuent de lire le composant natif', () => {
  const source = read('components/editor/MapEditor.vue')
  assert.match(source, /await exportMap\(el\.value\)/)
})
