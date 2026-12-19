<script setup lang="ts">
import { computed } from 'vue'
import ROISSYBUS from '~/assets/svg/services/roissybus.svg'
import ORLYBUS from '~/assets/svg/services/orlybus.svg'
import BUS_183 from '~/assets/svg/lines/bus/183.svg'
import BUS_393 from '~/assets/svg/lines/bus/393.svg'
import TVM from '~/assets/svg/lines/bus/tvm.svg'
import TZEN_1 from '~/assets/svg/lines/bus/tzen1.svg'
import TZEN_2 from '~/assets/svg/lines/bus/tzen2.svg'
import TZEN_3 from '~/assets/svg/lines/bus/tzen3.svg'
import TZEN_4 from '~/assets/svg/lines/bus/tzen4.svg'
import TZEN_5 from '~/assets/svg/lines/bus/tzen5.svg'
import TZEN_6 from '~/assets/svg/lines/bus/tzen6.svg'

const {
  line,
} = defineProps<{
  line: BusLine
}>()

const structuredLabel: Record<string, string> = {
  '1620': '1620',
  'bords-de-marne': 'BDM',
  'entre-seine': 'ES',
  'grand-roissy': 'GR',
  'altival': 'ALT',
  'eve': 'EVE',
  '3702': '3702',
  '9111': '9111',
  '9517': '9517',
  'orlybus': 'ORLY',
  'senia-orly': '393+',
  'est-eclair': 'EST',
  'bus-des-lacs': 'LACS',
  'mantois': 'MANT',
  'massy-champarts': 'MASSY',
}

const picto = computed(() => {
  switch (line) {
    case 'roissybus': return ROISSYBUS
    case 'orlybus': return ORLYBUS
    case 'tzen1':
      return TZEN_1
    case 'tzen2':
      return TZEN_2
    case 'tzen3':
      return TZEN_3
    case 'tzen4':
      return TZEN_4
    case 'tzen5':
      return TZEN_5
    case 'tzen6':
      return TZEN_6
    case 'tvm':
      return TVM
    case '393':
      return BUS_393
    case '183':
      return BUS_183
  }
  return null
})
</script>

<template>
  <img v-if="picto" :src="picto" :alt="$t('data.mode.bus')" class="picto">
  <span v-else class="bus-label">{{ structuredLabel[line] ?? line.toUpperCase() }}</span>
</template>

<style scoped lang="scss">
.bus-label { display: inline-flex; align-items: center; justify-content: center; min-width: 2em; height: .875em; padding: 0 .18em; background: #fff; color: #111; border-radius: .12em; font: 750 .6em/1 sans-serif; white-space: nowrap; }
.picto {
  min-width: 2em;
  width: 2em;
  height: .875em;
}
</style>
