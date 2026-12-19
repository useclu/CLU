import test from 'node:test'
import assert from 'node:assert/strict'
import {parseProfile,planProfileRestore,restoreProfileStorage,captureProfileStorage,PROFILE_TYPE,SERVICE_KEY} from '../core/classic/profile.ts'
import {createBlankLine} from '../core/classic/library.ts'
import {routeClassicArchive,projectWorkspaceMode} from '../core/classic/import-routing.ts'
import {serializeProject} from '../core/classic/project-files.ts'
import {normalizeProjectForLoad} from '../core/classic/compatibility.ts'
import {emptyGeography} from '../core/geographic/model.ts'
import {createServiceProject,emptyServiceLibrary} from '../core/desserte/model.ts'
const entry=(id,geo=false)=>({id,name:id,updatedAt:1,project:{version:'1.0.0',presetBased:false,line:{...createBlankLine(),...(geo?{cluGeography:emptyGeography()}:{})},customIndices:[]}})
const bank=(id,geo=false)=>({schema:2,activeId:id,entries:[entry(id,geo)],drafts:[entry(id,geo)],openIds:[id]})
const banks={active:'geographic',schematic:bank('S'),geographic:bank('G',true)}
const service=createServiceProject('D')
const serviceStorage=JSON.stringify({...emptyServiceLibrary(),projects:[service],activeId:service.id,openIds:[service.id],saved:[{project:service,display:{}}]})
const v2={type:PROFILE_TYPE,profileVersion:2,exportedAt:'2026-12-18',storage:{[SERVICE_KEY]:serviceStorage,'clu.test':'preference'},modeWorkspaces:banks}
const parsed=x=>parseProfile(JSON.stringify(x))
test('profile version 2 restores both banks and Desserte with unique identities',()=>{const plan=planProfileRestore(parsed(v2),undefined,{});assert.deepEqual(plan.modeWorkspaces,banks);assert.equal(JSON.parse(plan.storage[SERVICE_KEY]).saved[0].project.name,'D');assert.equal(plan.storage['clu.test'],'preference')})
test('incomplete/invalid backups are rejected before touching local data',()=>{for(const candidate of [{...v2,modeWorkspaces:undefined},{...v2,modeWorkspaces:{...banks,geographic:bank('S')}},{...v2,storage:{[SERVICE_KEY]:'{}'}},{...v2,storage:{'clu.test':123}},{...v2,profileVersion:3}])assert.throws(()=>parsed(candidate))})
test('previous incomplete profile keeps modern banks and missing Desserte data',()=>{const old=parsed({type:PROFILE_TYPE,profileVersion:1,storage:{'clu.test':'old'}});const plan=planProfileRestore(old,banks,{[SERVICE_KEY]:serviceStorage});assert.deepEqual(plan.modeWorkspaces,banks);assert.equal(plan.storage[SERVICE_KEY],serviceStorage)})
test('legacy mixed profile recovers saved copies without overwriting current projects',()=>{const old=parsed({type:PROFILE_TYPE,profileVersion:1,storage:{},classicState:bank('old',true)});const plan=planProfileRestore(old,banks,{});for(const mode of ['schematic','geographic']){assert.equal(plan.modeWorkspaces[mode].entries.length,2);assert.equal(plan.modeWorkspaces[mode].entries[1].name,'old');assert.notEqual(plan.modeWorkspaces[mode].entries[1].id,'old')}assert.deepEqual(banks.geographic.openIds,['G'])})
class StorageMock {
 constructor(records){this.data=new Map(Object.entries(records));this.failKey=null}
 get length(){return this.data.size} key(i){return [...this.data.keys()][i]??null}
 getItem(k){return this.data.get(k)??null} removeItem(k){this.data.delete(k)}
 setItem(k,v){if(k===this.failKey)throw Error('quota');this.data.set(k,v)}
}
test('profile quota and IDB abort roll back local changes, unrelated keys stay intact',async()=>{const original={'clu.old':'saved',[SERVICE_KEY]:serviceStorage,unrelated:'keep'};const storage=new StorageMock(original);storage.failKey='clu.new';let wrote=false;await assert.rejects(restoreProfileStorage(storage,{'clu.new':'too large'},async()=>{wrote=true}),/quota/);assert.equal(wrote,false);assert.deepEqual(Object.fromEntries(storage.data),original);storage.failKey=null;await assert.rejects(restoreProfileStorage(storage,{'clu.new':'new'},async()=>{throw Error('IDB abort')}),/IDB abort/);assert.deepEqual(Object.fromEntries(storage.data),original);await restoreProfileStorage(storage,{'clu.new':'new'},async()=>{});assert.deepEqual(captureProfileStorage(storage),{'clu.new':'new'});assert.equal(storage.getItem('unrelated'),'keep')})
test('archive import routes mixed projects and preserves independent IDs',()=>{const input={type:'CLU_CLASSIC_LIBRARY',entries:[entry('S'),entry('G',true)]};const result=routeClassicArchive(input);assert.equal(result.schematic[0].name,'S');assert.equal(result.geographic[0].name,'G');assert.notEqual(result.geographic[0].id,'G');assert.equal(projectWorkspaceMode(result.geographic[0].project),'geographic');assert.equal(projectWorkspaceMode(result.schematic[0].project),'schematic');assert.throws(()=>routeClassicArchive({...input,entries:[{id:'bad'}]}));assert.equal(routeClassicArchive({format:'clu-desserte'}),null)})
test('blank geographic export and archive retain the mode',()=>{const a=entry('blank');const restored=normalizeProjectForLoad(JSON.parse(serializeProject(a,'geographic'))).project;assert.equal(projectWorkspaceMode(restored),'geographic');assert.equal(a.project.line.cluGeography,undefined);assert.equal(routeClassicArchive({type:'CLU_CLASSIC_LIBRARY',mode:'geographic',entries:[a]}).geographic.length,1)})
import {replaceServiceTab} from '../core/desserte/saved-projects.ts'
test('replacing a Desserte tab preserves the other tab, split layout, and saved copy',()=>{
 const a=createServiceProject('A'),b=createServiceProject('B'),c=createServiceProject('C'),d=createServiceProject('D')
 const state={schema:1,projects:[a,b],openIds:[a.id,b.id],activeId:a.id,split:true,saved:[]}
 replaceServiceTab(state,a.id,c,true,{})
 assert.deepEqual(state.openIds,[c.id,b.id]);assert.equal(state.activeId,c.id);assert.equal(state.saved[0].project.name,'A');assert.equal(state.split,true)
 replaceServiceTab(state,c.id,d,false,{})
 assert.deepEqual(state.openIds,[d.id,b.id]);assert.equal(state.saved.length,1);assert.equal(state.saved[0].project.name,'A')
 assert.throws(()=>replaceServiceTab(state,'unknown',c,true,{}))
})
