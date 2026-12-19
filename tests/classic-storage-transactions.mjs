import test from 'node:test'
import assert from 'node:assert/strict'
import {readClassicState,writeClassicState} from '../src/workspace/classic-storage.ts'
import {createBlankLine} from '../src/workspace/classic-library.ts'

// Transaction simulation: the write becomes visible only at commit.
// Native browser IndexedDB is deliberately not claimed by this test.
test('local recovery preserves the previous committed snapshot after a failed transaction', async()=>{
 const original=globalThis.indexedDB;
 let committed,fail=false,closed=0;
 const db={close(){closed++},createObjectStore(){},transaction(){
  const tx={error:null,objectStore(){return {get(){const req={};queueMicrotask(()=>{req.result=structuredClone(committed);req.onsuccess?.()});return req},put(value){queueMicrotask(()=>{if(fail){tx.error=Error('quota exceeded');tx.onabort?.()}else{committed=structuredClone(value);tx.oncomplete?.()}})}}}};return tx
 }};
 Object.defineProperty(globalThis,'indexedDB',{configurable:true,value:{open(){const request={result:db};queueMicrotask(()=>request.onsuccess?.());return request}}});
 try{
  const entry={id:'p',name:'Original',updatedAt:1,project:{version:'1.0.0',presetBased:false,line:createBlankLine(),customIndices:[]}};
  const state={schema:2,activeId:'p',entries:[entry],drafts:[entry],openIds:['p']};
  assert.equal(await readClassicState(),undefined);
  await writeClassicState(state);
  assert.deepEqual(await readClassicState(),state);
  const edited={...state,drafts:[{...entry,name:'Modification'}]};
  fail=true;await assert.rejects(writeClassicState(edited),/quota exceeded/);
  assert.deepEqual(await readClassicState(),state);
  fail=false;await writeClassicState(edited);assert.deepEqual(await readClassicState(),edited);
  await assert.rejects(writeClassicState({...state,openIds:['missing']}),/Onglets invalides/);
  assert.deepEqual(await readClassicState(),edited);assert.equal(closed,8);
 }finally{if(original===undefined)delete globalThis.indexedDB;else Object.defineProperty(globalThis,'indexedDB',{configurable:true,value:original})}
})
