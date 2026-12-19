import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile,writeFile,mkdir,mkdtemp,rm} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {socialPresentation} from '../src/workspace/library-catalogue.ts'
import {validateShare} from '../src/workspace/library-share.ts'
import {generateLibrary} from '../scripts/generate-library.mjs'
test('017 R6 social profiles use readable handles and matching icons',()=>{
 for(const [url,label,icon] of [['https://x.com/Bot_CLU','@Bot_CLU','twitter'],['https://twitter.com/Bot_CLU','@Bot_CLU','twitter'],['https://www.instagram.com/clu','@clu','instagram'],['https://www.tiktok.com/@clu','@clu','tiktok'],['https://www.youtube.com/@clu','@clu','youtube'],['https://discord.gg/3n66er9vGD','Discord','discord'],['https://www.facebook.com/clu','Facebook','facebook'],['https://www.linkedin.com/in/clu','LinkedIn','linkedin'],['https://example.org/profile','example.org','link']])assert.deepEqual(socialPresentation(url),{label,icon})
})
test('017 R6 empty or unsafe social links are absent, lookalike hosts do not get branded icons',()=>{
 for(const url of [undefined,null,'','http://x.com/clu','javascript:alert(1)','https://a:b@x.com/clu'])assert.equal(socialPresentation(url),undefined)
 assert.deepEqual(socialPresentation('https://x.com.example.org/clu'),{label:'x.com.example.org',icon:'link'})
 assert.deepEqual(socialPresentation('https://x.com/intent/tweet'),{label:'X / Twitter',icon:'twitter'})
})
test('017 R6 shared author URL survives catalogue generation and existing packages without social still work',async()=>{
 const sample=JSON.parse(await readFile(new URL('../bibliotheque/partages/reseau-demo.clushare',import.meta.url),'utf8'))
 const root=await mkdtemp(join(tmpdir(),'clu-social-'))
 try{const input=join(root,'partages'),output=join(root,'public');await mkdir(input);const p=validateShare({...sample,social:'https://x.com/Bot_CLU'});await writeFile(join(input,'social.clushare'),JSON.stringify(p));const [entry]=await generateLibrary(input,output);assert.equal(entry.social,'https://x.com/Bot_CLU');assert.equal(socialPresentation(entry.social).label,'@Bot_CLU');await writeFile(join(input,'social.clushare'),JSON.stringify(sample));const [without]=await generateLibrary(input,output);assert.equal(socialPresentation(without.social),undefined)}finally{await rm(root,{recursive:true,force:true})}
})
test('017 R6 card uses an independent conditional author link with safe target and visible text',async()=>{
 const source=await readFile(new URL('../src/workspace/CommunityPage.vue',import.meta.url),'utf8')
 assert.match(source,/<div class="lib-author">[^<]+<\/div><a v-if="p.social && socialLinks.get\(p.id\)" class="lib-author-social"/)
 assert.match(source,/:href="p.social" target="_blank" rel="noopener noreferrer"/)
 assert.match(source,/<span>\{\{socialLinks.get\(p.id\)\?\.label\}\}<\/span>/)
})
