<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
const section=defineModel<LineSection>({required:true})
const props=defineProps<{x:number;y:number;zoom:number}>()
const root=ref<HTMLElement|null>(null), content=ref<HTMLElement|null>(null)
const offset=ref({x:0,y:0})
let observer:ResizeObserver|undefined,mutations:MutationObserver|undefined,frame=0
function measure(){frame=0;const r=root.value,c=content.value;if(!r||!c)return;const base=r.getBoundingClientRect();const scale=props.zoom||1;
 const path=c.querySelector<SVGPathElement>('.fork-svg path,.loop svg path,.branch-wrapper .line path');const matrix=path?.getScreenCTM();let x:number,y:number;
 if(path&&matrix){const pt=path.getPointAtLength(0).matrixTransform(matrix);x=pt.x;y=pt.y}else {const el=c.querySelector<HTMLElement>('.branch-wrapper,.parallel-branches,.section-element');const b=el?.getBoundingClientRect();if(!b)return;x=b.left;y=b.top+b.height/2}
 const next={x:Math.round((offset.value.x+(base.left-x)/scale)*100)/100,y:Math.round((offset.value.y+(base.top-y)/scale)*100)/100};if(Math.abs(next.x-offset.value.x)>.2||Math.abs(next.y-offset.value.y)>.2)offset.value=next
}
function schedule(){if(!frame)frame=requestAnimationFrame(measure)}
onMounted(()=>{if(content.value){observer=new ResizeObserver(schedule);observer.observe(content.value);mutations=new MutationObserver(schedule);mutations.observe(content.value,{attributes:true,childList:true,subtree:true,characterData:true})}nextTick(schedule)});watch(()=>[props.x,props.y,props.zoom],schedule);onBeforeUnmount(()=>{observer?.disconnect();mutations?.disconnect();if(frame)cancelAnimationFrame(frame)})
</script>
<template><div ref="root" class="native-anchored-section" :style="{left:x+'px',top:y+'px'}"><div ref="content" class="native-anchored-content" :style="{left:offset.x+'px',top:offset.y+'px'}"><SectionEditor v-model="section" inner/></div></div></template>
<style scoped>.native-anchored-section{position:absolute;width:0;height:0;overflow:visible;pointer-events:none;z-index:4}.native-anchored-content{position:absolute;display:flex;width:max-content;height:max-content;pointer-events:auto}.native-anchored-content :deep(.section){width:max-content}.native-anchored-content :deep(.elements.open){margin:0;padding:0}</style>
