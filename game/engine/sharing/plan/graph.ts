/**
 * Plan de réseau — graphe topologique.
 *
 * Une gare physique = un noeud (les arrêts de plusieurs lignes qui partagent
 * `sharedStationId` sont fusionnés). Une arête relie deux gares consécutives
 * d'une même ligne et porte l'ensemble des lignes qui la parcourent.
 *
 * Le graphe « combiné » contracte ensuite les gares intermédiaires (degré 2,
 * mêmes lignes des deux côtés) en chaînes : c'est ce graphe-là que le moteur
 * octilinéaire place sur la grille, les gares intermédiaires étant réparties
 * ensuite le long du tracé obtenu.
 */
import type { GameLine, GameStation, GameTransportMode, GameWalkingTransfer } from '../../../types/network'
import { getLineGeometrySequences, getLineTerminusStations } from '../../network/geometry'

export type PlanLineKind = 'RER' | 'TRAIN' | 'METRO' | 'TRAM' | 'CABLE' | 'BUS' | 'OTHER'

export interface PlanLine {
  id: string
  code: string
  name: string
  color: string
  mode: GameTransportMode
  kind: PlanLineKind
  /** Séquences de gares physiques (tronc puis branches). */
  paths: string[][]
  /** Ligne circulaire (le tronc revient à son départ). */
  ring: boolean
  /** Ordre d'affichage stable (RER, trains, métro, tram…). */
  rank: number
  /** En travaux : tracé en pointillés. */
  planned: boolean
  badgeStyle: string
}

export interface PlanNode {
  id: string
  name: string
  longitude: number
  latitude: number
  lines: Set<string>
  /** Lignes dont cette gare est un terminus. */
  termini: Set<string>
  /** Ids d'arrêts (par ligne) regroupés dans cette gare physique. */
  stopIds: Set<string>
}

export interface PlanEdge {
  id: string
  a: string
  b: string
  lines: Set<string>
}

export interface PlanChain {
  id: string
  /** Extrémités (noeuds conservés dans le graphe combiné). */
  a: string
  b: string
  /** Toutes les gares, de `a` à `b` inclus. */
  nodes: string[]
  lines: Set<string>
}

export interface PlanTransfer {
  a: string
  b: string
}

export interface PlanGraph {
  lines: Map<string, PlanLine>
  nodes: Map<string, PlanNode>
  edges: Map<string, PlanEdge>
  /** Voisins dans le graphe complet. */
  adjacency: Map<string, Set<string>>
  /** Noeuds conservés (extrémités de chaînes). */
  kept: Set<string>
  chains: PlanChain[]
  /** Chaînes incidentes à chaque noeud conservé. */
  chainsAt: Map<string, PlanChain[]>
  transfers: PlanTransfer[]
}

const KIND_BY_MODE: Partial<Record<GameTransportMode, PlanLineKind>> = {
  RER: 'RER',
  TRAIN: 'TRAIN',
  TER: 'TRAIN',
  TGV: 'TRAIN',
  METRO: 'METRO',
  TRAM: 'TRAM',
  CABLE: 'CABLE',
  BUS: 'BUS',
  BRT: 'BUS',
  CAR: 'BUS',
}

const KIND_RANK: Record<PlanLineKind, number> = { RER: 0, TRAIN: 1, METRO: 2, TRAM: 3, CABLE: 4, BUS: 5, OTHER: 6 }

export function planLineKind(mode: GameTransportMode): PlanLineKind {
  return KIND_BY_MODE[mode] ?? 'OTHER'
}

export function edgeKey(a: string, b: string) {
  return a < b ? `${a}|${b}` : `${b}|${a}`
}

export function physicalId(station: Pick<GameStation, 'id' | 'sharedStationId'>) {
  return station.sharedStationId || station.id
}

/** Tri naturel des codes de ligne : A < B, M2 < M10, T1 < T2. */
export function compareLineCodes(a: string, b: string) {
  return a.localeCompare(b, 'fr', { numeric: true, sensitivity: 'base' })
}

export function buildPlanGraph(
  sourceLines: readonly GameLine[],
  walkingTransfers: readonly GameWalkingTransfer[] = [],
  colorFor: (line: GameLine) => string = line => line.color,
  options: { contract?: boolean } = {},
): PlanGraph {
  const lines = new Map<string, PlanLine>()
  const nodes = new Map<string, PlanNode>()
  const edges = new Map<string, PlanEdge>()
  const adjacency = new Map<string, Set<string>>()
  const stopToPhysical = new Map<string, string>()
  const positionSums = new Map<string, { lon: number; lat: number; count: number }>()

  const sorted = [...sourceLines].sort((a, b) =>
    KIND_RANK[planLineKind(a.mode)] - KIND_RANK[planLineKind(b.mode)] || compareLineCodes(a.shortCode, b.shortCode))

  sorted.forEach((line, rank) => {
    const sequences = getLineGeometrySequences(line)
    const paths: string[][] = []
    for (const sequence of sequences) {
      const path: string[] = []
      for (const station of sequence) {
        const id = physicalId(station)
        stopToPhysical.set(station.id, id)
        let node = nodes.get(id)
        if (!node) {
          node = { id, name: station.name, longitude: station.longitude, latitude: station.latitude, lines: new Set(), termini: new Set(), stopIds: new Set() }
          nodes.set(id, node)
        }
        node.lines.add(line.id)
        node.stopIds.add(station.id)
        const sum = positionSums.get(id) ?? { lon: 0, lat: 0, count: 0 }
        sum.lon += station.longitude; sum.lat += station.latitude; sum.count += 1
        positionSums.set(id, sum)
        // Un nom « Station 12 » laissé par défaut cède la place à un vrai nom.
        if (/^Station \d+$/.test(node.name) && !/^Station \d+$/.test(station.name)) node.name = station.name
        if (path[path.length - 1] !== id) path.push(id)
      }
      if (path.length >= 2) paths.push(path)
    }
    if (!paths.length) return
    const trunk = paths[0]!
    const ring = trunk.length > 2 && trunk[0] === trunk[trunk.length - 1]
    if (!ring) {
      for (const station of getLineTerminusStations(line)) nodes.get(physicalId(station))?.termini.add(line.id)
    }
    lines.set(line.id, {
      id: line.id,
      code: String(line.shortCode || line.name || '?'),
      name: line.name,
      color: colorFor(line) || '#5b6b78',
      mode: line.mode,
      kind: planLineKind(line.mode),
      paths,
      ring,
      rank,
      planned: line.status === 'CONSTRUCTION',
      badgeStyle: String((line as { badgeStyle?: string }).badgeStyle ?? 'CIRCLE'),
    })
    for (const path of paths) {
      for (let index = 1; index < path.length; index += 1) {
        const a = path[index - 1]!
        const b = path[index]!
        if (a === b) continue
        const key = edgeKey(a, b)
        let edge = edges.get(key)
        if (!edge) {
          edge = { id: key, a: a < b ? a : b, b: a < b ? b : a, lines: new Set() }
          edges.set(key, edge)
        }
        edge.lines.add(line.id)
        if (!adjacency.has(a)) adjacency.set(a, new Set())
        if (!adjacency.has(b)) adjacency.set(b, new Set())
        adjacency.get(a)!.add(b)
        adjacency.get(b)!.add(a)
      }
    }
  })

  for (const [id, sum] of positionSums) {
    const node = nodes.get(id)
    if (!node || !sum.count) continue
    node.longitude = sum.lon / sum.count
    node.latitude = sum.lat / sum.count
  }
  // Gares isolées (ligne d'une seule gare) : on les garde pour l'affichage.
  for (const id of nodes.keys()) if (!adjacency.has(id)) adjacency.set(id, new Set())

  const transfers: PlanTransfer[] = []
  const seenTransfers = new Set<string>()
  for (const transfer of walkingTransfers) {
    const a = stopToPhysical.get(transfer.fromStationId)
    const b = stopToPhysical.get(transfer.toStationId)
    if (!a || !b || a === b) continue
    const key = edgeKey(a, b)
    if (seenTransfers.has(key)) continue
    seenTransfers.add(key)
    transfers.push({ a, b })
  }

  const { kept, chains, chainsAt } = buildChains(nodes, edges, adjacency, options.contract ?? true)
  return { lines, nodes, edges, adjacency, kept, chains, chainsAt, transfers }
}

function sameSet(a: ReadonlySet<string>, b: ReadonlySet<string>) {
  if (a.size !== b.size) return false
  for (const value of a) if (!b.has(value)) return false
  return true
}

function buildChains(
  nodes: Map<string, PlanNode>,
  edges: Map<string, PlanEdge>,
  adjacency: Map<string, Set<string>>,
  contract: boolean,
) {
  const kept = new Set<string>()
  for (const [id, neighbours] of adjacency) {
    const node = nodes.get(id)!
    // Sans contraction, chaque gare a sa propre case : la géographie est respectée
    // gare par gare et l'espacement minimal est garanti par la grille.
    if (!contract || neighbours.size !== 2 || node.termini.size > 0) { kept.add(id); continue }
    const [first, second] = [...neighbours]
    const e1 = edges.get(edgeKey(id, first!))!
    const e2 = edges.get(edgeKey(id, second!))!
    if (!sameSet(e1.lines, e2.lines)) kept.add(id)
  }

  const chains: PlanChain[] = []
  const visitedEdges = new Set<string>()
  const walk = (start: string, next: string) => {
    const path = [start, next]
    visitedEdges.add(edgeKey(start, next))
    let previous = start
    let current = next
    while (!kept.has(current)) {
      const neighbours = [...adjacency.get(current)!]
      const following = neighbours[0] === previous ? neighbours[1]! : neighbours[0]!
      const key = edgeKey(current, following)
      if (visitedEdges.has(key)) break
      visitedEdges.add(key)
      path.push(following)
      previous = current
      current = following
    }
    return path
  }

  // Les cycles sans aucun noeud conservé (ligne circulaire isolée) reçoivent un
  // noeud conservé arbitraire pour pouvoir être découpés.
  for (const id of adjacency.keys()) {
    if (kept.has(id)) continue
    // vérifié plus bas : si un noeud n'est atteint par aucune chaîne, on le garde.
  }

  for (const start of kept) {
    for (const neighbour of adjacency.get(start)!) {
      if (visitedEdges.has(edgeKey(start, neighbour))) continue
      const path = walk(start, neighbour)
      pushChain(path)
    }
  }
  // Cycles isolés.
  for (const [id] of adjacency) {
    const hasUnvisited = [...adjacency.get(id)!].some(other => !visitedEdges.has(edgeKey(id, other)))
    if (!hasUnvisited) continue
    kept.add(id)
    for (const neighbour of adjacency.get(id)!) {
      if (visitedEdges.has(edgeKey(id, neighbour))) continue
      pushChain(walk(id, neighbour))
    }
  }

  function pushChain(path: string[]) {
    const lines = new Set(edges.get(edgeKey(path[0]!, path[1]!))!.lines)
    // Une boucle (départ = arrivée) est coupée en deux par un noeud conservé.
    if (path[0] === path[path.length - 1]) {
      if (path.length <= 3) {
        // Aller-retour dégénéré : on ne garde qu'un côté.
        chains.push({ id: `c${chains.length}`, a: path[0]!, b: path[1]!, nodes: path.slice(0, 2), lines })
        return
      }
      const middle = Math.floor((path.length - 1) / 2)
      kept.add(path[middle]!)
      chains.push({ id: `c${chains.length}`, a: path[0]!, b: path[middle]!, nodes: path.slice(0, middle + 1), lines })
      chains.push({ id: `c${chains.length}`, a: path[middle]!, b: path[path.length - 1]!, nodes: path.slice(middle), lines })
      return
    }
    chains.push({ id: `c${chains.length}`, a: path[0]!, b: path[path.length - 1]!, nodes: path, lines })
  }

  const chainsAt = new Map<string, PlanChain[]>()
  for (const chain of chains) {
    for (const end of [chain.a, chain.b]) {
      const list = chainsAt.get(end) ?? []
      if (!list.includes(chain)) list.push(chain)
      chainsAt.set(end, list)
    }
  }
  return { kept, chains, chainsAt }
}
