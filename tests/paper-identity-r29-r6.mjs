import {test} from 'node:test'
import assert from 'node:assert/strict'
import {schematicIdentityScale,signatureFooterHeight,protectedCropLayout} from '../core/schematic/paper-identity.ts'
const no={left:0,top:0,right:0,bottom:0}
test('identity increases with route width in native units rather than zoom or cropped page width',()=>{
 assert.equal(schematicIdentityScale(50,5),1)
 assert.ok(schematicIdentityScale(300,45)>3)
 assert.ok(schematicIdentityScale(600,45)>schematicIdentityScale(300,45))
 assert.equal(schematicIdentityScale(NaN,NaN),1)
})
test('adaptive signature remains legible on very wide plans; other editors keep existing footer',()=>{
 assert.ok(signatureFooterHeight(1000,500,true)<=signatureFooterHeight(1000,500,false))
 assert.ok(signatureFooterHeight(10000,1200,true)<=1200*.075)
 assert.equal(signatureFooterHeight(10000,1200,false),72)
})
test('crop keeps identity where it is when already inside the chosen bounds',()=>{
 const identity={x:.1,y:.1,width:.1,height:.1}
 const same=protectedCropLayout(1000,500,no,identity)
 assert.equal(same.header,0)
 const cropped=protectedCropLayout(1000,500,{...no,right:20},identity)
 assert.equal(cropped.header,0);assert.equal(cropped.width,800)
})
test('cropping the left or top can relocate the identity without losing any requested track pixels',()=>{
 const identity={x:.1,y:.1,width:.1,height:.1}
 for(const crop of [{...no,left:30},{...no,top:30},{...no,left:15,top:15},{...no,left:45,right:45,top:45,bottom:45}]){
  const l=protectedCropLayout(1000,500,crop,identity)
  assert.ok(l.header>0&&l.source&&l.target)
  assert.equal(l.height,l.body.height+l.header)
  assert.ok(l.target.x+l.target.width<=l.width)
  assert.ok(l.target.y+l.target.height<=l.header)
  assert.ok(Math.abs(l.target.width/l.target.height-l.source.width/l.source.height)<.00001)
 }
})
