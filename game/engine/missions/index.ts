/**
 * Lot 3 — missions simples (RER, Transilien, TER).
 *
 * Le joueur ne saisit plus une grille train par train : il choisit un modèle de
 * desserte (omnibus, semi-direct, direct), CLU propose les arrêts, et une seule
 * fréquence génère l'aller et le retour. Sous le capot, ce sont des missions
 * TIMETABLE ordinaires : voyageurs, PCC et véhicules les comprennent déjà.
 */
import { getModeSimulationDefinition } from '../../config/simulation'
import { getServiceLevelDefinition } from '../../config/operations'
import type {
  GameLine,
  GameLineMission,
  GameMissionDepartures,
  GameMissionPattern,
  GameServiceDayType,
  GameTransportMode,
} from '../../types/network'
import { findLineStation } from '../network/geometry'
import {
  generateDepartureSeries,
  getMissionRouteOptions,
  missionDurationMinutes,
  normalizeMinuteList,
  peakConcurrentTrips,
} from '../timetable'

export const MISSION_LINE_MODES: GameTransportMode[] = ['RER', 'TRAIN', 'TER', 'TGV']

export function lineSupportsMissions(line: Pick<GameLine, 'mode'>) {
  return MISSION_LINE_MODES.includes(line.mode)
}

/** Fréquences proposées, en minutes entre deux trains d'une même mission. */
export const MISSION_HEADWAYS = [5, 6, 8, 10, 12, 15, 20, 30, 60] as const

export const MISSION_PATTERN_INFO: Record<GameMissionPattern, { label: string; letter: string; text: string }> = {
  OMNIBUS: { label: 'Omnibus', letter: 'O', text: 'S’arrête dans toutes les gares.' },
  SEMI_DIRECT: { label: 'Semi-direct', letter: 'S', text: 'Saute les petites gares et garde les principales.' },
  DIRECT: { label: 'Direct', letter: 'D', text: 'Terminus et grandes correspondances seulement.' },
  CUSTOM: { label: 'Personnalisé', letter: 'P', text: 'Arrêts choisis gare par gare.' },
}

/** Amplitude par type de journée, en minutes depuis minuit, et espacement relatif. */
const DAY_SERVICE: Record<GameServiceDayType, { start: number; end: number; factor: number }> = {
  WEEKDAY: { start: 5 * 60 + 30, end: 23 * 60 + 59, factor: 1 },
  SATURDAY: { start: 6 * 60, end: 23 * 60 + 59, factor: 1.5 },
  SUNDAY: { start: 7 * 60, end: 23 * 60 + 30, factor: 2 },
}
/** Pointes du matin et du soir, en semaine. */
const PEAK_WINDOWS: Array<[number, number]> = [[7 * 60, 9 * 60 + 30], [16 * 60 + 30, 19 * 60 + 30]]

export interface StationImportance {
  /** Poids relatif de la gare (fréquentation, quartier, équipement). */
  score: number
  /** Correspondance avec une autre ligne : toujours desservie hors omnibus. */
  hub: boolean
}

export type StationImportanceFn = (stationId: string) => StationImportance

export interface MissionGroup {
  id: string
  pattern: GameMissionPattern
  /** null : départs saisis à la main dans la grille experte. */
  headwayMinutes: number | null
  peakBoost: boolean
  offsetMinutes: number
  enabled: boolean
  /** Aller (et retour quand il existe). */
  missions: GameLineMission[]
  routeStationIds: string[]
  stopStationIds: string[]
  originName: string
  destinationName: string
  /** Mission héritée d'une ancienne grille, sans modèle simple. */
  legacy: boolean
}

function createId(prefix: string) {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return `${prefix}-${crypto.randomUUID()}`
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
}

function stationName(line: GameLine, stationId: string) {
  return findLineStation(line, stationId)?.name ?? stationId
}

export function snapHeadway(minutes: number) {
  let best: number = MISSION_HEADWAYS[0]
  for (const value of MISSION_HEADWAYS) if (Math.abs(value - minutes) < Math.abs(best - minutes)) best = value
  return best
}

/** Fréquence de départ cohérente avec le niveau de service actuel de la ligne. */
export function suggestedHeadway(line: GameLine) {
  const perHour = getModeSimulationDefinition(line.mode).departuresPerHour
    * getServiceLevelDefinition(line.serviceLevel).departuresMultiplier
  return snapHeadway(perHour > 0 ? 60 / perHour : 15)
}

/** Les missions de la ligne regroupées par aller/retour. */
export function missionGroups(line: GameLine): MissionGroup[] {
  const missions = line.schedule?.missions ?? []
  const groups = new Map<string, GameLineMission[]>()
  for (const mission of missions) {
    const key = mission.groupId || mission.id
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key)!.push(mission)
  }
  return [...groups.entries()].map(([id, items]) => {
    const forward = items[0]!
    const legacy = !forward.groupId
    const route = forward.routeStationIds
    return {
      id,
      pattern: forward.pattern ?? 'CUSTOM',
      headwayMinutes: items.every(item => typeof item.headwayMinutes === 'number') ? forward.headwayMinutes! : null,
      peakBoost: Boolean(forward.peakBoost),
      offsetMinutes: forward.offsetMinutes ?? 0,
      enabled: items.some(item => item.enabled),
      missions: items,
      routeStationIds: route,
      stopStationIds: forward.stopStationIds,
      originName: stationName(line, route[0]!),
      destinationName: stationName(line, route[route.length - 1]!),
      legacy,
    }
  })
}

/**
 * Les arrêts d'un modèle de desserte. Les deux terminus restent toujours desservis.
 * Semi-direct : les gares principales et au plus trois gares sautées d'affilée.
 * Direct : les correspondances et la ou les plus grandes gares.
 */
export function proposeMissionStops(routeStationIds: string[], pattern: GameMissionPattern, importance: StationImportanceFn) {
  if (pattern === 'OMNIBUS' || pattern === 'CUSTOM' || routeStationIds.length <= 2) return [...routeStationIds]
  const first = routeStationIds[0]!
  const last = routeStationIds[routeStationIds.length - 1]!
  const middle = routeStationIds.slice(1, -1)
  const info = new Map(middle.map(id => [id, importance(id)] as const))
  const keep = new Set<string>([first, last])
  for (const id of middle) if (info.get(id)!.hub) keep.add(id)
  const ranked = [...middle].sort((a, b) => info.get(b)!.score - info.get(a)!.score)
  const target = pattern === 'DIRECT'
    ? Math.max(middle.length >= 4 ? 1 : 0, Math.round(middle.length * 0.15))
    : Math.ceil(middle.length * 0.5)
  for (const id of ranked) {
    if ([...keep].filter(item => item !== first && item !== last).length >= target) break
    keep.add(id)
  }
  if (pattern === 'SEMI_DIRECT') {
    // Pas plus de trois gares sautées d'affilée : on coupe chaque trou trop long
    // par la meilleure gare de sa moitié centrale, jusqu'à ce qu'il n'en reste aucun.
    for (let guard = 0; guard < middle.length; guard += 1) {
      let longest: string[] = []
      let run: string[] = []
      for (const id of [...middle, last]) {
        if (keep.has(id)) {
          if (run.length > longest.length) longest = run
          run = []
        }
        else run.push(id)
      }
      if (longest.length <= 3) break
      const from = Math.floor(longest.length / 4)
      const centre = longest.slice(from, longest.length - from)
      keep.add([...centre].sort((a, b) => info.get(b)!.score - info.get(a)!.score)[0]!)
    }
  }
  return routeStationIds.filter(id => keep.has(id))
}

function asciiLetters(value: string) {
  return value.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z]/g, '')
}

const CODE_STOP_WORDS = new Set(['DE', 'DU', 'DES', 'LA', 'LE', 'LES', 'D', 'L', 'SUR', 'SOUS', 'EN', 'AUX', 'AU', 'AM', 'AN', 'BEI', 'IM', 'ST', 'SAINT', 'SAINTE'])

/** Trois lettres reconnaissables : « Cergy » → CER, « Zürich Stadelhofen » → ZST, « Gare de Lyon » → GLY. */
function destinationLetters(name: string) {
  const words = name.split(/[\s\-'’/]+/).map(asciiLetters).filter(word => word && !CODE_STOP_WORDS.has(word))
  if (!words.length) return 'XXX'
  if (words.length === 1) return (words[0]! + 'XXX').slice(0, 3)
  return (words[0]![0]! + words[words.length - 1]!.slice(0, 2) + 'XX').slice(0, 3)
}

/** Code à quatre lettres façon RER : trois lettres de la destination + le modèle. */
export function missionCode(destinationName: string, pattern: GameMissionPattern, used: Set<string>) {
  const letters = destinationLetters(destinationName)
  let code = `${letters}${MISSION_PATTERN_INFO[pattern].letter}`
  let serial = 2
  while (used.has(code) && serial < 10) {
    code = `${letters.slice(0, 2)}${MISSION_PATTERN_INFO[pattern].letter}${serial}`
    serial += 1
  }
  used.add(code)
  return code
}

export function missionGroupLabel(group: Pick<MissionGroup, 'pattern' | 'originName' | 'destinationName'>) {
  return `${MISSION_PATTERN_INFO[group.pattern].label} · ${group.originName} ↔ ${group.destinationName}`
}

function seriesForDay(dayType: GameServiceDayType, headway: number, offset: number, peakBoost: boolean) {
  const span = DAY_SERVICE[dayType]
  const interval = Math.min(60, Math.max(3, Math.round(headway * span.factor)))
  const start = span.start + (offset % interval)
  const base = generateDepartureSeries(start, span.end, interval)
  if (!peakBoost || dayType !== 'WEEKDAY' || interval < 4) return base
  const extra: number[] = []
  const half = Math.round(interval / 2)
  for (const minute of base) {
    const candidate = minute + half
    if (PEAK_WINDOWS.some(([from, to]) => candidate >= from && candidate <= to)) extra.push(candidate)
  }
  return normalizeMinuteList([...base, ...extra])
}

/** Les départs d'une mission simple, pour les trois types de journée. */
export function departuresForHeadway(headway: number, offset = 0, peakBoost = false): GameMissionDepartures {
  return {
    weekday: seriesForDay('WEEKDAY', headway, offset, peakBoost),
    saturday: seriesForDay('SATURDAY', headway, offset, peakBoost),
    sunday: seriesForDay('SUNDAY', headway, offset, peakBoost),
  }
}

/** Espacement réel affiché pour chaque type de journée. */
export function headwayByDay(headway: number) {
  return {
    weekday: Math.min(60, Math.max(3, Math.round(headway * DAY_SERVICE.WEEKDAY.factor))),
    saturday: Math.min(60, Math.max(3, Math.round(headway * DAY_SERVICE.SATURDAY.factor))),
    sunday: Math.min(60, Math.max(3, Math.round(headway * DAY_SERVICE.SUNDAY.factor))),
  }
}

export interface NewMissionGroupInput {
  routeStationIds: string[]
  pattern: GameMissionPattern
  headwayMinutes: number
  peakBoost?: boolean
  stopStationIds?: string[]
}

/** Crée l'aller et le retour d'une mission simple. */
export function createMissionGroup(line: GameLine, input: NewMissionGroupInput, importance: StationImportanceFn): GameLineMission[] {
  const route = [...input.routeStationIds]
  if (route.length < 2) return []
  const stops = input.stopStationIds?.length
    ? route.filter(id => input.stopStationIds!.includes(id) || id === route[0] || id === route[route.length - 1])
    : proposeMissionStops(route, input.pattern, importance)
  const groupId = createId('mgroup')
  const used = new Set((line.schedule?.missions ?? []).map(mission => mission.code))
  const reverse = [...route].reverse()
  const make = (routeStationIds: string[]): GameLineMission => {
    const destination = stationName(line, routeStationIds[routeStationIds.length - 1]!)
    return {
      id: createId('mission'),
      groupId,
      pattern: input.pattern,
      headwayMinutes: input.headwayMinutes,
      ...(input.peakBoost ? { peakBoost: true } : {}),
      code: missionCode(destination, input.pattern, used),
      name: `${MISSION_PATTERN_INFO[input.pattern].label} ${destination}`.slice(0, 80),
      enabled: true,
      routeStationIds,
      stopStationIds: routeStationIds.filter(id => stops.includes(id)),
      dwellMinutes: 0.6,
      departures: departuresForHeadway(input.headwayMinutes, 0, Boolean(input.peakBoost)),
    }
  }
  return [make(route), make(reverse)]
}

/** Recalcule noms, codes et départs d'un groupe après un changement de modèle ou de fréquence. */
export function refreshMissionGroup(line: GameLine, groupId: string) {
  const missions = (line.schedule?.missions ?? []).filter(mission => (mission.groupId || mission.id) === groupId)
  const used = new Set((line.schedule?.missions ?? []).filter(mission => (mission.groupId || mission.id) !== groupId).map(mission => mission.code))
  for (const mission of missions) {
    const pattern = mission.pattern ?? 'CUSTOM'
    const destination = stationName(line, mission.routeStationIds[mission.routeStationIds.length - 1]!)
    mission.code = missionCode(destination, pattern, used)
    mission.name = `${MISSION_PATTERN_INFO[pattern].label} ${destination}`.slice(0, 80)
    if (typeof mission.headwayMinutes === 'number') {
      mission.departures = departuresForHeadway(mission.headwayMinutes, mission.offsetMinutes ?? 0, Boolean(mission.peakBoost))
    }
  }
}

/**
 * Intercale les missions simples sur le tronc : deux missions toutes les 10 min
 * partent à :00 et :05 au lieu de rouler l'une derrière l'autre.
 */
export function staggerMissionGroups(line: GameLine) {
  const groups = missionGroups(line).filter(group => group.enabled && group.headwayMinutes !== null && !group.legacy)
  if (!groups.length) return
  const base = Math.min(...groups.map(group => group.headwayMinutes!))
  groups.forEach((group, index) => {
    const offset = Math.round(index * base / groups.length) % Math.max(1, group.headwayMinutes!)
    for (const mission of group.missions) {
      if (offset > 0) mission.offsetMinutes = offset
      else delete mission.offsetMinutes
      mission.departures = departuresForHeadway(mission.headwayMinutes!, offset, Boolean(mission.peakBoost))
    }
  })
}

/** La route terminus → terminus la plus longue : le parcours par défaut. */
export function defaultMissionRoute(line: GameLine) {
  const options = getMissionRouteOptions(line)
  return options.sort((a, b) => b.stationIds.length - a.stationIds.length)[0]?.stationIds ?? []
}

export interface MissionGroupStats {
  durationMinutes: number
  omnibusMinutes: number
  savedMinutes: number
  servedStops: number
  totalStops: number
  dailyTrips: number
  vehicles: number
  /** Gain si les trains pouvaient doubler partout (quatre voies, gares de trois quais). */
  idealSavedMinutes: number
}

/** Durée, gain sur l'omnibus et trains nécessaires pour un groupe, un jour de semaine. */
export function missionGroupStats(line: GameLine, group: MissionGroup): MissionGroupStats {
  const forward = group.missions[0]!
  const duration = missionDurationMinutes(line, forward)
  const omnibus = missionDurationMinutes(line, { ...forward, stopStationIds: [...forward.routeStationIds] })
  const trips = group.missions.flatMap(mission => mission.departures.weekday.map(departure => ({ mission, departure })))
  const withOvertaking = (stations: GameLine['stations']) => stations.map(station => ({ ...station, platforms: Math.max(3, station.platforms ?? 2) }))
  const ideal: GameLine = { ...line, stations: withOvertaking(line.stations), branches: line.branches?.map(branch => ({ ...branch, stations: withOvertaking(branch.stations) })) }
  const idealDuration = missionDurationMinutes(ideal, forward)
  return {
    durationMinutes: duration,
    omnibusMinutes: omnibus,
    savedMinutes: Math.max(0, omnibus - duration),
    servedStops: forward.stopStationIds.length,
    totalStops: forward.routeStationIds.length,
    dailyTrips: trips.length,
    vehicles: group.enabled && trips.length ? Math.max(1, peakConcurrentTrips(line, trips)) : 0,
    idealSavedMinutes: Math.max(0, omnibus - idealDuration),
  }
}

/**
 * Après une modification du tracé : chaque mission simple reprend le parcours
 * actuel entre ses terminus. Une nouvelle gare est desservie, sauf par un direct.
 */
export function syncMissionGroupsWithLine(line: GameLine) {
  const options = getMissionRouteOptions(line)
  if (!options.length) return
  const longest = [...options].sort((a, b) => b.stationIds.length - a.stationIds.length)[0]!
  for (const group of missionGroups(line)) {
    if (group.legacy) continue
    const [forward, backward] = group.missions
    if (!forward) continue
    const a = forward.routeStationIds[0]
    const b = forward.routeStationIds[forward.routeStationIds.length - 1]
    const option = options.find(item => item.stationIds[0] === a && item.stationIds[item.stationIds.length - 1] === b)
      ?? options.find(item => item.stationIds[0] === a || item.stationIds[item.stationIds.length - 1] === b)
      ?? longest
    const route = option.stationIds
    const previousRoute = new Set(forward.routeStationIds)
    const previousStops = new Set(forward.stopStationIds)
    const serves = (id: string, index: number) => index === 0
      || index === route.length - 1
      || previousStops.has(id)
      || (!previousRoute.has(id) && forward.pattern !== 'DIRECT')
    const stops = new Set(route.filter(serves))
    forward.routeStationIds = [...route]
    forward.stopStationIds = route.filter(id => stops.has(id))
    if (backward) {
      const reverse = [...route].reverse()
      backward.routeStationIds = reverse
      backward.stopStationIds = reverse.filter(id => stops.has(id))
    }
    if (forward.stopStationIds.length === forward.routeStationIds.length && forward.pattern !== 'OMNIBUS') {
      for (const mission of group.missions) mission.pattern = 'OMNIBUS'
    }
    refreshMissionGroup(line, group.id)
  }
}
