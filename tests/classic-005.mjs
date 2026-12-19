import {test} from 'node:test'
import assert from 'node:assert/strict'
import {reorderStops,selectionAfterClick,shiftedStopGaps} from '../src/workspace/classic-selection.ts'
import {parseClassicState,migrateClassicLibrary} from '../src/workspace/classic-storage.ts'
import {createBlankLine} from '../src/workspace/classic-library.ts'
const stop=id=>({id,$stop:{name:id}})
test('move several selected stops in their original order without crossing graph elements',()=>{const items=['A','B','C','D'].map(stop);assert.equal(reorderStops(items,['C','B'],'A'),true);assert.deepEqual(items.map(x=>x.id),['B','C','A','D']);items.splice(2,0,{id:'fork',$fork:{}});const prior=JSON.stringify(items);assert.equal(reorderStops(items,['B'],'D'),false);assert.equal(JSON.stringify(items),prior)})
test('shift and command selection',()=>{assert.deepEqual(selectionAfterClick(['A','B','C'],['A'],'A','C',{shiftKey:true}),['A','B','C']);assert.deepEqual(selectionAfterClick(['A','B','C'],['A'],'A','B',{metaKey:true}),['A','B']);assert.deepEqual(selectionAfterClick(['A','B','C'],['A'],'A','A',{ctrlKey:true}),[])})
test('graphical stop movement preserves the combined spacing and clamps the range',()=>{assert.deepEqual(shiftedStopGaps(2,3,4),[6,-1]);assert.deepEqual(shiftedStopGaps(99,0,20),[100,-1]);assert.deepEqual(shiftedStopGaps(0,99,-20),[-1,100])})
test('R13 library migrates without changes to its original project, and draft and saved versions stay distinct',()=>{const entry={id:'a',name:'A',updatedAt:1,project:{version:'1.0.0',presetBased:false,line:createBlankLine(),customIndices:[]}};const old={activeId:'a',entries:[entry]};const state=migrateClassicLibrary(JSON.stringify(old));assert.deepEqual(state.entries,old.entries);assert.deepEqual(state.openIds,['a']);state.drafts=[{...entry,name:'A edited'}];assert.equal(parseClassicState(state).entries[0].name,'A');assert.equal(parseClassicState(state).drafts[0].name,'A edited');assert.throws(()=>parseClassicState({...state,openIds:['missing']}))})
