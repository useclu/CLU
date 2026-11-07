<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import CountryFlag from '../common/CountryFlag.vue'
import { useGameI18n } from '../../composables/useGameI18n'
import { currentGameLocale } from '../../config/i18n'
import { searchWorldCities } from '../../utils/worldCitySearch'
import { normalizeWorldTerritorySettings } from '../../engine/territory/world'
import { WORLD_DEFAULT_RADIUS_KM } from '../../config/worldMap'
import type { GameWorldCitySearchResult, GameWorldTerritorySettings } from '../../types/worldTerritory'

const props = defineProps<{ modelValue: GameWorldTerritorySettings | null }>()
const emit = defineEmits<{ 'update:modelValue': [value: GameWorldTerritorySettings | null] }>()
const i18n = useGameI18n()

const query = ref('')
const results = ref<GameWorldCitySearchResult[]>([])
const busy = ref(false)
const error = ref<string | null>(null)
const searched = ref(false)
let debounceTimer: ReturnType<typeof setTimeout> | null = null
let requestVersion = 0

const selected = computed(() => normalizeWorldTerritorySettings(props.modelValue))

function clearDebounce() {
  if (debounceTimer !== null) {
    clearTimeout(debounceTimer)
    debounceTimer = null
  }
}

async function runSearch(rawQuery = query.value) {
  const normalized = rawQuery.trim()
  if (normalized.length < 2) {
    requestVersion += 1
    results.value = []
    error.value = null
    searched.value = false
    busy.value = false
    return
  }

  const version = ++requestVersion
  busy.value = true
  error.value = null
  searched.value = true
  try {
    const next = await searchWorldCities(normalized, currentGameLocale())
    if (version !== requestVersion) return
    results.value = next
    if (!next.length) error.value = i18n.t('Aucune ville trouvée. Essayez avec le pays ou la région.')
  }
  catch (cause) {
    if (version !== requestVersion) return
    if (cause instanceof DOMException && cause.name === 'AbortError') return
    error.value = i18n.t('Recherche de ville indisponible.')
    results.value = []
  }
  finally {
    if (version === requestVersion) busy.value = false
  }
}


function selectCity(result: GameWorldCitySearchResult) {
  emit('update:modelValue', {
    version: 1,
    cityName: result.cityName,
    displayName: result.displayName,
    countryName: result.countryName,
    countryCode: result.countryCode,
    adminName: result.adminName,
    longitude: result.longitude,
    latitude: result.latitude,
    radiusKm: selected.value?.radiusKm ?? WORLD_DEFAULT_RADIUS_KM,
    preferredLocale: result.preferredLocale,
    estimatedPopulation: result.estimatedPopulation,
    osmType: result.osmType,
    osmId: result.osmId,
  })
}

function isSelected(result: GameWorldCitySearchResult) {
  const current = selected.value
  return Boolean(current
    && current.countryCode === result.countryCode
    && current.cityName === result.cityName
    && Math.abs(current.latitude - result.latitude) < .01
    && Math.abs(current.longitude - result.longitude) < .01)
}

function compactPopulation(value: number) {
  return new Intl.NumberFormat(currentGameLocale(), { notation: 'compact', maximumFractionDigits: 1 }).format(value)
}

watch(query, value => {
  clearDebounce()
  const normalized = value.trim()
  if (normalized.length < 2) {
    void runSearch('')
    return
  }
  debounceTimer = setTimeout(() => {
    debounceTimer = null
    void runSearch(normalized)
  }, 320)
})

onBeforeUnmount(clearDebounce)
</script>

<template>
  <section class="world-picker">
    <label class="cu-field world-picker__search">
      <span>{{ i18n.t('Ville de départ') }}</span>
      <div class="world-picker__input-wrap">
        <span class="world-picker__glass" aria-hidden="true" />
        <input v-model="query" type="search" maxlength="120" :placeholder="i18n.t('Rechercher une ville')" autocomplete="off" spellcheck="false">
        <span v-if="busy" class="world-picker__busy" aria-hidden="true" />
      </div>
    </label>

    <div v-if="results.length" class="world-picker__results" role="listbox" :aria-label="i18n.t('Résultats de recherche')">
      <button
        v-for="result in results"
        :key="`${result.countryCode}:${result.cityName}:${result.adminName ?? ''}:${result.latitude.toFixed(4)}:${result.longitude.toFixed(4)}`"
        type="button"
        class="cu-row"
        role="option"
        :aria-selected="isSelected(result)"
        @click="selectCity(result)"
      >
        <span class="world-picker__flag"><CountryFlag :code="result.countryCode" /></span>
        <span class="cu-row__copy">
          <span class="cu-row__title">{{ result.cityName }}</span>
          <span class="cu-row__sub">{{ [result.adminName, result.countryName].filter(Boolean).join(', ') }}</span>
        </span>
        <span v-if="result.estimatedPopulation" class="cu-row__meta">{{ compactPopulation(result.estimatedPopulation) }}</span>
      </button>
    </div>

    <p v-else-if="error" class="cu-note cu-note--danger">{{ error }}</p>
    <p v-else-if="searched && !busy" class="cu-text world-picker__hint">{{ i18n.t('Aucun résultat exploitable.') }}</p>
    <p v-else-if="!searched" class="cu-text world-picker__hint">{{ i18n.t('Tapez au moins deux lettres : Rennes, Lyon, Montréal, Tokyo…') }}</p>
  </section>
</template>

<style scoped>
.world-picker{display:grid;align-content:start;gap:12px;min-height:0;padding:4px 2px}
.world-picker__input-wrap{position:relative}
.world-picker__input-wrap input{padding-left:40px!important;padding-right:40px!important;height:48px!important}
.world-picker__glass{position:absolute;left:15px;top:50%;width:14px;height:14px;margin-top:-8px;border:2px solid var(--cu-text-3);border-radius:50%;pointer-events:none}
.world-picker__glass::after{content:'';position:absolute;right:-6px;bottom:-5px;width:7px;height:2px;border-radius:2px;background:var(--cu-text-3);transform:rotate(45deg)}
.world-picker__busy{position:absolute;right:14px;top:50%;width:16px;height:16px;margin-top:-8px;border-radius:50%;border:2px solid var(--cu-line-strong);border-top-color:var(--cu-accent);animation:world-picker-spin .8s linear infinite}
@keyframes world-picker-spin{to{transform:rotate(360deg)}}
.world-picker__results{display:grid;gap:2px}
.world-picker__flag{width:38px;height:30px;display:grid;place-items:center;border-radius:8px;background:var(--cu-raised)}
.world-picker__flag :deep(.country-flag){width:26px;height:18px}
.world-picker__hint{padding:2px 4px}
@media (prefers-reduced-motion: reduce){.world-picker__busy{animation:none}}
</style>
