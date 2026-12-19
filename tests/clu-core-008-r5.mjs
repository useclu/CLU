import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { ensureStopNameStyle, syncStopLegacyImageFields, normalizeStopSpacing, nextBranchStop } from '../core/schematic/stop-properties.ts'
import { addBranchLine, deleteBranchLine, updateBranchLineMode, updateBranchLineColor } from '../core/schematic/branch-properties.ts'
import { parsePersonalStopSuggestions, searchPersonalStopSuggestions, cloneStopCatalogValue } from '../core/personal-stop-catalogue.ts'
import { openLocalDatabase } from '../core/indexed-db.ts'
const source = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

test('legacy station style migrates exactly once, retains legacy image and existing styles', () => {
  let count = 0; const id = () => `image-${++count}`
  const stop = { nameStyle: {bold:false, italic:true, underline:true, color:'#123456', image:'data:image/png;base64,AA', imageSize:1.5} }
  const style=ensureStopNameStyle(stop,id)
  assert.equal(style,stop.nameStyle);assert.deepEqual(style.images,[{id:'image-1',image:style.image,imageSize:1.5}]);assert.equal(style.bold,false);assert.equal(style.italic,true)
  assert.equal(ensureStopNameStyle(stop,id),style);assert.equal(count,1)
  style.images.push({id:'next',image:'new',imageSize:2}); style.images.shift();syncStopLegacyImageFields(style);assert.equal(style.image,'new');assert.equal(style.imageSize,2)
  style.images=[];syncStopLegacyImageFields(style);assert.equal(style.image,null);assert.equal(style.imageSize,1)
  assert.deepEqual(ensureStopNameStyle({},id),{bold:true,italic:false,underline:false,color:null,image:null,imageSize:1,images:[]});assert.equal(count,1)
})
test('station spacing and next station preserve structural elements and historical limits',()=>{
  for(const [value,result] of [[-999,-100],[999,100],['12.5',12.5],[null,0],[undefined,0],[Infinity,0],['bad',0]])assert.equal(normalizeStopSpacing(value),result)
  const a={id:'a',$stop:{}}, b={id:'b',$stop:{}}, spacer={id:'s',$spacer:{size:2}},branch={$branch:{elements:[a,spacer,b]}}
  const original=structuredClone(branch);assert.equal(nextBranchStop(branch,'a'),b);assert.equal(nextBranchStop(branch,'b'),null);assert.equal(nextBranchStop(branch,'missing'),null);assert.deepEqual(branch,original)
})
test('branch line edits restore primary line when last secondary disappears and preserve geometry',()=>{
  const branch={id:'branch',$branch:{elements:[{id:'s',$stop:{name:'Gare'}}],freePath:{points:[{x:10,y:20}]},primaryLineVisible:false}}
  const before=structuredClone(branch.$branch.elements),path=structuredClone(branch.$branch.freePath)
  addBranchLine(branch,'line',null,null); const line=branch.$branch.additionalLines[0];assert.deepEqual(line,{id:'line',mode:'RER',index:null,color:'#000000'})
  line.index={test:true};updateBranchLineMode(line,'RER');assert.deepEqual(line.index,{test:true});updateBranchLineMode(line,'METRO');assert.equal(line.index,null);assert.equal(line.color,'#000000');updateBranchLineColor(line,'#ff0000');updateBranchLineColor(line,null);assert.equal(line.color,'#ff0000')
  deleteBranchLine(branch,'unknown');assert.equal(branch.$branch.primaryLineVisible,false);deleteBranchLine(branch,'line');assert.equal(branch.$branch.primaryLineVisible,true);assert.deepEqual(branch.$branch.elements,before);assert.deepEqual(branch.$branch.freePath,path)
})
test('personal catalogue preserves accent matching, service priority, limits and independent copies',()=>{
  const mk=(id,name,aliases=[],services=[])=>({id,name,aliases,services,source:'PERSONAL'})
  const a=mk('a','Châtelet'),b=mk('b','Châtelet–Les Halles',[],[{mode:'RER',index:'A',served:true,walk:false}]),c=mk('c','Autre',['Chatelet'])
  const data=[a,b,c];assert.deepEqual(searchPersonalStopSuggestions(data,'CHÂTELET','RER','A').map(s=>s.id),['b','c','a']);assert.deepEqual(searchPersonalStopSuggestions(data,'c',null,null),[]);assert.equal(searchPersonalStopSuggestions(data,'chatelet',null,null,1).length,1)
  assert.deepEqual(parsePersonalStopSuggestions(JSON.stringify([a,null,{...b,source:'CLU'},c])),[a,c]);assert.deepEqual(parsePersonalStopSuggestions(null),[]);assert.deepEqual(parsePersonalStopSuggestions('{}'),[]);assert.throws(()=>parsePersonalStopSuggestions('{'))
  const cloned=cloneStopCatalogValue(data);cloned[0].aliases.push('new');assert.deepEqual(a.aliases,[])
})
test('database blocked open rejects and closes any late connection; normal open closes on version change',async()=>{
  const old=globalThis.indexedDB;let request,closed=0;const db={close(){closed++},createObjectStore(){}}
  Object.defineProperty(globalThis,'indexedDB',{configurable:true,value:{open(){request={result:db};return request}}})
  try{const blocked=openLocalDatabase('test','store');request.onblocked();await assert.rejects(blocked,/bloquée/);request.onsuccess();assert.equal(closed,1);const normal=openLocalDatabase('test','store');request.onsuccess();assert.equal(await normal,db);db.onversionchange();assert.equal(closed,2)}finally{if(old===undefined)delete globalThis.indexedDB;else Object.defineProperty(globalThis,'indexedDB',{configurable:true,value:old})}
})
test('branch inspector loads on demand, old topbar owns Menubar and lock matches manifest',()=>{
  const install=source('src/app/install.ts'),section=source('components/editor/parts/elements/sections/SectionElement.vue')
  assert.match(install,/!\.\.\/\.\.\/components\/editor\/dialogs\/BranchPropertiesDialog\.vue/);assert.match(section,/if \(!dummy && open && branch\) void loadBranchProperties\(\)/);assert.match(section,/v-if="isBranch\(element\) && BranchPropertiesDialog"/);assert.match(section,/v-else-if="isBranch\(element\) && showPropertiesDialog"/)
  assert.match(install,/Topbar: defineAsyncComponent/);assert.doesNotMatch(install,/from 'primevue\/menubar'/);assert.match(source('components/ui/Topbar.vue'),/import Menubar from 'primevue\/menubar'/)
  const lock=JSON.parse(source('package-lock.json')),manifest=JSON.parse(source('package.json'));assert.deepEqual(lock.packages[''].devDependencies,manifest.devDependencies,'Actualisez le verrou npm après l’ajout de MapLibre : npm install');assert.deepEqual(lock.packages[''].engines,manifest.engines)
})
