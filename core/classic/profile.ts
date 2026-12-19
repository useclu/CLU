import {parseSafeJson,PROFILE_IMPORT_LIMIT} from '../import-security.ts'
import {parseClassicState,migrateClassicLibrary,CLASSIC_KEY,type ClassicState} from './state.ts'
import {parseModeWorkspaces,splitLegacyWorkspaces,type ModeWorkspaces} from './mode-workspaces.ts'
import {parseServiceWorkspace} from '../desserte/saved-projects.ts'
import {libraryProjects,copyProject} from './project-files.ts'

export const PROFILE_TYPE='CLU_PROFILE'
export const PROFILE_VERSION=2
export const SERVICE_KEY='clu.desserte.library.v1'
const SERVICE_DISPLAY='clu.desserte.display.v1'
const fixed=['project','customLineIndices','snow','color-scheme']
export function isProfileStorageKey(key:string){return fixed.includes(key)||key.startsWith('clu-')||key.startsWith('clu.')}
export type ProfileStorage=Pick<Storage,'length'|'key'|'getItem'|'setItem'|'removeItem'>
export interface CluProfile {type:typeof PROFILE_TYPE;profileVersion:1|2;exportedAt:string;storage:Record<string,string>;modeWorkspaces?:ModeWorkspaces;classicState?:ClassicState}
export function captureProfileStorage(source:ProfileStorage){
 const result:Record<string,string>={}
 for(let i=0;i<source.length;i++){const key=source.key(i);if(key&&isProfileStorageKey(key)){const value=source.getItem(key);if(value!==null)result[key]=value}}
 return result
}
function record(value:unknown):value is Record<string,unknown>{return !!value&&typeof value==='object'&&!Array.isArray(value)}
export function parseProfile(content:string):CluProfile {
 const candidate=parseSafeJson(content,PROFILE_IMPORT_LIMIT)
 if(!record(candidate)||candidate.type!==PROFILE_TYPE||![1,2].includes(Number(candidate.profileVersion))||typeof candidate.profileVersion!=='number'||!record(candidate.storage))throw Error('Profil invalide')
 const storage:Record<string,string>={}
 for(const [key,value] of Object.entries(candidate.storage)){
  if(!isProfileStorageKey(key))continue
  if(typeof value!=='string')throw Error('Stockage invalide')
  if(/^\s*[\[{]/.test(value))parseSafeJson(value,PROFILE_IMPORT_LIMIT)
  storage[key]=value
 }
 if(storage[SERVICE_KEY]!==undefined){
  const display=storage[SERVICE_DISPLAY]===undefined?{}:parseSafeJson(storage[SERVICE_DISPLAY],PROFILE_IMPORT_LIMIT)
  if(!record(display))throw Error('Affichage Desserte invalide')
  parseServiceWorkspace(parseSafeJson(storage[SERVICE_KEY],PROFILE_IMPORT_LIMIT),display)
 }
 const classicState=candidate.classicState===undefined?undefined:parseClassicState(candidate.classicState)
 // Validate even old localStorage-based backups before changing anything.
 if(storage[CLASSIC_KEY]!==undefined)migrateClassicLibrary(storage[CLASSIC_KEY])
 const modeWorkspaces=candidate.modeWorkspaces===undefined?undefined:parseModeWorkspaces(candidate.modeWorkspaces)
 if(candidate.profileVersion===2&&!modeWorkspaces)throw Error('Sauvegarde incomplète : espaces de travail manquants')
 return {type:PROFILE_TYPE,profileVersion:candidate.profileVersion as 1|2,exportedAt:typeof candidate.exportedAt==='string'?candidate.exportedAt:'',storage,modeWorkspaces,classicState}
}
/** Older profiles may omit both modern banks. Never erase them on that basis.
 * If an older profile includes a legacy bank, recover its projects as independent
 * saved copies alongside existing banks; without existing banks, restore it directly. */
export function planProfileRestore(profile:CluProfile,current:ModeWorkspaces|undefined,previous:Record<string,string>){
 const storage={...profile.storage}
 if(profile.profileVersion===2)return {storage,modeWorkspaces:profile.modeWorkspaces!}
 const legacy=profile.classicState??(profile.storage[CLASSIC_KEY]!==undefined?migrateClassicLibrary(profile.storage[CLASSIC_KEY]):undefined)
 let modeWorkspaces=current
 if(legacy){
  const split=splitLegacyWorkspaces(legacy)
  if(!current)modeWorkspaces=split
  else {
   modeWorkspaces=JSON.parse(JSON.stringify(current)) as ModeWorkspaces
   for(const mode of ['schematic','geographic'] as const){
    const incoming=libraryProjects(split[mode].entries,split[mode].drafts)
    modeWorkspaces[mode].entries.push(...incoming.map(p=>copyProject(p,p.name||'Projet récupéré')))
   }
  }
 }
 if(!modeWorkspaces)modeWorkspaces=splitLegacyWorkspaces(migrateClassicLibrary(null))
 // A missing service library in a V1 backup is ambiguous. Keep it intact.
 if(!Object.hasOwn(storage,SERVICE_KEY)){
  for(const key of [SERVICE_KEY,SERVICE_DISPLAY])if(previous[key]!==undefined)storage[key]=previous[key]
 }
 // Preserve a previous legacy recovery snapshot when V1 contains no legacy bank.
 if(!legacy&&previous[CLASSIC_KEY]!==undefined)storage[CLASSIC_KEY]=previous[CLASSIC_KEY]
 return {storage,modeWorkspaces:parseModeWorkspaces(modeWorkspaces)}
}
function replaceStorage(target:ProfileStorage,from:Record<string,string>,to:Record<string,string>){
 const keys=new Set([...Object.keys(from),...Object.keys(to)])
 for(const key of keys)if(from[key]!==to[key])target.removeItem(key)
 for(const key of Object.keys(to))if(from[key]!==to[key])target.setItem(key,to[key])
}
/** LocalStorage has no multi-key transaction. Restore its prior contents if
 * a quota error occurs, or if the atomic IndexedDB transaction aborts.
 * Commit IndexedDB last, so its prior value is still intact on failure. */
export async function restoreProfileStorage(target:ProfileStorage,storage:Record<string,string>,writeBanks:()=>Promise<void>){
 const before=captureProfileStorage(target)
 try{replaceStorage(target,before,storage);await writeBanks()}
 catch(error){
  try{replaceStorage(target,captureProfileStorage(target),before)}
  catch{throw Error('Échec de restauration du stockage précédent', {cause:error})}
  throw error
 }
}
