/**
 * CLU Métropole 2.0 — répertoire des vrais lieux autour d'un point.
 *
 * Pour nommer une station, le jeu lit directement la tuile détaillée du fond de
 * carte autour du point posé (gares et arrêts existants, quartiers, grands
 * équipements), quel que soit le zoom affiché. Une seule lecture par tuile,
 * mise en cache en mémoire.
 *
 * Deux sources sont prises en charge :
 * - Monde : tuiles OpenMapTiles d'OpenFreeMap (couches `poi` et `place`) ;
 * - territoires réels (Île-de-France, Londres…) : archive PMTiles locale au
 *   schéma Protomaps (couches `pois` et `places`).
 */
import type { DecodedPointFeature, RailTileId } from '../engine/network/railNetwork'
import { decodePointFeaturesFromTile, lonLatToTile } from '../engine/network/railNetwork'

export type WorldStopKind = 'RAIL' | 'METRO' | 'TRAM' | 'BUS' | 'FERRY' | 'CABLE'

export interface WorldNamedPlace {
  name: string
  kind: string
  distanceMeters: number
}

export interface WorldNamedStop extends WorldNamedPlace {
  stopKind: WorldStopKind
}

export interface WorldPlaceContext {
  stops: WorldNamedStop[]
  quarters: WorldNamedPlace[]
  localities: WorldNamedPlace[]
  landmarks: WorldNamedPlace[]
}

type TileSchema = 'OMT' | 'PROTOMAPS'
type TileReader = (tile: RailTileId) => Promise<ArrayBuffer | Uint8Array | null | undefined>

interface PlaceTileSource {
  key: string
  schema: TileSchema
  read: TileReader
  /** Zoom des gares, quartiers et équipements. */
  detailZoom: number
  /** Zoom des arrêts de tram et de bus (le plus détaillé disponible). */
  stopZoom: number
}

let source: PlaceTileSource | null = null
const tileCache = new Map<string, Promise<DecodedPointFeature[]>>()

function useSource(next: PlaceTileSource | null) {
  if (next?.key === source?.key) return
  source = next
  tileCache.clear()
}

/** Monde : modèle d'URL des tuiles OpenMapTiles du fond de carte. */
export function setWorldVectorTileTemplate(template: string | null | undefined) {
  if (!template) return
  useSource({
    key: `omt:${template}`,
    schema: 'OMT',
    detailZoom: 13,
    stopZoom: 14,
    read: async (tile) => {
      const url = template.replace('{z}', String(tile.z)).replace('{x}', String(tile.x)).replace('{y}', String(tile.y))
      const response = await fetch(url, { cache: 'force-cache' })
      if (!response.ok || response.status === 204) return null
      return response.arrayBuffer()
    },
  })
}

/** Territoires réels : lecture directe de l'archive PMTiles locale (schéma Protomaps). */
export function setLocalVectorTileReader(key: string, read: TileReader, maxZoom = 15) {
  const top = Math.max(10, Math.min(15, Math.floor(maxZoom)))
  useSource({ key: `pmtiles:${key}`, schema: 'PROTOMAPS', detailZoom: Math.min(14, top), stopZoom: top, read })
}

export function clearPlaceTileSource() {
  useSource(null)
}

export function hasWorldVectorTileTemplate() {
  return Boolean(source)
}

function distanceMeters(a: [number, number], b: [number, number]) {
  const rad = Math.PI / 180
  const x = (b[0] - a[0]) * Math.cos(((a[1] + b[1]) / 2) * rad) * 111_320
  const y = (b[1] - a[1]) * 110_574
  return Math.hypot(x, y)
}

function loadTile(tile: RailTileId) {
  const current = source
  if (!current) return Promise.resolve([] as DecodedPointFeature[])
  const key = `${tile.z}/${tile.x}/${tile.y}`
  const cached = tileCache.get(key)
  if (cached) return cached
  const layers = current.schema === 'OMT' ? ['poi', 'place'] : ['pois', 'places']
  const job = (async () => {
    try {
      const data = await current.read(tile)
      return data ? decodePointFeaturesFromTile(data, tile, layers) : []
    }
    catch {
      return []
    }
  })()
  tileCache.set(key, job)
  if (tileCache.size > 80) tileCache.delete(tileCache.keys().next().value!)
  return job
}

const LANDMARK_CLASSES = new Set([
  'college',
  'school',
  'hospital',
  'stadium',
  'museum',
  'attraction',
  'town_hall',
  'library',
  'park',
  'castle',
  'monument',
  'theatre',
  'aerodrome',
  'zoo',
])
const MALL_SUBCLASSES = new Set(['mall', 'department_store'])

type Classified =
  | { group: 'stop', kind: string, stopKind: WorldStopKind }
  | { group: 'quarter' | 'locality' | 'landmark', kind: string }
  | null

function text(value: unknown) {
  return String(value ?? '').toLowerCase()
}

function classifyOmt(feature: DecodedPointFeature): Classified {
  const cls = text(feature.properties.class)
  const sub = text(feature.properties.subclass)
  if (feature.layer === 'place') {
    if (['suburb', 'quarter', 'neighbourhood'].includes(cls)) return { group: 'quarter', kind: cls }
    if (['city', 'town', 'village', 'hamlet'].includes(cls)) return { group: 'locality', kind: cls }
    return null
  }
  if (cls === 'railway') {
    if (sub === 'station' || sub === 'halt') return { group: 'stop', kind: cls, stopKind: 'RAIL' }
    if (sub === 'subway' || sub === 'subway_entrance') return { group: 'stop', kind: cls, stopKind: 'METRO' }
    if (sub === 'tram_stop' || sub === 'light_rail') return { group: 'stop', kind: cls, stopKind: 'TRAM' }
    return null
  }
  if (cls === 'bus' && sub === 'bus_stop') return { group: 'stop', kind: cls, stopKind: 'BUS' }
  if (cls === 'ferry_terminal') return { group: 'stop', kind: cls, stopKind: 'FERRY' }
  if (cls === 'aerialway') return { group: 'stop', kind: cls, stopKind: 'CABLE' }
  if (LANDMARK_CLASSES.has(cls) || (cls === 'shop' && MALL_SUBCLASSES.has(sub))) return { group: 'landmark', kind: cls }
  return null
}

/** Schéma Protomaps (v3 « pmap:kind » ou v4 « kind »). */
function classifyProtomaps(feature: DecodedPointFeature): Classified {
  const kind = text(feature.properties.kind ?? feature.properties['pmap:kind'])
  const detail = text(feature.properties.kind_detail ?? feature.properties['pmap:kind_detail'])
  if (feature.layer === 'places') {
    if (kind === 'neighbourhood' || kind === 'macrohood') return { group: 'quarter', kind: detail || kind }
    if (kind === 'locality') return { group: 'locality', kind: detail || 'town' }
    return null
  }
  if (['train_station', 'station', 'halt', 'railway_station'].includes(kind)) {
    if (/subway|metro/.test(detail)) return { group: 'stop', kind, stopKind: 'METRO' }
    if (/light_rail|tram/.test(detail)) return { group: 'stop', kind, stopKind: 'TRAM' }
    return { group: 'stop', kind, stopKind: 'RAIL' }
  }
  if (kind === 'subway_station' || kind === 'subway' || kind === 'subway_entrance') return { group: 'stop', kind, stopKind: 'METRO' }
  if (kind === 'tram_stop' || kind === 'light_rail') return { group: 'stop', kind, stopKind: 'TRAM' }
  if (kind === 'bus_stop' || kind === 'bus_station') return { group: 'stop', kind, stopKind: 'BUS' }
  if (kind === 'ferry_terminal') return { group: 'stop', kind, stopKind: 'FERRY' }
  if (kind === 'aerialway_station') return { group: 'stop', kind, stopKind: 'CABLE' }
  const alias: Record<string, string> = { university: 'college', townhall: 'town_hall', airport: 'aerodrome', department_store: 'shop', marketplace: 'shop' }
  const mapped = alias[kind] ?? kind
  if (LANDMARK_CLASSES.has(mapped) || mapped === 'shop') return { group: 'landmark', kind: mapped }
  return null
}

function tilesAround(longitude: number, latitude: number, zoom: number, edge = 0.25) {
  const center = lonLatToTile(longitude, latitude, zoom)
  const fx = center.x - Math.floor(center.x)
  const fy = center.y - Math.floor(center.y)
  const xs = [Math.floor(center.x)]
  const ys = [Math.floor(center.y)]
  if (fx < edge) xs.push(Math.floor(center.x) - 1)
  if (fx > 1 - edge) xs.push(Math.floor(center.x) + 1)
  if (fy < edge) ys.push(Math.floor(center.y) - 1)
  if (fy > 1 - edge) ys.push(Math.floor(center.y) + 1)
  const tiles: RailTileId[] = []
  for (const x of xs) {
    for (const y of ys) tiles.push({ z: zoom, x, y })
  }
  return tiles
}

/** Vrais lieux nommés dans un rayon donné autour du point. */
export async function lookupWorldPlaceContext(longitude: number, latitude: number, radiusMeters = 1200, options: { localStops?: boolean } = {}): Promise<WorldPlaceContext | null> {
  const current = source
  if (!current) return null
  const tiles = tilesAround(longitude, latitude, current.detailZoom)
  // Les arrêts de tram et de bus n'existent qu'au zoom le plus détaillé.
  if (options.localStops && current.stopZoom !== current.detailZoom) tiles.push(...tilesAround(longitude, latitude, current.stopZoom, 0.3))

  const features = (await Promise.all(tiles.map(loadTile))).flat()
  if (source !== current) return null
  const classify = current.schema === 'OMT' ? classifyOmt : classifyProtomaps
  const origin: [number, number] = [longitude, latitude]
  const stops: WorldNamedStop[] = []
  const quarters: WorldNamedPlace[] = []
  const localities: WorldNamedPlace[] = []
  const landmarks: WorldNamedPlace[] = []
  const byKey = new Map<string, WorldNamedPlace>()
  for (const feature of features) {
    const name = String(feature.properties.name ?? '').trim()
    if (!name || name.length > 48) continue
    const placeLayer = feature.layer === 'place' || feature.layer === 'places'
    const distance = distanceMeters(origin, feature.coordinates)
    if (distance > radiusMeters * (placeLayer ? 2.2 : 1)) continue
    const classified = classify(feature)
    if (!classified) continue
    const key = `${classified.group}:${classified.kind}:${name}`
    const existing = byKey.get(key)
    if (existing) {
      // Plusieurs points pour le même lieu (quais, tuiles voisines) : le plus proche.
      if (existing.distanceMeters > distance) existing.distanceMeters = distance
      continue
    }
    if (classified.group === 'stop') {
      const stop: WorldNamedStop = { name, kind: classified.kind, stopKind: classified.stopKind, distanceMeters: distance }
      stops.push(stop)
      byKey.set(key, stop)
      continue
    }
    const place: WorldNamedPlace = { name, kind: classified.kind, distanceMeters: distance }
    byKey.set(key, place)
    if (classified.group === 'quarter') quarters.push(place)
    else if (classified.group === 'locality') localities.push(place)
    else landmarks.push(place)
  }
  const byDistance = (a: WorldNamedPlace, b: WorldNamedPlace) => a.distanceMeters - b.distanceMeters
  return {
    stops: stops.sort(byDistance).slice(0, 12),
    quarters: quarters.sort(byDistance).slice(0, 8),
    localities: localities.sort(byDistance).slice(0, 6),
    landmarks: landmarks.sort(byDistance).slice(0, 10),
  }
}
