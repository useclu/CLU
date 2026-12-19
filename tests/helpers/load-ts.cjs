const ts = require('typescript')
const fs = require('node:fs')
const path = require('node:path')
const root = path.resolve(__dirname, '../..')
const cache = new Map()
function evaluate(filepath) {
  filepath = path.resolve(root, filepath)
  if (fs.existsSync(filepath) && fs.statSync(filepath).isDirectory()) filepath = path.join(filepath,'index.ts')
  if (!path.extname(filepath)) filepath += '.ts'
  if (filepath.endsWith('.json')) return JSON.parse(fs.readFileSync(filepath,'utf8'))
  if (cache.has(filepath)) return cache.get(filepath).exports
  const mod = {exports:{}}; cache.set(filepath,mod)
  let source = fs.readFileSync(filepath,'utf8')
  if (filepath === path.join(root,'data/presets/index.ts')) {
    const base = path.join(root,'data/presets')
    const names = ['bus','metro','rer','train','tram','val','cable','funicular'].flatMap(dir => fs.readdirSync(path.join(base,dir)).filter(f=>f.endsWith('.json')).map(f=>`./${dir}/${f}`))
    source = source.replace(/import\.meta\.glob\([^\n]*?\}\)/, `Object.fromEntries(${JSON.stringify(names)}.map(name => [name, () => Promise.resolve(require(name))]))`)
  }
  const code = ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText
  function resolve(name) {
    const filename = name.startsWith('~/') ? path.join(root,name.slice(2)) : path.resolve(path.dirname(filepath),name)
    return evaluate(filename)
  }
  new Function('require','module','exports',code)(resolve,mod,mod.exports)
  return mod.exports
}
module.exports = evaluate
