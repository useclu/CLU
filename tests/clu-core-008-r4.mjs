import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createLazyResource } from '../core/lazy-resource.ts'
import { detectDevice } from '../core/device.ts'
import { normalizeLocale, readStoredLocale } from '../core/locale.ts'
import { normalizeStopSuggestionText } from '../core/stop-suggestion-text.ts'
import { stopSuggestionResource } from '../utils/loadStopSuggestions.ts'
const source = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

test('lazy resources do not load until requested, share concurrent requests and retain successful results', async () => {
  let calls = 0, resolve
  const resource = createLazyResource(() => { calls++; return new Promise(r => { resolve = r }) })
  assert.equal(calls, 0)
  const first = resource.load(), second = resource.load()
  assert.equal(first, second)
  await Promise.resolve()
  assert.equal(calls, 1)
  resolve({ id: 'shared' })
  assert.equal(await first, await second)
  assert.equal(resource.load(), first)
  assert.equal(calls, 1)
})

test('a rejected load can be retried, including synchronous exceptions', async () => {
  let calls = 0
  const resource = createLazyResource(() => { if (++calls === 1) throw Error('offline'); return Promise.resolve('ready') })
  await assert.rejects(resource.load(), /offline/)
  assert.equal(await resource.load(), 'ready')
  assert.equal(calls, 2)
})

test('the deferred station catalogue retains exact search and lookup', async () => {
  assert.equal(normalizeStopSuggestionText('  Châtelet—Les Halles '), 'chatelet les halles')
  const [one, two] = await Promise.all([stopSuggestionResource.load(), stopSuggestionResource.load()])
  assert.equal(one, two)
  const original = await import('../utils/stopSuggestionsCatalog.ts')
  assert.equal(one.stopSuggestionsCatalog, original.stopSuggestionsCatalog)
  assert.ok(one.stopSuggestionsCatalog.length > 100)
  assert.equal(one.getStopSuggestionById('abbesses')?.name, 'Abbesses')
  assert.deepEqual(one.searchStopSuggestions('chatelet', { currentMode: 'RER', currentIndex: 'A' }), original.searchStopSuggestions('chatelet', { currentMode: 'RER', currentIndex: 'A' }))
  assert.equal(one.getStopSuggestionById('not-a-station'), null)
})

test('stop inspector does not import catalogue values eagerly and preserves linked reset/save controls', () => {
  const inspector = source('components/editor/dialogs/StopPropertiesDialog.vue')
  assert.match(inspector, /import type \{ StopSuggestion, StopSuggestionMode, StopSuggestionService \} from '~\/utils\/stopSuggestionsCatalog'/)
  assert.match(inspector, /if \(open && \(id \|\| \(enabled && focused\)\)\) void ensureOfficialCatalogue\(\)/)
  assert.match(inspector, /officialCatalogue\.value\?\.searchStopSuggestions/)
  assert.match(inspector, /officialCatalogue\.value\?\.getStopSuggestionById/)
  assert.match(inspector, /!linkedOfficialId\.value \|\| catalogueState\.value === 'ready'/)
  assert.match(inspector, /stop\.value !== target/)
  assert.match(source('utils/loadStopSuggestions.ts'), /import\('\.\/stopSuggestionsCatalog\.ts'\)/)
})

test('device classifier distinguishes Safari, Chrome, Firefox, iPad desktop and Windows', () => {
  const safari = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.2 Safari/605.1.15'
  const chrome = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36'
  assert.deepEqual(detectDevice(safari,'MacIntel',0), {mobile:false,mac:true,firefox:false,safari:true,name:'Safari'})
  assert.deepEqual(detectDevice(safari,'MacIntel',5), {mobile:true,mac:false,firefox:false,safari:true,name:'Safari'})
  assert.equal(detectDevice(chrome,'Win32').name, 'Chrome')
  assert.equal(detectDevice(chrome+' Edg/131.0','Win32').name, 'Edge')
  assert.equal(detectDevice(chrome+' OPR/115.0','Win32').safari, false)
  assert.equal(detectDevice('Mozilla/5.0 Android 15 Mobile Chrome/131 Safari/537.36').mobile,true)
  assert.equal(detectDevice('Mozilla/5.0 Firefox/133.0').firefox,true)
  assert.equal(detectDevice('Mozilla/5.0 (iPhone) CriOS/131 Mobile Safari/604.1').safari,false)
  assert.equal(detectDevice('').mobile,false)
  assert.equal(Object.hasOwn(JSON.parse(source('package.json')).devDependencies,'@basitcodeenv/vue3-device-detect'),false)
})

test('French fallback and persisted English selection are preserved, even with restricted storage', () => {
  assert.equal(normalizeLocale('en'),'en')
  assert.equal(normalizeLocale('de'),'de')
  assert.equal(readStoredLocale({getItem:key=>key==='clu-locale'?'en':null}),'en')
  assert.equal(readStoredLocale({getItem(){throw Error('blocked')}}),'fr')
  const i18n=source('plugins/i18n.ts')
  assert.match(i18n,/import\('~\/locales\/en\.json'\)/)
  assert.match(i18n,/if\(initialLocale!=='fr'\)/)
  assert.match(i18n,/fallbackLocale:'fr'/)
  assert.match(i18n,/setLocaleMessage\(code,data\)/)
  assert.match(source('src/app/install.ts'),/await installI18n\(app\)/)
})

test('fork properties and alternate workspace are deferred, live rail rendering remains synchronous', () => {
  const install=source('src/app/install.ts'), section=source('components/editor/parts/elements/sections/SectionElement.vue')
  assert.match(install,/!\.\.\/\.\.\/components\/editor\/dialogs\/ForkPropertiesDialog\.vue/)
  assert.match(section,/if \(!dummy && open && fork\) void loadForkProperties\(\)/)
  assert.match(section,/v-if="isFork\(element\) && ForkPropertiesDialog"/)
  assert.match(section,/v-else-if="isFork\(element\) && showPropertiesDialog"/)
  assert.match(source('src/main.ts'),/path: '\/workspace', redirect: '\/'/)
  assert.doesNotMatch(install,/!.*(?:MapEditor|PlacementSimulation|NativePlacementPreview|StopPropertiesDialog)\.vue/)
})

test('Panel and Card are imported only where their deferred routes need them', () => {
  const install = source('src/app/install.ts')
  assert.doesNotMatch(install, /from 'primevue\/(?:panel|card)'/)
  assert.match(source('pages/editor/index.vue'), /import Panel from 'primevue\/panel'/)
  assert.match(source('pages/faq.vue'), /import Panel from 'primevue\/panel'/)
  assert.match(source('components/editor/astuce/AstucePlanPreview.vue'), /import Card from 'primevue\/card'/)
})
