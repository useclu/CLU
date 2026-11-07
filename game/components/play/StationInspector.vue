<script setup lang="ts">
import { currentGameLocale, formatGameInteger, translateGameText } from '../../config/i18n'
import { computed, ref, watch } from 'vue'
import { GAME_FINE_AMOUNT } from '../../config/inspection'
import { useGameSelection } from '../../composables/useGameSelection'
import { useGameNetwork } from '../../composables/useGameNetwork'
import { useGameSimulation } from '../../composables/useGameSimulation'
import { useGameStations } from '../../composables/useGameStations'
import { useGameTransitRuntime } from '../../composables/useGameTransitRuntime'
import { useGameRollingStock } from '../../composables/useGameRollingStock'
import { useGameOperations } from '../../composables/useGameOperations'
import { focusGameMapPoint } from '../../utils/mapBridge'
import { getLineTerminusStations } from '../../engine/network/geometry'
import { gameTimeLabel } from '../../engine/timetable'
import CuIcon from '../ui/CuIcon.vue'

const selection = useGameSelection()
const network = useGameNetwork()
const simulation = useGameSimulation()
const stations = useGameStations()
const transitRuntime = useGameTransitRuntime()
const rollingStock = useGameRollingStock()
const operations = useGameOperations()
const name = ref('')
/* V2 — trois onglets courts au lieu d'une longue colonne. */
type StationTab = 'LIVE' | 'STATION' | 'FIGURES'
const tab = ref<StationTab>('LIVE')
const STATION_TABS: Array<{ id: StationTab; label: string }> = [
  { id: 'LIVE', label: 'En direct' },
  { id: 'STATION', label: 'Station' },
  { id: 'FIGURES', label: 'Chiffres' },
]

watch(
  () => selection.selectedStation.value?.name,
  value => { name.value = value ?? '' },
  { immediate: true },
)

const report = computed(() => {
  const line = selection.selectedLine.value
  const station = selection.selectedStation.value
  return line && station ? simulation.stationReport(line.id, station.id) : null
})
const lineReport = computed(() => {
  const line = selection.selectedLine.value
  return line ? simulation.reportForLine(line.id) : null
})
const stationInterchanges = computed(() => {
  const line = selection.selectedLine.value
  const station = selection.selectedStation.value
  return line && station ? transitRuntime.stationInterchanges(line.id, station.id) : []
})
const passages = computed(() => {
  const line = selection.selectedLine.value
  const station = selection.selectedStation.value
  return line && station ? transitRuntime.stationPassages(line.id, station.id, 3) : []
})

const activeStationWork = computed(() => {
  const line = selection.selectedLine.value
  const station = selection.selectedStation.value
  return line && station ? stations.activeWork(line.id, station.id) : null
})
const stationRoleLabel = computed(() => {
  const role = report.value?.networkRole ?? 'LOCAL'
  if (role === 'SATURATED') return 'Station saturée'
  if (role === 'HUB') return 'Hub émergent'
  if (role === 'INTERCHANGE') return 'Pôle de correspondance'
  return 'Station locale'
})

const usesManualTimetable = computed(() => selection.selectedLine.value?.schedule?.mode === 'TIMETABLE')

const activeLineDisruptions = computed(() => {
  const line = selection.selectedLine.value
  if (!line) return []
  return operations.activeDisruptions.value.filter(item => item.lineId === line.id)
})

const interchangeLines = computed(() => {
  const line = selection.selectedLine.value
  if (!line) return []
  const ids = new Set<string>()
  for (const link of stationInterchanges.value) ids.add(link.fromLineId === line.id ? link.toLineId : link.fromLineId)
  return network.lines.value.filter(item => ids.has(item.id))
})

const directions = computed(() => {
  const line = selection.selectedLine.value
  if (!line || line.stations.length < 2) return []
  return getLineTerminusStations(line).map(station => station.name)
})


const reserveVehicles = computed(() => {
  const line = selection.selectedLine.value
  return line ? rollingStock.reserveVehicles(line) : 0
})
async function sendReinforcement() {
  const line = selection.selectedLine.value
  if (!line || reserveVehicles.value <= 0) return
  const current = line.regulationMode === 'MANUAL' ? (line.manualBoostVehicles ?? 0) : 0
  await rollingStock.setManualBoost(line.id, Math.min(reserveVehicles.value, current + 1))
}

const platformStatus = computed(() => {
  const utilization = report.value?.utilizationRate ?? 0
  const waiting = report.value?.estimatedPlatformPassengers ?? 0
  if (utilization >= 1.15 || waiting >= 2500) return { label: 'Très chargée', tone: 'critical' }
  if (utilization >= 0.92 || waiting >= 1000) return { label: 'Chargée', tone: 'warning' }
  if (utilization >= 0.65 || waiting >= 300) return { label: 'Animée', tone: 'medium' }
  return { label: 'Fluide', tone: 'good' }
})

function integer(value: number) { return formatGameInteger(value) }
function eta(value: number) {
  if (value < .6) return '< 1 min'
  return `${Math.max(1, Math.round(value))} min`
}
async function rename() {
  const line = selection.selectedLine.value
  const station = selection.selectedStation.value
  if (line && station && name.value.trim()) await network.renameStation(line.id, station.id, name.value)
}
function openInterchange(lineId: string) {
  selection.selectLine(lineId)
  window.dispatchEvent(new CustomEvent('clu-open-network-line', { detail: { lineId } }))
}
function locateStation() {
  const station = selection.selectedStation.value
  if (station) focusGameMapPoint(station.longitude, station.latitude, 14)
}

function routeFromHere(kind: 'ORIGIN' | 'DESTINATION') {
  const line = selection.selectedLine.value
  const station = selection.selectedStation.value
  if (!line || !station) return
  window.dispatchEvent(new CustomEvent('clu-route-station', { detail: { kind, lineId: line.id, stationId: station.id } }))
}
</script>

<template>
  <aside v-if="selection.selectedLine.value && selection.selectedStation.value" class="station-inspector cu-shell" aria-label="Station sélectionnée">
    <header class="si-head">
      <span class="cu-badge" :style="{ '--badge': selection.selectedLine.value.color }"><img v-if="selection.selectedLine.value.customLogoDataUrl" :src="selection.selectedLine.value.customLogoDataUrl" :alt="selection.selectedLine.value.name"><template v-else>{{ selection.selectedLine.value.shortCode }}</template></span>
      <div class="si-head__copy">
        <h2 data-i18n-skip>{{ selection.selectedStation.value.name }}</h2>
        <p><span data-i18n-skip>{{ selection.selectedLine.value.name }}</span><template v-if="directions.length"> · <span data-i18n-skip>{{ directions.join(' – ') }}</span></template></p>
      </div>
      <button class="cu-close" type="button" aria-label="Fermer" @click="selection.clear()"><CuIcon name="close" :size="17" /></button>
    </header>
    <div class="si-quick">
      <button type="button" @click="locateStation"><CuIcon name="map-pin" :size="15" />Carte</button>
      <button type="button" @click="routeFromHere('ORIGIN')">Partir d’ici</button>
      <button type="button" @click="routeFromHere('DESTINATION')">Aller ici</button>
      <span class="si-state" :class="`state-${platformStatus.tone}`">{{ platformStatus.label }}</span>
    </div>
    <nav class="cu-tabs si-tabs" role="tablist" aria-label="Station">
      <button v-for="item in STATION_TABS" :key="item.id" type="button" class="cu-tab" role="tab" :aria-selected="tab === item.id" @click="tab = item.id">{{ item.label }}</button>
    </nav>

    <div class="si-body">
      <template v-if="tab === 'LIVE'">
        <article v-for="item in activeLineDisruptions" :key="item.id" class="cu-note" :class="item.severity === 'CRITICAL' || item.severity === 'MAJOR' ? 'cu-note--danger' : 'cu-note--warn'">
          <strong>{{ item.title }}</strong> · {{ item.suspended ? 'interruption totale' : `+${Math.round(item.delayMinutes)} min · ${Math.round(item.cancellationRate * 100)} % supprimées` }}
          <template v-if="item.passengerMessage"><br><span data-i18n-skip>{{ item.passengerMessage }}</span></template>
        </article>
        <div v-if="passages.length" class="si-passages">
          <div v-for="passage in passages" :key="`${passage.vehicleId}-${passage.direction}`" class="si-passage">
            <i :style="{ background: passage.color }" aria-hidden="true" />
            <span class="si-passage__copy">
              <strong>{{ passage.directionName }}</strong>
              <small>{{ passage.shortCode }}<template v-if="passage.missionCode"> · {{ passage.missionCode }}</template><template v-if="passage.scheduledMinute !== undefined"> · prévu {{ gameTimeLabel(passage.scheduledMinute) }}</template><template v-if="passage.delayMinutes"> · +{{ Math.round(passage.delayMinutes) }} min</template><template v-if="passage.isExtraService"> · renfort</template></small>
            </span>
            <b>{{ eta(passage.etaMinutes) }}</b>
          </div>
        </div>
        <p v-else class="cu-empty si-empty">Aucun passage calculable pour le moment.</p>
        <div class="si-reserve">
          <span>{{ reserveVehicles }} véhicule{{ reserveVehicles > 1 ? 's' : '' }} en réserve · régulation {{ selection.selectedLine.value.regulationMode === 'AUTO' ? 'auto' : 'manuelle' }}</span>
          <button type="button" class="cu-btn cu-btn--sm" :disabled="reserveVehicles <= 0" @click="sendReinforcement">Envoyer un renfort</button>
        </div>
        <div class="si-connections">
          <span class="si-label">Correspondances</span>
          <div v-if="interchangeLines.length" class="si-badges">
            <button v-for="item in interchangeLines" :key="item.id" type="button" :title="item.name" @click="openInterchange(item.id)">
              <span class="cu-badge" :style="{ '--badge': item.color }"><img v-if="item.customLogoDataUrl" :src="item.customLogoDataUrl" :alt="item.name"><template v-else>{{ item.shortCode }}</template></span>
              <span data-i18n-skip>{{ item.name }}</span>
            </button>
          </div>
          <span v-else class="si-muted">Aucune</span>
        </div>
      </template>

      <template v-else-if="tab === 'STATION'">
        <label class="cu-field">
          <span>Nom de la station</span>
          <div class="si-rename"><input v-model="name" maxlength="60" aria-label="Nom de la station" @keyup.enter="rename"><button type="button" class="cu-btn cu-btn--sm" :disabled="!name.trim() || name.trim() === selection.selectedStation.value.name" @click="rename">Renommer</button></div>
        </label>
        <div class="cu-facts">
          <div class="cu-fact"><span>Accessibilité</span><strong>{{ translateGameText(selection.selectedStation.value.accessiblePmr === true ? 'Accessible PMR' : 'Non accessible PMR', currentGameLocale()) }}</strong></div>
          <div class="cu-fact"><span>Rôle dans le réseau</span><strong>{{ stationRoleLabel }}</strong></div>
          <div class="cu-fact"><span>Capacité par jour</span><strong>{{ integer(report?.stationCapacity ?? stations.dailyCapacity(selection.selectedLine.value, selection.selectedStation.value)) }}</strong></div>
        </div>
        <section class="si-facility">
          <strong>{{ stations.facilityDefinition(selection.selectedStation.value).label }}</strong>
          <p>{{ stations.facilityDefinition(selection.selectedStation.value).description }}</p>
          <p v-if="activeStationWork" class="cu-note cu-note--warn"><strong>Agrandissement en cours.</strong> Nouvelle capacité dans {{ stations.workDaysRemaining(selection.selectedLine.value.id, selection.selectedStation.value.id) }} jour{{ stations.workDaysRemaining(selection.selectedLine.value.id, selection.selectedStation.value.id) > 1 ? 's' : '' }}, fin jour {{ activeStationWork.endDay }}.</p>
          <button v-else-if="stations.nextLevel(selection.selectedStation.value)" type="button" class="cu-btn cu-btn--primary" :disabled="stations.isUpgradePending(selection.selectedLine.value.id, selection.selectedStation.value.id)" @click="stations.upgradeStation(selection.selectedLine.value.id, selection.selectedStation.value.id)">{{ stations.isUpgradePending(selection.selectedLine.value.id, selection.selectedStation.value.id) ? 'Lancement…' : `Agrandir · ${integer(stations.upgradeCost(selection.selectedLine.value, selection.selectedStation.value))} €` }}</button>
        </section>
      </template>

      <template v-else>
        <div class="cu-stats si-stats">
          <div class="cu-stat"><span class="cu-stat__value">{{ integer(report?.estimatedDailyFootfall ?? 0) }}</span><span class="cu-stat__label">fréquentation / jour</span></div>
          <div class="cu-stat" :class="{ 'is-bad': (report?.utilizationRate ?? 0) >= 1, 'is-warn': (report?.utilizationRate ?? 0) >= .85 && (report?.utilizationRate ?? 0) < 1 }"><span class="cu-stat__value">{{ Math.round((report?.utilizationRate ?? 0) * 100) }} %</span><span class="cu-stat__label">saturation</span></div>
          <div class="cu-stat"><span class="cu-stat__value">{{ Math.round(report?.averageWaitingTimeMinutes ?? lineReport?.averageWaitMinutes ?? 0) }} min</span><span class="cu-stat__label">attente moyenne</span></div>
          <div class="cu-stat" :class="{ 'is-warn': (report?.leftBehindPassengers ?? 0) > 0 }"><span class="cu-stat__value">{{ integer(report?.leftBehindPassengers ?? 0) }}</span><span class="cu-stat__label">laissés à quai</span></div>
        </div>
        <div class="cu-facts">
          <div class="cu-fact"><span>Montées</span><strong>{{ integer(report?.boardings ?? 0) }}</strong></div>
          <div class="cu-fact"><span>Descentes</span><strong>{{ integer(report?.alightings ?? 0) }}</strong></div>
          <div class="cu-fact"><span>Correspondances</span><strong>{{ integer(report?.transferBoardings ?? 0) }}</strong></div>
          <div class="cu-fact"><span>Sur le quai maintenant</span><strong>{{ integer(report?.estimatedPlatformPassengers ?? 0) }}</strong></div>
          <div class="cu-fact"><span>Pointe sur le quai</span><strong>{{ integer(report?.estimatedPeakPlatformPassengers ?? report?.estimatedPlatformPassengers ?? 0) }}</strong></div>
          <div class="cu-fact"><span>Score de hub</span><strong>{{ Math.round(report?.hubScore ?? 0) }}/100</strong></div>
          <div class="cu-fact"><span>Demande servie</span><strong>{{ Math.round((lineReport?.demandSatisfactionRate ?? 1) * 100) }} %</strong></div>
          <div class="cu-fact"><span>Moral des voyageurs</span><strong>{{ Math.round(lineReport?.moraleScoreAfter ?? 76) }}/100</strong></div>
          <div class="cu-fact"><span>Retard estimé</span><strong>+{{ Math.round(lineReport?.estimatedDelayMinutes ?? 0) }} min</strong></div>
          <div class="cu-fact"><span>Fraude estimée</span><strong>{{ integer(report?.fraudPassengers ?? 0) }}</strong></div>
          <div class="cu-fact"><span>Verbalisés · amende {{ GAME_FINE_AMOUNT }} €</span><strong>{{ integer(report?.detectedFraudPassengers ?? 0) }}</strong></div>
          <div class="cu-fact"><span>Qualité de la station</span><strong>{{ Math.round(report?.qualityScore ?? 82) }}/100</strong></div>
        </div>
        <p class="si-hint">{{ usesManualTimetable ? 'Les passages suivent votre grille horaire et les décisions du PCC.' : 'Les passages suivent les véhicules simulés. Une grille horaire se règle dans Réseau, onglet Service.' }}</p>
      </template>
    </div>
  </aside>
</template>

<style scoped>
.station-inspector{position:absolute;right:16px;bottom:16px;z-index:18;width:min(400px,calc(100vw - 32px));max-height:calc(100dvh - 112px);display:grid;grid-template-rows:auto auto auto minmax(0,1fr);overflow:hidden;animation:si-in .2s var(--cu-ease) both}
.si-head{display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:12px;padding:16px 14px 10px 16px}
.si-head .cu-badge{min-width:42px;height:42px;font-size:calc(17px * var(--cu-s))}
.si-head__copy{display:grid;gap:2px;min-width:0}
.si-head__copy h2{margin:0;font-family:var(--cu-font-display);font-size:calc(22px * var(--cu-s));font-weight:700;line-height:1.1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.si-head__copy p{margin:0;color:var(--cu-text-2);font-size:calc(13px * var(--cu-s));overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.si-head .cu-close{width:34px;height:34px}
.si-quick{display:flex;align-items:center;gap:6px;padding:0 16px 12px}
.si-quick button{display:inline-flex;align-items:center;gap:5px;min-height:30px;padding:0 10px;border:1px solid var(--cu-line-strong);border-radius:9px;background:transparent;color:var(--cu-text);font:inherit;font-size:calc(12.5px * var(--cu-s));font-weight:600;cursor:pointer}
.si-quick button:hover{background:var(--cu-hover)}
.si-state{margin-left:auto;padding:4px 9px;border-radius:999px;font-size:calc(12px * var(--cu-s));font-weight:600;background:var(--cu-raised);color:var(--cu-text-2)}
.si-state.state-good{color:var(--cu-green)}.si-state.state-medium{color:var(--cu-accent)}.si-state.state-warning{color:var(--cu-amber)}.si-state.state-critical{color:var(--cu-rose)}
.si-tabs{padding:0 16px}
.si-body{min-height:0;overflow:auto;display:grid;align-content:start;grid-auto-rows:max-content;gap:14px;padding:14px 16px 18px;scrollbar-width:thin}
.si-passages{display:grid;gap:4px}
.si-passage{display:grid;grid-template-columns:4px minmax(0,1fr) auto;align-items:center;gap:12px;padding:10px 12px;border-radius:12px;background:var(--cu-raised)}
.si-passage i{align-self:stretch;border-radius:4px}
.si-passage__copy{display:grid;gap:1px;min-width:0}
.si-passage__copy strong{font-size:calc(14px * var(--cu-s));font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.si-passage__copy small{color:var(--cu-text-2);font-size:calc(12px * var(--cu-s));overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.si-passage b{font-family:var(--cu-font-display);font-size:calc(18px * var(--cu-s));font-weight:700;font-variant-numeric:tabular-nums;color:var(--cu-accent);white-space:nowrap}
.si-empty{padding:14px}
.si-reserve{display:flex;align-items:center;justify-content:space-between;gap:10px;color:var(--cu-text-2);font-size:calc(12.5px * var(--cu-s))}
.si-connections{display:grid;gap:8px}
.si-label{color:var(--cu-text-2);font-size:calc(13px * var(--cu-s));font-weight:600}
.si-muted{color:var(--cu-text-3);font-size:calc(13px * var(--cu-s))}
.si-badges{display:flex;flex-wrap:wrap;gap:6px}
.si-badges button{display:inline-flex;align-items:center;gap:7px;padding:4px 10px 4px 4px;border:1px solid var(--cu-line);border-radius:11px;background:var(--cu-raised);color:var(--cu-text);font:inherit;font-size:calc(12.5px * var(--cu-s));cursor:pointer}
.si-badges .cu-badge{min-width:28px;height:28px;font-size:12px;border-radius:8px}
.si-rename{display:flex;gap:8px}
.si-rename input{flex:1}
.si-facility{display:grid;gap:8px;padding:14px;border-radius:var(--cu-r-m);background:var(--cu-raised)}
.si-facility strong{font-size:calc(14.5px * var(--cu-s));font-weight:600}
.si-facility p{margin:0;color:var(--cu-text-2);font-size:calc(13px * var(--cu-s));line-height:1.45}
.si-facility .cu-btn{justify-self:start}
.si-stats{grid-template-columns:repeat(2,minmax(0,1fr))}
.si-hint{margin:0;color:var(--cu-text-3);font-size:calc(12.5px * var(--cu-s));line-height:1.45}
@keyframes si-in{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}
@media(max-height:700px){.station-inspector{top:92px;bottom:12px;max-height:none}}
@media(max-width:650px){.station-inspector{left:10px;right:10px;width:auto;bottom:10px;max-height:62dvh}}
@media(prefers-reduced-motion:reduce){.station-inspector{animation:none}}
</style>
