<script setup lang="ts">
const {
  style,
} = defineProps<{
  style: LineStyle | null
}>()
</script>

<template>
  <svg viewBox="0 0 46 16" width="42" height="16" aria-hidden="true">
   <path d="M3 8H43" stroke="currentColor" stroke-width="5" fill="none" stroke-linecap="round" :stroke-dasharray="style==='DOTTED'?'0.5 7':style==='DASHED'?'8 5':style==='LONG_DASH'?'14 5':style==='DASH_DOT'?'10 4 1 4':undefined"/>
   <path v-if="['STRIPED','DOUBLE','HOLLOW'].includes(style??'')" d="M3 8H43" stroke="var(--p-content-background)" :stroke-width="style==='STRIPED'?1.5:2.5" fill="none" stroke-linecap="round"/>
  </svg>
</template>
