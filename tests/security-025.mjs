import test from 'node:test'
import assert from 'node:assert/strict'
import {parseSafeJson,assertSafeData,readImportText,readResponseJson} from '../core/import-security.ts'
import {normalizeProjectForLoad} from '../core/classic/compatibility.ts'
import {createBlankLine,readClassicLibrary,mergeClassicLibraryArchive} from '../core/classic/library.ts'
import {importTransportIdentities} from '../src/workspace/transport-catalog.ts'
import {restoreServiceProject,serializeServiceProject,defaultServiceDisplay} from '../core/desserte/presentation.ts'
import {createServiceProject} from '../core/desserte/model.ts'
import {loadLibraryImport,prepareLibraryImport} from '../src/workspace/library-import.ts'
const raw=()=>({format:'clu-classic',schema:2,version:'1.0.0',presetBased:false,line:createBlankLine(),customIndices:[]})
const entry={id:'a',name:'A',updatedAt:1,project:raw()}
const item={id:'sample',title:'Test',author:'CLU',description:'test',date:'2026-01-01',type:'schematic',image:'projets/sample.png',file:'projets/sample.clu'}
test('dangerous keys are rejected at every nesting level without altering object prototypes',()=>{
 for(const key of ['__proto__','constructor','prototype'])assert.throws(()=>parseSafeJson(`{"nested":[{"${key}":{"polluted":true}}]}`),/Clé interdite/)
 assert.equal({}.polluted,undefined);assert.deepEqual(parseSafeJson('{"name":"École","constructorName":"OK"}'),{name:'École',constructorName:'OK'})
})
test('deep nesting, oversized arrays and non-finite numeric literals are rejected',()=>{
 assert.throws(()=>parseSafeJson('['.repeat(110)+'0'+']'.repeat(110)),/complexes/)
 assert.throws(()=>assertSafeData(Array(1_000_001).fill(null)),/complexes/)
 assert.throws(()=>parseSafeJson('{"n":1e999}'),/Nombre/)
 const cycle={};cycle.self=cycle;assert.throws(()=>assertSafeData(cycle),/complexes/)
})
test('size checks use UTF-8 bytes, and large files are refused before reading',async()=>{
 assert.throws(()=>parseSafeJson('"éé"',5),/volumineux/)
 let read=false;await assert.rejects(readImportText({size:100,text:async()=>{read=true;return '{}'}},10),/volumineux/);assert.equal(read,false)
 assert.equal(await readImportText(new Blob(['{"a":1}']),20),'{"a":1}')
})
test('stream reader refuses inaccurate or missing Content-Length and accepts split Unicode',async()=>{
 let cancelled=false;const stream=new ReadableStream({start(c){c.enqueue(new Uint8Array(20))},cancel(){cancelled=true}})
 await assert.rejects(readResponseJson(new Response(stream,{headers:{'content-length':'1'}}),10),/volumineux/);assert.equal(cancelled,true)
 await assert.rejects(readResponseJson(new Response('{}',{headers:{'content-length':'50'}}),10),/volumineux/)
 const bytes=new TextEncoder().encode('{"name":"École"}');const unicode=new ReadableStream({start(c){for(const b of bytes)c.enqueue(Uint8Array.of(b));c.close()}})
 assert.deepEqual(await readResponseJson(new Response(unicode),100),{name:'École'})
})
test('classic imports and archive merging reject injected data without changing existing records',()=>{
 const p=raw();Object.defineProperty(p.line,'__proto__',{value:{bad:true},enumerable:true});assert.throws(()=>normalizeProjectForLoad(p),/Clé interdite/)
 const saved=[entry],before=JSON.stringify(saved);assert.throws(()=>mergeClassicLibraryArchive(saved,'a',{type:'CLU_CLASSIC_LIBRARY',entries:[{...entry,project:p}]}),/Clé interdite/);assert.equal(JSON.stringify(saved),before)
 assert.equal(readClassicLibrary(JSON.stringify({activeId:'a',entries:saved})).entries[0].id,'a')
})
test('Desserte and transport identity archives reject dangerous keys; valid old Desserte still loads',()=>{
 const p=JSON.parse(serializeServiceProject(createServiceProject(),defaultServiceDisplay));assert.doesNotThrow(()=>restoreServiceProject(p));Object.defineProperty(p.project,'__proto__',{value:{bad:1},enumerable:true});assert.throws(()=>restoreServiceProject(p),/Clé interdite/)
 assert.throws(()=>importTransportIdentities('{"type":"CLU_TRANSPORT_IDENTITIES","modes":[],"indices":[{"__proto__":{}}]}'),/Clé interdite/)
})
test('library validates imported project before copying and refuses oversized catalogue responses',async()=>{
 assert.equal(prepareLibraryImport(item,raw()).entry.name,'Test');const bad=raw();Object.defineProperty(bad.line,'__proto__',{value:{},enumerable:true});assert.throws(()=>prepareLibraryImport(item,bad),/Clé interdite/)
 const original=globalThis.fetch;let called=0;globalThis.fetch=async(_url,opts)=>{called++;assert.equal(opts.redirect,'error');return new Response('{}',{headers:{'content-length':'10000000'}})}
 try{await assert.rejects(loadLibraryImport('/bibliotheque/','sample'),/volumineux/);assert.equal(called,1)}finally{globalThis.fetch=original}
})
test('reserved record identifiers cannot alter the saved workspace view map',()=>{
 for(const id of ['__proto__','constructor','prototype'])assert.throws(()=>readClassicLibrary(JSON.stringify({activeId:id,entries:[{...entry,id}]})),/Invalid/)
})
