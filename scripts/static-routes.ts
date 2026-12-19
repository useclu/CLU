import {cp,mkdir,readFile,writeFile} from 'node:fs/promises'
import {resolve} from 'node:path'
import type {Plugin,ResolvedConfig} from 'vite'
/** Direct requests and reloads on plain static hosts use the same history
 * router. No external redirects, network calls or custom server required. */
export function staticRoutes():Plugin {
 let config:ResolvedConfig
 return {name:'clu-static-routes',apply:'build',configResolved(value){config=value},async writeBundle(options){
  const root=resolve(config.root,options.dir??config.build.outDir)
  const index=await readFile(resolve(root,'index.html'),'utf8')
  for(const route of ['communaute','faq','confidentialite','workspace','editor','editor/export-pdf']){
   const dir=resolve(root,route);await mkdir(dir,{recursive:true});await writeFile(resolve(dir,'index.html'),index)
  }
  await writeFile(resolve(root,'404.html'),index)
  // Preserve distributed font notices alongside the public build assets.
  await cp(resolve(config.root,'licenses'),resolve(root,'licenses'),{recursive:true})
 }}
}
