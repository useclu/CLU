<script setup lang="ts">
import { useDocumentSignature } from '~/composables/useDocumentSignature'
const signature = useDocumentSignature()

/*
 * =========================================================
 * APERÇU « TISSÉO — TOULOUSE » (lecture seule)
 * =========================================================
 *
 * Reproduction du style du plan schématique des lignes de métro Tisséo :
 * - bandeau orange, logo de mode cerclé et grand indice de ligne ;
 * - tracé épais horizontal, stations blanches cerclées de gris foncé ;
 * - une ligne longue se replie en « Z » : première moitié en haut,
 *   diagonale à travers la grande correspondance (grosse station),
 *   seconde moitié en bas, comme la ligne A du plan Tisséo ;
 * - noms en gras incliné, terminus sur une étiquette à la couleur de
 *   la ligne, pictogramme de station au-dessus (image de l'arrêt si
 *   l'utilisateur en a ajouté une) ;
 * - correspondances sous la station : logo de mode cerclé + indices,
 *   gares avec leur nom en italique.
 * Une ligne à branches est déroulée horizontalement, chaque branche
 * sur sa propre rangée.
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
  isBuiltin,
  isCustom,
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
 * Charte Tisséo
 * ---------------------------------------------------------
 */
const INK = '#221f20'
const RING = '#2f3133'
const NAVY = '#243183'
const ORANGE = '#e37639'
const FRAME = '#e5e4e3'
const DEFAULT_COLOR = '#d23530'

const SP = 5
const LINE_W = 1
const STATION_R = 0.82
const STATION_STROKE = 0.22
const PIVOT_R = 1.25
const NAME_FONT = 1.62
const NAME_LH = 1.02
const NAME_ANGLE = 64
const NAME_WRAP = 10.8
const PICTO = 1.9
const ITEM = 1.32
const ITEM_GAP = 0.22
const ROW_STEP = 1.62
const CORNER = 2.4
const MARGIN = 2.4

const ANGLE_RAD = (NAME_ANGLE * Math.PI) / 180
const COS = Math.cos(ANGLE_RAD)
const SIN = Math.sin(ANGLE_RAD)

interface ModeMeta { order: number, letter: string | null, glyph: 'train' | 'cable' | 'boat' | null, rail: boolean }

const MODE_META: Record<Mode, ModeMeta> = {
  METRO: { order: 0, letter: 'M', glyph: null, rail: true },

  VAL: { order: 0, letter: 'M', glyph: null, rail: true },
  TRAM: { order: 1, letter: 'T', glyph: null, rail: true },
  TRAM_TRAIN: { order: 1, letter: 'T', glyph: null, rail: true },
  FUNICULAR: { order: 1, letter: 'T', glyph: null, rail: true },
  RER: { order: 2, letter: null, glyph: 'train', rail: true },
  TRAIN: { order: 3, letter: null, glyph: 'train', rail: true },
  TRAIN_RER: { order: 3, letter: null, glyph: 'train', rail: true },
  CABLE: { order: 4, letter: null, glyph: 'cable', rail: true },
  BRT: { order: 5, letter: null, glyph: null, rail: false },
  BUS: { order: 6, letter: null, glyph: null, rail: false },
  NOCTILIEN: { order: 7, letter: null, glyph: null, rail: false },
  BOAT: { order: 8, letter: null, glyph: 'boat', rail: false },
  VELO: { order: 9, letter: null, glyph: null, rail: false },
}

function modeMeta(mode: Mode | null | undefined): ModeMeta {
  return MODE_META[mode ?? 'METRO'] ?? MODE_META.METRO
}

const mainMode = computed<Mode>(() => line.value.mode ?? 'METRO')

/*
 * ---------------------------------------------------------
 * Largeur réelle des caractères (Roboto Condensed, en em)
 * ---------------------------------------------------------
 */
const FONT_CHARS = ' !"#$%&\'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[\\]^_`abcdefghijklmnopqrstuvwxyz{|}~àâäéèêëîïôöùûüçÀÂÄÉÈÊËÎÏÔÖÙÛÜÇœŒ’–—«»·'
const W400 = [229, 246, 320, 548, 494, 633, 544, 175, 314, 319, 431, 497, 197, 248, 264, 371, 494, 494, 494, 494, 494, 494, 494, 494, 494, 494, 233, 203, 446, 479, 460, 422, 769, 577, 546, 567, 571, 497, 481, 591, 620, 250, 483, 545, 476, 755, 620, 601, 554, 601, 531, 519, 521, 562, 561, 762, 551, 525, 523, 250, 370, 250, 371, 405, 309, 479, 493, 462, 496, 469, 316, 493, 483, 229, 224, 451, 229, 753, 484, 502, 493, 500, 305, 456, 296, 483, 428, 650, 439, 417, 439, 307, 244, 307, 589, 479, 479, 479, 469, 469, 469, 469, 235, 235, 502, 502, 483, 483, 483, 462, 577, 577, 577, 497, 497, 497, 497, 250, 250, 601, 601, 562, 562, 562, 567, 777, 827, 195, 572, 678, 418, 418, 244]
const W400I = [228, 239, 311, 531, 479, 614, 528, 169, 305, 309, 418, 482, 191, 241, 256, 360, 479, 479, 479, 479, 479, 479, 479, 479, 479, 479, 231, 202, 433, 465, 447, 410, 746, 560, 529, 550, 554, 482, 466, 573, 602, 243, 469, 529, 461, 733, 601, 583, 538, 583, 515, 503, 505, 545, 544, 739, 535, 509, 507, 243, 358, 243, 360, 393, 300, 465, 479, 448, 481, 455, 307, 479, 468, 223, 217, 437, 223, 730, 470, 487, 479, 485, 295, 442, 287, 469, 415, 630, 426, 404, 426, 297, 237, 297, 572, 465, 465, 465, 455, 455, 455, 455, 229, 229, 487, 487, 469, 469, 469, 448, 560, 560, 560, 482, 482, 482, 482, 243, 243, 583, 583, 545, 545, 545, 550, 754, 802, 189, 560, 663, 410, 410, 236]
const W700 = [230, 261, 321, 528, 505, 638, 579, 162, 323, 324, 454, 476, 245, 361, 291, 332, 505, 505, 505, 505, 505, 505, 505, 505, 505, 505, 273, 253, 447, 503, 454, 447, 766, 597, 561, 570, 565, 491, 476, 585, 614, 270, 490, 553, 479, 758, 612, 604, 568, 604, 553, 540, 542, 571, 578, 750, 560, 542, 530, 264, 381, 264, 391, 400, 331, 471, 495, 460, 496, 479, 328, 503, 492, 252, 245, 478, 252, 742, 492, 498, 495, 497, 331, 454, 307, 492, 449, 633, 452, 445, 452, 298, 253, 298, 558, 471, 471, 471, 479, 479, 479, 479, 262, 262, 498, 498, 492, 492, 492, 459, 597, 597, 597, 491, 491, 491, 491, 271, 271, 604, 604, 571, 571, 571, 570, 771, 841, 225, 548, 661, 449, 449, 284]
const W800 = [230, 263, 319, 521, 508, 641, 587, 158, 324, 324, 459, 470, 257, 391, 297, 321, 508, 508, 508, 508, 508, 508, 508, 508, 508, 508, 282, 267, 447, 509, 453, 454, 766, 602, 565, 571, 563, 489, 476, 588, 612, 275, 492, 555, 479, 758, 610, 604, 572, 604, 560, 545, 549, 574, 581, 747, 562, 547, 532, 266, 383, 266, 396, 398, 335, 469, 495, 459, 495, 481, 330, 505, 494, 257, 250, 484, 257, 740, 494, 496, 495, 496, 338, 454, 310, 494, 454, 629, 455, 454, 455, 296, 254, 296, 550, 469, 469, 469, 481, 481, 481, 481, 268, 268, 496, 496, 495, 495, 495, 459, 602, 602, 602, 490, 490, 490, 490, 275, 275, 604, 604, 574, 574, 574, 571, 771, 844, 231, 541, 655, 456, 457, 294]

function widthTable(values: number[]) {
  return new Map<string, number>(
    Array.from(FONT_CHARS).map((char, index) => [char, (values[index] ?? 520) / 1000]),
  )
}

const TABLES: Record<'400' | '400i' | '700' | '800', Map<string, number>> = {
  '400': widthTable(W400),
  '400i': widthTable(W400I),
  '700': widthTable(W700),
  '800': widthTable(W800),
}

function textWidth(text: string, size: number, weight: '400' | '400i' | '700' | '800' = '700') {
  const table = TABLES[weight]
  let width = 0

  for (const char of text) {
    width += table.get(char) ?? 0.54
  }

  return width * size
}

function wrapText(text: string, size: number, weight: '400' | '400i' | '700' | '800', maxWidth: number) {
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
  return luminance(color) >= 0.62 ? INK : '#ffffff'
}

/*
 * ---------------------------------------------------------
 * Correspondances
 * ---------------------------------------------------------
 */
interface Badge {
  key: string
  text: string
  color: string
  textColor: string
  image: string | null
  width: number
}

interface ConnectionRow {
  key: string
  kind: 'mode' | 'service' | 'bus'
  mode: Mode | null
  service: 'train' | 'plane' | 'coach' | 'cable' | null
  badges: Badge[]
  label: string | null
  width: number
}

function makeBadge(raw: string, color: string, key: string, image: string | null = null): Badge {
  const size = raw.length >= 4 ? 0.62 : raw.length === 3 ? 0.72 : 0.86

  return {
    key,
    text: raw,
    color,
    textColor: readableOn(color),
    image,
    width: image ? ITEM * 1.35 : Math.max(ITEM, textWidth(raw, size, '800') + 0.42),
  }
}

function describeIndex(index: LineIndex | null, key: string): Badge | null {
  if (index === null) {
    return null
  }

  if (isBuiltin(index)) {
    const builtin = findLineByValue(index)
    return makeBadge(index.$builtinLineIndex.index, builtin?.color || '#7c7c7c', key)
  }

  if (isCustom(index)) {
    const custom = findIndexById(index.$customLineIndex.id)
    const raw = custom
      ? `${custom.prefix ?? ''}${custom.index ?? ''}${custom.suffix ?? ''}`.trim()
      : '?'

    return makeBadge(raw || '•', custom?.color || '#7c7c7c', key, custom?.image ?? null)
  }

  return null
}

function serviceGlyph(service: Service | null): ConnectionRow['service'] {
  switch (service) {
    case 'AIRPORT':
    case 'ROISSY_BUS':
    case 'ORLY_BUS':
    case 'CDG_EXPRESS':
      return 'plane'
    case 'CDGVAL':
    case 'ORLYVAL':
    case 'ORLYVAL_LARGE':
    case 'ORLYVAL_LARGE_2':
    case 'FUNICULAR':
      return 'cable'
    case 'LONG_DISTANCE_BUS':
      return 'coach'
    case 'MAIN_STATION':
    case 'BULLET_TRAIN':
    case 'SUBURBAN_TRAIN':
    case 'TGV':
    case 'TER':
      return 'train'
    default:
      return null
  }
}

function ornamentText(ornament: Ornament | null) {
  if (!ornament) {
    return null
  }

  if ('$textOrnament' in ornament) {
    return ornament.$textOrnament.text?.trim() || null
  }

  if ('$airportNameOrnament' in ornament) {
    return ornament.$airportNameOrnament.name?.trim() || null
  }

  return null
}

const SERVICE_FALLBACK: Record<NonNullable<ConnectionRow['service']>, string> = {
  train: 'Gare',
  plane: 'Aéroport',
  coach: 'Cars',
  cable: 'Navette',
}

function rowWidth(badges: Badge[], leading: boolean, label: string | null) {
  const badgesW = badges.reduce((sum, badge) => sum + badge.width, 0) + Math.max(0, badges.length - 1) * ITEM_GAP
  return (leading ? ITEM + ITEM_GAP : 0) + badgesW + (label ? textWidth(label, 0.92, '400i') + 0.2 : 0)
}

function stopConnections(stop: Stop): ConnectionRow[] {
  const rows: ConnectionRow[] = []
  const bus: Badge[] = []
  const seen = new Set<string>()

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

    const badges: Badge[] = []

    for (const element of data.elements) {
      const elementData = element.$modeConnectionElement
      const badge = elementData.customPictogram?.image
        ? makeBadge('', 'transparent', element.id, elementData.customPictogram.image)
        : describeIndex(elementData.lineIndex, element.id)

      if (!badge) {
        continue
      }

      const signature = badge.image ?? `${badge.text}|${badge.color}`

      if (seen.has(signature)) {
        continue
      }

      seen.add(signature)
      badges.push(badge)
    }

    for (const legacy of data.customConnections ?? []) {
      if (legacy.image) {
        badges.push(makeBadge('', 'transparent', legacy.id, legacy.image))
      }
    }

    if (badges.length === 0) {
      continue
    }

    const meta = modeMeta(mode)

    if (!meta.letter && !meta.glyph) {
      bus.push(...badges)
      continue
    }

    rows.push({
      key: connection.id,
      kind: 'mode',
      mode,
      service: null,
      badges,
      label: null,
      width: rowWidth(badges, true, null),
    })
  }

  for (const legacy of stop.$stop.customConnections ?? []) {
    if (legacy.image) {
      bus.push(makeBadge('', 'transparent', legacy.id, legacy.image))
    }
  }

  rows.sort((a, b) => modeMeta(a.mode).order - modeMeta(b.mode).order)

  /* Bus : par rangées de cinq indices au plus. */
  for (let start = 0; start < bus.length; start += 5) {
    const badges = bus.slice(start, start + 5)
    rows.push({ key: `${stop.id}-bus-${start}`, kind: 'bus', mode: 'BUS', service: null, badges, label: null, width: rowWidth(badges, false, null) })
  }

  for (const connection of stop.$stop.connections) {
    if (!('$serviceConnection' in connection)) {
      continue
    }

    for (const element of connection.$serviceConnection.elements) {
      const data = element.$serviceConnectionElement
      const glyph = serviceGlyph(data.service)

      if (!glyph) {
        continue
      }

      const label = ornamentText(data.ornament) ?? SERVICE_FALLBACK[glyph]

      if (rows.some(row => row.service === glyph && row.label === label)) {
        continue
      }

      rows.push({ key: element.id, kind: 'service', mode: null, service: glyph, badges: [], label, width: rowWidth([], true, label) })
    }
  }

  return rows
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

const modeLetter = computed(() => modeMeta(mainMode.value).letter ?? 'M')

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
 * Ordre de lecture : chaque tronçon est listé d'un seul tenant.
 * Avant un tronçon, on liste tout ce qui y arrive (les branches qui
 * fusionnent), la branche de même voie en dernier pour qu'elle soit
 * suivie directement de sa continuation. Après une fourche, la branche
 * la plus courte passe en premier.
 */
const listOrder = computed<GraphRun[]>(() => {
  const graph = projectGraph.value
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

  const startKey = (run: GraphRun) => (run.start ? run.start.rowIndex : run.rows[0])

  const sinks = graph.runs
    .filter(run => !run.end)
    .sort((a, b) => startKey(a) - startKey(b) || a.stops.length - b.stops.length)

  sinks.forEach(emit)
  ;[...graph.runs].sort((a, b) => startKey(a) - startKey(b)).forEach(emit)

  return order
})

/*
 * ---------------------------------------------------------
 * Noms et pictogrammes
 * ---------------------------------------------------------
 */
const endpointIds = computed(() => new Set(props.endpointStopIds))

interface NameModel {
  lines: string[]
  terminus: boolean
  along: number
  across: number
  picture: string | null
}

function stopPicture(stop: Stop) {
  const style = stop.$stop.nameStyle
  return style?.images?.[0]?.image ?? style?.image ?? null
}

function nameModel(stop: Stop): NameModel {
  const name = stop.$stop.name?.trim() || t('ui.map_editor.toolbox.untitled_stop')
  const terminus = endpointIds.value.has(stop.id) || stop.$stop.terminus
  const lines = wrapText(name.replace(/\s*\n\s*/g, ' '), NAME_FONT, '700', NAME_WRAP)
  const textAlong = Math.max(...lines.map(part => textWidth(part, NAME_FONT, '700')))
  const textAcross = lines.length * NAME_FONT * NAME_LH

  return {
    lines,
    terminus,
    along: textAlong + (terminus ? 0.9 : 0.1),
    across: textAcross + (terminus ? 0.34 : 0),
    picture: stopPicture(stop),
  }
}

/* Hauteur occupée au-dessus du point d'accroche d'un nom incliné. */
function nameRise(model: NameModel) {
  return model.along * SIN + model.across * COS
}

/*
 * ---------------------------------------------------------
 * Mise en page
 * ---------------------------------------------------------
 */
interface Point { x: number, y: number }

interface PlacedStation {
  key: string
  stop: Stop
  x: number
  y: number
  pivot: boolean
  color: string
  name: NameModel
}

interface PlanPath { key: string, points: Point[], color: string }

interface PlanLayout {
  stations: PlacedStation[]
  paths: PlanPath[]
  marker: Point | null
}

function runColor(run: GraphRun) {
  return laneColorAtRow(run.lane, run.rows[0]) || mainColor.value
}

function connectionScore(stop: Stop) {
  let score = 0

  for (const row of stopConnections(stop)) {
    if (row.kind === 'mode') {
      score += row.mode === 'METRO' ? 10 : modeMeta(row.mode).rail ? 4 : 2
    } else if (row.kind === 'service') {
      score += 4
    } else {
      score += 0.5
    }
  }

  return score
}

const allStopsInRows = computed(() => props.rows.flatMap(item => item.row.stops))

const hasPictures = computed(() => allStopsInRows.value.some(entry => stopPicture(entry.stop)))

const pictureSpace = computed(() => (hasPictures.value ? PICTO + 0.45 : 0.3))

const layout = computed<PlanLayout>(() => {
  const graph = projectGraph.value

  if (graph.runs.length === 0) {
    return { stations: [], paths: [], marker: null }
  }

  /* Ligne sans branche : rangée unique ou « Z » à travers la grande correspondance. */
  if (graph.runs.length === 1) {
    const run = graph.runs[0]
    const color = runColor(run)
    const count = run.stops.length
    const middle = (count - 1) / 2
    let pivot = -1

    if (count >= 10) {
      let bestScore = 3.5

      for (let index = 2; index <= count - 3; index++) {
        const score = connectionScore(run.stops[index].stop) - Math.abs(index - middle) * 0.35

        if (score > bestScore) {
          bestScore = score
          pivot = index
        }
      }

      if (pivot < 0) {
        pivot = Math.round(middle)
      }
    }

    const stations: PlacedStation[] = []

    if (pivot < 0) {
      run.stops.forEach((entry, index) => {
        stations.push({ key: entry.key, stop: entry.stop, x: index * SP, y: 0, pivot: false, color: stopLineColor(entry.lane, run.rows[index]), name: nameModel(entry.stop) })
      })

      return {
        stations,
        paths: [{ key: 'line', points: [{ x: 0, y: 0 }, { x: Math.max(0, (count - 1) * SP), y: 0 }], color }],
        marker: { x: 0, y: 0 },
      }
    }

    const gap = 22
    const run1 = SP * 0.95
    const xTopEnd = (pivot - 1) * SP
    /* La correspondance du dernier arrêt du haut ne doit pas toucher la diagonale. */
    const lastTopRows = stopConnections(run.stops[pivot - 1].stop)
    const lastTopReach = lastTopRows.length > 0 ? xTopEnd - 0.75 + Math.max(...lastTopRows.map(row => row.width)) + 1.2 : 0
    const xd1 = Math.max(xTopEnd + run1, lastTopReach)
    const xd2 = xd1 + gap / Math.tan(ANGLE_RAD)
    const xBottomStart = xd2 + run1

    run.stops.forEach((entry, index) => {
      const base = { key: entry.key, stop: entry.stop, color: stopLineColor(entry.lane, run.rows[index]), name: nameModel(entry.stop) }

      if (index < pivot) {
        stations.push({ ...base, x: index * SP, y: 0, pivot: false })
      } else if (index === pivot) {
        stations.push({ ...base, x: (xd1 + xd2) / 2, y: gap / 2, pivot: true })
      } else {
        stations.push({ ...base, x: xBottomStart + (index - pivot - 1) * SP, y: gap, pivot: false })
      }
    })

    const last = stations[stations.length - 1]

    return {
      stations,
      paths: [{ key: 'line', points: [{ x: 0, y: 0 }, { x: xd1, y: 0 }, { x: xd2, y: gap }, { x: last.x, y: gap }], color }],
      marker: { x: 0, y: 0 },
    }
  }

  /* Ligne à branches : déroulée horizontalement, une rangée par voie. */
  const lanes = [...new Set(graph.runs.map(run => run.lane))].sort((a, b) => a - b)
  const maxRise = Math.max(4, ...graph.runs.flatMap(run => run.stops.map(entry => nameRise(nameModel(entry.stop)))))
  const rowHeight = maxRise + pictureSpace.value + STATION_R + 3.2
  const rowY = (run: GraphRun) => Math.max(0, lanes.indexOf(run.lane)) * rowHeight
  const zones = new Map<GraphNode, { x1: number, x2: number }>()
  const spans = new Map<GraphRun, { first: number, last: number }>()
  const stations: PlacedStation[] = []
  let cursor = 0
  let started = false

  for (const run of listOrder.value) {
    if (run.start && !zones.has(run.start)) {
      const deltas = run.start.ins.flatMap(from => run.start!.outs.map(to => Math.abs(rowY(from) - rowY(to))))
      const width = Math.max(SP * 0.9, Math.max(0, ...deltas) / Math.tan(ANGLE_RAD) + CORNER * 1.6)
      const x1 = started ? cursor + SP * 0.35 : cursor

      zones.set(run.start, { x1, x2: x1 + width })
      cursor = x1 + width + SP * 0.6
    } else if (started) {
      cursor += SP * 1.1
    }

    const first = cursor

    run.stops.forEach((entry, index) => {
      if (index > 0) {
        cursor += SP
      }

      stations.push({ key: entry.key, stop: entry.stop, x: cursor, y: rowY(run), pivot: false, color: stopLineColor(entry.lane, run.rows[index]), name: nameModel(entry.stop) })
    })

    spans.set(run, { first, last: cursor })
    started = true
  }

  const paths: PlanPath[] = []

  for (const run of listOrder.value) {
    const span = spans.get(run)!
    const startZone = run.start ? zones.get(run.start) : undefined
    const endZone = run.end ? zones.get(run.end) : undefined
    const y = rowY(run)

    paths.push({
      key: `run-${run.id}`,
      points: [{ x: startZone ? startZone.x2 : span.first, y }, { x: endZone ? endZone.x1 : span.last, y }],
      color: runColor(run),
    })
  }

  zones.forEach((zone, node) => {
    const middle = (zone.x1 + zone.x2) / 2

    for (const from of node.ins) {
      for (const to of node.outs) {
        if (node.ins.length > 1 && node.outs.length > 1 && from.lane !== to.lane) {
          continue
        }

        const y1 = rowY(from)
        const y2 = rowY(to)
        const half = Math.abs(y2 - y1) / Math.tan(ANGLE_RAD) / 2

        paths.push({
          key: `zone-${node.id}-${from.id}-${to.id}`,
          points: y1 === y2
            ? [{ x: zone.x1, y: y1 }, { x: zone.x2, y: y2 }]
            : [{ x: zone.x1, y: y1 }, { x: middle - half, y: y1 }, { x: middle + half, y: y2 }, { x: zone.x2, y: y2 }],
          color: node.outs.length > 1 ? runColor(to) : runColor(from),
        })
      }
    }
  })

  const firstStation = stations[0]

  return { stations, paths, marker: firstStation ? { x: firstStation.x, y: firstStation.y } : null }
})

/* Trait arrondi aux angles, comme sur le plan Tisséo. */
function roundedPath(points: Point[], radius = CORNER) {
  if (points.length === 0) {
    return ''
  }

  let d = `M ${points[0].x.toFixed(3)} ${points[0].y.toFixed(3)}`

  for (let index = 1; index < points.length - 1; index++) {
    const prev = points[index - 1]
    const corner = points[index]
    const next = points[index + 1]
    const inLength = Math.hypot(corner.x - prev.x, corner.y - prev.y) || 1
    const outLength = Math.hypot(next.x - corner.x, next.y - corner.y) || 1
    const r = Math.min(radius, inLength / 2, outLength / 2)
    const a = { x: corner.x - ((corner.x - prev.x) / inLength) * r, y: corner.y - ((corner.y - prev.y) / inLength) * r }
    const b = { x: corner.x + ((next.x - corner.x) / outLength) * r, y: corner.y + ((next.y - corner.y) / outLength) * r }

    d += ` L ${a.x.toFixed(3)} ${a.y.toFixed(3)} Q ${corner.x.toFixed(3)} ${corner.y.toFixed(3)} ${b.x.toFixed(3)} ${b.y.toFixed(3)}`
  }

  const last = points[points.length - 1]
  return `${d} L ${last.x.toFixed(3)} ${last.y.toFixed(3)}`
}

/*
 * ---------------------------------------------------------
 * Éléments posés autour des stations
 * ---------------------------------------------------------
 */
interface Rect { x1: number, y1: number, x2: number, y2: number }

interface NamePlacement { key: string, anchor: Point, model: NameModel, color: string }

interface PicturePlacement { key: string, x: number, y: number, image: string }

interface BlockPlacement { key: string, x: number, y: number, rows: ConnectionRow[] }

function rectsOverlap(a: Rect, b: Rect, margin = 0) {
  return a.x1 - margin < b.x2 && a.x2 + margin > b.x1 && a.y1 - margin < b.y2 && a.y2 + margin > b.y1
}

const decorations = computed(() => {
  const names: NamePlacement[] = []
  const pictures: PicturePlacement[] = []
  const blocks: BlockPlacement[] = []
  const placedBlocks: Rect[] = []

  const ordered = [...layout.value.stations].sort((a, b) => a.y - b.y || a.x - b.x)

  for (const station of ordered) {
    const radius = station.pivot ? PIVOT_R : STATION_R
    const picture = station.name.picture

    if (picture) {
      pictures.push({ key: station.key, x: station.x, y: station.y - radius - 0.3 - PICTO / 2, image: picture })
    }

    names.push({
      key: station.key,
      /* Le nom de la grande correspondance s'écarte de la diagonale. */
      anchor: { x: station.x + (station.pivot ? 0.8 : 0.12), y: station.y - radius - pictureSpace.value - 0.25 },
      model: station.name,
      color: station.color,
    })

    const rows = stopConnections(station.stop)

    if (rows.length === 0) {
      continue
    }

    const width = Math.max(...rows.map(row => row.width))
    const height = rows.length * ROW_STEP - (ROW_STEP - ITEM)
    let x = station.pivot ? station.x - PIVOT_R - 0.6 - width : station.x - 0.75
    let y = station.pivot ? station.y + 0.3 : station.y + radius + 0.7
    let rect = { x1: x, y1: y, x2: x + width, y2: y + height }

    for (let attempt = 0; attempt < 8 && placedBlocks.some(other => rectsOverlap(rect, other, 0.25)); attempt++) {
      const blocking = placedBlocks.filter(other => rectsOverlap(rect, other, 0.25))
      y = Math.max(...blocking.map(other => other.y2)) + 0.35
      x = Math.max(x, station.x - 0.75)
      rect = { x1: x, y1: y, x2: x + width, y2: y + height }
    }

    placedBlocks.push(rect)
    blocks.push({ key: station.key, x, y, rows })
  }

  return { names, pictures, blocks }
})

/* Encombrement total du plan (repère de la mise en page). */
const contentBox = computed<Rect>(() => {
  const boxes: Rect[] = []
  const { stations, paths, marker } = layout.value

  for (const path of paths) {
    for (const point of path.points) {
      boxes.push({ x1: point.x - LINE_W, y1: point.y - LINE_W, x2: point.x + LINE_W, y2: point.y + LINE_W })
    }
  }

  for (const station of stations) {
    const radius = station.pivot ? PIVOT_R : STATION_R
    boxes.push({ x1: station.x - radius, y1: station.y - radius, x2: station.x + radius, y2: station.y + radius })
  }

  for (const name of decorations.value.names) {
    const { along, across } = name.model
    boxes.push({
      x1: name.anchor.x - across * SIN,
      y1: name.anchor.y - along * SIN - across * COS,
      x2: name.anchor.x + along * COS,
      y2: name.anchor.y,
    })
  }

  for (const block of decorations.value.blocks) {
    const width = Math.max(...block.rows.map(row => row.width))
    boxes.push({ x1: block.x, y1: block.y, x2: block.x + width, y2: block.y + block.rows.length * ROW_STEP })
  }

  if (marker) {
    boxes.push({ x1: marker.x - 7.4, y1: marker.y - 1.2, x2: marker.x, y2: marker.y + 1.2 })
  }

  if (boxes.length === 0) {
    return { x1: 0, y1: 0, x2: 30, y2: 10 }
  }

  return {
    x1: Math.min(...boxes.map(box => box.x1)),
    y1: Math.min(...boxes.map(box => box.y1)),
    x2: Math.max(...boxes.map(box => box.x2)),
    y2: Math.max(...boxes.map(box => box.y2)),
  }
})

/*
 * ---------------------------------------------------------
 * Cadre, en-tête et dimensions
 * ---------------------------------------------------------
 */
const BAND_H = 2.6
const HEAD_GAP = 2.2
const LOGO_R = 2.55
const BIG_BADGE_W = 7
const BIG_BADGE_H = 5.1
const HEADER_H = BAND_H + HEAD_GAP + BIG_BADGE_H + 2.4
const FRAME_PAD = 2.6

const accessibleWord = computed(() => {
  switch (mainMode.value) {
    case 'TRAM':
      return 'Tram accessible'
    case 'BUS':
    case 'BRT':
      return 'Bus accessible'
    case 'CABLE':
      return 'Téléphérique accessible'
    default:
      return 'Métro accessible'
  }
})

const frameRect = computed<Rect>(() => {
  const box = contentBox.value
  const width = Math.max(box.x2 - box.x1 + FRAME_PAD * 2, 40)
  const height = box.y2 - box.y1 + FRAME_PAD * 2

  return { x1: MARGIN, y1: HEADER_H, x2: MARGIN + width, y2: HEADER_H + height }
})

const planWidth = computed(() => frameRect.value.x2 + MARGIN)

const planHeight = computed(() => frameRect.value.y2 + MARGIN + 1)

/* Décalage du repère de mise en page vers le cadre. */
const offset = computed(() => ({
  x: frameRect.value.x1 + FRAME_PAD - contentBox.value.x1 + (frameRect.value.x2 - frameRect.value.x1 - FRAME_PAD * 2 - (contentBox.value.x2 - contentBox.value.x1)) / 2,
  y: frameRect.value.y1 + FRAME_PAD - contentBox.value.y1,
}))

function shift(point: Point): Point {
  return { x: point.x + offset.value.x, y: point.y + offset.value.y }
}

const drawnPaths = computed(() =>
  layout.value.paths.map(path => ({ key: path.key, color: path.color, d: roundedPath(path.points.map(shift)) })),
)

const drawnStations = computed(() =>
  layout.value.stations.map(station => ({ ...station, ...shift(station) })),
)

const drawnNames = computed(() =>
  decorations.value.names.map(name => ({ ...name, anchor: shift(name.anchor) })),
)

const drawnPictures = computed(() =>
  decorations.value.pictures.map(picture => ({ ...picture, ...shift(picture) })),
)

const drawnBlocks = computed(() =>
  decorations.value.blocks.map(block => ({ ...block, ...shift(block) })),
)

const drawnMarker = computed(() => (layout.value.marker ? shift(layout.value.marker) : null))

const creditText = 'Inspiré du plan schématique des lignes de métro Tisséo — document non officiel'

const GLYPHS = {
  train: 'M8.5 4.5h7a2.5 2.5 0 0 1 2.5 2.5v7a2 2 0 0 1-2 2h-8a2 2 0 0 1-2-2V7a2.5 2.5 0 0 1 2.5-2.5zM8 7.6h8v3.2H8zM9.5 16.5l-2 3M14.5 16.5l2 3M9.2 13.6h.1M14.8 13.6h.1',
  cable: 'M4 6.5l16-2.5M12 5.3v3M8 8.3h8a1.5 1.5 0 0 1 1.5 1.5v6.2A1.5 1.5 0 0 1 16 17.5H8A1.5 1.5 0 0 1 6.5 16V9.8A1.5 1.5 0 0 1 8 8.3zM8.6 10.4h6.8v3H8.6z',
  plane: 'M20 14.5l-6.6-3.7V6.2a1.4 1.4 0 0 0-2.8 0v4.6L4 14.5v1.6l6.6-1.9v3.5l-1.8 1.3V20l3.2-.9 3.2.9v-1.1l-1.8-1.3v-3.5l6.6 1.9z',
  coach: 'M5.5 7h12.5a2 2 0 0 1 2 2v6.4a1.1 1.1 0 0 1-1.1 1.1H5.5A1.5 1.5 0 0 1 4 15V8.5A1.5 1.5 0 0 1 5.5 7zM6 9.3h3.5v2.8H6zM11 9.3h3v2.8h-3zM15.5 9.3h3v2.8h-3zM7.6 16.5v1.4M16.5 16.5v1.4',
  boat: 'M4 14.5h16l-2.2 4H6.2zM7 14.5V10h8l2 4.5M10 10V7h3v3',
}

const WHEELCHAIR = 'M12 2a2 2 0 1 1 0 4 2 2 0 0 1 0-4zm7 11v-2c-1.54.02-3.09-.75-4.07-1.83l-1.29-1.43c-.17-.19-.38-.34-.61-.45-.01 0-.01-.01-.02-.01H13c-.35-.2-.75-.3-1.19-.26C10.76 7.11 10 8.04 10 9.09V15c0 1.1.9 2 2 2h5v5h2v-5.5c0-1.1-.9-2-2-2h-3v-3.45c1.29 1.07 3.25 1.94 5 1.95zm-6.17 5c-.41 1.16-1.52 2-2.83 2-1.66 0-3-1.34-3-3 0-1.31.84-2.41 2-2.83V12.1c-2.28.46-4 2.48-4 4.9 0 2.76 2.24 5 5 5 2.42 0 4.44-1.72 4.9-4h-2.07z'

function bigBadgeFont(text: string) {
  return Math.min(4, (BIG_BADGE_W * 0.82) / Math.max(0.5, textWidth(text || '•', 1, '800')))
}

function smallBadgeFont(text: string) {
  return Math.min(1.25, 2 / Math.max(0.5, textWidth(text || '•', 1, '800')))
}
</script>

<template>
  <div
    class="tss-plan"
    :style="{
      'width': `${planWidth}em`,
      'height': `${planHeight}em`,
      '--tss-line': mainColor,
      '--tss-ink': INK,
      '--tss-navy': NAVY,
    }"
  >
    <!-- Bandeau et en-tête -->
    <div
      class="tss-band"
      :style="{ height: `${BAND_H}em`, background: ORANGE }"
    />

    <div
      class="tss-head"
      :style="{ top: `${BAND_H + HEAD_GAP}em`, left: `${MARGIN + 1.6}em`, height: `${BIG_BADGE_H}em` }"
    >
      <span
        class="tss-mode-logo"
        :style="{ width: `${LOGO_R * 2}em`, height: `${LOGO_R * 2}em` }"
      >
        <span :style="{ fontSize: `${LOGO_R * 1.08}em` }">{{ modeLetter }}</span>
      </span>
      <span
        class="tss-big-badge"
        :style="{
          width: `${BIG_BADGE_W}em`,
          height: `${BIG_BADGE_H}em`,
          background: mainColor,
          color: readableOn(mainColor),
        }"
      >
        <span :style="{ fontSize: `${bigBadgeFont(indexText)}em` }">{{ indexText }}</span>
      </span>
    </div>

    <div
      v-if="line.fullyAccessible"
      class="tss-access"
      :style="{ top: `${BAND_H + HEAD_GAP - 0.2}em`, right: `${MARGIN + 1.6}em` }"
    >
      <span class="tss-access-icon">
        <svg
          viewBox="0 0 24 24"
          aria-hidden="true"
        >
          <path
            :d="WHEELCHAIR"
            fill="#ffffff"
          />
        </svg>
      </span>
      <span class="tss-access-text">{{ accessibleWord.split(' ')[0] }}<br>{{ accessibleWord.split(' ').slice(1).join(' ') }}</span>
    </div>

    <!-- Cadre du plan -->
    <div
      class="tss-frame"
      :style="{
        left: `${frameRect.x1}em`,
        top: `${frameRect.y1}em`,
        width: `${frameRect.x2 - frameRect.x1}em`,
        height: `${frameRect.y2 - frameRect.y1}em`,
        borderColor: FRAME,
      }"
    />

    <svg
      class="tss-svg"
      :viewBox="`0 0 ${planWidth} ${planHeight}`"
      :width="`${planWidth}em`"
      :height="`${planHeight}em`"
      aria-hidden="true"
    >
      <g
        fill="none"
        stroke-linecap="butt"
        stroke-linejoin="round"
      >
        <path
          v-for="path in drawnPaths"
          :key="path.key"
          :d="path.d"
          :stroke="path.color"
          :stroke-width="LINE_W"
        />
      </g>

      <circle
        v-for="station in drawnStations"
        :key="`station-${station.key}`"
        :cx="station.x"
        :cy="station.y"
        :r="station.pivot ? PIVOT_R : STATION_R"
        :fill="station.stop.$stop.closed ? '#d9d9d9' : '#ffffff'"
        :stroke="RING"
        :stroke-width="station.pivot ? STATION_STROKE * 1.25 : STATION_STROKE"
        :stroke-dasharray="station.stop.$stop.future ? '0.3 0.18' : undefined"
      />
    </svg>

    <!-- Logo de mode + indice en début de ligne -->
    <div
      v-if="drawnMarker"
      class="tss-marker"
      :style="{ left: `${drawnMarker.x - 7.2}em`, top: `${drawnMarker.y - 1.05}em` }"
    >
      <span class="tss-mode-small">
        <span>{{ modeLetter }}</span>
      </span>
      <span
        class="tss-small-badge"
        :style="{ background: mainColor, color: readableOn(mainColor) }"
      >
        <span :style="{ fontSize: `${smallBadgeFont(indexText)}em` }">{{ indexText }}</span>
      </span>
    </div>

    <!-- Pictogrammes de station -->
    <img
      v-for="picture in drawnPictures"
      :key="`picture-${picture.key}`"
      class="tss-picture"
      :src="picture.image"
      alt=""
      :style="{
        left: `${picture.x - PICTO / 2}em`,
        top: `${picture.y - PICTO / 2}em`,
        width: `${PICTO}em`,
        height: `${PICTO}em`,
      }"
    >

    <!-- Noms inclinés -->
    <div
      v-for="name in drawnNames"
      :key="`name-${name.key}`"
      class="tss-name"
      :class="{ 'is-terminus': name.model.terminus }"
      :style="{
        left: `${name.anchor.x}em`,
        top: `${name.anchor.y}em`,
        transform: `translateY(-100%) rotate(-${NAME_ANGLE}deg)`,
      }"
    >
      <span
        class="tss-name-block"
        :style="name.model.terminus ? { background: name.color, color: readableOn(name.color) } : undefined"
      >
        <span
          v-for="(part, index) in name.model.lines"
          :key="`name-line-${index}`"
          :style="{ fontSize: `${NAME_FONT}em` }"
        >{{ part }}</span>
      </span>
    </div>

    <!-- Correspondances -->
    <div
      v-for="block in drawnBlocks"
      :key="`block-${block.key}`"
      class="tss-block"
      :style="{ left: `${block.x}em`, top: `${block.y}em` }"
    >
      <div
        v-for="(row, rowIndex) in block.rows"
        :key="row.key"
        class="tss-row"
        :style="{ height: `${ITEM}em`, marginTop: rowIndex > 0 ? `${ROW_STEP - ITEM}em` : '0' }"
      >
        <span
          v-if="row.kind === 'mode' && row.mode && modeMeta(row.mode).letter"
          class="tss-mode-circle"
          :style="{ width: `${ITEM}em`, height: `${ITEM}em`, marginRight: `${ITEM_GAP}em` }"
        >
          <span>{{ modeMeta(row.mode).letter }}</span>
        </span>
        <span
          v-else-if="(row.kind === 'mode' && row.mode && modeMeta(row.mode).glyph) || row.kind === 'service'"
          class="tss-mode-circle is-glyph"
          :style="{ width: `${ITEM}em`, height: `${ITEM}em`, marginRight: `${ITEM_GAP}em` }"
        >
          <svg
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <path
              :d="GLYPHS[row.service ?? (row.mode ? modeMeta(row.mode).glyph ?? 'train' : 'train')]"
              fill="none"
              stroke="currentColor"
              stroke-width="1.9"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
        </span>

        <span
          v-for="badge in row.badges"
          :key="badge.key"
          class="tss-badge"
          :style="{
            width: `${badge.width}em`,
            height: `${ITEM}em`,
            marginRight: `${ITEM_GAP}em`,
            background: badge.image ? 'transparent' : badge.color,
            color: badge.textColor,
          }"
        >
          <img
            v-if="badge.image"
            :src="badge.image"
            alt=""
          >
          <span
            v-else
            :style="{ fontSize: `${badge.text.length >= 4 ? 0.62 : badge.text.length === 3 ? 0.72 : 0.86}em` }"
          >{{ badge.text }}</span>
        </span>

        <span
          v-if="row.label"
          class="tss-station-label"
        >{{ row.label }}</span>
      </div>
    </div>

    <div
      class="tss-credit"
      :style="{ left: `${MARGIN}em` }"
    >
      <span>{{ signature }} · {{ creditText }}</span>
    </div>
  </div>
</template>

<style>
/* Roboto Condensed (licence SIL OFL 1.1). */
@font-face {
  font-family: 'CLU Tisseo Condensed';
  src: url('~/assets/fonts/RobotoCondensed-Regular.woff2') format('woff2');
  font-weight: 400;
  font-style: normal;
  font-display: block;
}

@font-face {
  font-family: 'CLU Tisseo Condensed';
  src: url('~/assets/fonts/RobotoCondensed-Italic.woff2') format('woff2');
  font-weight: 400;
  font-style: italic;
  font-display: block;
}

@font-face {
  font-family: 'CLU Tisseo Condensed';
  src: url('~/assets/fonts/RobotoCondensed-Bold.woff2') format('woff2');
  font-weight: 700;
  font-style: normal;
  font-display: block;
}

@font-face {
  font-family: 'CLU Tisseo Condensed';
  src: url('~/assets/fonts/RobotoCondensed-ExtraBold.woff2') format('woff2');
  font-weight: 800;
  font-style: normal;
  font-display: block;
}
</style>

<style scoped lang="scss">
.tss-plan {
  position: relative;
  overflow: hidden;

  background: #ffffff;

  font-family: 'CLU Tisseo Condensed', 'Roboto Condensed', sans-serif;
  font-size: 16px;
  line-height: 1;
  color: var(--tss-ink);

  -webkit-font-smoothing: antialiased;
  text-rendering: geometricPrecision;
}

.tss-band {
  position: absolute;
  left: 0;
  right: 0;
  top: 0;
}

.tss-head {
  position: absolute;
  display: flex;
  align-items: center;
  gap: 1.9em;
}

.tss-mode-logo {
  box-sizing: border-box;
  display: inline-flex;
  align-items: center;
  justify-content: center;

  border: .42em solid var(--tss-navy);
  border-radius: 50%;

  span {
    color: var(--tss-navy);
    font-weight: 800;
    line-height: 1;
  }
}

.tss-big-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;

  span {
    font-weight: 800;
    line-height: 1;
  }
}

.tss-access {
  position: absolute;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: .45em;
}

.tss-access-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;

  width: 4em;
  height: 4em;

  background: var(--tss-navy);

  svg {
    width: 78%;
    height: 78%;
  }
}

.tss-access-text {
  display: block;

  font-size: 1.32em;
  font-weight: 400;
  line-height: 1.12;
  text-align: center;
  color: #3c3c3b;
}

.tss-frame {
  position: absolute;
  box-sizing: border-box;

  border: .1em solid;
  background: #ffffff;
}

.tss-svg {
  position: absolute;
  inset: 0;
  display: block;
}

.tss-marker {
  position: absolute;
  display: flex;
  align-items: center;
  gap: .55em;
  height: 2.1em;
}

.tss-mode-small {
  box-sizing: border-box;
  display: inline-flex;
  align-items: center;
  justify-content: center;

  width: 2em;
  height: 2em;

  border: .2em solid var(--tss-navy);
  border-radius: 50%;

  span {
    color: var(--tss-navy);
    font-size: 1.12em;
    font-weight: 800;
  }
}

.tss-small-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;

  width: 2.6em;
  height: 1.85em;

  span {
    font-weight: 800;
    line-height: 1;
  }
}

.tss-picture {
  position: absolute;
  display: block;
  object-fit: contain;
}

.tss-name {
  position: absolute;
  transform-origin: 0 100%;
  white-space: nowrap;
}

.tss-name-block {
  display: flex;
  flex-direction: column;
  align-items: flex-start;

  span {
    display: block;

    font-weight: 700;
    line-height: 1.02;
  }
}

.tss-name.is-terminus .tss-name-block {
  padding: .17em .45em;
}

.tss-block {
  position: absolute;
}

.tss-row {
  display: flex;
  align-items: center;
  white-space: nowrap;
}

.tss-mode-circle {
  box-sizing: border-box;
  flex: 0 0 auto;

  display: inline-flex;
  align-items: center;
  justify-content: center;

  border: .13em solid var(--tss-navy);
  border-radius: 50%;
  color: var(--tss-navy);

  span {
    font-size: .82em;
    font-weight: 800;
    line-height: 1;
  }

  svg {
    width: 78%;
    height: 78%;
  }
}

.tss-badge {
  box-sizing: border-box;
  flex: 0 0 auto;

  display: inline-flex;
  align-items: center;
  justify-content: center;

  border-radius: .12em;

  span {
    font-weight: 800;
    line-height: 1;
  }

  img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: contain;
  }
}

.tss-station-label {
  font-size: .92em;
  font-style: italic;
  font-weight: 400;
  color: #2f3133;
}

.tss-credit {
  position: absolute;
  bottom: .7em;

  span {
    display: block;

    font-size: .7em;
    color: #8a8a8a;
  }
}
</style>
