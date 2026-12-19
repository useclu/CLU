<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref } from 'vue'
import { createGrillIllustration } from './export-presentation'
defineProps<{label:string;compact?:boolean}>()
const host=ref<HTMLElement>()
onMounted(()=>{host.value?.append(createGrillIllustration())})
onBeforeUnmount(()=>{host.value?.querySelectorAll('*').forEach(el=>el.getAnimations().forEach(anim=>anim.cancel()))})
</script>
<template>
 <div class="clu-grill-wait" :class="{compact}" role="status" aria-live="polite"><div ref="host" class="grill-art" aria-hidden="true"/><strong>{{label}}</strong></div>
</template>
<style scoped>
.clu-grill-wait{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;font-size:13px;color:inherit;text-align:center;padding:5px;min-width:0}.clu-grill-wait strong{font-weight:600;overflow-wrap:anywhere}.grill-art{width:148px;height:112px;display:grid;place-items:center}.compact.clu-grill-wait{flex-direction:row;gap:7px;text-align:left}.compact .grill-art{width:64px;height:48px;flex:none}.compact .grill-art :deep(div){transform:scale(.43);transform-origin:center center}.compact .grill-art{overflow:hidden;position:relative}.compact .grill-art :deep(div){position:absolute;top:50%;left:50%;transform:translate(-50%,-50%) scale(.43)}
</style>
