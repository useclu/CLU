import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
import { createSharedPlacement } from '../src/workspace/shared-placement.ts'
const source=readFileSync(new URL('../components/editor/MapEditor.vue',import.meta.url),'utf8')
const move=stripTypeScriptTypes(source.slice(source.indexOf('function directStopAnchor('),source.indexOf('function finishDirect(')))
function exerciseMove(type){
 const line={value:{topology:[]}},calls=[],classicDropPreview={value:null},item={id:'test'},target={point:{x:44,y:50}},g={id:1,start:{x:0,y:0},active:false,type,item};
 const run=new Function('toolGesture','line','el','simulationViewport','viewZoom','capturePlacementView','grabTool','directTarget','clearClassicPreview','cancelSimulation','toIntent','classicDropPreview','requestSimulation',`let placementView=null;${move};return directMove`)
 const fn=run(g,line,{value:null},{value:null},{value:1},()=>null,()=>calls.push('grab'),()=>target,()=>calls.push('clear'),()=>calls.push('cancelSimulation'),()=>({}),classicDropPreview,()=>calls.push('simulate'))
 fn({pointerId:1,clientX:44,clientY:50,preventDefault(){}});return {calls,preview:classicDropPreview.value}
}
test('stop pointermove previews the native insertion while the full draft renders',()=>{const {calls,preview}=exerciseMove('STOP');assert.deepEqual(calls,['grab','simulate']);assert.deepEqual(preview,{x:44,y:50,type:'STOP',angle:0,attached:true,pairPoints:undefined})})
test('structural tools retain the full placement simulation',()=>{assert.deepEqual(exerciseMove('FORK').calls,['grab','simulate'])})
function runRouter(moves,release,type='STOP'){
 const placed=[],cancelled=[];let active;
 const editors=Object.fromEntries(['left','right'].map(id=>[id,{armPlacement(g){active=g;return true},movePlacement(){},finishPlacement(){placed.push(id);active=null},cancelPlacement(){cancelled.push(id);active=null}}]));
 const router=createSharedPlacement(p=>p.x>=0&&p.x<100?{id:'left',editor:editors.left}:p.x>110&&p.x<210?{id:'right',editor:editors.right}:null)
 const event=x=>({pointerId:1,clientX:x,clientY:20,preventDefault(){}})
 router.begin({id:1,type,item:{id:'stop'},start:{x:-30,y:20},source:{}});for(const x of moves)router.move(event(x));router.finish(event(release));return {placed,cancelled}
}
test('quick release with no move event arms and commits the destination pane',()=>{assert.deepEqual(runRouter([],150),{placed:['right'],cancelled:[]})})
test('release on the other pane without a final move event targets that pane only',()=>{assert.deepEqual(runRouter([40],150),{placed:['right'],cancelled:['left']})})
test('release on divider cancels; quick structural release targets the destination',()=>{assert.deepEqual(runRouter([40],105),{placed:[],cancelled:['left']});assert.deepEqual(runRouter([],150,'FORK'),{placed:['right'],cancelled:[]})})
