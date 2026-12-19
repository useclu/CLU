/** DOM measurement harness for unpaired historical RER C fork + parallel siblings. */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import ts from 'typescript'
const source=readFileSync(new URL('../components/editor/parts/elements/sections/children/Fork.vue', import.meta.url),'utf8')
const start=source.indexOf('let legacyJoinMarginPx = 0')
const end=source.indexOf('const legacyMergeMarginPx = ref(0)',start)
assert.ok(start>0 && end>start)
const code=ts.transpileModule(source.slice(start,end),{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText
function test({ mode='RER', line='C', pair=true }={}) {
 const root={style:{marginLeft:''}}
 const svg={id:'fork'}
 const slots=[0,1].map(i=>({id:'slot'+i,style:{transform:''},querySelector:()=>({id:'rail'+i})}))
 root.querySelectorAll=()=>slots
 const neighbor={classList:{contains:s=>s==='section-element'},getAttribute:()=>pair?'PARALLEL_BRANCHES':'BRANCH',querySelector:()=>root}
 const element={nextElementSibling:neighbor}
 const el={closest:()=>element,querySelector:()=>svg}
 const ctx={window:{},el:{value:el},meta:{$fork:{toward:'RIGHT'}},project:{line:{mode,index:{$builtinLineIndex:{index:line}}}},CSS:{escape:s=>s},targetLineId:{value:'primary'},renderedLinksOffsets:{value:[1,-1]},getY:n=>n>0?180:450,editorLayoutRect:obj=>{
  if(obj===svg) return {top:0,right:400,width:240}
  const i=obj.id==='rail0'?0:1
  const dy=Number.parseFloat(slots[i].style.transform.replace('translateY(',''))||0
  return {left:310+(Number.parseFloat(root.style.marginLeft)||0),top:(i===0?160:465)+dy,height:20}
 }}
 vm.createContext(ctx)
 vm.runInContext(code+'\nalignLegacyRerCParallelOutputs();alignLegacyRerCParallelOutputs();',ctx)
 return {margin:Number.parseFloat(root.style.marginLeft)||0,offsets:slots.map(s=>Number.parseFloat(s.style.transform.replace('translateY(',''))||0)}
}
assert.deepEqual(test(),{margin:90,offsets:[10,-25]})
assert.deepEqual(test({mode:'METRO'}),{margin:0,offsets:[0,0]})
assert.deepEqual(test({line:'D'}),{margin:0,offsets:[0,0]})
assert.deepEqual(test({pair:false}),{margin:0,offsets:[0,0]})
// Actual RER C uses the legacy topology (fork, parallel branches) without IDs.
const data=JSON.parse(readFileSync(new URL('../data/presets/rer/rer_c.json',import.meta.url),'utf8'))
let found=0
function walk(x){if(!x||typeof x!=='object')return;if(x.$lineSection){const a=x.$lineSection.elements;for(let i=0;i<a.length-1;i++){if(a[i].$fork?.toward==='RIGHT'&&a[i+1].$parallelBranches&&!a[i].$fork.parallelBranchesId){found++}}}
if(Array.isArray(x)){for(const y of x)walk(y)}else for(const v of Object.values(x))walk(v)}
walk(data.line.topology)
assert.ok(found>=1, 'real RER C has unpaired adjacent fork and branches')
console.log(`PASS RER C legacy junction: 4 DOM cases and ${found} real unpaired adjacency`)
