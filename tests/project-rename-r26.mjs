import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {normalizedProjectRename,nextProjectName} from '../src/workspace/compact-workspace.ts'
test('rename trims names, preserves old name for blank input and limits long labels',()=>{assert.equal(normalizedProjectRename('  Métro 1  ','Projet 1'),'Métro 1');assert.equal(normalizedProjectRename('   ','Projet 2'),'Projet 2');assert.equal(normalizedProjectRename('a'.repeat(100),'x').length,80);assert.equal(nextProjectName(['Métro 1','Projet 5'],'Projet'),'Projet 6')})
test('project tab edits target the session ID, not the active project or saved topology',()=>{const w=readFileSync(new URL('../src/workspace/ClassicWorkspace.vue',import.meta.url),'utf8');assert.match(w,/@dblclick\.stop\.prevent="startProjectRename\(tab.id\)"/);assert.match(w,/const session=sessions.get\(id\);if\(!commit/);assert.match(w,/entries.value.map\(entry=>entry.id===id\?\{\.\.\.entry,name\}:entry\)/);assert.match(w,/@keydown.esc.stop.prevent="finishProjectRename\(false\)"/);assert.match(w,/@blur="finishProjectRename\(true\)"/)})
test('toolbox is permanently unfolded and no reserved fold-button spacing remains',()=>{const editor=readFileSync(new URL('../components/editor/MapEditor.vue',import.meta.url),'utf8');const css=readFileSync(new URL('../src/workspace/classic-workspace.css',import.meta.url),'utf8');assert.doesNotMatch(editor,/toolboxCollapsed|toolbox-fold-button|toolbox-roll/);assert.doesNotMatch(css,/toolbox-fold-button|toolbox-is-collapsed/);assert.match(editor,/<LineSectionToolbox\s*\/>/);assert.match(editor,/<BranchToolbox\s*\/>/);assert.match(editor,/<Trash class="classic-detached-trash"/);})
test('actual rename handlers preserve both project IDs and saved topology; escape cancels and blank names are ignored',()=>{
 const w=readFileSync(new URL('../src/workspace/ClassicWorkspace.vue',import.meta.url),'utf8')
 const source=w.slice(w.indexOf('function startProjectRename('),w.indexOf('const paneIds='))
 const ref=value=>({value}), a={name:ref('Projet 1')}, b={name:ref('Projet 2')}, saved={line:{stations:['A']}}
 const refs={ready:ref(true),blocked:ref(false),switching:ref(false),freeDrawing:ref(false),customize:ref(false),placement:{pointerId:null},sessions:new Map([['a',a],['b',b]]),openIds:ref(['a','b']),renamingId:ref(null),renameDraft:ref(''),entries:ref([{id:'a',name:'Projet 1',project:saved},{id:'b',name:'Projet 2',project:saved}]),nextTick:()=>{},normalizedProjectRename,recoverCurrent:()=>{saves++}}
 let saves=0
 // The production functions contain only one TS type argument and one parameter annotation each.
 const js=source.replace('id:string','id').replace('commit:boolean','commit').replace('<HTMLInputElement>','')
 const {startProjectRename,finishProjectRename}=new Function(...Object.keys(refs),js+';return {startProjectRename,finishProjectRename}')(...Object.values(refs))
 startProjectRename('b');assert.equal(refs.renameDraft.value,'Projet 2');refs.renameDraft.value='  Métro 2  ';finishProjectRename(true);assert.equal(a.name.value,'Projet 1');assert.equal(b.name.value,'Métro 2');assert.equal(refs.entries.value[1].project,saved);assert.equal(refs.entries.value[1].name,'Métro 2');assert.equal(saves,1)
 startProjectRename('b');refs.renameDraft.value='cancel';finishProjectRename(false);finishProjectRename(true);assert.equal(b.name.value,'Métro 2');assert.equal(saves,1)
 startProjectRename('a');refs.renameDraft.value=' ';finishProjectRename(true);assert.equal(a.name.value,'Projet 1');assert.equal(saves,1)
 refs.placement.pointerId=1;startProjectRename('a');assert.equal(refs.renamingId.value,null)
})
