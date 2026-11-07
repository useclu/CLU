import type { RailGraph, RailLonLat, RailPolyline, RailTileId, SerializedRailNetwork } from '../engine/network/railNetwork'
/**
 * CLU Métropole 2.0 — acquisition du réseau ferré d'un territoire mondial.
 *
 * Les voies sont lues une seule fois dans les tuiles vectorielles du fond de
 * carte (même fournisseur que l'affichage), à un zoom fixe qui contient toutes
 * les lignes de voyageurs. Le résultat est mis en cache dans IndexedDB : les
 * parties suivantes sur le même territoire démarrent instantanément.
 */
import {
  buildRailGraph,
  decodeRailPolylinesFromTile,
  routeRailThroughWaypoints,
  deserializeRailPolylines,
  lonLatToTile,
  serializeRailPolylines,
  territoryRailTiles,
} from '../engine/network/railNetwork'

export interface WorldRailNetworkTerritory {
  countryCode: string
  latitude: number
  longitude: number
  radiusKm: number
}

export interface WorldRailNetworkGraphs {
  /** Réseau ferroviaire lourd (RER, trains, TER, TGV). */
  rail: RailGraph | null
  /** Réseau complet, voies urbaines incluses (tram-train, métro sur voies existantes). */
  urban: RailGraph | null
  totalKm: number
  fromCache: boolean
}

export interface WorldRailNetworkProgress {
  loadedTiles: number
  totalTiles: number
}

const DATABASE_NAME = 'clu-metropole-rail-network'
const STORE = 'networks'
const CACHE_VERSION = 'v1'
const RAIL_ZOOM = 11
const CONCURRENCY = 6
const MAX_FAILURE_RATIO = 0.2

const memory = new Map<string, Promise<WorldRailNetworkGraphs | null>>()

/**
 * V2 — réseau extensible. Le territoire est chargé d'un bloc au démarrage ;
 * dès qu'un tracé sort de cette zone, les tuiles manquantes sont lues à la
 * demande (une seule fois, puis mises en cache) et le graphe est reconstruit.
 */
interface DynamicRailNetwork {
  territory: WorldRailNetworkTerritory
  template: string
  zoom: number
  loaded: Set<string>
  polylines: RailPolyline[]
  graphs: WorldRailNetworkGraphs
  extending: Promise<WorldRailNetworkGraphs | null> | null
  extraTiles: string[]
}
const dynamicNetworks = new Map<string, DynamicRailNetwork>()
/** Plafond de sécurité : ~1 200 tuiles z11, soit une région de 400 × 400 km. */
const MAX_LOADED_TILES = 1200

export function worldRailNetworkKey(territory: WorldRailNetworkTerritory) {
  return [
    CACHE_VERSION,
    territory.countryCode,
    territory.latitude.toFixed(4),
    territory.longitude.toFixed(4),
    Math.round(territory.radiusKm),
  ].join(':')
}

function openDatabase(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null)
  return new Promise((resolve) => {
    try {
      const request = indexedDB.open(DATABASE_NAME, 1)
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE)
      }
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => resolve(null)
      request.onblocked = () => resolve(null)
    } catch { resolve(null) }
  })
}

async function readCache(key: string): Promise<SerializedRailNetwork | null> {
  const db = await openDatabase()
  if (!db) return null
  return new Promise((resolve) => {
    try {
      const request = db.transaction(STORE, 'readonly').objectStore(STORE).get(key)
      request.onsuccess = () => { resolve((request.result as SerializedRailNetwork | undefined) ?? null); db.close() }
      request.onerror = () => { resolve(null); db.close() }
    } catch { resolve(null); db.close() }
  })
}

async function writeCache(key: string, value: SerializedRailNetwork) {
  const db = await openDatabase()
  if (!db) return
  await new Promise<void>((resolve) => {
    try {
      const transaction = db.transaction(STORE, 'readwrite')
      transaction.objectStore(STORE).put(value, key)
      transaction.oncomplete = () => resolve()
      transaction.onerror = () => resolve()
      transaction.onabort = () => resolve()
    } catch { resolve() }
  })
  db.close()
}

function tileUrl(template: string, tile: { z: number, x: number, y: number }) {
  return template.replace('{z}', String(tile.z)).replace('{x}', String(tile.x)).replace('{y}', String(tile.y))
}

function buildGraphs(polylines: RailPolyline[], territory: WorldRailNetworkTerritory, fromCache: boolean): WorldRailNetworkGraphs {
  const origin: [number, number] = [territory.longitude, territory.latitude]
  const heavy = polylines.filter(line => !line.transit)
  const rail = buildRailGraph(heavy, origin)
  const urban = polylines.length !== heavy.length ? buildRailGraph(polylines, origin) : rail
  return { rail, urban, totalKm: rail?.totalLengthKm ?? 0, fromCache }
}

function yieldToBrowser() {
  return new Promise<void>(resolve => setTimeout(resolve, 0))
}

/**
 * Charge (ou relit depuis le cache) le réseau ferré du territoire.
 * Retourne null si les tuiles ne sont pas accessibles.
 */
export function loadWorldRailNetwork(
  territory: WorldRailNetworkTerritory,
  tileTemplate: string,
  onProgress?: (progress: WorldRailNetworkProgress) => void,
): Promise<WorldRailNetworkGraphs | null> {
  const key = worldRailNetworkKey(territory)
  const pending = memory.get(key)
  if (pending) return pending

  const job = (async () => {
    const tiles = territoryRailTiles(territory, territory.radiusKm, RAIL_ZOOM)
    const cached = await readCache(key)
    if (cached) {
      const polylines = deserializeRailPolylines(cached)
      if (polylines.length) {
        onProgress?.({ loadedTiles: cached.tiles, totalTiles: cached.tiles })
        return registerDynamic(key, territory, tileTemplate, tiles, polylines, true)
      }
    }

    const polylines: RailPolyline[] = []
    let loaded = 0
    let failed = 0
    let cursor = 0
    const worker = async () => {
      while (cursor < tiles.length) {
        const tile = tiles[cursor++]!
        try {
          const response = await fetch(tileUrl(tileTemplate, tile), { cache: 'force-cache' })
          if (response.status === 204 || response.status === 404) { /* tuile vide : océan, hors couverture */ } else if (!response.ok) {
            failed += 1
          } else {
            polylines.push(...decodeRailPolylinesFromTile(await response.arrayBuffer(), tile))
          }
        } catch { failed += 1 }
        loaded += 1
        onProgress?.({ loadedTiles: loaded, totalTiles: tiles.length })
        if (loaded % 8 === 0) await yieldToBrowser()
      }
    }
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, tiles.length) }, worker))

    if (failed / Math.max(1, tiles.length) > MAX_FAILURE_RATIO) {
      // Trop de tuiles manquantes : on n'enregistre pas un réseau troué ; une
      // prochaine ouverture retentera.
      memory.delete(key)
      return polylines.length ? buildGraphs(polylines, territory, false) : null
    }
    if (polylines.length) void writeCache(key, serializeRailPolylines(polylines, RAIL_ZOOM, tiles.length))
    await yieldToBrowser()
    return registerDynamic(key, territory, tileTemplate, tiles, polylines, false)
  })()

  memory.set(key, job)
  job.catch(() => memory.delete(key))
  return job
}

function tileKey(tile: { x: number, y: number }) {
  return `${tile.x}/${tile.y}`
}

async function registerDynamic(
  key: string,
  territory: WorldRailNetworkTerritory,
  template: string,
  tiles: RailTileId[],
  polylines: RailPolyline[],
  fromCache: boolean,
): Promise<WorldRailNetworkGraphs> {
  const zoom = tiles[0]?.z ?? RAIL_ZOOM
  const loaded = new Set(tiles.map(tileKey))
  const all = [...polylines]
  // Extensions des sessions précédentes : relues depuis le cache local.
  const extra = await readExtraTileList(key)
  for (const id of extra) {
    if (loaded.has(id)) continue
    const [x, y] = id.split('/').map(Number)
    const lines = await readTileCache({ z: zoom, x: x!, y: y! })
    if (!lines) continue
    loaded.add(id)
    all.push(...lines)
  }
  const graphs = buildGraphs(all, territory, fromCache)
  dynamicNetworks.set(key, { territory, template, zoom, loaded, polylines: all, graphs, extending: null, extraTiles: extra.filter(id => loaded.has(id)) })
  return graphs
}

/* --- Cache par tuile (extensions) ------------------------------------------ */

function tileCacheKey(tile: RailTileId) {
  return `${CACHE_VERSION}:tile:${tile.z}/${tile.x}/${tile.y}`
}

async function readTileCache(tile: RailTileId): Promise<RailPolyline[] | null> {
  const value = await readCache(tileCacheKey(tile))
  if (!value) return null
  return deserializeRailPolylines(value)
}

async function readExtraTileList(key: string): Promise<string[]> {
  const db = await openDatabase()
  if (!db) return []
  return new Promise((resolve) => {
    try {
      const request = db.transaction(STORE, 'readonly').objectStore(STORE).get(`${key}:extra`)
      request.onsuccess = () => { resolve(Array.isArray(request.result) ? request.result as string[] : []); db.close() }
      request.onerror = () => { resolve([]); db.close() }
    }
    catch { resolve([]); db.close() }
  })
}

async function writeRaw(key: string, value: unknown) {
  const db = await openDatabase()
  if (!db) return
  await new Promise<void>((resolve) => {
    try {
      const transaction = db.transaction(STORE, 'readwrite')
      transaction.objectStore(STORE).put(value, key)
      transaction.oncomplete = () => resolve()
      transaction.onerror = () => resolve()
      transaction.onabort = () => resolve()
    }
    catch { resolve() }
  })
  db.close()
}

/** Tuiles (au zoom du réseau) qui couvrent un tracé et ses abords. */
function corridorTiles(points: RailLonLat[], zoom: number, radiusKm: number) {
  const out = new Map<string, RailTileId>()
  const addAround = (lon: number, lat: number) => {
    const latDelta = radiusKm / 110.574
    const lonDelta = radiusKm / (111.32 * Math.max(0.2, Math.cos((lat * Math.PI) / 180)))
    const nw = lonLatToTile(lon - lonDelta, Math.min(85, lat + latDelta), zoom)
    const se = lonLatToTile(lon + lonDelta, Math.max(-85, lat - latDelta), zoom)
    for (let x = Math.floor(nw.x); x <= Math.floor(se.x); x += 1) {
      for (let y = Math.floor(nw.y); y <= Math.floor(se.y); y += 1) out.set(`${x}/${y}`, { z: zoom, x, y })
    }
  }
  points.forEach((point, index) => {
    addAround(point[0], point[1])
    const previous = points[index - 1]
    if (!previous) return
    // Échantillonnage du segment tous les ~4 km : aucun trou dans le couloir.
    const dx = (point[0] - previous[0]) * 111.32 * Math.cos((point[1] * Math.PI) / 180)
    const dy = (point[1] - previous[1]) * 110.574
    const steps = Math.min(80, Math.ceil(Math.hypot(dx, dy) / 4))
    for (let step = 1; step < steps; step += 1) {
      const t = step / steps
      addAround(previous[0] + (point[0] - previous[0]) * t, previous[1] + (point[1] - previous[1]) * t)
    }
  })
  return [...out.values()]
}

/** Le réseau ferré est-il déjà chargé autour de ce point ? */
export function worldRailCoverageHas(territory: WorldRailNetworkTerritory, longitude: number, latitude: number) {
  const network = dynamicNetworks.get(worldRailNetworkKey(territory))
  if (!network) return false
  const tile = lonLatToTile(longitude, latitude, network.zoom)
  return network.loaded.has(`${Math.floor(tile.x)}/${Math.floor(tile.y)}`)
}

/**
 * Étend le réseau ferré autour d'un tracé (points successifs).
 * Retourne les nouveaux graphes, ou null si rien n'a été ajouté.
 */
export async function extendWorldRailNetwork(
  territory: WorldRailNetworkTerritory,
  points: RailLonLat[],
  options: { radiusKm?: number, maxNewTiles?: number } = {},
): Promise<WorldRailNetworkGraphs | null> {
  const key = worldRailNetworkKey(territory)
  const network = dynamicNetworks.get(key)
  if (!network || !points.length) return null
  if (network.extending) {
    await network.extending.catch(() => null)
  }
  const missing = corridorTiles(points, network.zoom, options.radiusKm ?? 8)
    .filter(tile => !network.loaded.has(tileKey(tile)))
    .slice(0, Math.max(0, Math.min(options.maxNewTiles ?? 48, MAX_LOADED_TILES - network.loaded.size)))
  if (!missing.length) return null

  const job = (async () => {
    const added: RailPolyline[] = []
    const fresh: string[] = []
    let cursor = 0
    const worker = async () => {
      while (cursor < missing.length) {
        const tile = missing[cursor++]!
        const id = tileKey(tile)
        try {
          const cachedLines = await readTileCache(tile)
          if (cachedLines) {
            added.push(...cachedLines)
            network.loaded.add(id)
            fresh.push(id)
            continue
          }
          const response = await fetch(tileUrl(network.template, tile), { cache: 'force-cache' })
          if (response.status === 204 || response.status === 404) {
            network.loaded.add(id)
            continue
          }
          if (!response.ok) continue
          const lines = decodeRailPolylinesFromTile(await response.arrayBuffer(), tile)
          added.push(...lines)
          network.loaded.add(id)
          fresh.push(id)
          void writeRaw(tileCacheKey(tile), serializeRailPolylines(lines, tile.z, 1))
        }
        catch { /* réseau indisponible : la tuile sera retentée plus tard */ }
      }
    }
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, missing.length) }, worker))
    if (fresh.length) {
      network.extraTiles.push(...fresh)
      void writeRaw(`${key}:extra`, [...new Set(network.extraTiles)])
    }
    if (!added.length) return null
    network.polylines.push(...added)
    await yieldToBrowser()
    network.graphs = buildGraphs(network.polylines, network.territory, network.graphs.fromCache)
    memory.set(key, Promise.resolve(network.graphs))
    return network.graphs
  })()
  network.extending = job
  try { return await job }
  finally { if (network.extending === job) network.extending = null }
}


/* =========================================================
 * Lot 3 — lecture fine d'un couloir (zoom 13).
 *
 * Au zoom 11, la carte simplifie les voies : un tunnel, un pont ou un
 * raccordement peut disparaître sur quelques centaines de mètres. Quand un
 * tronçon ne trouve pas de chemin, on relit son couloir en détail et on garde
 * ce graphe précis : tant que le curseur reste dans le couloir, il sert
 * directement, sans nouvelle lecture.
 * ========================================================= */

const DETAIL_ZOOM = 13
const DETAIL_MAX_TILES = 72
const DETAIL_GRAPH_LIMIT = 6

interface DetailRailGraph {
  zoom: number
  urban: boolean
  tiles: Set<string>
  graph: RailGraph | null
}
const detailGraphs: DetailRailGraph[] = []
let detailJob: Promise<boolean> | null = null
let detailQueued: { territory: WorldRailNetworkTerritory, from: RailLonLat, to: RailLonLat, urban: boolean } | null = null
/** Réseau indisponible : on évite de relancer une lecture à chaque mouvement de souris. */
let detailFailedAt = 0

function detailCovers(entry: DetailRailGraph, from: RailLonLat, to: RailLonLat) {
  return corridorTiles([from, to], entry.zoom, 0.3).every(tile => entry.tiles.has(tileKey(tile)))
}

/**
 * Itinéraire sur un graphe fin déjà lu : tableau (trouvé), null (couloir lu mais
 * sans chemin), undefined (aucun couloir fin ne couvre ce tronçon).
 */
export function detailRailRoute(from: RailLonLat, to: RailLonLat, urban = false, maxSnapMeters = 420): RailLonLat[] | null | undefined {
  let covered = false
  for (const entry of detailGraphs) {
    if (entry.urban !== urban || !detailCovers(entry, from, to)) continue
    covered = true
    const route = routeRailThroughWaypoints(entry.graph, [from, to], { maxSnapMeters })
    if (route.length >= 2) return route
  }
  return covered ? null : undefined
}

export function detailRailReading() {
  return Boolean(detailJob)
}

/** Lit le couloir d'un tronçon au zoom 13 (ou 12 s'il est long). Une seule lecture à la fois. */
export function requestDetailRailCorridor(territory: WorldRailNetworkTerritory, from: RailLonLat, to: RailLonLat, urban = false): Promise<boolean> {
  if (detailRailRoute(from, to, urban) !== undefined) return Promise.resolve(true)
  if (Date.now() - detailFailedAt < 8_000 && !detailJob) return Promise.resolve(false)
  if (detailJob) {
    detailQueued = { territory, from, to, urban }
    return detailJob
  }
  const network = dynamicNetworks.get(worldRailNetworkKey(territory))
  if (!network) return Promise.resolve(false)
  const job = (async () => {
    const lengthKm = Math.hypot((to[0] - from[0]) * 111.32 * Math.cos((from[1] * Math.PI) / 180), (to[1] - from[1]) * 110.574)
    // Assez large pour suivre une vallée, mais borné : un long tronçon est lu au zoom 12.
    const radiusKm = Math.max(1.5, Math.min(5, lengthKm * 0.18))
    let zoom = DETAIL_ZOOM
    let tiles = corridorTiles([from, to], zoom, radiusKm)
    if (tiles.length > DETAIL_MAX_TILES) {
      zoom = 12
      tiles = corridorTiles([from, to], zoom, radiusKm).slice(0, DETAIL_MAX_TILES * 2)
    }
    const lines: RailPolyline[] = []
    const read = new Set<string>()
    let cursor = 0
    const worker = async () => {
      while (cursor < tiles.length) {
        const tile = tiles[cursor++]!
        try {
          const cached = await readTileCache(tile)
          if (cached) { lines.push(...cached); read.add(tileKey(tile)); continue }
          const response = await fetch(tileUrl(network.template, tile), { cache: 'force-cache' })
          if (response.status === 204 || response.status === 404) { read.add(tileKey(tile)); continue }
          if (!response.ok) continue
          const decoded = decodeRailPolylinesFromTile(await response.arrayBuffer(), tile)
          lines.push(...decoded)
          read.add(tileKey(tile))
          void writeRaw(tileCacheKey(tile), serializeRailPolylines(decoded, tile.z, 1))
        }
        catch { /* tuile indisponible : le couloir sera relu plus tard */ }
      }
    }
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, tiles.length) }, worker))
    await yieldToBrowser()
    if (read.size < tiles.length) detailFailedAt = Date.now()
    if (!read.size) return false
    const heavy = lines.filter(line => !line.transit)
    const heavyGraph = buildRailGraph(heavy, from)
    detailGraphs.unshift({ zoom, urban: false, tiles: read, graph: heavyGraph })
    detailGraphs.unshift({ zoom, urban: true, tiles: read, graph: heavy.length === lines.length ? heavyGraph : buildRailGraph(lines, from) })
    while (detailGraphs.length > DETAIL_GRAPH_LIMIT * 2) detailGraphs.pop()
    return true
  })()
  detailJob = job
  void job.catch(() => false).finally(() => {
    detailJob = null
    const next = detailQueued
    detailQueued = null
    if (next && detailRailRoute(next.from, next.to, next.urban) === undefined) void requestDetailRailCorridor(next.territory, next.from, next.to, next.urban)
  })
  return job
}
