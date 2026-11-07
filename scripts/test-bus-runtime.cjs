// Deterministic local TypeScript evaluation, no native bundler.
const ts = require('typescript')
const fs = require('fs')
const path = require('path')
const assert = require('node:assert/strict')
const root = process.cwd()
const cache = new Map()
function evaluate(filepath) {
  filepath=path.resolve(filepath)
  if (fs.existsSync(filepath) && fs.statSync(filepath).isDirectory()) filepath = path.join(filepath,'index.ts')
  if (!path.extname(filepath)) filepath += '.ts'
  if (filepath.endsWith('.json')) return JSON.parse(fs.readFileSync(filepath,'utf8'))
  if (cache.has(filepath)) return cache.get(filepath).exports
  const mod={exports:{}}; cache.set(filepath,mod)
  const code=ts.transpileModule(fs.readFileSync(filepath,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText
  function resolve(name){
    const filename = name.startsWith('~/') ? path.join(root,name.slice(2)) : path.resolve(path.dirname(filepath),name)
    return evaluate(filename)
  }
  new Function('require','module','exports',code)(resolve,mod,mod.exports)
  return mod.exports
}
const {getPreset}=evaluate(path.join(root,'data/presets/index.ts'))
const manifest=JSON.parse(fs.readFileSync('data/presets/bus/sources.json','utf8'))
let loaded=0
for(const l of manifest.lines){
  const preset=getPreset('BUS',{mode:'BUS',$builtinLineIndex:{index:l.key}})
  if(l.stops_count>=2){
    assert.ok(preset,'Missing bus '+l.key)
    assert.equal(preset.line.topology[0].$lineSection.elements[0].$branch.elements.length,l.stops_count)
    loaded++
  }else assert.equal(preset,null,'Unexpected bus preset for '+l.key)
}
assert.equal(getPreset('METRO',{mode:'METRO',$builtinLineIndex:{index:'1'}}).line.mode,'METRO')
assert.equal(getPreset('RER',{mode:'RER',$builtinLineIndex:{index:'C'}}).line.mode,'RER')
console.log(`OK getPreset runtime: ${loaded} bus lines; 3 unavailable; Metro 1 and RER C unchanged`)
