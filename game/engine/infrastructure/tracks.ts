/**
 * Lot 3 — voies et quais, version simple.
 *
 * Chaque tronçon a 1, 2 ou 4 voies ; chaque gare un nombre de quais. Cela fixe
 * combien de trains peuvent passer par heure, où un terminus sature, et où un
 * train direct peut doubler un omnibus. Ce module ne dépend pas des horaires :
 * le calcul de charge vit dans `trackLoad.ts`.
 */
import { getModeEconomyDefinition } from '../../config/economy'
import { GAME_INFRASTRUCTURE_MIN_UPGRADE_COST } from '../../config/infrastructure'
import { getRollingStockDefinition } from '../../config/rollingStock'
import { distanceBetweenStationsKm } from '../economy'
import { findLineStation, getLineTerminusStations } from '../network/geometry'
import type { GameLine, GameStation, GameTrackCount, GameTransportMode } from '../../types/network'

export const TRACK_LINE_MODES: GameTransportMode[] = ['RER', 'TRAIN', 'TER', 'TGV']
export const TRACK_COUNTS: GameTrackCount[] = [1, 2, 4]
export const PLATFORM_MIN = 1
export const PLATFORM_MAX = 8
export const DEFAULT_TRACKS: GameTrackCount = 2
export const DEFAULT_PLATFORMS = 2
/** Un terminus RER ou train a d'origine trois voies à quai pour faire demi-tour. */
export const DEFAULT_TERMINUS_PLATFORMS = 3

/** Trains par heure et par sens sur une double voie (signalisation, freinage). */
const DOUBLE_TRACK_TPH: Partial<Record<GameTransportMode, number>> = {
  RER: 24,
  TRAIN: 20,
  TER: 16,
  TGV: 14,
}

export function lineUsesTracks(line: Pick<GameLine, 'mode'>) {
  return TRACK_LINE_MODES.includes(line.mode)
}

function pairKey(a: string, b: string) {
  return a < b ? `${a}::${b}` : `${b}::${a}`
}

export function segmentTracks(line: Pick<GameLine, 'infrastructureSegments'>, fromStationId: string, toStationId: string): GameTrackCount {
  const key = pairKey(fromStationId, toStationId)
  const saved = (line.infrastructureSegments ?? []).find(item => pairKey(item.fromStationId, item.toStationId) === key)
  return saved?.tracks === 1 || saved?.tracks === 4 ? saved.tracks : DEFAULT_TRACKS
}

export function stationPlatforms(station: Pick<GameStation, 'platforms'> | null | undefined, terminus = false) {
  const value = Math.round(Number(station?.platforms))
  return Number.isFinite(value) && value >= PLATFORM_MIN ? Math.min(PLATFORM_MAX, value) : terminus ? DEFAULT_TERMINUS_PLATFORMS : DEFAULT_PLATFORMS
}

export function isLineTerminus(line: GameLine, stationId: string) {
  return getLineTerminusStations(line).some(station => station.id === stationId)
}

/**
 * Capacité d'un tronçon, en trains par heure et par sens.
 * Voie unique : les deux sens se partagent la voie, donc la durée du parcours compte.
 */
export function segmentCapacityTph(mode: GameTransportMode, tracks: GameTrackCount, runtimeMinutes: number) {
  const double = DOUBLE_TRACK_TPH[mode] ?? 20
  if (tracks === 4) return double * 2
  if (tracks === 2) return double
  const cycle = 2 * (Math.max(0.5, runtimeMinutes) + 1.5)
  return Math.max(1, Math.min(double / 2, Math.floor(60 / cycle)))
}

/** Un terminus fait demi-tour sur ses quais : chaque quai accueille un train à la fois. */
export function terminusCapacityTph(mode: GameTransportMode, platforms: number) {
  const turnaround = Math.min(8, getRollingStockDefinition(mode).turnaroundMinutes)
  return Math.max(1, Math.floor((Math.max(1, platforms) * 60) / (turnaround + 2)))
}

/** Une gare de trois quais ou plus permet à un train d'en doubler un autre. */
export function stationAllowsOvertaking(station: Pick<GameStation, 'platforms'> | null | undefined, terminus = false) {
  return stationPlatforms(station, terminus) >= 3
}

/** Une gare d'évitement libère les tronçons proches : deux de chaque côté. */
export const OVERTAKING_REACH = 2

/**
 * Pour un parcours (liste de gares dans l'ordre), dit si chaque tronçon permet
 * aux trains rapides de doubler : quatre voies, ou une gare de trois quais à
 * deux tronçons au plus. L'index d'un tronçon est celui de sa gare d'arrivée.
 */
export function routeOvertakingCoverage(line: GameLine, routeIds: string[]) {
  const terminusIds = new Set(getLineTerminusStations(line).map(station => station.id))
  const passing = routeIds.map(id => stationAllowsOvertaking(findLineStation(line, id), terminusIds.has(id)))
  const segments = routeIds.map((id, index) => {
    if (index === 0) return false
    if (segmentTracks(line, routeIds[index - 1]!, id) === 4) return true
    for (let j = Math.max(0, index - OVERTAKING_REACH); j <= Math.min(routeIds.length - 1, index - 1 + OVERTAKING_REACH); j += 1) {
      if (passing[j]) return true
    }
    return false
  })
  // Une gare est couverte si l'un de ses deux tronçons l'est.
  const stations = routeIds.map((_, index) => Boolean(segments[index] || segments[index + 1]))
  return { segments, stations }
}

/**
 * Part du gain de chaque gare sautée réellement obtenue sur un parcours : sans
 * quatre voies ni gare d'évitement proche, un direct qui rattrape un omnibus
 * reste coincé derrière lui.
 */
export function skippedStopGainFactors(line: GameLine, routeIds: string[]) {
  if (!lineUsesTracks(line)) return routeIds.map(() => 1)
  const missions = (line.schedule?.missions ?? []).filter(mission => mission.enabled)
  const coverage = routeOvertakingCoverage(line, routeIds)
  return routeIds.map((id, index) => {
    // Personne ne s'arrête ici : aucun train lent à rattraper.
    if (!missions.some(mission => mission.routeStationIds.includes(id) && mission.stopStationIds.includes(id))) return 1
    return coverage.stations[index] ? 1 : 0.35
  })
}

/** Coût pour passer un tronçon d'un nombre de voies à un autre. Retirer des voies ne coûte rien. */
export function trackChangeCost(line: GameLine, fromStationId: string, toStationId: string, target: GameTrackCount) {
  const current = segmentTracks(line, fromStationId, toStationId)
  if (target <= current) return 0
  const from = findLineStation(line, fromStationId)
  const to = findLineStation(line, toStationId)
  if (!from || !to) return 0
  const share = current === 1 && target === 2 ? 0.28 : current === 2 && target === 4 ? 0.38 : 0.66
  const perKm = getModeEconomyDefinition(line.mode).infrastructurePerKm
  return Math.max(GAME_INFRASTRUCTURE_MIN_UPGRADE_COST[line.mode], Math.round(Math.max(0.2, distanceBetweenStationsKm(from, to)) * perKm * share))
}

/** Coût d'un quai supplémentaire. */
export function platformCost(line: GameLine) {
  return Math.round(getModeEconomyDefinition(line.mode).stationCost * 0.18)
}
