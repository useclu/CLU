/** Only two live sessions. Older work remains in entries/drafts, never discarded. */
export const OPEN_PROJECT_LIMIT=2
export function canOpenProject(open:readonly string[],id?:string){return (id!==undefined&&open.includes(id))||open.length<OPEN_PROJECT_LIMIT}
export function recoverOpenProjects(open:readonly string[],active:string,pair:readonly string[],split:boolean){
 const unique=[...new Set(open)];const validPair=pair.length===2&&pair[0]!==pair[1]&&pair.every(id=>unique.includes(id))&&pair.includes(active)
 if(split&&validPair)return [...pair]
 const keep=[active,...unique.filter(id=>id!==active)].slice(0,OPEN_PROJECT_LIMIT)
 return unique.filter(id=>keep.includes(id)).concat(keep.filter(id=>!unique.includes(id)))
}
/** Generated names must not be derived from the current number of entries. */
export function isDefaultProjectName(name:string){return /^(?:Projet|Project) [1-9]\d*$/.test(name)}
export function nextProjectName(names:readonly string[],prefix:string):string{
 const used=new Set(names);let max=0
 for(const name of names){if(!isDefaultProjectName(name))continue;const n=Number(name.split(' ').at(-1));if(Number.isSafeInteger(n)&&n<Number.MAX_SAFE_INTEGER-1)max=Math.max(max,n)}
 let n=max+1;while(used.has(`${prefix} ${n}`))n++
 return `${prefix} ${n}`
}

/** Empty or whitespace-only edits leave the current project name intact. */
export function normalizedProjectRename(value:string,current:string):string {
 return value.trim().slice(0,80).trim() || current
}
