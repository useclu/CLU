<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import CuIcon from '../../ui/CuIcon.vue'
import { formatGameCurrencyCompact } from '../../../config/i18n'
import { getMissionRouteOptions } from '../../../engine/timetable'
import { headwayByDay, MISSION_HEADWAYS, MISSION_PATTERN_INFO, missionGroupLabel, type MissionGroup } from '../../../engine/missions'
import { findLineStation } from '../../../engine/network/geometry'
import { useGameMissions } from '../../../composables/useGameMissions'
import { useGameRollingStock } from '../../../composables/useGameRollingStock'
import { useGameTransitRuntime } from '../../../composables/useGameTransitRuntime'
import type { GameLine, GameMissionPattern } from '../../../types/network'

/**
 * Lot 3 — missions d'une ligne RER / train : la liste à gauche, la mission à droite.
 * Un modèle, une fréquence, les arrêts sur le schéma de ligne. La grille se génère seule.
 */
const props = withDefaults(defineProps<{ line: GameLine; canEdit?: boolean; lockedReason?: string | null }>(), { canEdit: true, lockedReason: null })
const emit = defineEmits<{ openTracks: [] }>()

const missions = useGameMissions()
const rollingStock = useGameRollingStock()
const transit = useGameTransitRuntime()

const usesMissions = computed(() => props.line.schedule?.mode === 'TIMETABLE')
const groups = computed<MissionGroup[]>(() => missions.groups(props.line))
const selectedId = ref<string | null>(null)
const selected = computed(() => groups.value.find(group => group.id === selectedId.value) ?? groups.value[0] ?? null)
const stats = computed(() => selected.value ? missions.stats(props.line, selected.value) : null)
const busy = ref(false)
const error = ref<string | null>(null)

watch(groups, list => {
  if (!list.some(group => group.id === selectedId.value)) selectedId.value = list[0]?.id ?? null
}, { immediate: true })

const PATTERNS: GameMissionPattern[] = ['OMNIBUS', 'SEMI_DIRECT', 'DIRECT']
const requiredVehicles = computed(() => rollingStock.requiredVehicles(props.line))
const missingVehicles = computed(() => Math.max(0, requiredVehicles.value - Math.max(0, props.line.vehicleCount ?? 0)))
const missingCost = computed(() => missingVehicles.value > 0 ? rollingStock.purchaseCost(props.line.mode, missingVehicles.value, props.line.rollingStockModelId) : 0)
const activeGroups = computed(() => groups.value.filter(group => group.enabled).length)

/** Les relations terminus ↔ terminus, une seule fois par paire. */
const routePairs = computed(() => {
  const seen = new Set<string>()
  return getMissionRouteOptions(props.line).filter(option => {
    const ids = option.stationIds
    const key = [ids[0], ids[ids.length - 1]].sort().join('|')
    if (seen.has(key)) return false
    seen.add(key)
    return true
  }).map(option => ({ ...option, label: `${option.originName} ↔ ${option.destinationName}` }))
})
function sameRoute(group: MissionGroup, stationIds: string[]) {
  const a = group.routeStationIds
  return (a[0] === stationIds[0] && a[a.length - 1] === stationIds[stationIds.length - 1])
    || (a[0] === stationIds[stationIds.length - 1] && a[a.length - 1] === stationIds[0])
}

const strip = computed(() => {
  const group = selected.value
  if (!group) return []
  const stops = new Set(group.stopStationIds)
  return group.routeStationIds.map((id, index) => ({
    id,
    name: findLineStation(props.line, id)?.name ?? id,
    served: stops.has(id),
    terminus: index === 0 || index === group.routeStationIds.length - 1,
    hub: transit.stationInterchanges(props.line.id, id).length > 0,
  }))
})

const byDay = computed(() => selected.value?.headwayMinutes ? headwayByDay(selected.value.headwayMinutes) : null)

async function run(action: () => Promise<unknown>) {
  if (!props.canEdit || busy.value) return
  busy.value = true
  error.value = null
  try { await action() }
  catch (cause) { error.value = cause instanceof Error ? cause.message : 'Action impossible.' }
  finally { busy.value = false }
}

const enable = () => run(() => missions.enable(props.line.id))
const disable = () => run(() => missions.disable(props.line.id))
const add = () => run(async () => {
  const id = await missions.addGroup(props.line.id)
  if (id) selectedId.value = id
})
const setPattern = (pattern: GameMissionPattern) => selected.value && run(() => missions.setPattern(props.line.id, selected.value!.id, pattern))
const setHeadway = (minutes: number) => selected.value && run(() => missions.setHeadway(props.line.id, selected.value!.id, minutes))
const setPeak = (event: Event) => selected.value && run(() => missions.setPeakBoost(props.line.id, selected.value!.id, (event.target as HTMLInputElement).checked))
const setEnabled = (event: Event) => selected.value && run(() => missions.setEnabled(props.line.id, selected.value!.id, (event.target as HTMLInputElement).checked))
const setRoute = (stationIds: string[]) => selected.value && run(() => missions.setRoute(props.line.id, selected.value!.id, stationIds))
const toggleStop = (stationId: string) => selected.value && run(() => missions.toggleStop(props.line.id, selected.value!.id, stationId))
const remove = () => selected.value && run(() => missions.removeGroup(props.line.id, selected.value!.id))
const buyMissing = () => run(() => rollingStock.purchaseMissingForService(props.line.id))

function headwayText(group: MissionGroup) {
  if (!group.enabled) return 'Suspendue'
  if (group.headwayMinutes === null) return 'Grille manuelle'
  return `Toutes les ${group.headwayMinutes} min${group.peakBoost ? ', renfort en pointe' : ''}`
}
function minutes(value: number) {
  return `${Math.round(value)} min`
}
</script>

<template>
  <div class="lm">
    <p v-if="!canEdit" class="cu-note cu-note--warn">{{ lockedReason }}</p>

    <!-- Ligne encore en fréquence simple -->
    <section v-if="!usesMissions" class="lm-intro">
      <div class="lm-intro__diagram" aria-hidden="true">
        <span><b>Omnibus</b><i v-for="n in 7" :key="n" class="on" /></span>
        <span><b>Semi-direct</b><i v-for="n in 7" :key="n" :class="{ on: n === 1 || n === 3 || n === 5 || n === 7 }" /></span>
        <span><b>Direct</b><i v-for="n in 7" :key="n" :class="{ on: n === 1 || n === 4 || n === 7 }" /></span>
      </div>
      <div class="lm-intro__copy">
        <h3>Des trains qui ne s’arrêtent pas partout</h3>
        <p>Aujourd’hui, tous les trains de la ligne desservent toutes les gares. Avec des missions, vous pouvez faire rouler en plus des semi-directs et des directs : plus rapides pour les longs trajets, ils libèrent les omnibus.</p>
        <p class="lm-muted">CLU crée d’abord un omnibus aller-retour à la fréquence actuelle. Vous ajoutez ensuite les autres missions.</p>
        <div class="cu-actions">
          <button type="button" class="cu-btn cu-btn--primary" :disabled="!canEdit || busy" @click="enable">Passer en missions</button>
        </div>
      </div>
    </section>

    <template v-else>
      <div class="lm-summary">
        <div class="lm-summary__fact"><strong>{{ activeGroups }}</strong><span>mission{{ activeGroups > 1 ? 's' : '' }} en service</span></div>
        <div class="lm-summary__fact" :class="{ 'is-warn': missingVehicles > 0 }"><strong>{{ line.vehicleCount }} / {{ requiredVehicles }}</strong><span>trains disponibles / nécessaires</span></div>
        <button v-if="missingVehicles > 0" type="button" class="cu-btn cu-btn--sm cu-btn--primary" :disabled="!canEdit || busy" @click="buyMissing">Acheter {{ missingVehicles }} train{{ missingVehicles > 1 ? 's' : '' }} · {{ formatGameCurrencyCompact(missingCost) }}</button>
        <button type="button" class="cu-btn cu-btn--sm cu-btn--quiet lm-summary__back" :disabled="!canEdit || busy" title="Tous les trains s’arrêtent de nouveau partout. Vos missions sont gardées." @click="disable">Revenir à la fréquence simple</button>
      </div>
      <p v-if="missingVehicles > 0" class="cu-note cu-note--warn">Il manque {{ missingVehicles }} train{{ missingVehicles > 1 ? 's' : '' }} pour assurer toutes les missions : une partie des départs ne roulera pas.</p>

      <!-- Les missions : le choix, en haut -->
      <nav class="lm-tabs" aria-label="Missions">
        <button
          v-for="group in groups"
          :key="group.id"
          type="button"
          class="lm-tab"
          :class="[`pattern-${group.pattern.toLowerCase()}`, { off: !group.enabled }]"
          :aria-current="selected?.id === group.id"
          @click="selectedId = group.id"
        >
          <span class="lm-pattern-dot" aria-hidden="true" />
          <span class="lm-tab__copy"><strong>{{ MISSION_PATTERN_INFO[group.pattern].label }}</strong><small>{{ headwayText(group) }}</small></span>
        </button>
        <button type="button" class="lm-tab lm-tab--add" :disabled="!canEdit || busy" @click="add"><CuIcon name="plus" :size="16" />Ajouter</button>
      </nav>

      <!-- La mission choisie : les arrêts à gauche, les réglages à droite -->
      <section v-if="selected" class="lm-detail">
        <div class="lm-strip-wrap">
          <p class="lm-strip-title">Arrêts <span>Cliquez une gare pour la desservir ou la sauter.</span></p>
          <ol class="lm-strip" :style="{ '--line': line.color }">
            <li v-for="station in strip" :key="station.id" :class="{ served: station.served, terminus: station.terminus }">
              <button type="button" :disabled="!canEdit || busy || station.terminus" :aria-pressed="station.served" :title="station.terminus ? 'Terminus : toujours desservi' : station.served ? 'Sauter cette gare' : 'Desservir cette gare'" @click="toggleStop(station.id)">
                <i aria-hidden="true" />
                <span class="lm-strip__name" data-i18n-skip>{{ station.name }}</span>
                <span v-if="station.hub" class="lm-strip__hub" title="Correspondance"><CuIcon name="station" :size="14" /></span>
                <small v-if="!station.served">sans arrêt</small>
              </button>
            </li>
          </ol>
        </div>

        <div class="lm-settings">
          <header class="lm-head">
            <div>
              <h3>{{ MISSION_PATTERN_INFO[selected.pattern].label }}</h3>
              <p><span data-i18n-skip>{{ selected.originName }} ↔ {{ selected.destinationName }}</span> · {{ selected.missions.map(item => item.code).join(' · ') }}<template v-if="selected.legacy"> · ancienne grille</template></p>
            </div>
            <label class="cu-switch lm-enabled"><input type="checkbox" :checked="selected.enabled" :disabled="!canEdit || busy" @change="setEnabled"><span class="cu-switch__copy"><strong>En service</strong></span></label>
          </header>

          <div class="cu-field">
            <span>Desserte</span>
            <div class="cu-segment" role="radiogroup" aria-label="Desserte">
              <button v-for="pattern in PATTERNS" :key="pattern" type="button" role="radio" :aria-checked="selected.pattern === pattern" :aria-pressed="selected.pattern === pattern" :disabled="!canEdit || busy" @click="setPattern(pattern)">{{ MISSION_PATTERN_INFO[pattern].label }}</button>
            </div>
            <span class="cu-field__hint">{{ selected.pattern === 'CUSTOM' ? 'Arrêts choisis à la main. Choisissez un modèle pour repartir de la proposition de CLU.' : MISSION_PATTERN_INFO[selected.pattern].text }}</span>
          </div>

          <div v-if="routePairs.length > 1" class="cu-field">
            <span>Parcours</span>
            <div class="cu-segment" role="radiogroup" aria-label="Parcours">
              <button v-for="pair in routePairs" :key="pair.id" type="button" role="radio" :aria-checked="sameRoute(selected, pair.stationIds)" :aria-pressed="sameRoute(selected, pair.stationIds)" :disabled="!canEdit || busy" data-i18n-skip @click="setRoute(pair.stationIds)">{{ pair.label }}</button>
            </div>
          </div>

          <div class="cu-field">
            <span>Un train toutes les…</span>
            <div class="cu-segment lm-headways" role="radiogroup" aria-label="Fréquence">
              <button v-for="value in MISSION_HEADWAYS" :key="value" type="button" role="radio" :aria-checked="selected.headwayMinutes === value" :aria-pressed="selected.headwayMinutes === value" :disabled="!canEdit || busy" @click="setHeadway(value)">{{ value }} min</button>
            </div>
            <span v-if="byDay" class="cu-field__hint">En semaine de 5 h 30 à minuit. Samedi : toutes les {{ byDay.saturday }} min. Dimanche : toutes les {{ byDay.sunday }} min.</span>
            <span v-else class="cu-field__hint">Cette mission suit une grille saisie à la main. Choisissez une fréquence pour la régler simplement.</span>
          </div>
          <label class="cu-switch">
            <input type="checkbox" :checked="selected.peakBoost" :disabled="!canEdit || busy || selected.headwayMinutes === null" @change="setPeak">
            <span class="cu-switch__copy"><strong>Renfort aux heures de pointe</strong><small>Deux fois plus de trains de 7 h à 9 h 30 et de 16 h 30 à 19 h 30, en semaine.</small></span>
          </label>

          <div v-if="stats" class="cu-stats lm-stats">
            <div class="cu-stat"><span class="cu-stat__value">{{ minutes(stats.durationMinutes) }}</span><span class="cu-stat__label">de bout en bout</span></div>
            <div class="cu-stat" :class="{ 'is-good': stats.savedMinutes >= 1 }"><span class="cu-stat__value">{{ stats.savedMinutes >= 1 ? `−${minutes(stats.savedMinutes)}` : '—' }}</span><span class="cu-stat__label">gagnées sur l’omnibus</span></div>
            <div class="cu-stat"><span class="cu-stat__value">{{ stats.servedStops }} / {{ stats.totalStops }}</span><span class="cu-stat__label">gares desservies</span></div>
            <div class="cu-stat"><span class="cu-stat__value">{{ stats.vehicles }}</span><span class="cu-stat__label">trains pour cette mission</span></div>
          </div>

          <p v-if="stats && stats.idealSavedMinutes - stats.savedMinutes >= 1" class="cu-note cu-note--warn">Ce train pourrait gagner {{ minutes(stats.idealSavedMinutes - stats.savedMinutes) }} de plus : sans quatre voies ni gare de trois quais à proximité, il reste coincé derrière l’omnibus. <button type="button" class="lm-link" @click="emit('openTracks')">Voir les voies</button></p>
          <p v-if="error" class="cu-note cu-note--danger" role="alert">{{ error }}</p>
          <div class="cu-actions">
            <button type="button" class="cu-btn cu-btn--sm cu-btn--quiet cu-btn--danger" :disabled="!canEdit || busy" @click="remove"><CuIcon name="trash" :size="15" />Supprimer la mission</button>
          </div>
        </div>
      </section>
    </template>
  </div>
</template>

<style scoped>
.lm{container-type:inline-size;display:grid;gap:16px}
.lm-muted{color:var(--cu-text-3)}
.lm-link{padding:0;border:0;background:none;color:var(--cu-accent);font:inherit;font-weight:600;text-decoration:underline;text-underline-offset:3px;cursor:pointer}
.lm-intro{display:grid;grid-template-columns:minmax(220px,300px) minmax(0,1fr);gap:24px;align-items:center;padding:20px;border-radius:var(--cu-r-l);background:var(--cu-raised)}
.lm-intro__diagram{display:grid;gap:14px}
.lm-intro__diagram span{display:grid;grid-template-columns:84px repeat(7,1fr);align-items:center;position:relative}
.lm-intro__diagram span::before{content:'';position:absolute;left:84px;right:6px;top:50%;height:3px;border-radius:3px;background:var(--cu-line-strong)}
.lm-intro__diagram b{font-size:calc(12.5px * var(--cu-s));font-weight:600;color:var(--cu-text-2)}
.lm-intro__diagram i{position:relative;justify-self:center;width:11px;height:11px;border-radius:50%;border:2px solid var(--cu-line-strong);background:var(--cu-panel-solid)}
.lm-intro__diagram i.on{border-color:var(--cu-accent);background:var(--cu-accent)}
.lm-intro__copy{display:grid;gap:8px}
.lm-intro__copy h3{margin:0;font-family:var(--cu-font-display);font-size:calc(22px * var(--cu-s));font-weight:700}
.lm-intro__copy p{margin:0;color:var(--cu-text-2);font-size:calc(14px * var(--cu-s));line-height:1.5;max-width:60ch}
.lm-summary{display:flex;align-items:center;flex-wrap:wrap;gap:10px 22px}
.lm-summary__fact{display:grid;gap:1px}
.lm-summary__fact strong{font-family:var(--cu-font-display);font-size:calc(20px * var(--cu-s));font-weight:700;font-variant-numeric:tabular-nums}
.lm-summary__fact span{color:var(--cu-text-2);font-size:calc(12.5px * var(--cu-s))}
.lm-summary__fact.is-warn strong{color:var(--cu-amber)}
.lm-summary__back{margin-left:auto}
.lm-tabs{display:flex;flex-wrap:wrap;gap:8px}
.lm-tab{display:inline-flex;align-items:center;gap:10px;min-height:48px;padding:6px 14px 6px 12px;border:1px solid var(--cu-line);border-radius:14px;background:var(--cu-raised);color:var(--cu-text);font:inherit;text-align:left;cursor:pointer}
.lm-tab:hover:not(:disabled){border-color:var(--cu-line-strong)}
.lm-tab[aria-current='true']{border-color:var(--cu-accent-line);background:var(--cu-accent-soft)}
.lm-tab.off{opacity:.55}
.lm-tab__copy{display:grid;gap:1px}
.lm-tab__copy strong{font-size:calc(14px * var(--cu-s));font-weight:600}
.lm-tab__copy small{color:var(--cu-text-2);font-size:calc(12px * var(--cu-s))}
.lm-pattern-dot{flex:none;width:12px;height:12px;border-radius:50%;background:var(--dot,var(--cu-accent));box-shadow:0 0 0 3px color-mix(in srgb,var(--dot,var(--cu-accent)) 22%,transparent)}
.pattern-omnibus{--dot:var(--cu-accent)}
.pattern-semi_direct{--dot:var(--cu-amber)}
.pattern-direct{--dot:var(--cu-rose)}
.pattern-custom{--dot:var(--cu-text-3)}
.lm-tab--add{gap:6px;border-style:dashed;color:var(--cu-text-2);font-weight:600;font-size:calc(13px * var(--cu-s))}
.lm-detail{display:grid;grid-template-columns:minmax(200px,250px) minmax(0,1fr);gap:22px;align-items:start;padding:18px;border-radius:var(--cu-r-l);background:var(--cu-raised)}
.lm-settings{display:grid;gap:16px;min-width:0}
.lm-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px}
.lm-head h3{margin:0;font-family:var(--cu-font-display);font-size:calc(19px * var(--cu-s));font-weight:700;line-height:1.2}
.lm-head p{margin:3px 0 0;color:var(--cu-text-3);font-size:calc(12.5px * var(--cu-s));font-variant-numeric:tabular-nums}
.lm-enabled{flex:none;padding:6px 10px;background:transparent}
.lm-headways{flex-wrap:wrap}
.lm-headways>button{padding:0 10px;min-width:56px}
.lm-stats{grid-template-columns:repeat(2,minmax(0,1fr))}
.lm-strip-wrap{display:grid;gap:8px;min-width:0}
.lm-strip-title{margin:0;color:var(--cu-text-2);font-size:calc(13px * var(--cu-s));font-weight:600}
.lm-strip-title span{display:block;color:var(--cu-text-3);font-weight:400;font-size:calc(12px * var(--cu-s))}
.lm-strip{position:relative;margin:0;padding:0;list-style:none;display:grid;max-height:min(520px,56dvh);overflow:auto;scrollbar-width:thin}
.lm-strip li{position:relative}
.lm-strip li::before{content:'';position:absolute;left:11px;top:0;bottom:0;width:4px;background:var(--line,var(--cu-accent));opacity:.85}
.lm-strip li:first-child::before{top:50%}
.lm-strip li:last-child::before{bottom:50%}
.lm-strip button{position:relative;display:grid;grid-template-columns:26px minmax(0,1fr) auto;grid-template-areas:'dot name hub' 'dot note hub';align-items:center;column-gap:8px;width:100%;min-height:38px;padding:4px 6px 4px 0;border:0;border-radius:10px;background:transparent;color:var(--cu-text);font:inherit;text-align:left;cursor:pointer}
.lm-strip button:hover:not(:disabled){background:var(--cu-hover)}
.lm-strip button:disabled{cursor:default}
.lm-strip i{grid-area:dot;justify-self:center;width:14px;height:14px;border-radius:50%;border:3px solid var(--line,var(--cu-accent));background:var(--cu-panel-solid);box-sizing:border-box}
.lm-strip li.served i{background:#fff}
.lm-strip li.terminus i{width:18px;height:18px}
.lm-strip li:not(.served) i{width:8px;height:8px;border-width:0;background:var(--line,var(--cu-accent));opacity:.5}
.lm-strip__name{grid-area:name;font-size:calc(13.5px * var(--cu-s));font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.lm-strip li:not(.served) .lm-strip__name{color:var(--cu-text-3);font-weight:400}
.lm-strip li.terminus .lm-strip__name{font-family:var(--cu-font-display);font-weight:700}
.lm-strip small{grid-area:note;color:var(--cu-text-3);font-size:calc(11px * var(--cu-s))}
.lm-strip__hub{grid-area:hub;display:grid;color:var(--cu-text-2)}
@container (max-width:620px){.lm-detail{grid-template-columns:1fr}.lm-strip{max-height:340px}.lm-intro{grid-template-columns:1fr}}
</style>
