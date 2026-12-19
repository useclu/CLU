import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createProject} from '../core/project.ts'
import {makeLibrary,validateLibrary,mergeProjects} from '../src/workspace/library.ts'
test('library accepts distinct projects and active id',()=>{const a=createProject(),b=createProject();const l=makeLibrary([a,b],b.id);assert.equal(l.activeId,b.id);assert.doesNotThrow(()=>validateLibrary(JSON.parse(JSON.stringify(l))))})
test('library rejects missing active id and duplicate project ids',()=>{const a=createProject();assert.throws(()=>makeLibrary([a],'missing'));assert.throws(()=>makeLibrary([a,a],a.id))})
test('restore merges without replacing conflicting projects',()=>{const a=createProject(),b=createProject();assert.deepEqual(mergeProjects([a],[a,b]),[a,b]);assert.throws(()=>mergeProjects([a],[{...a,name:'changed'}]));assert.equal(a.name,'Mon projet')})
