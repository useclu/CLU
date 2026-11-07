/**
 * Plan de réseau — ordre des lignes dans les faisceaux.
 *
 * Sur un tronçon partagé, les lignes sont côte à côte. Leur ordre (de gauche à
 * droite dans le sens du tronçon) est choisi pour éviter les croisements
 * inutiles : on suit deux lignes jusqu'à ce qu'elles se séparent ; celle qui
 * tourne le plus à gauche se place à gauche. Si elles ne se séparent pas
 * devant, on regarde derrière.
 */
import type { PlanChain, PlanGraph } from './graph'
import { edgeKey } from './graph'
import { portKey } from './octi'
import { DIR_X, DIR_Y } from './octi'

export interface LineTraversal {
  chain: PlanChain
  /** true : parcouru de `a` vers `b`. */
  forward: boolean
}

export interface PlanOrdering {
  /** Ordre gauche → droite des lignes de chaque tronçon, dans le sens a → b. */
  order: Map<string, string[]>
  /** Pour chaque ligne : ses parcours (tronc puis branches) en suite de tronçons. */
  traversals: Map<string, LineTraversal[][]>
}

/** Tronçon contenant l'arête physique (u, v). */
function chainEdgeIndex(graph: PlanGraph) {
  const index = new Map<string, { chain: PlanChain; position: number }>()
  for (const chain of graph.chains) {
    for (let position = 1; position < chain.nodes.length; position += 1) {
      index.set(edgeKey(chain.nodes[position - 1]!, chain.nodes[position]!), { chain, position })
    }
  }
  return index
}

export function lineTraversals(graph: PlanGraph) {
  const index = chainEdgeIndex(graph)
  const result = new Map<string, LineTraversal[][]>()
  for (const line of graph.lines.values()) {
    const all: LineTraversal[][] = []
    for (const path of line.paths) {
      const traversals: LineTraversal[] = []
      for (let i = 1; i < path.length; i += 1) {
        const u = path[i - 1]!
        const v = path[i]!
        const entry = index.get(edgeKey(u, v))
        if (!entry) continue
        const chain = entry.chain
        const forward = chain.nodes[entry.position - 1] === u
        const last = traversals[traversals.length - 1]
        if (last && last.chain.id === chain.id && last.forward === forward) continue
        traversals.push({ chain, forward })
      }
      if (traversals.length) all.push(traversals)
    }
    result.set(line.id, all)
  }
  return result
}

export function orderBundles(graph: PlanGraph, ports: Map<string, number>, traversals: Map<string, LineTraversal[][]>): PlanOrdering {
  // Successeurs d'une ligne : en arrivant au noeud `node` par le tronçon `chain`,
  // par quels tronçons repart-elle ?
  const continuations = new Map<string, Array<{ chain: PlanChain; forward: boolean }>>()
  const key = (lineId: string, chainId: string, node: string) => `${lineId}|${chainId}|${node}`
  for (const [lineId, paths] of traversals) {
    for (const path of paths) {
      for (let i = 0; i < path.length; i += 1) {
        const current = path[i]!
        const next = path[i + 1]
        const previous = path[i - 1]
        const endNode = current.forward ? current.chain.b : current.chain.a
        const startNode = current.forward ? current.chain.a : current.chain.b
        if (next) push(key(lineId, current.chain.id, endNode), next)
        if (previous) push(key(lineId, current.chain.id, startNode), { chain: previous.chain, forward: !previous.forward })
      }
    }
  }
  function push(k: string, value: { chain: PlanChain; forward: boolean }) {
    const list = continuations.get(k) ?? []
    if (!list.some(item => item.chain.id === value.chain.id && item.forward === value.forward)) list.push(value)
    continuations.set(k, list)
  }

  const portVector = (chainId: string, node: string) => {
    const port = ports.get(portKey(chainId, node))
    if (port === undefined || port < 0) return null
    return { x: DIR_X[port]!, y: DIR_Y[port]! }
  }
  /** Angle signé (gauche positif, écran) entre l'arrivée par `incoming` et le départ par `outgoing` au noeud. */
  const turnAngle = (incomingChain: string, outgoingChain: string, node: string) => {
    const inPort = portVector(incomingChain, node)
    const outPort = portVector(outgoingChain, node)
    if (!inPort || !outPort) return 0
    // Sens de marche à l'arrivée : opposé au port.
    const dx = -inPort.x
    const dy = -inPort.y
    const cross = dx * outPort.y - dy * outPort.x
    const dot = dx * outPort.x + dy * outPort.y
    return Math.atan2(-cross, dot)
  }

  /**
   * Compare deux lignes sur un tronçon orienté (de `from` vers `to`).
   * > 0 : `first` à gauche de `second`.
   */
  const compareAhead = (first: string, second: string, chain: PlanChain, forward: boolean, depth: number): number => {
    if (depth > 12) return 0
    const node = forward ? chain.b : chain.a
    const nextFirst = continuations.get(key(first, chain.id, node)) ?? []
    const nextSecond = continuations.get(key(second, chain.id, node)) ?? []
    if (!nextFirst.length || !nextSecond.length) return 0
    const shared = nextFirst.find(a => nextSecond.some(b => b.chain.id === a.chain.id && b.forward === a.forward))
    if (shared) return compareAhead(first, second, shared.chain, shared.forward, depth + 1)
    const angleFirst = Math.max(...nextFirst.map(item => turnAngle(chain.id, item.chain.id, node)))
    const angleSecond = Math.max(...nextSecond.map(item => turnAngle(chain.id, item.chain.id, node)))
    if (Math.abs(angleFirst - angleSecond) < 1e-6) return 0
    return angleFirst > angleSecond ? 1 : -1
  }

  const order = new Map<string, string[]>()
  for (const chain of graph.chains) {
    const lines = [...chain.lines].sort((a, b) => (graph.lines.get(a)?.rank ?? 0) - (graph.lines.get(b)?.rank ?? 0))
    if (lines.length < 2) { order.set(chain.id, lines); continue }
    const compare = (a: string, b: string) => {
      const ahead = compareAhead(a, b, chain, true, 0)
      if (ahead) return -ahead
      // Derrière : dans le sens b → a, gauche et droite s'inversent.
      const behind = compareAhead(a, b, chain, false, 0)
      if (behind) return behind
      return (graph.lines.get(a)?.rank ?? 0) - (graph.lines.get(b)?.rank ?? 0)
    }
    // Tri par insertion : le comparateur n'est pas toujours transitif.
    const sorted: string[] = []
    for (const line of lines) {
      let position = sorted.length
      while (position > 0 && compare(line, sorted[position - 1]!) < 0) position -= 1
      sorted.splice(position, 0, line)
    }
    order.set(chain.id, sorted)
  }
  return { order, traversals }
}
