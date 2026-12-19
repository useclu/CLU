import { copy, parseServiceLibrary, validateServiceProject, uid, type ServiceLibrary, type ServiceProject } from './model.ts'
import { normalizeServiceDisplay, type ServiceDisplayOptions } from './presentation.ts'
export type SavedServiceProject = { project: ServiceProject; display: ServiceDisplayOptions }
export type ServiceWorkspaceState = ServiceLibrary & { saved: SavedServiceProject[] }
export function parseServiceWorkspace(raw:unknown, legacyDisplay:Record<string,unknown>={}):ServiceWorkspaceState {
 const state=parseServiceLibrary(raw) as ServiceWorkspaceState
 // Old versions did not distinguish saved projects from working projects. Retain all existing data once.
 if(state.saved===undefined)state.saved=state.projects.map(project=>({project:copy(project),display:normalizeServiceDisplay(legacyDisplay[project.id])}))
 if(!Array.isArray(state.saved))throw Error('Projets enregistrés invalides')
 const ids=new Set<string>()
 state.saved=state.saved.map(record=>{const project=validateServiceProject(record.project);if(ids.has(project.id))throw Error('Projet enregistré en double');ids.add(project.id);return {project:copy(project),display:normalizeServiceDisplay(record.display)}})
 // Only currently open projects need working snapshots.
 state.projects=state.projects.filter(p=>state.openIds.includes(p.id))
 return state
}
export function saveServiceSnapshot(state:ServiceWorkspaceState,project:ServiceProject,display:ServiceDisplayOptions, name?:string){
 const next=copy(project);if(name!==undefined){next.id=uid();next.name=name.trim();if(!next.name)throw Error('Nom requis')}
 state.saved=[...state.saved.filter(r=>r.project.id!==next.id),{project:next,display:normalizeServiceDisplay(display)}];return next.id
}

/** Replace one open tab only after explicit confirmation. Saved copies of
 * other projects, and the second tab, remain untouched. */
export function replaceServiceTab(state:ServiceWorkspaceState,id:string,next:ServiceProject,keep:boolean,display:ServiceDisplayOptions){
 if(state.openIds.length!==2||!state.openIds.includes(id)||state.projects.some(p=>p.id===next.id)||state.saved.some(r=>r.project.id===next.id))throw Error('Remplacement invalide')
 const previous=state.projects.find(p=>p.id===id)
 if(!previous)throw Error('Projet introuvable')
 if(keep)saveServiceSnapshot(state,previous,display,state.saved.some(r=>r.project.id===id)?undefined:previous.name)
 state.projects=state.projects.map(p=>p.id===id?copy(next):p)
 state.openIds=state.openIds.map(open=>open===id?next.id:open)
 state.activeId=next.id
 return state
}
