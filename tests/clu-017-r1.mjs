import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,existsSync} from 'node:fs'
import {parseCatalogue, filterLibrary, parseBookmarks, toggleBookmark, safeSocial, safeLibraryPath} from '../src/workspace/library-catalogue.ts'
const root=new URL('../public/bibliotheque/',import.meta.url)
const raw=JSON.parse(readFileSync(new URL('catalogue.json',root),'utf8'))
const projects=parseCatalogue(raw), demo=projects[0]
test('017 published static catalogue contains real local project and cover',()=>{
 assert.ok(projects.length);for(const p of projects){assert.ok(existsSync(new URL(p.image,root)));const file=JSON.parse(readFileSync(new URL(p.file,root),'utf8'));assert.equal(file.format,'clu-classic');assert.ok(file.line.cluGeography.lines.length)}
})
test('017 search is accent insensitive, supports author and multiple words',()=>{
 assert.equal(filterLibrary(projects,'all','RESEAU parisien',[]).length,1);assert.equal(filterLibrary(projects,'all','CLU',[]).length,1);assert.equal(filterLibrary(projects,'schematic','',[]).length,0);assert.equal(filterLibrary(projects,'geographic','',[]).length,1);assert.equal(filterLibrary(projects,'service','',[]).length,0)
})
test('017 bookmarks are personal stable ids, toggle, deduplicate and tolerate invalid storage',()=>{
 const saved=toggleBookmark([],demo.id);assert.deepEqual(filterLibrary(projects,'saved','',saved),projects);assert.deepEqual(toggleBookmark(saved,demo.id),[]);assert.deepEqual(parseBookmarks(JSON.stringify([demo.id,demo.id,2,'../bad'])),saved);assert.deepEqual(parseBookmarks('{'),[])
})
test('017 rejects invalid catalogue records and duplicate IDs',()=>{
 assert.throws(()=>parseCatalogue({version:2,projects:[]}));assert.throws(()=>parseCatalogue({version:1,projects:[raw.projects[0],raw.projects[0]]}));assert.throws(()=>parseCatalogue({version:1,projects:[{...raw.projects[0],date:'2026-02-31'}]}));assert.throws(()=>parseCatalogue({version:1,projects:[{...raw.projects[0],type:'unknown'}]}))
})
test('017 rejects unsafe asset paths and non-HTTPS social URLs',()=>{
 for(const path of ['../secret.clu','projets/../secret.clu','https://example.com/x.clu','projets/x.svg','projets/x.clu?foo','projets/x%2f.clu']) assert.equal(safeLibraryPath(path,'file'),undefined)
 assert.equal(safeLibraryPath('projets/x.clu','file'),'projets/x.clu');assert.equal(safeLibraryPath('projets/x.svg','image'),undefined);assert.equal(safeSocial('javascript:alert(1)'),undefined);assert.equal(safeSocial('https://user:pass@example.com'),undefined);assert.equal(safeSocial('https://example.com/a'),'https://example.com/a')
})
