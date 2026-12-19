import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,mkdir,readFile,writeFile,rm} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {createServer} from 'node:http'
import {createLibraryMiddleware,createLibraryRefresh} from '../scripts/library-live.mjs'
const sample=JSON.parse(await readFile(new URL('../bibliotheque/partages/reseau-demo.clushare',import.meta.url),'utf8'))
async function fixture(fn){const root=await mkdtemp(join(tmpdir(),'clu-live-'));try{const source=join(root,'partages'),output=join(root,'public');await mkdir(source);await fn(source,output)}finally{await rm(root,{recursive:true,force:true})}}
async function serve(source,output,fn){const middleware=createLibraryMiddleware(source,output);const server=createServer((req,res)=>{void middleware(req,res,()=>{res.statusCode=404;res.end()})});await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));try{await fn(`http://127.0.0.1:${server.address().port}/bibliotheque/`)}finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve))}}
test('017 R5 live HTTP catalogue reflects add/edit/delete with no server restart',async()=>fixture(async(source,output)=>serve(source,output,async(url)=>{
 const read=async()=>{const r=await fetch(url+'catalogue.json');assert.equal(r.status,200);return {revision:r.headers.get('X-CLU-Library-Revision'),items:(await r.json()).projects}}
 const empty=await read();assert.equal(empty.items.length,0)
 const path=join(source,'projet.clushare');await writeFile(path,JSON.stringify(sample));const added=await read();assert.equal(added.items.length,1);assert.notEqual(added.revision,empty.revision);assert.equal((await read()).revision,added.revision)
 const item=added.items[0];assert.deepEqual(await (await fetch(url+item.file)).json(),sample.project);assert.equal(Buffer.from(await (await fetch(url+item.image)).arrayBuffer()).toString('base64'),sample.cover.slice(22));assert.equal((await fetch(url+item.image)).headers.get('Cache-Control'),'no-store')
 await writeFile(path,JSON.stringify({...sample,title:'Projet modifié'}));const changed=await read();assert.equal(changed.items[0].title,'Projet modifié');assert.notEqual(changed.revision,added.revision)
 await rm(path);const deleted=await read();assert.equal(deleted.items.length,0);assert.equal((await fetch(url+item.file)).status,404)
})))
test('017 R5 broken incoming file preserves catalogue, reports its name and recovers automatically',async()=>fixture(async(source,output)=>serve(source,output,async(url)=>{
 await writeFile(join(source,'valid.clushare'),JSON.stringify(sample));const first=await fetch(url+'catalogue.json');const valid=await first.json();const rev=first.headers.get('X-CLU-Library-Revision')
 const path=join(source,'copie.clushare');await writeFile(path,'{');const bad=await fetch(url+'catalogue.json');assert.deepEqual(await bad.json(),valid);assert.match(decodeURIComponent(bad.headers.get('X-CLU-Library-Error')),/copie.clushare/);assert.equal(bad.headers.get('X-CLU-Library-Revision'),rev)
 await writeFile(path,JSON.stringify({...sample,id:'clu-new-test'}));const fixed=await fetch(url+'catalogue.json');assert.equal((await fixed.json()).projects.length,2);assert.equal(fixed.headers.get('X-CLU-Library-Error'),null)
 assert.equal((await fetch(url+'catalogue.json',{method:'POST'})).status,405);assert.equal((await fetch(url+'private.txt')).status,404)
})))
test('017 R5 concurrent refreshes are coalesced; no regeneration on unchanged files',async()=>fixture(async(source,output)=>{
 const refresh=createLibraryRefresh(source,output);const a=refresh(),b=refresh();assert.equal(a,b);const before=await a;assert.equal((await refresh()).revision,before.revision)
 await writeFile(join(source,'new.clushare'),JSON.stringify(sample));const after=await refresh();assert.notEqual(after.revision,before.revision);assert.equal(after.error,'')
}))
test('017 R5 live refresh is dev-only with clean component unmount and no HMR for generated catalogue',async()=>{
 const plugin=await readFile(new URL('../scripts/library-live-plugin.ts',import.meta.url),'utf8');assert.match(plugin,/apply: 'serve'/);assert.match(plugin,/ignored: \['\*\*\/bibliotheque\/\*\*'\]/)
 const view=await readFile(new URL('../src/workspace/CommunityPage.vue',import.meta.url),'utf8');assert.match(view,/if\(import.meta.env.DEV\)refreshTimer=setInterval/);assert.match(view,/onUnmounted\(.*clearInterval/);assert.match(view,/loadCatalogue\(true\)/)
})

test('036 catalogue polling skips an unchanged payload, still reports errors and refreshes changes',async()=>fixture(async(source,output)=>serve(source,output,async url=>{
 const path=join(source,'project.clushare');await writeFile(path,JSON.stringify(sample))
 const first=await fetch(url+'catalogue.json');const revision=first.headers.get('X-CLU-Library-Revision');await first.json()
 const conditional=()=>fetch(url+'catalogue.json',{headers:{'X-CLU-Library-Known-Revision':revision}})
 const unchanged=await conditional();assert.equal(unchanged.status,304);assert.equal(await unchanged.text(),'')
 await writeFile(path,'{');const invalid=await conditional();assert.equal(invalid.status,304);assert.ok(invalid.headers.get('X-CLU-Library-Error'))
 await writeFile(path,JSON.stringify({...sample,title:'Nouveau titre'}));const changed=await conditional();assert.equal(changed.status,200);assert.equal((await changed.json()).projects[0].title,'Nouveau titre')
})))
