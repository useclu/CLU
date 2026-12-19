import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {parse,compileScript,compileTemplate} from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'
import * as savedProjects from '../core/desserte/saved-projects.ts'
import * as model from '../core/desserte/model.ts'
import * as importSecurity from '../core/import-security.ts'
import * as classicCompatibility from '../core/classic/compatibility.ts'
import * as exportFrame from '../core/export-presentation.ts'
import * as presentation from '../core/desserte/presentation.ts'
import * as table from '../core/desserte/table.ts'
import * as geo from '../core/geographic/model.ts'
import * as split from '../src/workspace/split-workspace.ts'
import * as preferences from '../src/workspace/preferences.ts'
import * as availability from '../core/desserte/preset-availability.ts'
import * as presetLayout from '../core/desserte/preset-layout.ts'

const source=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8')
const vueStub={...vue,provide(){},onMounted(){},onBeforeUnmount(){}}
function setup(file,modules,props={}){
 const {descriptor,errors}=parse(source(file),{filename:file});assert.deepEqual(errors,[])
 const script=compileScript(descriptor,{id:'r9'})
 const compiled=compileTemplate({source:descriptor.template.content,filename:file,id:'r9',compilerOptions:{bindingMetadata:script.bindings}});assert.deepEqual(compiled.errors,[])
 const code=ts.transpileModule(script.content,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText
 modules={'~/locales/translate':{translateUI:(_locale,fr)=>fr},'vue-i18n':{useI18n:()=>({locale:vue.ref('fr'),t:s=>s})},...modules}
 const module={exports:{}}
 new Function('require','module','exports',code)(name=>{assert.ok(Object.hasOwn(modules,name),`Unexpected dependency: ${name}`);return modules[name]},module,module.exports)
 return module.exports.default.setup(props,{expose(){},emit(){}})
}
const lineIndex={mode:'METRO',$builtinLineIndex:{index:'14'}}
const group=()=>({id:'group1',$modeConnection:{mode:'METRO',elements:[{id:'el1',$modeConnectionElement:{lineIndex:null,walk:false,transfer:null,ornament:null,customPictogram:null}}],walk:false,transfer:null,customPictogram:null,customConnections:[]}})
const clone=o=>JSON.parse(JSON.stringify(o))
const setIndex=(draft,index)=>{draft.$stop.connections[0].$modeConnection.elements[0].$modeConnectionElement.lineIndex=index}
const selected=d=>d.connections[0]?.$modeConnection.elements[0].$modeConnectionElement.lineIndex
const serviceFile='src/workspace/desserte/ServiceWorkspace.vue',geoFile='src/workspace/geographic/GeographicStopProperties.vue'

test('R9 Desserte compiled setup commits nested edits while dialog stays open, persists and supports undo/redo',async()=>{
 const scope=vue.effectScope(),oldStorage=globalThis.localStorage,storage=new Map();let reject=false
 globalThis.localStorage={getItem:k=>storage.get(k)??null,setItem:(k,v)=>{if(reject)throw Error('full');storage.set(k,v)}}
 try{
  const st=scope.run(()=>setup(serviceFile,{
   vue:vueStub,'../../../core/import-security':importSecurity,'../../../core/classic/compatibility':classicCompatibility,'../ExportFrameOptions.vue':{},'../../../core/export-presentation.ts':exportFrame,'../export-presentation':{},'../GrillWait.vue':{},'../export-direct':{},'../Icon.vue':{},'../../../components/editor/picto/Mode.vue':{},'../preferences':preferences,'../share-cover':{},'../../../components/editor/connection/ConnectionsEditor.vue':{},'primevue/dialog':{},'../docked-dialog':{dockedDialogKey:Symbol()},'../../../stores/useCustomLineIndices':{SessionIndicesKey:Symbol(),createSessionIndices:()=>({setProjectIndices(){}}),useCustomLineIndices:()=>({indices:[]})},'../../../core/desserte/table.ts':table,'../../../core/desserte/model.ts':model,'../../../core/desserte/saved-projects.ts':savedProjects,'../DockedDialog.vue':{},'../../../core/desserte/presentation.ts':presentation,'../split-workspace.ts':split,'./ServiceTable.vue':{},'../../../core/desserte/import.ts':{},'../../../core/desserte/preset-availability.ts':availability,'../../../core/desserte/preset-layout.ts':presetLayout,'../../../data/presets/index.ts':{listPresets:()=>[]},'../../../data/lines':{BUILTIN_LINES:[]},'./connection-badges.ts':{},'../transport-catalog.ts':{RENDER_MODES:[],readTransportCatalog:()=>[]}
  },{sources:[]}))
  const p=model.createServiceProject(),l=model.createServiceLine('RER D');p.lines.push(l);const [a,b]=model.addGridStops(l,['A','B'],'left',null);const mission=model.makeAutomaticMission(l,'TEST');model.toggleAutomaticStop(l,mission,a.id);model.toggleAutomaticStop(l,mission,b.id)
  const library={...model.emptyServiceLibrary(),saved:[]};library.projects=[p];library.activeId=p.id;library.openIds=[p.id];st.lib.value=library;st.stationId.value=a.id;st.beginConnections();await vue.nextTick()
  const persisted=()=>JSON.parse(storage.get('clu.desserte.library.v1')).projects[0].lines[0]
  st.connectionDraft.value.$stop.connections.push(group());await vue.nextTick()
  setIndex(st.connectionDraft.value,lineIndex);await vue.nextTick();assert.equal(st.connectionOpen.value,true);assert.deepEqual(selected(persisted().stations[0].details),lineIndex);assert.deepEqual(persisted().missions[0],mission)
  setIndex(st.connectionDraft.value,null);await vue.nextTick();assert.equal(selected(persisted().stations[0].details),null)
  st.connectionOpen.value=false;st.undoRedo('undo');assert.deepEqual(selected(persisted().stations[0].details),lineIndex);st.undoRedo('redo');assert.equal(selected(persisted().stations[0].details),null)
  st.beginConnections();await vue.nextTick();reject=true;setIndex(st.connectionDraft.value,lineIndex);await vue.nextTick();assert.equal(st.connectionSaveError.value,true);assert.equal(selected(st.connectionDraft.value.$stop),null);assert.equal(selected(persisted().stations[0].details),null)
  reject=false;setIndex(st.connectionDraft.value,lineIndex);await vue.nextTick();assert.equal(st.connectionSaveError.value,false);assert.deepEqual(selected(persisted().stations[0].details),lineIndex)
  st.connectionDraft.value.$stop.connections.splice(0,1);await vue.nextTick();assert.deepEqual(persisted().stations[0].details.connections,[])
  assert.equal(JSON.parse(storage.get('clu.desserte.library.v1')).saved.length,0);const publicProject=model.createServiceProject('Création publique');assert.equal(st.importPublicProject(publicProject,presentation.defaultServiceDisplay),'opened');assert.equal(st.savedProjects.value.length,0);const oldWindow=globalThis.window;globalThis.window={prompt:()=> 'Copie volontaire'};try{st.saveCopy();assert.equal(st.savedProjects.value.length,1);assert.equal(st.savedProjects.value[0].name,'Copie volontaire');st.closeProject(publicProject.id);st.finishCloseProject(false);assert.equal(st.savedProjects.value.length,1);assert.equal(st.lib.value.openIds.includes(publicProject.id),false)}finally{if(oldWindow===undefined)delete globalThis.window;else globalThis.window=oldWindow}
 }finally{scope.stop();if(oldStorage===undefined)delete globalThis.localStorage;else globalThis.localStorage=oldStorage}
})

test('R9 Geographic compiled setup commits each nested selection and deletion, without unsaved warning',async()=>{
 const scope=vue.effectScope();let commits=0,reject=false
 const node=vue.reactive({id:'s',coordinates:[2,48],station:{name:'A'}})
 const props=vue.reactive({node,session:{project:{},indices:{}},servedLines:[],english:false,locked:false,applyDetails(details){if(reject)return false;commits++;node.station.details=clone(details);return true}})
 try{
  const st=scope.run(()=>setup(geoFile,{vue:vueStub,'../../../stores/useProject':{PlacementProjectKey:Symbol()},'../../../stores/useCustomLineIndices':{SessionIndicesKey:Symbol()},'./GeographicLineBadge.vue':{},'../docked-dialog':{dockedDialogKey:Symbol()},'../../../core/geographic/model.ts':geo,'../../../components/editor/connection/ConnectionsEditor.vue':{},'primevue/dialog':{},'../Icon.vue':{}},props))
  st.openConnections();await vue.nextTick();assert.equal(commits,0);assert.equal(st.isDirty(),false)
  st.connectionDraft.value.$stop.connections.push(group());await vue.nextTick();setIndex(st.connectionDraft.value,lineIndex);await vue.nextTick();assert.equal(commits,2);assert.equal(st.connections.value,true);assert.deepEqual(selected(node.station.details),lineIndex);assert.equal(st.isDirty(),false)
  setIndex(st.connectionDraft.value,null);await vue.nextTick();assert.equal(selected(node.station.details),null)
  reject=true;setIndex(st.connectionDraft.value,lineIndex);await vue.nextTick();assert.equal(st.saveError.value,true);assert.equal(selected(st.connectionDraft.value.$stop),null);assert.equal(selected(node.station.details),null)
  reject=false;setIndex(st.connectionDraft.value,lineIndex);await vue.nextTick();assert.equal(st.saveError.value,false);assert.deepEqual(selected(node.station.details),lineIndex)
  st.connectionDraft.value.$stop.connections.splice(0,1);await vue.nextTick();assert.deepEqual(node.station.details.connections,[]);assert.equal(st.isDirty(),false)
  // Simulate undo from the project: the open editor refreshes without a new commit.
  const before=commits;node.station.details.connections=[group()];await vue.nextTick();assert.equal(commits,before);assert.equal(st.connectionDraft.value.$stop.connections.length,1)
 }finally{scope.stop()}
})

test('R9 connection-only index selection toggles official/custom indices, normal picker stays unchanged',async()=>{
 const scope=vue.effectScope();try{
  const file='components/ui/IndexSelect.vue'
  const st=scope.run(()=>setup(file,{vue:{...vueStub,useModel:()=>vue.ref(null)},'vue-i18n':{useI18n:()=>({t:s=>s})},'~/data/lines':{findLineByValue:()=>null,getLinesByMode:()=>[]},'~/src/workspace/catalog-services':{},'~/stores/useCustomLineIndices':{useCustomLineIndices:()=>({indices:[],getModeIndices:()=>[],findIndexById:()=>null})}},{mode:'METRO',toggleable:true}))
  st.chooseIndex(lineIndex);assert.deepEqual(st.index.value,lineIndex);st.chooseIndex(clone(lineIndex));assert.equal(st.index.value,null)
  const custom={mode:'METRO',$customLineIndex:{id:'a'}};st.chooseIndex(custom);st.chooseIndex(clone(custom));assert.equal(st.index.value,null)
  const normal=scope.run(()=>setup(file,{vue:{...vueStub,useModel:()=>vue.ref(null)},'vue-i18n':{useI18n:()=>({t:s=>s})},'~/data/lines':{findLineByValue:()=>null,getLinesByMode:()=>[]},'~/src/workspace/catalog-services':{},'~/stores/useCustomLineIndices':{useCustomLineIndices:()=>({indices:[],getModeIndices:()=>[],findIndexById:()=>null})}},{mode:'METRO',toggleable:false}))
  normal.chooseIndex(lineIndex);normal.chooseIndex(clone(lineIndex));assert.deepEqual(normal.index.value,lineIndex);await vue.nextTick()
  assert.match(source('components/editor/connection/mode/ConnectionLineEditor.vue'),/<IndexSelect[\s\S]*?toggleable/)
  for(const f of [serviceFile,geoFile])assert.doesNotMatch(source(f),/Valider les correspondances|Apply interchanges/)
 }finally{scope.stop()}
})
