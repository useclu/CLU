import test from 'node:test'
import assert from 'node:assert/strict'
import { dragImageLayout } from '../utils/elementDragImage.ts'
import { readFileSync } from 'node:fs'
test('the ghost uses painted screen dimensions and keeps the cursor hotspot at all zoom levels',()=>{
 for(const zoom of [.1,.25,.43,.75,1,1.6,2]){
  const box={left:120,top:350,right:120+240*zoom,bottom:350+110*zoom};const p={x:120+70*zoom,y:350+40*zoom};const g=dragImageLayout(box,p)
  assert.equal(g.scale,1);assert.equal(g.width,Math.ceil(240*zoom+10));assert.ok(Math.abs(g.left+g.offsetX-p.x)<=.5);assert.ok(Math.abs(g.top+g.offsetY-p.y)<=.5)
 }
})
test('extremely large and offscreen objects have a bounded, valid drag image',()=>{
 const g=dragImageLayout({left:-5000,top:-200,right:8000,bottom:7000},{x:99999,y:-9999});assert.ok(g.width<=768&&g.height<=768);assert.equal(g.offsetX,g.width-1);assert.equal(g.offsetY,0)
})
test('native and pointer-driven drags use the same visual without changing placement simulation',()=>{
 const map=readFileSync(new URL('../components/editor/MapEditor.vue',import.meta.url),'utf8');const free=readFileSync(new URL('../components/editor/parts/elements/sections/children/FreePathBranch.vue',import.meta.url),'utf8');assert.match(map,/addEventListener\('dragstart',nativeElementDragImage,true\)/);assert.match(map,/setElementDragImage\(e,visual\)/);assert.match(free,/railImage=floatingElementDragImage\(root.value/);assert.match(free,/function railCancel\(\)\{railImage\?\.remove\(\)/)
})
