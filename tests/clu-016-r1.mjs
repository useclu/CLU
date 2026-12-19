import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,existsSync} from 'node:fs'
import {normalizeNav,defaultNav} from '../src/workspace/classic-layout.ts'
import {defaultToolbar,visibleToolbar} from '../src/workspace/preferences.ts'
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8')
test('016 no social destination or account page, old navigation preferences drop profile',()=>{
 assert.doesNotMatch(read('src/main.ts'),/AccountPage|\/compte/)
 assert.equal(existsSync(new URL('../src/workspace/AccountPage.vue',import.meta.url)),false)
 assert.doesNotMatch(read('src/workspace/CommunityPage.vue'),/CLU Social|\/compte/)
 assert.deepEqual(normalizeNav(['file','tools','edit','undo','redo','profile','community','customize','settings']),[...defaultNav])
})
test('016 three modes share the header, tabs are separate, preview remains schematic only',()=>{
 const s=read('src/workspace/ClassicWorkspace.vue'),header=s.split('<header class="classic-header classic-glass"')[1].split('</header>')[0]
 for(const id of ['schematic','geographic','service','preview'])assert.ok(visibleToolbar(defaultToolbar,'schematic').includes(id))
 assert.match(header,/clu-mode-selector.*run.kind==='mode'/)
 assert.match(header,/:data-nav-id="id"/)
 assert.match(s,/visibleToolbar\(layout.value.nav,interfaceMode.value\)/)
 assert.doesNotMatch(s,/clu-dynamic-island|CLU Social/);assert.match(s,/clu-project-capsule classic-glass/)
 assert.match(s,/class="classic-view-stack clu-project-strip"/)
 assert.match(read('src/workspace/ProjectPane.vue'),/:zoom-target="zoomTarget"/)
})
