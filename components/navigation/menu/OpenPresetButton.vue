<script lang="ts" setup>
import { defineAsyncComponent, ref } from 'vue'
const PresetSelector = defineAsyncComponent(() => import('~/components/navigation/dialogs/PresetSelector.vue'))

const showPresetSelector = ref(false)
const presetLoaded = ref(false)
</script>

<template>
  <Button
    pt:root:class="important-justify-start"
    severity="secondary"
    :label="$t('ui.properties.use_preset')"
    icon="i-tabler-blocks"
    text
    @click="presetLoaded = true; showPresetSelector = true"
  />

  <PresetSelector v-if="presetLoaded" v-model:visible="showPresetSelector" />
</template>
