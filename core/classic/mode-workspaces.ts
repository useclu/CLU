import { parseClassicState, type ClassicState } from './state.ts'
import type { ClassicEntry } from './library.ts'
export type WorkspaceMode = 'schematic'|'geographic'
export type ModeWorkspaces = { active: WorkspaceMode; schematic: ClassicState; geographic: ClassicState }
const clone = <T>(v:T):T => JSON.parse(JSON.stringify(v))
const empty = ():ClassicState=>({schema:2,activeId:crypto.randomUUID(),entries:[],drafts:[],openIds:[]})
/** Split legacy mixed projects without discarding their schematic data or indices. */
export function splitLegacyWorkspaces(input:ClassicState):ModeWorkspaces {
 const s=clone(input),g=empty(), ids=new Map<string,string>()
 const all=[...s.entries,...s.drafts]
 const used=new Set(all.map(e=>e.id))
 for(const e of all)if(e.project.line.cluGeography && !ids.has(e.id)){
   let id=crypto.randomUUID();while(used.has(id))id=crypto.randomUUID();used.add(id);ids.set(e.id,id)
 }
 const geoCopy=(e:ClassicEntry):ClassicEntry=>({...clone(e),id:ids.get(e.id)!})
 g.entries=s.entries.filter(e=>ids.has(e.id)).map(geoCopy)
 g.drafts=s.drafts.filter(e=>ids.has(e.id)).map(geoCopy)
 // A geographic project can have a saved version predating its geographic content.
 g.openIds=s.openIds.filter(id=>ids.has(id)).map(id=>ids.get(id)!)
 g.activeId=ids.get(s.activeId)??g.openIds[0]??g.activeId
 if(s.workspace){const w=s.workspace;g.workspace={...clone(w),mode:'geographic',splitIds:w.splitIds.filter(id=>ids.has(id)).map(id=>ids.get(id)!),views:Object.fromEntries(Object.entries(w.views).filter(([id])=>ids.has(id)).map(([id,v])=>[ids.get(id)!,{...clone(v),preview:null}]))};g.workspace.split=w.split&&g.workspace.splitIds.length===2;delete w.mode}
 // The geographic copy retains the original data; schematic keeps its original identity.
 for(const e of all)delete e.project.line.cluGeography
 return {active:input.workspace?.mode==='geographic'?'geographic':'schematic',schematic:parseClassicState(s),geographic:parseClassicState(g)}
}
export function parseModeWorkspaces(raw:unknown):ModeWorkspaces {
 if(!raw||typeof raw!=='object')throw Error('Invalid workspaces')
 const r=raw as ModeWorkspaces
 if(r.active!=='schematic'&&r.active!=='geographic')throw Error('Invalid active mode')
 const schematic=parseClassicState(r.schematic),geographic=parseClassicState(r.geographic)
 const ids=new Set([...schematic.entries,...schematic.drafts].map(e=>e.id))
 if([...geographic.entries,...geographic.drafts].some(e=>ids.has(e.id)))throw Error('Shared project identity')
 return {active:r.active,schematic,geographic}
}
