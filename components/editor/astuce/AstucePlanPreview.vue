<script setup lang="ts">
import { useDocumentSignature } from '~/composables/useDocumentSignature'
const signature = useDocumentSignature()

import Card from 'primevue/card'
/*
 * =========================================================
 * APERÇU « ASTUCE — ROUEN » (lecture seule)
 * =========================================================
 *
 * Reproduction du style des dépliants de ligne du réseau Astuce :
 * - grand fond bleu nuit, la ligne en trait blanc qui serpente du haut
 *   vers le bas de la page, stations en anneaux blancs ;
 * - nom de chaque station sur une étiquette jaune, correspondances en
 *   pastilles accolées dessous, puis la liste des lieux desservis
 *   (sous-titre et lieu de l'arrêt) avec des puces rondes ;
 * - noms de quartiers / communes en capitales (séparations de zones),
 *   bande de fleuve plus claire, grand indice de ligne cerclé.
 * Les illustrations et la mascotte du réseau ne sont pas reproduites :
 * seuls quelques arbres génériques décorent le fond.
 *
 * Une ligne à branches garde l'axe principal en serpentin et fait partir
 * les autres branches depuis leurs fourches.
 *
 * Ce composant ne modifie jamais le projet. Unité : 1em = 16px.
 */
import { storeToRefs } from 'pinia'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { findLineByValue } from '~/data/lines'
import { useCustomLineIndices } from '~/stores/useCustomLineIndices'
import { useProject } from '~/stores/useProject'
import {
  isBranch,
  isBuiltin,
  isCustom,
  isFork,
  isParallelBranches,
  isStop,
} from '~/utils/types'

/*
 * ---------------------------------------------------------
 * Topologie fournie par LineCanvas.vue
 * ---------------------------------------------------------
 */
interface NetStop { key: string, stop: Stop, lane: number }
interface NetFork {
  key: string
  fromLane: number
  toLane: number
  color: string
  kind: 'SPLIT' | 'MERGE'
}
interface NetRow { key: string, stops: NetStop[], forks: NetFork[] }
interface NetLane {
  lane: number
  startRow: number
  endRow: number
  color: string
  activeRows: Set<number>
}
interface NetLocalRange {
  key: string
  lane: number
  startRow: number
  endRow: number
  color: string
}

const props = defineProps<{
  rows: Array<{ row: NetRow, rowIndex: number }>
  allRows: NetRow[]
  lanes: NetLane[]
  localRanges: NetLocalRange[]
  laneColorEvents: Map<number, Map<number, string>>
  endpointStopIds: string[]
  termini: string[]
}>()

const { t } = useI18n()
const { line } = storeToRefs(useProject())
const { findIndexById } = useCustomLineIndices()

/*
 * ---------------------------------------------------------
 * Charte Astuce
 * ---------------------------------------------------------
 */
const BG = '#0f5b83'
const TAG = '#fcc24c'
const TAG_TEXT = '#123f66'
const WHITE = '#ffffff'

const BASE_PAGE_W = 64
const SCALE = 8.6
const LINE_W = 0.5
const STATION_R = 0.56
const STATION_STROKE = 0.3
const TAG_H = 1.62
const TAG_FONT = 1.02
const CELL_H = 1.78
const CELL_W = 1.9
const BULLET_FONT = 0.98
const BULLET_LH = 1.17
const BULLET_WRAP = 9.2
const CARD_GAP = 1.25
const DISTRICT_FONT = 1.16
const BADGE_R = 4.8

interface ModeMeta { order: number, ring: boolean }

const MODE_META: Record<Mode, ModeMeta> = {
  METRO: { order: 0, ring: true },

  VAL: { order: 0, ring: true },
  TRAM: { order: 1, ring: true },
  TRAM_TRAIN: { order: 1, ring: true },
  FUNICULAR: { order: 1, ring: true },
  BRT: { order: 2, ring: true },
  RER: { order: 3, ring: true },
  TRAIN: { order: 4, ring: true },
  TRAIN_RER: { order: 4, ring: true },
  CABLE: { order: 5, ring: true },
  BUS: { order: 6, ring: false },
  BOAT: { order: 7, ring: false },
  NOCTILIEN: { order: 8, ring: false },
  VELO: { order: 9, ring: false },
}

function modeMeta(mode: Mode | null | undefined): ModeMeta {
  return MODE_META[mode ?? 'BUS'] ?? MODE_META.BUS
}

/*
 * ---------------------------------------------------------
 * Largeur réelle des caractères (Roboto Condensed, en em)
 * ---------------------------------------------------------
 */
const FONT_CHARS = ' !"#$%&\'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[\\]^_`abcdefghijklmnopqrstuvwxyz{|}~àâäéèêëîïôöùûüçÀÂÄÉÈÊËÎÏÔÖÙÛÜÇœŒ’–—«»·'
const W400 = [229, 246, 320, 548, 494, 633, 544, 175, 314, 319, 431, 497, 197, 248, 264, 371, 494, 494, 494, 494, 494, 494, 494, 494, 494, 494, 233, 203, 446, 479, 460, 422, 769, 577, 546, 567, 571, 497, 481, 591, 620, 250, 483, 545, 476, 755, 620, 601, 554, 601, 531, 519, 521, 562, 561, 762, 551, 525, 523, 250, 370, 250, 371, 405, 309, 479, 493, 462, 496, 469, 316, 493, 483, 229, 224, 451, 229, 753, 484, 502, 493, 500, 305, 456, 296, 483, 428, 650, 439, 417, 439, 307, 244, 307, 589, 479, 479, 479, 469, 469, 469, 469, 235, 235, 502, 502, 483, 483, 483, 462, 577, 577, 577, 497, 497, 497, 497, 250, 250, 601, 601, 562, 562, 562, 567, 777, 827, 195, 572, 678, 418, 418, 244]
const W700 = [230, 261, 321, 528, 505, 638, 579, 162, 323, 324, 454, 476, 245, 361, 291, 332, 505, 505, 505, 505, 505, 505, 505, 505, 505, 505, 273, 253, 447, 503, 454, 447, 766, 597, 561, 570, 565, 491, 476, 585, 614, 270, 490, 553, 479, 758, 612, 604, 568, 604, 553, 540, 542, 571, 578, 750, 560, 542, 530, 264, 381, 264, 391, 400, 331, 471, 495, 460, 496, 479, 328, 503, 492, 252, 245, 478, 252, 742, 492, 498, 495, 497, 331, 454, 307, 492, 449, 633, 452, 445, 452, 298, 253, 298, 558, 471, 471, 471, 479, 479, 479, 479, 262, 262, 498, 498, 492, 492, 492, 459, 597, 597, 597, 491, 491, 491, 491, 271, 271, 604, 604, 571, 571, 571, 570, 771, 841, 225, 548, 661, 449, 449, 284]
const W800 = [230, 263, 319, 521, 508, 641, 587, 158, 324, 324, 459, 470, 257, 391, 297, 321, 508, 508, 508, 508, 508, 508, 508, 508, 508, 508, 282, 267, 447, 509, 453, 454, 766, 602, 565, 571, 563, 489, 476, 588, 612, 275, 492, 555, 479, 758, 610, 604, 572, 604, 560, 545, 549, 574, 581, 747, 562, 547, 532, 266, 383, 266, 396, 398, 335, 469, 495, 459, 495, 481, 330, 505, 494, 257, 250, 484, 257, 740, 494, 496, 495, 496, 338, 454, 310, 494, 454, 629, 455, 454, 455, 296, 254, 296, 550, 469, 469, 469, 481, 481, 481, 481, 268, 268, 496, 496, 495, 495, 495, 459, 602, 602, 602, 490, 490, 490, 490, 275, 275, 604, 604, 574, 574, 574, 571, 771, 844, 231, 541, 655, 456, 457, 294]

function widthTable(values: number[]) {
  return new Map<string, number>(
    Array.from(FONT_CHARS).map((char, index) => [char, (values[index] ?? 520) / 1000]),
  )
}

const TABLES: Record<400 | 700 | 800, Map<string, number>> = {
  400: widthTable(W400),
  700: widthTable(W700),
  800: widthTable(W800),
}

function textWidth(text: string, size: number, weight: 400 | 700 | 800 = 700) {
  const table = TABLES[weight]
  let width = 0

  for (const char of text) {
    width += table.get(char) ?? 0.54
  }

  return width * size
}

function wrapText(text: string, size: number, weight: 400 | 700 | 800, maxWidth: number) {
  const lines: string[] = []

  for (const paragraph of text.split(/\n+/)) {
    let current = ''

    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const candidate = current ? `${current} ${word}` : word

      if (current && textWidth(candidate, size, weight) > maxWidth) {
        lines.push(current)
        current = word
      } else {
        current = candidate
      }
    }

    if (current) {
      lines.push(current)
    }
  }

  return lines.length > 0 ? lines : ['']
}

/*
 * ---------------------------------------------------------
 * Couleurs
 * ---------------------------------------------------------
 */
function luminance(value: string | null | undefined) {
  const match = (value ?? '').trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i)

  if (!match) {
    return 0
  }

  let hex = match[1]

  if (hex.length === 3) {
    hex = Array.from(hex).map(char => `${char}${char}`).join('')
  }

  const red = Number.parseInt(hex.slice(0, 2), 16)
  const green = Number.parseInt(hex.slice(2, 4), 16)
  const blue = Number.parseInt(hex.slice(4, 6), 16)

  return (0.299 * red + 0.587 * green + 0.114 * blue) / 255
}

function readableOn(color: string) {
  return luminance(color) >= 0.6 ? '#111111' : WHITE
}

/*
 * ---------------------------------------------------------
 * Correspondances (pastilles accolées)
 * ---------------------------------------------------------
 */
interface Cell {
  key: string
  text: string
  color: string
  textColor: string
  image: string | null
  ring: boolean
  width: number
  order: number
}

function makeCell(mode: Mode, raw: string, color: string, key: string, image: string | null = null): Cell {
  const meta = modeMeta(mode)
  const size = raw.length >= 3 ? 0.9 : 1.08

  return {
    key,
    text: raw,
    color,
    textColor: readableOn(color),
    image,
    ring: meta.ring && !image,
    width: image ? CELL_W * 1.25 : Math.max(CELL_W, textWidth(raw, size, 700) + 0.45),
    order: meta.order,
  }
}

function describeIndex(mode: Mode, index: LineIndex | null, key: string): Cell | null {
  if (index === null) {
    return null
  }

  if (isBuiltin(index)) {
    const builtin = findLineByValue(index)
    return makeCell(mode, index.$builtinLineIndex.index, builtin?.color || '#7c7c7c', key)
  }

  if (isCustom(index)) {
    const custom = findIndexById(index.$customLineIndex.id)
    const raw = custom
      ? `${custom.prefix ?? ''}${custom.index ?? ''}${custom.suffix ?? ''}`.trim()
      : '?'

    return makeCell(mode, raw || '•', custom?.color || '#7c7c7c', key, custom?.image ?? null)
  }

  return null
}

function stopCells(stop: Stop) {
  const cells: Cell[] = []

  for (const connection of stop.$stop.connections) {
    if (!('$modeConnection' in connection)) {
      continue
    }

    const data = connection.$modeConnection
    const mode = data.mode
      ?? data.elements[0]?.$modeConnectionElement.lineIndex?.mode
      ?? null

    if (!mode) {
      continue
    }

    for (const element of data.elements) {
      const elementData = element.$modeConnectionElement
      const cell = elementData.customPictogram?.image
        ? makeCell(mode, '', 'transparent', element.id, elementData.customPictogram.image)
        : describeIndex(mode, elementData.lineIndex, element.id)

      if (cell) {
        cells.push(cell)
      }
    }

    for (const legacy of data.customConnections ?? []) {
      if (legacy.image) {
        cells.push(makeCell(mode, '', 'transparent', legacy.id, legacy.image))
      }
    }
  }

  for (const legacy of stop.$stop.customConnections ?? []) {
    if (legacy.image) {
      cells.push(makeCell(legacy.mode ?? 'BUS', '', 'transparent', legacy.id, legacy.image))
    }
  }

  const seen = new Set<string>()

  return cells
    .filter((cell) => {
      const signature = cell.image ?? `${cell.text}|${cell.color}`

      if (seen.has(signature)) {
        return false
      }

      seen.add(signature)
      return true
    })
    .sort((a, b) => a.order - b.order)
}

/* Lieux desservis : lieu de l'arrêt puis sous-titre, une puce par élément. */
function stopPlaces(stop: Stop) {
  const raw = [stop.$stop.placeName ?? '', stop.$stop.subtitle ?? '']
    .flatMap(text => text.split(/[\n;·]/))
    .map(text => text.trim())
    .filter(Boolean)

  return [...new Set(raw)]
}

/*
 * ---------------------------------------------------------
 * Identité de la ligne
 * ---------------------------------------------------------
 */
const indexText = computed(() => {
  const index = line.value.index

  if (!index) {
    return ''
  }

  if (isBuiltin(index)) {
    return index.$builtinLineIndex.index
  }

  if (isCustom(index)) {
    const custom = findIndexById(index.$customLineIndex.id)
    return custom ? `${custom.prefix ?? ''}${custom.index ?? ''}${custom.suffix ?? ''}`.trim() : ''
  }

  return ''
})

/*
 * ---------------------------------------------------------
 * Quartiers / communes (séparations de zones du projet)
 * ---------------------------------------------------------
 */
const stopCommunes = computed(() => {
  const firstAfter = new Map<string, string>()

  function walk(section: LineSection) {
    for (const element of section.$lineSection.elements) {
      if (isBranch(element)) {
        let pending: string | null = null

        for (const child of element.$branch.elements) {
          if ('$areaSeparator' in child) {
            const name = child.$areaSeparator.cityName?.trim()

            if (name) {
              pending = name
            }
          } else if (isStop(child) && pending) {
            firstAfter.set(child.id, pending)
            pending = null
          }
        }
      } else if (isFork(element) && element.$fork.sections) {
        element.$fork.sections.forEach(walk)
      } else if (isParallelBranches(element)) {
        element.$parallelBranches.sections.forEach(walk)
      }
    }
  }

  line.value.topology.forEach(walk)
  return firstAfter
})

/*
 * ---------------------------------------------------------
 * Graine de génération
 * ---------------------------------------------------------
 */
interface Point { x: number, y: number }

function seededRandom(seed: number) {
  let state = seed >>> 0

  return () => {
    state = (state + 0x6D2B79F5) >>> 0
    let value = Math.imul(state ^ (state >>> 15), 1 | state)
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}

const projectSeed = computed(() => {
  let hash = 2166136261

  for (const item of props.rows) {
    for (const entry of item.row.stops) {
      for (const char of entry.stop.$stop.name ?? '') {
        hash ^= char.charCodeAt(0)
        hash = Math.imul(hash, 16777619)
      }
    }
  }

  return (hash ^ 0xA57C) >>> 0
})

/*
 * ---------------------------------------------------------
 * Serpentin de l'axe principal (unité : un intervalle entre stations)
 * ---------------------------------------------------------
 */
const SERP_AMPLITUDE = 1.9
const STATIONS_PER_SWEEP = 4.2

function sweepArc(amplitude: number, half: number) {
  const steps = 80
  let total = 0

  for (let index = 0; index < steps; index++) {
    const y = ((index + 0.5) / steps) * half
    const slope = ((amplitude * Math.PI) / half) * Math.sin((Math.PI * y) / half)
    total += Math.sqrt(1 + slope * slope) * (half / steps)
  }

  return total
}

function serpentinePoints(length: number): Point[] {
  const sweeps = Math.max(1, Math.round(length / STATIONS_PER_SWEEP))
  const target = Math.max(length / sweeps, 0.001)
  const amplitude = Math.min(SERP_AMPLITUDE, target * 0.42)
  let low = 0.0005
  let high = Math.max(target, 0.002)

  for (let index = 0; index < 48; index++) {
    const middle = (low + high) / 2

    if (sweepArc(amplitude, middle) > target) {
      high = middle
    } else {
      low = middle
    }
  }

  const half = (low + high) / 2
  const total = half * sweeps
  const steps = Math.max(2, Math.ceil(total / 0.03))
  const points: Point[] = []

  for (let index = 0; index <= steps; index++) {
    const y = (total * index) / steps
    points.push({ x: amplitude * Math.cos((Math.PI * y) / half), y })
  }

  return points
}

/*
 * ---------------------------------------------------------
 * Voies du schéma
 * ---------------------------------------------------------
 */
const laneMap = computed(() => new Map(props.lanes.map(lane => [lane.lane, lane])))

function laneActive(lane: number, rowIndex: number | undefined) {
  if (rowIndex === undefined) {
    return false
  }

  return laneMap.value.get(lane)?.activeRows.has(rowIndex) ?? false
}

/* La voie est-elle tracée sans interruption sur toutes ces rangées ? */
function laneActiveBetween(lane: number, from: number, to: number) {
  for (let row = from; row <= to; row++) {
    if (!laneActive(lane, row)) {
      return false
    }
  }

  return true
}

/*
 * ---------------------------------------------------------
 * Graphe de la ligne
 * ---------------------------------------------------------
 * Un « tronçon » est une suite d'arrêts consécutifs d'une même voie.
 * Les tronçons sont reliés par des « nœuds » (fourches, fusions,
 * changements de voie). Ce graphe sert à la fois à la liste et à la
 * carte : il gère les fourches imbriquées (RER A : Poissy → Cergy →
 * tronc commun) même quand une fourche partage sa rangée avec un
 * arrêt d'une autre branche.
 */
interface GraphNode {
  id: number
  rowIndex: number
  ins: GraphRun[]
  outs: GraphRun[]
}

interface GraphRun {
  id: number
  lane: number
  stops: NetStop[]
  rows: number[]
  start: GraphNode | null
  end: GraphNode | null
}

interface LineGraph { runs: GraphRun[], nodes: GraphNode[] }

function forkLanes(fork: NetFork) {
  return [fork.fromLane, fork.toLane]
}

function groupForks(forks: NetFork[]) {
  const groups: NetFork[][] = []

  for (const fork of forks) {
    const lanes = forkLanes(fork)
    const touching = groups.filter(group => group.some(other => forkLanes(other).some(lane => lanes.includes(lane))))

    if (touching.length === 0) {
      groups.push([fork])
      continue
    }

    const [first, ...rest] = touching
    first.push(fork)

    for (const group of rest) {
      first.push(...group)
      groups.splice(groups.indexOf(group), 1)
    }
  }

  return groups
}

function simplifyGraph(graph: LineGraph): LineGraph {
  let nodes = graph.nodes.filter((node) => {
    if (node.ins.length > 0 && node.outs.length > 0) {
      return true
    }

    node.ins.forEach((run) => {
      run.end = null
    })
    node.outs.forEach((run) => {
      run.start = null
    })
    return false
  })
  let runs = [...graph.runs]

  /* Une voie qui continue simplement après une fourche sans autre branche. */
  for (const node of [...nodes]) {
    if (node.ins.length !== 1 || node.outs.length !== 1 || node.ins[0].lane !== node.outs[0].lane) {
      continue
    }

    const before = node.ins[0]
    const after = node.outs[0]

    before.stops.push(...after.stops)
    before.rows.push(...after.rows)
    before.end = after.end

    if (after.end) {
      after.end.ins = after.end.ins.map(run => (run === after ? before : run))
    }

    runs = runs.filter(run => run !== after)
    nodes = nodes.filter(item => item !== node)
  }

  return { runs, nodes }
}

/* Graphe dans l'ordre du projet (la carte ne bouge pas quand on inverse). */
const projectGraph = computed<LineGraph>(() => {
  const runs: GraphRun[] = []
  const nodes: GraphNode[] = []
  const current = new Map<number, GraphRun>()
  const pending = new Map<number, { node: GraphNode, row: number }>()

  for (const item of props.rows) {
    const rowIndex = item.rowIndex

    for (const entry of item.row.stops) {
      const lane = entry.lane
      const run = current.get(lane)

      if (run && laneActiveBetween(lane, run.rows[run.rows.length - 1] + 1, rowIndex)) {
        run.stops.push(entry)
        run.rows.push(rowIndex)
        continue
      }

      current.delete(lane)

      const wait = pending.get(lane)
      pending.delete(lane)

      const start = wait && laneActiveBetween(lane, wait.row + 1, rowIndex) ? wait.node : null
      const created: GraphRun = { id: runs.length, lane, stops: [entry], rows: [rowIndex], start, end: null }

      runs.push(created)
      start?.outs.push(created)
      current.set(lane, created)
    }

    for (const group of groupForks(item.row.forks)) {
      const node: GraphNode = { id: nodes.length, rowIndex, ins: [], outs: [] }
      const lanes = new Set(group.flatMap(forkLanes))

      nodes.push(node)

      for (const lane of lanes) {
        const run = current.get(lane)

        if (run && laneActiveBetween(lane, run.rows[run.rows.length - 1] + 1, rowIndex)) {
          run.end = node
          node.ins.push(run)
          current.delete(lane)
        }
      }

      for (const fork of group) {
        pending.set(fork.toLane, { node, row: rowIndex })

        if (fork.kind === 'SPLIT') {
          pending.set(fork.fromLane, { node, row: rowIndex })
        }
      }
    }
  }

  return simplifyGraph({ runs, nodes })
})

/*
 * ---------------------------------------------------------
 * Carte : géométrie arborescente générée
 * ---------------------------------------------------------
 * Le tronçon le plus long (chaîne de tronçons) forme l'axe principal.
 * Chaque autre branche part du point exact de sa fourche (ou y arrive),
 * s'écarte d'un angle franc puis redevient presque parallèle, comme
 * sur un vrai plan de réseau. Plusieurs formes sont essayées et on
 * garde celle qui passe le plus loin des tracés déjà posés.
 * Unité abstraite : 1 = un intervalle entre deux stations.
 */
const MAP_STEP = 0.08
const NODE_GAP = 0.6
const BRANCH_LEAD = 1

interface PathSample { points: Point[], cumulative: number[] }

interface Anchor { point: Point, angle: number }

interface GeoRun {
  run: GraphRun
  path: PathSample
  stations: number[]
  from: number
  to: number
}

function buildPath(points: Point[]): PathSample {
  const cumulative = [0]

  for (let index = 1; index < points.length; index++) {
    cumulative.push(cumulative[index - 1] + Math.hypot(points[index].x - points[index - 1].x, points[index].y - points[index - 1].y))
  }

  return { points, cumulative }
}

function pathLength(path: PathSample) {
  return path.cumulative[path.cumulative.length - 1] ?? 0
}

function pointAt(path: PathSample, distance: number): Point & { angle: number } {
  const { points, cumulative } = path

  if (points.length === 1) {
    return { ...points[0], angle: Math.PI / 2 }
  }

  const target = Math.min(pathLength(path), Math.max(0, distance))
  let low = 0
  let high = cumulative.length - 1

  while (high - low > 1) {
    const middle = (low + high) >> 1

    if (cumulative[middle] < target) {
      low = middle
    } else {
      high = middle
    }
  }

  const a = points[low]
  const b = points[high]
  const span = cumulative[high] - cumulative[low] || 1
  const ratio = (target - cumulative[low]) / span

  return {
    x: a.x + (b.x - a.x) * ratio,
    y: a.y + (b.y - a.y) * ratio,
    angle: Math.atan2(b.y - a.y, b.x - a.x),
  }
}

function slicePath(path: PathSample, from: number, to: number) {
  const start = pointAt(path, from)
  const end = pointAt(path, to)
  const inner = path.points.filter((_, index) => path.cumulative[index] > from && path.cumulative[index] < to)

  return [{ x: start.x, y: start.y }, ...inner, { x: end.x, y: end.y }]
}

function integrate(origin: Point, length: number, heading: (distance: number) => number) {
  const steps = Math.max(1, Math.ceil(length / MAP_STEP))
  const step = length / steps
  const points: Point[] = [{ ...origin }]
  let { x, y } = origin

  for (let index = 0; index < steps; index++) {
    const angle = heading((index + 0.5) * step)
    x += Math.cos(angle) * step
    y += Math.sin(angle) * step
    points.push({ x, y })
  }

  return points
}

function cubicPoints(a: Point, b: Point, c: Point, d: Point, samples = 90) {
  const points: Point[] = []

  for (let index = 0; index <= samples; index++) {
    const tt = index / samples
    const mt = 1 - tt

    points.push({
      x: mt * mt * mt * a.x + 3 * mt * mt * tt * b.x + 3 * mt * tt * tt * c.x + tt * tt * tt * d.x,
      y: mt * mt * mt * a.y + 3 * mt * mt * tt * b.y + 3 * mt * tt * tt * c.y + tt * tt * tt * d.y,
    })
  }

  return points
}

const mapGeometry = computed(() => {
  const graph = projectGraph.value
  const runs = [...graph.runs].sort((a, b) => a.rows[0] - b.rows[0])
  const geos = new Map<GraphRun, GeoRun>()
  const anchors = new Map<GraphNode, Anchor>()

  if (runs.length === 0) {
    return geos
  }

  const random = seededRandom(projectSeed.value)

  /* Plus longue chaîne de tronçons = axe principal. */
  const best = new Map<GraphRun, { length: number, prev: GraphRun | null }>()

  for (const run of runs) {
    let prev: GraphRun | null = null
    let length = 0

    for (const pred of run.start?.ins ?? []) {
      const info = best.get(pred)

      if (info && info.length > length) {
        length = info.length
        prev = pred
      }
    }

    best.set(run, { length: length + run.stops.length, prev })
  }

  let tail = runs[runs.length - 1]

  for (const run of runs) {
    if (!run.end && (best.get(run)?.length ?? 0) > (best.get(tail)?.length ?? 0)) {
      tail = run
    }
  }

  const spine: GraphRun[] = []

  for (let run: GraphRun | null = tail; run; run = best.get(run)?.prev ?? null) {
    spine.unshift(run)
  }

  const spineStations = new Map<GraphRun, number[]>()
  const spineNodes = new Map<GraphNode, number>()
  let distance = 0

  spine.forEach((run, index) => {
    if (index > 0 && run.start) {
      spineNodes.set(run.start, distance + NODE_GAP)
      distance += NODE_GAP * 2
    }

    const list: number[] = []

    run.stops.forEach((_, stopIndex) => {
      if (stopIndex > 0) {
        distance += 1
      }

      list.push(distance)
    })

    spineStations.set(run, list)
  })

  const spineLength = Math.max(distance, 0.001)
  /*
   * Axe principal en serpentin du haut vers le bas de la page. Une ligne
   * à branches garde un axe ondulé plus libre, qui laisse de la place
   * aux branches de chaque côté.
   */
  const base = Math.PI / 2
  const branched = graph.runs.length > 1
  const period = Math.min(14, Math.max(4, spineLength * 0.3))
  const amplitude = 0.6 + random() * 0.12
  const phase = random() * Math.PI * 2
  const spinePath = buildPath(branched
    ? integrate({ x: 0, y: 0 }, spineLength, d => base + amplitude * Math.sin((Math.PI * 2 * d) / period + phase))
    : serpentinePoints(spineLength))

  for (const run of spine) {
    const stations = spineStations.get(run) ?? [0]

    geos.set(run, {
      run,
      path: spinePath,
      stations,
      from: run.start && spineNodes.has(run.start) ? spineNodes.get(run.start)! : stations[0],
      to: run.end && spineNodes.has(run.end) ? spineNodes.get(run.end)! : stations[stations.length - 1],
    })
  }

  spineNodes.forEach((value, node) => {
    const pose = pointAt(spinePath, value)
    anchors.set(node, { point: { x: pose.x, y: pose.y }, angle: pose.angle })
  })

  /* Grille des points déjà posés, pour mesurer les dégagements. */
  const grid = new Map<string, Point[]>()

  function remember(points: Point[]) {
    for (let index = 0; index < points.length; index += 3) {
      const point = points[index]
      const key = `${Math.floor(point.x)}|${Math.floor(point.y)}`
      const cell = grid.get(key)

      if (cell) {
        cell.push(point)
      } else {
        grid.set(key, [point])
      }
    }
  }

  function clearance(point: Point) {
    let min = Infinity
    const cx = Math.floor(point.x)
    const cy = Math.floor(point.y)

    for (let gx = cx - 2; gx <= cx + 2; gx++) {
      for (let gy = cy - 2; gy <= cy + 2; gy++) {
        for (const other of grid.get(`${gx}|${gy}`) ?? []) {
          min = Math.min(min, Math.hypot(other.x - point.x, other.y - point.y))
        }
      }
    }

    return min
  }

  function crowding(points: Point[], skipStart: number, skipEnd = 0) {
    let penalty = 0
    const skipA = Math.ceil(skipStart / MAP_STEP)
    const skipB = points.length - Math.ceil(skipEnd / MAP_STEP)

    for (let index = skipA; index < skipB; index += 3) {
      const gap = clearance(points[index])

      if (gap < 2.1) {
        penalty += (2.1 - gap) ** 2 + (gap < 0.75 ? 6 : 0)
      }
    }

    return penalty
  }

  /*
   * Cadre visé : même proportions que la carte. Une branche qui en sort
   * forcerait à réduire tout le plan.
   */
  const spineXs = spinePath.points.map(point => point.x)
  const spineYs = spinePath.points.map(point => point.y)
  const spineMinX = Math.min(...spineXs)
  const spineMaxX = Math.max(...spineXs)
  const spineMinY = Math.min(...spineYs)
  const spineMaxY = Math.max(...spineYs)
  const corridorX = (spineMaxX - spineMinX) / 2 + 3.2
  const corridorY = (spineMaxY - spineMinY) / 2 + 2.5
  const centerX = (spineMinX + spineMaxX) / 2
  const centerY = (spineMinY + spineMaxY) / 2

  function outside(points: Point[]) {
    let penalty = 0

    for (let index = 0; index < points.length; index += 3) {
      const excessX = Math.max(0, Math.abs(points[index].x - centerX) - corridorX)
      const excessY = Math.max(0, Math.abs(points[index].y - centerY) - corridorY)
      penalty += (excessX + excessY) * 1.2
    }

    return penalty
  }

  /* Les branches presque horizontales laissent peu de place aux noms. */
  function flatness(points: Point[]) {
    let penalty = 0

    for (let index = 3; index < points.length; index += 3) {
      const dx = points[index].x - points[index - 3].x
      const dy = points[index].y - points[index - 3].y
      const ratio = Math.abs(dx) / (Math.hypot(dx, dy) || 1)

      if (ratio > 0.8) {
        penalty += (ratio - 0.8) * 2.2
      }
    }

    return penalty
  }

  remember(spinePath.points)

  const placed = new Set<GraphRun>(spine)

  function sideFor(run: GraphRun, node: GraphNode, backward: boolean) {
    const others = (backward ? [...node.outs, ...node.ins] : [...node.ins, ...node.outs])
      .filter(item => item !== run && placed.has(item))
    const host = others[0]?.lane ?? run.lane

    if (run.lane === host) {
      return random() < 0.5 ? 1 : -1
    }

    return run.lane < host ? 1 : -1
  }

  const SHAPES: Array<[number, number]> = [[0.72, 0.28], [0.55, 0.2], [0.95, 0.36], [0.42, 0.14], [0.72, 0.08], [1.15, 0.46], [0.5, 0.04], [0.32, 0.1]]

  function grow(origin: Point, baseAngle: number, preferred: number, length: number, seed: number) {
    let chosen: { points: Point[], score: number } | null = null

    SHAPES.forEach(([spread, settle], shapeIndex) => {
      for (const side of [preferred, -preferred]) {
        for (const variant of [0, 1]) {
          const rnd = seededRandom(seed + shapeIndex * 131 + variant * 7919 + (side > 0 ? 17 : 29))
          const period = 4 + rnd() * 5
          const amplitude = 0.1 + rnd() * 0.12
          const phase = rnd() * Math.PI * 2
          const points = integrate(origin, length, d =>
            baseAngle
            + side * (settle + (spread - settle) * Math.exp(-d / 2))
            + amplitude * Math.sin((Math.PI * 2 * d) / period + phase) * Math.min(1, d / 1.5))
          const score = crowding(points, 1.1) + flatness(points) + outside(points) + (side === preferred ? 0 : 4) + shapeIndex * 0.08 + variant * 0.03

          if (!chosen || score < chosen.score) {
            chosen = { points, score }
          }
        }
      }
    })

    return (chosen as { points: Point[], score: number } | null)?.points ?? [origin]
  }

  let progress = true

  while (progress) {
    progress = false

    const ready = runs
      .filter(run => !placed.has(run) && ((run.start && anchors.has(run.start)) || (run.end && anchors.has(run.end))))
      .sort((a, b) => b.stops.length - a.stops.length)

    for (const run of ready) {
      const count = run.stops.length
      const startAnchor = run.start ? anchors.get(run.start) : undefined
      const endAnchor = run.end ? anchors.get(run.end) : undefined
      let geo: GeoRun

      if (startAnchor && endAnchor) {
        /* Tronçon parallèle : relie deux fourches déjà posées. */
        const a = startAnchor.point
        const d = endAnchor.point
        const chord = Math.hypot(d.x - a.x, d.y - a.y) || 1
        const chordAngle = Math.atan2(d.y - a.y, d.x - a.x)
        const need = count + 1
        const bulge = Math.min(6, Math.max(1.3, Math.sqrt(Math.max(0, need * need - chord * chord)) * 0.5))
        const preferred = sideFor(run, run.start!, false)
        let chosen: { points: Point[], score: number } | null = null

        for (const side of [preferred, -preferred]) {
          const nx = Math.cos(chordAngle + Math.PI / 2) * side * bulge * 1.33
          const ny = Math.sin(chordAngle + Math.PI / 2) * side * bulge * 1.33
          const b = { x: a.x + Math.cos(startAnchor.angle) * chord / 3 + nx, y: a.y + Math.sin(startAnchor.angle) * chord / 3 + ny }
          const c = { x: d.x - Math.cos(endAnchor.angle) * chord / 3 + nx, y: d.y - Math.sin(endAnchor.angle) * chord / 3 + ny }
          const points = cubicPoints(a, b, c, d)
          const score = crowding(points, 1, 1) + outside(points) + (side === preferred ? 0 : 4)

          if (!chosen || score < chosen.score) {
            chosen = { points, score }
          }
        }

        const path = buildPath((chosen as { points: Point[] } | null)?.points ?? [a, d])
        const total = pathLength(path)

        geo = {
          run,
          path,
          stations: run.stops.map((_, index) => (total * (index + 1)) / (count + 1)),
          from: 0,
          to: total,
        }
      } else if (startAnchor) {
        /* Branche qui part d'une fourche. */
        const length = BRANCH_LEAD + (count - 1) + (run.end ? NODE_GAP : 0)
        const path = buildPath(grow(startAnchor.point, startAnchor.angle, sideFor(run, run.start!, false), length, projectSeed.value + run.id * 977))
        const stations = run.stops.map((_, index) => BRANCH_LEAD + index)

        geo = { run, path, stations, from: 0, to: run.end ? pathLength(path) : stations[stations.length - 1] }

        if (run.end && !anchors.has(run.end)) {
          const pose = pointAt(path, pathLength(path))
          anchors.set(run.end, { point: { x: pose.x, y: pose.y }, angle: pose.angle })
        }
      } else {
        /* Branche qui rejoint une fourche : tracée à rebours. */
        const length = BRANCH_LEAD + (count - 1) + (run.start ? NODE_GAP : 0)
        const backward = grow(endAnchor!.point, endAnchor!.angle + Math.PI, -sideFor(run, run.end!, true), length, projectSeed.value + run.id * 977)
        const path = buildPath([...backward].reverse())
        const total = pathLength(path)
        const stations = run.stops.map((_, index) => total - (BRANCH_LEAD + (count - 1 - index)))

        geo = { run, path, stations, from: run.start ? 0 : stations[0], to: total }

        if (run.start && !anchors.has(run.start)) {
          const pose = pointAt(path, 0)
          anchors.set(run.start, { point: { x: pose.x, y: pose.y }, angle: pose.angle })
        }
      }

      geos.set(run, geo)
      placed.add(run)
      remember(geo.path.points)
      progress = true
    }
  }

  /* Tronçons isolés (sans fourche commune) : posés à côté. */
  let offsetX = Math.max(0, ...[...geos.values()].flatMap(geo => geo.path.points.map(point => point.x))) + 4

  for (const run of runs) {
    if (placed.has(run)) {
      continue
    }

    const length = Math.max(0.001, run.stops.length - 1)
    const path = buildPath(integrate({ x: offsetX, y: 0 }, length, () => base))

    geos.set(run, { run, path, stations: run.stops.map((_, index) => index), from: 0, to: length })
    placed.add(run)
    offsetX += 4
  }

  return geos
})

/*
 * ---------------------------------------------------------
 * Mise en page sur la feuille
 * ---------------------------------------------------------
 */
const TOP = 5.5
const SIDE_ROOM = 15.5

/* Largeur de page : 64em, élargie si les branches l'exigent (l'écart entre stations ne change pas). */
const geometryBounds = computed(() => {
  const points: Point[] = []

  mapGeometry.value.forEach((geo) => {
    points.push(...slicePath(geo.path, geo.from, geo.to))
  })

  if (points.length === 0) {
    return null
  }

  return {
    minX: Math.min(...points.map(point => point.x)),
    maxX: Math.max(...points.map(point => point.x)),
  }
})

const pageWidth = computed(() => {
  const bounds = geometryBounds.value
  return bounds ? Math.max(BASE_PAGE_W, (bounds.maxX - bounds.minX) * SCALE + SIDE_ROOM * 2) : BASE_PAGE_W
})

const pageTransform = computed(() => {
  const points: Point[] = []

  mapGeometry.value.forEach((geo) => {
    points.push(...slicePath(geo.path, geo.from, geo.to))
    geo.stations.forEach(value => points.push(pointAt(geo.path, value)))
  })

  if (points.length === 0) {
    return { scale: SCALE, ox: pageWidth.value / 2, oy: TOP }
  }

  const minX = Math.min(...points.map(point => point.x))
  const maxX = Math.max(...points.map(point => point.x))
  const minY = Math.min(...points.map(point => point.y))
  const scale = SCALE

  return {
    scale,
    ox: pageWidth.value / 2 - ((minX + maxX) / 2) * scale,
    oy: TOP - minY * scale,
  }
})

function toPage(point: Point): Point {
  const { scale, ox, oy } = pageTransform.value
  return { x: point.x * scale + ox, y: point.y * scale + oy }
}

const strokes = computed(() => {
  const list: Array<{ key: string, points: Point[] }> = []

  mapGeometry.value.forEach((geo) => {
    if (geo.to - geo.from > 0.001) {
      list.push({ key: `run-${geo.run.id}`, points: slicePath(geo.path, geo.from, geo.to).map(toPage) })
    }
  })

  return list
})

function polyline(points: Point[]) {
  return points.map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x.toFixed(2)} ${point.y.toFixed(2)}`).join(' ')
}

const linePoints = computed(() => strokes.value.flatMap(stroke => stroke.points.filter((_, index) => index % 2 === 0)))

interface Rect { x1: number, y1: number, x2: number, y2: number }

function rectHitsPoint(rect: Rect, point: Point, radius: number) {
  const dx = Math.max(rect.x1 - point.x, 0, point.x - rect.x2)
  const dy = Math.max(rect.y1 - point.y, 0, point.y - rect.y2)
  return dx * dx + dy * dy < radius * radius
}

function rectsOverlap(a: Rect, b: Rect, margin = 0) {
  return a.x1 - margin < b.x2 && a.x2 + margin > b.x1 && a.y1 - margin < b.y2 && a.y2 + margin > b.y1
}

/*
 * ---------------------------------------------------------
 * Stations et étiquettes
 * ---------------------------------------------------------
 */
interface StationModel { key: string, stop: Stop, point: Point }

const stations = computed<StationModel[]>(() => {
  const list: StationModel[] = []

  mapGeometry.value.forEach((geo) => {
    geo.run.stops.forEach((entry, index) => {
      list.push({ key: entry.key, stop: entry.stop, point: toPage(pointAt(geo.path, geo.stations[index])) })
    })
  })

  return list
})

interface Card {
  key: string
  rect: Rect
  tagLines: string[]
  tagWidth: number
  tagHeight: number
  inline: boolean
  rows: Cell[][]
  bullets: string[][]
}

function packCells(cells: Cell[], maxWidth: number) {
  const rows: Cell[][] = []
  let current: Cell[] = []
  let width = 0

  for (const cell of cells) {
    if (current.length > 0 && width + cell.width > maxWidth + 0.01) {
      rows.push(current)
      current = []
      width = 0
    }

    current.push(cell)
    width += cell.width
  }

  if (current.length > 0) {
    rows.push(current)
  }

  return rows
}

function cellsWidth(cells: Cell[]) {
  return cells.reduce((sum, cell) => sum + cell.width, 0)
}

const cards = computed<Card[]>(() => {
  const placed: Card[] = []
  const points = linePoints.value
  const all = stations.value
  const centerX = pageWidth.value / 2

  for (const station of all) {
    const name = (station.stop.$stop.name?.trim() || t('ui.map_editor.toolbox.untitled_stop')).replace(/\s*\n\s*/g, ' ').toUpperCase()
    const tagLines = wrapText(name, TAG_FONT, 700, 12.5)
    const tagWidth = Math.max(...tagLines.map(part => textWidth(part, TAG_FONT, 700))) + 0.95
    /* Un nom trop long passe sur deux lignes dans l'étiquette. */
    const tagHeight = Math.max(TAG_H, tagLines.length * TAG_FONT * 1.08 + 0.52)
    const cells = stopCells(station.stop)
    const places = stopPlaces(station.stop)
    const inline = cells.length > 0 && cells.length <= 2 && tagWidth + cellsWidth(cells) <= 12.5
    const rows = inline ? [] : packCells(cells, Math.max(tagWidth, CELL_W * 6.3))
    const bullets = places.map(place => wrapText(place, BULLET_FONT, 400, BULLET_WRAP))
    const bulletsWidth = Math.max(0, ...bullets.map(lines => Math.max(...lines.map(part => textWidth(part, BULLET_FONT, 400))) + 1.15))
    const width = Math.max(tagWidth + (inline ? cellsWidth(cells) : 0), ...rows.map(cellsWidth), bulletsWidth)
    const bulletLines = bullets.reduce((sum, lines) => sum + lines.length, 0)
    const height = tagHeight + rows.length * CELL_H + (bullets.length > 0 ? 0.4 + bulletLines * BULLET_FONT * BULLET_LH : 0)
    const p = station.point
    const outer = p.x >= centerX ? 1 : -1
    const candidates: Array<{ rect: Rect, cost: number }> = []

    for (const [distance, extra] of [[CARD_GAP, 0], [CARD_GAP + 1.6, 6], [CARD_GAP + 3.4, 12], [CARD_GAP + 5.6, 18]] as const) {
      for (const side of [outer, -outer]) {
        const x1 = side > 0 ? p.x + distance : p.x - distance - width
        const sideCost = side === outer ? 0 : 3

        candidates.push(
          { rect: { x1, x2: x1 + width, y1: p.y - tagHeight / 2, y2: p.y - tagHeight / 2 + height }, cost: extra + sideCost },
          { rect: { x1, x2: x1 + width, y1: p.y - height / 2, y2: p.y + height / 2 }, cost: extra + sideCost + 0.8 },
          { rect: { x1, x2: x1 + width, y1: p.y + tagHeight / 2 - height, y2: p.y + tagHeight / 2 }, cost: extra + sideCost + 1.2 },
        )
      }

      for (const dy of [-1, 1]) {
        for (const shift of [0.6, 0.5, 0.15]) {
          const x1 = p.x - width * shift
          const y1 = dy < 0 ? p.y - distance - height : p.y + distance

          candidates.push({ rect: { x1, x2: x1 + width, y1, y2: y1 + height }, cost: extra + 2 + (dy > 0 ? 0.4 : 0) + Math.abs(shift - 0.5) })
        }
      }
    }

    let best: { rect: Rect, score: number } | null = null

    for (const candidate of candidates) {
      const rect = candidate.rect
      let score = candidate.cost

      if (rect.x1 < 0.9 || rect.x2 > pageWidth.value - 0.9 || rect.y1 < 0.9) {
        score += 1000
      }

      for (const other of placed) {
        if (rectsOverlap(rect, other.rect, 0.45)) {
          score += 500
        }
      }

      let lineHits = 0

      for (const point of points) {
        if (rectHitsPoint(rect, point, LINE_W / 2 + 0.45)) {
          lineHits += 1
        }
      }

      score += Math.min(400, lineHits * 25)

      for (const other of all) {
        if (rectHitsPoint(rect, other.point, STATION_R + 0.4)) {
          score += 300
        }
      }

      if (!best || score < best.score) {
        best = { rect, score }
      }
    }

    if (best) {
      placed.push({ key: station.key, rect: best.rect, tagLines, tagWidth, tagHeight, inline, rows: inline ? [cells] : rows, bullets })
    }
  }

  return placed
})

/*
 * ---------------------------------------------------------
 * Quartiers, hauteur de page, indice de ligne, décors
 * ---------------------------------------------------------
 */
const districts = computed(() => {
  const result: Array<{ key: string, text: string, rect: Rect }> = []
  const blocked: Rect[] = cards.value.map(card => card.rect)
  const points = linePoints.value
  const seen = new Set<string>()

  stopCommunes.value.forEach((name, stopId) => {
    const text = name.toUpperCase()
    const station = stations.value.find(item => item.stop.id === stopId)

    if (!station || seen.has(text)) {
      return
    }

    seen.add(text)

    const w = textWidth(text, DISTRICT_FONT, 400) * 1.08 + 0.3
    const h = DISTRICT_FONT * 1.2
    let best: { rect: Rect, score: number } | null = null

    for (const distance of [4, 6, 8.5, 11, 14]) {
      for (let step = 0; step < 16; step++) {
        const angle = (step / 16) * Math.PI * 2
        const cx = station.point.x + Math.cos(angle) * distance
        const cy = station.point.y + Math.sin(angle) * distance
        const rect = { x1: cx - w / 2, x2: cx + w / 2, y1: cy - h / 2, y2: cy + h / 2 }
        let score = distance

        if (rect.x1 < 1 || rect.x2 > pageWidth.value - 1 || rect.y1 < 1) {
          score += 500
        }

        for (const other of blocked) {
          if (rectsOverlap(rect, other, 0.6)) {
            score += 200
          }
        }

        if (points.some(point => rectHitsPoint(rect, point, 1))) {
          score += 150
        }

        if (!best || score < best.score) {
          best = { rect, score }
        }
      }
    }

    if (best && best.score < 400) {
      blocked.push(best.rect)
      result.push({ key: stopId, text, rect: best.rect })
    }
  })

  return result
})

const pageHeight = computed(() => {
  const bottoms = [
    ...linePoints.value.map(point => point.y),
    ...cards.value.map(card => card.rect.y2),
    ...districts.value.map(item => item.rect.y2),
  ]

  return Math.max(32, Math.max(TOP, ...bottoms) + 5)
})

const lineBadge = computed(() => {
  const blocked: Rect[] = [...cards.value.map(card => card.rect), ...districts.value.map(item => item.rect)]
  const points = linePoints.value
  const height = pageHeight.value
  let best: { x: number, y: number, score: number } | null = null

  for (const x of [pageWidth.value - BADGE_R - 2.2, BADGE_R + 2.2]) {
    for (let y = BADGE_R + 2; y <= height - BADGE_R - 3; y += 1.5) {
      const rect = { x1: x - BADGE_R, x2: x + BADGE_R, y1: y - BADGE_R, y2: y + BADGE_R }
      let score = Math.abs(y - height * 0.45) * 0.05 + (x < pageWidth.value / 2 ? 1 : 0)

      for (const other of blocked) {
        if (rectsOverlap(rect, other, 0.8)) {
          score += 100
        }
      }

      if (points.some(point => Math.hypot(point.x - x, point.y - y) < BADGE_R + 1.2)) {
        score += 100
      }

      if (!best || score < best.score) {
        best = { x, y, score }
      }
    }
  }

  return best ?? { x: pageWidth.value - BADGE_R - 2.2, y: BADGE_R + 2, score: 0 }
})

const badgeFont = computed(() => Math.min(4.1, (BADGE_R * 1.45) / Math.max(0.5, textWidth(indexText.value || '•', 1, 800))))

/* Bande de fleuve qui traverse la page en diagonale. */
const river = computed(() => {
  const height = pageHeight.value
  const top = height * 0.42
  const drop = height * 0.14
  const band = Math.min(8, height * 0.075)
  const left = [-2, top]
  const right = [pageWidth.value + 2, top + drop]

  return `M ${left[0]} ${left[1]} C ${pageWidth.value * 0.35} ${top + drop * 0.15} ${pageWidth.value * 0.65} ${top + drop * 0.8} ${right[0]} ${right[1]} L ${right[0]} ${right[1] + band} C ${pageWidth.value * 0.65} ${top + drop * 0.8 + band} ${pageWidth.value * 0.35} ${top + drop * 0.15 + band} ${left[0]} ${left[1] + band} Z`
})

/* Quelques arbres génériques dans les espaces libres. */
const trees = computed(() => {
  const random = seededRandom(projectSeed.value ^ 0x7EE)
  const blocked: Rect[] = [
    ...cards.value.map(card => card.rect),
    ...districts.value.map(item => item.rect),
    { x1: lineBadge.value.x - BADGE_R, x2: lineBadge.value.x + BADGE_R, y1: lineBadge.value.y - BADGE_R, y2: lineBadge.value.y + BADGE_R },
  ]
  const points = linePoints.value
  const result: Array<{ key: string, x: number, y: number, size: number }> = []
  const clusters = Math.max(2, Math.min(5, Math.round(pageHeight.value / 30)))

  for (let attempt = 0; attempt < 60 && result.length < clusters * 3; attempt++) {
    const x = 3 + random() * (pageWidth.value - 6)
    const y = 4 + random() * (pageHeight.value - 9)
    const rect = { x1: x - 3.2, x2: x + 3.2, y1: y - 2.4, y2: y + 1.2 }

    if (blocked.some(other => rectsOverlap(rect, other, 0.6)) || points.some(point => rectHitsPoint(rect, point, 1))) {
      continue
    }

    blocked.push(rect)

    const count = 2 + Math.floor(random() * 2)

    for (let index = 0; index < count; index++) {
      result.push({ key: `tree-${attempt}-${index}`, x: x - 2 + index * 1.9 + random() * 0.4, y: y + (index % 2) * 0.5, size: 0.85 + random() * 0.35 })
    }
  }

  return result
})

function treePath(x: number, y: number, size: number) {
  const r = 0.62 * size
  const cy = y - 1.1 * size

  return `M ${x} ${y} L ${x} ${cy + r * 0.3} M ${x - r} ${cy} a ${r} ${r} 0 1 1 ${r * 2} 0 a ${r} ${r * 0.9} 0 0 1 ${-r * 2} 0 z`
}

const creditText = 'Inspiré des dépliants de ligne Astuce — document non officiel'
</script>

<template>
  <div
    class="ast-plan"
    :style="{
      'width': `${pageWidth}em`,
      'height': `${pageHeight}em`,
      'background': BG,
      '--ast-tag': TAG,
      '--ast-tag-text': TAG_TEXT,
    }"
  >
    <svg
      class="ast-svg"
      :viewBox="`0 0 ${pageWidth} ${pageHeight}`"
      :width="`${pageWidth}em`"
      :height="`${pageHeight}em`"
      aria-hidden="true"
    >
      <path
        :d="river"
        :style="{ fill: 'rgba(255, 255, 255, 0.2)' }"
      />

      <path
        v-for="tree in trees"
        :key="tree.key"
        :d="treePath(tree.x, tree.y, tree.size)"
        fill="none"
        :stroke="WHITE"
        stroke-width="0.13"
        stroke-linecap="round"
        stroke-linejoin="round"
      />

      <g
        fill="none"
        :stroke="WHITE"
        stroke-linecap="round"
        stroke-linejoin="round"
      >
        <path
          v-for="stroke in strokes"
          :key="stroke.key"
          :d="polyline(stroke.points)"
          :stroke-width="LINE_W"
        />
      </g>

      <circle
        v-for="station in stations"
        :key="`station-${station.key}`"
        :cx="station.point.x"
        :cy="station.point.y"
        :r="STATION_R"
        :fill="station.stop.$stop.closed ? '#6f8fa6' : BG"
        :stroke="WHITE"
        :stroke-width="STATION_STROKE"
        :stroke-dasharray="station.stop.$stop.future ? '0.3 0.2' : undefined"
      />

      <circle
        :cx="lineBadge.x"
        :cy="lineBadge.y"
        :r="BADGE_R"
        fill="none"
        :stroke="WHITE"
        stroke-width="0.22"
      />
    </svg>

    <div
      class="ast-badge"
      :style="{
        left: `${lineBadge.x - BADGE_R}em`,
        top: `${lineBadge.y - BADGE_R}em`,
        width: `${BADGE_R * 2}em`,
        height: `${BADGE_R * 2}em`,
      }"
    >
      <span :style="{ fontSize: `${badgeFont}em` }">{{ indexText }}</span>
    </div>

    <div
      v-for="district in districts"
      :key="`district-${district.key}`"
      class="ast-district"
      :style="{ left: `${district.rect.x1}em`, top: `${district.rect.y1}em`, width: `${district.rect.x2 - district.rect.x1}em` }"
    >
      <span :style="{ fontSize: `${DISTRICT_FONT}em` }">{{ district.text }}</span>
    </div>

    <div
      v-for="card in cards"
      :key="`card-${card.key}`"
      class="ast-card"
      :style="{ left: `${card.rect.x1}em`, top: `${card.rect.y1}em`, width: `${card.rect.x2 - card.rect.x1}em` }"
    >
      <div
        class="ast-head"
        :style="{ height: `${card.tagHeight}em` }"
      >
        <span
          class="ast-tag"
          :class="{ 'has-cells': card.rows.length > 0 && !card.inline }"
          :style="{ width: `${card.tagWidth}em`, height: `${card.tagHeight}em` }"
        >
          <span
            v-for="(part, index) in card.tagLines"
            :key="`tag-${index}`"
            :style="{ fontSize: `${TAG_FONT}em` }"
          >{{ part }}</span>
        </span>
        <template v-if="card.inline">
          <span
            v-for="cell in card.rows[0]"
            :key="cell.key"
            class="ast-cell"
            :class="{ 'is-ring': cell.ring }"
            :style="{ width: `${cell.width}em`, height: `${card.tagHeight}em`, background: cell.image ? 'transparent' : cell.color, color: cell.textColor }"
          >
            <img
              v-if="cell.image"
              :src="cell.image"
              alt=""
            >
            <span
              v-else
              :style="{ fontSize: `${cell.text.length >= 3 ? 0.9 : 1.08}em` }"
            >{{ cell.text }}</span>
          </span>
        </template>
      </div>

      <template v-if="!card.inline">
        <div
          v-for="(row, rowIndex) in card.rows"
          :key="`cells-${rowIndex}`"
          class="ast-cells"
          :style="{ height: `${CELL_H}em` }"
        >
          <span
            v-for="cell in row"
            :key="cell.key"
            class="ast-cell"
            :class="{ 'is-ring': cell.ring }"
            :style="{ width: `${cell.width}em`, height: `${CELL_H}em`, background: cell.image ? 'transparent' : cell.color, color: cell.textColor }"
          >
            <img
              v-if="cell.image"
              :src="cell.image"
              alt=""
            >
            <span
              v-else
              :style="{ fontSize: `${cell.text.length >= 3 ? 0.9 : 1.08}em` }"
            >{{ cell.text }}</span>
          </span>
        </div>
      </template>

      <ul
        v-if="card.bullets.length > 0"
        class="ast-places"
        :style="{ marginTop: '0.4em' }"
      >
        <li
          v-for="(lines, index) in card.bullets"
          :key="`place-${index}`"
          :style="{ fontSize: `${BULLET_FONT}em` }"
        >
          <span
            v-for="(part, partIndex) in lines"
            :key="`place-${index}-${partIndex}`"
          >{{ part }}</span>
        </li>
      </ul>
    </div>

    <div class="ast-credit">
      <span>{{ signature }} · {{ creditText }}</span>
    </div>
  </div>
</template>

<style>
/* Roboto Condensed (licence SIL OFL 1.1). */
@font-face {
  font-family: 'CLU Astuce Condensed';
  src: url('~/assets/fonts/RobotoCondensed-Regular.woff2') format('woff2');
  font-weight: 400;
  font-style: normal;
  font-display: block;
}

@font-face {
  font-family: 'CLU Astuce Condensed';
  src: url('~/assets/fonts/RobotoCondensed-Bold.woff2') format('woff2');
  font-weight: 700;
  font-style: normal;
  font-display: block;
}

@font-face {
  font-family: 'CLU Astuce Condensed';
  src: url('~/assets/fonts/RobotoCondensed-ExtraBold.woff2') format('woff2');
  font-weight: 800;
  font-style: normal;
  font-display: block;
}
</style>

<style scoped lang="scss">
.ast-plan {
  position: relative;
  overflow: hidden;

  font-family: 'CLU Astuce Condensed', 'Roboto Condensed', sans-serif;
  font-size: 16px;
  line-height: 1;
  color: #ffffff;

  -webkit-font-smoothing: antialiased;
  text-rendering: geometricPrecision;
}

.ast-svg {
  position: absolute;
  inset: 0;
  display: block;
}

.ast-badge {
  position: absolute;
  display: flex;
  align-items: center;
  justify-content: center;

  span {
    font-weight: 800;
    line-height: 1;
    letter-spacing: .01em;
  }
}

.ast-district {
  position: absolute;
  text-align: center;
  white-space: nowrap;

  span {
    display: block;

    font-weight: 400;
    letter-spacing: .08em;
    line-height: 1.2;
  }
}

.ast-card {
  position: absolute;
}

.ast-head {
  display: flex;
  align-items: stretch;
}

.ast-tag {
  box-sizing: border-box;
  flex: 0 0 auto;

  display: inline-flex;
  align-items: center;
  justify-content: center;

  flex-direction: column;

  background: var(--ast-tag);
  border-radius: .3em;
  color: var(--ast-tag-text);

  &.has-cells {
    border-bottom-left-radius: 0;
    border-bottom-right-radius: 0;
  }

  span {
    display: block;

    font-weight: 700;
    line-height: 1.08;
    letter-spacing: .01em;
    white-space: nowrap;
  }
}

.ast-cells {
  display: flex;
}

.ast-cell {
  position: relative;
  box-sizing: border-box;
  flex: 0 0 auto;

  display: inline-flex;
  align-items: center;
  justify-content: center;

  span {
    position: relative;
    font-weight: 700;
    line-height: 1;
    letter-spacing: -.02em;
  }

  img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: contain;
  }

  /* Lignes fortes : pastille ronde cerclée de blanc sur le carré. */
  &.is-ring::before {
    content: '';
    position: absolute;
    inset: .08em;
    border: .09em solid rgba(255, 255, 255, .9);
    border-radius: 50%;
  }
}

.ast-places {
  margin: 0;
  padding: 0;
  list-style: none;

  li {
    position: relative;
    display: flex;
    flex-direction: column;

    padding-left: 1.15em;
    margin-top: .05em;

    font-weight: 400;
    line-height: 1.17;

    &::before {
      content: '';
      position: absolute;
      left: .18em;
      top: .32em;

      width: .5em;
      height: .5em;
      box-sizing: border-box;

      border: .12em solid #ffffff;
      border-radius: 50%;
    }

    span {
      display: block;
      white-space: nowrap;
    }
  }
}

.ast-credit {
  position: absolute;
  left: 1.4em;
  bottom: .9em;

  span {
    display: block;

    font-size: .7em;
    color: rgba(255, 255, 255, .62);
  }
}
</style>
