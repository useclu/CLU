<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { v4 as uuidv4 } from 'uuid'
import { createNativeElement, createNativeBranch, createNativeSection, branchContent, type NativeTool, type NativeElement } from '~/core/schematic/nativeBranch'
import SectionElement from './parts/elements/sections/SectionElement.vue'
import BranchElement from './parts/elements/branch/BranchElement.vue'
import AnchoredSection from './parts/elements/sections/children/AnchoredSection.vue'
const props=defineProps<{type:NativeTool;x:number;y:number;zoom:number;angle?:number;attached?:boolean}>()
const item=ref<NativeElement>(createNativeElement(props.type,uuidv4))
const previewBranch=createNativeBranch(uuidv4)
const section=ref(createNativeSection(uuidv4,0,[item.value as LineElement]))
const content=ref<HTMLElement|null>(null),offset=ref({x:0,y:0})
const isBranchItem=computed(()=>branchContent(item.value))
let frame=0,observer:ResizeObserver|undefined
function measure(){frame=0;const c=content.value;if(!c)return;const base=c.getBoundingClientRect(),z=props.zoom||1;let x=base.left+base.width/2,y=base.top+base.height/2
 if(isBranchItem.value){const target=c.querySelector<HTMLElement>(props.type==='STOP'?'.dot .branch-element-handle':'.one-way-loop-wrapper,.area-separator-wrapper,.branch-element-handle');if(target){const b=target.getBoundingClientRect();x=b.left+b.width/2;y=b.top+b.height/2}}
 else if(!props.attached){x=base.left;y=base.top+base.height/2}
 else {const path=c.querySelector<SVGPathElement>('.fork-svg path,.loop svg path,.branch-wrapper .line path');const m=path?.getScreenCTM();if(path&&m){const q=path.getPointAtLength(0).matrixTransform(m);x=q.x;y=q.y}else{x=base.left;y=base.top+base.height/2}}
 const next={x:-(x-base.left)/z,y:-(y-base.top)/z};if(Math.abs(next.x-offset.value.x)>.2||Math.abs(next.y-offset.value.y)>.2)offset.value=next
}
function schedule(){if(!frame)frame=requestAnimationFrame(measure)}
onMounted(()=>{if(content.value){observer=new ResizeObserver(schedule);observer.observe(content.value)}nextTick(schedule)});watch(()=>props.zoom,()=>nextTick(schedule));onBeforeUnmount(()=>{observer?.disconnect();if(frame)cancelAnimationFrame(frame)})
</script>
<template>
 <div class="native-placement-preview export-hide" :data-preview-type="type" :data-preview-attached="attached?'yes':'no'" :style="{left:x+'px',top:y+'px'}" aria-hidden="true" inert>
  <AnchoredSection v-if="attached&&!isBranchItem" v-model="section" :x="0" :y="0" :zoom="zoom" />
  <div v-else class="native-preview-rotation"><div ref="content" class="native-preview-content" :style="{left:offset.x+'px',top:offset.y+'px'}">
   <BranchElement v-if="isBranchItem" :model-value="item as BranchElement" :branch="previewBranch" :reverse="false" />
   <SectionElement v-else dummy :model-value="item as LineElement" />
  </div></div>
 </div>
</template>
<style>
.native-placement-preview{position:absolute;width:0;height:0;overflow:visible;opacity:.32;pointer-events:none!important;z-index:100;user-select:none}.native-placement-preview *{pointer-events:none!important}.native-placement-preview .native-preview-content{position:absolute;width:max-content;height:max-content;display:flex;align-items:center}.native-preview-rotation{position:absolute;inset:0}.native-placement-preview .section,.native-placement-preview .branch-wrapper,.native-placement-preview .section-element{outline:none!important;background:transparent!important}.native-placement-preview .stop-wrapper .names{display:none!important}.native-placement-preview .native-anchored-section{z-index:0}
</style>
