import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parse, compileScript, compileTemplate } from '@vue/compiler-sfc'
import { welcomeCookie, welcomeCookieName, welcomeSeen, welcomeRoute } from '../src/app/welcome.ts'
import {languages,normalizeLocale} from '../core/locale.ts'
import {welcomeText} from '../src/app/welcome-text.ts'
test('037: welcome is versioned, includes returning users and excludes noninteractive routes',()=>{
 assert.equal(welcomeSeen('clu_welcome_parody_v3=1'),false)
 assert.equal(welcomeSeen(welcomeCookieName+'=1'),true)
 assert.match(welcomeCookie(true),/; Secure$/)
 assert.equal(welcomeRoute('/'),true);assert.equal(welcomeRoute('/editor/export-pdf'),false)
})
test('037: twelve language choices, localized welcome and valid native locale codes',()=>{
 assert.equal(languages.length,12)
 for(const {code} of languages){assert.equal(normalizeLocale(code),code);assert.equal(welcomeText[code].length,7);assert.ok(welcomeText[code].every(Boolean))}
 assert.equal(normalizeLocale('zh-CN'),'zh')
})
test('037: native welcome compiles, no challenge or exit prank',()=>{
 const filename=new URL('../src/app/Welcome.vue',import.meta.url).pathname
 const source=readFileSync(filename,'utf8'),{descriptor,errors}=parse(source,{filename});assert.deepEqual(errors,[])
 const script=compileScript(descriptor,{id:'r037'});assert.deepEqual(compileTemplate({source:descriptor.template.content,filename,id:'r037',compilerOptions:{bindingMetadata:script.bindings}}).errors,[])
 assert.doesNotMatch(source,/robot|captcha|parody/i)
 assert.match(source,/details/);assert.match(source,/locale.value=selected.value/)
})
