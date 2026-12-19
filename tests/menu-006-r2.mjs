import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {replaceActiveProjectRecords,libraryProjects} from '../src/workspace/project-files.ts'
import {createBlankLine} from '../src/workspace/classic-library.ts'
import {parseClassicState} from '../src/workspace/classic-storage.ts'
const entry=(id,name=id)=>({id,name,updatedAt:1,project:{version:'1.0.0',presetBased:false,line:createBlankLine(),customIndices:[]}})
const source=readFileSync(new URL('../src/workspace/ClassicWorkspace.vue',import.meta.url),'utf8')
test('replacement retains other project, saved version and upper/lower order',()=>{
 const saved=entry('a','Saved'),draft=entry('a','Edited'),b=entry('b'),c=entry('c');const entries=[saved];const drafts=[draft,b];
 for(const [open,pair] of [[['a','b'],['a','b']],[['b','a'],['b','a']],[['a','b'],[]]]){
  const replacement=replaceActiveProjectRecords(drafts,open,pair,'a',c)
  assert.deepEqual(replacement.openIds,open.map(x=>x==='a'?'c':x));assert.deepEqual(replacement.splitIds,pair.map(x=>x==='a'?'c':x));assert.deepEqual(replacement.drafts,[b,c]);
  assert.deepEqual(libraryProjects(entries,replacement.drafts),[saved,b,c]);assert.equal(drafts[0],draft)
  assert.doesNotThrow(()=>parseClassicState({schema:2,activeId:'c',entries,drafts:replacement.drafts,openIds:replacement.openIds,workspace:{split:pair.length===2,splitIds:replacement.splitIds,ratio:50,views:{}}}))
 }
})
test('replacement rejects invalid capacity, target or duplicate identity',()=>{const a=entry('a'),b=entry('b'),c=entry('c');for(const args of [[[a],['a'],[],'a',c],[[a,b],['a','b'],[],'missing',c],[[a,b],['a','b'],[],'a',b]])assert.throws(()=>replaceActiveProjectRecords(...args))})
test('menu order, grouped backups, explicit copy and update of saved projects',()=>{const menu=source.split(`<template v-if="menuSheet==='file'">`)[1].split(`<template v-else-if="menuSheet==='settings'">`)[0];const labels=['Nouveau projet','Ouvrir un projet','Mes projets','Enregistrer une copie','Exporter un projet','Utiliser un préréglage','Gestionnaire de transport','Sauvegardes locales','Exporter au format'];let last=-1;for(const label of labels){const pos=menu.indexOf(label);assert.ok(pos>last,label);last=pos}assert.match(menu,/entries.some\(e=>e.id===activeId\)/);assert.doesNotMatch(menu,/Enregistrer sous|openIds.length>=2/);assert.match(menu,/backupOpen=true;closeMenu\(\)/);assert.match(source,/<Dialog v-model:visible="backupOpen" management[\s\S]*<MainMenu profile-only classic-rows\/>[\s\S]*downloadAll/);assert.match(menu,/@click="requestNewProject"/)})
test('explicit replacement confirmation with rollback, import remains guarded',()=>{assert.match(source,/replaceId.value=activeId.value/);assert.match(source,/Remplacer un projet/);assert.match(source,/Les modifications non enregistrées seront perdues/);assert.match(source,/@click="confirmNewProject\(true\)"/);assert.match(source,/@click="replaceId=null"/);assert.match(source,/@click="replaceId=tab.id"/);assert.match(source,/!openIds.value.includes\(id\)/);assert.match(source,/if\(!await persist\(\)\)return\s+committed=true/);assert.match(source,/if\(!committed\)\{entries.value=previous.entries;drafts.value=previous.drafts;openIds.value=previous.open;activeId.value=previous.active;splitIds.value=previous.splitIds/);assert.match(source,/useLoadProject\(prepareFileProject, importWorkspaceFile/)})
