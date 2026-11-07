<script setup lang="ts">
import { currentGameLocale, currentGameLocaleTag, translateGameText } from '../../../config/i18n'
import { computed, nextTick, onMounted, reactive, ref, watch } from 'vue'
import { getTransportModeDefinition } from '../../../config/transportModes'
import {
  GAME_SERVICE_LEVELS,
  getServiceLevelDefinition,
} from '../../../config/operations'
import {
  GAME_MAINTENANCE_LEVELS,
} from '../../../config/maintenance'
import {
  GAME_FINE_AMOUNT,
} from '../../../config/inspection'
import {
  calculateLineLengthKm,
} from '../../../engine/economy'
import type {
  GameLine,
  GameMaintenanceLevel,
  GameRollingStockUpgradeKey,
  GameServiceLevel,
} from '../../../types/network'
import { useGameNetwork } from '../../../composables/useGameNetwork'
import { useGameI18n } from '../../../composables/useGameI18n'
import { useGameSimulation } from '../../../composables/useGameSimulation'
import { useGameRollingStock } from '../../../composables/useGameRollingStock'
import { useMetropoleGame } from '../../../composables/useMetropoleGame'
import { useGameMaintenance } from '../../../composables/useGameMaintenance'
import { useGameInspection } from '../../../composables/useGameInspection'
import { useGameStations } from '../../../composables/useGameStations'
import { useGameSelection } from '../../../composables/useGameSelection'
import { useGameAnalytics } from '../../../composables/useGameAnalytics'
import { useGameOperations } from '../../../composables/useGameOperations'
import { createLineLogoDataUrl } from '../../../utils/lineLogo'
import { useGameTransitRuntime } from '../../../composables/useGameTransitRuntime'
import { useGameDialog } from '../../../composables/useGameDialog'
import { useCluOnline } from '../../../composables/useCluOnline'
import { focusGameMapLine, focusGameMapPoint } from '../../../utils/mapBridge'
import { findLineStation, getLineAllStations, getLineTerminusStations } from '../../../engine/network/geometry'
import TimetableEditor from './TimetableEditor.vue'
import LineMissionsPanel from './LineMissionsPanel.vue'
import LineTracksPanel from './LineTracksPanel.vue'
import { lineUsesTracks } from '../../../engine/infrastructure/tracks'
import { lineSupportsMissions } from '../../../engine/missions'
import CuIcon from '../../ui/CuIcon.vue'

const network = useGameNetwork()
const i18n = useGameI18n()
const simulation = useGameSimulation()
const rollingStock = useGameRollingStock()
const game = useMetropoleGame()
const maintenance = useGameMaintenance()
const inspection = useGameInspection()
const stations = useGameStations()
const selection = useGameSelection()
const analytics = useGameAnalytics()
const operations = useGameOperations()
const transitRuntime = useGameTransitRuntime()
const dialogs = useGameDialog()
const online = useCluOnline()

const onlineSession = computed(() => online.sessionConnectee.value)
const canModifyLines = computed(() => !onlineSession.value || online.peut('modifier_lignes'))
const canDeleteLines = computed(() => !onlineSession.value || online.peut('supprimer_lignes'))
const canManageFleet = computed(() => !onlineSession.value || online.peut('gerer_materiel_roulant'))
const canManageOperations = computed(() => !onlineSession.value || online.peut('gerer_exploitation'))
const canManageFrequencies = computed(() => !onlineSession.value || online.peut('gerer_frequences'))
const canManageSchedules = computed(() => !onlineSession.value || online.peut('gerer_horaires'))
const canManageStations = computed(() => !onlineSession.value || online.peut('modifier_stations'))
const modifyLineLockedReason = computed(() => canModifyLines.value ? '' : translateGameText('Permission requise : modifier les lignes.', currentGameLocale()))
const deleteLineLockedReason = computed(() => canDeleteLines.value ? '' : translateGameText('Permission requise : supprimer les lignes.', currentGameLocale()))
const fleetLockedReason = computed(() => canManageFleet.value ? '' : translateGameText('Permission requise : gérer le matériel roulant.', currentGameLocale()))
const operationsLockedReason = computed(() => canManageOperations.value ? '' : translateGameText('Permission requise : gérer l’exploitation.', currentGameLocale()))
const frequencyLockedReason = computed(() => canManageFrequencies.value ? '' : translateGameText('Permission requise : gérer les fréquences.', currentGameLocale()))
const scheduleLockedReason = computed(() => canManageSchedules.value ? '' : translateGameText('Permission requise : gérer les horaires.', currentGameLocale()))
const stationLockedReason = computed(() => canManageStations.value ? '' : translateGameText('Permission requise : modifier les stations.', currentGameLocale()))

const expandedLineId = ref<string | null>(null)
const identityLineId = ref<string | null>(null)
const nameDrafts = reactive<Record<string, string>>({})
const codeDrafts = reactive<Record<string, string>>({})
const colorDrafts = reactive<Record<string, string>>({})
const logoDrafts = reactive<Record<string, string | undefined>>({})
const fleetDrafts = reactive<Record<string, number>>({})
const fleetPending = reactive<Record<string, boolean>>({})

// V51 : garder "Mes lignes" lisible même sur un grand réseau. Les familles sont
// regroupées dans un ordre stable, puis les indices sont triés naturellement
// (1, 2, 10 / A, B / T1, T2...) sans modifier l'ordre persistant du réseau.
const LINE_MODE_ORDER: GameLine['mode'][] = ['TGV', 'TER', 'RER', 'TRAIN', 'METRO', 'TRAM', 'CAR', 'CABLE', 'FERRY', 'BRT', 'BUS']
const lineGroups = computed(() => {
  const collator = new Intl.Collator(currentGameLocaleTag(), { numeric: true, sensitivity: 'base' })
  return LINE_MODE_ORDER
    .map(mode => ({
      mode,
      label: getTransportModeDefinition(mode).label,
      lines: network.lines.value
        .filter(line => line.mode === mode)
        .slice()
        .sort((left, right) => {
          const byCode = collator.compare(left.shortCode || left.name, right.shortCode || right.name)
          return byCode || collator.compare(left.name, right.name) || left.createdAt.localeCompare(right.createdAt)
        }),
    }))
    .filter(group => group.lines.length > 0)
})

type LineBrowserFilter = 'ALL' | 'FAVORITES' | 'SATURATED' | 'DEFICIT' | 'DISRUPTED' | 'PROJECT'

const LINE_GROUPS_STORAGE_KEY = 'clu-metropole:network-collapsed-modes'
const LINE_FAVORITES_STORAGE_KEY = 'clu-metropole:network-favorite-lines'
const collapsedModes = ref<GameLine['mode'][]>([])
const favoriteLineIds = ref<string[]>([])
const lineSearch = ref('')
const lineFilter = ref<LineBrowserFilter>('ALL')

const favoriteLineIdSet = computed(() => new Set(favoriteLineIds.value))
const disruptedLineIdSet = computed(() => new Set(operations.activeDisruptions.value.map(item => item.lineId)))

function isFavoriteLine(lineId: string) { return favoriteLineIdSet.value.has(lineId) }
function toggleFavoriteLine(lineId: string) {
  const next = new Set(favoriteLineIds.value)
  if (next.has(lineId)) next.delete(lineId)
  else next.add(lineId)
  const liveIds = new Set(network.lines.value.map(line => line.id))
  favoriteLineIds.value = [...next].filter(id => liveIds.has(id))
}

function normalizedSearch(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase(currentGameLocaleTag()).trim()
}
function lineMatchesSearch(line: GameLine) {
  const query = normalizedSearch(lineSearch.value)
  if (!query) return true
  const haystack = [
    line.shortCode,
    line.name,
    getTransportModeDefinition(line.mode).label,
    ...getLineAllStations(line).map(station => station.name),
  ].map(value => normalizedSearch(String(value ?? ''))).join(' | ')
  return haystack.includes(query)
}
function lineIsSaturated(line: GameLine) {
  const report = lineReport(line)
  return Boolean(report && ((report.bottleneckSegmentLoadRate ?? 0) >= .9 || (report.demandSatisfactionRate ?? 1) < .86 || (report.networkLeftBehindPassengers ?? 0) >= 500))
}
function lineMatchesFilter(line: GameLine) {
  if (lineFilter.value === 'FAVORITES') return isFavoriteLine(line.id)
  if (lineFilter.value === 'SATURATED') return lineIsSaturated(line)
  if (lineFilter.value === 'DEFICIT') return (lineReport(line)?.netResult ?? 0) < 0
  if (lineFilter.value === 'DISRUPTED') return disruptedLineIdSet.value.has(line.id)
  if (lineFilter.value === 'PROJECT') return line.status === 'PROJECT'
  return true
}
const visibleLineGroups = computed(() => lineGroups.value
  .map(group => ({ ...group, lines: group.lines.filter(line => lineMatchesSearch(line) && lineMatchesFilter(line)) }))
  .filter(group => group.lines.length > 0))
const visibleLineCount = computed(() => visibleLineGroups.value.reduce((total, group) => total + group.lines.length, 0))
const favoriteLines = computed(() => favoriteLineIds.value
  .map(id => network.lines.value.find(line => line.id === id))
  .filter((line): line is GameLine => Boolean(line)))
const analyticsScopeLines = computed(() => {
  if (network.lines.value.length <= 32) return network.lines.value
  const priority = new Set([...favoriteLineIds.value, ...analytics.effectiveLineIds.value])
  return network.lines.value.filter(line => priority.has(line.id)).slice(0, 32)
})
function isModeCollapsed(mode: GameLine['mode']) { return collapsedModes.value.includes(mode) }
function setModeCollapsed(mode: GameLine['mode'], collapsed: boolean) {
  const next = new Set(collapsedModes.value)
  if (collapsed) next.add(mode)
  else next.delete(mode)
  collapsedModes.value = LINE_MODE_ORDER.filter(item => next.has(item))
}
function toggleMode(mode: GameLine['mode']) { setModeCollapsed(mode, !isModeCollapsed(mode)) }
function collapseAllModes() { collapsedModes.value = lineGroups.value.map(group => group.mode) }
function expandAllModes() { collapsedModes.value = [] }

onMounted(() => {
  try {
    const raw = localStorage.getItem(LINE_GROUPS_STORAGE_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    if (Array.isArray(parsed)) collapsedModes.value = parsed.filter(mode => LINE_MODE_ORDER.includes(mode as GameLine['mode'])) as GameLine['mode'][]
    if (!raw && network.lines.value.length >= 80) collapsedModes.value = lineGroups.value.map(group => group.mode)
  }
  catch { collapsedModes.value = [] }

  try {
    const raw = localStorage.getItem(LINE_FAVORITES_STORAGE_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    const liveIds = new Set(network.lines.value.map(line => line.id))
    if (Array.isArray(parsed)) favoriteLineIds.value = parsed.filter(id => typeof id === 'string' && liveIds.has(id))
  }
  catch { favoriteLineIds.value = [] }
})
watch(collapsedModes, modes => {
  try { localStorage.setItem(LINE_GROUPS_STORAGE_KEY, JSON.stringify(modes)) }
  catch { /* Préférence purement locale. */ }
}, { deep: true })
watch(favoriteLineIds, ids => {
  try { localStorage.setItem(LINE_FAVORITES_STORAGE_KEY, JSON.stringify(ids)) }
  catch { /* Préférence purement locale. */ }
}, { deep: true })

watch(() => selection.selectedLineId.value, async lineId => {
  if (!lineId) return
  expandedLineId.value = lineId
  const selected = network.lines.value.find(line => line.id === lineId)
  if (selected && (!lineMatchesSearch(selected) || !lineMatchesFilter(selected))) {
    lineSearch.value = ''
    lineFilter.value = 'ALL'
  }
  if (selected) setModeCollapsed(selected.mode, false)
  await nextTick()
  document.querySelector<HTMLElement>(`[data-line-id="${lineId}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
}, { flush: 'post' })

function money(value: number) {
  return new Intl.NumberFormat(currentGameLocaleTag(), { style: 'currency', currency: 'EUR', notation: 'compact', maximumFractionDigits: 1 }).format(value)
}
function integer(value: number) {
  return new Intl.NumberFormat(currentGameLocaleTag(), { maximumFractionDigits: 0 }).format(value)
}
function percent(value: number) {
  return new Intl.NumberFormat(currentGameLocaleTag(), { style: 'percent', maximumFractionDigits: 0 }).format(value)
}
function signedPercent(value: number) {
  const formatted = new Intl.NumberFormat(currentGameLocaleTag(), { style: 'percent', maximumFractionDigits: 0, signDisplay: 'always' }).format(value)
  return formatted.replace('+0 %', '0 %').replace('+0%', '0%')
}
function signedNumber(value: number, suffix = '') {
  const rounded = Math.round(value)
  if (rounded === 0) return `0${suffix}`
  return `${rounded > 0 ? '+' : ''}${rounded}${suffix}`
}
function lineReport(line: GameLine) { return simulation.reportForLine(line.id) }
function lineFinancialTone(line: GameLine) {
  const report = lineReport(line)
  if (!report) return 'neutral'
  if (report.netResult >= 0) return 'positive'
  if (report.revenue > 0 && report.operatingCost > report.revenue * 1.7) return 'warning'
  return 'neutral'
}
function lineCostPerPassenger(line: GameLine) {
  const report = lineReport(line)
  if (!report || report.passengers <= 0) return null
  return report.operatingCost / report.passengers
}
function statusLabel(line: GameLine) {
  if (line.status === 'PROJECT') return 'En conception'
  if (line.status === 'CONSTRUCTION') return `En construction · ${line.constructionDaysRemaining} j`
  return 'En service'
}
function lineTerminiLabel(line: GameLine) {
  return getLineTerminusStations(line).map(station => station.name).join(' · ')
}
function allLineStations(line: GameLine) {
  return getLineAllStations(line)
}
function branchJunctionName(line: GameLine, stationId: string) {
  return findLineStation(line, stationId)?.name ?? 'Bifurcation'
}
function lineNameDraft(line: GameLine) {
  if (!(line.id in nameDrafts)) nameDrafts[line.id] = line.name
  return nameDrafts[line.id]!
}
function lineCodeDraft(line: GameLine) {
  if (!(line.id in codeDrafts)) codeDrafts[line.id] = line.shortCode
  return codeDrafts[line.id]!
}
function lineColorDraft(line: GameLine) {
  if (!(line.id in colorDrafts)) colorDrafts[line.id] = line.color
  return colorDrafts[line.id]!
}
function lineLogoDraft(line: GameLine) {
  if (!(line.id in logoDrafts)) logoDrafts[line.id] = line.customLogoDataUrl
  return logoDrafts[line.id]
}
function resetIdentityDraft(line: GameLine) {
  nameDrafts[line.id] = line.name
  codeDrafts[line.id] = line.shortCode
  colorDrafts[line.id] = line.color
  logoDrafts[line.id] = line.customLogoDataUrl
}
function openIdentity(line: GameLine) {
  resetIdentityDraft(line)
  identityLineId.value = identityLineId.value === line.id ? null : line.id
}
function cancelIdentity(line: GameLine) {
  resetIdentityDraft(line)
  identityLineId.value = null
  lineTab.value = 'OVERVIEW'
}
async function applyIdentity(line: GameLine) {
  if (!canModifyLines.value) return
  await network.renameLine(line.id, nameDrafts[line.id] ?? line.name)
  await network.setLineIdentity(line.id, { shortCode: codeDrafts[line.id] ?? line.shortCode, color: colorDrafts[line.id] ?? line.color })
  if (logoDrafts[line.id] !== line.customLogoDataUrl) await network.setLineCustomLogo(line.id, logoDrafts[line.id])
  identityLineId.value = null
  lineTab.value = 'OVERVIEW'
}
async function setService(line: GameLine, level: GameServiceLevel) {
  if (!canManageOperations.value) return
  await network.setLineServiceLevel(line.id, level)
}
async function setMaintenance(line: GameLine, level: GameMaintenanceLevel) {
  if (!canManageOperations.value) return
  await maintenance.setLevel(line.id, level)
}
async function improveRollingStock(line: GameLine, key: GameRollingStockUpgradeKey) {
  if (!canManageFleet.value) return
  if (rollingStock.isUpgradePending(line.id, key)) return
  const ok = await rollingStock.upgrade(line.id, key)
  if (!ok) await dialogs.alert(i18n.t('Amélioration impossible : niveau maximal atteint ou trésorerie insuffisante.'), { title: i18n.t('Amélioration impossible') })
}
async function setRegulation(line: GameLine, mode: 'AUTO' | 'MANUAL') {
  if (!canManageOperations.value) return
  await rollingStock.setRegulationMode(line.id, mode)
}
async function changeManualBoost(line: GameLine, delta: number) {
  if (!canManageOperations.value) return
  await rollingStock.setManualBoost(line.id, Math.max(0, (line.manualBoostVehicles ?? 0) + delta))
}
function fleetDraft(line: GameLine) {
  if (!(line.id in fleetDrafts)) fleetDrafts[line.id] = Math.max(0, Math.floor(line.vehicleCount ?? 0))
  return fleetDrafts[line.id]!
}
function changeFleetDraft(line: GameLine, delta: number) {
  fleetDrafts[line.id] = Math.max(0, fleetDraft(line) + delta)
}
function updateFleetDraft(line: GameLine, event: Event) {
  const value = Number((event.target as HTMLInputElement).value)
  fleetDrafts[line.id] = Math.max(0, Number.isFinite(value) ? Math.floor(value) : line.vehicleCount)
}
async function applyFleetDraft(line: GameLine) {
  if (!canManageFleet.value) return
  if (fleetPending[line.id]) return
  fleetPending[line.id] = true
  try {
    const ok = await rollingStock.setFleetSize(line.id, fleetDraft(line))
    if (!ok) {
      fleetDrafts[line.id] = line.vehicleCount
      await dialogs.alert(i18n.t('Ajustement du parc impossible : vérifiez votre trésorerie.'), { title: i18n.t('Ajustement impossible') })
      return
    }
    fleetDrafts[line.id] = line.vehicleCount
  }
  finally {
    fleetPending[line.id] = false
  }
}
async function completeFleet(line: GameLine) {
  fleetDrafts[line.id] = Math.max(line.vehicleCount, rollingStock.requiredVehicles(line))
  await applyFleetDraft(line)
}
function rollingUpgradeSummary(line: GameLine, key: GameRollingStockUpgradeKey) {
  const level = rollingStock.upgradeLevel(line, key)
  if (level >= rollingStock.maxUpgradeLevel) return 'Niveau maximal atteint'
  const preview = {
    ...line,
    rollingStockUpgrades: { ...line.rollingStockUpgrades, [key]: level + 1 },
  }
  if (key === 'capacity') return `${integer(rollingStock.effectiveCapacity(line))} → ${integer(rollingStock.effectiveCapacity(preview))} places/véhicule`
  if (key === 'speed') return `${rollingStock.effectiveSpeed(line).toFixed(1)} → ${rollingStock.effectiveSpeed(preview).toFixed(1)} km/h`
  if (key === 'reliability') return `Fiabilité niveau ${level} → ${level + 1} · moins d’indisponibilités`
  if (key === 'efficiency') return `Efficacité niveau ${level} → ${level + 1} · coûts techniques réduits`
  return `Embarquement niveau ${level} → ${level + 1} · arrêts plus courts`
}
async function changeControllerCount(line: GameLine, delta: number) {
  if (!canManageOperations.value) return
  await inspection.setControllerCount(line.id, Math.max(0, (line.controllerCount ?? 0) + delta))
}
function inputValue(event: Event) { return (event.target as HTMLInputElement).value }
function selectValue(event: Event) { return (event.target as HTMLSelectElement).value }
function checkedValue(event: Event) { return (event.target as HTMLInputElement).checked }
function updateNameDraft(lineId: string, event: Event) { nameDrafts[lineId] = inputValue(event) }
function updateCodeDraft(lineId: string, event: Event) { codeDrafts[lineId] = inputValue(event) }
function updateColorDraft(lineId: string, event: Event) { colorDrafts[lineId] = inputValue(event) }
async function setAdvanced(line: GameLine, event: Event) {
  if (!canManageFrequencies.value) return
  await network.setServiceProfileMode(line.id, checkedValue(event) ? 'ADVANCED' : 'SIMPLE')
}
async function setProfile(line: GameLine, period: 'offPeak' | 'normal' | 'peak', event: Event) {
  if (!canManageFrequencies.value) return
  await network.setServiceProfileLevel(line.id, period, selectValue(event) as GameServiceLevel)
}
function nextStationLevelDescription(station: GameLine['stations'][number]) {
  const next = stations.nextLevel(station)
  return next ? stations.definitionForLevel(next).description : ''
}
async function importLineLogo(line: GameLine, event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  try { logoDrafts[line.id] = await createLineLogoDataUrl(file) }
  catch (error) { await dialogs.alert(i18n.t(error instanceof Error ? error.message : 'Impossible d’importer ce logo.'), { title: i18n.t('Import impossible') }) }
}
function removeLineLogo(line: GameLine) { logoDrafts[line.id] = undefined }
async function deleteLine(line: GameLine) {
  if (!canDeleteLines.value) return
  const confirmed = await dialogs.confirm(
    `${i18n.t('Supprimer la ligne')} « ${line.name} » ? ${i18n.t('Aucun investissement ne sera remboursé.')}`,
    {
      title: i18n.t('Supprimer la ligne'),
      confirmLabel: i18n.t('Supprimer'),
      cancelLabel: i18n.t('Annuler'),
      tone: 'DANGER',
    },
  )
  if (confirmed) await network.deleteLine(line.id)
}
async function removeDraftStation(stationId: string) {
  if (!canManageStations.value) return
  network.removeDraftStation(stationId)
}
function editLine(line: GameLine) {
  if (!canModifyLines.value) return
  expandedLineId.value = line.id
  network.beginEditLine(line.id)
}

/* V2 — liste à gauche, fiche à droite, onglets à plat (plus de volets). */
type LineTab = 'OVERVIEW' | 'SERVICE' | 'MISSIONS' | 'TRACKS' | 'FLEET' | 'STATIONS' | 'CONTROL' | 'IDENTITY'
const lineTab = ref<LineTab>('OVERVIEW')
const LINE_TABS: Array<{ id: LineTab; label: string }> = [
  { id: 'OVERVIEW', label: 'Aperçu' },
  { id: 'SERVICE', label: 'Service' },
  { id: 'MISSIONS', label: 'Missions' },
  { id: 'TRACKS', label: 'Voies' },
  { id: 'FLEET', label: 'Matériel' },
  { id: 'STATIONS', label: 'Stations' },
  { id: 'CONTROL', label: 'Contrôle' },
  { id: 'IDENTITY', label: 'Identité' },
]
const activeLine = computed(() => network.lines.value.find(line => line.id === expandedLineId.value) ?? null)
/* Lot 3 — l'onglet Missions n'existe que pour les RER et trains. */
const lineTabs = computed(() => LINE_TABS.filter(tab => {
  if (tab.id === 'MISSIONS') return Boolean(activeLine.value && lineSupportsMissions(activeLine.value))
  if (tab.id === 'TRACKS') return Boolean(activeLine.value && lineUsesTracks(activeLine.value))
  return true
}))
watch(activeLine, line => {
  if (!line) return
  if (lineTab.value === 'MISSIONS' && !lineSupportsMissions(line)) lineTab.value = 'OVERVIEW'
  if (lineTab.value === 'TRACKS' && !lineUsesTracks(line)) lineTab.value = 'OVERVIEW'
})
const lineFilters: Array<{ id: LineBrowserFilter; label: string }> = [
  { id: 'ALL', label: 'Toutes' },
  { id: 'FAVORITES', label: 'Favoris' },
  { id: 'SATURATED', label: 'Saturées' },
  { id: 'DEFICIT', label: 'Déficit' },
  { id: 'DISRUPTED', label: 'Perturbées' },
  { id: 'PROJECT', label: 'Projets' },
]
function openOverview() {
  expandedLineId.value = null
}
function openLine(line: GameLine) {
  if (expandedLineId.value !== line.id) lineTab.value = 'OVERVIEW'
  expandedLineId.value = line.id
  selection.selectLine(line.id)
}
/* « Prévenu » ou la carte peuvent demander d'ouvrir directement une ligne. */
watch(() => selection.panelLineRequest.value, request => {
  if (!request) return
  const wantedTab = request.tab
  const lineId = selection.consumePanelLine()
  const line = network.lines.value.find(item => item.id === lineId)
  if (!line) return
  lineTab.value = wantedTab === 'TRACKS' && lineUsesTracks(line) ? 'TRACKS' : wantedTab === 'MISSIONS' && lineSupportsMissions(line) ? 'MISSIONS' : 'OVERVIEW'
  expandedLineId.value = line.id
}, { immediate: true })
function openTab(line: GameLine, tab: LineTab) {
  if (tab === 'IDENTITY' && identityLineId.value !== line.id) {
    resetIdentityDraft(line)
    identityLineId.value = line.id
  }
  lineTab.value = tab
}
function lineHealth(line: GameLine): 'bad' | 'warn' | 'good' | 'idle' {
  if (line.status !== 'OPERATIONAL') return 'idle'
  if (disruptedLineIdSet.value.has(line.id)) return 'bad'
  if (lineIsSaturated(line) || (lineReport(line)?.netResult ?? 0) < 0) return 'warn'
  return 'good'
}
function badgeInk(color: string) {
  const hex = color.replace('#', '')
  if (hex.length !== 6) return '#fff'
  const [r, g, b] = [0, 2, 4].map(index => Number.parseInt(hex.slice(index, index + 2), 16) / 255)
  const luminance = 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
  return luminance > .62 ? '#0b1720' : '#ffffff'
}

function showLineOnMap(line: GameLine) {
  selection.selectLine(line.id)
  focusGameMapLine(line)
}
function showStationOnMap(line: GameLine, station: GameLine['stations'][number]) {
  selection.selectStation(line.id, station.id)
  focusGameMapPoint(station.longitude, station.latitude, 14)
}
function openConnection(lineId: string) {
  selection.selectLine(lineId)
}

function interchangeLinesForStation(line: GameLine, stationId: string) {
  const ids = new Set<string>()
  for (const link of transitRuntime.stationInterchanges(line.id, stationId)) ids.add(link.fromLineId === line.id ? link.toLineId : link.fromLineId)
  return network.lines.value.filter(item => ids.has(item.id))
}
function connectionDistanceLabel(line: GameLine, stationId: string, otherLineId: string) {
  const link = transitRuntime.stationInterchanges(line.id, stationId).find(item => item.fromLineId === otherLineId || item.toLineId === otherLineId)
  if (!link) return ''
  if (link.distanceMeters <= 1) return 'même station'
  return `${Math.round(link.distanceMeters)} m`
}
</script>

<template>
  <div class="cu-split network-split">
    <nav class="cu-list" aria-label="Lignes du réseau">
      <button type="button" class="cu-row" :aria-current="!activeLine" @click="openOverview">
        <span class="cu-tile"><CuIcon name="network" /></span>
        <span class="cu-row__copy"><span class="cu-row__title">Vue d’ensemble</span><span class="cu-row__sub">{{ network.lines.value.length }} ligne{{ network.lines.value.length > 1 ? 's' : '' }} · {{ integer(analytics.aggregate.value.passengers) }} voyageurs</span></span>
      </button>

      <template v-if="network.lines.value.length">
        <label class="network-search">
          <CuIcon name="search" :size="16" />
          <input v-model="lineSearch" type="search" autocomplete="off" placeholder="Ligne ou station…" aria-label="Rechercher une ligne ou une station">
          <button v-if="lineSearch" type="button" aria-label="Effacer la recherche" @click="lineSearch = ''"><CuIcon name="close" :size="14" /></button>
        </label>
        <div class="network-filters" role="group" aria-label="Filtrer les lignes">
          <button v-for="filter in lineFilters" :key="filter.id" type="button" :aria-pressed="lineFilter === filter.id" @click="lineFilter = filter.id">{{ filter.label }}</button>
        </div>
      </template>

      <template v-for="group in visibleLineGroups" :key="group.mode">
        <button class="cu-group network-group" type="button" :aria-expanded="!isModeCollapsed(group.mode)" @click="toggleMode(group.mode)">
          <span class="network-group__dot" :style="{ background: getTransportModeDefinition(group.mode).accent }" />
          {{ group.label }}
          <span class="network-group__count">{{ group.lines.length }}</span>
          <span class="network-group__chevron" :class="{ open: !isModeCollapsed(group.mode) }"><CuIcon name="chevron-right" :size="14" /></span>
        </button>
        <template v-if="!isModeCollapsed(group.mode)">
          <button
            v-for="line in group.lines"
            :key="line.id"
            type="button"
            class="cu-row"
            :data-line-id="line.id"
            :style="{ '--cu-row-accent': line.color }"
            :aria-current="activeLine?.id === line.id"
            @click="openLine(line)"
          >
            <span class="cu-badge" :style="{ '--badge': line.color, '--badge-ink': badgeInk(line.color) }"><img v-if="line.customLogoDataUrl" :src="line.customLogoDataUrl" :alt="line.name"><template v-else>{{ line.shortCode }}</template></span>
            <span class="cu-row__copy">
              <span class="cu-row__title" data-i18n-skip>{{ line.name }}</span>
              <span class="cu-row__sub">{{ statusLabel(line) }}<template v-if="lineReport(line)"> · {{ integer(lineReport(line)?.passengers ?? 0) }} voy.</template></span>
            </span>
            <span class="network-health" :class="`is-${lineHealth(line)}`" :title="lineHealth(line) === 'bad' ? 'Perturbée' : lineHealth(line) === 'warn' ? 'À surveiller' : lineHealth(line) === 'good' ? 'Fonctionne bien' : 'Pas encore en service'" />
          </button>
        </template>
      </template>

      <div v-if="network.lines.value.length && visibleLineCount === 0" class="cu-empty">
        Aucune ligne ne correspond.
        <button type="button" class="cu-btn cu-btn--sm" @click="lineSearch = ''; lineFilter = 'ALL'">Tout afficher</button>
      </div>
    </nav>

    <section class="cu-detail">
      <!-- Vue d'ensemble du réseau -->
      <template v-if="!activeLine">
        <div class="cu-hero">
          <span class="cu-tile cu-tile--lg"><CuIcon name="network" :size="28" /></span>
          <div class="cu-hero__copy">
            <h2 class="cu-hero__title">Votre réseau</h2>
            <p class="cu-hero__text">{{ network.lines.value.length ? analytics.networkPulse.value.explanation : 'Aucune ligne pour l’instant. Utilisez « Créer » dans la barre de gauche pour tracer la première.' }}</p>
          </div>
        </div>
        <template v-if="network.lines.value.length">
          <p class="cu-note" :class="{ 'cu-note--good': analytics.networkPulse.value.level === 'GOOD', 'cu-note--warn': analytics.networkPulse.value.level === 'WARNING', 'cu-note--danger': analytics.networkPulse.value.level === 'CRITICAL' }"><strong>{{ analytics.networkPulse.value.label }}.</strong></p>
          <div class="cu-stats">
            <div class="cu-stat"><span class="cu-stat__value">{{ integer(analytics.aggregate.value.passengers) }}</span><span class="cu-stat__label">voyageurs hier</span></div>
            <div class="cu-stat"><span class="cu-stat__value">{{ percent(analytics.aggregate.value.demandSatisfactionRate) }}</span><span class="cu-stat__label">de la demande servie</span></div>
            <div class="cu-stat"><span class="cu-stat__value">{{ Math.round(analytics.aggregate.value.averageWaitMinutes) }} min</span><span class="cu-stat__label">d’attente moyenne</span></div>
            <div class="cu-stat"><span class="cu-stat__value">{{ Math.round(analytics.aggregate.value.quality || 0) }}/100</span><span class="cu-stat__label">qualité de service</span></div>
          </div>

          <section class="cu-section">
            <h3 class="cu-section__title">Analyse</h3>
            <p class="cu-section__hint">Choisissez les lignes à additionner.</p>
            <div class="network-scope">
              <button type="button" :aria-pressed="analytics.scope.value === 'ALL'" @click="analytics.selectAll()">Tout le réseau</button>
              <button
                v-for="scopeLine in analyticsScopeLines"
                :key="scopeLine.id"
                type="button"
                :aria-pressed="analytics.scope.value === 'CUSTOM' && analytics.effectiveLineIds.value.includes(scopeLine.id)"
                @click="analytics.toggleLine(scopeLine.id)"
              ><i :style="{ background: scopeLine.color }" />{{ scopeLine.shortCode }}</button>
            </div>
            <div class="cu-facts">
              <div class="cu-fact"><span>Demande / capacité</span><strong>{{ integer(analytics.aggregate.value.demand) }} / {{ integer(analytics.aggregate.value.capacity) }}</strong></div>
              <div class="cu-fact"><span>Taux de charge</span><strong>{{ percent(analytics.aggregate.value.occupancyRate) }}</strong></div>
              <div class="cu-fact"><span>Voyageurs en attente</span><strong>{{ integer(analytics.aggregate.value.waiting) }}</strong></div>
              <div class="cu-fact"><span>Renoncements</span><strong>{{ integer(analytics.aggregate.value.lost) }}</strong></div>
              <div class="cu-fact"><span>Régularité</span><strong>{{ Math.round(analytics.aggregate.value.regularity || 85) }}/100</strong></div>
            </div>
            <div v-if="analytics.trend.value.days > 1" class="cu-stats">
              <div class="cu-stat"><span class="cu-stat__value">{{ signedPercent(analytics.trend.value.passengersPercent) }}</span><span class="cu-stat__label">voyageurs sur la période</span></div>
              <div class="cu-stat"><span class="cu-stat__value">{{ signedNumber(analytics.trend.value.waitingDelta) }}</span><span class="cu-stat__label">voyageurs en attente</span></div>
              <div class="cu-stat"><span class="cu-stat__value">{{ signedNumber(analytics.trend.value.qualityDelta, ' pts') }}</span><span class="cu-stat__label">qualité</span></div>
            </div>
          </section>
        </template>
      </template>

      <!-- Fiche d'une ligne -->
      <template v-else>
        <div class="network-line-hero">
          <span class="cu-badge cu-badge--lg" :style="{ '--badge': activeLine.color, '--badge-ink': badgeInk(activeLine.color) }"><img v-if="activeLine.customLogoDataUrl" :src="activeLine.customLogoDataUrl" :alt="activeLine.name"><template v-else>{{ activeLine.shortCode }}</template></span>
          <div class="cu-hero__copy">
            <h2 class="cu-hero__title" data-i18n-skip>{{ activeLine.name }}</h2>
            <p class="cu-hero__text">{{ getTransportModeDefinition(activeLine.mode).label }} · {{ statusLabel(activeLine) }}<template v-if="lineTerminiLabel(activeLine)"> · <span data-i18n-skip>{{ lineTerminiLabel(activeLine) }}</span></template></p>
          </div>
          <div class="network-line-actions">
            <button type="button" class="cu-btn cu-btn--sm" @click="showLineOnMap(activeLine)"><CuIcon name="map-pin" :size="16" />Voir sur la carte</button>
            <button type="button" class="cu-btn cu-btn--sm" :disabled="!canModifyLines" :title="modifyLineLockedReason || undefined" @click="editLine(activeLine)"><CuIcon name="pencil" :size="16" />Modifier le tracé</button>
            <button type="button" class="cu-btn cu-btn--sm cu-btn--quiet" :aria-pressed="isFavoriteLine(activeLine.id)" :title="isFavoriteLine(activeLine.id) ? 'Retirer des favoris' : 'Épingler'" @click="toggleFavoriteLine(activeLine.id)"><CuIcon name="star" :size="16" />{{ isFavoriteLine(activeLine.id) ? 'Épinglée' : 'Épingler' }}</button>
            <button type="button" class="cu-btn cu-btn--sm cu-btn--quiet cu-btn--danger" :disabled="!canDeleteLines" :title="deleteLineLockedReason || i18n.t('Supprimer la ligne')" @click="deleteLine(activeLine)"><CuIcon name="trash" :size="16" />Supprimer</button>
          </div>
        </div>

        <div class="cu-tabs" role="tablist" aria-label="Sections de la ligne">
          <button v-for="tab in lineTabs" :key="tab.id" type="button" role="tab" class="cu-tab" :aria-selected="lineTab === tab.id" @click="openTab(activeLine, tab.id)">{{ tab.label }}</button>
        </div>

        <!-- Aperçu -->
        <template v-if="lineTab === 'OVERVIEW'">
          <div class="cu-stats">
            <div class="cu-stat"><span class="cu-stat__value">{{ integer(lineReport(activeLine)?.passengers ?? 0) }}</span><span class="cu-stat__label">voyageurs / jour</span></div>
            <div class="cu-stat"><span class="cu-stat__value">{{ (lineReport(activeLine)?.departuresPerHour ?? 0).toFixed(1) }}</span><span class="cu-stat__label">passages / heure</span></div>
            <div class="cu-stat"><span class="cu-stat__value">{{ Math.round(lineReport(activeLine)?.effectiveTravelTimeMinutes ?? lineReport(activeLine)?.estimatedTravelTimeMinutes ?? 0) }} min</span><span class="cu-stat__label">de bout en bout</span><span v-if="(lineReport(activeLine)?.estimatedDelayMinutes ?? 0) > 0" class="cu-stat__hint">+{{ Math.round(lineReport(activeLine)?.estimatedDelayMinutes ?? 0) }} min de retard</span></div>
            <div class="cu-stat" :class="(lineReport(activeLine)?.regularityScore ?? 85) < 70 ? 'is-bad' : (lineReport(activeLine)?.regularityScore ?? 85) < 85 ? 'is-warn' : ''"><span class="cu-stat__value">{{ Math.round(lineReport(activeLine)?.regularityScore ?? 85) }}/100</span><span class="cu-stat__label">régularité</span></div>
          </div>
          <div class="cu-facts">
            <div class="cu-fact"><span>Demande servie</span><strong>{{ percent(lineReport(activeLine)?.demandSatisfactionRate ?? 1) }}</strong></div>
            <div class="cu-fact"><span>Attente moyenne</span><strong>{{ Math.round(lineReport(activeLine)?.averageWaitMinutes ?? 0) }} min</strong></div>
            <div class="cu-fact"><span>Encore en attente · renoncements</span><strong>{{ integer(lineReport(activeLine)?.waitingPassengersAfter ?? 0) }} · {{ integer(lineReport(activeLine)?.lostPassengers ?? 0) }}</strong></div>
            <div class="cu-fact"><span>Tronçon le plus chargé</span><strong data-i18n-skip>{{ lineReport(activeLine)?.bottleneckSegmentName ?? '—' }} · {{ Math.round((lineReport(activeLine)?.bottleneckSegmentLoadRate ?? 0) * 100) }} %</strong></div>
            <div class="cu-fact"><span>Longueur · capacité / jour</span><strong>{{ (lineReport(activeLine)?.lengthKm ?? calculateLineLengthKm(activeLine)).toFixed(1) }} km · {{ integer(lineReport(activeLine)?.dailyCapacity ?? 0) }}</strong></div>
          </div>
          <section v-if="lineReport(activeLine)" class="cu-section">
            <h3 class="cu-section__title">Économie de la ligne</h3>
            <div class="cu-stats">
              <div class="cu-stat"><span class="cu-stat__value">{{ money(lineReport(activeLine)?.revenue ?? 0) }}</span><span class="cu-stat__label">recettes / jour</span></div>
              <div class="cu-stat"><span class="cu-stat__value">{{ money(lineReport(activeLine)?.operatingCost ?? 0) }}</span><span class="cu-stat__label">coûts / jour</span></div>
              <div class="cu-stat" :class="(lineReport(activeLine)?.netResult ?? 0) >= 0 ? 'is-good' : 'is-bad'"><span class="cu-stat__value">{{ (lineReport(activeLine)?.netResult ?? 0) >= 0 ? '+' : '−' }}{{ money(Math.abs(lineReport(activeLine)?.netResult ?? 0)) }}</span><span class="cu-stat__label">résultat / jour</span></div>
              <div class="cu-stat"><span class="cu-stat__value">{{ lineCostPerPassenger(activeLine) === null ? '—' : `${lineCostPerPassenger(activeLine)!.toFixed(2)} €` }}</span><span class="cu-stat__label">coût par voyageur</span></div>
            </div>
          </section>
          <section v-if="lineReport(activeLine)?.diagnostics?.length || lineReport(activeLine)?.topDemandConstraints?.length" class="cu-section">
            <h3 class="cu-section__title">Ce que CLU remarque</h3>
            <template v-if="lineReport(activeLine)?.diagnostics?.length">
              <p v-for="diagnostic in lineReport(activeLine)?.diagnostics" :key="diagnostic.code" class="cu-note" :class="diagnostic.severity === 'CRITICAL' ? 'cu-note--danger' : diagnostic.severity === 'WARNING' ? 'cu-note--warn' : ''"><strong>{{ diagnostic.label }}.</strong> {{ diagnostic.description }} {{ diagnostic.recommendation }}</p>
            </template>
            <p v-else class="cu-note">{{ lineReport(activeLine)?.topDemandConstraints?.join(' · ') ?? '' }}</p>
          </section>
          <p v-if="!lineReport(activeLine)" class="cu-note">Les chiffres apparaîtront après la première journée d’exploitation.</p>
        </template>

        <!-- Service -->
        <template v-else-if="lineTab === 'SERVICE'">
          <p v-if="activeLine.schedule?.mode === 'TIMETABLE' && lineSupportsMissions(activeLine)" class="cu-note">Cette ligne roule avec des missions : la desserte et la fréquence se règlent dans l’onglet <button type="button" class="network-inline-link" @click="lineTab = 'MISSIONS'">Missions</button>.</p>
          <section v-else class="cu-section">
            <h3 class="cu-section__title">Niveau de service</h3>
            <div class="cu-segment" role="group">
              <button v-for="level in GAME_SERVICE_LEVELS" :key="level.value" type="button" :aria-pressed="activeLine.serviceLevel === level.value" :disabled="!canManageOperations" :title="operationsLockedReason || level.description" @click="setService(activeLine, level.value)">{{ level.label }}</button>
            </div>
            <p class="cu-text">{{ getServiceLevelDefinition(activeLine.serviceLevel).description }} Service réellement assuré : {{ percent(lineReport(activeLine)?.serviceFulfillmentRate ?? 0) }}.</p>
            <label class="cu-switch"><input type="checkbox" :disabled="!canManageFrequencies" :checked="activeLine.serviceProfileMode === 'ADVANCED'" @change="setAdvanced(activeLine, $event)"><span class="cu-switch__copy"><strong>Heures creuses, normales et de pointe</strong><small>Réglez un niveau différent selon le moment de la journée.</small></span></label>
            <div v-if="activeLine.serviceProfileMode === 'ADVANCED'" class="cu-fields">
              <label class="cu-field"><span>Heures creuses</span><select :disabled="!canManageFrequencies" :value="activeLine.serviceProfile.offPeak" @change="setProfile(activeLine, 'offPeak', $event)"><option v-for="level in GAME_SERVICE_LEVELS" :key="level.value" :value="level.value">{{ level.label }}</option></select></label>
              <label class="cu-field"><span>Heures normales</span><select :disabled="!canManageFrequencies" :value="activeLine.serviceProfile.normal" @change="setProfile(activeLine, 'normal', $event)"><option v-for="level in GAME_SERVICE_LEVELS" :key="level.value" :value="level.value">{{ level.label }}</option></select></label>
              <label class="cu-field"><span>Heures de pointe</span><select :disabled="!canManageFrequencies" :value="activeLine.serviceProfile.peak" @change="setProfile(activeLine, 'peak', $event)"><option v-for="level in GAME_SERVICE_LEVELS" :key="level.value" :value="level.value">{{ level.label }}</option></select></label>
            </div>
          </section>
          <section class="cu-section">
            <h3 class="cu-section__title">Régulation</h3>
            <p class="cu-section__hint">{{ activeLine.regulationMode === 'AUTO' ? 'CLU injecte automatiquement des véhicules de réserve quand une file d’attente apparaît.' : 'Vous choisissez combien de véhicules de réserve renforcent le service. Plus de renfort : moins d’attente, plus d’usure et de coûts.' }}</p>
            <div class="cu-segment" role="group">
              <button type="button" :disabled="!canManageOperations" :aria-pressed="activeLine.regulationMode === 'AUTO'" @click="setRegulation(activeLine, 'AUTO')">Automatique</button>
              <button type="button" :disabled="!canManageOperations" :aria-pressed="activeLine.regulationMode === 'MANUAL'" @click="setRegulation(activeLine, 'MANUAL')">Manuelle</button>
            </div>
            <div v-if="activeLine.regulationMode === 'MANUAL'" class="network-counter">
              <button type="button" class="cu-btn cu-btn--sm" :disabled="!canManageOperations" aria-label="Retirer un renfort" @click="changeManualBoost(activeLine, -1)">−</button>
              <strong>{{ activeLine.manualBoostVehicles ?? 0 }}</strong>
              <button type="button" class="cu-btn cu-btn--sm" :disabled="!canManageOperations || (activeLine.manualBoostVehicles ?? 0) >= rollingStock.reserveVehicles(activeLine)" aria-label="Ajouter un renfort" @click="changeManualBoost(activeLine, 1)">+</button>
              <span>renfort(s) sur {{ rollingStock.reserveVehicles(activeLine) }} en réserve</span>
            </div>
          </section>
          <section class="cu-section">
            <h3 class="cu-section__title">{{ lineSupportsMissions(activeLine) ? 'Grille détaillée' : 'Horaires' }}</h3>
            <p v-if="lineSupportsMissions(activeLine)" class="cu-section__hint">Pour régler chaque départ à la minute. Les missions simples se règlent dans l’onglet Missions.</p>
            <TimetableEditor :line="activeLine" :can-edit="canManageSchedules" :locked-reason="scheduleLockedReason" />
          </section>
        </template>

        <!-- Missions (RER, trains) -->
        <template v-else-if="lineTab === 'MISSIONS'">
          <LineMissionsPanel :line="activeLine" :can-edit="canManageSchedules" :locked-reason="scheduleLockedReason" @open-tracks="lineTab = 'TRACKS'" />
        </template>

        <!-- Voies et quais (RER, trains) -->
        <template v-else-if="lineTab === 'TRACKS'">
          <LineTracksPanel :line="activeLine" :can-edit="canModifyLines" :locked-reason="modifyLineLockedReason" />
        </template>

        <!-- Matériel -->
        <template v-else-if="lineTab === 'FLEET'">
          <div class="cu-stats">
            <div class="cu-stat" :class="activeLine.vehicleCount < rollingStock.requiredVehicles(activeLine) ? 'is-warn' : ''"><span class="cu-stat__value">{{ activeLine.vehicleCount }} / {{ rollingStock.requiredVehicles(activeLine) }}</span><span class="cu-stat__label">véhicules / nécessaires</span></div>
            <div class="cu-stat"><span class="cu-stat__value">{{ integer(lineReport(activeLine)?.effectiveVehicleCapacity ?? rollingStock.effectiveCapacity(activeLine)) }}</span><span class="cu-stat__label">places par véhicule</span></div>
            <div class="cu-stat"><span class="cu-stat__value">{{ Number(lineReport(activeLine)?.effectiveAverageSpeedKmH ?? rollingStock.effectiveSpeed(activeLine)).toFixed(0) }} km/h</span><span class="cu-stat__label">vitesse commerciale</span></div>
            <div class="cu-stat" :class="activeLine.fleetCondition < 55 ? 'is-bad' : activeLine.fleetCondition < 75 ? 'is-warn' : ''"><span class="cu-stat__value">{{ Math.round(activeLine.fleetCondition) }} %</span><span class="cu-stat__label">état du parc</span></div>
          </div>
          <section class="cu-section">
            <h3 class="cu-section__title">Taille du parc</h3>
            <p class="cu-section__hint">{{ rollingStock.performance(activeLine).generation }} · {{ lineReport(activeLine)?.availableVehicleCount ?? activeLine.vehicleCount }} disponible(s), {{ lineReport(activeLine)?.unavailableVehicleCount ?? 0 }} indisponible(s), réserve de {{ rollingStock.reserveVehicles(activeLine) }}.</p>
            <div class="network-counter">
              <button type="button" class="cu-btn cu-btn--sm" :disabled="!canManageFleet" aria-label="Un véhicule de moins" @click="changeFleetDraft(activeLine, -1)">−</button>
              <input class="cu-input network-counter__input" :value="fleetDraft(activeLine)" :disabled="!canManageFleet" type="number" min="0" step="1" inputmode="numeric" aria-label="Parc cible" @input="updateFleetDraft(activeLine, $event)">
              <button type="button" class="cu-btn cu-btn--sm" :disabled="!canManageFleet" aria-label="Un véhicule de plus" @click="changeFleetDraft(activeLine, 1)">+</button>
              <button type="button" class="cu-btn cu-btn--sm cu-btn--primary" :disabled="!canManageFleet || fleetPending[activeLine.id] || fleetDraft(activeLine) === activeLine.vehicleCount" @click="applyFleetDraft(activeLine)">{{ fleetPending[activeLine.id] ? 'Application…' : 'Appliquer' }}</button>
              <button v-if="activeLine.vehicleCount < rollingStock.requiredVehicles(activeLine)" type="button" class="cu-btn cu-btn--sm" :disabled="!canManageFleet || fleetPending[activeLine.id]" @click="completeFleet(activeLine)">Parc recommandé</button>
            </div>
          </section>
          <section class="cu-section">
            <h3 class="cu-section__title">Améliorations</h3>
            <div class="cu-facts">
              <div v-for="upgrade in rollingStock.upgradeDefinitions" :key="upgrade.key" class="cu-fact network-upgrade">
                <span><b>{{ upgrade.label }}</b> · niveau {{ rollingStock.upgradeLevel(activeLine, upgrade.key) }}/{{ rollingStock.maxUpgradeLevel }}<small>{{ rollingUpgradeSummary(activeLine, upgrade.key) }}</small></span>
                <button
                  type="button"
                  class="cu-btn cu-btn--sm"
                  :disabled="!canManageFleet || rollingStock.isUpgradePending(activeLine.id, upgrade.key) || rollingStock.upgradeLevel(activeLine, upgrade.key) >= rollingStock.maxUpgradeLevel"
                  :title="fleetLockedReason || upgrade.description"
                  @click="improveRollingStock(activeLine, upgrade.key)"
                >{{ rollingStock.isUpgradePending(activeLine.id, upgrade.key) ? 'Amélioration…' : rollingStock.upgradeLevel(activeLine, upgrade.key) >= rollingStock.maxUpgradeLevel ? 'Maximum' : money(rollingStock.upgradeCost(activeLine, upgrade.key)) }}</button>
              </div>
            </div>
          </section>
          <section class="cu-section">
            <h3 class="cu-section__title">Maintenance</h3>
            <div class="cu-segment" role="group">
              <button v-for="level in GAME_MAINTENANCE_LEVELS" :key="level.value" type="button" :aria-pressed="activeLine.maintenanceLevel === level.value" :disabled="!canManageOperations" :title="operationsLockedReason || level.description" @click="setMaintenance(activeLine, level.value)">{{ level.label }}</button>
            </div>
            <p class="cu-text">{{ GAME_MAINTENANCE_LEVELS.find(item => item.value === activeLine?.maintenanceLevel)?.description }} État : {{ maintenance.conditionLabel(activeLine.fleetCondition) }}.</p>
            <div><button type="button" class="cu-btn cu-btn--sm" :disabled="!canManageOperations || maintenance.overhaulCost(activeLine) <= 0" @click="canManageOperations && maintenance.overhaulLine(activeLine.id)">Remise à neuf · {{ money(maintenance.overhaulCost(activeLine)) }}</button></div>
          </section>
        </template>

        <!-- Stations -->
        <template v-else-if="lineTab === 'STATIONS'">
          <section class="cu-section">
            <h3 class="cu-section__title">Schéma de ligne</h3>
            <ol class="network-diagram" :style="{ '--line': activeLine.color }">
              <li v-for="(station, index) in activeLine.stations" :key="station.id" :class="{ terminus: index === 0 || index === activeLine.stations.length - 1 }">
                <button type="button" class="network-diagram__stop" @click="showStationOnMap(activeLine, station)">
                  <span class="network-diagram__dot" />
                  <span class="network-diagram__name" data-i18n-skip>{{ station.name }}</span>
                  <span v-if="interchangeLinesForStation(activeLine, station.id).length" class="network-diagram__links">
                    <span v-for="other in interchangeLinesForStation(activeLine, station.id)" :key="other.id" class="cu-badge network-diagram__badge" role="button" tabindex="0" :style="{ '--badge': other.color, '--badge-ink': badgeInk(other.color) }" :title="`${other.name} · ${connectionDistanceLabel(activeLine, station.id, other.id)}`" @click.stop="openConnection(other.id)" @keydown.enter.stop="openConnection(other.id)">{{ other.shortCode }}</span>
                  </span>
                </button>
              </li>
            </ol>
            <div v-for="branch in (activeLine.branches ?? [])" :key="branch.id" class="network-branch">
              <p class="cu-label">Branche depuis <span data-i18n-skip>{{ branchJunctionName(activeLine, branch.fromStationId) }}</span></p>
              <ol class="network-diagram" :style="{ '--line': activeLine.color }">
                <li v-for="(station, index) in branch.stations" :key="station.id" :class="{ terminus: index === branch.stations.length - 1 }">
                  <button type="button" class="network-diagram__stop" @click="showStationOnMap(activeLine, station)">
                    <span class="network-diagram__dot" />
                    <span class="network-diagram__name" data-i18n-skip>{{ station.name }}</span>
                  </button>
                </li>
              </ol>
            </div>
          </section>
          <section class="cu-section">
            <h3 class="cu-section__title">Aménagement des stations</h3>
            <p class="cu-section__hint">Simple : économique, peu capacitaire. Aménagée : l’équilibre. Pôle : grande capacité et accessibilité pour les correspondances.</p>
            <div class="cu-facts">
              <div v-for="station in (network.editDraft.value?.id === activeLine.id ? allLineStations(network.editDraft.value) : allLineStations(activeLine))" :key="station.id" class="cu-fact network-station">
                <button type="button" class="network-station__main" @click="selection.selectStation(activeLine.id, station.id)">
                  <b data-i18n-skip>{{ station.name }}</b>
                  <small>{{ stations.facilityDefinition(station).label }} · {{ integer(stations.dailyCapacity(activeLine, station)) }} voy./jour · {{ stations.interchangeLineCount(activeLine, station) }} correspondance(s)</small>
                </button>
                <span class="cu-actions">
                  <button type="button" class="cu-btn cu-btn--sm cu-btn--quiet" title="Localiser sur la carte" aria-label="Localiser sur la carte" @click="showStationOnMap(activeLine, station)"><CuIcon name="map-pin" :size="16" /></button>
                  <template v-if="network.editDraft.value?.id === activeLine.id">
                    <button type="button" class="cu-btn cu-btn--sm" @click="network.requestInsertAfter(station.id)">Dévier après</button>
                    <button type="button" class="cu-btn cu-btn--sm" @click="network.requestMoveStation(station.id)">Déplacer</button>
                    <button type="button" class="cu-btn cu-btn--sm" :disabled="!network.canRemoveDraftStation(station.id)" @click="removeDraftStation(station.id)">Retirer</button>
                  </template>
                  <button v-else-if="stations.nextLevel(station)" type="button" class="cu-btn cu-btn--sm" :disabled="!canManageStations || stations.isUpgradePending(activeLine.id, station.id)" :title="stationLockedReason || nextStationLevelDescription(station)" @click="canManageStations && stations.upgradeStation(activeLine.id, station.id)">{{ stations.isUpgradePending(activeLine.id, station.id) ? 'Amélioration…' : `Améliorer · ${money(stations.upgradeCost(activeLine, station))}` }}</button>
                </span>
              </div>
            </div>
          </section>
        </template>

        <!-- Contrôle -->
        <template v-else-if="lineTab === 'CONTROL'">
          <section class="cu-section">
            <h3 class="cu-section__title">Contrôle des titres</h3>
            <div class="cu-segment" role="group">
              <button type="button" :disabled="!canManageOperations" :aria-pressed="activeLine.inspectionMode === 'AUTO'" @click="canManageOperations && activeLine.inspectionMode !== 'AUTO' && inspection.setMode(activeLine.id, 'AUTO')">Automatique</button>
              <button type="button" :disabled="!canManageOperations" :aria-pressed="activeLine.inspectionMode === 'CUSTOM'" @click="canManageOperations && activeLine.inspectionMode !== 'CUSTOM' && inspection.setMode(activeLine.id, 'CUSTOM')">Manuel</button>
            </div>
            <div v-if="activeLine.inspectionMode === 'CUSTOM'" class="network-counter">
              <button type="button" class="cu-btn cu-btn--sm" aria-label="Retirer un contrôleur" :disabled="!canManageOperations" @click="changeControllerCount(activeLine, -1)">−</button>
              <strong>{{ activeLine.controllerCount }}</strong>
              <button type="button" class="cu-btn cu-btn--sm" aria-label="Ajouter un contrôleur" :disabled="!canManageOperations" @click="changeControllerCount(activeLine, 1)">+</button>
              <span>contrôleur(s) sur la ligne</span>
            </div>
          </section>
          <div class="cu-facts">
            <div class="cu-fact"><span>Fraudeurs estimés</span><strong>{{ integer(lineReport(activeLine)?.fraudPassengers ?? 0) }}</strong></div>
            <div class="cu-fact"><span>Verbalisés</span><strong>{{ integer(lineReport(activeLine)?.detectedFraudPassengers ?? 0) }}</strong></div>
            <div class="cu-fact"><span>Amendes payées</span><strong>{{ integer(lineReport(activeLine)?.finePayingPassengers ?? 0) }} × {{ GAME_FINE_AMOUNT }} €</strong></div>
            <div class="cu-fact"><span>Amendes encaissées</span><strong>{{ money(lineReport(activeLine)?.fineRevenue ?? 0) }}</strong></div>
            <div class="cu-fact"><span>Coût du contrôle</span><strong>{{ money(lineReport(activeLine)?.controlCost ?? 0) }}</strong></div>
            <div class="cu-fact"><span>Perte due à la fraude</span><strong>{{ money(lineReport(activeLine)?.fraudRevenueLoss ?? 0) }}</strong></div>
          </div>
        </template>

        <!-- Identité -->
        <template v-else>
          <section class="cu-section">
            <h3 class="cu-section__title">Identité de la ligne</h3>
            <div class="network-identity">
              <label class="cu-field network-identity__name"><span>Nom</span><input :value="lineNameDraft(activeLine)" @input="updateNameDraft(activeLine.id, $event)"></label>
              <label class="cu-field"><span>Indice</span><input :value="lineCodeDraft(activeLine)" maxlength="4" @input="updateCodeDraft(activeLine.id, $event)"></label>
              <label class="cu-field"><span>Couleur</span><input class="network-color" type="color" :value="lineColorDraft(activeLine)" @input="updateColorDraft(activeLine.id, $event)"></label>
            </div>
            <div class="network-logo">
              <span class="cu-badge cu-badge--lg" :style="{ '--badge': lineColorDraft(activeLine), '--badge-ink': badgeInk(lineColorDraft(activeLine)) }"><img v-if="lineLogoDraft(activeLine)" :src="lineLogoDraft(activeLine)" :alt="activeLine.name"><template v-else>{{ lineCodeDraft(activeLine) }}</template></span>
              <span class="cu-text">Logo personnalisé facultatif. Sans image, CLU affiche l’indice dans la couleur de la ligne.</span>
              <span class="cu-actions">
                <label class="cu-btn cu-btn--sm">Importer une image<input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" hidden @change="importLineLogo(activeLine, $event)"></label>
                <button v-if="lineLogoDraft(activeLine)" type="button" class="cu-btn cu-btn--sm cu-btn--quiet" @click="removeLineLogo(activeLine)">Retirer</button>
              </span>
            </div>
            <div class="cu-actions">
              <button type="button" class="cu-btn cu-btn--primary" :disabled="!canModifyLines" :title="modifyLineLockedReason || undefined" @click="applyIdentity(activeLine)">Appliquer</button>
              <button type="button" class="cu-btn cu-btn--quiet" @click="cancelIdentity(activeLine)">Annuler</button>
            </div>
          </section>
        </template>
      </template>
    </section>
  </div>
</template>

<style scoped>
.network-split{--cu-list-width:300px;height:100%}
.network-search{display:flex;align-items:center;gap:8px;margin:10px 4px 6px;padding:0 10px;height:40px;border:1px solid var(--cu-line-strong);border-radius:var(--cu-r-m);background:var(--cu-raised);color:var(--cu-text-3)}
.network-search input{flex:1;min-width:0;height:100%;border:0;background:transparent;color:var(--cu-text);font:inherit;font-size:calc(14px * var(--cu-s));outline:none}
.network-search button{display:grid;place-items:center;width:24px;height:24px;border:0;border-radius:6px;background:transparent;color:var(--cu-text-3);cursor:pointer}
.network-filters{display:flex;flex-wrap:wrap;gap:4px;margin:0 4px 4px}
.network-filters button,.network-scope button{min-height:28px;padding:0 10px;border:1px solid var(--cu-line);border-radius:999px;background:transparent;color:var(--cu-text-2);font:inherit;font-size:calc(12.5px * var(--cu-s));font-weight:600;cursor:pointer}
.network-filters button[aria-pressed='true'],.network-scope button[aria-pressed='true']{border-color:var(--cu-accent-line);background:var(--cu-accent-soft);color:var(--cu-text)}
.network-scope{display:flex;flex-wrap:wrap;gap:6px}
.network-scope i{display:inline-block;width:8px;height:8px;margin-right:6px;border-radius:50%}
.network-group{display:flex;align-items:center;gap:8px;width:calc(100% - 8px);margin-left:4px;margin-right:4px;padding:0;border:0;background:transparent;font:inherit;font-size:calc(12.5px * var(--cu-s));font-weight:600;color:var(--cu-text-3);text-align:left;cursor:pointer}
.network-group__dot{width:8px;height:8px;border-radius:50%}
.network-group__count{margin-left:auto;font-family:var(--cu-font-display);font-variant-numeric:tabular-nums}
.network-group__chevron{display:grid;transition:transform .15s ease}
.network-group__chevron.open{transform:rotate(90deg)}
.network-health{width:9px;height:9px;border-radius:50%;background:var(--cu-line-strong)}
.network-health.is-good{background:var(--cu-green)}
.network-health.is-warn{background:var(--cu-amber)}
.network-health.is-bad{background:var(--cu-rose);box-shadow:0 0 0 4px var(--cu-rose-soft)}
.network-line-hero{display:grid;grid-template-columns:auto minmax(0,1fr);align-items:center;gap:16px}
.network-line-actions{grid-column:1/-1;display:flex;flex-wrap:wrap;gap:8px}
.network-counter{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.network-counter strong{min-width:36px;text-align:center;font-family:var(--cu-font-display);font-size:calc(22px * var(--cu-s))}
.network-counter span{color:var(--cu-text-2);font-size:calc(13.5px * var(--cu-s))}
.network-counter__input{width:90px!important;height:34px!important;text-align:center}
.network-upgrade>span{display:grid;gap:2px}
.network-upgrade small,.network-station small{color:var(--cu-text-3);font-size:calc(12.5px * var(--cu-s))}
.network-station{align-items:center!important}
.network-station__main{display:grid;gap:2px;min-width:0;padding:0;border:0;background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer}
.network-station__main b{font-weight:600;font-size:calc(14.5px * var(--cu-s))}
.network-diagram{position:relative;display:grid;gap:0;margin:0;padding:0 0 0 4px;list-style:none}
.network-diagram>li{position:relative}
.network-diagram>li::before{content:'';position:absolute;left:11px;top:0;bottom:0;width:6px;background:var(--line)}
.network-diagram>li:first-child::before{top:50%}
.network-diagram>li:last-child::before{bottom:50%}
.network-diagram>li:only-child::before{display:none}
.network-diagram__stop{position:relative;display:grid;grid-template-columns:28px minmax(0,1fr) auto;align-items:center;gap:12px;width:100%;min-height:42px;padding:4px 8px 4px 0;border:0;border-radius:var(--cu-r-s);background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer}
.network-diagram__stop:hover{background:var(--cu-hover)}
.network-diagram__dot{justify-self:center;width:14px;height:14px;border-radius:50%;background:var(--cu-panel-solid);border:3px solid var(--line);z-index:1}
.network-diagram>li.terminus .network-diagram__dot{width:18px;height:18px;background:var(--line);border-color:var(--cu-panel-solid);box-shadow:0 0 0 3px var(--line)}
.network-diagram__name{font-size:calc(14.5px * var(--cu-s));font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.network-diagram>li.terminus .network-diagram__name{font-family:var(--cu-font-display);font-weight:700}
.network-diagram__links{display:flex;gap:4px}
.network-diagram__badge{min-width:24px;height:24px;font-size:12px;border-radius:7px;cursor:pointer}
.network-branch{display:grid;gap:6px;padding-left:24px}
.network-identity{display:grid;grid-template-columns:minmax(0,1fr) 110px 110px;gap:12px}
.network-color{padding:4px!important;cursor:pointer}
.network-logo{display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:14px;padding:12px 14px;border-radius:var(--cu-r-l);background:var(--cu-raised)}
@container (max-width:560px){.network-identity{grid-template-columns:1fr 1fr}.network-identity__name{grid-column:1/-1}.network-logo{grid-template-columns:auto 1fr}.network-logo .cu-actions{grid-column:1/-1}}
.network-inline-link{padding:0;border:0;background:none;color:var(--cu-accent);font:inherit;font-weight:600;text-decoration:underline;text-underline-offset:3px;cursor:pointer}
</style>
