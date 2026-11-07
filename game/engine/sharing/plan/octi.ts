/**
 * Plan de réseau — placement octilinéaire sur grille.
 *
 * Inspiré de « octi » (Bast, Brosi, Storandt : Efficient Generation of
 * Geographically Accurate Transit Maps). Chaque tronçon du graphe combiné est
 * tracé comme un plus court chemin dans une grille octilinéaire (0°, 45°, 90°…) :
 *   - un coude coûte, un coude serré coûte beaucoup, un demi-tour est interdit ;
 *   - une gare ne peut s'éloigner que de quelques cases de sa position ;
 *   - une case déjà traversée est fermée (aucune ligne ne se superpose), sauf
 *     pour un croisement franc, tout droit ;
 *   - autour d'une gare, l'ordre circulaire des directions est conservé : la
 *     carte reste fidèle à la géographie (ce qui part au nord reste au nord) ;
 *   - un tracé évite de frôler une gare qui n'est pas la sienne (place des noms).
 * Les lignes qui traversent une gare y gardent leur cap autant que possible.
 * Quand un tronçon ne trouve aucun passage, les tracés qui le bloquent sont
 * retirés, le tronçon passe en premier, puis ils sont retracés (« rip-up and
 * reroute »).
 */
import type { PlanChain, PlanGraph } from './graph'
import type { PlanPoint } from './warp'

export const DIR_X = [1, 1, 0, -1, -1, -1, 0, 1] as const
export const DIR_Y = [0, -1, -1, -1, 0, 1, 1, 1] as const

export interface OctiGrid {
  cols: number
  rows: number
  cell: number
  originX: number
  originY: number
}

export interface OctiOptions {
  grid: OctiGrid
  /** Poids d'une ligne pour la rectitude (RER > métro > tram). */
  lineWeight: (lineId: string) => number
  /** Rayon de recherche (en cases) autour de la position cible d'une gare. */
  candidateRadius?: number
  moveCost?: number
  /** Coûts d'un virage de 0°, 45°, 90°, 135° (180° interdit). */
  turnCosts?: [number, number, number, number]
  crossCost?: number
  /** Surcoût d'une case voisine d'une gare étrangère (garde de la place pour les noms). */
  stationClearance?: number
  /** Poids de l'écart à la géographie réelle du tronçon. */
  fidelityCost?: number
  /** Passes d'amélioration (chaque tronçon retracé, les autres fixés). */
  improvementPasses?: number
  /** Pas de grille demandés par gare intermédiaire (espacement minimal). */
  stepsPerStation?: number
}

export interface OctiResult {
  nodeCell: Map<string, number>
  chainCells: Map<string, number[]>
  /** Port utilisé par chaque tronçon à chacune de ses extrémités : clé `${chainId}@${nodeId}`. */
  ports: Map<string, number>
  fallbacks: string[]
  failureReasons: Map<string, string>
}

export function turnUnits(a: number, b: number) {
  const diff = Math.abs(a - b) % 8
  return diff > 4 ? 8 - diff : diff
}

export function portKey(chainId: string, nodeId: string) {
  return `${chainId}@${nodeId}`
}

class MinHeap {
  private costs: number[] = []
  private items: number[] = []
  get size() { return this.items.length }
  push(cost: number, item: number) {
    const costs = this.costs
    const items = this.items
    let index = items.length
    costs.push(cost); items.push(item)
    while (index > 0) {
      const parent = (index - 1) >> 1
      if (costs[parent]! <= cost) break
      costs[index] = costs[parent]!; items[index] = items[parent]!
      index = parent
    }
    costs[index] = cost; items[index] = item
  }
  pop(): [number, number] | null {
    const costs = this.costs
    const items = this.items
    if (!items.length) return null
    const topCost = costs[0]!
    const topItem = items[0]!
    const lastCost = costs.pop()!
    const lastItem = items.pop()!
    if (items.length) {
      let index = 0
      const length = items.length
      for (;;) {
        const left = index * 2 + 1
        const right = left + 1
        let smallest = index
        let smallestCost = lastCost
        if (left < length && costs[left]! < smallestCost) { smallest = left; smallestCost = costs[left]! }
        if (right < length && costs[right]! < smallestCost) { smallest = right; smallestCost = costs[right]! }
        if (smallest === index) break
        costs[index] = costs[smallest]!; items[index] = items[smallest]!
        index = smallest
      }
      costs[index] = lastCost; items[index] = lastItem
    }
    return [topCost, topItem]
  }
}

/** Une case traversée par un seul tracé tout droit peut être croisée franchement. */
function isStraightCrossable(mask: number, dir: number) {
  for (let axis = 0; axis < 4; axis += 1) {
    const straight = (1 << axis) | (1 << (axis + 4))
    if (mask === straight) return axis !== dir % 4
  }
  return false
}

interface Route { cells: number[]; startPort: number; endPort: number; cost: number }
interface Committed { cells: number[]; portA: number; portB: number; cost: number }

export function routeOctilinear(graph: PlanGraph, targets: Map<string, PlanPoint>, options: OctiOptions): OctiResult {
  const { grid } = options
  const { cols, rows, cell } = grid
  const cellCount = cols * rows
  const candidateRadius = options.candidateRadius ?? 2.6
  const moveCost = options.moveCost ?? 0.9
  const [turn0, turn45, turn90, turn135] = options.turnCosts ?? [0, 1.1, 2.6, 9]
  const turnCost = [turn0, turn45, turn90, turn135, Infinity]
  const crossCost = options.crossCost ?? 5
  const clearance = options.stationClearance ?? 0.6

  const nodeIndex = new Map<string, number>()
  for (const id of graph.nodes.keys()) nodeIndex.set(id, nodeIndex.size)
  const chainById = new Map(graph.chains.map(chain => [chain.id, chain]))

  // État courant (reconstruit après chaque retrait).
  const stationAt = new Int32Array(cellCount).fill(-1)
  const nearOwner = new Int32Array(cellCount).fill(-1)
  const pathMask = new Uint8Array(cellCount)
  const edgeUsed = new Uint8Array(cellCount * 8)
  /** Diagonale qui croiserait une diagonale déjà tracée dans la même case (croisement en X). */
  const edgeCrosses = new Uint8Array(cellCount * 8)
  /** Place réservée aux gares pas encore posées : les autres tracés l'évitent. */
  const reserved = new Float32Array(cellCount)
  const nodeCell = new Map<string, number>()
  const ports = new Map<string, number>()
  const usedPortsAt = new Map<string, Set<number>>()
  const committed = new Map<string, Committed>()
  const fallbacks: string[] = []
  const failureReasons = new Map<string, string>()

  const cellX = (index: number) => index % cols
  const cellY = (index: number) => (index - index % cols) / cols
  const neighbour = (index: number, dir: number) => {
    const x = cellX(index) + DIR_X[dir]!
    const y = cellY(index) + DIR_Y[dir]!
    if (x < 0 || y < 0 || x >= cols || y >= rows) return -1
    return y * cols + x
  }
  const toCell = (point: PlanPoint) => {
    const x = Math.round((point.x - grid.originX) / cell)
    const y = Math.round((point.y - grid.originY) / cell)
    return Math.min(rows - 1, Math.max(0, y)) * cols + Math.min(cols - 1, Math.max(0, x))
  }
  const directionBetween = (from: number, to: number) => {
    const dx = Math.sign(cellX(to) - cellX(from))
    const dy = Math.sign(cellY(to) - cellY(from))
    for (let dir = 0; dir < 8; dir += 1) if (DIR_X[dir] === dx && DIR_Y[dir] === dy) return dir
    return -1
  }

  const reservationCells = (nodeId: string) => {
    const target = targets.get(nodeId)
    if (!target) return [] as Array<[number, number]>
    const center = toCell(target)
    const result: Array<[number, number]> = [[center, 2.4]]
    for (let dir = 0; dir < 8; dir += 2) {
      const next = neighbour(center, dir)
      if (next >= 0) result.push([next, 0.6])
    }
    return result
  }
  const reserveAll = () => {
    reserved.fill(0)
    for (const id of graph.kept) {
      if (nodeCell.has(id)) continue
      for (const [index, value] of reservationCells(id)) reserved[index] = reserved[index]! + value
    }
  }

  const settle = (nodeId: string, index: number) => {
    if (!nodeCell.has(nodeId)) {
      for (const [cellIndex, value] of reservationCells(nodeId)) reserved[cellIndex] = Math.max(0, reserved[cellIndex]! - value)
    }
    nodeCell.set(nodeId, index)
    const own = nodeIndex.get(nodeId)!
    stationAt[index] = own
    for (let dir = 0; dir < 8; dir += 1) {
      const next = neighbour(index, dir)
      if (next < 0) continue
      nearOwner[next] = nearOwner[next] === -1 || nearOwner[next] === own ? own : -2
    }
  }

  const markEdge = (from: number, dir: number) => {
    edgeUsed[from * 8 + dir] = 1
    const to = neighbour(from, dir)
    if (to >= 0) edgeUsed[to * 8 + (dir + 4) % 8] = 1
    if (dir % 2) {
      // Diagonale : l'autre diagonale de la même case ne peut plus que la croiser franchement.
      const x = cellX(from)
      const y = cellY(from)
      const dx = DIR_X[dir]!
      const dy = DIR_Y[dir]!
      if (x + dx < 0 || x + dx >= cols || y + dy < 0 || y + dy >= rows) return
      const a = y * cols + (x + dx)
      const b = (y + dy) * cols + x
      for (let crossDir = 0; crossDir < 8; crossDir += 1) {
        if (DIR_X[crossDir] === -dx && DIR_Y[crossDir] === dy) {
          edgeCrosses[a * 8 + crossDir] = 1
          edgeCrosses[b * 8 + (crossDir + 4) % 8] = 1
        }
      }
    }
  }

  const applyCommitted = (chain: PlanChain, entry: Committed) => {
    const { cells } = entry
    ports.set(portKey(chain.id, chain.a), entry.portA)
    ports.set(portKey(chain.id, chain.b), entry.portB)
    if (!usedPortsAt.has(chain.a)) usedPortsAt.set(chain.a, new Set())
    if (!usedPortsAt.has(chain.b)) usedPortsAt.set(chain.b, new Set())
    if (entry.portA >= 0) usedPortsAt.get(chain.a)!.add(entry.portA)
    if (entry.portB >= 0) usedPortsAt.get(chain.b)!.add(entry.portB)
    for (let index = 1; index < cells.length; index += 1) {
      const from = cells[index - 1]!
      const to = cells[index]!
      const dir = directionBetween(from, to)
      if (dir < 0) continue
      markEdge(from, dir)
      if (index < cells.length - 1) pathMask[to] = pathMask[to]! | (1 << ((dir + 4) % 8))
      if (index > 1) pathMask[from] = pathMask[from]! | (1 << dir)
    }
  }

  /** Reconstruit l'occupation de la grille depuis les tronçons tracés (après un retrait). */
  const rebuild = () => {
    stationAt.fill(-1)
    nearOwner.fill(-1)
    pathMask.fill(0)
    edgeUsed.fill(0)
    edgeCrosses.fill(0)
    reserveAll()
    ports.clear()
    usedPortsAt.clear()
    for (const [id, index] of nodeCell) settle(id, index)
    for (const [id, entry] of committed) applyCommitted(chainById.get(id)!, entry)
  }

  // Angle géographique (mathématique, y vers le haut) d'un tronçon vu depuis une extrémité.
  const angleCache = new Map<string, number>()
  const chainAngleAt = (chain: PlanChain, nodeId: string) => {
    const key = portKey(chain.id, nodeId)
    const cached = angleCache.get(key)
    if (cached !== undefined) return cached
    const nodes = chain.a === nodeId ? chain.nodes : [...chain.nodes].reverse()
    const origin = targets.get(nodes[0]!)!
    let target = targets.get(nodes[1]!)!
    const reach = cell * 2.2
    for (let index = 1; index < nodes.length; index += 1) {
      target = targets.get(nodes[index]!)!
      if (Math.hypot(target.x - origin.x, target.y - origin.y) >= reach) break
    }
    const angle = Math.atan2(-(target.y - origin.y), target.x - origin.x)
    angleCache.set(key, angle)
    return angle
  }

  /** Ports autorisés pour un tronçon à une gare déjà placée : ordre circulaire conservé. */
  const allowedPorts = (nodeId: string, chain: PlanChain, relaxed: boolean): number[] => {
    const used = usedPortsAt.get(nodeId) ?? new Set<number>()
    const free = [0, 1, 2, 3, 4, 5, 6, 7].filter(port => !used.has(port))
    if (relaxed || !used.size) return free
    const incident = (graph.chainsAt.get(nodeId) ?? []).map(other => ({
      id: other.id,
      angle: chainAngleAt(other, nodeId),
      port: ports.has(portKey(other.id, nodeId)) ? ports.get(portKey(other.id, nodeId))! : null,
    }))
    incident.sort((a, b) => a.angle - b.angle)
    const selfIndex = incident.findIndex(item => item.id === chain.id)
    if (selfIndex < 0) return free
    const count = incident.length
    let before = -1
    let unplacedBefore = 0
    for (let step = 1; step < count; step += 1) {
      const index = (selfIndex - step + count) % count
      if (incident[index]!.port !== null && incident[index]!.port! >= 0) { before = index; break }
      unplacedBefore += 1
    }
    let after = -1
    let unplacedAfter = 0
    for (let step = 1; step < count; step += 1) {
      const index = (selfIndex + step) % count
      if (incident[index]!.port !== null && incident[index]!.port! >= 0) { after = index; break }
      unplacedAfter += 1
    }
    if (before < 0 || after < 0) return free
    const startPort = incident[before]!.port!
    const endPort = incident[after]!.port!
    const gap: number[] = []
    for (let step = 1; step < 8; step += 1) {
      const port = (startPort + step) % 8
      if (port === endPort) break
      if (!used.has(port)) gap.push(port)
    }
    const needed = unplacedBefore + 1 + unplacedAfter
    if (gap.length < needed) return gap.length ? gap : free
    return gap.slice(unplacedBefore, gap.length - unplacedAfter)
  }

  /** Coût de rectitude : les lignes qui traversent la gare gardent leur cap. */
  const portPenalty = (nodeId: string, chain: PlanChain, port: number, arriving: boolean) => {
    let penalty = 0
    const node = graph.nodes.get(nodeId)!
    const travel = arriving ? (port + 4) % 8 : port
    for (const lineId of chain.lines) {
      if (node.termini.has(lineId)) continue
      let best = Infinity
      for (const other of graph.chainsAt.get(nodeId) ?? []) {
        if (other.id === chain.id || !other.lines.has(lineId)) continue
        const otherPort = ports.get(portKey(other.id, nodeId))
        if (otherPort === undefined || otherPort < 0) continue
        const turn = arriving ? turnUnits(travel, otherPort) : turnUnits((otherPort + 4) % 8, travel)
        best = Math.min(best, turnCost[turn]! * 1.7)
      }
      if (Number.isFinite(best)) penalty += best * options.lineWeight(lineId)
    }
    return penalty
  }

  const candidatesFor = (nodeId: string, radius: number) => {
    const target = targets.get(nodeId)!
    const result: Array<{ cell: number; cost: number }> = []
    const cx = (target.x - grid.originX) / cell
    const cy = (target.y - grid.originY) / cell
    const r = Math.ceil(radius) + 1
    const rx = Math.round(cx)
    const ry = Math.round(cy)
    for (let dy = -r; dy <= r; dy += 1) {
      for (let dx = -r; dx <= r; dx += 1) {
        const x = rx + dx
        const y = ry + dy
        if (x < 0 || y < 0 || x >= cols || y >= rows) continue
        const distance = Math.hypot(x - cx, y - cy)
        if (distance > radius) continue
        const index = y * cols + x
        if (stationAt[index]! >= 0 || pathMask[index]!) continue
        // Éviter de poser une gare collée à une autre gare ou serrée entre deux tracés.
        let crowd = nearOwner[index] !== -1 ? 1.2 : 0
        for (let dir = 0; dir < 8; dir += 1) {
          const next = neighbour(index, dir)
          if (next >= 0 && pathMask[next]) crowd += 0.25
        }
        result.push({ cell: index, cost: distance * moveCost + crowd + reserved[index]! * 0.5 })
      }
    }
    return result
  }

  const STATES = 17 // 0..7 : arrivée dans une direction ; 9..16 : croisement, tout droit imposé
  // Longueur minimale d'un tronçon : chaque gare intermédiaire demande des pas
  // de grille (le compteur de pas fait partie de l'état de recherche).
  // Capacité d'un pas : à la verticale ou en diagonale, un nom se pose à côté
  // de la gare (un pas suffit) ; à l'horizontale il faut de la largeur
  // (trois pas). Chaque intervalle entre deux gares demande 3 unités.
  const stepsPerStation = options.stepsPerStation ?? 1.15
  const MAX_STEPS = 30
  const stepCapacity = (dir: number) => (dir === 0 || dir === 4 ? 1 : 3)
  const requiredSteps = (chain: PlanChain) => Math.min(MAX_STEPS, Math.max(1, Math.ceil((chain.nodes.length - 1) * 3 * stepsPerStation)))
  let maxSteps = 1
  for (const chain of graph.chains) maxSteps = Math.max(maxSteps, requiredSteps(chain))
  const stateCount = cellCount * STATES * (maxSteps + 1)
  const dist = new Float32Array(stateCount)
  const prev = new Int32Array(stateCount)
  const stampOf = new Int32Array(stateCount)
  let stamp = 0
  let lastFailure = ''

  // Fidélité géographique : un tracé paie (au carré) son écart à la polyligne
  // de ses gares réelles. Les grands détours deviennent chers.
  const fidelityCost = options.fidelityCost ?? 0.22
  const polylineOf = (chain: PlanChain) => chain.nodes.map(id => targets.get(id)!)
  const distanceToPolyline = (x: number, y: number, polyline: PlanPoint[]) => {
    let best = Infinity
    for (let index = 1; index < polyline.length; index += 1) {
      const a = polyline[index - 1]!
      const b = polyline[index]!
      const vx = b.x - a.x
      const vy = b.y - a.y
      const lengthSq = vx * vx + vy * vy
      const t = lengthSq > 0 ? Math.max(0, Math.min(1, ((x - a.x) * vx + (y - a.y) * vy) / lengthSq)) : 0
      const d = Math.hypot(x - (a.x + vx * t), y - (a.y + vy * t))
      if (d < best) best = d
    }
    return polyline.length < 2 ? 0 : best
  }

  const route = (chain: PlanChain, sourceId: string, targetId: string, relaxed: boolean, radiusScale: number, corridorScale = 1): Route | null => {
    stamp += 1
    const polyline = polylineOf(chain)
    let polylineLength = 0
    for (let index = 1; index < polyline.length; index += 1) polylineLength += Math.hypot(polyline[index]!.x - polyline[index - 1]!.x, polyline[index]!.y - polyline[index - 1]!.y)
    // Couloir : jamais de grand détour ; au pire, les tracés gênants seront retirés.
    const corridor = Math.max(3.5, Math.min(10, polylineLength / cell * 0.45)) * corridorScale
    const deviationCost = (index: number) => {
      const d = distanceToPolyline(grid.originX + cellX(index) * cell, grid.originY + cellY(index) * cell, polyline) / cell
      if (d > corridor) return Infinity
      // Une case d'écart est gratuite (la grille arrondit), au-delà le coût croît vite.
      return d <= 1 ? 0 : (d - 1) * (d - 1) * fidelityCost
    }
    const sourceCell = nodeCell.get(sourceId)
    const targetCell = nodeCell.get(targetId)
    const sourceIndex = nodeIndex.get(sourceId)!
    const targetIndex = nodeIndex.get(targetId)!
    const sourceCandidates = sourceCell !== undefined ? [{ cell: sourceCell, cost: 0 }] : candidatesFor(sourceId, candidateRadius * radiusScale)
    const targetCandidates = targetCell !== undefined ? [{ cell: targetCell, cost: 0 }] : candidatesFor(targetId, candidateRadius * radiusScale)
    if (!sourceCandidates.length || !targetCandidates.length) { lastFailure = `no-candidates(${sourceCandidates.length},${targetCandidates.length})`; return null }
    const targetCost = new Map<number, number>()
    for (const candidate of targetCandidates) targetCost.set(candidate.cell, candidate.cost)
    const targetAllowed = targetCell !== undefined ? new Set(allowedPorts(targetId, chain, relaxed)) : null
    const sourceAllowed = sourceCell !== undefined ? allowedPorts(sourceId, chain, relaxed) : [0, 1, 2, 3, 4, 5, 6, 7]
    if ((targetAllowed && !targetAllowed.size) || !sourceAllowed.length) { lastFailure = 'no-ports'; return null }
    const targetPoint = targets.get(targetId)!
    const tx = (targetPoint.x - grid.originX) / cell
    const ty = (targetPoint.y - grid.originY) / cell
    const slack = targetCell !== undefined ? 0 : candidateRadius * radiusScale + 1
    const heuristic = (index: number) => Math.max(0, Math.max(Math.abs(cellX(index) - tx), Math.abs(cellY(index) - ty)) - slack)

    const heap = new MinHeap()
    const starts: Array<{ cell: number; port: number }> = []
    let bestFinal = Infinity
    let bestFrom = 0
    let bestCell = -1
    let bestPort = -1
    const needed = requiredSteps(chain)
    const HS = needed + 1
    // Encodage : ((case * STATES + mode) * HS) + pas.
    const encode = (index: number, mode: number, steps: number) => (index * STATES + mode) * HS + steps
    const cellOf = (state: number) => Math.floor(state / (STATES * HS))
    const modeOf = (state: number) => Math.floor(state / HS) % STATES
    const stepsOf = (state: number) => state % HS

    const tryFinal = (from: number, next: number, dir: number, cost: number, steps: number) => {
      const extraCell = targetCost.get(next)
      if (extraCell === undefined) return
      const arrivalPort = (dir + 4) % 8
      if (targetAllowed && !targetAllowed.has(arrivalPort)) return
      // Trop court pour ses gares : fortement découragé, mais pas impossible.
      const shortfall = Math.max(0, needed - steps)
      const total = cost + extraCell + shortfall * 2.2 + (targetCell !== undefined ? portPenalty(targetId, chain, arrivalPort, true) : 0)
      if (total < bestFinal) { bestFinal = total; bestFrom = from; bestCell = next; bestPort = arrivalPort }
    }
    const relax = (state: number, cost: number, from: number) => {
      if (stampOf[state] !== stamp || cost < dist[state]!) {
        stampOf[state] = stamp
        dist[state] = cost
        prev[state] = from
        heap.push(cost + heuristic(cellOf(state)), state)
      }
    }
    const stepInto = (from: number, index: number, dir: number, cost: number, stepsBefore: number) => {
      const next = neighbour(index, dir)
      if (next < 0 || edgeUsed[index * 8 + dir]) return
      const steps = Math.min(needed, stepsBefore + stepCapacity(dir))
      const owner = nearOwner[next]!
      const isTarget = targetCost.has(next)
      const foreignNear = owner !== -1 && owner !== sourceIndex && owner !== targetIndex && !isTarget
      const deviation = isTarget ? 0 : deviationCost(next)
      if (!Number.isFinite(deviation)) return
      const hop = (dir % 2 ? 1.04 : 1) + (foreignNear ? clearance : 0) + deviation
        + (isTarget ? 0 : reserved[next]!) + (edgeCrosses[index * 8 + dir] ? crossCost : 0)
      const total = cost + hop
      tryFinal(from, next, dir, total, steps)
      if (stationAt[next]! >= 0) return
      const mask = pathMask[next]!
      if (mask) {
        if (!isStraightCrossable(mask, dir)) return
        relax(encode(next, 9 + dir, steps), total + crossCost, from)
      }
      else relax(encode(next, dir, steps), total, from)
    }

    for (const candidate of sourceCandidates) {
      for (const port of sourceAllowed) {
        const base = candidate.cost + (sourceCell !== undefined ? portPenalty(sourceId, chain, port, false) : 0)
        starts.push({ cell: candidate.cell, port })
        stepInto(-starts.length, candidate.cell, port, base, 0)
      }
    }

    let expansions = 0
    while (heap.size) {
      const popped = heap.pop()!
      const state = popped[1]
      const g = dist[state]!
      const index = cellOf(state)
      if (popped[0] - heuristic(index) > g + 1e-6) continue
      if (popped[0] >= bestFinal) break
      if (++expansions > 900000) break
      const mode = modeOf(state)
      const steps = stepsOf(state)
      const forced = mode >= 9 ? mode - 9 : -1
      const dirIn = mode >= 9 ? mode - 9 : mode
      for (let dir = 0; dir < 8; dir += 1) {
        if (forced >= 0 && dir !== forced) continue
        const turn = turnUnits(dirIn, dir)
        if (turn === 4) continue
        stepInto(state, index, dir, g + turnCost[turn]!, steps)
      }
    }
    if (bestCell < 0) { lastFailure = `no-path(exp=${expansions})`; return null }
    const cells: number[] = [bestCell]
    let from = bestFrom
    while (from >= 0) {
      cells.push(cellOf(from))
      from = prev[from]!
    }
    const start = starts[-from - 1]
    if (!start) { lastFailure = 'no-start'; return null }
    cells.push(start.cell)
    cells.reverse()
    return { cells, startPort: start.port, endPort: bestPort, cost: bestFinal }
  }

  const commit = (chain: PlanChain, sourceId: string, result: Route) => {
    const forward = sourceId === chain.a
    const cells = forward ? result.cells : [...result.cells].reverse()
    const entry: Committed = {
      cells,
      portA: forward ? result.startPort : result.endPort,
      portB: forward ? result.endPort : result.startPort,
      cost: result.cost,
    }
    if (!nodeCell.has(chain.a)) settle(chain.a, cells[0]!)
    if (!nodeCell.has(chain.b)) settle(chain.b, cells[cells.length - 1]!)
    committed.set(chain.id, entry)
    applyCommitted(chain, entry)
  }

  const tryRoute = (chain: PlanChain) => {
    const sourceId = !nodeCell.has(chain.a) && nodeCell.has(chain.b) ? chain.b : chain.a
    const targetId = sourceId === chain.a ? chain.b : chain.a
    const result = route(chain, sourceId, targetId, false, 1)
      ?? route(chain, sourceId, targetId, false, 1.5)
      ?? route(chain, sourceId, targetId, true, 1.5)
    if (!result) return false
    commit(chain, sourceId, result)
    return true
  }

  const importance = (chain: PlanChain) => {
    let weight = 0
    for (const lineId of chain.lines) weight += options.lineWeight(lineId)
    return weight * 10 + Math.min(12, chain.nodes.length)
  }

  /** Tronçons dont le tracé encombre le couloir (ou les abords des extrémités) d'un tronçon bloqué. */
  const blockersOf = (chain: PlanChain) => {
    const around = new Set<number>()
    const polyline = [...polylineOf(chain)]
    for (const end of [chain.a, chain.b]) {
      const index = nodeCell.get(end)
      if (index === undefined) continue
      polyline[end === chain.a ? 0 : polyline.length - 1] = { x: grid.originX + cellX(index) * cell, y: grid.originY + cellY(index) * cell }
    }
    for (let index = 0; index < cellCount; index += 1) {
      const d = distanceToPolyline(grid.originX + cellX(index) * cell, grid.originY + cellY(index) * cell, polyline) / cell
      if (d <= 1.6) around.add(index)
    }
    const result: Array<{ id: string; score: number }> = []
    for (const [id, entry] of committed) {
      if (id === chain.id) continue
      const other = chainById.get(id)!
      // On ne retire jamais un tronçon qui partage une extrémité : il fixe l'ordre des directions.
      let touching = 0
      for (let index = 1; index < entry.cells.length - 1; index += 1) if (around.has(entry.cells[index]!)) touching += 1
      if (!touching) continue
      result.push({ id, score: touching - importance(other) * 0.01 })
    }
    return result.sort((a, b) => b.score - a.score).slice(0, 6).map(item => item.id)
  }

  const ripUpAndReroute = (chain: PlanChain) => {
    const blockers = blockersOf(chain)
    if (!blockers.length) return false
    const saved = new Map(committed)
    const savedNodes = new Map(nodeCell)
    for (const id of blockers) committed.delete(id)
    rebuild()
    if (!tryRoute(chain)) {
      committed.clear(); for (const [id, entry] of saved) committed.set(id, entry)
      nodeCell.clear(); for (const [id, index] of savedNodes) nodeCell.set(id, index)
      rebuild()
      return false
    }
    const failed: string[] = []
    for (const id of blockers.sort((a, b) => importance(chainById.get(b)!) - importance(chainById.get(a)!))) {
      if (!tryRoute(chainById.get(id)!)) failed.push(id)
    }
    if (failed.length) {
      // Échange perdant : on revient en arrière.
      committed.clear(); for (const [id, entry] of saved) committed.set(id, entry)
      nodeCell.clear(); for (const [id, index] of savedNodes) nodeCell.set(id, index)
      rebuild()
      return false
    }
    return true
  }

  // Graine : la gare la plus chargée, sur sa case cible.
  let seed: string | null = null
  let seedScore = -Infinity
  for (const id of graph.kept) {
    let score = 0
    for (const chain of graph.chainsAt.get(id) ?? []) score += importance(chain)
    if (score > seedScore) { seedScore = score; seed = id }
  }
  reserveAll()
  if (seed) settle(seed, toCell(targets.get(seed)!))

  const remaining = new Set(graph.chains.map(chain => chain.id))
  const pending: PlanChain[] = []
  while (remaining.size) {
    let next: PlanChain | null = null
    let nextScore = -Infinity
    for (const id of remaining) {
      const chain = chainById.get(id)!
      const settledEnds = (nodeCell.has(chain.a) ? 1 : 0) + (nodeCell.has(chain.b) ? 1 : 0)
      const score = importance(chain) + settledEnds * 1000
      if (score > nextScore) { nextScore = score; next = chain }
    }
    if (!next) break
    remaining.delete(next.id)
    if (tryRoute(next)) continue
    failureReasons.set(next.id, lastFailure)
    pending.push(next)
    // Les extrémités doivent exister pour la suite (et le dessin).
    for (const end of [next.a, next.b]) {
      if (nodeCell.has(end)) continue
      const best = candidatesFor(end, 7).sort((a, b) => a.cost - b.cost)[0]
      settle(end, best ? best.cell : toCell(targets.get(end)!))
    }
  }
  // Seconde chance par retrait des tracés gênants.
  const stillFailing: PlanChain[] = []
  for (const chain of pending) {
    if (ripUpAndReroute(chain)) { failureReasons.delete(chain.id); continue }
    stillFailing.push(chain)
  }

  // Amélioration : chaque tronçon est retracé avec tous les autres fixés ; le
  // nouveau tracé n'est gardé que s'il coûte moins cher (moins de coudes, plus
  // fidèle, moins de détours). Les tronçons ratés retentent leur chance à chaque passe.
  const passes = options.improvementPasses ?? 2
  for (let pass = 0; pass < passes; pass += 1) {
    const order = [...committed.entries()].sort((a, b) => b[1].cost / Math.max(1, b[1].cells.length) - a[1].cost / Math.max(1, a[1].cells.length))
    for (const [id, entry] of order) {
      const chain = chainById.get(id)!
      committed.delete(id)
      rebuild()
      const sourceId = chain.a
      const better = route(chain, sourceId, chain.b, false, 1)
      if (better && better.cost < entry.cost - 0.05) commit(chain, sourceId, better)
      else { committed.set(id, entry); applyCommitted(chain, entry) }
    }
    for (let index = stillFailing.length - 1; index >= 0; index -= 1) {
      if (tryRoute(stillFailing[index]!) || ripUpAndReroute(stillFailing[index]!)) {
        failureReasons.delete(stillFailing[index]!.id)
        stillFailing.splice(index, 1)
      }
    }
  }
  // Ultime tentative : couloir élargi (un détour vaut mieux qu'un trait hors grille).
  for (let index = stillFailing.length - 1; index >= 0; index -= 1) {
    const chain = stillFailing[index]!
    const result = route(chain, chain.a, chain.b, true, 1, 2.2)
    if (result) { commit(chain, chain.a, result); failureReasons.delete(chain.id); stillFailing.splice(index, 1) }
  }
  for (const chain of stillFailing) fallbacks.push(chain.id)

  const chainCells = new Map<string, number[]>()
  for (const chain of graph.chains) {
    const entry = committed.get(chain.id)
    chainCells.set(chain.id, entry ? entry.cells : [nodeCell.get(chain.a)!, nodeCell.get(chain.b)!])
    if (!entry) {
      ports.set(portKey(chain.id, chain.a), -1)
      ports.set(portKey(chain.id, chain.b), -1)
    }
  }
  return { nodeCell, chainCells, ports, fallbacks, failureReasons }
}
