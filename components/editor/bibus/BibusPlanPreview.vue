<script setup lang="ts">
import { useDocumentSignature } from '~/composables/useDocumentSignature'
const signature = useDocumentSignature()

/*
 * =========================================================
 * APERÇU « BIBUS — BREST » (lecture seule)
 * =========================================================
 *
 * Reproduction du style des plans de ligne du réseau Bibus (tramway A) :
 * - plan géographique clair (fond généré : aucune rue ni lieu réel) ;
 * - tracé épais à la couleur de la ligne, stations blanches cerclées
 *   de noir, terminus avec point central de couleur ;
 * - grands pôles et terminus : anneau noir et cartouche à en-tête
 *   sombre (nom en capitales, correspondances en carrés colorés,
 *   rangée de services) relié par un filet ;
 * - noms de communes en grandes capitales (séparations de zones) ;
 * - cartouche d'en-tête : indice de ligne + « COMMUNE Terminus ».
 *
 * Toute la topologie vient du calcul déjà utilisé par les autres aperçus
 * (LineCanvas.vue). Ce composant ne modifie jamais le projet.
 *
 * Unité : 1em = 16px.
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
 * Charte Bibus
 * ---------------------------------------------------------
 */
const INK = '#1d1d1b'
const HEAD_DARK = '#3a3637'
const BLUE = '#2b5fae'
const COMMUNE = '#2f4858'
const NIGHT = '#1d4f9c'
const MOON = '#ffd400'
const DEFAULT_COLOR = '#e5007d'

const MAP_BG = '#f1f1ef'
const MAP_URBAN = '#e6e6e4'
const MAP_GREEN = '#e0ecce'
const MAP_FOREST = '#cfe3b7'
const MAP_WATER = '#a6def6'
const MAP_ROAD = '#ffffff'
const MAP_CASING = '#d9d9d9'
const MAP_RAIL = '#9b9b9b'

const LINE_W = 0.86
const STATION_R = 0.4
const STATION_STROKE = 0.17
const RING_R = 1.55
const RING_STROKE = 0.12
const LABEL_FONT = 1.12
const LABEL_LH = 1.08
const COMMUNE_FONT = 1.85
const BADGE = 1.62
const BADGE_GAP = 0.16
const BOX_PAD = 0.32
const HEAD_FONT = 1.04

interface ModeMeta { order: number, rail: boolean }

const MODE_META: Record<Mode, ModeMeta> = {
  METRO: { order: 0, rail: true },

  VAL: { order: 0, rail: true },
  TRAM: { order: 1, rail: true },
  TRAM_TRAIN: { order: 1, rail: true },
  FUNICULAR: { order: 1, rail: true },
  RER: { order: 2, rail: true },
  TRAIN: { order: 3, rail: true },
  TRAIN_RER: { order: 3, rail: true },
  CABLE: { order: 4, rail: true },
  BRT: { order: 5, rail: false },
  BUS: { order: 6, rail: false },
  NOCTILIEN: { order: 8, rail: false },
  BOAT: { order: 7, rail: false },
  VELO: { order: 9, rail: false },
}

function modeMeta(mode: Mode | null | undefined): ModeMeta {
  return MODE_META[mode ?? 'TRAM'] ?? MODE_META.TRAM
}

const mainMode = computed<Mode>(() => line.value.mode ?? 'TRAM')

/*
 * ---------------------------------------------------------
 * Largeur réelle des caractères (Fira Sans, en em)
 * ---------------------------------------------------------
 */
const FONT_CHARS = ' !"#$%&\'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[\\]^_`abcdefghijklmnopqrstuvwxyz{|}~àâäéèêëîïôöùûüçÀÂÄÉÈÊËÎÏÔÖÙÛÜÇœŒ’–—«»·'
const W300 = [279, 240, 362, 503, 526, 793, 722, 204, 324, 324, 436, 493, 207, 401, 207, 520, 550, 413, 479, 486, 518, 487, 524, 437, 538, 518, 207, 207, 497, 493, 497, 447, 1020, 565, 598, 550, 632, 512, 481, 618, 670, 282, 291, 547, 477, 770, 673, 691, 570, 690, 590, 539, 495, 652, 546, 810, 514, 523, 516, 317, 520, 317, 531, 520, 274, 536, 581, 469, 585, 536, 321, 503, 584, 270, 270, 488, 284, 853, 584, 571, 581, 585, 373, 464, 341, 579, 470, 698, 459, 468, 422, 326, 407, 326, 472, 536, 536, 536, 536, 536, 536, 536, 270, 270, 571, 571, 579, 579, 579, 469, 565, 565, 565, 512, 512, 512, 512, 282, 282, 691, 691, 652, 652, 652, 550, 918, 870, 219, 520, 783, 555, 546, 207]
const W400 = [265, 241, 399, 518, 531, 826, 729, 219, 324, 324, 439, 499, 240, 403, 240, 520, 558, 433, 495, 499, 532, 501, 533, 444, 551, 525, 240, 240, 500, 500, 500, 459, 1020, 573, 608, 560, 644, 535, 491, 631, 680, 295, 305, 589, 498, 778, 683, 692, 581, 691, 605, 545, 517, 662, 556, 826, 540, 550, 522, 322, 520, 322, 540, 520, 300, 544, 594, 478, 598, 545, 335, 520, 586, 282, 280, 512, 293, 857, 586, 584, 594, 598, 386, 467, 361, 582, 492, 717, 485, 492, 437, 322, 403, 322, 488, 544, 544, 544, 545, 545, 545, 545, 282, 282, 584, 584, 582, 582, 582, 478, 573, 573, 573, 535, 535, 535, 535, 295, 295, 692, 692, 662, 662, 662, 560, 916, 897, 228, 520, 790, 575, 566, 240]
const W600 = [244, 241, 430, 547, 545, 851, 753, 234, 324, 324, 447, 523, 240, 406, 240, 520, 579, 456, 512, 515, 557, 527, 556, 462, 574, 552, 240, 240, 514, 514, 514, 476, 1020, 586, 615, 571, 650, 528, 488, 641, 669, 294, 314, 622, 509, 784, 668, 691, 595, 691, 614, 565, 534, 654, 567, 842, 571, 583, 539, 323, 520, 323, 554, 520, 330, 547, 596, 478, 599, 551, 351, 544, 579, 282, 281, 542, 296, 848, 579, 584, 596, 599, 397, 479, 380, 574, 508, 741, 505, 512, 454, 323, 383, 323, 508, 547, 547, 547, 551, 551, 551, 551, 282, 282, 584, 584, 574, 574, 574, 478, 586, 586, 586, 528, 528, 528, 528, 294, 294, 691, 691, 654, 654, 654, 571, 909, 903, 239, 520, 795, 615, 611, 240]
const W700 = [237, 240, 439, 557, 549, 859, 760, 238, 325, 325, 449, 531, 240, 407, 240, 520, 585, 464, 517, 520, 565, 536, 564, 468, 581, 560, 240, 240, 519, 519, 519, 481, 1020, 590, 617, 575, 651, 526, 487, 645, 666, 293, 317, 633, 513, 786, 663, 691, 600, 690, 617, 572, 540, 651, 570, 847, 581, 594, 544, 324, 520, 324, 559, 520, 340, 548, 597, 479, 600, 552, 356, 551, 577, 282, 281, 552, 297, 845, 577, 584, 597, 600, 401, 483, 386, 572, 513, 749, 512, 518, 459, 324, 376, 324, 514, 548, 548, 548, 552, 552, 552, 552, 282, 282, 584, 584, 572, 572, 572, 479, 590, 590, 590, 526, 526, 526, 526, 293, 293, 691, 691, 651, 651, 651, 575, 907, 905, 243, 520, 796, 628, 625, 240]
const W800 = [228, 240, 452, 568, 555, 869, 770, 244, 325, 325, 452, 540, 240, 409, 240, 520, 594, 473, 523, 526, 575, 546, 573, 475, 590, 571, 240, 240, 524, 524, 524, 488, 1020, 596, 619, 579, 654, 523, 486, 649, 661, 293, 321, 646, 517, 789, 657, 690, 605, 690, 620, 580, 547, 647, 575, 853, 594, 607, 550, 324, 520, 324, 564, 520, 352, 550, 598, 479, 600, 555, 363, 561, 575, 282, 282, 564, 299, 841, 575, 584, 598, 600, 405, 488, 393, 569, 520, 758, 520, 526, 465, 324, 368, 324, 522, 550, 550, 550, 555, 555, 555, 555, 282, 282, 584, 584, 569, 569, 569, 479, 596, 596, 596, 523, 523, 523, 523, 293, 293, 690, 690, 647, 647, 647, 579, 905, 908, 247, 520, 798, 644, 643, 240]

function widthTable(values: number[]) {
  return new Map<string, number>(
    Array.from(FONT_CHARS).map((char, index) => [char, (values[index] ?? 560) / 1000]),
  )
}

const TABLES: Record<300 | 400 | 600 | 700 | 800, Map<string, number>> = {
  300: widthTable(W300),
  400: widthTable(W400),
  600: widthTable(W600),
  700: widthTable(W700),
  800: widthTable(W800),
}

function textWidth(text: string, size: number, weight: 300 | 400 | 600 | 700 | 800 = 700) {
  const table = TABLES[weight]
  let width = 0

  for (const char of text) {
    width += table.get(char) ?? 0.58
  }

  return width * size
}

function wrapText(text: string, size: number, weight: 300 | 400 | 600 | 700 | 800, maxWidth: number) {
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

function sameColor(a: string | null | undefined, b: string | null | undefined) {
  return (a ?? '').trim().toLowerCase() === (b ?? '').trim().toLowerCase()
}

function tint(color: string, amount: number) {
  const match = (color ?? '').trim().match(/^#([0-9a-f]{6})$/i)

  if (!match) {
    return color
  }

  const channels = [0, 2, 4].map(start => Number.parseInt(match[1].slice(start, start + 2), 16))
  const mixed = channels.map(value => Math.round(value + (255 - value) * amount))

  return `#${mixed.map(value => value.toString(16).padStart(2, '0')).join('')}`
}

/*
 * ---------------------------------------------------------
 * Correspondances
 * ---------------------------------------------------------
 */
type ServiceKind = 'TRAIN' | 'AIRPORT' | 'COACH' | 'FUNICULAR'

interface Item {
  key: string
  text: string
  color: string
  textColor: string
  image: string | null
  night: boolean
  width: number
  rail: boolean
  order: number
}

function makeItem(mode: Mode, raw: string, color: string, key: string): Item {
  const meta = modeMeta(mode)
  const night = mode === 'NOCTILIEN' || /^N\d/i.test(raw)
  const size = raw.length >= 3 ? 0.78 : 1.02

  return {
    key,
    text: raw,
    color: night && !color ? NIGHT : color,
    textColor: readableOn(color),
    image: null,
    night,
    width: Math.max(BADGE, textWidth(raw, size, 700) + (night ? 0.95 : 0.36)),
    rail: meta.rail,
    order: meta.order,
  }
}

function describeIndex(mode: Mode, index: LineIndex | null, key: string): Item | null {
  if (index === null) {
    return null
  }

  if (isBuiltin(index)) {
    const builtin = findLineByValue(index)
    return makeItem(mode, index.$builtinLineIndex.index, builtin?.color || '#7c7c7c', key)
  }

  if (isCustom(index)) {
    const custom = findIndexById(index.$customLineIndex.id)
    const raw = custom
      ? `${custom.prefix ?? ''}${custom.index ?? ''}${custom.suffix ?? ''}`.trim()
      : '?'
    const item = makeItem(mode, raw || '•', custom?.color || '#7c7c7c', key)

    if (custom?.image) {
      return { ...item, image: custom.image, width: BADGE * 1.3 }
    }

    return item
  }

  return null
}

function imageItem(mode: Mode, image: string, key: string): Item {
  const meta = modeMeta(mode)

  return { key, text: '', color: 'transparent', textColor: INK, image, night: false, width: BADGE * 1.3, rail: meta.rail, order: meta.order }
}

function serviceKind(service: Service | null): ServiceKind | null {
  switch (service) {
    case 'AIRPORT':
    case 'ROISSY_BUS':
    case 'ORLY_BUS':
    case 'CDGVAL':
    case 'ORLYVAL':
    case 'ORLYVAL_LARGE':
    case 'ORLYVAL_LARGE_2':
    case 'CDG_EXPRESS':
      return 'AIRPORT'
    case 'LONG_DISTANCE_BUS':
      return 'COACH'
    case 'FUNICULAR':
      return 'FUNICULAR'
    case 'MAIN_STATION':
    case 'BULLET_TRAIN':
    case 'SUBURBAN_TRAIN':
    case 'TGV':
    case 'TER':
      return 'TRAIN'
    default:
      return null
  }
}

function stopItems(stop: Stop) {
  const items: Item[] = []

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
        items.push(imageItem(mode, elementData.customPictogram.image, element.id))
        continue
      }

      const item = describeIndex(mode, elementData.lineIndex, element.id)

      if (item) {
        items.push(item)
      }
    }

    for (const legacy of data.customConnections ?? []) {
      if (legacy.image) {
        items.push(imageItem(mode, legacy.image, legacy.id))
      }
    }
  }

  for (const legacy of stop.$stop.customConnections ?? []) {
    if (legacy.image) {
      items.push(imageItem(legacy.mode ?? 'BUS', legacy.image, legacy.id))
    }
  }

  const seen = new Set<string>()
  const unique = items
    .filter((item) => {
      const key = item.image ?? `${item.text}|${item.color}`

      if (seen.has(key)) {
        return false
      }

      seen.add(key)
      return true
    })
    .sort((a, b) => a.order - b.order || Number(a.night) - Number(b.night))

  const services: ServiceKind[] = []

  for (const connection of stop.$stop.connections) {
    if (!('$serviceConnection' in connection)) {
      continue
    }

    for (const element of connection.$serviceConnection.elements) {
      const kind = serviceKind(element.$serviceConnectionElement.service)

      if (kind && !services.includes(kind)) {
        services.push(kind)
      }
    }
  }

  return { items: unique, services }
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

/*
 * ---------------------------------------------------------
 * Communes (séparations de zones du projet)
 * ---------------------------------------------------------
 */
const stopCommunes = computed(() => {
  const result = new Map<string, string>()
  const firstAfter = new Map<string, string>()

  function walk(section: LineSection, inherited: string | null) {
    let current = inherited

    for (const element of section.$lineSection.elements) {
      if (isBranch(element)) {
        let pending: string | null = null

        for (const child of element.$branch.elements) {
          if ('$areaSeparator' in child) {
            const name = child.$areaSeparator.cityName?.trim()

            if (name) {
              current = name
              pending = name
            }
          } else if (isStop(child)) {
            if (current) {
              result.set(child.id, current)
            }

            if (pending) {
              firstAfter.set(child.id, pending)
              pending = null
            }
          }
        }
      } else if (isFork(element) && element.$fork.sections) {
        element.$fork.sections.forEach(sectionItem => walk(sectionItem, current))
      } else if (isParallelBranches(element)) {
        element.$parallelBranches.sections.forEach(sectionItem => walk(sectionItem, current))
      }
    }
  }

  line.value.topology.forEach(section => walk(section, null))
  return { byStop: result, firstAfter }
})

/*
 * ---------------------------------------------------------
 * Format du plan et graine de génération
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

  return (hash ^ 0xB1B5) >>> 0
})

/* Format A4 paysage, agrandi pour les longues lignes. */
const mapWidth = computed(() => Math.min(150, Math.max(92, 58 + allStops.value.length * 1.25)))

const mapHeight = computed(() => mapWidth.value / 1.414)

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
const MAP_PAD_X = 7.4
const MAP_PAD_Y = 6.4
const MAP_MAX_SPACING = 7.5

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
  /* Comme sur les plans Bibus : du bas à gauche vers le haut à droite. */
  const base = -Math.atan2(height * 0.62, width * 0.82) + (random() - 0.5) * 0.2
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

/* Mise à l'échelle de la géométrie dans le cadre du plan. */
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
  const sx = Math.min(fitX, scale * 1.3)
  const sy = Math.min(fitY, scale * 1.3)

  return {
    sx,
    sy,
    ox: (mapWidth.value - boxW * sx) / 2 - minX * sx,
    oy: (mapHeight.value - boxH * sy) / 2 - minY * sy + 1.2,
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

const linePoints = computed(() => mapStrokes.value.flatMap(stroke => stroke.points))

/*
 * ---------------------------------------------------------
 * Stations
 * ---------------------------------------------------------
 */
interface Rect { x1: number, y1: number, x2: number, y2: number }

function rectHitsPoint(rect: Rect, point: Point, radius: number) {
  const dx = Math.max(rect.x1 - point.x, 0, point.x - rect.x2)
  const dy = Math.max(rect.y1 - point.y, 0, point.y - rect.y2)
  return dx * dx + dy * dy < radius * radius
}

function rectsOverlap(a: Rect, b: Rect, margin = 0) {
  return a.x1 - margin < b.x2 && a.x2 + margin > b.x1 && a.y1 - margin < b.y2 && a.y2 + margin > b.y1
}

const endpointIds = computed(() => new Set(props.endpointStopIds))

interface StationModel {
  key: string
  stop: Stop
  name: string
  point: Point
  color: string
  terminus: boolean
  callout: boolean
  items: Item[]
  services: ServiceKind[]
  closed: boolean
  future: boolean
}

const stations = computed<StationModel[]>(() => {
  const list: StationModel[] = []

  mapGeometry.value.forEach((geo) => {
    geo.run.stops.forEach((entry, index) => {
      const stop = entry.stop
      const name = (stop.$stop.name?.trim() || t('ui.map_editor.toolbox.untitled_stop')).replace(/\s*\n\s*/g, ' ')
      const terminus = endpointIds.value.has(stop.id) || stop.$stop.terminus
      const { items, services } = stopItems(stop)

      list.push({
        key: entry.key,
        stop,
        name,
        point: toMap(pointAt(geo.path, geo.stations[index])),
        color: stopLineColor(entry.lane, geo.run.rows[index]),
        terminus,
        callout: false,
        items,
        services,
        closed: stop.$stop.closed,
        future: stop.$stop.future,
      })
    })
  })

  /*
   * Cartouches réservés, comme sur les plans Bibus, aux terminus et aux
   * principaux pôles d'échanges ; leur nombre suit la longueur de la ligne.
   */
  const limit = Math.max(3, Math.min(8, Math.round(list.length / 4.5)))
  const hubs = list
    .filter(station => !station.terminus && (station.items.length >= 3 || station.services.length > 0))
    .sort((a, b) => (b.items.length + b.services.length * 3) - (a.items.length + a.services.length * 3))
  const termini = list.filter(station => station.terminus)

  termini.forEach((station) => {
    station.callout = true
  })
  hubs.slice(0, Math.max(0, limit - termini.length)).forEach((station) => {
    station.callout = true
  })

  return list
})

/*
 * ---------------------------------------------------------
 * Cartouche d'en-tête
 * ---------------------------------------------------------
 */
const HEADER_X = 1.3
const HEADER_Y = 1.3
const HEADER_FONT = 1.18
const HEADER_BADGE = 3.4

const headerLines = computed(() => {
  const graph = projectGraph.value
  const names: Array<{ commune: string, name: string }> = []
  const seen = new Set<string>()

  function push(entry: NetStop | undefined) {
    if (!entry || seen.has(entry.stop.id)) {
      return
    }

    seen.add(entry.stop.id)
    names.push({
      commune: (stopCommunes.value.byStop.get(entry.stop.id) ?? '').toUpperCase(),
      name: (entry.stop.$stop.name?.trim() || t('ui.map_editor.toolbox.untitled_stop')).replace(/\s*\n\s*/g, ' '),
    })
  }

  graph.runs.filter(run => !run.start).forEach(run => push(run.stops[0]))
  graph.runs.filter(run => !run.end).forEach(run => push(run.stops[run.stops.length - 1]))

  return names
})

const headerBox = computed<Rect>(() => {
  const textWidthMax = Math.max(
    8,
    ...headerLines.value.map(entry =>
      (entry.commune ? textWidth(`${entry.commune} `, HEADER_FONT, 300) : 0) + textWidth(entry.name, HEADER_FONT, 600)),
  )
  const height = Math.max(HEADER_BADGE + 1, headerLines.value.length * HEADER_FONT * 1.22 + 1.1)

  return { x1: HEADER_X, y1: HEADER_Y, x2: HEADER_X + 1 + HEADER_BADGE + 1 + textWidthMax + 1.1, y2: HEADER_Y + height }
})

/*
 * ---------------------------------------------------------
 * Cartouches des pôles et terminus
 * ---------------------------------------------------------
 */
interface Callout {
  key: string
  station: StationModel
  rect: Rect
  headLines: string[]
  rows: Item[][]
  headHeight: number
  bodyHeight: number
  serviceHeight: number
  leader: { x1: number, y1: number, x2: number, y2: number }
}

function packItems(items: Item[]) {
  const columns = items.length <= 3 ? Math.max(1, items.length) : Math.min(5, Math.max(3, Math.ceil(Math.sqrt(items.length * 1.25))))
  const maxWidth = columns * BADGE + (columns - 1) * BADGE_GAP
  const rows: Item[][] = []
  let current: Item[] = []
  let width = 0

  for (const item of items) {
    const extra = (current.length > 0 ? BADGE_GAP : 0) + item.width

    if (current.length > 0 && width + extra > maxWidth + 0.01) {
      rows.push(current)
      current = []
      width = 0
    }

    width += (current.length > 0 ? BADGE_GAP : 0) + item.width
    current.push(item)
  }

  if (current.length > 0) {
    rows.push(current)
  }

  return rows
}

function rowWidth(row: Item[]) {
  return row.reduce((sum, item) => sum + item.width, 0) + Math.max(0, row.length - 1) * BADGE_GAP
}

function segmentHitsRect(a: Point, b: Point, rect: Rect) {
  const steps = 12

  for (let index = 0; index <= steps; index++) {
    const x = a.x + ((b.x - a.x) * index) / steps
    const y = a.y + ((b.y - a.y) * index) / steps

    if (x > rect.x1 && x < rect.x2 && y > rect.y1 && y < rect.y2) {
      return true
    }
  }

  return false
}

function borderPoint(rect: Rect, from: Point) {
  const cx = (rect.x1 + rect.x2) / 2
  const cy = (rect.y1 + rect.y2) / 2
  const dx = from.x - cx
  const dy = from.y - cy
  const halfW = (rect.x2 - rect.x1) / 2
  const halfH = (rect.y2 - rect.y1) / 2
  const scale = Math.min(halfW / (Math.abs(dx) || 1e-6), halfH / (Math.abs(dy) || 1e-6))

  return { x: cx + dx * Math.min(1, scale), y: cy + dy * Math.min(1, scale) }
}

const callouts = computed<Callout[]>(() => {
  const placed: Callout[] = []
  const width = mapWidth.value
  const height = mapHeight.value
  const header = headerBox.value
  const points = linePoints.value
  const all = stations.value

  const ordered = all
    .filter(station => station.callout)
    .sort((a, b) => Number(b.terminus) - Number(a.terminus) || b.items.length - a.items.length)

  for (const station of ordered) {
    const rows = packItems(station.items)
    const bodyW = Math.max(0, ...rows.map(rowWidth))
    const serviceCount = 1 + station.services.length
    const serviceW = serviceCount * BADGE + (serviceCount - 1) * BADGE_GAP
    const innerW = Math.max(bodyW, serviceW, 5.4)
    const headLines = wrapText(station.name.toUpperCase(), HEAD_FONT, 700, Math.max(innerW, 7.4))
    const headW = Math.max(...headLines.map(part => textWidth(part, HEAD_FONT, 700)))
    const boxW = Math.max(innerW, headW) + BOX_PAD * 2
    const headHeight = headLines.length * HEAD_FONT * 1.04 + 0.5
    const bodyHeight = rows.length > 0 ? rows.length * BADGE + (rows.length - 1) * BADGE_GAP + BOX_PAD * 2 : 0
    const serviceHeight = BADGE + BOX_PAD * 1.6
    const boxH = headHeight + bodyHeight + serviceHeight
    const p = station.point
    let best: { rect: Rect, score: number } | null = null

    for (const distance of [4.6, 6.4, 8.4, 10.8, 13.4]) {
      for (let step = 0; step < 16; step++) {
        const angle = -Math.PI / 2 + (step / 16) * Math.PI * 2
        const cx = p.x + Math.cos(angle) * (distance + boxW * 0.35)
        const cy = p.y + Math.sin(angle) * (distance + boxH * 0.35)
        const rect = { x1: cx - boxW / 2, y1: cy - boxH / 2, x2: cx + boxW / 2, y2: cy + boxH / 2 }
        let score = distance * 2.2 + (Math.sin(angle) > 0.3 ? 2 : 0)

        if (rect.x1 < 0.8 || rect.y1 < 0.8 || rect.x2 > width - 0.8 || rect.y2 > height - 1.6) {
          score += 1000
        }

        if (rectsOverlap(rect, header, 0.6)) {
          score += 600
        }

        for (const other of placed) {
          if (rectsOverlap(rect, other.rect, 0.5)) {
            score += 500
          }

          if (segmentHitsRect(other.station.point, borderPoint(other.rect, other.station.point), rect)) {
            score += 80
          }
        }

        let lineHits = 0

        for (const point of points) {
          if (rectHitsPoint(rect, point, LINE_W / 2 + 0.35)) {
            lineHits += 1
          }
        }

        score += Math.min(400, lineHits * 6)

        for (const other of all) {
          if (rectHitsPoint(rect, other.point, other.callout ? RING_R + 0.4 : 1)) {
            score += other.key === station.key ? 300 : 120
          }
        }

        if (!best || score < best.score) {
          best = { rect, score }
        }
      }
    }

    if (!best) {
      continue
    }

    const end = borderPoint(best.rect, p)
    const dx = end.x - p.x
    const dy = end.y - p.y
    const length = Math.hypot(dx, dy) || 1

    placed.push({
      key: station.key,
      station,
      rect: best.rect,
      headLines,
      rows,
      headHeight,
      bodyHeight,
      serviceHeight,
      leader: { x1: p.x + (dx / length) * RING_R, y1: p.y + (dy / length) * RING_R, x2: end.x, y2: end.y },
    })
  }

  return placed
})

/*
 * ---------------------------------------------------------
 * Noms des stations (placement sans chevauchement)
 * ---------------------------------------------------------
 */
interface StationLabel {
  key: string
  lines: string[]
  rect: Rect
  align: 'start' | 'end' | 'center'
  items: Item[]
  leader: { x1: number, y1: number, x2: number, y2: number } | null
}

const SMALL_BADGE = 1.08

const stationLabels = computed<StationLabel[]>(() => {
  const labels: StationLabel[] = []
  const blocked: Rect[] = [headerBox.value, ...callouts.value.map(callout => callout.rect)]
  const width = mapWidth.value
  const height = mapHeight.value
  const points = linePoints.value
  const all = stations.value

  /* Les stations les plus entourées choisissent leur place en premier. */
  const crowd = (station: StationModel) => all.filter(other => Math.hypot(other.point.x - station.point.x, other.point.y - station.point.y) < 6).length
  const queue = all.filter(item => !item.callout).sort((a, b) => crowd(b) - crowd(a))

  for (const station of queue) {
    const lines = wrapText(station.name, LABEL_FONT, 700, 8.6)
    const textW = Math.max(...lines.map(part => textWidth(part, LABEL_FONT, 700))) + 0.15
    const items = station.items
    const smallW = items.reduce((sum, item) => sum + item.width * (SMALL_BADGE / BADGE), 0) + Math.max(0, items.length - 1) * 0.1
    const w = Math.max(textW, smallW)
    const h = lines.length * LABEL_FONT * LABEL_LH + (items.length > 0 ? SMALL_BADGE + 0.18 : 0)
    const { x, y } = station.point
    const candidates: Array<{ rect: Rect, align: StationLabel['align'], cost: number, leader: boolean }> = []

    /* Trois couronnes au contact de la station, puis deux plus loin avec un filet. */
    for (const [ring, ringCost, leader] of [[STATION_R + 0.55, 0, false], [STATION_R + 1.5, 2.5, false], [STATION_R + 2.7, 5, false], [STATION_R + 4.2, 9, true], [STATION_R + 6, 12, true]] as const) {
      const diag = ring * 0.74

      candidates.push(
        { rect: { x1: x + ring, x2: x + ring + w, y1: y - h / 2, y2: y + h / 2 }, align: 'start', cost: ringCost, leader },
        { rect: { x1: x - ring - w, x2: x - ring, y1: y - h / 2, y2: y + h / 2 }, align: 'end', cost: ringCost + 0.3, leader },
        { rect: { x1: x + diag, x2: x + diag + w, y1: y - diag - h, y2: y - diag }, align: 'start', cost: ringCost + 0.6, leader },
        { rect: { x1: x - diag - w, x2: x - diag, y1: y - diag - h, y2: y - diag }, align: 'end', cost: ringCost + 0.7, leader },
        { rect: { x1: x + diag, x2: x + diag + w, y1: y + diag, y2: y + diag + h }, align: 'start', cost: ringCost + 0.8, leader },
        { rect: { x1: x - diag - w, x2: x - diag, y1: y + diag, y2: y + diag + h }, align: 'end', cost: ringCost + 0.9, leader },
        { rect: { x1: x - w / 2, x2: x + w / 2, y1: y - ring - h, y2: y - ring }, align: 'center', cost: ringCost + 1.2, leader },
        { rect: { x1: x - w / 2, x2: x + w / 2, y1: y + ring, y2: y + ring + h }, align: 'center', cost: ringCost + 1.3, leader },
      )
    }

    let best: { rect: Rect, align: StationLabel['align'], score: number, leader: boolean } | null = null

    for (const candidate of candidates) {
      const rect = candidate.rect
      let collisions = 0

      if (rect.x1 < 0.6 || rect.x2 > width - 0.6 || rect.y1 < 0.6 || rect.y2 > height - 1.4) {
        collisions += 4
      }

      for (const other of blocked) {
        if (rectsOverlap(rect, other, 0.2)) {
          collisions += 6
        }
      }

      for (const other of labels) {
        if (rectsOverlap(rect, other.rect, 0.15)) {
          collisions += 6
        }
      }

      for (const other of all) {
        if (other.key !== station.key && rectHitsPoint(rect, other.point, other.callout ? RING_R + 0.2 : STATION_R + 0.25)) {
          collisions += 2
        }
      }

      let lineHits = 0

      for (const point of points) {
        if (rectHitsPoint(rect, point, LINE_W / 2 + 0.1)) {
          lineHits += 1
        }
      }

      collisions += Math.min(3, lineHits * 0.5)

      for (const callout of callouts.value) {
        if (segmentHitsRect({ x: callout.leader.x1, y: callout.leader.y1 }, { x: callout.leader.x2, y: callout.leader.y2 }, rect)) {
          collisions += 2
        }
      }

      const score = collisions * 100 + candidate.cost

      if (!best || score < best.score) {
        best = { rect, align: candidate.align, score, leader: candidate.leader }
      }
    }

    if (best) {
      let leader: StationLabel['leader'] = null

      if (best.leader) {
        const end = borderPoint(best.rect, station.point)
        const dx = end.x - station.point.x
        const dy = end.y - station.point.y
        const length = Math.hypot(dx, dy) || 1

        leader = { x1: station.point.x + (dx / length) * (STATION_R + 0.12), y1: station.point.y + (dy / length) * (STATION_R + 0.12), x2: end.x, y2: end.y }
      }

      labels.push({ key: station.key, lines, rect: best.rect, align: best.align, items, leader })
    }
  }

  return labels
})

/*
 * ---------------------------------------------------------
 * Noms des communes
 * ---------------------------------------------------------
 */
const communeLabels = computed(() => {
  const result: Array<{ key: string, text: string, x: number, y: number }> = []
  const blocked: Rect[] = [
    headerBox.value,
    ...callouts.value.map(callout => callout.rect),
    ...stationLabels.value.map(label => label.rect),
  ]
  const seen = new Set<string>()
  const points = linePoints.value

  stopCommunes.value.firstAfter.forEach((name, stopId) => {
    const text = name.toUpperCase()
    const station = stations.value.find(item => item.stop.id === stopId)

    if (!station || seen.has(text)) {
      return
    }

    seen.add(text)

    const w = textWidth(text, COMMUNE_FONT, 700) + 0.3
    const h = COMMUNE_FONT * 1.1
    let best: { x: number, y: number, score: number } | null = null

    for (const distance of [4.5, 6.5, 8.5, 11, 14]) {
      for (let step = 0; step < 12; step++) {
        const angle = (step / 12) * Math.PI * 2
        const cx = station.point.x + Math.cos(angle) * distance
        const cy = station.point.y + Math.sin(angle) * distance
        const rect = { x1: cx - w / 2, x2: cx + w / 2, y1: cy - h / 2, y2: cy + h / 2 }
        let score = distance

        if (rect.x1 < 1 || rect.x2 > mapWidth.value - 1 || rect.y1 < 1 || rect.y2 > mapHeight.value - 1.6) {
          score += 500
        }

        for (const other of blocked) {
          if (rectsOverlap(rect, other, 0.5)) {
            score += 200
          }
        }

        if (points.some(point => rectHitsPoint(rect, point, 0.9))) {
          score += 150
        }

        if (!best || score < best.score) {
          best = { x: cx, y: cy, score }
        }
      }
    }

    if (best && best.score < 400) {
      blocked.push({ x1: best.x - w / 2, x2: best.x + w / 2, y1: best.y - h / 2, y2: best.y + h / 2 })
      result.push({ key: stopId, text, x: best.x, y: best.y })
    }
  })

  return result
})

/*
 * ---------------------------------------------------------
 * Fond de carte généré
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

function blob(random: () => number, cx: number, cy: number, radius: number, corners = 7) {
  const points: Point[] = []

  for (let corner = 0; corner < corners; corner++) {
    const angle = (corner / corners) * Math.PI * 2 + (random() - 0.5) * 0.5
    const r = radius * (0.6 + random() * 0.55)
    points.push({ x: cx + Math.cos(angle) * r, y: cy + Math.sin(angle) * r })
  }

  return smoothPath(points, true)
}

const mapBackground = computed(() => {
  const width = mapWidth.value
  const height = mapHeight.value
  const random = seededRandom(projectSeed.value ^ 0x5EA)
  const between = (min: number, max: number) => min + random() * (max - min)
  const limit: Rect = { x1: -3, y1: -3, x2: width + 3, y2: height + 3 }
  const points = linePoints.value
  const nearLine = (x: number, y: number, radius: number) => points.some(point => Math.hypot(point.x - x, point.y - y) < radius)

  /* Mer : le long du bord bas, si le tracé laisse la place. */
  let sea = ''
  const bottomLine = points.length > 0 ? Math.max(...points.filter(point => point.x > width * 0.45).map(point => point.y), -Infinity) : -Infinity

  if (Number.isFinite(bottomLine) && height - bottomLine > 9) {
    const coast: Point[] = []
    const top = bottomLine + 4.5

    for (let x = width * 0.32; x <= width + 2; x += between(3, 6)) {
      coast.push({ x, y: Math.max(top, height - between(4, 9)) + between(-1.2, 1.2) })
    }

    coast.push({ x: width + 4, y: height + 4 }, { x: width * 0.28, y: height + 4 })
    sea = smoothPath(coast, true)
  }

  /* Quartiers urbains autour du tracé. */
  const urban: string[] = []

  for (let index = 0; index < Math.round((width * height) / 160); index++) {
    const base = points[Math.floor(random() * points.length)] ?? { x: between(0, width), y: between(0, height) }
    urban.push(blob(random, base.x + between(-9, 9), base.y + between(-7, 7), between(3, 7.5), 8))
  }

  /* Bois et parcs, plutôt loin du centre urbain. */
  const forests: string[] = []
  const parks: string[] = []

  for (let index = 0; index < Math.round((width * height) / 260); index++) {
    const x = between(0, width)
    const y = between(0, height)

    if (nearLine(x, y, 4)) {
      continue
    }

    const shape = blob(random, x, y, between(2.4, 7), 9)

    if (random() < 0.5) {
      forests.push(shape)
    } else {
      parks.push(shape)
    }
  }

  /* Rivière qui rejoint la mer. */
  const river = smoothPath(wander(random, { x: between(width * 0.2, width * 0.6), y: -2 }, Math.PI / 2 + between(-0.5, 0.5), [2, 3.2], 0.35, limit, 120))

  /* Voirie. */
  const minor: string[] = []

  for (let index = 0; index < Math.max(14, Math.round((width * height) / 90)); index++) {
    const cx = between(0, width)
    const cy = between(0, height)
    const radius = between(2, 4.6)
    const angle = between(0, Math.PI)
    const spacing = between(1.1, 1.7)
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

  for (let index = 0; index < Math.max(18, Math.round((width * height) / 26)); index++) {
    minor.push(smoothPath(wander(random, { x: between(0, width), y: between(0, height) }, between(0, Math.PI * 2), [0.9, 2], 0.55, limit, Math.round(between(2, 6)))))
  }

  const major: string[] = []

  for (let index = 0; index < Math.max(7, Math.round((width + height) / 11)); index++) {
    const side = Math.floor(random() * 4)
    const start = side === 0
      ? { x: -2, y: between(0, height) }
      : side === 1
        ? { x: width + 2, y: between(0, height) }
        : side === 2 ? { x: between(0, width), y: -2 } : { x: between(0, width), y: height + 2 }
    const heading = side === 0 ? 0 : side === 1 ? Math.PI : side === 2 ? Math.PI / 2 : -Math.PI / 2

    major.push(smoothPath(wander(random, start, heading + between(-0.6, 0.6), [2.6, 4.4], 0.2, limit, 60)))
  }

  const rail = smoothPath(wander(random, { x: -2, y: between(height * 0.25, height * 0.6) }, between(-0.25, 0.25), [3, 5], 0.07, limit, 60))

  return { sea, urban, forests, parks, river, minor: minor.join(' '), major: major.join(' '), rail }
})

/*
 * ---------------------------------------------------------
 * Pictogrammes (dessins génériques CLU)
 * ---------------------------------------------------------
 */
const ICONS: Record<ServiceKind | 'TRAM' | 'METRO' | 'BUS', string> = {
  TRAM: 'M8 3.5h8M12 3.5v3M7 6.5h10a1.6 1.6 0 0 1 1.6 1.6v8.3a1.6 1.6 0 0 1-1.6 1.6H7a1.6 1.6 0 0 1-1.6-1.6V8.1A1.6 1.6 0 0 1 7 6.5zM7.6 9h8.8v3.4H7.6zM9 18l-2 3M15 18l2 3M9.2 15.4h.1M14.7 15.4h.1',
  METRO: 'M7 4h10a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM7.2 7h9.6v4H7.2zM8.5 17l-2 4M15.5 17l2 4M9 14.2h.1M15 14.2h.1',
  BUS: 'M6.5 3.5h11a1.6 1.6 0 0 1 1.6 1.6v11.4a1.6 1.6 0 0 1-1.6 1.6h-11a1.6 1.6 0 0 1-1.6-1.6V5.1a1.6 1.6 0 0 1 1.6-1.6zM6.8 6.5h10.4v5.3H6.8zM8 18.2V20M16 18.2V20M8.2 14.8h.1M15.7 14.8h.1',
  TRAIN: 'M8 3.5h8a3 3 0 0 1 3 3v8a2.5 2.5 0 0 1-2.5 2.5h-9A2.5 2.5 0 0 1 5 14.5v-8a3 3 0 0 1 3-3zM7.2 7h9.6v3.6H7.2zM8.5 17l-2.3 3.5M15.5 17l2.3 3.5M8.6 13.8h.1M15.3 13.8h.1',
  COACH: 'M5 6.5h13.5a2 2 0 0 1 2 2v7.3a1.2 1.2 0 0 1-1.2 1.2H5a1.5 1.5 0 0 1-1.5-1.5V8a1.5 1.5 0 0 1 1.5-1.5zM5.5 9h4v3.2h-4zM11 9h3.5v3.2H11zM16 9h3v3.2h-3zM7.5 17v1.6M17 17v1.6',
  AIRPORT: 'M21 15.5l-7.5-4.2V6a1.5 1.5 0 0 0-3 0v5.3L3 15.5v1.8l7.5-2.2v4l-2 1.5V22l3.5-1 3.5 1v-1.4l-2-1.5v-4l7.5 2.2z',
  FUNICULAR: 'M3 5l18-2.5M12 3.8v3.4M7 7.2h10a1.5 1.5 0 0 1 1.5 1.5v8.6a1.5 1.5 0 0 1-1.5 1.5H7a1.5 1.5 0 0 1-1.5-1.5V8.7A1.5 1.5 0 0 1 7 7.2zM7.6 9.6h8.8v3.6H7.6z',
}

function modeIcon(mode: Mode): keyof typeof ICONS {
  if (mode === 'METRO') {
    return 'METRO'
  }

  if (mode === 'BUS' || mode === 'BRT' || mode === 'NOCTILIEN') {
    return 'BUS'
  }

  if (mode === 'TRAIN' || mode === 'TRAIN_RER' || mode === 'RER') {
    return 'TRAIN'
  }

  if (mode === 'CABLE') {
    return 'FUNICULAR'
  }

  return 'TRAM'
}

const lineIcon = computed(() => modeIcon(mainMode.value))

const badgeLetterSize = computed(() => {
  const text = indexText.value || '•'
  return Math.min(2.7, 2.2 / Math.max(0.5, textWidth(text, 1, 800) / 0.95))
})

const creditText = 'Inspiré des plans Bibus — document non officiel · fond de carte généré'
</script>

<template>
  <div
    class="bb-plan"
    :style="{
      'width': `${mapWidth}em`,
      'height': `${mapHeight}em`,
      'background': MAP_BG,
      '--bb-line': mainColor,
      '--bb-ink': INK,
      '--bb-head': HEAD_DARK,
      '--bb-blue': BLUE,
      '--bb-commune': COMMUNE,
    }"
  >
    <svg
      class="bb-map"
      :viewBox="`0 0 ${mapWidth} ${mapHeight}`"
      :width="`${mapWidth}em`"
      :height="`${mapHeight}em`"
      aria-hidden="true"
    >
      <!-- Fond -->
      <path
        v-for="(item, index) in mapBackground.urban"
        :key="`urban-${index}`"
        :d="item"
        :fill="MAP_URBAN"
      />
      <path
        v-for="(item, index) in mapBackground.parks"
        :key="`park-${index}`"
        :d="item"
        :fill="MAP_GREEN"
      />
      <path
        v-for="(item, index) in mapBackground.forests"
        :key="`forest-${index}`"
        :d="item"
        :fill="MAP_FOREST"
      />
      <path
        :d="mapBackground.river"
        fill="none"
        :stroke="MAP_WATER"
        stroke-width="0.9"
        stroke-linecap="round"
      />
      <path
        v-if="mapBackground.sea"
        :d="mapBackground.sea"
        :fill="MAP_WATER"
      />
      <g
        fill="none"
        stroke-linecap="round"
        stroke-linejoin="round"
      >
        <path
          :d="mapBackground.minor"
          :stroke="MAP_ROAD"
          stroke-width="0.24"
        />
        <path
          :d="mapBackground.major"
          :stroke="MAP_CASING"
          stroke-width="0.78"
        />
        <path
          :d="mapBackground.major"
          :stroke="MAP_ROAD"
          stroke-width="0.56"
        />
        <path
          :d="mapBackground.rail"
          :stroke="MAP_RAIL"
          stroke-width="0.2"
        />
        <path
          :d="mapBackground.rail"
          :stroke="MAP_RAIL"
          stroke-width="0.5"
          stroke-dasharray="0.08 0.55"
        />
      </g>

      <!-- Filets des cartouches -->
      <line
        v-for="callout in callouts"
        :key="`leader-${callout.key}`"
        :x1="callout.leader.x1"
        :y1="callout.leader.y1"
        :x2="callout.leader.x2"
        :y2="callout.leader.y2"
        :stroke="HEAD_DARK"
        stroke-width="0.13"
      />

      <!-- Filets des noms éloignés -->
      <line
        v-for="label in stationLabels.filter(item => item.leader)"
        :key="`label-leader-${label.key}`"
        :x1="label.leader!.x1"
        :y1="label.leader!.y1"
        :x2="label.leader!.x2"
        :y2="label.leader!.y2"
        :stroke="INK"
        stroke-width="0.09"
      />

      <!-- Tracé -->
      <g
        fill="none"
        stroke-linecap="round"
        stroke-linejoin="round"
      >
        <path
          v-for="stroke in mapStrokes"
          :key="`halo-${stroke.key}`"
          :d="polyline(stroke.points)"
          stroke="#ffffff"
          :stroke-width="LINE_W + 0.22"
          stroke-opacity="0.75"
        />
        <path
          v-for="stroke in mapStrokes"
          :key="stroke.key"
          :d="polyline(stroke.points)"
          :stroke="stroke.color"
          :stroke-width="LINE_W"
        />
      </g>

      <!-- Stations -->
      <g
        v-for="station in stations"
        :key="`station-${station.key}`"
      >
        <circle
          v-if="station.callout"
          :cx="station.point.x"
          :cy="station.point.y"
          :r="RING_R"
          fill="none"
          :stroke="INK"
          :stroke-width="RING_STROKE"
        />
        <circle
          :cx="station.point.x"
          :cy="station.point.y"
          :r="STATION_R"
          :fill="station.closed ? '#d9d9d9' : '#ffffff'"
          :stroke="INK"
          :stroke-width="STATION_STROKE"
          :stroke-dasharray="station.future ? '0.18 0.12' : undefined"
        />
        <circle
          v-if="station.terminus"
          :cx="station.point.x"
          :cy="station.point.y"
          :r="STATION_R * 0.48"
          :fill="station.color"
        />
      </g>
    </svg>

    <!-- Communes -->
    <div
      v-for="commune in communeLabels"
      :key="`commune-${commune.key}`"
      class="bb-commune"
      :style="{ left: `${commune.x}em`, top: `${commune.y}em` }"
    >
      <span :style="{ fontSize: `${COMMUNE_FONT}em` }">{{ commune.text }}</span>
    </div>

    <!-- Noms des stations -->
    <div
      v-for="label in stationLabels"
      :key="`label-${label.key}`"
      class="bb-label"
      :class="`align-${label.align}`"
      :style="{
        left: `${label.rect.x1}em`,
        top: `${label.rect.y1}em`,
        width: `${label.rect.x2 - label.rect.x1}em`,
      }"
    >
      <span
        v-for="(part, index) in label.lines"
        :key="`label-line-${index}`"
        class="bb-label-name"
        :style="{ fontSize: `${LABEL_FONT}em` }"
      >{{ part }}</span>
      <span
        v-if="label.items.length > 0"
        class="bb-label-badges"
      >
        <span
          v-for="item in label.items"
          :key="item.key"
          class="bb-badge is-small"
          :class="{ 'is-night': item.night }"
          :style="{
            width: `${item.width * (SMALL_BADGE / BADGE)}em`,
            height: `${SMALL_BADGE}em`,
            background: item.image ? 'transparent' : item.color,
            color: item.textColor,
          }"
        >
          <img
            v-if="item.image"
            :src="item.image"
            alt=""
          >
          <span
            v-else
            :style="{ fontSize: `${(item.text.length >= 3 ? 0.78 : 1.02) * (SMALL_BADGE / BADGE)}em` }"
          >{{ item.text }}</span>
        </span>
      </span>
    </div>

    <!-- Cartouches -->
    <div
      v-for="callout in callouts"
      :key="`callout-${callout.key}`"
      class="bb-callout"
      :style="{
        left: `${callout.rect.x1}em`,
        top: `${callout.rect.y1}em`,
        width: `${callout.rect.x2 - callout.rect.x1}em`,
        height: `${callout.rect.y2 - callout.rect.y1}em`,
      }"
    >
      <div
        class="bb-callout-head"
        :style="{ height: `${callout.headHeight}em` }"
      >
        <span
          v-for="(part, index) in callout.headLines"
          :key="`head-${index}`"
          :style="{ fontSize: `${HEAD_FONT}em` }"
        >{{ part }}</span>
      </div>

      <div
        v-if="callout.rows.length > 0"
        class="bb-callout-body"
        :style="{ height: `${callout.bodyHeight}em`, padding: `${BOX_PAD}em` }"
      >
        <div
          v-for="(row, rowIndex) in callout.rows"
          :key="`row-${rowIndex}`"
          class="bb-callout-row"
          :style="{ height: `${BADGE}em`, marginTop: rowIndex > 0 ? `${BADGE_GAP}em` : '0' }"
        >
          <span
            v-for="item in row"
            :key="item.key"
            class="bb-badge"
            :class="{ 'is-night': item.night }"
            :style="{
              width: `${item.width}em`,
              height: `${BADGE}em`,
              marginRight: `${BADGE_GAP}em`,
              background: item.image ? 'transparent' : item.color,
              color: item.textColor,
            }"
          >
            <img
              v-if="item.image"
              :src="item.image"
              alt=""
            >
            <template v-else>
              <svg
                v-if="item.night"
                class="bb-moon"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path
                  d="M15.5 3.2a9 9 0 1 0 5.3 15.6A8 8 0 0 1 15.5 3.2z"
                  :fill="MOON"
                />
              </svg>
              <span :style="{ fontSize: `${item.text.length >= 3 ? 0.78 : 1.02}em` }">{{ item.text }}</span>
            </template>
          </span>
        </div>
      </div>

      <div
        class="bb-callout-services"
        :style="{ height: `${callout.serviceHeight}em`, padding: `${BOX_PAD * 0.8}em ${BOX_PAD}em` }"
      >
        <span
          v-for="icon in [lineIcon, ...callout.station.services]"
          :key="`svc-${icon}`"
          class="bb-service"
          :style="{ width: `${BADGE}em`, height: `${BADGE}em`, marginRight: `${BADGE_GAP}em` }"
        >
          <svg
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <path
              :d="ICONS[icon]"
              fill="none"
              stroke="currentColor"
              stroke-width="1.6"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
        </span>
      </div>
    </div>

    <!-- En-tête -->
    <div
      class="bb-header"
      :style="{
        left: `${headerBox.x1}em`,
        top: `${headerBox.y1}em`,
        width: `${headerBox.x2 - headerBox.x1}em`,
        height: `${headerBox.y2 - headerBox.y1}em`,
      }"
    >
      <div
        class="bb-header-badge"
        :style="{ width: `${HEADER_BADGE}em`, height: `${HEADER_BADGE}em`, background: mainColor }"
      >
        <svg
          class="bb-header-icon"
          viewBox="0 0 24 24"
          aria-hidden="true"
        >
          <path
            :d="ICONS[lineIcon]"
            fill="none"
            :stroke="tint(mainColor, 0.55)"
            stroke-width="1.7"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
        <span
          class="bb-header-letter"
          :style="{ fontSize: `${badgeLetterSize}em`, color: readableOn(mainColor) }"
        >{{ indexText }}</span>
      </div>

      <div class="bb-header-lines">
        <span
          v-for="(entry, index) in headerLines"
          :key="`dest-${index}`"
          :style="{ fontSize: `${HEADER_FONT}em` }"
        >
          <span
            v-if="entry.commune"
            class="bb-header-commune"
          >{{ entry.commune }}</span>
          <span class="bb-header-name">{{ entry.name }}</span>
        </span>
      </div>
    </div>

    <div class="bb-credit">
      <span>{{ signature }} · {{ creditText }}</span>
    </div>
  </div>
</template>

<style>
/* Fira Sans (licence SIL OFL 1.1). */
@font-face {
  font-family: 'CLU Bibus Sans';
  src: url('~/assets/fonts/FiraSans-Light.woff2') format('woff2');
  font-weight: 300;
  font-style: normal;
  font-display: block;
}

@font-face {
  font-family: 'CLU Bibus Sans';
  src: url('~/assets/fonts/FiraSans-Regular.woff2') format('woff2');
  font-weight: 400;
  font-style: normal;
  font-display: block;
}

@font-face {
  font-family: 'CLU Bibus Sans';
  src: url('~/assets/fonts/FiraSans-Italic.woff2') format('woff2');
  font-weight: 400;
  font-style: italic;
  font-display: block;
}

@font-face {
  font-family: 'CLU Bibus Sans';
  src: url('~/assets/fonts/FiraSans-SemiBold.woff2') format('woff2');
  font-weight: 600;
  font-style: normal;
  font-display: block;
}

@font-face {
  font-family: 'CLU Bibus Sans';
  src: url('~/assets/fonts/FiraSans-Bold.woff2') format('woff2');
  font-weight: 700;
  font-style: normal;
  font-display: block;
}

@font-face {
  font-family: 'CLU Bibus Sans';
  src: url('~/assets/fonts/FiraSans-ExtraBold.woff2') format('woff2');
  font-weight: 800;
  font-style: normal;
  font-display: block;
}
</style>

<style scoped lang="scss">
.bb-plan {
  position: relative;
  overflow: hidden;

  font-family: 'CLU Bibus Sans', 'Fira Sans', sans-serif;
  font-size: 16px;
  line-height: 1;
  color: var(--bb-ink);

  -webkit-font-smoothing: antialiased;
  text-rendering: geometricPrecision;
}

.bb-map {
  position: absolute;
  inset: 0;
  display: block;
}

.bb-commune {
  position: absolute;
  transform: translate(-50%, -50%);
  white-space: nowrap;

  span {
    display: block;

    color: var(--bb-commune);
    font-weight: 700;
    letter-spacing: .01em;
  }
}

.bb-label {
  position: absolute;
  display: flex;
  flex-direction: column;
  white-space: nowrap;

  &.align-start {
    align-items: flex-start;
    text-align: left;
  }

  &.align-end {
    align-items: flex-end;
    text-align: right;
  }

  &.align-center {
    align-items: center;
    text-align: center;
  }
}

.bb-label-name {
  display: block;

  font-weight: 700;
  line-height: 1.08;
  color: var(--bb-ink);

  text-shadow:
    0 0 .08em #fff,
    .06em .06em 0 #fff,
    -.06em .06em 0 #fff,
    .06em -.06em 0 #fff,
    -.06em -.06em 0 #fff,
    0 .08em 0 #fff,
    0 -.08em 0 #fff,
    .08em 0 0 #fff,
    -.08em 0 0 #fff;
}

.bb-label-badges {
  display: flex;
  gap: .1em;
  margin-top: .18em;
}

.bb-badge {
  box-sizing: border-box;
  flex: 0 0 auto;

  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: .02em;

  border-radius: .22em;

  font-weight: 700;
  line-height: 1;

  img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: contain;
  }

  &.is-small {
    border-radius: .16em;
  }
}

.bb-moon {
  width: .58em;
  height: .58em;
  flex: 0 0 auto;
}

.bb-callout {
  position: absolute;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  overflow: hidden;

  background: #ffffff;
  border: .12em solid var(--bb-head);
  border-radius: .55em;

  box-shadow: 0 0 0 .22em #ffffff;
}

.bb-callout-head {
  box-sizing: border-box;
  flex: 0 0 auto;

  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;

  background: var(--bb-head);
  color: #ffffff;

  span {
    display: block;

    font-weight: 700;
    line-height: 1.04;
    letter-spacing: .01em;
    text-align: center;
    white-space: nowrap;
  }
}

.bb-callout-body {
  box-sizing: border-box;
  flex: 0 0 auto;
}

.bb-callout-row {
  display: flex;
}

.bb-callout-services {
  box-sizing: border-box;
  flex: 0 0 auto;

  display: flex;
  align-items: center;

  border-top: .08em solid #9d9d9c;
}

.bb-service {
  box-sizing: border-box;
  flex: 0 0 auto;

  display: inline-flex;
  align-items: center;
  justify-content: center;

  background: #f1f1f1;
  border: .08em solid var(--bb-ink);
  border-radius: .16em;
  color: var(--bb-ink);

  svg {
    width: 82%;
    height: 82%;
  }
}

.bb-header {
  position: absolute;
  box-sizing: border-box;

  display: flex;
  align-items: center;
  gap: 1em;
  padding: 0 1em;

  background: #ffffff;
  border: .2em solid var(--bb-line);
  border-radius: .75em;
}

.bb-header-badge {
  position: relative;
  flex: 0 0 auto;
  overflow: hidden;

  display: flex;
  align-items: center;
  justify-content: flex-end;

  border-radius: .45em;
}

.bb-header-icon {
  position: absolute;
  left: -.15em;
  top: 50%;

  width: 1.9em;
  height: 1.9em;

  transform: translateY(-50%);
}

.bb-header-letter {
  position: relative;

  padding-right: .12em;

  font-weight: 800;
  line-height: 1;
}

.bb-header-lines {
  display: flex;
  flex-direction: column;
  gap: .22em;

  white-space: nowrap;
  color: var(--bb-blue);
}

.bb-header-commune {
  margin-right: .28em;
  font-weight: 300;
}

.bb-header-name {
  font-weight: 600;
}

.bb-credit {
  position: absolute;
  right: .7em;
  bottom: .6em;

  span {
    display: block;

    font-size: .62em;
    font-weight: 400;
    color: #6f6f6e;
  }
}
</style>
