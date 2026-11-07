/**
 * Plan de réseau — relaxation schématique (moindres carrés itérés).
 *
 * Avant le placement sur grille, toutes les gares sont déplacées ensemble pour
 * obtenir un dessin « presque » octilinéaire : chaque inter-gare tend vers la
 * direction à 45° la plus proche, les lignes se redressent et leurs gares
 * s'espacent régulièrement, les gares trop proches s'écartent, la géographie
 * sert d'ancrage. Chaque itération est un système linéaire creux (x et y
 * séparés) résolu par gradient conjugué.
 */
import type { PlanGraph } from './graph'
import type { PlanPoint } from './warp'

export interface RelaxOptions {
  /** Écart minimal souhaité entre deux gares voisines (px). */
  spacing: number
  /** Largeur (px) du nom de la gare, coupé sur deux lignes si besoin. */
  labelWidth?: (nodeId: string) => number
  iterations?: number
  /** Poids de l'ancrage géographique (relatif à l'octilinéarité = 1). */
  anchor?: number
  smooth?: number
  repulsion?: number
  /** Facteur d'espacement par gare (> 1 : la gare a besoin de plus de place). */
  nodeFactor?: (nodeId: string) => number
  /** Fermeté du redressement d'une ligne qui revient sur ses pas (défaut 2,4). */
  reversal?: number
}

interface Term {
  idx: number[]
  coef: number[]
  w: number
  bx: number
  by: number
}

const DX = [1, Math.SQRT1_2, 0, -Math.SQRT1_2, -1, -Math.SQRT1_2, 0, Math.SQRT1_2]
const DY = [0, -Math.SQRT1_2, -1, -Math.SQRT1_2, 0, Math.SQRT1_2, 1, Math.SQRT1_2]

function nearestDirection(x: number, y: number, previous: number) {
  const angle = Math.atan2(-y, x)
  const raw = ((Math.round(angle / (Math.PI / 4)) % 8) + 8) % 8
  if (previous < 0) return raw
  // Hystérésis : on ne change de direction que franchement.
  const previousAngle = previous * Math.PI / 4
  let delta = angle - previousAngle
  while (delta > Math.PI) delta -= Math.PI * 2
  while (delta < -Math.PI) delta += Math.PI * 2
  return Math.abs(delta) < Math.PI / 8 + 0.12 ? previous : raw
}

/** Gradient conjugué préconditionné (Jacobi) sur une matrice CSR symétrique. */
function solveCG(n: number, rowStart: Int32Array, cols: Int32Array, values: Float64Array, rhs: Float64Array, x: Float64Array, iterations = 200) {
  const r = new Float64Array(n)
  const z = new Float64Array(n)
  const p = new Float64Array(n)
  const q = new Float64Array(n)
  const diag = new Float64Array(n)
  for (let i = 0; i < n; i += 1) {
    for (let k = rowStart[i]!; k < rowStart[i + 1]!; k += 1) if (cols[k] === i) diag[i] = values[k]!
  }
  const multiply = (input: Float64Array, output: Float64Array) => {
    for (let i = 0; i < n; i += 1) {
      let sum = 0
      for (let k = rowStart[i]!; k < rowStart[i + 1]!; k += 1) sum += values[k]! * input[cols[k]!]!
      output[i] = sum
    }
  }
  multiply(x, q)
  let rz = 0
  for (let i = 0; i < n; i += 1) {
    r[i] = rhs[i]! - q[i]!
    z[i] = r[i]! / (diag[i] || 1)
    p[i] = z[i]!
    rz += r[i]! * z[i]!
  }
  const tolerance = 1e-10 * Math.max(1, rhs.reduce((sum, value) => sum + value * value, 0))
  for (let iteration = 0; iteration < iterations; iteration += 1) {
    multiply(p, q)
    let pq = 0
    for (let i = 0; i < n; i += 1) pq += p[i]! * q[i]!
    if (Math.abs(pq) < 1e-30) break
    const alpha = rz / pq
    let rr = 0
    for (let i = 0; i < n; i += 1) {
      x[i] = x[i]! + alpha * p[i]!
      r[i] = r[i]! - alpha * q[i]!
      rr += r[i]! * r[i]!
    }
    if (rr < tolerance) break
    let rzNext = 0
    for (let i = 0; i < n; i += 1) { z[i] = r[i]! / (diag[i] || 1); rzNext += r[i]! * z[i]! }
    const beta = rzNext / rz
    rz = rzNext
    for (let i = 0; i < n; i += 1) p[i] = z[i]! + beta * p[i]!
  }
}

export function relaxSchematic(graph: PlanGraph, initial: Map<string, PlanPoint>, options: RelaxOptions): Map<string, PlanPoint> {
  const ids = [...graph.nodes.keys()].filter(id => initial.has(id))
  const index = new Map(ids.map((id, i) => [id, i]))
  const n = ids.length
  const x = new Float64Array(n)
  const y = new Float64Array(n)
  const gx = new Float64Array(n)
  const gy = new Float64Array(n)
  ids.forEach((id, i) => { const p = initial.get(id)!; x[i] = p.x; y[i] = p.y; gx[i] = p.x; gy[i] = p.y })
  if (n < 2) return new Map(initial)

  const spacing = options.spacing
  const labelWidth = options.labelWidth ?? (() => spacing * 2)
  const iterations = options.iterations ?? 70
  const anchor = options.anchor ?? 0.035
  const smoothWeight = options.smooth ?? 0.32
  const repulsionWeight = options.repulsion ?? 2.2

  const edges: Array<{ a: number; b: number; weight: number; dir: number; labelPad: number; factor: number }> = []
  const adjacent = new Set<number>()
  for (const edge of graph.edges.values()) {
    const a = index.get(edge.a)
    const b = index.get(edge.b)
    if (a === undefined || b === undefined || a === b) continue
    edges.push({ a, b, weight: 1 + 0.45 * Math.max(0, edge.lines.size - 1), dir: -1, labelPad: (labelWidth(edge.a) + labelWidth(edge.b)) / 2, factor: Math.min(1.25, Math.max(options.nodeFactor?.(edge.a) ?? 1, options.nodeFactor?.(edge.b) ?? 1)) })
    adjacent.add(a * n + b)
    adjacent.add(b * n + a)
  }
  const triples: Array<[number, number, number]> = []
  const seenTriples = new Set<string>()
  for (const line of graph.lines.values()) {
    for (const path of line.paths) {
      const physical = path.map(id => index.get(id)).filter((value): value is number => value !== undefined)
      const closed = physical.length > 3 && physical[0] === physical[physical.length - 1]
      const sequence = closed ? physical.slice(0, -1) : physical
      const count = sequence.length
      const limit = closed ? count : count - 1
      for (let k = closed ? 0 : 1; k < limit; k += 1) {
        const i = sequence[(k - 1 + count) % count]!
        const j = sequence[k]!
        const l = sequence[(k + 1) % count]!
        if (i === j || j === l || i === l) continue
        const key = i < l ? `${i}:${j}:${l}` : `${l}:${j}:${i}`
        if (seenTriples.has(key)) continue
        seenTriples.add(key)
        triples.push([i, j, l])
      }
    }
  }
  const weightOf = (i: number) => {
    const node = graph.nodes.get(ids[i]!)!
    return 1 + Math.min(3, node.lines.size - 1) * 0.6
  }
  const anchorWeight = ids.map((_, i) => anchor * weightOf(i))
  const nodeFactors = ids.map(id => Math.max(1, options.nodeFactor?.(id) ?? 1))
  const maxFactor = Math.max(1, ...nodeFactors)

  const minLength = (edge: { dir: number; labelPad: number; factor: number }) => {
    if (edge.dir === 0 || edge.dir === 4) return Math.max(spacing * 1.45, edge.labelPad * 0.56 + spacing * 0.2) * edge.factor
    if (edge.dir % 2) return spacing * 1.12 * edge.factor
    return spacing * edge.factor
  }

  const previousX = new Float64Array(n)
  const previousY = new Float64Array(n)
  for (let iteration = 0; iteration < iterations; iteration += 1) {
    const terms: Term[] = []
    previousX.set(x); previousY.set(y)
    const progress = iteration / Math.max(1, iterations - 1)
    for (let i = 0; i < n; i += 1) {
      terms.push({ idx: [i], coef: [1], w: anchorWeight[i]!, bx: gx[i]!, by: gy[i]! })
      // Amortissement : la solution ne saute pas d'une itération à l'autre.
      terms.push({ idx: [i], coef: [1], w: 0.06, bx: x[i]!, by: y[i]! })
    }
    for (const edge of edges) {
      const vx = x[edge.b]! - x[edge.a]!
      const vy = y[edge.b]! - y[edge.a]!
      edge.dir = nearestDirection(vx, vy, iteration > 6 ? edge.dir : -1)
      const dx = DX[edge.dir]!
      const dy = DY[edge.dir]!
      const projected = vx * dx + vy * dy
      const length = Math.max(minLength(edge), projected)
      terms.push({ idx: [edge.a, edge.b], coef: [-1, 1], w: edge.weight * (0.4 + 0.6 * progress), bx: dx * length, by: dy * length })
    }
    for (const [i, j, l] of triples) {
      const ax = x[j]! - x[i]!; const ay = y[j]! - y[i]!
      const bx = x[l]! - x[j]!; const by = y[l]! - y[j]!
      const cos = (ax * bx + ay * by) / Math.max(1e-9, Math.hypot(ax, ay) * Math.hypot(bx, by))
      // Une ligne qui revient sur ses pas (tracé en zigzag dans le jeu) est
      // redressée fermement ; un vrai virage à angle droit l'est modérément.
      const w = cos < -0.3 ? smoothWeight * (options.reversal ?? 2.4) : cos < 0.05 ? smoothWeight * 0.45 : cos < 0.6 ? smoothWeight * 0.6 : smoothWeight
      terms.push({ idx: [i, j, l], coef: [0.5, -1, 0.5], w, bx: 0, by: 0 })
    }
    // Répulsion gare–gare (non voisines) et gare–tracé.
    const reach = spacing * 0.95 * maxFactor
    const bucket = new Map<string, number[]>()
    const keyOf = (px: number, py: number) => `${Math.floor(px / reach)}:${Math.floor(py / reach)}`
    for (let i = 0; i < n; i += 1) {
      const key = keyOf(x[i]!, y[i]!)
      const list = bucket.get(key) ?? []
      list.push(i)
      bucket.set(key, list)
    }
    for (let i = 0; i < n; i += 1) {
      const cx = Math.floor(x[i]! / reach)
      const cy = Math.floor(y[i]! / reach)
      for (let ox = -1; ox <= 1; ox += 1) {
        for (let oy = -1; oy <= 1; oy += 1) {
          for (const j of bucket.get(`${cx + ox}:${cy + oy}`) ?? []) {
            if (j <= i || adjacent.has(i * n + j)) continue
            const dx = x[i]! - x[j]!
            const dy = y[i]! - y[j]!
            const d = Math.hypot(dx, dy)
            const pairReach = spacing * 0.95 * Math.max(nodeFactors[i]!, nodeFactors[j]!)
            if (d >= pairReach) continue
            const ux = d > 1e-6 ? dx / d : Math.cos(i)
            const uy = d > 1e-6 ? dy / d : Math.sin(i)
            terms.push({ idx: [i, j], coef: [1, -1], w: repulsionWeight, bx: ux * pairReach, by: uy * pairReach })
          }
        }
      }
    }
    const clearance = spacing * 0.62
    for (const edge of edges) {
      const ax = x[edge.a]!; const ay = y[edge.a]!
      const vx = x[edge.b]! - ax; const vy = y[edge.b]! - ay
      const lengthSq = vx * vx + vy * vy
      if (lengthSq < 1e-6) continue
      const minX = Math.min(ax, ax + vx) - clearance
      const maxX = Math.max(ax, ax + vx) + clearance
      const minY = Math.min(ay, ay + vy) - clearance
      const maxY = Math.max(ay, ay + vy) + clearance
      for (let gxCell = Math.floor(minX / reach); gxCell <= Math.floor(maxX / reach); gxCell += 1) {
        for (let gyCell = Math.floor(minY / reach); gyCell <= Math.floor(maxY / reach); gyCell += 1) {
          for (const k of bucket.get(`${gxCell}:${gyCell}`) ?? []) {
            if (k === edge.a || k === edge.b) continue
            const t = ((x[k]! - ax) * vx + (y[k]! - ay) * vy) / lengthSq
            if (t <= 0.04 || t >= 0.96) continue
            const px = ax + vx * t
            const py = ay + vy * t
            const dx = x[k]! - px
            const dy = y[k]! - py
            const d = Math.hypot(dx, dy)
            if (d >= clearance) continue
            const length = Math.sqrt(lengthSq)
            const ux = d > 1e-6 ? dx / d : -vy / length
            const uy = d > 1e-6 ? dy / d : vx / length
            terms.push({ idx: [k, edge.a, edge.b], coef: [1, -(1 - t), -t], w: repulsionWeight * 0.8, bx: ux * clearance, by: uy * clearance })
          }
        }
      }
    }

    // Équations normales (creuses).
    const rows: Array<Map<number, number>> = Array.from({ length: n }, () => new Map())
    const rhsX = new Float64Array(n)
    const rhsY = new Float64Array(n)
    for (const term of terms) {
      for (let a = 0; a < term.idx.length; a += 1) {
        const i = term.idx[a]!
        const ci = term.coef[a]! * term.w
        rhsX[i] = rhsX[i]! + ci * term.bx
        rhsY[i] = rhsY[i]! + ci * term.by
        const row = rows[i]!
        for (let b = 0; b < term.idx.length; b += 1) {
          const j = term.idx[b]!
          row.set(j, (row.get(j) ?? 0) + ci * term.coef[b]!)
        }
      }
    }
    const rowStart = new Int32Array(n + 1)
    let nnz = 0
    for (let i = 0; i < n; i += 1) { rowStart[i] = nnz; nnz += rows[i]!.size }
    rowStart[n] = nnz
    const cols = new Int32Array(nnz)
    const values = new Float64Array(nnz)
    let cursor = 0
    for (let i = 0; i < n; i += 1) {
      for (const [j, value] of rows[i]!) { cols[cursor] = j; values[cursor] = value; cursor += 1 }
    }
    solveCG(n, rowStart, cols, values, rhsX, x)
    solveCG(n, rowStart, cols, values, rhsY, y)
    let moved = 0
    for (let i = 0; i < n; i += 1) moved = Math.max(moved, Math.hypot(x[i]! - previousX[i]!, y[i]! - previousY[i]!))
    if (iteration > 20 && moved < 0.05) break
  }
  const result = new Map<string, PlanPoint>()
  ids.forEach((id, i) => result.set(id, { x: x[i]!, y: y[i]! }))
  return result
}
