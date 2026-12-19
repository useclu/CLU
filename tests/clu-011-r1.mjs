import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {parse,compileScript,compileTemplate} from '@vue/compiler-sfc'
import {documentSignature} from '../core/document-signature.ts'
import {defaultShortcuts,keyboardShortcut,shortcutAction} from '../src/workspace/classic-layout.ts'
import {createProject} from '../core/project.ts'
import {renderComposition,defaultComposition} from '../core/composition.ts'
import {serviceLayout,textWidth,serviceFooter,serviceLegend} from '../core/desserte/layout.ts'
import {defaultServiceDisplay} from '../core/desserte/presentation.ts'
import {exportFrames} from '../core/geographic/export-layout.ts'
const source=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8')
const key=(key,opts={})=>({key,metaKey:false,ctrlKey:false,altKey:false,shiftKey:false,...opts})
test('011 signature uses the local calendar, including leading zeros and year change',()=>{
 assert.equal(documentSignature(new Date(2026,0,2,23,59)), 'CLU - useclu.pro - 02/01/2026')
 assert.equal(documentSignature(new Date(2027,0,1,0,0)), 'CLU - useclu.pro - 01/01/2027')
 assert.ok(renderComposition(createProject(),defaultComposition).includes(documentSignature()))
})
test('011 common shortcuts respect custom settings and platform modifiers, with default redo alternative',()=>{
 for(const modifier of [{ctrlKey:true},{metaKey:true}]){for(const [k,action] of [['n','new'],['o','open'],['s','save'],['z','undo'],['y','redo']])assert.equal(shortcutAction(defaultShortcuts,key(k,modifier)),action);assert.equal(shortcutAction(defaultShortcuts,key('Z',{...modifier,shiftKey:true})),'redo')}
 assert.equal(keyboardShortcut(key('Z',{metaKey:true,altKey:true,shiftKey:true})),'Mod+Alt+Shift+z')
 const custom={...defaultShortcuts,undo:'Mod+u',redo:'Mod+r'};assert.equal(shortcutAction(custom,key('u',{ctrlKey:true})),'undo');assert.equal(shortcutAction(custom,key('z',{ctrlKey:true})),undefined);assert.equal(shortcutAction(custom,key('y',{ctrlKey:true})),undefined)
 assert.equal(shortcutAction({...defaultShortcuts,new:'Mod+y'},key('y',{ctrlKey:true})),'new')
})
test('011 signature fits the smallest Desserte chart and export footer is present at the minimum map size',()=>{
 const l=serviceLayout([{name:'A',badges:[],row:0}],[],defaultServiceDisplay,'A');const footer=serviceFooter(l.chartWidth,l.chartHeight,documentSignature());assert.equal(footer.stacked,true);assert.ok(footer.signatureY-footer.legendY>=16);assert.ok(24+textWidth(serviceLegend,11)<l.chartWidth);assert.ok(textWidth(documentSignature(),10)+20<l.chartWidth);assert.equal(serviceFooter(1500,l.chartHeight,documentSignature()).stacked,false)
 const frame=exportFrames({width:640,height:480,title:true,legend:true,statistics:true},1);assert.ok(frame.mapHeight>=200);assert.ok(frame.footer>0)
})
test('011 all edited Vue components compile, including all eleven preview modes',()=>{
 const files=['src/workspace/ClassicWorkspace.vue','src/workspace/desserte/ServiceTable.vue','src/workspace/desserte/ServiceWorkspace.vue','src/workspace/geographic/GeographicPane.vue','components/editor/LineCanvas.vue',...['astuce/AstucePlanPreview','bibus/BibusPlanPreview','tisseo/TisseoPlanPreview','star/StarPlanPreview','tbm/TbmPlanPreview','ilevia/IleviaPlanPreview','rtm/RtmPlanPreview','tcl/TclPlanPreview','design/CluDesignPreview'].map(p=>`components/editor/${p}.vue`)]
 for(const file of files){const {descriptor,errors}=parse(source(file),{filename:file});assert.deepEqual(errors,[],file);const script=compileScript(descriptor,{id:'r011'});assert.deepEqual(compileTemplate({source:descriptor.template.content,filename:file,id:'r011',compilerOptions:{bindingMetadata:script.bindings}}).errors,[],file);if(file.includes('PlanPreview')||file.includes('DesignPreview'))assert.match(source(file),/\{\{ signature \}\}/)}
})
test('011 signature, common shortcuts and navigation are preserved with the R2 visibility rules',()=>{
 const s=source('src/workspace/ClassicWorkspace.vue'),g=source('src/workspace/geographic/export-map.ts'),d=source('src/workspace/desserte/ServiceTable.vue');assert.match(s,/function togglePreviewPicker\(\)\{if\(serviceMode.value\|\|geoMode.value\|\|customize.value/);assert.match(s,/v-show="!serviceMode&&!geoMode&&!split" id="clu-zoom-slot"/);assert.match(source('src/workspace/ProjectPane.vue'),/:zoom-target="zoomTarget"/);assert.match(s,/shortcutAction\(shortcuts.value,e\)/);assert.match(s,/service\.saveCurrent\(\)/);assert.match(s,/geoMode\?tr\('Vue gauche \/ droite'/);assert.match(g,/fillText\(credit,width-8\*u,y,width\*\.48/);assert.match(g,/fillText\(signature,/);assert.match(d,/credit.textContent=documentSignature\(\)/);assert.match(s,/await downloadDirect\(format,name/)
})
