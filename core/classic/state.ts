import { assertSafeData } from '../import-security.ts'
import { normalizeGeographicCamera, isGeographicStyle, type GeographicStyle } from '../geographic/model.ts'
import { readClassicLibrary, type ClassicEntry } from './library.ts'
import type { SessionView } from './session-view.ts'
import { isPreviewMode } from '../preview-modes.ts'
export const CLASSIC_KEY='clu.classic.projects.v1'
export type ClassicState={schema:2;activeId:string;entries:ClassicEntry[];drafts:ClassicEntry[];openIds:string[];workspace?:{split:boolean;splitIds:string[];ratio:number;views:Record<string,SessionView>;mode?:'geographic';geographicStyle?:GeographicStyle}}
export function parseClassicState(raw:unknown):ClassicState {
  assertSafeData(raw)
  if(!raw||typeof raw!=='object')throw Error('Bibliothèque invalide')
  const s=raw as ClassicState
  if(s.schema!==2||!Array.isArray(s.openIds)||!s.openIds.every(id=>typeof id==='string')||new Set(s.openIds).size!==s.openIds.length)throw Error('Format CLU inconnu')
  const {entries}=readClassicLibrary(JSON.stringify({activeId:s.activeId,entries:s.entries}))
  const {entries:drafts}=readClassicLibrary(JSON.stringify({activeId:s.activeId,entries:s.drafts}))
  const known=new Set([...entries,...drafts].map(p=>p.id))
  if(s.openIds.some(id=>!known.has(id))||s.openIds.length&&!s.openIds.includes(s.activeId))throw Error('Onglets invalides')
  const result:ClassicState={schema:2,activeId:s.activeId,entries,drafts,openIds:s.openIds}
  if(s.workspace&&typeof s.workspace==='object'){
    const w=s.workspace,views:Record<string,SessionView>={};const num=(x:unknown,d:number,min=0,max=1e7)=>typeof x==='number'&&Number.isFinite(x)?Math.min(max,Math.max(min,x)):d;const strings=(x:unknown)=>Array.isArray(x)?x.filter((v):v is string=>typeof v==='string'):[]
    for(const id of s.openIds){const v=w.views?.[id];if(v&&typeof v==='object')views[id]={zoom:num(v.zoom,1,.05,10),fit:v.fit!==false,x:num(v.x,0),y:num(v.y,0),preview:isPreviewMode(v.preview)?v.preview:null,selected:strings(v.selected),anchor:typeof v.anchor==='string'?v.anchor:null,collapsed:strings(v.collapsed),query:typeof v.query==='string'?v.query:'',treeScroll:num(v.treeScroll,0),...(normalizeGeographicCamera(v.geographicCamera)?{geographicCamera:normalizeGeographicCamera(v.geographicCamera)}:{}),...(v.geographicEditor&&typeof v.geographicEditor.lineId==='string'?{geographicEditor:{lineId:v.geographicEditor.lineId,expandedLines:[...new Set(strings(v.geographicEditor.expandedLines))],statisticsExpanded:v.geographicEditor.statisticsExpanded===true}}:{})}}
    const splitIds=[...new Set(strings(w.splitIds))].filter(id=>s.openIds.includes(id)).slice(0,2);result.workspace={split:w.split===true&&splitIds.length===2&&splitIds.includes(s.activeId),splitIds,ratio:num(w.ratio,50,25,75),views,...(w.mode==='geographic'?{mode:'geographic' as const}:{}),...(isGeographicStyle(w.geographicStyle)?{geographicStyle:w.geographicStyle}:w.geographicStyle==='blank'?{geographicStyle:'liberty' as const}:{})}
  }
  return result
}
export function migrateClassicLibrary(raw:string|null):ClassicState {
 const old=readClassicLibrary(raw)
 return {schema:2,...old,drafts:[],openIds:old.entries.some(p=>p.id===old.activeId)?[old.activeId]:[]}
}
