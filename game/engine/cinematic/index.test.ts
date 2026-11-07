import { describe, expect, it } from 'vitest'
import {
  cinemaSimplifyTrack,
  cinemaSceneAt,
  cinemaVehicleCars,
  cinemaVehicleLamps,
  sampleCinemaPath,
  sampleCinemaVehicle,
  CINEMA_INTRO_SECONDS,
  CINEMA_SCENE_SECONDS,
  type CinemaRoute,
} from './index'

const A: [number, number] = [0, 0]
const B: [number, number] = [.001, 0]
const C: [number, number] = [.001, .001]
const d1 = 111.32
const d2 = 111.195

function mockRoute(): CinemaRoute {
  const stops = [
    { id: 'A', name: 'Alpha', point: A },
    { id: 'B', name: 'Bravo', point: B },
    { id: 'C', name: 'Charlie', point: C },
  ]
  const legs = [
    { points: [A, B], distances: [0, d1], length: d1, travelSeconds: 6, dwellSeconds: 2, stop: stops[1] },
    { points: [B, C], distances: [0, d2], length: d2, travelSeconds: 6, dwellSeconds: 2, stop: stops[2] },
    { points: [C, B], distances: [0, d2], length: d2, travelSeconds: 6, dwellSeconds: 2, stop: stops[1] },
    { points: [B, A], distances: [0, d1], length: d1, travelSeconds: 6, dwellSeconds: 2, stop: stops[0] },
  ]
  return {
    id: 'test:route', lineId: 'test', name: 'Ligne 1', color: '#3377ee',
    mode: 'METRO', stops, legs, bounds: [A, C],
    totalSeconds: 32, count: 1,
    pathEnds: [d1, d1 + d2, d1 + d2 * 2, d1 * 2 + d2 * 2],
    pathMeters: d1 * 2 + d2 * 2,
  }
}

describe('cinématique V5', () => {
  it('simplifie un tracé dense en conservant les virages et extrémités', () => {
    const points: Array<[number, number]> = []
    for (let i = 0; i <= 400; i++) {
      points.push([i / 400 * .001, i < 200 ? 0 : (i - 200) / 200 * .001])
    }
    const output = cinemaSimplifyTrack(points)
    expect(output.length).toBeLessThan(40)
    expect(output[0]).toEqual(points[0])
    expect(output.at(-1)).toEqual(points.at(-1))
    expect(output.some(([x, y]) => x > 0 && x < .001 && y === 0)).toBe(true)
  })

  it('permet de suivre une voiture sur une courbe à angle droit', () => {
    const route = mockRoute()
    const front = sampleCinemaPath(route, d1 + 40)
    const back = sampleCinemaPath(route, d1 - 40)
    expect(Math.abs(front.heading - back.heading)).toBeGreaterThan(60)
    const v = sampleCinemaVehicle(route, 8 + 6 * .45, 0)
    const headings = v.cars.map(car => Math.round(car.heading / 30))
    expect(new Set(headings).size).toBeGreaterThan(1)
    expect(cinemaVehicleCars(v)).toHaveLength(4)
    expect(cinemaVehicleLamps(v)).toHaveLength(4)
  })

  it('marque un arrêt à quai puis repart sur le trajet retour', () => {
    const route = mockRoute()
    const stopped = sampleCinemaVehicle(route, 6.5, 0)
    expect(stopped.stopped).toBe(true)
    expect(stopped.nextStop.id).toBe('B')
    const returning = sampleCinemaVehicle(route, 18, 0)
    expect(returning.returning).toBe(true)
    expect(returning.nextStop.id).toBe('B')
  })

  it('alterne les séquences après les fondus sans changer le temps du jeu', () => {
    const scene = cinemaSceneAt(CINEMA_INTRO_SECONDS + CINEMA_SCENE_SECONDS + 2, 2)
    expect(scene.sequence).toBe(1)
    expect(scene.routeIndex).toBe(1)
    expect(scene.curtain).toBe(0)
  })
})
