import test from 'node:test'
import assert from 'node:assert/strict'
import {languages} from '../core/locale.ts'
import {welcomeCookieName,welcomeCookie,welcomeSeen,WELCOME_OPEN_EVENT} from '../src/app/welcome.ts'
import {releaseNotes} from '../src/app/release-notes.ts'
import {privacyText} from '../src/app/privacy-text.ts'
test('038 release notes are complete in all twelve supported locales',()=>{
 assert.deepEqual(Object.keys(releaseNotes).sort(),languages.map(l=>l.code).sort())
 for(const {code} of languages){
   const sections=releaseNotes[code]
   assert.equal(sections.length,8,code)
   assert.equal(new Set(sections.map(s=>s[0])).size,8,code)
   for(const [title,...items] of sections){
     assert.ok(title.length>=4,code)
     assert.ok(items.join(' ').length>= (['ja','zh','ko'].includes(code)?40:100),code+': '+title)
     assert.ok(items.every(p=>!!p.trim()),code)
   }
   assert.equal(privacyText[code].length,6,code)
 }
 assert.ok(releaseNotes.fr.flat().join(' ').includes('Desserte'))
 assert.ok(releaseNotes.fr.flat().join(' ').includes('GeoJSON'))
})
test('037 users see the 038 changelog once; reopening uses a dedicated event',()=>{
 assert.equal(welcomeSeen('clu_welcome_037_v1=1'),false)
 assert.equal(welcomeSeen('clu_welcome_parody_v3=1; clu_welcome_037_v1=1'),false)
 assert.equal(welcomeSeen('clu_welcome_037_v1=1; '+welcomeCookieName+'=1'),true)
 assert.match(welcomeCookie(true),/^clu_welcome_038_v1=1;.*; Secure$/)
 assert.equal(WELCOME_OPEN_EVENT,'clu-open-release-notes')
})
