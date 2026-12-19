<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, provide, reactive, ref, shallowRef, watch, onErrorCaptured } from 'vue'
import { v4 as uuidv4 } from 'uuid'
import { PlacementProjectKey, useProject } from '~/stores/useProject'
import { copyPlacement, simulateRailPlacement, type PlacementIntent } from '~/core/schematic/placementSimulation'
import { findNativeSlot } from '~/core/schematic/nativeBranch'
import { collectPlacedPaths, placedPathPadding } from '~/core/schematic/placedPathPadding'
import { pathBounds } from '~/core/schematic/freePath'
import { LineContextKey } from '~/utils/symbols'
import { getMapFontCssFamily } from '~/utils/mapFonts'
import LineCanvas from './LineCanvas.vue'
const props=defineProps<{source:Line;intent:PlacementIntent;zoom:number;baseSize:number;padding:{left:number;top:number;right:number;bottom:number};version:string|null;presetBased:boolean;hiddenIds?:Set<string>|null;lockedIds?:Set<string>|null;token:number;layoutFor:(draft:HTMLElement)=>{left:number;top:number;zoom:number;scale:number}}>()
const emit=defineEmits<{ready:[number,LineSection[]];failed:[number]}>()
const line=reactive(copyPlacement(props.source))
// All consumers of useProject within this subtree see the isolated draft.
// No Pinia persistence plugin, history watcher or safety backup is installed.
const isolated=reactive({line:ref(line),version:ref(props.version),presetBased:ref(props.presetBased),outdated:ref(false)}) as unknown as ReturnType<typeof useProject>
provide(PlacementProjectKey,isolated)
provide('clu-placement-simulation',true)
provide('clu-classic-selected-ids',ref<string[]>([]))
provide('clu-classic-inspector',ref(null))
provide('clu-classic-branch-inspector',ref(null))
provide('clu-classic-select-stop',null)
provide('clu-classic-select-branch',null)
provide('clu-classic-open-stop',null)
provide('clu-classic-remove-element',null)
provide('editorMapBaseSize',computed(()=>props.baseSize))
provide<LineContext>(LineContextKey,{color:computed(()=>line.color??'#000000'),lineThickness:computed(()=>Number.parseFloat(line.lineThickness??'1')||1),lineStyle:computed(()=>line.lineStyle??'PLAIN'),dotsColorPolicy:computed(()=>line.dotsColorPolicy??'INHERIT'),frameTerminusNames:computed(()=>line.frameTerminusNames)})
const root=ref<HTMLElement|null>(null),layer=shallowRef<HTMLElement|null>(null),paper=shallowRef<HTMLElement|null>(null)
const layout=ref({left:0,top:0,zoom:props.zoom,scale:props.zoom})
const boundsById=ref<Record<string,ReturnType<typeof pathBounds>>>({})
const pathPadding=ref({...props.padding})
function reportBounds(id:string,bounds:ReturnType<typeof pathBounds>|null){if(!bounds){delete boundsById.value[id];return}const b={left:Math.floor(bounds.left),top:Math.floor(bounds.top),width:Math.ceil(bounds.width)+1,height:Math.ceil(bounds.height)+1};if(JSON.stringify(boundsById.value[id])!==JSON.stringify(b))boundsById.value[id]=b}
function refreshPadding() {
  const next = placedPathPadding(collectPlacedPaths(line.topology), boundsById.value, paper.value)
  if (JSON.stringify(next) !== JSON.stringify(pathPadding.value)) pathPadding.value = next
}
function refreshLayout(){refreshPadding();if(!root.value)return;const next=props.layoutFor(root.value);if(JSON.stringify(next)!==JSON.stringify(layout.value))layout.value=next}
provide('clu-free-placement',{layer,paper,zoom:computed(()=>layout.value.zoom),dragging:ref(false),reportBounds})
provide('clu-free-path-actions',{editingFreeId:ref(null),redrawId:ref(null),thickness:computed(()=>Math.max(4,(Number.parseFloat(line.lineThickness??'0.375')||.375)*props.baseSize*16)),finish:()=>{},edit:()=>{},redraw:()=>{}})
const ready=ref(false)
let cancelled=false,observer:MutationObserver|undefined,resizeObserver:ResizeObserver|undefined,frame=0
const nextFrame=()=>new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()))
function mark(){const scope=root.value;if(!scope)return;const id=props.intent.item.id;for(const node of scope.querySelectorAll<HTMLElement>('[data-section-element-id],[data-id],[data-branch-id],[data-annotation-id]')){const nodeId=node.dataset.id||node.dataset.annotationId||node.dataset.branchId||node.dataset.sectionElementId||'';node.toggleAttribute('data-clu-layer-hidden',!!props.hiddenIds?.has(nodeId));node.toggleAttribute('data-clu-layer-locked',!!props.lockedIds?.has(nodeId));const match=node.dataset.sectionElementId===id||node.dataset.id===id||node.dataset.branchId===id;if(match&&!node.parentElement?.closest('[data-placement-new]'))node.dataset.placementNew='yes'}}
function capture(){if(cancelled||!findNativeSlot(line.topology,props.intent.item.id))return;mark();refreshLayout();ready.value=true;emit('ready',props.token,copyPlacement(line.topology))}
function schedule(){if(cancelled||frame)return;frame=requestAnimationFrame(()=>{frame=0;capture()})}
onErrorCaptured(()=>{cancelled=true;emit('failed',props.token);return false})
onMounted(async()=>{
 try{
  await nextTick();if(cancelled||!root.value)return
  paper.value=root.value.querySelector<HTMLElement>(':scope > .content')
  await nextTick();await nextFrame();if(cancelled)return
  if(props.intent.kind==='section'){
   const list=Array.from(root.value.querySelectorAll<HTMLElement>('.elements.open[data-native-section-id]')).find(e=>e.dataset.nativeSectionId===props.intent.ownerId)
   if(!list||list.dispatchEvent(new CustomEvent('clu-native-section-drop',{cancelable:true,detail:{item:copyPlacement(props.intent.item),index:props.intent.index}}))){emit('failed',props.token);return}
  }else if(!simulateRailPlacement(line.topology,props.intent,uuidv4)){emit('failed',props.token);return}
  // Let the existing renderer pair forks and parallel branches, restore runtime
  // aliases, and measure native layout. The source is never mutated during this.
  await nextTick();for(let i=0;i<6;i++){await nextFrame();if(cancelled)return;refreshLayout()}
  if(!findNativeSlot(line.topology,props.intent.item.id)){emit('failed',props.token);return}
  capture();observer=new MutationObserver(schedule);observer.observe(root.value,{subtree:true,childList:true,attributes:true,attributeFilter:['style','d','transform']});resizeObserver=new ResizeObserver(schedule);resizeObserver.observe(root.value);
 }catch{if(!cancelled)emit('failed',props.token)}
})
watch(()=>JSON.stringify(line.topology),()=>{if(ready.value)schedule()},{flush:'post'});watch(boundsById,()=>{if(ready.value)schedule()},{deep:true});watch(()=>props.zoom,()=>{if(ready.value)schedule()});
onBeforeUnmount(()=>{cancelled=true;observer?.disconnect();resizeObserver?.disconnect();if(frame)cancelAnimationFrame(frame)})
</script>
<template>
 <div class="placement-simulation" :class="{'placement-ready':ready}" :style="{left:layout.left+'px',top:layout.top+'px'}" aria-hidden="true" inert>
  <div class="editor-zoom-transform simulation-zoom-transform" :data-view-zoom="layout.zoom" :style="{transform:`scale(${layout.scale})`}">
  <div ref="root" class="editor-map-surface simulation-paper" :style="{padding:`${pathPadding.top}px ${pathPadding.right}px ${pathPadding.bottom}px ${pathPadding.left}px`,fontFamily:getMapFontCssFamily(line.fontFamily),fontSize:`${baseSize*16}px`}">
   <LineCanvas :preview-mode="null"/>
   <div ref="layer" class="simulation-placed-layer" :style="{left:pathPadding.left+'px',top:pathPadding.top+'px',fontFamily:getMapFontCssFamily(line.fontFamily),fontSize:`${baseSize*16}px`}"/>
  </div>
  </div>
 </div>
</template>
<style>
.placement-simulation{position:absolute;left:0;top:0;z-index:20;opacity:0;pointer-events:none!important;width:max-content;overflow:visible;user-select:none}
.placement-simulation.placement-ready{opacity:1}.placement-simulation *{pointer-events:none!important}.simulation-paper{position:relative;background:white;display:inline-block;width:max-content;max-width:none;vertical-align:top}.simulation-placed-layer{position:absolute;width:0;height:0;overflow:visible;pointer-events:none;z-index:5}.placement-simulation [data-placement-new]{opacity:.4!important}.placement-simulation .placed-free-section[data-placement-new]{opacity:1!important}.placement-simulation .clu-stop-selection-ring,.placement-simulation .button-holder,.placement-simulation .free-path-properties,.placement-simulation .free-path-node{visibility:hidden!important}.simulation-zoom-transform{display:inline-block;width:max-content;max-width:none;transform-origin:top left}
</style>
