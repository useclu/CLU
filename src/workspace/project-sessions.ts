import { computed, reactive, shallowReactive, ref, toRaw, isRef, isReactive, type Ref } from 'vue'
import type { Pinia } from 'pinia'
import { createSessionProject, type useProject } from '../../stores/useProject'
import { createSessionIndices, type useCustomLineIndices } from '../../stores/useCustomLineIndices'
import type { PlacementEditor } from './shared-placement'
import type { PreviewMode } from '../../composables/useCluPreviewMode'
import { createBlankLine, type ClassicEntry } from './classic-library.ts'
import { defaultSessionView, type SessionView } from '../../core/classic/session-view.ts'
export { defaultSessionView, type SessionView } from '../../core/classic/session-view.ts'
export type EditorHandle=PlacementEditor & {viewZoom:number;autoFit:boolean;zoomIn:()=>void;zoomOut:()=>void;enableFit:()=>void;setViewZoom:(v:number)=>void;captureView:()=>{zoom:number;fit:boolean;x:number;y:number};restoreView:(v:SessionView)=>void;beginPlacement:(...args:any[])=>void;drawFree:()=>void;cancelDraw:()=>void;addAnnotation:()=>void}
export type ProjectSession={id:string;name:Ref<string>;project:ReturnType<typeof useProject>;indices:ReturnType<typeof useCustomLineIndices>;preview:Ref<PreviewMode|null>;view:SessionView;editor?:EditorHandle;disposeWatch?:()=>void}
const clone=<T>(x:T):T=>JSON.parse(JSON.stringify(x))
export function createProjectSession(entry:ClassicEntry,pinia:Pinia,library:ReturnType<typeof useCustomLineIndices>,view?:SessionView):ProjectSession{
 const p=createSessionProject(entry.id,pinia),saved=clone(entry.project),v={...defaultSessionView(),...view};Object.assign(p.line,createBlankLine(),saved.line);p.version=saved.version;p.presetBased=saved.presetBased;p.clearHistory();return shallowReactive({id:entry.id,name:ref(entry.name),project:p,indices:createSessionIndices(library,saved.customIndices),preview:ref(v.preview),view:reactive(v)})
}
// All panels access a stable reactive facade. The actual editor receives its
// own store, never the active facade. Computed refs also support storeToRefs.
export function activeStore<T extends object>(reference:T,get:()=>T):T{
 const raw=toRaw(reference),out:Record<string,unknown>={}
 for(const k of Object.keys(raw)){const value=(raw as any)[k];if(typeof value==='function')out[k]=(...args:unknown[])=>(get() as any)[k](...args);else if(isRef(value)||isReactive(value))out[k]=computed({get:()=>(get() as any)[k],set:v=>{(get() as any)[k]=v}});else if(!k.startsWith('_'))out[k]=value}
 return reactive(out) as T
}
export function normalizedSplit(open:readonly string[],active:string,split:readonly string[]):string[]{const valid=[...new Set(split)].filter(id=>open.includes(id));if(valid.length===2&&valid.includes(active))return valid;if(open.length<2)return [];return [active,open.find(id=>id!==active)!]}
