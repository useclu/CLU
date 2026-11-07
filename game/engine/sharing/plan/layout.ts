/**
 * Plan de réseau — mise en page complète (sans dessin).
 *
 * 1. graphe des gares physiques et des tronçons ;
 * 2. projection, agrandissement du centre, cadrage ;
 * 3. faisceaux au départ des grandes gares ;
 * 4. placement octilinéaire sur grille ;
 * 5. répartition régulière des gares intermédiaires le long des tracés.
 */
import type { GameLine, GameWalkingTransfer } from '../../../types/network'
import type { PlanChain, PlanGraph } from './graph'
import { buildPlanGraph } from './graph'
import { bundleHubDepartures, isVirtualNode, type PlanVirtualNode } from './hubs'
import { lineTraversals } from './order'
import { routeOctilinear, type OctiGrid, type OctiResult } from './octi'
import { schematizeDirect } from './direct'
import { relaxSchematic } from './relax'
import { createPlanProjection, fitToFrame, spreadPoints, type PlanPoint, type PlanProjection } from './warp'

export interface PlanFrame { left: number; top: number; right: number; bottom: number }

export interface PlanLayoutOptions {
  frame: PlanFrame
  /** Pas de grille (px) ; par défaut calculé depuis la densité. */
  cell?: number
  /** Écart minimal entre deux tracés parallèles voisins (px). */
  minCell?: number
  maxCell?: number
  lineWeight?: (kind: string) => number
  /** Méthode : formes octilinéaires imposées puis positions (« direct », défaut) ou grille. */
  method?: 'direct' | 'grid'
  /** Relaxation schématique avant la grille. */
  relax?: boolean
  /** Écart souhaité entre gares voisines (px). */
  spacing?: number
  /** Largeur estimée du nom d'une gare (px). */
  labelWidth?: (name: string) => number
  routerSteps?: number
  /** Gares qui ont besoin de plus de place (noms difficiles à poser) : facteur d'espacement. */
  nodeSpacing?: ReadonlyMap<string, number>
  /** Réglages de l'agrandissement du centre. */
  warp?: { strength?: number; exponent?: number; radialSpacing?: number; hubWeight?: number }
  /** Passes de réparation des boucles (redressement des tronçons en cause). */
  loopRepairs?: number
  /** Redressement des allers-retours dans la relaxation. */
  reversal?: number
  /** Loupes locales (lon/lat, rayon et intensité en unités du plan déformé). */
  lenses?: ReadonlyArray<{ longitude: number; latitude: number; radius: number; magnitude: number }>
}

export interface PlanLayout {
  graph: PlanGraph
  virtualNodes: Map<string, PlanVirtualNode>
  projection: PlanProjection
  grid: OctiGrid
  octi: OctiResult
  /** Position finale de chaque gare (et noeud virtuel). */
  positions: Map<string, PlanPoint>
  /** Polyligne simplifiée (sommets aux coudes) de chaque tronçon, de `a` vers `b`. */
  chainPaths: Map<string, PlanPoint[]>
  /** Position cible (déformée, avant grille) des gares : sert au fond de carte. */
  targets: Map<string, PlanPoint>
  /** Projection lon/lat → plan déformé avant grille (fond de carte). */
  mapGeographic: (longitude: number, latitude: number) => PlanPoint
  /** Positions après relaxation (avant grille), pour le débogage. */
  relaxed: Map<string, PlanPoint> | null
}

const KIND_WEIGHT: Record<string, number> = { RER: 3, TRAIN: 2.4, METRO: 2, TRAM: 1.3, CABLE: 0.8, BUS: 0.6, OTHER: 1 }

export function layoutTransitPlan(
  lines: readonly GameLine[],
  walkingTransfers: readonly GameWalkingTransfer[],
  options: PlanLayoutOptions,
): PlanLayout {
  const baseGraph = buildPlanGraph(lines, walkingTransfers)
  const stations = [...baseGraph.nodes.values()]
  const stationIndex = new Map(stations.map((node, index) => [node.id, index]))
  const projectionEdges = [...baseGraph.edges.values()].map(edge => [stationIndex.get(edge.a)!, stationIndex.get(edge.b)!] as const)
  const projection = createPlanProjection(
    stations.map(node => ({ longitude: node.longitude, latitude: node.latitude, weight: 1 + Math.min(4, node.lines.size - 1) * (options.warp?.hubWeight ?? 0.7) })),
    { edges: projectionEdges, strength: options.warp?.strength, exponent: options.warp?.exponent, radialSpacing: options.warp?.radialSpacing, lenses: options.lenses },
  )

  const frame = options.frame
  const warped = new Map<string, PlanPoint>()
  for (const node of stations) warped.set(node.id, projection.warp(projection.toKm(node.longitude, node.latitude)))
  // Marge intérieure : les grappes proches du bord doivent pouvoir s'écarter.
  const inset = Math.min(frame.right - frame.left, frame.bottom - frame.top) * 0.035
  const fitted = fitToFrame(warped, { left: frame.left + inset, top: frame.top + inset, right: frame.right - inset, bottom: frame.bottom - inset })
  const mapGeographic = (longitude: number, latitude: number) => fitted.map(projection.warp(projection.toKm(longitude, latitude)))

  // Pas de grille : environ la distance médiane entre gares voisines, borné.
  const nearest: number[] = []
  const ids = [...fitted.points.keys()]
  for (const id of ids) {
    const point = fitted.points.get(id)!
    let best = Infinity
    for (const other of baseGraph.adjacency.get(id) ?? []) {
      const q = fitted.points.get(other)
      if (!q) continue
      best = Math.min(best, Math.hypot(point.x - q.x, point.y - q.y))
    }
    if (Number.isFinite(best)) nearest.push(best)
  }
  nearest.sort((a, b) => a - b)
  const median = nearest[Math.floor(nearest.length / 2)] ?? 40
  const minCell = options.minCell ?? 27
  const maxCell = options.maxCell ?? 48
  const cell = options.cell ?? Math.min(maxCell, Math.max(minCell, median * 0.5))

  const method = options.method ?? 'direct'
  const spacing = options.spacing ?? cell * 1.15
  const estimate = options.labelWidth ?? ((name: string) => defaultLabelWidth(name, spacing))
  let relaxed: Map<string, PlanPoint> | null = null
  let spread: Map<string, PlanPoint>
  if (options.relax === true) {
    const names = new Map([...baseGraph.nodes].map(([id, node]) => [id, estimate(node.name)]))
    const result = relaxSchematic(baseGraph, fitted.points, { spacing, labelWidth: id => names.get(id) ?? spacing * 2, nodeFactor: id => options.nodeSpacing?.get(id) ?? 1, reversal: options.reversal })
    relaxed = fitToFrame(result, { left: frame.left + inset, top: frame.top + inset, right: frame.right - inset, bottom: frame.bottom - inset }).points
    spread = relaxed
  }
  else {
    // Les grappes de gares (centre-ville secondaire, bord de mer) s'écartent
    // localement : chaque gare a besoin d'environ deux cases pour respirer.
    spread = spreadPoints(new Map(fitted.points), method === 'direct' ? spacing * 1.1 : cell * 1.5, frame, 300)
  }

  // Faisceaux au départ des gares très chargées.
  const { graph, virtualNodes } = bundleHubDepartures(
    baseGraph,
    id => spread.get(id) ?? fitted.points.get(id)!,
    method === 'direct'
      ? { offset: spacing * 0.95, reach: spacing * 1.8, minChains: 9, maxPorts: 7, mergeAngle: 6 * Math.PI / 180 }
      : { offset: cell * 1.1, reach: cell * 2.2 },
  )
  const targets = new Map<string, PlanPoint>()
  for (const [id, node] of graph.nodes) {
    if (isVirtualNode(node)) targets.set(id, { x: node.planX, y: node.planY })
    else targets.set(id, spread.get(id) ?? mapGeographic(node.longitude, node.latitude))
  }

  const weight = options.lineWeight ?? ((kind: string) => KIND_WEIGHT[kind] ?? 1)
  const positions = new Map<string, PlanPoint>()
  const chainPaths = new Map<string, PlanPoint[]>()
  let grid: OctiGrid
  let octi: OctiResult
  // Le solveur direct est dense : au-delà d'environ 1 600 inconnues (très grands
  // réseaux), la recherche sur grille prend le relais.
  const directUnknowns = [...new Set(graph.chains.flatMap(chain => [chain.a, chain.b]))].length * 2 + graph.chains.length * 3
  if (method === 'direct' && directUnknowns <= 1600) {
    const labelWidths = new Map([...graph.nodes].map(([id, node]) => [id, isVirtualNode(node) ? 0 : estimate(node.name)]))
    // Une boucle ou un demi-tour serré sur une ligne : les tronçons en cause
    // sont redessinés droits et le plan recalculé (deux réparations au plus).
    const straighten = new Set<string>()
    let direct = schematizeDirect(graph, targets, {
      spacing,
      horizontalSpacing: (a, b) => Math.max(spacing * 1.45, ((labelWidths.get(a) ?? 0) + (labelWidths.get(b) ?? 0)) / 2 * 0.62 + spacing * 0.25),
      frame,
      lineWeight: lineId => weight(graph.lines.get(lineId)?.kind ?? 'OTHER'),
      nodeFactor: id => options.nodeSpacing?.get(id) ?? 1,
      straighten,
    })
    for (let repair = 0; repair < (options.loopRepairs ?? 0); repair += 1) {
      const looping = findLoopingChains(graph, direct.chainPaths, spacing)
      const fresh = [...looping].filter(id => !straighten.has(id))
      if (!fresh.length) break
      for (const id of fresh) straighten.add(id)
      direct = schematizeDirect(graph, targets, {
        spacing,
        horizontalSpacing: (a, b) => Math.max(spacing * 1.45, ((labelWidths.get(a) ?? 0) + (labelWidths.get(b) ?? 0)) / 2 * 0.62 + spacing * 0.25),
        frame,
        lineWeight: lineId => weight(graph.lines.get(lineId)?.kind ?? 'OTHER'),
        nodeFactor: id => options.nodeSpacing?.get(id) ?? 1,
        straighten,
      })
    }
    // Recadrage : même transformation pour les jonctions et les tracés.
    const all = new Map<string, PlanPoint>(direct.positions)
    let counter = 0
    for (const path of direct.chainPaths.values()) for (const point of path) all.set(`__${counter++}`, point)
    const fit = fitToFrame(all, frame)
    for (const [id, point] of direct.positions) positions.set(id, fit.map(point))
    for (const [id, path] of direct.chainPaths) chainPaths.set(id, path.map(fit.map))
    grid = { cols: 1, rows: 1, cell: spacing * fit.scale, originX: frame.left, originY: frame.top }
    octi = { nodeCell: new Map(), chainCells: new Map(), ports: direct.ports, fallbacks: [], failureReasons: new Map() }
    for (const [id, value] of direct.residual) if (value > 2) { octi.fallbacks.push(id); octi.failureReasons.set(id, `residual ${value.toFixed(1)}`) }
    for (const [id, values] of direct.lengths) {
      const runs = direct.runs.get(id)!
      values.forEach((value, index) => {
        if (value < runs[index]!.min * 0.5) octi.failureReasons.set(`${id}#${index}`, `short ${value.toFixed(1)} < ${runs[index]!.min.toFixed(1)} dir ${runs[index]!.dir} count ${runs[index]!.count}`)
      })
    }
    for (const chain of graph.chains) {
      const path = simplifyCollinear(chainPaths.get(chain.id)!)
      chainPaths.set(chain.id, path)
      placeChainStations(chain, path, positions, grid.cell)
    }
  }
  else {
    const cols = Math.max(4, Math.floor((frame.right - frame.left) / cell) + 1)
    const rows = Math.max(4, Math.floor((frame.bottom - frame.top) / cell) + 1)
    grid = {
      cols,
      rows,
      cell,
      originX: frame.left + ((frame.right - frame.left) - (cols - 1) * cell) / 2,
      originY: frame.top + ((frame.bottom - frame.top) - (rows - 1) * cell) / 2,
    }
    octi = routeOctilinear(graph, targets, {
      grid,
      lineWeight: lineId => weight(graph.lines.get(lineId)?.kind ?? 'OTHER'),
      ...(options.routerSteps !== undefined ? { stepsPerStation: options.routerSteps } : options.relax === true ? { stepsPerStation: 0.34 } : {}),
    })
    const cellPoint = (index: number): PlanPoint => ({ x: grid.originX + (index % cols) * cell, y: grid.originY + Math.floor(index / cols) * cell })
    for (const [id, index] of octi.nodeCell) positions.set(id, cellPoint(index))
    for (const chain of graph.chains) {
      const cells = octi.chainCells.get(chain.id)
      const raw = cells ? cells.map(cellPoint) : [positions.get(chain.a) ?? targets.get(chain.a)!, positions.get(chain.b) ?? targets.get(chain.b)!]
      const path = simplifyCollinear(raw)
      chainPaths.set(chain.id, path)
      placeChainStations(chain, path, positions, cell)
    }
  }
  return { graph, virtualNodes, projection, grid, octi, positions, chainPaths, targets, mapGeographic, relaxed }
}

/**
 * Tronçons impliqués dans une boucle : le long d'une ligne, la rotation
 * cumulée dépasse ~190° sur une courte distance (nœud, demi-tour en épingle).
 */
export function findLoopingChains(graph: PlanGraph, chainPaths: Map<string, PlanPoint[]>, spacing: number) {
  const result = new Set<string>()
  for (const sequences of lineTraversals(graph).values()) {
    for (const sequence of sequences) {
      const points: PlanPoint[] = []
      const owners: string[] = []
      for (const traversal of sequence) {
        const base = chainPaths.get(traversal.chain.id) ?? []
        const oriented = traversal.forward ? base : [...base].reverse()
        for (const point of oriented) {
          const last = points[points.length - 1]
          if (last && Math.hypot(last.x - point.x, last.y - point.y) < 0.5) continue
          points.push(point)
          owners.push(traversal.chain.id)
        }
      }
      if (points.length < 4) continue
      const turns: number[] = [0]
      const cumulative: number[] = [0]
      for (let index = 1; index < points.length; index += 1) {
        cumulative.push(cumulative[index - 1]! + Math.hypot(points[index]!.x - points[index - 1]!.x, points[index]!.y - points[index - 1]!.y))
        if (index < points.length - 1) {
          const a = Math.atan2(points[index]!.y - points[index - 1]!.y, points[index]!.x - points[index - 1]!.x)
          const b = Math.atan2(points[index + 1]!.y - points[index]!.y, points[index + 1]!.x - points[index]!.x)
          let d = b - a
          while (d > Math.PI) d -= Math.PI * 2
          while (d < -Math.PI) d += Math.PI * 2
          turns.push(d)
        }
        else turns.push(0)
      }
      for (let start = 0; start < points.length; start += 1) {
        let sum = 0
        for (let end = start; end < points.length && cumulative[end]! - cumulative[start]! <= spacing * 4; end += 1) {
          sum += turns[end]!
          if (Math.abs(sum) > 3.3) {
            for (let k = start; k <= Math.min(points.length - 1, end + 1); k += 1) result.add(owners[k]!)
            break
          }
        }
      }
    }
  }
  return result
}

/** Largeur approchée d'un nom coupé en deux lignes au besoin (police ~13 px). */
export function defaultLabelWidth(name: string, spacing: number) {
  const parts = name.split(/(?<=[-\s])/)
  if (name.length <= 12 || parts.length < 2) return Math.max(spacing, name.length * 6.6)
  let best = name.length
  let left = ''
  for (let index = 0; index < parts.length - 1; index += 1) {
    left += parts[index]
    best = Math.min(best, Math.max(left.length, name.length - left.length))
  }
  return Math.max(spacing, best * 6.6)
}

/** Retire les sommets alignés : il ne reste que les coudes. */
export function simplifyCollinear(points: PlanPoint[]) {
  const result: PlanPoint[] = []
  for (const point of points) {
    const last = result[result.length - 1]
    if (last && Math.hypot(last.x - point.x, last.y - point.y) < 1e-6) continue
    if (result.length >= 2) {
      const a = result[result.length - 2]!
      const b = result[result.length - 1]!
      const cross = (b.x - a.x) * (point.y - b.y) - (b.y - a.y) * (point.x - b.x)
      const dot = (b.x - a.x) * (point.x - b.x) + (b.y - a.y) * (point.y - b.y)
      if (Math.abs(cross) < 1e-6 && dot > 0) { result[result.length - 1] = point; continue }
    }
    result.push(point)
  }
  return result
}

export function polylineLength(points: readonly PlanPoint[]) {
  let total = 0
  for (let index = 1; index < points.length; index += 1) total += Math.hypot(points[index]!.x - points[index - 1]!.x, points[index]!.y - points[index - 1]!.y)
  return total
}

export function pointAlong(points: readonly PlanPoint[], distance: number): { point: PlanPoint; segment: number; dx: number; dy: number } {
  let remaining = Math.max(0, distance)
  for (let index = 1; index < points.length; index += 1) {
    const a = points[index - 1]!
    const b = points[index]!
    const length = Math.hypot(b.x - a.x, b.y - a.y)
    if (remaining <= length || index === points.length - 1) {
      const t = length > 0 ? Math.min(1, remaining / length) : 0
      return { point: { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }, segment: index - 1, dx: length > 0 ? (b.x - a.x) / length : 1, dy: length > 0 ? (b.y - a.y) / length : 0 }
    }
    remaining -= length
  }
  const only = points[0] ?? { x: 0, y: 0 }
  return { point: only, segment: 0, dx: 1, dy: 0 }
}

/**
 * Gares intermédiaires : espacement régulier le long du tracé (comme sur un
 * plan imprimé), en évitant les coudes où la ligne s'arrondit.
 */
function placeChainStations(chain: PlanChain, path: PlanPoint[], positions: Map<string, PlanPoint>, cell: number) {
  const interior = chain.nodes.slice(1, -1)
  if (!interior.length) return
  const length = polylineLength(path)
  // Distances cumulées des sommets (coudes).
  const corners: number[] = []
  let cumulative = 0
  for (let index = 1; index < path.length - 1; index += 1) {
    cumulative += Math.hypot(path[index]!.x - path[index - 1]!.x, path[index]!.y - path[index - 1]!.y)
    corners.push(cumulative)
  }
  const spacing = length / (interior.length + 1)
  const avoid = Math.min(cell * 0.45, spacing * 0.35)
  let previous = 0
  interior.forEach((id, index) => {
    let at = spacing * (index + 1)
    // Écarte la gare d'un coude proche, sans dépasser ses voisines.
    for (const corner of corners) {
      if (Math.abs(at - corner) < avoid) {
        const forward = corner + avoid
        const backward = corner - avoid
        const limitHigh = spacing * (index + 2) - spacing * 0.4
        const limitLow = previous + spacing * 0.4
        at = forward <= limitHigh && (at >= corner || backward < limitLow) ? forward : backward >= limitLow ? backward : at
      }
    }
    previous = at
    positions.set(id, pointAlong(path, at).point)
  })
}

export function chainNodeDirections(chain: PlanChain, path: PlanPoint[]) {
  void chain
  return path
}
