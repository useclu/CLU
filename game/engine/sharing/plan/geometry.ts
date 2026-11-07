/**
 * Plan de réseau — géométrie de dessin.
 *
 * À partir des tracés de grille :
 * - chaque tronçon reçoit des virages arrondis ; les lignes d'un faisceau sont
 *   obtenues en décalant ce tracé arrondi, donc leurs courbes sont concentriques ;
 * - aux noeuds, les tracés s'arrêtent sur un « front » et chaque ligne rejoint
 *   le tronçon suivant par une courbe de Bézier douce (aucun cran, aucun nœud) ;
 * - chaque gare connaît la position exacte de chacune de ses lignes, pour
 *   dessiner les pastilles de correspondance.
 */
import { isVirtualNode } from './hubs'
import type { PlanLayout } from './layout'
import { polylineLength } from './layout'
import type { LineTraversal, PlanOrdering } from './order'
import type { PlanPoint } from './warp'

export interface PlanLinePath {
  lineId: string
  color: string
  width: number
  dashed: boolean
  points: PlanPoint[]
  /** Ordre de dessin (les lignes fines au-dessus). */
  layer: number
}

export type PlanMarkKind = 'stop' | 'interchange' | 'terminus'

export interface PlanStationMark {
  nodeId: string
  name: string
  kind: PlanMarkKind
  center: PlanPoint
  /** Position de chaque ligne à la gare. */
  positions: Array<{ lineId: string; point: PlanPoint; width: number; color: string }>
  /** Direction locale des voies (vecteur unitaire). */
  direction: PlanPoint
  lineIds: string[]
  importance: number
  terminusOf: string[]
}

export interface PlanTransferLink {
  a: string
  b: string
}

export interface PlanGeometry {
  paths: PlanLinePath[]
  marks: PlanStationMark[]
  transfers: PlanTransferLink[]
  lineWidth: Map<string, number>
  /** Segments de toutes les lignes (pour l'anticollision des noms). */
  segments: Array<{ a: PlanPoint; b: PlanPoint; lineId: string; half: number }>
  scale: number
}

const BASE_WIDTH: Record<string, number> = { RER: 9.6, TRAIN: 7.8, METRO: 7, TRAM: 5.2, CABLE: 4.4, BUS: 3.6, OTHER: 5 }
const LAYER: Record<string, number> = { TRAIN: 0, RER: 1, METRO: 2, TRAM: 3, CABLE: 4, BUS: 5, OTHER: 3 }

function unit(x: number, y: number) {
  const length = Math.hypot(x, y)
  return length > 1e-9 ? { x: x / length, y: y / length } : { x: 1, y: 0 }
}

const distance = (a: PlanPoint, b: PlanPoint) => Math.hypot(a.x - b.x, a.y - b.y)

/** Polyligne décalée (normale gauche en coordonnées écran : (dy, -dx)). */
export function offsetPolyline(points: readonly PlanPoint[], offset: number): PlanPoint[] {
  if (points.length < 2 || Math.abs(offset) < 1e-9) return points.map(point => ({ ...point }))
  const normals: PlanPoint[] = []
  for (let index = 1; index < points.length; index += 1) {
    const d = unit(points[index]!.x - points[index - 1]!.x, points[index]!.y - points[index - 1]!.y)
    normals.push({ x: d.y, y: -d.x })
  }
  const result: PlanPoint[] = [{ x: points[0]!.x + normals[0]!.x * offset, y: points[0]!.y + normals[0]!.y * offset }]
  for (let index = 1; index < points.length - 1; index += 1) {
    const n1 = normals[index - 1]!
    const n2 = normals[index]!
    const dot = n1.x * n2.x + n1.y * n2.y
    const scale = offset / Math.max(0.3, 1 + dot)
    result.push({ x: points[index]!.x + (n1.x + n2.x) * scale, y: points[index]!.y + (n1.y + n2.y) * scale })
  }
  const last = normals[normals.length - 1]!
  result.push({ x: points[points.length - 1]!.x + last.x * offset, y: points[points.length - 1]!.y + last.y * offset })
  return removeLoops(result)
}

function segmentIntersection(a: PlanPoint, b: PlanPoint, c: PlanPoint, d: PlanPoint) {
  const rx = b.x - a.x; const ry = b.y - a.y
  const sx = d.x - c.x; const sy = d.y - c.y
  const denominator = rx * sy - ry * sx
  if (Math.abs(denominator) < 1e-12) return null
  const t = ((c.x - a.x) * sy - (c.y - a.y) * sx) / denominator
  const u = ((c.x - a.x) * ry - (c.y - a.y) * rx) / denominator
  if (t <= 1e-6 || t >= 1 - 1e-6 || u <= 1e-6 || u >= 1 - 1e-6) return null
  return { x: a.x + rx * t, y: a.y + ry * t }
}

/** Supprime les petites boucles créées par le décalage intérieur d'un virage serré. */
function removeLoops(points: PlanPoint[]) {
  const result = points.slice()
  const window = 60
  for (let i = 0; i < result.length - 3; i += 1) {
    const limit = Math.min(result.length - 1, i + window)
    for (let j = limit - 1; j >= i + 2; j -= 1) {
      const hit = segmentIntersection(result[i]!, result[i + 1]!, result[j]!, result[j + 1]!)
      if (hit) {
        result.splice(i + 1, j - i, hit)
        break
      }
    }
  }
  return result
}

/**
 * Arrondit les angles d'une polyligne (arcs échantillonnés). Le rayon de chaque
 * sommet est borné par la moitié des segments voisins.
 */
export function roundPolyline(points: readonly PlanPoint[], radius: number, minRadius = 0): PlanPoint[] {
  if (points.length < 3) return points.map(point => ({ ...point }))
  const result: PlanPoint[] = [{ ...points[0]! }]
  for (let index = 1; index < points.length - 1; index += 1) {
    const a = points[index - 1]!
    const b = points[index]!
    const c = points[index + 1]!
    const lengthAB = distance(a, b)
    const lengthBC = distance(b, c)
    if (lengthAB < 1e-6 || lengthBC < 1e-6) continue
    const u = { x: (b.x - a.x) / lengthAB, y: (b.y - a.y) / lengthAB }
    const w = { x: (c.x - b.x) / lengthBC, y: (c.y - b.y) / lengthBC }
    const cross = u.x * w.y - u.y * w.x
    const dot = Math.max(-1, Math.min(1, u.x * w.x + u.y * w.y))
    const theta = Math.acos(dot)
    if (theta < 1e-3) { result.push({ ...b }); continue }
    const half = Math.tan(theta / 2)
    // Les segments intérieurs sont partagés par deux virages, les extrêmes non.
    const availableAB = index === 1 ? lengthAB * 0.92 : lengthAB * 0.5
    const availableBC = index === points.length - 2 ? lengthBC * 0.92 : lengthBC * 0.5
    let r = Math.max(radius, minRadius)
    let tangent = r * half
    const maxTangent = Math.min(availableAB, availableBC)
    if (tangent > maxTangent) { tangent = maxTangent; r = tangent / half }
    if (r < 0.6) { result.push({ ...b }); continue }
    const t1 = { x: b.x - u.x * tangent, y: b.y - u.y * tangent }
    const t2 = { x: b.x + w.x * tangent, y: b.y + w.y * tangent }
    // Centre de l'arc du côté intérieur du virage (écran : y vers le bas).
    const normal = cross < 0 ? { x: u.y, y: -u.x } : { x: -u.y, y: u.x }
    const center = { x: t1.x + normal.x * r, y: t1.y + normal.y * r }
    const start = Math.atan2(t1.y - center.y, t1.x - center.x)
    let delta = Math.atan2(t2.y - center.y, t2.x - center.x) - start
    while (delta > Math.PI) delta -= Math.PI * 2
    while (delta < -Math.PI) delta += Math.PI * 2
    const steps = Math.max(3, Math.ceil(Math.abs(delta) * r / 1.6))
    result.push(t1)
    for (let step = 1; step < steps; step += 1) {
      const angle = start + delta * step / steps
      result.push({ x: center.x + Math.cos(angle) * r, y: center.y + Math.sin(angle) * r })
    }
    result.push(t2)
  }
  result.push({ ...points[points.length - 1]! })
  return result
}

/** Sous-polyligne entre deux abscisses curvilignes. */
export function slicePolyline(points: readonly PlanPoint[], from: number, to: number): PlanPoint[] {
  const result: PlanPoint[] = []
  if (points.length < 2) return points.map(point => ({ ...point }))
  let cumulative = 0
  for (let index = 1; index < points.length; index += 1) {
    const a = points[index - 1]!
    const b = points[index]!
    const length = distance(a, b)
    const start = cumulative
    const end = cumulative + length
    if (end >= from && start <= to && length > 0) {
      const t0 = Math.max(0, (from - start) / length)
      const t1 = Math.min(1, (to - start) / length)
      const p0 = { x: a.x + (b.x - a.x) * t0, y: a.y + (b.y - a.y) * t0 }
      const p1 = { x: a.x + (b.x - a.x) * t1, y: a.y + (b.y - a.y) * t1 }
      if (!result.length || distance(result[result.length - 1]!, p0) > 1e-6) result.push(p0)
      result.push(p1)
    }
    cumulative = end
  }
  if (result.length < 2) {
    const last = points[points.length - 1]!
    return [{ ...last }, { ...last }]
  }
  return result
}

/** Point le plus proche sur la polyligne et direction locale. */
export function nearestOnPolyline(points: readonly PlanPoint[], target: PlanPoint) {
  let best = Infinity
  let point = points[0] ?? target
  let direction = { x: 1, y: 0 }
  let along = 0
  let cumulative = 0
  for (let index = 1; index < points.length; index += 1) {
    const a = points[index - 1]!
    const b = points[index]!
    const vx = b.x - a.x
    const vy = b.y - a.y
    const lengthSq = vx * vx + vy * vy
    const length = Math.sqrt(lengthSq)
    if (lengthSq < 1e-12) continue
    const t = Math.max(0, Math.min(1, ((target.x - a.x) * vx + (target.y - a.y) * vy) / lengthSq))
    const candidate = { x: a.x + vx * t, y: a.y + vy * t }
    const d = distance(candidate, target)
    if (d < best) { best = d; point = candidate; direction = { x: vx / length, y: vy / length }; along = cumulative + length * t }
    cumulative += length
  }
  return { point, direction, along, distance: best }
}

function cubic(p0: PlanPoint, p1: PlanPoint, p2: PlanPoint, p3: PlanPoint, steps: number) {
  const result: PlanPoint[] = []
  for (let step = 1; step < steps; step += 1) {
    const t = step / steps
    const mt = 1 - t
    result.push({
      x: mt * mt * mt * p0.x + 3 * mt * mt * t * p1.x + 3 * mt * t * t * p2.x + t * t * t * p3.x,
      y: mt * mt * mt * p0.y + 3 * mt * mt * t * p1.y + 3 * mt * t * t * p2.y + t * t * t * p3.y,
    })
  }
  return result
}

function startDirection(points: readonly PlanPoint[]) {
  for (let index = 1; index < points.length; index += 1) {
    if (distance(points[index]!, points[0]!) > 0.5) return unit(points[index]!.x - points[0]!.x, points[index]!.y - points[0]!.y)
  }
  return { x: 1, y: 0 }
}
function endDirection(points: readonly PlanPoint[]) {
  const last = points[points.length - 1]!
  for (let index = points.length - 2; index >= 0; index -= 1) {
    if (distance(points[index]!, last) > 0.5) return unit(last.x - points[index]!.x, last.y - points[index]!.y)
  }
  return { x: 1, y: 0 }
}

export function buildPlanGeometry(
  layout: PlanLayout,
  ordering: PlanOrdering,
  options: { scale?: number; gap?: number; widthFor?: (kind: string) => number } = {},
): PlanGeometry {
  const { graph } = layout
  const scale = options.scale ?? 1
  const gap = (options.gap ?? 1.9) * scale
  const cell = layout.grid.cell

  // Largeur des lignes : réduite si le faisceau le plus large ne tient plus
  // dans une case de la grille.
  const rawWidth = new Map<string, number>()
  for (const line of graph.lines.values()) rawWidth.set(line.id, (options.widthFor?.(line.kind) ?? BASE_WIDTH[line.kind] ?? 5) * scale)
  let widest = 0
  for (const chain of graph.chains) {
    let width = 0
    for (const lineId of chain.lines) width += rawWidth.get(lineId)!
    width += gap * Math.max(0, chain.lines.size - 1)
    widest = Math.max(widest, width)
  }
  const shrink = Math.min(1, (cell * 0.8) / Math.max(1, widest))
  const lineWidth = new Map<string, number>()
  for (const [id, width] of rawWidth) lineWidth.set(id, Math.max(2.6 * scale, width * shrink))

  // Décalage de chaque ligne dans son faisceau (gauche positif, sens a → b).
  const offsets = new Map<string, Map<string, number>>()
  const halfWidth = new Map<string, number>()
  for (const chain of graph.chains) {
    const lines = ordering.order.get(chain.id) ?? [...chain.lines]
    const total = lines.reduce((sum, id) => sum + lineWidth.get(id)!, 0) + gap * Math.max(0, lines.length - 1)
    let cursor = total / 2
    const map = new Map<string, number>()
    for (const id of lines) {
      const width = lineWidth.get(id)!
      map.set(id, cursor - width / 2)
      cursor -= width + gap
    }
    offsets.set(chain.id, map)
    halfWidth.set(chain.id, total / 2)
  }

  // Tracé arrondi de chaque tronçon (sens a → b).
  const cornerRadius = cell * 1.15
  const rounded = new Map<string, PlanPoint[]>()
  for (const chain of graph.chains) {
    const base = layout.chainPaths.get(chain.id) ?? []
    rounded.set(chain.id, roundPolyline(base, cornerRadius, (halfWidth.get(chain.id) ?? 0) + 2 * scale))
  }

  // Recul des tracés aux noeuds (les « fronts ») : place pour les raccords.
  const degree = (nodeId: string) => (graph.chainsAt.get(nodeId) ?? []).length
  const nodeHalf = new Map<string, number>()
  for (const chain of graph.chains) {
    for (const nodeId of [chain.a, chain.b]) nodeHalf.set(nodeId, Math.max(nodeHalf.get(nodeId) ?? 0, halfWidth.get(chain.id) ?? 0))
  }
  const trimFor = (chainId: string, nodeId: string) => {
    if (degree(nodeId) <= 1) return 0
    const length = polylineLength(rounded.get(chainId) ?? [])
    const wanted = Math.max(5 * scale, Math.min(cell * 0.62, (nodeHalf.get(nodeId) ?? 0) * 1.4 + 6 * scale))
    return Math.min(wanted, length * 0.34)
  }
  const trimmed = new Map<string, PlanPoint[]>()
  for (const chain of graph.chains) {
    const path = rounded.get(chain.id)!
    const length = polylineLength(path)
    const from = trimFor(chain.id, chain.a)
    const to = length - (chain.a === chain.b ? from : trimFor(chain.id, chain.b))
    trimmed.set(chain.id, slicePolyline(path, from, Math.max(from + 0.01, to)))
  }

  const lineOnChain = new Map<string, PlanPoint[]>()
  const lineChainPoints = (lineId: string, chainId: string) => {
    const key = `${lineId}@${chainId}`
    let points = lineOnChain.get(key)
    if (!points) {
      points = offsetPolyline(trimmed.get(chainId)!, offsets.get(chainId)?.get(lineId) ?? 0)
      lineOnChain.set(key, points)
    }
    return points
  }
  const oriented = (lineId: string, traversal: LineTraversal) => {
    const points = lineChainPoints(lineId, traversal.chain.id)
    return traversal.forward ? points : [...points].reverse()
  }

  // Position de chaque ligne à chaque noeud.
  const nodeLinePoints = new Map<string, Map<string, PlanPoint[]>>()
  const addNodePoint = (nodeId: string, lineId: string, point: PlanPoint) => {
    const byLine = nodeLinePoints.get(nodeId) ?? new Map<string, PlanPoint[]>()
    const list = byLine.get(lineId) ?? []
    if (!list.some(other => distance(other, point) < 0.8)) list.push(point)
    byLine.set(lineId, list)
    nodeLinePoints.set(nodeId, byLine)
  }
  const center = (nodeId: string) => layout.positions.get(nodeId) ?? layout.targets.get(nodeId)!

  const paths: PlanLinePath[] = []
  for (const [lineId, sequences] of ordering.traversals) {
    const line = graph.lines.get(lineId)!
    const width = lineWidth.get(lineId)!
    for (const sequence of sequences) {
      if (!sequence.length) continue
      const combined: PlanPoint[] = []
      const push = (point: PlanPoint) => {
        const last = combined[combined.length - 1]
        if (!last || distance(last, point) > 0.05) combined.push(point)
      }
      // Départ : la ligne commence au centre de la gare, dans sa voie.
      const first = oriented(lineId, sequence[0]!)
      const startNode = sequence[0]!.forward ? sequence[0]!.chain.a : sequence[0]!.chain.b
      if (trimFor(sequence[0]!.chain.id, startNode) > 0) {
        const direction = startDirection(first)
        const offset = signedOffset(sequence[0]!, lineId, offsets)
        const origin = center(startNode)
        const anchor = { x: origin.x + direction.y * offset, y: origin.y - direction.x * offset }
        push(anchor)
        addNodePoint(startNode, lineId, anchor)
      }
      else addNodePoint(startNode, lineId, first[0]!)
      for (let index = 0; index < sequence.length; index += 1) {
        const traversal = sequence[index]!
        const points = oriented(lineId, traversal)
        for (const point of points) push(point)
        const next = sequence[index + 1]
        const node = traversal.forward ? traversal.chain.b : traversal.chain.a
        if (next) {
          const nextPoints = oriented(lineId, next)
          const p0 = points[points.length - 1]!
          const p3 = nextPoints[0]!
          const d0 = endDirection(points)
          const d3 = startDirection(nextPoints)
          const span = distance(p0, p3)
          // Virage serré : poignées courtes, sinon la courbe ferait une boucle.
          const turnDot = d0.x * d3.x + d0.y * d3.y
          const k = span * (turnDot < -0.2 ? 0.22 : turnDot < 0.3 ? 0.32 : 0.42)
          const p1 = { x: p0.x + d0.x * k, y: p0.y + d0.y * k }
          const p2 = { x: p3.x - d3.x * k, y: p3.y - d3.y * k }
          const steps = Math.max(4, Math.ceil(span / 1.5))
          const curve = cubic(p0, p1, p2, p3, steps)
          for (const point of curve) push(point)
          const middle = curve[Math.floor(curve.length / 2)] ?? { x: (p0.x + p3.x) / 2, y: (p0.y + p3.y) / 2 }
          addNodePoint(node, lineId, middle)
        }
        else if (trimFor(traversal.chain.id, node) > 0) {
          const direction = endDirection(points)
          const offset = signedOffset(traversal, lineId, offsets)
          const origin = center(node)
          const anchor = { x: origin.x + direction.y * offset, y: origin.y - direction.x * offset }
          push(anchor)
          addNodePoint(node, lineId, anchor)
        }
        else addNodePoint(node, lineId, points[points.length - 1]!)
      }
      if (combined.length < 2) continue
      paths.push({ lineId, color: line.color, width, dashed: line.planned, points: combined, layer: LAYER[line.kind] ?? 3 })
    }
  }
  paths.sort((a, b) => a.layer - b.layer)

  const segments: PlanGeometry['segments'] = []
  for (const path of paths) {
    let anchor = path.points[0]!
    for (let index = 1; index < path.points.length; index += 1) {
      const point = path.points[index]!
      // Les arcs sont très découpés : on regroupe pour limiter le nombre de segments.
      if (index < path.points.length - 1 && distance(anchor, point) < 6) continue
      segments.push({ a: anchor, b: point, lineId: path.lineId, half: path.width / 2 })
      anchor = point
    }
  }

  // Pastilles des gares.
  const marks: PlanStationMark[] = []
  const transferNodes = new Set<string>()
  for (const transfer of graph.transfers) { transferNodes.add(transfer.a); transferNodes.add(transfer.b) }
  const importanceOf = (nodeId: string) => {
    const node = graph.nodes.get(nodeId)!
    return node.lines.size * 2 + (node.termini.size ? 3 : 0) + (transferNodes.has(nodeId) ? 1 : 0)
  }
  const markKind = (nodeId: string, lineIds: string[]): PlanMarkKind => {
    const node = graph.nodes.get(nodeId)!
    if (lineIds.length >= 2 || transferNodes.has(nodeId)) return 'interchange'
    if (node.termini.size) return 'terminus'
    return 'stop'
  }
  const nodeDirection = (nodeId: string) => {
    let sx = 0; let sy = 0
    for (const chain of graph.chainsAt.get(nodeId) ?? []) {
      const path = rounded.get(chain.id)
      if (!path || path.length < 2) continue
      const d = chain.a === nodeId ? startDirection(path) : endDirection(path)
      const angle = Math.atan2(d.y, d.x) * 2
      sx += Math.cos(angle); sy += Math.sin(angle)
    }
    if (Math.hypot(sx, sy) < 1e-6) return { x: 1, y: 0 }
    const angle = Math.atan2(sy, sx) / 2
    return { x: Math.cos(angle), y: Math.sin(angle) }
  }

  for (const nodeId of graph.kept) {
    const node = graph.nodes.get(nodeId)!
    if (isVirtualNode(node)) continue
    const origin = layout.positions.get(nodeId)
    if (!origin) continue
    const byLine = nodeLinePoints.get(nodeId) ?? new Map<string, PlanPoint[]>()
    const positions: PlanStationMark['positions'] = []
    for (const [lineId, points] of byLine) {
      const line = graph.lines.get(lineId)!
      for (const point of points) positions.push({ lineId, point, width: lineWidth.get(lineId)!, color: line.color })
    }
    if (!positions.length) {
      const lineId = [...node.lines][0] ?? ''
      positions.push({ lineId, point: origin, width: lineWidth.get(lineId) ?? 6 * scale, color: graph.lines.get(lineId)?.color ?? '#333' })
    }
    const lineIds = [...new Set(positions.map(item => item.lineId))]
    const centerPoint = averagePoint(positions.map(item => item.point))
    marks.push({ nodeId, name: node.name, kind: markKind(nodeId, lineIds), center: centerPoint, positions, direction: nodeDirection(nodeId), lineIds, importance: importanceOf(nodeId), terminusOf: [...node.termini] })
  }
  for (const chain of graph.chains) {
    const interior = chain.nodes.slice(1, -1)
    if (!interior.length) continue
    const path = rounded.get(chain.id)!
    const order = ordering.order.get(chain.id) ?? [...chain.lines]
    const offsetMap = offsets.get(chain.id)!
    for (const nodeId of interior) {
      const node = graph.nodes.get(nodeId)!
      const origin = layout.positions.get(nodeId)
      if (!origin) continue
      const nearest = nearestOnPolyline(path, origin)
      const normal = { x: nearest.direction.y, y: -nearest.direction.x }
      const positions = order.map(lineId => {
        const offset = offsetMap.get(lineId) ?? 0
        return { lineId, point: { x: nearest.point.x + normal.x * offset, y: nearest.point.y + normal.y * offset }, width: lineWidth.get(lineId)!, color: graph.lines.get(lineId)!.color }
      })
      marks.push({ nodeId, name: node.name, kind: markKind(nodeId, order), center: nearest.point, positions, direction: nearest.direction, lineIds: order, importance: importanceOf(nodeId), terminusOf: [...node.termini] })
    }
  }
  return { paths, marks, transfers: graph.transfers.map(item => ({ a: item.a, b: item.b })), lineWidth, segments, scale }
}

function signedOffset(traversal: LineTraversal, lineId: string, offsets: Map<string, Map<string, number>>) {
  return (offsets.get(traversal.chain.id)?.get(lineId) ?? 0) * (traversal.forward ? 1 : -1)
}

function averagePoint(points: readonly PlanPoint[]) {
  if (!points.length) return { x: 0, y: 0 }
  let x = 0; let y = 0
  for (const point of points) { x += point.x; y += point.y }
  return { x: x / points.length, y: y / points.length }
}
