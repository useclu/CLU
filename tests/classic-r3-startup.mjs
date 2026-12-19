import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parse, compileScript } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'
import * as welcome from '../src/app/welcome.ts'
import * as welcomeCopy from '../src/app/welcome-text.ts'
import {normalizeLocale} from '../core/locale.ts'
import * as paperIdentity from '../core/schematic/paper-identity.ts'
import * as visualOptions from '../core/schematic/visual-options.ts'
import * as geographic from '../core/geographic/model.ts'
import * as exportFrame from '../core/export-presentation.ts'
import * as documentCredit from '../core/document-signature.ts'
import * as dropRail from '../core/schematic/dropRail.ts'
import * as storage from '../src/workspace/classic-storage.ts'
import * as modeWorkspaces from '../core/classic/mode-workspaces.ts'
import * as selection from '../src/workspace/classic-selection.ts'
import * as layers from '../src/workspace/layer-commands.ts'
import * as layout from '../src/workspace/classic-layout.ts'
import * as library from '../src/workspace/classic-library.ts'
import * as preferences from '../src/workspace/preferences.ts'
import * as freePath from '../core/schematic/freePath.ts'
import * as nativeBranch from '../core/schematic/nativeBranch.ts'
import * as docked from '../src/workspace/docked-dialog.ts'
import * as sharedPlacement from '../src/workspace/shared-placement.ts'
import * as splitWorkspace from '../src/workspace/split-workspace.ts'
import * as projectFiles from '../src/workspace/project-files.ts'
import * as compactWorkspace from '../src/workspace/compact-workspace.ts'
import * as libraryImport from '../src/workspace/library-import.ts'
import * as importRouting from '../core/classic/import-routing.ts'
import * as servicePresentation from '../core/desserte/presentation.ts'

test('classic workspace setup runs without early reactive access and resets temporary panel size on panel change', async () => {
  const filename = new URL('../src/workspace/ClassicWorkspace.vue', import.meta.url)
  const { descriptor } = parse(readFileSync(filename, 'utf8'), { filename: filename.pathname })
  const source = compileScript(descriptor, { id: 'classic-startup' }).content.replaceAll('import.meta.url', JSON.stringify(filename.href)).replaceAll('import.meta.env.BASE_URL', JSON.stringify('/'))
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText
  const project = vue.reactive({ line: library.createBlankLine(), version: '1', presetBased: false })
  const modules = {
    '../app/welcome':welcome, '../app/welcome-text':welcomeCopy, '~/core/locale':{languages:[],normalizeLocale}, '~/locales/translate':{translateUI:(_locale,fr)=>fr},
    vue: { ...vue, provide() {}, onMounted() {}, onBeforeUnmount() {} },
    'pinia': {getActivePinia:()=>({})}, './ProjectPane.vue':{}, './project-sessions':{activeStore:r=>r, normalizedSplit:()=>[]}, '~/core/schematic/dropRail':dropRail, '../../core/geographic/model.ts': geographic, '../../core/schematic/visual-options':visualOptions, '../../core/document-signature.ts': documentCredit,
    'html-to-image': {}, './schematic-print':{}, './paper-crop-visual':{}, '../../core/schematic/paper-identity.ts':paperIdentity, './ExportFrameOptions.vue':{}, '../../core/export-presentation.ts':exportFrame, './export-presentation':{}, './GrillWait.vue':{}, './export-direct':{}, '../../utils/exportAutoCrop':{}, '../app/preview-readiness': {}, './classic-storage': storage, '../../core/classic/mode-workspaces.ts': modeWorkspaces, './classic-selection': selection, './layer-commands': layers,
    'vue-i18n': { useI18n: () => ({ locale: vue.ref('fr') }) },
    'vue-router': { useRouter: () => ({currentRoute:vue.ref({path:'/',query:{}})}) }, './library-import': libraryImport, '../../core/classic/import-routing.ts':importRouting, '../../core/desserte/presentation.ts':servicePresentation, './ShareProjectDialog.vue':{}, './share-cover':{},
    '~/components/navigation/dialogs/PresetSelector.vue': {}, '~/components/navigation/dialogs/TransportManager.vue': {}, './project-files': projectFiles, './Icon.vue': {},
    '~/stores/useProject': { useProject: () => project, PlacementProjectKey: Symbol('placement-project') },
    '~/stores/useCustomLineIndices': { useCustomLineIndices: () => vue.reactive({ indices: [], projectIndices: [] }), SessionIndicesKey: Symbol('session-indices') },
    '~/composables/useLocale': () => {},
    '~/composables/useCluPreviewMode': { __esModule: true, default: () => ({ previewMode: vue.ref(null), isPreviewing: vue.ref(false) }), PREVIEW_MODES: [], SessionPreviewKey: Symbol('session-preview') },
    '~/composables/useLoadProject': () => () => {},
    '~/src/app/services': { useColorMode: () => ({}) },
    './docked-dialog': docked, './preferences': preferences, './shared-placement': sharedPlacement, './split-workspace': splitWorkspace, './compact-workspace': compactWorkspace,
    '~/utils/busPresetIndexMigration': {}, '~/core/schematic/freePath': freePath, '~/core/schematic/nativeBranch':nativeBranch, './classic-library': library, './classic-layout': layout,
  }
  const module = { exports: {} }
  new Function('require', 'module', 'exports', code)(name => {
    assert.ok(Object.hasOwn(modules, name), `Unexpected dependency: ${name}`)
    return modules[name]
  }, module, module.exports)
  const scope = vue.effectScope()
  try {
    // Execute the actual compiled setup with Vue's real reactive engine.
    // Browser lifecycle and unrelated services are isolated by the mocks above.
    const state = scope.run(() => module.exports.default.setup({}, { expose() {} }))
    assert.equal(state.panelView.value, 'tree')
    assert.equal(state.currentPanelWidth.value, preferences.defaults.rightWidth)
    state.temporaryPanelWidth.value = 500
    assert.equal(state.currentPanelWidth.value, 500)
    state.customize.value = true
    await vue.nextTick()
    assert.equal(state.panelView.value, 'customize')
    assert.equal(state.temporaryPanelWidth.value, null)
    assert.equal(state.currentPanelWidth.value, Math.max(320,preferences.defaults.rightWidth))
    state.customize.value = false
    // Execute the real shared keyboard dispatcher, with only the editor API mocked.
    const previousDocument=globalThis.document, previousHTMLElement=globalThis.HTMLElement
    globalThis.document={querySelector:()=>null}
    globalThis.HTMLElement=class {}
    try {
      const calls=[]
      state.serviceMode.value=true
      state.serviceWorkspace.value={shortcutReady:()=>true,newProject:()=>calls.push('new'),openFile:()=>calls.push('open'),saveCurrent:()=>calls.push('save'),saveCopy:()=>calls.push('copy'),undoRedo:dir=>calls.push(dir),deleteSelection:()=>calls.push('delete')}
      const event=(key,opts={})=>({key,ctrlKey:true,metaKey:false,altKey:false,shiftKey:false,defaultPrevented:false,target:null,preventDefault(){this.defaultPrevented=true},...opts})
      for(const k of ['n','o','s','z','y'])state.keyboard(event(k))
      state.keyboard(event('S',{shiftKey:true}));state.keyboard(event('Delete',{ctrlKey:false}))
      assert.deepEqual(calls,['new','open','save','undo','redo','copy','delete'])
      state.shortcuts.value.undo='Mod+u';state.keyboard(event('z'));state.keyboard(event('u'));assert.equal(calls.length,8);assert.equal(calls.at(-1),'undo')
      state.keyboard(event('u',{defaultPrevented:true}));assert.equal(calls.length,8)
      state.serviceWorkspace.value.shortcutReady=()=>false;state.keyboard(event('u'));assert.equal(calls.length,8)
      // R2: Preview is unavailable in Geographic; customization stays in the current editor.
      state.serviceMode.value=false;state.geoMode.value=true;state.togglePreviewPicker();assert.equal(state.geoMode.value,true);assert.equal(state.geoExportBusy.value,false);assert.equal(state.previewPicker.value,false)
      await vue.nextTick()
      state.startCustom();assert.equal(state.geoMode.value,true);assert.equal(state.customize.value,true);assert.equal(state.interfaceMode.value,'geographic');state.prefs.value.swap=true;state.finishCustom(true);assert.equal(state.geoMode.value,true)
      state.geoMode.value=false;await vue.nextTick();state.serviceMode.value=true;await vue.nextTick();state.startCustom();assert.equal(state.interfaceMode.value,'service');assert.equal(state.customize.value,true);state.finishCustom(false);assert.equal(state.serviceMode.value,true)
    } finally {
      if(previousDocument===undefined)delete globalThis.document;else globalThis.document=previousDocument
      if(previousHTMLElement===undefined)delete globalThis.HTMLElement;else globalThis.HTMLElement=previousHTMLElement
    }
  } finally { scope.stop() }
})
