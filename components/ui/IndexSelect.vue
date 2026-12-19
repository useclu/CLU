<script setup lang="ts">
import { computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { findLineByValue, getLinesByMode } from '~/data/lines'
import { catalogIndexMatches } from '~/src/workspace/catalog-services'
import { useCustomLineIndices } from '~/stores/useCustomLineIndices'

const { mode, catalogId, toggleable = false } = defineProps<{
  mode: Mode | null
  catalogId?: string | null
  toggleable?: boolean
}>()
const emit = defineEmits<{
  updateColor: [color: string | null]
}>()
const index = defineModel<LineIndex | null>({ required: true })
const library = useCustomLineIndices()
const { getModeIndices, findIndexById } = library
const { t } = useI18n()

function localizeBuiltinLine(
  choice: IndexChoice<BuiltinLineIndex>,
): IndexChoice<BuiltinLineIndex> {
  const lineMode = choice.value.mode
  const lineIndex = choice.value.$builtinLineIndex.index

  if (
    lineMode === 'METRO'
    || (
      lineMode === 'BUS'
      && ['393', '183'].includes(lineIndex)
    )
  ) {
    return {
      ...choice,
      label: t(
        'components.line_index_select.line_name',
        { index: lineIndex },
      ),
    }
  }

  if (lineMode === 'TRAM_TRAIN') {
    return {
      ...choice,
      label: `Tram-Train TT${lineIndex.replace(/^(?:TT|T)/i, '')}`,
    }
  }

  if (lineMode === 'TRAM') {
    return {
      ...choice,
      label: t(
        'components.line_index_select.tram_name',
        { index: lineIndex },
      ),
    }
  }

  if (lineMode === 'CABLE') {
    return {
      ...choice,
      label: t(
        'components.line_index_select.cable_name',
        { index: lineIndex },
      ),
    }
  }

  return choice
}

const availableDefaultLines = computed(() =>
  catalogId ? [] : getLinesByMode(mode).map(localizeBuiltinLine),
)
const availableCustomLines = computed(() => getModeIndices(mode).filter(it=>catalogId===undefined||catalogIndexMatches(it,mode,catalogId)).map((it: CustomLineIndexDescription) => ({
  value: {
    mode: it.mode,
    $customLineIndex: { id: it.id },
  },
  label: t('components.line_index_select.line_name', { index: `${it.prefix??''}${it.index}${it.suffix??''}` }),
})))
const availableLines = computed(() => {
  let options: { label: string, items: any[] }[] = []
  if (availableDefaultLines.value.length > 0) {
    options = options.concat({
      label: t('components.line_index_select.official_indices'),
      items: availableDefaultLines.value,
    })
  }
  if (availableCustomLines.value.length > 0) {
    options = options.concat({
      label: t('components.line_index_select.custom_indices'),
      items: availableCustomLines.value,
    })
  }
  return options
})

watch(index, val => {if(catalogId!==undefined&&isCustom(val)){const id=val.$customLineIndex.id;const selected=library.indices.find(i=>i.id===id);if(selected&&!library.projectIndices.some(i=>i.id===id))library.setProjectIndices([...library.projectIndices,JSON.parse(JSON.stringify(selected))])}emit('updateColor', indexToChoice(val)?.color ?? null)})

function chooseIndex(next: LineIndex | null) {
  const current = index.value
  const same = current && next && current.mode === next.mode && (
    (isBuiltin(current) && isBuiltin(next) && current.$builtinLineIndex.index === next.$builtinLineIndex.index)
    || (isCustom(current) && isCustom(next) && current.$customLineIndex.id === next.$customLineIndex.id)
  )
  index.value = toggleable && same ? null : next
}

function isBuiltin(index: LineIndex | null): index is BuiltinLineIndex {
  if (index === null) return false
  return '$builtinLineIndex' in index
}
function isCustom(index: LineIndex | null): index is CustomLineIndex {
  if (index === null) return false
  return '$customLineIndex' in index
}

function indexToChoice(index: LineIndex | null): IndexChoice<LineIndex> | null {
  if (index === null) return null
  if (isBuiltin(index)) {
    const choice = findLineByValue(index)
    return choice ? localizeBuiltinLine(choice) : null
  }
  if (isCustom(index)) {
    const customIndex = findIndexById(index.$customLineIndex.id)
    if (customIndex === null) return null
    return {
      value: index,
      label: t('components.line_index_select.line_name', { index: `${customIndex.prefix??''}${customIndex.index}${customIndex.suffix??''}` }),
      color: customIndex.color,
    }
  }
  return null
}
</script>

<template>
  <Select
    :model-value="index"
    @update:model-value="chooseIndex"
    :show-clear="toggleable"
    :options="availableLines"
    :placeholder="$t('components.line_index_select.placeholder')"
    option-group-children="items"
    option-group-label="label"
    option-value="value"
    option-label="label"
    class="flex-auto"
    filter
  >
    <template #value="slotProps">
      <div v-if="slotProps.value" class="flex items-center gap-3">
        <LineIndex class="text-1.25em" :mode="mode" :index="slotProps.value" />
        <span>{{ indexToChoice(slotProps.value)?.label ?? $t('components.line_index_select.unknown_index') }}</span>
      </div>
    </template>
    <template #option="slotProps">
      <div class="flex items-center gap-3">
        <LineIndex class="text-1.25em" :mode="mode" :index="slotProps.option.value" />
        <span>{{ slotProps.option.label }}</span>
      </div>
    </template>
  </Select>
</template>
