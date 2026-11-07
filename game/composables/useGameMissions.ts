import {
  createMissionGroup,
  defaultMissionRoute,
  missionGroups,
  missionGroupStats,
  proposeMissionStops,
  refreshMissionGroup,
  snapHeadway,
  staggerMissionGroups,
  suggestedHeadway,
  type MissionGroup,
  type StationImportance,
  type StationImportanceFn,
} from '../engine/missions'
import { normalizeLineSchedule } from '../engine/timetable'
import { findLineStation } from '../engine/network/geometry'
import type { GameLine, GameMissionPattern } from '../types/network'
import { useMetropoleGame } from './useMetropoleGame'
import { useGameSimulation } from './useGameSimulation'
import { useGameTransitRuntime } from './useGameTransitRuntime'

/**
 * Lot 3 — missions simples : un modèle de desserte et une fréquence par mission,
 * l'aller et le retour réglés ensemble. Les anciennes grilles restent intactes.
 */
export function useGameMissions() {
  const game = useMetropoleGame()
  const simulation = useGameSimulation()
  const transit = useGameTransitRuntime()

  function findLine(lineId: string) {
    return game.state.value.save?.data.network.lines.find(line => line.id === lineId) ?? null
  }

  /** Poids d'une gare : fréquentation d'hier, équipement, quartier, correspondances. */
  function importance(line: GameLine): StationImportanceFn {
    return (stationId: string): StationImportance => {
      const station = findLineStation(line, stationId)
      const report = simulation.stationReport(line.id, stationId)
      const hub = transit.stationInterchanges(line.id, stationId).length > 0
      const facility = station?.facilityLevel === 'HUB' ? 3 : station?.facilityLevel === 'STANDARD' ? 1.6 : 1
      const urban = station?.urbanContext?.demandMultiplier ?? 1
      const footfall = report?.estimatedDailyFootfall ?? 0
      return { score: (footfall + 400) * facility * urban * (hub ? 2 : 1), hub }
    }
  }

  function groups(line: GameLine): MissionGroup[] {
    return missionGroups(line)
  }

  function stats(line: GameLine, group: MissionGroup) {
    return missionGroupStats(line, group)
  }

  function ensureSchedule(line: GameLine) {
    line.schedule = normalizeLineSchedule(line)
    return line.schedule
  }

  async function persist(line: GameLine) {
    line.updatedAt = new Date().toISOString()
    await game.persistCurrentGame()
  }

  function groupMissions(line: GameLine, groupId: string) {
    return (line.schedule?.missions ?? []).filter(mission => (mission.groupId || mission.id) === groupId)
  }

  /** Passe la ligne en missions : un omnibus à la fréquence actuelle, aller et retour. */
  async function enable(lineId: string) {
    const line = findLine(lineId)
    if (!line) return false
    const schedule = ensureSchedule(line)
    if (!missionGroups(line).some(group => !group.legacy)) {
      const route = defaultMissionRoute(line)
      if (route.length < 2) return false
      schedule.missions.push(...createMissionGroup(line, { routeStationIds: route, pattern: 'OMNIBUS', headwayMinutes: suggestedHeadway(line) }, importance(line)))
      staggerMissionGroups(line)
    }
    schedule.mode = 'TIMETABLE'
    await persist(line)
    return true
  }

  /** Retour à la fréquence simple : tous les trains s'arrêtent partout. Les missions sont gardées. */
  async function disable(lineId: string) {
    const line = findLine(lineId)
    if (!line) return false
    ensureSchedule(line).mode = 'FREQUENCY'
    await persist(line)
    return true
  }

  async function addGroup(lineId: string, pattern?: GameMissionPattern) {
    const line = findLine(lineId)
    if (!line) return null
    const schedule = ensureSchedule(line)
    const existing = missionGroups(line).filter(group => !group.legacy)
    const chosen: GameMissionPattern = pattern
      ?? (existing.some(group => group.pattern === 'OMNIBUS') ? (existing.some(group => group.pattern === 'SEMI_DIRECT') ? 'DIRECT' : 'SEMI_DIRECT') : 'OMNIBUS')
    const route = defaultMissionRoute(line)
    if (route.length < 2) return null
    const baseHeadway = existing.length
      ? snapHeadway(Math.min(...existing.map(group => group.headwayMinutes ?? 15)) * 1.5)
      : suggestedHeadway(line)
    const created = createMissionGroup(line, { routeStationIds: route, pattern: chosen, headwayMinutes: baseHeadway }, importance(line))
    if (!created.length) return null
    schedule.missions.push(...created)
    schedule.mode = 'TIMETABLE'
    staggerMissionGroups(line)
    await persist(line)
    return created[0]!.groupId ?? null
  }

  async function setPattern(lineId: string, groupId: string, pattern: GameMissionPattern) {
    const line = findLine(lineId)
    if (!line) return false
    const missions = groupMissions(line, groupId)
    if (!missions.length) return false
    const forward = missions[0]!
    const stops = proposeMissionStops(forward.routeStationIds, pattern, importance(line))
    for (const mission of missions) {
      mission.pattern = pattern
      mission.stopStationIds = mission.routeStationIds.filter(id => stops.includes(id))
    }
    refreshMissionGroup(line, groupId)
    await persist(line)
    return true
  }

  async function setHeadway(lineId: string, groupId: string, headwayMinutes: number) {
    const line = findLine(lineId)
    if (!line) return false
    const missions = groupMissions(line, groupId)
    if (!missions.length) return false
    for (const mission of missions) mission.headwayMinutes = Math.max(2, Math.min(120, Math.round(headwayMinutes)))
    refreshMissionGroup(line, groupId)
    staggerMissionGroups(line)
    await persist(line)
    return true
  }

  async function setPeakBoost(lineId: string, groupId: string, enabled: boolean) {
    const line = findLine(lineId)
    if (!line) return false
    const missions = groupMissions(line, groupId)
    if (!missions.length) return false
    for (const mission of missions) {
      if (enabled) mission.peakBoost = true
      else delete mission.peakBoost
    }
    refreshMissionGroup(line, groupId)
    staggerMissionGroups(line)
    await persist(line)
    return true
  }

  async function setRoute(lineId: string, groupId: string, routeStationIds: string[]) {
    const line = findLine(lineId)
    if (!line || routeStationIds.length < 2) return false
    const missions = groupMissions(line, groupId)
    if (!missions.length) return false
    const pattern = missions[0]!.pattern ?? 'CUSTOM'
    const previous = new Set(missions[0]!.stopStationIds)
    const stops = pattern === 'CUSTOM'
      ? routeStationIds.filter((id, index) => index === 0 || index === routeStationIds.length - 1 || previous.has(id))
      : proposeMissionStops(routeStationIds, pattern, importance(line))
    const routes = [routeStationIds, [...routeStationIds].reverse()]
    missions.forEach((mission, index) => {
      const route = routes[index] ?? routes[0]!
      mission.routeStationIds = [...route]
      mission.stopStationIds = route.filter(id => stops.includes(id))
    })
    refreshMissionGroup(line, groupId)
    await persist(line)
    return true
  }

  /** Ajoute ou retire un arrêt intermédiaire, dans les deux sens. */
  async function toggleStop(lineId: string, groupId: string, stationId: string) {
    const line = findLine(lineId)
    if (!line) return false
    const missions = groupMissions(line, groupId)
    const forward = missions[0]
    if (!forward) return false
    const index = forward.routeStationIds.indexOf(stationId)
    if (index <= 0 || index >= forward.routeStationIds.length - 1) return false
    const serve = !forward.stopStationIds.includes(stationId)
    for (const mission of missions) {
      const stops = new Set(mission.stopStationIds)
      if (serve) stops.add(stationId)
      else stops.delete(stationId)
      mission.stopStationIds = mission.routeStationIds.filter(id => stops.has(id))
      mission.pattern = mission.stopStationIds.length === mission.routeStationIds.length ? 'OMNIBUS' : 'CUSTOM'
    }
    refreshMissionGroup(line, groupId)
    await persist(line)
    return true
  }

  async function setEnabled(lineId: string, groupId: string, enabled: boolean) {
    const line = findLine(lineId)
    if (!line) return false
    const missions = groupMissions(line, groupId)
    if (!missions.length) return false
    for (const mission of missions) mission.enabled = enabled
    staggerMissionGroups(line)
    await persist(line)
    return true
  }

  async function removeGroup(lineId: string, groupId: string) {
    const line = findLine(lineId)
    if (!line) return false
    const schedule = ensureSchedule(line)
    const before = schedule.missions.length
    schedule.missions = schedule.missions.filter(mission => (mission.groupId || mission.id) !== groupId)
    if (schedule.missions.length === before) return false
    if (!schedule.missions.length) schedule.mode = 'FREQUENCY'
    staggerMissionGroups(line)
    await persist(line)
    return true
  }

  /** Une grille experte retouchée à la main repasse sur une fréquence simple. */
  async function restoreFrequency(lineId: string, groupId: string, headwayMinutes: number) {
    return await setHeadway(lineId, groupId, headwayMinutes)
  }

  return {
    importance,
    groups,
    stats,
    enable,
    disable,
    addGroup,
    setPattern,
    setHeadway,
    setPeakBoost,
    setRoute,
    toggleStop,
    setEnabled,
    removeGroup,
    restoreFrequency,
  }
}
