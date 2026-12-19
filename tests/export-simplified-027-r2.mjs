import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8')
const shell=read('src/workspace/ClassicWorkspace.vue'), service=read('src/workspace/desserte/ServiceWorkspace.vue'), helper=read('src/workspace/export-presentation.ts')
const direct=read('src/workspace/export-direct.ts')
test('028 direct exports do not show a format dialog or preview',()=>{
 assert.doesNotMatch(shell,/<Dialog v-model:visible="exportOpen"/)
 assert.doesNotMatch(service,/modal===['"]export['"]/)
 assert.match(shell,/void exportDocument\(format\)/)
 assert.match(shell,/serviceWorkspace.value\?\.openExport\(format\)/)
 assert.match(service,/await downloadDirect\(format,name/)
})
test('barbecue loader waits for first paint, respects reduced motion, always removes overlay',()=>{
 for(const [s,fn] of [[shell,'exportDocument'],[service,'openExport']]){const body=s.split('async function '+fn+'(')[1].split('async function ')[0];assert.match(body,/await exportLoaderPaint\(/);assert.match(body,/finally\{removeLoader\?\.\(\)/)}
 assert.match(helper,/grilling-merguez/);assert.match(helper,/grill-smoke/);assert.match(helper,/await waitForLoaderPaint\(\)/);assert.match(helper,/prefers-reduced-motion/)
})
test('schematic SVG remains DOM based, all exported documents share branding and direct PDF',()=>{
 assert.match(shell,/const raw=await paperSvg\(el/);assert.match(shell,/canvas=await paperCanvas\(el/)
 const snapshot=read('src/workspace/paper-snapshot.ts');assert.match(snapshot,/createElementNS\(NS,'foreignObject'\)/);assert.match(snapshot,/await embedWebFonts/);assert.match(snapshot,/await embedImages/);assert.match(snapshot,/await toSvg\(el,options\)/);assert.match(direct,/data-clu-export-brand/);assert.match(direct,/useclu.pro/);assert.match(direct,/exportPdfBytes/);assert.match(direct,/application\/pdf/)
 assert.match(service,/data-clu-signature/);assert.match(direct,/boundedExportScale/)
})
test('metro styling is limited to ordinary markers and label offset, not vertical or shared placement geometry',()=>{const dot=read('components/editor/parts/elements/branch/children/stops/StopDot.vue'),stop=read('components/editor/parts/elements/branch/children/stops/Stop.vue');assert.match(dot,/\.dot-wrapper.metro-mode \.dot \{[\s\S]*?width: \.96em;[\s\S]*?height: \.96em;/);assert.match(dot,/v-if="shared"/);assert.match(dot,/v-else-if="!vertical"/);assert.match(stop,/metroLift = .*\? \.38 : 0/);assert.match(stop,/top: v-bind\(namesMargin\)/);assert.match(stop,/bottom: v-bind\(namesMargin\)/)})
