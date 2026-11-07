/**
 * Vue cinématique : un temps de démonstration purement visuel.
 * Les véhicules présentés parcourent les vraies géométries du réseau, marquent
 * des arrêts, puis repartent. Aucun horaire ni aucune donnée de partie n'est modifié.
 */
import type { GameLine, GameStation } from '../../types/network'
import { getLineServiceRoutes } from '../network/geometry'
import { getSegmentCoordinates } from '../network/pathGeometry'

export type CinemaPoint = [number, number]

interface CinemaLeg {
  points: CinemaPoint[]
  distances: number[]
  length: number
  travelSeconds: number
  dwellSeconds: number
  stop: CinemaStop
}

export interface CinemaStop {
  id: string
  name: string
  point: CinemaPoint
}

export interface CinemaRoute {
  id: string
  lineId: string
  name: string
  color: string
  mode: string
  legs: CinemaLeg[]
  stops: CinemaStop[]
  bounds: [CinemaPoint, CinemaPoint]
  totalSeconds: number
  /** Nombre de rames présentées sur cette ligne (aller et retour). */
  count: number
  /** Cumulated geometry lengths, calculated once rather than for every frame. */
  pathEnds: number[]
  pathMeters: number
}

export interface CinemaCar {
  point: CinemaPoint
  heading: number
  lengthMeters: number
}

export interface CinemaVehicle {
  id: string
  lineId: string
  color: string
  mode: string
  point: CinemaPoint
  heading: number
  stopped: boolean
  nextStop: CinemaStop
  metersToStop: number
  lengthMeters: number
  widthMeters: number
  /** Each car follows its own tangent on the actual polyline. */
  cars: CinemaCar[]
  /** True when moving back towards the first terminus. */
  returning: boolean
  /** Front position in metres along the round-trip track geometry. */
  pathAtFront: number
}

const RAIL_MODES = new Set(['METRO', 'TRAM', 'RER', 'TRAIN', 'TER', 'TGV'])
const SPEEDS: Record<string, number> = {
  METRO: 14, TRAM: 10, RER: 21, TRAIN: 23, TER: 23, TGV: 32,
  BUS: 8, BRT: 10, CAR: 12, CABLE: 5, FERRY: 8,
}
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))

function distanceMeters(a: CinemaPoint, b: CinemaPoint) {
  const lat = (a[1] + b[1]) * Math.PI / 360
  return Math.hypot((a[0] - b[0]) * 111_320 * Math.cos(lat), (a[1] - b[1]) * 111_195)
}

/** Ramer-Douglas-Peucker: preserves real bends rather than skipping every Nth vertex. */
export function cinemaSimplifyTrack(raw: CinemaPoint[], maxPoints = 240): CinemaPoint[] {
  if (raw.length <= 2) return raw.map(point => [point[0], point[1]])
  const latitude = raw.reduce((sum, point) => sum + point[1], 0) / raw.length
  const scaleX = 111_320 * Math.max(.15, Math.cos(latitude * Math.PI / 180))
  const scaleY = 111_195
  const xy = raw.map(point => [(point[0] - raw[0]![0]) * scaleX, (point[1] - raw[0]![1]) * scaleY] as const)
  function simplify(tolerance: number) {
    const marked = new Uint8Array(raw.length)
    marked[0] = 1
    marked[marked.length - 1] = 1
    const stack: Array<[number, number]> = [[0, raw.length - 1]]
    const toleranceSquared = tolerance * tolerance
    while (stack.length) {
      const [first, last] = stack.pop()!
      const a = xy[first]!
      const b = xy[last]!
      const dx = b[0] - a[0]
      const dy = b[1] - a[1]
      const denom = dx * dx + dy * dy
      let largest = -1
      let index = -1
      for (let k = first + 1; k < last; k++) {
        const v = xy[k]!
        const t = denom ? clamp(((v[0] - a[0]) * dx + (v[1] - a[1]) * dy) / denom, 0, 1) : 0
        const deviation = (v[0] - a[0] - t * dx) ** 2 + (v[1] - a[1] - t * dy) ** 2
        if (deviation > largest) { largest = deviation; index = k }
      }
      if (index > first && largest > toleranceSquared) {
        marked[index] = 1
        stack.push([first, index], [index, last])
      }
    }
    return raw.filter((_, index) => marked[index] === 1).map(point => [point[0], point[1]] as CinemaPoint)
  }
  let tolerance = 1.4
  let result = simplify(tolerance)
  for (let i = 0; i < 14 && result.length > maxPoints; i++) {
    tolerance *= 1.6
    result = simplify(tolerance)
  }
  return result
}

function legGeometry(line: GameLine, from: GameStation, to: GameStation): CinemaLeg | null {
  const raw = getSegmentCoordinates(line, from, to) ?? [
    [from.longitude, from.latitude] as CinemaPoint,
    [to.longitude, to.latitude] as CinemaPoint,
  ]
  const points = cinemaSimplifyTrack(raw)
  if (points.length < 2) return null
  const distances = [0]
  for (let i = 1; i < points.length; i++) {
    distances.push(distances[i - 1]! + distanceMeters(points[i - 1]!, points[i]!))
  }
  const length = distances[distances.length - 1]!
  if (length < 4) return null
  return {
    points, distances, length,
    // Demonstration time-lapse: the save, economic clock and real departures stay untouched.
    travelSeconds: clamp(length / ((SPEEDS[line.mode] ?? 11) * 3.5), 2.8, 15),
    dwellSeconds: 1.6 + Math.min(1, length / 6_000),
    stop: { id: to.id, name: to.name, point: [to.longitude, to.latitude] },
  }
}

export function buildCinemaRoutes(lines: GameLine[]): CinemaRoute[] {
  const operational = lines.filter(line => line.status === 'OPERATIONAL')
    .sort((a, b) => Number(RAIL_MODES.has(b.mode)) - Number(RAIL_MODES.has(a.mode)))
  const routes: CinemaRoute[] = []
  for (const line of operational.slice(0, 36)) {
    // Un parcours de service par ligne et une branche éventuelle en alternance.
    const services = getLineServiceRoutes(line)
    for (const [index, stations] of services.slice(0, routes.length < 12 ? 2 : 1).entries()) {
      if (stations.length < 2) continue
      const forward: CinemaLeg[] = []
      for (let i = 1; i < stations.length; i++) {
        const leg = legGeometry(line, stations[i - 1]!, stations[i]!)
        if (leg) forward.push(leg)
      }
      if (!forward.length) continue
      const backward = [...forward].reverse().map((leg, reversedIndex) => {
        const origin = stations[stations.length - reversedIndex - 2]!
        return {
          ...leg,
          points: [...leg.points].reverse(),
          distances: leg.distances.map(distance => leg.length - distance).reverse(),
          stop: { id: origin.id, name: origin.name, point: [origin.longitude, origin.latitude] as CinemaPoint },
        }
      })
      const legs = [...forward, ...backward]
      // Courte pause au terminus en plus des arrêts intermédiaires.
      legs[forward.length - 1]!.dwellSeconds += 2.5
      legs[legs.length - 1]!.dwellSeconds += 2.5
      const coords = stations.map(station => [station.longitude, station.latitude] as CinemaPoint)
      const stops = stations.map(station => ({
        id: station.id, name: station.name, point: [station.longitude, station.latitude] as CinemaPoint,
      }))
      const lngs = coords.map(point => point[0])
      const lats = coords.map(point => point[1])
      const pathEnds: number[] = []
      let pathMeters = 0
      for (const leg of legs) { pathMeters += leg.length; pathEnds.push(pathMeters) }
      routes.push({
        id: `${line.id}:${index}`,
        lineId: line.id,
        name: line.name,
        color: /^#[0-9a-f]{6}$/i.test(line.color) ? line.color : '#5bdae5',
        mode: line.mode,
        legs,
        stops,
        bounds: [[Math.min(...lngs), Math.min(...lats)], [Math.max(...lngs), Math.max(...lats)]],
        totalSeconds: legs.reduce((sum, leg) => sum + leg.travelSeconds + leg.dwellSeconds, 0),
        count: RAIL_MODES.has(line.mode) ? 3 : 2,
        pathEnds,
        pathMeters,
      })
      if (routes.length >= 48) break
    }
    if (routes.length >= 48) break
  }
  return routes
}

function samplePointOnLeg(leg: CinemaLeg, distance: number): CinemaPoint {
  const d = clamp(distance, 0, leg.length)
  let low = 1
  let high = leg.distances.length - 1
  while (low < high) {
    const middle = (low + high) >> 1
    if (leg.distances[middle]! < d) low = middle + 1
    else high = middle
  }
  const a = leg.points[low - 1]!
  const b = leg.points[low]!
  const length = Math.max(.0001, leg.distances[low]! - leg.distances[low - 1]!)
  const t = clamp((d - leg.distances[low - 1]!) / length, 0, 1)
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
}

function sampleLeg(leg: CinemaLeg, distance: number): { point: CinemaPoint; heading: number } {
  const point = samplePointOnLeg(leg, distance)
  // Look across 8 m of track to remove abrupt heading jumps at individual nodes.
  const before = samplePointOnLeg(leg, Math.max(0, distance - 4))
  const after = samplePointOnLeg(leg, Math.min(leg.length, distance + 4))
  const dx = (after[0] - before[0]) * Math.cos(point[1] * Math.PI / 180)
  const dy = after[1] - before[1]
  return { point, heading: Math.atan2(dx, dy) * 180 / Math.PI }
}

/** Sample a spot behind the vehicle's front, including across curved station approaches. */
export function sampleCinemaPath(route: CinemaRoute, meters: number) {
  if (!route.legs.length || route.pathMeters <= 0) return { point: [0, 0] as CinemaPoint, heading: 0 }
  const position = ((meters % route.pathMeters) + route.pathMeters) % route.pathMeters
  let low = 0
  let high = route.pathEnds.length - 1
  while (low < high) {
    const middle = (low + high) >> 1
    if (route.pathEnds[middle]! < position) low = middle + 1
    else high = middle
  }
  const previous = low ? route.pathEnds[low - 1]! : 0
  return sampleLeg(route.legs[low]!, position - previous)
}

export function sampleCinemaVehicle(route: CinemaRoute, seconds: number, index: number): CinemaVehicle {
  const phaseOffset = index * route.totalSeconds / route.count
  let remaining = ((seconds + phaseOffset) % route.totalSeconds + route.totalSeconds) % route.totalSeconds
  let leg = route.legs[0]!
  let legIndex = 0
  let distance = 0
  let stopped = false
  for (let i = 0; i < route.legs.length; i++) {
    const candidate = route.legs[i]!
    leg = candidate
    legIndex = i
    if (remaining <= candidate.travelSeconds) {
      // A gentle launch and an actual braking phase at each platform.
      const t = clamp(remaining / candidate.travelSeconds, 0, 1)
      distance = candidate.length * (.5 - .5 * Math.cos(Math.PI * t))
      break
    }
    remaining -= candidate.travelSeconds
    if (remaining <= candidate.dwellSeconds) {
      distance = candidate.length
      stopped = true
      break
    }
    remaining -= candidate.dwellSeconds
  }
  const position = (legIndex ? route.pathEnds[legIndex - 1]! : 0) + distance
  const sampled = sampleLeg(leg, distance)
  const rail = RAIL_MODES.has(route.mode)
  const lengthMeters = rail ? route.mode === 'TRAM' ? 39 : ['TGV', 'TER', 'TRAIN'].includes(route.mode) ? 80 : 64 : 13
  const widthMeters = rail ? 3.1 : 2.6
  const carCount = rail ? route.mode === 'TRAM' ? 3 : 4 : 1
  const gap = rail ? 1.1 : 0
  const carLength = (lengthMeters - gap * (carCount - 1)) / carCount
  const cars: CinemaCar[] = []
  for (let i = 0; i < carCount; i++) {
    const behindHead = carLength * (i + .5) + i * gap
    const car = sampleCinemaPath(route, position - behindHead)
    // A train changing direction at a terminus should keep facing its travel direction.
    const delta = ((car.heading - sampled.heading + 540) % 360) - 180
    cars.push({ point: car.point, heading: Math.abs(delta) > 100 ? car.heading + 180 : car.heading, lengthMeters: carLength })
  }
  return {
    id: `${route.id}:vehicle:${index}`,
    lineId: route.lineId, color: route.color, mode: route.mode,
    point: sampled.point, heading: sampled.heading, stopped,
    nextStop: leg.stop,
    metersToStop: stopped ? 0 : leg.length - distance,
    lengthMeters, widthMeters, cars,
    returning: legIndex >= route.legs.length / 2,
    pathAtFront: position,
  }
}

function vehicleRectangle(point: CinemaPoint, heading: number, lengthMeters: number, widthMeters: number): CinemaPoint[] {
  const rad = heading * Math.PI / 180
  const forward: CinemaPoint = [Math.sin(rad), Math.cos(rad)]
  const right: CinemaPoint = [forward[1], -forward[0]]
  const latScale = 111_195
  const lngScale = Math.max(15_000, 111_320 * Math.cos(point[1] * Math.PI / 180))
  const corners: Array<[number, number]> = [
    [-lengthMeters / 2, -widthMeters / 2], [lengthMeters / 2, -widthMeters / 2],
    [lengthMeters / 2, widthMeters / 2], [-lengthMeters / 2, widthMeters / 2],
    [-lengthMeters / 2, -widthMeters / 2],
  ]
  return corners.map(([along, lateral]) => [
    point[0] + (forward[0] * along + right[0] * lateral) / lngScale,
    point[1] + (forward[1] * along + right[1] * lateral) / latScale,
  ])
}

/** Each coach has its own position and heading on the actual route geometry. */
export function cinemaVehicleCars(vehicle: CinemaVehicle): CinemaPoint[][] {
  return vehicle.cars.map(car => vehicleRectangle(car.point, car.heading, car.lengthMeters, vehicle.widthMeters))
}

export function cinemaVehiclePolygon(vehicle: CinemaVehicle): CinemaPoint[] {
  // Used as a simplified symbol when separate coaches are not needed.
  return vehicleRectangle(vehicle.point, vehicle.heading, vehicle.lengthMeters, vehicle.widthMeters)
}

/** Separate front/rear headlamps oriented along the first and last coaches. */
export function cinemaVehicleLamps(vehicle: CinemaVehicle): Array<{ point: CinemaPoint; rear: boolean }> {
  const lamps: Array<{ point: CinemaPoint; rear: boolean }> = []
  for (const rear of [false, true]) {
    const car = rear ? vehicle.cars[vehicle.cars.length - 1] : vehicle.cars[0]
    if (!car) continue
    const rad = car.heading * Math.PI / 180
    const forward: CinemaPoint = [Math.sin(rad), Math.cos(rad)]
    const right: CinemaPoint = [forward[1], -forward[0]]
    const lngScale = Math.max(15_000, 111_320 * Math.cos(car.point[1] * Math.PI / 180))
    for (const side of [-1, 1]) {
      const along = (rear ? -1 : 1) * (car.lengthMeters / 2 - .4)
      const lateral = side * (vehicle.widthMeters * .32)
      lamps.push({
        rear,
        point: [
          car.point[0] + (forward[0] * along + right[0] * lateral) / lngScale,
          car.point[1] + (forward[1] * along + right[1] * lateral) / 111_195,
        ],
      })
    }
  }
  return lamps
}

export const CINEMA_INTRO_SECONDS = 10
export const CINEMA_SCENE_SECONDS = 28

export function cinemaSmoothStep(value: number): number {
  const t = clamp(value, 0, 1)
  return t * t * (3 - 2 * t)
}

/** Plan de montage déterministe V5. La transition noire cache le changement de décor. */
export function cinemaSceneAt(seconds: number, routeCount: number): {
  intro: boolean
  sequence: number
  routeIndex: number
  age: number
  curtain: number
} {
  const time = Math.max(0, seconds)
  if (time < CINEMA_INTRO_SECONDS || !routeCount) {
    const fade = routeCount ? cinemaSmoothStep((time - CINEMA_INTRO_SECONDS + .75) / .75) : 0
    return { intro: true, sequence: -1, routeIndex: 0, age: time, curtain: fade }
  }
  const elapsed = time - CINEMA_INTRO_SECONDS
  const sequence = Math.floor(elapsed / CINEMA_SCENE_SECONDS)
  const age = elapsed - sequence * CINEMA_SCENE_SECONDS
  const fadeIn = 1 - cinemaSmoothStep(age / .8)
  const fadeOut = cinemaSmoothStep((age - CINEMA_SCENE_SECONDS + .85) / .85)
  return {
    intro: false, sequence, routeIndex: sequence % routeCount, age,
    curtain: Math.max(fadeIn, fadeOut),
  }
}
