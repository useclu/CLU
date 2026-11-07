<script setup lang="ts">
import { computed, ref } from 'vue'
import CuIcon from '../../ui/CuIcon.vue'
import { formatGameInteger, formatGamePercent, formatGameDecimal1 } from '../../../config/i18n'
import { useMetropoleGame } from '../../../composables/useMetropoleGame'
import { useGamePassengers } from '../../../composables/useGamePassengers'

const game = useMetropoleGame()
const passengers = useGamePassengers()

const lines = computed(() => (game.state.value.save?.data.network.lines ?? []).filter(line => line.status === 'OPERATIONAL'))
const report = computed(() => passengers.lastReport.value)
function lineById(lineId: string) {
  return lines.value.find(item => item.id === lineId) ?? game.state.value.save?.data.network.lines.find(item => item.id === lineId) ?? null
}

function integer(value: number) {
  return formatGameInteger(Math.max(0, value || 0))
}

function percent(value: number) {
  return formatGamePercent(Math.max(0, value || 0))
}

function minutes(value: number) {
  return formatGameDecimal1(Math.max(0, value || 0))
}

const topLoads = computed(() => report.value?.lineLoads.slice(0, 8) ?? [])
const allLoads = computed(() => report.value?.lineLoads ?? [])

/* V2 — à gauche : la journée puis chaque ligne ; à droite : le détail. */
const view = ref<'DAY' | string>('DAY')
const activeLoad = computed(() => view.value === 'DAY' ? null : allLoads.value.find(load => load.lineId === view.value) ?? null)
function loadTone(rate: number) { return rate >= 1 ? 'is-bad' : rate >= .85 ? 'is-warn' : '' }
</script>

<template>
  <div class="cu-split passengers-split">
    <nav class="cu-list" aria-label="Voyageurs">
      <button type="button" class="cu-row" :aria-current="view === 'DAY'" @click="view = 'DAY'">
        <span class="cu-tile"><CuIcon name="people" /></span>
        <span class="cu-row__copy"><span class="cu-row__title">La journée d’hier</span><span class="cu-row__sub">{{ report ? `${integer(report.carriedJourneys)} trajets transportés` : 'Pas encore de rapport' }}</span></span>
      </button>
      <template v-if="allLoads.length">
        <p class="cu-group">Lignes, de la plus chargée à la moins chargée</p>
        <button v-for="load in allLoads" :key="load.lineId" type="button" class="cu-row" :style="{ '--cu-row-accent': lineById(load.lineId)?.color ?? '#777' }" :aria-current="view === load.lineId" @click="view = load.lineId">
          <span class="cu-badge" :style="{ '--badge': lineById(load.lineId)?.color ?? '#777' }" data-i18n-skip>{{ lineById(load.lineId)?.shortCode }}</span>
          <span class="cu-row__copy"><span class="cu-row__title" data-i18n-skip>{{ load.lineName }}</span><span class="cu-row__sub">{{ integer(load.transportedBoardings) }} embarquements</span></span>
          <span class="cu-row__meta passengers-rate" :class="loadTone(load.loadRate)">{{ percent(load.loadRate) }}</span>
        </button>
      </template>
    </nav>

    <section class="cu-detail">
      <template v-if="!report">
        <div class="cu-hero">
          <span class="cu-tile cu-tile--lg"><CuIcon name="people" :size="28" /></span>
          <div class="cu-hero__copy">
            <h2 class="cu-hero__title">Pas encore de voyageurs</h2>
            <p class="cu-hero__text">Mettez une ligne en service puis passez au jour suivant : le premier rapport voyageurs apparaîtra ici.</p>
          </div>
        </div>
      </template>

      <template v-else-if="!activeLoad">
        <div class="cu-hero">
          <span class="cu-tile cu-tile--lg"><CuIcon name="people" :size="28" /></span>
          <div class="cu-hero__copy">
            <h2 class="cu-hero__title">Ce qu’ont vécu les voyageurs</h2>
            <p class="cu-hero__text">{{ percent(report.carriedJourneyRate) }} des trajets demandés ont pu se faire sur votre réseau.</p>
          </div>
        </div>
        <div class="cu-stats">
          <div class="cu-stat"><span class="cu-stat__value">{{ integer(report.carriedJourneys) }}</span><span class="cu-stat__label">trajets transportés</span></div>
          <div class="cu-stat"><span class="cu-stat__value">{{ minutes(report.averageJourneyMinutes) }} min</span><span class="cu-stat__label">durée moyenne</span></div>
          <div class="cu-stat"><span class="cu-stat__value">{{ minutes(report.averageWaitingMinutes) }} min</span><span class="cu-stat__label">attente moyenne</span></div>
          <div class="cu-stat" :class="report.abandonedJourneys > 0 ? 'is-warn' : ''"><span class="cu-stat__value">{{ integer(report.abandonedJourneys) }}</span><span class="cu-stat__label">renoncements</span></div>
        </div>
        <section class="cu-section">
          <h3 class="cu-section__title">Les flux</h3>
          <div class="cu-facts">
            <div class="cu-fact"><span>Trajets demandés</span><strong>{{ integer(report.generatedJourneys) }}</strong></div>
            <div class="cu-fact"><span>Avec correspondance</span><strong>{{ integer(report.transferJourneys) }}</strong></div>
            <div class="cu-fact"><span>Réacheminés par un autre itinéraire</span><strong>{{ integer(report.reroutedJourneys) }}</strong></div>
            <div class="cu-fact"><span>Laissés sur le quai (train plein)</span><strong>{{ integer(report.leftBehindJourneys) }}</strong></div>
          </div>
        </section>
        <section v-if="topLoads.length" class="cu-section">
          <h3 class="cu-section__title">Les lignes les plus chargées</h3>
          <div class="passengers-bars">
            <button v-for="load in topLoads" :key="load.lineId" type="button" class="passengers-bar" @click="view = load.lineId">
              <span class="cu-badge" :style="{ '--badge': lineById(load.lineId)?.color ?? '#777' }" data-i18n-skip>{{ lineById(load.lineId)?.shortCode }}</span>
              <span class="passengers-bar__track"><i :class="loadTone(load.loadRate)" :style="{ width: `${Math.min(100, load.loadRate * 100)}%`, background: lineById(load.lineId)?.color }" /></span>
              <b :class="loadTone(load.loadRate)">{{ percent(load.loadRate) }}</b>
            </button>
          </div>
        </section>
      </template>

      <template v-else>
        <div class="cu-hero">
          <span class="cu-badge cu-badge--lg" :style="{ '--badge': lineById(activeLoad.lineId)?.color ?? '#777' }" data-i18n-skip>{{ lineById(activeLoad.lineId)?.shortCode }}</span>
          <div class="cu-hero__copy">
            <h2 class="cu-hero__title" data-i18n-skip>{{ activeLoad.lineName }}</h2>
            <p class="cu-hero__text">Charge maximale de {{ percent(activeLoad.loadRate) }} sur la journée.</p>
          </div>
        </div>
        <div class="cu-stats">
          <div class="cu-stat"><span class="cu-stat__value">{{ integer(activeLoad.transportedBoardings) }}</span><span class="cu-stat__label">embarquements</span></div>
          <div class="cu-stat"><span class="cu-stat__value">{{ integer(activeLoad.transferBoardings) }}</span><span class="cu-stat__label">après une correspondance</span></div>
          <div class="cu-stat" :class="activeLoad.leftBehindPassengers > 0 ? 'is-bad' : ''"><span class="cu-stat__value">{{ integer(activeLoad.leftBehindPassengers) }}</span><span class="cu-stat__label">laissés sur le quai</span></div>
          <div class="cu-stat" :class="loadTone(activeLoad.loadRate)"><span class="cu-stat__value">{{ percent(activeLoad.loadRate) }}</span><span class="cu-stat__label">taux de charge</span></div>
        </div>
        <p v-if="activeLoad.loadRate >= 1" class="cu-note cu-note--danger"><strong>Ligne saturée.</strong> Ajoutez des véhicules, augmentez le niveau de service ou créez une ligne parallèle.</p>
        <p v-else-if="activeLoad.loadRate >= .85" class="cu-note cu-note--warn"><strong>Proche de la saturation.</strong> Un renfort en heure de pointe éviterait des quais bondés.</p>
        <p v-else class="cu-note cu-note--good"><strong>Confortable.</strong> La ligne absorbe la demande actuelle.</p>
      </template>
    </section>
  </div>
</template>

<style scoped>
.passengers-split{--cu-list-width:300px;height:100%}
.passengers-rate.is-warn,.passengers-bars b.is-warn{color:var(--cu-amber)}
.passengers-rate.is-bad,.passengers-bars b.is-bad{color:var(--cu-rose)}
.passengers-bars{display:grid;gap:6px}
.passengers-bar{display:grid;grid-template-columns:auto minmax(0,1fr) 56px;align-items:center;gap:12px;padding:6px 8px;border:0;border-radius:var(--cu-r-m);background:transparent;color:inherit;font:inherit;cursor:pointer}
.passengers-bar:hover{background:var(--cu-hover)}
.passengers-bar__track{height:10px;border-radius:5px;background:var(--cu-raised-2);overflow:hidden}
.passengers-bar__track i{display:block;height:100%;border-radius:inherit}
.passengers-bar b{font-family:var(--cu-font-display);font-size:calc(15px * var(--cu-s));text-align:right;font-variant-numeric:tabular-nums}
</style>
