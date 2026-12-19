<script setup lang="ts">
import { storeToRefs } from 'pinia'
import { computed } from 'vue'
import funicularIcon from '~/assets/svg/services/funicular.svg'
import valIcon from '~/assets/svg/modes/val.png'
import tramTrainIcon from '~/assets/svg/modes/tram_train.png'
import { useProject } from '~/stores/useProject'

const {
  mode,
  catalog=false,
} = defineProps<{
  mode: Mode | null
  catalog?: boolean
}>()

const { line } = storeToRefs(useProject())

const circle = computed(() => ['METRO', 'VAL'].includes(mode ?? ''))
const roundRectangle = computed(() => ['RER', 'TER', 'TRAIN', 'TRAIN_RER'].includes(mode ?? ''))
const square = computed(() => ['BOAT', 'BUS', 'BRT', 'CABLE', 'NOCTILIEN', 'TRAM', 'TRAM_TRAIN', 'FUNICULAR', 'VELO'].includes(mode ?? ''))

const customPictogram = computed(() => {
  if (catalog || mode === null || mode === 'TRAIN_RER') {
    return null
  }

  return line.value.customModePictograms?.[mode]?.image ?? null
})
</script>

<template>
  <div class="relative picto-wrapper">
    <img
      v-if="customPictogram"
      :src="customPictogram"
      class="custom-mode-pictogram"
      alt=""
    >

    <template v-else>
      <div
        class="absolute"
        :class="{
          circle,
          'round-rectangle': roundRectangle,
          square,
        }"
      />

      <MBoat v-if="mode === 'BOAT'" />
      <MBRT v-if="mode === 'BRT'" />
      <MBus v-if="mode === 'BUS'" />
      <MCable v-if="mode === 'CABLE'" />
      <MMetro v-if="mode === 'METRO'" />
      <img v-if="mode === 'VAL'" :src="valIcon" alt="" class="new-mode-icon official-mode-icon" />
      <img v-if="mode === 'TRAM_TRAIN'" :src="tramTrainIcon" alt="" class="official-mode-icon" />
      <img v-if="mode === 'FUNICULAR'" :src="funicularIcon" alt="" class="new-mode-icon" />
      <MNoctilien v-if="mode === 'NOCTILIEN'" />
      <MRER v-if="mode === 'RER'" />
      <MTram v-if="mode === 'TRAM'" />
      <MTransilien v-if="mode === 'TRAIN'" />
      <MVelo v-if="mode === 'VELO'" />
    </template>
  </div>
</template>

<style scoped lang="scss">
.picto-wrapper {
  display: flex;
  align-items: center;
  justify-content: center;

  min-width: 1em;
  min-height: 1em;
}

.custom-mode-pictogram {
  display: block;

  width: 1em;
  height: 1em;

  object-fit: contain;
}

.circle {
  border-radius: 50%;
  background: white;
  top: .0625em;
  left: .0625em;
  min-width: .875em;
  min-height: .875em;
}

.round-rectangle {
  border-radius: .125em;
  background: white;
  top: .0625em;
  left: .0625em;
  min-width: .875em;
  min-height: .875em;
}

.new-mode-icon { position: relative; z-index: 1; width: .85em; height: .85em; object-fit: contain; }
.official-mode-icon { position: relative; z-index: 1; width: .95em; height: .95em; object-fit: contain; }
.square {
  border-radius: .01em;
  background: white;
  top: .025em;
  min-width: 1em;
  min-height: .95em;
}
</style>