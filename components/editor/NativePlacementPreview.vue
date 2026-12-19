<script setup lang="ts">
import { inject, nextTick, onMounted, onBeforeUnmount, ref, watch, type Ref } from 'vue'
import type { NativeTool } from '~/core/schematic/nativeBranch'
const props=defineProps<{type:NativeTool;x:number;y:number;zoom:number;angle?:number;attached?:boolean;pairPoints?:{x:number;y:number}[]}>()
const bank=inject<Ref<HTMLElement|null>>('clu-native-preview-bank')
const markup=ref(''), pairMarkup=ref('');let frame=0,secondFrame=0
// A snapshot of the real native renderer, not a new interactive Vue tree.
// Resolve the styles while the source is mounted: inherited CSS variables,
// scoped selectors and layout must not depend on the target branch or browser.
const visualStyles=['display','position','top','right','bottom','left','width','height','min-width','max-width','min-height','max-height','box-sizing','margin-top','margin-right','margin-bottom','margin-left','padding-top','padding-right','padding-bottom','padding-left','flex-direction','flex-grow','flex-shrink','flex-basis','align-items','align-self','justify-content','gap','row-gap','column-gap','transform','transform-origin','overflow','overflow-x','overflow-y','z-index','opacity','font-family','font-size','font-weight','font-style','line-height','letter-spacing','text-align','white-space','color','background-color','border-top-width','border-right-width','border-bottom-width','border-left-width','border-top-color','border-right-color','border-bottom-color','border-left-color','border-top-style','border-right-style','border-bottom-style','border-left-style','border-top-left-radius','border-top-right-radius','border-bottom-left-radius','border-bottom-right-radius','fill','fill-opacity','stroke','stroke-width','stroke-opacity','stroke-linecap','stroke-linejoin','stroke-dasharray','stroke-dashoffset','vector-effect','visibility','clip-path','mask-image','background-image','background-size','background-position','background-repeat','vertical-align']
function snapshot(type:NativeTool,attached:boolean){
 const source=bank?.value?.querySelector<HTMLElement>(`[data-preview-type="${type}"][data-preview-attached="${attached?'yes':'no'}"]`);if(!source)return ''
 const clone=source.cloneNode(true) as HTMLElement,originals=source.querySelectorAll('*'),copies=clone.querySelectorAll('*')
 for(let i=0;i<originals.length;i++){
  const original=originals[i],node=copies[i] as HTMLElement|SVGElement;if(!node.style)continue
  const css=getComputedStyle(original)
  for(const property of visualStyles){const value=css.getPropertyValue(property);if(value)node.style.setProperty(property,value)}
  for(const key of ['data-id','data-branch-id','data-section-element-id','data-anchor','data-parallel-branches-id','id','tabindex','draggable','role'])node.removeAttribute(key)
  node.style.setProperty('pointer-events','none','important')
  node.style.setProperty('animation','none','important');node.style.setProperty('transition','none','important')
 }
 return clone.innerHTML
}
function copy(){frame=0;markup.value=snapshot(props.type,props.attached??true);if(props.pairPoints?.length)pairMarkup.value=snapshot('BRANCH',true)}
function schedule(){if(frame)cancelAnimationFrame(frame);if(secondFrame)cancelAnimationFrame(secondFrame);frame=requestAnimationFrame(()=>{copy();secondFrame=requestAnimationFrame(()=>{secondFrame=0;copy()})})}
onMounted(()=>nextTick(schedule));watch(()=>[props.type,props.attached,!!props.pairPoints?.length,bank?.value],()=>nextTick(schedule));onBeforeUnmount(()=>{if(frame)cancelAnimationFrame(frame);if(secondFrame)cancelAnimationFrame(secondFrame)})
</script>
<template>
 <Teleport to="body"><div class="clu-drag-visual export-hide" aria-hidden="true" inert><div class="native-placement-preview" :data-preview-type="type" :style="{left:x+'px',top:y+'px',transform:`scale(${zoom}) rotate(${angle||0}deg)`,transformOrigin:'0 0','--preview-edge':1.25/zoom+'px'}"><div v-if="pairPoints?.length" class="native-preview-snapshot"><div v-for="(p,i) in pairPoints" :key="i" class="native-pair-output" :style="{left:(p.x-x)/zoom+'px',top:(p.y-y)/zoom+'px'}" v-html="pairMarkup"/></div><div v-else class="native-preview-snapshot" v-html="markup"/><span class="native-preview-anchor" :style="{width:10/zoom+'px',height:10/zoom+'px',borderWidth:1.2/zoom+'px'}"/></div></div></Teleport>
</template>
<style>
/* Independent of the clipped/zoomed paper, without changing its dimensions.
   All descendants are inert; this layer cannot receive a drop. */
.clu-drag-visual{position:fixed;inset:0;z-index:10000;overflow:hidden;pointer-events:none!important;user-select:none}
.clu-drag-visual *{pointer-events:none!important}
.clu-drag-visual > .native-placement-preview{position:absolute;width:0;height:0;overflow:visible;opacity:1;pointer-events:none!important}
.native-preview-snapshot{position:absolute;inset:0;overflow:visible;opacity:.48;pointer-events:none!important}
/* A very thin contrast edge makes light line colours and overlapping rails
   readable, while preserving the native shape and colour. */
.native-pair-output{position:absolute;width:0;height:0;overflow:visible}.native-preview-snapshot svg{overflow:visible!important;filter:drop-shadow(0 0 var(--preview-edge,1px) #436a99)}
.native-preview-anchor{position:absolute;left:0;top:0;border:1px dashed #518ad0;border-radius:50%;transform:translate(-50%,-50%);pointer-events:none;opacity:.85;box-sizing:border-box}
</style>
