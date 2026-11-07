<script setup lang="ts">
import { computed } from 'vue'
import CountryFlag from '../common/CountryFlag.vue'
import CuIcon from '../ui/CuIcon.vue'
import CareerStars from './CareerStars.vue'
import CareerReputationChart from './CareerReputationChart.vue'
import { careerContractTitle, careerGradeTitle, careerLevelTitle, careerOutcomeLabel, careerPosition } from '../../engine/career'
import { useGameCareer } from '../../composables/useGameCareer'
import { useGameI18n } from '../../composables/useGameI18n'
import type { GameCareerHistoryEntry } from '../../types/career'

/** Mode carrière — le parcours, comme un CV : chiffres clés, courbe, étapes. */
const career = useGameCareer()
const i18n = useGameI18n()

const profile = computed(() => career.profile.value!)
const civility = computed(() => profile.value.identity.civility)
const stats = computed(() => career.stats.value!)
/** Les signatures déjà soldées sont résumées par la ligne de fin du contrat. */
const entries = computed(() => profile.value.history.filter(entry => entry.kind !== 'SIGNED' || entry.contract?.id === profile.value.active?.contract.id))
const hasContracts = computed(() => profile.value.history.some(entry => entry.kind === 'CONTRACT'))

const money = (value: number) => i18n.currency(value, { maximumFractionDigits: 0 })
const date = (value: string) => i18n.date(value, { day: 'numeric', month: 'short', year: 'numeric' })
const signed = (value: number) => `${value >= 0 ? '+' : '−'}${i18n.number(Math.abs(value))}`

function position(entry: GameCareerHistoryEntry) {
  return entry.contract ? careerPosition(entry.contract, civility.value) : ''
}
function title(entry: GameCareerHistoryEntry) {
  return entry.contract ? careerContractTitle(entry.contract) : ''
}
function levelTitle(entry: GameCareerHistoryEntry) {
  return careerLevelTitle(entry.gradeIndex + Math.max(0, entry.echelon - 1), civility.value)
}
function tone(entry: GameCareerHistoryEntry) {
  if (entry.kind === 'PROMOTION' || entry.outcome === 'SUCCESS') return 'good'
  if (entry.kind === 'DISMISSAL' || entry.outcome === 'BANKRUPT') return 'bad'
  if (entry.kind === 'WARNING' || entry.outcome === 'FAILED' || entry.outcome === 'RESIGNED') return 'warn'
  return 'neutral'
}
</script>

<template>
  <div class="journey">
    <header class="journey-head">
      <h3>Mon parcours</h3>
      <p v-if="hasContracts">{{ stats.signed }} contrat{{ stats.signed > 1 ? 's' : '' }} signé{{ stats.signed > 1 ? 's' : '' }}, {{ stats.cities }} ville{{ stats.cities > 1 ? 's' : '' }}, {{ stats.countries }} pays.</p>
      <p v-else>Votre parcours s’écrira ici, contrat après contrat.</p>
      <p class="journey-today"><span>Date du jeu</span> <b data-i18n-skip>{{ date(`${profile.calendarDate}T12:00:00`) }}</b> · <span>le temps avance avec chaque contrat.</span></p>
    </header>

    <div class="cu-stats">
      <div class="cu-stat"><span class="cu-stat__value" data-i18n-skip>{{ money(profile.earnings) }}</span><span class="cu-stat__label">Patrimoine</span><span class="cu-stat__hint">Salaires et primes cumulés</span></div>
      <div class="cu-stat"><span class="cu-stat__value">{{ stats.succeeded }}/{{ stats.signed - (profile.active ? 1 : 0) }}</span><span class="cu-stat__label">Contrats remplis</span><span class="cu-stat__hint">{{ Math.round(stats.successRate * 100) }} % de réussite</span></div>
      <div class="cu-stat"><span class="cu-stat__value">{{ stats.stars }}</span><span class="cu-stat__label">Étoiles</span><span class="cu-stat__hint">Meilleur score&nbsp;: {{ stats.bestScore }}</span></div>
      <div class="cu-stat"><span class="cu-stat__value">{{ stats.promotions }}</span><span class="cu-stat__label">Promotions</span><span class="cu-stat__hint">{{ stats.dismissals ? `${stats.dismissals} licenciement${stats.dismissals > 1 ? 's' : ''}` : 'Aucun licenciement' }}</span></div>
    </div>

    <CareerReputationChart v-if="hasContracts" :profile="profile" />

    <ol class="journey-list">
      <li v-for="entry in entries" :key="entry.id" class="journey-item" :class="`is-${tone(entry)}`">
        <span class="journey-date" data-i18n-skip>{{ entry.gameDate ? date(`${entry.gameDate}T12:00:00`) : date(entry.at) }}</span>
        <span class="journey-dot" aria-hidden="true" />
        <div class="journey-body">
          <template v-if="entry.kind === 'CONTRACT' && entry.contract">
            <div class="journey-line">
              <CountryFlag :code="entry.contract.countryCode" />
              <strong data-i18n-skip>{{ entry.contract.cityName }}</strong>
              <span class="journey-tier">Niveau {{ entry.contract.tier }}</span>
              <CareerStars v-if="entry.outcome === 'SUCCESS'" :value="entry.stars ?? 0" :size="13" />
              <span v-else class="journey-chip">{{ careerOutcomeLabel(entry.outcome!) }}</span>
            </div>
            <span class="journey-sub"><span>{{ position(entry) }}</span> · <q><span>{{ title(entry) }}</span></q></span>
            <span class="journey-money">
              <span>Salaire <b data-i18n-skip>{{ money(entry.salaryPaid ?? 0) }}</b></span>
              <span v-if="entry.primePaid">Prime <b data-i18n-skip>{{ money(entry.primePaid) }}</b></span>
              <span>Réputation <b data-i18n-skip>{{ signed(entry.reputationDelta ?? 0) }}</b></span>
            </span>
          </template>
          <template v-else-if="entry.kind === 'SIGNED' && entry.contract">
            <div class="journey-line">
              <CountryFlag :code="entry.contract.countryCode" />
              <strong data-i18n-skip>{{ entry.contract.cityName }}</strong>
              <span class="journey-tier">Niveau {{ entry.contract.tier }}</span>
              <span class="journey-chip journey-chip--live">En cours</span>
            </div>
            <span class="journey-sub"><span>{{ position(entry) }}</span> · <q><span>{{ title(entry) }}</span></q></span>
          </template>
          <template v-else-if="entry.kind === 'PROMOTION'">
            <div class="journey-line"><CuIcon name="career" :size="16" /><strong>Promotion</strong></div>
            <span class="journey-sub">{{ levelTitle(entry) }}</span>
          </template>
          <template v-else-if="entry.kind === 'WARNING'">
            <div class="journey-line"><CuIcon name="alert" :size="16" /><strong>Avertissement</strong></div>
            <span class="journey-sub">Deux contrats manqués d’affilée. Un troisième échec entraînerait un licenciement.</span>
          </template>
          <template v-else-if="entry.kind === 'DISMISSAL'">
            <div class="journey-line"><CuIcon name="alert" :size="16" /><strong>Licenciement</strong></div>
            <span class="journey-sub">Retour au grade de {{ careerGradeTitle(entry.gradeIndex, civility) }}.</span>
          </template>
          <template v-else>
            <div class="journey-line"><CuIcon name="flag" :size="16" /><strong>Début de carrière</strong></div>
            <span class="journey-sub">{{ careerGradeTitle(0, civility) }}</span>
          </template>
        </div>
      </li>
    </ol>
  </div>
</template>

<style scoped>
.journey{display:grid;gap:20px}
.journey-head{display:grid;gap:4px}
.journey-head h3{margin:0;font-family:var(--cu-font-display);font-size:calc(28px * var(--cu-s));font-weight:700;line-height:1.05}
.journey-head p{margin:0;color:var(--cu-text-2)}
.journey-today{font-size:calc(13px * var(--cu-s))}
.journey-today b{color:var(--cu-text);font-weight:600}
.journey-list{list-style:none;margin:0;padding:0;display:grid}
.journey-item{position:relative;display:grid;grid-template-columns:96px 18px minmax(0,1fr);gap:12px;padding:0 0 18px}
.journey-item::before{content:'';position:absolute;left:104px;top:16px;bottom:-2px;width:2px;background:var(--cu-line)}
.journey-item:last-child::before{display:none}
.journey-date{padding-top:1px;color:var(--cu-text-3);font-size:calc(12.5px * var(--cu-s));font-variant-numeric:tabular-nums;text-align:right}
.journey-dot{position:relative;z-index:1;width:12px;height:12px;margin:4px 3px 0;border-radius:50%;background:var(--cu-text-3);box-shadow:0 0 0 3px var(--cu-panel-solid)}
.is-good .journey-dot{background:var(--cu-green)}
.is-warn .journey-dot{background:var(--cu-amber)}
.is-bad .journey-dot{background:var(--cu-rose)}
.journey-body{display:grid;gap:3px;min-width:0}
.journey-line{display:flex;align-items:center;flex-wrap:wrap;gap:8px}
.journey-line strong{font-size:calc(15px * var(--cu-s));font-weight:600}
.journey-line :deep(.country-flag){width:20px;height:14px}
.journey-tier{color:var(--cu-text-3);font-size:calc(12.5px * var(--cu-s))}
.journey-chip{padding:2px 8px;border-radius:99px;background:var(--cu-raised-2);color:var(--cu-text-2);font-size:calc(12px * var(--cu-s));font-weight:600}
.is-bad .journey-chip{background:var(--cu-rose-soft);color:var(--cu-rose)}
.is-warn .journey-chip{background:var(--cu-amber-soft);color:var(--cu-amber)}
.journey-chip--live{background:var(--cu-accent-soft);color:var(--cu-accent)}
.journey-sub{color:var(--cu-text-2);font-size:calc(13.5px * var(--cu-s))}
.journey-money{display:flex;flex-wrap:wrap;gap:4px 16px;color:var(--cu-text-3);font-size:calc(12.5px * var(--cu-s))}
.journey-money b{color:var(--cu-text);font-weight:600;font-variant-numeric:tabular-nums}
@media(max-width:620px){.journey-item{grid-template-columns:18px minmax(0,1fr)}.journey-item::before{left:8px}.journey-date{grid-column:2;grid-row:1;text-align:left}.journey-dot{grid-column:1;grid-row:1/3}.journey-body{grid-column:2}}
q{quotes:'“' '”'}
:lang(fr) q{quotes:'« ' ' »'}
:lang(de) q{quotes:'„' '“'}
:lang(pl) q{quotes:'„' '”'}
:lang(nl) q,:lang(es) q,:lang(it) q,:lang(pt) q{quotes:'“' '”'}
</style>
