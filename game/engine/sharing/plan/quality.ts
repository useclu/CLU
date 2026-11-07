/**
 * Plan de réseau — note de qualité d'un dessin (plus bas = meilleur).
 *
 * Sert à choisir automatiquement la meilleure variante : boucles et nœuds,
 * croisements hors des gares, sinuosité des tracés et noms mal placés.
 */
import type { PlanGeometry } from './geometry'
import type { PlanLabel } from './labels'

export interface PlanQuality {
  loops: number
  loopAt: Array<{ lineId: string; x: number; y: number }>
  crossings: number
  turning: number
  severeLabels: number
  labelCost: number
  score: number
}

function intersects(a: { x: number; y: number }, b: { x: number; y: number }, c: { x: number; y: number }, d: { x: number; y: number }) {
  const d1 = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)
  const d2 = (b.x - a.x) * (d.y - a.y) - (b.y - a.y) * (d.x - a.x)
  const d3 = (d.x - c.x) * (a.y - c.y) - (d.y - c.y) * (a.x - c.x)
  const d4 = (d.x - c.x) * (b.y - c.y) - (d.y - c.y) * (b.x - c.x)
  return d1 * d2 < 0 && d3 * d4 < 0
}

export function planQuality(geometry: PlanGeometry, labels: readonly PlanLabel[]): PlanQuality {
  let loops = 0
  const loopAt: PlanQuality['loopAt'] = []
  let turning = 0
  let length = 0
  for (const path of geometry.paths) {
    const points = path.points
    const cumulative: number[] = [0]
    const delta: number[] = [0]
    let previousAngle = Number.NaN
    for (let index = 1; index < points.length; index += 1) {
      const dx = points[index]!.x - points[index - 1]!.x
      const dy = points[index]!.y - points[index - 1]!.y
      cumulative.push(cumulative[index - 1]! + Math.hypot(dx, dy))
      const angle = Math.atan2(dy, dx)
      if (Number.isNaN(previousAngle)) delta.push(0)
      else {
        let d = angle - previousAngle
        while (d > Math.PI) d -= Math.PI * 2
        while (d < -Math.PI) d += Math.PI * 2
        delta.push(d)
        turning += Math.abs(d)
      }
      previousAngle = angle
    }
    length += cumulative[cumulative.length - 1]!
    // Boucle : rotation nette de plus de 250° sur moins de 220 px de tracé.
    let start = 0
    let accumulated = 0
    for (let index = 0; index < delta.length; index += 1) {
      accumulated += delta[index]!
      while (cumulative[index]! - cumulative[start]! > 220 * geometry.scale) { accumulated -= delta[start]!; start += 1 }
      if (Math.abs(accumulated) > 4.4) {
        const point = points[index]!
        // Les raccords cachés sous une pastille de grande gare ne se voient pas.
        const hidden = geometry.marks.some(mark => mark.kind !== 'stop' && Math.hypot(mark.center.x - point.x, mark.center.y - point.y) < 30 * geometry.scale)
        if (!hidden) {
          loops += 1
          loopAt.push({ lineId: path.lineId, x: Math.round(point.x), y: Math.round(point.y) })
        }
        accumulated = 0
        start = index + 1
      }
    }
  }

  // Croisements entre lignes différentes, loin de toute gare.
  const cell = 40
  const buckets = new Map<string, number[]>()
  const segments = geometry.segments
  segments.forEach((segment, index) => {
    const x0 = Math.floor(Math.min(segment.a.x, segment.b.x) / cell)
    const x1 = Math.floor(Math.max(segment.a.x, segment.b.x) / cell)
    const y0 = Math.floor(Math.min(segment.a.y, segment.b.y) / cell)
    const y1 = Math.floor(Math.max(segment.a.y, segment.b.y) / cell)
    for (let x = x0; x <= x1; x += 1) for (let y = y0; y <= y1; y += 1) {
      const key = `${x}:${y}`
      const list = buckets.get(key) ?? []
      list.push(index)
      buckets.set(key, list)
    }
  })
  const markCells = new Map<string, Array<{ x: number; y: number }>>()
  for (const mark of geometry.marks) {
    const key = `${Math.floor(mark.center.x / cell)}:${Math.floor(mark.center.y / cell)}`
    const list = markCells.get(key) ?? []
    list.push(mark.center)
    markCells.set(key, list)
  }
  const nearStation = (x: number, y: number) => {
    const cx = Math.floor(x / cell)
    const cy = Math.floor(y / cell)
    for (let ox = -1; ox <= 1; ox += 1) for (let oy = -1; oy <= 1; oy += 1) {
      for (const point of markCells.get(`${cx + ox}:${cy + oy}`) ?? []) if (Math.hypot(point.x - x, point.y - y) < 26 * geometry.scale) return true
    }
    return false
  }
  const seen = new Set<string>()
  let crossings = 0
  for (const list of buckets.values()) {
    for (let i = 0; i < list.length; i += 1) {
      for (let j = i + 1; j < list.length; j += 1) {
        const first = segments[list[i]!]!
        const second = segments[list[j]!]!
        if (first.lineId === second.lineId) continue
        if (!intersects(first.a, first.b, second.a, second.b)) continue
        const key = list[i]! < list[j]! ? `${list[i]}:${list[j]}` : `${list[j]}:${list[i]}`
        if (seen.has(key)) continue
        seen.add(key)
        if (nearStation((first.a.x + first.b.x) / 2, (first.a.y + first.b.y) / 2)) continue
        crossings += 1
      }
    }
  }
  // Deux lignes d'un même faisceau qui se croisent comptent deux fois (aller et retour) : on lisse.
  crossings = Math.round(crossings / 2)

  const severeLabels = labels.filter(label => label.cost >= 40).length + Math.max(0, geometry.marks.length - labels.length)
  const labelCost = labels.reduce((sum, label) => sum + Math.min(100, label.cost), 0)
  const turningPerK = turning / Math.max(1, length / 1000)
  const score = loops * 400 + crossings * 18 + severeLabels * 150 + labelCost + turningPerK * 25
  return { loops, loopAt, crossings, turning: +turningPerK.toFixed(2), severeLabels, labelCost: Math.round(labelCost), score: Math.round(score) }
}
