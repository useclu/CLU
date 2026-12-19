import test from 'node:test'
import assert from 'node:assert/strict'
import { ensureIndependentStops, shiftedStopGaps, stopPositionOffset, boundedPositionDelta } from '../src/workspace/classic-selection.ts'
test('separate repeated stop instances and repeated data without changing ordinary stops',()=>{
 const body={name:'',connections:[]}, first={id:'A',$stop:body}, third={id:'C',$stop:{name:'C'}}
 const branch=[first,first,{id:'B',$stop:body},third]
 const topology=[{$branch:{elements:branch}}]
 assert.equal(ensureIndependentStops(topology),2)
 assert.equal(new Set(branch.map(x=>x.id)).size,4)
 branch[1].$stop.name='Longjumeau';branch[1].$stop.connections.push('x')
 assert.equal(branch[0].$stop.name,'');assert.deepEqual(branch[0].$stop.connections,[])
 assert.equal(branch[2].$stop.name,'');assert.equal(branch[3],third)
 assert.equal(ensureIndependentStops(topology),0)
})
test('position follows the stored gaps and keeps the combined gap constant',()=>{
 const [a,b]=shiftedStopGaps(0,0,6);assert.equal(a+b,0);assert.equal(stopPositionOffset(a,b),.5);assert.equal(stopPositionOffset(3,3),0)
})

test('graphical handle does not exceed its visible movement range',()=>{assert.equal(boundedPositionDelta(0,0,50),12);assert.equal(boundedPositionDelta(20,-20,2),0);assert.equal(boundedPositionDelta(20,-20,-1),-1)})
