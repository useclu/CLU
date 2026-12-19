import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readFileSync, readdirSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { classic, createProject, validateProject, PREVIEW_MODES } from '../core/index.ts'
import * as oldLibrary from '../src/workspace/classic-library.ts'
import * as oldFiles from '../src/workspace/project-files.ts'
import * as oldStorage from '../src/workspace/classic-storage.ts'
import * as oldCompatibility from '../utils/projectCompatibility.ts'
import * as oldLayers from '../src/workspace/layer-commands.ts'
import * as layers from '../core/schematic/layer-commands.ts'
import { defaultEditorResources } from '../scripts/chunk-profile.ts'
const source = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const require = createRequire(import.meta.url)
const entry = (id, line = classic.createBlankLine()) => ({ id, name: id, updatedAt: 1, project: { version: '1.0.0', presetBased: false, line, customIndices: [] } })

test('legacy imports resolve to the same implementations as the new Core facade', () => {
  for (const [module, keys] of [[oldLibrary, ['createBlankLine','readClassicLibrary','flattenTopology','mergeClassicLibraryArchive','visibleTopologyRows']], [oldFiles, ['serializeProject','copyProject','libraryProjects','removeProjectRecords','replaceActiveProjectRecords']], [oldStorage, ['parseClassicState','migrateClassicLibrary']], [oldCompatibility, ['normalizeProjectForLoad']]]) {
    for (const key of keys) assert.equal(module[key], classic[key])
  }
  assert.equal(oldLayers.moveLayers, layers.moveLayers)
  assert.equal(oldLayers.pasteLayers, layers.pasteLayers)
})

test('native and network formats are distinct, and all shipped native presets roundtrip without topology loss', () => {
  const dir = new URL('../data/presets/', import.meta.url)
  let checked = 0
  for (const file of readdirSync(dir, { recursive: true })) {
    if (!file.endsWith('.json')) continue
    const raw = JSON.parse(readFileSync(new URL(file.replaceAll('\\', '/'), dir), 'utf8'))
    if (!Array.isArray(raw?.line?.topology)) continue
    const snapshot = JSON.stringify(raw)
    const normalized = classic.normalizeProjectForLoad(raw).project
    const archive = JSON.parse(classic.serializeProject({ ...entry(file), project: normalized }))
    assert.equal(archive.format, 'clu-classic'); assert.equal(archive.schema, 2)
    const reopened = classic.normalizeProjectForLoad(archive).project
    assert.deepEqual(reopened.line.topology, raw.line.topology, file)
    assert.deepEqual(reopened, normalized, file)
    assert.equal(JSON.stringify(raw), snapshot, file)
    checked++
  }
  assert.equal(checked, 77)
  const network = createProject()
  validateProject(network)
  assert.throws(() => classic.normalizeProjectForLoad(network))
  assert.throws(() => validateProject(JSON.parse(classic.serializeProject(entry('native')))))
})

test('restored sessions preserve the eleven preview modes, separate drafts and independent zoom', () => {
  const a=entry('a'), b=entry('b')
  const original={schema:2,activeId:'b',entries:[a,b],drafts:[{...a,name:'draft'}],openIds:['a','b']}
  for (const preview of PREVIEW_MODES) {
    const state={...original,workspace:{split:true,splitIds:['a','b'],ratio:45,views:{a:{...classic.defaultSessionView(),zoom:.5,preview},b:{...classic.defaultSessionView(),zoom:2}}}}
    const snapshot=JSON.stringify(state), restored=classic.parseClassicState(state)
    assert.deepEqual(restored,state); assert.equal(JSON.stringify(state),snapshot)
    assert.notEqual(restored.entries[0],state.entries[0])
    assert.notEqual(restored.entries[0],restored.drafts[0])
  }
  const state={...original,workspace:{split:true,splitIds:['a','b'],ratio:99,views:{a:{zoom:99,preview:'REMOVED'},b:{zoom:.001,preview:'SNCF'}}}}
  const restored=classic.parseClassicState(state)
  assert.equal(restored.workspace.ratio,75);assert.equal(restored.workspace.views.a.preview,null);assert.equal(restored.workspace.views.a.zoom,10);assert.equal(restored.workspace.views.b.zoom,.05)
})

test('source audit rejects a Core import into the UI and an external library', () => {
  const {auditSources} = require('../scripts/audit-source.cjs')
  const root=mkdtempSync(join(tmpdir(),'clu-core-boundary-'))
  try {
    mkdirSync(join(root,'core'));mkdirSync(join(root,'src'))
    writeFileSync(join(root,'src','view.ts'),'export const x=1')
    writeFileSync(join(root,'core','helper.ts'),'export const y=1')
    writeFileSync(join(root,'core','fixture.ts'),"import { x } from '../src/view.ts'\nimport { ref } from 'vue'\nexport { y } from './helper.ts'\n")
    const {issues}=auditSources(root)
    assert.equal(issues.length,2);assert.ok(issues.every(issue=>issue.includes('Core dependency must stay within core/')))
    assert.ok(issues.some(issue=>issue.includes('vue')))
  } finally {rmSync(root,{recursive:true,force:true})}
})

test('lockfile matches the manifest and identifies exactly the three installation scripts', () => {
  const lock=JSON.parse(source('package-lock.json')),manifest=JSON.parse(source('package.json'))
  assert.deepEqual(lock.packages[''].devDependencies,manifest.devDependencies, 'Le verrou npm doit être actualisé après l’ajout de MapLibre : npm install')
  assert.deepEqual(lock.packages[''].engines,manifest.engines)
  const dependencies=Object.entries(lock.packages).filter(([key])=>key)
  assert.ok(dependencies.length >= 319)
  assert.equal(lock.packages['node_modules/maplibre-gl']?.version, manifest.devDependencies['maplibre-gl'])
  assert.ok(dependencies.every(([,value])=>value.resolved.startsWith('https://registry.npmjs.org/')&&value.integrity.startsWith('sha512-')))
  assert.deepEqual(dependencies.filter(([,value])=>value.hasInstallScript).map(([key,value])=>[key,value.version]),[['node_modules/@parcel/watcher','2.6.0'],['node_modules/esbuild','0.25.12'],['node_modules/fsevents','2.3.3']])
})

test('the branch-only warp form is not part of eager global registration', () => {
  assert.match(source('src/app/install.ts'),/!\.\.\/\.\.\/components\/editor\/dialogs\/WarpAddDialog\.vue/)
  assert.match(source('components/editor/dialogs/BranchPropertiesDialog.vue'),/import WarpAddDialog from '\.\/WarpAddDialog\.vue'/)
})

test('startup resource profile counts shared chunks once and excludes deferred actions', () => {
  const mk=(fileName,moduleIds,imports=[],isEntry=false,css=[])=>({fileName,moduleIds,imports,isEntry,code:'x'.repeat(10),viteMetadata:{importedCss:new Set(css)}})
  const chunks=[mk('entry.js',['/p/src/main.ts'],['common.js'],true,['entry.css']),mk('common.js',['/p/common.ts']),mk('install.js',['/p/src/app/install.ts'],['common.js'],false,['install.css']),mk('shell.js',['/p/src/app/Shell.vue'],['install.js']),mk('editor.js',['/p/src/workspace/ClassicWorkspace.vue'],['common.js','install.js'],false,['install.css']),mk('lazy.js',['/p/lazy.ts'],['common.js'],false,['lazy.css'])]
  const css=['entry.css','install.css','lazy.css'].map(fileName=>({fileName,source:'x'.repeat(5)}))
  const report=defaultEditorResources(chunks,css)
  assert.deepEqual(report.missingRequiredModules,[]);assert.equal(report.jsBytes,50);assert.equal(report.cssBytes,10);assert.equal(report.jsFiles.includes('lazy.js'),false);assert.equal(report.cssFiles.includes('lazy.css'),false)
  assert.ok(report.jsGzipBytes>0);assert.deepEqual(defaultEditorResources(chunks.filter(c=>c.fileName!=='editor.js'),css).missingRequiredModules,['src/workspace/ClassicWorkspace.vue'])
})
