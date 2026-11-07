<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import CuIcon from '../../ui/CuIcon.vue'
import { currentGameLocale, translateGameText, formatGameInteger, formatGameCurrencyCompact } from '../../../config/i18n'
import { useMetropoleGame } from '../../../composables/useMetropoleGame'
import { useGameClock } from '../../../composables/useGameClock'
import { useGameOperations } from '../../../composables/useGameOperations'
import { useGameTransitRuntime } from '../../../composables/useGameTransitRuntime'
import { useGameRollingStock } from '../../../composables/useGameRollingStock'
import { useCluOnline } from '../../../composables/useCluOnline'
import { useGameSelection } from '../../../composables/useGameSelection'
import { getLineAllStations } from '../../../engine/network/geometry'
import { gameTimeLabel, parseGameTime } from '../../../engine/timetable'
import { gameDayAndMinuteFromAbsolute } from '../../../engine/operations'
import type { GameLine, GameStation } from '../../../types/network'
import type { GameDisruptionScope, GameDisruptionSeverity, GameDisruptionType, GameManualDisruption, GameOperationalRun, GamePccControlLevel } from '../../../types/operations'

const game = useMetropoleGame()
const clock = useGameClock()
const operations = useGameOperations()
const transit = useGameTransitRuntime()
const rollingStock = useGameRollingStock()
const online = useCluOnline()

const onlineSession = computed(() => online.sessionConnectee.value)
const canManagePcc = computed(() => !onlineSession.value || online.peut('gerer_pcc'))
const canManageIncidents = computed(() => !onlineSession.value || online.peut('gerer_incidents'))
const pccLockedReason = computed(() => canManagePcc.value ? '' : translateGameText('Permission requise : gérer le PCC.', currentGameLocale()))
const incidentsLockedReason = computed(() => canManageIncidents.value ? '' : translateGameText('Permission requise : gérer les incidents.', currentGameLocale()))

const operationalLines = computed(() => game.state.value.save?.data.network.lines.filter(line => line.status === 'OPERATIONAL') ?? [])
const selectedLineId = ref(operationalLines.value[0]?.id ?? '')
const selectedLine = computed<GameLine | null>(() => operationalLines.value.find(line => line.id === selectedLineId.value) ?? operationalLines.value[0] ?? null)

watch(operationalLines, (lines) => {
  if (!lines.some(line => line.id === selectedLineId.value)) selectedLineId.value = lines[0]?.id ?? ''
})

/* V2 — PCC : les lignes à gauche, la ligne choisie à droite en onglets. */
type PccTab = 'LIVE' | 'RUNS' | 'INCIDENT' | 'JOURNAL'
const pccTab = ref<PccTab>('LIVE')
const pccView = ref<'NETWORK' | 'LINE'>(operationalLines.value.length ? 'LINE' : 'NETWORK')
function openPccLine(lineId: string, tab: PccTab = 'LIVE') {
  selectedLineId.value = lineId
  pccView.value = 'LINE'
  pccTab.value = tab
}
const pccSelection = useGameSelection()
watch(() => pccSelection.panelLineRequest.value, request => {
  if (!request) return
  const lineId = pccSelection.consumePanelLine()
  if (lineId && operationalLines.value.some(line => line.id === lineId)) openPccLine(lineId)
}, { immediate: true })
function lineDisruptionCount(lineId: string) {
  return operations.activeDisruptions.value.filter(item => item.lineId === lineId).length
}
function lineName(lineId: string) {
  return operationalLines.value.find(line => line.id === lineId)?.name ?? ''
}
function severityTone(severity: GameDisruptionSeverity) {
  return severity === 'CRITICAL' || severity === 'MAJOR' ? 'cu-note--danger' : severity === 'MODERATE' ? 'cu-note--warn' : ''
}

const upcomingRuns = computed(() => selectedLine.value ? operations.lineUpcomingRuns(selectedLine.value, 12) : [])
const lineVehicles = computed(() => transit.vehicles.value.filter(vehicle => vehicle.lineId === selectedLine.value?.id))
const lineActiveDisruptions = computed(() => operations.activeDisruptions.value.filter(item => item.lineId === selectedLine.value?.id))
const linePlannedDisruptions = computed(() => operations.plannedDisruptions.value.filter(item => item.lineId === selectedLine.value?.id))
const lineSubstitutions = computed(() => operations.activeSubstitutions.value.filter(item => item.lineId === selectedLine.value?.id))
const controlLevel = computed<GamePccControlLevel>(() => selectedLine.value ? operations.pccControlLevel(selectedLine.value.id) : 'SIMPLE')
const availableReserve = computed(() => selectedLine.value ? operations.availableReserveVehicles(selectedLine.value) : 0)
const activeStationWorks = computed(() => (operations.state.value.stationWorks ?? []).filter(item => item.status === 'ACTIVE' && (!selectedLine.value || item.lineId === selectedLine.value.id)))
const stations = computed(() => selectedLine.value ? getLineAllStations(selectedLine.value) : [])
const missionOptions = computed(() => selectedLine.value?.schedule?.missions.filter(item => item.enabled) ?? [])

const historyForLine = computed(() => operations.state.value.history
  .filter(item => !selectedLine.value || item.lineId === selectedLine.value.id)
  .slice(-18)
  .reverse())

const selectedMissionId = ref('')
const extraDeparture = ref('')
watch(selectedLine, (line) => {
  selectedMissionId.value = line?.schedule?.missions.find(item => item.enabled)?.id ?? ''
  extraDeparture.value = gameTimeLabel((operations.currentMinute.value + 5) % 1440)
}, { immediate: true })

const disruptionTitle = ref('')
const passengerMessage = ref('')
const disruptionType = ref<GameDisruptionType>('TECHNICAL')
const disruptionSeverity = ref<GameDisruptionSeverity>('MODERATE')
const disruptionScope = ref<GameDisruptionScope>('LINE')
const disruptionStationIds = ref<string[]>([])
const segmentFromStationId = ref('')
const segmentToStationId = ref('')
const disruptionStart = ref(gameTimeLabel(operations.currentMinute.value))
const disruptionDuration = ref(60)
const disruptionDelay = ref(10)
const disruptionCancellationPercent = ref(12)
const disruptionCapacityPercent = ref(88)
const disruptionSuspended = ref(false)
const operationMessage = ref('')
const responseBusyId = ref<string | null>(null)
const responseFeedback = ref<{ id: string; lineId: string; ok: boolean; applied: boolean; message: string } | null>(null)

// Un retour appartient à la ligne sélectionnée ; il ne doit pas reparaître
// sous une autre ligne après navigation dans le PCC.
watch(selectedLineId, () => {
  operationMessage.value = ''
  responseFeedback.value = null
})

const SEVERITY_LABELS: Record<GameDisruptionSeverity, string> = {
  MINOR: 'Mineure',
  MODERATE: 'Modérée',
  MAJOR: 'Majeure',
  CRITICAL: 'Critique',
}
const TYPE_LABELS: Record<GameDisruptionType, string> = {
  TECHNICAL: 'Incident technique',
  PASSENGER: 'Incident voyageur',
  SECURITY: 'Sécurité',
  STAFF: 'Personnel',
  WEATHER: 'Météo',
  WORKS: 'Travaux',
  CUSTOM: 'Personnalisée',
}
const severityOptions: GameDisruptionSeverity[] = ['MINOR', 'MODERATE', 'MAJOR', 'CRITICAL']
const SCOPE_LABELS: Record<GameDisruptionScope, string> = {
  LINE: 'Toute la ligne',
  STATIONS: 'Stations',
  SEGMENT: 'Segment',
}

function integer(value: number) {
  return formatGameInteger(value)
}

function formatAbsoluteMinute(value: number) {
  const parsed = gameDayAndMinuteFromAbsolute(value)
  return `Jour ${parsed.day} · ${gameTimeLabel(parsed.minute)}`
}

function applySeverityPreset(severity: GameDisruptionSeverity) {
  disruptionSeverity.value = severity
  const preset = operations.presets[severity]
  disruptionDelay.value = preset.delayMinutes
  disruptionCancellationPercent.value = Math.round(preset.cancellationRate * 100)
  disruptionCapacityPercent.value = Math.round(preset.capacityMultiplier * 100)
}

function routeDestination(run: GameOperationalRun & { relativeMinute?: number }) {
  const id = run.routeStationIds[run.routeStationIds.length - 1]
  return stations.value.find(station => station.id === id)?.name ?? run.missionName
}

function runStatus(run: GameOperationalRun) {
  if (run.cancelled) return run.cancelledByDisruption ? 'Supprimé par perturbation' : 'Supprimé par le PCC'
  if (run.delayMinutes >= 15) return `Retard +${Math.round(run.delayMinutes)} min`
  if (run.delayMinutes > 0) return `+${Math.round(run.delayMinutes)} min`
  if (run.extra) return 'Renfort'
  return 'À l’heure'
}

function shortTurnOptions(run: GameOperationalRun) {
  const line = selectedLine.value
  const mission = line?.schedule?.missions.find(item => item.id === run.missionId)
  if (!mission) return []
  return mission.routeStationIds.slice(1, -1)
    .map(id => stations.value.find(station => station.id === id))
    .filter((station): station is GameStation => Boolean(station))
}

async function addDelay(run: GameOperationalRun, value: number) {
  if (!canManagePcc.value) return
  operationMessage.value = ''
  await operations.setTripDelay(run.lineId, run.day, run.missionId, run.scheduledDepartureMinute, Math.max(0, run.manualDelayMinutes + value))
}

async function cancelOrRestore(run: GameOperationalRun) {
  if (!canManagePcc.value) return
  operationMessage.value = ''
  if (run.cancelledByDisruption) {
    operationMessage.value = 'Cette course est supprimée par une perturbation active. Modifiez ou terminez la perturbation pour la rétablir.'
    return
  }
  await operations.setTripCancelled(run.lineId, run.day, run.missionId, run.scheduledDepartureMinute, !run.cancelled)
}

async function changeShortTurn(run: GameOperationalRun, event: Event) {
  if (!canManagePcc.value) return
  const stationId = (event.target as HTMLSelectElement).value || null
  await operations.setTripShortTurn(run.lineId, run.day, run.missionId, run.scheduledDepartureMinute, stationId)
}

async function resetRun(run: GameOperationalRun) {
  if (!canManagePcc.value) return
  await operations.resetTrip(run.lineId, run.day, run.missionId, run.scheduledDepartureMinute)
}

function money(value: number) {
  return formatGameCurrencyCompact(value)
}
const selectedReinforcementCost = computed(() => selectedLine.value ? operations.reinforcementCost(selectedLine.value.id) : 0)

async function addExtraTrip() {
  if (!canManagePcc.value) return
  operationMessage.value = ''
  if (!selectedLine.value || !selectedMissionId.value) return
  const minute = parseGameTime(extraDeparture.value)
  if (minute === null) {
    operationMessage.value = 'Heure de départ invalide.'
    return
  }
  const added = await operations.addExtraTrip(selectedLine.value.id, selectedMissionId.value, minute)
  operationMessage.value = added
    ? `Circulation de renfort ajoutée à ${gameTimeLabel(minute)} · ${money(selectedReinforcementCost.value)}.`
    : 'Renfort impossible : trésorerie insuffisante.'
}

async function changeControlLevel(level: GamePccControlLevel) {
  if (!canManagePcc.value) return
  if (!selectedLine.value) return
  operationMessage.value = ''
  await operations.setPccControlLevel(selectedLine.value.id, level)
}

async function changeReserveBoost(delta: number) {
  if (!canManagePcc.value) return
  if (!selectedLine.value) return
  await rollingStock.setManualBoost(selectedLine.value.id, Math.max(0, (selectedLine.value.manualBoostVehicles ?? 0) + delta))
}


function substitutionFor(disruptionId: string) {
  return lineSubstitutions.value.find(item => item.disruptionId === disruptionId) ?? null
}

function substitutionEstimate(item: GameManualDisruption) {
  return operations.substitutionEstimate(item.id)
}

async function startSubstitution(item: GameManualDisruption) {
  if (!canManageIncidents.value) return
  operationMessage.value = ''
  const result = await operations.startBusSubstitution(item.id)
  operationMessage.value = result.ok
    ? result.alreadyActive ? 'Le bus de substitution est déjà actif.' : 'Bus de substitution mis en service immédiatement.'
    : result.reason === 'BUDGET' ? `Trésorerie insuffisante : ${money(result.cost ?? 0)} nécessaires.` : 'Bus de substitution impossible sur cette perturbation.'
}

async function stopSubstitution(id: string) {
  if (!canManageIncidents.value) return
  operationMessage.value = ''
  const ok = await operations.stopBusSubstitution(id)
  operationMessage.value = ok ? 'Bus de substitution terminé.' : 'Impossible de terminer ce service.'
}

async function automaticResponse(item: GameManualDisruption) {
  if (!canManageIncidents.value || responseBusyId.value) return
  operationMessage.value = ''
  responseFeedback.value = null
  responseBusyId.value = item.id
  try {
    const result = await operations.applyAutomaticResponse(item.id)
    responseFeedback.value = { id: item.id, lineId: item.lineId, ...result }
  }
  catch (error) {
    console.error('[CLU] Réponse automatique PCC :', error)
    responseFeedback.value = {
      id: item.id, lineId: item.lineId, ok: false, applied: false,
      message: 'La réponse CLU a échoué. Réessayez ou consultez le journal du PCC.',
    }
  }
  finally {
    responseBusyId.value = null
  }
}

function toggleDisruptionStation(id: string) {
  const set = new Set(disruptionStationIds.value)
  if (set.has(id)) set.delete(id)
  else set.add(id)
  disruptionStationIds.value = [...set]
}

async function createDisruption() {
  if (!canManageIncidents.value) return
  operationMessage.value = ''
  const line = selectedLine.value
  if (!line) return
  const startMinute = parseGameTime(disruptionStart.value)
  if (startMinute === null) {
    operationMessage.value = 'Heure de début invalide.'
    return
  }
  if (disruptionScope.value === 'STATIONS' && disruptionStationIds.value.length === 0) {
    operationMessage.value = 'Choisissez au moins une station concernée.'
    return
  }
  if (disruptionScope.value === 'SEGMENT' && (!segmentFromStationId.value || !segmentToStationId.value || segmentFromStationId.value === segmentToStationId.value)) {
    operationMessage.value = 'Choisissez deux stations différentes pour le segment.'
    return
  }
  await operations.createDisruption({
    lineId: line.id,
    title: disruptionTitle.value,
    passengerMessage: passengerMessage.value,
    type: disruptionType.value,
    severity: disruptionSeverity.value,
    scope: disruptionScope.value,
    stationIds: disruptionStationIds.value,
    segmentFromStationId: segmentFromStationId.value || null,
    segmentToStationId: segmentToStationId.value || null,
    startMinute,
    durationMinutes: disruptionDuration.value,
    delayMinutes: disruptionDelay.value,
    cancellationRate: disruptionCancellationPercent.value / 100,
    capacityMultiplier: disruptionCapacityPercent.value / 100,
    suspended: disruptionSuspended.value,
  })
  disruptionTitle.value = ''
  passengerMessage.value = ''
  disruptionSuspended.value = false
  operationMessage.value = 'Perturbation enregistrée dans le PCC.'
}


function editableMissionStops(run: GameOperationalRun) {
  const mission = selectedLine.value?.schedule?.missions.find(item => item.id === run.missionId)
  if (!mission) return []
  const first = mission.routeStationIds[0]
  const last = mission.routeStationIds[mission.routeStationIds.length - 1]
  return mission.stopStationIds
    .filter(id => id !== first && id !== last)
    .map(id => stations.value.find(station => station.id === id))
    .filter((station): station is GameStation => Boolean(station))
}

async function toggleRunStop(run: GameOperationalRun, stationId: string) {
  if (!canManagePcc.value) return
  if (run.cancelled) return
  await operations.toggleSkippedStation(run.lineId, run.day, run.missionId, run.scheduledDepartureMinute, stationId)
}

async function removeExtraRun(run: GameOperationalRun) {
  if (!canManagePcc.value) return
  if (!run.sourceExtraTripId) return
  await operations.removeExtraTrip(run.sourceExtraTripId)
}

function statusClass(run: GameOperationalRun) {
  if (run.cancelled) return 'danger'
  if (run.delayMinutes >= 10) return 'warning'
  if (run.extra) return 'extra'
  return 'ok'
}
</script>

<template>
  <div class="cu-split pcc-split">
    <nav class="cu-list" aria-label="Lignes supervisées">
      <button type="button" class="cu-row" :aria-current="pccView === 'NETWORK'" @click="pccView = 'NETWORK'">
        <span class="cu-tile"><CuIcon name="control" /></span>
        <span class="cu-row__copy"><span class="cu-row__title">Tout le réseau</span><span class="cu-row__sub">{{ operations.activeDisruptions.value.length }} incident{{ operations.activeDisruptions.value.length > 1 ? 's' : '' }} · {{ clock.timeLabel.value }}</span></span>
      </button>
      <p class="cu-group">Lignes en exploitation</p>
      <button v-for="line in operationalLines" :key="line.id" type="button" class="cu-row" :style="{ '--cu-row-accent': line.color }" :aria-current="pccView === 'LINE' && selectedLine?.id === line.id" @click="openPccLine(line.id)">
        <span class="cu-badge" :style="{ '--badge': line.color }">{{ line.shortCode }}</span>
        <span class="cu-row__copy"><span class="cu-row__title" data-i18n-skip>{{ line.name }}</span><span class="cu-row__sub">{{ operations.pccControlLevel(line.id) === 'AUTO' ? 'Régulation automatique' : operations.pccControlLevel(line.id) === 'SIMPLE' ? 'Régulation simple' : 'Régulation avancée' }}</span></span>
        <span v-if="lineDisruptionCount(line.id)" class="cu-row__count">{{ lineDisruptionCount(line.id) }}</span>
      </button>
      <p v-if="!operationalLines.length" class="cu-text pcc-empty">Aucune ligne en exploitation.</p>
    </nav>

    <section class="cu-detail">
      <!-- Vue réseau -->
      <template v-if="pccView === 'NETWORK' || !selectedLine">
        <div class="cu-hero">
          <span class="cu-tile cu-tile--lg"><CuIcon name="control" :size="28" /></span>
          <div class="cu-hero__copy"><h2 class="cu-hero__title">Poste de commande</h2><p class="cu-hero__text">Il est {{ clock.timeLabel.value }}, jour {{ operations.day.value }}. Surveillez les lignes, injectez des renforts et répondez aux incidents.</p></div>
        </div>
        <div class="cu-stats">
          <div class="cu-stat" :class="operations.activeDisruptions.value.length ? 'is-bad' : 'is-good'"><span class="cu-stat__value">{{ operations.activeDisruptions.value.length }}</span><span class="cu-stat__label">{{ operations.activeDisruptions.value.length > 1 ? 'incidents en cours' : 'incident en cours' }}</span></div>
          <div class="cu-stat"><span class="cu-stat__value">{{ operations.state.value.extraTrips.filter(item => item.day === operations.day.value).length }}</span><span class="cu-stat__label">renforts aujourd’hui</span></div>
          <div class="cu-stat"><span class="cu-stat__value">{{ operations.activeSubstitutions.value.length }}</span><span class="cu-stat__label">bus de substitution</span></div>
          <div class="cu-stat"><span class="cu-stat__value">{{ transit.vehicles.value.length }}</span><span class="cu-stat__label">véhicules en circulation</span></div>
        </div>
        <section class="cu-section">
          <h3 class="cu-section__title">Incidents en cours</h3>
          <button v-for="item in operations.activeDisruptions.value" :key="item.id" type="button" class="pcc-incident-link" @click="openPccLine(item.lineId)">
            <span class="cu-note" :class="severityTone(item.severity)"><strong>{{ item.title }}</strong> · <span data-i18n-skip>{{ lineName(item.lineId) }}</span> · {{ SEVERITY_LABELS[item.severity] }}, +{{ item.delayMinutes }} min</span>
          </button>
          <p v-if="!operations.activeDisruptions.value.length" class="cu-note cu-note--good">Aucun incident : tout le réseau roule normalement.</p>
        </section>
        <p v-if="!operationalLines.length" class="cu-note">Ouvrez d’abord une ligne pour utiliser le poste de commande.</p>
      </template>

      <!-- Ligne -->
      <template v-else>
        <div class="cu-hero">
          <span class="cu-badge cu-badge--lg" :style="{ '--badge': selectedLine.color }">{{ selectedLine.shortCode }}</span>
          <div class="cu-hero__copy"><h2 class="cu-hero__title" data-i18n-skip>{{ selectedLine.name }}</h2><p class="cu-hero__text">{{ lineVehicles.length }} véhicule{{ lineVehicles.length > 1 ? 's' : '' }} en ligne · {{ availableReserve }} en réserve · {{ lineActiveDisruptions.length }} incident{{ lineActiveDisruptions.length > 1 ? 's' : '' }}</p></div>
        </div>
        <div class="cu-tabs" role="tablist">
          <button type="button" role="tab" class="cu-tab" :aria-selected="pccTab === 'LIVE'" @click="pccTab = 'LIVE'">En direct</button>
          <button type="button" role="tab" class="cu-tab" :aria-selected="pccTab === 'RUNS'" @click="pccTab = 'RUNS'">Circulations</button>
          <button type="button" role="tab" class="cu-tab" :aria-selected="pccTab === 'INCIDENT'" @click="pccTab = 'INCIDENT'">Signaler un incident</button>
          <button type="button" role="tab" class="cu-tab" :aria-selected="pccTab === 'JOURNAL'" @click="pccTab = 'JOURNAL'">Journal</button>
        </div>
        <p v-if="operationMessage" class="cu-note" role="status" aria-live="polite">{{ operationMessage }}</p>

        <template v-if="pccTab === 'LIVE'">
          <p v-if="!canManagePcc" class="cu-note cu-note--warn">{{ pccLockedReason }}</p>
          <section class="cu-section">
            <h3 class="cu-section__title">Niveau de régulation</h3>
            <div class="cu-segment" role="group">
              <button type="button" :aria-pressed="controlLevel === 'AUTO'" :disabled="!canManagePcc" @click="changeControlLevel('AUTO')">Automatique</button>
              <button type="button" :aria-pressed="controlLevel === 'SIMPLE'" :disabled="!canManagePcc" @click="changeControlLevel('SIMPLE')">Simple</button>
              <button type="button" :aria-pressed="controlLevel === 'ADVANCED'" :disabled="!canManagePcc" @click="changeControlLevel('ADVANCED')">Avancé</button>
            </div>
            <p class="cu-text">{{ controlLevel === 'AUTO' ? 'Selon la gravité, CLU lance une substitution, ajoute un renfort ou confirme la surveillance. Le résultat apparaît sous l’incident.' : controlLevel === 'SIMPLE' ? 'Vous gardez les décisions utiles, sans régulation course par course.' : 'Toutes les commandes, y compris chaque circulation.' }}</p>
            <div class="pcc-counter">
              <span>Renfort depuis la réserve</span>
              <button type="button" class="cu-btn cu-btn--sm" :disabled="!canManagePcc || (selectedLine.manualBoostVehicles ?? 0) <= 0" aria-label="Moins" @click="changeReserveBoost(-1)">−</button>
              <strong>{{ selectedLine.manualBoostVehicles ?? 0 }}</strong>
              <button type="button" class="cu-btn cu-btn--sm" :disabled="!canManagePcc || (selectedLine.manualBoostVehicles ?? 0) >= rollingStock.reserveVehicles(selectedLine)" aria-label="Plus" @click="changeReserveBoost(1)">+</button>
            </div>
          </section>
          <section class="cu-section">
            <h3 class="cu-section__title">Incidents</h3>
            <article v-for="item in [...lineActiveDisruptions, ...linePlannedDisruptions]" :key="item.id" class="pcc-incident" :class="`is-${item.severity.toLowerCase()}`">
              <div class="pcc-incident__head"><strong>{{ item.title }}</strong><span>{{ SEVERITY_LABELS[item.severity] }} · {{ TYPE_LABELS[item.type] }}</span></div>
              <p v-if="item.passengerMessage" class="cu-text" data-i18n-skip>{{ item.passengerMessage }}</p>
              <p class="pcc-incident__meta">{{ formatAbsoluteMinute(item.startsAtAbsoluteMinute) }} → {{ formatAbsoluteMinute(item.endsAtAbsoluteMinute) }} · +{{ item.delayMinutes }} min · {{ Math.round(item.cancellationRate * 100) }} % de courses supprimées</p>
              <template v-if="item.startsAtAbsoluteMinute <= operations.currentAbsoluteMinute.value && !item.resolvedAt">
                <p v-if="substitutionEstimate(item)" class="pcc-incident__meta">Bus de substitution possible : {{ substitutionEstimate(item)?.stationIds.length }} arrêts, toutes les {{ substitutionEstimate(item)?.headwayMinutes }} min, {{ money(substitutionEstimate(item)?.cost ?? 0) }}.</p>
                <div class="cu-actions">
                  <button v-if="controlLevel === 'AUTO'" type="button" class="cu-btn cu-btn--sm cu-btn--primary" :disabled="!canManageIncidents || responseBusyId !== null" :title="!canManageIncidents ? incidentsLockedReason : ''" :aria-busy="responseBusyId === item.id" @click="automaticResponse(item)">{{ responseBusyId === item.id ? 'Réponse en cours…' : 'Appliquer la réponse CLU' }}</button>
                  <button v-if="!substitutionFor(item.id) && (item.suspended || item.severity === 'CRITICAL' || item.severity === 'MAJOR')" type="button" class="cu-btn cu-btn--sm" :disabled="!canManageIncidents" @click="startSubstitution(item)">Bus de substitution</button>
                  <button v-if="substitutionFor(item.id)" type="button" class="cu-btn cu-btn--sm" :disabled="!canManageIncidents" @click="stopSubstitution(substitutionFor(item.id)!.id)">Terminer la substitution</button>
                  <button type="button" class="cu-btn cu-btn--sm" :disabled="!canManageIncidents" @click="canManageIncidents && operations.resolveDisruption(item.id)">Incident terminé</button>
                  <button type="button" class="cu-btn cu-btn--sm cu-btn--quiet cu-btn--danger" :disabled="!canManageIncidents" @click="canManageIncidents && operations.deleteDisruption(item.id)">Supprimer</button>
                </div>
                <p
                  v-if="responseFeedback?.id === item.id && responseFeedback.lineId === selectedLine.id"
                  class="cu-note"
                  :class="!responseFeedback.ok ? 'cu-note--danger' : responseFeedback.applied ? 'cu-note--good' : ''"
                  role="status"
                  aria-live="polite"
                >{{ responseFeedback.message }}</p>
              </template>
              <div v-else class="cu-actions"><button type="button" class="cu-btn cu-btn--sm cu-btn--quiet cu-btn--danger" :disabled="!canManageIncidents" @click="canManageIncidents && operations.deleteDisruption(item.id)">Supprimer</button></div>
            </article>
            <p v-if="!lineActiveDisruptions.length && !linePlannedDisruptions.length" class="cu-note cu-note--good">Aucun incident actif ou prévu sur cette ligne.</p>
          </section>
          <section v-if="lineSubstitutions.length" class="cu-section">
            <h3 class="cu-section__title">Bus de substitution</h3>
            <div class="cu-facts">
              <div v-for="service in lineSubstitutions" :key="service.id" class="cu-fact"><span>{{ service.buses }} bus toutes les {{ service.headwayMinutes }} min · {{ service.stationIds.length }} arrêts · {{ integer(service.dailyCapacity) }} voy./jour · {{ money(service.cost) }}</span><button type="button" class="cu-btn cu-btn--sm" :disabled="!canManageIncidents" @click="stopSubstitution(service.id)">Terminer</button></div>
            </div>
          </section>
          <section v-if="activeStationWorks.length" class="cu-section">
            <h3 class="cu-section__title">Travaux en station</h3>
            <div class="cu-facts">
              <div v-for="work in activeStationWorks" :key="work.id" class="cu-fact"><span data-i18n-skip>{{ work.stationName }} · niveau {{ work.targetFacilityLevel }}, jours {{ work.startDay }} → {{ work.endDay }}</span><strong>{{ Math.max(0, work.endDay - operations.day.value) }} j</strong></div>
            </div>
          </section>
        </template>

        <template v-else-if="pccTab === 'RUNS'">
          <p v-if="selectedLine.schedule?.mode !== 'TIMETABLE'" class="cu-note">Cette ligne roule à la fréquence automatique. Passez-la en « Horaires personnalisés » (Réseau › Service) pour gérer chaque course.</p>
          <p v-else-if="controlLevel !== 'ADVANCED'" class="cu-note">La régulation course par course est disponible en niveau « Avancé » (onglet En direct).</p>
          <template v-else>
            <section class="cu-section">
              <h3 class="cu-section__title">Prochains départs</h3>
              <article v-for="run in upcomingRuns" :key="run.id" class="pcc-run" :class="statusClass(run)">
                <div class="pcc-run__main">
                  <div class="pcc-run__time"><strong>{{ gameTimeLabel(run.scheduledDepartureMinute) }}</strong><small v-if="run.delayMinutes">→ {{ gameTimeLabel(run.effectiveDepartureMinute) }}</small></div>
                  <div class="pcc-run__copy"><b>{{ run.missionCode }}</b> <span data-i18n-skip>{{ routeDestination(run) }}</span><small>{{ runStatus(run) }}</small></div>
                  <span v-if="run.extra" class="pcc-run__badge">Renfort</span>
                </div>
                <div class="cu-actions">
                  <button type="button" class="cu-btn cu-btn--sm" :disabled="!canManagePcc || run.cancelled" @click="addDelay(run, 5)">+5 min</button>
                  <button type="button" class="cu-btn cu-btn--sm" :disabled="!canManagePcc || run.cancelled" @click="addDelay(run, 10)">+10 min</button>
                  <button type="button" class="cu-btn cu-btn--sm" :class="{ 'cu-btn--danger': !run.cancelled }" :disabled="!canManagePcc" @click="cancelOrRestore(run)">{{ run.cancelled ? 'Rétablir' : 'Supprimer' }}</button>
                  <select class="cu-input pcc-run__select" :value="run.shortTurnStationId ?? ''" :disabled="!canManagePcc || run.cancelled" aria-label="Terminus temporaire" @change="changeShortTurn(run, $event)">
                    <option value="">Terminus normal</option>
                    <option v-for="station in shortTurnOptions(run)" :key="station.id" :value="station.id">Terminus {{ station.name }}</option>
                  </select>
                  <button v-if="run.extra" type="button" class="cu-btn cu-btn--sm cu-btn--quiet cu-btn--danger" :disabled="!canManagePcc" @click="removeExtraRun(run)">Retirer le renfort</button>
                  <button v-else type="button" class="cu-btn cu-btn--sm cu-btn--quiet" :disabled="!canManagePcc" @click="resetRun(run)">Réinitialiser</button>
                </div>
                <div v-if="editableMissionStops(run).length" class="pcc-run__stops">
                  <span class="cu-label">Arrêts desservis par cette course</span>
                  <div><button v-for="station in editableMissionStops(run)" :key="station.id" type="button" :aria-pressed="run.stopStationIds.includes(station.id)" :disabled="!canManagePcc || run.cancelled" @click="toggleRunStop(run, station.id)">{{ station.name }}</button></div>
                </div>
              </article>
              <p v-if="!upcomingRuns.length" class="cu-empty">Aucune circulation à venir dans cette grille.</p>
            </section>
            <section class="cu-section">
              <h3 class="cu-section__title">Injecter un renfort</h3>
              <div class="cu-fields">
                <label class="cu-field"><span>Mission</span><select v-model="selectedMissionId"><option v-for="mission in missionOptions" :key="mission.id" :value="mission.id">{{ mission.code }} · {{ mission.name }}</option></select></label>
                <label class="cu-field"><span>Départ</span><input v-model="extraDeparture" type="time"></label>
              </div>
              <div class="cu-actions"><button type="button" class="cu-btn cu-btn--primary" :disabled="!canManagePcc || !selectedMissionId || availableReserve <= 0" @click="addExtraTrip">Ajouter le renfort · {{ money(selectedReinforcementCost) }}</button></div>
            </section>
          </template>
        </template>

        <template v-else-if="pccTab === 'INCIDENT'">
          <p v-if="!canManageIncidents" class="cu-note cu-note--warn">{{ incidentsLockedReason }}</p>
          <section class="cu-section">
            <h3 class="cu-section__title">Gravité</h3>
            <div class="cu-segment" role="group">
              <button v-for="severity in severityOptions" :key="severity" type="button" :disabled="!canManageIncidents" :aria-pressed="disruptionSeverity === severity" @click="applySeverityPreset(severity)">{{ SEVERITY_LABELS[severity] }}</button>
            </div>
          </section>
          <section class="cu-section">
            <h3 class="cu-section__title">Détails</h3>
            <label class="cu-field"><span>Titre</span><input v-model="disruptionTitle" :disabled="!canManageIncidents" type="text" maxlength="100" placeholder="Incident d’exploitation"></label>
            <div class="cu-fields">
              <label class="cu-field"><span>Type</span><select v-model="disruptionType" :disabled="!canManageIncidents"><option v-for="(label, value) in TYPE_LABELS" :key="value" :value="value">{{ label }}</option></select></label>
              <label class="cu-field"><span>Portée</span><select v-model="disruptionScope" :disabled="!canManageIncidents"><option v-for="(label, value) in SCOPE_LABELS" :key="value" :value="value">{{ label }}</option></select></label>
              <label class="cu-field"><span>Début</span><input v-model="disruptionStart" :disabled="!canManageIncidents" type="time"></label>
              <label class="cu-field"><span>Durée (min)</span><input v-model.number="disruptionDuration" :disabled="!canManageIncidents" type="number" min="5" max="10080" step="5"></label>
              <label class="cu-field"><span>Retard ajouté (min)</span><input v-model.number="disruptionDelay" :disabled="!canManageIncidents" type="number" min="0" max="180" step="1"></label>
              <label class="cu-field"><span>Courses supprimées (%)</span><input v-model.number="disruptionCancellationPercent" :disabled="!canManageIncidents" type="number" min="0" max="100" step="1"></label>
              <label class="cu-field"><span>Capacité restante (%)</span><input v-model.number="disruptionCapacityPercent" :disabled="!canManageIncidents" type="number" min="0" max="100" step="1"></label>
            </div>
            <div v-if="disruptionScope === 'STATIONS'" class="pcc-run__stops">
              <span class="cu-label">Stations concernées</span>
              <div><button v-for="station in stations" :key="station.id" type="button" :disabled="!canManageIncidents" :aria-pressed="disruptionStationIds.includes(station.id)" @click="toggleDisruptionStation(station.id)">{{ station.name }}</button></div>
            </div>
            <div v-else-if="disruptionScope === 'SEGMENT'" class="cu-fields">
              <label class="cu-field"><span>De</span><select v-model="segmentFromStationId" :disabled="!canManageIncidents"><option value="">Choisir…</option><option v-for="station in stations" :key="station.id" :value="station.id">{{ station.name }}</option></select></label>
              <label class="cu-field"><span>À</span><select v-model="segmentToStationId" :disabled="!canManageIncidents"><option value="">Choisir…</option><option v-for="station in stations" :key="station.id" :value="station.id">{{ station.name }}</option></select></label>
            </div>
            <label class="cu-switch"><input v-model="disruptionSuspended" :disabled="!canManageIncidents" type="checkbox"><span class="cu-switch__copy"><strong>Interruption totale</strong><small>La portée choisie est coupée pendant toute la période.</small></span></label>
            <label class="cu-field"><span>Message aux voyageurs</span><textarea v-model="passengerMessage" class="cu-input pcc-textarea" :disabled="!canManageIncidents" rows="3" maxlength="600" placeholder="Message affiché aux voyageurs…" /></label>
            <div class="cu-actions"><button type="button" class="cu-btn cu-btn--primary" :disabled="!canManageIncidents" @click="createDisruption">Publier la perturbation</button></div>

          </section>
        </template>

        <template v-else>
          <section class="cu-section">
            <h3 class="cu-section__title">Dernières décisions</h3>
            <div class="cu-facts">
              <div v-for="entry in historyForLine" :key="entry.id" class="cu-fact"><span><b>{{ entry.title }}</b><template v-if="entry.detail"> · {{ entry.detail }}</template></span><strong>{{ gameTimeLabel(entry.minute) }}</strong></div>
            </div>
            <p v-if="!historyForLine.length" class="cu-empty">Le journal se remplira quand vous commencerez à réguler.</p>
          </section>
        </template>
      </template>
    </section>
  </div>
</template>

<style scoped>
.pcc-split{--cu-list-width:300px;height:100%}
.pcc-empty{padding:4px 12px}
.pcc-incident-link{display:block;width:100%;padding:0;border:0;background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer}
.pcc-incident-link .cu-note{display:block}
.pcc-counter{display:flex;flex-wrap:wrap;align-items:center;gap:10px;color:var(--cu-text-2)}
.pcc-counter strong{min-width:32px;text-align:center;font-family:var(--cu-font-display);font-size:calc(22px * var(--cu-s));color:var(--cu-text)}
.pcc-incident{display:grid;gap:8px;padding:14px 16px;border-radius:var(--cu-r-l);background:var(--cu-raised);border-left:3px solid var(--cu-amber)}
.pcc-incident.is-major,.pcc-incident.is-critical{border-left-color:var(--cu-rose)}
.pcc-incident.is-minor{border-left-color:var(--cu-accent)}
.pcc-incident__head{display:flex;align-items:baseline;justify-content:space-between;gap:12px}
.pcc-incident__head strong{font-size:calc(15px * var(--cu-s))}
.pcc-incident__head span,.pcc-incident__meta{color:var(--cu-text-2);font-size:calc(13px * var(--cu-s));margin:0}
.pcc-run{display:grid;gap:10px;padding:12px 14px;border-radius:var(--cu-r-l);background:var(--cu-raised)}
.pcc-run__main{display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:14px}
.pcc-run__time{display:grid}
.pcc-run__time strong{font-family:var(--cu-font-display);font-size:calc(20px * var(--cu-s))}
.pcc-run__time small{color:var(--cu-amber)}
.pcc-run__copy{display:grid;gap:2px}
.pcc-run__copy small{color:var(--cu-text-2)}
.pcc-run__badge{padding:3px 8px;border-radius:999px;background:var(--cu-accent-soft);color:var(--cu-accent);font-size:12px;font-weight:600}
.pcc-run__select{height:34px!important;width:auto!important;font-size:13px!important}
.pcc-run__stops{display:grid;gap:6px}
.pcc-run__stops>div{display:flex;flex-wrap:wrap;gap:6px}
.pcc-run__stops button{min-height:30px;padding:0 10px;border:1px solid var(--cu-line);border-radius:999px;background:transparent;color:var(--cu-text-2);font:inherit;font-size:13px;cursor:pointer}
.pcc-run__stops button[aria-pressed='true']{border-color:var(--cu-accent-line);background:var(--cu-accent-soft);color:var(--cu-text)}
.pcc-textarea{height:auto!important;padding:10px 14px!important;resize:vertical}
</style>
