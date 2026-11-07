/**
 * Plan de réseau — schématisation octilinéaire directe.
 *
 * Plutôt que de chercher chaque tracé dans une grille (où les tronçons gênés
 * font des détours), on décide d'abord la FORME de chaque tronçon puis on
 * calcule les positions qui la rendent exacte :
 *
 * 1. Ports : autour de chaque gare de jonction, chaque tronçon reçoit une des
 *    8 directions (0°, 45°, 90°…), en conservant l'ordre circulaire réel et en
 *    gardant les lignes qui traversent la gare bien droites.
 * 2. Forme : le long d'un tronçon, une programmation dynamique choisit la
 *    direction de chaque inter-gare ; un coude coûte cher, un zigzag n'est donc
 *    jamais rentable. On obtient quelques « segments » octilinéaires.
 * 3. Positions : moindres carrés sur les positions des jonctions et les
 *    longueurs des segments. Les directions sont imposées, les longueurs ont un
 *    minimum (place des gares et de leurs noms), la géographie sert d'ancrage.
 *    Les tronçons qui frôlent une gare ou un coude étranger sont repoussés.
 */
import type { PlanChain, PlanGraph } from './graph'
import { DIR_X, DIR_Y, portKey, turnUnits } from './octi'
import type { PlanPoint } from './warp'

export interface DirectOptions {
  /** Écart minimal entre deux gares sur un segment vertical (px). */
  spacing: number
  /** Écart minimal entre deux gares sur un segment horizontal (px). */
  horizontalSpacing: (a: string, b: string) => number
  /** Facteur d'espacement par gare (> 1 : la gare a besoin de plus de place). */
  nodeFactor?: (nodeId: string) => number
  /** Tronçons à dessiner droits entre leurs extrémités (réparation des boucles). */
  straighten?: ReadonlySet<string>
  frame: { left: number; top: number; right: number; bottom: number }
  lineWeight?: (lineId: string) => number
  bendCost?: number
}

export interface DirectRun {
  dir: number
  /** Nombre d'inter-gares portées par ce segment (0 : amorce de port). */
  count: number
  target: number
  min: number
}

export interface DirectResult {
  positions: Map<string, PlanPoint>
  chainPaths: Map<string, PlanPoint[]>
  ports: Map<string, number>
  runs: Map<string, DirectRun[]>
  residual: Map<string, number>
  scale: number
  /** Longueur obtenue de chaque segment (px). */
  lengths: Map<string, number[]>
}

const UX = DIR_X.map((x, i) => x / Math.hypot(x, DIR_Y[i]!))
const UY = DIR_Y.map((y, i) => y / Math.hypot(DIR_X[i]!, y))
const TURN_COST = [0, 1, 2.5, Infinity, Infinity]

/** Angle « mathématique » (y vers le haut) d'un vecteur écran. */
function screenAngle(x: number, y: number) {
  return Math.atan2(-y, x)
}
function angleDiff(a: number, b: number) {
  let d = a - b
  while (d > Math.PI) d -= Math.PI * 2
  while (d < -Math.PI) d += Math.PI * 2
  return d
}
const dirAngle = (dir: number) => dir * Math.PI / 4

/** Direction géographique de départ d'un tronçon depuis l'une de ses extrémités. */
function departureAngle(points: PlanPoint[], reach: number) {
  const origin = points[0]!
  let travelled = 0
  for (let index = 1; index < points.length; index += 1) {
    const a = points[index - 1]!
    const b = points[index]!
    const length = Math.hypot(b.x - a.x, b.y - a.y)
    if (travelled + length >= reach) {
      const t = (reach - travelled) / Math.max(1e-9, length)
      const p = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }
      return screenAngle(p.x - origin.x, p.y - origin.y)
    }
    travelled += length
  }
  const last = points[points.length - 1]!
  return screenAngle(last.x - origin.x, last.y - origin.y)
}

interface ChainEnd { chain: PlanChain; atA: boolean; angle: number; lines: Set<string> }

/** Ports d'une gare : injection des tronçons dans les 8 directions, ordre circulaire conservé. */
function assignPorts(ends: ChainEnd[], lineWeight: (lineId: string) => number): number[] {
  const k = ends.length
  if (!k) return []
  const nearest = ends.map(end => ((Math.round(end.angle / (Math.PI / 4)) % 8) + 8) % 8)
  if (k === 1) return nearest
  if (k > 8) return nearest
  const order = ends.map((_, index) => index).sort((a, b) => ends[a]!.angle - ends[b]!.angle)
  // Paires de bouts qui portent une même ligne (elle traverse la gare).
  const pairs: Array<{ i: number; j: number; weight: number }> = []
  const byLine = new Map<string, number[]>()
  ends.forEach((end, index) => { for (const line of end.lines) { const list = byLine.get(line) ?? []; list.push(index); byLine.set(line, list) } })
  const pairWeight = new Map<string, number>()
  for (const [line, list] of byLine) {
    if (list.length !== 2) continue
    const key = list[0]! < list[1]! ? `${list[0]}:${list[1]}` : `${list[1]}:${list[0]}`
    pairWeight.set(key, (pairWeight.get(key) ?? 0) + lineWeight(line))
  }
  for (const [key, weight] of pairWeight) {
    const [i, j] = key.split(':').map(Number) as [number, number]
    pairs.push({ i, j, weight })
  }
  const STRAIGHT = [0, 0.45, 1.6, 14, 40]
  let best = Infinity
  let bestPorts = nearest
  const ports = new Array<number>(k)
  // Choix de k directions parmi 8 (ordre croissant), puis rotation de l'attribution.
  const choose = (start: number, depth: number, chosen: number[]) => {
    if (depth === k) {
      for (let rotation = 0; rotation < k; rotation += 1) {
        let cost = 0
        for (let position = 0; position < k; position += 1) {
          const endIndex = order[position]!
          const port = chosen[(position + rotation) % k]!
          ports[endIndex] = port
          const d = angleDiff(ends[endIndex]!.angle, dirAngle(port))
          cost += d * d * 4 * (1 + 0.25 * Math.min(4, ends[endIndex]!.lines.size - 1))
          if (cost >= best) break
        }
        if (cost >= best) continue
        for (const pair of pairs) {
          const travel = (ports[pair.i]! + 4) % 8
          cost += STRAIGHT[turnUnits(travel, ports[pair.j]!)]! * pair.weight
        }
        if (cost < best) { best = cost; bestPorts = ports.slice() }
      }
      return
    }
    for (let port = start; port <= 8 - (k - depth); port += 1) {
      chosen.push(port)
      choose(port + 1, depth + 1, chosen)
      chosen.pop()
    }
  }
  choose(0, 0, [])
  return bestPorts
}

/** Forme d'un tronçon : direction de chaque inter-gare par programmation dynamique. */
function chainShape(
  points: PlanPoint[],
  startDir: number,
  endDir: number,
  spacing: number,
  bendCost: number,
): number[] {
  const n = points.length - 1
  const angles: number[] = []
  const weights: number[] = []
  for (let k = 0; k < n; k += 1) {
    const dx = points[k + 1]!.x - points[k]!.x
    const dy = points[k + 1]!.y - points[k]!.y
    angles.push(screenAngle(dx, dy))
    weights.push(Math.max(0.45, Math.min(4, Math.hypot(dx, dy) / spacing)))
  }
  // État : (direction de l'inter-gare précédent, direction courante). Retenir
  // deux pas permet de punir les zigzags (virage à gauche puis aussitôt à droite).
  const S = 64
  const cost = new Float64Array(n * S).fill(Infinity)
  const from = new Int16Array(n * S).fill(-1)
  const deviation = (k: number, d: number) => {
    const delta = angleDiff(angles[k]!, dirAngle(d))
    return delta * delta * 3.2 * weights[k]!
  }
  const side = (a: number, b: number) => {
    const diff = ((b - a) % 8 + 8) % 8
    return diff === 0 ? 0 : diff < 4 ? 1 : -1
  }
  // Zigzag (gauche puis droite aussitôt) et demi-tour en deux temps (≥ 135° sur
  // deux inter-gares, début de boucle) sont pénalisés.
  const zigzag = (p: number, d: number, e: number) => {
    if (p === d || d === e) return 0
    if (side(p, d) === -side(d, e)) return bendCost * 1.6
    return turnUnits(p, e) >= 3 ? bendCost * 3 : 0
  }
  for (let d = 0; d < 8; d += 1) {
    const turn = TURN_COST[turnUnits(startDir, d)]!
    if (Number.isFinite(turn)) cost[startDir * 8 + d] = turn * bendCost + deviation(0, d)
  }
  for (let k = 1; k < n; k += 1) {
    for (let state = 0; state < S; state += 1) {
      const previous = cost[(k - 1) * S + state]!
      if (!Number.isFinite(previous)) continue
      const p = state >> 3
      const d = state & 7
      for (let e = 0; e < 8; e += 1) {
        const turn = TURN_COST[turnUnits(d, e)]!
        if (!Number.isFinite(turn)) continue
        const total = previous + turn * bendCost + deviation(k, e) + zigzag(p, d, e)
        const next = d * 8 + e
        if (total < cost[k * S + next]!) { cost[k * S + next] = total; from[k * S + next] = state }
      }
    }
  }
  let bestState = -1
  let bestCost = Infinity
  for (let state = 0; state < S; state += 1) {
    const value = cost[(n - 1) * S + state]!
    if (!Number.isFinite(value)) continue
    const p = state >> 3
    const d = state & 7
    const turn = TURN_COST[turnUnits(d, endDir)]!
    if (!Number.isFinite(turn)) continue
    const total = value + turn * bendCost + zigzag(p, d, endDir)
    if (total < bestCost) { bestCost = total; bestState = state }
  }
  if (bestState < 0) return new Array(n).fill(startDir)
  const dirs = new Array<number>(n)
  let state = bestState
  for (let k = n - 1; k >= 0; k -= 1) {
    dirs[k] = state & 7
    state = from[k * S + state]!
    if (state < 0 && k > 0) return new Array(n).fill(startDir)
  }
  return dirs
}

/**
 * Aller-retour local : une gare intermédiaire qui fait faire demi-tour à la
 * ligne (> 110°) est replacée entre ses deux voisines. La forme générale du
 * tronçon est conservée, sans épingle ni boucle.
 */
function unzigzag(input: PlanPoint[]) {
  const points = input.map(point => ({ ...point }))
  for (let pass = 0; pass < 4; pass += 1) {
    let changed = false
    for (let k = 1; k < points.length - 1; k += 1) {
      const a = points[k - 1]!
      const b = points[k]!
      const c = points[k + 1]!
      const v1x = b.x - a.x; const v1y = b.y - a.y
      const v2x = c.x - b.x; const v2y = c.y - b.y
      const l1 = Math.hypot(v1x, v1y)
      const l2 = Math.hypot(v2x, v2y)
      if (l1 < 1e-6 || l2 < 1e-6) continue
      if ((v1x * v2x + v1y * v2y) / (l1 * l2) > -0.34) continue
      const t = Math.max(0.25, Math.min(0.75, l1 / (l1 + l2)))
      points[k] = { x: a.x + (c.x - a.x) * t, y: a.y + (c.y - a.y) * t }
      changed = true
    }
    if (!changed) break
  }
  return points
}

/** Moindres carrés denses : Cholesky (avec petite régularisation). */
function solveDense(matrix: Float64Array, rhs: Float64Array, size: number) {
  const a = matrix
  for (let i = 0; i < size; i += 1) a[i * size + i] = a[i * size + i]! + 1e-9
  for (let j = 0; j < size; j += 1) {
    let diagonal = a[j * size + j]!
    for (let k = 0; k < j; k += 1) diagonal -= a[j * size + k]! * a[j * size + k]!
    if (diagonal <= 1e-12) diagonal = 1e-12
    const root = Math.sqrt(diagonal)
    a[j * size + j] = root
    for (let i = j + 1; i < size; i += 1) {
      let sum = a[i * size + j]!
      const rowI = i * size
      const rowJ = j * size
      for (let k = 0; k < j; k += 1) sum -= a[rowI + k]! * a[rowJ + k]!
      a[rowI + j] = sum / root
    }
  }
  const y = new Float64Array(size)
  for (let i = 0; i < size; i += 1) {
    let sum = rhs[i]!
    for (let k = 0; k < i; k += 1) sum -= a[i * size + k]! * y[k]!
    y[i] = sum / a[i * size + i]!
  }
  const x = new Float64Array(size)
  for (let i = size - 1; i >= 0; i -= 1) {
    let sum = y[i]!
    for (let k = i + 1; k < size; k += 1) sum -= a[k * size + i]! * x[k]!
    x[i] = sum / a[i * size + i]!
  }
  return x
}

/** Forme affine : constante + somme de coefficients × inconnues. */
interface Affine { c: number; terms: Array<[number, number]> }

function combine(a: Affine, b: Affine, factor = -1): Affine {
  const terms = new Map<number, number>()
  for (const [index, coef] of a.terms) terms.set(index, (terms.get(index) ?? 0) + coef)
  for (const [index, coef] of b.terms) terms.set(index, (terms.get(index) ?? 0) + coef * factor)
  return { c: a.c + b.c * factor, terms: [...terms].filter(([, coef]) => Math.abs(coef) > 1e-12) }
}
function scaleForm(a: Affine, factor: number): Affine {
  return { c: a.c * factor, terms: a.terms.map(([index, coef]) => [index, coef * factor]) }
}
/** Point (1 − t)·p + t·q de deux sommets affines. */
function lerpForm(p: Affine[], q: Affine[], t: number): Affine[] {
  return [0, 1].map(axis => combine(scaleForm(p[axis]!, 1 - t), scaleForm(q[axis]!, t), 1))
}

export function schematizeDirect(graph: PlanGraph, targets: Map<string, PlanPoint>, options: DirectOptions): DirectResult {
  const spacing = options.spacing
  const bendCost = options.bendCost ?? 1.35
  const lineWeight = options.lineWeight ?? (() => 1)
  // Un tronçon qui serpente (aller-retour, boucle) est dessiné droit entre ses
  // extrémités : ses gares s'y succèdent dans l'ordre, sans nœud ni boucle.
  const chainPoints = (chain: PlanChain) => {
    const points = unzigzag(chain.nodes.map(id => targets.get(id)!))
    if (chain.a === chain.b) return points
    const forced = options.straighten?.has(chain.id) ?? false
    if (points.length < 3 && !forced) return points
    let length = 0
    for (let index = 1; index < points.length; index += 1) length += Math.hypot(points[index]!.x - points[index - 1]!.x, points[index]!.y - points[index - 1]!.y)
    const first = points[0]!
    const last = points[points.length - 1]!
    const chord = Math.hypot(last.x - first.x, last.y - first.y)
    if (!forced && (chord < spacing * 0.5 || length < chord * 1.8)) return points
    if (chord < 1e-6) return points
    return points.map((_, index) => {
      const t = index / (points.length - 1)
      return { x: first.x + (last.x - first.x) * t, y: first.y + (last.y - first.y) * t }
    })
  }

  // 1. Ports.
  const ports = new Map<string, number>()
  const endsAt = new Map<string, ChainEnd[]>()
  for (const chain of graph.chains) {
    const points = chainPoints(chain)
    const reach = spacing * 1.7
    const startAngle = departureAngle(points, reach)
    const endAngle = departureAngle([...points].reverse(), reach)
    const startList = endsAt.get(chain.a) ?? []
    startList.push({ chain, atA: true, angle: startAngle, lines: chain.lines })
    endsAt.set(chain.a, startList)
    const endList = endsAt.get(chain.b) ?? []
    endList.push({ chain, atA: false, angle: endAngle, lines: chain.lines })
    endsAt.set(chain.b, endList)
  }
  const startPort = new Map<string, number>()
  const endPort = new Map<string, number>()
  for (const [nodeId, ends] of endsAt) {
    const assigned = assignPorts(ends, lineWeight)
    ends.forEach((end, index) => {
      if (end.atA) startPort.set(end.chain.id, assigned[index]!)
      else endPort.set(end.chain.id, assigned[index]!)
      if (end.chain.a !== end.chain.b) ports.set(portKey(end.chain.id, nodeId), assigned[index]!)
    })
  }

  // 2. Forme de chaque tronçon.
  const runs = new Map<string, DirectRun[]>()
  for (const chain of graph.chains) {
    const points = chainPoints(chain)
    const start = startPort.get(chain.id)!
    const arrive = (endPort.get(chain.id)! + 4) % 8
    const dirs = chainShape(points, start, arrive, spacing, bendCost)
    const list: DirectRun[] = []
    const stubTarget = spacing * 0.55
    const stubMin = spacing * 0.32
    if (dirs[0] !== start) list.push({ dir: start, count: 0, target: stubTarget, min: stubMin })
    for (let k = 0; k < dirs.length; k += 1) {
      const dir = dirs[k]!
      const a = points[k]!
      const b = points[k + 1]!
      const projected = Math.max(0, (b.x - a.x) * UX[dir]! + (b.y - a.y) * UY[dir]!)
      const factor = Math.min(1.25, Math.max(options.nodeFactor?.(chain.nodes[k]!) ?? 1, options.nodeFactor?.(chain.nodes[k + 1]!) ?? 1))
      const minimum = (dir === 0 || dir === 4 ? options.horizontalSpacing(chain.nodes[k]!, chain.nodes[k + 1]!) : dir % 2 ? spacing * 1.12 : spacing) * factor
      const last = list[list.length - 1]
      if (last && last.dir === dir && last.count > 0) {
        last.count += 1
        last.target += projected
        last.min += minimum
      }
      else list.push({ dir, count: 1, target: projected, min: minimum })
    }
    if (dirs[dirs.length - 1] !== arrive) list.push({ dir: arrive, count: 0, target: stubTarget, min: stubMin })
    // Un segment court entre deux coudes doit laisser la place d'arrondir.
    for (const run of list) run.min = Math.max(run.min, spacing * 0.32)
    runs.set(chain.id, list)
  }

  // 3. Positions.
  const nodeIds = [...new Set(graph.chains.flatMap(chain => [chain.a, chain.b]))]
  const nodeIndex = new Map(nodeIds.map((id, index) => [id, index]))
  const runIndex = new Map<string, number>()
  let unknowns = nodeIds.length * 2
  for (const chain of graph.chains) {
    runIndex.set(chain.id, unknowns)
    unknowns += runs.get(chain.id)!.length
  }
  const importance = (id: string) => 1 + Math.min(4, (graph.nodes.get(id)?.lines.size ?? 1) - 1) * 0.35

  const frame = options.frame
  const frameCenter = { x: (frame.left + frame.right) / 2, y: (frame.top + frame.bottom) / 2 }
  let anchorScale = 1
  let solution = new Float64Array(unknowns)
  const fixed = new Map<number, number>()
  type Separation = { point: Affine[]; segment: [Affine[], Affine[]]; t: number; normal: PlanPoint; clearance: number }
  let separations: Separation[] = []

  const nodeAffine = (id: string): Affine[] => {
    const index = nodeIndex.get(id)!
    return [{ c: 0, terms: [[index * 2, 1]] }, { c: 0, terms: [[index * 2 + 1, 1]] }]
  }
  /** Sommets (formes affines) du tracé d'un tronçon, de a vers b (sans fermeture). */
  const chainVertices = (chain: PlanChain) => {
    const list = runs.get(chain.id)!
    const base = runIndex.get(chain.id)!
    const vertices: Affine[][] = [nodeAffine(chain.a)]
    let current = nodeAffine(chain.a)
    list.forEach((run, offset) => {
      const unknown = base + offset
      const next: Affine[] = [0, 1].map(axis => {
        const component = axis === 0 ? UX[run.dir]! : UY[run.dir]!
        const terms = current[axis]!.terms.slice()
        terms.push([unknown, component])
        return { c: current[axis]!.c, terms }
      })
      vertices.push(next)
      current = next
    })
    return vertices
  }
  const evaluate = (form: Affine) => form.terms.reduce((sum, [index, coef]) => sum + coef * solution[index]!, form.c)

  for (let round = 0; round < 12; round += 1) {
    const size = unknowns
    const matrix = new Float64Array(size * size)
    const rhs = new Float64Array(size)
    // Ajoute w·(Σ coef·u + c − b)² au système.
    const addRow = (form: Affine, target: number, weight: number) => {
      const b = target - form.c
      const terms = form.terms
      for (const [i, ci] of terms) {
        rhs[i] = rhs[i]! + weight * ci * b
        const row = i * size
        for (const [j, cj] of terms) matrix[row + j] = matrix[row + j]! + weight * ci * cj
      }
    }

    for (const id of nodeIds) {
      const index = nodeIndex.get(id)!
      const target = targets.get(id)!
      const weight = importance(id)
      addRow({ c: 0, terms: [[index * 2, 1]] }, frameCenter.x + (target.x - frameCenter.x) * anchorScale, weight)
      addRow({ c: 0, terms: [[index * 2 + 1, 1]] }, frameCenter.y + (target.y - frameCenter.y) * anchorScale, weight)
    }
    for (const chain of graph.chains) {
      const list = runs.get(chain.id)!
      const base = runIndex.get(chain.id)!
      list.forEach((run, offset) => {
        const unknown = base + offset
        if (fixed.has(unknown)) { addRow({ c: 0, terms: [[unknown, 1]] }, fixed.get(unknown)!, 300); return }
        addRow({ c: 0, terms: [[unknown, 1]] }, Math.max(run.min, run.target * anchorScale), run.count ? 0.55 : 0.35)
      })
      // Fermeture : l'extrémité b est atteinte exactement par les segments.
      const vertices = chainVertices(chain)
      const end = vertices[vertices.length - 1]!
      const b = nodeAffine(chain.b)
      addRow(combine(end[0]!, b[0]!), 0, 1e6)
      addRow(combine(end[1]!, b[1]!), 0, 1e6)
    }
    for (const separation of separations) {
      // n · (p − (s0 + t (s1 − s0))) = clearance
      const along = [0, 1].map(axis => combine(scaleForm(separation.segment[0][axis]!, 1 - separation.t), scaleForm(separation.segment[1][axis]!, separation.t), 1))
      const dx = combine(separation.point[0]!, along[0]!)
      const dy = combine(separation.point[1]!, along[1]!)
      const form = combine(scaleForm(dx, separation.normal.x), scaleForm(dy, separation.normal.y), 1)
      addRow(form, separation.clearance, 60)
    }
    solution = solveDense(matrix, rhs, size)

    // Longueurs sous le minimum : fixées au minimum, puis nouvelle résolution.
    let changed = false
    for (const chain of graph.chains) {
      const list = runs.get(chain.id)!
      const base = runIndex.get(chain.id)!
      list.forEach((run, offset) => {
        const unknown = base + offset
        if (fixed.has(unknown)) return
        if (solution[unknown]! < run.min - 0.5) { fixed.set(unknown, run.min); changed = true }
      })
    }
    if (changed && round < 8) continue

    // Cadre : si le dessin déborde, on resserre l'ancrage géographique.
    let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity
    for (const index of nodeIndex.values()) {
      minX = Math.min(minX, solution[index * 2]!); maxX = Math.max(maxX, solution[index * 2]!)
      minY = Math.min(minY, solution[index * 2 + 1]!); maxY = Math.max(maxY, solution[index * 2 + 1]!)
    }
    const overflow = Math.max((maxX - minX) / (frame.right - frame.left), (maxY - minY) / (frame.bottom - frame.top))
    if (overflow > 1.04 && round < 10) { anchorScale /= Math.min(1.35, overflow); fixed.clear(); continue }

    // Séparation : un coude ou une gare ne doit pas frôler un autre tronçon.
    const next = detectSeparations()
    if (!next.length || round >= 11) break
    separations = [...separations, ...next]
  }

  function detectSeparations(): Separation[] {
    const result: Separation[] = []
    const clearance = spacing * 0.7
    const polylines = graph.chains.map(chain => {
      const vertices = chainVertices(chain)
      return { chain, vertices, points: vertices.map(vertex => ({ x: evaluate(vertex[0]!), y: evaluate(vertex[1]!) })) }
    })
    const probes: Array<{ id: string; point: PlanPoint; form: Affine[]; chains: Set<string>; ends: Set<string> }> = []
    for (const id of nodeIds) {
      const form = nodeAffine(id)
      probes.push({ id, point: { x: evaluate(form[0]!), y: evaluate(form[1]!) }, form, chains: new Set((graph.chainsAt.get(id) ?? []).map(chain => chain.id)), ends: new Set([id]) })
    }
    for (const polyline of polylines) {
      for (let index = 1; index < polyline.points.length - 1; index += 1) {
        probes.push({ id: `${polyline.chain.id}#${index}`, point: polyline.points[index]!, form: polyline.vertices[index]!, chains: new Set([polyline.chain.id]), ends: new Set([polyline.chain.a, polyline.chain.b]) })
      }
    }
    for (const probe of probes) {
      for (const polyline of polylines) {
        if (probe.chains.has(polyline.chain.id)) continue
        // Les tronçons qui partagent une extrémité avec la sonde s'en approchent forcément.
        const shared = [polyline.chain.a, polyline.chain.b].filter(id => probe.ends.has(id))
        for (let index = 1; index < polyline.points.length; index += 1) {
          const a = polyline.points[index - 1]!
          const b = polyline.points[index]!
          const vx = b.x - a.x
          const vy = b.y - a.y
          const lengthSq = vx * vx + vy * vy
          if (lengthSq < 1e-6) continue
          const t = Math.max(0, Math.min(1, ((probe.point.x - a.x) * vx + (probe.point.y - a.y) * vy) / lengthSq))
          if (t <= 0.02 || t >= 0.98) continue
          const px = a.x + vx * t
          const py = a.y + vy * t
          const d = Math.hypot(probe.point.x - px, probe.point.y - py)
          if (d >= clearance) continue
          if (shared.some(id => {
            const node = nodeAffine(id)
            const q = { x: evaluate(node[0]!), y: evaluate(node[1]!) }
            return Math.hypot(q.x - probe.point.x, q.y - probe.point.y) < spacing * 1.6
          })) continue
          const length = Math.sqrt(lengthSq)
          const normal = d > 1e-6 ? { x: (probe.point.x - px) / d, y: (probe.point.y - py) / d } : { x: -vy / length, y: vx / length }
          result.push({ point: probe.form, segment: [polyline.vertices[index - 1]!, polyline.vertices[index]!], t, normal, clearance })
        }
      }
    }
    // Deux tronçons parallèles trop proches : ils se superposeraient sans gare commune.
    const parallelClearance = spacing * 0.55
    for (let i = 0; i < polylines.length; i += 1) {
      const first = polylines[i]!
      for (let j = i + 1; j < polylines.length; j += 1) {
        const second = polylines[j]!
        const sharedNodes = [first.chain.a, first.chain.b].filter(id => id === second.chain.a || id === second.chain.b)
        for (let m = 1; m < first.points.length; m += 1) {
          const a0 = first.points[m - 1]!
          const a1 = first.points[m]!
          const lengthA = Math.hypot(a1.x - a0.x, a1.y - a0.y)
          if (lengthA < spacing * 0.2) continue
          const ux = (a1.x - a0.x) / lengthA
          const uy = (a1.y - a0.y) / lengthA
          for (let k = 1; k < second.points.length; k += 1) {
            const b0 = second.points[k - 1]!
            const b1 = second.points[k]!
            const lengthB = Math.hypot(b1.x - b0.x, b1.y - b0.y)
            if (lengthB < spacing * 0.2) continue
            const vx = (b1.x - b0.x) / lengthB
            const vy = (b1.y - b0.y) / lengthB
            if (Math.abs(ux * vy - uy * vx) > 0.08) continue
            const s0 = (b0.x - a0.x) * ux + (b0.y - a0.y) * uy
            const s1 = (b1.x - a0.x) * ux + (b1.y - a0.y) * uy
            const low = Math.max(0, Math.min(s0, s1))
            const high = Math.min(lengthA, Math.max(s0, s1))
            if (high - low < spacing * 0.2) continue
            const middle = (low + high) / 2
            const tA = middle / lengthA
            const tB = Math.abs(s1 - s0) > 1e-9 ? (middle - s0) / (s1 - s0) : 0.5
            const pa = { x: a0.x + ux * middle, y: a0.y + uy * middle }
            const pb = { x: b0.x + (b1.x - b0.x) * tB, y: b0.y + (b1.y - b0.y) * tB }
            const d = Math.hypot(pb.x - pa.x, pb.y - pa.y)
            if (d >= parallelClearance) continue
            if (sharedNodes.some(id => {
              const node = nodeAffine(id)
              return Math.hypot(evaluate(node[0]!) - pa.x, evaluate(node[1]!) - pa.y) < spacing * 1.6
            })) continue
            const normal = d > 1e-6 ? { x: (pb.x - pa.x) / d, y: (pb.y - pa.y) / d } : { x: -uy, y: ux }
            result.push({ point: lerpForm(second.vertices[k - 1]!, second.vertices[k]!, tB), segment: [first.vertices[m - 1]!, first.vertices[m]!], t: tA, normal, clearance: parallelClearance })
          }
        }
      }
    }
    return result
  }

  const positions = new Map<string, PlanPoint>()
  for (const [id, index] of nodeIndex) positions.set(id, { x: solution[index * 2]!, y: solution[index * 2 + 1]! })
  const chainPaths = new Map<string, PlanPoint[]>()
  const residual = new Map<string, number>()
  for (const chain of graph.chains) {
    const vertices = chainVertices(chain)
    const points = vertices.map(vertex => ({ x: evaluate(vertex[0]!), y: evaluate(vertex[1]!) }))
    const end = positions.get(chain.b)!
    const last = points[points.length - 1]!
    residual.set(chain.id, Math.hypot(last.x - end.x, last.y - end.y))
    points[points.length - 1] = { ...end }
    chainPaths.set(chain.id, points)
  }
  const lengths = new Map<string, number[]>()
  for (const chain of graph.chains) {
    const base = runIndex.get(chain.id)!
    lengths.set(chain.id, runs.get(chain.id)!.map((_, offset) => solution[base + offset]!))
  }
  return { positions, chainPaths, ports, runs, residual, scale: anchorScale, lengths }
}
