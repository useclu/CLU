<script setup lang="ts">
import { roundCorners } from 'svg-round-corners'
import { safeRoundedPath } from '~/core/schematic/safeRoundedPath'
import { computed, inject } from 'vue'
import { LineContextKey } from '~/utils/symbols'
import { trackDash } from '~/core/schematic/visual-options'

const {
  path,
  color,
  lineWidth,
  striped = false,
} = defineProps<{
  path: string
  color: string
  lineWidth: number | string
  striped?: boolean
}>()

const context=inject<LineContext|null>(LineContextKey,null)
const visualStyle=computed(()=>context?.lineStyle.value??(striped?'STRIPED':'PLAIN'))
const dash=computed(()=>trackDash(visualStyle.value))
const hollow=computed(()=>visualStyle.value==='HOLLOW'||visualStyle.value==='DOUBLE')
const roundedPath = computed(() => safeRoundedPath(path,roundCorners))
</script>

<template>
  <path
    class="clu-print-rail"
    :d="roundedPath"
    :stroke="color"
    fill="transparent"
    :stroke-width="`${lineWidth}em`"
    stroke-linecap="round"
    stroke-linejoin="round"
    :stroke-dasharray="dash"
  />
  <path
    class="clu-print-rail"
    v-if="visualStyle==='STRIPED' || hollow"
    :d="roundedPath"
    :opacity="hollow?1:.5"
    stroke="white"
    fill="transparent"
    :stroke-width="hollow?Number(lineWidth)*(visualStyle==='DOUBLE'?.35:.68)+'em':Number(lineWidth)/3+'em'"
    stroke-linecap="round"
    stroke-linejoin="round"
  />
</template>
