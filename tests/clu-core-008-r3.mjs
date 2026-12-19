import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { REGIONAL_PREVIEWS, previewRenderStatus, waitForRegionalPreview } from '../src/app/preview-readiness.ts'
const source = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

function fakeContainer() {
  const state = { mode: null, failed: false, isConnected: true }
  return Object.assign(state, {
    matches: () => false,
    querySelector(selector) {
      if (selector === '[data-clu-preview-error]') return state.failed ? {} : null
      return selector === `[data-clu-preview-mode="${state.mode}"]` ? {} : null
    },
  })
}

test('all nine regional previews are deferred and signal the actual rendered mode', () => {
  const install = source('src/app/install.ts'), registry = source('src/app/regional-previews.ts'), canvas = source('components/editor/LineCanvas.vue')
  assert.match(install, /!\.\.\/\.\.\/components\/editor\/\{astuce,bibus,design,ilevia,rtm,star,tbm,tcl,tisseo\}\/\*Preview\.vue/)
  assert.match(install, /\.\.\.regionalPreviews/)
  for (const mode of REGIONAL_PREVIEWS) {
    assert.match(registry, new RegExp(`${mode}: \\(\\) => import\\(`))
    assert.equal((canvas.match(new RegExp(`data-clu-preview-mode="${mode}"`, 'g')) || []).length, 1)
  }
  assert.match(registry, /defineAsyncComponent/)
  assert.match(registry, /data-clu-preview-error/)
  assert.doesNotMatch(install, /!.*(?:MapEditor|PlacementSimulation|NativePlacementPreview)\.vue/)
})

test('regional preview readiness distinguishes loading, wrong mode, failure and removal', () => {
  const container = fakeContainer()
  assert.equal(previewRenderStatus(container, null), 'ready')
  assert.equal(previewRenderStatus(container, 'SNCF'), 'ready')
  assert.equal(previewRenderStatus(container, 'RATP'), 'ready')
  assert.equal(previewRenderStatus(container, 'TCL'), 'pending')
  container.mode = 'RTM'
  assert.equal(previewRenderStatus(container, 'TCL'), 'pending')
  assert.equal(previewRenderStatus(container, 'RTM'), 'ready')
  container.failed = true
  assert.equal(previewRenderStatus(container, 'TCL'), 'failed')
  container.isConnected = false
  assert.equal(previewRenderStatus(container, 'RTM'), 'failed')
})

test('export waits for the real regional render, cleans up and rejects a stale target', async () => {
  let observer, disconnects = 0
  const previous = globalThis.MutationObserver
  globalThis.MutationObserver = class {
    constructor(check) { this.check = check; observer = this }
    observe() {}
    disconnect() { disconnects++ }
  }
  try {
    const container = fakeContainer()
    let ready = false, current = true
    const pending = waitForRegionalPreview(container, 'TCL', () => current, 100).then(() => { ready = true })
    await Promise.resolve()
    assert.equal(ready, false)
    container.mode = 'TCL'
    observer.check()
    await pending
    assert.equal(ready, true)
    assert.equal(disconnects, 1)
    const stale = waitForRegionalPreview(container, 'RTM', () => current, 100)
    current = false
    observer.check()
    await assert.rejects(stale, /a changé/)
    assert.equal(disconnects, 2)
    current = true
    const failed = waitForRegionalPreview(container, 'RTM', () => current, 100)
    container.failed = true
    observer.check()
    await assert.rejects(failed, /indisponible/)
    container.failed = false
    await assert.rejects(waitForRegionalPreview(container, 'RTM', () => current, 5), /expiré/)
    assert.equal(disconnects, 4)
  } finally { globalThis.MutationObserver = previous }
})

test('PNG, SVG and PDF guard deferred previews before capture', () => {
  const png = source('composables/useExportMap.ts'), svg = source('src/workspace/ClassicWorkspace.vue'), pdf = source('pages/editor/export-pdf.vue')
  assert.ok(png.indexOf('await waitForRegionalPreview(') < png.indexOf('await htmlToImage.toCanvas('))
  assert.ok(svg.indexOf('await waitForRegionalPreview(el,preview') < svg.indexOf('await paperSvg(el')); assert.ok(svg.indexOf('await document.fonts.ready') < svg.indexOf('await paperCanvas(el')); assert.match(svg,/if\(!current\(\)\)throw Error\('map-changed'\)/)
  assert.ok(pdf.indexOf('await waitForRegionalPreview(holder') < pdf.indexOf('await generateSvg()'))
  assert.match(pdf, /exportError\.value = true/)
})

test('source metadata is excluded from the lazy plan glob and strict Core includes schematic geometry', () => {
  const presets = source('data/presets/index.ts'), tsconfig = JSON.parse(source('tsconfig.core.json')), manifest = JSON.parse(source('package.json'))
  assert.match(presets, /!\.\/bus\/sources\.json/)
  assert.ok(tsconfig.include.includes('core/schematic/*.ts'))
  assert.ok(tsconfig.include.includes('types/model.d.ts'))
  assert.doesNotMatch(source('types/model.d.ts'), /from 'vue'/)
  assert.match(manifest.devDependencies.eslint, /\^10\./)
  assert.equal(Object.hasOwn(manifest.devDependencies, '@antfu/eslint-config'), false)
  assert.match(source('eslint.config.js'), /vue\/no-duplicate-attributes/)
})
