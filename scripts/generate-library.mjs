import {parseSafeJson} from '../core/import-security.ts'
import {mkdir,readdir,readFile,writeFile,rename,rm,lstat} from 'node:fs/promises'
import {join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {validateShare,SHARE_LIMIT} from '../src/workspace/library-share.ts'
import {parseCatalogue} from '../src/workspace/library-catalogue.ts'
// Read and validate ALL submissions before updating public assets. No executable content.
export async function generateLibrary(source,output){
 await mkdir(source,{recursive:true});await mkdir(output,{recursive:true})
 const records=[], ids=new Set()
 for(const name of (await readdir(source)).sort()){
  if(!name.toLowerCase().endsWith('.clushare'))continue
  const path=join(source,name),stat=await lstat(path)
  try{
   if(!stat.isFile()||stat.size>SHARE_LIMIT)throw Error('Fichier invalide ou trop volumineux.')
   const p=validateShare(parseSafeJson(await readFile(path,'utf8'),SHARE_LIMIT))
   if(ids.has(p.id))throw Error('Identifiant de partage déjà présent.')
   ids.add(p.id);records.push(p)
  }catch(e){throw Error(`${name} : ${e.message}`)}
 }
 const catalogue=parseCatalogue({version:1,projects:records.map(({id,title,author,description,date,type,social})=>({id,title,author,description,date,type,social,image:`projets/${id}.png`,file:`projets/${id}.clu`}))})
 // Write new assets first, then atomically replace catalogue; clean obsolete generated files afterwards.
 const assets=join(output,'projets');await mkdir(assets,{recursive:true})
 for(const p of records){await writeFile(join(assets,p.id+'.png'),Buffer.from(p.cover.slice(22),'base64'));await writeFile(join(assets,p.id+'.clu'),JSON.stringify(p.project,null,2))}
 const temp=join(output,'catalogue.json.tmp');await writeFile(temp,JSON.stringify({version:1,projects:catalogue},null,2)+'\n');await rename(temp,join(output,'catalogue.json'))
 const allowed=new Set(catalogue.flatMap(p=>[p.id+'.png',p.id+'.clu']))
 for(const name of await readdir(assets))if(/^[a-zA-Z0-9_-]+\.(png|clu)$/.test(name)&&!allowed.has(name))await rm(join(assets,name))
 return catalogue
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const root=fileURLToPath(new URL('../',import.meta.url));try{const list=await generateLibrary(join(root,'bibliotheque/partages'),join(root,'public/bibliotheque'));console.log(`Bibliothèque : ${list.length} création(s) générée(s).`)}catch(e){console.error('Bibliothèque : '+e.message);process.exitCode=1}
}
