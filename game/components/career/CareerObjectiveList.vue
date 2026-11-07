<script setup lang="ts">
import { computed } from 'vue'
import CuIcon from '../ui/CuIcon.vue'
import { formatCareerValue } from '../../composables/useGameCareer'
import { careerObjectiveTitle } from '../../engine/career'
import type { GameCareerObjective, GameCareerObjectiveResult } from '../../types/career'

/**
 * Mode carrière — objectifs d'un contrat. « preview » : avant de signer ;
 * « live » : en cours de contrat ; « result » : au rapport de fin.
 */
const props = withDefaults(defineProps<{
  objectives: Array<GameCareerObjective | GameCareerObjectiveResult>
  mode?: 'preview' | 'live' | 'result'
  /** Masque les phrases d'aide des groupes. */
  compact?: boolean
}>(), { mode: 'preview', compact: false })

const groups = computed(() => [
  { id: 'main', title: 'À réussir', hint: 'Les trois sont nécessaires pour remplir le contrat.', items: props.objectives.filter(item => !item.bonus) },
  { id: 'bonus', title: 'Bonus', hint: 'Une étoile de plus pour chacun.', items: props.objectives.filter(item => item.bonus) },
].filter(group => group.items.length))

function evaluated(item: GameCareerObjective | GameCareerObjectiveResult): item is GameCareerObjectiveResult {
  return props.mode !== 'preview' && 'value' in item
}
</script>

<template>
  <div class="cob">
    <section v-for="group in groups" :key="group.id" class="cob-group">
      <header><h4>{{ group.title }}</h4><span v-if="!compact">{{ group.hint }}</span></header>
      <ul>
        <li v-for="item in group.items" :key="item.id" :class="{ met: evaluated(item) && item.met, bonus: item.bonus }">
          <span v-if="evaluated(item) && item.met" class="cob-mark cob-mark--met" aria-hidden="true"><CuIcon name="check" :size="15" /></span>
          <span v-else-if="evaluated(item)" class="cob-mark cob-mark--ring" :style="{ '--p': `${Math.round(item.progress * 100)}%` }" aria-hidden="true" />
          <span v-else class="cob-mark" aria-hidden="true"><CuIcon :name="item.bonus ? 'star' : 'flag'" :size="15" /></span>
          <span class="cob-copy">
            <strong>{{ careerObjectiveTitle(item) }}</strong>
            <small v-if="evaluated(item)">{{ item.met ? (mode === 'result' ? 'Atteint' : 'Atteint pour l’instant') : 'Actuellement' }}&nbsp;: <b>{{ formatCareerValue(item, item.value) }}</b></small>
          </span>
        </li>
      </ul>
    </section>
  </div>
</template>

<style scoped>
.cob{display:grid;gap:16px}
.cob-group{display:grid;gap:8px}
.cob-group header{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:2px 12px}
.cob-group header h4{flex:none;white-space:nowrap}
.cob-group h4{margin:0;font-size:calc(14px * var(--cu-s));font-weight:600}
.cob-group header span{flex:1 1 220px;color:var(--cu-text-3);font-size:calc(12.5px * var(--cu-s));text-align:right}
@media(max-width:520px){.cob-group header span{flex-basis:100%;text-align:left}}
.cob ul{list-style:none;margin:0;padding:0;display:grid;gap:6px}
.cob li{display:grid;grid-template-columns:28px minmax(0,1fr);align-items:center;gap:12px;padding:10px 12px;border-radius:var(--cu-r-m);background:var(--cu-raised)}
.cob li.met{background:var(--cu-green-soft)}
.cob-mark{width:28px;height:28px;border-radius:50%;display:grid;place-items:center;color:var(--cu-text-2);background:var(--cu-raised-2)}
.cob li.bonus .cob-mark:not(.cob-mark--met):not(.cob-mark--ring){color:var(--cu-amber);background:var(--cu-amber-soft)}
.cob-mark--met{color:var(--cu-accent-ink);background:var(--cu-green)}
.cob-mark--ring{background:conic-gradient(var(--cu-accent) var(--p),var(--cu-line-strong) 0);-webkit-mask:radial-gradient(circle,transparent 8px,#000 8.5px);mask:radial-gradient(circle,transparent 8px,#000 8.5px)}
.cob-copy{display:grid;gap:2px;min-width:0}
.cob-copy strong{font-size:calc(14px * var(--cu-s));font-weight:600}
.cob-copy small{color:var(--cu-text-2);font-size:calc(12.5px * var(--cu-s))}
.cob-copy small b{color:var(--cu-text);font-weight:600;font-variant-numeric:tabular-nums}
</style>
