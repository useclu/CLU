import test from 'node:test'
import assert from 'node:assert/strict'
import { stopPositionLabels } from '../src/workspace/classic-selection.ts'

test('labels have no placeholder and their anchors stay under the three points',()=>{
 const labels=stopPositionLabels(0,[' Montlhéry ','',' Wissous '])
 assert.deepEqual(labels.map(l=>l.name),['Montlhéry','','Wissous'])
 assert.deepEqual(labels.map(l=>l.left),[50/480*100,50,430/480*100])
})
test('long labels cannot overlap or leave the track at any drag position',()=>{
 for(let offset=-160;offset<=160;offset++){
  const labels=stopPositionLabels(offset,['Saint-Rémy-lès-Chevreuse','Longjumeau - centre','Villejuif - Gustave Roussy'])
  labels.forEach((l,i)=>{
   assert.ok(l.left-l.width/2>=0)
   assert.ok(l.left+l.width/2<=100)
   if(i>0)assert.ok(labels[i-1].left+labels[i-1].width/2<l.left-l.width/2)
  })
 }
})
