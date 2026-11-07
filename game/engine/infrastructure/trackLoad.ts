/**
 * Lot 3 — charge des voies : combien de trains passent sur chaque tronçon à
 * l'heure de pointe, face à ce que les voies et les terminus permettent.
 */
import { distanceBetweenStationsKm } from '../economy'
import { getModeSimulationDefinition } from '../../config/simulation'
import { getServiceLevelDefinition } from '../../config/operations'
import { effectiveAverageSpeedKmH } from '../rollingStock'
import { findLineStation, getLineServiceRoutes, getLineTerminusStations } from '../network/geometry'
import { missionStationOffsets, missionDurationMinutes } from '../timetable'
import type { GameLine, GameTrackCount } from '../../types/network'
import {
  lineUsesTracks,
  routeOvertakingCoverage,
  segmentCapacityTph,
  segmentTracks,
  stationPlatforms,
  terminusCapacityTph,
} from './tracks'

export interface TrackSegmentLoad {
  fromStationId: string
  toStationId: string
  fromName: string
  toName: string
  lengthKm: number
  tracks: GameTrackCount
  capacityTph: number
  peakTph: number
  ratio: number
  /** Trains de dessertes différentes sur les mêmes voies, sans possibilité de dépassement. */
  mixedNoOvertaking: boolean
}

export interface TerminusLoad {
  stationId: string
  name: string
  platforms: number
  capacityTph: number
  peakTph: number
  ratio: number
}

export interface LineTrackReport {
  segments: TrackSegmentLoad[]
  termini: TerminusLoad[]
  worstRatio: number
  bottleneck: { label: string; ratio: number; kind: 'SEGMENT' | 'TERMINUS' } | null
  /** Part des trains prévus qui peuvent réellement rouler (≤ 1). */
  serviceFactor: number
  /** Retard moyen ajouté par la saturation des voies (minutes). */
  delayMinutes: number
  /** Points de régularité perdus. */
  regularityPenalty: number
  peakTph: number
}

function pairKey(a: string, b: string) {
  return a < b ? `${a}::${b}` : `${b}::${a}`
}

function maxInWindow(sorted: number[], window = 60) {
  let start = 0
  let best = 0
  for (let end = 0; end < sorted.length; end += 1) {
    while (sorted[end]! - sorted[start]! >= window) start += 1
    best = Math.max(best, end - start + 1)
  }
  return best
}

/**
 * Rapport de charge des voies d'une ligne RER / train.
 * `frequencyPeakTph` : trains par heure et par sens en pointe pour une ligne en fréquence simple.
 */
export function lineTrackReport(line: GameLine, options: { frequencyPeakTph: number }): LineTrackReport | null {
  if (!lineUsesTracks(line) || line.stations.length < 2) return null
  const speed = Math.max(10, effectiveAverageSpeedKmH(line))
  const segmentsByPair = new Map<string, { from: string; to: string }>()
  const covered = new Set<string>()
  for (const route of getLineServiceRoutes(line)) {
    const coverage = routeOvertakingCoverage(line, route.map(station => station.id))
    for (let index = 1; index < route.length; index += 1) {
      const key = pairKey(route[index - 1]!.id, route[index]!.id)
      if (!segmentsByPair.has(key)) segmentsByPair.set(key, { from: route[index - 1]!.id, to: route[index]!.id })
      if (coverage.segments[index]) covered.add(key)
    }
  }

  // Passages par tronçon et par sens, et arrivées en terminus.
  const passages = new Map<string, number[]>()
  const arrivals = new Map<string, number[]>()
  const patterns = new Map<string, Set<string>>()
  const timetable = line.schedule?.mode === 'TIMETABLE'
  if (timetable) {
    for (const mission of line.schedule?.missions ?? []) {
      if (!mission.enabled || mission.routeStationIds.length < 2) continue
      const offsets = missionStationOffsets(line, mission)
      const duration = missionDurationMinutes(line, mission)
      const signature = mission.stopStationIds.join('>')
      const last = mission.routeStationIds[mission.routeStationIds.length - 1]!
      for (const departure of mission.departures.weekday) {
        for (let index = 1; index < mission.routeStationIds.length; index += 1) {
          const from = mission.routeStationIds[index - 1]!
          const to = mission.routeStationIds[index]!
          const key = `${from}>${to}`
          const list = passages.get(key) ?? []
          list.push(departure + (offsets.get(from) ?? 0))
          passages.set(key, list)
          const set = patterns.get(key) ?? new Set<string>()
          set.add(signature)
          patterns.set(key, set)
        }
        const list = arrivals.get(last) ?? []
        list.push(departure + duration)
        arrivals.set(last, list)
      }
    }
  }

  const segments: TrackSegmentLoad[] = []
  for (const { from, to } of segmentsByPair.values()) {
    const a = findLineStation(line, from)
    const b = findLineStation(line, to)
    if (!a || !b) continue
    const lengthKm = distanceBetweenStationsKm(a, b)
    const tracks = segmentTracks(line, from, to)
    const runtime = lengthKm / speed * 60
    let peakTph = options.frequencyPeakTph
    let mixed = false
    if (timetable) {
      const forward = [...(passages.get(`${from}>${to}`) ?? [])].sort((x, y) => x - y)
      const backward = [...(passages.get(`${to}>${from}`) ?? [])].sort((x, y) => x - y)
      peakTph = Math.max(maxInWindow(forward), maxInWindow(backward))
      mixed = (patterns.get(`${from}>${to}`)?.size ?? 0) > 1 || (patterns.get(`${to}>${from}`)?.size ?? 0) > 1
    }
    const mixedNoOvertaking = mixed && !covered.has(pairKey(from, to))
    // Des trains de vitesses différentes sans dépassement : un quart de capacité en moins.
    const capacityTph = Math.max(1, Math.floor(segmentCapacityTph(line.mode, tracks, runtime) * (mixedNoOvertaking ? 0.75 : 1)))
    segments.push({
      fromStationId: from,
      toStationId: to,
      fromName: a.name,
      toName: b.name,
      lengthKm,
      tracks,
      capacityTph,
      peakTph,
      ratio: capacityTph > 0 ? peakTph / capacityTph : 0,
      mixedNoOvertaking,
    })
  }

  const termini: TerminusLoad[] = getLineTerminusStations(line).map(station => {
    const platforms = stationPlatforms(station, true)
    const capacityTph = terminusCapacityTph(line.mode, platforms)
    const peakTph = timetable
      ? maxInWindow([...(arrivals.get(station.id) ?? [])].sort((x, y) => x - y))
      : options.frequencyPeakTph
    return { stationId: station.id, name: station.name, platforms, capacityTph, peakTph, ratio: capacityTph > 0 ? peakTph / capacityTph : 0 }
  })

  let worstRatio = 0
  let bottleneck: LineTrackReport['bottleneck'] = null
  for (const segment of segments) {
    if (segment.ratio > worstRatio) {
      worstRatio = segment.ratio
      bottleneck = { label: `${segment.fromName} ↔ ${segment.toName}`, ratio: segment.ratio, kind: 'SEGMENT' }
    }
  }
  for (const terminus of termini) {
    if (terminus.ratio > worstRatio) {
      worstRatio = terminus.ratio
      bottleneck = { label: `Terminus ${terminus.name}`, ratio: terminus.ratio, kind: 'TERMINUS' }
    }
  }

  // Au-delà de 80 % d'occupation, les retards se propagent d'un train à l'autre.
  // Les mêmes trains traversent tous les tronçons : le point le plus chargé compte
  // en entier, les autres ne font qu'aggraver un peu la situation.
  const pressure = (ratio: number) => {
    if (ratio <= 0.8) return 0
    if (ratio <= 1) return 4 * ((ratio - 0.8) / 0.2) ** 2
    return Math.min(10, 4 + 6 * (ratio - 1))
  }
  const pressures = [...segments, ...termini].map(item => pressure(item.ratio))
  const worstPressure = Math.max(0, ...pressures)
  const otherSaturated = Math.max(0, pressures.filter(value => value > 0).length - 1)
  const delayMinutes = Math.min(15, worstPressure * Math.min(1.5, 1 + 0.05 * otherSaturated))
  return {
    segments,
    termini,
    worstRatio,
    bottleneck: worstRatio > 0.8 ? bottleneck : null,
    serviceFactor: worstRatio > 1 ? Math.max(0.4, 1 / worstRatio) : 1,
    delayMinutes,
    regularityPenalty: worstRatio <= 0.8 ? 0 : Math.min(30, (worstRatio - 0.8) * 60),
    peakTph: Math.max(0, ...segments.map(segment => segment.peakTph)),
  }
}

/** Rapport de voies pour l'écran : la pointe en fréquence simple vient du niveau de service. */
export function trackReportForLine(line: GameLine) {
  const peakLevel = line.serviceProfileMode === 'ADVANCED' ? line.serviceProfile.peak : line.serviceLevel
  const frequencyPeakTph = getModeSimulationDefinition(line.mode).departuresPerHour * getServiceLevelDefinition(peakLevel).departuresMultiplier
  return lineTrackReport(line, { frequencyPeakTph })
}
