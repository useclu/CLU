import test from 'node:test'
import assert from 'node:assert/strict'
import {defaults,normalizePreferences,normalizeToolbar,defaultToolbar,visibleToolbar,toolbarRuns,readModeToolbar,writeModeNav,moveIsland,writeModePreferences,readModePreferences} from '../src/workspace/preferences.ts'
test('all visible commands are reorderable and no command gets duplicated',()=>{
 const order=normalizeToolbar(['preview','geographic','file','schematic','community','community','service','settings','customize','unknown'])
 assert.equal(order.length,defaultToolbar.length)
 assert.deepEqual(order.slice(0,8),['preview','geographic','file','schematic','community','service','settings','customize'])
 for(const mode of ['schematic','geographic','service']){
   const buttons=visibleToolbar(order,mode)
   for(const id of ['file','community','undo','redo','schematic','geographic','service','customize','settings'])assert.ok(buttons.includes(id),id)
   assert.equal(buttons.includes('display'),mode==='service')
   assert.equal(buttons.includes('preview'),mode==='schematic')
   assert.equal(buttons.includes('tools'),mode==='schematic')
   assert.deepEqual(toolbarRuns(buttons).flatMap(r=>r.ids),buttons)
 }
})
test('older left/right islands migrate and all corner/free positions persist',()=>{
 assert.equal(normalizePreferences({islandDock:'left'}).islandDock,'top-left')
 assert.equal(normalizePreferences({islandDock:'right'}).islandDock,'top-right')
 for(const dock of ['top','bottom','top-left','top-right','bottom-left','bottom-right','free'])assert.equal(normalizePreferences({islandDock:dock}).islandDock,dock)
 assert.equal(normalizePreferences({islandX:200,islandY:-10}).islandX,100)
 assert.equal(normalizePreferences({islandX:200,islandY:-10}).islandY,0)
 assert.equal(moveIsland(50,100,400),75)
 assert.equal(moveIsland(50,-1000,400),0)
 assert.equal(moveIsland(50,100,0),50)
})
test('per-mode order and layout saved independently; light gradient never forces dark',()=>{
 const store=new Map()
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v)}})
 try{
  const order=[...defaultToolbar].reverse()
  writeModeNav('geographic',order)
  assert.deepEqual(readModeToolbar('geographic'),order)
  assert.deepEqual(readModeToolbar('schematic'),[...defaultToolbar])
  const light={...defaults,theme:'light',accent:'#30c99a',accentEffect:'gradient',islandDock:'free',islandX:36,islandY:72}
  writeModePreferences('geographic',light)
  assert.deepEqual(readModePreferences('geographic'),light)
  assert.equal(readModePreferences('service').islandDock,'top')
  assert.equal(normalizePreferences({theme:'light',accentEffect:'gradient'}).theme,'light')
 }finally{delete globalThis.localStorage}
})
