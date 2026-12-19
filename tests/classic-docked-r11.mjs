import {test} from 'node:test'
import assert from 'node:assert/strict'
import {visibleTopologyRows} from '../src/workspace/classic-library.ts'
import {pushDockedDialog} from '../src/workspace/docked-dialog.ts'
import {fitNativePaperZoom} from '../core/schematic/editorViewportZoom.ts'

test('collapsing a branch hides its nested rows only, and reopening remembers child state',()=>{
 const rows=[{id:'a',depth:0},{id:'s',depth:1},{id:'f',depth:1},{id:'s2',depth:2},{id:'b',depth:0},{id:'s3',depth:1}]
 assert.deepEqual(visibleTopologyRows(rows,new Set(['a','f'])).map(x=>x.id),['a','b','s3'])
 assert.deepEqual(visibleTopologyRows(rows,new Set(['f'])).map(x=>x.id),['a','s','f','b','s3'])
 assert.deepEqual(visibleTopologyRows(rows,new Set()),rows)
})
test('nested docked dialogs retain previous entries and avoid duplicate instances',()=>{
 const a={id:'stop'},b={id:'connections'},c={id:'ornament'}
 assert.deepEqual(pushDockedDialog([a,b],c),[a,b,c]);assert.deepEqual(pushDockedDialog([a,b,c],b),[a,c,b]);assert.deepEqual(pushDockedDialog([],a),[a])
})
test('native plan fit handles long and tall plans without changing the paper dimensions',()=>{
 const paper={width:1800,height:500},viewport={width:900,height:600}
 assert.equal(fitNativePaperZoom(viewport,paper),.5);assert.deepEqual(paper,{width:1800,height:500})
 assert.equal(fitNativePaperZoom({width:900,height:400},{width:450,height:1000}),.4)
 assert.equal(fitNativePaperZoom({width:900,height:600},{width:300,height:200}),1)
 assert.equal(fitNativePaperZoom({width:0,height:600},paper),null)
 assert.equal(fitNativePaperZoom(viewport,{width:1e6,height:500}),.1)
})
