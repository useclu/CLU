import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import ts from 'typescript'
const source = readFileSync(new URL('../components/editor/parts/elements/sections/children/Fork.vue', import.meta.url),'utf8')
const start = source.indexOf('const legacyMergeMarginPx = ref(0)')
const end = source.indexOf('function alignForkOutputSections()',start)
assert.ok(start > 0 && end > start)
const code = ts.transpileModule(source.slice(start,end),{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText
class Element {
  constructor(klass) { this.kind = klass; this.classList={contains:s=>s===klass} }
}
function run({mode='RER', index='C', toward='LEFT', prior=true, bridgeVertical=false}={}) {
 const topRail={name:'top'}, lowerRail={name:'lower'}, earlierRail={name:'earlier'}, svg={name:'svg'}
 const upper=new Element('child-branch'), lower=new Element('child-branch')
 upper.querySelectorAll=()=>[topRail]
 lower.querySelectorAll=()=>[earlierRail,lowerRail]
 const parallel={children:[upper,lower]}
 const previous=new Element('section-element')
 previous.getAttribute=()=>prior?'PARALLEL_BRANCHES':'BRANCH'
 previous.querySelector=()=>parallel
 const el={closest:()=>({previousElementSibling:previous}),querySelector:()=>svg}
 const context={window:{},HTMLElement:Element,ref:v=>({value:v}),el:{value:el},meta:{$fork:{toward}},project:{line:{mode,index:{$builtinLineIndex:{index}}}},overlayOffsetPx:0,legacyMergeFrame:null,
   CSS:{escape:s=>s},targetLineId:{value:'primary'},emSize:{value:16},renderedLinksOffsets:{value:[1,-1]},color:{value:'#ffcd02'},getY:n=>n===1?100:300,
   requestAnimationFrame:fn=>{context.pending=fn;return 123},cancelAnimationFrame:()=>{},
   editorLayoutRect:element=>{
    if(element===svg){return {left:205+(context.legacyMergeMarginPx?.value??0),top:0,width:260,right:465,height:340}}
    if(element===topRail)return {left:100,right:235,top:bridgeVertical?110:90,height:20,width:135}
    if(element===lowerRail)return {left:100,right:215,top:290,height:20,width:115}
    return {left:0,right:110,top:500,width:110,height:20}
   }}
 // The faux DOM reads the live margin set by the fork component.
 const beforeRect=context.editorLayoutRect
 context.editorLayoutRect=element => element===svg ? {left:205+(context.getLegacyMargin?.()??0),top:0,width:260,right:465,height:340} : beforeRect(element)
 vm.createContext(context)
 context.getLegacyMargin=()=>vm.runInContext('legacyMergeMarginPx.value',context)
 vm.runInContext(code+'\nalignLegacyRerCMergeInputs();',context)
 // Capture internal reactive state from vm lexical declarations.
 const read=()=>vm.runInContext('({margin:legacyMergeMarginPx.value,bridges:legacyMergeBridges.value})',context)
 let state=read()
 if(state.margin>0) {
   vm.runInContext('alignLegacyRerCMergeInputs()',context)
   state=read()
 }
 return state
}
const joined=run()
assert.equal(joined.margin,35)
assert.equal(joined.bridges.length,2)
assert.ok(joined.bridges[0].path.startsWith('M -5 100 L 0 100'))
assert.ok(joined.bridges[1].path.startsWith('M -25 300 L 0 300'))
const curved=run({bridgeVertical:true})
assert.ok(curved.bridges[0].path.includes(' C '),'different Y needs a smooth bridge')
for(const args of [{mode:'TRAIN'},{index:'D'},{toward:'RIGHT'},{prior:false}]){
 const noChange=run(args)
 assert.equal(noChange.margin,0)
 assert.equal(noChange.bridges.length,0)
}
const rer=JSON.parse(readFileSync(new URL('../data/presets/rer/rer_c.json',import.meta.url),'utf8'))
let convergences=0
function scan(node){if(!node||typeof node!=='object')return;if(node.$lineSection){const elems=node.$lineSection.elements;for(let i=1;i<elems.length;i++)if(elems[i].$fork?.toward==='LEFT'&&elems[i-1].$parallelBranches)convergences++}
if(Array.isArray(node)){for(const x of node)scan(x)}else for(const v of Object.values(node))scan(v)}
scan(rer.line.topology)
assert.ok(convergences>0, 'RER C contains an old-style LEFT merge after parallel branches')
console.log('PASS RER C merge: exact rail endpoints, nested branches, vertical bridge, isolation; real convergences:',convergences)
