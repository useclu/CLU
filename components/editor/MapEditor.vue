<script setup lang="ts">
import { useEventBus } from '@vueuse/core'
import { storeToRefs } from 'pinia'
import { computed, inject, nextTick, type Ref, onBeforeUnmount, onMounted, provide, ref, shallowRef, watch } from 'vue'
import useExportMap from '~/composables/useExportMap'
import useCluPreviewMode from '~/composables/useCluPreviewMode'
import useElementGrabbing from '~/composables/useElementGrabbing'
import { useProjectVersionCheck } from '~/composables/useProjectVersionCheck'
import useVersion from '~/composables/useVersion'
import { useProject } from '~/stores/useProject'
import { ExportSignal, LineContextKey } from '~/utils/symbols'
import FreePathDraw from './FreePathDraw.vue'
import StopDot from './parts/elements/branch/children/stops/StopDot.vue'
import NativePlacementPreview from './NativePlacementPreview.vue'
import NativePreviewSource from './NativePreviewSource.vue'
import PlacementSimulation from './PlacementSimulation.vue'
import { copyPlacement, placementKey, canCommitPlacement, stopTopologyForDrop, railTopologyForDrop, type PlacementIntent } from '~/core/schematic/placementSimulation'
import { nearestFraction } from '~/core/schematic/freePath'
import type { NativeTool, NativeElement } from '~/core/schematic/nativeBranch'
import { classicStopZone, resolveToolTarget, type ToolPlacementStarter, type ToolTarget, type StopTargetOptions } from '~/core/schematic/toolPlacement'
import { collectPlacedPaths, placedPathPadding } from '~/core/schematic/placedPathPadding'
import { pathBounds, findFreeBranchSlot, redrawFreeBranch, dependentAnchorIds, detachRemovedAnchors, type FreePath } from '~/core/schematic/freePath'
import { getMapFontCssFamily } from '~/utils/mapFonts'
import { v4 as uuidv4 } from 'uuid'
import { railAt, dragPoint, classicInsertion } from '~/core/schematic/dropRail'
import { createNativeBranch, findNativeSlot, subtreeIds, removeEmptyAttachedSections } from '~/core/schematic/nativeBranch'
import { clampEditorViewZoom, fitNativePaperZoom, fitSplitWorkingZoom } from '~/core/schematic/editorViewportZoom'
import { capturePlacementView, layoutPlacementDraft, type PlacementView } from '~/core/schematic/placementViewport'
import type { PlacementStart, PlacementPointer } from '~/src/workspace/shared-placement'
import { protectedSelection } from '~/src/workspace/layer-commands'
import { protectedCropLayout, type ProtectedIdentity } from '~/core/schematic/paper-identity'
import { normalizePaperCrop, noPaperCrop } from '~/core/schematic/visual-options'
import { measureProtectedIdentity, cloneProtectedIdentity } from '~/src/workspace/paper-crop-visual'
import { setElementDragImage, floatingElementDragImage } from '~/utils/elementDragImage'

const emit=defineEmits<{drawingChange:[boolean];drawStart:[];newProject:[];viewChange:[]}>()
const props = defineProps<{docked?:boolean;toolDock?:'left'|'right'|'bottom'|'top';focusMode?:boolean;zoomTarget?:string;showSharedTools?:boolean;sharedSession?:boolean;split?:boolean;sharedDockTarget?:string}>()
const sessionId=inject<string|null>('clu-session-id',null),sessionActive=inject<Ref<boolean>|null>('clu-session-active',null),activateSession=inject<(()=>boolean)|null>('clu-session-activate',null)
const sharedPlacement=inject<ToolPlacementStarter|null>('clu-shared-placement',null),sharedDraw=inject<(()=>void)|null>('clu-shared-draw',null),sharedAnnotation=inject<(()=>void)|null>('clu-shared-annotation',null),copyAcross=inject<((id:string,p:{x:number;y:number})=>boolean)|null>('clu-cross-project-copy',null)
const { version, line, presetBased } = storeToRefs(useProject())
const exportMap = useExportMap()
const exportSignal = useEventBus(ExportSignal)
const { projectMinimumVersion } = useVersion()
const checkVersion = useProjectVersionCheck()

const el = ref<HTMLElement | null>(null)
const error = ref(false)
const layerLocked=inject<Ref<Set<string>>|null>('clu-classic-layer-locked',null)
const layerHidden=inject<Ref<Set<string>>|null>('clu-classic-layer-hidden',null)
const layerSelector='[data-section-element-id],[data-branch-id],[data-id],[data-annotation-id]'
function layerId(el:HTMLElement){return el.dataset.id||el.dataset.annotationId||el.dataset.branchId||el.dataset.sectionElementId||''}
function layerBlocked(target:Element|null){let node=target?.closest<HTMLElement>(layerSelector);while(node){const id=layerId(node);if(layerLocked?.value.has(id)||layerHidden?.value.has(id))return true;node=node.parentElement?.closest<HTMLElement>(layerSelector)??null}return false}
let layerObserver:MutationObserver|null=null,layerFrame=0
function refreshLayerMarks(){layerFrame=0;const paper=el.value;if(!paper)return;for(const node of paper.querySelectorAll<HTMLElement>(layerSelector)){const id=layerId(node);if(!id)continue;node.toggleAttribute('data-clu-layer-hidden',!!layerHidden?.value.has(id));node.toggleAttribute('data-clu-layer-locked',!!layerLocked?.value.has(id));node.removeAttribute('data-clu-layer-selected')}}
function queueLayerMarks(){if(!layerFrame)layerFrame=requestAnimationFrame(refreshLayerMarks)}
watch([()=>layerLocked?.value,()=>layerHidden?.value],queueLayerMarks,{flush:'post'})
watch(el,paper=>{layerObserver?.disconnect();if(paper){layerObserver=new MutationObserver(queueLayerMarks);layerObserver.observe(paper,{childList:true,subtree:true});queueLayerMarks()}},{flush:'post'})
function guardLayer(event:Event){const target=event.target;if(!(target instanceof Element)||!el.value?.contains(target))return;const node=target.closest<HTMLElement>(layerSelector),id=node?layerId(node):'';if(!layerBlocked(target)&&!(id&&['pointerdown','mousedown','dragstart'].includes(event.type)&&layerLocked?.value.size&&protectedSelection(line.value,[id])))return;event.preventDefault();event.stopImmediatePropagation()}
onMounted(()=>{for(const n of ['pointerdown','mousedown','dragstart','click','dblclick','contextmenu'])window.addEventListener(n,guardLayer,true)})
onBeforeUnmount(()=>{for(const n of ['pointerdown','mousedown','dragstart','click','dblclick','contextmenu'])window.removeEventListener(n,guardLayer,true);layerObserver?.disconnect();if(layerFrame)cancelAnimationFrame(layerFrame)})


/**
 * Le zoom agit sur le vrai plan éditable, et non sur une copie inerte.
 * Le niveau reste local à la vue : aucune valeur de la ligne n'est écrite.
 * La zone de défilement reçoit les dimensions de la feuille à l'écran,
 * tandis que les tailles CSS internes du plan restent à leur valeur native.
 */
const viewZoom = ref(1)
const autoFit = ref(!!props.docked)
const nativeDragActive=ref(false)
const classicDropPreview=ref<{x:number;y:number;type:string;angle?:number;attached?:boolean;pairPoints?:{x:number;y:number}[]}|null>(null)
const nativeDragType=ref<string|null>(null)
const nativePreviewBank=ref<HTMLElement|null>(null)
provide('clu-native-preview-bank',nativePreviewBank)
const previewTypes:NativeTool[]=['BRANCH','FORK','PARALLEL_BRANCHES','LOOP','ONE_WAY_LOOP','STOP','SPACER','AREA_SEPARATOR']
let previewFrame=0
let classicPreviewOwner:HTMLElement|null=null
function clearClassicPreview(){cancelSimulation();if(classicPreviewOwner)delete classicPreviewOwner.dataset.classicDropPreview;classicPreviewOwner=null;classicDropPreview.value=null}
// One visual layer for both rail types. The old local previews could be
// hidden by the free branch's zero-size/overflow containers. The preview is
// never a Sortable child and never participates in hit-testing.
let lastPreviewPoint:{x:number;y:number}|null=null
function updateDropPreview(p:{x:number;y:number}){
 const paper=el.value,kind=nativeDragType.value;if(!kind||!paper||!previewTypes.includes(kind as NativeTool)){clearClassicPreview();return}
 const bounds=paper.getBoundingClientRect(),viewport=editorContent.value?.getBoundingClientRect();if(p.x<bounds.left||p.x>bounds.right||p.y<bounds.top||p.y>bounds.bottom||(viewport&&(p.x<viewport.left||p.x>viewport.right||p.y<viewport.top||p.y>viewport.bottom))){clearClassicPreview();return}
 const hit=railAt(paper,p),branchTool=['STOP','SPACER','AREA_SEPARATOR','ONE_WAY_LOOP'].includes(kind)
 let anchor:{x:number;y:number}|undefined,angle=0
 if(hit?.kind==='free'){
  if(classicPreviewOwner)delete classicPreviewOwner.dataset.classicDropPreview;classicPreviewOwner=null
  anchor=hit.point
  if(['ONE_WAY_LOOP','AREA_SEPARATOR'].includes(kind)){
   const owner=Array.from(paper.querySelectorAll<HTMLElement>('.free-path-branch[data-branch-id]')).find(e=>e.dataset.branchId===hit.id)
   const path=owner?.querySelector<SVGPathElement>('.free-path-rail'),m=path?.getScreenCTM();if(path&&m){const length=path.getTotalLength(),n=Math.max(2,Math.min(400,Math.ceil(length*viewZoom.value/5)));let nearest=Infinity;let a=path.getPointAtLength(0).matrixTransform(m);for(let i=1;i<=n;i++){const b=path.getPointAtLength(length*i/n).matrixTransform(m),dx=b.x-a.x,dy=b.y-a.y,t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy||1))),dist=Math.hypot(p.x-a.x-t*dx,p.y-a.y-t*dy);if(dist<nearest){nearest=dist;angle=Math.atan2(dy,dx)*180/Math.PI}a=b}}
  }
 }else{
  const owner=hit?.kind==='classic'?Array.from(paper.querySelectorAll<HTMLElement>('[data-branch-id]')).find(e=>e.dataset.branchId===hit.id&&!e.closest('.native-placement-preview')):undefined
  const selector=branchTool?'.branch-elements > .branch-element-ghost':'.elements.open > .section-ghost'
  const ghosts=Array.from(paper.querySelectorAll<HTMLElement>(selector)).filter(g=>!g.closest('.native-placement-preview,.free-path-branch'))
  // Sortable's live insertion placeholder is authoritative for structural
  // tools. Only use a stop placeholder belonging to the actual hovered rail.
  const ghost=branchTool&&owner?ghosts.find(g=>g.closest('[data-branch-id]')===owner):ghosts.reduce<HTMLElement|undefined>((best,g)=>{if(!best)return g;const dist=(v:HTMLElement)=>{const b=v.getBoundingClientRect();return Math.hypot(p.x-(b.left+b.width/2),p.y-(b.top+b.height/2))};return dist(g)<dist(best)?g:best},undefined)
  const target=owner??ghost?.closest<HTMLElement>('[data-branch-id]')??undefined
  if(branchTool&&!target||!branchTool&&!ghost){clearClassicPreview();return}
  if(classicPreviewOwner!==target){if(classicPreviewOwner)delete classicPreviewOwner.dataset.classicDropPreview;classicPreviewOwner=target??null}
  if(branchTool&&target)target.dataset.classicDropPreview='yes'
  const box=ghost?.getBoundingClientRect(),rail=target?.querySelector('.line > svg > g > path')?.getBoundingClientRect()
  if(box&&box.width&&box.height)anchor={x:branchTool?box.left+box.width/2:box.left,y:branchTool?(hit?.point.y??(rail?rail.top+rail.height/2:box.top+box.height/2)):box.top+box.height/2}
  else if(branchTool&&target&&hit)anchor=classicInsertion(target,hit.point).point
 }
 if(!anchor){clearClassicPreview();return}
 const next={x:anchor.x,y:anchor.y,type:kind,angle}
 const old=classicDropPreview.value;if(!old||old.type!==next.type||Math.abs(old.x-next.x)>.1||Math.abs(old.y-next.y)>.1||old.angle!==angle)classicDropPreview.value=next
}
function trackDropPreview(event:Event){
 if(toolGesture)return;
 const p=dragPoint(event);if(!nativeDragType.value||!p||!el.value){lastPreviewPoint=null;clearClassicPreview();return}
 lastPreviewPoint=p
 if(previewFrame)cancelAnimationFrame(previewFrame)
 // Wait for Sortable to update the live placeholder, including its deferred
 // layout changes. Re-read on the following frame even if the mouse is still.
 previewFrame=requestAnimationFrame(()=>{previewFrame=0;if(!lastPreviewPoint)return;updateDropPreview(lastPreviewPoint);previewFrame=requestAnimationFrame(()=>{previewFrame=0;if(lastPreviewPoint)updateDropPreview(lastPreviewPoint)})})
}
// The toolbox uses one pointer gesture on all platforms. Native Sortable
// remains responsible for moving/deleting existing objects, but no longer
// controls the insertion preview for a new tool.
type StopAnchor={target:ToolTarget;intent:PlacementIntent;cursor:{x:number;y:number};topology:LineSection[];base:string}
let toolGesture:(PlacementStart & {active:boolean;target:ToolTarget|null;stopAnchor?:StopAnchor|null})|null=null
function armPlacement(start:PlacementStart){
 if(toolGesture||isPreviewing.value||drawingFree.value||error.value||!el.value)return false;
 toolGesture={...start,active:false,target:null};return true
}
const beginToolPlacement:ToolPlacementStarter=(type,item,event)=>{
 if(event.button!==0)return;
 const source=event.currentTarget as Element;if(!armPlacement({id:event.pointerId,type,item,start:{x:event.clientX,y:event.clientY},source}))return;
 event.preventDefault();event.stopPropagation();
 try{source.setPointerCapture(event.pointerId)}catch{}
}
provide('clu-tool-placement',sharedPlacement??beginToolPlacement)
function placementSurfaceAt(p:{x:number;y:number}){
 if(!cropContains(p))return false
 const v=editorContent.value?.getBoundingClientRect();if(!v||p.x<v.left||p.x>v.right||p.y<v.top||p.y>v.bottom)return false
 const under=document.elementFromPoint(p.x,p.y);return !!under&&!!editorContent.value?.contains(under)
}
function directTarget(p:{x:number;y:number},diagnose=false,options:StopTargetOptions={}){
 const g=toolGesture,paper=el.value,v=editorContent.value?.getBoundingClientRect();
 const rejected=(reason:string,details:object={})=>{if(diagnose)console.debug('[CLU Placement] Ciblage refusé : '+reason,{point:p,...details});return null}
 if(!g||!paper||!v||!cropContains(p)||p.x<v.left||p.x>v.right||p.y<v.top||p.y>v.bottom)return rejected('hors de la surface du projet');
 const under=document.elementFromPoint(p.x,p.y);if(under&&!editorContent.value?.contains(under))return rejected('élément extérieur au projet',{element:under.tagName,classes:under.getAttribute('class')});
 const target=resolveToolTarget(paper,p,g.type,options);
 if(!target)return rejected('aucune zone de réception reconnue',diagnose?{zones:Array.from(paper.querySelectorAll<HTMLElement>('.branch-wrapper:not(.free-path-branch) > .branch-elements')).map(list=>({branch:list.parentElement?.dataset.branchId,zone:classicStopZone(list),locked:layerBlocked(list)}))}:{});
 return layerBlocked(target.owner)?rejected('calque protégé',{branch:target.owner.dataset.branchId}):target
}
// Simulate the full plan in a separate render context. The original remains
// the hit-test surface and is never edited before pointer release.
const simulation=shallowRef<{token:number;key:string;source:Line;intent:PlacementIntent;base:string}|null>(null)
const simulationResult=shallowRef<{token:number;topology:LineSection[]}|null>(null)
let simulationToken=0
const simulationViewport=ref<HTMLElement|null>(null)
let placementView:PlacementView|null=null
const inlineStop=shallowRef<{x:number;y:number;color:string;kind:string;ownerId:string;index:number;loopSide?:string;fraction?:number}|null>(null)
function cancelSimulation(){inlineStop.value=null;simulation.value=null;simulationResult.value=null}
function toIntent(t:ToolTarget,item:NativeElement):PlacementIntent|null{
 const ownerId=t.kind==='section'?t.owner.dataset.nativeSectionId:t.kind==='loop'?t.owner.dataset.id:t.owner.dataset.branchId;if(!ownerId||layerBlocked(t.owner))return null
 let fraction:number|undefined
 if(t.kind==='free'){
  const path=t.owner.querySelector<SVGPathElement>('.free-path-rail'),matrix=path?.getScreenCTM();if(!path||!matrix)return null
  const local=new DOMPoint(t.point.x,t.point.y).matrixTransform(matrix.inverse()),numbers=(path.getAttribute('d')??'').match(/[-+]?(?:\d*\.)?\d+(?:e[-+]?\d+)?/gi)?.map(Number)??[]
  const points=[];for(let i=0;i+1<numbers.length;i+=2)points.push({x:numbers[i],y:numbers[i+1]});if(points.length<2)return null
  const length=path.getTotalLength();if(!length)return null
  fraction=nearestFraction(points,local)
  // Keep the same target across sub-pixel movement; the committed fraction is
  // the displayed one, not another calculation made on release.
  const steps=Math.max(1,Math.ceil(length*Math.hypot(matrix.a,matrix.b)));fraction=Math.round(fraction*steps)/steps
 }
 return {kind:t.kind,ownerId,index:t.index??0,fraction,item,...(t.kind==='loop'?{loopSide:t.loopSide}:{})}
}
function requestSimulation(t:ToolTarget,item:NativeElement,resolved?:PlacementIntent){const intent=resolved??toIntent(t,item);if(!intent){cancelSimulation();return};const key=placementKey(intent)
 if('$stop' in item){
  // All station previews are inert markers on the ORIGINAL geometry.
  // Rebuilding a complete draft, especially an anchored free path or loop,
  // changes its bounds and causes alternating hit targets.
  simulation.value=null;simulationResult.value=null;classicDropPreview.value=null
  let point=t.point
  let rail:SVGPathElement|undefined
  if(intent.kind==='free'){
   rail=t.owner.querySelector<SVGPathElement>('.free-path-rail')??undefined
   const m=rail?.getScreenCTM()
   if(rail&&m&&intent.fraction!==undefined){const q=rail.getPointAtLength(rail.getTotalLength()*intent.fraction).matrixTransform(m);point={x:q.x,y:q.y}}
  }else if(intent.kind==='loop')rail=t.owner.querySelector<SVGPathElement>('.one-way-loop-detour-path')??undefined
  else rail=Array.from(t.owner.querySelectorAll<SVGPathElement>(':scope > .line > svg > g > path')).sort((a,b)=>{
   const distance=(path:SVGPathElement)=>{const box=path.getBoundingClientRect();return Math.hypot(Math.abs(box.top+box.height/2-point.y),Math.max(box.left-point.x,point.x-box.right,0))}
   return distance(a)-distance(b)
  })[0]
  const stroke=rail?getComputedStyle(rail).stroke:null
  const color=stroke&&stroke!=='none'?stroke:line.value.color||'#000000'
  inlineStop.value={...point,color,kind:intent.kind,ownerId:intent.ownerId,index:intent.index,loopSide:intent.loopSide,fraction:intent.fraction}
  return
 }
 inlineStop.value=null
 if(simulation.value?.key===key)return
 simulationResult.value=null;simulation.value={token:++simulationToken,key,intent:copyPlacement(intent),source:copyPlacement(line.value),base:JSON.stringify(line.value.topology)}
}
function simulationLayout(draft:HTMLElement){
 const view=placementView;
 return view?layoutPlacementDraft(view,draft):{left:0,top:0,zoom:viewZoom.value,scale:viewZoom.value};
}
function simulationReady(token:number,topology:LineSection[]){if(simulation.value?.token===token)simulationResult.value={token,topology}}
function simulationFailed(token:number){if(simulation.value?.token===token)cancelSimulation()}
// Stop targeting never measures a simulated layout. Keep the real rail visible,
// and retain the last displayed insertion for a small release jitter only.
function directStopAnchor(p:{x:number;y:number},release=false):StopAnchor|null{
 const g=toolGesture;if(!g)return null
 const last=g.stopAnchor,topology=line.value.topology,base=JSON.stringify(topology)
 const validLast=!!last&&last.topology===topology&&last.base===base&&!!el.value?.contains(last.target.owner)&&last.target.owner.isConnected&&!layerBlocked(last.target.owner)&&!last.target.owner.closest('[data-clu-layer-hidden],[data-clu-layer-locked]')&&placementSurfaceAt(p)
 const drift=validLast?Math.hypot(p.x-last!.cursor.x,p.y-last!.cursor.y):Infinity
 const previous=validLast?{ownerId:last!.intent.ownerId,index:last!.intent.index,kind:last!.intent.kind as 'classic'|'free'|'loop',loopSide:last!.intent.loopSide}:undefined
 // A stationary release commits the displayed target. For a real final
 // move, run the same stable rail selection, but recompute the gap exactly.
 if(release&&validLast&&drift<=(last!.intent.kind==='classic'?1.5:4.5))return last!
 const target=directTarget(p,release,{previous:release&&previous?{...previous,index:-1}:previous}),intent=target&&toIntent(target,g.item)
 if(!target||!intent)return validLast&&drift<=(release?36:28)?last!:null
 if(validLast&&!release&&drift<4&&intent.ownerId===last!.intent.ownerId&&intent.loopSide===last!.intent.loopSide&&intent.index===last!.intent.index&&intent.kind!=='free')return last!
 return {target,intent,cursor:p,topology,base}
}
function directMove(event:PlacementPointer){const g=toolGesture;if(!g||g.id!==event.pointerId)return;const p={x:event.clientX,y:event.clientY};if(!g.active&&Math.hypot(p.x-g.start.x,p.y-g.start.y)<4)return;
 event.preventDefault();if(!g.active){g.active=true;const paper=el.value,overlay=simulationViewport.value;if(paper&&overlay)placementView=capturePlacementView(paper,overlay,viewZoom.value);grabTool(g.type)};
 if(g.type==='STOP'){g.stopAnchor=directStopAnchor(p);g.target=g.stopAnchor?.target??null}else g.target=directTarget(p);
 if(!g.target){clearClassicPreview();return}
 // Show a lightweight native snapshot at the resolved slot while the full
 // render is being calculated. Neither visual participates in hit testing.
 const target=g.target;
 classicDropPreview.value={...target.point,type:g.type,angle:'angle' in target?target.angle:0,attached:target.kind!=='section',pairPoints:'pairPoints' in target?target.pairPoints:undefined};
 requestSimulation(target,g.item,g.type==='STOP'?g.stopAnchor?.intent:undefined)
}
function finishDirect(event?:PlacementPointer,commit=false){const g=toolGesture;if(!g||event&&event.pointerId!==g.id)return;
 try{
  if(commit&&event&&g.type==='STOP'&&(g.active||Math.hypot(event.clientX-g.start.x,event.clientY-g.start.y)>=4)){
   // Retain a nearby validated preview; otherwise resolve a fresh drop.
   // A missing or failed render is never a prerequisite for model insertion.
   const intent=directStopAnchor({x:event.clientX,y:event.clientY},true)?.intent;
   if(!intent){console.debug('[CLU Placement] Arrêt non placé : aucune voie éditable au point de dépôt.',{x:event.clientX,y:event.clientY,project:typeof sessionId==='undefined'?null:sessionId})}
   else {
    const next=stopTopologyForDrop(line.value.topology,intent,uuidv4);
    if(!next)console.debug('[CLU Placement] Arrêt non placé : branche ou insertion invalide.',{branch:intent.ownerId,kind:intent.kind,index:intent.index,fraction:intent.fraction});
    else if(!activateSession||activateSession())line.value.topology=next;
    else console.debug('[CLU Placement] Arrêt non placé : activation du projet refusée.',{branch:intent.ownerId});
   }
  }else if(commit&&event&&(g.active||Math.hypot(event.clientX-g.start.x,event.clientY-g.start.y)>=4)){
   // The render is an illustration, not permission to edit. Resolve the
   // final live slot, then reuse the existing native placement transaction.
   const target=directTarget({x:event.clientX,y:event.clientY},true),intent=target&&toIntent(target,g.item);
   if(intent&&target){
    const draft=simulation.value,result=simulationResult.value;
    if(draft&&result?.token===draft.token&&placementKey(intent)===draft.key&&canCommitPlacement(draft.base,line.value.topology,result.topology,g.item.id)){
     if(!activateSession||activateSession())line.value.topology=copyPlacement(result.topology)
    }else if(intent.kind==='section'){
     if(target.owner.isConnected&&(!activateSession||activateSession()))target.owner.dispatchEvent(new CustomEvent('clu-native-section-drop',{cancelable:true,detail:{item:copyPlacement(intent.item),index:intent.index}}))
    }else{
     const next=railTopologyForDrop(line.value.topology,intent,uuidv4);
     if(next&&(!activateSession||activateSession()))line.value.topology=next
    }
   }
  }
 }finally{
  toolGesture=null;
  try{if(!sharedPlacement&&g.source.hasPointerCapture(g.id))g.source.releasePointerCapture(g.id)}catch{}
  clearClassicPreview();placementView=null;if(g.active)releaseTool();else nextTick(scheduleFit);
 }
}
const directUp=(e:PointerEvent)=>finishDirect(e,true),directCancel=(e:PointerEvent)=>finishDirect(e),directLost=(e:PointerEvent)=>{if(toolGesture?.source===e.target)finishDirect(e)},directKey=(e:KeyboardEvent)=>{if(e.key==='Escape')finishDirect()},directBlur=()=>finishDirect();
onMounted(()=>{if(sharedPlacement)return;window.addEventListener('pointermove',directMove,{capture:true,passive:false});window.addEventListener('pointerup',directUp,true);window.addEventListener('pointercancel',directCancel,true);window.addEventListener('lostpointercapture',directLost,true);window.addEventListener('keydown',directKey,true);window.addEventListener('blur',directBlur)})
onBeforeUnmount(()=>{finishDirect();window.removeEventListener('pointermove',directMove,true);window.removeEventListener('pointerup',directUp,true);window.removeEventListener('pointercancel',directCancel,true);window.removeEventListener('lostpointercapture',directLost,true);window.removeEventListener('keydown',directKey,true);window.removeEventListener('blur',directBlur)})
const dropPreviewEvents=['dragover','mousemove','pointermove','touchmove'] as const
onMounted(()=>dropPreviewEvents.forEach(name=>window.addEventListener(name,trackDropPreview,{capture:true,passive:true})))
onBeforeUnmount(()=>{dropPreviewEvents.forEach(name=>window.removeEventListener(name,trackDropPreview,true));if(previewFrame)cancelAnimationFrame(previewFrame);clearClassicPreview()})
// The nested Sortable lists do not always expose their enclosing structure as
// the dragged item. Remember the actual structural source independently of the
// receiver, and route a drop on the trash through the same deletion command as the tree.
const removeNativeElement=inject<((id:string)=>void)|null>('clu-classic-remove-element',null)
let trashGesture:{id:string;x:number;y:number;dragged:boolean;removed:Set<string>;manualSource?:HTMLElement}|null=null
let manualDragImage:ReturnType<typeof floatingElementDragImage>|null=null
function clearManualDragImage(){manualDragImage?.remove();manualDragImage=null}
function trashSource(id:string,e:PointerEvent){const slot=findNativeSlot(line.value.topology,id);return {id,x:e.clientX,y:e.clientY,dragged:false,removed:slot?subtreeIds(slot.items[slot.index]):new Set([id])}}
let trashTimer:number|undefined
function inTrash(p:{x:number;y:number}){const t=(sessionId?el.value?.closest('.classic-canvas'):el.value?.closest('.map-editor'))?.querySelector<HTMLElement>('.classic-detached-trash,.toolbox-module-content .toolbox-item:has(.i-tabler-trash)');const r=t?.getBoundingClientRect();return !!r&&p.x>=r.left&&p.x<=r.right&&p.y>=r.top&&p.y<=r.bottom}
function structuralAt(p:{x:number;y:number}):HTMLElement|null{
 let best:HTMLElement|null=null,distance=8;const paper=el.value;if(!paper)return null
 for(const path of paper.querySelectorAll<SVGPathElement>('.fork-svg path,.loop > svg path')){const owner=path.closest<HTMLElement>('[data-section-element-id]');if(!owner||owner.closest('.native-placement-preview,.section-ghost,.toolbox-item'))continue;const r=path.getBoundingClientRect();if(p.x<r.left-8||p.x>r.right+8||p.y<r.top-8||p.y>r.bottom+8)continue;const matrix=path.getScreenCTM();if(!matrix)continue;let len=0;try{len=path.getTotalLength()}catch{continue}const n=Math.max(2,Math.min(200,Math.ceil(len*viewZoom.value/4)));for(let i=0;i<=n;i++){const q=path.getPointAtLength(len*i/n).matrixTransform(matrix),d=Math.hypot(p.x-q.x,p.y-q.y);if(d<distance){distance=d;best=owner}}}
 return best
}
function rememberTrashSource(e:PointerEvent){
 clearManualDragImage();trashGesture=null;if(e.button!==0||!removeNativeElement||!el.value||!(e.target instanceof Element)||!el.value.contains(e.target))return;const target=e.target;if(layerBlocked(target))return;if(target.closest('.native-placement-preview,.free-path-hit,.free-path-node'))return
 const annotation=target.closest<HTMLElement>('.free-annotation[data-annotation-id]');if(annotation?.dataset.annotationId){trashGesture=trashSource(annotation.dataset.annotationId,e);return}
 const branchItem=target.closest<HTMLElement>('.free-stop-anchor[data-id],.branch-elements > [data-id]');const directHandle=target.closest('.branch-element-handle,.dot,.one-way-loop,.area-separator')
 let owner=target.closest<HTMLElement>('[data-section-element-id]');const shape=!directHandle?structuralAt({x:e.clientX,y:e.clientY}):null
 if(shape&&shape!==owner){owner=shape;e.preventDefault();e.stopPropagation()}
 else if(branchItem?.dataset.id){trashGesture=trashSource(branchItem.dataset.id,e);if(!target.closest('.branch-element-handle')){trashGesture.manualSource=branchItem;e.preventDefault();e.stopPropagation()}return}
 if(!owner)return;const parallel=target.closest<HTMLElement>('[data-section-element-kind="PARALLEL_BRANCHES"]');if(parallel&&owner.dataset.sectionElementKind==='BRANCH'&&!owner.querySelector('.branch-elements > [data-id]')){owner=parallel;e.preventDefault();e.stopPropagation()}
 const id=owner.dataset.sectionElementId;if(id){trashGesture=trashSource(id,e);if(e.defaultPrevented)trashGesture.manualSource=owner}
}
function trackTrashSource(e:Event){const p=dragPoint(e),g=trashGesture;if(p&&g&&(g.dragged||Math.hypot(p.x-g.x,p.y-g.y)>5)){if(!g.dragged&&g.manualSource&&e.type==='pointermove'){try{manualDragImage=floatingElementDragImage(g.manualSource,{x:g.x,y:g.y})}catch{}}g.dragged=true;manualDragImage?.move(p)}}
function finishTrashSource(e:Event){const g=trashGesture,p=dragPoint(e);if(!g)return;trackTrashSource(e);clearManualDragImage();trashGesture=null;if(!p||!g.dragged)return;if(!inTrash(p)){copyAcross?.(g.id,p);return}const current=line.value;trashTimer=window.setTimeout(()=>{trashTimer=undefined;if(line.value!==current)return;removeNativeElement?.(g.id);detachRemovedAnchors(current.topology,g.removed);removeEmptyAttachedSections(current.topology)},0)}
function cancelTrashVisual(){clearManualDragImage();trashGesture=null}
function cancelTrashSource(e:KeyboardEvent){if(e.key==='Escape')cancelTrashVisual()}
// The native browser ghost otherwise snapshots the unscaled Sortable item
// (often a full-width structural section). Use the exact source selected by
// the existing trash gesture, without modifying Sortable or the drop model.
function nativeElementDragImage(e:DragEvent){
 const paper=el.value,target=e.target;if(!paper||!(target instanceof Element)||!paper.contains(target)||target.closest('.placement-simulation,.native-placement-preview'))return
 const id=trashGesture?.id;const candidates=Array.from(paper.querySelectorAll<HTMLElement>('[data-section-element-id],[data-id],[data-branch-id],[data-annotation-id]'))
 const source=id?candidates.find(v=>(v.dataset.id===id||v.dataset.sectionElementId===id||v.dataset.branchId===id||v.dataset.annotationId===id)&&!v.closest('.placement-simulation,.native-placement-preview')):undefined
 const owner=source??target.closest<HTMLElement>('.free-stop-anchor,.branch-elements > [data-id],[data-section-element-id],.free-annotation')
 if(!owner)return;clearManualDragImage();const visual=owner.classList.contains('placed-free-section')?candidates.find(v=>v.dataset.branchId===id&&v.classList.contains('free-path-branch'))??owner:owner
 try{setElementDragImage(e,visual)}catch{/* A browser rejecting a custom image must not block the drag. */}
}
// Capture phase also covers nested Sortable lists that stop propagation.
onMounted(()=>{window.addEventListener('dragstart',nativeElementDragImage,true);window.addEventListener('pointercancel',clearManualDragImage,true);window.addEventListener('blur',clearManualDragImage)})
onBeforeUnmount(()=>{window.removeEventListener('dragstart',nativeElementDragImage,true);window.removeEventListener('pointercancel',clearManualDragImage,true);window.removeEventListener('blur',clearManualDragImage);cancelTrashVisual()})

onMounted(()=>{window.addEventListener('pointerdown',rememberTrashSource,true);for(const name of ['pointermove','dragover'])window.addEventListener(name,trackTrashSource,true);for(const name of ['pointerup','drop','dragend'])window.addEventListener(name,finishTrashSource,true);window.addEventListener('keydown',cancelTrashSource,true)})
onBeforeUnmount(()=>{window.removeEventListener('pointerdown',rememberTrashSource,true);for(const name of ['pointermove','dragover'])window.removeEventListener(name,trackTrashSource,true);for(const name of ['pointerup','drop','dragend'])window.removeEventListener(name,finishTrashSource,true);window.removeEventListener('keydown',cancelTrashSource,true);if(trashTimer!==undefined)clearTimeout(trashTimer)})
let viewportObserver: ResizeObserver | null = null
let fitFrame: number | null = null
const mapSurfaceSize = ref({ width: 0, height: 0 })
let mapSurfaceObserver: ResizeObserver | null = null
const storedCrop=computed(()=>normalizePaperCrop(line.value.paperCrop))
const hasCrop=computed(()=>props.docked&&Object.values(storedCrop.value).some(Boolean))
const cropIdentity=shallowRef<ProtectedIdentity|null>(null),cropIdentityHost=ref<HTMLElement|null>(null)
const cropActive=hasCrop
const cropLayout=computed(()=>protectedCropLayout(mapSurfaceSize.value.width,mapSurfaceSize.value.height,cropActive.value?storedCrop.value:noPaperCrop(),cropIdentity.value))
const cropMask=computed(()=>{
 const {body,header,source}=cropLayout.value;if(!source)return null
 const l=Math.max(body.x,source.x),t=Math.max(body.y,source.y),r=Math.min(body.x+body.width,source.x+source.width),b=Math.min(body.y+body.height,source.y+source.height)
 return r>l&&b>t?{left:(l-body.x)*viewZoom.value+'px',top:(t-body.y+header)*viewZoom.value+'px',width:(r-l)*viewZoom.value+'px',height:(b-t)*viewZoom.value+'px'}:null
})
function syncCropIdentity(){
 if(!hasCrop.value||!el.value)return
 const next=measureProtectedIdentity(el.value)
 if(JSON.stringify(next)!==JSON.stringify(cropIdentity.value))cropIdentity.value=next
 void nextTick(()=>{if(el.value&&cropIdentityHost.value&&cropLayout.value.source)cloneProtectedIdentity(el.value,cropIdentityHost.value,cropLayout.value.source)})
}
watch(storedCrop,()=>{void nextTick(()=>{syncCropIdentity();scheduleFit()})},{flush:'post'})
watch(()=>line.value,()=>{if(hasCrop.value)void nextTick(syncCropIdentity)},{deep:true,flush:'post'})
watch(cropIdentityHost,()=>syncCropIdentity(),{flush:'post'})
function cropContains(p:{x:number;y:number}){
 if(!cropActive.value)return true
 const frame=el.value?.closest('.editor-zoom-space')?.getBoundingClientRect();if(!frame)return false
 return p.x>=frame.left&&p.x<=frame.right&&p.y>=frame.top+cropLayout.value.header*viewZoom.value&&p.y<=frame.bottom
}


function fitToViewport() {
  const viewport=editorContent.value, paper=el.value, zone=viewport?.querySelector<HTMLElement>('.dead-zone')
  if(!viewport||!paper||!zone||nativeDragActive.value||drawingFree.value||toolGesture)return
  const css=getComputedStyle(viewport), zcss=getComputedStyle(zone)
  const num=(value:string)=>Number.parseFloat(value)||0
  const zoom=(props.split?fitSplitWorkingZoom:fitNativePaperZoom)({width:viewport.clientWidth-num(css.paddingLeft)-num(css.paddingRight)-num(zcss.paddingLeft)-num(zcss.paddingRight)-4,height:viewport.clientHeight-num(css.paddingTop)-num(css.paddingBottom)-num(zcss.paddingTop)-num(zcss.paddingBottom)-4},{width:cropActive.value?cropLayout.value.width:paper.offsetWidth,height:cropActive.value?cropLayout.value.height:paper.offsetHeight})
  // Keep the current horizontal position during automatic recalculations.
  // The browser clamps scroll naturally if the new paper becomes narrower.
  if(zoom!==null)viewZoom.value=zoom
}
function scheduleFit(){if(drawingFree.value||nativeDragActive.value||toolGesture||!autoFit.value||fitFrame!==null)return;fitFrame=requestAnimationFrame(()=>{fitFrame=null;if(autoFit.value&&!drawingFree.value)fitToViewport()})}
function enableFit(){if(toolGesture?.active)return;autoFit.value=true;fitToViewport();if(editorContent.value){editorContent.value.scrollLeft=0;editorContent.value.scrollTop=0}}
function syncMapSurfaceSize() {
  if (!el.value || nativeDragActive.value) return
  const width = el.value.offsetWidth
  const height = el.value.offsetHeight
  if (width !== mapSurfaceSize.value.width || height !== mapSurfaceSize.value.height) {
    mapSurfaceSize.value = { width, height }
  }
  syncCropIdentity()
  scheduleFit()
}

function setViewZoom(value: number) {
  if(toolGesture?.active)return
  autoFit.value=false
  viewZoom.value = Math.round(clampEditorViewZoom(value) * 100) / 100
}

function zoomIn() { setViewZoom(viewZoom.value + .1) }
function zoomOut() { setViewZoom(viewZoom.value - .1) }
function captureView(){return {zoom:viewZoom.value,fit:autoFit.value,x:editorContent.value?.scrollLeft??0,y:editorContent.value?.scrollTop??0}}
let initialView:{zoom:number;fit:boolean;x:number;y:number}|null=null
function restoreView(v:{zoom:number;fit:boolean;x:number;y:number}){initialView={...v};if(v.fit)enableFit();else setViewZoom(v.zoom);void nextTick(()=>{const viewport=editorContent.value;if(viewport){viewport.scrollLeft=v.fit&&!props.split?0:v.x;viewport.scrollTop=v.fit?0:v.y}})}
watch([viewZoom,autoFit],()=>emit('viewChange'),{flush:'post'})
defineExpose({viewZoom,autoFit,zoomIn,zoomOut,enableFit,setViewZoom,captureView,restoreView,beginPlacement:beginToolPlacement,armPlacement,movePlacement:directMove,finishPlacement:(event:PlacementPointer)=>finishDirect(event,true),cancelPlacement:()=>finishDirect(),drawFree:()=>startFreeDrawing(),cancelDraw:()=>cancelFreeDrawing(),addAnnotation:addFreeAnnotation})
/* Après un chargement CONFIRMÉ de préréglage, ne pas conserver le scroll
 * horizontal hérité du plan précédent. Aucun recentrage pendant l'édition,
 * le glisser-déposer ou la fonction Avant/Après. */
const editorContent = ref<HTMLElement | null>(null)
let presetScrollFrame: number | null = null

async function resetPresetViewport() {
    if(sessionActive&&!sessionActive.value)return
    await nextTick()
    if (typeof window === 'undefined') return
    if (presetScrollFrame !== null) cancelAnimationFrame(presetScrollFrame)
    presetScrollFrame = requestAnimationFrame(() => {
      presetScrollFrame = requestAnimationFrame(() => {
        presetScrollFrame = null
        const viewport = editorContent.value
        if (!viewport) return
        viewport.scrollLeft = 0
        viewport.scrollTop = 0
        if(props.docked)enableFit()
      })
    })
}

const {
  previewMode,
  isPreviewing,
  exitPreview,
} = useCluPreviewMode()

const drawingFree = ref(false)
const editingFreeId=ref<string|null>(null), redrawId=ref<string|null>(null)
const redrawExcluded=computed(()=>redrawId.value?dependentAnchorIds(line.value.topology,redrawId.value):[])
const nativeThickness=computed(()=>Math.max(1,(Number.parseFloat(line.value.lineThickness??'0.375')||.375)*effectiveBaseSize.value*16))
function startFreeDrawing(id:string|null=null){if(isPreviewing.value)return;if(id&&protectedSelection(line.value,[id]))return;editingFreeId.value=null;redrawId.value=id;drawingFree.value=true}
function cancelFreeDrawing(){drawingFree.value=false;redrawId.value=null}
function finishFreeEditing(){editingFreeId.value=null}
function escapeFreeTools(e:KeyboardEvent){if(e.key==='Escape'&&!drawingFree.value)finishFreeEditing()}
provide('clu-free-path-actions',{editingFreeId,redrawId,edit:(id:string)=>{if(!protectedSelection(line.value,[id]))editingFreeId.value=id},finish:finishFreeEditing,redraw:startFreeDrawing,thickness:nativeThickness})
const placedLayer=ref<HTMLElement|null>(null)
const livePathBounds=ref<Record<string,ReturnType<typeof pathBounds>>>({})
function reportPathBounds(id:string,bounds:ReturnType<typeof pathBounds>|null){if(!bounds){delete livePathBounds.value[id];return}const next={left:Math.floor(bounds.left),top:Math.floor(bounds.top),width:Math.ceil(bounds.width)+1,height:Math.ceil(bounds.height)+1};if(JSON.stringify(livePathBounds.value[id])!==JSON.stringify(next))livePathBounds.value[id]=next}
const nativePaper=computed(()=>{void isPreviewing.value;void mapSurfaceSize.value;return el.value?.querySelector<HTMLElement>(':scope > .content')??null})
provide('clu-free-placement',{layer:placedLayer,paper:nativePaper,zoom:viewZoom,reportBounds:reportPathBounds,dragging:nativeDragActive})
const placedPaths = computed(() => collectPlacedPaths(line.value.topology))
const calculatedPadding = computed(() => {
  void mapSurfaceSize.value
  return placedPathPadding(placedPaths.value, livePathBounds.value, nativePaper.value)
})
const frozenPadding=ref<{left:number;top:number;right:number;bottom:number}|null>(null)
const placedPadding=computed(()=>frozenPadding.value??calculatedPadding.value)
const {grab:grabTool,release:releaseTool}=useElementGrabbing(({type})=>{nativeDragType.value=type;if(!type){lastPreviewPoint=null;clearClassicPreview();}if(type){if(!nativeDragActive.value)frozenPadding.value={...calculatedPadding.value};nativeDragActive.value=true}else{nativeDragActive.value=false;frozenPadding.value=null;nextTick(()=>{syncMapSurfaceSize();scheduleFit()})}})
watch(placedPadding,()=>nextTick(syncMapSurfaceSize),{flush:'post'})
const placedPaperStyle=computed(()=>placedPaths.value.length?{position:'relative' as const,background:'white',padding:`${placedPadding.value.top}px ${placedPadding.value.right}px ${placedPadding.value.bottom}px ${placedPadding.value.left}px`}:undefined)
watch(drawingFree,value=>{emit('drawingChange',value);if(!value){redrawId.value=null;nextTick(scheduleFit)}})
function insertFreeBranch(freePath:FreePath){
  if(redrawId.value){const slot=findFreeBranchSlot(line.value.topology,redrawId.value);if(slot)redrawFreeBranch(slot.branch,freePath);cancelFreeDrawing();nextTick(scheduleFit);return}
  const branch=createNativeBranch(uuidv4,freePath)
  const sections=line.value.topology
  if(!sections.length)sections.push({id:uuidv4(),$lineSection:{elements:[]}})
  sections[sections.length-1].$lineSection.elements.push(branch)
  drawingFree.value=false
  nextTick(scheduleFit)
}

function addFreeAnnotation() {
  if(isPreviewing.value)return
  window.dispatchEvent(new CustomEvent('clu-editor:add-annotation',{detail:sessionId}))
}

// En entrant dans un aperçu, démarrer à 100 %, puis laisser le zoom
// fonctionner dans tous les réseaux (RATP, SNCF, TCL, RTM, Ilévia, etc.).
watch(isPreviewing, value => { cancelFreeDrawing();finishFreeEditing(); if(props.docked){autoFit.value=true;nextTick(scheduleFit)}else if (value) viewZoom.value = 1 })
watch(()=>[props.showSharedTools,props.split],()=>nextTick(scheduleFit),{flush:'post'})
watch(()=>[props.toolDock,props.focusMode],()=>{cancelFreeDrawing();finishFreeEditing();nextTick(scheduleFit)})
watch(()=>line.value.topology,()=>{cancelFreeDrawing();finishFreeEditing();if(error.value)retryRender()})

/*
 * =========================================================
 * ÉCHELLE GLOBALE DU PLAN
 * =========================================================
 *
 * Jusqu'ici --base-size restait fixé à 2, quelle que soit
 * la taille du cadre. Résultat : mapSize agrandissait surtout
 * la surface blanche, mais les noms, arrêts, fourches et
 * pictogrammes gardaient quasiment la même échelle.
 *
 * On fait maintenant évoluer --base-size avec mapSize :
 *
 * 15em = rendu historique (base-size 2)
 * 20em = légèrement plus grand
 * 30em = nettement plus grand
 * 50em = agrandissement plafonné pour rester exploitable
 *
 * La progression est volontairement douce afin de ne pas
 * rendre les gros plans gigantesques.
 */
const mapBaseSize = computed(() => {
  const rawMapSize =
    Number.parseFloat(
      String(
        line.value.mapSize
        ?? 15,
      ),
    )

  const mapSize =
    Number.isFinite(rawMapSize)
      ? rawMapSize
      : 15

  const scale =
    Math.sqrt(
      Math.max(
        15,
        mapSize,
      ) / 15,
    )

  return Math.min(
    3.6,
    Math.max(
      2,
      2 * scale,
    ),
  )
})


/* Sécurité : le calcul et l'export du plan gardent toujours leur échelle
 * native. Seule une copie visuelle indépendante peut être dézoomée. */
const effectiveBaseSize = computed(() => mapBaseSize.value)

// La taille du cadre est la source de vérité commune pour tous les rails.
// Les variables CSS héritées ne notifient pas systématiquement useCssVar
// lors des changements en direct (mais sont correctes après F5).
provide('editorMapBaseSize', effectiveBaseSize)

provide<LineContext>(LineContextKey, {
  color: computed(() => line.value.color ?? '#000000'),
  lineThickness: computed(() => Number.parseFloat(line.value.lineThickness ?? '1') || 1),
  lineStyle: computed(() => line.value.lineStyle ?? 'PLAIN'),
  dotsColorPolicy: computed(() => line.value.dotsColorPolicy ?? 'INHERIT'),
  frameTerminusNames: computed(() => line.value.frameTerminusNames),
})

async function doExport() {
  if (!el.value || sessionActive&&!sessionActive.value) return
  const paper = el.value, mode = previewMode.value
  await exportMap(paper, mode, () => el.value === paper && previewMode.value === mode && (!sessionActive || sessionActive.value))
}

function onError(e: unknown) {
  console.error(e)
  error.value = true
  cancelFreeDrawing();finishFreeEditing()
}
function retryRender(){error.value=false;nextTick(()=>{syncMapSurfaceSize();scheduleFit()})}
// The render boundary destroys its paper after an exception. Re-observe the
// replacement instead of keeping a detached reference after retry or undo.
watch(el,paper=>{mapSurfaceObserver?.disconnect();if(paper&&typeof ResizeObserver!=='undefined'){mapSurfaceObserver=new ResizeObserver(syncMapSurfaceSize);mapSurfaceObserver.observe(paper,{box:'border-box'});syncMapSurfaceSize()}else mapSurfaceSize.value={width:0,height:0}},{flush:'post'})

onMounted(async () => {
  exportSignal.on(doExport)
  window.addEventListener('keydown',escapeFreeTools)
  window.addEventListener('clu-editor:preset-loaded', resetPresetViewport)
  checkVersion(version.value, projectMinimumVersion)
  if(!props.docked)exitPreview()
  await nextTick()
  syncMapSurfaceSize()
  if (typeof ResizeObserver !== 'undefined') {
    if(editorContent.value){viewportObserver=new ResizeObserver(scheduleFit);viewportObserver.observe(editorContent.value)}
  }
  if(props.docked){if(initialView)restoreView(initialView);else enableFit()}
})

onBeforeUnmount(() => {
  if(drawingFree.value)emit('drawingChange',false)
  window.removeEventListener('clu-editor:preset-loaded', resetPresetViewport)
  if (presetScrollFrame !== null) cancelAnimationFrame(presetScrollFrame)
  mapSurfaceObserver?.disconnect()
  viewportObserver?.disconnect()
  if(fitFrame!==null)cancelAnimationFrame(fitFrame)
  exportSignal.off(doExport)
  window.removeEventListener('keydown',escapeFreeTools)
})

</script>

<template>
  <div
    class="map-editor"
    :class="{'classic-docked':props.docked,'classic-tools-right':props.toolDock==='right','classic-tools-bottom':props.toolDock==='bottom','classic-tools-top':props.toolDock==='top','free-drawing':drawingFree}"
    :style="{
      '--base-size':
        effectiveBaseSize,
      '--font-size':
        `calc(${effectiveBaseSize} * 16px)`,
    }"
  >
    <div ref="editorContent" class="editor-content" @scroll.passive="emit('viewChange')">
      <div class="dead-zone">
        <EditorErrorBoundary v-if="!error" @error="onError">
          <div
            class="editor-zoom-space" :class="{'editor-cropped-paper':cropActive}"
            :style="mapSurfaceSize.width && mapSurfaceSize.height ? {
              width: `${cropLayout.width * viewZoom}px`,
              height: `${cropLayout.height * viewZoom}px`,
            } : undefined"
          >
            <div class="editor-crop-body" :class="{'is-clipped':cropActive}" :style="cropActive?{top:cropLayout.header*viewZoom+'px',width:cropLayout.body.width*viewZoom+'px',height:cropLayout.body.height*viewZoom+'px'}:undefined">
            <div
              class="editor-zoom-transform"
              :data-view-zoom="viewZoom"
               :style="cropActive?{position:'absolute',width:mapSurfaceSize.width+'px',height:mapSurfaceSize.height+'px',left:-cropLayout.body.x*viewZoom+'px',top:-cropLayout.body.y*viewZoom+'px',transform: `scale(${viewZoom})`}:{transform: `scale(${viewZoom})`}"
            >
              <div ref="el" class="editor-map-surface" :class="{ 'is-preview-mode': isPreviewing, 'placement-source-hidden': !!simulationResult && simulationResult.token === simulation?.token }" :style="!isPreviewing?placedPaperStyle:undefined">
                <LineCanvas
                  :key="previewMode ?? 'EDIT'"
                  :preview-mode="previewMode"
                />
                <Teleport to="body">
                  <div v-if="inlineStop && !isPreviewing" class="clu-inline-stop export-hide" inert aria-hidden="true"
                    :data-placement-kind="inlineStop.kind" :data-placement-owner="inlineStop.ownerId" :data-placement-index="inlineStop.index" :data-placement-side="inlineStop.loopSide" :data-placement-fraction="inlineStop.fraction"
                    :style="{left:inlineStop.x+'px',top:inlineStop.y+'px',fontSize:Math.max(14,effectiveBaseSize*16*viewZoom)+'px'}">
                    <span class="clu-stop-preview-halo"></span>
                    <StopDot :color="inlineStop.color"/>
                  </div>
                </Teleport>
                <NativePlacementPreview v-if="classicDropPreview && !isPreviewing && !simulationResult" :key="classicDropPreview.type" :type="classicDropPreview.type as NativeTool" :x="classicDropPreview.x" :y="classicDropPreview.y" :zoom="viewZoom" :angle="classicDropPreview.angle" :attached="classicDropPreview.attached" :pair-points="classicDropPreview.pairPoints" />
                <div ref="placedLayer" v-if="!isPreviewing" class="placed-path-layer" :style="{left:placedPadding.left+'px',top:placedPadding.top+'px',fontFamily:getMapFontCssFamily(line.fontFamily),fontSize:`${effectiveBaseSize*16}px`}"/>
              </div>

            </div>
            </div>
            <div v-if="cropActive&&cropMask" class="editor-crop-mask" :style="cropMask" aria-hidden="true"/>
            <div v-if="cropActive&&cropLayout.source&&cropLayout.target" class="editor-crop-identity" aria-hidden="true" inert :style="{left:cropLayout.target.x*viewZoom+'px',top:cropLayout.target.y*viewZoom+'px',width:cropLayout.target.width*viewZoom+'px',height:cropLayout.target.height*viewZoom+'px'}">
              <div ref="cropIdentityHost" class="editor-crop-identity-source" :style="{width:cropLayout.source.width+'px',height:cropLayout.source.height+'px',transform:`scale(${viewZoom*cropLayout.target.width/cropLayout.source.width})`}"/>
            </div>
          </div>
        </EditorErrorBoundary>

        <LineCanvasError v-if="error" :docked="props.docked" @retry="retryRender" @new-project="emit('newProject')" />
      </div>
    </div>


    <!-- A clipped, independent overlay never expands the scrollable paper or
         triggers its auto-fit observer while a draft is being rendered. -->
    <div ref="simulationViewport" class="placement-viewport" aria-hidden="true" inert>
      <PlacementSimulation v-if="simulation && !isPreviewing" :key="simulation.token" :source="simulation.source" :intent="simulation.intent" :token="simulation.token" :zoom="placementView?.zoom ?? viewZoom" :base-size="effectiveBaseSize" :padding="placedPadding" :layout-for="simulationLayout" :version="version" :preset-based="presetBased" :hidden-ids="layerHidden" :locked-ids="layerLocked" @ready="simulationReady" @failed="simulationFailed" />
    </div>

    <div ref="nativePreviewBank" class="native-preview-bank export-hide" aria-hidden="true" inert :style="{fontFamily:getMapFontCssFamily(line.fontFamily),fontSize:`${effectiveBaseSize*16}px`}"><template v-for="kind in previewTypes" :key="kind"><NativePreviewSource :type="kind" :x="0" :y="0" :zoom="1" attached /><NativePreviewSource :type="kind" :x="0" :y="0" :zoom="1" /></template></div>
    <FreePathDraw v-if="drawingFree && !isPreviewing && !props.focusMode" :paper="nativePaper" :zoom="viewZoom" :color="line.color||'#000000'" :thickness="nativeThickness" :excluded-anchors="redrawExcluded" :redrawing="!!redrawId" @start="emit('drawStart')" @cancel="cancelFreeDrawing" @commit="insertFreeBranch" />
    <div v-if="!drawingFree && !isPreviewing && editingFreeId" class="free-edit-hint export-hide"><span>Glissez les points. Double-cliquez sur un segment pour insérer un point ; Clic droit sur un point pour le retirer.</span><button type="button" @click="finishFreeEditing()">{{$clu('Terminer','Finish')}}</button></div>
    <!-- Zoom d'affichage disponible dans l'éditeur et tous les aperçus. -->
    <Teleport v-if="props.zoomTarget && !drawingFree" :to="props.zoomTarget">
      <div class="editor-view-controls" role="group" aria-label="Zoom du plan">
        <button type="button" aria-label="Dézoomer" title="Dézoomer" @click="zoomOut">−</button>
        <button v-if="props.docked" type="button" :class="{'fit-active':autoFit}" :aria-pressed="autoFit" title="Adapter le plan à la zone visible" aria-label="Adapter le plan à l’écran" @click="enableFit">{{ Math.round(viewZoom * 100) }} %{{autoFit ? ' · Auto' : ''}}</button>
        <span v-else class="editor-view-percentage">{{ Math.round(viewZoom * 100) }} %</span>
        <button type="button" aria-label="Zoomer" title="Zoomer" @click="zoomIn">+</button>
      </div>
    </Teleport>
    <div v-else-if="!drawingFree" class="editor-view-controls" role="group" aria-label="Zoom du plan">
      <button type="button" aria-label="Dézoomer" title="Dézoomer" @click="zoomOut">−</button>
      <button v-if="props.docked" type="button" :class="{'fit-active':autoFit}" :aria-pressed="autoFit" title="Adapter le plan à la zone visible" aria-label="Adapter le plan à l’écran" @click="enableFit">{{ Math.round(viewZoom * 100) }} %{{autoFit ? ' · Auto' : ''}}</button>
      <span v-else class="editor-view-percentage">{{ Math.round(viewZoom * 100) }} %</span>
      <button type="button" aria-label="Zoomer" title="Zoomer" @click="zoomIn">+</button>
    </div>


    <!--
      =========================================================
      DOCK D'OUTILS FLOTTANT
      =========================================================
    -->
    <Teleport :to="props.sharedDockTarget||'body'" :disabled="!props.sharedDockTarget">
    <div
      v-if="(props.sharedSession?props.showSharedTools:!isPreviewing) && !props.focusMode && !drawingFree"
      class="toolbox-area"
    >
      <div :class="props.docked ? 'classic-dock-stack' : 'legacy-dock-stack'">
      <div class="editor-toolbox">
        <!--
          MODULE 1 — structure de ligne
          Les wrappers restent display: contents sur desktop afin de
          conserver exactement la topbar d'outils historique.
        -->
        <div class="toolbox-module toolbox-module-structure">
          <LineSectionToolbox />
        </div>

        <!--
          MODULE 2 — contenu de branche + suppression
        -->
        <div class="toolbox-module toolbox-module-content">
          <button type="button" data-creation-tool="FREE_DRAW" class="toolbox-item free-path-tool" :class="{active:drawingFree}" :aria-pressed="drawingFree" @click="sharedDraw?sharedDraw():startFreeDrawing()"><div class="item"><div><i class="i-tabler-pencil"/><span>{{$clu('Tracé libre','Free drawing')}}</span></div></div></button>
          <BranchToolbox />
          <button v-if="!props.docked" type="button" class="toolbox-annotation-button" title="Ajouter un texte libre au plan" @click="sharedAnnotation?sharedAnnotation():addFreeAnnotation()">
            <i class="i-tabler-text-caption" aria-hidden="true" />
            <span>Annotation</span>
          </button>
          <Trash v-if="!props.docked" />
        </div>
      </div>
      <template v-if="props.docked">
        <button type="button" data-creation-tool="ANNOTATION" class="toolbox-annotation-button classic-detached-annotation" title="Ajouter un texte libre au plan" @click="sharedAnnotation?sharedAnnotation():addFreeAnnotation()">
          <i class="i-tabler-text-caption" aria-hidden="true" /><span>Annotation</span>
        </button>
        <Trash class="classic-detached-trash" data-creation-tool="TRASH" />
      </template>
      </div>
    </div>
    </Teleport>

  </div>
</template>

<style>
:root {
  /*
   * Valeur de secours.
   * .map-editor redéfinit --base-size dynamiquement selon mapSize.
   */
  --base-size: 2;

  /*
   * Dock d'outils — verre clair (thème clair).
   */
  --clu-dock-top: rgb(255 255 255 / 74%);
  --clu-dock-bottom: rgb(246 247 250 / 66%);
  --clu-dock-top-solid: rgb(255 255 255 / 84%);
  --clu-dock-bottom-solid: rgb(246 247 250 / 78%);
  --clu-dock-border: rgb(15 23 42 / 9%);
  --clu-dock-shadow:
    0 1rem 2.4rem -.6rem rgb(15 23 42 / 24%),
    0 .2rem .6rem rgb(15 23 42 / 8%),
    inset 0 1px 0 rgb(255 255 255 / 95%);
  --clu-dock-sheen: rgb(255 255 255 / 100%);
  --clu-dock-color: rgb(30 41 59);
  --clu-dock-separator: rgb(15 23 42 / 24%);
  --clu-dock-hover: rgb(15 23 42 / 6%);
  --clu-dock-hover-border: rgb(15 23 42 / 4%);
  --clu-dock-danger: rgb(220 38 38);
  --clu-dock-danger-hover: rgb(185 28 28);
  --clu-dock-danger-bg: rgb(239 68 68 / 8%);
  --clu-dock-danger-bg-hover: rgb(239 68 68 / 14%);
  --clu-dock-danger-border: rgb(239 68 68 / 18%);
  --clu-dock-danger-border-hover: rgb(239 68 68 / 28%);

  /* Fond rayé du plan de travail (thème clair inchangé). */
  --clu-deadzone-a: var(--p-gray-50);
  --clu-deadzone-b: var(--p-gray-100);
}

/*
 * Dock d'outils — verre fumé (thème sombre), identique au dock
 * historique de CLU.
 */
:root.dark-mode {
  --clu-dock-top: rgb(39 39 42 / 82%);
  --clu-dock-bottom: rgb(22 22 25 / 78%);
  --clu-dock-top-solid: rgb(39 39 42 / 88%);
  --clu-dock-bottom-solid: rgb(22 22 25 / 84%);
  --clu-dock-border: rgb(255 255 255 / 16%);
  --clu-dock-shadow:
    0 .75rem 2rem rgb(0 0 0 / 34%),
    0 .15rem .5rem rgb(0 0 0 / 20%),
    inset 0 1px 0 rgb(255 255 255 / 16%);
  --clu-dock-sheen: rgb(255 255 255 / 34%);
  --clu-dock-color: rgb(245 245 247);
  --clu-dock-separator: rgb(255 255 255 / 42%);
  --clu-dock-hover: rgb(255 255 255 / 12%);
  --clu-dock-hover-border: rgb(255 255 255 / 7%);
  --clu-dock-danger: rgb(255 105 105);
  --clu-dock-danger-hover: rgb(255 135 135);
  --clu-dock-danger-bg: rgb(255 70 70 / 8%);
  --clu-dock-danger-bg-hover: rgb(255 70 70 / 16%);
  --clu-dock-danger-border: rgb(255 100 100 / 18%);
  --clu-dock-danger-border-hover: rgb(255 110 110 / 28%);

  /* Plan de travail sombre : le plan (blanc) ressort comme une feuille. */
  --clu-deadzone-a: #141417;
  --clu-deadzone-b: #19191d;
}
</style>

<style scoped lang="scss">
.map-editor {
  position: relative;

  border: 1px solid var(--clu-glass-edge, var(--p-content-border-color));
  border-radius: .9rem;

  color: var(--p-gray-700);

  height: 100%;
  max-height: 100%;

  display: grid;
  grid-template-rows: minmax(0, 1fr);

  overflow: hidden;
}

/*
 * =========================================================
 * ZONE DU PLAN
 * =========================================================
 */

.editor-content {
  overflow-anchor: none;
  overflow: auto;

  width: 100%;
  height: 100%;

  min-width: 0;
  min-height: 0;

  /*
   * La zone de défilement possède maintenant une vraie
   * hauteur limitée par l'éditeur.
   *
   * Si le plan dépasse horizontalement ou verticalement,
   * les deux directions deviennent accessibles.
   */
  box-sizing: border-box;
}

.dead-zone {
  display: flex;
  align-items: center;
  justify-content: center;

  /*
   * Espace libre autour du plan afin de pouvoir atteindre
   * confortablement ses quatre côtés.
   */
  padding:
    5em
    5em
    8em;

  box-sizing: border-box;

  /*
   * La zone occupe au minimum tout l'éditeur mais peut
   * grandir naturellement avec les dimensions du plan.
   */
  width: max-content;
  min-width: 100%;

  height: max-content;
  min-height: 100%;

  background:
    repeating-linear-gradient(
      45deg,
      var(--clu-deadzone-a) 0,
      var(--clu-deadzone-a) 1em,
      var(--clu-deadzone-b) calc(1em + 1px),
      var(--clu-deadzone-b) 2em
    );

  background-size: 100% 100%;
}

.toolbox-annotation-button {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  flex-direction: column;
  gap: .16rem;
  min-height: 3.2rem;
  padding: .35rem .55rem;
  color: var(--clu-dock-color);
  border: 1px solid var(--clu-dock-border);
  border-radius: .85rem;
  background: linear-gradient(180deg, var(--clu-dock-top-solid), var(--clu-dock-bottom-solid));
  box-shadow: var(--clu-dock-shadow);
  -webkit-backdrop-filter: blur(18px);
  backdrop-filter: blur(18px);
  font: inherit;
  font-size: .76rem;
  cursor: pointer;
  pointer-events: auto;
}
.toolbox-annotation-button i { font-size: 1.3rem; }
.toolbox-annotation-button:hover { background: var(--clu-dock-hover); }
/*
 * =========================================================
 * POSITION DU DOCK
 * =========================================================
 */

.toolbox-area {
  position: absolute;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: .5rem;

  left: 50%;
  bottom: .85rem;

  z-index: 30;

  width: calc(100% - 2rem);
  max-width: calc(100% - 2rem);

  transform: translateX(-50%);

  pointer-events: none;
}

/*
 * =========================================================
 * CAPSULE PRINCIPALE
 * =========================================================
 */

.editor-toolbox {
  position: relative;

  display: flex;
  flex-direction: row;
  align-items: center;

  gap: .2rem;

  width: max-content;
  max-width: 100%;

  margin: 0;

  padding: .45rem .55rem;

  overflow-x: auto;
  overflow-y: hidden;

  pointer-events: auto;

  /*
   * Dock en verre (esprit Dock macOS Tahoe) : clair en thème
   * clair, fumé en thème sombre (bloc non scopé en fin de fichier).
   */
  background:
    linear-gradient(
      180deg,
      var(--clu-dock-top) 0%,
      var(--clu-dock-bottom) 100%
    );

  -webkit-backdrop-filter:
    blur(28px)
    saturate(190%);

  backdrop-filter:
    blur(28px)
    saturate(190%);

  border:
    1px solid
    var(--clu-dock-border);

  border-radius: 1.6rem;

  box-shadow: var(--clu-dock-shadow);

  color: var(--clu-dock-color);

  scrollbar-width: thin;

  & > * {
    flex-shrink: 0;
  }
}


/* Wrappers purement structurels sur desktop : aucun changement visuel. */
.toolbox-module, .legacy-dock-stack {
  display: contents;
}


.editor-toolbox::before {
  content: '';

  position: absolute;

  top: 0;
  left: 1.2rem;
  right: 1.2rem;

  height: 1px;

  pointer-events: none;

  background:
    linear-gradient(
      90deg,
      transparent,
      var(--clu-dock-sheen),
      transparent
    );
}

/*
 * =========================================================
 * SÉPARATEUR |
 * =========================================================
 */

.toolbox-group-separator {
  display: flex;
  align-items: center;
  justify-content: center;

  align-self: stretch;

  padding: 0 .35rem;

  color: var(--clu-dock-separator);

  font-size: 1.25rem;
  font-weight: 300;
  line-height: 1;

  user-select: none;
}

/*
 * =========================================================
 * TOUS LES OUTILS ENFANTS
 * =========================================================
 */

.editor-toolbox :deep(.toolbox-item),
.editor-toolbox > .toolbox-item {
  min-width: 5rem;

  padding: .5rem .65rem;

  background: transparent !important;

  border-color: transparent !important;
  border-style: solid !important;
  border-width: 1px !important;

  border-radius: 1rem !important;

  color: inherit !important;

  box-shadow: none !important;

  transform: none !important;

  transition:
    background-color .16s ease,
    color .16s ease,
    border-color .16s ease !important;
}

/*
 * Survol léger dans le verre.
 */

.editor-toolbox :deep(.toolbox-item:hover),
.editor-toolbox > .toolbox-item:hover {
  background:
    var(--clu-dock-hover) !important;

  border-color:
    var(--clu-dock-hover-border) !important;

  box-shadow: none !important;

  transform: none !important;
}

/*
 * Taille du texte conservée.
 */

.editor-toolbox :deep(.toolbox-item span),
.editor-toolbox > .toolbox-item span {
  font-size: 1rem !important;

  line-height: 1.2;

  white-space: nowrap;

  color: inherit;

  user-select: none;
}

.editor-toolbox :deep(.toolbox-item i),
.editor-toolbox > .toolbox-item i {
  color: inherit;
}

/*
 * =========================================================
 * GROUPES INTERNES
 * =========================================================
 */

.editor-toolbox :deep(.toolbox-section),
.editor-toolbox :deep(.draggable-elements) {
  gap: .15rem;
}

/*
 * =========================================================
 * BOUTON SUPPRIMER
 * =========================================================
 */

.editor-toolbox :deep(.toolbox-item:has(.i-tabler-trash)) {
  color: var(--clu-dock-danger) !important;

  background:
    var(--clu-dock-danger-bg) !important;

  border-color:
    var(--clu-dock-danger-border) !important;
}

.editor-toolbox :deep(.toolbox-item:has(.i-tabler-trash):hover) {
  color: var(--clu-dock-danger-hover) !important;

  background:
    var(--clu-dock-danger-bg-hover) !important;

  border-color:
    var(--clu-dock-danger-border-hover) !important;
}

.editor-toolbox :deep(.toolbox-item:has(.i-tabler-trash).active) {
  color: white !important;

  background:
    rgb(220 38 38 / 90%) !important;

  border-color:
    rgb(248 113 113 / 75%) !important;
}

/*
 * =========================================================
 * PETITS ÉCRANS
 * =========================================================
 */

@media (max-width: 1024px) {
  .toolbox-area {
    bottom: .6rem;

    width: calc(100% - 1rem);
    max-width: calc(100% - 1rem);
  }

  .editor-toolbox {
    padding: .4rem .45rem;

    border-radius: 1.4rem;
  }
}


/* =========================================================
 * RESPONSIVE ÉDITEUR — TABLETTE / MOBILE
 *
 * Le plan conserve sa vraie échelle de données. On ne dézoome que
 * la surface de travail, afin que les exports restent identiques.
 * ========================================================= */
.editor-content {
  -webkit-overflow-scrolling: touch;
  overscroll-behavior: contain;
  scrollbar-gutter: stable;
}

@media (max-width: 1100px) {
  .editor-content {
    touch-action: pan-x pan-y;
  }

  .dead-zone {
    align-items: flex-start;
    justify-content: flex-start;

    padding: 1rem 1rem 8.5rem;
  }

  /*
   * Le dock appartient au viewport, pas au contenu scrollable du plan :
   * il reste donc disponible après un pan horizontal ou vertical.
   */
  .toolbox-area {
    position: fixed;

    left: 50%;
    right: auto;
    bottom: calc(2.9rem + env(safe-area-inset-bottom));

    width: fit-content;
    max-width: calc(100vw - 1rem);

    transform: translateX(-50%);

    z-index: 90;
    overscroll-behavior: none;
  }

  .editor-toolbox {
    width: fit-content;
    max-width: calc(100vw - .75rem);

    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: .2rem;

    margin-inline: auto;
    padding: .3rem .34rem;

    overflow: visible;

    /*
     * Mobile / tablette : un seul dock continu en deux rangées.
     * Les modules ne portent plus chacun leur propre carte visuelle.
     */
    background:
      linear-gradient(
        180deg,
        var(--clu-dock-top-solid) 0%,
        var(--clu-dock-bottom-solid) 100%
      );

    -webkit-backdrop-filter: blur(24px) saturate(180%);
    backdrop-filter: blur(24px) saturate(180%);

    border: 1px solid var(--clu-dock-border);
    border-radius: 1.15rem;

    box-shadow: var(--clu-dock-shadow);
  }

  .editor-toolbox::before {
    display: none;
  }

  /*
   * Deux modules horizontaux indépendants. Les vrais conteneurs Sortable
   * restent les .toolbox-section internes, donc le drag tactile reste intact.
   */
  .toolbox-module {
    display: flex;
    flex-direction: row;
    align-items: stretch;
    justify-content: center;

    width: fit-content;
    max-width: 100%;
    padding: 0;

    background: transparent;
    border: 0;
    border-radius: 0;
    box-shadow: none;
    -webkit-backdrop-filter: none;
    backdrop-filter: none;
  }

  .toolbox-module-content {
    gap: .18rem;
  }

  .editor-toolbox :deep(.toolbox-section),
  .editor-toolbox :deep(.draggable-elements) {
    display: flex !important;
    flex-flow: row nowrap;
    align-items: stretch;
    justify-content: center;
    gap: .16rem !important;

    width: fit-content;
    max-width: 100%;
  }

  .editor-toolbox,
  .editor-toolbox :deep(.toolbox-item) {
    touch-action: none;
  }

  /* Les éléments déjà présents dans le plan restent eux aussi déplaçables. */
  .editor-content :deep(.branch-element-handle) {
    touch-action: none;
    -webkit-user-select: none;
    user-select: none;
  }

  .toolbox-group-separator,
  .editor-toolbox > .flex-grow {
    display: none !important;
  }

  .editor-toolbox :deep(.toolbox-item),
  .editor-toolbox > .toolbox-item {
    min-width: 4.55rem !important;
    min-height: 3.35rem;

    padding: .38rem .28rem !important;

    display: flex;
    align-items: center;
    justify-content: center;

    border-radius: .75rem !important;

    touch-action: none;
    -webkit-user-select: none;
    user-select: none;
    -webkit-touch-callout: none;
  }

  .editor-toolbox :deep(.toolbox-item span),
  .editor-toolbox > .toolbox-item span {
    max-width: 4.8rem;

    font-size: .67rem !important;
    line-height: 1.08;

    white-space: normal;
    text-align: center;
    overflow-wrap: anywhere;
  }

  .editor-toolbox :deep(.toolbox-item i),
  .editor-toolbox > .toolbox-item i {
    font-size: 1rem;
  }
}

@media (max-width: 720px) {
  .map-editor {
    border-radius: 0;
  }

  .dead-zone {
    padding: .55rem .55rem 9.5rem;
  }

  .toolbox-area {
    left: 50%;
    right: auto;
    bottom: calc(3.15rem + env(safe-area-inset-bottom));

    width: fit-content;
    max-width: calc(100vw - 1rem);

    transform: translateX(-50%);
  }

  .editor-toolbox {
    width: fit-content;
    max-width: calc(100vw - .55rem);
    gap: .18rem;
    padding: .26rem .26rem .3rem;
    border-radius: .9rem;
  }

  .toolbox-module {
    max-width: 100%;
    padding: 0;
  }

  .toolbox-module-content {
    gap: .14rem;
  }

  .editor-toolbox :deep(.toolbox-section),
  .editor-toolbox :deep(.draggable-elements) {
    gap: .1rem !important;
  }

  .editor-toolbox :deep(.toolbox-item),
  .editor-toolbox > .toolbox-item {
    min-width: 3.72rem !important;
    min-height: 3.05rem;
    padding: .3rem .16rem !important;
  }

  .editor-toolbox :deep(.toolbox-item span),
  .editor-toolbox > .toolbox-item span {
    max-width: 3.95rem;
    font-size: .64rem !important;
    line-height: 1.1;
  }
}

@media (max-width: 390px) {
  .editor-toolbox :deep(.toolbox-item),
  .editor-toolbox > .toolbox-item {
    min-width: 3.48rem !important;
  }

  .editor-toolbox :deep(.toolbox-item span),
  .editor-toolbox > .toolbox-item span {
    max-width: 3.62rem;
    font-size: .6rem !important;
  }
}

/* Téléphone paysage : plan encore plus compact, dock sur deux lignes courtes. */
@media (max-height: 560px) and (orientation: landscape) and (max-width: 1000px) {
  .dead-zone {
    padding-bottom: 6.5rem;
  }

  .editor-toolbox :deep(.toolbox-item),
  .editor-toolbox > .toolbox-item {
    min-height: 2.45rem;
  }
}


</style>

<style scoped>
.editor-view-controls {
  position: absolute;
  z-index: 125;
  top: 14px;
  right: 14px;
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 5px 8px;
  border-radius: 13px;
  background: rgba(34, 36, 42, .92);
  color: #fff;
  box-shadow: 0 10px 24px rgba(0,0,0,.18);
  font: 650 13px/1.3 system-ui, sans-serif;
}
.editor-view-controls button { background: transparent; color: inherit; padding: 6px 8px; border: 0; border-radius: 8px; cursor: pointer; font: inherit; }
.editor-view-controls button:hover, .editor-view-controls button:focus-visible { background: rgba(255,255,255,.16); outline: none; }
.editor-view-percentage { min-width: 46px; text-align: center; font-variant-numeric: tabular-nums; }
.editor-zoom-space { display: inline-block; flex: none; position: relative; width: max-content; height: max-content; }
.editor-zoom-transform { display: inline-block; width: max-content; max-width: none; transform-origin: top left; }
/* Surface native : aucune transformation de la géométrie de l’éditeur. */
.placed-path-layer{position:absolute;width:0;height:0;overflow:visible;pointer-events:none;z-index:5}
.free-drawing .editor-content{overflow:hidden}
.editor-map-surface { display: inline-block; width: max-content; max-width: none; vertical-align: top; }
.editor-map-surface.is-preview-mode {
  display: inline-block;
  position: relative;
  width: max-content;
  max-width: none;
  vertical-align: top;
}
</style>

<style scoped>
.free-edit-hint{position:absolute;z-index:40;bottom:12px;left:50%;transform:translateX(-50%);display:flex;align-items:center;gap:12px;padding:8px 12px;background:var(--p-content-background,#222);color:var(--p-text-color,#eee);border:1px solid var(--p-content-border-color,#555);border-radius:10px;font:12px/1.4 system-ui,sans-serif;max-width:70%;}.free-edit-hint button{padding:4px 8px;white-space:nowrap;border-radius:6px;border:1px solid var(--p-content-border-color,#555);cursor:pointer}.placed-path-layer{font-size:var(--font-size);font-family:var(--map-font-family,'Parisine Ptf',sans-serif)}
</style>

<style>.editor-map-surface{position:relative}.editor-map-surface .section-ghost.toolbox-item,.editor-map-surface .branch-element-ghost.toolbox-item{opacity:0!important}</style>

<style>.native-preview-bank{position:fixed;left:0;top:0;width:1px;height:1px;opacity:0;pointer-events:none;overflow:visible;z-index:-1}</style>

<style>.editor-zoom-transform{position:relative}.placement-source-hidden{opacity:0}.placement-viewport{position:absolute;inset:0;z-index:20;overflow:hidden;pointer-events:none;contain:layout paint}.placement-viewport *{pointer-events:none!important}</style>

<style>
.clu-inline-stop{position:fixed!important;transform:translate(-50%,-50%);display:grid!important;place-items:center;width:1em;height:1em;pointer-events:none!important;z-index:2147483000;opacity:1!important;visibility:visible!important;isolation:isolate;border-radius:50%}
.clu-stop-preview-halo{position:absolute;inset:-5px;border:2px dashed #2879d2;outline:2px solid rgba(255,255,255,.95);background:rgba(255,255,255,.72);border-radius:50%;z-index:-1;box-shadow:0 0 4px 1px #173c6655}
.clu-inline-stop>.dot-wrapper{z-index:1;opacity:.95}
.clu-inline-stop *{pointer-events:none!important}
</style>

<style scoped>
.editor-crop-body{display:contents}.editor-crop-body.is-clipped{display:block;position:absolute;left:0;overflow:hidden;background:white}
.editor-cropped-paper{background:#fff;overflow:hidden!important;overflow-clip-margin:0!important}
.editor-crop-mask,.editor-crop-identity{position:absolute;overflow:hidden;pointer-events:none;background:#fff;z-index:10}
.editor-crop-identity-source{position:relative;transform-origin:top left;overflow:hidden}
</style>
