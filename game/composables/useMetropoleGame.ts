import { currentGameLocaleTag } from '../config/i18n'
import { useState } from '#app'
import { computed } from 'vue'
import {
  GAME_DEFAULT_START_DATE,
  GAME_SAVE_VERSION,
} from '../config/game'
import { isoDateForGameDay } from '../config/calendar'
import { isGameServiceLevel } from '../config/operations'
import { isGameStationFacilityLevel } from '../config/stations'
import { isGameMaintenanceLevel } from '../config/maintenance'
import { normalizeInfrastructureUpgradeLevel } from '../config/infrastructure'
import {
  isGameFareLevel,
  isGameFareManagementMode,
  normalizeCustomFarePolicy,
} from '../config/fares'
import { isGameTransportMode } from '../config/transportModes'
import { createEmptyEconomy } from '../engine/economy'
import { GAME_ECONOMY_TRANSACTION_HISTORY_LIMIT, GAME_PUBLIC_DEVELOPMENT_PERIOD_DAYS } from '../config/economy'
import { createEmptyEventsState } from '../engine/events'
import { GAME_EVENT_HISTORY_LIMIT } from '../config/events'
import { GAME_OBJECTIVE_HISTORY_LIMIT } from '../config/objectives'
import { createEmptyMunicipalitiesState, trimMunicipalityRequestHistory } from '../engine/municipalities'
import {
  createEmptyNetwork,
  normalizeBadgeStyle,
  normalizeInfrastructureType,
  normalizeLineEmblem,
  normalizeServiceProfileLevel,
} from '../engine/network'
import { normalizeFleetCondition } from '../engine/maintenance'
import { normalizeLineSchedule } from '../engine/timetable'
import { createEmptyOperationsState, normalizeOperationsState } from '../engine/operations'
import { normalizeControllerCount } from '../config/inspection'
import { createEmptyObjectivesState } from '../engine/objectives'
import { calculateRequiredVehiclesForService } from '../engine/rollingStock'
import { getRollingStockModel, normalizeRollingStockUpgrades } from '../config/rollingStock'
import { createDefaultFreePlaySettings, normalizeFreePlaySettings } from '../config/freePlay'
import { createEmptySimulation } from '../engine/simulation'
import { GAME_SIMULATION_HISTORY_LIMIT } from '../config/simulation'
import { createEmptyPassengersState, normalizePassengersState } from '../engine/passengers'
import { findLineStation, getLineAllStations } from '../engine/network/geometry'
import { stationDistanceMeters } from '../engine/transitRuntime'
import { getGameTerritoryCatalogEntry, isGameTerritory, isGameTerritoryAvailable } from '../config/territories'
import { createStatisticsState, normalizeStatisticsState } from '../engine/statistics'
import { createEmptyAssistantState, normalizeAssistantState } from '../engine/assistant'
import { normalizeGeneratedTerritorySettings } from '../engine/territory/generator'
import { generateWorldTerritory, normalizeWorldTerritorySettings } from '../engine/territory/world'
import { careerContractWorldTerritory, careerCreditCap, createCareerRuntime, finalizeCareerContract, normalizeCareerRuntime, refineCareerContract, type CareerFinishReason } from '../engine/career'
import { enrichWorldTerritoryWithLocalities } from '../utils/worldLocalities'
import type { GameCareerContract, GameCareerProfile, GameCareerRuntime } from '../types/career'
import {
  assertCanCreateGameSave,
  backupGameSave,
  deleteGameSave,
  getGameSave,
  listGameSaves,
  restoreGameSaveBackup,
  saveGame,
  deleteLegacyChallengeSaves,
  getGameSaveCounts,
  MAX_REGULAR_GAME_SAVES,
} from '../storage'
import {
  assertGameSaveShape,
  parseGameSaveExport,
  serializeGameSave,
} from '../storage/transfer'

import { applyOnlineGamePatches, notifyOnlinePersist, shouldPersistOnlineSaveLocally, type CluOnlineGamePatch } from '../utils/onlineSync'

import type { GameEconomyState } from '../types/economy'
import type { GameEventsState } from '../types/events'
import type { GameSave, GameSaveData, GameState, GameTerritory } from '../types/game'
import type { GameFreePlaySettings } from '../types/freePlay'
import type { GameGeneratedTerritorySettings } from '../types/generatedTerritory'
import type { GameWorldTerritorySettings } from '../types/worldTerritory'
import type { GameMunicipalitiesState } from '../types/municipalities'
import type { GameObjectivesState } from '../types/objectives'
import type {
  GameDepot,
  GameLine,
  GameLineBranch,
  GameLineRouteSegment,
  GameInfrastructureSegmentState,
  GameNetworkState,
  GameStation,
  GameWalkingTransfer,
} from '../types/network'
import type {
  GameLineDailySimulation,
  GameSimulationDayReport,
  GameSimulationState,
} from '../types/simulation'

// Métropole 2.0 — toutes les écritures IndexedDB sont sérialisées.
// Cela empêche une sauvegarde plus ancienne de terminer après une action plus
// récente et de réinjecter un état obsolète (jour précédent, niveau d'amélioration
// précédent, etc.) quand l'utilisateur clique rapidement.
let currentGamePersistQueue: Promise<void> = Promise.resolve()
let legacyChallengeCleanupDone = false
let currentGamePersistBatchDepth = 0
let currentGamePersistBatchDirty = false

async function yieldBeforeStorageWrite() {
  // L'état gameplay est déjà muté en mémoire. Laisser Vue peindre une frame
  // avant le clone IndexedDB évite qu'un clic semble « ne rien faire » pendant
  // la sauvegarde d'une grosse partie. La file ci-dessus conserve l'ordre exact.
  if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
    await new Promise<void>(resolve => window.requestAnimationFrame(() => resolve()))
  }
}

function createSaveId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return [Date.now().toString(36), Math.random().toString(36).slice(2)].join('-')
}

function currentLocalIsoDate(now = new Date()) {
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function normalizeStation(station: GameStation): GameStation {
  return {
    ...station,
    name: typeof station.name === 'string' && station.name.trim()
      ? station.name.trim().slice(0, 60)
      : 'Station',
    facilityLevel: isGameStationFacilityLevel(station.facilityLevel)
      ? station.facilityLevel
      : 'STANDARD',
    accessiblePmr: station.accessiblePmr === true,
    pmrSubsidyReceived: Math.max(0, Number(station.pmrSubsidyReceived ?? 0) || 0),
    urbanContext: station.urbanContext && typeof station.urbanContext === 'object'
      ? {
          localityName: typeof station.urbanContext.localityName === 'string' ? station.urbanContext.localityName.trim().slice(0, 120) : undefined,
          poiNames: Array.isArray(station.urbanContext.poiNames) ? station.urbanContext.poiNames.map(item => String(item).trim().slice(0, 120)).filter(Boolean).slice(0, 8) : [],
          poiKinds: Array.isArray(station.urbanContext.poiKinds) ? station.urbanContext.poiKinds.map(item => String(item).trim().slice(0, 60)).filter(Boolean).slice(0, 8) : [],
          roadNames: Array.isArray(station.urbanContext.roadNames) ? station.urbanContext.roadNames.map(item => String(item).trim().slice(0, 120)).filter(Boolean).slice(0, 6) : [],
          waterNames: Array.isArray(station.urbanContext.waterNames) ? station.urbanContext.waterNames.map(item => String(item).trim().slice(0, 120)).filter(Boolean).slice(0, 4) : [],
          parkNames: Array.isArray(station.urbanContext.parkNames) ? station.urbanContext.parkNames.map(item => String(item).trim().slice(0, 120)).filter(Boolean).slice(0, 4) : [],
          demandMultiplier: Math.max(.85, Math.min(1.42, Number(station.urbanContext.demandMultiplier) || 1)),
        }
      : undefined,
    sharedStationId: typeof station.sharedStationId === 'string' && station.sharedStationId.trim()
      ? station.sharedStationId
      : station.id,
    // Lot 3 — quais : 1 à 8, absent = valeur par défaut.
    platforms: Number.isFinite(Number(station.platforms)) && Number(station.platforms) >= 1
      ? Math.min(8, Math.round(Number(station.platforms)))
      : undefined,
  }
}

function normalizeBranch(branch: GameLineBranch): GameLineBranch | null {
  if (!branch || typeof branch.fromStationId !== 'string' || !branch.fromStationId) return null
  return {
    id: typeof branch.id === 'string' && branch.id ? branch.id : `branch-${Math.random().toString(36).slice(2)}`,
    fromStationId: branch.fromStationId,
    stations: Array.isArray(branch.stations) ? branch.stations.map(normalizeStation) : [],
  }
}


function normalizeRouteSegment(segment: GameLineRouteSegment): GameLineRouteSegment | null {
  if (!segment || typeof segment.fromStationId !== 'string' || typeof segment.toStationId !== 'string') return null
  if (!Array.isArray(segment.coordinates)) return null
  const coordinates = segment.coordinates
    .filter(point => Array.isArray(point) && point.length >= 2 && Number.isFinite(Number(point[0])) && Number.isFinite(Number(point[1])))
    .map(point => [Number(point[0]), Number(point[1])] as [number, number])
    .slice(0, 2400)
  if (coordinates.length < 2) return null
  return {
    fromStationId: segment.fromStationId,
    toStationId: segment.toStationId,
    coordinates,
    source: segment.source === 'FREE' ? 'FREE' : 'ASSISTED',
  }
}


function normalizeInfrastructureSegment(segment: GameInfrastructureSegmentState): GameInfrastructureSegmentState | null {
  if (!segment || typeof segment.fromStationId !== 'string' || typeof segment.toStationId !== 'string') return null
  if (!segment.fromStationId || !segment.toStationId || segment.fromStationId === segment.toStationId) return null
  return {
    fromStationId: segment.fromStationId,
    toStationId: segment.toStationId,
    capacityLevel: normalizeInfrastructureUpgradeLevel(segment.capacityLevel),
    speedLevel: normalizeInfrastructureUpgradeLevel(segment.speedLevel),
    reliabilityLevel: normalizeInfrastructureUpgradeLevel(segment.reliabilityLevel),
    // Lot 3 — voie unique ou quatre voies ; absent : double voie.
    ...(segment.tracks === 1 || segment.tracks === 4 ? { tracks: segment.tracks } : {}),
  }
}

function normalizeLine(line: GameLine, index: number): GameLine {
  const mode = isGameTransportMode(line.mode) ? line.mode : 'METRO'
  const serviceLevel = isGameServiceLevel(line.serviceLevel) ? line.serviceLevel : 'STANDARD'
  const maintenanceLevel = isGameMaintenanceLevel(line.maintenanceLevel) ? line.maintenanceLevel : 'STANDARD'
  const stations = Array.isArray(line.stations) ? line.stations.map(normalizeStation) : []
  const branches = Array.isArray(line.branches)
    ? line.branches.map(normalizeBranch).filter((branch): branch is GameLineBranch => Boolean(branch))
    : []
  const routeSegments = Array.isArray(line.routeSegments)
    ? line.routeSegments.map(normalizeRouteSegment).filter((segment): segment is GameLineRouteSegment => Boolean(segment))
    : []
  const validInfrastructureStationIds = new Set([
    ...stations.map(station => station.id),
    ...branches.flatMap(branch => branch.stations.map(station => station.id)),
  ])
  const infrastructureSegments = Array.isArray(line.infrastructureSegments)
    ? line.infrastructureSegments
        .map(normalizeInfrastructureSegment)
        .filter((segment): segment is GameInfrastructureSegmentState => Boolean(
          segment
          && validInfrastructureStationIds.has(segment.fromStationId)
          && validInfrastructureStationIds.has(segment.toStationId),
        ))
        .slice(0, 2400)
    : []
  const legacyVehicleCount = calculateRequiredVehiclesForService(
    { mode, serviceLevel, stations },
    serviceLevel,
  )
  const storedStatus = ['PROJECT', 'CONSTRUCTION', 'OPERATIONAL'].includes(String(line.status))
    ? line.status
    : stations.length >= 2
      ? 'OPERATIONAL'
      : 'PROJECT'
  // Phase 18 : les anciennes lignes en chantier ne restent plus bloquées plusieurs jours.
  const status = storedStatus === 'CONSTRUCTION' && stations.length >= 2 ? 'OPERATIONAL' : storedStatus

  return {
    ...line,
    name: typeof line.name === 'string' && line.name.trim() ? line.name.trim().slice(0, 60) : `Ligne ${index + 1}`,
    customLogoDataUrl: typeof line.customLogoDataUrl === 'string' && /^data:image\/(?:png|jpeg|webp);base64,/i.test(line.customLogoDataUrl) && line.customLogoDataUrl.length <= 350_000
      ? line.customLogoDataUrl
      : undefined,
    shortCode: typeof line.shortCode === 'string' && line.shortCode.trim()
      ? line.shortCode.trim().slice(0, 4)
      : String(index + 1),
    badgeStyle: normalizeBadgeStyle(line.badgeStyle),
    emblem: normalizeLineEmblem(line.emblem ?? (mode === 'BRT' ? 'EXPRESS' : mode === 'TER' || mode === 'TGV' ? 'TRAIN' : mode === 'CAR' ? 'BUS' : mode)),
    mode,
    status,
    infrastructureType: normalizeInfrastructureType(line.infrastructureType),
    routingMode: mode === 'FERRY'
      ? 'FREE'
      : mode === 'CABLE' && line.routingMode !== 'ASSISTED' && line.routingMode !== 'LIGHT' && line.routingMode !== 'FREE'
        ? 'FREE'
        : line.routingMode === 'FREE'
          ? 'FREE'
          : line.routingMode === 'LIGHT'
            ? 'LIGHT'
            : 'ASSISTED',
    routeSegments,
    infrastructureSegments,
    serviceLevel,
    serviceProfileMode: line.serviceProfileMode === 'ADVANCED' ? 'ADVANCED' : 'SIMPLE',
    serviceProfile: {
      offPeak: normalizeServiceProfileLevel(line.serviceProfile?.offPeak, 'REDUCED'),
      normal: normalizeServiceProfileLevel(line.serviceProfile?.normal, serviceLevel),
      peak: normalizeServiceProfileLevel(line.serviceProfile?.peak, 'FREQUENT'),
    },
    schedule: normalizeLineSchedule({ ...line, stations, branches }),
    maintenanceLevel,
    fleetCondition: normalizeFleetCondition(line.fleetCondition),
    vehicleCount: Number.isFinite(line.vehicleCount)
      ? Math.max(0, Math.floor(line.vehicleCount))
      : legacyVehicleCount,
    rollingStockModelId: getRollingStockModel(line.rollingStockModelId, mode).id,
    depotId: typeof line.depotId === 'string' && line.depotId.trim() ? line.depotId.trim().slice(0, 180) : undefined,
    rollingStockUpgrades: normalizeRollingStockUpgrades(line.rollingStockUpgrades),
    regulationMode: line.regulationMode === 'MANUAL' ? 'MANUAL' : 'AUTO',
    manualBoostVehicles: Number.isFinite(line.manualBoostVehicles)
      ? Math.max(0, Math.floor(line.manualBoostVehicles))
      : 0,
    inspectionMode: line.inspectionMode === 'CUSTOM' ? 'CUSTOM' : 'AUTO',
    controllerCount: normalizeControllerCount(line.controllerCount),
    color: typeof line.color === 'string' ? line.color : '#56b4ff',
    constructionCost: Number.isFinite(line.constructionCost) ? Math.max(0, line.constructionCost) : 0,
    estimatedConstructionCost: Number.isFinite(line.estimatedConstructionCost)
      ? Math.max(0, line.estimatedConstructionCost)
      : Math.max(0, line.constructionCost ?? 0),
    constructionDaysRemaining: status === 'CONSTRUCTION' && Number.isFinite(line.constructionDaysRemaining)
      ? Math.max(1, Math.floor(line.constructionDaysRemaining))
      : 0,
    stations,
    branches,
  }
}

function normalizeDepot(raw: GameDepot): GameDepot | null {
  if (!raw || !isGameTransportMode(raw.mode)) return null
  const longitude = Number(raw.longitude)
  const latitude = Number(raw.latitude)
  if (!Number.isFinite(longitude) || !Number.isFinite(latitude)) return null
  const now = new Date().toISOString()
  return {
    id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim().slice(0, 180) : `depot-${Math.random().toString(36).slice(2)}`,
    name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim().slice(0, 60) : `Dépôt ${raw.mode}`,
    mode: raw.mode,
    longitude,
    latitude,
    capacity: Math.min(500, Math.max(1, Math.floor(Number(raw.capacity) || 20))),
    createdAt: typeof raw.createdAt === 'string' && !Number.isNaN(new Date(raw.createdAt).getTime()) ? raw.createdAt : now,
    updatedAt: typeof raw.updatedAt === 'string' && !Number.isNaN(new Date(raw.updatedAt).getTime()) ? raw.updatedAt : now,
  }
}

const LEGACY_AUTO_WALKING_TRANSFER_MAX_METERS = 300

function createMigratedAutoWalkingTransferId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  return `walk-auto-migration-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
}

function walkingTransferPairKey(item: Pick<GameWalkingTransfer, 'fromLineId' | 'fromStationId' | 'toLineId' | 'toStationId'>) {
  const a = `${item.fromLineId}:${item.fromStationId}`
  const b = `${item.toLineId}:${item.toStationId}`
  return a < b ? `${a}|${b}` : `${b}|${a}`
}

function migratedAutoWalkingMinutes(distanceMeters: number) {
  return Math.max(1, Math.min(4, Math.ceil(distanceMeters / 75)))
}

/**
 * V53 : les premières versions des correspondances de proximité ne persistaient
 * pas encore les liaisons automatiques dans toutes les anciennes parties. Une
 * sauvegarde peut donc contenir deux gares très proches (ex. Juvisy RER C / D)
 * sans aucune arête dans le graphe voyageurs.
 *
 * Cette migration ne s'exécute qu'une seule fois sur les sauvegardes < V53.
 * Elle reproduit la règle actuelle de création de ligne : pour chaque arrêt,
 * on relie la gare externe la plus proche à 300 m maximum. Les liaisons
 * manuelles existantes et les stations physiques partagées sont préservées.
 */
function backfillLegacyNearbyWalkingTransfers(
  lines: GameLine[],
  walkingTransfers: GameWalkingTransfer[],
) {
  if (walkingTransfers.length >= 400) return

  const eligibleLines = lines.filter(line => line.status === 'OPERATIONAL' || line.status === 'CONSTRUCTION')
  const platforms = eligibleLines.flatMap(line =>
    getLineAllStations(line).map(station => ({ line, station })),
  )
  const keys = new Set(walkingTransfers.map(walkingTransferPairKey))
  const now = new Date().toISOString()

  for (const { line, station } of platforms) {
    let nearest: { line: GameLine; station: GameStation; distance: number } | null = null

    for (const candidate of platforms) {
      if (candidate.line.id === line.id) continue
      if (station.sharedStationId && candidate.station.sharedStationId
        && station.sharedStationId === candidate.station.sharedStationId) continue

      const distance = stationDistanceMeters(station, candidate.station)
      if (distance <= 1 || distance > LEGACY_AUTO_WALKING_TRANSFER_MAX_METERS) continue
      if (!nearest || distance < nearest.distance) nearest = { ...candidate, distance }
    }

    if (!nearest || walkingTransfers.length >= 400) continue
    const pair = {
      fromLineId: line.id,
      fromStationId: station.id,
      toLineId: nearest.line.id,
      toStationId: nearest.station.id,
    }
    const key = walkingTransferPairKey(pair)
    if (keys.has(key)) continue

    walkingTransfers.push({
      id: createMigratedAutoWalkingTransferId(),
      autoGenerated: true,
      ...pair,
      walkingMinutes: migratedAutoWalkingMinutes(nearest.distance),
      distanceMeters: Math.round(nearest.distance),
      createdAt: now,
      updatedAt: now,
    })
    keys.add(key)
  }
}

function normalizeNetwork(network: GameNetworkState | undefined, backfillNearbyTransfers = false): GameNetworkState {
  if (!network || !Array.isArray(network.lines)) return createEmptyNetwork()
  const depots: GameDepot[] = []
  const depotIds = new Set<string>()
  for (const raw of Array.isArray(network.depots) ? network.depots : []) {
    const depot = normalizeDepot(raw)
    if (!depot || depotIds.has(depot.id)) continue
    depotIds.add(depot.id)
    depots.push(depot)
    if (depots.length >= 120) break
  }

  const lines = network.lines.map((line, index) => normalizeLine(line, index))
  const depotById = new Map(depots.map(depot => [depot.id, depot] as const))
  for (const line of lines) {
    const depot = line.depotId ? depotById.get(line.depotId) : null
    if (!depot || depot.mode !== line.mode) line.depotId = undefined
    line.rollingStockModelId = getRollingStockModel(line.rollingStockModelId, line.mode).id
  }
  const lineById = new Map(lines.map(line => [line.id, line] as const))
  const seen = new Set<string>()
  const walkingTransfers: GameWalkingTransfer[] = []

  for (const raw of Array.isArray(network.walkingTransfers) ? network.walkingTransfers : []) {
    if (!raw || typeof raw.fromLineId !== 'string' || typeof raw.fromStationId !== 'string'
      || typeof raw.toLineId !== 'string' || typeof raw.toStationId !== 'string') continue
    if (raw.fromLineId === raw.toLineId && raw.fromStationId === raw.toStationId) continue
    const fromLine = lineById.get(raw.fromLineId)
    const toLine = lineById.get(raw.toLineId)
    const from = fromLine ? findLineStation(fromLine, raw.fromStationId) : null
    const to = toLine ? findLineStation(toLine, raw.toStationId) : null
    if (!fromLine || !toLine || !from || !to) continue
    if (fromLine.id !== toLine.id && from.sharedStationId && from.sharedStationId === to.sharedStationId) continue
    const a = `${fromLine.id}:${from.id}`
    const b = `${toLine.id}:${to.id}`
    const key = a < b ? `${a}|${b}` : `${b}|${a}`
    if (seen.has(key)) continue
    seen.add(key)
    const now = new Date().toISOString()
    walkingTransfers.push({
      id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim().slice(0, 180) : `walk-${Math.random().toString(36).slice(2)}`,
      autoGenerated: raw.autoGenerated === true ? true : undefined,
      fromLineId: fromLine.id,
      fromStationId: from.id,
      toLineId: toLine.id,
      toStationId: to.id,
      walkingMinutes: Math.min(60, Math.max(1, Number(raw.walkingMinutes) || 5)),
      distanceMeters: Math.round(stationDistanceMeters(from, to)),
      createdAt: typeof raw.createdAt === 'string' && !Number.isNaN(new Date(raw.createdAt).getTime()) ? raw.createdAt : now,
      updatedAt: typeof raw.updatedAt === 'string' && !Number.isNaN(new Date(raw.updatedAt).getTime()) ? raw.updatedAt : now,
    })
    if (walkingTransfers.length >= 400) break
  }

  if (backfillNearbyTransfers) backfillLegacyNearbyWalkingTransfers(lines, walkingTransfers)

  return { lines, walkingTransfers, depots }
}

function normalizeEconomy(economy: GameEconomyState | undefined): GameEconomyState {
  if (!economy) return createEmptyEconomy()
  const fallback = createEmptyEconomy()
  const rawMode = isGameFareManagementMode(economy.fareManagementMode)
    ? economy.fareManagementMode
    : 'GUIDED'
  const fareManagementMode = rawMode === 'CUSTOM' ? 'BY_MODE' : rawMode
  const totalSpent = Number.isFinite(economy.totalSpent) ? Math.max(0, economy.totalSpent) : 0
  const totalRevenue = Number.isFinite(economy.totalRevenue) ? Math.max(0, economy.totalRevenue) : 0
  const totalFineRevenue = Number.isFinite(economy.totalFineRevenue) ? Math.max(0, economy.totalFineRevenue) : 0

  return {
    unlimitedMoney: economy.unlimitedMoney === true,
    fareLevel: isGameFareLevel(economy.fareLevel) ? economy.fareLevel : 'STANDARD',
    fareManagementMode,
    customFarePolicy: normalizeCustomFarePolicy(economy.customFarePolicy),
    initialBudget: Number.isFinite(economy.initialBudget) ? economy.initialBudget : fallback.initialBudget,
    balance: Number.isFinite(economy.balance) ? economy.balance : fallback.balance,
    totalSpent,
    totalInvestment: Number.isFinite(economy.totalInvestment) ? Math.max(0, economy.totalInvestment) : totalSpent,
    totalRevenue,
    totalPassengerRevenue: Number.isFinite(economy.totalPassengerRevenue)
      ? Math.max(0, economy.totalPassengerRevenue)
      : Math.max(0, totalRevenue - totalFineRevenue),
    totalFineRevenue,
    totalOperatingCosts: Number.isFinite(economy.totalOperatingCosts) ? Math.max(0, economy.totalOperatingCosts) : 0,
    totalSubsidies: Number.isFinite(economy.totalSubsidies) ? Math.max(0, economy.totalSubsidies) : 0,
    totalPublicDevelopmentFunding: Number.isFinite(economy.totalPublicDevelopmentFunding) ? Math.max(0, economy.totalPublicDevelopmentFunding) : 0,
    totalObjectiveRewards: Number.isFinite(economy.totalObjectiveRewards) ? Math.max(0, economy.totalObjectiveRewards) : 0,
    publicFundingNextDay: Number.isFinite(economy.publicFundingNextDay) ? Math.max(7, Math.floor(economy.publicFundingNextDay)) : 7,
    lastPublicFundingDay: Number.isFinite(economy.lastPublicFundingDay) ? Math.max(0, Math.floor(economy.lastPublicFundingDay)) : 0,
    lastPublicFundingAmount: Number.isFinite(economy.lastPublicFundingAmount) ? Math.max(0, economy.lastPublicFundingAmount) : 0,
    lastPublicFundingBreakdown: economy.lastPublicFundingBreakdown && typeof economy.lastPublicFundingBreakdown === 'object'
      ? economy.lastPublicFundingBreakdown
      : null,
    totalCompensationPaid: Number.isFinite(economy.totalCompensationPaid) ? Math.max(0, economy.totalCompensationPaid) : 0,
    debtPrincipal: Number.isFinite(economy.debtPrincipal) ? Math.max(0, economy.debtPrincipal) : 0,
    lastBorrowDay: Number.isFinite(economy.lastBorrowDay) ? Math.max(0, Math.floor(economy.lastBorrowDay)) : 0,
    borrowCountOnLastDay: Number.isFinite(economy.borrowCountOnLastDay) ? Math.max(0, Math.min(3, Math.floor(economy.borrowCountOnLastDay))) : 0,
    totalInterestPaid: Number.isFinite(economy.totalInterestPaid) ? Math.max(0, economy.totalInterestPaid) : 0,
    debtNextPaymentDay: Number.isFinite(economy.debtNextPaymentDay) ? Math.max(0, Math.floor(economy.debtNextPaymentDay)) : 0,
    debtMinimumPayment: Number.isFinite(economy.debtMinimumPayment) ? Math.max(0, economy.debtMinimumPayment) : 0,
    debtPaidThisPeriod: Number.isFinite(economy.debtPaidThisPeriod) ? Math.max(0, economy.debtPaidThisPeriod) : 0,
    debtMissedPayments: Number.isFinite(economy.debtMissedPayments) ? Math.max(0, Math.floor(economy.debtMissedPayments)) : 0,
    totalDebtPenalties: Number.isFinite(economy.totalDebtPenalties) ? Math.max(0, economy.totalDebtPenalties) : 0,
    creditScore: Number.isFinite(economy.creditScore) ? Math.min(100, Math.max(0, economy.creditScore)) : 100,
    insolvencyStatus: ['OK','WARNING','BANKRUPT'].includes(String(economy.insolvencyStatus)) ? economy.insolvencyStatus : 'OK',
    negativeBalanceDays: Number.isFinite(economy.negativeBalanceDays) ? Math.max(0, Math.floor(Number(economy.negativeBalanceDays))) : 0,
    creditCap: Number.isFinite(economy.creditCap) && Number(economy.creditCap) >= 0 ? Math.round(Number(economy.creditCap)) : null,
    transactions: Array.isArray(economy.transactions) ? economy.transactions.slice(-GAME_ECONOMY_TRANSACTION_HISTORY_LIMIT) : [],
  }
}

function normalizeLineReport(line: GameLineDailySimulation): GameLineDailySimulation {
  const demand = Math.max(0, Number(line.demandPassengers ?? line.passengers ?? 0))
  const passengers = Math.max(0, Number(line.passengers ?? 0))
  return {
    ...line,
    newDemandPassengers: Number.isFinite(line.newDemandPassengers) ? Math.max(0, line.newDemandPassengers) : demand,
    waitingPassengersBefore: Number.isFinite(line.waitingPassengersBefore) ? Math.max(0, line.waitingPassengersBefore) : 0,
    boardingDemandPassengers: Number.isFinite(line.boardingDemandPassengers) ? Math.max(0, line.boardingDemandPassengers) : demand,
    waitingPassengersAfter: Number.isFinite(line.waitingPassengersAfter) ? Math.max(0, line.waitingPassengersAfter) : 0,
    lostPassengers: Number.isFinite(line.lostPassengers) ? Math.max(0, line.lostPassengers) : Math.max(0, demand - passengers),
    retainedWaitingPassengers: Number.isFinite(line.retainedWaitingPassengers) ? Math.max(0, line.retainedWaitingPassengers ?? 0) : 0,
    abandonedWaitingPassengers: Number.isFinite(line.abandonedWaitingPassengers) ? Math.max(0, line.abandonedWaitingPassengers ?? 0) : 0,
    unmetDemandPassengers: Number.isFinite(line.unmetDemandPassengers)
      ? Math.max(0, line.unmetDemandPassengers ?? 0)
      : Math.max(0, (line.waitingPassengersAfter ?? 0) + (line.lostPassengers ?? 0)),
    passengerPressureScore: Number.isFinite(line.passengerPressureScore)
      ? Math.min(100, Math.max(0, line.passengerPressureScore ?? 0))
      : 0,
    diagnostics: Array.isArray(line.diagnostics) ? line.diagnostics : [],
    moraleScoreBefore: Number.isFinite(line.moraleScoreBefore) ? line.moraleScoreBefore : 76,
    moraleScoreAfter: Number.isFinite(line.moraleScoreAfter) ? line.moraleScoreAfter : line.serviceQualityScore ?? 76,
    demandSatisfactionRate: Number.isFinite(line.demandSatisfactionRate)
      ? Math.min(1, Math.max(0, line.demandSatisfactionRate))
      : (line.boardingDemandPassengers ?? demand) > 0
        ? Math.min(1, passengers / Math.max(1, line.boardingDemandPassengers ?? demand))
        : 1,
    averageWaitMinutes: Number.isFinite(line.averageWaitMinutes) ? Math.max(0, line.averageWaitMinutes) : 0,
    queuePressureRate: Number.isFinite(line.queuePressureRate) ? Math.max(0, line.queuePressureRate) : 0,
    moraleDemandMultiplier: Number.isFinite(line.moraleDemandMultiplier) ? Math.max(0, line.moraleDemandMultiplier) : 1,
    estimatedDelayMinutes: Number.isFinite(line.estimatedDelayMinutes) ? Math.max(0, line.estimatedDelayMinutes) : 0,
    effectiveTravelTimeMinutes: Number.isFinite(line.effectiveTravelTimeMinutes)
      ? Math.max(0, line.effectiveTravelTimeMinutes)
      : Math.max(0, line.estimatedTravelTimeMinutes ?? 0),
    moraleDelta: Number.isFinite(line.moraleDelta) ? line.moraleDelta : 0,
    topDemandConstraints: Array.isArray(line.topDemandConstraints) ? line.topDemandConstraints : [],
  }
}

function normalizeDayReport(
  report: GameSimulationDayReport,
  startDate: string,
): GameSimulationDayReport {
  const lines = Array.isArray(report.lines) ? report.lines.map(normalizeLineReport) : []
  return {
    ...report,
    date: typeof report.date === 'string' && report.date
      ? report.date
      : isoDateForGameDay(Math.max(1, report.day ?? 1), startDate),
    waitingPassengers: Number.isFinite(report.waitingPassengers)
      ? Math.max(0, report.waitingPassengers)
      : lines.reduce((total, line) => total + line.waitingPassengersAfter, 0),
    lostPassengers: Number.isFinite(report.lostPassengers)
      ? Math.max(0, report.lostPassengers)
      : lines.reduce((total, line) => total + line.lostPassengers, 0),
    demandSatisfactionRate: Number.isFinite(report.demandSatisfactionRate)
      ? Math.min(1, Math.max(0, report.demandSatisfactionRate))
      : 1,
    averageWaitMinutes: Number.isFinite(report.averageWaitMinutes)
      ? Math.max(0, report.averageWaitMinutes)
      : 0,
    criticalLineCount: Number.isFinite(report.criticalLineCount)
      ? Math.max(0, Math.floor(report.criticalLineCount))
      : 0,
    boardingDemandPassengers: Number.isFinite(report.boardingDemandPassengers)
      ? Math.max(0, report.boardingDemandPassengers ?? 0)
      : lines.reduce((total, line) => total + line.boardingDemandPassengers, 0),
    averageOccupancyRate: Number.isFinite(report.averageOccupancyRate)
      ? Math.max(0, report.averageOccupancyRate ?? 0)
      : 0,
    networkPressureScore: Number.isFinite(report.networkPressureScore)
      ? Math.min(100, Math.max(0, report.networkPressureScore ?? 0))
      : 0,
    lines,
  }
}

function normalizeSimulation(
  simulation: GameSimulationState | undefined,
  startDate: string,
): GameSimulationState {
  if (!simulation) return createEmptySimulation()
  return {
    totalPassengers: Number.isFinite(simulation.totalPassengers) ? Math.max(0, simulation.totalPassengers) : 0,
    totalLostPassengers: Number.isFinite(simulation.totalLostPassengers) ? Math.max(0, simulation.totalLostPassengers) : 0,
    totalRevenue: Number.isFinite(simulation.totalRevenue) ? Math.max(0, simulation.totalRevenue) : 0,
    totalOperatingCost: Number.isFinite(simulation.totalOperatingCost) ? Math.max(0, simulation.totalOperatingCost) : 0,
    totalFraudRevenueLoss: Number.isFinite(simulation.totalFraudRevenueLoss) ? Math.max(0, simulation.totalFraudRevenueLoss) : 0,
    totalFineRevenue: Number.isFinite(simulation.totalFineRevenue) ? Math.max(0, simulation.totalFineRevenue) : 0,
    totalControlCost: Number.isFinite(simulation.totalControlCost) ? Math.max(0, simulation.totalControlCost) : 0,
    lineStates: Array.isArray(simulation.lineStates) ? simulation.lineStates : [],
    history: Array.isArray(simulation.history)
      ? simulation.history.slice(-GAME_SIMULATION_HISTORY_LIMIT).map(report => normalizeDayReport(report, startDate))
      : [],
  }
}

function normalizeMunicipalities(municipalities: GameMunicipalitiesState | undefined): GameMunicipalitiesState {
  if (!municipalities) return createEmptyMunicipalitiesState()
  const normalized: GameMunicipalitiesState = {
    relations: Array.isArray(municipalities.relations) ? municipalities.relations.map(relation => ({
      ...relation,
      completedRequests: Number.isFinite(relation.completedRequests) ? Math.max(0, Math.floor(relation.completedRequests)) : 0,
      acceptedRequests: Number.isFinite(relation.acceptedRequests) ? Math.max(0, Math.floor(relation.acceptedRequests)) : 0,
      negotiatedRequests: Number.isFinite(relation.negotiatedRequests) ? Math.max(0, Math.floor(relation.negotiatedRequests)) : 0,
      refusedRequests: Number.isFinite(relation.refusedRequests) ? Math.max(0, Math.floor(relation.refusedRequests)) : 0,
      failedRequests: Number.isFinite(relation.failedRequests) ? Math.max(0, Math.floor(relation.failedRequests)) : 0,
      totalFundingGranted: Number.isFinite(relation.totalFundingGranted) ? Math.max(0, relation.totalFundingGranted) : 0,
    })) : [],
    requests: Array.isArray(municipalities.requests) ? municipalities.requests.map(request => ({
      ...request,
      originalSubsidyAmount: Number.isFinite(request.originalSubsidyAmount) ? request.originalSubsidyAmount : request.subsidyAmount,
      referenceMode: isGameTransportMode(request.referenceMode) ? request.referenceMode : 'TRAM',
      negotiatedFundingMultiplier: Number.isFinite(request.negotiatedFundingMultiplier) ? Math.min(1.5, Math.max(0.6, request.negotiatedFundingMultiplier)) : 1,
      initialLineIds: Array.isArray(request.initialLineIds) ? request.initialLineIds.filter(id => typeof id === 'string') : [],
      initialLineStationCounts: request.initialLineStationCounts && typeof request.initialLineStationCounts === 'object' ? request.initialLineStationCounts : {},
      initialLineConstructionCosts: request.initialLineConstructionCosts && typeof request.initialLineConstructionCosts === 'object' ? request.initialLineConstructionCosts : {},
      targetLineId: typeof request.targetLineId === 'string' ? request.targetLineId : undefined,
      targetLineName: typeof request.targetLineName === 'string' ? request.targetLineName : undefined,
      initialServiceLevel: isGameServiceLevel(request.initialServiceLevel) ? request.initialServiceLevel : undefined,
      targetServiceLevel: isGameServiceLevel(request.targetServiceLevel) ? request.targetServiceLevel : undefined,
      initialVehicleCount: Number.isFinite(request.initialVehicleCount) ? Math.max(0, Math.floor(Number(request.initialVehicleCount))) : undefined,
      fulfilledMode: isGameTransportMode(request.fulfilledMode) ? request.fulfilledMode : undefined,
      eligibleProjectCost: Number.isFinite(request.eligibleProjectCost) ? Math.max(0, Number(request.eligibleProjectCost)) : undefined,
      negotiationCount: Number.isFinite(request.negotiationCount) ? Math.max(0, Math.floor(request.negotiationCount)) : 0,
      negotiationStatus: ['NONE','ACCEPTED','COUNTERED','WITHDRAWN'].includes(String(request.negotiationStatus)) ? request.negotiationStatus : 'NONE',
    })) : [],
    totalSubsidiesReceived: Number.isFinite(municipalities.totalSubsidiesReceived)
      ? Math.max(0, municipalities.totalSubsidiesReceived)
      : 0,
    development: Array.isArray(municipalities.development) ? municipalities.development
      .filter(item => item && typeof item.code === 'string')
      .map(item => ({
        code: item.code,
        basePopulation: Number.isFinite(item.basePopulation) ? Math.max(0, Math.round(item.basePopulation)) : 0,
        population: Number.isFinite(item.population) ? Math.max(0, Math.round(item.population)) : Math.max(0, Math.round(item.basePopulation || 0)),
        accessibility: Number.isFinite(item.accessibility) ? Math.min(100, Math.max(0, Math.round(item.accessibility))) : 0,
        lastPopulationDelta: Number.isFinite(item.lastPopulationDelta) ? Math.round(item.lastPopulationDelta) : 0,
        lastMilestoneDay: Number.isFinite(item.lastMilestoneDay) ? Math.max(1, Math.floor(Number(item.lastMilestoneDay))) : null,
        milestoneLevel: Number.isFinite(item.milestoneLevel) ? Math.max(0, Math.floor(item.milestoneLevel)) : 0,
        lastUpdatedDay: Number.isFinite(item.lastUpdatedDay) ? Math.max(0, Math.floor(item.lastUpdatedDay)) : 0,
      })) : [],
    urbanProjects: Array.isArray(municipalities.urbanProjects) ? municipalities.urbanProjects
      .filter(item => item && typeof item.id === 'string' && typeof item.municipalityCode === 'string')
      .slice(-28)
      .map(item => ({
        id: item.id.slice(0, 180),
        municipalityCode: item.municipalityCode.slice(0, 120),
        municipalityName: typeof item.municipalityName === 'string' ? item.municipalityName.slice(0, 180) : item.municipalityCode.slice(0, 180),
        kind: ['RESIDENTIAL_DISTRICT','BUSINESS_DISTRICT','CAMPUS','LEISURE_HUB'].includes(String(item.kind)) ? item.kind : 'RESIDENTIAL_DISTRICT',
        title: typeof item.title === 'string' ? item.title.slice(0, 220) : 'Projet urbain',
        createdDay: Number.isFinite(item.createdDay) ? Math.max(1, Math.floor(Number(item.createdDay))) : 1,
        openingDay: Number.isFinite(item.openingDay) ? Math.max(1, Math.floor(Number(item.openingDay))) : 1,
        constructionStartDay: Number.isFinite(item.constructionStartDay)
          ? Math.max(1, Math.floor(Number(item.constructionStartDay)))
          : Math.max(1, Math.floor(Number(item.createdDay ?? 1) + Math.max(4, (Number(item.openingDay ?? 1) - Number(item.createdDay ?? 1)) * 0.42))),
        maturityDay: Number.isFinite(item.maturityDay)
          ? Math.max(1, Math.floor(Number(item.maturityDay)))
          : Math.max(1, Math.floor(Number(item.openingDay ?? 1) + 28)),
        status: ['PLANNED','CONSTRUCTION','OPENED','MATURE'].includes(String(item.status)) ? item.status : 'PLANNED',
        populationGain: Number.isFinite(item.populationGain) ? Math.max(0, Math.round(Number(item.populationGain))) : 0,
        mobilityDemandBonus: Number.isFinite(item.mobilityDemandBonus) ? Math.min(0.8, Math.max(0, Number(item.mobilityDemandBonus))) : 0,
        openedDay: Number.isFinite(item.openedDay) ? Math.max(1, Math.floor(Number(item.openedDay))) : null,
        maturedDay: Number.isFinite(item.maturedDay) ? Math.max(1, Math.floor(Number(item.maturedDay))) : null,
      })) : [],
    localEvents: Array.isArray(municipalities.localEvents) ? municipalities.localEvents
      .filter(item => item && typeof item.id === 'string' && typeof item.municipalityCode === 'string')
      .slice(-36)
      .map(item => ({
        id: item.id.slice(0, 180),
        municipalityCode: item.municipalityCode.slice(0, 120),
        municipalityName: typeof item.municipalityName === 'string' ? item.municipalityName.slice(0, 180) : item.municipalityCode.slice(0, 180),
        kind: ['CONCERT','FOOTBALL','FESTIVAL','EXHIBITION'].includes(String(item.kind)) ? item.kind : 'CONCERT',
        title: typeof item.title === 'string' ? item.title.slice(0, 220) : 'Événement local',
        createdDay: Number.isFinite(item.createdDay) ? Math.max(1, Math.floor(Number(item.createdDay))) : 1,
        startsDay: Number.isFinite(item.startsDay) ? Math.max(1, Math.floor(Number(item.startsDay))) : 1,
        endsDay: Number.isFinite(item.endsDay) ? Math.max(1, Math.floor(Number(item.endsDay))) : 1,
        expectedVisitors: Number.isFinite(item.expectedVisitors) ? Math.max(0, Math.round(Number(item.expectedVisitors))) : 0,
        scale: ['LOCAL','MAJOR','MEGA'].includes(String(item.scale)) ? item.scale : Number(item.expectedVisitors ?? 0) >= 70_000 ? 'MEGA' : Number(item.expectedVisitors ?? 0) >= 20_000 ? 'MAJOR' : 'LOCAL',
        demandMultiplier: Number.isFinite(item.demandMultiplier) ? Math.min(2, Math.max(1, Number(item.demandMultiplier))) : 1,
        status: ['ANNOUNCED','ACTIVE','FINISHED'].includes(String(item.status)) ? item.status : 'ANNOUNCED',
        preparedLineId: typeof item.preparedLineId === 'string' && item.preparedLineId ? item.preparedLineId : undefined,
        preparationLevel: ['LIGHT','STRONG'].includes(String(item.preparationLevel)) ? item.preparationLevel : undefined,
        serviceKind: ['REINFORCEMENT','EVENT_SHUTTLE','LATE_SERVICE'].includes(String(item.serviceKind)) ? item.serviceKind : undefined,
        serviceCost: Number.isFinite(item.serviceCost) ? Math.max(0, Math.round(Number(item.serviceCost))) : 0,
        preparedAtDay: Number.isFinite(item.preparedAtDay) ? Math.max(1, Math.floor(Number(item.preparedAtDay))) : undefined,
        outcome: item.outcome && typeof item.outcome === 'object' ? {
          resolvedDay: Number.isFinite(item.outcome.resolvedDay) ? Math.max(1, Math.floor(Number(item.outcome.resolvedDay))) : 1,
          transportedVisitors: Number.isFinite(item.outcome.transportedVisitors) ? Math.max(0, Math.round(Number(item.outcome.transportedVisitors))) : 0,
          leftBehindVisitors: Number.isFinite(item.outcome.leftBehindVisitors) ? Math.max(0, Math.round(Number(item.outcome.leftBehindVisitors))) : 0,
          serviceScore: Number.isFinite(item.outcome.serviceScore) ? Math.min(100, Math.max(0, Math.round(Number(item.outcome.serviceScore)))) : 0,
          extraRevenue: Number.isFinite(item.outcome.extraRevenue) ? Math.max(0, Math.round(Number(item.outcome.extraRevenue))) : 0,
          serviceCost: Number.isFinite(item.outcome.serviceCost) ? Math.max(0, Math.round(Number(item.outcome.serviceCost))) : 0,
          netImpact: Number.isFinite(item.outcome.netImpact) ? Math.round(Number(item.outcome.netImpact)) : Math.round(Number(item.outcome.extraRevenue ?? 0) - Number(item.serviceCost ?? 0)),
          tone: ['SUCCESS','BALANCED','OVERLOADED'].includes(String(item.outcome.tone)) ? item.outcome.tone : 'BALANCED',
        } : undefined,
      })) : [],
    nextUrbanProjectDay: Number.isFinite(municipalities.nextUrbanProjectDay) ? Math.max(1, Math.floor(Number(municipalities.nextUrbanProjectDay))) : 9,
    nextLocalEventDay: Number.isFinite(municipalities.nextLocalEventDay) ? Math.max(1, Math.floor(Number(municipalities.nextLocalEventDay))) : 14,
  }
  trimMunicipalityRequestHistory(normalized)
  return normalized
}

function normalizeEvents(events: GameEventsState | undefined): GameEventsState {
  if (!events) return createEmptyEventsState()
  return {
    active: events.active ?? null,
    history: Array.isArray(events.history) ? events.history.slice(-GAME_EVENT_HISTORY_LIMIT) : [],
    modifiers: Array.isArray(events.modifiers) ? events.modifiers : [],
    nextEligibleDay: Number.isFinite(events.nextEligibleDay) ? Math.max(2, Math.floor(events.nextEligibleDay)) : 2,
    totalResolved: Number.isFinite(events.totalResolved) ? Math.max(0, Math.floor(events.totalResolved)) : 0,
    totalBalanceImpact: Number.isFinite(events.totalBalanceImpact) ? events.totalBalanceImpact : 0,
  }
}

function normalizeObjectives(objectives: GameObjectivesState | undefined): GameObjectivesState {
  if (!objectives) return createEmptyObjectivesState()
  const fallback = createEmptyObjectivesState()
  const legacyIds = Array.isArray(objectives.completedObjectiveIds)
    ? objectives.completedObjectiveIds.filter(id => typeof id === 'string')
    : []
  const rawCompleted = Array.isArray(objectives.completed)
    ? objectives.completed.filter(item => item && typeof item.id === 'string').map(item => ({
      id: item.id.slice(0, 160),
      title: typeof item.title === 'string' ? item.title.slice(0, 180) : item.id.slice(0, 180),
      completedDay: Number.isFinite(Number(item.completedDay)) ? Math.max(0, Math.floor(Number(item.completedDay))) : 0,
      reward: Number.isFinite(Number(item.reward)) ? Math.max(0, Number(item.reward)) : 0,
    }))
    : legacyIds.map(id => ({ id, title: id, completedDay: 0, reward: 0 }))
  const totalCompleted = Number.isFinite(Number(objectives.totalCompleted))
    ? Math.max(rawCompleted.length, Math.floor(Number(objectives.totalCompleted)))
    : Math.max(rawCompleted.length, legacyIds.length)
  return {
    scenarioId: typeof objectives.scenarioId === 'string' && objectives.scenarioId.length > 0
      ? objectives.scenarioId
      : fallback.scenarioId,
    completedObjectiveIds: legacyIds.slice(-GAME_OBJECTIVE_HISTORY_LIMIT),
    completedDay: null,
    active: Array.isArray(objectives.active) ? objectives.active : [],
    completed: rawCompleted.slice(-GAME_OBJECTIVE_HISTORY_LIMIT),
    totalCompleted,
    totalRewards: Number.isFinite(objectives.totalRewards) ? Math.max(0, objectives.totalRewards) : 0,
    nextObjectiveSerial: Number.isFinite(objectives.nextObjectiveSerial)
      ? Math.max(1, Math.floor(objectives.nextObjectiveSerial))
      : 1,
  }
}

export type GameSaveCompatibility = 'CURRENT' | 'OLDER' | 'FUTURE' | 'INVALID'

export function getGameSaveCompatibility(save: Pick<GameSave, 'version'> | null | undefined): GameSaveCompatibility {
  const version = Number(save?.version)
  if (!Number.isFinite(version) || version < 1) return 'INVALID'
  if (version > GAME_SAVE_VERSION) return 'FUTURE'
  if (version < GAME_SAVE_VERSION) return 'OLDER'
  return 'CURRENT'
}

function cloneSave(save: GameSave): GameSave {
  return JSON.parse(JSON.stringify(save)) as GameSave
}

function safeFilePart(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'partie'
}

function normalizeSave(save: GameSave): GameSave {
  const territory: GameTerritory = isGameTerritory(save.territory) ? save.territory : 'ILE_DE_FRANCE'
  if (!isGameTerritoryAvailable(territory)) {
    throw new Error(`La carte « ${getGameTerritoryCatalogEntry(territory).label} » n'est pas encore installée dans cette version de CLU Métropole.`)
  }
  const generatedTerritory = territory === 'GENERATED'
    ? normalizeGeneratedTerritorySettings(save.data?.generatedTerritory)
    : null
  if (territory === 'GENERATED' && !generatedTerritory) {
    throw new Error('Cette sauvegarde de carte fictive ne contient pas de seed exploitable.')
  }
  const worldTerritory = territory === 'WORLD'
    ? normalizeWorldTerritorySettings(save.data?.worldTerritory)
    : null
  if (territory === 'WORLD' && !worldTerritory) {
    throw new Error('Cette sauvegarde mondiale ne contient pas de ville et de périmètre exploitables.')
  }

  const simulationDay = Number.isFinite(save.data?.simulationDay)
    ? Math.max(1, Math.floor(save.data.simulationDay))
    : 1
  const calendarStartDate = typeof save.data?.calendarStartDate === 'string'
    && /^\d{4}-\d{2}-\d{2}$/.test(save.data.calendarStartDate)
    ? save.data.calendarStartDate
    : GAME_DEFAULT_START_DATE
  const freePlaySettings = normalizeFreePlaySettings(save.data?.freePlaySettings)
  const economy = normalizeEconomy(save.data?.economy)
  economy.unlimitedMoney = freePlaySettings.cheatUnlimitedMoney
  // Une ancienne sauvegarde peut arriver en V24 avec le jour initial `7` alors
  // qu'elle est déjà bien plus avancée. On programme alors la prochaine vraie
  // échéance à un cycle complet après le jour courant au lieu d'afficher un jour passé.
  if (economy.publicFundingNextDay <= simulationDay) {
    economy.publicFundingNextDay = simulationDay + GAME_PUBLIC_DEVELOPMENT_PERIOD_DAYS
  }

  const normalizedNetwork = normalizeNetwork(save.data?.network, Number(save.version) < 53)
  const legacyPersonalityState = (save.data as unknown as Record<string, unknown>)[['ro', 'ast'].join('')]
  const normalizedData: GameSaveData = {
    simulationDay,
    freePlaySettings,
    calendarStartDate,
    network: normalizedNetwork,
    economy,
    simulation: normalizeSimulation(save.data?.simulation, calendarStartDate),
    operations: createEmptyOperationsState(),
    passengers: normalizePassengersState(save.data?.passengers, normalizedNetwork),
    municipalities: normalizeMunicipalities(save.data?.municipalities),
    events: normalizeEvents(save.data?.events),
    objectives: normalizeObjectives(save.data?.objectives),
    assistant: normalizeAssistantState(save.data?.assistant, legacyPersonalityState),
    // Initialisé juste après : le moteur statistique a besoin du reste des données normalisées.
    statistics: undefined as never,
    generatedTerritory,
    worldTerritory,
    career: normalizeCareerRuntime(save.data?.career),
    uiState: {
      panelOpen: save.data?.uiState?.panelOpen === true,
      selectedPanel: ['NETWORK', 'FLEET', 'PASSENGERS', 'OPERATIONS', 'MUNICIPALITIES', 'FINANCES', 'EVENTS', 'OBJECTIVES'].includes(String(save.data?.uiState?.selectedPanel))
        ? save.data.uiState.selectedPanel
        : 'NETWORK',
    },
  }
  // Carrière : la ville ne garantit qu'une part du budget en emprunts. Hors
  // contrat (partie libre ou suite libre d'un contrat), pas de plafond imposé.
  const careerRuntime = normalizedData.career
  if (careerRuntime && !careerRuntime.freePlay) {
    if (normalizedData.economy.creditCap === null || normalizedData.economy.creditCap === undefined) normalizedData.economy.creditCap = careerCreditCap(careerRuntime.contract)
  }
  else normalizedData.economy.creditCap = null
  // V41 : nettoie les références orphelines laissées par d'anciennes suppressions de lignes.
  const validLineIds = new Set(normalizedData.network.lines.map(line => line.id))
  normalizedData.operations = normalizeOperationsState(save.data?.operations, validLineIds)

  // Phase 15.1 : migration défensive. Une ancienne Phase 15 pouvait avoir
  // préparé par erreur un service temporaire sur RER / Train / Métro / Tramway.
  // On retire uniquement les préparations encore actives/annoncées et leurs
  // circulations événementielles ; l'historique des événements terminés reste intact.
  const lineModeById = new Map(normalizedData.network.lines.map(line => [line.id, line.mode] as const))
  for (const event of normalizedData.municipalities.localEvents ?? []) {
    if (event.status === 'FINISHED' || !event.preparedLineId || lineModeById.get(event.preparedLineId) === 'BUS') continue
    const eventPrefix = `event:${event.id}:`
    normalizedData.operations.extraTrips = normalizedData.operations.extraTrips.filter(trip => !trip.id.startsWith(eventPrefix))
    event.preparedLineId = undefined
    event.preparationLevel = undefined
    event.serviceKind = undefined
    event.serviceCost = 0
    event.preparedAtDay = undefined
  }

  normalizedData.simulation.lineStates = normalizedData.simulation.lineStates.filter(state => validLineIds.has(state.lineId))
  normalizedData.objectives.active = normalizedData.objectives.active.filter(objective => !objective.lineId || validLineIds.has(objective.lineId))
  for (const lineId of Object.keys(normalizedData.economy.customFarePolicy.lineTicketPrices)) {
    if (!validLineIds.has(lineId)) delete normalizedData.economy.customFarePolicy.lineTicketPrices[lineId]
  }

  const statisticsContext = { ...save, data: normalizedData } as GameSave
  normalizedData.statistics = normalizeStatisticsState(
    save.data?.statistics,
    statisticsContext,
    Number(save.version) < 28,
  )

  return {
    ...save,
    version: GAME_SAVE_VERSION,
    // Un contrat dont les données manquent redevient une partie libre.
    mode: save.mode === 'CAREER' && normalizedData.career && !normalizedData.career.freePlay ? 'CAREER' : 'FREE',
    territory,
    data: normalizedData,
  }
}

export function useMetropoleGame() {
  const state = useState<GameState>('clu-metropole-game', () => ({
    version: GAME_SAVE_VERSION,
    status: 'HOME',
    save: null,
  }))

  const saves = useState<GameSave[]>('clu-metropole-saves', () => [])
  const storageReady = useState<boolean>('clu-metropole-storage-ready', () => false)
  const storageError = useState<string | null>('clu-metropole-storage-error', () => null)

  const regularSaves = computed(() => saves.value.filter(save => save.mode !== 'CAREER'))
  const careerSaves = computed(() => saves.value.filter(save => save.mode === 'CAREER'))


  function openNewGameSetup() { state.value.status = 'SETUP' }
  function returnHome() { state.value.status = 'HOME' }

  async function refreshSaves() {
    storageError.value = null
    try {
      // V26 ne migre plus silencieusement au simple affichage de la liste.
      // La sauvegarde brute reste intacte jusqu'au chargement/import explicite.
      // Le mode Défi a été retiré : ses sauvegardes sont supprimées une fois pour toutes.
      if (!legacyChallengeCleanupDone) {
        await deleteLegacyChallengeSaves()
        legacyChallengeCleanupDone = true
      }
      saves.value = await listGameSaves()
      storageReady.value = true
    }
    catch (error) {
      storageReady.value = false
      storageError.value = error instanceof Error ? error.message : 'Erreur de stockage inconnue.'
    }
  }

  async function createGame(
    name: string,
    freePlaySettings?: GameFreePlaySettings,
    territory: GameTerritory = 'WORLD',
    generatedTerritoryInput?: GameGeneratedTerritorySettings | null,
    worldTerritoryInput?: GameWorldTerritorySettings | null,
    extras: { career?: GameCareerRuntime | null; calendarStartDate?: string | null } = {},
  ) {
    const normalizedName = name.trim()
    if (!normalizedName) throw new Error('Le nom de la partie est vide.')
    const mode: GameSave['mode'] = extras.career ? 'CAREER' : 'FREE'
    await assertCanCreateGameSave(mode)
    if (!isGameTerritory(territory) || !isGameTerritoryAvailable(territory)) {
      throw new Error('Ce territoire n’est pas encore disponible dans cette version de CLU Métropole.')
    }
    const generatedTerritory = territory === 'GENERATED'
      ? normalizeGeneratedTerritorySettings(generatedTerritoryInput)
      : null
    if (territory === 'GENERATED' && !generatedTerritory) {
      throw new Error('Configurez la seed de la carte fictive avant de lancer la partie.')
    }
    const worldTerritory = territory === 'WORLD'
      ? normalizeWorldTerritorySettings(worldTerritoryInput)
      : null
    if (territory === 'WORLD' && !worldTerritory) {
      throw new Error('Choisissez une ville et un périmètre avant de lancer la partie.')
    }
    const settings = normalizeFreePlaySettings(freePlaySettings ?? createDefaultFreePlaySettings())
    const now = new Date().toISOString()
    const newSave: GameSave = {
      id: createSaveId(),
      name: normalizedName,
      version: GAME_SAVE_VERSION,
      createdAt: now,
      updatedAt: now,
      mode,
      territory,
      data: {
        simulationDay: 1,
        freePlaySettings: settings,
        // Carrière : le contrat commence à la date du parcours, pas à la date réelle.
        calendarStartDate: extras.calendarStartDate && /^\d{4}-\d{2}-\d{2}$/.test(extras.calendarStartDate) ? extras.calendarStartDate : currentLocalIsoDate(),
        network: createEmptyNetwork(),
        economy: createEmptyEconomy(settings.startingCapital, settings.cheatUnlimitedMoney),
        simulation: createEmptySimulation(),
        operations: createEmptyOperationsState(),
        passengers: createEmptyPassengersState(),
        municipalities: createEmptyMunicipalitiesState(),
        events: createEmptyEventsState(),
        objectives: createEmptyObjectivesState(),
        assistant: createEmptyAssistantState(),
        statistics: undefined as never,
        generatedTerritory,
        worldTerritory,
        career: extras.career ?? null,
        uiState: { panelOpen: false, selectedPanel: 'NETWORK' },
      },
    }
    newSave.data.economy.fareManagementMode = settings.fareGuidance === 'MANUAL' ? 'BY_MODE' : 'GUIDED'
    newSave.data.events.nextEligibleDay = settings.eventFrequency === 'CALM' ? 5 : settings.eventFrequency === 'FREQUENT' ? 2 : 3
    newSave.data.statistics = createStatisticsState(newSave, false)
    // V2 : une partie neuve passe par la même normalisation qu'une partie
    // chargée. Avant, certains champs n'étaient complétés qu'au premier
    // chargement depuis les sauvegardes.
    const readySave = normalizeSave(newSave)
    await saveGame(readySave)
    state.value = { version: GAME_SAVE_VERSION, status: 'PLAYING', save: readySave }
    await refreshSaves()
    return readySave
  }

  /**
   * Mode carrière — prise de poste : une partie dans la vraie ville du
   * contrat, avec son budget, ses modes et ses objectifs. Le contrat et le
   * personnage au moment de la signature sont rangés dans la sauvegarde.
   */
  async function createCareerGame(
    contract: GameCareerContract,
    profile: GameCareerProfile,
    options: { tutorial?: boolean; attempt?: number; calendarStartDate?: string | null; replaceSaveId?: string | null } = {},
  ) {
    // Une nouvelle tentative remplace la partie de la précédente : pas de place en plus.
    if (!options.replaceSaveId) await assertCanCreateGameSave('CAREER')
    const settings = createDefaultFreePlaySettings()
    settings.capitalPreset = 'CUSTOM'
    settings.startingCapital = contract.startingCapital
    settings.cheatUnlimitedMoney = false
    settings.economyProfile = contract.economyProfile
    settings.eventFrequency = contract.eventFrequency
    // Le contrat a ses propres objectifs ; les objectifs dynamiques et leurs
    // récompenses (des dizaines de millions) fausseraient son budget.
    settings.objectivesEnabled = false
    // Le tutoriel n'accompagne que le tout premier contrat.
    settings.tutorialEnabled = options.tutorial === true
    // Les vraies localités du périmètre, comme pour une nouvelle partie mondiale.
    const world = await enrichWorldTerritoryWithLocalities(careerContractWorldTerritory(contract))
    // Étude de terrain : l'objectif de voyageurs suit le potentiel réel de la ville.
    let signed = contract
    try { signed = refineCareerContract(contract, generateWorldTerritory(world).municipalities) }
    catch { /* L'estimation du contrat reste valable. */ }
    const name = `Contrat · ${contract.world.cityName}`
    if (options.replaceSaveId) {
      try { await deleteGameSave(options.replaceSaveId) }
      catch { /* La partie de la tentative précédente a déjà disparu. */ }
    }
    return createGame(name, settings, 'WORLD', null, world, {
      career: createCareerRuntime(signed, profile, 1, options.attempt ?? 1),
      calendarStartDate: options.calendarStartDate ?? profile.calendarDate,
    })
  }

  /** Après un échec : le personnage choisit d'abandonner (l'échec compte) ou de réessayer. */
  async function decideCareerResult(decision: 'RETRY' | 'ABANDON') {
    const current = state.value.save
    const result = current?.data.career?.result
    if (!current || !result || result.decision !== 'PENDING') return null
    result.decision = decision
    await persistCurrentGame()
    return result
  }

  /** Fin du contrat avant le dernier jour : objectifs atteints, résiliation ou faillite. */
  async function finishCareerContract(reason: Exclude<CareerFinishReason, 'DEADLINE'>) {
    const current = state.value.save
    const runtime = current?.data.career
    if (!current || !runtime) return null
    if (runtime.status !== 'ACTIVE') return runtime.result
    const result = finalizeCareerContract(current, reason, new Date())
    await persistCurrentGame()
    return result
  }

  /**
   * Après le rapport de fin : la ville devient une partie libre, sans
   * objectifs ni limite de modes, rangée avec les autres parties.
   */
  async function continueCareerInFreePlay() {
    const current = state.value.save
    if (!current?.data.career || current.data.career.status === 'ACTIVE') return
    if (current.mode === 'CAREER') {
      const counts = await getGameSaveCounts()
      if (counts.regular >= MAX_REGULAR_GAME_SAVES) {
        throw new Error(`Vos ${MAX_REGULAR_GAME_SAVES} emplacements de parties sont pleins. Supprimez une partie pour continuer cette ville en partie libre.`)
      }
    }
    current.data.career.freePlay = true
    current.mode = 'FREE'
    current.name = current.name.replace(/^Contrat · /, '')
    await persistCurrentGame()
    await refreshSaves()
  }

  async function markCareerBriefSeen() {
    const current = state.value.save
    if (!current?.data.career || current.data.career.briefSeen) return
    current.data.career.briefSeen = true
    await persistCurrentGame()
  }

  async function loadGame(id: string) {
    storageError.value = null
    const storedSave = await getGameSave(id)
    if (!storedSave) {
      await refreshSaves()
      return false
    }

    try { assertGameSaveShape(storedSave) }
    catch (error) {
      storageError.value = error instanceof Error ? error.message : 'Cette sauvegarde locale est corrompue.'
      return false
    }

    const compatibility = getGameSaveCompatibility(storedSave)
    if (compatibility === 'FUTURE') {
      storageError.value = `Cette sauvegarde est en V${storedSave.version}, mais ce jeu ne prend en charge que jusqu'à la V${GAME_SAVE_VERSION}. Mettez CLU Métropole à jour avant de la charger.`
      return false
    }
    if (compatibility === 'INVALID') {
      storageError.value = 'Cette sauvegarde a une version invalide et ne peut pas être chargée.'
      return false
    }

    let migrationBackup: Awaited<ReturnType<typeof backupGameSave>> | null = null
    try {
      if (compatibility === 'OLDER') {
        migrationBackup = await backupGameSave(storedSave, 'MIGRATION')
      }
      const save = normalizeSave(storedSave)
      await saveGame(save)
      state.value = { version: save.version, status: 'PLAYING', save }
      await refreshSaves()
      return true
    }
    catch (error) {
      if (migrationBackup) {
        try { await restoreGameSaveBackup(migrationBackup) }
        catch { /* La copie de secours reste conservée dans IndexedDB. */ }
      }
      storageError.value = error instanceof Error ? error.message : 'Impossible de charger cette sauvegarde.'
      await refreshSaves()
      return false
    }
  }

  async function continueLatestGame() {
    if (saves.value.length === 0) await refreshSaves()
    for (const candidate of saves.value) {
      const compatibility = getGameSaveCompatibility(candidate)
      if (compatibility !== 'CURRENT' && compatibility !== 'OLDER') continue
      if (await loadGame(candidate.id)) return true
    }
    return false
  }

  async function removeSave(id: string) {
    await deleteGameSave(id)
    if (state.value.save?.id === id) state.value.save = null
    await refreshSaves()
  }

  async function renameSave(id: string, name: string) {
    const normalizedName = name.trim().slice(0, 80)
    if (!normalizedName) throw new Error('Le nom de la sauvegarde est vide.')
    const stored = await getGameSave(id)
    if (!stored) throw new Error('Sauvegarde introuvable.')
    stored.name = normalizedName
    stored.updatedAt = new Date().toISOString()
    await saveGame(stored)
    if (state.value.save?.id === id) state.value.save.name = normalizedName
    await refreshSaves()
    return stored
  }

  async function duplicateSave(id: string) {
    const stored = await getGameSave(id)
    if (!stored) throw new Error('Sauvegarde introuvable.')
    assertGameSaveShape(stored)
    const compatibility = getGameSaveCompatibility(stored)
    if (compatibility === 'FUTURE') throw new Error(`Impossible de dupliquer une sauvegarde V${stored.version} avec CLU Métropole V${GAME_SAVE_VERSION}.`)
    if (compatibility === 'INVALID') throw new Error('Cette sauvegarde est invalide.')
    // La copie d'un contrat est une partie libre : un contrat ne se joue qu'une fois.
    await assertCanCreateGameSave('FREE')

    const now = new Date().toISOString()
    const copy = normalizeSave(cloneSave(stored))
    copy.mode = 'FREE'
    copy.data.career = null
    copy.id = createSaveId()
    copy.name = `${stored.name} — copie`.slice(0, 80)
    copy.createdAt = now
    copy.updatedAt = now
    await saveGame(copy)
    await refreshSaves()
    return copy
  }

  async function exportSave(id: string) {
    const stored = await getGameSave(id)
    if (!stored) throw new Error('Sauvegarde introuvable.')
    const day = Math.max(1, Math.floor(Number(stored.data?.simulationDay) || 1))
    return {
      filename: `CLU-Metropole_${safeFilePart(stored.name)}_Jour-${day}.clumetro`,
      content: serializeGameSave(stored),
    }
  }

  async function importSave(content: string) {
    const incoming = parseGameSaveExport(content)
    const compatibility = getGameSaveCompatibility(incoming)
    if (compatibility === 'FUTURE') {
      throw new Error(`Cette sauvegarde est en V${incoming.version}. Votre jeu est en V${GAME_SAVE_VERSION} : mettez CLU Métropole à jour avant de l'importer.`)
    }
    if (compatibility === 'INVALID') throw new Error('La version de cette sauvegarde est invalide.')
    // Un contrat importé devient une partie libre : il ne compte pas dans la carrière.
    await assertCanCreateGameSave('FREE')

    // Copie de secours du fichier entrant avant toute normalisation/migration.
    // On lui attribue déjà l'identifiant local final afin que sa suppression
    // future nettoie également les secours associés.
    const localId = createSaveId()
    const rawImportBackup = cloneSave(incoming)
    rawImportBackup.id = localId
    await backupGameSave(rawImportBackup, 'IMPORT')

    const imported = normalizeSave(cloneSave(incoming))
    imported.mode = 'FREE'
    imported.data.career = null
    const existingNames = new Set((await listGameSaves()).map(save => save.name.trim().toLocaleLowerCase(currentGameLocaleTag())))
    let candidate = imported.name.trim().slice(0, 80) || 'Partie importée'
    if (existingNames.has(candidate.toLocaleLowerCase(currentGameLocaleTag()))) {
      const base = `${candidate} — importée`.slice(0, 72)
      candidate = base
      let serial = 2
      while (existingNames.has(candidate.toLocaleLowerCase(currentGameLocaleTag()))) {
        candidate = `${base} ${serial}`.slice(0, 80)
        serial += 1
      }
    }

    imported.id = localId
    imported.name = candidate
    imported.updatedAt = new Date().toISOString()
    await saveGame(imported)
    await refreshSaves()
    return imported
  }

  async function applyOnlineSnapshot(snapshot: GameSave, preferredLocalId?: string | null) {
    assertGameSaveShape(snapshot)
    const compatibility = getGameSaveCompatibility(snapshot)
    if (compatibility === 'FUTURE') throw new Error(`La partie en ligne utilise une sauvegarde V${snapshot.version}, mais ce client ne prend en charge que la V${GAME_SAVE_VERSION}.`)
    if (compatibility === 'INVALID') throw new Error('Le snapshot de la partie en ligne est invalide.')

    // Depuis HOME, state.save peut encore contenir la dernière partie quittée.
    // Ne jamais réutiliser cet ID pour une première arrivée Online : cela
    // écraserait une sauvegarde locale sans rapport. Une vraie reprise fournit
    // explicitement preferredLocalId via la session Online.
    const previous = state.value.status === 'PLAYING' ? state.value.save : null
    const snapshotCopy = cloneSave(snapshot)
    // Un snapshot Online de version courante est déjà l'état autoritaire validé
    // par le serveur. Le renormaliser uniquement chez le participant peut le
    // faire diverger d'onlineShadowSave ; la prochaine action enverrait alors
    // des patches parasites et serait refusée puis annulée par resynchronisation.
    // Les anciennes versions gardent leur migration normale au chargement.
    const incoming = compatibility === 'CURRENT' ? snapshotCopy : normalizeSave(snapshotCopy)
    incoming.id = preferredLocalId?.trim() || previous?.id || createSaveId()
    incoming.updatedAt = new Date().toISOString()
    // L'interface et CLU Assistant restent propres à chaque navigateur. Ils ne
    // participent pas à l'autorité de la partie Online.
    incoming.data.uiState = previous?.data.uiState ?? { panelOpen: false, selectedPanel: 'NETWORK' }
    incoming.data.assistant = previous?.data.assistant ?? createEmptyAssistantState()

    const persistLocally = shouldPersistOnlineSaveLocally(incoming)
    if (persistLocally) await saveGame(incoming)
    state.value = { version: incoming.version, status: 'PLAYING', save: incoming }
    if (persistLocally) await refreshSaves()
    return incoming
  }

  async function applyOnlineMutation(patches: CluOnlineGamePatch[]) {
    const current = state.value.save
    if (!current || !Array.isArray(patches) || patches.length === 0) return current
    applyOnlineGamePatches(current, patches)
    current.updatedAt = new Date().toISOString()
    await persistCurrentGameNow(false)
    return current
  }

  async function persistCurrentGameNow(notifyOnline = true) {
    const currentSave = state.value.save
    if (!currentSave) return

    const compatibility = getGameSaveCompatibility(currentSave)
    const needsMigrationBackup = compatibility === 'OLDER'
    const sourceForBackup = currentSave
    const now = new Date()

    // Une partie chargée/créée dans cette version est déjà normalisée. Refaire
    // normalizeSave() à CHAQUE clic parcourait tout le réseau, les voyageurs, les
    // statistiques, etc. puis remplaçait l'arbre réactif complet : sur un gros
    // réseau cela invalidait presque tous les computed/watchers de la carte.
    // On garde le chemin complet uniquement pour une vraie migration.
    let updatedSave: GameSave
    if (compatibility === 'CURRENT') {
      currentSave.updatedAt = now.toISOString()
      updatedSave = currentSave
    }
    else {
      updatedSave = normalizeSave({ ...currentSave, updatedAt: now.toISOString() })
      state.value = { ...state.value, version: GAME_SAVE_VERSION, save: updatedSave }
    }

    const persistLocally = shouldPersistOnlineSaveLocally(updatedSave)
    if (!persistLocally) {
      // Un participant Online ne possède pas une copie durable de la partie.
      // Ses actions restent synchronisées au serveur mais aucune entrée IndexedDB
      // n'est créée/mise à jour dans l'écran « Sauvegardes ».
      if (notifyOnline) notifyOnlinePersist(updatedSave)
      return
    }

    const task = currentGamePersistQueue
      .catch(() => undefined)
      .then(async () => {
        let migrationBackup: Awaited<ReturnType<typeof backupGameSave>> | null = null
        try {
          await yieldBeforeStorageWrite()
          if (needsMigrationBackup) migrationBackup = await backupGameSave(sourceForBackup, 'MIGRATION')
          await saveGame(updatedSave)

          // Ne relisons plus toutes les sauvegardes IndexedDB après chaque action.
          // La liste d'accueil peut pointer vers l'état courant : elle restera donc
          // exacte (jour, argent, lignes, stations) sans I/O ni seconde copie lourde.
          const index = saves.value.findIndex(item => item.id === updatedSave.id)
          if (index >= 0 && saves.value[index] !== updatedSave) {
            const nextSaves = saves.value.slice()
            nextSaves[index] = updatedSave
            saves.value = nextSaves
          }
        }
        catch (error) {
          if (migrationBackup) {
            try { await restoreGameSaveBackup(migrationBackup) }
            catch { /* La copie de secours reste conservée. */ }
          }
          throw error
        }
      })

    currentGamePersistQueue = task.then(() => undefined, () => undefined)
    await task
    if (notifyOnline) notifyOnlinePersist(updatedSave)
  }

  async function persistCurrentGame() {
    if (!state.value.save) return

    // Certaines actions de haut niveau appliquent plusieurs réglages d'un seul
    // coup (par exemple la préparation d'exploitation avant une mise en service).
    // Les sous-composables continuent d'appeler persistCurrentGame(), mais durant
    // un lot on ne doit surtout pas sérialiser la même grosse sauvegarde après
    // chaque niveau de matériel. Une seule écriture est effectuée à la fin.
    if (currentGamePersistBatchDepth > 0) {
      currentGamePersistBatchDirty = true
      return
    }

    await persistCurrentGameNow()
  }

  async function batchCurrentGamePersistence<T>(action: () => Promise<T> | T): Promise<T> {
    currentGamePersistBatchDepth += 1
    try {
      return await action()
    }
    finally {
      currentGamePersistBatchDepth = Math.max(0, currentGamePersistBatchDepth - 1)
      if (currentGamePersistBatchDepth === 0 && currentGamePersistBatchDirty) {
        currentGamePersistBatchDirty = false
        await persistCurrentGameNow()
      }
    }
  }

  function resetGame() {
    state.value = { version: GAME_SAVE_VERSION, status: 'HOME', save: null }
  }

  async function discardCurrentGame() {
    const currentId = state.value.save?.id || null
    // Retirer d'abord l'état mémoire pour qu'aucune persistance asynchrone ne
    // puisse transformer une copie Online invitée en partie Solo visible.
    resetGame()
    if (currentId) {
      try { await deleteGameSave(currentId) }
      catch { /* Une copie invitée peut n'avoir jamais été persistée : normal. */ }
    }
    await refreshSaves()
  }

  return {
    state,
    saves,
    regularSaves,
    careerSaves,
    storageReady,
    storageError,
    openNewGameSetup,
    returnHome,
    refreshSaves,
    createGame,
    createCareerGame,
    decideCareerResult,
    finishCareerContract,
    continueCareerInFreePlay,
    markCareerBriefSeen,
    loadGame,
    continueLatestGame,
    removeSave,
    renameSave,
    duplicateSave,
    exportSave,
    importSave,
    applyOnlineSnapshot,
    applyOnlineMutation,
    persistCurrentGame,
    batchCurrentGamePersistence,
    resetGame,
    discardCurrentGame,
  }
}
