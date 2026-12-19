<script setup lang="ts">
import type { DraggableEvent } from 'vue-draggable-plus'
import { v4 as uuidv4 } from 'uuid'
import { finishPreviewedToolDrop } from '~/core/schematic/dropRail'
import { createNativeElement, placeNativeOnFreeBranch } from '~/core/schematic/nativeBranch'
import { computed, inject, ref, type Ref } from 'vue'
import { useMediaQuery } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import { VueDraggable } from 'vue-draggable-plus'
import { storeToRefs } from 'pinia'
import useElementGrabbing from '~/composables/useElementGrabbing'
import { useProject } from '~/stores/useProject'


interface Element {
  label: string
  icon: string
  type: 'STOP' | 'SPACER' | 'AREA_SEPARATOR'
}

const { grab, release } = useElementGrabbing()
const isCompactEditorViewport = useMediaQuery('(max-width: 1100px)')
import type { ToolPlacementStarter } from '~/core/schematic/toolPlacement'
const directPlacement=inject<ToolPlacementStarter|null>('clu-tool-placement',null)
const project=useProject()
const { line } = storeToRefs(project)
const { t } = useI18n()

const sharedToolMode=inject<Ref<Line['mode']>|null>('clu-shared-tool-mode',null)
const isBusAreaMode = computed(() => ['BUS','BRT','NOCTILIEN'].includes((sharedToolMode?sharedToolMode.value:line.value.mode)??''))

const elements = ref<Element[]>([
  {
    label: 'ui.map_editor.toolbox.stop',
    icon: 'i-clu-stop',
    type: 'STOP',
  },
  /*
   * Le Spacer historique n'est plus proposé à la création.
   *
   * Les anciens projets qui en contiennent restent compatibles :
   * Spacer.vue / SpacerPropertiesDialog.vue et le type Spacer sont
   * conservés. Le nouvel ajustement local se fait depuis l'arrêt.
   */
  {
    label: 'ui.map_editor.toolbox.area_separator',
    icon: 'i-clu-spacer',
    type: 'AREA_SEPARATOR',
  },
])

function clone(element: Element): BranchElement {
  return createNativeElement(element.type,uuidv4,{city:t('ui.map_editor.defaults.city'),zone:t('ui.map_editor.defaults.zone',{number:1})}) as BranchElement
}
function onStart(e:DraggableEvent<Element>){grab(e.data.type)}
function onEnd(e:DraggableEvent<Element>){const item=e.clonedData??clone(e.data);finishPreviewedToolDrop(e,item,(id,f)=>placeNativeOnFreeBranch(project.line.topology,id,item,f,uuidv4));release()}
</script>

<template>
    <VueDraggable
      :revert-on-spill="true"
      :disabled="!!directPlacement"
    v-model="elements"
    class="toolbox-section"
    :group="{
      name: 'branchElements',
      pull: 'clone',
      put: false,
    }"
    :clone="clone"
    :sort="false"
    :force-fallback="isCompactEditorViewport"
    :fallback-on-body="isCompactEditorViewport"
    :fallback-tolerance="isCompactEditorViewport ? 4 : 0"
    :touch-start-threshold="isCompactEditorViewport ? 3 : 1"
    :scroll="!isCompactEditorViewport"
    fallback-class="clu-touch-drag-fallback"
    @start="e => onStart(e as DraggableEvent<Element>)"
    @end="e => onEnd(e as DraggableEvent<Element>)"
  >
    <div
      v-for="element in elements"
      :key="element.label"
      class="toolbox-item"
        :data-creation-tool="element.type"
        :title="element.type==='STOP' ? 'Glisser un arrêt ou cliquer pour en poser plusieurs · Échap pour quitter' : $t(element.label)"
        :aria-label="$t(element.label)"
        @pointerdown.capture="directPlacement?.(element.type,clone(element),$event)"
    >
      <div class="item hidden">
        <div class="flex flex-col items-center">
          <i
            :class="
              element.type === 'AREA_SEPARATOR'
              && isBusAreaMode
                ? 'i-tabler-map-pin'
                : element.icon
            "
          />
          <span>
            {{
              element.type === 'AREA_SEPARATOR'
              && isBusAreaMode
                ? $t('ui.map_editor.toolbox.bus_area_boundary')
                : $t(element.label)
            }}
          </span>
        </div>
      </div>

      <div class="preview h-full flex items-center">
        <BranchElement
          :model-value="clone(element)"
          :reverse="false"
        />
      </div>
    </div>
  </VueDraggable>
</template>

<style scoped lang="scss">
.toolbox-section {
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: .5rem;

  .toolbox-item {
    cursor: grab;
    background-color: white;
    border: 1px solid var(--p-slate-200);
    border-radius: .375rem;
    min-width: 5rem;
    padding: .5rem;
    display: flex;
    flex-direction: column;
    align-items: center;
    transition:
      box-shadow .2s ease-in-out,
      transform .2s ease-in-out;

    span {
      font-size: 1rem;
      user-select: none;
    }

    &:active {
      cursor: grabbing;
    }

    &:hover {
      box-shadow: 0 0 1em 0 rgb(0 0 0 / 25%);
      transform: scale(1.05);
    }

    & .item {
      display: block;
    }

    & .preview {
      display: none;
    }
  }
}

</style>

<style scoped>.toolbox-item.free-stop-active{outline:1px solid #6f9cda!important;background:rgba(100,150,220,.14)!important}</style>

<style scoped>.toolbox-item{touch-action:none}</style>
