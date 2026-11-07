/**
 * Plan de réseau — fond schématique (mer, fleuves, forêts).
 *
 * Les éléments du fond sont en lon/lat. Ils suivent la même déformation que les
 * gares : chaque point est déplacé comme les gares qui l'entourent (moyenne
 * pondérée par l'inverse du carré des distances), puis lissé. Les fleuves
 * deviennent de larges rubans bleu pâle, les forêts des aplats vert pâle,
 * comme sur les plans régionaux.
 */
import { isVirtualNode } from './hubs'
import type { PlanLayout } from './layout'
import { PLAN_FOREST, PLAN_WATER } from './render'
import type { PlanPoint } from './warp'

export type LonLat = [number, number]

export interface PlanBackgroundFeatures {
  /** Polygones d'eau (mer, lacs, larges fleuves) : anneaux lon/lat. */
  water: LonLat[][][]
  /** Cours d'eau linéaires ; `weight` 1 = fleuve, 0.6 = rivière, 0.4 = canal. */
  rivers: Array<{ points: LonLat[]; weight: number; name?: string }>
  /** Forêts et grands parcs. */
  woods: LonLat[][][]
}

export function createPlanBackgroundTransform(layout: PlanLayout) {
  const anchors: Array<{ g: PlanPoint; d: PlanPoint }> = []
  for (const [id, node] of layout.graph.nodes) {
    if (isVirtualNode(node)) continue
    const final = layout.positions.get(id)
    if (!final) continue
    const g = layout.mapGeographic(node.longitude, node.latitude)
    anchors.push({ g, d: { x: final.x - g.x, y: final.y - g.y } })
  }
  // Transformation affine globale (moindres carrés) : sert loin des gares.
  let sx = 0; let sy = 0; let px = 0; let py = 0
  for (const anchor of anchors) { sx += anchor.g.x; sy += anchor.g.y; px += anchor.g.x + anchor.d.x; py += anchor.g.y + anchor.d.y }
  const n = Math.max(1, anchors.length)
  const mgx = sx / n; const mgy = sy / n; const mpx = px / n; const mpy = py / n
  let sgg = 0; let sgp = 0
  for (const anchor of anchors) {
    const gx = anchor.g.x - mgx; const gy = anchor.g.y - mgy
    const qx = anchor.g.x + anchor.d.x - mpx; const qy = anchor.g.y + anchor.d.y - mpy
    sgg += gx * gx + gy * gy
    sgp += gx * qx + gy * qy
  }
  const globalScale = sgg > 0 ? sgp / sgg : 1
  const cell = Math.max(40, layout.grid.cell * 2)
  const buckets = new Map<string, number[]>()
  anchors.forEach((anchor, index) => {
    const key = `${Math.floor(anchor.g.x / cell)}:${Math.floor(anchor.g.y / cell)}`
    const list = buckets.get(key) ?? []
    list.push(index)
    buckets.set(key, list)
  })
  const softening = layout.grid.cell * 1.2
  return (longitude: number, latitude: number): PlanPoint => {
    const q = layout.mapGeographic(longitude, latitude)
    const cx = Math.floor(q.x / cell)
    const cy = Math.floor(q.y / cell)
    let wx = 0; let wy = 0; let total = 0
    let radius = 1
    let found = 0
    while (found < 6 && radius <= 6) {
      found = 0; wx = 0; wy = 0; total = 0
      for (let ox = -radius; ox <= radius; ox += 1) {
        for (let oy = -radius; oy <= radius; oy += 1) {
          for (const index of buckets.get(`${cx + ox}:${cy + oy}`) ?? []) {
            const anchor = anchors[index]!
            const d2 = (anchor.g.x - q.x) ** 2 + (anchor.g.y - q.y) ** 2
            const w = 1 / (d2 + softening * softening)
            wx += anchor.d.x * w; wy += anchor.d.y * w; total += w
            found += 1
          }
        }
      }
      radius += 1
    }
    const affine = { x: mpx + (q.x - mgx) * globalScale - q.x, y: mpy + (q.y - mgy) * globalScale - q.y }
    // Loin de toute gare, la transformation globale reprend la main.
    const farWeight = 1 / ((cell * 4) ** 2)
    wx += affine.x * farWeight; wy += affine.y * farWeight; total += farWeight
    return { x: q.x + wx / total, y: q.y + wy / total }
  }
}

function chaikin(points: PlanPoint[], closed: boolean, iterations = 2) {
  let current = points
  for (let iteration = 0; iteration < iterations; iteration += 1) {
    if (current.length < 3) return current
    const next: PlanPoint[] = []
    const count = closed ? current.length : current.length - 1
    if (!closed) next.push(current[0]!)
    for (let index = 0; index < count; index += 1) {
      const a = current[index]!
      const b = current[(index + 1) % current.length]!
      next.push({ x: a.x * 0.75 + b.x * 0.25, y: a.y * 0.75 + b.y * 0.25 })
      next.push({ x: a.x * 0.25 + b.x * 0.75, y: a.y * 0.25 + b.y * 0.75 })
    }
    if (!closed) next.push(current[current.length - 1]!)
    current = next
  }
  return current
}

function simplify(points: PlanPoint[], tolerance: number) {
  if (points.length <= 2) return points
  const result: PlanPoint[] = [points[0]!]
  let last = points[0]!
  for (let index = 1; index < points.length - 1; index += 1) {
    const point = points[index]!
    if (Math.hypot(point.x - last.x, point.y - last.y) >= tolerance) { result.push(point); last = point }
  }
  result.push(points[points.length - 1]!)
  return result
}

/** Découpe les longs segments lon/lat (≈ 600 m) pour qu'ils suivent la déformation. */
function densify(points: readonly LonLat[], closed: boolean, step = 0.006): LonLat[] {
  const result: LonLat[] = []
  const count = closed ? points.length : points.length - 1
  for (let index = 0; index < count; index += 1) {
    const a = points[index]!
    const b = points[(index + 1) % points.length]!
    result.push(a)
    const pieces = Math.min(400, Math.floor(Math.hypot(b[0] - a[0], b[1] - a[1]) / step))
    for (let piece = 1; piece < pieces; piece += 1) {
      const t = piece / pieces
      result.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])
    }
  }
  if (!closed && points.length) result.push(points[points.length - 1]!)
  return result
}

function ringArea(points: PlanPoint[]) {
  let area = 0
  for (let index = 0; index < points.length; index += 1) {
    const a = points[index]!
    const b = points[(index + 1) % points.length]!
    area += a.x * b.y - b.x * a.y
  }
  return Math.abs(area / 2)
}

function geoLengthKm(points: readonly LonLat[]) {
  let total = 0
  for (let index = 1; index < points.length; index += 1) {
    const a = points[index - 1]!
    const b = points[index]!
    const kx = 111.32 * Math.cos(((a[1] + b[1]) / 2) * Math.PI / 180)
    total += Math.hypot((b[0] - a[0]) * kx, (b[1] - a[1]) * 110.57)
  }
  return total
}

/**
 * Seuls les grands éléments restent, comme sur un plan régional : la mer, les
 * grands lacs, les fleuves et rivières principaux (classés par longueur) et les
 * massifs forestiers.
 */
export function drawPlanBackground(
  ctx: CanvasRenderingContext2D,
  features: PlanBackgroundFeatures,
  transform: (longitude: number, latitude: number) => PlanPoint,
  scale: number,
) {
  const tolerance = 2.2 * scale
  ctx.save()
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  // Chaque polygone est rempli séparément : les morceaux de tuiles voisines se
  // recouvrent légèrement et un remplissage pair-impair commun y percerait des trous.
  const fillPolygons = (polygons: LonLat[][][], color: string, minArea: number) => {
    ctx.fillStyle = color
    for (const polygon of polygons) {
      const outer = polygon[0]
      if (!outer || outer.length < 4) continue
      const rings: PlanPoint[][] = []
      for (const ring of polygon) {
        if (ring.length < 4) continue
        const projected = simplify(densify(ring, true).map(([lon, lat]) => transform(lon, lat)), tolerance)
        if (projected.length >= 3) rings.push(chaikin(projected, true, 1))
      }
      if (!rings.length || ringArea(rings[0]!) < minArea) continue
      ctx.beginPath()
      for (const ring of rings) {
        ctx.moveTo(ring[0]!.x, ring[0]!.y)
        for (let index = 1; index < ring.length; index += 1) ctx.lineTo(ring[index]!.x, ring[index]!.y)
        ctx.closePath()
      }
      try { ctx.fill('evenodd') } catch { ctx.fill() }
    }
  }
  fillPolygons(features.woods, PLAN_FOREST, 7000 * scale * scale)
  fillPolygons(features.water, PLAN_WATER, 1800 * scale * scale)

  // Cours d'eau : regroupés par nom, classés par longueur réelle.
  const groups = new Map<string, { points: LonLat[][]; length: number; weight: number }>()
  features.rivers.forEach((river, index) => {
    if (river.points.length < 2) return
    const key = river.name ? river.name.toLowerCase() : `#${index}`
    const group = groups.get(key) ?? { points: [], length: 0, weight: 0 }
    group.points.push(river.points)
    group.length += geoLengthKm(river.points)
    group.weight = Math.max(group.weight, river.weight)
    groups.set(key, group)
  })
  const ranked = [...groups.entries()].filter(([key]) => !key.startsWith('#')).sort((a, b) => b[1].length - a[1].length)
  const longest = ranked[0]?.[1].length ?? 0
  const kept = ranked.filter(([, group], index) => index < 7 && group.length >= Math.max(12, longest * 0.18))
  kept.forEach(([, group], rank) => {
    const width = (rank === 0 ? 13 : rank <= 2 ? 10 : 7.5) * scale * (group.weight < 0.5 ? 0.7 : 1)
    ctx.strokeStyle = PLAN_WATER
    ctx.lineWidth = width
    for (const line of group.points) {
      const projected = simplify(densify(line, false).map(([lon, lat]) => transform(lon, lat)), tolerance * 1.5)
      if (projected.length < 2) continue
      const smooth = chaikin(projected, false, 2)
      ctx.beginPath()
      ctx.moveTo(smooth[0]!.x, smooth[0]!.y)
      for (let index = 1; index < smooth.length; index += 1) ctx.lineTo(smooth[index]!.x, smooth[index]!.y)
      ctx.stroke()
    }
  })
  ctx.restore()
}
