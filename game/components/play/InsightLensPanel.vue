<script setup lang="ts">
import { computed } from 'vue'
import CuIcon, { type CuIconName } from '../ui/CuIcon.vue'
import { formatGameInteger } from '../../config/i18n'
import type { GameMapInsightMode, GameMapMunicipalityInsight } from '../../types/mapInsights'
import type { GameLineDailySimulation } from '../../types/simulation'
import type { GameLine } from '../../types/network'

/**
 * V2 — « Lecture du territoire » : les calques de la carte à gauche, ce qu'ils
 * montrent à droite (légende, mode d'emploi, et où regarder en premier).
 */
const props = defineProps<{
  mode: GameMapInsightMode
  insights: GameMapMunicipalityInsight[]
  lineReports: GameLineDailySimulation[]
  lines: GameLine[]
}>()
const emit = defineEmits<{
  'update:mode': [mode: GameMapInsightMode]
  close: []
  focusMunicipality: [code: string]
  focusLine: [lineId: string]
}>()

interface Lens {
  id: GameMapInsightMode
  icon: CuIconName
  title: string
  sub: string
  text: string
  ramp?: string[]
  low?: string
  high?: string
  listTitle?: string
}

const LENSES: Lens[] = [
  { id: 'NONE', icon: 'territory', title: 'Carte normale', sub: 'Sans calque', text: 'La carte telle quelle : rues, voies ferrées et votre réseau. Choisissez un calque pour lire le territoire.' },
  { id: 'POPULATION', icon: 'people', title: 'Population', sub: 'Où vivent les habitants', text: 'Les communes les plus claires sont les plus grands bassins de voyageurs.', ramp: ['#172129', '#275a63', '#3c9ca5', '#72e5ea'], low: 'Peu peuplé', high: 'Très peuplé', listTitle: 'Les plus peuplées' },
  { id: 'ACCESSIBILITY', icon: 'map-pin', title: 'Accessibilité', sub: 'Qualité de desserte', text: 'Le niveau de desserte en transports publics. Les zones rouges attendent une ligne.', ramp: ['#8c4a51', '#b6934a', '#75a95e', '#4ac889'], low: 'Mal desservi', high: 'Bien relié', listTitle: 'Les moins bien desservies' },
  { id: 'GROWTH', icon: 'chart', title: 'Croissance', sub: 'Évolution de la population', text: 'Les communes qui gagnent ou perdent des habitants. Une bonne desserte fait grandir une commune.', ramp: ['#8d5260', '#35434a', '#477a62', '#61ce8c'], low: 'En recul', high: 'En croissance', listTitle: 'Les plus dynamiques' },
  { id: 'POTENTIAL', icon: 'sparkle', title: 'Besoin de desserte', sub: 'Où construire ensuite', text: 'Beaucoup d’habitants, peu de desserte : c’est là qu’une nouvelle ligne rapportera le plus.', ramp: ['#1f2a30', '#55513c', '#a8733e', '#f3b65f'], low: 'Faible', high: 'Fort', listTitle: 'À desservir en priorité' },
  { id: 'FLOW', icon: 'network', title: 'Flux voyageurs', sub: 'Qui roule où', text: 'Les voyageurs réellement transportés hier. Plus une ligne est épaisse et chaude, plus elle porte de monde.', ramp: ['#435866', '#6fa7c9', '#72e5ea', '#f3b65f'], low: 'Peu fréquenté', high: 'Très fréquenté', listTitle: 'Lignes les plus fréquentées' },
  { id: 'SATURATION', icon: 'alert', title: 'Saturation', sub: 'Charge des véhicules', text: 'La charge au tronçon le plus chargé de chaque ligne. En rouge, il faut plus de passages ou de plus grands véhicules.', ramp: ['#72d5a0', '#d7d46f', '#efb75f', '#ef7373'], low: 'Fluide', high: 'Capacité dépassée', listTitle: 'Tronçons les plus chargés' },
]

const lens = computed(() => LENSES.find(item => item.id === props.mode) ?? LENSES[0]!)

interface Pick { key: string; title: string; value: string; color?: string; code?: string; lineId?: string }

const lineById = computed(() => new Map(props.lines.map(line => [line.id, line])))

const picks = computed<Pick[]>(() => {
  const communes = props.insights.filter(item => item.population > 0)
  const name = (item: GameMapMunicipalityInsight) => item.name || item.code
  switch (props.mode) {
    case 'POPULATION':
      return [...communes].sort((a, b) => b.population - a.population).slice(0, 4)
        .map(item => ({ key: item.code, code: item.code, title: name(item), value: `${formatGameInteger(item.population)} hab.` }))
    case 'ACCESSIBILITY':
      return [...communes].filter(item => item.population >= 2_000).sort((a, b) => a.accessibility - b.accessibility || b.population - a.population).slice(0, 4)
        .map(item => ({ key: item.code, code: item.code, title: name(item), value: `${Math.round(item.accessibility)}/100` }))
    case 'GROWTH':
      return [...communes].sort((a, b) => b.growthRate - a.growthRate).slice(0, 4)
        .map(item => ({ key: item.code, code: item.code, title: name(item), value: `${item.growthRate >= 0 ? '+' : ''}${(item.growthRate * 100).toFixed(1).replace('.', ',')} %` }))
    case 'POTENTIAL':
      return [...communes].sort((a, b) => b.potential - a.potential).slice(0, 4)
        .map(item => ({ key: item.code, code: item.code, title: name(item), value: `${Math.round(item.potential)}/100` }))
    case 'FLOW':
      return [...props.lineReports].map(report => ({ report, flow: report.networkRoutedPassengers ?? report.passengers ?? 0 }))
        .filter(item => item.flow > 0).sort((a, b) => b.flow - a.flow).slice(0, 4)
        .map(({ report, flow }) => ({ key: report.lineId, lineId: report.lineId, title: lineById.value.get(report.lineId)?.name ?? report.lineName, value: `${formatGameInteger(flow)} voy.`, color: lineById.value.get(report.lineId)?.color }))
    case 'SATURATION':
      return [...props.lineReports].filter(report => (report.bottleneckSegmentLoadRate ?? 0) > 0)
        .sort((a, b) => (b.bottleneckSegmentLoadRate ?? 0) - (a.bottleneckSegmentLoadRate ?? 0)).slice(0, 4)
        .map(report => ({ key: report.lineId, lineId: report.lineId, title: report.bottleneckSegmentName || (lineById.value.get(report.lineId)?.name ?? report.lineName), value: `${Math.round((report.bottleneckSegmentLoadRate ?? 0) * 100)} %`, color: lineById.value.get(report.lineId)?.color }))
    default:
      return []
  }
})

const emptyPicks = computed(() => props.mode === 'FLOW' || props.mode === 'SATURATION'
  ? 'Ouvrez une ligne et passez une journée : les chiffres d’hier apparaîtront ici.'
  : 'Les communes du territoire apparaîtront ici.')

function choose(id: GameMapInsightMode) {
  emit('update:mode', id)
}

function openPick(pick: Pick) {
  if (pick.code) emit('focusMunicipality', pick.code)
  else if (pick.lineId) emit('focusLine', pick.lineId)
}
</script>

<template>
  <aside class="lens-panel cu-shell" aria-labelledby="lens-panel-title">
    <header class="cu-head">
      <span class="cu-tile"><CuIcon name="layers" /></span>
      <div class="cu-head__copy">
        <h2 id="lens-panel-title" class="cu-head__title">Lecture du territoire</h2>
        <p class="cu-head__sub">Un calque à la fois, pour voir ce que la carte ne dit pas.</p>
      </div>
      <button class="cu-close" type="button" aria-label="Fermer" @click="emit('close')"><CuIcon name="close" :size="18" /></button>
    </header>
    <div class="cu-split lens-split">
      <nav class="cu-list" aria-label="Calques">
        <button v-for="item in LENSES" :key="item.id" type="button" class="cu-row" :aria-current="mode === item.id" @click="choose(item.id)">
          <span class="cu-tile"><CuIcon :name="item.icon" :size="18" /></span>
          <span class="cu-row__copy"><span class="cu-row__title">{{ item.title }}</span><span class="cu-row__sub">{{ item.sub }}</span></span>
          <span v-if="item.ramp" class="lens-swatch" :style="{ background: `linear-gradient(90deg, ${item.ramp.join(', ')})` }" aria-hidden="true" />
        </button>
      </nav>
      <section class="cu-detail lens-detail">
        <div>
          <h3 class="lens-title">{{ lens.title }}</h3>
          <p class="lens-text">{{ lens.text }}</p>
        </div>
        <div v-if="lens.ramp" class="lens-legend">
          <span class="lens-ramp" :style="{ background: `linear-gradient(90deg, ${lens.ramp.join(', ')})` }" />
          <span class="lens-ends"><span>{{ lens.low }}</span><span>{{ lens.high }}</span></span>
        </div>
        <section v-if="lens.listTitle" class="lens-picks">
          <h4>{{ lens.listTitle }}</h4>
          <button v-for="pick in picks" :key="pick.key" type="button" class="lens-pick" @click="openPick(pick)">
            <i v-if="pick.color" :style="{ background: pick.color }" aria-hidden="true" />
            <CuIcon v-else name="map-pin" :size="15" />
            <span data-i18n-skip>{{ pick.title }}</span>
            <b>{{ pick.value }}</b>
          </button>
          <p v-if="!picks.length" class="lens-empty">{{ emptyPicks }}</p>
        </section>
      </section>
    </div>
  </aside>
</template>

<style scoped>
.lens-panel{position:absolute;z-index:31;right:72px;bottom:110px;width:min(700px,calc(100vw - 190px));height:min(470px,calc(100dvh - 220px));display:grid;grid-template-rows:auto minmax(0,1fr);animation:lens-in .22s var(--cu-ease) both}
.lens-split{--cu-list-width:290px;min-height:0}
.lens-swatch{width:30px;height:8px;border-radius:99px;flex:none;opacity:.9}
.lens-detail{gap:18px;align-content:start}
.lens-title{margin:0;font-family:var(--cu-font-display);font-size:calc(24px * var(--cu-s));font-weight:700;line-height:1.1}
.lens-text{margin:6px 0 0;color:var(--cu-text-2);font-size:calc(14px * var(--cu-s));line-height:1.5;max-width:46ch}
.lens-legend{display:grid;gap:6px}
.lens-ramp{height:12px;border-radius:99px;box-shadow:inset 0 0 0 1px rgb(255 255 255 / 8%)}
.lens-ends{display:flex;justify-content:space-between;color:var(--cu-text-2);font-size:calc(12.5px * var(--cu-s))}
.lens-picks{display:grid;gap:4px}
.lens-picks h4{margin:0 0 4px;font-size:calc(13px * var(--cu-s));font-weight:600;color:var(--cu-text-2)}
.lens-pick{display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:10px;min-height:40px;padding:0 12px;border:0;border-radius:11px;background:var(--cu-raised);color:var(--cu-text);font:inherit;font-size:calc(14px * var(--cu-s));text-align:left;cursor:pointer}
.lens-pick:hover{background:var(--cu-hover)}
.lens-pick i{width:10px;height:10px;border-radius:50%}
.lens-pick :deep(.cu-icon){color:var(--cu-text-3)}
.lens-pick span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.lens-pick b{font-family:var(--cu-font-display);font-weight:600;font-variant-numeric:tabular-nums}
.lens-empty{margin:0;color:var(--cu-text-3);font-size:calc(13px * var(--cu-s));line-height:1.5}
@keyframes lens-in{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
@media(max-width:760px){.lens-panel{left:8px;right:8px;bottom:150px;width:auto;height:min(520px,calc(100dvh - 240px))}}
@media(prefers-reduced-motion:reduce){.lens-panel{animation:none}}
</style>
