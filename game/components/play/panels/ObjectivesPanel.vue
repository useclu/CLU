<script setup lang="ts">
import { formatGameInteger, formatGameCurrencyCompact } from '../../../config/i18n'
import { computed, onMounted, ref } from 'vue'
import CuIcon from '../../ui/CuIcon.vue'
import { useGameObjectives } from '../../../composables/useGameObjectives'
import type { GameObjectiveMetric } from '../../../types/objectives'
import { useMetropoleGame } from '../../../composables/useMetropoleGame'
import { useGameCareer } from '../../../composables/useGameCareer'
import CareerObjectiveList from '../../career/CareerObjectiveList.vue'
import CareerStars from '../../career/CareerStars.vue'
import { careerContractTitle } from '../../../engine/career'

const objectives = useGameObjectives()
const game = useMetropoleGame()
const enabled = computed(() => game.state.value.save?.data.freePlaySettings.objectivesEnabled !== false)
onMounted(() => objectives.sync())

/* V2 — liste des objectifs à gauche, détail à droite. */
const selectedId = ref<string | null>(null)
const career = useGameCareer()
/* Mode carrière — le contrat passe en tête et s'ouvre par défaut. */
const view = ref<'CONTRACT' | 'CURRENT' | 'DONE'>(career.isCareer.value ? 'CONTRACT' : 'CURRENT')
const contractBusy = ref(false)
const contractError = ref<string | null>(null)
async function finishContract() {
  if (contractBusy.value) return
  contractBusy.value = true
  contractError.value = null
  try { await career.finishEarly() }
  catch (cause) { contractError.value = cause instanceof Error ? cause.message : 'Impossible de terminer le contrat.' }
  finally { contractBusy.value = false }
}
const selected = computed(() => objectives.objectives.value.find(item => item.definition.id === selectedId.value) ?? objectives.objectives.value[0] ?? null)

function money(value: number) { return formatGameCurrencyCompact(value) }
function value(metric: GameObjectiveMetric, current: number) {
  if (metric === 'MAX_LINE_OCCUPANCY') return `${Math.round(current * 100)} %`
  if (metric === 'NETWORK_MORALE' || metric === 'MIN_FLEET_CONDITION') return `${Math.round(current)}/100`
  if (metric === 'DAILY_OPERATING_RESULT') return money(current)
  return formatGameInteger(current)
}
</script>

<template>
  <div class="cu-split objectives-split">
    <nav class="cu-list" aria-label="Objectifs">
      <template v-if="career.isCareer.value && career.contract.value">
        <p class="cu-group">Mon contrat</p>
        <button type="button" class="cu-row" :aria-current="view === 'CONTRACT'" @click="view = 'CONTRACT'">
          <span class="cu-tile objectives-chapter-tile">{{ career.contract.value.tier }}</span>
          <span class="cu-row__copy"><span class="cu-row__title">{{ careerContractTitle(career.contract.value) }}</span><span class="cu-row__sub">{{ career.result.value ? 'Rapport disponible' : `Jour ${career.dayInfo.value?.day} sur ${career.dayInfo.value?.total}` }}</span></span>
          <CareerStars :value="career.result.value?.stars ?? career.liveStars.value" :size="13" />
        </button>
      </template>
      <template v-if="enabled">
        <p class="cu-group">En cours · {{ money(objectives.totalRewards.value) }} gagnés</p>
        <button v-for="item in objectives.objectives.value" :key="item.definition.id" type="button" class="cu-row" :aria-current="view === 'CURRENT' && selected?.definition.id === item.definition.id" @click="view = 'CURRENT'; selectedId = item.definition.id">
          <span class="objectives-ring" :style="{ '--p': `${Math.round(item.progress.ratio * 100)}%` }"><span>{{ Math.round(item.progress.ratio * 100) }}</span></span>
          <span class="cu-row__copy"><span class="cu-row__title">{{ item.definition.title }}</span><span class="cu-row__sub">+ {{ money(item.definition.reward) }}</span></span>
        </button>
        <button v-if="objectives.recentCompleted.value.length" type="button" class="cu-row" :aria-current="view === 'DONE'" @click="view = 'DONE'">
          <span class="cu-tile"><CuIcon name="check" /></span>
          <span class="cu-row__copy"><span class="cu-row__title">Accomplis récemment</span><span class="cu-row__sub">{{ objectives.recentCompleted.value.length }} objectif{{ objectives.recentCompleted.value.length > 1 ? 's' : '' }}</span></span>
        </button>
      </template>
      <p v-else-if="!career.isCareer.value" class="cu-text objectives-off">Objectifs désactivés pour cette partie.</p>
    </nav>

    <section class="cu-detail">
      <template v-if="view === 'CONTRACT' && career.contract.value">
        <div class="cu-hero">
          <span class="cu-tile cu-tile--lg objectives-chapter-tile">{{ career.contract.value.tier }}</span>
          <div class="cu-hero__copy">
            <h2 class="cu-hero__title">{{ careerContractTitle(career.contract.value) }}</h2>
            <p class="cu-hero__text"><span data-i18n-skip>{{ career.contract.value.world.cityName }}</span> · <span>{{ career.result.value ? `Rapport : ${career.result.value.score} points` : `Jour ${career.dayInfo.value?.day} sur ${career.dayInfo.value?.total}` }}</span></p>
          </div>
        </div>
        <CareerObjectiveList :objectives="career.objectives.value" :mode="career.result.value ? 'result' : 'live'" />
        <p v-if="career.isActive.value && career.mainMet.value" class="cu-note cu-note--good">Les trois objectifs sont atteints. Vous pouvez déclarer le contrat terminé, ou continuer pour les bonus.</p>
        <p v-if="contractError" class="cu-note cu-note--danger" role="alert">{{ contractError }}</p>
        <div v-if="career.isActive.value && career.mainMet.value" class="cu-actions"><button type="button" class="cu-btn cu-btn--primary" :disabled="contractBusy" @click="finishContract">Déclarer le contrat terminé</button></div>
      </template>
      <template v-else-if="!enabled">
        <div class="cu-hero">
          <span class="cu-tile cu-tile--lg"><CuIcon name="flag" :size="28" /></span>
          <div class="cu-hero__copy"><h2 class="cu-hero__title">Objectifs désactivés</h2><p class="cu-hero__text">Ce choix a été fait au lancement de la partie libre.</p></div>
        </div>
      </template>
      <template v-else-if="view === 'DONE'">
        <div class="cu-hero">
          <span class="cu-tile cu-tile--lg"><CuIcon name="check" :size="28" /></span>
          <div class="cu-hero__copy"><h2 class="cu-hero__title">Accomplis récemment</h2><p class="cu-hero__text">Chaque objectif réussi a versé sa récompense.</p></div>
        </div>
        <div class="cu-facts">
          <div v-for="item in objectives.recentCompleted.value" :key="item.id" class="cu-fact"><span>{{ item.title }} · jour {{ item.completedDay }}</span><strong>+{{ money(item.reward) }}</strong></div>
        </div>
      </template>
      <template v-else-if="selected">
        <div class="cu-hero">
          <span class="cu-tile cu-tile--lg"><CuIcon name="flag" :size="28" /></span>
          <div class="cu-hero__copy"><h2 class="cu-hero__title">{{ selected.definition.title }}</h2><p class="cu-hero__text">{{ selected.definition.description }}</p></div>
        </div>
        <div class="objectives-progress">
          <div class="objectives-progress__head">
            <strong>{{ value(selected.definition.metric, selected.progress.value) }}</strong>
            <span>sur {{ value(selected.definition.metric, selected.progress.target) }}</span>
          </div>
          <div class="objectives-progress__track"><i :style="{ width: `${Math.round(selected.progress.ratio * 100)}%` }" /></div>
        </div>
        <div class="cu-stats">
          <div class="cu-stat is-good"><span class="cu-stat__value">+ {{ money(selected.definition.reward) }}</span><span class="cu-stat__label">récompense</span></div>
          <div class="cu-stat"><span class="cu-stat__value">{{ Math.round(selected.progress.ratio * 100) }} %</span><span class="cu-stat__label">accompli</span></div>
        </div>
        <p class="cu-note">Les objectifs terminés versent leur récompense et laissent place à de nouveaux objectifs adaptés à votre réseau.</p>
      </template>
      <p v-else class="cu-empty">Aucun objectif pour l’instant : ils apparaissent au fil de la partie.</p>
    </section>
  </div>
</template>

<style scoped>
.objectives-split{--cu-list-width:300px;height:100%}
.objectives-chapter-tile{font-family:var(--cu-font-display);font-weight:700;color:#1d1503;background:var(--cu-amber)}
.cu-tile--lg.objectives-chapter-tile{font-size:calc(26px * var(--cu-s))}
.objectives-off{padding:10px}
.objectives-ring{--p:0%;width:36px;height:36px;display:grid;place-items:center;border-radius:50%;background:conic-gradient(var(--cu-accent) var(--p),var(--cu-raised-2) 0)}
.objectives-ring span{width:28px;height:28px;display:grid;place-items:center;border-radius:50%;background:var(--cu-panel-solid);font-family:var(--cu-font-display);font-size:11px;font-weight:700}
.objectives-progress{display:grid;gap:10px;padding:16px 18px;border-radius:var(--cu-r-l);background:var(--cu-raised)}
.objectives-progress__head{display:flex;align-items:baseline;gap:10px}
.objectives-progress__head strong{font-family:var(--cu-font-display);font-size:calc(34px * var(--cu-s));color:var(--cu-accent)}
.objectives-progress__head span{color:var(--cu-text-2)}
.objectives-progress__track{height:10px;border-radius:5px;background:var(--cu-raised-2);overflow:hidden}
.objectives-progress__track i{display:block;height:100%;border-radius:inherit;background:var(--cu-accent)}
</style>
