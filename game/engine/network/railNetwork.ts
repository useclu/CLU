/**
 * CLU Métropole 2.0 — réseau ferré persistant du territoire.
 *
 * Jusqu'ici, le tracé « Rail auto » des cartes du monde était construit à partir
 * des seules tuiles affichées à l'écran : au loin ou à petit zoom, les voies
 * n'existaient pas pour le moteur, d'où les détours et les zigzags.
 *
 * Ce module lit une fois les tuiles vectorielles OpenMapTiles du périmètre
 * (zoom fixe), en extrait les voies ferrées, les découpe exactement aux bords
 * des tuiles, puis construit un vrai graphe ferroviaire :
 *
 * - les jonctions ne sont créées qu'aux points réellement partagés (aiguillages),
 *   jamais à un simple croisement (pont, saut-de-mouton) ;
 * - le calcul d'itinéraire interdit les virages impossibles pour un train
 *   (pas de rebroussement ni d'angle aigu à un aiguillage) ;
 * - le résultat ne dépend plus du zoom ni de la position de la caméra.
 *
 * Le module est pur (aucun accès DOM) : il est testé hors navigateur.
 */

export type RailLonLat = [number, number]

export interface RailPolyline {
  coordinates: RailLonLat[]
  tunnel?: boolean
  bridge?: boolean
  /** Voie urbaine (métro, tram, léger) plutôt que ferroviaire lourde. */
  transit?: boolean
}

export interface RailTileId {
  z: number
  x: number
  y: number
}

/* =========================================================
 * 1. Décodage minimal des tuiles vectorielles (Mapbox Vector Tile)
 * ========================================================= */

const textDecoder = typeof TextDecoder !== 'undefined' ? new TextDecoder('utf-8') : null

class PbfCursor {
  pos: number
  readonly end: number
  constructor(readonly buf: Uint8Array, start = 0, end = buf.length) {
    this.pos = start
    this.end = end
  }

  varint() {
    let result = 0
    let shift = 0
    let byte = 0
    do {
      if (this.pos >= this.end) throw new Error('MVT_TRUNCATED')
      byte = this.buf[this.pos++]!
      result += (byte & 0x7F) * 2 ** shift
      shift += 7
    } while (byte & 0x80)
    return result
  }

  skip(wire: number) {
    if (wire === 0) this.varint()
    else if (wire === 1) this.pos += 8
    else if (wire === 2) this.pos += this.varint()
    else if (wire === 5) this.pos += 4
    else throw new Error(`MVT_WIRE_${wire}`)
  }

  bytes() {
    const length = this.varint()
    const start = this.pos
    this.pos += length
    return [start, this.pos] as const
  }

  string() {
    const [start, end] = this.bytes()
    const slice = this.buf.subarray(start, end)
    if (textDecoder) return textDecoder.decode(slice)
    let out = ''
    for (const code of slice) out += String.fromCharCode(code)
    return out
  }
}

function zigzag(value: number) {
  return value % 2 === 0 ? value / 2 : -(value + 1) / 2
}

function readValue(cursor: PbfCursor, end: number): string | number | boolean | null {
  let value: string | number | boolean | null = null
  const view = new DataView(cursor.buf.buffer, cursor.buf.byteOffset, cursor.buf.byteLength)
  while (cursor.pos < end) {
    const tag = cursor.varint()
    const field = tag >> 3
    const wire = tag & 7
    if (field === 1 && wire === 2) {
      value = cursor.string()
    } else if (field === 2 && wire === 5) { value = view.getFloat32(cursor.pos, true); cursor.pos += 4 } else if (field === 3 && wire === 1) { value = view.getFloat64(cursor.pos, true); cursor.pos += 8 } else if ((field === 4 || field === 5) && wire === 0) {
      value = cursor.varint()
    } else if (field === 6 && wire === 0) {
      value = zigzag(cursor.varint())
    } else if (field === 7 && wire === 0) {
      value = cursor.varint() !== 0
    } else {
      cursor.skip(wire)
    }
  }
  return value
}

interface RawFeature {
  type: number
  tags: number[]
  geometry: [number, number]
}

interface RawLayer {
  name: string
  extent: number
  keys: string[]
  values: Array<string | number | boolean | null>
  features: RawFeature[]
}

function readPacked(cursor: PbfCursor) {
  const [start, end] = cursor.bytes()
  const inner = new PbfCursor(cursor.buf, start, end)
  const values: number[] = []
  while (inner.pos < end) values.push(inner.varint())
  return values
}

function readLayer(cursor: PbfCursor, end: number, wanted: ReadonlySet<string>): RawLayer | null {
  const layer: RawLayer = { name: '', extent: 4096, keys: [], values: [], features: [] }
  const featureRanges: Array<[number, number]> = []
  while (cursor.pos < end) {
    const tag = cursor.varint()
    const field = tag >> 3
    const wire = tag & 7
    if (field === 1 && wire === 2) {
      layer.name = cursor.string()
      if (!wanted.has(layer.name)) return null
    } else if (field === 2 && wire === 2) {
      featureRanges.push(cursor.bytes() as [number, number])
    } else if (field === 3 && wire === 2) {
      layer.keys.push(cursor.string())
    } else if (field === 4 && wire === 2) {
      const [start, stop] = cursor.bytes()
      const inner = new PbfCursor(cursor.buf, start, stop)
      layer.values.push(readValue(inner, stop))
    } else if (field === 5 && wire === 0) {
      layer.extent = cursor.varint()
    } else {
      cursor.skip(wire)
    }
  }
  if (!wanted.has(layer.name)) return null
  for (const [start, stop] of featureRanges) {
    const inner = new PbfCursor(cursor.buf, start, stop)
    const feature: RawFeature = { type: 0, tags: [], geometry: [0, 0] }
    while (inner.pos < stop) {
      const tag = inner.varint()
      const field = tag >> 3
      const wire = tag & 7
      if (field === 2 && wire === 2) feature.tags = readPacked(inner)
      else if (field === 3 && wire === 0) feature.type = inner.varint()
      else if (field === 4 && wire === 2) feature.geometry = inner.bytes() as [number, number]
      else inner.skip(wire)
    }
    layer.features.push(feature)
  }
  return layer
}

function readLayers(data: Uint8Array, wanted: ReadonlySet<string>) {
  const cursor = new PbfCursor(data)
  const layers: RawLayer[] = []
  while (cursor.pos < cursor.end) {
    const tag = cursor.varint()
    const field = tag >> 3
    const wire = tag & 7
    if (field === 3 && wire === 2) {
      const [start, end] = cursor.bytes()
      const layer = readLayer(new PbfCursor(data, start, end), end, wanted)
      if (layer) layers.push(layer)
    } else {
      cursor.skip(wire)
    }
  }
  return layers
}

function featureProperties(layer: RawLayer, feature: RawFeature) {
  const properties: Record<string, string | number | boolean | null> = {}
  for (let index = 0; index + 1 < feature.tags.length; index += 2) {
    const key = layer.keys[feature.tags[index]!]
    if (key !== undefined) properties[key] = layer.values[feature.tags[index + 1]!] ?? null
  }
  return properties
}

function decodeLines(data: Uint8Array, range: [number, number]) {
  const cursor = new PbfCursor(data, range[0], range[1])
  const lines: Array<Array<[number, number]>> = []
  let x = 0
  let y = 0
  let current: Array<[number, number]> | null = null
  while (cursor.pos < range[1]) {
    const command = cursor.varint()
    const id = command & 7
    const count = command >> 3
    if (id === 1 || id === 2) {
      for (let index = 0; index < count; index += 1) {
        x += zigzag(cursor.varint())
        y += zigzag(cursor.varint())
        if (id === 1) {
          if (current && current.length > 1) lines.push(current)
          current = [[x, y]]
        } else {
          current?.push([x, y])
        }
      }
    } else if (id === 7) { /* ClosePath : sans objet pour une ligne. */ } else {
      break
    }
  }
  if (current && current.length > 1) lines.push(current)
  return lines
}

/** Coupe une polyligne (coordonnées de tuile) au carré [0, extent]. */
function clipPolylineToTile(points: Array<[number, number]>, extent: number) {
  const pieces: Array<Array<[number, number]>> = []
  let current: Array<[number, number]> = []
  const inside = (p: [number, number]) => p[0] >= 0 && p[0] <= extent && p[1] >= 0 && p[1] <= extent

  for (let index = 0; index + 1 < points.length; index += 1) {
    const a = points[index]!
    const b = points[index + 1]!
    // Liang–Barsky
    let t0 = 0
    let t1 = 1
    const dx = b[0] - a[0]
    const dy = b[1] - a[1]
    const checks: Array<[number, number]> = [[-dx, a[0]], [dx, extent - a[0]], [-dy, a[1]], [dy, extent - a[1]]]
    let visible = true
    for (const [p, q] of checks) {
      if (p === 0) { if (q < 0) { visible = false; break } continue }
      const r = q / p
      if (p < 0) { if (r > t1) { visible = false; break } if (r > t0) t0 = r } else { if (r < t0) { visible = false; break } if (r < t1) t1 = r }
    }
    if (!visible) {
      if (current.length > 1) pieces.push(current)
      current = []
      continue
    }
    const start: [number, number] = [a[0] + dx * t0, a[1] + dy * t0]
    const end: [number, number] = [a[0] + dx * t1, a[1] + dy * t1]
    if (!current.length || t0 > 0 || !inside(a)) {
      if (current.length > 1 && (t0 > 0 || !inside(a))) { pieces.push(current); current = [] }
      if (!current.length) current.push(start)
    }
    current.push(end)
    if (t1 < 1) {
      if (current.length > 1) pieces.push(current)
      current = []
    }
  }
  if (current.length > 1) pieces.push(current)
  return pieces
}

export function tileToLonLat(z: number, x: number, y: number, px: number, py: number, extent: number): RailLonLat {
  const n = 2 ** z
  const lon = ((x + px / extent) / n) * 360 - 180
  const mercator = Math.PI * (1 - (2 * (y + py / extent)) / n)
  const lat = (Math.atan(Math.sinh(mercator)) * 180) / Math.PI
  return [lon, lat]
}

export function lonLatToTile(lon: number, lat: number, z: number) {
  const n = 2 ** z
  const x = ((lon + 180) / 360) * n
  const rad = (lat * Math.PI) / 180
  const y = ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n
  return { x, y }
}

/**
 * Toutes les lignes de la couche `transportation` d'une tuile, comme les
 * renvoie la carte (`querySourceFeatures`, zone tampon comprise). Sert aux
 * mesures hors navigateur de l'aide au tracé.
 */
export function decodeTransportationFeaturesFromTile(input: ArrayBuffer | Uint8Array, tile: RailTileId) {
  const data = input instanceof Uint8Array ? input : new Uint8Array(input)
  const out: Array<{ properties: Record<string, string | number | boolean | null>; geometry: { type: 'LineString'; coordinates: RailLonLat[] } }> = []
  if (!data.length) return out
  for (const layer of readLayers(data, new Set(['transportation']))) {
    for (const feature of layer.features) {
      if (feature.type !== 2) continue
      const properties = featureProperties(layer, feature)
      for (const line of decodeLines(data, feature.geometry)) {
        const coordinates = line.map(([px, py]) => tileToLonLat(tile.z, tile.x, tile.y, px, py, layer.extent))
        if (coordinates.length >= 2) out.push({ properties, geometry: { type: 'LineString', coordinates } })
      }
    }
  }
  return out
}

/** Sous-classes OpenMapTiles `rail` exploitables par un train de voyageurs. */
const MAINLINE_SUBCLASSES = new Set(['rail', 'narrow_gauge'])

/**
 * Extrait les voies ferrées d'une tuile OpenMapTiles (couche `transportation`).
 * Les voies de service (garages, embranchements, faisceaux) sont ignorées :
 * elles créeraient de faux raccourcis.
 */
export function decodeRailPolylinesFromTile(
  input: ArrayBuffer | Uint8Array,
  tile: RailTileId,
): RailPolyline[] {
  const data = input instanceof Uint8Array ? input : new Uint8Array(input)
  if (!data.length) return []
  const out: RailPolyline[] = []
  for (const layer of readLayers(data, new Set(['transportation']))) {
    for (const feature of layer.features) {
      if (feature.type !== 2) continue
      const properties = featureProperties(layer, feature)
      const kind = String(properties.class ?? '')
      if (kind !== 'rail' && kind !== 'transit') continue
      const subclass = String(properties.subclass ?? (kind === 'rail' ? 'rail' : 'transit'))
      if (kind === 'rail' && !MAINLINE_SUBCLASSES.has(subclass)) continue
      if (kind === 'transit' && subclass === 'monorail') continue
      if (properties.service) continue
      const brunnel = String(properties.brunnel ?? '')
      for (const line of decodeLines(data, feature.geometry)) {
        for (const piece of clipPolylineToTile(line, layer.extent)) {
          const coordinates = piece.map(([px, py]) => tileToLonLat(tile.z, tile.x, tile.y, px, py, layer.extent))
          if (coordinates.length < 2) continue
          out.push({ coordinates, tunnel: brunnel === 'tunnel', bridge: brunnel === 'bridge', transit: kind === 'transit' })
        }
      }
    }
  }
  return out
}

export interface DecodedPointFeature {
  layer: string
  properties: Record<string, string | number | boolean | null>
  coordinates: RailLonLat
}

/**
 * Points nommés d'une tuile (gares, arrêts, quartiers, équipements) : utilisés
 * pour proposer de vrais noms de stations. Seuls les points situés dans la
 * tuile elle-même sont gardés (pas ceux de la zone tampon).
 */
export function decodePointFeaturesFromTile(
  input: ArrayBuffer | Uint8Array,
  tile: RailTileId,
  layers: readonly string[],
): DecodedPointFeature[] {
  const data = input instanceof Uint8Array ? input : new Uint8Array(input)
  if (!data.length) return []
  const out: DecodedPointFeature[] = []
  for (const layer of readLayers(data, new Set(layers))) {
    for (const feature of layer.features) {
      if (feature.type !== 1) continue
      const properties = featureProperties(layer, feature)
      if (!properties.name) continue
      const cursor = new PbfCursor(data, feature.geometry[0], feature.geometry[1])
      let x = 0
      let y = 0
      while (cursor.pos < feature.geometry[1]) {
        const command = cursor.varint()
        const id = command & 7
        const count = command >> 3
        if (id !== 1) break
        for (let index = 0; index < count; index += 1) {
          x += zigzag(cursor.varint())
          y += zigzag(cursor.varint())
          if (x < 0 || y < 0 || x > layer.extent || y > layer.extent) continue
          out.push({ layer: layer.name, properties, coordinates: tileToLonLat(tile.z, tile.x, tile.y, x, y, layer.extent) })
        }
      }
    }
  }
  return out
}

/** Tuiles nécessaires pour couvrir le périmètre de jeu (et une marge). */
export function territoryRailTiles(
  center: { longitude: number, latitude: number },
  radiusKm: number,
  zoom = 11,
  marginKm = 4,
  maxTiles = 320,
): RailTileId[] {
  const extentKm = Math.max(2, radiusKm + marginKm)
  const latDelta = extentKm / 110.574
  const lonDelta = extentKm / (111.32 * Math.max(0.2, Math.cos((center.latitude * Math.PI) / 180)))
  let z = zoom
  for (;;) {
    const nw = lonLatToTile(center.longitude - lonDelta, Math.min(85, center.latitude + latDelta), z)
    const se = lonLatToTile(center.longitude + lonDelta, Math.max(-85, center.latitude - latDelta), z)
    const x0 = Math.floor(nw.x)
    const x1 = Math.floor(se.x)
    const y0 = Math.floor(nw.y)
    const y1 = Math.floor(se.y)
    const count = (x1 - x0 + 1) * (y1 - y0 + 1)
    if (count > maxTiles && z > 9) { z -= 1; continue }
    const tiles: RailTileId[] = []
    // Du centre vers l'extérieur : le cœur du réseau est disponible en premier.
    const cx = (x0 + x1) / 2
    const cy = (y0 + y1) / 2
    for (let x = x0; x <= x1; x += 1) {
      for (let y = y0; y <= y1; y += 1) tiles.push({ z, x, y })
    }
    tiles.sort((a, b) => Math.hypot(a.x - cx, a.y - cy) - Math.hypot(b.x - cx, b.y - cy))
    return tiles
  }
}

/* =========================================================
 * 2. Graphe ferroviaire
 * ========================================================= */

const EARTH_M = 111_320

export interface RailGraphEdge {
  a: number
  b: number
  /** Coordonnées projetées (m) entrelacées x0,y0,x1,y1… */
  xy: number[]
  length: number
  tunnel: boolean
  /** Raccord ajouté par le recousage (1 bord de tuile, 2 prolongement, 3 branche parallèle). */
  healed?: 1 | 2 | 3
}

export interface RailGraphNode {
  x: number
  y: number
  edges: number[]
}

export interface RailGraph {
  origin: RailLonLat
  lonScale: number
  nodes: RailGraphNode[]
  edges: RailGraphEdge[]
  cellMeters: number
  /** Index spatial des segments : cellule → [edge, segment, edge, segment…]. */
  grid: Map<string, number[]>
  totalLengthKm: number
}

function cellKey(cx: number, cy: number) {
  return `${cx}:${cy}`
}

export function buildRailGraph(polylines: readonly RailPolyline[], originInput?: RailLonLat): RailGraph | null {
  const usable = polylines.filter(line => line.coordinates.length > 1)
  if (!usable.length) return null
  const origin: RailLonLat = originInput ?? usable[0]!.coordinates[0]!
  const lonScale = EARTH_M * Math.cos((origin[1] * Math.PI) / 180)
  const project = (point: RailLonLat) => [(point[0] - origin[0]) * lonScale, (point[1] - origin[1]) * EARTH_M] as [number, number]

  const lines = usable.map(line => ({
    points: line.coordinates.map(project),
    tunnel: Boolean(line.tunnel),
  }))

  // --- Nœuds : extrémités regroupées (bords de tuiles, fins de ligne). ---
  const SNAP = 6
  const nodeCell = 12
  const nodes: RailGraphNode[] = []
  const nodeGrid = new Map<string, number[]>()
  const nodeFor = (point: [number, number], tolerance = SNAP) => {
    const cx = Math.floor(point[0] / nodeCell)
    const cy = Math.floor(point[1] / nodeCell)
    let best = -1
    let bestDistance = tolerance
    for (let dx = -1; dx <= 1; dx += 1) {
      for (let dy = -1; dy <= 1; dy += 1) {
        for (const index of nodeGrid.get(cellKey(cx + dx, cy + dy)) ?? []) {
          const node = nodes[index]!
          const distance = Math.hypot(node.x - point[0], node.y - point[1])
          if (distance <= bestDistance) { best = index; bestDistance = distance }
        }
      }
    }
    if (best >= 0) return best
    const index = nodes.length
    nodes.push({ x: point[0], y: point[1], edges: [] })
    const key = cellKey(cx, cy)
    const bucket = nodeGrid.get(key)
    if (bucket) bucket.push(index)
    else nodeGrid.set(key, [index])
    return index
  }
  const findNode = (point: [number, number], tolerance: number) => {
    const cx = Math.floor(point[0] / nodeCell)
    const cy = Math.floor(point[1] / nodeCell)
    let best = -1
    let bestDistance = tolerance
    for (let dx = -1; dx <= 1; dx += 1) {
      for (let dy = -1; dy <= 1; dy += 1) {
        for (const index of nodeGrid.get(cellKey(cx + dx, cy + dy)) ?? []) {
          const node = nodes[index]!
          const distance = Math.hypot(node.x - point[0], node.y - point[1])
          if (distance <= bestDistance) { best = index; bestDistance = distance }
        }
      }
    }
    return best
  }

  for (const line of lines) {
    nodeFor(line.points[0]!)
    nodeFor(line.points[line.points.length - 1]!)
  }

  // --- Sommets intérieurs partagés entre deux lignes : vrais aiguillages. ---
  const vertexCell = 4
  const vertexOwners = new Map<string, Array<[number, number]>>()
  lines.forEach((line, lineIndex) => {
    for (let index = 1; index < line.points.length - 1; index += 1) {
      const point = line.points[index]!
      const key = cellKey(Math.round(point[0] / vertexCell), Math.round(point[1] / vertexCell))
      const bucket = vertexOwners.get(key)
      if (bucket) bucket.push([lineIndex, index])
      else vertexOwners.set(key, [[lineIndex, index]])
    }
  })
  for (const owners of vertexOwners.values()) {
    if (new Set(owners.map(owner => owner[0])).size < 2) continue
    for (const [lineIndex, index] of owners) nodeFor(lines[lineIndex]!.points[index]!, 2.5)
  }

  // --- Extrémités posées au milieu d'un segment d'une autre ligne (jonction en T). ---
  const segmentCell = 60
  const segmentGrid = new Map<string, Array<[number, number]>>()
  lines.forEach((line, lineIndex) => {
    for (let index = 0; index + 1 < line.points.length; index += 1) {
      const a = line.points[index]!
      const b = line.points[index + 1]!
      const minX = Math.floor(Math.min(a[0], b[0]) / segmentCell)
      const maxX = Math.floor(Math.max(a[0], b[0]) / segmentCell)
      const minY = Math.floor(Math.min(a[1], b[1]) / segmentCell)
      const maxY = Math.floor(Math.max(a[1], b[1]) / segmentCell)
      for (let cx = minX; cx <= maxX; cx += 1) {
        for (let cy = minY; cy <= maxY; cy += 1) {
          const key = cellKey(cx, cy)
          const bucket = segmentGrid.get(key)
          if (bucket) bucket.push([lineIndex, index])
          else segmentGrid.set(key, [[lineIndex, index]])
        }
      }
    }
  })
  const inserts = new Map<number, Array<{ after: number, point: [number, number], t: number }>>()
  const endpointNodes = new Set<number>()
  for (const line of lines) {
    endpointNodes.add(findNode(line.points[0]!, SNAP))
    endpointNodes.add(findNode(line.points[line.points.length - 1]!, SNAP))
  }
  for (const nodeIndex of endpointNodes) {
    if (nodeIndex < 0) continue
    const node = nodes[nodeIndex]!
    const key = cellKey(Math.floor(node.x / segmentCell), Math.floor(node.y / segmentCell))
    for (const [lineIndex, index] of segmentGrid.get(key) ?? []) {
      const points = lines[lineIndex]!.points
      const a = points[index]!
      const b = points[index + 1]!
      const dx = b[0] - a[0]
      const dy = b[1] - a[1]
      const length2 = dx * dx + dy * dy
      if (length2 < 1) continue
      const t = ((node.x - a[0]) * dx + (node.y - a[1]) * dy) / length2
      if (t <= 0.02 || t >= 0.98) continue
      const px = a[0] + dx * t
      const py = a[1] + dy * t
      if (Math.hypot(px - node.x, py - node.y) > 4) continue
      const list = inserts.get(lineIndex) ?? []
      list.push({ after: index, point: [node.x, node.y], t })
      inserts.set(lineIndex, list)
    }
  }
  for (const [lineIndex, list] of inserts) {
    const points = lines[lineIndex]!.points
    list.sort((first, second) => second.after - first.after || second.t - first.t)
    for (const item of list) points.splice(item.after + 1, 0, item.point)
  }

  // --- Arêtes : découpe de chaque ligne aux nœuds rencontrés. ---
  const edges: RailGraphEdge[] = []
  const edgeKeys = new Set<string>()
  const pushEdge = (a: number, b: number, points: Array<[number, number]>, tunnel: boolean) => {
    if (a === b && points.length < 3) return
    let length = 0
    for (let index = 1; index < points.length; index += 1) {
      length += Math.hypot(points[index]![0] - points[index - 1]![0], points[index]![1] - points[index - 1]![1])
    }
    if (length < 1) return
    const key = `${Math.min(a, b)}:${Math.max(a, b)}:${Math.round(length / 5)}`
    if (edgeKeys.has(key)) return
    edgeKeys.add(key)
    const xy: number[] = []
    for (const point of points) xy.push(point[0], point[1])
    // Les extrémités prennent exactement la position du nœud.
    xy[0] = nodes[a]!.x
    xy[1] = nodes[a]!.y
    xy[xy.length - 2] = nodes[b]!.x
    xy[xy.length - 1] = nodes[b]!.y
    const index = edges.length
    edges.push({ a, b, xy, length, tunnel })
    nodes[a]!.edges.push(index)
    if (b !== a) nodes[b]!.edges.push(index)
  }
  for (const line of lines) {
    let startNode = findNode(line.points[0]!, SNAP)
    let buffer: Array<[number, number]> = [line.points[0]!]
    for (let index = 1; index < line.points.length; index += 1) {
      const point = line.points[index]!
      buffer.push(point)
      const isLast = index === line.points.length - 1
      const node = findNode(point, isLast ? SNAP : 2.5)
      if (node >= 0 && (isLast || node !== startNode || buffer.length > 2)) {
        if (node !== startNode || buffer.length > 2) pushEdge(startNode, node, buffer, line.tunnel)
        startNode = node
        buffer = [point]
      }
    }
  }

  healRailGraph(nodes, edges)

  const cellMeters = 250
  const grid = new Map<string, number[]>()
  let total = 0
  edges.forEach((edge, edgeIndex) => {
    total += edge.length
    for (let index = 0; index + 3 < edge.xy.length; index += 2) {
      const ax = edge.xy[index]!
      const ay = edge.xy[index + 1]!
      const bx = edge.xy[index + 2]!
      const by = edge.xy[index + 3]!
      const minX = Math.floor(Math.min(ax, bx) / cellMeters)
      const maxX = Math.floor(Math.max(ax, bx) / cellMeters)
      const minY = Math.floor(Math.min(ay, by) / cellMeters)
      const maxY = Math.floor(Math.max(ay, by) / cellMeters)
      for (let cx = minX; cx <= maxX; cx += 1) {
        for (let cy = minY; cy <= maxY; cy += 1) {
          const key = cellKey(cx, cy)
          const bucket = grid.get(key)
          if (bucket) bucket.push(edgeIndex, index / 2)
          else grid.set(key, [edgeIndex, index / 2])
        }
      }
    }
  })

  return { origin, lonScale, nodes, edges, cellMeters, grid, totalLengthKm: total / 1000 }
}

/**
 * Recoud le graphe là où les données cartographiques l'ont coupé.
 *
 * 1. Bords de tuiles : une même voie découpée par deux tuiles voisines, dont les
 *    géométries simplifiées ne tombent pas exactement au même endroit (8–15 m).
 * 2. Aiguillages simplifiés : une branche dont l'extrémité s'arrête quelques
 *    mètres avant la voie qu'elle rejoint.
 *
 * Seuls les culs-de-sac sont concernés, et seulement dans le prolongement de leur
 * voie : deux voies parallèles qui s'arrêtent côte à côte ne sont jamais reliées,
 * ni une voie qui s'arrête devant une ligne perpendiculaire.
 */
function healRailGraph(nodes: RailGraphNode[], edges: RailGraphEdge[]) {
  const ENDPOINT_GAP = 30
  const RAY_LENGTH = 55
  const RAY_ANGLE = Math.cos((40 * Math.PI) / 180)
  const MERGE_ANGLE = Math.cos((40 * Math.PI) / 180)
  const cell = 60

  const edgeLength = (xy: number[]) => {
    let length = 0
    for (let index = 2; index < xy.length; index += 2) length += Math.hypot(xy[index]! - xy[index - 2]!, xy[index + 1]! - xy[index - 1]!)
    return length
  }
  const addEdge = (a: number, b: number, xy: number[], tunnel: boolean, healed?: 1 | 2 | 3) => {
    const index = edges.length
    edges.push({ a, b, xy, length: Math.max(0.5, edgeLength(xy)), tunnel, ...(healed ? { healed } : {}) })
    nodes[a]!.edges.push(index)
    if (b !== a) nodes[b]!.edges.push(index)
    return index
  }
  /** Direction de sortie d'un cul-de-sac : de la voie vers le vide. */
  const outward = (nodeIndex: number): [number, number] | null => {
    const edge = edges[nodes[nodeIndex]!.edges[0]!]
    if (!edge) return null
    const count = edge.xy.length / 2
    const fromA = edge.a === nodeIndex
    const ox = nodes[nodeIndex]!.x
    const oy = nodes[nodeIndex]!.y
    let walked = 0
    let tx = ox
    let ty = oy
    for (let step = 1; step < count && walked < 40; step += 1) {
      const index = fromA ? step : count - 1 - step
      const px = edge.xy[index * 2]!
      const py = edge.xy[index * 2 + 1]!
      walked += Math.hypot(px - tx, py - ty)
      tx = px
      ty = py
    }
    const vx = ox - tx
    const vy = oy - ty
    const length = Math.hypot(vx, vy)
    return length > 0.5 ? [vx / length, vy / length] : null
  }

  // Index spatial des segments existants, et des culs-de-sac.
  const segmentGrid = new Map<string, Array<[number, number]>>()
  const indexEdge = (edgeIndex: number) => {
    const xy = edges[edgeIndex]!.xy
    for (let segment = 0; segment + 3 < xy.length; segment += 2) {
      const minX = Math.floor(Math.min(xy[segment]!, xy[segment + 2]!) / cell)
      const maxX = Math.floor(Math.max(xy[segment]!, xy[segment + 2]!) / cell)
      const minY = Math.floor(Math.min(xy[segment + 1]!, xy[segment + 3]!) / cell)
      const maxY = Math.floor(Math.max(xy[segment + 1]!, xy[segment + 3]!) / cell)
      for (let cx = minX; cx <= maxX; cx += 1) {
        for (let cy = minY; cy <= maxY; cy += 1) {
          const key = cellKey(cx, cy)
          const bucket = segmentGrid.get(key)
          if (bucket) bucket.push([edgeIndex, segment / 2])
          else segmentGrid.set(key, [[edgeIndex, segment / 2]])
        }
      }
    }
  }
  edges.forEach((_, index) => indexEdge(index))
  const deadEnds = nodes.map((node, index) => ({ node, index })).filter(item => item.node.edges.length === 1)
  const deadGrid = new Map<string, number[]>()
  for (const { node, index } of deadEnds) {
    const key = cellKey(Math.floor(node.x / cell), Math.floor(node.y / cell))
    const bucket = deadGrid.get(key)
    if (bucket) bucket.push(index)
    else deadGrid.set(key, [index])
  }
  const healed = new Set<number>()

  // 1. Cul-de-sac face à cul-de-sac (bord de tuile, voie coupée).
  for (const { node, index } of deadEnds) {
    if (healed.has(index)) continue
    const out = outward(index)
    if (!out) continue
    const cx = Math.floor(node.x / cell)
    const cy = Math.floor(node.y / cell)
    let best = -1
    let bestDistance = ENDPOINT_GAP
    for (let dx = -1; dx <= 1; dx += 1) {
      for (let dy = -1; dy <= 1; dy += 1) {
        for (const other of deadGrid.get(cellKey(cx + dx, cy + dy)) ?? []) {
          if (other === index || healed.has(other)) continue
          const target = nodes[other]!
          const vx = target.x - node.x
          const vy = target.y - node.y
          const distance = Math.hypot(vx, vy)
          if (distance >= bestDistance || distance < 0.01) continue
          const otherOut = outward(other)
          if (!otherOut) continue
          // Les deux voies doivent se faire face, dans le prolongement l'une de l'autre.
          const facing = (out[0] * vx + out[1] * vy) / distance
          const facingBack = -(otherOut[0] * vx + otherOut[1] * vy) / distance
          const aligned = -(out[0] * otherOut[0] + out[1] * otherOut[1])
          if (distance > 9 && (facing < MERGE_ANGLE || facingBack < MERGE_ANGLE)) continue
          if (aligned < MERGE_ANGLE) continue
          best = other
          bestDistance = distance
        }
      }
    }
    if (best < 0) continue
    const target = nodes[best]!
    const created = addEdge(index, best, [node.x, node.y, target.x, target.y], false, 1)
    indexEdge(created)
    healed.add(index)
    healed.add(best)
  }

  // 2. Branche arrêtée avant la voie qu'elle rejoint : on prolonge jusqu'au rail.
  for (const { node, index } of deadEnds) {
    if (healed.has(index) || nodes[index]!.edges.length !== 1) continue
    const out = outward(index)
    if (!out) continue
    const own = nodes[index]!.edges[0]!
    const ex = node.x + out[0] * RAY_LENGTH
    const ey = node.y + out[1] * RAY_LENGTH
    const minX = Math.floor(Math.min(node.x, ex) / cell)
    const maxX = Math.floor(Math.max(node.x, ex) / cell)
    const minY = Math.floor(Math.min(node.y, ey) / cell)
    const maxY = Math.floor(Math.max(node.y, ey) / cell)
    let hit: { edge: number, segment: number, t: number, along: number, x: number, y: number } | null = null
    const seen = new Set<string>()
    for (let cx = minX; cx <= maxX; cx += 1) {
      for (let cy = minY; cy <= maxY; cy += 1) {
        for (const [edgeIndex, segment] of segmentGrid.get(cellKey(cx, cy)) ?? []) {
          const key = `${edgeIndex}:${segment}`
          if (seen.has(key) || edgeIndex === own) continue
          seen.add(key)
          const edge = edges[edgeIndex]!
          if (edge.a === index || edge.b === index || edge.a === edge.b) continue
          // Entrée périmée : l'arête a été raccourcie par une coupure précédente.
          if (segment * 2 + 3 >= edge.xy.length) continue
          const ax = edge.xy[segment * 2]!
          const ay = edge.xy[segment * 2 + 1]!
          const bx = edge.xy[segment * 2 + 2]!
          const by = edge.xy[segment * 2 + 3]!
          const sx = bx - ax
          const sy = by - ay
          const segmentLength = Math.hypot(sx, sy)
          if (segmentLength < 0.5) continue
          // La branche doit rejoindre la voie en biais, pas la croiser à angle droit.
          if (Math.abs((out[0] * sx + out[1] * sy) / segmentLength) < RAY_ANGLE) continue
          const denominator = out[0] * sy - out[1] * sx
          let along: number
          let t: number
          if (Math.abs(denominator) < 1e-9) continue
          along = ((ax - node.x) * sy - (ay - node.y) * sx) / denominator
          t = ((ax - node.x) * out[1] - (ay - node.y) * out[0]) / denominator
          if (t < 0 || t > 1 || along < 0.3 || along > RAY_LENGTH) continue
          if (!hit || along < hit.along) hit = { edge: edgeIndex, segment, t, along, x: ax + sx * t, y: ay + sy * t }
        }
      }
    }
    // 3. Branche presque parallèle qui finit à côté de la voie (aiguillage simplifié
    //    par la carte) : on la raccorde au point le plus proche, s'il est devant elle.
    let parallel = false
    if (!hit) {
      parallel = true
      let bestDistance = 18
      for (let cx = Math.floor((node.x - 20) / cell); cx <= Math.floor((node.x + 20) / cell); cx += 1) {
        for (let cy = Math.floor((node.y - 20) / cell); cy <= Math.floor((node.y + 20) / cell); cy += 1) {
          for (const [edgeIndex, segment] of segmentGrid.get(cellKey(cx, cy)) ?? []) {
            if (edgeIndex === own) continue
            const edge = edges[edgeIndex]!
            if (edge.a === index || edge.b === index || edge.a === edge.b || segment * 2 + 3 >= edge.xy.length) continue
            const ax = edge.xy[segment * 2]!
            const ay = edge.xy[segment * 2 + 1]!
            const sx = edge.xy[segment * 2 + 2]! - ax
            const sy = edge.xy[segment * 2 + 3]! - ay
            const segmentLength = Math.hypot(sx, sy)
            if (segmentLength < 0.5) continue
            if (Math.abs((out[0] * sx + out[1] * sy) / segmentLength) < Math.cos((30 * Math.PI) / 180)) continue
            const t = Math.max(0, Math.min(1, ((node.x - ax) * sx + (node.y - ay) * sy) / (segmentLength * segmentLength)))
            const px = ax + sx * t
            const py = ay + sy * t
            const distance = Math.hypot(px - node.x, py - node.y)
            if (distance >= bestDistance || distance < 0.3) continue
            // Le point de jonction ne doit pas être derrière la fin de la branche.
            if ((px - node.x) * out[0] + (py - node.y) * out[1] < -2) continue
            bestDistance = distance
            hit = { edge: edgeIndex, segment, t, along: distance, x: px, y: py }
          }
        }
      }
    }
    if (!hit) continue
    const edge = edges[hit.edge]!
    // Point de jonction : sur un nœud existant s'il est tout près, sinon on coupe l'arête.
    let junction: number
    const nodeA = nodes[edge.a]!
    const nodeB = nodes[edge.b]!
    if (Math.hypot(nodeA.x - hit.x, nodeA.y - hit.y) < 3) junction = edge.a
    else if (Math.hypot(nodeB.x - hit.x, nodeB.y - hit.y) < 3) junction = edge.b
    else {
      junction = nodes.length
      nodes.push({ x: hit.x, y: hit.y, edges: [] })
      const first = [...edge.xy.slice(0, hit.segment * 2 + 2), hit.x, hit.y]
      const second = [hit.x, hit.y, ...edge.xy.slice(hit.segment * 2 + 2)]
      const originalB = edge.b
      edge.xy = first
      edge.b = junction
      edge.length = Math.max(0.5, edgeLength(first))
      nodes[junction]!.edges.push(hit.edge)
      const bEdges = nodes[originalB]!.edges
      const position = bEdges.indexOf(hit.edge)
      if (position >= 0) bEdges.splice(position, 1)
      const tail = addEdge(junction, originalB, second, edge.tunnel)
      indexEdge(tail)
    }
    const created = addEdge(index, junction, [node.x, node.y, nodes[junction]!.x, nodes[junction]!.y], false, parallel ? 3 : 2)
    indexEdge(created)
    healed.add(index)
  }
}

function projectPoint(graph: RailGraph, point: RailLonLat): [number, number] {
  return [(point[0] - graph.origin[0]) * graph.lonScale, (point[1] - graph.origin[1]) * EARTH_M]
}

function unprojectPoint(graph: RailGraph, x: number, y: number): RailLonLat {
  return [graph.origin[0] + x / graph.lonScale, graph.origin[1] + y / EARTH_M]
}

/* =========================================================
 * 3. Accroche aux voies
 * ========================================================= */

export interface RailSnap {
  edge: number
  segment: number
  /** Distance le long de l'arête depuis le nœud `a` (m). */
  along: number
  x: number
  y: number
  distance: number
}

function edgeCumulative(edge: RailGraphEdge, segment: number) {
  let length = 0
  for (let index = 0; index < segment; index += 1) {
    length += Math.hypot(edge.xy[index * 2 + 2]! - edge.xy[index * 2]!, edge.xy[index * 2 + 3]! - edge.xy[index * 2 + 1]!)
  }
  return length
}

export function snapCandidatesOnRailGraph(graph: RailGraph, point: RailLonLat, maxDistanceMeters: number, limit = 6): RailSnap[] {
  const [px, py] = projectPoint(graph, point)
  const rings = Math.max(1, Math.ceil(maxDistanceMeters / graph.cellMeters))
  const cx = Math.floor(px / graph.cellMeters)
  const cy = Math.floor(py / graph.cellMeters)
  const bestByEdge = new Map<number, RailSnap>()
  for (let dx = -rings; dx <= rings; dx += 1) {
    for (let dy = -rings; dy <= rings; dy += 1) {
      const bucket = graph.grid.get(cellKey(cx + dx, cy + dy))
      if (!bucket) continue
      for (let index = 0; index + 1 < bucket.length; index += 2) {
        const edgeIndex = bucket[index]!
        const segment = bucket[index + 1]!
        const edge = graph.edges[edgeIndex]!
        const ax = edge.xy[segment * 2]!
        const ay = edge.xy[segment * 2 + 1]!
        const bx = edge.xy[segment * 2 + 2]!
        const by = edge.xy[segment * 2 + 3]!
        const vx = bx - ax
        const vy = by - ay
        const length2 = vx * vx + vy * vy
        const t = length2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / length2)) : 0
        const sx = ax + vx * t
        const sy = ay + vy * t
        const distance = Math.hypot(px - sx, py - sy)
        if (distance > maxDistanceMeters) continue
        const previous = bestByEdge.get(edgeIndex)
        if (previous && previous.distance <= distance) continue
        bestByEdge.set(edgeIndex, {
          edge: edgeIndex,
          segment,
          along: edgeCumulative(edge, segment) + Math.sqrt(length2) * t,
          x: sx,
          y: sy,
          distance,
        })
      }
    }
  }
  return [...bestByEdge.values()].sort((a, b) => a.distance - b.distance).slice(0, limit)
}

export function snapPointToRailGraph(graph: RailGraph | null | undefined, point: RailLonLat, maxDistanceMeters: number): RailLonLat | null {
  if (!graph) return null
  const best = snapCandidatesOnRailGraph(graph, point, maxDistanceMeters, 1)[0]
  return best ? unprojectPoint(graph, best.x, best.y) : null
}

/* =========================================================
 * 4. Itinéraire ferroviaire (virages impossibles interdits)
 * ========================================================= */

/** Direction (vecteur unitaire) d'une arête parcourue, au départ ou à l'arrivée. */
function edgeHeading(edge: RailGraphEdge, forward: boolean, atStart: boolean, sampleMeters = 45): [number, number] {
  const count = edge.xy.length / 2
  // Point de référence : l'extrémité concernée, puis on remonte ~sampleMeters.
  const pointAt = (index: number) => [edge.xy[index * 2]!, edge.xy[index * 2 + 1]!] as [number, number]
  let fromIndex: number
  let step: number
  // Sens de parcours : forward = a → b.
  if (atStart) { fromIndex = forward ? 0 : count - 1; step = forward ? 1 : -1 } else { fromIndex = forward ? count - 1 : 0; step = forward ? -1 : 1 }
  const origin = pointAt(fromIndex)
  let walked = 0
  let index = fromIndex
  let target = origin
  while (walked < sampleMeters) {
    const next = index + step
    if (next < 0 || next >= count) break
    const point = pointAt(next)
    walked += Math.hypot(point[0] - target[0], point[1] - target[1])
    target = point
    index = next
  }
  let vx = target[0] - origin[0]
  let vy = target[1] - origin[1]
  // À l'arrivée, la direction de déplacement va du point remonté vers l'extrémité.
  if (!atStart) { vx = -vx; vy = -vy }
  const length = Math.hypot(vx, vy) || 1
  return [vx / length, vy / length]
}

class MinHeap {
  private keys: number[] = []
  private values: number[] = []
  get size() { return this.keys.length }
  push(key: number, value: number) {
    this.keys.push(key)
    this.values.push(value)
    let index = this.keys.length - 1
    while (index > 0) {
      const parent = (index - 1) >> 1
      if (this.keys[parent]! <= this.keys[index]!) break
      this.swap(index, parent)
      index = parent
    }
  }

  pop(): [number, number] | null {
    if (!this.keys.length) return null
    const key = this.keys[0]!
    const value = this.values[0]!
    const lastKey = this.keys.pop()!
    const lastValue = this.values.pop()!
    if (this.keys.length) {
      this.keys[0] = lastKey
      this.values[0] = lastValue
      let index = 0
      for (;;) {
        const left = index * 2 + 1
        const right = left + 1
        let smallest = index
        if (left < this.keys.length && this.keys[left]! < this.keys[smallest]!) smallest = left
        if (right < this.keys.length && this.keys[right]! < this.keys[smallest]!) smallest = right
        if (smallest === index) break
        this.swap(index, smallest)
        index = smallest
      }
    }
    return [key, value]
  }

  private swap(a: number, b: number) {
    ;[this.keys[a], this.keys[b]] = [this.keys[b]!, this.keys[a]!]
    ;[this.values[a], this.values[b]] = [this.values[b]!, this.values[a]!]
  }
}

export interface RailRouteOptions {
  maxSnapMeters?: number
  /** Déviation maximale tolérée à un aiguillage (degrés). */
  maxDeflectionDegrees?: number
  /** Longueur maximale admise par rapport au vol d'oiseau. */
  maxDetourRatio?: number
  /** Dernier recours : rebroussement autorisé à un aiguillage ou un heurtoir. */
  allowReversal?: boolean
}

function sliceEdge(edge: RailGraphEdge, fromAlong: number, toAlong: number): Array<[number, number]> {
  const forward = toAlong >= fromAlong
  const low = Math.min(fromAlong, toAlong)
  const high = Math.max(fromAlong, toAlong)
  const points: Array<[number, number]> = []
  let walked = 0
  const count = edge.xy.length / 2
  for (let index = 0; index + 1 < count; index += 1) {
    const ax = edge.xy[index * 2]!
    const ay = edge.xy[index * 2 + 1]!
    const bx = edge.xy[index * 2 + 2]!
    const by = edge.xy[index * 2 + 3]!
    const length = Math.hypot(bx - ax, by - ay)
    const next = walked + length
    if (next >= low && walked <= high && length > 0) {
      const t0 = Math.max(0, (low - walked) / length)
      const t1 = Math.min(1, (high - walked) / length)
      const start: [number, number] = [ax + (bx - ax) * t0, ay + (by - ay) * t0]
      const end: [number, number] = [ax + (bx - ax) * t1, ay + (by - ay) * t1]
      if (!points.length) points.push(start)
      points.push(end)
    }
    walked = next
    if (walked > high) break
  }
  return forward ? points : points.reverse()
}

function polylineLength(points: ReadonlyArray<[number, number]>) {
  let length = 0
  for (let index = 1; index < points.length; index += 1) length += Math.hypot(points[index]![0] - points[index - 1]![0], points[index]![1] - points[index - 1]![1])
  return length
}

function simplifyMeters(points: Array<[number, number]>, tolerance: number) {
  if (points.length <= 2) return points
  const keep = new Uint8Array(points.length)
  keep[0] = 1
  keep[points.length - 1] = 1
  const stack: Array<[number, number]> = [[0, points.length - 1]]
  while (stack.length) {
    const [first, last] = stack.pop()!
    const a = points[first]!
    const b = points[last]!
    const vx = b[0] - a[0]
    const vy = b[1] - a[1]
    const length = Math.hypot(vx, vy) || 1
    let maxDistance = 0
    let index = -1
    for (let cursor = first + 1; cursor < last; cursor += 1) {
      const p = points[cursor]!
      const distance = Math.abs((p[0] - a[0]) * vy - (p[1] - a[1]) * vx) / length
      if (distance > maxDistance) { maxDistance = distance; index = cursor }
    }
    if (index >= 0 && maxDistance > tolerance) {
      keep[index] = 1
      stack.push([first, index], [index, last])
    }
  }
  return points.filter((_, index) => keep[index])
}

/**
 * Plus court chemin ferroviaire entre deux points, en suivant les voies et en
 * respectant la géométrie d'un aiguillage. Retourne null si aucun itinéraire
 * ferroviaire plausible n'existe.
 */
/**
 * Itinéraire sur les voies. D'abord sans rebroussement ; si aucun chemin
 * n'existe (gare en impasse, raccordement manquant dans les données), on
 * autorise un rebroussement plutôt que de refuser le tracé.
 */
export function routeOnRailGraph(
  graph: RailGraph | null | undefined,
  from: RailLonLat,
  to: RailLonLat,
  options: RailRouteOptions = {},
): RailLonLat[] | null {
  const strict = routeOnRailGraphOnce(graph, from, to, options)
  if (strict || options.maxDeflectionDegrees !== undefined) return strict
  const sharp = routeOnRailGraphOnce(graph, from, to, { ...options, maxDeflectionDegrees: 179 })
  if (sharp) return sharp
  // Ultime recours : le train rebrousse en gare (aiguillage) ou au heurtoir,
  // plutôt que de refuser un tracé possible sur les voies.
  return routeOnRailGraphOnce(graph, from, to, { ...options, maxDeflectionDegrees: 180, allowReversal: true })
}

function routeOnRailGraphOnce(
  graph: RailGraph | null | undefined,
  from: RailLonLat,
  to: RailLonLat,
  options: RailRouteOptions = {},
): RailLonLat[] | null {
  if (!graph || !graph.edges.length) return null
  const maxSnap = options.maxSnapMeters ?? 850
  const maxDeflection = options.allowReversal ? -2 : Math.cos(((options.maxDeflectionDegrees ?? 80) * Math.PI) / 180)
  const maxDetour = options.maxDetourRatio ?? 4

  // Une grande gare compte des dizaines de voies parallèles : on garde assez de
  // candidats pour que le trajet puisse partir de la bonne (souterraine ou non).
  const starts = snapCandidatesOnRailGraph(graph, from, maxSnap, 28)
  const ends = snapCandidatesOnRailGraph(graph, to, maxSnap, 28)
  if (!starts.length || !ends.length) return null
  const [tx, ty] = projectPoint(graph, to)
  const [fx, fy] = projectPoint(graph, from)
  const direct = Math.hypot(tx - fx, ty - fy)

  // Pénalité d'accroche : on préfère la voie la plus proche sans forcer.
  const snapPenalty = (snap: RailSnap) => snap.distance * 1.6

  // États : edge * 2 + (0 = a→b, 1 = b→a), coût cumulé à l'arrivée en bout d'arête.
  const best = new Map<number, number>()
  const parent = new Map<number, number>()
  const startOf = new Map<number, RailSnap>()
  const heap = new MinHeap()
  let bestTotal = Number.POSITIVE_INFINITY
  let bestFinish: { state: number, end: RailSnap, direct?: RailSnap } | null = null

  // Cas particulier : départ et arrivée sur la même arête.
  for (const start of starts) {
    for (const end of ends) {
      if (start.edge !== end.edge) continue
      const total = Math.abs(end.along - start.along) + snapPenalty(start) + snapPenalty(end)
      if (total < bestTotal) { bestTotal = total; bestFinish = { state: -1, end, direct: start } }
    }
  }

  for (const start of starts) {
    const edge = graph.edges[start.edge]!
    for (const forward of [true, false]) {
      const state = start.edge * 2 + (forward ? 0 : 1)
      const cost = (forward ? edge.length - start.along : start.along) + snapPenalty(start)
      if (cost < (best.get(state) ?? Number.POSITIVE_INFINITY)) {
        best.set(state, cost)
        startOf.set(state, start)
        parent.delete(state)
        const node = graph.nodes[forward ? edge.b : edge.a]!
        heap.push(cost + Math.hypot(node.x - tx, node.y - ty), state)
      }
    }
  }

  const endsByEdge = new Map<number, RailSnap[]>()
  for (const end of ends) {
    const list = endsByEdge.get(end.edge) ?? []
    list.push(end)
    endsByEdge.set(end.edge, list)
  }

  let expanded = 0
  while (heap.size) {
    const item = heap.pop()!
    const [priority, state] = item
    if (priority >= bestTotal) break
    const cost = best.get(state)!
    const edgeAtPop = graph.edges[state >> 1]!
    const nodeAtPop = graph.nodes[(state & 1) === 0 ? edgeAtPop.b : edgeAtPop.a]!
    // Entrée périmée du tas : un meilleur coût a été trouvé depuis.
    if (priority > cost + Math.hypot(nodeAtPop.x - tx, nodeAtPop.y - ty) + 1e-6) continue
    expanded += 1
    if (expanded > 400_000) break
    const edgeIndex = state >> 1
    const forward = (state & 1) === 0
    const edge = graph.edges[edgeIndex]!
    const nodeIndex = forward ? edge.b : edge.a
    const node = graph.nodes[nodeIndex]!
    const arrival = edgeHeading(edge, forward, false)
    for (const nextIndex of node.edges) {
      // Demi-tour sur la même voie : seulement en rebroussement, au heurtoir ou à un aiguillage.
      if (nextIndex === edgeIndex && edge.a !== edge.b && !(options.allowReversal && node.edges.length !== 2)) continue
      const next = graph.edges[nextIndex]!
      const nextForward = next.a === nodeIndex
      const departure = edgeHeading(next, nextForward, true)
      if (arrival[0] * departure[0] + arrival[1] * departure[1] < maxDeflection) continue
      // Arrivée possible sur cette arête ?
      for (const end of endsByEdge.get(nextIndex) ?? []) {
        const along = nextForward ? end.along : next.length - end.along
        const total = cost + along + snapPenalty(end)
        if (total < bestTotal) { bestTotal = total; bestFinish = { state: nextIndex * 2 + (nextForward ? 0 : 1), end }; parent.set(-(nextIndex * 2 + (nextForward ? 0 : 1)) - 1, state) }
      }
      const nextState = nextIndex * 2 + (nextForward ? 0 : 1)
      const nextCost = cost + next.length
      if (nextCost < (best.get(nextState) ?? Number.POSITIVE_INFINITY)) {
        best.set(nextState, nextCost)
        parent.set(nextState, state)
        const target = graph.nodes[nextForward ? next.b : next.a]!
        heap.push(nextCost + Math.hypot(target.x - tx, target.y - ty), nextState)
      }
    }
  }

  if (!bestFinish) return null

  let points: Array<[number, number]> = []
  if (bestFinish.state === -1 && bestFinish.direct) {
    points = sliceEdge(graph.edges[bestFinish.end.edge]!, bestFinish.direct.along, bestFinish.end.along)
  } else {
    const finalState = bestFinish.state
    const chain: number[] = []
    let cursor: number | undefined = parent.get(-finalState - 1)
    while (cursor !== undefined) {
      chain.push(cursor)
      cursor = parent.get(cursor)
    }
    chain.reverse()
    const first = chain[0]
    if (first === undefined) return null
    const start = startOf.get(first)
    if (!start) return null
    const append = (part: Array<[number, number]>) => {
      for (const point of part) {
        const last = points[points.length - 1]
        if (!last || Math.hypot(last[0] - point[0], last[1] - point[1]) > 0.05) points.push(point)
      }
    }
    chain.forEach((state, index) => {
      const edge = graph.edges[state >> 1]!
      const forward = (state & 1) === 0
      if (index === 0) append(sliceEdge(edge, start.along, forward ? edge.length : 0))
      else append(sliceEdge(edge, forward ? 0 : edge.length, forward ? edge.length : 0))
    })
    const lastEdge = graph.edges[finalState >> 1]!
    const lastForward = (finalState & 1) === 0
    append(sliceEdge(lastEdge, lastForward ? 0 : lastEdge.length, bestFinish.end.along))
  }

  if (points.length < 2) return null
  const length = polylineLength(points)
  // Rail auto suit les voies même au prix d'un détour (boucle, rebroussement
  // évité par un raccordement) : seul un trajet manifestement absurde est refusé.
  if (direct > 50 && length > direct * maxDetour + 3_000) return null
  const simplified = simplifyMeters(points, 1.5)
  return simplified.map(([x, y]) => unprojectPoint(graph, x, y))
}

/**
 * Itinéraire à travers des points de passage. Chaque tronçon doit exister sur
 * les voies : sinon la fonction retourne [] (le placement est refusé).
 */
export function routeRailThroughWaypoints(
  graph: RailGraph | null | undefined,
  points: readonly RailLonLat[],
  options: RailRouteOptions = {},
): RailLonLat[] {
  if (points.length < 2) return [...points]
  const result: RailLonLat[] = []
  for (let index = 0; index + 1 < points.length; index += 1) {
    const leg = routeOnRailGraph(graph, points[index]!, points[index + 1]!, options)
    if (!leg) return []
    if (result.length) leg.shift()
    result.push(...leg)
  }
  return result
}

/* =========================================================
 * 5. Sérialisation compacte (cache local)
 * ========================================================= */

export interface SerializedRailNetwork {
  version: 1
  zoom: number
  tiles: number
  /** Chaque ligne : [drapeaux, lon0*1e6, lat0*1e6, dlon1, dlat1, …]. */
  lines: number[][]
}

export function serializeRailPolylines(polylines: readonly RailPolyline[], zoom: number, tiles: number): SerializedRailNetwork {
  return {
    version: 1,
    zoom,
    tiles,
    lines: polylines.map((line) => {
      const flags = (line.tunnel ? 1 : 0) | (line.bridge ? 2 : 0) | (line.transit ? 8 : 0)
      const out = [flags]
      let lastLon = 0
      let lastLat = 0
      for (const [lon, lat] of line.coordinates) {
        const qLon = Math.round(lon * 1e6)
        const qLat = Math.round(lat * 1e6)
        out.push(qLon - lastLon, qLat - lastLat)
        lastLon = qLon
        lastLat = qLat
      }
      return out
    }),
  }
}

export function deserializeRailPolylines(data: SerializedRailNetwork | null | undefined): RailPolyline[] {
  if (!data || data.version !== 1 || !Array.isArray(data.lines)) return []
  return data.lines.map((raw) => {
    const flags = Number(raw[0]) || 0
    const coordinates: RailLonLat[] = []
    let lon = 0
    let lat = 0
    for (let index = 1; index + 1 < raw.length; index += 2) {
      lon += Number(raw[index])
      lat += Number(raw[index + 1])
      coordinates.push([lon / 1e6, lat / 1e6])
    }
    return {
      coordinates,
      tunnel: Boolean(flags & 1),
      bridge: Boolean(flags & 2),
      transit: Boolean(flags & 8),
    }
  }).filter(line => line.coordinates.length > 1)
}
