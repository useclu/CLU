import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {prepareLibraryImport, loadLibraryImport} from '../src/workspace/library-import.ts'
import {parseCatalogue} from '../src/workspace/library-catalogue.ts'
import {createServiceProject} from '../core/desserte/model.ts'
import {serializeServiceProject,defaultServiceDisplay} from '../core/desserte/presentation.ts'
const root=new URL('../public/bibliotheque/',import.meta.url)
const catalogue=JSON.parse(readFileSync(new URL('catalogue.json',root),'utf8'))
const item=parseCatalogue(catalogue)[0]
const raw=JSON.parse(readFileSync(new URL(item.file,root),'utf8'))
test('017 R2 geographic import produces a new independent editable copy',()=>{
 const a=prepareLibraryImport(item,raw),b=prepareLibraryImport(item,raw)
 assert.equal(a.type,'geographic');assert.notEqual(a.entry.id,b.entry.id);assert.equal(a.entry.name,item.title)
 assert.deepEqual(a.entry.project.line.cluGeography,raw.line.cluGeography)
 assert.equal(b.entry.project.line.cluGeography.lines.length,2);a.entry.project.line.cluGeography.lines[0].name="changed";assert.notEqual(b.entry.project.line.cluGeography.lines[0].name,"changed");assert.notEqual(raw.line.cluGeography.lines[0].name,"changed")
})
test('017 R2 schematic and service select their own editor and preserve project data',()=>{
 const schematic=structuredClone(raw);delete schematic.line.cluGeography
 assert.equal(prepareLibraryImport({...item,type:'schematic'},schematic).type,'schematic')
 const project=createServiceProject('Example'),service=JSON.parse(serializeServiceProject(project,defaultServiceDisplay))
 const a=prepareLibraryImport({...item,type:'service'},service),b=prepareLibraryImport({...item,type:'service'},service)
 assert.equal(a.type,'service');assert.notEqual(a.project.id,project.id);assert.notEqual(a.project.id,b.project.id);assert.equal(a.project.name,item.title);assert.deepEqual(a.display,defaultServiceDisplay)
})
test('017 R2 refuses format mismatches and invalid files',()=>{
 assert.throws(()=>prepareLibraryImport({...item,type:'schematic'},raw));assert.throws(()=>prepareLibraryImport({...item,type:'service'},raw));assert.throws(()=>prepareLibraryImport(item,{...raw,schema:999}));assert.throws(()=>prepareLibraryImport(item,null))
})
test('017 R2 loads only a catalogue ID and resolves a vetted local path',async()=>{
 const previous=globalThis.fetch,calls=[]
 globalThis.fetch=async(url)=>{calls.push(url);return new Response(JSON.stringify(url.endsWith('catalogue.json')?catalogue:raw))}
 try{await assert.rejects(loadLibraryImport('/bibliotheque/','../secret'));assert.equal(calls.length,0);await assert.rejects(loadLibraryImport('/bibliotheque/','unknown'));assert.equal(calls.length,1);const a=await loadLibraryImport('/bibliotheque/',item.id);assert.equal(a.type,'geographic');assert.equal(calls.at(-1),'/bibliotheque/'+item.file)}finally{globalThis.fetch=previous}
})
test('017 R2 cards contain summary and direct editor action only',()=>{
 const source=readFileSync(new URL('../src/workspace/CommunityPage.vue',import.meta.url),'utf8');assert.match(source,/lib-card-description/);assert.match(source,/query:\{creation:p.id\}/);assert.match(source,/discord\.gg\/3n66er9vGD/);assert.match(source,/x\.com\/Bot_CLU/);assert.doesNotMatch(source,/<dialog|@click="openProject/);assert.match(source,/:download="p.title/ )
})
