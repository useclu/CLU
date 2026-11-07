/**
 * Mode carrière — l'étude d'opportunité du « bureau d'études ».
 *
 * Avant de fixer un objectif de voyageurs, on trace un réseau de référence
 * crédible dans la vraie ville du contrat : des lignes droites qui passent par
 * les secteurs les plus peuplés, dans le budget du contrat (travaux + matériel).
 * Ce réseau est simulé avec le même moteur que la partie. L'objectif demandé
 * au joueur est une part de ce potentiel : il est donc toujours atteignable
 * avec un réseau sensé, et jamais « 40 000 voyageurs dans une ville de 100 000 ».
 */
import { calculateLineProjectCost } from '../economy'
import { createGameLine, createGameStation } from '../network'
import { calculateRequiredVehiclesForService, calculateVehiclePurchaseCost } from '../rollingStock'
import { simulateNetworkDay } from '../simulation'
import { municipalityContainsPoint } from '../territory'
import type { GameCareerPotential, GameCareerPotentialLine, GameCareerThemeId } from '../../types/career'
import type { GameLine, GameTransportMode } from '../../types/network'
import type { GameMunicipality } from '../../types/territory'

/** Part du budget du contrat que le réseau de référence s'autorise (le reste : exploitation, imprévus). */
export const CAREER_POTENTIAL_BUDGET_SHARE = 0.6

interface LineShape {
  /** Interstation moyenne, en km. */
  spacingKm: number
  minKm: number
  maxKm: number
}

const SHAPES: Partial<Record<GameTransportMode, LineShape>> = {
  METRO: { spacingKm: 0.95, minKm: 4, maxKm: 13 },
  TRAM: { spacingKm: 0.55, minKm: 4, maxKm: 12 },
  BUS: { spacingKm: 0.42, minKm: 3, maxKm: 10 },
  BRT: { spacingKm: 0.65, minKm: 4, maxKm: 12 },
  RER: { spacingKm: 2.6, minKm: 12, maxKm: 40 },
  TRAIN: { spacingKm: 4, minKm: 18, maxKm: 55 },
  TER: { spacingKm: 6, minKm: 25, maxKm: 75 },
  CAR: { spacingKm: 2.5, minKm: 12, maxKm: 40 },
  CABLE: { spacingKm: 0.9, minKm: 1.5, maxKm: 4 },
  FERRY: { spacingKm: 1.6, minKm: 3, maxKm: 9 },
}

/** Lignes que le bureau d'études propose, par ordre de priorité, selon la mission. */
const THEME_PLANS: Record<GameCareerThemeId, GameTransportMode[]> = {
  BUS_NETWORK: ['BUS', 'BUS', 'BRT', 'BUS', 'BUS', 'BUS'],
  TRAM_LINE: ['TRAM', 'TRAM', 'BUS', 'TRAM', 'BUS'],
  METRO_NETWORK: ['METRO', 'METRO', 'TRAM', 'BUS', 'METRO'],
  MESHED_NETWORK: ['METRO', 'TRAM', 'TRAM', 'BUS', 'BUS', 'BRT', 'TRAM'],
  RER_MISSIONS: ['RER', 'RER', 'TRAM', 'BUS', 'RER'],
  REGIONAL_RAIL: ['TER', 'TER', 'TRAIN', 'CAR', 'TER'],
  BUDGET_RECOVERY: ['TRAM', 'BUS', 'BUS', 'BRT'],
  SERVICE_QUALITY: ['TRAM', 'BUS', 'BUS', 'TRAM'],
  WATER_AND_CABLE: ['CABLE', 'FERRY', 'TRAM', 'BUS', 'BUS'],
  GRAND_PROJECT: ['METRO', 'RER', 'TRAM', 'METRO', 'BUS', 'RER', 'TRAM'],
}

interface Cell {
  municipality: GameMunicipality
  x: number
  y: number
  areaKm2: number
}

function kmScale(latitude: number) {
  return { x: 111.32 * Math.max(.18, Math.cos(latitude * Math.PI / 180)), y: 111.32 }
}

function ringCentroid(ring: Array<[number, number]>) {
  let area = 0
  let cx = 0
  let cy = 0
  for (let index = 0; index + 1 < ring.length; index += 1) {
    const [x0, y0] = ring[index]!
    const [x1, y1] = ring[index + 1]!
    const cross = x0 * y1 - x1 * y0
    area += cross
    cx += (x0 + x1) * cross
    cy += (y0 + y1) * cross
  }
  if (Math.abs(area) < 1e-12) {
    const first = ring[0] ?? [0, 0]
    return { lon: first[0], lat: first[1], area: 0 }
  }
  return { lon: cx / (3 * area), lat: cy / (3 * area), area: Math.abs(area) / 2 }
}

function municipalityCells(municipalities: GameMunicipality[], origin: { lon: number; lat: number }) {
  const scale = kmScale(origin.lat)
  const cells: Cell[] = []
  for (const municipality of municipalities) {
    const rings = municipality.geometry.type === 'Polygon'
      ? [municipality.geometry.coordinates[0]]
      : municipality.geometry.coordinates.map(polygon => polygon[0])
    let best: { lon: number; lat: number; area: number } | null = null
    let total = 0
    for (const ring of rings) {
      if (!ring || ring.length < 4) continue
      const centroid = ringCentroid(ring as Array<[number, number]>)
      total += centroid.area
      if (!best || centroid.area > best.area) best = centroid
    }
    if (!best) continue
    cells.push({
      municipality,
      x: (best.lon - origin.lon) * scale.x,
      y: (best.lat - origin.lat) * scale.y,
      areaKm2: Math.max(.05, total * scale.x * scale.y),
    })
  }
  return { cells, scale }
}

export interface CareerPotentialInput {
  municipalities: GameMunicipality[]
  center: { longitude: number; latitude: number }
  allowedModes: GameTransportMode[]
  theme: GameCareerThemeId
  capital: number
}

/**
 * Le réseau de référence et sa fréquentation simulée. Déterministe : mêmes
 * communes, même budget, mêmes modes, même résultat.
 */
export function estimateCareerPotential(input: CareerPotentialInput): GameCareerPotential {
  const origin = { lon: input.center.longitude, lat: input.center.latitude }
  const { cells, scale } = municipalityCells(input.municipalities, origin)
  const budget = Math.max(0, input.capital * CAREER_POTENTIAL_BUDGET_SHARE)
  const plan = THEME_PLANS[input.theme].filter(mode => input.allowedModes.includes(mode) && SHAPES[mode])
  const fallback: GameTransportMode[] = (['TRAM', 'BUS', 'METRO', 'BRT'] as GameTransportMode[]).filter(mode => input.allowedModes.includes(mode))
  const modes = plan.length ? plan : fallback

  const toLonLat = (x: number, y: number) => ({ longitude: origin.lon + x / scale.x, latitude: origin.lat + y / scale.y })
  const cellAt = (x: number, y: number) => {
    const point = toLonLat(x, y)
    return cells.find(cell => municipalityContainsPoint(cell.municipality, point.longitude, point.latitude)) ?? null
  }
  // Secteurs déjà desservis par le réseau de référence (avec le nombre de lignes).
  const served = new Map<string, number>()
  const lines: GameLine[] = []
  const planned: GameCareerPotentialLine[] = []
  let spent = 0

  const directions = Array.from({ length: 12 }, (_, index) => (index * Math.PI) / 12)
  for (const mode of modes) {
    const shape = SHAPES[mode]!
    // Point de départ : le secteur le plus peuplé encore peu desservi, près du centre.
    const startCandidates = cells
      .map(cell => {
        const distance = Math.hypot(cell.x, cell.y)
        const reuse = served.get(cell.municipality.code) ?? 0
        return { cell, score: cell.municipality.population / Math.max(1, cell.areaKm2) ** .35 / (1 + distance / 12) / (1 + reuse * 1.6) }
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, 6)
    let best: { stations: Array<{ x: number; y: number }>; codes: string[]; score: number } | null = null
    for (const { cell } of startCandidates) {
      for (const angle of directions) {
        const ux = Math.cos(angle)
        const uy = Math.sin(angle)
        // On s'étend des deux côtés tant qu'on traverse des secteurs habités.
        const half = shape.maxKm / 2
        const samples: Array<{ x: number; y: number; cell: Cell | null; t: number }> = []
        for (let t = -half; t <= half + 1e-6; t += shape.spacingKm) {
          const x = cell.x + ux * t
          const y = cell.y + uy * t
          samples.push({ x, y, cell: cellAt(x, y), t })
        }
        // Garde le plus long tronçon continu de secteurs habités autour du départ.
        const middle = samples.reduce((bestIndex, sample, index) => Math.abs(sample.t) < Math.abs(samples[bestIndex]!.t) ? index : bestIndex, 0)
        let from = middle
        let to = middle
        while (from > 0 && samples[from - 1]!.cell) from -= 1
        while (to < samples.length - 1 && samples[to + 1]!.cell) to += 1
        const run = samples.slice(from, to + 1).filter(sample => sample.cell)
        if (run.length < 2 || (run.length - 1) * shape.spacingKm < shape.minKm * .6) continue
        const seen = new Map<string, number>()
        for (const sample of run) seen.set(sample.cell!.municipality.code, (seen.get(sample.cell!.municipality.code) ?? 0) + 1)
        let population = 0
        for (const [code, count] of seen) {
          const municipality = cells.find(item => item.municipality.code === code)!.municipality
          const reuse = served.get(code) ?? 0
          population += municipality.population * Math.min(1.8, 1 + (count - 1) * .14) / (1 + reuse * .9)
        }
        const score = population / Math.max(1, run.length) ** .15
        if (!best || score > best.score) best = { stations: run.map(sample => ({ x: sample.x, y: sample.y })), codes: [...seen.keys()], score }
      }
    }
    if (!best) continue

    // Ligne réelle, coûtée avec les vraies règles du jeu, raccourcie si le budget manque.
    let stations = best.stations
    let line: GameLine | null = null
    let cost = 0
    while (stations.length >= 2) {
      const candidate = createGameLine(lines.length, mode)
      candidate.stations = stations.map((point, index) => {
        const lonLat = toLonLat(point.x, point.y)
        return createGameStation(index, lonLat.longitude, lonLat.latitude)
      })
      const vehicles = calculateRequiredVehiclesForService(candidate)
      candidate.vehicleCount = vehicles
      const lineCost = calculateLineProjectCost(candidate) + calculateVehiclePurchaseCost(mode, vehicles, candidate.rollingStockModelId)
      if (spent + lineCost <= budget) { line = candidate; cost = lineCost; break }
      // Trop cher : on retire une station à l'extrémité la moins peuplée.
      const firstCell = cellAt(stations[0]!.x, stations[0]!.y)
      const lastCell = cellAt(stations.at(-1)!.x, stations.at(-1)!.y)
      stations = (firstCell?.municipality.population ?? 0) < (lastCell?.municipality.population ?? 0) ? stations.slice(1) : stations.slice(0, -1)
      if ((stations.length - 1) * shape.spacingKm < shape.minKm * .5) break
    }
    if (!line) continue
    line.status = 'OPERATIONAL'
    line.name = `Référence ${lines.length + 1}`
    spent += cost
    lines.push(line)
    for (const station of line.stations) {
      const cell = cellAt((station.longitude - origin.lon) * scale.x, (station.latitude - origin.lat) * scale.y)
      if (cell) served.set(cell.municipality.code, (served.get(cell.municipality.code) ?? 0) + 1)
    }
    planned.push({
      mode,
      stations: line.stations.length,
      lengthKm: Math.round((line.stations.length - 1) * shape.spacingKm * 10) / 10,
      cost: Math.round(cost),
      passengers: 0,
      through: [...new Set(line.stations.map(station => cellAt((station.longitude - origin.lon) * scale.x, (station.latitude - origin.lat) * scale.y)?.municipality.name).filter((name): name is string => Boolean(name)))].slice(0, 4),
    })
  }

  let passengers = 0
  if (lines.length) {
    const network = { lines, walkingTransfers: [], depots: [] }
    const report = simulateNetworkDay(network, 2, null, input.municipalities, true)
    passengers = Math.round(report.passengers)
    report.lines.forEach((lineReport, index) => { if (planned[index]) planned[index]!.passengers = Math.round(lineReport.passengers) })
  }
  const servedCodes = [...served.keys()]
  const populationServed = servedCodes.reduce((sum, code) => sum + (cells.find(cell => cell.municipality.code === code)?.municipality.population ?? 0), 0)
  return {
    version: 1,
    passengers,
    stations: lines.reduce((sum, line) => sum + line.stations.length, 0),
    municipalities: servedCodes.length,
    lines: planned,
    budget: Math.round(budget),
    spent: Math.round(spent),
    population: input.municipalities.reduce((sum, municipality) => sum + municipality.population, 0),
    populationServed,
  }
}
