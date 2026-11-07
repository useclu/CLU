/**
 * Plan de réseau — placement des noms de gares.
 *
 * Chaque nom essaie huit positions autour de sa pastille (à droite, à gauche,
 * au-dessus, en dessous, en diagonale), sur une ou deux lignes (coupure aux
 * traits d'union ou aux espaces). Un nom ne recouvre jamais un autre nom, évite
 * les tracés et les pastilles, et reste dans le cadre. Les gares importantes
 * (correspondances, terminus) passent en premier ; une passe d'amélioration
 * déplace ensuite les noms qui gênent encore. Les terminus portent les
 * indices de leurs lignes sous le nom, comme sur les grands plans régionaux.
 */
import type { PlanGeometry, PlanStationMark } from './geometry'
import { markBounds } from './render'
import type { PlanPoint } from './warp'

export interface PlanLabelFont {
  regular: string
  bold: string
  size: number
  boldSize: number
  lineHeight: number
}

export interface PlanLabelBadge {
  lineId: string
  width: number
  height: number
}

export interface PlanLabel {
  nodeId: string
  lines: string[]
  bold: boolean
  /** Rectangle du bloc (texte + indices). */
  box: { left: number; top: number; right: number; bottom: number }
  align: 'left' | 'right' | 'center'
  /** Point d'ancrage du texte (x selon l'alignement, y = haut de la première ligne). */
  anchor: PlanPoint
  badges: PlanLabelBadge[]
  badgeRow: { x: number; y: number } | null
  cost: number
  position: number
  /** Nom déporté : petite amorce vers la gare. */
  leader: [PlanPoint, PlanPoint] | null
}

export interface PlanLabelOptions {
  frame: { left: number; top: number; right: number; bottom: number }
  scale: number
  font: PlanLabelFont
  measure: (text: string, font: string) => number
  badgeWidth: (lineId: string, height: number) => number
  /** Zones interdites supplémentaires (cartouches, légende…). */
  obstacles?: Array<{ left: number; top: number; right: number; bottom: number }>
}

type Box = { left: number; top: number; right: number; bottom: number }

/** Coupures candidates d'un nom (1, 2 ou 3 lignes). */
export function labelVariants(name: string): string[][] {
  const variants: string[][] = [[name]]
  const pieces = name.split(/(?<=-)|(?<= )/).filter(Boolean)
  if (pieces.length >= 2) {
    const splits: Array<{ parts: string[]; score: number }> = []
    for (let index = 1; index < pieces.length; index += 1) {
      const first = pieces.slice(0, index).join('').trim()
      const second = pieces.slice(index).join('').trim()
      // « Saint-Malo- » garde son trait d'union en fin de ligne, comme sur les plans.
      splits.push({ parts: [first.replace(/ $/, ''), second], score: Math.max(first.length, second.length) })
    }
    splits.sort((a, b) => a.score - b.score)
    for (const split of splits.slice(0, 2)) variants.push(split.parts)
    if (pieces.length >= 4 && name.length > 22) {
      let best: { parts: string[]; score: number } | null = null
      for (let i = 1; i < pieces.length - 1; i += 1) {
        for (let j = i + 1; j < pieces.length; j += 1) {
          const parts = [pieces.slice(0, i).join('').trim(), pieces.slice(i, j).join('').trim(), pieces.slice(j).join('').trim()]
          const score = Math.max(...parts.map(part => part.length))
          if (!best || score < best.score) best = { parts, score }
        }
      }
      if (best) variants.push(best.parts)
    }
  }
  return variants
}

function boxDistance(a: Box, b: Box) {
  const dx = Math.max(0, a.left - b.right, b.left - a.right)
  const dy = Math.max(0, a.top - b.bottom, b.top - a.bottom)
  return Math.hypot(dx, dy)
}

function overlaps(a: Box, b: Box) {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top
}

function segmentHitsBox(a: PlanPoint, b: PlanPoint, box: Box) {
  // Liang–Barsky.
  let t0 = 0
  let t1 = 1
  const dx = b.x - a.x
  const dy = b.y - a.y
  const checks: Array<[number, number]> = [[-dx, a.x - box.left], [dx, box.right - a.x], [-dy, a.y - box.top], [dy, box.bottom - a.y]]
  for (const [p, q] of checks) {
    if (Math.abs(p) < 1e-12) { if (q < 0) return false; continue }
    const r = q / p
    if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r }
    else { if (r < t0) return false; if (r < t1) t1 = r }
  }
  return true
}

class SpatialIndex<T> {
  private cells = new Map<string, T[]>()
  constructor(private size: number) {}
  private keys(box: Box) {
    const keys: string[] = []
    const x0 = Math.floor(box.left / this.size)
    const x1 = Math.floor(box.right / this.size)
    const y0 = Math.floor(box.top / this.size)
    const y1 = Math.floor(box.bottom / this.size)
    for (let x = x0; x <= x1; x += 1) for (let y = y0; y <= y1; y += 1) keys.push(`${x}:${y}`)
    return keys
  }
  insert(box: Box, item: T) {
    for (const key of this.keys(box)) {
      const list = this.cells.get(key) ?? []
      list.push(item)
      this.cells.set(key, list)
    }
  }
  remove(box: Box, item: T) {
    for (const key of this.keys(box)) {
      const list = this.cells.get(key)
      if (!list) continue
      const index = list.indexOf(item)
      if (index >= 0) list.splice(index, 1)
    }
  }
  query(box: Box) {
    const result = new Set<T>()
    for (const key of this.keys(box)) for (const item of this.cells.get(key) ?? []) result.add(item)
    return result
  }
}

interface Candidate {
  label: PlanLabel
  base: number
}

export function placeStationLabels(geometry: PlanGeometry, options: PlanLabelOptions): PlanLabel[] {
  const { scale, font } = options
  const gap = 3.2 * scale
  const marks = geometry.marks
  const markBoxes = new Map<string, Box>()
  for (const mark of marks) markBoxes.set(mark.nodeId, markBounds(mark, scale))

  // Index des obstacles fixes : tracés et pastilles.
  type Segment = PlanGeometry['segments'][number]
  const segmentIndex = new SpatialIndex<Segment>(60)
  for (const segment of geometry.segments) {
    const pad = segment.half + 1.5 * scale
    segmentIndex.insert({
      left: Math.min(segment.a.x, segment.b.x) - pad,
      right: Math.max(segment.a.x, segment.b.x) + pad,
      top: Math.min(segment.a.y, segment.b.y) - pad,
      bottom: Math.max(segment.a.y, segment.b.y) + pad,
    }, segment)
  }
  const markIndex = new SpatialIndex<PlanStationMark>(60)
  for (const mark of marks) markIndex.insert(markBoxes.get(mark.nodeId)!, mark)
  const labelIndex = new SpatialIndex<PlanLabel>(60)
  const obstacles = options.obstacles ?? []

  const isBold = (mark: PlanStationMark) => mark.terminusOf.length > 0 || mark.lineIds.length >= 3 || (mark.kind === 'interchange' && mark.importance >= 7)

  const buildCandidates = (mark: PlanStationMark, distance: number): Candidate[] => {
    const box = markBoxes.get(mark.nodeId)!
    const bold = isBold(mark)
    const fontSpec = bold ? font.bold : font.regular
    const size = bold ? font.boldSize : font.size
    const lineHeight = size * font.lineHeight
    const badges = [...new Set(mark.terminusOf)].sort().map(lineId => {
      const height = size * 1.18
      return { lineId, width: options.badgeWidth(lineId, height), height }
    })
    const badgeGap = 2.4 * scale
    const badgesWidth = badges.reduce((sum, badge) => sum + badge.width, 0) + badgeGap * Math.max(0, badges.length - 1)
    const badgeHeight = badges.length ? badges[0]!.height + 2.5 * scale : 0
    const result: Candidate[] = []
    const horizontal = Math.abs(mark.direction.x) > 0.85
    const vertical = Math.abs(mark.direction.y) > 0.85
    const variants = labelVariants(mark.name)
    variants.forEach((parts, variantIndex) => {
      const widths = parts.map(part => options.measure(part, fontSpec))
      const textWidth = Math.max(...widths)
      const width = Math.max(textWidth, badgesWidth)
      const height = parts.length * lineHeight + badgeHeight
      const cx = (box.left + box.right) / 2
      const cy = (box.top + box.bottom) / 2
      const d = distance
      // [position, gauche, haut, alignement, préférence]
      const spots: Array<[number, number, number, PlanLabel['align'], number]> = [
        [0, box.right + d, cy - height / 2, 'left', 0],
        [1, box.left - d - width, cy - height / 2, 'right', 0.35],
        [2, cx - width / 2, box.top - d - height, 'center', 0.55],
        [3, cx - width / 2, box.bottom + d, 'center', 0.6],
        [4, box.right + d * 0.6, box.top - d * 0.6 - height, 'left', 0.75],
        [5, box.right + d * 0.6, box.bottom + d * 0.6, 'left', 0.8],
        [6, box.left - d * 0.6 - width, box.top - d * 0.6 - height, 'right', 0.95],
        [7, box.left - d * 0.6 - width, box.bottom + d * 0.6, 'right', 1],
      ]
      for (const [position, left, top, align, preference] of spots) {
        let base = preference
        // Sur une ligne horizontale, le nom se met dessus / dessous ; sur une verticale, à côté.
        if (horizontal && (position === 0 || position === 1)) base += 1.4
        if (horizontal && (position === 2 || position === 3)) base -= 0.4
        if (vertical && (position === 2 || position === 3)) base += 1.2
        base += variantIndex === 0 ? 0 : 0.28 + 0.12 * variantIndex
        if (parts.length === 3) base += 0.4
        const blockBox = { left, top, right: left + width, bottom: top + height }
        const anchorX = align === 'left' ? left : align === 'right' ? left + width : left + width / 2
        const label: PlanLabel = {
          nodeId: mark.nodeId,
          lines: parts,
          bold,
          box: blockBox,
          align,
          anchor: { x: anchorX, y: top },
          badges,
          badgeRow: badges.length ? { x: align === 'left' ? left : align === 'right' ? left + width - badgesWidth : left + (width - badgesWidth) / 2, y: top + parts.length * lineHeight + 2 * scale } : null,
          cost: 0,
          position,
          leader: null,
        }
        if (distance > gap * 1.5) {
          const target = { x: Math.max(box.left, Math.min(box.right, anchorX)), y: Math.max(box.top, Math.min(box.bottom, top + height / 2)) }
          const start = { x: Math.max(left, Math.min(left + width, target.x)), y: Math.max(top, Math.min(top + height, target.y)) }
          label.leader = [start, target]
          base += 1.2
        }
        result.push({ label, base })
      }
    })
    return result
  }

  const tight = (box: Box): Box => ({ left: box.left + 0.5, top: box.top + 1, right: box.right - 0.5, bottom: box.bottom - 1 })
  const fixedCost = (mark: PlanStationMark, label: PlanLabel) => {
    const box = tight(label.box)
    const frame = options.frame
    if (box.left < frame.left || box.right > frame.right || box.top < frame.top || box.bottom > frame.bottom) return Infinity
    let cost = 0
    for (const obstacle of obstacles) if (overlaps(box, obstacle)) return Infinity
    for (const segment of segmentIndex.query(box)) {
      const pad = segment.half + 1.2 * scale
      const grown = { left: box.left - pad, right: box.right + pad, top: box.top - pad, bottom: box.bottom + pad }
      if (segmentHitsBox(segment.a, segment.b, grown)) cost += mark.lineIds.includes(segment.lineId) ? 6 : 10
    }
    for (const other of markIndex.query(box)) {
      if (other.nodeId === mark.nodeId) continue
      if (overlaps(box, markBoxes.get(other.nodeId)!)) cost += 12
    }
    if (overlaps(box, markBoxes.get(mark.nodeId)!)) cost += 12
    // Ambiguïté : le nom ne doit pas sembler appartenir à une gare voisine.
    const own = boxDistance(label.box, markBoxes.get(mark.nodeId)!)
    const reach = { left: label.box.left - 40 * scale, top: label.box.top - 40 * scale, right: label.box.right + 40 * scale, bottom: label.box.bottom + 40 * scale }
    for (const other of markIndex.query(reach)) {
      if (other.nodeId === mark.nodeId) continue
      const distance = boxDistance(label.box, markBoxes.get(other.nodeId)!)
      if (distance < own - 1) cost += distance < own * 0.6 ? 9 : 4
    }
    return cost
  }
  const labelConflict = (label: PlanLabel, ignore?: PlanLabel) => {
    let count = 0
    const box = label.box
    for (const other of labelIndex.query(box)) {
      if (other === ignore || other.nodeId === label.nodeId) continue
      const pad = 1.6 * scale
      if (overlaps({ left: box.left - pad, top: box.top - pad, right: box.right + pad, bottom: box.bottom + pad }, other.box)) count += 1
    }
    return count
  }

  const candidates = new Map<string, Candidate[]>()
  for (const mark of marks) {
    const list = buildCandidates(mark, gap)
    for (const candidate of list) candidate.base += fixedCost(mark, candidate.label)
    candidates.set(mark.nodeId, list.filter(candidate => Number.isFinite(candidate.base)))
  }

  // Ordre : importance, puis les plus contraintes d'abord.
  const freeCount = (mark: PlanStationMark) => (candidates.get(mark.nodeId) ?? []).filter(candidate => candidate.base < 2).length
  const order = [...marks].sort((a, b) => (b.importance - a.importance) || (freeCount(a) - freeCount(b)))
  const placed = new Map<string, PlanLabel>()
  const markById = new Map(marks.map(mark => [mark.nodeId, mark]))

  // Cohérence : deux gares voisines sur une même direction préfèrent le même côté.
  const neighbourBonus = (mark: PlanStationMark, label: PlanLabel) => {
    let bonus = 0
    const reach = 120 * scale
    for (const other of placed.values()) {
      const otherMark = markById.get(other.nodeId)!
      const dx = otherMark.center.x - mark.center.x
      const dy = otherMark.center.y - mark.center.y
      if (Math.abs(dx) > reach || Math.abs(dy) > reach) continue
      const sameAxis = Math.abs(mark.direction.x * otherMark.direction.x + mark.direction.y * otherMark.direction.y) > 0.95
      if (!sameAxis || !mark.lineIds.some(id => otherMark.lineIds.includes(id))) continue
      if (other.position === label.position) bonus -= 0.35
    }
    return bonus
  }

  const choose = (mark: PlanStationMark, extra = false): PlanLabel | null => {
    let list = candidates.get(mark.nodeId) ?? []
    if (extra) {
      const far = buildCandidates(mark, gap * 3.2)
      for (const candidate of far) candidate.base += fixedCost(mark, candidate.label)
      list = [...list, ...far.filter(candidate => Number.isFinite(candidate.base))]
    }
    let best: Candidate | null = null
    let bestCost = Infinity
    for (const candidate of list) {
      const conflicts = labelConflict(candidate.label)
      const cost = candidate.base + conflicts * 60 + neighbourBonus(mark, candidate.label)
      if (cost < bestCost) { bestCost = cost; best = candidate }
    }
    if (!best) return null
    best.label.cost = bestCost
    return best.label
  }

  for (const mark of order) {
    let label = choose(mark)
    if (label && label.cost >= 40) {
      const alternative = choose(mark, true)
      if (alternative && alternative.cost < label.cost) label = alternative
    }
    if (!label) continue
    placed.set(mark.nodeId, label)
    labelIndex.insert(label.box, label)
  }

  // Passes d'amélioration : chaque nom gênant cherche une meilleure place.
  for (let pass = 0; pass < 4; pass += 1) {
    let improved = 0
    for (const mark of order) {
      const current = placed.get(mark.nodeId)
      if (!current) continue
      labelIndex.remove(current.box, current)
      const currentCost = (candidates.get(mark.nodeId) ?? []).find(candidate => candidate.label === current)?.base
      const before = (currentCost ?? current.cost) + labelConflict(current) * 60
      const alternative = choose(mark, before >= 40)
      if (alternative && alternative.cost < before - 0.05) {
        placed.set(mark.nodeId, alternative)
        labelIndex.insert(alternative.box, alternative)
        improved += 1
      }
      else labelIndex.insert(current.box, current)
    }
    if (!improved) break
  }

  // Derniers recours : un nom sans place libre près de sa gare est déporté un
  // peu plus loin, relié à elle par une fine amorce (jamais par-dessus un nom).
  for (const mark of order) {
    const current = placed.get(mark.nodeId)
    if (!current) continue
    labelIndex.remove(current.box, current)
    const conflicts = labelConflict(current)
    const before = current.cost + conflicts * 60
    if (before < 40) { labelIndex.insert(current.box, current); continue }
    let best: PlanLabel | null = null
    let bestCost = Infinity
    for (const factor of [5, 7.5, 10.5, 14]) {
      for (const candidate of buildCandidates(mark, gap * factor)) {
        const cost = candidate.base + factor * 0.6 + fixedCost(mark, candidate.label)
        if (!Number.isFinite(cost) || cost >= bestCost || labelConflict(candidate.label) > 0) continue
        bestCost = cost
        best = candidate.label
      }
      if (best && bestCost < 20) break
    }
    if (best && bestCost < Math.min(before, 58)) {
      best.cost = bestCost
      placed.set(mark.nodeId, best)
      labelIndex.insert(best.box, best)
    }
    else labelIndex.insert(current.box, current)
  }
  return [...placed.values()]
}
