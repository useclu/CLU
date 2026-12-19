import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import { collectPlacedPaths, placedPathPadding } from '../core/schematic/placedPathPadding.ts'
const require = createRequire(import.meta.url)
const { buildIconSet } = require('../scripts/export-icons.cjs')
const source = p => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8')

test('placement padding is identical for the editor and simulation, including an unmounted paper', () => {
  const freePath = { points: [{x: -30, y: 20}, {x: 480, y: 240}], placement: {} }
  const topology = [{ $lineSection: { elements: [{id:'branch', $branch:{freePath}}, {id:'other', $branch:{freePath:{...freePath, placement:undefined}}}] } }]
  const paths = collectPlacedPaths(topology)
  assert.deepEqual(paths, [{id:'branch', path:freePath}])
  assert.deepEqual(placedPathPadding(paths, {}, {offsetWidth:500, offsetHeight:200}), {left:105, top:55, right:55, bottom:115})
  assert.deepEqual(placedPathPadding(paths, {}, null), {left:105, top:55, right:555, bottom:315})
  assert.deepEqual(placedPathPadding(paths, {branch:{left:100,top:90,width:80,height:20}}, {offsetWidth:500,offsetHeight:200}), {left:0,top:0,right:0,bottom:0})
  assert.deepEqual(placedPathPadding([{id:'invalid',path:{points:[{x:NaN,y:20}]}}], {}, null), {left:0,top:0,right:0,bottom:0})
  for (const component of ['MapEditor','PlacementSimulation']) assert.match(source(`components/editor/${component}.vue`), /placedPathPadding\(/)
})

test('local SVG generator keeps all historical icons without an archive extractor or external fetch', () => {
  const generated = buildIconSet(), original = JSON.parse(source('public/assets/icons/clu.json'))
  assert.equal(generated.prefix, original.prefix)
  assert.equal(generated.width, original.width)
  assert.equal(generated.height, original.height)
  for (const name of Object.keys(original.icons)) assert.ok(generated.icons[name], `Missing historical icon ${name}`)
  assert.equal(Object.keys(generated.icons).length, 10)
  const temp = mkdtempSync(join(tmpdir(),'clu-icon-test-'))
  try {
    writeFileSync(join(temp, 'bad.svg'), '<svg viewBox="0 0 512 512" fill="none"><path d="M0 0" onload="alert(1)"/></svg>')
    assert.throws(() => buildIconSet(temp), /Unsafe attribute/)
  } finally { rmSync(temp, {recursive:true,force:true}) }
})

test('manager is requested on first opening and excluded from eager global registration', () => {
  const workspace = source('src/workspace/ClassicWorkspace.vue'), install = source('src/app/install.ts'), manager = source('components/navigation/dialogs/TransportManager.vue')
  assert.match(workspace, /defineAsyncComponent\(\(\) => import\('~\/components\/navigation\/dialogs\/TransportManager.vue'\)\)/)
  assert.match(workspace, /transportLoaded=true;transportOpen=true/)
  assert.match(workspace, /<TransportManager v-if="transportLoaded"/)
  assert.match(install, /!\.\.\/\.\.\/components\/navigation\/dialogs\/TransportManager.vue/)
  assert.match(manager, /watch\(visible,.*immediate: true/)
  assert.ok(manager.indexOf('watch(visible') > manager.indexOf('const lineOpen='))
})

test('dependency manifest removes unused test and archive-tool dependencies, aligns Vue and compiler versions', () => {
  const manifest = JSON.parse(source('package.json')), deps=manifest.devDependencies
  for (const name of ['vitest','@iconify/tools','@primevue/themes','class-variance-authority','@types/uuid']) assert.equal(Object.hasOwn(deps,name), false)
  assert.equal(deps.vue,deps['@vue/compiler-sfc'])
  assert.equal(deps.vue,'3.5.47')
  assert.equal(deps.vite,'6.4.6')
  assert.ok(deps['@primeuix/themes'])
  assert.equal(manifest.scripts.generate,'npm run build')
  assert.match(manifest.scripts.dev,/127\.0\.0\.1/)
})

test('source audit detects duplicate keys, invalid nullish arithmetic and missing local imports', () => {
  const { auditSources } = require('../scripts/audit-source.cjs')
  const dir = mkdtempSync(join(tmpdir(), 'clu-audit-test-'))
  try {
    writeFileSync(join(dir, 'fixture.vue'), `<template><div/></template>\n<script setup lang="ts">\nconst icon = { lock: 1, lock: 2 };\nconst bad = 10 + window?.innerWidth ?? 0;\nimport missing from './not-present';\nconst safe = 10 + (window?.innerWidth ?? 0);\nconst pair = { get x(){return 1}, set x(v){} };\n</script>`)
    const result = auditSources(dir)
    assert.equal(result.issues.length, 3)
    assert.ok(result.issues.some(issue => /fixture\.vue:3:.*duplicate object property lock/.test(issue)))
    assert.ok(result.issues.some(issue => /fixture\.vue:4:.*nullish fallback/.test(issue)))
    assert.ok(result.issues.some(issue => /unresolved \.\/not-present/.test(issue)))
  } finally { rmSync(dir, {recursive:true,force:true}) }
})

test('preset payload is deferred until the user opens the preset selector', () => {
  const workspace = source('src/workspace/ClassicWorkspace.vue'), menu = source('components/navigation/menu/OpenPresetButton.vue'), install = source('src/app/install.ts')
  for (const text of [workspace, menu]) {
    assert.match(text, /defineAsyncComponent\(\(\) => import\('~\/components\/navigation\/dialogs\/PresetSelector.vue'\)\)/)
    assert.match(text, /<PresetSelector v-if="presetLoaded"/)
    assert.doesNotMatch(text, /import PresetSelector from/)
  }
  assert.match(install, /!\.\.\/\.\.\/components\/navigation\/dialogs\/PresetSelector.vue/)
})
