<script setup lang="ts">
import { useDocumentSignature } from '~/composables/useDocumentSignature'
const signature = useDocumentSignature()

/*
 * =========================================================
 * APERÇU « CLU DESIGN » (lecture seule)
 * =========================================================
 *
 * Présentation propre à CLU, façon application de transport :
 * - à gauche, une fiche : « Ligne [indice] », direction (inversable),
 *   liste des arrêts avec le tracé, les correspondances, l'accessibilité
 *   et un temps de parcours ESTIMÉ depuis le départ ;
 * - à droite, une carte claire avec le tracé de la ligne et le nom
 *   des arrêts.
 *
 * Les temps sont estimés à partir du mode de transport (CLU ne stocke
 * pas d'horaires) et présentés comme tels. Le fond de carte est généré :
 * aucune rue ni lieu réel n'est représenté.
 *
 * Toute la topologie vient du calcul déjà utilisé par les autres
 * aperçus dans LineCanvas.vue. Ce composant ne modifie JAMAIS le projet
 * (le bouton d'inversion ne change que l'affichage).
 *
 * Unité : 1em = 16px.
 */
import type { FunctionalComponent } from 'vue'
import { storeToRefs } from 'pinia'
import { computed, h, ref } from 'vue'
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

/* Sens d'affichage de la liste (n'affecte jamais le projet). */
const reversed = ref(false)

/*
 * ---------------------------------------------------------
 * Charte CLU Design
 * ---------------------------------------------------------
 */
const NAVY = '#13233a'
const TEXT = '#1f2937'
const MUTED = '#6b7280'
const PANEL_BG = '#dfe5ec'
const CHIP_BG = '#f1f3f6'
const MAP_BG = '#f2f3f3'
const MAP_ROAD = '#ffffff'
const MAP_CASING = '#e3e5e6'
const MAP_PARK = '#e4ecdc'
const MAP_WATER = '#d5e3ed'
const MAP_RAIL = '#c9ccce'
const DEFAULT_COLOR = '#1d4fa3'

/* Fiche */
const PAD = 1.5
const PANEL_W = 36
const PANEL_PAD_X = 1.6
const PANEL_PAD_TOP = 1.9
const PANEL_PAD_BOTTOM = 1.4
const HEAD_H = 2.9
const DIRECTION_H = 2.6
const SECTION_GAP = 1.2
const FOOT_H = 2.7
const LIST_PAD_Y = 1.05
const LIST_PAD_X = 1.25
const ROW_PITCH = 3.2
const FORK_ROW_H = 1.7
const LANE_STEP = 1.35
const RIGHT_COL = 8.6
const NAME_FONT = 1.02
const NAME_LH = 1.3
const SUB_FONT = 0.8
const BADGE = 1.25
const BADGE_GAP = 0.14

/* Carte */
const MAP_GAP = 1.6
const MAP_MIN_W = 42
const MAP_LINE = 0.58
const MAP_STATION_R = 0.42
const MAP_LABEL_FONT = 0.82

interface ModeMeta { order: number, minutes: number, shape: 'circle' | 'square', word: string }

const MODE_META: Record<Mode, ModeMeta> = {
  METRO: { order: 0, minutes: 1.6, shape: 'circle', word: 'Métro' },

  VAL: { order: 0, minutes: 1.6, shape: 'circle', word: 'Métro' },
  TRAM: { order: 1, minutes: 2, shape: 'square', word: 'Tramway' },
  TRAM_TRAIN: { order: 1, minutes: 2, shape: 'square', word: 'Tramway' },
  FUNICULAR: { order: 1, minutes: 2, shape: 'square', word: 'Tramway' },
  CABLE: { order: 2, minutes: 3, shape: 'square', word: 'Câble' },
  RER: { order: 3, minutes: 3.5, shape: 'square', word: 'RER' },
  TRAIN: { order: 4, minutes: 4.5, shape: 'square', word: 'Train' },
  TRAIN_RER: { order: 4, minutes: 4, shape: 'square', word: 'Train' },
  BRT: { order: 5, minutes: 2, shape: 'circle', word: 'Bus' },
  BUS: { order: 6, minutes: 2.4, shape: 'circle', word: 'Bus' },
  NOCTILIEN: { order: 7, minutes: 2.4, shape: 'circle', word: 'Bus de nuit' },
  BOAT: { order: 8, minutes: 6, shape: 'circle', word: 'Bateau' },
  VELO: { order: 9, minutes: 3, shape: 'circle', word: 'Vélo' },
}

function modeMeta(mode: Mode | null | undefined): ModeMeta {
  return MODE_META[mode ?? 'METRO'] ?? MODE_META.METRO
}

const mainMode = computed<Mode>(() => line.value.mode ?? 'METRO')

/*
 * ---------------------------------------------------------
 * Largeur réelle des caractères (Poppins, en em)
 * ---------------------------------------------------------
 */
const FONT_CHARS = ' !"#$%&\'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[\\]^_`abcdefghijklmnopqrstuvwxyz{|}~àâäéèêëîïôöùûüçÀÂÄÉÈÊËÎÏÔÖÙÛÜÇœŒ’–—«»·'
const W400 = [267, 298, 292, 840, 622, 759, 739, 159, 454, 454, 486, 683, 198, 551, 210, 476, 628, 320, 575, 589, 629, 628, 635, 546, 631, 630, 213, 264, 555, 723, 539, 524, 1013, 674, 613, 772, 707, 513, 504, 778, 692, 246, 530, 599, 432, 861, 703, 786, 579, 788, 608, 587, 541, 675, 676, 976, 621, 584, 541, 423, 658, 423, 629, 733, 257, 676, 676, 607, 676, 620, 329, 676, 640, 246, 248, 515, 246, 1030, 640, 640, 676, 676, 373, 522, 364, 640, 561, 820, 479, 563, 455, 462, 291, 462, 519, 676, 676, 676, 620, 620, 620, 620, 246, 246, 640, 640, 640, 640, 640, 607, 674, 674, 674, 513, 513, 513, 513, 246, 246, 786, 786, 675, 675, 675, 772, 1080, 1086, 219, 677, 885, 461, 461, 212]
const W600 = [238, 354, 364, 887, 654, 829, 778, 195, 485, 485, 518, 674, 254, 583, 260, 486, 646, 362, 574, 599, 661, 644, 640, 548, 643, 626, 263, 324, 584, 738, 567, 538, 1051, 716, 643, 768, 717, 532, 530, 768, 717, 278, 570, 663, 459, 899, 735, 785, 608, 787, 641, 609, 577, 697, 711, 1024, 686, 636, 576, 497, 756, 496, 680, 790, 271, 678, 678, 602, 678, 617, 345, 678, 661, 278, 278, 584, 278, 1048, 661, 638, 678, 678, 404, 545, 388, 661, 599, 844, 540, 605, 483, 508, 309, 508, 592, 678, 678, 678, 617, 617, 617, 617, 290, 290, 638, 638, 661, 661, 661, 602, 716, 716, 716, 532, 532, 532, 532, 278, 278, 785, 785, 697, 697, 697, 768, 1052, 1072, 275, 702, 927, 521, 521, 270]

function widthTable(values: number[]) {
  return new Map<string, number>(
    Array.from(FONT_CHARS).map((char, index) => [char, (values[index] ?? 600) / 1000]),
  )
}

const TABLES: Record<400 | 600, Map<string, number>> = {
  400: widthTable(W400),
  600: widthTable(W600),
}

function textWidth(text: string, size: number, weight: 400 | 600 = 400) {
  const table = TABLES[weight]
  let width = 0

  for (const char of text) {
    width += table.get(char) ?? 0.62
  }

  return width * size
}

/* Retour à la ligne mot par mot. */
function wrapText(text: string, size: number, weight: 400 | 600, maxWidth: number) {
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
  return luminance(color) >= 0.7 ? TEXT : '#ffffff'
}

function sameColor(a: string | null | undefined, b: string | null | undefined) {
  return (a ?? '').trim().toLowerCase() === (b ?? '').trim().toLowerCase()
}

/*
 * ---------------------------------------------------------
 * Pastilles de correspondance
 * ---------------------------------------------------------
 */
interface Badge {
  key: string
  text: string
  color: string
  textColor: string
  shape: 'circle' | 'square'
  image: string | null
  width: number
  order: number
}

function makeBadge(mode: Mode, text: string, color: string, image: string | null, key: string): Badge {
  const meta = modeMeta(mode)
  const fontSize = text.length >= 3 ? 0.6 : 0.72

  return {
    key,
    text,
    color,
    textColor: readableOn(color),
    shape: meta.shape,
    image,
    width: image ? BADGE * 1.4 : Math.max(BADGE, textWidth(text, fontSize, 600) + 0.42),
    order: meta.order,
  }
}

function describeIndex(mode: Mode, index: LineIndex | null, fallbackColor: string | null, key: string): Badge | null {
  if (index === null) {
    return null
  }

  if (isBuiltin(index)) {
    const builtin = findLineByValue(index)
    return makeBadge(mode, index.$builtinLineIndex.index, fallbackColor || builtin?.color || '#7c7c7c', null, key)
  }

  if (isCustom(index)) {
    const custom = findIndexById(index.$customLineIndex.id)
    const raw = custom
      ? `${custom.prefix ?? ''}${custom.index ?? ''}${custom.suffix ?? ''}`.trim()
      : '?'

    return makeBadge(mode, raw || '•', fallbackColor || custom?.color || '#7c7c7c', custom?.image ?? null, key)
  }

  return null
}

function stopBadges(stop: Stop): Badge[] {
  const badges: Badge[] = []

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

      if (elementData.customPictogram?.image) {
        badges.push(makeBadge(mode, '', 'transparent', elementData.customPictogram.image, element.id))
        continue
      }

      const badge = describeIndex(mode, elementData.lineIndex, null, element.id)

      if (badge) {
        badges.push(badge)
      }
    }

    for (const legacy of data.customConnections ?? []) {
      if (legacy.image) {
        badges.push(makeBadge(mode, '', 'transparent', legacy.image, legacy.id))
      }
    }
  }

  for (const legacy of stop.$stop.customConnections ?? []) {
    if (legacy.image) {
      badges.push(makeBadge(legacy.mode ?? 'BUS', '', 'transparent', legacy.image, legacy.id))
    }
  }

  const seen = new Set<string>()

  return badges
    .filter((badge) => {
      const key = badge.image ?? `${badge.text}|${badge.color}`

      if (seen.has(key)) {
        return false
      }

      seen.add(key)
      return true
    })
    .sort((a, b) => a.order - b.order)
}

function wrapBadges(badges: Badge[], maxWidth: number) {
  const lines: Badge[][] = []
  let current: Badge[] = []
  let width = 0

  for (const badge of badges) {
    const extra = (current.length > 0 ? BADGE_GAP : 0) + badge.width

    if (current.length > 0 && width + extra > maxWidth) {
      lines.push(current)
      current = []
      width = 0
    }

    width += (current.length > 0 ? BADGE_GAP : 0) + badge.width
    current.push(badge)
  }

  if (current.length > 0) {
    lines.push(current)
  }

  return lines
}

/*
 * ---------------------------------------------------------
 * Identité de la ligne
 * ---------------------------------------------------------
 */
const mainColor = computed(() => {
  if (line.value.color) {
    return line.value.color
  }

  const index = line.value.index

  if (index && isBuiltin(index)) {
    return findLineByValue(index)?.color ?? DEFAULT_COLOR
  }

  return DEFAULT_COLOR
})

const mainBadge = computed(() => describeIndex(mainMode.value, line.value.index, mainColor.value, 'main'))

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

function laneColorAtRow(laneNumber: number, rowIndex: number) {
  let color = laneMap.value.get(laneNumber)?.color ?? mainColor.value
  const events = props.laneColorEvents.get(laneNumber)

  if (events) {
    let latest = -Infinity

    events.forEach((eventColor, eventRow) => {
      if (eventRow <= rowIndex && eventRow >= latest) {
        latest = eventRow
        color = eventColor
      }
    })
  }

  return color
}

function stopLineColor(laneNumber: number, rowIndex: number) {
  const local = props.localRanges.find(
    range =>
      range.lane === laneNumber
      && (range.startRow === rowIndex || range.endRow === rowIndex),
  )

  return local?.color ?? laneColorAtRow(laneNumber, rowIndex)
}

function localColorBetween(laneNumber: number, rowA: number, rowB: number) {
  const low = Math.min(rowA, rowB)
  const high = Math.max(rowA, rowB)

  return props.localRanges.find(
    range =>
      range.lane === laneNumber
      && Math.min(range.startRow, range.endRow) <= low
      && Math.max(range.startRow, range.endRow) >= high,
  )?.color ?? null
}

const visibleLanes = computed(() => {
  const set = new Set<number>()

  for (const item of props.rows) {
    item.row.stops.forEach(entry => set.add(entry.lane))
    item.row.forks.forEach((fork) => {
      set.add(fork.fromLane)
      set.add(fork.toLane)
    })
  }

  if (set.size === 0) {
    set.add(0)
  }

  return [...set].sort((a, b) => a - b)
})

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

/* Même graphe dans le sens de lecture choisi. */
const displayGraph = computed<LineGraph>(() => {
  const graph = projectGraph.value

  if (!reversed.value) {
    return graph
  }

  const nodes = new Map<GraphNode, GraphNode>(
    graph.nodes.map(node => [node, { id: node.id, rowIndex: node.rowIndex, ins: [], outs: [] }]),
  )
  const runs = new Map<GraphRun, GraphRun>(
    graph.runs.map(run => [run, {
      id: run.id,
      lane: run.lane,
      stops: [...run.stops].reverse(),
      rows: [...run.rows].reverse(),
      start: run.end ? nodes.get(run.end) ?? null : null,
      end: run.start ? nodes.get(run.start) ?? null : null,
    }]),
  )

  graph.nodes.forEach((node) => {
    const copy = nodes.get(node)!
    copy.ins = node.outs.map(run => runs.get(run)!)
    copy.outs = node.ins.map(run => runs.get(run)!)
  })

  return { runs: [...runs.values()], nodes: [...nodes.values()] }
})

function displayPosition(rowIndex: number) {
  return reversed.value ? -rowIndex : rowIndex
}

/*
 * Ordre de lecture : chaque tronçon est listé d'un seul tenant.
 * Avant un tronçon, on liste tout ce qui y arrive (les branches qui
 * fusionnent), la branche de même voie en dernier pour qu'elle soit
 * suivie directement de sa continuation. Après une fourche, la branche
 * la plus courte passe en premier.
 */
const listOrder = computed<GraphRun[]>(() => {
  const graph = displayGraph.value
  const upstream = new Map<GraphRun, number>()
  const order: GraphRun[] = []
  const emitted = new Set<GraphRun>()

  function upstreamSize(run: GraphRun): number {
    const known = upstream.get(run)

    if (known !== undefined) {
      return known
    }

    upstream.set(run, run.stops.length)
    const size = run.stops.length + (run.start?.ins ?? []).reduce((sum, pred) => sum + upstreamSize(pred), 0)
    upstream.set(run, size)
    return size
  }

  function emit(run: GraphRun) {
    if (emitted.has(run)) {
      return
    }

    emitted.add(run)

    const preds = [...(run.start?.ins ?? [])].sort((a, b) =>
      Number(a.lane === run.lane) - Number(b.lane === run.lane)
      || upstreamSize(b) - upstreamSize(a))

    preds.forEach(emit)
    order.push(run)
  }

  const startKey = (run: GraphRun) => displayPosition(run.start ? run.start.rowIndex : run.rows[0])

  const sinks = graph.runs
    .filter(run => !run.end)
    .sort((a, b) => startKey(a) - startKey(b) || a.stops.length - b.stops.length)

  sinks.forEach(emit)
  ;[...graph.runs].sort((a, b) => startKey(a) - startKey(b)).forEach(emit)

  return order
})

/*
 * ---------------------------------------------------------
 * Liste (colonne de gauche)
 * ---------------------------------------------------------
 */
function columnX(column: number) {
  return column * LANE_STEP + 0.7
}

const gutterWidth = computed(() => (visibleLanes.value.length - 1) * LANE_STEP + 2.2)

const listInnerWidth = computed(() => PANEL_W - PANEL_PAD_X * 2 - LIST_PAD_X * 2)

const nameWidth = computed(() => listInnerWidth.value - gutterWidth.value - RIGHT_COL)

interface StopModel {
  key: string
  stop: Stop
  lane: number
  rowIndex: number
  nameLines: string[]
  subtitle: string | null
  badgeLines: Badge[][]
  terminus: boolean
  accessible: boolean
  minutes: number
  color: string
}

interface ListEntry { key: string, model: StopModel, top: number, height: number, column: number, runId: number }

interface ListZone { node: GraphNode, top: number, bottom: number }

interface ListLayout {
  entries: ListEntry[]
  zones: Map<GraphNode, ListZone>
  columns: Map<GraphRun, number>
  spans: Map<GraphRun, { top: number, bottom: number }>
  height: number
}

const endpointIds = computed(() => new Set(props.endpointStopIds))

function minutesPerStep() {
  return modeMeta(mainMode.value).minutes
}

function makeStopModel(entry: NetStop, rowIndex: number, minutes: number): StopModel {
  const stop = entry.stop
  const name = stop.$stop.name?.trim() || t('ui.map_editor.toolbox.untitled_stop')
  const terminus = endpointIds.value.has(stop.id) || stop.$stop.terminus

  return {
    key: entry.key,
    stop,
    lane: entry.lane,
    rowIndex,
    nameLines: wrapText(name, NAME_FONT, terminus ? 600 : 400, nameWidth.value),
    subtitle: stop.$stop.subtitle?.trim() || null,
    badgeLines: wrapBadges(stopBadges(stop), nameWidth.value),
    terminus,
    accessible: stop.$stop.accessible === true || line.value.fullyAccessible,
    minutes,
    color: stopLineColor(entry.lane, rowIndex),
  }
}

function modelHeight(model: StopModel) {
  return Math.max(
    ROW_PITCH,
    model.nameLines.length * NAME_FONT * NAME_LH
    + (model.subtitle ? SUB_FONT * 1.25 : 0)
    + (model.badgeLines.length > 0
      ? 0.22 + model.badgeLines.length * BADGE + (model.badgeLines.length - 1) * 0.14
      : 0)
    + 0.95,
  )
}

const listLayout = computed<ListLayout>(() => {
  const entries: ListEntry[] = []
  const zones = new Map<GraphNode, ListZone>()
  const columns = new Map<GraphRun, number>()
  const spans = new Map<GraphRun, { top: number, bottom: number }>()
  const nodeTime = new Map<GraphNode, number>()
  const runEntries = new Map<GraphRun, ListEntry[]>()
  const step = minutesPerStep()
  let cursor = 0

  for (const run of listOrder.value) {
    if (run.start && !zones.has(run.start)) {
      zones.set(run.start, { node: run.start, top: cursor, bottom: cursor + FORK_ROW_H })
      cursor += FORK_ROW_H
    }

    let minutes = run.start ? (nodeTime.get(run.start) ?? 0) + step : 0
    const own: ListEntry[] = []

    run.stops.forEach((entry, index) => {
      if (index > 0) {
        minutes += step
      }

      const model = makeStopModel(entry, run.rows[index], minutes)
      const height = modelHeight(model)
      const item = { key: entry.key, model, top: cursor, height, column: 0, runId: run.id }

      own.push(item)
      entries.push(item)
      cursor += height
    })

    runEntries.set(run, own)

    if (run.end) {
      nodeTime.set(run.end, Math.max(nodeTime.get(run.end) ?? 0, minutes))
    }
  }

  /* Étendue verticale du trait de chaque tronçon. */
  for (const run of listOrder.value) {
    const own = runEntries.get(run) ?? []
    const first = own[0]
    const last = own[own.length - 1]
    const startZone = run.start ? zones.get(run.start) : undefined
    const endZone = run.end ? zones.get(run.end) : undefined

    spans.set(run, {
      top: startZone ? startZone.bottom : first ? first.top + first.height / 2 : 0,
      bottom: endZone ? endZone.top : last ? last.top + last.height / 2 : 0,
    })
  }

  /* Colonnes : celle de la voie, sauf si un autre tronçon l'occupe déjà. */
  const laneCount = visibleLanes.value.length
  const occupied: Array<Array<{ top: number, bottom: number }>> = Array.from({ length: laneCount }, () => [])

  for (const run of listOrder.value) {
    const span = spans.get(run)!
    const preferred = Math.max(0, visibleLanes.value.indexOf(run.lane))
    const candidates = Array.from({ length: laneCount }, (_, index) => index)
      .sort((a, b) => Math.abs(a - preferred) - Math.abs(b - preferred) || a - b)
    const free = candidates.find(column =>
      occupied[column].every(other => other.bottom <= span.top + 0.01 || other.top >= span.bottom - 0.01))
    const column = free ?? preferred

    columns.set(run, column)
    occupied[column].push(span)
    runEntries.get(run)?.forEach((item) => {
      item.column = column
    })
  }

  return { entries, zones, columns, spans, height: cursor }
})

const listEntries = computed(() => listLayout.value.entries)

const listHeight = computed(() => Math.max(listLayout.value.height, ROW_PITCH))

/*
 * ---------------------------------------------------------
 * Tracé de la liste
 * ---------------------------------------------------------
 */
interface GutterPiece { key: string, d: string, color: string }

const gutterPieces = computed<GutterPiece[]>(() => {
  const pieces: GutterPiece[] = []
  const { entries, zones, columns, spans } = listLayout.value

  for (const run of listOrder.value) {
    const span = spans.get(run)
    const column = columns.get(run)

    if (!span || column === undefined) {
      continue
    }

    const x = columnX(column)
    const own = entries.filter(entry => entry.runId === run.id)

    if (own.length === 0) {
      continue
    }

    const ys = [span.top, ...own.map(entry => entry.top + entry.height / 2), span.bottom]
    const colors: string[] = [laneColorAtRow(run.lane, own[0].model.rowIndex)]

    for (let index = 1; index < own.length; index++) {
      const rowA = own[index - 1].model.rowIndex
      const rowB = own[index].model.rowIndex

      colors.push(localColorBetween(run.lane, rowA, rowB) ?? laneColorAtRow(run.lane, Math.max(rowA, rowB)))
    }

    colors.push(laneColorAtRow(run.lane, own[own.length - 1].model.rowIndex))

    /* Segments consécutifs de même couleur fusionnés en un seul trait. */
    let from = ys[0]

    for (let index = 0; index < colors.length; index++) {
      const isLast = index === colors.length - 1

      if (isLast || !sameColor(colors[index], colors[index + 1])) {
        if (ys[index + 1] - from > 0.01) {
          pieces.push({ key: `g-${run.id}-${index}`, d: `M ${x} ${from} L ${x} ${ys[index + 1]}`, color: colors[index] })
        }

        from = ys[index + 1]
      }
    }
  }

  /* Raccords des fourches. */
  zones.forEach((zone) => {
    const { ins, outs } = zone.node
    const pairs: Array<[GraphRun, GraphRun, string]> = []
    const outColor = (run: GraphRun) => laneColorAtRow(run.lane, run.rows[0])
    const inColor = (run: GraphRun) => laneColorAtRow(run.lane, run.rows[run.rows.length - 1])

    if (ins.length <= 1 || outs.length <= 1) {
      for (const from of ins) {
        for (const to of outs) {
          pairs.push([from, to, outs.length > 1 ? outColor(to) : inColor(from)])
        }
      }
    } else {
      const nearest = (run: GraphRun, list: GraphRun[]) =>
        [...list].sort((a, b) => Math.abs((columns.get(a) ?? 0) - (columns.get(run) ?? 0)) - Math.abs((columns.get(b) ?? 0) - (columns.get(run) ?? 0)))[0]

      ins.forEach(from => pairs.push([from, nearest(from, outs), inColor(from)]))
      outs.forEach((to) => {
        const from = nearest(to, ins)

        if (!pairs.some(([a, b]) => a === from && b === to)) {
          pairs.push([from, to, outColor(to)])
        }
      })
    }

    pairs.forEach(([from, to, color]) => {
      const x1 = columnX(columns.get(from) ?? 0)
      const x2 = columnX(columns.get(to) ?? 0)
      const middle = (zone.top + zone.bottom) / 2

      pieces.push({
        key: `f-${zone.node.id}-${from.id}-${to.id}`,
        d: x1 === x2
          ? `M ${x1} ${zone.top} L ${x2} ${zone.bottom}`
          : `M ${x1} ${zone.top} C ${x1} ${middle} ${x2} ${middle} ${x2} ${zone.bottom}`,
        color,
      })
    })
  })

  return pieces
})

/*
 * ---------------------------------------------------------
 * En-tête
 * ---------------------------------------------------------
 */
const badgeText = computed(() => mainBadge.value?.text || '•')

/* Direction = terminus des branches où l'on arrive en fin de liste. */
const directionText = computed(() => {
  const sinks = displayGraph.value.runs
    .filter(run => !run.end && run.stops.length > 0)
    .sort((a, b) => b.stops.length - a.stops.length)
  const names: string[] = []

  for (const run of sinks) {
    const last = run.stops[run.stops.length - 1]
    const name = (last.stop.$stop.name?.trim() || t('ui.map_editor.toolbox.untitled_stop')).replace(/\s*\n\s*/g, ' ')

    if (!names.includes(name)) {
      names.push(name)
    }
  }

  return names.length > 0 ? names.join(' / ') : t('ui.map_editor.destination')
})

const directionLines = computed(() => wrapText(directionText.value, 1.75, 400, PANEL_W - PANEL_PAD_X * 2 - 4.6))

const directionHeight = computed(() => Math.max(DIRECTION_H, directionLines.value.length * 1.75 * 1.2 + 0.3))

const stopCount = computed(() => listEntries.value.length)

const connectionCount = computed(() =>
  listEntries.value.filter(entry => entry.model.badgeLines.length > 0).length,
)

const infoText = computed(() =>
  `${stopCount.value} ${stopCount.value > 1 ? 'arrêts' : 'arrêt'} · ${modeMeta(mainMode.value).word}`.toUpperCase(),
)

const panelHeight = computed(() =>
  PANEL_PAD_TOP
  + HEAD_H
  + SECTION_GAP
  + directionHeight.value
  + SECTION_GAP
  + LIST_PAD_Y * 2
  + listHeight.value
  + SECTION_GAP
  + FOOT_H
  + PANEL_PAD_BOTTOM,
)

function formatMinutes(value: number) {
  const rounded = Math.round(value)
  return `${rounded < 10 ? '0' : ''}${rounded} min`
}

/*
 * ---------------------------------------------------------
 * Carte : tracé « organique » généré
 * ---------------------------------------------------------
 */
interface Point { x: number, y: number }

const mapWidth = computed(() => Math.max(MAP_MIN_W, PANEL_W * 1.45))

const mapHeight = computed(() => panelHeight.value)

function seededRandom(seed: number) {
  let state = seed >>> 0

  return () => {
    state = (state + 0x6D2B79F5) >>> 0
    let value = Math.imul(state ^ (state >>> 15), 1 | state)
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}

const allStops = computed(() => {
  const stops: Stop[] = []

  function collect(section: LineSection) {
    for (const element of section.$lineSection.elements) {
      if (isBranch(element)) {
        element.$branch.elements.forEach((child) => {
          if (isStop(child)) {
            stops.push(child)
          }
        })
      } else if (isFork(element) && element.$fork.sections) {
        element.$fork.sections.forEach(collect)
      } else if (isParallelBranches(element)) {
        element.$parallelBranches.sections.forEach(collect)
      }
    }
  }

  line.value.topology.forEach(collect)
  return stops
})

const projectSeed = computed(() => {
  let hash = 2166136261

  for (const stop of allStops.value) {
    for (const char of stop.$stop.name ?? '') {
      hash ^= char.charCodeAt(0)
      hash = Math.imul(hash, 16777619)
    }
  }

  return (hash ^ 0xC1D) >>> 0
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
const MAP_PAD_X = 6.6
const MAP_PAD_Y = 3.4
const MAP_MAX_SPACING = 12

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
  const width = mapWidth.value
  const height = mapHeight.value
  const base = Math.atan2(height * 0.8, width * 0.55) + (random() - 0.5) * 0.25
  const period1 = Math.min(16, Math.max(2.2, spineLength * 0.55))
  const period2 = period1 * (0.38 + random() * 0.14)
  const amp1 = 0.34 + random() * 0.14
  const amp2 = 0.12 + random() * 0.08
  const phase1 = random() * Math.PI * 2
  const phase2 = random() * Math.PI * 2
  const spinePath = buildPath(integrate({ x: 0, y: 0 }, spineLength, d =>
    base + amp1 * Math.sin((Math.PI * 2 * d) / period1 + phase1) + amp2 * Math.sin((Math.PI * 2 * d) / period2 + phase2)))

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
  const aspect = Math.max(0.05, (width - MAP_PAD_X * 2) / Math.max(1, height - MAP_PAD_Y * 2))
  const corridorX = Math.max((spineMaxX - spineMinX) / 2 + 1.5, ((spineMaxY - spineMinY) * aspect) / 2)
  const corridorY = Math.max((spineMaxY - spineMinY) / 2 + 1.5, (spineMaxX - spineMinX) / aspect / 2)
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

/* Mise à l'échelle de la géométrie dans le cadre de la carte. */
const mapTransform = computed(() => {
  const points: Point[] = []

  mapGeometry.value.forEach((geo) => {
    points.push(...slicePath(geo.path, geo.from, geo.to))
    geo.stations.forEach(value => points.push(pointAt(geo.path, value)))
  })

  if (points.length === 0) {
    return { sx: 1, sy: 1, ox: mapWidth.value / 2, oy: mapHeight.value / 2 }
  }

  const minX = Math.min(...points.map(point => point.x))
  const maxX = Math.max(...points.map(point => point.x))
  const minY = Math.min(...points.map(point => point.y))
  const maxY = Math.max(...points.map(point => point.y))
  const boxW = Math.max(maxX - minX, 0.001)
  const boxH = Math.max(maxY - minY, 0.001)
  const fitX = (mapWidth.value - MAP_PAD_X * 2) / boxW
  const fitY = (mapHeight.value - MAP_PAD_Y * 2) / boxH
  const scale = Math.min(fitX, fitY, MAP_MAX_SPACING)
  const sx = Math.min(fitX, scale * 1.6)
  const sy = Math.min(fitY, scale * 1.6)

  return {
    sx,
    sy,
    ox: (mapWidth.value - boxW * sx) / 2 - minX * sx,
    oy: (mapHeight.value - boxH * sy) / 2 - minY * sy,
  }
})

function toMap(point: Point): Point {
  const { sx, sy, ox, oy } = mapTransform.value
  return { x: point.x * sx + ox, y: point.y * sy + oy }
}

const mapStrokes = computed(() => {
  const strokes: Array<{ key: string, points: Point[], color: string }> = []

  mapGeometry.value.forEach((geo) => {
    const { run } = geo
    const marks = [geo.from, ...geo.stations, geo.to]
    const colors: string[] = [laneColorAtRow(run.lane, run.rows[0])]

    for (let index = 1; index < run.rows.length; index++) {
      const rowA = run.rows[index - 1]
      const rowB = run.rows[index]
      colors.push(localColorBetween(run.lane, rowA, rowB) ?? laneColorAtRow(run.lane, Math.max(rowA, rowB)))
    }

    colors.push(laneColorAtRow(run.lane, run.rows[run.rows.length - 1]))

    let from = marks[0]

    for (let index = 0; index < colors.length; index++) {
      const isLast = index === colors.length - 1

      if (isLast || !sameColor(colors[index], colors[index + 1])) {
        const to = marks[index + 1]

        if (to - from > 0.001) {
          strokes.push({
            key: `m-${run.id}-${index}`,
            points: slicePath(geo.path, from, to).map(toMap),
            color: colors[index],
          })
        }

        from = to
      }
    }
  })

  return strokes
})

function polyline(points: Point[]) {
  return points.map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x.toFixed(2)} ${point.y.toFixed(2)}`).join(' ')
}

/*
 * ---------------------------------------------------------
 * Carte : stations et étiquettes sans chevauchement
 * ---------------------------------------------------------
 */
interface Rect { x1: number, y1: number, x2: number, y2: number }

interface MapLabel {
  key: string
  point: Point
  lines: string[]
  rect: Rect
  align: 'start' | 'end' | 'center'
  terminus: boolean
}

function rectHitsPoint(rect: Rect, point: Point, radius: number) {
  const dx = Math.max(rect.x1 - point.x, 0, point.x - rect.x2)
  const dy = Math.max(rect.y1 - point.y, 0, point.y - rect.y2)
  return dx * dx + dy * dy < radius * radius
}

function rectsOverlap(a: Rect, b: Rect, margin = 0) {
  return a.x1 - margin < b.x2 && a.x2 + margin > b.x1 && a.y1 - margin < b.y2 && a.y2 + margin > b.y1
}

const mapStationPoints = computed(() => {
  const result = new Map<string, Point>()

  mapGeometry.value.forEach((geo) => {
    geo.run.stops.forEach((entry, index) => {
      result.set(entry.key, toMap(pointAt(geo.path, geo.stations[index])))
    })
  })

  return result
})

const mapStations = computed(() =>
  listEntries.value.map(entry => ({
    key: entry.key,
    model: entry.model,
    point: mapStationPoints.value.get(entry.key) ?? { x: mapWidth.value / 2, y: mapHeight.value / 2 },
  })),
)

const mapLabels = computed<MapLabel[]>(() => {
  const linePoints = mapStrokes.value.flatMap(stroke => stroke.points)
  const placed: Rect[] = []
  const labels: MapLabel[] = []
  const width = mapWidth.value
  const height = mapHeight.value
  const lineHeight = MAP_LABEL_FONT * 1.22

  const ordered = [...mapStations.value].sort((a, b) =>
    Number(b.model.terminus) - Number(a.model.terminus)
    || b.model.badgeLines.flat().length - a.model.badgeLines.flat().length,
  )

  for (const station of ordered) {
    const name = station.model.nameLines.join(' ')
    const lines = wrapText(name, MAP_LABEL_FONT, station.model.terminus ? 600 : 400, 9.5)
    const w = Math.max(...lines.map(part => textWidth(part, MAP_LABEL_FONT, 600))) + 0.2
    const hgt = lines.length * lineHeight
    const { x, y } = station.point
    const candidates: Array<{ rect: Rect, align: MapLabel['align'], cost: number }> = []

    for (const [ring, ringCost] of [[MAP_STATION_R + 0.32, 0], [MAP_STATION_R + 1.15, 2.2]] as const) {
      const diag = ring * 0.72

      candidates.push(
        { rect: { x1: x + ring, x2: x + ring + w, y1: y - hgt / 2, y2: y + hgt / 2 }, align: 'start', cost: ringCost },
        { rect: { x1: x - ring - w, x2: x - ring, y1: y - hgt / 2, y2: y + hgt / 2 }, align: 'end', cost: ringCost + 0.4 },
        { rect: { x1: x + diag, x2: x + diag + w, y1: y - diag - hgt, y2: y - diag }, align: 'start', cost: ringCost + 0.7 },
        { rect: { x1: x + diag, x2: x + diag + w, y1: y + diag, y2: y + diag + hgt }, align: 'start', cost: ringCost + 0.8 },
        { rect: { x1: x - diag - w, x2: x - diag, y1: y - diag - hgt, y2: y - diag }, align: 'end', cost: ringCost + 1 },
        { rect: { x1: x - diag - w, x2: x - diag, y1: y + diag, y2: y + diag + hgt }, align: 'end', cost: ringCost + 1.1 },
        { rect: { x1: x - w / 2, x2: x + w / 2, y1: y - ring - hgt, y2: y - ring }, align: 'center', cost: ringCost + 1.3 },
        { rect: { x1: x - w / 2, x2: x + w / 2, y1: y + ring, y2: y + ring + hgt }, align: 'center', cost: ringCost + 1.4 },
      )
    }

    let best: { rect: Rect, align: MapLabel['align'], score: number } | null = null

    for (const candidate of candidates) {
      let collisions = 0
      const rect = candidate.rect

      if (rect.x1 < 0.6 || rect.x2 > width - 0.6 || rect.y1 < 0.6 || rect.y2 > height - 0.6) {
        collisions += 3
      }

      for (const other of placed) {
        if (rectsOverlap(rect, other, 0.15)) {
          collisions += 2
        }
      }

      for (const other of mapStations.value) {
        if (other.key !== station.key && rectHitsPoint(rect, other.point, MAP_STATION_R + 0.15)) {
          collisions += 2
        }
      }

      let lineHits = 0

      for (const point of linePoints) {
        if (rectHitsPoint(rect, point, MAP_LINE / 2 + 0.12)) {
          lineHits += 1
        }
      }

      collisions += Math.min(4, lineHits * 0.5)

      const score = collisions * 100 + candidate.cost

      if (!best || score < best.score) {
        best = { rect, align: candidate.align, score }
      }
    }

    if (best) {
      placed.push(best.rect)
      labels.push({
        key: station.key,
        point: station.point,
        lines,
        rect: best.rect,
        align: best.align,
        terminus: station.model.terminus,
      })
    }
  }

  return labels
})

/*
 * ---------------------------------------------------------
 * Carte : fond généré
 * ---------------------------------------------------------
 */
function smoothPath(points: Point[], closed = false) {
  if (points.length < 2) {
    return ''
  }

  const list = closed ? [...points, points[0], points[1]] : points
  let d = `M ${list[0].x.toFixed(2)} ${list[0].y.toFixed(2)}`

  for (let index = 0; index < list.length - 1 - (closed ? 1 : 0); index++) {
    const p0 = list[Math.max(0, index - 1)]
    const p1 = list[index]
    const p2 = list[index + 1]
    const p3 = list[Math.min(list.length - 1, index + 2)]
    const c1 = { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 }
    const c2 = { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 }

    d += ` C ${c1.x.toFixed(2)} ${c1.y.toFixed(2)} ${c2.x.toFixed(2)} ${c2.y.toFixed(2)} ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`
  }

  return closed ? `${d} Z` : d
}

function wander(random: () => number, start: Point, heading: number, step: [number, number], drift: number, limit: Rect, maxSteps: number) {
  const points: Point[] = [start]
  let { x, y } = start
  let direction = heading

  for (let index = 0; index < maxSteps; index++) {
    direction += (random() - 0.5) * 2 * drift
    const length = step[0] + random() * (step[1] - step[0])
    x += Math.cos(direction) * length
    y += Math.sin(direction) * length
    points.push({ x, y })

    if (x < limit.x1 || x > limit.x2 || y < limit.y1 || y > limit.y2) {
      break
    }
  }

  return points
}

const mapBackground = computed(() => {
  const width = mapWidth.value
  const height = mapHeight.value
  const random = seededRandom(projectSeed.value ^ 0x9E37)
  const between = (min: number, max: number) => min + random() * (max - min)
  const limit: Rect = { x1: -3, y1: -3, x2: width + 3, y2: height + 3 }
  const area = width * height

  const parks: string[] = []

  for (let index = 0; index < Math.max(3, Math.round(area / 420)); index++) {
    const cx = between(0, width)
    const cy = between(0, height)
    const radius = between(1.6, 4.2)
    const points: Point[] = []

    for (let corner = 0; corner < 6; corner++) {
      const angle = (corner / 6) * Math.PI * 2 + between(-0.3, 0.3)
      const r = radius * between(0.6, 1.15)
      points.push({ x: cx + Math.cos(angle) * r, y: cy + Math.sin(angle) * r })
    }

    parks.push(smoothPath(points, true))
  }

  const riverStart: Point = { x: between(0, width), y: -2 }
  const river = smoothPath(wander(random, riverStart, Math.PI / 2 + between(-0.4, 0.4), [2, 3.4], 0.35, limit, 120))

  const minor: string[] = []

  for (let index = 0; index < Math.max(10, Math.round(area / 110)); index++) {
    const cx = between(0, width)
    const cy = between(0, height)
    const radius = between(2.2, 4.8)
    const angle = between(0, Math.PI)
    const spacing = between(1.1, 1.8)
    const dx = Math.cos(angle)
    const dy = Math.sin(angle)

    for (const [ux, uy, vx, vy] of [[dx, dy, -dy, dx], [-dy, dx, dx, dy]]) {
      for (let offset = -radius; offset <= radius; offset += spacing * between(0.8, 1.2)) {
        const half = Math.sqrt(Math.max(0, radius * radius - offset * offset))

        if (half < 0.6 || random() < 0.2) {
          continue
        }

        const ox = cx + vx * offset
        const oy = cy + vy * offset
        const from = -half * between(0.4, 1)
        const to = half * between(0.4, 1)

        minor.push(`M ${(ox + ux * from).toFixed(2)} ${(oy + uy * from).toFixed(2)} L ${(ox + ux * to).toFixed(2)} ${(oy + uy * to).toFixed(2)}`)
      }
    }
  }

  for (let index = 0; index < Math.max(16, Math.round(area / 30)); index++) {
    minor.push(smoothPath(wander(random, { x: between(0, width), y: between(0, height) }, between(0, Math.PI * 2), [0.9, 2], 0.55, limit, Math.round(between(2, 6)))))
  }

  const major: string[] = []

  for (let index = 0; index < Math.max(6, Math.round((width + height) / 10)); index++) {
    const side = Math.floor(random() * 4)
    const start = side === 0
      ? { x: -2, y: between(0, height) }
      : side === 1
        ? { x: width + 2, y: between(0, height) }
        : side === 2 ? { x: between(0, width), y: -2 } : { x: between(0, width), y: height + 2 }
    const heading = side === 0 ? 0 : side === 1 ? Math.PI : side === 2 ? Math.PI / 2 : -Math.PI / 2

    major.push(smoothPath(wander(random, start, heading + between(-0.6, 0.6), [2.6, 4.4], 0.2, limit, 60)))
  }

  const rails: string[] = []
  const railStart = { x: -2, y: between(height * 0.3, height * 0.7) }
  rails.push(smoothPath(wander(random, railStart, between(-0.3, 0.3), [3, 5], 0.08, limit, 60)))

  return { parks, river, minor: minor.join(' '), major: major.join(' '), rails }
})

/* Noms de quartiers / communes issus des séparations de zones du projet. */
const districtLabels = computed(() => {
  const labels: Array<{ key: string, text: string, x: number, y: number }> = []
  const seen = new Set<string>()
  const placed = mapLabels.value.map(label => label.rect)

  function collect(section: LineSection) {
    for (const element of section.$lineSection.elements) {
      if (isBranch(element)) {
        element.$branch.elements.forEach((child, index, children) => {
          if (!('$areaSeparator' in child)) {
            return
          }

          const name = child.$areaSeparator.cityName?.trim().toUpperCase()
          const next = children.slice(index + 1).find(isStop)

          if (!name || !next || seen.has(name)) {
            return
          }

          const station = mapStations.value.find(item => item.model.stop.id === next.id)

          if (!station) {
            return
          }

          seen.add(name)

          const w = textWidth(name, 0.78, 400) * 1.25
          const hgt = 1
          let chosen: { x: number, y: number } | null = null

          for (const distance of [5, 7.5, 10, 13]) {
            for (let step = 0; step < 10 && !chosen; step++) {
              const angle = (step / 10) * Math.PI * 2
              const cx = station.point.x + Math.cos(angle) * distance
              const cy = station.point.y + Math.sin(angle) * distance
              const rect = { x1: cx - w / 2, x2: cx + w / 2, y1: cy - hgt / 2, y2: cy + hgt / 2 }

              if (
                rect.x1 > 0.8 && rect.x2 < mapWidth.value - 0.8 && rect.y1 > 0.8 && rect.y2 < mapHeight.value - 0.8
                && !placed.some(other => rectsOverlap(rect, other, 0.4))
                && !mapStrokes.value.some(stroke => stroke.points.some(point => rectHitsPoint(rect, point, 0.6)))
              ) {
                chosen = { x: cx, y: cy }
                placed.push(rect)
              }
            }

            if (chosen) {
              break
            }
          }

          if (chosen) {
            labels.push({ key: child.id, text: name, ...chosen })
          }
        })
      } else if (isFork(element) && element.$fork.sections) {
        element.$fork.sections.forEach(collect)
      } else if (isParallelBranches(element)) {
        element.$parallelBranches.sections.forEach(collect)
      }
    }
  }

  line.value.topology.forEach(collect)
  return labels
})

/*
 * ---------------------------------------------------------
 * Petits composants
 * ---------------------------------------------------------
 */
const CdBadge: FunctionalComponent<{ badge: Badge }> = (badgeProps) => {
  const { badge } = badgeProps

  if (badge.image) {
    return h('img', { class: 'cd-badge-image', src: badge.image, alt: badge.text, style: { width: `${badge.width}em` } })
  }

  return h('span', {
    class: ['cd-badge', `is-${badge.shape}`],
    style: { width: `${badge.width}em`, background: badge.color, color: badge.textColor },
  }, [h('span', { style: { fontSize: `${badge.text.length >= 3 ? 0.6 : 0.72}em` } }, badge.text)])
}

const totalWidth = computed(() => PAD * 2 + PANEL_W + MAP_GAP + mapWidth.value)
const totalHeight = computed(() => PAD * 2 + panelHeight.value + 1.2)

function toggleDirection() {
  reversed.value = !reversed.value
}
</script>

<template>
  <div
    class="cd-root"
    :style="{
      'width': `${totalWidth}em`,
      'height': `${totalHeight}em`,
      '--cd-line': mainColor,
      '--cd-navy': NAVY,
      '--cd-text': TEXT,
      '--cd-muted': MUTED,
      '--cd-chip': CHIP_BG,
    }"
  >
    <!-- =================== FICHE =================== -->
    <section
      class="cd-panel"
      :style="{
        left: `${PAD}em`,
        top: `${PAD}em`,
        width: `${PANEL_W}em`,
        height: `${panelHeight}em`,
        background: PANEL_BG,
        padding: `${PANEL_PAD_TOP}em ${PANEL_PAD_X}em ${PANEL_PAD_BOTTOM}em`,
      }"
    >
      <header
        class="cd-head"
        :style="{ height: `${HEAD_H}em` }"
      >
        <div class="cd-title">
          <svg
            class="cd-back"
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <path
              d="M20 12H5M11 5l-7 7 7 7"
              fill="none"
              stroke="currentColor"
              stroke-width="2.2"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
          <span class="cd-title-word">{{$clu('Ligne','Line')}}</span>
          <span
            class="cd-title-badge"
            :style="{ background: mainColor, color: readableOn(mainColor) }"
          ><span>{{ badgeText }}</span></span>
        </div>

        <div class="cd-info">
          <svg
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <circle
              cx="12"
              cy="12"
              r="9.5"
              fill="none"
              stroke="currentColor"
              stroke-width="1.8"
            />
            <path
              d="M12 11v6M12 7.2v.1"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
            />
          </svg>
          <span>{{ infoText }}</span>
        </div>
      </header>

      <div
        class="cd-direction"
        :style="{ height: `${directionHeight}em`, marginTop: `${SECTION_GAP}em` }"
      >
        <div class="cd-direction-text">
          <span
            v-for="(part, index) in directionLines"
            :key="`dir-${index}`"
          >{{ index === 0 ? '→' : '' }}{{ part }}</span>
        </div>

        <button
          type="button"
          class="cd-swap"
          title="Inverser le sens"
          @click.stop="toggleDirection"
        >
          <svg
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <path
              d="M7 4v13M7 17l-3-3M7 17l3-3M17 20V7M17 7l-3 3M17 7l3 3"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
              transform="rotate(45 12 12)"
            />
          </svg>
        </button>
      </div>

      <div
        class="cd-list"
        :style="{
          marginTop: `${SECTION_GAP}em`,
          height: `${listHeight + LIST_PAD_Y * 2}em`,
          padding: `${LIST_PAD_Y}em ${LIST_PAD_X}em`,
        }"
      >
        <div
          class="cd-list-inner"
          :style="{ height: `${listHeight}em` }"
        >
          <div
            v-if="listEntries.length === 0"
            class="cd-empty"
          >
            Ajoutez des arrêts pour composer la liste
          </div>

          <svg
            class="cd-gutter"
            :viewBox="`0 0 ${gutterWidth} ${listHeight}`"
            :width="`${gutterWidth}em`"
            :height="`${listHeight}em`"
            aria-hidden="true"
          >
            <path
              v-for="piece in gutterPieces"
              :key="piece.key"
              :d="piece.d"
              :stroke="piece.color"
              stroke-width="0.24"
              fill="none"
              stroke-linecap="butt"
            />

            <circle
              v-for="entry in listEntries"
              :key="`dot-${entry.key}`"
              :cx="columnX(entry.column)"
              :cy="entry.top + entry.height / 2"
              r="0.36"
              :fill="entry.model.stop.$stop.closed ? '#e5e7eb' : '#ffffff'"
              :stroke="entry.model.color"
              stroke-width="0.2"
            />
          </svg>

          <div
            v-for="entry in listEntries"
            :key="`row-${entry.key}`"
            class="cd-row"
            :class="{
              'is-terminus': entry.model.terminus,
              'is-closed': entry.model.stop.$stop.closed,
              'is-future': entry.model.stop.$stop.future,
            }"
            :style="{
              top: `${entry.top}em`,
              height: `${entry.height}em`,
              left: `${gutterWidth}em`,
              width: `${listInnerWidth - gutterWidth}em`,
            }"
          >
            <div
              class="cd-row-main"
              :style="{ width: `${nameWidth}em` }"
            >
              <span
                v-for="(part, index) in entry.model.nameLines"
                :key="`name-${index}`"
                class="cd-row-name"
              >{{ part }}</span>
              <span
                v-if="entry.model.subtitle"
                class="cd-row-sub"
              >{{ entry.model.subtitle }}</span>
              <div
                v-for="(badges, index) in entry.model.badgeLines"
                :key="`badges-${index}`"
                class="cd-row-badges"
              >
                <CdBadge
                  v-for="badge in badges"
                  :key="badge.key"
                  :badge="badge"
                />
              </div>
            </div>

            <div class="cd-row-side">
              <span
                class="cd-access"
                :class="{ 'is-hidden': !entry.model.accessible }"
              >
                <svg
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <path d="M12 2a2 2 0 1 1 0 4 2 2 0 0 1 0-4zm7 11v-2c-1.54.02-3.09-.75-4.07-1.83l-1.29-1.43c-.17-.19-.38-.34-.61-.45-.01 0-.01-.01-.02-.01H13c-.35-.2-.75-.3-1.19-.26C10.76 7.11 10 8.04 10 9.09V15c0 1.1.9 2 2 2h5v5h2v-5.5c0-1.1-.9-2-2-2h-3v-3.45c1.29 1.07 3.25 1.94 5 1.95zm-6.17 5c-.41 1.16-1.52 2-2.83 2-1.66 0-3-1.34-3-3 0-1.31.84-2.41 2-2.83V12.1c-2.28.46-4 2.48-4 4.9 0 2.76 2.24 5 5 5 2.42 0 4.44-1.72 4.9-4h-2.07z" />
                </svg>
              </span>

              <span class="cd-time"><span>{{ formatMinutes(entry.model.minutes) }}</span></span>

              <svg
                class="cd-chevron"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path
                  d="M9 5l7 7-7 7"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2.4"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                />
              </svg>
            </div>
          </div>
        </div>
      </div>

      <footer
        class="cd-foot"
        :style="{ height: `${FOOT_H}em`, marginTop: `${SECTION_GAP}em` }"
      >
        <span class="cd-chip-button">
          <svg
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <circle
              cx="12"
              cy="13"
              r="8"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
            />
            <path
              d="M12 9v4l2.5 2M9.5 2.5h5"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
            />
          </svg>
          <span>Temps de parcours estimés</span>
        </span>

        <span class="cd-chip-button">
          <svg
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <path
              d="M4 8h13l-3-3M20 16H7l3 3"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
          <span>{{ connectionCount }} {{ connectionCount > 1 ? 'correspondances' : 'correspondance' }}</span>
        </span>
      </footer>
    </section>

    <!-- =================== CARTE =================== -->
    <section
      class="cd-map"
      :style="{
        left: `${PAD + PANEL_W + MAP_GAP}em`,
        top: `${PAD}em`,
        width: `${mapWidth}em`,
        height: `${mapHeight}em`,
        background: MAP_BG,
      }"
    >
      <svg
        class="cd-map-svg"
        :viewBox="`0 0 ${mapWidth} ${mapHeight}`"
        :width="`${mapWidth}em`"
        :height="`${mapHeight}em`"
        aria-hidden="true"
      >
        <path
          v-for="(park, index) in mapBackground.parks"
          :key="`park-${index}`"
          :d="park"
          :fill="MAP_PARK"
        />
        <path
          :d="mapBackground.river"
          fill="none"
          :stroke="MAP_WATER"
          stroke-width="0.7"
          stroke-linecap="round"
        />
        <g
          fill="none"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path
            :d="mapBackground.minor"
            :stroke="MAP_ROAD"
            stroke-width="0.2"
          />
          <path
            :d="mapBackground.major"
            :stroke="MAP_CASING"
            stroke-width="0.62"
          />
          <path
            :d="mapBackground.major"
            :stroke="MAP_ROAD"
            stroke-width="0.44"
          />
        </g>
        <path
          v-for="(rail, index) in mapBackground.rails"
          :key="`rail-${index}`"
          :d="rail"
          fill="none"
          :stroke="MAP_RAIL"
          stroke-width="0.16"
          stroke-dasharray="0.5 0.25"
        />

        <!-- Tracé -->
        <g
          fill="none"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path
            v-for="stroke in mapStrokes"
            :key="stroke.key"
            :d="polyline(stroke.points)"
            :stroke="stroke.color"
            :stroke-width="MAP_LINE"
          />
        </g>

        <!-- Stations -->
        <circle
          v-for="station in mapStations"
          :key="`station-${station.key}`"
          :cx="station.point.x"
          :cy="station.point.y"
          :r="station.model.terminus ? MAP_STATION_R + 0.08 : MAP_STATION_R"
          fill="#ffffff"
          :stroke="station.model.terminus ? station.model.color : '#7b8088'"
          :stroke-width="station.model.terminus ? 0.2 : 0.12"
        />
      </svg>

      <div
        v-for="district in districtLabels"
        :key="district.key"
        class="cd-district"
        :style="{ left: `${district.x}em`, top: `${district.y}em` }"
      >
        <span>{{ district.text }}</span>
      </div>

      <div
        v-for="label in mapLabels"
        :key="`map-label-${label.key}`"
        class="cd-map-label"
        :class="[`align-${label.align}`, { 'is-terminus': label.terminus }]"
        :style="{
          left: `${label.rect.x1}em`,
          top: `${label.rect.y1}em`,
          width: `${label.rect.x2 - label.rect.x1}em`,
        }"
      >
        <span
          v-for="(part, index) in label.lines"
          :key="`label-line-${index}`"
        >{{ part }}</span>
      </div>
    </section>

    <div
      class="cd-credit"
      :style="{ left: `${PAD + 0.4}em` }"
    >
      <span>{{ signature }} · CLU Design — temps de parcours estimés, fond de carte généré (aucun lieu réel)</span>
    </div>
  </div>
</template>

<style>
/* Poppins (licence SIL OFL 1.1). */
@font-face {
  font-family: 'CLU Design Sans';
  src: url('~/assets/fonts/Poppins-Regular.woff2') format('woff2');
  font-weight: 400;
  font-style: normal;
  font-display: block;
}

@font-face {
  font-family: 'CLU Design Sans';
  src: url('~/assets/fonts/Poppins-Medium.woff2') format('woff2');
  font-weight: 500;
  font-style: normal;
  font-display: block;
}

@font-face {
  font-family: 'CLU Design Sans';
  src: url('~/assets/fonts/Poppins-SemiBold.woff2') format('woff2');
  font-weight: 600;
  font-style: normal;
  font-display: block;
}

@font-face {
  font-family: 'CLU Design Sans';
  src: url('~/assets/fonts/Poppins-Bold.woff2') format('woff2');
  font-weight: 700;
  font-style: normal;
  font-display: block;
}
</style>

<style scoped lang="scss">
/* Les éléments positionnés gardent la taille de base : seuls les textes changent de taille. */
.cd-root {
  font-size: 16px;
  font-family: 'CLU Design Sans', 'Poppins', system-ui, sans-serif;

  position: relative;

  overflow: hidden;

  background: #ffffff;
  color: var(--cd-text);

  line-height: 1;
  text-align: left;

  -webkit-font-smoothing: antialiased;
}

/* ===================== FICHE ===================== */

.cd-panel {
  position: absolute;

  box-sizing: border-box;

  display: flex;
  flex-direction: column;

  border-radius: 1.6em;

  box-shadow: 0 .35em 1.1em rgb(15 23 42 / 14%);
}

.cd-head {
  display: flex;
  align-items: center;
  justify-content: space-between;

  flex: 0 0 auto;
}

.cd-title {
  display: flex;
  align-items: center;
  gap: .45em;

  color: var(--cd-navy);
}

.cd-back {
  width: 1.9em;
  height: 1.9em;
}

.cd-title-word {
  font-size: 2.55em;
  font-weight: 500;
  letter-spacing: -.01em;
}

.cd-title-badge {
  box-sizing: border-box;

  display: inline-flex;
  align-items: center;
  justify-content: center;

  min-width: 2.15em;
  height: 2.15em;
  padding: 0 .3em;

  border-radius: .18em;

  span {
    font-size: 1.55em;
    font-weight: 700;
  }
}

.cd-info {
  display: inline-flex;
  align-items: center;
  gap: .5em;

  height: 2.5em;
  padding: 0 1.1em 0 .8em;

  background: var(--cd-navy);
  border-radius: 1.25em;

  color: #ffffff;

  svg {
    width: 1.35em;
    height: 1.35em;
  }

  span {
    font-size: .9em;
    font-weight: 500;
    letter-spacing: .02em;
    white-space: nowrap;
  }
}

.cd-direction {
  display: flex;
  align-items: center;
  justify-content: space-between;

  flex: 0 0 auto;

  color: var(--cd-navy);
}

.cd-direction-text {
  display: flex;
  flex-direction: column;

  span {
    font-size: 1.75em;
    font-weight: 400;
    line-height: 1.2;
    white-space: nowrap;
  }
}

.cd-swap {
  display: inline-flex;
  align-items: center;
  justify-content: center;

  flex: 0 0 auto;

  width: 2.2em;
  height: 2.2em;
  padding: 0;

  background: var(--cd-navy);
  border: none;
  border-radius: 50%;

  color: #ffffff;

  cursor: pointer;

  svg {
    width: 1.3em;
    height: 1.3em;
  }
}

.cd-list {
  box-sizing: border-box;

  flex: 0 0 auto;

  background: #ffffff;
  border-radius: 1.3em;
}

.cd-list-inner {
  position: relative;
}

.cd-empty {
  display: flex;
  align-items: center;
  justify-content: center;

  height: 100%;

  color: #8a96a8;

  font-size: .95em;
}

.cd-gutter {
  position: absolute;
  top: 0;
  left: 0;

  display: block;
  overflow: visible;
}

.cd-row {
  position: absolute;

  display: flex;
  align-items: center;
  justify-content: space-between;
}

.cd-row-main {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
}

.cd-row-name {
  font-size: 1.02em;
  font-weight: 400;
  line-height: 1.3;
  white-space: nowrap;
}

.cd-row.is-terminus .cd-row-name {
  font-weight: 600;
}

.cd-row.is-closed .cd-row-name {
  color: var(--cd-muted);
  text-decoration: line-through;
}

.cd-row.is-future .cd-row-name {
  color: var(--cd-muted);
}

.cd-row-sub {
  font-size: .8em;
  line-height: 1.25;

  color: var(--cd-muted);
}

.cd-row-badges {
  display: flex;
  gap: .14em;

  margin-top: .14em;

  &:first-of-type {
    margin-top: .22em;
  }
}

:deep(.cd-badge) {
  box-sizing: border-box;

  display: inline-flex;
  align-items: center;
  justify-content: center;

  flex: 0 0 auto;

  height: 1.25em;

  border-radius: .625em;

  span {
    font-weight: 600;
    line-height: 1;
    letter-spacing: -.02em;
  }

  &.is-square {
    border-radius: .18em;
  }
}

:deep(.cd-badge-image) {
  display: block;

  height: 1.25em;

  object-fit: contain;
}

.cd-row-side {
  display: flex;
  align-items: center;
  gap: .55em;

  flex: 0 0 auto;
}

.cd-access {
  display: inline-flex;
  align-items: center;
  justify-content: center;

  width: 1.4em;
  height: 1.4em;

  background: var(--cd-navy);
  border-radius: 50%;

  svg {
    width: .95em;
    height: .95em;

    fill: #ffffff;
  }

  &.is-hidden {
    visibility: hidden;
  }
}

.cd-time {
  display: inline-flex;
  align-items: center;
  justify-content: flex-end;

  box-sizing: border-box;
  min-width: 4.4em;
  height: 1.9em;
  padding: 0 .75em;

  background: var(--cd-chip);
  border-radius: .95em;

  span {
    font-size: 1em;
    font-weight: 500;
    white-space: nowrap;

    color: var(--cd-text);
  }
}

.cd-chevron {
  width: 1.05em;
  height: 1.05em;

  color: var(--cd-navy);
}

.cd-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: .8em;

  flex: 0 0 auto;
}

.cd-chip-button {
  display: inline-flex;
  align-items: center;
  gap: .55em;

  height: 2.6em;
  padding: 0 1.1em;

  background: #ffffff;
  border-radius: 1.3em;

  color: var(--cd-navy);

  svg {
    width: 1.3em;
    height: 1.3em;
  }

  span {
    font-size: .98em;
    font-weight: 600;
    white-space: nowrap;
  }
}

/* ===================== CARTE ===================== */

.cd-map {
  position: absolute;

  overflow: hidden;

  border-radius: 1.6em;

  box-shadow: 0 .35em 1.1em rgb(15 23 42 / 14%);
}

.cd-map-svg {
  position: absolute;
  top: 0;
  left: 0;

  display: block;
}

.cd-district {
  position: absolute;
  z-index: 1;

  transform: translate(-50%, -50%);

  white-space: nowrap;

  span {
    font-size: .78em;
    font-weight: 400;
    letter-spacing: .14em;

    color: #9aa0a6;
  }
}

.cd-map-label {
  position: absolute;
  z-index: 2;

  display: flex;
  flex-direction: column;
  justify-content: center;

  span {
    font-size: .82em;
    font-weight: 500;
    line-height: 1.22;
    white-space: nowrap;

    color: #1f2937;

    text-shadow:
      0 0 .12em #ffffff,
      0 0 .12em #ffffff,
      0 0 .2em #ffffff,
      0 0 .3em #ffffff;
  }

  &.align-start {
    align-items: flex-start;
  }

  &.align-end {
    align-items: flex-end;
  }

  &.align-center {
    align-items: center;
  }

  &.is-terminus span {
    font-weight: 600;
  }
}

.cd-credit {
  position: absolute;
  bottom: .55em;

  span {
    font-size: .7em;

    color: #a0a4aa;
  }
}
</style>
