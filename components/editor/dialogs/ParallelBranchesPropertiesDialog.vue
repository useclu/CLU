<script setup lang="ts">
import {
  computed,
  inject,
} from 'vue'

type ParallelAlignment =
  | 'LEFT'
  | 'FLUID'
  | 'RIGHT'

const visible = defineModel<boolean>('visible', {
  required: true,
})

const parallelBranches =
  defineModel<ParallelBranches>({
    required: true,
  })

const getForkForParallelBranches =
  inject<
    (
      parallelBranchesId: string,
    ) => Fork | null
  >(
    'forkForParallelBranches',
    () => null,
  )

const pairedFork =
  computed(() =>
    getForkForParallelBranches(
      parallelBranches.value.id,
    ),
  )

const alignements = [
  {
    label: 'ui.dialogs.parallel_branches_properties.alignment.left',
    value: 'LEFT',
  },
  {
    label: 'ui.dialogs.parallel_branches_properties.alignment.fluid',
    value: 'FLUID',
  },
  {
    label: 'ui.dialogs.parallel_branches_properties.alignment.right',
    value: 'RIGHT',
  },
]

const alignment =
  computed<ParallelAlignment>({
    get() {
      return parallelBranches
        .value
        .$parallelBranches
        .alignement
    },

    set(value) {
      parallelBranches
        .value
        .$parallelBranches
        .alignement = value
    },
  })

function sectionLevel(
  index: 0 | 1,
) {
  return computed<number>({
    get() {
      return (
        parallelBranches
          .value
          .$parallelBranches
          .sections[index]
          ?.$lineSection
          .levelOffset
        ?? 0
      )
    },

    set(value) {
      const section =
        parallelBranches
          .value
          .$parallelBranches
          .sections[index]

      if (!section) {
        return
      }

      section.$lineSection.levelOffset =
        value

      /*
       * Pour une paire créée automatiquement, les niveaux du vrai
       * ParallelBranches sont aussi les extrémités de la Fork.
       * Le dialogue reste donc pleinement manipulable sans créer de
       * cassure visuelle entre les deux éléments.
       */
      const fork =
        pairedFork.value

      if (!fork) {
        return
      }

      const multiplier =
        Math.max(
          0.0001,
          fork.$fork.offsetMultiplier
          ?? 1,
        )

      fork.$fork.linksOffset[index] =
        value / multiplier
    },
  })
}

const section1Level =
  sectionLevel(0)

const section2Level =
  sectionLevel(1)
</script>

<template>
 <Dialog v-model:visible="visible" append-to="self" modal :draggable="false" :style="{width:'min(520px,94vw)'}">
  <template #header>
   <div class="parallel-heading"><i class="i-tabler-arrows-split-2"/><strong data-pc-section="title">{{ $t('ui.dialogs.parallel_branches_properties.header') }}</strong></div>
  </template>
  <div class="parallel-branches-properties">
   <section class="parallel-card">
    <h3>{{ $t('ui.dialogs.parallel_branches_properties.alignment.title') }}</h3>
    <p>{{ $t('ui.dialogs.parallel_branches_properties.alignment_hint') }}</p>
    <div class="parallel-alignment" role="group" :aria-label="$t('ui.dialogs.parallel_branches_properties.alignment.title')">
     <button v-for="option in alignements" :key="option.value" type="button" :class="{active:alignment===option.value}" :aria-pressed="alignment===option.value" @click="alignment=option.value as ParallelAlignment">
      <i :class="option.value==='LEFT'?'i-tabler-align-left':option.value==='RIGHT'?'i-tabler-align-right':'i-tabler-align-justified'" aria-hidden="true"/>
      <span>{{ $t(option.label) }}</span><i v-if="alignment===option.value" class="i-tabler-check parallel-check" aria-hidden="true"/>
     </button>
    </div>
   </section>
   <section class="parallel-card">
    <h3>{{ $t('ui.dialogs.parallel_branches_properties.levels_title') }}</h3>
    <p>{{ $t('ui.dialogs.parallel_branches_properties.levels_hint') }}</p>
    <div class="parallel-level">
     <label>{{ $t('ui.dialogs.parallel_branches_properties.section_1_level') }}</label>
     <BInputNumber v-model="section1Level"/>
    </div>
    <div class="parallel-level">
     <label>{{ $t('ui.dialogs.parallel_branches_properties.section_2_level') }}</label>
     <BInputNumber v-model="section2Level"/>
    </div>
   </section>
  </div>
  <template #footer><Button :label="$t('ui.common.close')" severity="secondary" @click="visible=false"/></template>
 </Dialog>
</template>

<style scoped>
.parallel-heading{display:flex;align-items:center;gap:9px;min-width:0;font-size:15px;line-height:1.25}
.parallel-heading i{flex:none;color:var(--p-primary-color);font-size:21px}
.parallel-heading strong{min-width:0;overflow-wrap:break-word}
.parallel-branches-properties{display:flex;flex-direction:column;gap:10px;min-width:0;width:100%;box-sizing:border-box;color:var(--p-text-color)}
.parallel-card{display:flex;flex-direction:column;gap:9px;min-width:0;padding:12px;border:1px solid var(--p-content-border-color);border-radius:13px;background:var(--p-content-background)}
.parallel-card h3{font-size:13px;font-weight:650;margin:0;overflow-wrap:normal}
.parallel-card p{margin:0;font-size:12px;line-height:1.4;color:var(--p-text-muted-color);overflow-wrap:normal}
.parallel-alignment{display:flex;flex-direction:column;gap:6px;min-width:0}
.parallel-alignment button{display:flex;align-items:center;gap:9px;min-width:0;min-height:38px;padding:8px 10px;color:inherit;background:var(--p-content-background);border:1px solid var(--p-content-border-color);border-radius:8px;font:inherit;font-size:13px;cursor:pointer;text-align:left;white-space:normal;overflow-wrap:normal;word-break:normal}
.parallel-alignment button span{flex:1;min-width:0;overflow-wrap:normal;word-break:normal}
.parallel-alignment button i{font-size:17px;flex:none}
.parallel-alignment button.active{color:var(--p-primary-color);border-color:var(--p-primary-color);background:color-mix(in srgb,var(--p-primary-color) 12%,var(--p-content-background))}
.parallel-alignment button:hover{background:var(--p-content-hover-background)}
.parallel-alignment button:focus-visible{outline:2px solid var(--p-primary-color);outline-offset:2px}
.parallel-level{display:flex;flex-direction:column;gap:6px;min-width:0;padding-top:5px}
.parallel-level label{font-size:12px;font-weight:600;overflow-wrap:normal}
.parallel-level :deep(.p-inputnumber),.parallel-level :deep(.p-inputnumber-input){width:100%;min-width:0;box-sizing:border-box}
</style>
