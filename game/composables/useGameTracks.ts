import { trackReportForLine } from '../engine/infrastructure/trackLoad'
import { isLineTerminus, platformCost, PLATFORM_MAX, PLATFORM_MIN, segmentTracks, stationPlatforms, trackChangeCost } from '../engine/infrastructure/tracks'
import { applyInfrastructureLevel, calculateInfrastructureUpgradeCost, infrastructureSegmentState } from '../engine/infrastructure'
import { applyInfrastructureUpgradeCost } from '../engine/economy'
import { findLineStation } from '../engine/network/geometry'
import { getLineAllStations } from '../engine/network/geometry'
import type { GameInfrastructureUpgradeKey, GameLine, GameTrackCount } from '../types/network'
import { useMetropoleGame } from './useMetropoleGame'

/**
 * Lot 3 — voies et quais : changer le nombre de voies d'un tronçon, ajouter
 * des quais à une gare, moderniser la vitesse ou la fiabilité.
 */
export function useGameTracks() {
  const game = useMetropoleGame()

  function findLine(lineId: string) {
    return game.state.value.save?.data.network.lines.find(line => line.id === lineId) ?? null
  }

  function report(line: GameLine) {
    return trackReportForLine(line)
  }

  async function setTracks(lineId: string, fromStationId: string, toStationId: string, tracks: GameTrackCount) {
    const save = game.state.value.save
    const line = findLine(lineId)
    if (!save || !line) return false
    const current = segmentTracks(line, fromStationId, toStationId)
    if (current === tracks) return true
    const cost = trackChangeCost(line, fromStationId, toStationId, tracks)
    const from = findLineStation(line, fromStationId)
    const to = findLineStation(line, toStationId)
    if (!from || !to) return false
    if (cost > 0) {
      const label = tracks === 4 ? 'Quatre voies' : tracks === 2 ? 'Double voie' : 'Voie unique'
      const transaction = applyInfrastructureUpgradeCost(save.data.economy, line, cost, `${label} · ${from.name} ↔ ${to.name}`)
      if (!transaction) throw new Error('Trésorerie insuffisante pour ces travaux.')
    }
    const segments = line.infrastructureSegments ?? []
    const existing = segments.find(item => (item.fromStationId === fromStationId && item.toStationId === toStationId) || (item.fromStationId === toStationId && item.toStationId === fromStationId))
    if (existing) {
      if (tracks === 2) delete existing.tracks
      else existing.tracks = tracks
    }
    else {
      segments.push({ fromStationId, toStationId, capacityLevel: 0, speedLevel: 0, reliabilityLevel: 0, ...(tracks === 2 ? {} : { tracks }) })
    }
    line.infrastructureSegments = segments
    line.updatedAt = new Date().toISOString()
    await game.persistCurrentGame()
    return true
  }

  /** Quais d'une gare. Une gare partagée par plusieurs lignes garde les mêmes quais partout. */
  async function setPlatforms(lineId: string, stationId: string, platforms: number) {
    const save = game.state.value.save
    const line = findLine(lineId)
    const station = line ? findLineStation(line, stationId) : null
    if (!save || !line || !station) return false
    const target = Math.max(PLATFORM_MIN, Math.min(PLATFORM_MAX, Math.round(platforms)))
    const current = stationPlatforms(station, isLineTerminus(line, stationId))
    if (target === current) return true
    if (target > current) {
      const transaction = applyInfrastructureUpgradeCost(save.data.economy, line, platformCost(line) * (target - current), `${target - current} quai${target - current > 1 ? 's' : ''} · ${station.name}`)
      if (!transaction) throw new Error('Trésorerie insuffisante pour ces travaux.')
    }
    const shared = station.sharedStationId ?? station.id
    for (const candidate of save.data.network.lines) {
      for (const copy of getLineAllStations(candidate)) {
        if (copy.id === station.id || (copy.sharedStationId ?? copy.id) === shared) copy.platforms = target
      }
    }
    line.updatedAt = new Date().toISOString()
    await game.persistCurrentGame()
    return true
  }

  /** Autres lignes qui utilisent physiquement la même gare. */
  function sharingLineCount(lineId: string, station: { id: string; sharedStationId?: string }) {
    const shared = station.sharedStationId
    if (!shared) return 0
    return (game.state.value.save?.data.network.lines ?? []).filter(candidate => candidate.id !== lineId && getLineAllStations(candidate).some(copy => copy.sharedStationId === shared)).length
  }

  function upgradeCost(line: GameLine, fromStationId: string, toStationId: string, key: GameInfrastructureUpgradeKey) {
    return calculateInfrastructureUpgradeCost(line, fromStationId, toStationId, key)
  }

  async function upgrade(lineId: string, fromStationId: string, toStationId: string, key: GameInfrastructureUpgradeKey) {
    const save = game.state.value.save
    const line = findLine(lineId)
    if (!save || !line) return false
    const segment = infrastructureSegmentState(line, fromStationId, toStationId)
    if (!segment) return false
    const cost = calculateInfrastructureUpgradeCost(line, fromStationId, toStationId, key)
    if (cost <= 0) return false
    const transaction = applyInfrastructureUpgradeCost(save.data.economy, line, cost, `${key === 'speed' ? 'Vitesse' : 'Fiabilité'} · ${segment.fromStationName} ↔ ${segment.toStationName}`)
    if (!transaction) throw new Error('Trésorerie insuffisante pour ces travaux.')
    applyInfrastructureLevel(line, fromStationId, toStationId, key)
    line.updatedAt = new Date().toISOString()
    await game.persistCurrentGame()
    return true
  }

  return { report, setTracks, setPlatforms, sharingLineCount, upgradeCost, upgrade, trackChangeCost, platformCost, segmentTracks, stationPlatforms }
}
