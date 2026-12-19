<script setup lang="ts">
import { v4 as uuidv4 } from 'uuid'
import { finishPreviewedToolDrop } from '~/core/schematic/dropRail'
import { createNativeElement, placeNativeOnFreeBranch } from '~/core/schematic/nativeBranch'
import { inject, ref } from 'vue'
import { useProject } from '~/stores/useProject'
import type { ToolPlacementStarter } from '~/core/schematic/toolPlacement'
const directPlacement=inject<ToolPlacementStarter|null>('clu-tool-placement',null)
const project=useProject()
import { useMediaQuery } from '@vueuse/core'
import type { DraggableEvent } from 'vue-draggable-plus'
import useElementGrabbing from '~/composables/useElementGrabbing'
import { VueDraggable } from 'vue-draggable-plus'

interface Element {
  label: string
  icon: string
  type:
    | 'BRANCH'
    | 'FORK'
    | 'PARALLEL_BRANCHES'
    | 'LOOP'
}

const isCompactEditorViewport = useMediaQuery('(max-width: 1100px)')

const elements = ref<Element[]>([
  {
    label: 'ui.map_editor.toolbox.branch',
    icon: 'i-clu-branch',
    type: 'BRANCH',
  },
  {
    label: 'ui.map_editor.toolbox.fork',
    icon: 'i-clu-fork',
    type: 'FORK',
  },
  {
    label: 'ui.map_editor.toolbox.parallel_branches',
    icon: 'i-clu-parallel-branches',
    type: 'PARALLEL_BRANCHES',
  },
  {
    label: 'ui.map_editor.toolbox.loop',
    icon: 'i-clu-u-turn',
    type: 'LOOP',
  },
])

function clone(element: Element): LineElement { return createNativeElement(element.type,uuidv4) as LineElement }

interface BranchSpecialToolElement {
  label: string
  icon: string
  type: 'ONE_WAY_LOOP'
}

const branchSpecialElements = ref<BranchSpecialToolElement[]>([
  {
    label: 'ui.map_editor.toolbox.one_way_loop',
    icon: 'i-clu-u-turn',
    type: 'ONE_WAY_LOOP',
  },
])

const { grab, release } = useElementGrabbing()

function cloneBranchSpecial(element: BranchSpecialToolElement): BranchElement { return createNativeElement(element.type,uuidv4) as BranchElement }

function onSectionElementStart(
  event: DraggableEvent<Element>,
) {
  grab(event.data.type)
}

function onBranchSpecialStart(
  event: DraggableEvent<BranchSpecialToolElement>,
) {
  grab(event.data.type)
}
function onEndSection(e:DraggableEvent<Element>){const item=e.clonedData??clone(e.data);finishPreviewedToolDrop(e,item,(id,f)=>placeNativeOnFreeBranch(project.line.topology,id,item,f,uuidv4));release()}
function onEndSpecial(e:DraggableEvent<BranchSpecialToolElement>){const item=e.clonedData??cloneBranchSpecial(e.data);finishPreviewedToolDrop(e,item,(id,f)=>placeNativeOnFreeBranch(project.line.topology,id,item,f,uuidv4));release()}
</script>

<template>
  <div class="toolbox-section">
    <VueDraggable
      :revert-on-spill="true"
      :disabled="!!directPlacement"
      v-model="elements"
      class="draggable-elements"
      :group="{ name: 'sectionElements', pull: 'clone', put: false }"
      :clone="clone"
      :sort="false"
      :force-fallback="isCompactEditorViewport"
      :fallback-on-body="isCompactEditorViewport"
      :fallback-tolerance="isCompactEditorViewport ? 4 : 0"
      :touch-start-threshold="isCompactEditorViewport ? 3 : 1"
      :scroll="!isCompactEditorViewport"
      fallback-class="clu-touch-drag-fallback"
      @start="e => onSectionElementStart(e as DraggableEvent<Element>)"
      @end="e => onEndSection(e as DraggableEvent<Element>)"
    >
      <div
        v-for="element in elements"
        :key="element.label"
        class="toolbox-item"
        :data-creation-tool="element.type"
        :title="$t(element.label)"
        :aria-label="$t(element.label)"
        @pointerdown.capture="directPlacement?.(element.type,clone(element),$event)"
      >
        <div class="item hidden">
          <div class="flex flex-col items-center">
            <i :class="element.icon" />

            <span>{{ $t(element.label) }}</span>
          </div>
        </div>

        <div class="preview h-full flex items-center">
          <SectionElement
            dummy
            :model-value="clone(element)"
          />
        </div>
      </div>
    </VueDraggable>

    <VueDraggable
      :revert-on-spill="true"
      :disabled="!!directPlacement"
      v-model="branchSpecialElements"
      class="draggable-elements one-way-loop-tools"
      :group="{
        name: 'branchElements',
        pull: 'clone',
        put: false,
      }"
      :clone="cloneBranchSpecial"
      :sort="false"
      :force-fallback="isCompactEditorViewport"
      :fallback-on-body="isCompactEditorViewport"
      :fallback-tolerance="isCompactEditorViewport ? 4 : 0"
      :touch-start-threshold="isCompactEditorViewport ? 3 : 1"
      :scroll="!isCompactEditorViewport"
      fallback-class="clu-touch-drag-fallback"
      @start="e => onBranchSpecialStart(e as DraggableEvent<BranchSpecialToolElement>)"
      @end="e => onEndSpecial(e as DraggableEvent<BranchSpecialToolElement>)"
    >
      <div
        v-for="element in branchSpecialElements"
        :key="element.label"
        class="toolbox-item"
        :data-creation-tool="element.type"
        :title="$t(element.label)"
        :aria-label="$t(element.label)"
        @pointerdown.capture="directPlacement?.(element.type,cloneBranchSpecial(element),$event)"
      >
        <div class="item hidden">
          <div class="flex flex-col items-center">
            <i :class="element.icon" />
            <span>{{ $t(element.label) }}</span>
          </div>
        </div>
      </div>
    </VueDraggable>
  </div>
</template>

<style scoped lang="scss">
.toolbox-section {
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: .5rem;
}

.draggable-elements {
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: .5rem;
}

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
</style>
<style scoped>.toolbox-item{touch-action:none}</style>
