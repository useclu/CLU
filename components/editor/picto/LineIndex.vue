<script setup lang="ts">
import { computed } from 'vue'
import { modeToShape } from '~/data/modes'
import cdgValLogo from '~/assets/svg/services/cdgval.svg'
import orlyValLogo from '~/assets/svg/services/orlyval.svg'
import funicularLogo from '~/assets/svg/services/funicular.svg'

import { getLinesByMode } from '~/data/lines'
import { useCustomLineIndices } from '~/stores/useCustomLineIndices'
import { isBuiltin, isCustom } from '~/utils/types'

const {
  index,
  mode = undefined,
} = defineProps<{
  index: LineIndex | null
  mode?: Mode | null
}>()

const { findIndexById } = useCustomLineIndices()

const transparent = computed(() => {
  switch (mode) {
    case 'BOAT':
    case 'BUS':
    case 'BRT':
    case 'CABLE':
    case 'VAL':
    case 'TRAM':
    case 'TRAM_TRAIN':
    case 'FUNICULAR':
    case 'VELO':
      return true
    default:
      return false
  }
})

function valLineLogo(index: string) {
  return index === 'cdgval' ? cdgValLogo : orlyValLogo
}

function builtinShortLabel(mode: Mode, index: string) {
  if (mode === 'TRAM_TRAIN') return `TT${index.replace(/^(?:TT|T)/i, '')}`
  return index
}

function builtinColor(mode: Mode, index: string) {
  return getLinesByMode(mode).find(row => row.value.$builtinLineIndex.index === index)?.color ?? '#203c83'
}

const unknownCustomIndex = computed<CustomLineIndexDescription>(() => ({
  id: '',
  mode: 'METRO',
  shape: mode ? modeToShape(mode) : 'ROUNDED_SQUARE',
  prefix: '',
  index: '?',
  suffix: '',
  color: '#000000',
  image: null,
}))

const customIndex = computed<CustomLineIndexDescription>(() => {
  if (isCustom(index)) {
    return findIndexById(index.$customLineIndex.id) ?? unknownCustomIndex.value
  }
  return unknownCustomIndex.value
})

const hasCustomImage = computed(() =>
  isCustom(index) && Boolean(customIndex.value.image||customIndex.value.visual),
)
</script>

<template>
  <div
    v-if="index !== null"
    :class="{
      'rounded bg-white':
        transparent
        && !hasCustomImage,
    }"
  >
    <Bus v-if="isBuiltin(index) && index.mode === 'BUS'" :line="index.$builtinLineIndex.index" />
    <Cable v-if="isBuiltin(index) && index.mode === 'CABLE'" :line="index.$builtinLineIndex.index" />
    <Metro v-else-if="isBuiltin(index) && index.mode === 'METRO'" :line="index.$builtinLineIndex.index" />
    <ExpressTrain v-else-if="isBuiltin(index) && index.mode === 'RER'" :line="index.$builtinLineIndex.index" />
    <Train v-else-if="isBuiltin(index) && index.mode === 'TRAIN'" :line="index.$builtinLineIndex.index" />
    <Tram v-else-if="isBuiltin(index) && index.mode === 'TRAM'" :line="index.$builtinLineIndex.index" />
    <img
      v-else-if="isBuiltin(index) && index.mode === 'VAL'"
      :src="valLineLogo(index.$builtinLineIndex.index)"
      alt="VAL"
      class="special-line-pictogram"
    />
    <img
      v-else-if="isBuiltin(index) && index.mode === 'FUNICULAR'"
      :src="funicularLogo"
      alt="Funiculaire"
      class="special-line-pictogram"
    />
    <CustomLineIndex
      v-else-if="isBuiltin(index) && index.mode === 'TRAM_TRAIN'"
      :class="{ 'tram-train-pictogram': index.mode === 'TRAM_TRAIN' }"
      :shape="modeToShape(index.mode)"
      :index="builtinShortLabel(index.mode, index.$builtinLineIndex.index)"
      :color="builtinColor(index.mode, index.$builtinLineIndex.index)"
    />
    <CustomLineIndex
      v-else-if="isCustom(index)"
      :shape="customIndex.shape"
      :prefix="customIndex.prefix"
      :index="customIndex.index"
      :suffix="customIndex.suffix"
      :color="customIndex.color"
      :image="customIndex.image"
      :visual="customIndex.visual"
    />
  </div>
</template>
<style scoped>
.special-line-pictogram {
  display: block;
  width: 1em;
  height: 1em;
  object-fit: contain;
}
/* TT13 contient quatre caractères ; conserver l'indice entier dans le cadre. */
.tram-train-pictogram :deep(.index) {
  font-size: .42em;
  letter-spacing: -.025em;
}
</style>
