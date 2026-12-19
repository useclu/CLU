<script setup lang="ts">
import { ref, watch } from 'vue'

interface LineStyleChoice {
  value: LineStyle
  label: string
}

const STYLES: LineStyleChoice[] = [
  { label: 'data.line_style.plain', value: 'PLAIN' },
  { label: 'data.line_style.striped', value: 'STRIPED' },
  {label:'Pointillés',value:'DOTTED'},{label:'Tirets',value:'DASHED'},{label:'Tirets longs',value:'LONG_DASH'},{label:'Alterné',value:'DASH_DOT'},{label:'Double trait',value:'DOUBLE'},{label:'Trait creux',value:'HOLLOW'},
]

function findStyleByValue(value: LineStyle | null) {
  return STYLES.find(shape => shape.value === value) ?? null
}

const style = defineModel<LineStyle | null>({ required: true })
const selectedStyle = ref<LineStyleChoice | null>(findStyleByValue(style.value))

watch(selectedStyle, val => style.value = val?.value ?? null)
watch(style, val => selectedStyle.value = findStyleByValue(val))
</script>

<template>
  <Select
    v-model="selectedStyle"
    :options="STYLES"
    :placeholder="$t('components.line_style_select.placeholder')"
    class="flex-auto"
  >
    <template #value="slotProps">
      <div v-if="slotProps.value" class="flex items-center gap-3">
        <LineStyle :style="slotProps.value.value" />
        <span>{{ slotProps.value.label.startsWith('data.')?$t(slotProps.value.label):slotProps.value.label }}</span>
      </div>
    </template>
    <template #option="slotProps">
      <div class="flex items-center gap-3">
        <LineStyle :style="slotProps.option.value" />
        <span>{{ slotProps.option.label.startsWith('data.')?$t(slotProps.option.label):slotProps.option.label }}</span>
      </div>
    </template>
  </Select>
</template>
