/**
 * Plan de réseau — affiche complète, dans l'esprit des plans régionaux :
 * cadre ardoise avec repères 1–11 / A–K, carte blanche aux coins arrondis,
 * colonne de gauche avec titre, légende par mode, symboles et index des gares.
 */
import type { GameLine, GameTransportMode, GameWalkingTransfer } from '../../../types/network'
import { badgeTextColor, drawPlanBadge, measurePlanBadge, PLAN_FONT_FAMILY } from './badges'
import { createPlanBackgroundTransform, drawPlanBackground, type PlanBackgroundFeatures } from './background'
import { buildPlanGeometry } from './geometry'
import type { PlanLine } from './graph'
import { compareLineCodes } from './graph'
import { placeStationLabels, type PlanLabel, type PlanLabelFont } from './labels'
import { layoutTransitPlan } from './layout'
import { lineTraversals, orderBundles } from './order'
import { planQuality, type PlanQuality } from './quality'
import { drawPlanLines, drawStationLabels, drawStationMarks, drawTransferLinks, PLAN_FRAME, PLAN_INK } from './render'

export interface PlanPosterStats {
  name: string
  day: number
  passengers: number
  balance: number
  territoryLabel: string
  lineCount: number
  stationCount: number
  networkLengthKm: number
}

export interface PlanPosterInput {
  lines: readonly GameLine[]
  walkingTransfers: readonly GameWalkingTransfer[]
  stats: PlanPosterStats
  background: PlanBackgroundFeatures | null
  translate: (text: string) => string
  locale?: string
  attribution?: string
}

export interface PlanPosterOptions {
  width: number
  height: number
  labels: 'AUTO' | 'ALL' | 'NONE'
  showLegend: boolean
  showStationIndex: boolean
  showStats: boolean
  /** « fast » : un seul réglage (aperçu) ; par défaut plusieurs essais. */
  quality?: 'fast' | 'best'
  /** Laisse respirer l'interface entre deux essais (calcul long). */
  yieldFrame?: () => Promise<void>
  /** Réglages avancés (essais). */
  tuning?: Partial<Parameters<typeof layoutTransitPlan>[2]>
}

export interface PlanPosterResult {
  stations: number
  labels: number
  droppedLabels: string[]
  layoutMs: number
  geometry: ReturnType<typeof buildPlanGeometry>
  quality: PlanQuality
  candidates: PlanQuality[]
  layout: ReturnType<typeof layoutTransitPlan>
}

type Ctx = CanvasRenderingContext2D

const TITLE_INK = '#232b34'
const GRID_LINE = 'rgba(70,80,91,.17)'

const font = (weight: number, size: number) => `${weight} ${size}px ${PLAN_FONT_FAMILY}`

function roundRect(ctx: Ctx, x: number, y: number, width: number, height: number, radius: number) {
  const r = Math.max(0, Math.min(radius, width / 2, height / 2))
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + width, y, x + width, y + height, r)
  ctx.arcTo(x + width, y + height, x, y + height, r)
  ctx.arcTo(x, y + height, x, y, r)
  ctx.arcTo(x, y, x + width, y, r)
  ctx.closePath()
}

function compactNumber(value: number, locale: string) {
  return new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 }).format(value)
}

function compactEuro(value: number, locale: string) {
  return new Intl.NumberFormat(locale, { style: 'currency', currency: 'EUR', notation: 'compact', maximumFractionDigits: 1 }).format(value)
}

const MODE_GROUPS: Array<{ label: string; modes: GameTransportMode[] }> = [
  { label: 'RER', modes: ['RER'] },
  { label: 'Train', modes: ['TRAIN', 'TER', 'TGV'] },
  { label: 'Métro', modes: ['METRO'] },
  { label: 'Tram', modes: ['TRAM'] },
  { label: 'Câble', modes: ['CABLE'] },
  { label: 'Bus', modes: ['BRT', 'BUS', 'CAR'] },
  { label: 'Navette fluviale', modes: ['FERRY'] },
]

function truncate(ctx: Ctx, text: string, width: number) {
  if (ctx.measureText(text).width <= width) return text
  let value = text
  while (value.length > 3 && ctx.measureText(`${value}…`).width > width) value = value.slice(0, -1)
  return `${value.trimEnd()}…`
}

export async function drawPlanPoster(ctx: Ctx, input: PlanPosterInput, options: PlanPosterOptions): Promise<PlanPosterResult> {
  const breathe = options.yieldFrame ?? (() => Promise.resolve())
  const { width, height } = options
  const t = input.translate
  const locale = input.locale ?? 'fr-FR'
  const scale = Math.min(width / 2048, height / 1580)
  const needsSidebar = options.showLegend || options.showStationIndex || options.showStats
  const sidebar = needsSidebar ? Math.round(width * 0.182) : 0
  const band = 40 * scale
  const map = { left: sidebar + band, top: band, right: width - band, bottom: height - band }
  const mapRadius = 84 * scale
  const pad = 44 * scale
  const content = { left: map.left + pad, top: map.top + pad * 0.8, right: map.right - pad, bottom: map.bottom - pad * 0.8 }

  // ---- Mise en page du réseau ----
  const labelFont: PlanLabelFont = {
    regular: font(400, 10.3 * scale),
    bold: font(600, 11.2 * scale),
    size: 10.3 * scale,
    boldSize: 11.2 * scale,
    lineHeight: 1.08,
  }
  const measure = (text: string, spec: string) => { ctx.font = spec; return ctx.measureText(text).width }
  const started = typeof performance !== 'undefined' ? performance.now() : Date.now()
  const labelWidth = (name: string) => {
    // Largeur du nom coupé au mieux sur deux lignes.
    const pieces = name.split(/(?<=-)|(?<= )/)
    let best = measure(name, labelFont.regular)
    for (let index = 1; index < pieces.length; index += 1) {
      best = Math.min(best, Math.max(measure(pieces.slice(0, index).join(''), labelFont.regular), measure(pieces.slice(index).join(''), labelFont.regular)))
    }
    return best
  }
  const labelFrame = { left: map.left + 10 * scale, top: map.top + 8 * scale, right: map.right - 10 * scale, bottom: map.bottom - 8 * scale }
  type Lens = { longitude: number; latitude: number; radius: number; magnitude: number }
  type Variant = { reversal: number; spacing: number; warp: { exponent: number; radialSpacing: number; hubWeight: number; strength: number } }
  const computePlan = (variant: Variant, nodeSpacing: Map<string, number>, lenses: Lens[]) => {
    const layout = layoutTransitPlan(input.lines, input.walkingTransfers, {
      frame: content,
      relax: true,
      spacing: variant.spacing * scale,
      warp: variant.warp,
      reversal: variant.reversal,
      labelWidth,
      nodeSpacing,
      lenses,
      ...(options.tuning ?? {}),
    })
    const ordering = orderBundles(layout.graph, layout.octi.ports, lineTraversals(layout.graph))
    const geometry = buildPlanGeometry(layout, ordering, { scale })
    const badgeWidth = (lineId: string, h: number) => {
      const line = layout.graph.lines.get(lineId)
      return line ? measurePlanBadge(ctx, line, h) : h
    }
    const labels = options.labels === 'NONE'
      ? []
      : placeStationLabels(geometry, { frame: labelFrame, scale, font: labelFont, measure, badgeWidth })
    const placedIds = new Set(labels.map(label => label.nodeId))
    const troubled = [
      ...labels.filter(label => label.cost >= 12).map(label => label.nodeId),
      ...geometry.marks.filter(mark => !placedIds.has(mark.nodeId)).map(mark => mark.nodeId),
    ]
    const quality = planQuality(geometry, options.labels === 'NONE' ? geometry.marks.map(() => ({ cost: 0 }) as PlanLabel) : labels)
    return { layout, geometry, labels, troubled, quality, variant }
  }

  // Plusieurs réglages sont essayés ; la meilleure note l'emporte (boucles,
  // croisements, sinuosité, noms). Comme Paris sur le plan régional, la
  // ville-centre prend toujours beaucoup de place.
  const variants: Variant[] = [
    { reversal: 2.4, spacing: 43, warp: { exponent: 0.25, radialSpacing: 0.008, hubWeight: 1.4, strength: 0.94 } },
    { reversal: 1.0, spacing: 43, warp: { exponent: 0.25, radialSpacing: 0.008, hubWeight: 1.4, strength: 0.94 } },
    { reversal: 1.6, spacing: 43, warp: { exponent: 0.3, radialSpacing: 0.012, hubWeight: 1.1, strength: 0.93 } },
    { reversal: 1.6, spacing: 39, warp: { exponent: 0.22, radialSpacing: 0.004, hubWeight: 1.6, strength: 0.95 } },
  ]
  // Très grands réseaux : moins d'essais, le calcul reste raisonnable.
  const stationCount = new Set(input.lines.flatMap(line => line.stations.map(station => station.sharedStationId || station.id))).size
  const variantCount = options.quality === 'fast' || stationCount > 700 ? 1 : stationCount > 380 ? 2 : variants.length
  const tried: Array<ReturnType<typeof computePlan>> = []
  for (const variant of variants.slice(0, variantCount)) {
    tried.push(computePlan(variant, new Map(), []))
    await breathe()
  }
  let plan = tried.reduce((best, candidate) => (candidate.quality.score < best.quality.score ? candidate : best))

  // Le plan et ses noms se règlent ensemble : là où des noms ne trouvent pas de
  // place, une loupe locale écarte les gares, puis le plan est recalculé.
  const nodeSpacing = new Map<string, number>()
  const lenses: Lens[] = []
  const lensAttempts = stationCount > 700 ? 1 : 3
  for (let attempt = 1; attempt < lensAttempts && plan.troubled.length && options.labels !== 'NONE'; attempt += 1) {
    const current = plan
    const markById = new Map(current.geometry.marks.map(mark => [mark.nodeId, mark]))
    const groups: Array<{ ids: string[]; x: number; y: number }> = []
    for (const id of new Set(current.troubled)) {
      const mark = markById.get(id)
      if (!mark) continue
      const group = groups.find(item => Math.hypot(item.x - mark.center.x, item.y - mark.center.y) < 150 * scale)
      if (group) {
        group.ids.push(id)
        group.x += (mark.center.x - group.x) / group.ids.length
        group.y += (mark.center.y - group.y) / group.ids.length
      }
      else groups.push({ ids: [id], x: mark.center.x, y: mark.center.y })
    }
    for (const group of groups) {
      const nodes = group.ids.map(id => current.layout.graph.nodes.get(id)!).filter(Boolean)
      const longitude = nodes.reduce((sum, node) => sum + node.longitude, 0) / nodes.length
      const latitude = nodes.reduce((sum, node) => sum + node.latitude, 0) / nodes.length
      const count = Math.min(5, nodes.length)
      lenses.push({ longitude, latitude, radius: 0.045 + 0.01 * count, magnitude: 0.35 + 0.12 * count })
      for (const id of group.ids) nodeSpacing.set(id, Math.min(2, (nodeSpacing.get(id) ?? 1) * 1.3))
    }
    await breathe()
    const next = computePlan(current.variant, nodeSpacing, lenses)
    if (next.quality.score < plan.quality.score) plan = next
  }
  const { layout, geometry } = plan
  const layoutMs = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - started
  const lineById = layout.graph.lines
  let labels: PlanLabel[] = plan.labels
  const dropped: string[] = []
  if (options.labels === 'AUTO') {
    // Un nom qui ne trouve aucune place libre reste dans l'index, jamais par-dessus un autre.
    labels = labels.filter((label) => {
      if (label.cost < 60) return true
      dropped.push(layout.graph.nodes.get(label.nodeId)?.name ?? label.nodeId)
      return false
    })
  }

  // ---- Fond ----
  ctx.fillStyle = PLAN_FRAME
  ctx.fillRect(0, 0, width, height)
  roundRect(ctx, map.left, map.top, map.right - map.left, map.bottom - map.top, mapRadius)
  ctx.fillStyle = '#ffffff'
  ctx.fill()

  ctx.save()
  roundRect(ctx, map.left, map.top, map.right - map.left, map.bottom - map.top, mapRadius)
  ctx.clip()
  if (input.background) {
    try { drawPlanBackground(ctx, input.background, createPlanBackgroundTransform(layout), scale) }
    catch (error) { console.warn('[CLU] Fond du plan ignoré', error) }
  }
  // Quadrillage de repérage.
  const columns = 11
  const rows = 11
  ctx.strokeStyle = GRID_LINE
  ctx.lineWidth = Math.max(1, scale)
  for (let column = 1; column < columns; column += 1) {
    const x = map.left + (map.right - map.left) * column / columns
    ctx.beginPath(); ctx.moveTo(x, map.top); ctx.lineTo(x, map.bottom); ctx.stroke()
  }
  for (let row = 1; row < rows; row += 1) {
    const y = map.top + (map.bottom - map.top) * row / rows
    ctx.beginPath(); ctx.moveTo(map.left, y); ctx.lineTo(map.right, y); ctx.stroke()
  }
  drawPlanLines(ctx, geometry)
  const markById = new Map(geometry.marks.map(mark => [mark.nodeId, mark]))
  drawTransferLinks(ctx, geometry, markById)
  drawStationMarks(ctx, geometry)
  drawStationLabels(ctx, labels, labelFont, scale, lineById)
  ctx.restore()

  // Repères de grille.
  ctx.save()
  ctx.fillStyle = '#ffffff'
  ctx.font = font(600, 15 * scale)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  for (let column = 0; column < columns; column += 1) {
    const x = map.left + (map.right - map.left) * (column + 0.5) / columns
    ctx.fillText(String(column + 1), x, band / 2)
    ctx.fillText(String(column + 1), x, height - band / 2)
  }
  for (let row = 0; row < rows; row += 1) {
    const y = map.top + (map.bottom - map.top) * (row + 0.5) / rows
    const letter = String.fromCharCode(65 + row)
    ctx.fillText(letter, map.left - band / 2, y)
    ctx.fillText(letter, width - band / 2, y)
  }
  ctx.restore()

  const gridRef = (x: number, y: number) => {
    const column = Math.max(0, Math.min(columns - 1, Math.floor((x - map.left) / (map.right - map.left) * columns)))
    const row = Math.max(0, Math.min(rows - 1, Math.floor((y - map.top) / (map.bottom - map.top) * rows)))
    return `${String.fromCharCode(65 + row)}${column + 1}`
  }

  // ---- Colonne de gauche ----
  if (needsSidebar) {
    ctx.save()
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, sidebar, height)
    const inner = 22 * scale
    const left = inner
    const right = sidebar - inner
    const columnWidth = right - left

    // Titre.
    const titleHeight = 176 * scale
    ctx.fillStyle = TITLE_INK
    ctx.fillRect(0, 0, sidebar, titleHeight)
    ctx.fillStyle = '#ffffff'
    ctx.textBaseline = 'alphabetic'
    ctx.textAlign = 'left'
    ctx.font = font(600, 21 * scale)
    ctx.fillText(truncate(ctx, t('Réseau des transports').toLocaleUpperCase(locale), columnWidth), left, 48 * scale)
    const logo = 46 * scale
    const logoY = 70 * scale
    roundRect(ctx, left, logoY, logo, logo, 9 * scale)
    ctx.fillStyle = '#ffffff'
    ctx.fill()
    ctx.fillStyle = TITLE_INK
    ctx.font = font(600, 17 * scale)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('CLU', left + logo / 2, logoY + logo * 0.53)
    ctx.textAlign = 'left'
    ctx.textBaseline = 'alphabetic'
    ctx.fillStyle = '#ffffff'
    ctx.font = font(600, 22 * scale)
    ctx.fillText(truncate(ctx, 'CLU Métropole', columnWidth - logo - 12 * scale), left + logo + 12 * scale, logoY + 21 * scale)
    ctx.fillStyle = 'rgba(255,255,255,.72)'
    ctx.font = font(400, 12 * scale)
    ctx.fillText(truncate(ctx, input.stats.territoryLabel, columnWidth - logo - 12 * scale), left + logo + 12 * scale, logoY + 40 * scale)
    ctx.fillStyle = 'rgba(255,255,255,.62)'
    ctx.font = font(400, 11 * scale)
    ctx.fillText(truncate(ctx, `${input.stats.name} · ${t(`Jour ${input.stats.day}`)}`, columnWidth), left, titleHeight - 22 * scale)

    let y = titleHeight
    const sectionHeader = (text: string) => {
      const h = 30 * scale
      ctx.fillStyle = PLAN_FRAME
      ctx.fillRect(0, y, sidebar, h)
      ctx.fillStyle = '#ffffff'
      ctx.font = font(600, 14 * scale)
      ctx.textBaseline = 'middle'
      ctx.fillText(truncate(ctx, text, columnWidth), left, y + h / 2)
      ctx.textBaseline = 'alphabetic'
      y += h
    }

    if (options.showLegend) {
      y += 0
      sectionHeader(t('Lignes de transport en commun'))
      y += 16 * scale
      const planLines = [...lineById.values()]
      const badgeHeight = 21 * scale
      for (const group of MODE_GROUPS) {
        const members = planLines.filter(line => group.modes.includes(line.mode)).sort((a, b) => compareLineCodes(a.code, b.code))
        if (!members.length) continue
        // Étiquette du mode.
        ctx.font = font(600, 12.5 * scale)
        const chipText = t(group.label)
        const chipWidth = ctx.measureText(chipText).width + 14 * scale
        const chipHeight = 19 * scale
        roundRect(ctx, left, y, chipWidth, chipHeight, 3 * scale)
        ctx.fillStyle = TITLE_INK
        ctx.fill()
        ctx.fillStyle = '#ffffff'
        ctx.textBaseline = 'middle'
        ctx.fillText(chipText, left + 7 * scale, y + chipHeight / 2 + 0.5)
        ctx.textBaseline = 'alphabetic'
        y += chipHeight + 7 * scale
        let x = left
        for (const line of members) {
          const w = measurePlanBadge(ctx, line, badgeHeight)
          if (x + w > right && x > left) { x = left; y += badgeHeight + 6 * scale }
          drawPlanBadge(ctx, line, x, y, badgeHeight)
          x += w + 5 * scale
        }
        y += badgeHeight + 14 * scale
      }

      // Symboles.
      y += 2 * scale
      const symbolY = y + 34 * scale
      const lineY = symbolY + 14 * scale
      ctx.strokeStyle = '#9aa1a8'
      ctx.lineWidth = 7 * scale
      ctx.lineCap = 'round'
      ctx.beginPath(); ctx.moveTo(left + 6 * scale, lineY); ctx.lineTo(right - 6 * scale, lineY); ctx.stroke()
      const slots = [0.08, 0.36, 0.64, 0.92].map(f => left + columnWidth * f)
      const captions = [t('Station'), t('Gare en correspondance'), t('Liaison à pied'), t('Terminus')]
      // Station simple.
      ctx.fillStyle = '#ffffff'
      ctx.beginPath(); ctx.arc(slots[0]!, lineY, 2.6 * scale, 0, Math.PI * 2); ctx.fill()
      // Correspondance.
      const ring = (x: number, yy: number) => {
        ctx.beginPath(); ctx.arc(x, yy, 6.6 * scale, 0, Math.PI * 2); ctx.fillStyle = PLAN_INK; ctx.fill()
        ctx.beginPath(); ctx.arc(x, yy, 4.6 * scale, 0, Math.PI * 2); ctx.fillStyle = '#ffffff'; ctx.fill()
      }
      ring(slots[1]!, lineY)
      // Liaison à pied.
      ring(slots[2]!, lineY)
      ctx.strokeStyle = PLAN_INK
      ctx.lineWidth = 2.2 * scale
      ctx.setLineDash([0.01, 4.4 * scale])
      ctx.beginPath(); ctx.moveTo(slots[2]!, lineY + 7 * scale); ctx.lineTo(slots[2]!, lineY + 24 * scale); ctx.stroke()
      ctx.setLineDash([])
      ring(slots[2]!, lineY + 30 * scale)
      // Terminus.
      ring(slots[3]!, lineY)
      ctx.beginPath(); ctx.arc(slots[3]!, lineY, 2.3 * scale, 0, Math.PI * 2); ctx.fillStyle = PLAN_INK; ctx.fill()
      ctx.fillStyle = PLAN_INK
      ctx.textAlign = 'center'
      captions.forEach((caption, index) => {
        ctx.font = font(index === 3 ? 600 : 400, 10.5 * scale)
        const words = caption.split(' ')
        // Légendes sur deux lignes au besoin.
        const linesOut: string[] = []
        let current = ''
        for (const word of words) {
          const next = current ? `${current} ${word}` : word
          if (ctx.measureText(next).width > columnWidth * 0.27 && current) { linesOut.push(current); current = word }
          else current = next
        }
        if (current) linesOut.push(current)
        const baseY = symbolY - 6 * scale - (linesOut.length - 1) * 12 * scale
        const x = Math.max(left + columnWidth * 0.13, Math.min(right - columnWidth * 0.13, slots[index]!))
        linesOut.forEach((text, lineIndex) => ctx.fillText(text, x, baseY + lineIndex * 12 * scale))
      })
      ctx.textAlign = 'left'
      y = lineY + 46 * scale
    }

    const statsHeight = options.showStats ? 82 * scale : input.attribution ? 26 * scale : 0
    if (options.showStationIndex) {
      sectionHeader(t('Index des gares et stations'))
      y += 10 * scale
      const entries = geometry.marks
        .map(mark => ({ name: mark.name, ref: gridRef(mark.center.x, mark.center.y) }))
        .sort((a, b) => a.name.localeCompare(b.name, locale, { sensitivity: 'base' }))
      const available = height - y - statsHeight - 14 * scale
      // Nombre de colonnes : celui qui permet la plus grande police sans tronquer
      // (presque) aucun nom.
      ctx.font = font(400, 10)
      const unitWidths = entries.map(entry => ctx.measureText(entry.name).width / 10).sort((a, b) => a - b)
      const wide = unitWidths[Math.floor(unitWidths.length * 0.94)] ?? 8
      ctx.font = font(600, 10)
      const refUnit = ctx.measureText('K11').width / 10
      let indexColumns = 2
      let size = 0
      for (let candidate = 2; candidate <= 4; candidate += 1) {
        const rowsNeeded = Math.ceil(entries.length / candidate)
        const byHeight = Math.min(10.6 * scale, (available / Math.max(1, rowsNeeded)) * 0.82)
        const byWidth = (columnWidth / candidate - 10 * scale) / (wide + refUnit + 0.4)
        const candidateSize = Math.min(byHeight, byWidth)
        if (candidateSize > size + 0.05) { size = candidateSize; indexColumns = candidate }
      }
      size = Math.max(6.2 * scale, size)
      const rowsPerColumn = Math.ceil(entries.length / indexColumns)
      const rowHeight = Math.min(15 * scale, available / Math.max(1, rowsPerColumn))
      const indexColumnWidth = columnWidth / indexColumns
      ctx.textBaseline = 'top'
      entries.forEach((entry, index) => {
        const column = Math.floor(index / rowsPerColumn)
        const row = index % rowsPerColumn
        const x = left + column * indexColumnWidth
        const rowY = y + row * rowHeight
        if (rowY + rowHeight > height - statsHeight - 6 * scale) return
        ctx.font = font(600, size)
        ctx.fillStyle = '#5d6670'
        const refWidth = ctx.measureText('K11').width
        ctx.fillText(entry.ref, x, rowY)
        ctx.font = font(400, size)
        ctx.fillStyle = PLAN_INK
        ctx.fillText(truncate(ctx, entry.name, indexColumnWidth - refWidth - 12 * scale), x + refWidth + 5 * scale, rowY)
      })
      ctx.textBaseline = 'alphabetic'
    }

    if (statsHeight) {
      const statsTop = height - statsHeight
      ctx.fillStyle = TITLE_INK
      ctx.fillRect(0, statsTop, sidebar, statsHeight)
      if (input.attribution) {
        ctx.fillStyle = 'rgba(255,255,255,.5)'
        ctx.font = font(400, 8.6 * scale)
        ctx.fillText(truncate(ctx, input.attribution, columnWidth), left, height - 9 * scale)
      }
    }
    if (options.showStats) {
      const statsTop = height - statsHeight
      const stats: Array<[string, string]> = [
        [t('Lignes'), String(input.stats.lineCount)],
        [t('Stations'), String(input.stats.stationCount)],
        [t('Réseau'), `${input.stats.networkLengthKm.toFixed(input.stats.networkLengthKm >= 100 ? 0 : 1)} km`],
        [t('Voyageurs'), compactNumber(input.stats.passengers, locale)],
        [t('Budget'), compactEuro(input.stats.balance, locale)],
      ]
      const cellWidth = columnWidth / stats.length
      stats.forEach(([label, value], index) => {
        const x = left + index * cellWidth
        ctx.fillStyle = 'rgba(255,255,255,.6)'
        ctx.font = font(400, 9.5 * scale)
        ctx.fillText(truncate(ctx, label, cellWidth - 4 * scale), x, statsTop + 24 * scale)
        ctx.fillStyle = '#ffffff'
        ctx.font = font(600, 14 * scale)
        ctx.fillText(truncate(ctx, value, cellWidth - 4 * scale), x, statsTop + 46 * scale)
      })
    }
    ctx.restore()
  }

  // Mentions : dans la colonne si elle existe, sinon discrètement en bas de la carte.
  if (input.attribution && !needsSidebar) {
    ctx.save()
    ctx.font = font(400, 9.5 * scale)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'bottom'
    ctx.lineWidth = 3 * scale
    ctx.strokeStyle = 'rgba(255,255,255,.9)'
    ctx.strokeText(`${input.attribution} · CLU Métropole`, (map.left + map.right) / 2, map.bottom - 6 * scale)
    ctx.fillStyle = 'rgba(31,38,47,.65)'
    ctx.fillText(`${input.attribution} · CLU Métropole`, (map.left + map.right) / 2, map.bottom - 6 * scale)
    ctx.restore()
  }

  return { stations: geometry.marks.length, labels: labels.length, droppedLabels: dropped, layoutMs, geometry, layout, quality: plan.quality, candidates: tried.map(item => item.quality) }
}

export { badgeTextColor }
export type { PlanLine }
