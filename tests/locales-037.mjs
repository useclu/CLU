import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {languages} from '../core/locale.ts'
const read=code=>JSON.parse(readFileSync(new URL('../locales/'+code+'.json',import.meta.url),'utf8'))
const flatten=(d,p='',out={})=>{for(const[k,v]of Object.entries(d))if(typeof v==='string')out[p+k]=v;else if(v&&typeof v==='object')flatten(v,p+k+'.',out);return out}
const marks=s=>[...s.matchAll(/\{[^}]+\}/g)].map(m=>m[0]).sort()
test('037 generated phrases: each supported language has an explicit pack, preserves required parameters and navigation',()=>{
 const base=flatten(read('en'))
 for(const{code}of languages.filter(l=>l.code!=='en'&&l.code!=='fr')){
  const pack=read(code+'.generated'),actual=flatten(pack.messages)
  assert.deepEqual(Object.keys(actual),Object.keys(base))
  for(const[k,v]of Object.entries(base))assert.deepEqual(marks(actual[k]),marks(v),code+':'+k)
  for(const phrase of ['File','Tools','Library','Schematic','Geographic','Service','Customize','Language','Theme','Save','Close','Cancel'])assert.ok(pack.phrases[phrase],code+':'+phrase)
 }
})
