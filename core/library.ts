import { validateProject, type Project } from './project.ts'
export type Library = {format:'clu-library';schema:1;activeId:string;projects:Project[]}
export function validateLibrary(v:unknown):asserts v is Library {
  if(!v||typeof v!=='object')throw Error('Sauvegarde invalide')
  const l=v as Library
  if(l.format!=='clu-library'||l.schema!==1||!Array.isArray(l.projects)||!l.projects.length)throw Error('Sauvegarde non reconnue')
  const ids=new Set<string>();for(const p of l.projects){validateProject(p);if(ids.has(p.id))throw Error('Projet en double');ids.add(p.id)}
  if(!ids.has(l.activeId))throw Error('Projet actif introuvable')
}
export function makeLibrary(projects:Project[],activeId:string):Library {const l:Library={format:'clu-library',schema:1,projects,activeId};validateLibrary(l);return l}
export function mergeProjects(current:Project[],incoming:Project[]):Project[]{const existing=new Map(current.map(p=>[p.id,p]));for(const p of incoming){validateProject(p);if(!existing.has(p.id))existing.set(p.id,p);else if(JSON.stringify(existing.get(p.id))!==JSON.stringify(p))throw Error('Un projet avec le même identifiant existe déjà. Exportez votre bibliothèque avant de le remplacer.')}return [...existing.values()]}
