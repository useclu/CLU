import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {parse,compileScript,compileTemplate} from '@vue/compiler-sfc'
import {defaults,readModePreferences,writeModePreferences,readModeNav,writeModeNav,defaultToolbar,visibleToolbar} from '../src/workspace/preferences.ts'
import {defaultNav} from '../src/workspace/classic-layout.ts'
const source=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8')
test('011 R2: old settings migrate without loss, each editor has independent persisted interface layout',()=>{
 const previous=globalThis.localStorage;const data=new Map([['clu.workspace.preferences',JSON.stringify({...defaults,toolDock:'bottom',swap:true})]])
 globalThis.localStorage={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)}
 try{
  assert.equal(readModePreferences('geographic').toolDock,'bottom');assert.equal(readModePreferences('service').swap,true)
  writeModePreferences('geographic',{...defaults,toolDock:'right',swap:true});writeModePreferences('service',{...defaults,toolDock:'left',swap:false})
  assert.equal(readModePreferences('schematic').toolDock,'bottom');assert.equal(readModePreferences('geographic').toolDock,'right');assert.equal(readModePreferences('service').swap,false)
  const order=[...defaultNav].reverse();writeModeNav('service',order);assert.deepEqual(readModeNav('service',defaultNav),order);assert.deepEqual(readModeNav('geographic',defaultNav),[...defaultNav]);assert.deepEqual(readModeNav('schematic',defaultNav),[...defaultNav]);data.set('clu.workspace.nav.service',JSON.stringify(['file','invalid','file']));assert.deepEqual(readModeNav('service',defaultNav),['file',...defaultNav.filter(x=>x!=='file')])
 }finally{if(previous===undefined)delete globalThis.localStorage;else globalThis.localStorage=previous}
})
test('011 R2: only schematic has preview and zoom; only service has Display after File',()=>{
 const s=source('src/workspace/ClassicWorkspace.vue');assert.ok(visibleToolbar(defaultToolbar,'schematic').includes('preview'));assert.ok(!visibleToolbar(defaultToolbar,'geographic').includes('preview'));assert.ok(!visibleToolbar(defaultToolbar,'service').includes('preview'));assert.match(s,/v-show="!serviceMode&&!geoMode&&!split" id="clu-zoom-slot"/);assert.match(source('src/workspace/ProjectPane.vue'),/:zoom-target="zoomTarget"/);assert.ok(visibleToolbar(defaultToolbar,'service').includes('display'));assert.ok(!visibleToolbar(defaultToolbar,'schematic').includes('display'));assert.match(s,/case 'display':closeMenu\(\);serviceWorkspace.value\?\.openDisplay\(\)/);assert.doesNotMatch(s,/geoWorkspace\?\.zoom(?:In|Out)\(\)/);assert.match(s,/void exportDocument\(format\)/);assert.match(s,/serviceWorkspace\.value\?\.openExport\(format\)/)
})
test('011 R2: active editor hosts the shared interface customizer; service document options remain separate',()=>{
 const s=source('src/workspace/ClassicWorkspace.vue'),g=source('src/workspace/geographic/GeographicWorkspace.vue'),d=source('src/workspace/desserte/ServiceWorkspace.vue');assert.match(s,/function startCustom\(\)\{if\(customize.value\|\|freeDrawing.value\)return;closeAllDocked/);assert.match(s,/<div v-if="customize" class="classic-panel-page classic-custom-page clu-custom-floating classic-glass"/);assert.match(s,/id="clu-customize-schematic"/);assert.match(g,/id="clu-customize-geographic"/);assert.match(d,/id="clu-customize-service"/);assert.match(d,/function openDisplay\(\)\{modal.value='display'\}/);assert.match(d,/modal==='display'/);assert.match(d,/setTableOption\(o.key/);assert.doesNotMatch(d,/function openCustomize/);assert.match(g,/:inert="customizing"/);assert.match(d,/:inert="customizing"/)
})
test('011 R2: all three edited Vue components compile',()=>{
 for(const file of ['src/workspace/ClassicWorkspace.vue','src/workspace/geographic/GeographicWorkspace.vue','src/workspace/desserte/ServiceWorkspace.vue']){const {descriptor,errors}=parse(source(file),{filename:file});assert.deepEqual(errors,[],file);const script=compileScript(descriptor,{id:'r011r2'});assert.deepEqual(compileTemplate({source:descriptor.template.content,filename:file,id:'r011r2',compilerOptions:{bindingMetadata:script.bindings}}).errors,[],file)}
})
