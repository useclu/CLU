/**
 * Plan de réseau — dessin Canvas 2D des lignes, gares et correspondances,
 * dans le style des grands plans régionaux (traits épais saturés, virages
 * arrondis, pastilles blanches cerclées de noir pour les correspondances).
 */
import { drawPlanBadge } from './badges'
import type { PlanGeometry, PlanStationMark } from './geometry'
import type { PlanLine } from './graph'
import type { PlanLabel, PlanLabelFont } from './labels'
import type { PlanPoint } from './warp'

export const PLAN_INK = '#1f262f'
export const PLAN_WATER = '#bfeafb'
export const PLAN_FOREST = '#e4f5d9'
export const PLAN_FRAME = '#46505b'

type Ctx = CanvasRenderingContext2D

function tracePolyline(ctx: Ctx, points: readonly PlanPoint[]) {
  ctx.beginPath()
  ctx.moveTo(points[0]!.x, points[0]!.y)
  for (let index = 1; index < points.length; index += 1) ctx.lineTo(points[index]!.x, points[index]!.y)
}

/** Lignes : un liseré blanc puis la couleur, ligne par ligne (les branches d'une même ligne se soudent). */
export function drawPlanLines(ctx: Ctx, geometry: PlanGeometry) {
  const { scale } = geometry
  const casing = 2.1 * scale
  ctx.save()
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  const groups: Array<{ lineId: string; paths: PlanGeometry['paths'] }> = []
  for (const path of geometry.paths) {
    const last = groups[groups.length - 1]
    if (last && last.lineId === path.lineId) last.paths.push(path)
    else {
      const existing = groups.find(group => group.lineId === path.lineId)
      if (existing) existing.paths.push(path)
      else groups.push({ lineId: path.lineId, paths: [path] })
    }
  }
  for (const group of groups) {
    for (const path of group.paths) {
      tracePolyline(ctx, path.points)
      ctx.strokeStyle = '#ffffff'
      ctx.lineWidth = path.width + casing * 2
      ctx.setLineDash([])
      ctx.stroke()
    }
    for (const path of group.paths) {
      tracePolyline(ctx, path.points)
      ctx.strokeStyle = path.color
      ctx.lineWidth = path.width
      if (path.dashed) {
        ctx.lineCap = 'butt'
        ctx.setLineDash([path.width * 1.8, path.width * 1.1])
      }
      ctx.stroke()
      ctx.setLineDash([])
      ctx.lineCap = 'round'
    }
  }
  ctx.restore()
}

/** Rayon de la pastille de correspondance. */
export function interchangeRadius(mark: PlanStationMark, scale: number) {
  const widest = Math.max(...mark.positions.map(item => item.width))
  return Math.max(4.8 * scale, Math.min(8.6 * scale, widest * 0.66))
}

export interface PlanMarkShape {
  center: PlanPoint
  /** Axe principal (unitaire). */
  axis: PlanPoint
  /** Demi-longueur le long de l'axe (hors arrondi). */
  along: number
  /** Demi-largeur perpendiculaire (hors arrondi). */
  across: number
  radius: number
}

/**
 * Forme de la pastille : une gélule qui couvre toutes les voies de la gare
 * (axe principal des positions), élargie en pavé arrondi si les voies ne sont
 * pas alignées.
 */
export function markShape(mark: PlanStationMark, scale: number): PlanMarkShape {
  const radius = mark.kind === 'stop' ? 0 : interchangeRadius(mark, scale)
  const points = dedupePoints(mark.positions.map(item => item.point))
  if (points.length <= 1) return { center: points[0] ?? mark.center, axis: { x: 1, y: 0 }, along: 0, across: 0, radius }
  // Axe parmi les quatre directions du plan : celui qui donne la gélule la plus fine.
  let best: { axis: PlanPoint; t0: number; t1: number; s0: number; s1: number; score: number } | null = null
  for (let k = 0; k < 4; k += 1) {
    const angle = k * Math.PI / 4
    const axis = { x: Math.cos(angle), y: Math.sin(angle) }
    const normal = { x: -axis.y, y: axis.x }
    let t0 = Infinity; let t1 = -Infinity; let s0 = Infinity; let s1 = -Infinity
    for (const point of points) {
      const t = point.x * axis.x + point.y * axis.y
      const s = point.x * normal.x + point.y * normal.y
      t0 = Math.min(t0, t); t1 = Math.max(t1, t); s0 = Math.min(s0, s); s1 = Math.max(s1, s)
    }
    const score = (t1 - t0) + (s1 - s0) * 3
    if (!best || score < best.score - 1e-6) best = { axis, t0, t1, s0, s1, score }
  }
  const { axis, t0, t1, s0, s1 } = best!
  const normal = { x: -axis.y, y: axis.x }
  const tm = (t0 + t1) / 2
  const sm = (s0 + s1) / 2
  const center = { x: axis.x * tm + normal.x * sm, y: axis.y * tm + normal.y * sm }
  const along = (t1 - t0) / 2
  const across = (s1 - s0) / 2
  // Voies en paquet compact : un rond qui les couvre toutes (taille bornée : au
  // delà, une gélule le long de l'axe principal reste plus lisible).
  if (along <= across * 1.25) {
    let far = 0
    for (const point of points) far = Math.max(far, Math.hypot(point.x - center.x, point.y - center.y))
    if (far <= radius * 1.6) return { center, axis, along: 0, across: 0, radius: radius + far }
    return { center, axis, along: Math.max(along, far * 0.7), across: 0, radius: radius + Math.min(across, radius * 1.1) }
  }
  if (across > radius * 1.1) return { center, axis, along, across: 0, radius: radius * 2.1 }
  // Sinon une gélule, épaissie juste assez pour couvrir l'écart latéral.
  return { center, axis, along, across: 0, radius: radius + across }
}

function traceMarkShape(ctx: Ctx, shape: PlanMarkShape, grow: number) {
  const { center, axis } = shape
  const r = shape.radius + grow
  const halfLength = shape.along + r
  const halfWidth = shape.across + r
  ctx.save()
  ctx.translate(center.x, center.y)
  ctx.rotate(Math.atan2(axis.y, axis.x))
  const x = -halfLength
  const y = -halfWidth
  const width = halfLength * 2
  const height = halfWidth * 2
  const corner = Math.min(r, halfLength, halfWidth)
  ctx.beginPath()
  ctx.moveTo(x + corner, y)
  ctx.arcTo(x + width, y, x + width, y + height, corner)
  ctx.arcTo(x + width, y + height, x, y + height, corner)
  ctx.arcTo(x, y + height, x, y, corner)
  ctx.arcTo(x, y, x + width, y, corner)
  ctx.closePath()
  ctx.restore()
}

function dedupePoints(points: readonly PlanPoint[]) {
  const result: PlanPoint[] = []
  for (const point of points) if (!result.some(other => Math.hypot(other.x - point.x, other.y - point.y) < 1.2)) result.push(point)
  return result
}

/** Contour approché d'une pastille (pour l'anticollision des noms). */
export function markBounds(mark: PlanStationMark, scale: number) {
  if (mark.kind === 'stop') {
    const radius = stopRadius(mark, scale) + 1.2 * scale
    let left = Infinity; let top = Infinity; let right = -Infinity; let bottom = -Infinity
    for (const item of mark.positions) {
      const half = Math.max(radius, item.width / 2)
      left = Math.min(left, item.point.x - half)
      right = Math.max(right, item.point.x + half)
      top = Math.min(top, item.point.y - half)
      bottom = Math.max(bottom, item.point.y + half)
    }
    return { left, top, right, bottom }
  }
  const shape = markShape(mark, scale)
  const r = shape.radius + 2 * scale
  const ex = Math.abs(shape.axis.x) * (shape.along + r) + Math.abs(shape.axis.y) * (shape.across + r)
  const ey = Math.abs(shape.axis.y) * (shape.along + r) + Math.abs(shape.axis.x) * (shape.across + r)
  return { left: shape.center.x - ex, right: shape.center.x + ex, top: shape.center.y - ey, bottom: shape.center.y + ey }
}

function stopRadius(mark: PlanStationMark, scale: number) {
  const width = mark.positions[0]?.width ?? 6 * scale
  return Math.max(2.5 * scale, width * 0.3)
}

export function drawTransferLinks(ctx: Ctx, geometry: PlanGeometry, markById: Map<string, PlanStationMark>) {
  const { scale } = geometry
  ctx.save()
  for (const link of geometry.transfers) {
    const a = markById.get(link.a)
    const b = markById.get(link.b)
    if (!a || !b) continue
    // Liaison à pied : pointillés ronds, comme une correspondance par la voie publique.
    ctx.beginPath()
    ctx.moveTo(a.center.x, a.center.y)
    ctx.lineTo(b.center.x, b.center.y)
    ctx.strokeStyle = PLAN_INK
    ctx.lineWidth = 2.3 * scale
    ctx.lineCap = 'round'
    ctx.setLineDash([0.01, 4.6 * scale])
    ctx.stroke()
  }
  ctx.restore()
}

export function drawStationMarks(ctx: Ctx, geometry: PlanGeometry) {
  const { scale } = geometry
  const outline = 2 * scale
  ctx.save()
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  // Arrêts simples : petit point blanc sur la ligne (cerclé de la couleur si la ligne est fine).
  for (const mark of geometry.marks) {
    if (mark.kind !== 'stop') continue
    for (const item of mark.positions) {
      const radius = stopRadius(mark, scale)
      if (radius * 2 > item.width * 0.78) {
        ctx.beginPath()
        ctx.arc(item.point.x, item.point.y, radius + 1.3 * scale, 0, Math.PI * 2)
        ctx.fillStyle = item.color
        ctx.fill()
      }
      ctx.beginPath()
      ctx.arc(item.point.x, item.point.y, radius, 0, Math.PI * 2)
      ctx.fillStyle = '#ffffff'
      ctx.fill()
    }
  }
  // Correspondances et terminus : pastille blanche cerclée d'encre.
  const shaped = geometry.marks.filter(mark => mark.kind !== 'stop').map(mark => ({ mark, shape: markShape(mark, scale) }))
  for (const { shape } of shaped) {
    traceMarkShape(ctx, shape, outline)
    ctx.fillStyle = PLAN_INK
    ctx.fill()
  }
  for (const { shape } of shaped) {
    traceMarkShape(ctx, shape, 0)
    ctx.fillStyle = '#ffffff'
    ctx.fill()
  }
  for (const { mark, shape } of shaped) {
    if (mark.kind !== 'terminus') continue
    ctx.beginPath()
    ctx.arc(shape.center.x, shape.center.y, shape.radius * 0.5, 0, Math.PI * 2)
    ctx.fillStyle = PLAN_INK
    ctx.fill()
  }
  ctx.restore()
}

/** Noms des gares (halo blanc discret) et indices des terminus. */
export function drawStationLabels(
  ctx: Ctx,
  labels: readonly PlanLabel[],
  font: PlanLabelFont,
  scale: number,
  lineById: Map<string, PlanLine>,
) {
  ctx.save()
  ctx.textBaseline = 'top'
  ctx.lineJoin = 'round'
  for (const label of labels) {
    if (!label.leader) continue
    ctx.beginPath()
    ctx.moveTo(label.leader[0].x, label.leader[0].y)
    ctx.lineTo(label.leader[1].x, label.leader[1].y)
    ctx.strokeStyle = 'rgba(31,38,47,.55)'
    ctx.lineWidth = Math.max(0.8, 0.9 * scale)
    ctx.stroke()
  }
  for (const label of labels) {
    const size = label.bold ? font.boldSize : font.size
    ctx.font = label.bold ? font.bold : font.regular
    ctx.textAlign = label.align
    const lineHeight = size * font.lineHeight
    label.lines.forEach((text, index) => {
      const y = label.anchor.y + index * lineHeight + size * 0.02
      ctx.strokeStyle = 'rgba(255,255,255,.92)'
      ctx.lineWidth = 3.2 * scale
      ctx.strokeText(text, label.anchor.x, y)
      ctx.fillStyle = PLAN_INK
      ctx.fillText(text, label.anchor.x, y)
    })
    if (label.badgeRow) {
      let x = label.badgeRow.x
      for (const badge of label.badges) {
        const line = lineById.get(badge.lineId)
        if (!line) continue
        drawPlanBadge(ctx, line, x, label.badgeRow.y, badge.height)
        x += badge.width + 2.4 * scale
      }
    }
  }
  ctx.restore()
}
