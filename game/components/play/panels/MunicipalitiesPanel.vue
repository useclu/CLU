<script setup lang="ts">
import { formatGameInteger, formatGameCurrencyCompact } from '../../../config/i18n'
import { computed, ref } from 'vue'
import CuIcon from '../../ui/CuIcon.vue'
import { focusGameMapPoint } from '../../../utils/mapBridge'
import { useGameTerritory } from '../../../composables/useGameTerritory'
import { useGameMunicipalities } from '../../../composables/useGameMunicipalities'

const territory = useGameTerritory()
const municipalities = useGameMunicipalities()

const departmentLabels: Record<string, string> = {
  '75': 'Paris', '77': 'Seine-et-Marne', '78': 'Yvelines', '91': 'Essonne',
  '92': 'Hauts-de-Seine', '93': 'Seine-Saint-Denis', '94': 'Val-de-Marne', '95': 'Val-d’Oise',
}

const territorialUnitPlural = computed(() => 'Départements')
const territorialUnitServedLabel = computed(() => 'Départements desservis')

function departmentLabel(code: string) {
  return territory.territoryDefinition.value.departments.find(item => item.code === code)?.name ?? departmentLabels[code] ?? code
}

const departments = computed(() => {
  const map = new Map<string, { code: string; population: number; stations: number; municipalities: number }>()
  for (const municipality of territory.summary.value.municipalities) {
    const current = map.get(municipality.departmentCode) ?? { code: municipality.departmentCode, population: 0, stations: 0, municipalities: 0 }
    current.population += municipality.population
    current.stations += municipality.stationCount
    current.municipalities += 1
    map.set(municipality.departmentCode, current)
  }
  return [...map.values()].sort((a, b) => a.code.localeCompare(b.code))
})
function integer(value: number) { return formatGameInteger(value) }

/* V2 — à gauche : les communes (desservies d'abord) ; à droite : la fiche. */
const search = ref('')
const selectedCode = ref<string | null>(null)
const sortedMunicipalities = computed(() => {
  const query = search.value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()
  return territory.summary.value.municipalities
    .filter(item => !query || item.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().includes(query))
    .slice()
    .sort((a, b) => (b.stationCount > 0 ? 1 : 0) - (a.stationCount > 0 ? 1 : 0) || b.population - a.population)
    .slice(0, 300)
})
const selected = computed(() => territory.summary.value.municipalities.find(item => item.code === selectedCode.value) ?? null)
function relationTone(score: number) { return score >= 60 ? 'good' : score >= 42 ? 'idle' : score >= 25 ? 'warn' : 'bad' }
function showOnMap(code: string) {
  const municipality = territory.municipalities.value.find(item => item.code === code)
  if (!municipality) return
  focusGameMapPoint((municipality.bounds.west + municipality.bounds.east) / 2, (municipality.bounds.south + municipality.bounds.north) / 2, 12.5)
}
function money(value: number) { return formatGameCurrencyCompact(value) }
function relation(code: string) { return municipalities.state.value?.relations.find(item => item.code === code) ?? null }
function relationLabel(score: number) {
  if (score >= 75) return 'Très favorable'
  if (score >= 60) return 'Favorable'
  if (score >= 42) return 'Neutre'
  if (score >= 25) return 'Réticente'
  return 'Opposée'
}
</script>

<template>
  <div class="cu-split municipality-split">
    <nav class="cu-list" aria-label="Communes">
      <button type="button" class="cu-row" :aria-current="!selected" @click="selectedCode = null">
        <span class="cu-tile"><CuIcon name="territory" /></span>
        <span class="cu-row__copy"><span class="cu-row__title">Vue d’ensemble</span><span class="cu-row__sub">{{ territory.summary.value.municipalitiesServed }} {{ territory.summary.value.municipalitiesServed > 1 ? 'communes desservies' : 'commune desservie' }}</span></span>
      </button>
      <label class="municipality-search"><CuIcon name="search" :size="16" /><input v-model="search" type="search" placeholder="Rechercher une commune…" aria-label="Rechercher une commune"></label>
      <button v-for="municipality in sortedMunicipalities" :key="municipality.code" type="button" class="cu-row" :aria-current="selectedCode === municipality.code" @click="selectedCode = municipality.code">
        <span class="municipality-dot" :class="`is-${municipality.stationCount > 0 ? relationTone(municipalities.relationScore(municipality.code)) : 'none'}`" />
        <span class="cu-row__copy"><span class="cu-row__title" data-i18n-skip>{{ municipality.name }}</span><span class="cu-row__sub">{{ integer(municipality.population) }} hab.{{ municipality.stationCount ? ` · ${municipality.stationCount} station${municipality.stationCount > 1 ? 's' : ''}` : ' · non desservie' }}</span></span>
      </button>
    </nav>

    <section class="cu-detail">
      <template v-if="!selected">
        <div class="cu-hero">
          <span class="cu-tile cu-tile--lg"><CuIcon name="territory" :size="28" /></span>
          <div class="cu-hero__copy"><h2 class="cu-hero__title">Votre territoire</h2><p class="cu-hero__text">Qui vous desservez, et la relation que vous entretenez avec chaque commune. Les demandes des élus arrivent dans « Suivi ».</p></div>
        </div>
        <div class="cu-stats">
          <div class="cu-stat"><span class="cu-stat__value">{{ integer(territory.summary.value.populationServed) }}</span><span class="cu-stat__label">habitants desservis</span></div>
          <div class="cu-stat"><span class="cu-stat__value">{{ territory.summary.value.municipalitiesServed }}</span><span class="cu-stat__label">communes desservies</span></div>
          <div class="cu-stat"><span class="cu-stat__value">{{ integer(territory.summary.value.coveredStationCount) }}</span><span class="cu-stat__label">stations couvertes</span></div>
        </div>
        <section v-if="departments.length > 1" class="cu-section">
          <h3 class="cu-section__title">{{ territorialUnitPlural }}</h3>
          <div class="cu-facts">
            <div v-for="department in departments" :key="department.code" class="cu-fact"><span><b>{{ department.code }}</b> {{ departmentLabel(department.code) }} · {{ department.municipalities }} commune{{ department.municipalities > 1 ? 's' : '' }}</span><strong>{{ integer(department.population) }} hab. · {{ department.stations }} st.</strong></div>
          </div>
        </section>
        <p v-if="territory.summary.value.uncoveredStationCount > 0" class="cu-note cu-note--warn">{{ territory.summary.value.uncoveredStationCount > 1 ? `${territory.summary.value.uncoveredStationCount} stations sont hors des communes chargées. Elles restent exploitables mais ne comptent pas dans le calcul territorial.` : '1 station est hors des communes chargées. Elle reste exploitable mais ne compte pas dans le calcul territorial.' }}</p>
      </template>

      <template v-else>
        <div class="cu-hero">
          <span class="cu-tile cu-tile--lg"><CuIcon name="territory" :size="28" /></span>
          <div class="cu-hero__copy"><h2 class="cu-hero__title" data-i18n-skip>{{ selected.name }}</h2><p class="cu-hero__text">{{ departmentLabel(selected.departmentCode) }} · {{ integer(selected.population) }} habitants</p></div>
        </div>
        <div class="cu-actions"><button type="button" class="cu-btn cu-btn--sm" @click="showOnMap(selected.code)"><CuIcon name="map-pin" :size="16" />Voir sur la carte</button></div>
        <div class="cu-stats">
          <div class="cu-stat"><span class="cu-stat__value">{{ selected.stationCount }}</span><span class="cu-stat__label">station(s)</span></div>
          <div class="cu-stat"><span class="cu-stat__value">{{ selected.lineCount }}</span><span class="cu-stat__label">ligne(s)</span></div>
          <div class="cu-stat" :class="`is-${relationTone(municipalities.relationScore(selected.code)) === 'good' ? 'good' : relationTone(municipalities.relationScore(selected.code)) === 'bad' ? 'bad' : relationTone(municipalities.relationScore(selected.code)) === 'warn' ? 'warn' : ''}`"><span class="cu-stat__value">{{ municipalities.relationScore(selected.code) }}/100</span><span class="cu-stat__label">relation : {{ relationLabel(municipalities.relationScore(selected.code)).toLowerCase() }}</span></div>
        </div>
        <div v-if="relation(selected.code)" class="cu-facts">
          <div class="cu-fact"><span>Accords réalisés</span><strong>{{ relation(selected.code)?.completedRequests }}</strong></div>
          <div class="cu-fact"><span>Demandes refusées</span><strong>{{ relation(selected.code)?.refusedRequests }}</strong></div>
          <div class="cu-fact"><span>Cofinancements obtenus</span><strong>{{ money(relation(selected.code)?.totalFundingGranted ?? 0) }}</strong></div>
        </div>
        <p v-if="!selected.stationCount" class="cu-note cu-note--warn"><strong>Commune non desservie.</strong> Ses habitants n’ont pas encore accès à votre réseau.</p>
      </template>
    </section>
  </div>
</template>

<style scoped>
.municipality-split{--cu-list-width:300px;height:100%}
.municipality-search{display:flex;align-items:center;gap:8px;margin:10px 4px 8px;padding:0 10px;height:40px;border:1px solid var(--cu-line-strong);border-radius:var(--cu-r-m);background:var(--cu-raised);color:var(--cu-text-3)}
.municipality-search input{flex:1;min-width:0;height:100%;border:0;background:transparent;color:var(--cu-text);font:inherit;outline:none}
.municipality-dot{width:10px;height:10px;margin:0 4px;border-radius:50%;background:var(--cu-line-strong)}
.municipality-dot.is-good{background:var(--cu-green)}
.municipality-dot.is-idle{background:var(--cu-accent)}
.municipality-dot.is-warn{background:var(--cu-amber)}
.municipality-dot.is-bad{background:var(--cu-rose)}
</style>
