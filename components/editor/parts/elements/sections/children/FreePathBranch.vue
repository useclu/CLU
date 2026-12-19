<script setup lang="ts">
import { trackDash } from '~/core/schematic/visual-options'
import { computed, inject, nextTick, onBeforeUnmount, onMounted, ref, watch, type Ref } from 'vue'
import { v4 as uuidv4 } from 'uuid'
import { useDraggable, type DraggableEvent } from 'vue-draggable-plus'
import useElementGrabbing from '~/composables/useElementGrabbing'
import { attachNativeSection, branchContent, nativeElementType, removeEmptyAttachedSections, subtreeIds, type NativeElement } from '~/core/schematic/nativeBranch'
import { railAt, dragPoint } from '~/core/schematic/dropRail'
import AnchoredSection from './AnchoredSection.vue'
import { useProject } from '~/stores/useProject'
import useCluPreviewMode from '~/composables/useCluPreviewMode'
import { nearestFraction, pathBounds, pathD, pointAt, projectSegment, samplePath, snapPoint, stationFraction, placeBranchElement, pruneBranchPositions, detachRemovedAnchors, type PathPoint } from '~/core/schematic/freePath'
import BranchElement from '../../branch/BranchElement.vue'
import { readRequestedAnchors, resolvePlacedPoints, type PathAnchor } from '~/core/schematic/freePathPlacement'
import { floatingElementDragImage } from '~/utils/elementDragImage'
const branch=defineModel<Branch>({required:true})
const props=defineProps<{placed?:boolean}>()
const emit=defineEmits<{properties:[]}>()
const actions=inject<{editingFreeId:Ref<string|null>;redrawId:Ref<string|null>;thickness:Ref<number>;finish:()=>void;edit:(id:string)=>void}>('clu-free-path-actions')
const copyAcross=inject<((id:string,p:{x:number;y:number})=>boolean)|null>('clu-cross-project-copy',null)
const removeElement=inject<((id:string)=>void)|null>('clu-classic-remove-element',null)
const editing=computed(()=>actions?.editingFreeId.value===branch.value.id)
const isRedrawing=computed(()=>actions?.redrawId.value===branch.value.id)

const placement=inject<{paper:Ref<HTMLElement|null>;zoom:Ref<number>;dragging?:Ref<boolean>;reportBounds?:(id:string,bounds:ReturnType<typeof pathBounds>|null)=>void}>('clu-free-placement')
const anchorPoints=ref<PathAnchor[]>([])
let anchorObserver:ResizeObserver|undefined,anchorMutations:MutationObserver|undefined,anchorFrame=0
function updateAnchors(){anchorFrame=0;const paper=placement?.paper.value;if(!props.placed||!paper||!model.value.placement||placement?.dragging?.value)return;const ids=[model.value.placement.startId,model.value.placement.endId];const next=readRequestedAnchors(paper,placement!.zoom.value,ids);if(JSON.stringify(next)!==JSON.stringify(anchorPoints.value))anchorPoints.value=next;scheduleVisualBounds()}
function scheduleAnchors(){if(!anchorFrame)anchorFrame=requestAnimationFrame(updateAnchors)}
function observeAnchors(){anchorObserver?.disconnect();anchorMutations?.disconnect();const paper=placement?.paper.value;if(!props.placed||!paper)return;anchorObserver=new ResizeObserver(scheduleAnchors);anchorObserver.observe(paper);anchorMutations=new MutationObserver(scheduleAnchors);anchorMutations.observe(paper.parentElement??paper,{subtree:true,attributes:true,childList:true,characterData:true});scheduleAnchors()}

const project=useProject(), {isPreviewing}=useCluPreviewMode()
const model=computed(()=>branch.value.$branch.freePath!)
const svg=ref<SVGSVGElement|null>(null), root=ref<HTMLElement|null>(null), hovering=ref(false)
const resolvedPoints=computed(()=>resolvePlacedPoints(model.value.points,model.value.placement,anchorPoints.value))
const geometry=computed(()=>samplePath(resolvedPoints.value,model.value.rounding,model.value.closed))
const bounds=computed(()=>pathBounds(resolvedPoints.value))
// Include the actual native children, not only the rail, in paper-fit calculations.
let visualFrame=0, visualObserver:ResizeObserver|undefined,visualMutations:MutationObserver|undefined
function reportVisualBounds(){visualFrame=0;if(!props.placed||placement?.dragging?.value)return;const b=bounds.value,container=root.value;let x1=b.left,y1=b.top,x2=b.left+b.width,y2=b.top+b.height;if(container){const rect=container.getBoundingClientRect(),scale=rect.width/container.offsetWidth||1;for(const el of container.querySelectorAll<HTMLElement>('.native-anchored-content,.free-stop-content,.native-anchored-content .fork-svg,.native-anchored-content .loop svg')){const d=el.getBoundingClientRect();if(!d.width||!d.height)continue;x1=Math.min(x1,left.value+(d.left-rect.left)/scale);y1=Math.min(y1,top.value+(d.top-rect.top)/scale);x2=Math.max(x2,left.value+(d.right-rect.left)/scale);y2=Math.max(y2,top.value+(d.bottom-rect.top)/scale)}}placement?.reportBounds?.(branch.value.id,{left:x1,top:y1,width:x2-x1,height:y2-y1})}
function scheduleVisualBounds(){if(!visualFrame)visualFrame=requestAnimationFrame(reportVisualBounds)}
watch(bounds,scheduleVisualBounds);watch(()=>placement?.dragging?.value,value=>{if(!value){scheduleAnchors();scheduleVisualBounds()}})
onMounted(()=>{if(root.value){visualObserver=new ResizeObserver(scheduleVisualBounds);visualObserver.observe(root.value);visualMutations=new MutationObserver(scheduleVisualBounds);visualMutations.observe(root.value,{subtree:true,childList:true,attributes:true,characterData:true})}scheduleVisualBounds()});onBeforeUnmount(()=>{visualObserver?.disconnect();visualMutations?.disconnect();if(visualFrame)cancelAnimationFrame(visualFrame);placement?.reportBounds?.(branch.value.id,null)})
const pad=75
const width=computed(()=>Math.max(200,bounds.value.width+pad*2)),height=computed(()=>Math.max(160,bounds.value.height+pad*2))
const left=computed(()=>bounds.value.left-pad),top=computed(()=>bounds.value.top-pad)
const elements=computed({get:()=>branch.value.$branch.elements,set:(value:BranchElement[])=>{branch.value.$branch.elements=value}})
const sections=computed(()=>branch.value.$branch.sections??[])
const sectionPositions=computed(()=>sections.value.map(s=>pointAt(displayGeometry.value,s.$lineSection.anchorFraction??0)))
const dragRoot=ref<HTMLElement|null>(null), draggingType=ref<string|null>(null)
const {grab,release}=useElementGrabbing(e=>{draggingType.value=e.type})
const lastPointer=ref<PathPoint|null>(null), dropFraction=ref<number|null>(null)
let originalOrder:string[]=[]
function hitFor(p:PathPoint){return railAt(root.value?.closest('.editor-map-surface')??null,p)}
function trackPointer(e:MouseEvent|TouchEvent){if(!draggingType.value||!svg.value)return;const pt=dragPoint(e);if(!pt)return;lastPointer.value=pt;const hit=hitFor(pt);const active=hit?.kind==='free'&&hit.id===branch.value.id;dropFraction.value=active?nearestFraction(displayGeometry.value,local({clientX:pt.x,clientY:pt.y})):null
 // Update synchronously, before Sortable handles the same dragover event.
 if(dragRoot.value)dragRoot.value.dataset.dropTarget=active?'yes':'no'
}
function coordinates(e:DraggableEvent<NativeElement>):PathPoint|null {const ev=e.originalEvent as MouseEvent|TouchEvent|undefined;const p=ev&&('touches' in ev?(ev.changedTouches[0]??ev.touches[0]):ev);return p&&Number.isFinite(p.clientX)&&Number.isFinite(p.clientY)?{x:p.clientX,y:p.clientY}:lastPointer.value}
function fractionFor(e:DraggableEvent<NativeElement>){if(dropFraction.value!==null)return dropFraction.value;const p=lastPointer.value??coordinates(e);if(p&&svg.value)return nearestFraction(displayGeometry.value,local({clientX:p.x,clientY:p.y}));return dropFraction.value??.5}
function onDragStart(e:DraggableEvent<NativeElement>){originalOrder=elements.value.map(e=>e.id);grab(nativeElementType(e.data))}
function onDragAdd(e:DraggableEvent<NativeElement>){const item=e.clonedData??e.data;if(!item)return;if(dropFraction.value===null&&e.pullMode==='clone'){const index=elements.value.findIndex(x=>x.id===item.id);if(index>=0)elements.value.splice(index,1);return}const f=fractionFor(e);const previous=elements.value.filter(x=>x.id!==item.id).map(x=>x.id);
 // Both groups use the original native constructors; a structural item remains a real section element.
 if(branchContent(item)){placeBranchElement(model.value,elements.value,item.id,f,previous)}else{
   const index=elements.value.findIndex(x=>x.id===item.id);if(index>=0)elements.value.splice(index,1);
   attachNativeSection(branch.value,item as LineElement,f,uuidv4);
 }
 pruneBranchPositions(model.value,elements.value);dropFraction.value=null
}
function finishPreviewedTool(e:Event){const {point,item}=(e as CustomEvent<{point:PathPoint;item:NativeElement}>).detail;if(!item||!svg.value)return;const hit=hitFor(point);if(hit?.kind!=='free'||hit.id!==branch.value.id)return;const f=nearestFraction(displayGeometry.value,local({clientX:point.x,clientY:point.y}));if(branchContent(item)){if(!elements.value.some(v=>v.id===item.id)){const previous=elements.value.map(v=>v.id);elements.value.push(item);placeBranchElement(model.value,elements.value,item.id,f,previous)}}else{attachNativeSection(branch.value,item as LineElement,f,uuidv4)}e.preventDefault();dropFraction.value=null}

function onDragRemove(e:DraggableEvent<NativeElement>){const item=e.data;if(item&&!elements.value.some(x=>x.id===item.id)){delete model.value.positions[item.id];if(e.to?.classList.contains('receiver'))detachRemovedAnchors(project.line.topology,subtreeIds(item))}}
function onDragEnd(e:DraggableEvent<NativeElement>){const item=e.data;if(e.to===dragRoot.value&&item&&elements.value.some(x=>x.id===item.id)){if(dropFraction.value!==null)placeBranchElement(model.value,elements.value,item.id,dropFraction.value,originalOrder);else elements.value.sort((a,b)=>originalOrder.indexOf(a.id)-originalOrder.indexOf(b.id))}pruneBranchPositions(model.value,elements.value);dropFraction.value=null;release();removeEmptyAttachedSections(project.line.topology)}
// Geometry changes the placement of list entries, never their native type or their drag group.
useDraggable(dragRoot,elements,{group:{name:'branchElements',put:(to,from,_el,ev)=>{if(to.el.closest('[data-clu-layer-locked],[data-clu-layer-hidden]')||to.el.closest('[data-project-session]')!==from.el.closest('[data-project-session]'))return false;const groups=['branchElements','sectionElements'];const name=from.options.group?.name;const p=dragPoint(ev)??lastPointer.value;const hit=p&&hitFor(p);return groups.includes(name??'')&&(!from.el.contains(to.el))&&hit?.kind==='free'&&hit.id===branch.value.id}},revertOnSpill:true,draggable:'.free-stop-anchor',handle:'.branch-element-handle',animation:0,swapThreshold:.75,ghostClass:'branch-element-ghost',onMove:e=>!e.related?.closest('[data-clu-layer-locked],[data-clu-layer-hidden]')&&!e.to?.closest('[data-clu-layer-locked],[data-clu-layer-hidden]'),onStart:onDragStart,onAdd:onDragAdd,onRemove:onDragRemove,onEnd:onDragEnd})
const events=['dragover','mousemove','pointermove','touchmove'] as const
onMounted(()=>events.forEach(name=>window.addEventListener(name,trackPointer as EventListener,{passive:true,capture:true})));onBeforeUnmount(()=>events.forEach(name=>window.removeEventListener(name,trackPointer as EventListener,true)))
watch(draggingType,value=>{if(!value){dropFraction.value=null;lastPointer.value=null;if(dragRoot.value)delete dragRoot.value.dataset.dropTarget}})

const positions=computed(()=>elements.value.map(e=>{const f=stationFraction(model.value,elements.value.map(e=>e.id),e.id),p=pointAt(displayGeometry.value,f);const a=pointAt(displayGeometry.value,Math.max(0,f-.005)),b=pointAt(displayGeometry.value,Math.min(1,f+.005));return {id:e.id,p,angle:('$oneWayLoop' in e||'$areaSeparator' in e||'$loop' in e)?Math.atan2(b.y-a.y,b.x-a.x)*180/Math.PI:0}}))
const color=computed(()=>project.line.color||'#000000')
const thickness=computed(()=>actions?.thickness.value??Math.max(4,(Number.parseFloat(project.line.lineThickness??'0.375')||.375)*32))
const offsets=ref<Record<string,{x:number;y:number}>>({})
let observer:ResizeObserver|undefined
function alignStops(){const container=root.value;if(!container)return;const scale=container.getBoundingClientRect().width/container.offsetWidth||1;const out:Record<string,{x:number;y:number}>={};for(const holder of container.querySelectorAll<HTMLElement>(':scope > .native-geometry-drag > .free-stop-anchor')){const dot=holder.querySelector<HTMLElement>('.dot .branch-element-handle')??holder.querySelector<HTMLElement>('.branch-element-handle');if(!dot)continue;if(holder.querySelector('.one-way-loop-wrapper')){const el=holder.querySelector<HTMLElement>('.one-way-loop-wrapper')!;out[holder.dataset.anchor!]={x:el.offsetWidth/2,y:el.offsetHeight/2};continue}if(holder.querySelector('.area-separator-wrapper,.branch-loop-wrapper')){const el=holder.querySelector<HTMLElement>('.area-separator-wrapper,.branch-loop-wrapper')!;out[holder.dataset.anchor!]={x:el.offsetWidth/2,y:el.offsetHeight/2};continue}const a=holder.querySelector<HTMLElement>('.free-stop-content')!.getBoundingClientRect(),d=dot.getBoundingClientRect();out[holder.dataset.anchor!]={x:(d.left+d.width/2-a.left)/scale,y:(d.top+d.height/2-a.top)/scale}}if(JSON.stringify(out)!==JSON.stringify(offsets.value))offsets.value=out}
function observe(){observer?.disconnect();if(root.value&&typeof ResizeObserver!=='undefined'){observer=new ResizeObserver(alignStops);for(const el of root.value.querySelectorAll('.free-stop-anchor,.free-stop-anchor .names,.free-stop-anchor .dot'))observer.observe(el)}alignStops()}
onMounted(()=>nextTick(()=>{observe();observeAnchors()}));watch(()=>[placement?.paper.value,props.placed],()=>nextTick(observeAnchors));watch(()=>placement?.zoom.value,scheduleAnchors);watch(()=>model.value.placement,scheduleAnchors,{deep:true});onBeforeUnmount(()=>{anchorObserver?.disconnect();anchorMutations?.disconnect();if(anchorFrame)cancelAnimationFrame(anchorFrame)});watch(()=>elements.value.map(e=>e.id).join(','),()=>nextTick(observe));watch(()=>JSON.stringify(elements.value),()=>nextTick(alignStops));onBeforeUnmount(()=>observer?.disconnect())
function local(e:{clientX:number;clientY:number}):PathPoint{const r=svg.value!.getBoundingClientRect();return{x:left.value+(e.clientX-r.left)*width.value/r.width,y:top.value+(e.clientY-r.top)*height.value/r.height}}
const railDragging=ref(false), overTrash=ref(false)
let railGesture:{id:number;x:number;y:number;target:SVGElement;trash:HTMLElement|null}|null=null
let railImage:ReturnType<typeof floatingElementDragImage>|null=null
let suppressRailClick=false
function railDown(e:PointerEvent){if(e.button!==0||editing.value||!removeElement)return;railGesture={id:e.pointerId,x:e.clientX,y:e.clientY,target:e.currentTarget as SVGElement,trash:(root.value?.closest('.classic-canvas')??root.value?.closest('.map-editor'))?.querySelector<HTMLElement>('.classic-detached-trash')??null};railGesture.target.setPointerCapture(e.pointerId)}
function railMove(e:PointerEvent){const g=railGesture;if(!g||g.id!==e.pointerId)return;if(!railDragging.value&&Math.hypot(e.clientX-g.x,e.clientY-g.y)<5)return;if(!railDragging.value&&root.value){try{railImage=floatingElementDragImage(root.value,{x:g.x,y:g.y})}catch{}}railDragging.value=true;railImage?.move({x:e.clientX,y:e.clientY});const b=g.trash?.getBoundingClientRect();overTrash.value=!!b&&e.clientX>=b.left&&e.clientX<=b.right&&e.clientY>=b.top&&e.clientY<=b.bottom;g.trash?.classList.toggle('free-rail-trash-hover',overTrash.value)}
function railCancel(){railImage?.remove();railImage=null;railGesture?.trash?.classList.remove('free-rail-trash-hover');railGesture=null;railDragging.value=false;overTrash.value=false}
function railUp(e:PointerEvent){if(!railGesture||railGesture.id!==e.pointerId)return;railMove(e);const remove=railDragging.value&&overTrash.value;suppressRailClick=railDragging.value;railCancel();if(remove)removeElement?.(branch.value.id);else if(suppressRailClick)copyAcross?.(branch.value.id,{x:e.clientX,y:e.clientY})}
function clickPath(event:MouseEvent){if(suppressRailClick){suppressRailClick=false;return}if(!editing.value)event.stopPropagation()}
function doubleClickPath(e:MouseEvent){if(suppressRailClick)return;if(editing.value){insertNode(e);return}emit('properties')}
function insertNode(e:MouseEvent){const points=resolvedPoints.value;const p=local(e);let nearest=Infinity,index=0,point:PathPoint|undefined;const count=model.value.closed?points.length:points.length-1;for(let i=0;i<count;i++){const q=projectSegment(p,points[i],points[(i+1)%points.length]);if(q.distance<nearest){nearest=q.distance;index=i+1;point=q.point}}if(point&&points.every(v=>Math.hypot(v.x-point!.x,v.y-point!.y)>5)){const next=points.map(v=>({...v}));next.splice(index,0,point);model.value.points=next}}
function anchoredNode(i:number){return !!(model.value.placement?.startId&&i===0||model.value.placement?.endId&&i===model.value.points.length-1)}
function removeNode(e:MouseEvent,i:number){if(!editing.value||anchoredNode(i)||model.value.points.length<=(model.value.closed?3:2))return;model.value.points=resolvedPoints.value.filter((_,j)=>i!==j).map(p=>({...p}))}

let drag:{index:number;left:number;top:number;width:number;height:number;rect:DOMRect;point:PathPoint}|null=null
const draft=ref<PathPoint[]|null>(null)
const displayGeometry=computed(()=>samplePath(draft.value??resolvedPoints.value,model.value.rounding,model.value.closed))
function start(e:PointerEvent,i:number){if(e.button!==0||!svg.value||!editing.value||anchoredNode(i))return;const target=e.currentTarget as SVGElement;target.setPointerCapture(e.pointerId);drag={index:i,left:left.value,top:top.value,width:width.value,height:height.value,rect:svg.value.getBoundingClientRect(),point:model.value.points[i]};draft.value=resolvedPoints.value.map(p=>({...p}));e.preventDefault()}
function move(e:PointerEvent){if(!drag||!draft.value)return;let p={x:drag.left+(e.clientX-drag.rect.left)*drag.width/drag.rect.width,y:drag.top+(e.clientY-drag.rect.top)*drag.height/drag.rect.height};const prev=draft.value[drag.index-1];if((model.value.snap||e.shiftKey)&&prev)p=snapPoint(prev,p);draft.value[drag.index]=p}
function end(){if(drag&&draft.value)model.value.points=draft.value.map(p=>({...p}));drag=null;draft.value=null}
function cancel(){drag=null;draft.value=null}
function cancelRailKey(e:KeyboardEvent){if(e.key==='Escape'&&railGesture){suppressRailClick=true;railCancel()}}
onMounted(()=>{window.addEventListener('keydown',cancelRailKey);window.addEventListener('blur',railCancel)});onBeforeUnmount(()=>{window.removeEventListener('keydown',cancelRailKey);window.removeEventListener('blur',railCancel);railCancel()})
</script>
<template>
  <div ref="root" class="free-path-branch branch-wrapper" :data-branch-id="branch.id" :class="{'placed-path':placed,'free-path-redrawing':isRedrawing,'free-path-placing':!!draggingType,'rail-dragging':railDragging}" :style="{width:width+'px',height:height+'px',...(placed?{left:left+'px',top:top+'px'}:{})}" @mouseenter="hovering=true" @mouseleave="hovering=false" @clu-native-tool-drop="finishPreviewedTool">
    <button v-if="!isPreviewing && hovering && !isRedrawing" @click.stop="emit('properties')" type="button" class="free-path-properties export-hide" title="Propriétés du tracé libre" aria-label="Propriétés du tracé libre"><i class="i-tabler-settings"/></button>
    <div ref="dragRoot" class="native-geometry-drag" :class="{'geometry-drop-active':!!draggingType}">
      <div v-for="(entry,i) in positions" :key="entry.id" class="free-stop-anchor" :data-anchor="entry.id" :data-id="entry.id" :style="{left:(entry.p.x-left)+'px',top:(entry.p.y-top)+'px',transform:entry.angle?`rotate(${entry.angle}deg)`:undefined,transformOrigin:'0 0'}" @click.stop @dblclick.stop><div class="free-stop-content" :style="{transform:`translate(${-((offsets[entry.id]?.x)??0)}px,${-((offsets[entry.id]?.y)??0)}px)`}"><BranchElement v-model="elements[i]" :data-id="entry.id" :reverse="branch.$branch.invertedElements" :branch="branch"/></div></div>
    <svg ref="svg" class="free-path-svg" :viewBox="`${left} ${top} ${width} ${height}`" :width="width" :height="height">
      <path class="free-path-rail clu-print-rail" :d="pathD(displayGeometry)" :stroke="overTrash?'#dc5555':color" :stroke-width="thickness" stroke-linejoin="round" stroke-linecap="round" fill="none" :stroke-dasharray="trackDash(project.line.lineStyle)"/>
      <path class="clu-print-rail" v-if="['STRIPED','DOUBLE','HOLLOW'].includes(project.line.lineStyle??'')" :d="pathD(displayGeometry)" stroke="white" :opacity="project.line.lineStyle==='STRIPED'?.5:1" :stroke-width="thickness*(project.line.lineStyle==='DOUBLE'?.35:project.line.lineStyle==='HOLLOW'?.68:1/3)" fill="none" stroke-linejoin="round" stroke-linecap="round" pointer-events="none"/>
      <path v-if="!isPreviewing && !isRedrawing" class="free-path-hit export-hide" :d="pathD(displayGeometry)" fill="none" stroke="transparent" :stroke-width="Math.max(thickness+4,20/(placement?.zoom.value||1))" @pointerdown.stop="railDown" @pointermove="railMove" @pointerup="railUp" @pointercancel="railCancel" @lostpointercapture="railCancel" @click.stop="clickPath" @dblclick.stop.prevent="doubleClickPath"><title>{{editing?'Double-cliquez pour insérer un point':'Tracé libre — glissez vers Supprimer ou double-cliquez pour les propriétés'}}</title></path>
      <g v-if="!isPreviewing && (editing||draft) && !isRedrawing" class="export-hide"><rect v-for="(p,i) in (draft??resolvedPoints)" :key="i" class="free-path-node" :x="p.x-5" :y="p.y-5" width="10" height="10" rx="2" :fill="anchoredNode(i)?'#4c86ca':'white'" stroke="#4c86ca" stroke-width="1.5" @contextmenu.stop.prevent="removeNode($event,i)" @pointerdown.stop="start($event,i)" @pointermove.stop="move" @pointerup.stop="end" @pointercancel.stop="cancel" @click.stop><title>{{anchoredNode(i)?'Point rattaché à une station':'Glisser pour déplacer ; Clic droit pour supprimer'}}</title></rect></g>

    </svg>
    </div>
    <AnchoredSection v-for="(section,i) in sections" :key="section.id" v-model="sections[i]" :x="sectionPositions[i].x-left" :y="sectionPositions[i].y-top" :zoom="placement?.zoom.value??1" />

  </div>
</template>
<style scoped>
.free-path-branch{position:relative;flex:0 0 auto;overflow:visible;min-width:0;min-height:0;display:block}.placed-path.free-path-branch{position:absolute;pointer-events:none}.placed-path .free-path-svg{pointer-events:none}.placed-path .free-path-hit,.placed-path .free-path-node,.placed-path .free-path-properties{pointer-events:auto}.free-path-svg{position:absolute;inset:0;overflow:visible}.free-path-properties{position:absolute;top:3px;left:3px;z-index:4;background:#fff;border:1px solid #a8a8a8;border-radius:5px;padding:5px;color:#555;cursor:pointer;font-size:16px}.free-path-hit{cursor:crosshair}.free-path-node{cursor:move;touch-action:none}.free-stop-anchor{position:absolute;width:max-content;height:max-content;z-index:3;pointer-events:none}.free-stop-content{pointer-events:auto;width:max-content;position:relative}.free-stop-content :deep(.stop-wrapper){margin:0!important}.free-stop-content :deep(.stop-wrapper .dot){cursor:pointer}
</style>

<style scoped>.free-path-redrawing{opacity:.22;pointer-events:none!important}.free-path-redrawing .free-stop-content{pointer-events:none!important}.free-path-placing .free-path-properties{display:none}</style>

<style scoped>
.native-geometry-drag{position:absolute;inset:0;pointer-events:none;overflow:visible}.native-geometry-drag .free-path-hit{pointer-events:stroke;cursor:pointer}.native-geometry-drag .free-stop-content{pointer-events:auto}.native-geometry-drag .free-stop-content :deep(.branch-element-handle){cursor:grab}.native-geometry-drag .free-stop-content :deep(.branch-element-handle:active){cursor:grabbing}.geometry-drop-active .free-path-hit{cursor:copy}.free-path-redrawing .native-geometry-drag{pointer-events:none}.free-path-redrawing .native-geometry-drag :deep(*){pointer-events:none!important}
</style>

<style scoped>.geometry-drop-active .free-stop-content :deep(.names){pointer-events:none!important}.geometry-drop-active .free-stop-content :deep(.names *){pointer-events:none!important}</style>

<style scoped>.native-geometry-drag.geometry-drop-active[data-drop-target="no"] .free-path-hit,.native-geometry-drag.geometry-drop-active[data-drop-target="no"] .free-stop-content{pointer-events:none!important}.free-path-hit{touch-action:none;cursor:grab!important}.rail-dragging .free-path-hit{cursor:grabbing!important}</style>
