/**
 * Plan de réseau — projection et agrandissement du centre.
 *
 * Comme le plan régional d'Île-de-France agrandit Paris, on égalise la densité
 * de gares autour du centre du réseau : la distance au centre est remplacée par
 * une fonction croissante de la part des gares situées plus près. Le centre
 * dense s'ouvre, la grande couronne se resserre, sans jamais inverser l'ordre
 * des distances (aucune gare ne « saute » par-dessus une autre).
 */

export interface PlanPoint { x: number; y: number }

export interface PlanProjection {
  latitude0: number
  longitude0: number
  /** lon/lat → km (x vers l'est, y vers le sud). */
  toKm: (longitude: number, latitude: number) => PlanPoint
  /** km → plan déformé (sans unité, rayon max ≈ 1). */
  warp: (point: PlanPoint) => PlanPoint
  center: PlanPoint
  radius: number
}

export function createPlanProjection(
  points: ReadonlyArray<{ longitude: number; latitude: number; weight?: number }>,
  options: {
    strength?: number
    exponent?: number
    edges?: ReadonlyArray<readonly [number, number]>
    radialSpacing?: number
    /**
     * Loupes appliquées APRÈS l'égalisation radiale (sinon celle-ci les annule) :
     * centre en lon/lat, rayon et intensité en unités du plan déformé (rayon total ≈ 1).
     */
    lenses?: ReadonlyArray<{ longitude: number; latitude: number; radius: number; magnitude: number }>
    autoLenses?: boolean
  } = {},
): PlanProjection {
  const latitude0 = points.reduce((sum, point) => sum + point.latitude, 0) / Math.max(1, points.length)
  const longitude0 = points.reduce((sum, point) => sum + point.longitude, 0) / Math.max(1, points.length)
  const kmPerLon = 111.32 * Math.cos(latitude0 * Math.PI / 180)
  const kmPerLat = 110.57
  const toKm = (longitude: number, latitude: number) => ({ x: (longitude - longitude0) * kmPerLon, y: -(latitude - latitude0) * kmPerLat })
  const km = points.map(point => ({ ...toKm(point.longitude, point.latitude), weight: point.weight ?? 1 }))

  // Centre : la gare qui a le plus de voisines à moins de 3 km, puis la moyenne de ces voisines.
  let best = km[0] ?? { x: 0, y: 0, weight: 1 }
  let bestScore = -1
  for (const point of km) {
    let score = 0
    for (const other of km) {
      const d = Math.hypot(point.x - other.x, point.y - other.y)
      if (d < 3) score += other.weight * (1 - d / 3)
    }
    if (score > bestScore) { bestScore = score; best = point }
  }
  let cx = 0
  let cy = 0
  let total = 0
  for (const point of km) {
    const d = Math.hypot(point.x - best.x, point.y - best.y)
    if (d > 3) continue
    cx += point.x * point.weight; cy += point.y * point.weight; total += point.weight
  }
  const center = total > 0 ? { x: cx / total, y: cy / total } : { x: best.x, y: best.y }

  // Loupes secondaires : une ville éloignée du centre (bord de mer, sous-préfecture)
  // dont les gares sont serrées reçoit sa propre loupe, avant la déformation
  // générale. La fonction reste monotone : aucune gare ne passe derrière une autre.
  const foci: Array<{ x: number; y: number; radius: number; magnitude: number }> = []
  const density = km.map(point => {
    let count = 0
    for (const other of km) if (Math.hypot(point.x - other.x, point.y - other.y) < 3) count += 1
    return count
  })
  const order = km.map((_, index) => index).sort((a, b) => density[b]! - density[a]!)
  for (const index of order) {
    const point = km[index]!
    if (density[index]! < 6) break
    if (Math.hypot(point.x - center.x, point.y - center.y) < 12) continue
    if (foci.some(focus => Math.hypot(point.x - focus.x, point.y - focus.y) < 10)) continue
    let sx = 0; let sy = 0; let n = 0
    for (const other of km) if (Math.hypot(point.x - other.x, point.y - other.y) < 3.5) { sx += other.x; sy += other.y; n += 1 }
    foci.push({ x: sx / n, y: sy / n, radius: 5, magnitude: Math.min(3.2, 0.45 * (density[index]! - 3)) })
    if (foci.length >= 6) break
  }
  const magnify = (point: PlanPoint) => {
    let x = point.x
    let y = point.y
    for (const focus of foci) {
      const dx = x - focus.x
      const dy = y - focus.y
      const r2 = (dx * dx + dy * dy) / (focus.radius * focus.radius)
      const factor = 1 + focus.magnitude * Math.exp(-r2)
      x = focus.x + dx * factor
      y = focus.y + dy * factor
    }
    return { x, y }
  }

  // Fonction de répartition (pondérée) des distances au centre : une gare de
  // correspondance compte davantage, elle demande plus de place sur le plan.
  const magnified = km.map(point => magnify(point))
  const weighted = magnified.map((point, index) => ({ r: Math.hypot(point.x - center.x, point.y - center.y), w: km[index]!.weight })).sort((a, b) => a.r - b.r)
  const radii = weighted.map(item => item.r)
  const cumulative: number[] = []
  let running = 0
  for (const item of weighted) { running += item.w; cumulative.push(running) }
  const totalWeight = Math.max(1e-9, running)
  const radius = Math.max(1, radii[radii.length - 1] ?? 1)
  const strength = options.strength ?? 0.92
  const exponent = options.exponent ?? 0.34
  const cdf = (r: number) => {
    if (!radii.length) return r / radius
    if (r <= 0) return 0
    if (r >= radius) return 1
    // Interpolation linéaire entre rangs, plus un léger lissage pour les gares isolées.
    let low = 0
    let high = radii.length - 1
    while (low < high) {
      const mid = (low + high) >> 1
      if (radii[mid]! < r) low = mid + 1
      else high = mid
    }
    const index = low
    const previous = index > 0 ? radii[index - 1]! : 0
    const current = radii[index]!
    const span = Math.max(1e-9, current - previous)
    const below = index > 0 ? cumulative[index - 1]! : 0
    const fraction = (below + weighted[index]!.w * Math.min(1, Math.max(0, (r - previous) / span))) / totalWeight
    return Math.min(1, fraction)
  }
  const radial = (r: number) => {
    const t = Math.min(1, r / radius)
    // sqrt(cdf) répartit les gares uniformément sur un disque ; on mélange avec
    // la distance réelle pour garder une géographie reconnaissable.
    // Un exposant < 0,5 donne plus de place au centre (maillé, en 2D) qu'aux
    // branches de grande couronne (quelques lignes radiales).
    const equalized = Math.pow(cdf(r), exponent)
    const geographic = Math.pow(t, 0.6)
    return strength * equalized + (1 - strength) * geographic + (r > radius ? (r - radius) / radius * 0.4 : 0)
  }
  // Calendrier radial : le long de chaque ligne, deux gares consécutives
  // gardent un écart radial minimal (proportionnel à la part radiale du
  // tronçon). Les branches de grande couronne ne sont plus écrasées par
  // l'agrandissement du centre. La fonction obtenue reste croissante.
  const stationRadius = magnified.map(point => Math.hypot(point.x - center.x, point.y - center.y))
  const scheduled = stationRadius.map(r => radial(r))
  const spacing = options.radialSpacing ?? 0.034
  if (options.edges?.length) {
    const neighbours = km.map(() => [] as number[])
    for (const [a, b] of options.edges) {
      if (a === b || !neighbours[a] || !neighbours[b]) continue
      neighbours[a]!.push(b); neighbours[b]!.push(a)
    }
    const sorted = stationRadius.map((_, index) => index).sort((a, b) => stationRadius[a]! - stationRadius[b]!)
    let previous = 0
    for (const j of sorted) {
      let value = Math.max(scheduled[j]!, previous)
      for (const u of neighbours[j]!) {
        if (stationRadius[u]! > stationRadius[j]! || (stationRadius[u] === stationRadius[j] && u > j)) continue
        const length = Math.hypot(magnified[j]!.x - magnified[u]!.x, magnified[j]!.y - magnified[u]!.y)
        if (length < 1e-9) continue
        const radialShare = (stationRadius[j]! - stationRadius[u]!) / length
        value = Math.max(value, scheduled[u]! + spacing * radialShare)
      }
      scheduled[j] = value
      previous = value
    }
  }
  const knots = stationRadius.map((r, index) => ({ r, value: scheduled[index]! })).sort((a, b) => a.r - b.r)
  const radialScheduled = (r: number) => {
    if (!knots.length) return radial(r)
    if (r <= knots[0]!.r) return knots[0]!.r > 1e-9 ? knots[0]!.value * r / knots[0]!.r : knots[0]!.value
    const last = knots[knots.length - 1]!
    if (r >= last.r) return last.value + (radial(r) - radial(last.r))
    let low = 0
    let high = knots.length - 1
    while (high - low > 1) {
      const mid = (low + high) >> 1
      if (knots[mid]!.r <= r) low = mid
      else high = mid
    }
    const a = knots[low]!
    const b = knots[high]!
    const t = b.r > a.r ? (r - a.r) / (b.r - a.r) : 0
    return a.value + (b.value - a.value) * t
  }

  const baseWarp = (input: PlanPoint) => {
    const point = magnify(input)
    const dx = point.x - center.x
    const dy = point.y - center.y
    const r = Math.hypot(dx, dy)
    if (r < 1e-9) return { x: 0, y: 0 }
    const scaled = radialScheduled(r)
    return { x: dx / r * scaled, y: dy / r * scaled }
  }
  // Loupes locales (grappes de gares, noms difficiles à poser). Intensité bornée
  // à 2 : au-delà la loupe replierait le plan sur lui-même.
  const lenses = (options.lenses ?? []).map(lens => ({ ...baseWarp(toKm(lens.longitude, lens.latitude)), radius: lens.radius, magnitude: Math.min(1.9, lens.magnitude) }))
  // Les grappes secondaires (ville de bord de mer, sous-préfecture) reçoivent en
  // plus une loupe après l'égalisation radiale, qui sinon les écraserait.
  if (options.autoLenses !== false) {
    for (const focus of foci) {
      const centerPoint = baseWarp({ x: focus.x, y: focus.y })
      let far = 0
      let count = 0
      for (const point of km) {
        if (Math.hypot(point.x - focus.x, point.y - focus.y) > 3.5) continue
        const warped = baseWarp(point)
        far = Math.max(far, Math.hypot(warped.x - centerPoint.x, warped.y - centerPoint.y))
        count += 1
      }
      if (count < 5 || far <= 0) continue
      lenses.push({ ...centerPoint, radius: Math.max(0.03, far * 1.5), magnitude: Math.min(1.6, 0.22 * (count - 2)) })
    }
  }
  const warp = (input: PlanPoint) => {
    let { x, y } = baseWarp(input)
    for (const lens of lenses) {
      const dx = x - lens.x
      const dy = y - lens.y
      const factor = 1 + lens.magnitude * Math.exp(-(dx * dx + dy * dy) / (lens.radius * lens.radius))
      x = lens.x + dx * factor
      y = lens.y + dy * factor
    }
    return { x, y }
  }
  return { latitude0, longitude0, toKm, warp, center, radius }
}

/** Ajuste un nuage de points dans un cadre (échelle uniforme, centré). */
export function fitToFrame(
  points: ReadonlyMap<string, PlanPoint>,
  frame: { left: number; top: number; right: number; bottom: number },
) {
  let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity
  for (const point of points.values()) {
    minX = Math.min(minX, point.x); maxX = Math.max(maxX, point.x)
    minY = Math.min(minY, point.y); maxY = Math.max(maxY, point.y)
  }
  if (!Number.isFinite(minX)) { minX = -1; maxX = 1; minY = -1; maxY = 1 }
  const width = Math.max(1e-6, maxX - minX)
  const height = Math.max(1e-6, maxY - minY)
  const frameWidth = frame.right - frame.left
  const frameHeight = frame.bottom - frame.top
  const scale = Math.min(frameWidth / width, frameHeight / height)
  const offsetX = frame.left + (frameWidth - width * scale) / 2
  const offsetY = frame.top + (frameHeight - height * scale) / 2
  const map = (point: PlanPoint) => ({ x: offsetX + (point.x - minX) * scale, y: offsetY + (point.y - minY) * scale })
  const result = new Map<string, PlanPoint>()
  for (const [id, point] of points) result.set(id, map(point))
  return { points: result, map, scale }
}

/**
 * Écarte les gares trop proches (après déformation) sans changer l'allure
 * générale : répulsion locale + rappel vers la position d'origine.
 */
export function spreadPoints(
  points: Map<string, PlanPoint>,
  minDistance: number,
  frame: { left: number; top: number; right: number; bottom: number },
  iterations = 60,
) {
  const ids = [...points.keys()]
  const origin = new Map(ids.map(id => [id, { ...points.get(id)! }]))
  const current = new Map(ids.map(id => [id, { ...points.get(id)! }]))
  const cell = minDistance
  for (let iteration = 0; iteration < iterations; iteration += 1) {
    const buckets = new Map<string, string[]>()
    for (const id of ids) {
      const point = current.get(id)!
      const key = `${Math.floor(point.x / cell)}:${Math.floor(point.y / cell)}`
      const bucket = buckets.get(key) ?? []
      bucket.push(id)
      buckets.set(key, bucket)
    }
    const moves = new Map<string, PlanPoint>(ids.map(id => [id, { x: 0, y: 0 }]))
    let worst = 0
    for (const id of ids) {
      const point = current.get(id)!
      const cx = Math.floor(point.x / cell)
      const cy = Math.floor(point.y / cell)
      for (let dx = -1; dx <= 1; dx += 1) {
        for (let dy = -1; dy <= 1; dy += 1) {
          for (const other of buckets.get(`${cx + dx}:${cy + dy}`) ?? []) {
            if (other <= id) continue
            const q = current.get(other)!
            let vx = q.x - point.x
            let vy = q.y - point.y
            let d = Math.hypot(vx, vy)
            if (d >= minDistance) continue
            if (d < 1e-6) { vx = 1; vy = 0.3; d = Math.hypot(vx, vy) }
            const push = (minDistance - d) / 2 * 0.6
            worst = Math.max(worst, minDistance - d)
            const mx = vx / d * push
            const my = vy / d * push
            moves.get(id)!.x -= mx; moves.get(id)!.y -= my
            moves.get(other)!.x += mx; moves.get(other)!.y += my
          }
        }
      }
    }
    for (const id of ids) {
      const point = current.get(id)!
      const home = origin.get(id)!
      const move = moves.get(id)!
      point.x += move.x + (home.x - point.x) * 0.008
      point.y += move.y + (home.y - point.y) * 0.008
      point.x = Math.min(frame.right, Math.max(frame.left, point.x))
      point.y = Math.min(frame.bottom, Math.max(frame.top, point.y))
    }
    if (worst < minDistance * 0.05) break
  }
  return current
}
