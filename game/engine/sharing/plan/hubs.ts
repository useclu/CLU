/**
 * Plan de réseau — faisceaux au départ des grandes gares.
 *
 * Une gare comme Rennes-Gares voit partir une douzaine de tronçons ; un point de
 * grille octilinéaire n'offre que 8 directions. Comme sur le plan d'Île-de-France
 * (Châtelet, Gare du Nord), les lignes qui quittent la gare dans la même
 * direction partent ensemble en faisceau, puis se séparent un peu plus loin.
 *
 * On insère pour cela des noeuds « virtuels » (sans gare) dans le graphe
 * complet : gare → noeud virtuel → premières gares de chaque ligne du faisceau.
 */
import type { GameLine } from '../../../types/network'
import type { PlanGraph, PlanNode } from './graph'
import { buildPlanGraph, edgeKey } from './graph'

export interface PlanVirtualNode extends PlanNode {
  virtual: true
  hub: string
  /** Position cible dans le plan (px), à côté de la gare. */
  planX: number
  planY: number
}

/** Direction générale d'un tronçon : un point situé à ~`reachKm` le long de la ligne. */
function chainDirection(graph: PlanGraph, hub: string, chainNodes: string[], project: (id: string) => { x: number; y: number }, reachKm: number) {
  const origin = project(hub)
  let target = project(chainNodes[1]!)
  for (let index = 1; index < chainNodes.length; index += 1) {
    const point = project(chainNodes[index]!)
    target = point
    if (Math.hypot(point.x - origin.x, point.y - origin.y) >= reachKm) break
  }
  return Math.atan2(target.y - origin.y, target.x - origin.x)
}

function angleGap(a: number, b: number) {
  let delta = Math.abs(a - b) % (Math.PI * 2)
  if (delta > Math.PI) delta = Math.PI * 2 - delta
  return delta
}

/**
 * Regroupe les tronçons d'une gare trop chargée (ou trop serrés en angle) et
 * insère les noeuds virtuels correspondants. Renvoie un nouveau graphe.
 */
export function bundleHubDepartures(
  graph: PlanGraph,
  project: (id: string) => { x: number; y: number },
  options: { maxPorts?: number; mergeAngle?: number; reach?: number; offset?: number; minChains?: number } = {},
): { graph: PlanGraph; virtualNodes: Map<string, PlanVirtualNode> } {
  const maxPorts = options.maxPorts ?? 6
  const mergeAngle = options.mergeAngle ?? (11 * Math.PI / 180)
  const reachKm = options.reach ?? 60
  const offset = options.offset ?? 30
  // Insertion : pour chaque gare, groupes de premières gares voisines à faire partir ensemble.
  const insertions: Array<{ hub: string; firstNodes: Set<string>; angle: number }> = []

  for (const hub of graph.kept) {
    const chains = graph.chainsAt.get(hub) ?? []
    // Seules les gares très chargées ont besoin de faisceaux ; ailleurs, un noeud
    // supplémentaire ne ferait qu'encombrer la grille.
    if (chains.length < (options.minChains ?? 5)) continue
    const departures = chains.map((chain) => {
      const nodes = chain.a === hub ? chain.nodes : [...chain.nodes].reverse()
      return { chain, first: nodes[1]!, angle: chainDirection(graph, hub, nodes, project, reachKm) }
    })
    // Deux tronçons vers la même première gare (boucle) restent séparés.
    departures.sort((a, b) => a.angle - b.angle)
    type Group = { items: typeof departures; angle: number }
    let groups: Group[] = departures.map(item => ({ items: [item], angle: item.angle }))
    const groupAngle = (group: Group) => {
      const x = group.items.reduce((sum, item) => sum + Math.cos(item.angle), 0)
      const y = group.items.reduce((sum, item) => sum + Math.sin(item.angle), 0)
      return Math.atan2(y, x)
    }
    // Fusion des voisins angulaires les plus proches, d'abord les très serrés,
    // puis jusqu'à tenir dans le nombre de directions disponibles.
    for (;;) {
      if (groups.length <= 1) break
      let best = -1
      let bestGap = Infinity
      for (let index = 0; index < groups.length; index += 1) {
        const next = groups[(index + 1) % groups.length]!
        if (next === groups[index]) continue
        const gap = angleGap(groups[index]!.angle, next.angle)
        if (gap < bestGap) { bestGap = gap; best = index }
      }
      if (best < 0) break
      if (groups.length <= maxPorts && bestGap >= mergeAngle) break
      // Au-delà de 100°, fusionner ferait partir ensemble des lignes opposées
      // (sauf si la gare n'a vraiment plus assez de directions).
      if (groups.length <= maxPorts && bestGap > Math.PI * 0.55) break
      const first = groups[best]!
      const secondIndex = (best + 1) % groups.length
      const second = groups[secondIndex]!
      const merged: Group = { items: [...first.items, ...second.items], angle: 0 }
      merged.angle = groupAngle(merged)
      groups = groups.filter((_, index) => index !== best && index !== secondIndex)
      groups.splice(Math.min(best, secondIndex), 0, merged)
      groups.sort((a, b) => a.angle - b.angle)
    }
    for (const group of groups) {
      if (group.items.length < 2) continue
      insertions.push({ hub, firstNodes: new Set(group.items.map(item => item.first)), angle: group.angle })
    }
  }

  if (!insertions.length) return { graph, virtualNodes: new Map() }

  // Reconstruit les lignes avec les noeuds virtuels insérés dans leurs séquences.
  const virtualNodes = new Map<string, PlanVirtualNode>()
  const insertionByPair = new Map<string, string>()
  insertions.forEach((insertion, index) => {
    const hubNode = graph.nodes.get(insertion.hub)!
    const id = `virtual:${insertion.hub}:${index}`
    // Position : légèrement sortie de la gare dans la direction du faisceau.
    const origin = project(insertion.hub)
    let nearest = Infinity
    for (const first of insertion.firstNodes) {
      const point = project(first)
      nearest = Math.min(nearest, Math.hypot(point.x - origin.x, point.y - origin.y))
    }
    const distance = Math.max(offset * 0.6, Math.min(nearest * 0.45, offset))
    const node: PlanVirtualNode = {
      id,
      name: '',
      longitude: hubNode.longitude,
      latitude: hubNode.latitude,
      lines: new Set(),
      termini: new Set(),
      stopIds: new Set(),
      virtual: true,
      hub: insertion.hub,
      planX: origin.x + Math.cos(insertion.angle) * distance,
      planY: origin.y + Math.sin(insertion.angle) * distance,
    }
    virtualNodes.set(id, node)
    for (const first of insertion.firstNodes) insertionByPair.set(edgeKey(insertion.hub, first), id)
  })

  const rebuilt = rebuildWithVirtualNodes(graph, insertionByPair, virtualNodes)
  return { graph: rebuilt, virtualNodes }
}

function rebuildWithVirtualNodes(
  graph: PlanGraph,
  insertionByPair: Map<string, string>,
  virtualNodes: Map<string, PlanVirtualNode>,
): PlanGraph {
  // On recrée un graphe à partir des chemins de lignes modifiés, sans repasser
  // par les GameLine : buildPlanGraph est réutilisé via des pseudo-lignes.
  const pseudoLines = [...graph.lines.values()].map((line) => {
    const paths = line.paths.map((path) => {
      const next: string[] = [path[0]!]
      for (let index = 1; index < path.length; index += 1) {
        const a = path[index - 1]!
        const b = path[index]!
        const virtual = insertionByPair.get(edgeKey(a, b))
        if (virtual) {
          const hub = virtualNodes.get(virtual)!.hub
          // Le noeud virtuel est toujours du côté de la gare de départ.
          if (a === hub || b === hub) next.push(virtual)
        }
        next.push(b)
      }
      return next
    })
    return { ...line, paths }
  })
  const nodes = new Map(graph.nodes)
  for (const [id, node] of virtualNodes) nodes.set(id, node)
  return buildGraphFromPaths(pseudoLines, nodes, graph.transfers)
}

/** Variante de buildPlanGraph qui part de chemins déjà exprimés en gares physiques. */
export function buildGraphFromPaths(
  planLines: Array<PlanGraph['lines'] extends Map<string, infer L> ? L : never>,
  sourceNodes: Map<string, PlanNode>,
  transfers: PlanGraph['transfers'],
): PlanGraph {
  // buildPlanGraph attend des GameLine : on fabrique des lignes minimales dont
  // chaque « station » porte directement l'id physique.
  const fakeLines = planLines.map((line) => {
    const toStation = (id: string) => {
      const node = sourceNodes.get(id)!
      return { id: `${line.id}::${id}`, sharedStationId: id, name: node.name, longitude: node.longitude, latitude: node.latitude }
    }
    const [trunk, ...branches] = line.paths
    return {
      id: line.id,
      name: line.name,
      shortCode: line.code,
      color: line.color,
      mode: line.mode,
      status: 'OPERATIONAL',
      stations: (trunk ?? []).map(toStation),
      branches: branches.map((path, index) => ({
        id: `${line.id}::b${index}`,
        fromStationId: `${line.id}::${path[0]}`,
        stations: path.slice(1).map(toStation),
      })),
    } as unknown as GameLine
  })
  const rebuilt = buildPlanGraph(fakeLines, [], line => line.color)
  // Restaure les vraies gares (termini, noms, positions moyennes) et les noeuds virtuels.
  for (const [id, node] of rebuilt.nodes) {
    const source = sourceNodes.get(id)
    if (!source) continue
    node.name = source.name
    node.longitude = source.longitude
    node.latitude = source.latitude
    node.termini = new Set(source.termini)
    node.stopIds = new Set(source.stopIds)
    if ((source as PlanVirtualNode).virtual) {
      const virtual = source as PlanVirtualNode
      Object.assign(node, { virtual: true, hub: virtual.hub, planX: virtual.planX, planY: virtual.planY })
    }
  }
  // Ranks et anneaux d'origine.
  for (const line of planLines) {
    const target = rebuilt.lines.get(line.id)
    if (target) { target.rank = line.rank; target.ring = line.ring; target.kind = line.kind; target.planned = line.planned; target.badgeStyle = line.badgeStyle }
  }
  rebuilt.transfers = transfers
  return rebuilt
}

export function isVirtualNode(node: PlanNode | undefined): node is PlanVirtualNode {
  return Boolean(node && (node as PlanVirtualNode).virtual)
}
