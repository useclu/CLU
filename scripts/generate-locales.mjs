import fs from 'node:fs'
const locales=['fr','en','de','es','it','pt','nl','pl','ja','zh','ko','ar']
const read=code=>JSON.parse(fs.readFileSync(new URL('../locales/'+code+'.json',import.meta.url),'utf8'))
const en=read('en'),fr=read('fr')
const rows=fs.readFileSync(new URL('../locales/phrases.tsv',import.meta.url),'utf8').trim().split(/\r?\n/).map(line=>line.split('\t'))
function flatten(obj,p='',out={}){for(const [k,v] of Object.entries(obj)){if(typeof v==='string')out[p+k]=v;else if(v&&typeof v==='object')flatten(v,p+k+'.',out)}return out}
const ef=flatten(en),ff=flatten(fr)
for(const code of locales.slice(2)){
 const old=['de','es','it','ja'].includes(code)?flatten(read(code)):{}
 const dic={}
 const placeholders=s=>[...s.matchAll(/\{[^}]+\}/g)].map(m=>m[0]).sort().join("|")
 for(const [key,value] of Object.entries(old)){if(ef[key]&&value&&placeholders(ef[key])===placeholders(value)){dic[ef[key]]=value;if(ff[key])dic[ff[key]]=value}}
 for(const row of rows){
   if(row.length!==12)throw new Error('Bad translation row: '+row[0]+' ('+row.length+')')
   const value=row[locales.indexOf(code)]
   if(value){dic[row[0]]=value;dic[row[1]]=value}
 }
 function localize(obj,p=''){return Object.fromEntries(Object.entries(obj).map(([key,value])=>[key,typeof value==='string'? dic[value]??value:localize(value,p+key+'.')]))}
 fs.writeFileSync(new URL('../locales/'+code+'.generated.json',import.meta.url),JSON.stringify({messages:localize(en),phrases:dic},null,0)+'\n')
}
