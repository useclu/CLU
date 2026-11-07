import type { GameTransportMode } from '../../types/network'

export type SmartRouteCoordinate = [number, number]
export type SmartRoutingProfile = 'DEFAULT' | 'LIGHT' | 'RAIL'

interface GeoJsonFeatureLike {
  properties?: Record<string, unknown> | null
  geometry?: { type?: string; coordinates?: unknown } | null
}

interface GeoJsonCollectionLike {
  features?: GeoJsonFeatureLike[]
}

interface Node {
  longitude: number
  latitude: number
  x: number
  y: number
  edges: Array<{ to: number; weight: number }>
}

export interface SmartRoutingGraph {
  mode: GameTransportMode
  profile: SmartRoutingProfile
  nodes: Node[]
  origin: SmartRouteCoordinate
  spatialCellMeters: number
  spatialIndex: Map<string, number[]>
  /** Aide légère : la voirie réelle, sommet par sommet (voir buildRoadGraph). */
  road?: RoadNetwork
}

const EARTH_M = 111_320

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value))
}

function kindWeight(mode: GameTransportMode, kind: string, profile: SmartRoutingProfile) {
  // Rail auto est un profil transversal : quel que soit le mode de transport,
  // il suit exclusivement les voies ferrées déjà présentes sur la carte.
  if (profile === 'RAIL') return kind === 'rail' ? .30 : null

  if (mode === 'CAR') {
    if (kind === 'highway') return .42
    if (kind === 'major_road') return .54
    if (kind === 'minor_road') return .86
    if (kind === 'street') return 1.20
    return null
  }
  if (mode === 'BUS') {
    if (kind === 'street') return .72
    if (kind === 'minor_road') return .66
    if (kind === 'major_road') return .58
    if (kind === 'highway') return .78
    return null
  }
  if (mode === 'BRT') {
    if (kind === 'major_road') return .48
    if (kind === 'highway') return .54
    if (kind === 'minor_road') return .72
    if (kind === 'street') return 1.05
    return null
  }
  if (mode === 'TRAM') {
    if (kind === 'rail') return .50
    if (kind === 'major_road') return .58
    if (kind === 'minor_road') return .68
    if (kind === 'street') return .90
    return null
  }
  if (mode === 'RER' || mode === 'TRAIN' || mode === 'TER' || mode === 'TGV') {
    if (profile === 'LIGHT') {
      // Assistance légère : la voie ferrée reste très fortement préférée,
      // mais les grands corridors peuvent servir de guide si le joueur
      // souhaite volontairement un tracé moins contraint.
      if (kind === 'rail') return .34
      if (kind === 'major_road') return 1.45
      if (kind === 'highway') return 1.62
      return null
    }
    // Voies ferrées auto : aucune attraction vers la voirie. Si aucune
    // emprise ferroviaire n'est accessible, le moteur retombe sur le segment
    // libre choisi par le joueur au lieu d'inventer un détour routier.
    if (kind === 'rail') return .30
    return null
  }
  // Le métro reste volontairement moins prisonnier de la voirie de surface.
  if (mode === 'METRO') {
    if (kind === 'rail') return .82
    if (kind === 'major_road') return .94
    return null
  }
  // Pour le téléphérique, l'aide légère reste seulement un guide visuel : elle
  // peut épouser de grands corridors sans transformer la ligne en infrastructure
  // routière. Le mode Libre reste disponible pour un tracé aérien direct.
  if (mode === 'CABLE') {
    if (kind === 'rail') return .82
    if (kind === 'major_road') return .96
    return null
  }
  return null
}

/**
 * Type de voie OpenMapTiles pour le tracé. Les chemins piétons, pistes et voies
 * de service (parkings, accès privés) sont mis à part : ils ne doivent jamais
 * servir de « raccourci » à une ligne de bus ou de tram.
 */
export function openMapTilesRoadKind(properties: Record<string, unknown>) {
  const value = String(properties.class ?? properties.subclass ?? '').toLowerCase()
  if (value.endsWith('_construction')) return 'construction'
  if (value === 'rail' || value === 'transit' || value === 'subway' || value === 'tram' || value === 'light_rail') return 'rail'
  if (value === 'motorway' || value === 'trunk') return 'highway'
  if (value === 'primary' || value === 'secondary' || value === 'tertiary' || value === 'busway' || value === 'bus_guideway') return 'major_road'
  const closed = String(properties.access ?? '').toLowerCase() === 'no'
  if (value === 'minor') return closed ? 'restricted' : 'minor_road'
  if (value === 'service') {
    // Allées de parking, entrées de garage, ruelles : jamais un itinéraire de ligne.
    const service = String(properties.service ?? '').toLowerCase()
    if (service === 'driveway' || service === 'parking_aisle' || service === 'drive-through' || service === 'alley' || service === 'emergency_access') return 'driveway'
    return closed ? 'restricted' : 'service'
  }
  if (value === 'track') return 'track'
  if (value === 'path' || value === 'ferry' || value === 'pier' || value === 'raceway' || value === 'bridleway' || value === 'cycleway' || value === 'footway' || value === 'steps') return 'path'
  return 'street'
}

function flattenLines(feature: GeoJsonFeatureLike): SmartRouteCoordinate[][] {
  const geometry = feature.geometry
  if (!geometry) return []
  if (geometry.type === 'LineString' && Array.isArray(geometry.coordinates)) {
    return [geometry.coordinates as SmartRouteCoordinate[]]
  }
  if (geometry.type === 'MultiLineString' && Array.isArray(geometry.coordinates)) {
    return geometry.coordinates as SmartRouteCoordinate[][]
  }
  return []
}

function projectionOrigin(lines: SmartRouteCoordinate[][]) {
  for (const line of lines) {
    const point = line[0]
    if (point) return point
  }
  return [0, 0] as SmartRouteCoordinate
}

function project(point: SmartRouteCoordinate, origin: SmartRouteCoordinate) {
  const latScale = EARTH_M
  const lonScale = Math.max(.18, Math.cos(origin[1] * Math.PI / 180)) * EARTH_M
  return { x: (point[0] - origin[0]) * lonScale, y: (point[1] - origin[1]) * latScale }
}

function distanceMeters(a: SmartRouteCoordinate, b: SmartRouteCoordinate) {
  const meanLat = (a[1] + b[1]) / 2
  const lonScale = Math.max(.18, Math.cos(meanLat * Math.PI / 180)) * EARTH_M
  return Math.hypot((a[0] - b[0]) * lonScale, (a[1] - b[1]) * EARTH_M)
}

function interpolate(a: SmartRouteCoordinate, b: SmartRouteCoordinate, t: number): SmartRouteCoordinate {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
}

function simplifyPath(points: SmartRouteCoordinate[]) {
  if (points.length <= 3) return points
  const result: SmartRouteCoordinate[] = [points[0]!]
  for (let index = 1; index < points.length - 1; index += 1) {
    const a = result[result.length - 1]!
    const b = points[index]!
    const c = points[index + 1]!
    const abx = b[0] - a[0]
    const aby = b[1] - a[1]
    const bcx = c[0] - b[0]
    const bcy = c[1] - b[1]
    const cross = Math.abs(abx * bcy - aby * bcx)
    const span = Math.max(1e-9, Math.hypot(abx, aby) + Math.hypot(bcx, bcy))
    if (cross / span < 1.5e-5 && distanceMeters(a, b) < 420) continue
    result.push(b)
  }
  result.push(points[points.length - 1]!)
  return result
}

export function buildSmartRoutingGraph(collection: GeoJsonCollectionLike | null | undefined, mode: GameTransportMode, profile: SmartRoutingProfile = 'DEFAULT'): SmartRoutingGraph | null {
  if (!collection?.features?.length) return null
  // L'aide légère a son propre graphe, fidèle à la voirie ; Rail auto garde
  // le graphe historique, dont le comportement strict est éprouvé.
  if (profile !== 'RAIL') return buildRoadGraph(collection, mode, profile)
  const corridors: Array<{ line: SmartRouteCoordinate[]; weight: number }> = []
  for (const feature of collection.features) {
    if (String(feature.properties?.layer ?? '') !== 'road') continue
    const kind = String(feature.properties?.kind ?? '')
    const weight = kindWeight(mode, kind, profile)
    if (weight === null) continue
    for (const rawLine of flattenLines(feature)) {
      const line = rawLine.filter(point => Array.isArray(point) && Number.isFinite(point[0]) && Number.isFinite(point[1]))
      if (line.length >= 2) corridors.push({ line, weight })
    }
  }
  if (!corridors.length) return null

  const origin = projectionOrigin(corridors.map(item => item.line))
  const nodes: Node[] = []
  const bucket = new Map<string, number[]>()
  const strictRail = profile === 'RAIL'
  const nativeRail = mode === 'TRAIN' || mode === 'RER' || mode === 'TER' || mode === 'TGV'
  // En Rail auto, deux voies paralleles (RER A / J / E, par exemple)
  // ne sont pas un aiguillage. L'ancienne tolerance de 150 m les fusionnait
  // dans un meme noeud et inventait des connexions inexistantes.
  // Une petite tolerance suffit pour raccorder les fragments de tuiles
  // representant *la meme voie*, sans relier les faisceaux voisins.
  const mergeMeters = strictRail ? 10 : nativeRail ? 150 : mode === 'METRO' ? 135 : 118
  const spacingMeters = strictRail ? 300 : nativeRail ? 300 : mode === 'METRO' ? 250 : 180

  function nodeFor(point: SmartRouteCoordinate) {
    const p = project(point, origin)
    const gx = Math.round(p.x / mergeMeters)
    const gy = Math.round(p.y / mergeMeters)
    let best = -1
    let bestDistance = mergeMeters * .92
    for (let dx = -1; dx <= 1; dx += 1) {
      for (let dy = -1; dy <= 1; dy += 1) {
        for (const index of bucket.get(`${gx + dx}:${gy + dy}`) ?? []) {
          const candidate = nodes[index]!
          const d = Math.hypot(candidate.x - p.x, candidate.y - p.y)
          if (d < bestDistance) { best = index; bestDistance = d }
        }
      }
    }
    if (best >= 0) return best
    const index = nodes.length
    nodes.push({ longitude: point[0], latitude: point[1], x: p.x, y: p.y, edges: [] })
    const key = `${gx}:${gy}`
    bucket.set(key, [...(bucket.get(key) ?? []), index])
    return index
  }

  function connect(a: number, b: number, weight: number) {
    if (a === b) return
    const first = nodes[a]!
    const second = nodes[b]!
    const length = Math.hypot(first.x - second.x, first.y - second.y)
    if (length < 1) return
    const edgeWeight = length * weight
    const currentA = first.edges.find(edge => edge.to === b)
    if (!currentA || edgeWeight < currentA.weight) {
      if (currentA) currentA.weight = edgeWeight
      else first.edges.push({ to: b, weight: edgeWeight })
    }
    const currentB = second.edges.find(edge => edge.to === a)
    if (!currentB || edgeWeight < currentB.weight) {
      if (currentB) currentB.weight = edgeWeight
      else second.edges.push({ to: a, weight: edgeWeight })
    }
  }

  for (const corridor of corridors) {
    const sampled: SmartRouteCoordinate[] = [corridor.line[0]!]
    for (let index = 1; index < corridor.line.length; index += 1) {
      const a = corridor.line[index - 1]!
      const b = corridor.line[index]!
      const length = distanceMeters(a, b)
      const steps = Math.max(1, Math.ceil(length / spacingMeters))
      for (let step = 1; step <= steps; step += 1) sampled.push(interpolate(a, b, step / steps))
    }
    let previous = nodeFor(sampled[0]!)
    for (let index = 1; index < sampled.length; index += 1) {
      const next = nodeFor(sampled[index]!)
      connect(previous, next, corridor.weight)
      previous = next
    }
  }

  if (nodes.length < 2) return null

  // Index spatial réutilisé à chaque déplacement de souris. Sans lui, chercher
  // le nœud le plus proche dans une grande métropole procédurale imposerait un
  // tri de dizaines de milliers de nœuds à chaque frame de prévisualisation.
  const spatialCellMeters = profile === 'RAIL' || ['TRAIN', 'RER', 'TER', 'TGV'].includes(mode) ? 900 : 650
  const spatialIndex = new Map<string, number[]>()
  for (let index = 0; index < nodes.length; index += 1) {
    const node = nodes[index]!
    const key = `${Math.floor(node.x / spatialCellMeters)}:${Math.floor(node.y / spatialCellMeters)}`
    const items = spatialIndex.get(key)
    if (items) items.push(index)
    else spatialIndex.set(key, [index])
  }

  return { mode, profile, nodes, origin, spatialCellMeters, spatialIndex }
}

function nearestNodes(graph: SmartRoutingGraph, point: SmartRouteCoordinate, count = 8) {
  const projected = project(point, graph.origin)
  const cell = graph.spatialCellMeters
  const cx = Math.floor(projected.x / cell)
  const cy = Math.floor(projected.y / cell)
  const candidates = new Set<number>()

  // 8 anneaux couvrent largement le snap maximal (2,2 à 3,5 km) et
  // évitent de parcourir tout le graphe à chaque mouvement de souris.
  for (let radius = 0; radius <= 8; radius += 1) {
    for (let dx = -radius; dx <= radius; dx += 1) {
      for (let dy = -radius; dy <= radius; dy += 1) {
        if (radius > 0 && Math.abs(dx) !== radius && Math.abs(dy) !== radius) continue
        for (const index of graph.spatialIndex.get(`${cx + dx}:${cy + dy}`) ?? []) candidates.add(index)
      }
    }
    if (candidates.size >= Math.max(count * 4, 24) && radius >= 1) break
  }

  // Cas de sécurité pour une position réellement isolée hors du maillage chargé.
  const indices = candidates.size ? [...candidates] : graph.nodes.map((_, index) => index)
  const scored = indices.map(index => {
    const node = graph.nodes[index]!
    return { index, distance: Math.hypot(node.x - projected.x, node.y - projected.y) }
  })
  scored.sort((a, b) => a.distance - b.distance)
  return scored.slice(0, count)
}


function isStrictRailGraph(graph: SmartRoutingGraph | null | undefined) {
  return Boolean(graph && graph.profile === 'RAIL')
}

export function snapPointToSmartGraph(
  graph: SmartRoutingGraph | null,
  point: SmartRouteCoordinate,
  maxDistanceMeters = 850,
): SmartRouteCoordinate | null {
  if (!graph || graph.nodes.length < 1) return null
  const nearest = nearestNodes(graph, point, 1)[0]
  if (!nearest || nearest.distance > maxDistanceMeters) return null
  const node = graph.nodes[nearest.index]!
  return [node.longitude, node.latitude]
}

export function routeOnSmartGraph(
  graph: SmartRoutingGraph | null,
  start: SmartRouteCoordinate,
  end: SmartRouteCoordinate,
): SmartRouteCoordinate[] | null {
  if (!graph || graph.nodes.length < 2) return null
  if (graph.road) return routeOnRoadGraph(graph, start, end)
  const startCandidates = nearestNodes(graph, start)
  const endCandidates = nearestNodes(graph, end)
  if (!startCandidates.length || !endCandidates.length) return null
  const direct = Math.max(1, distanceMeters(start, end))
  const strictRail = isStrictRailGraph(graph)
  // En Rail auto, le clic doit réellement rejoindre une voie ferrée proche.
  // On garde une tolérance confortable pour la précision de la carte, mais on
  // n'autorise jamais un raccordement libre de plusieurs kilomètres.
  const snapLimit = strictRail
    ? 850
    : clamp(direct * .34, 650, ['TRAIN', 'RER', 'TER', 'TGV'].includes(graph.mode) ? 3500 : 2200)
  // Les 8 candidats sont utiles en Aide legere. En Rail auto les autoriser
  // tous revenait a accrocher le debut et la fin sur une autre voie proche,
  // meme lorsque le point avait deja ete snappe exactement sur la bonne voie.
  // Le chemin ferre part donc du noeud le plus proche de chaque extremite.
  const starts = (strictRail ? startCandidates.slice(0, 1) : startCandidates)
    .filter(item => item.distance <= snapLimit)
  const ends = (strictRail ? endCandidates.slice(0, 1) : endCandidates)
    .filter(item => item.distance <= snapLimit)
  if (!starts.length || !ends.length) return null
  const endSet = new Map(ends.map(item => [item.index, item.distance]))

  const distances = new Float64Array(graph.nodes.length)
  distances.fill(Number.POSITIVE_INFINITY)
  const previous = new Int32Array(graph.nodes.length)
  previous.fill(-1)
  const heap: Array<{ index: number; score: number }> = []
  const pushHeap = (item: { index: number; score: number }) => {
    heap.push(item)
    let child = heap.length - 1
    while (child > 0) {
      const parent = Math.floor((child - 1) / 2)
      if (heap[parent]!.score <= heap[child]!.score) break
      ;[heap[parent], heap[child]] = [heap[child]!, heap[parent]!]
      child = parent
    }
  }
  const popHeap = () => {
    const first = heap[0]
    const last = heap.pop()
    if (!first) return null
    if (heap.length && last) {
      heap[0] = last
      let parent = 0
      while (true) {
        const left = parent * 2 + 1
        const right = left + 1
        let best = parent
        if (left < heap.length && heap[left]!.score < heap[best]!.score) best = left
        if (right < heap.length && heap[right]!.score < heap[best]!.score) best = right
        if (best === parent) break
        ;[heap[parent], heap[best]] = [heap[best]!, heap[parent]!]
        parent = best
      }
    }
    return first
  }
  for (const candidate of starts) {
    distances[candidate.index] = candidate.distance * 1.12
    pushHeap({ index: candidate.index, score: distances[candidate.index]! })
  }

  let target = -1
  let targetScore = Number.POSITIVE_INFINITY
  // Dijkstra travaille sur des poids strictement positifs et termine donc de
  // lui-même quand le tas est vide. L'ancienne garde `nodes * 14` créait une
  // limite artificielle : sur un très long itinéraire ferroviaire comportant
  // beaucoup d'aiguillages, l'aperçu pouvait disparaître alors qu'un chemin
  // ferré valide existait encore plus loin.
  while (heap.length) {
    const current = popHeap()!
    const currentDistance = distances[current.index]!
    if (current.score > currentDistance + 1e-6) continue
    const endSnap = endSet.get(current.index)
    if (endSnap !== undefined && currentDistance + endSnap < targetScore) {
      target = current.index
      targetScore = currentDistance + endSnap
      if ((heap[0]?.score ?? Number.POSITIVE_INFINITY) >= targetScore) break
    }
    for (const edge of graph.nodes[current.index]!.edges) {
      const nextDistance = currentDistance + edge.weight
      if (nextDistance + 1e-6 >= distances[edge.to]!) continue
      distances[edge.to] = nextDistance
      previous[edge.to] = current.index
      pushHeap({ index: edge.to, score: nextDistance })
    }
  }
  if (target < 0) return null

  const indices: number[] = []
  let cursor = target
  while (cursor >= 0) {
    indices.push(cursor)
    cursor = previous[cursor]!
  }
  indices.reverse()
  const points: SmartRouteCoordinate[] = []
  if (!strictRail) points.push(start)
  for (const index of indices) {
    const node = graph.nodes[index]!
    points.push([node.longitude, node.latitude])
  }
  if (!strictRail) points.push(end)
  const simplified = simplifyPath(points)
  const length = simplified.slice(1).reduce((sum, point, index) => sum + distanceMeters(simplified[index]!, point), 0)
  // L'assistance légère reste une aide : un énorme détour peut donc revenir au
  // tracé manuel. Rail auto est volontairement différent : s'il existe un chemin
  // ferré connecté, même très long, il doit le suivre et ne jamais "couper" hors rail.
  if (!strictRail) {
    const maxDetour = graph.mode === 'BUS' || graph.mode === 'BRT' || graph.mode === 'CAR'
      ? 1.24
      : graph.mode === 'TRAM'
        ? 1.2
        : graph.mode === 'RER' || graph.mode === 'TRAIN' || graph.mode === 'TER' || graph.mode === 'TGV'
          ? 1.48
          : 1.16
    if (length > direct * maxDetour + 260) return null
  }
  return simplified
}

export function routeThroughWaypoints(
  graph: SmartRoutingGraph | null,
  points: SmartRouteCoordinate[],
  assisted = true,
) {
  if (points.length < 2) return points
  const result: SmartRouteCoordinate[] = []
  for (let index = 1; index < points.length; index += 1) {
    const from = points[index - 1]!
    const to = points[index]!
    const leg = assisted ? routeOnSmartGraph(graph, from, to) : null
    // Rail auto ne possède aucun fallback libre. Si les deux points ne peuvent
    // pas être reliés par le graphe ferré chargé, le segment est invalide : le
    // joueur doit choisir Aide légère ou Libre pour créer une nouvelle emprise.
    if (!leg && assisted && isStrictRailGraph(graph)) return []
    const coordinates = leg ?? [from, to]
    for (const point of coordinates) {
      const previous = result[result.length - 1]
      if (!previous || distanceMeters(previous, point) > .5) result.push(point)
    }
  }
  return simplifyPath(result)
}

/* ==========================================================================
 * Aide légère — graphe de voirie fidèle et itinéraire « vers où l'on va ».
 *
 * L'ancien graphe échantillonnait chaque rue tous les 180 m puis fusionnait
 * tout ce qui se trouvait à moins de 110 m : deux rues parallèles, une bretelle
 * et la rocade devenaient un seul nœud, d'où les zigzags d'un axe à l'autre et
 * les cordes qui coupent les pâtés de maisons. Ici :
 * - les sommets réels de la voirie sont conservés, seuls les points confondus
 *   (même carrefour, bord de tuile) sont fusionnés ;
 * - le départ et l'arrivée se raccrochent à la rue la plus proche par
 *   projection sur le tronçon, jamais à un nœud lointain ;
 * - la recherche reste dans un couloir autour du trajet et pénalise fortement
 *   tout tronçon qui fait reculer : pas de tour d'impasse ni d'aller-retour ;
 * - le tracé final est nettoyé (pointes, boucles) puis simplifié.
 * ======================================================================== */

interface RoadEdge {
  a: number
  b: number
  length: number
  weight: number
}

interface RoadNetwork {
  edges: RoadEdge[]
  cellMeters: number
  edgeCells: Map<string, number[]>
  minWeight: number
  /** Taille de la composante connexe de chaque nœud (îlots de parking, bouts de tuile). */
  componentSize: Int32Array
  /** Tronçons qui touchent chaque nœud. */
  nodeEdges: number[][]
}

const ROAD_MERGE_METERS = 3.5
/** Un sommet à moins de 2,5 m d'un autre tronçon est un carrefour. */
const ROAD_NODE_METERS = 2.5
const ROAD_BRIDGE_METERS = 14
const ROAD_CELL_METERS = 90

/** Poids relatif par type de voie : peu d'écart, pour ne jamais « aller chercher » un grand axe. */
function roadKindWeight(mode: GameTransportMode, kind: string, profile: SmartRoutingProfile): number | null {
  if (profile === 'LIGHT') {
    // Trains en aide légère : la voie ferrée d'abord, la grande voirie en appoint.
    if (kind === 'rail') return 1
    if (kind === 'major_road') return 1.55
    if (kind === 'highway') return 1.6
    return null
  }
  switch (mode) {
    case 'BUS':
      if (kind === 'major_road') return 1
      if (kind === 'minor_road') return 1.1
      if (kind === 'street') return 1.14
      if (kind === 'highway') return 1.45
      if (kind === 'service') return 1.9
      // Voies fermées à la circulation (gares routières, zones piétonnes) : en dernier recours.
      if (kind === 'restricted') return 2.4
      return null
    case 'BRT':
      if (kind === 'major_road') return 1
      if (kind === 'highway') return 1.1
      if (kind === 'minor_road') return 1.1
      if (kind === 'street') return 1.18
      if (kind === 'service') return 1.9
      if (kind === 'restricted') return 2.4
      return null
    case 'CAR':
      if (kind === 'highway') return .9
      if (kind === 'major_road') return 1
      if (kind === 'minor_road') return 1.12
      if (kind === 'street') return 1.25
      return null
    case 'TRAM':
      // Pas de grandes lignes ferroviaires : c'est elles qui faisaient zigzaguer le tram.
      if (kind === 'tram_rail') return .9
      if (kind === 'major_road') return 1
      if (kind === 'minor_road') return 1.1
      if (kind === 'street') return 1.15
      return null
    case 'METRO':
      // Un métro léger suit les grands axes ; mélanger voies ferrées et rues
      // donnait des zigzags d'un réseau à l'autre.
      if (kind === 'major_road') return 1
      if (kind === 'highway') return 1.25
      if (kind === 'minor_road') return 1.15
      if (kind === 'street') return 1.2
      return null
    case 'CABLE':
      if (kind === 'rail' || kind === 'tram_rail') return 1
      if (kind === 'major_road') return 1
      return null
    case 'RER':
    case 'TRAIN':
    case 'TER':
    case 'TGV':
      if (kind === 'rail') return 1
      if (kind === 'major_road') return 1.55
      if (kind === 'highway') return 1.6
      return null
    default:
      return null
  }
}

/** Voies de tram et métro léger : utiles au tram, à distinguer des grandes lignes. */
function roadKindOf(properties: Record<string, unknown> | null | undefined) {
  const kind = String(properties?.kind ?? '')
  if (kind !== 'rail') return kind
  const subclass = String(properties?.subclass ?? '').toLowerCase()
  const omtClass = String(properties?.class ?? '').toLowerCase()
  if (subclass === 'tram' || subclass === 'light_rail' || (omtClass === 'transit' && subclass !== 'subway')) return 'tram_rail'
  return 'rail'
}

function buildRoadGraph(collection: GeoJsonCollectionLike, mode: GameTransportMode, profile: SmartRoutingProfile): SmartRoutingGraph | null {
  const corridors: Array<{ line: SmartRouteCoordinate[]; weight: number }> = []
  for (const feature of collection.features ?? []) {
    if (String(feature.properties?.layer ?? '') !== 'road') continue
    const weight = roadKindWeight(mode, roadKindOf(feature.properties), profile)
    if (weight === null) continue
    for (const rawLine of flattenLines(feature)) {
      const line = rawLine.filter(point => Array.isArray(point) && Number.isFinite(point[0]) && Number.isFinite(point[1]))
      if (line.length >= 2) corridors.push({ line, weight })
    }
  }
  if (!corridors.length) return null
  const origin = projectionOrigin(corridors.map(item => item.line))
  const projected = corridors.map(corridor => corridor.line.map(point => project(point, origin)))

  // 1. Sommets à garder absolument : ceux qui touchent une autre voie (carrefour,
  //    raccord de tuile, rue qui débouche au milieu d'un tronçon).
  const SEG_CELL = 12
  const segmentCells = new Map<number, Array<[number, number]>>()
  projected.forEach((line, corridorIndex) => {
    for (let index = 0; index + 1 < line.length; index += 1) {
      const a = line[index]!
      const b = line[index + 1]!
      const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / (SEG_CELL / 2)))
      let previous = Number.NaN
      for (let step = 0; step <= steps; step += 1) {
        const t = step / steps
        const key = cellKeyOf(Math.floor((a.x + (b.x - a.x) * t) / SEG_CELL), Math.floor((a.y + (b.y - a.y) * t) / SEG_CELL))
        if (key === previous) continue
        previous = key
        const cell = segmentCells.get(key)
        if (cell) cell.push([corridorIndex, index])
        else segmentCells.set(key, [[corridorIndex, index]])
      }
    }
  })
  const touchesOtherLine = (corridorIndex: number, p: { x: number; y: number }) => {
    const cx = Math.floor(p.x / SEG_CELL)
    const cy = Math.floor(p.y / SEG_CELL)
    for (let dx = -1; dx <= 1; dx += 1) {
      for (let dy = -1; dy <= 1; dy += 1) {
        for (const [other, index] of segmentCells.get(cellKeyOf(cx + dx, cy + dy)) ?? []) {
          if (other === corridorIndex) continue
          const line = projected[other]!
          if (distanceToSegment(p, line[index]!, line[index + 1]!) <= ROAD_NODE_METERS) return true
        }
      }
    }
    return false
  }

  // 2. Simplification de chaque rue entre ses sommets gardés (forme intacte à 1,5 m près).
  const lines: Array<{ points: Array<{ x: number; y: number; point: SmartRouteCoordinate; touch?: boolean }>; weight: number }> = []
  projected.forEach((line, corridorIndex) => {
    const points = line.map((p, index) => ({ x: p.x, y: p.y, point: corridors[corridorIndex]!.line[index]!, touch: false }))
    const pinned = points.map((p, index) => {
      if (!touchesOtherLine(corridorIndex, p)) return index === 0 || index === points.length - 1
      p.touch = true
      return true
    })
    const kept: typeof points = []
    let from = 0
    for (let index = 1; index < points.length; index += 1) {
      if (!pinned[index]) continue
      const piece = douglasPeucker(points.slice(from, index + 1), 1.5) as typeof points
      for (const item of kept.length ? piece.slice(1) : piece) kept.push(item)
      from = index
    }
    lines.push({ points: kept, weight: corridors[corridorIndex]!.weight })
  })

  // 3. Nœuds (points confondus fusionnés) et tronçons. Les voisins sont tenus par
  //    listes d'indices de tronçons ; l'adjacence finale est construite à la fin.
  const raw: Array<{ x: number; y: number; point: SmartRouteCoordinate; touch?: boolean }> = []
  const mergeCells = new Map<number, number[]>()
  const nodeAt = (x: number, y: number, point: SmartRouteCoordinate, touch = false) => {
    const gx = Math.floor(x / ROAD_MERGE_METERS)
    const gy = Math.floor(y / ROAD_MERGE_METERS)
    for (let dx = -1; dx <= 1; dx += 1) {
      for (let dy = -1; dy <= 1; dy += 1) {
        for (const index of mergeCells.get(cellKeyOf(gx + dx, gy + dy)) ?? []) {
          const node = raw[index]!
          if (Math.hypot(node.x - x, node.y - y) <= ROAD_MERGE_METERS) {
            if (touch) node.touch = true
            return index
          }
        }
      }
    }
    const index = raw.length
    raw.push({ x, y, point, touch })
    incident.push([])
    const key = cellKeyOf(gx, gy)
    const cell = mergeCells.get(key)
    if (cell) cell.push(index)
    else mergeCells.set(key, [index])
    return index
  }

  const edges: Array<RoadEdge & { removed?: boolean }> = []
  const incident: number[][] = []
  const edgeCells = new Map<number, number[]>()
  // Index fin pendant la construction (raccords à 14 m), index large pour la recherche.
  const BUILD_CELL = 20
  const cellsOfSegment = (a: { x: number; y: number }, b: { x: number; y: number }, visit: (key: number) => void, cellMeters = BUILD_CELL) => {
    const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / (cellMeters / 2)))
    let previous = Number.NaN
    for (let step = 0; step <= steps; step += 1) {
      const t = step / steps
      const key = cellKeyOf(Math.floor((a.x + (b.x - a.x) * t) / cellMeters), Math.floor((a.y + (b.y - a.y) * t) / cellMeters))
      if (key === previous) continue
      previous = key
      visit(key)
    }
  }
  const pairs = new Map<number, number>()
  const pairKey = (a: number, b: number) => (a < b ? a * 67_108_864 + b : b * 67_108_864 + a)
  const connect = (a: number, b: number, weight: number) => {
    if (a === b) return
    const length = Math.hypot(raw[a]!.x - raw[b]!.x, raw[a]!.y - raw[b]!.y)
    if (length < .3) return
    const key = pairKey(a, b)
    const existing = pairs.get(key)
    if (existing !== undefined) {
      // Doublons (même rue dans deux tuiles) : on garde la plus favorable.
      if (weight < edges[existing]!.weight) edges[existing]!.weight = weight
      return
    }
    const edgeIndex = edges.length
    pairs.set(key, edgeIndex)
    edges.push({ a, b, length, weight })
    incident[a]!.push(edgeIndex)
    incident[b]!.push(edgeIndex)
    cellsOfSegment(raw[a]!, raw[b]!, (cellKey) => {
      const cell = edgeCells.get(cellKey)
      if (cell) {
        if (cell[cell.length - 1] !== edgeIndex) cell.push(edgeIndex)
      }
      else edgeCells.set(cellKey, [edgeIndex])
    })
  }
  const removeEdge = (edgeIndex: number) => {
    const edge = edges[edgeIndex]!
    edge.removed = true
    pairs.delete(pairKey(edge.a, edge.b))
  }
  const liveDegree = (index: number) => {
    let degree = 0
    for (const edgeIndex of incident[index]!) if (!edges[edgeIndex]!.removed) degree += 1
    return degree
  }
  for (const line of lines) {
    let previous = nodeAt(line.points[0]!.x, line.points[0]!.y, line.points[0]!.point, line.points[0]!.touch)
    for (let index = 1; index < line.points.length; index += 1) {
      const p = line.points[index]!
      const next = nodeAt(p.x, p.y, p.point, p.touch)
      connect(previous, next, line.weight)
      previous = next
    }
  }
  if (raw.length < 2) return null

  // 4. Raccords : un sommet posé sur un autre tronçon le coupe en deux (carrefour
  //    en T) ; une rue qui s'arrête à quelques mètres d'une autre la rejoint.
  const splitEdge = (edgeIndex: number, x: number, y: number) => {
    const edge = edges[edgeIndex]!
    const a = raw[edge.a]!
    const b = raw[edge.b]!
    const t = clamp(((x - a.x) * (b.x - a.x) + (y - a.y) * (b.y - a.y)) / Math.max(1e-9, edge.length * edge.length), 0, 1)
    if (t * edge.length < ROAD_MERGE_METERS) return edge.a
    if ((1 - t) * edge.length < ROAD_MERGE_METERS) return edge.b
    const middle = raw.length
    raw.push({
      x: a.x + (b.x - a.x) * t,
      y: a.y + (b.y - a.y) * t,
      point: [a.point[0] + (b.point[0] - a.point[0]) * t, a.point[1] + (b.point[1] - a.point[1]) * t],
    })
    incident.push([])
    removeEdge(edgeIndex)
    connect(edge.a, middle, edge.weight)
    connect(middle, edge.b, edge.weight)
    return middle
  }
  const mergeInto = (from: number, into: number) => {
    for (const edgeIndex of incident[from]!) {
      const edge = edges[edgeIndex]!
      if (edge.removed) continue
      removeEdge(edgeIndex)
      const other = edge.a === from ? edge.b : edge.a
      if (other !== into) connect(into, other, edge.weight)
    }
    incident[from] = []
  }
  const originalCount = raw.length
  for (let index = 0; index < originalCount; index += 1) {
    const degree = liveDegree(index)
    if (degree === 0) continue
    const node = raw[index]!
    const dangling = degree === 1
    // Seuls les bouts de rue et les sommets posés contre une autre voie peuvent être un carrefour manquant.
    if (!dangling && !node.touch) continue
    const tolerance = dangling ? ROAD_BRIDGE_METERS : ROAD_NODE_METERS
    const neighbours = new Set<number>()
    for (const edgeIndex of incident[index]!) {
      const edge = edges[edgeIndex]!
      if (!edge.removed) neighbours.add(edge.a === index ? edge.b : edge.a)
    }
    const cx = Math.floor(node.x / BUILD_CELL)
    const cy = Math.floor(node.y / BUILD_CELL)
    let bestEdge = -1
    let bestDistance = tolerance
    for (let dx = -1; dx <= 1; dx += 1) {
      for (let dy = -1; dy <= 1; dy += 1) {
        for (const edgeIndex of edgeCells.get(cellKeyOf(cx + dx, cy + dy)) ?? []) {
          const edge = edges[edgeIndex]!
          if (edge.removed || edge.a === index || edge.b === index) continue
          // Un tronçon qui touche déjà un voisin direct : c'est la même rue qui tourne.
          if (neighbours.has(edge.a) || neighbours.has(edge.b)) continue
          const distance = distanceToSegment(node, raw[edge.a]!, raw[edge.b]!)
          if (distance < bestDistance) { bestEdge = edgeIndex; bestDistance = distance }
        }
      }
    }
    if (bestEdge < 0) continue
    const weight = edges[bestEdge]!.weight
    const target = splitEdge(bestEdge, node.x, node.y)
    if (target === index) continue
    if (Math.hypot(raw[target]!.x - node.x, raw[target]!.y - node.y) <= ROAD_MERGE_METERS) mergeInto(index, target)
    else connect(index, target, weight)
  }

  // 5. Graphe final compact : seuls les nœuds encore reliés sont gardés.
  const remap = new Int32Array(raw.length).fill(-1)
  const nodes: Node[] = []
  for (let index = 0; index < raw.length; index += 1) {
    if (!incident[index]!.some(edgeIndex => !edges[edgeIndex]!.removed)) continue
    remap[index] = nodes.length
    const item = raw[index]!
    nodes.push({ longitude: item.point[0], latitude: item.point[1], x: item.x, y: item.y, edges: [] })
  }
  if (nodes.length < 2) return null
  const liveEdges: RoadEdge[] = []
  const nodeEdges: number[][] = nodes.map(() => [])
  const finalCells = new Map<string, number[]>()
  for (const edge of edges) {
    if (edge.removed) continue
    const a = remap[edge.a]!
    const b = remap[edge.b]!
    const edgeIndex = liveEdges.length
    liveEdges.push({ a, b, length: edge.length, weight: edge.weight })
    nodeEdges[a]!.push(edgeIndex)
    nodeEdges[b]!.push(edgeIndex)
    nodes[a]!.edges.push({ to: b, weight: edge.length * edge.weight })
    nodes[b]!.edges.push({ to: a, weight: edge.length * edge.weight })
    cellsOfSegment(nodes[a]!, nodes[b]!, (numericKey) => {
      const cellKey = cellKeyText(numericKey)
      const cell = finalCells.get(cellKey)
      if (cell) {
        if (cell[cell.length - 1] !== edgeIndex) cell.push(edgeIndex)
      }
      else finalCells.set(cellKey, [edgeIndex])
    }, ROAD_CELL_METERS)
  }
  const nodeCells = new Map<string, number[]>()
  for (let index = 0; index < nodes.length; index += 1) {
    const node = nodes[index]!
    const key = `${Math.floor(node.x / ROAD_CELL_METERS)}:${Math.floor(node.y / ROAD_CELL_METERS)}`
    const cell = nodeCells.get(key)
    if (cell) cell.push(index)
    else nodeCells.set(key, [index])
  }
  const minWeight = lines.reduce((min, item) => Math.min(min, item.weight), Number.POSITIVE_INFINITY)
  const component = new Int32Array(nodes.length).fill(-1)
  const componentSize = new Int32Array(nodes.length)
  const sizes: number[] = []
  for (let index = 0; index < nodes.length; index += 1) {
    if (component[index]! >= 0) continue
    const id = sizes.length
    const stack = [index]
    component[index] = id
    let size = 0
    while (stack.length) {
      const current = stack.pop()!
      size += 1
      for (const link of nodes[current]!.edges) {
        if (component[link.to]! < 0) { component[link.to] = id; stack.push(link.to) }
      }
    }
    sizes.push(size)
  }
  for (let index = 0; index < nodes.length; index += 1) componentSize[index] = sizes[component[index]!]!
  return {
    mode,
    profile,
    nodes,
    origin,
    spatialCellMeters: ROAD_CELL_METERS,
    spatialIndex: nodeCells,
    road: { edges: liveEdges, cellMeters: ROAD_CELL_METERS, edgeCells: finalCells, minWeight, componentSize, nodeEdges },
  }
}

const CELL_OFFSET = 1_048_576
/** Clé numérique d'une case de grille (plus rapide qu'une chaîne pendant la construction). */
function cellKeyOf(x: number, y: number) {
  return (x + CELL_OFFSET) * 2_097_152 + (y + CELL_OFFSET)
}
function cellKeyText(key: number) {
  const x = Math.floor(key / 2_097_152)
  return `${x - CELL_OFFSET}:${key - x * 2_097_152 - CELL_OFFSET}`
}

function distanceToSegment(p: { x: number; y: number }, a: { x: number; y: number }, b: { x: number; y: number }) {
  const vx = b.x - a.x
  const vy = b.y - a.y
  const length2 = vx * vx + vy * vy
  const t = length2 > 0 ? clamp(((p.x - a.x) * vx + (p.y - a.y) * vy) / length2, 0, 1) : 0
  return Math.hypot(p.x - a.x - vx * t, p.y - a.y - vy * t)
}

interface RoadSnap {
  edge: number
  t: number
  x: number
  y: number
  distance: number
}

/** Les tronçons les plus proches d'un point, chacun projeté orthogonalement. */
export function nearestRoadEdges(graph: SmartRoutingGraph, x: number, y: number, maxDistance: number, limit: number): RoadSnap[] {
  const road = graph.road!
  const radius = Math.ceil(maxDistance / road.cellMeters)
  const cx = Math.floor(x / road.cellMeters)
  const cy = Math.floor(y / road.cellMeters)
  const best = new Map<number, RoadSnap>()
  for (let dx = -radius; dx <= radius; dx += 1) {
    for (let dy = -radius; dy <= radius; dy += 1) {
      for (const index of road.edgeCells.get(`${cx + dx}:${cy + dy}`) ?? []) {
        if (best.has(index)) continue
        const edge = road.edges[index]!
        const a = graph.nodes[edge.a]!
        const b = graph.nodes[edge.b]!
        const vx = b.x - a.x
        const vy = b.y - a.y
        const length2 = vx * vx + vy * vy
        const t = length2 > 0 ? clamp(((x - a.x) * vx + (y - a.y) * vy) / length2, 0, 1) : 0
        const px = a.x + vx * t
        const py = a.y + vy * t
        const distance = Math.hypot(x - px, y - py)
        if (distance <= maxDistance) best.set(index, { edge: index, t, x: px, y: py, distance })
      }
    }
  }
  // Les îlots (parking, impasse coupée au bord de la carte) ne servent qu'en dernier
  // recours ; deux bouts consécutifs de la même rue ne comptent que pour un.
  const islandPenalty = (snap: RoadSnap) => (road.componentSize[road.edges[snap.edge]!.a]! < 40 ? 1e5 : 0)
  const sorted = [...best.values()].sort((first, second) => first.distance + islandPenalty(first) - second.distance - islandPenalty(second))
  const chosen: RoadSnap[] = []
  for (const snap of sorted) {
    const edge = road.edges[snap.edge]!
    if (chosen.some(item => {
      const other = road.edges[item.edge]!
      return other.a === edge.a || other.a === edge.b || other.b === edge.a || other.b === edge.b
    })) continue
    chosen.push(snap)
    if (chosen.length >= limit) break
  }
  return chosen
}

function unproject(graph: SmartRoutingGraph, x: number, y: number): SmartRouteCoordinate {
  const lonScale = Math.max(.18, Math.cos(graph.origin[1] * Math.PI / 180)) * EARTH_M
  return [graph.origin[0] + x / lonScale, graph.origin[1] + y / EARTH_M]
}

/** Coût d'un pas hors voirie (raccord départ / arrivée) : on rejoint la rue au plus court. */
const OFF_ROAD_COST = 2.4
/** Prix d'un virage à angle droit, en mètres de route équivalents. */
const ROAD_TURN_COST = 38

function roadSearch(
  graph: SmartRoutingGraph,
  startXY: { x: number; y: number },
  endXY: { x: number; y: number },
  starts: RoadSnap[],
  ends: RoadSnap[],
  halfWidth: number,
) {
  const road = graph.road!
  const nodes = graph.nodes
  const edges = road.edges
  const dx = endXY.x - startXY.x
  const dy = endXY.y - startXY.y
  const direct = Math.max(1, Math.hypot(dx, dy))
  const ux = dx / direct
  const uy = dy / direct
  // Couloir : on ne s'éloigne pas de plus d'une demi-largeur de l'axe, et on
  // ne dépasse ni le départ ni l'arrivée de plus d'une demi-largeur.
  const inCorridor = (node: { x: number; y: number }) => {
    const rx = node.x - startXY.x
    const ry = node.y - startXY.y
    const along = rx * ux + ry * uy
    const lateral = Math.abs(rx * uy - ry * ux)
    return lateral <= halfWidth && along >= -halfWidth * .6 && along <= direct + halfWidth * .6
  }
  // Reculer coûte cher, s'écarter latéralement un peu : la route va vers l'arrivée.
  const stepCost = (from: { x: number; y: number }, to: { x: number; y: number }, base: number) => {
    const sx = to.x - from.x
    const sy = to.y - from.y
    const length = Math.hypot(sx, sy)
    if (length < 1e-6) return base
    const cos = (sx * ux + sy * uy) / length
    return base * (1 + 1.9 * Math.max(0, -cos) + .18 * (1 - Math.abs(cos)))
  }
  // Chaque virage a un prix : à longueur égale, on garde la même rue plutôt
  // que de faire un escalier à travers le quadrillage.
  const turnCost = (before: { x: number; y: number }, node: { x: number; y: number }, after: { x: number; y: number }) => {
    const ax = node.x - before.x
    const ay = node.y - before.y
    const bx = after.x - node.x
    const by = after.y - node.y
    const la = Math.hypot(ax, ay)
    const lb = Math.hypot(bx, by)
    if (la < 1e-6 || lb < 1e-6) return 0
    const angle = Math.acos(clamp((ax * bx + ay * by) / (la * lb), -1, 1)) * 180 / Math.PI
    if (angle < 14) return 0
    return ROAD_TURN_COST * Math.pow(angle / 90, 1.6)
  }

  // États = tronçons orientés (id = tronçon × 2 + sens) : le coût d'un virage
  // dépend d'où l'on vient, il est donc exact et jamais « oublié ».
  const tail = (state: number) => { const edge = edges[state >> 1]!; return (state & 1) ? edge.b : edge.a }
  const head = (state: number) => { const edge = edges[state >> 1]!; return (state & 1) ? edge.a : edge.b }
  const stateCount = edges.length * 2
  const g = new Float64Array(stateCount).fill(Number.POSITIVE_INFINITY)
  const previous = new Int32Array(stateCount).fill(-1)
  const startSnapOf = new Int32Array(stateCount).fill(-1)
  const heap: Array<{ state: number; score: number }> = []
  const push = (state: number, score: number) => {
    heap.push({ state, score })
    let child = heap.length - 1
    while (child > 0) {
      const parent = (child - 1) >> 1
      if (heap[parent]!.score <= heap[child]!.score) break
      ;[heap[parent], heap[child]] = [heap[child]!, heap[parent]!]
      child = parent
    }
  }
  const pop = () => {
    const first = heap[0]
    const last = heap.pop()
    if (heap.length && last) {
      heap[0] = last
      let parent = 0
      while (true) {
        const left = parent * 2 + 1
        const right = left + 1
        let best = parent
        if (left < heap.length && heap[left]!.score < heap[best]!.score) best = left
        if (right < heap.length && heap[right]!.score < heap[best]!.score) best = right
        if (best === parent) break
        ;[heap[parent], heap[best]] = [heap[best]!, heap[parent]!]
        parent = best
      }
    }
    return first
  }
  const heuristic = (node: number) => Math.hypot(nodes[node]!.x - endXY.x, nodes[node]!.y - endXY.y) * road.minWeight

  // Arrivée : depuis une extrémité d'un tronçon candidat, on le suit jusqu'au point projeté.
  const endsAt = new Map<number, Array<{ snap: RoadSnap; cost: number }>>()
  for (const snap of ends) {
    const edge = edges[snap.edge]!
    for (const [node, share] of [[edge.a, snap.t], [edge.b, 1 - snap.t]] as const) {
      const cost = stepCost(nodes[node]!, snap, edge.length * share * edge.weight) + snap.distance * OFF_ROAD_COST
      const list = endsAt.get(node)
      if (list) list.push({ snap, cost })
      else endsAt.set(node, [{ snap, cost }])
    }
  }
  // Départ et arrivée sur le même tronçon : on le suit simplement.
  let best: { cost: number; state: number; end: RoadSnap; direct?: { start: RoadSnap; end: RoadSnap } } | null = null
  for (const startSnap of starts) {
    for (const endSnap of ends) {
      if (startSnap.edge !== endSnap.edge) continue
      const edge = edges[startSnap.edge]!
      const cost = (startSnap.distance + endSnap.distance) * OFF_ROAD_COST + stepCost(startSnap, endSnap, Math.abs(startSnap.t - endSnap.t) * edge.length * edge.weight)
      if (!best || cost < best.cost) best = { cost, state: -1, end: endSnap, direct: { start: startSnap, end: endSnap } }
    }
  }

  starts.forEach((snap, snapIndex) => {
    const edge = edges[snap.edge]!
    // Sens a → b puis sens b → a, chacun depuis le point projeté.
    for (const [state, node, share] of [[snap.edge * 2, edge.b, 1 - snap.t], [snap.edge * 2 + 1, edge.a, snap.t]] as const) {
      const cost = snap.distance * OFF_ROAD_COST + stepCost(snap, nodes[node]!, edge.length * share * edge.weight)
      if (cost < g[state]!) {
        g[state] = cost
        startSnapOf[state] = snapIndex
        previous[state] = -1
        push(state, cost + heuristic(node))
      }
    }
  })

  const nodeEdges = road.nodeEdges
  let settled = 0
  while (heap.length) {
    const current = pop()!
    const state = current.state
    const cost = g[state]!
    const at = head(state)
    if (current.score > cost + heuristic(at) + 1e-6) continue
    if (best && current.score >= best.cost) break
    if (++settled > 400_000) break
    const from = nodes[tail(state)]!
    const node = nodes[at]!
    for (const finish of endsAt.get(at) ?? []) {
      // Dernier bout jusqu'à l'arrêt : un demi-tour pour y revenir coûte comme un virage.
      const total = cost + finish.cost + turnCost(from, node, finish.snap)
      if (!best || total < best.cost) best = { cost: total, state, end: finish.snap }
    }
    const back = tail(state)
    for (const edgeIndex of nodeEdges[at]!) {
      const edge = edges[edgeIndex]!
      const forward = edge.a === at
      const to = forward ? edge.b : edge.a
      if (to === back) continue
      const next = nodes[to]!
      if (!inCorridor(next) && !endsAt.has(to)) continue
      const nextState = edgeIndex * 2 + (forward ? 0 : 1)
      const nextCost = cost + stepCost(node, next, edge.length * edge.weight) + turnCost(from, node, next)
      if (nextCost + 1e-6 >= g[nextState]!) continue
      g[nextState] = nextCost
      previous[nextState] = state
      push(nextState, nextCost + heuristic(to))
    }
  }

  if (!best) return null
  if (best.direct) return { points: [{ x: best.direct.start.x, y: best.direct.start.y }, { x: best.direct.end.x, y: best.direct.end.y }] }

  const chain: number[] = []
  for (let cursor = best.state; cursor >= 0; cursor = previous[cursor]!) chain.push(cursor)
  chain.reverse()
  const startSnap = starts[startSnapOf[chain[0]!]!] ?? starts[0]!
  const points: Array<{ x: number; y: number }> = [{ x: startSnap.x, y: startSnap.y }]
  for (const item of chain) points.push({ x: nodes[head(item)]!.x, y: nodes[head(item)]!.y })
  points.push({ x: best.end.x, y: best.end.y })
  return { points }
}

/**
 * Dépasser l'arrêt pour revenir dessus (ou partir à l'opposé pour faire demi-tour)
 * n'a aucun sens : dès que la route frôle l'arrivée, on la termine là, et on
 * part du dernier point qui frôle encore le départ.
 */
function trimEndpointOvershoot(points: Array<{ x: number; y: number }>) {
  if (points.length <= 3) return points
  const start = points[0]!
  const end = points[points.length - 1]!
  const near = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y)
  const reach = Math.max(28, Math.min(60, near(start, end) * .06))
  let last = points.length - 1
  for (let index = 1; index < points.length - 1; index += 1) {
    if (near(points[index]!, end) <= reach) { last = index; break }
  }
  let first = 0
  for (let index = last - 1; index > 0; index -= 1) {
    if (near(points[index]!, start) <= reach) { first = index; break }
  }
  const trimmed = points.slice(first, last + 1)
  if (first > 0) trimmed.unshift(start)
  if (last < points.length - 1) trimmed.push(end)
  return trimmed
}

/** Retire les pointes (aller-retour sur quelques mètres) et les petites boucles. */
function cleanRoadPolyline(points: Array<{ x: number; y: number }>) {
  let current = points.filter((point, index) => index === 0 || Math.hypot(point.x - points[index - 1]!.x, point.y - points[index - 1]!.y) > .4)
  // Boucles : si le tracé repasse près d'un point déjà visité, on coupe la boucle.
  for (let i = 0; i < current.length; i += 1) {
    for (let j = current.length - 1; j > i + 2; j -= 1) {
      const gap = Math.hypot(current[i]!.x - current[j]!.x, current[i]!.y - current[j]!.y)
      if (gap > 12) continue
      let loop = 0
      for (let k = i; k < j; k += 1) loop += Math.hypot(current[k + 1]!.x - current[k]!.x, current[k + 1]!.y - current[k]!.y)
      if (loop > gap * 3 + 20) { current = [...current.slice(0, i + 1), ...current.slice(j + 1)]; break }
    }
  }
  // Pointes : un demi-tour franc (> 150°) sur un court tronçon disparaît.
  let changed = true
  while (changed && current.length > 2) {
    changed = false
    for (let i = 1; i < current.length - 1; i += 1) {
      const a = current[i - 1]!
      const b = current[i]!
      const c = current[i + 1]!
      const v1x = b.x - a.x
      const v1y = b.y - a.y
      const v2x = c.x - b.x
      const v2y = c.y - b.y
      const l1 = Math.hypot(v1x, v1y)
      const l2 = Math.hypot(v2x, v2y)
      if (l1 < 1e-6 || l2 < 1e-6) { current.splice(i, 1); changed = true; break }
      const cos = (v1x * v2x + v1y * v2y) / (l1 * l2)
      if (cos < -.866 && Math.min(l1, l2) < 160) { current.splice(i, 1); changed = true; break }
    }
  }
  return current
}

/** Douglas–Peucker en mètres : la forme de la rue reste, les sommets inutiles partent. */
function douglasPeucker(points: Array<{ x: number; y: number }>, tolerance: number): Array<{ x: number; y: number }> {
  if (points.length <= 2) return points
  const keep = new Uint8Array(points.length)
  keep[0] = 1
  keep[points.length - 1] = 1
  const stack: Array<[number, number]> = [[0, points.length - 1]]
  while (stack.length) {
    const [first, last] = stack.pop()!
    const a = points[first]!
    const b = points[last]!
    const vx = b.x - a.x
    const vy = b.y - a.y
    const length = Math.hypot(vx, vy)
    let farthest = -1
    let farthestDistance = tolerance
    for (let index = first + 1; index < last; index += 1) {
      const p = points[index]!
      const distance = length < 1e-6
        ? Math.hypot(p.x - a.x, p.y - a.y)
        : Math.abs((p.x - a.x) * vy - (p.y - a.y) * vx) / length
      if (distance > farthestDistance) { farthest = index; farthestDistance = distance }
    }
    if (farthest >= 0) {
      keep[farthest] = 1
      stack.push([first, farthest], [farthest, last])
    }
  }
  return points.filter((_, index) => keep[index])
}

function maxRoadDetour(mode: GameTransportMode, profile: SmartRoutingProfile) {
  // La voirie réelle contourne rivières, voies ferrées et parcs : on suit la route
  // tant que le détour reste celui d'un vrai trajet, au-delà on laisse la main.
  if (profile === 'LIGHT') return 2.2
  if (mode === 'BUS' || mode === 'BRT' || mode === 'CAR') return 2.1
  if (mode === 'TRAM') return 1.9
  return 1.8
}

export type RoadRouteReason = 'OK' | 'TOO_SHORT' | 'NO_ROAD_NEAR_START' | 'NO_ROAD_NEAR_END' | 'NO_PATH' | 'DETOUR'

function routeOnRoadGraph(graph: SmartRoutingGraph, start: SmartRouteCoordinate, end: SmartRouteCoordinate): SmartRouteCoordinate[] | null {
  return routeOnRoadGraphDetailed(graph, start, end).route
}

/** Itinéraire d'aide légère, avec la raison d'un éventuel retour au tracé direct. */
export function routeOnRoadGraphDetailed(graph: SmartRoutingGraph, start: SmartRouteCoordinate, end: SmartRouteCoordinate): { route: SmartRouteCoordinate[] | null; reason: RoadRouteReason; length?: number; direct?: number } {
  if (!graph.road) return { route: null, reason: 'NO_PATH' }
  const startXY = project(start, graph.origin)
  const endXY = project(end, graph.origin)
  const direct = Math.hypot(endXY.x - startXY.x, endXY.y - startXY.y)
  if (direct < 25) return { route: null, reason: 'TOO_SHORT' }
  // Raccord : la rue doit être vraiment proche du point cliqué.
  const snapRadius = clamp(direct * .25, 45, 160)
  const starts = nearestRoadEdges(graph, startXY.x, startXY.y, snapRadius, 4)
  const ends = nearestRoadEdges(graph, endXY.x, endXY.y, snapRadius, 4)
  if (!starts.length) return { route: null, reason: 'NO_ROAD_NEAR_START' }
  if (!ends.length) return { route: null, reason: 'NO_ROAD_NEAR_END' }

  let best: { cleaned: Array<{ x: number; y: number }>; length: number } | null = null
  const limit = direct * maxRoadDetour(graph.mode, graph.profile) + 150
  // Couloir étroit d'abord, puis assez large pour tout détour encore acceptable.
  for (const halfWidth of [clamp(direct * .32, 220, 2600), clamp(direct * .6 + 150, 320, 3200)]) {
    const found = roadSearch(graph, startXY, endXY, starts, ends, halfWidth)
    if (!found) continue
    const raw = trimEndpointOvershoot([startXY, ...found.points, endXY])
    const cleaned = douglasPeucker(cleanRoadPolyline(raw), 2.5)
    const length = cleaned.slice(1).reduce((sum, point, index) => sum + Math.hypot(point.x - cleaned[index]!.x, point.y - cleaned[index]!.y), 0)
    if (!best || length < best.length) best = { cleaned, length }
    if (length <= limit) break
  }
  if (!best) return { route: null, reason: 'NO_PATH', direct }
  const { cleaned, length } = best
  if (length > limit) return { route: null, reason: 'DETOUR', length, direct }
  const result = cleaned.map(point => unproject(graph, point.x, point.y))
  // Les extrémités restent exactement les points demandés.
  result[0] = start
  result[result.length - 1] = end
  return { route: result, reason: 'OK', length, direct }
}
