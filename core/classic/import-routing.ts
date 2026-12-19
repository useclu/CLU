import {readClassicLibrary,type ClassicEntry} from './library.ts'
import {normalizeProjectForLoad} from './compatibility.ts'
import {emptyGeography} from '../geographic/model.ts'
import type {WorkspaceMode} from './mode-workspaces.ts'
export function projectWorkspaceMode(project:{line:Line}):WorkspaceMode{return project.line.cluGeography?'geographic':'schematic'}
export function projectForWorkspace<T extends {line:Line}>(project:T,mode?:WorkspaceMode):T{
 return mode==='geographic'&&!project.line.cluGeography?{...project,line:{...project.line,cluGeography:emptyGeography()}}:project
}
/** Old archives contain mixed entries; newer archives carry the source mode
 * so even an empty geographic project retains its identity. */
export function routeClassicArchive(raw:unknown):Record<WorkspaceMode,ClassicEntry[]>|null{
 if(!raw||typeof raw!=='object'||(raw as {type?:string}).type!=='CLU_CLASSIC_LIBRARY')return null
 const file=raw as {entries?:unknown;mode?:unknown}
 if(file.mode!==undefined&&file.mode!=='schematic'&&file.mode!=='geographic')throw Error('Mode de sauvegarde inconnu')
 const entries=readClassicLibrary(JSON.stringify({activeId:'archive',entries:file.entries})).entries
 const result:Record<WorkspaceMode,ClassicEntry[]>={schematic:[],geographic:[]}
 for(const entry of entries){
  const {project}=normalizeProjectForLoad(entry.project)
  const mode=project.line.cluGeography?'geographic':file.mode==='geographic'?'geographic':'schematic'
  result[mode].push({...entry,id:crypto.randomUUID(),project:projectForWorkspace(project,mode)})
 }
 return result
}
