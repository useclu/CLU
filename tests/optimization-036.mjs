import test from 'node:test'
import assert from 'node:assert/strict'
import {fitsUtf8Limit,parseSafeJson,withRequestDeadline} from '../core/import-security.ts'
import {indexLibrary,searchLibrary,filterLibrary} from '../src/workspace/library-catalogue.ts'
test('UTF-8 limits match actual encoding, including surrogate pairs and invalid surrogates',()=>{
 for(const value of ['','ASCII','éà','東京','🥳','Aé🚆\ud800','\udc00','\ud800\udc00','x'.repeat(10000)]){
  const bytes=new TextEncoder().encode(value).length
  for(const limit of [Math.max(0,bytes-1),bytes,bytes+1])assert.equal(fitsUtf8Limit(value,limit),bytes<=limit)
 }
 assert.throws(()=>parseSafeJson('"🚆"',5),/volumineux/)
 assert.equal(parseSafeJson('"🚆"',6),'🚆')
})
test('request deadline aborts a stalled request and preserves caller cancellation',async()=>{
 const stalled=signal=>new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true}))
 await assert.rejects(withRequestDeadline(undefined,10,stalled),/Délai/)
 const controller=new AbortController()
 const req=withRequestDeadline(controller.signal,1000,stalled);controller.abort(Error('cancelled'))
 await assert.rejects(req,/cancelled/)
 await assert.rejects(withRequestDeadline(controller.signal,1000,()=>assert.fail('must not start')),/cancelled/)
 assert.equal(await withRequestDeadline(undefined,1000,async()=>42),42)
})
test('indexed catalogue keeps filtering semantics with thousands of projects',()=>{
 const projects=Array.from({length:3000},(_,i)=>({id:'p'+i,title:'Réseau '+i,author:i%2?'Vincent':'Élodie',description:'Métro et tramway',type:i%3?'service':'schematic',date:'2026-12-18',image:'x.png',file:'x.clu'}))
 const index=indexLibrary(projects),saved=new Set(['p1','p2','p10'])
 assert.equal(searchLibrary(index,'all','reseau metro',saved).length,3000)
 assert.deepEqual(searchLibrary(index,'saved','vincent tramway',saved).map(p=>p.id),['p1'])
 assert.deepEqual(searchLibrary(index,'schematic','elodie',saved),filterLibrary(projects,'schematic','elodie',[...saved]))
})
