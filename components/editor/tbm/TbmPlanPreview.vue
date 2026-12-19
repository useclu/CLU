<script setup lang="ts">
import { useDocumentSignature } from '~/composables/useDocumentSignature'
const signature = useDocumentSignature()

/*
 * =========================================================
 * APERÇU « TBM — BORDEAUX » (lecture seule)
 * =========================================================
 *
 * Rendu calqué sur les fiches de ligne du tram de Bordeaux (TBM,
 * ex. « TRAM_A ») :
 * - colonne de gauche teintée de la couleur de la ligne, avec les
 *   noms de communes écrits à la verticale et séparés par des
 *   pointillés ;
 * - grande pastille ronde de la ligne en haut à gauche ;
 * - tracé vertical épais, stations blanches cerclées de couleur ;
 * - terminus : disque plein avec point blanc, nom en capitales grasses
 *   à la couleur de la ligne ;
 * - pôles en gras ; pointillés vers une colonne de correspondances :
 *   pastilles rondes (tram, métro), rectangles de couleur (bus),
 *   pictogrammes cerclés (train, car, avion…), regroupés dans un
 *   cadre lorsqu'ils tiennent sur deux lignes ;
 * - stations fermées en rose, marquées d'une croix, tracé hachuré,
 *   accolade « Stations non desservies » ;
 * - mention d'accessibilité en pied de page ;
 * - bande pleine de la couleur de la ligne en bas de la colonne.
 *
 * Toute la topologie (branches, fourches, couleurs locales) vient du
 * calcul déjà utilisé par les autres aperçus dans LineCanvas.vue.
 * Ce composant ne modifie JAMAIS le projet.
 *
 * Unité : 1em = épaisseur du tracé.
 */
import type { FunctionalComponent } from 'vue'
import { storeToRefs } from 'pinia'
import { computed, h } from 'vue'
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
 * Charte (valeurs relevées sur la fiche TRAM_A)
 * ---------------------------------------------------------
 */
const INK = '#231f20'
const DOTS = '#3c3c3b'
const CLOSED = '#ed137e'
const FUTURE = '#9d9d9c'
const DEFAULT_COLOR = '#77218d'

const SIDEBAR_W = 5.65
const BADGE_Y = 3.75
const BADGE_R = 1.9
const BADGE_RING = 0.42

const LANE0_X = 13.2
const NAME_GAP = 2.1
const FIRST_Y = 8
const ROW_MIN = 2.92
const FORK_H = 3.4

const STATION_R = 0.475
const STATION_RING = 0.24
const TERMINUS_R = 1.18
const TERMINUS_DOT = 0.28
const TERMINUS_GAP = 0.16

const NAME_FONT = 1.57
const TERM_FONT = 1.9
const TERM_LH = 0.98
const SUB_FONT = 1.9

const ITEM = 1.42
const ITEM_GAP = 0.08
const ITEM_PER_LINE = 6
const ITEM_LINE_GAP = 0.1
const BOX_PAD = 0.18
const BOX_BORDER = 0.06
const LEADER_MIN = 1.2

const COMMUNE_FONT = 1.62

interface ModeMeta { order: number, shape: 'circle' | 'rect', rail: boolean, word: string }

const MODE_META: Record<Mode, ModeMeta> = {
  METRO: { order: 0, shape: 'circle', rail: true, word: 'métro' },

  VAL: { order: 0, shape: 'circle', rail: true, word: 'métro' },
  TRAM: { order: 1, shape: 'circle', rail: true, word: 'tram' },
  TRAM_TRAIN: { order: 1, shape: 'circle', rail: true, word: 'tram' },
  FUNICULAR: { order: 1, shape: 'circle', rail: true, word: 'tram' },
  CABLE: { order: 2, shape: 'circle', rail: true, word: 'câble' },
  RER: { order: 3, shape: 'rect', rail: true, word: 'train' },
  TRAIN: { order: 4, shape: 'rect', rail: true, word: 'train' },
  TRAIN_RER: { order: 4, shape: 'rect', rail: true, word: 'train' },
  BRT: { order: 5, shape: 'rect', rail: false, word: 'bus' },
  BUS: { order: 6, shape: 'rect', rail: false, word: 'bus' },
  NOCTILIEN: { order: 7, shape: 'rect', rail: false, word: 'bus' },
  BOAT: { order: 8, shape: 'circle', rail: true, word: 'bateau' },
  VELO: { order: 9, shape: 'rect', rail: false, word: 'vélo' },
}

function modeMeta(mode: Mode | null | undefined): ModeMeta {
  return MODE_META[mode ?? 'TRAM'] ?? MODE_META.TRAM
}

const mainMode = computed<Mode>(() => line.value.mode ?? 'TRAM')

/*
 * ---------------------------------------------------------
 * Largeur réelle des caractères (Nunito Sans, en em)
 * ---------------------------------------------------------
 */
const FONT_CHARS = ' !"#$%&\'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[\\]^_`abcdefghijklmnopqrstuvwxyz{|}~àâäéèêëîïôöùûüçÀÂÄÉÈÊËÎÏÔÖÙÛÜÇœŒ’–—«»·'
const W400 = [257, 228, 391, 600, 600, 930, 693, 221, 317, 317, 450, 600, 228, 424, 228, 283, 600, 600, 600, 600, 600, 600, 600, 600, 600, 600, 228, 228, 600, 600, 600, 443, 946, 729, 676, 673, 742, 583, 548, 726, 761, 256, 324, 625, 543, 855, 740, 767, 633, 767, 669, 615, 602, 728, 689, 1101, 650, 596, 589, 315, 283, 315, 600, 500, 500, 530, 583, 463, 583, 532, 333, 586, 568, 232, 236, 500, 296, 856, 568, 556, 583, 583, 358, 481, 350, 561, 515, 841, 525, 514, 463, 352, 265, 352, 600, 530, 530, 530, 532, 532, 532, 532, 232, 232, 556, 556, 561, 561, 561, 463, 729, 729, 729, 583, 583, 583, 583, 256, 256, 767, 767, 728, 728, 728, 673, 910, 1046, 228, 500, 1000, 441, 441, 228]
const W700 = [270, 248, 447, 600, 600, 945, 726, 242, 358, 358, 452, 600, 248, 434, 248, 313, 600, 600, 600, 600, 600, 600, 600, 600, 600, 600, 248, 248, 600, 600, 600, 459, 950, 744, 688, 679, 762, 597, 562, 736, 773, 281, 355, 664, 562, 868, 748, 785, 652, 785, 686, 631, 621, 738, 713, 1113, 672, 618, 605, 354, 313, 354, 600, 500, 500, 547, 600, 472, 600, 542, 364, 604, 585, 255, 259, 536, 319, 877, 585, 576, 600, 600, 392, 488, 384, 579, 527, 853, 546, 526, 474, 391, 289, 391, 600, 547, 547, 547, 542, 542, 542, 542, 255, 255, 576, 576, 579, 579, 579, 472, 744, 744, 744, 597, 597, 597, 597, 281, 281, 785, 785, 738, 738, 738, 679, 914, 1056, 248, 500, 1000, 494, 494, 248]
const W800 = [278, 260, 480, 600, 600, 954, 745, 255, 382, 382, 454, 600, 260, 440, 260, 331, 600, 600, 600, 600, 600, 600, 600, 600, 600, 600, 260, 260, 600, 600, 600, 468, 952, 753, 695, 683, 774, 605, 570, 742, 780, 296, 373, 687, 573, 876, 753, 796, 664, 796, 696, 641, 632, 743, 727, 1120, 685, 631, 615, 377, 331, 377, 600, 500, 500, 557, 610, 478, 610, 549, 382, 615, 595, 268, 273, 558, 333, 889, 595, 589, 610, 610, 412, 492, 404, 590, 534, 861, 559, 533, 480, 414, 302, 414, 600, 557, 557, 557, 549, 549, 549, 549, 268, 268, 589, 589, 590, 590, 590, 478, 753, 753, 753, 605, 605, 605, 605, 296, 296, 796, 796, 743, 743, 743, 683, 917, 1062, 260, 500, 1000, 525, 525, 260]

function widthTable(values: number[]) {
  return new Map<string, number>(
    Array.from(FONT_CHARS).map((char, index) => [char, (values[index] ?? 550) / 1000]),
  )
}

const TABLES: Record<400 | 700 | 800, Map<string, number>> = {
  400: widthTable(W400),
  700: widthTable(W700),
  800: widthTable(W800),
}

function textWidth(text: string, size: number, weight: 400 | 700 | 800 = 400) {
  const table = TABLES[weight]
  let width = 0

  for (const char of text) {
    width += table.get(char) ?? 0.6
  }

  return width * size
}

/*
 * ---------------------------------------------------------
 * Couleurs
 * ---------------------------------------------------------
 */
function parseHex(value: string | null | undefined) {
  const match = (value ?? '').trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i)

  if (!match) {
    return null
  }

  let hex = match[1]

  if (hex.length === 3) {
    hex = Array.from(hex).map(char => `${char}${char}`).join('')
  }

  return [
    Number.parseInt(hex.slice(0, 2), 16),
    Number.parseInt(hex.slice(2, 4), 16),
    Number.parseInt(hex.slice(4, 6), 16),
  ] as const
}

function luminance(value: string | null | undefined) {
  const rgb = parseHex(value)
  return rgb ? (0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]) / 255 : 0
}

function readableOn(color: string) {
  return luminance(color) >= 0.72 ? INK : '#ffffff'
}

function mixWithWhite(color: string, amount: number) {
  const rgb = parseHex(color)

  if (!rgb) {
    return '#f3e7f4'
  }

  const channel = (value: number) =>
    Math.round(value + (255 - value) * amount).toString(16).padStart(2, '0')

  return `#${channel(rgb[0])}${channel(rgb[1])}${channel(rgb[2])}`
}

function sameColor(a: string | null | undefined, b: string | null | undefined) {
  return (a ?? '').trim().toLowerCase() === (b ?? '').trim().toLowerCase()
}

/*
 * ---------------------------------------------------------
 * Correspondances
 * ---------------------------------------------------------
 */
type ServiceKind = 'TRAIN' | 'AIRPORT' | 'COACH' | 'FUNICULAR'

interface Item {
  key: string
  kind: 'line' | 'service' | 'image'
  text: string
  color: string
  textColor: string
  shape: 'circle' | 'rect'
  image: string | null
  service: ServiceKind | null
  width: number
  rail: boolean
  order: number
}

function lineItemWidth(text: string, shape: 'circle' | 'rect') {
  if (shape === 'circle') {
    return Math.max(ITEM, textWidth(text, 1.05, 800) + 0.45)
  }

  return Math.max(ITEM, textWidth(text, 1.12, 800) + 0.24)
}

function makeLineItem(mode: Mode, raw: string, color: string, key: string): Item {
  const meta = modeMeta(mode)

  return {
    key,
    kind: 'line',
    text: raw,
    color,
    textColor: readableOn(color),
    shape: meta.shape,
    image: null,
    service: null,
    width: lineItemWidth(raw, meta.shape),
    rail: meta.rail,
    order: meta.order,
  }
}

function describeIndex(
  mode: Mode,
  index: LineIndex | null,
  fallbackColor: string | null,
  key: string,
): Item | null {
  if (index === null) {
    return null
  }

  if (isBuiltin(index)) {
    const builtin = findLineByValue(index)
    return makeLineItem(mode, index.$builtinLineIndex.index, fallbackColor || builtin?.color || '#7c7c7c', key)
  }

  if (isCustom(index)) {
    const custom = findIndexById(index.$customLineIndex.id)
    const raw = custom
      ? `${custom.prefix ?? ''}${custom.index ?? ''}${custom.suffix ?? ''}`.trim()
      : '?'
    const item = makeLineItem(mode, raw || '•', fallbackColor || custom?.color || '#7c7c7c', key)

    if (custom?.image) {
      return { ...item, kind: 'image', image: custom.image, width: ITEM * 1.4 }
    }

    return item
  }

  return null
}

function imageItem(mode: Mode, image: string, key: string): Item {
  const meta = modeMeta(mode)

  return {
    key,
    kind: 'image',
    text: '',
    color: 'transparent',
    textColor: INK,
    shape: 'rect',
    image,
    service: null,
    width: ITEM * 1.4,
    rail: meta.rail,
    order: meta.order,
  }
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
  const lines: Item[] = []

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
        lines.push(imageItem(mode, elementData.customPictogram.image, element.id))
        continue
      }

      const item = describeIndex(mode, elementData.lineIndex, null, element.id)

      if (item) {
        lines.push(item)
      }
    }

    for (const legacy of data.customConnections ?? []) {
      if (legacy.image) {
        lines.push(imageItem(mode, legacy.image, legacy.id))
      }
    }
  }

  for (const legacy of stop.$stop.customConnections ?? []) {
    if (legacy.image) {
      lines.push(imageItem(legacy.mode ?? 'BUS', legacy.image, legacy.id))
    }
  }

  const seen = new Set<string>()
  const unique = lines.filter((item) => {
    const key = item.image ?? `${item.text}|${item.color}|${item.shape}`

    if (seen.has(key)) {
      return false
    }

    seen.add(key)
    return true
  })

  const services: Item[] = []

  for (const connection of stop.$stop.connections) {
    if (!('$serviceConnection' in connection)) {
      continue
    }

    for (const element of connection.$serviceConnection.elements) {
      const kind = serviceKind(element.$serviceConnectionElement.service)

      if (kind && !services.some(item => item.service === kind)) {
        services.push({
          key: `${stop.id}-${kind}`,
          kind: 'service',
          text: '',
          color: '#ffffff',
          textColor: INK,
          shape: 'circle',
          image: null,
          service: kind,
          width: ITEM,
          rail: true,
          order: 50,
        })
      }
    }
  }

  const rail = unique.filter(item => item.rail).sort((a, b) => a.order - b.order)
  const road = unique.filter(item => !item.rail).sort((a, b) => a.order - b.order)

  return { first: [...rail, ...services], second: road }
}

function chunk(items: Item[]) {
  const result: Item[][] = []

  for (let start = 0; start < items.length; start += ITEM_PER_LINE) {
    result.push(items.slice(start, start + ITEM_PER_LINE))
  }

  return result
}

function itemsWidth(items: Item[]) {
  return items.reduce((total, item) => total + item.width, 0)
    + Math.max(0, items.length - 1) * ITEM_GAP
}

/*
 * ---------------------------------------------------------
 * Identités de lignes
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

const mainItem = computed(() =>
  describeIndex(mainMode.value, line.value.index, mainColor.value, 'main'),
)

/*
 * ---------------------------------------------------------
 * Modèle de chaque arrêt
 * ---------------------------------------------------------
 */
interface StopModel {
  key: string
  stop: Stop
  lane: number
  rowIndex: number
  nameLines: string[]
  subtitle: string | null
  terminus: boolean
  closed: boolean
  future: boolean
  bold: boolean
  itemLines: Item[][]
  boxed: boolean
  itemsW: number
  itemsH: number
  nameW: number
  nameH: number
  color: string
  above: number
  below: number
}

const endpointIds = computed(() => new Set(props.endpointStopIds))

function laneColorAtRow(laneNumber: number, rowIndex: number) {
  const lane = props.lanes.find(item => item.lane === laneNumber)
  let color = lane?.color ?? mainColor.value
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

function buildStopModel(entry: NetStop, rowIndex: number): StopModel {
  const stop = entry.stop
  const rawName = stop.$stop.name?.trim() || t('ui.map_editor.toolbox.untitled_stop')
  const nameLines = rawName.split(/\n+/).map(part => part.trim()).filter(Boolean)
  const subtitle = stop.$stop.subtitle?.trim() || null
  const terminus = endpointIds.value.has(stop.id) || stop.$stop.terminus
  const { first, second } = stopItems(stop)
  const all = [...first, ...second]
  const railCount = first.filter(item => item.kind === 'line' && item.rail).length
  const majorService = first.some(item => item.service === 'TRAIN' || item.service === 'AIRPORT' || item.service === 'COACH')

  /*
   * Pôle d'échanges (en gras sur la fiche TBM) : au moins deux autres
   * lignes ferrées, ou une gare / un aéroport / une gare routière.
   */
  const bold = !terminus && (railCount >= 2 || majorService)

  let itemLines: Item[][] = []
  let boxed = false

  if (all.length > 0 && all.length <= 5) {
    itemLines = [all]
  } else if (all.length > 5) {
    /*
     * Première ligne : tram / train / services ; les bus suivent.
     * On ne complète la première ligne avec des bus que si cela évite
     * une ligne supplémentaire (comme « F · G 1 4 5 / 15 16 23 55 80 »).
     */
    const room = ITEM_PER_LINE - (first.length % ITEM_PER_LINE || ITEM_PER_LINE)
    const plain = Math.ceil(first.length / ITEM_PER_LINE) + Math.ceil(second.length / ITEM_PER_LINE)
    const filled = Math.ceil((first.length + Math.min(room, second.length)) / ITEM_PER_LINE)
      + Math.ceil(Math.max(0, second.length - room) / ITEM_PER_LINE)

    itemLines = first.length > 0 && room > 0 && filled < plain
      ? [...chunk([...first, ...second.slice(0, room)]), ...chunk(second.slice(room))]
      : [...chunk(first), ...chunk(second)]
    boxed = itemLines.length > 1
  }

  const innerW = Math.max(0, ...itemLines.map(itemsWidth))
  const innerH = itemLines.length * ITEM + Math.max(0, itemLines.length - 1) * ITEM_LINE_GAP
  const itemsW = boxed ? innerW + (BOX_PAD + BOX_BORDER) * 2 : innerW
  const itemsH = boxed ? innerH + (BOX_PAD + BOX_BORDER) * 2 : innerH

  let nameW: number
  let nameH: number

  if (terminus) {
    nameW = Math.max(
      ...nameLines.map(part => textWidth(part.toUpperCase(), TERM_FONT, 800)),
      subtitle ? textWidth(subtitle, SUB_FONT, 400) : 0,
    )
    nameH = nameLines.length * TERM_FONT * TERM_LH + (subtitle ? SUB_FONT * TERM_LH : 0)
  } else {
    nameW = Math.max(
      ...nameLines.map(part => textWidth(part, NAME_FONT, bold ? 700 : 400)),
      subtitle ? textWidth(subtitle, NAME_FONT * 0.72, 400) : 0,
    )
    nameH = nameLines.length * NAME_FONT * 1.12 + (subtitle ? NAME_FONT * 0.72 * 1.1 : 0)
  }

  const markerHalf = terminus ? TERMINUS_R + TERMINUS_GAP : STATION_R + STATION_RING
  const half = Math.max(nameH / 2, itemsH / 2, markerHalf)

  return {
    key: entry.key,
    stop,
    lane: entry.lane,
    rowIndex,
    nameLines,
    subtitle,
    terminus,
    closed: stop.$stop.closed,
    future: stop.$stop.future,
    bold,
    itemLines,
    boxed,
    itemsW,
    itemsH,
    nameW,
    nameH,
    color: stopLineColor(entry.lane, rowIndex),
    above: half + (terminus ? 0.9 : 0.12),
    below: half + (terminus ? 0.9 : 0.12),
  }
}

const stopModels = computed(() => {
  const list: StopModel[] = []

  for (const item of props.rows) {
    for (const entry of item.row.stops) {
      list.push(buildStopModel(entry, item.rowIndex))
    }
  }

  return list
})

const stopsByRow = computed(() => {
  const map = new Map<number, StopModel[]>()

  for (const model of stopModels.value) {
    const list = map.get(model.rowIndex) ?? []
    list.push(model)
    map.set(model.rowIndex, list)
  }

  return map
})

/*
 * ---------------------------------------------------------
 * Géométrie verticale
 * ---------------------------------------------------------
 */
interface RowGeom { start: number, center: number, end: number }

const rowGeometry = computed(() => {
  const geometry = new Map<number, RowGeom>()
  let y = FIRST_Y
  let previousBottom = 0
  let first = true

  for (const item of props.rows) {
    const stops = stopsByRow.value.get(item.rowIndex) ?? []

    if (item.row.forks.length > 0 && stops.length === 0) {
      const start = y + (first ? 0 : previousBottom * 0.4)
      geometry.set(item.rowIndex, { start, center: start + FORK_H / 2, end: start + FORK_H })
      y = start + FORK_H
      previousBottom = previousBottom * 0.6
      first = false
      continue
    }

    if (stops.length === 0) {
      geometry.set(item.rowIndex, { start: y, center: y, end: y })
      continue
    }

    const top = Math.max(...stops.map(model => model.above))
    const bottom = Math.max(...stops.map(model => model.below))
    const center = first ? y : y + Math.max(ROW_MIN, previousBottom + top)

    geometry.set(item.rowIndex, { start: y, center, end: center })
    y = center
    previousBottom = bottom
    first = false
  }

  return { geometry, bottom: y + previousBottom }
})

function rowCenter(rowIndex: number) {
  return rowGeometry.value.geometry.get(rowIndex)?.center ?? FIRST_Y
}

/*
 * ---------------------------------------------------------
 * Géométrie horizontale (voies)
 * ---------------------------------------------------------
 */
const visibleLanes = computed(() => {
  const set = new Set<number>()

  for (const item of props.rows) {
    item.row.stops.forEach(entry => set.add(entry.lane))
    item.row.forks.forEach((fork) => {
      set.add(fork.fromLane)
      set.add(fork.toLane)
    })
  }

  for (const lane of props.lanes) {
    if (props.rows.some(item => lane.activeRows.has(item.rowIndex))) {
      set.add(lane.lane)
    }
  }

  if (set.size === 0) {
    set.add(0)
  }

  return [...set].sort((a, b) => a - b)
})

function laneIsActive(laneNumber: number, rowIndex: number) {
  const lane = props.lanes.find(item => item.lane === laneNumber)

  if (lane?.activeRows.has(rowIndex)) {
    return true
  }

  return (stopsByRow.value.get(rowIndex) ?? []).some(model => model.lane === laneNumber)
}

/* Colonne des correspondances propre à chaque voie. */
const laneColumns = computed(() => {
  const columns = new Map<number, number>()

  for (const lane of visibleLanes.value) {
    const names = stopModels.value
      .filter(model => model.lane === lane)
      .map(model => model.nameW)

    columns.set(lane, NAME_GAP + Math.max(0, ...names) + LEADER_MIN)
  }

  return columns
})

function laneReach(lane: number) {
  const items = stopModels.value
    .filter(model => model.lane === lane)
    .map(model => model.itemsW)

  return (laneColumns.value.get(lane) ?? NAME_GAP) + Math.max(0, ...items)
}

const laneX = computed(() => {
  const positions = new Map<number, number>()
  const lanes = visibleLanes.value

  lanes.forEach((lane, index) => {
    if (index === 0) {
      positions.set(lane, LANE0_X)
      return
    }

    let x = (positions.get(lanes[index - 1]) ?? LANE0_X) + 6

    for (let previous = 0; previous < index; previous++) {
      const previousLane = lanes[previous]
      const shared = props.rows.some(
        item => laneIsActive(previousLane, item.rowIndex) && laneIsActive(lane, item.rowIndex),
      )

      if (shared) {
        x = Math.max(x, (positions.get(previousLane) ?? LANE0_X) + laneReach(previousLane) + 2.4)
      }
    }

    positions.set(lane, x)
  })

  return positions
})

function xOf(lane: number) {
  return laneX.value.get(lane) ?? LANE0_X
}

function columnX(lane: number) {
  return xOf(lane) + (laneColumns.value.get(lane) ?? NAME_GAP)
}

/*
 * ---------------------------------------------------------
 * Tracés
 * ---------------------------------------------------------
 */
interface Segment { key: string, x: number, y1: number, y2: number, color: string }

function laneStartsFromFork(lane: number, rowIndex: number) {
  return props.allRows[rowIndex - 1]?.forks.some(fork => fork.toLane === lane) ?? false
}

function laneEndsIntoFork(lane: number, rowIndex: number) {
  return props.allRows[rowIndex]?.forks.some(fork => fork.fromLane === lane) ?? false
}

const laneSegments = computed(() => {
  const segments: Segment[] = []

  for (const lane of props.lanes) {
    let current: Segment | null = null

    for (const item of props.rows) {
      const rowIndex = item.rowIndex

      if (!lane.activeRows.has(rowIndex)) {
        current = null
        continue
      }

      const geom = rowGeometry.value.geometry.get(rowIndex)

      if (!geom) {
        continue
      }

      const starts = !lane.activeRows.has(rowIndex - 1)
      const ends = !lane.activeRows.has(rowIndex + 1)
      const y1 = starts
        ? (laneStartsFromFork(lane.lane, rowIndex) ? geom.start - 0.03 : geom.center)
        : geom.start
      const y2 = ends
        ? (laneEndsIntoFork(lane.lane, rowIndex) ? geom.start + 0.03 : geom.center)
        : geom.end

      if (y2 - y1 < 0.07) {
        current = null
        continue
      }

      const color = laneColorAtRow(lane.lane, rowIndex)

      if (current && sameColor(current.color, color) && Math.abs(current.y2 - y1) < 0.05) {
        current.y2 = y2
        continue
      }

      current = { key: `lane-${lane.lane}-${rowIndex}`, x: xOf(lane.lane), y1, y2, color }
      segments.push(current)
    }
  }

  for (const range of props.localRanges) {
    if (!rowGeometry.value.geometry.has(range.startRow) || !rowGeometry.value.geometry.has(range.endRow)) {
      continue
    }

    segments.push({
      key: `local-${range.key}`,
      x: xOf(range.lane),
      y1: rowCenter(range.startRow),
      y2: rowCenter(range.endRow),
      color: range.color,
    })
  }

  return segments
})

const forkPaths = computed(() => {
  const paths: Array<{ key: string, d: string, color: string }> = []

  for (const item of props.rows) {
    const geom = rowGeometry.value.geometry.get(item.rowIndex)

    if (!geom) {
      continue
    }

    for (const fork of item.row.forks) {
      const fromX = xOf(fork.fromLane)
      const toX = xOf(fork.toLane)
      const top = geom.start - 0.03
      const bottom = geom.end + 0.03

      if (Math.abs(toX - fromX) < 0.001) {
        paths.push({ key: fork.key, d: `M ${fromX} ${top} L ${toX} ${bottom}`, color: fork.color })
        continue
      }

      const direction = Math.sign(toX - fromX)
      const mid = (top + bottom) / 2
      const radius = Math.min(1.3, Math.abs(toX - fromX) / 2, (bottom - top) / 2)
      const firstSweep = direction > 0 ? 0 : 1
      const secondSweep = direction > 0 ? 1 : 0
      const trunkX = fork.kind === 'MERGE' ? toX : fromX
      const trunkSide = fork.kind === 'MERGE' ? -direction : direction

      paths.push({
        key: `${fork.key}-bridge`,
        d: `M ${trunkX - trunkSide * 0.06} ${mid} L ${trunkX + trunkSide * radius} ${mid}`,
        color: fork.color,
      })

      paths.push({
        key: fork.key,
        d:
          `M ${fromX} ${top} `
          + `L ${fromX} ${mid - radius} `
          + `A ${radius} ${radius} 0 0 ${firstSweep} ${fromX + direction * radius} ${mid} `
          + `L ${toX - direction * radius} ${mid} `
          + `A ${radius} ${radius} 0 0 ${secondSweep} ${toX} ${mid + radius} `
          + `L ${toX} ${bottom}`,
        color: fork.color,
      })
    }
  }

  return paths
})

/*
 * Tronçons hachurés : entre la dernière station desservie avant une
 * suite de stations fermées et la première desservie après.
 */
const closedSpans = computed(() => {
  const spans: Array<{ key: string, x: number, y1: number, y2: number }> = []

  for (const lane of visibleLanes.value) {
    const laneStops = stopModels.value
      .filter(model => model.lane === lane)
      .sort((a, b) => rowCenter(a.rowIndex) - rowCenter(b.rowIndex))

    let index = 0

    while (index < laneStops.length) {
      if (!laneStops[index].closed) {
        index++
        continue
      }

      const start = index

      while (index < laneStops.length && laneStops[index].closed) {
        index++
      }

      const before = laneStops[start - 1]
      const after = laneStops[index]
      const y1 = before ? rowCenter(before.rowIndex) + STATION_R + STATION_RING : rowCenter(laneStops[start].rowIndex)
      const y2 = after ? rowCenter(after.rowIndex) - STATION_R - STATION_RING : rowCenter(laneStops[index - 1].rowIndex)

      spans.push({ key: `closed-${lane}-${start}`, x: xOf(lane), y1, y2 })
    }
  }

  return spans
})

/* Accolades « Stations non desservies » */
const closedNotes = computed(() => {
  const notes: Array<{ key: string, d: string, x: number, y: number, plural: boolean }> = []

  for (const lane of visibleLanes.value) {
    const laneStops = stopModels.value
      .filter(model => model.lane === lane)
      .sort((a, b) => rowCenter(a.rowIndex) - rowCenter(b.rowIndex))

    let index = 0

    while (index < laneStops.length) {
      if (!laneStops[index].closed) {
        index++
        continue
      }

      const group: StopModel[] = []

      while (index < laneStops.length && laneStops[index].closed) {
        group.push(laneStops[index])
        index++
      }

      const nameX = xOf(lane) + NAME_GAP
      const bracketX = nameX + Math.max(...group.map(model => model.nameW)) + 1.1
      const ys = group.map(model => rowCenter(model.rowIndex))
      const radius = 0.45
      let d = ''

      if (group.length === 1) {
        d = `M ${nameX + group[0].nameW + 0.35} ${ys[0]} L ${bracketX + 0.8} ${ys[0]}`
      } else {
        group.forEach((model, position) => {
          const y = ys[position]
          const startX = nameX + model.nameW + 0.35

          if (position === 0) {
            d += `M ${startX} ${y} L ${bracketX - radius} ${y} Q ${bracketX} ${y} ${bracketX} ${y + radius} `
          } else if (position === group.length - 1) {
            d += `L ${bracketX} ${y - radius} Q ${bracketX} ${y} ${bracketX - radius} ${y} L ${startX} ${y}`
          }
        })
      }

      notes.push({
        key: `note-${lane}-${index}`,
        d,
        x: group.length === 1 ? bracketX + 1.1 : bracketX + 0.7,
        y: (ys[0] + ys[ys.length - 1]) / 2,
        plural: group.length > 1,
      })
    }
  }

  return notes
})

/*
 * ---------------------------------------------------------
 * Communes (séparations de zones)
 * ---------------------------------------------------------
 */
interface CommuneMark { key: string, name: string, firstStopId: string }

function collectCommunes(section: LineSection, into: CommuneMark[]) {
  for (const element of section.$lineSection.elements) {
    if (isBranch(element)) {
      const children = element.$branch.invertedElements
        ? [...element.$branch.elements].reverse()
        : element.$branch.elements

      children.forEach((child, index) => {
        if (!('$areaSeparator' in child)) {
          return
        }

        const name = child.$areaSeparator.cityName?.trim()
        const next = children.slice(index + 1).find(isStop)

        if (name && next) {
          into.push({ key: child.id, name, firstStopId: next.id })
        }
      })
      continue
    }

    if (isFork(element) && element.$fork.sections) {
      element.$fork.sections.forEach(sub => collectCommunes(sub, into))
      continue
    }

    if (isParallelBranches(element)) {
      element.$parallelBranches.sections.forEach(sub => collectCommunes(sub, into))
    }
  }
}

/*
 * Chaque commune couvre la hauteur comprise entre sa première station
 * et la séparation suivante (seulement le long de la voie principale,
 * comme la colonne de la fiche TBM).
 */
const communeBands = computed(() => {
  const marks: CommuneMark[] = []
  line.value.topology.forEach(section => collectCommunes(section, marks))

  const positioned = marks
    .map((mark) => {
      const model = stopModels.value.find(item => item.stop.id === mark.firstStopId)

      if (!model) {
        return null
      }

      const ordered = stopModels.value
        .filter(item => item.lane === model.lane)
        .sort((a, b) => rowCenter(a.rowIndex) - rowCenter(b.rowIndex))
      const position = ordered.indexOf(model)
      const previous = ordered[position - 1]
      const y = previous
        ? (rowCenter(previous.rowIndex) + rowCenter(model.rowIndex)) / 2
        : rowCenter(model.rowIndex) - 2.2

      return { ...mark, y, lane: model.lane }
    })
    .filter((mark): mark is CommuneMark & { y: number, lane: number } => mark !== null)
    .sort((a, b) => a.y - b.y)

  const bottom = rowGeometry.value.bottom

  return positioned.map((mark, index) => {
    const next = positioned[index + 1]
    const end = next ? next.y : bottom

    return {
      key: mark.key,
      name: mark.name.toUpperCase(),
      start: mark.y,
      end,
      lane: mark.lane,
      /* Le pointillé n'est tracé qu'entre deux communes. */
      boundary: index > 0 || mark.y > FIRST_Y + 0.5,
    }
  })
})

/*
 * ---------------------------------------------------------
 * Dimensions
 * ---------------------------------------------------------
 */
const accessibleNote = computed(() => {
  if (!line.value.fullyAccessible) {
    return null
  }

  return `Toutes les stations ${modeMeta(mainMode.value).word} sont accessibles UFR`
})

const footerY = computed(() => rowGeometry.value.bottom + 3.2)

const frame = computed(() => {
  let width = 40

  for (const lane of visibleLanes.value) {
    width = Math.max(width, xOf(lane) + laneReach(lane) + 2.2)
  }

  for (const note of closedNotes.value) {
    width = Math.max(width, note.x + textWidth('non desservies', 1.15, 800) + 2)
  }

  if (accessibleNote.value) {
    width = Math.max(width, SIDEBAR_W + 3.2 + textWidth(accessibleNote.value, 1.15, 400) + 2)
  }

  const height = Math.max(26, footerY.value + (accessibleNote.value ? 3 : 1.5) + 1)

  return { width, height, purpleTop: Math.max(rowGeometry.value.bottom + 2, height - 9.5) }
})

/*
 * ---------------------------------------------------------
 * Rendu
 * ---------------------------------------------------------
 */
const ICON_PATHS: Record<ServiceKind, string> = {
  TRAIN: 'M12 2c-4 0-8 .5-8 4v9.5C4 17.43 5.57 19 7.5 19L6 20.5v.5h2.23l2-2H14l2 2h2v-.5L16.5 19c1.93 0 3.5-1.57 3.5-3.5V6c0-3.5-3.58-4-8-4zM7.5 17c-.83 0-1.5-.67-1.5-1.5S6.67 14 7.5 14s1.5.67 1.5 1.5S8.33 17 7.5 17zm3.5-7H6V6h5v4zm2 0V6h5v4h-5zm3.5 7c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5z',
  AIRPORT: 'M21 16v-2l-8-5V3.5c0-.83-.67-1.5-1.5-1.5S10 2.67 10 3.5V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5z',
  COACH: 'M4 16c0 .88.39 1.67 1 2.22V20c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-1h8v1c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-1.78c.61-.55 1-1.34 1-2.22V6c0-3.5-3.58-4-8-4s-8 .5-8 4v10zm3.5 1c-.83 0-1.5-.67-1.5-1.5S6.67 14 7.5 14s1.5.67 1.5 1.5S8.33 17 7.5 17zm9 0c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5zm1.5-6H6V6h12v5z',
  FUNICULAR: 'M19 16.94V8.5c0-2.79-2.61-3.4-6.01-3.49l.76-1.51H17V2H7v1.5h4.75l-.76 1.52C7.86 5.11 5 5.73 5 8.5v8.44c0 1.45 1.19 2.66 2.59 2.97L6 21.5v.5h2.23l2-2H14l2 2h2v-.5L16.5 20h-.08c1.69 0 2.58-1.37 2.58-3.06zm-7 1.56c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5zm5-4.5H7V9h10v5z',
}

const TbmItem: FunctionalComponent<{ item: Item }> = (itemProps) => {
  const { item } = itemProps

  if (item.kind === 'image' && item.image) {
    return h('img', { class: 'tbm-item-image', src: item.image, alt: item.text, style: { width: `${item.width}em` } })
  }

  if (item.kind === 'service' && item.service) {
    return h('span', { class: 'tbm-service' }, [
      h('svg', { 'viewBox': '0 0 24 24', 'aria-hidden': 'true' }, [h('path', { d: ICON_PATHS[item.service] })]),
    ])
  }

  return h('span', {
    class: ['tbm-item', `is-${item.shape}`],
    style: { width: `${item.width}em`, background: item.color, color: item.textColor },
  }, [h('span', item.text)])
}

const badgeText = computed(() => mainItem.value?.text || modeMeta(mainMode.value).word.charAt(0).toUpperCase())

const badgeFont = computed(() => {
  const length = badgeText.value.length
  return length <= 1 ? 2.75 : length === 2 ? 2.05 : length === 3 ? 1.5 : 1.15
})

function nameColor(model: StopModel) {
  if (model.closed) {
    return CLOSED
  }

  if (model.future) {
    return FUTURE
  }

  return model.terminus ? model.color : INK
}

function itemsStyle(model: StopModel) {
  return {
    left: `${columnX(model.lane)}em`,
    top: `${rowCenter(model.rowIndex) - model.itemsH / 2}em`,
  }
}

function leaderPath(model: StopModel) {
  const y = rowCenter(model.rowIndex)
  const startX = xOf(model.lane) + NAME_GAP + model.nameW + 0.4
  const endX = columnX(model.lane) - 0.15

  if (endX - startX < 0.3) {
    return ''
  }

  return `M ${startX} ${y} L ${endX} ${y}`
}
</script>

<template>
  <div
    class="tbm-plan"
    :style="{
      'width': `${frame.width}em`,
      'height': `${frame.height}em`,
      '--tbm-line': mainColor,
      '--tbm-ink': INK,
      '--tbm-closed': CLOSED,
    }"
  >
    <svg
      class="tbm-svg"
      :viewBox="`0 0 ${frame.width} ${frame.height}`"
      :width="`${frame.width}em`"
      :height="`${frame.height}em`"
      aria-hidden="true"
    >
      <defs>
        <pattern
          id="tbm-hatch"
          patternUnits="userSpaceOnUse"
          width="0.62"
          height="0.62"
          patternTransform="rotate(-38)"
        >
          <rect
            width="0.62"
            height="0.62"
            fill="#ffffff"
          />
          <rect
            width="0.62"
            height="0.36"
            :fill="CLOSED"
          />
        </pattern>
      </defs>

      <rect
        x="0"
        y="0"
        :width="frame.width"
        :height="frame.height"
        fill="#ffffff"
      />

      <!-- Colonne des communes -->
      <rect
        x="0"
        y="0"
        :width="SIDEBAR_W"
        :height="frame.height"
        :fill="mixWithWhite(mainColor, 0.9)"
      />
      <rect
        x="0"
        :y="frame.purpleTop"
        :width="SIDEBAR_W"
        :height="frame.height - frame.purpleTop"
        :fill="mainColor"
      />

      <template
        v-for="band in communeBands"
        :key="`boundary-${band.key}`"
      >
        <line
          v-if="band.boundary"
          x1="0"
          :y1="band.start"
          :x2="xOf(band.lane) - 0.62"
          :y2="band.start"
          :stroke="DOTS"
          stroke-width="0.045"
          stroke-dasharray="0.14 0.1"
        />
      </template>

      <!-- Pastille de ligne -->
      <circle
        :cx="SIDEBAR_W"
        :cy="BADGE_Y"
        :r="BADGE_R + BADGE_RING"
        fill="#ffffff"
      />
      <circle
        :cx="SIDEBAR_W"
        :cy="BADGE_Y"
        :r="BADGE_R"
        :fill="mainColor"
      />

      <!-- Tracé -->
      <g
        fill="none"
        stroke-width="1"
      >
        <line
          v-for="segment in laneSegments"
          :key="segment.key"
          :x1="segment.x"
          :x2="segment.x"
          :y1="segment.y1"
          :y2="segment.y2"
          :stroke="segment.color"
        />

        <path
          v-for="fork in forkPaths"
          :key="fork.key"
          :d="fork.d"
          :stroke="fork.color"
          stroke-linejoin="round"
        />
      </g>

      <!-- Tronçons non desservis -->
      <rect
        v-for="span in closedSpans"
        :key="span.key"
        :x="span.x - 0.5"
        :y="span.y1"
        width="1"
        :height="Math.max(0, span.y2 - span.y1)"
        fill="url(#tbm-hatch)"
      />

      <!-- Pointillés vers les correspondances -->
      <template
        v-for="model in stopModels"
        :key="`leader-${model.key}`"
      >
        <path
          v-if="model.itemLines.length > 0 && leaderPath(model)"
          :d="leaderPath(model)"
          :stroke="DOTS"
          stroke-width="0.045"
          stroke-dasharray="0.14 0.1"
          fill="none"
        />
      </template>

      <!-- Accolades des stations fermées -->
      <path
        v-for="note in closedNotes"
        :key="`bracket-${note.key}`"
        :d="note.d"
        :stroke="CLOSED"
        stroke-width="0.08"
        fill="none"
      />

      <!-- Stations -->
      <template
        v-for="model in stopModels"
        :key="`marker-${model.key}`"
      >
        <g v-if="model.terminus">
          <circle
            :cx="xOf(model.lane)"
            :cy="rowCenter(model.rowIndex)"
            :r="TERMINUS_R + TERMINUS_GAP / 2"
            :fill="model.closed ? CLOSED : model.color"
            stroke="#ffffff"
            :stroke-width="TERMINUS_GAP"
          />
          <circle
            :cx="xOf(model.lane)"
            :cy="rowCenter(model.rowIndex)"
            :r="TERMINUS_DOT"
            fill="#ffffff"
          />
        </g>

        <g v-else-if="model.closed">
          <circle
            :cx="xOf(model.lane)"
            :cy="rowCenter(model.rowIndex)"
            :r="STATION_R + STATION_RING / 2 + 0.14"
            fill="#ffffff"
            :stroke="CLOSED"
            :stroke-width="STATION_RING"
          />
          <path
            :d="`M ${xOf(model.lane) - 0.42} ${rowCenter(model.rowIndex) - 0.42} L ${xOf(model.lane) + 0.42} ${rowCenter(model.rowIndex) + 0.42} M ${xOf(model.lane) + 0.42} ${rowCenter(model.rowIndex) - 0.42} L ${xOf(model.lane) - 0.42} ${rowCenter(model.rowIndex) + 0.42}`"
            :stroke="CLOSED"
            stroke-width="0.12"
          />
        </g>

        <circle
          v-else
          :cx="xOf(model.lane)"
          :cy="rowCenter(model.rowIndex)"
          :r="STATION_R + STATION_RING / 2"
          :fill="model.future ? '#ececec' : '#ffffff'"
          :stroke="model.future ? FUTURE : model.color"
          :stroke-width="STATION_RING"
        />
      </template>
    </svg>

    <!-- Lettre / numéro de la ligne -->
    <div
      class="tbm-badge"
      :style="{ left: `${SIDEBAR_W}em`, top: `${BADGE_Y}em`, color: readableOn(mainColor) }"
    >
      <span :style="{ fontSize: `${badgeFont}em` }">{{ badgeText }}</span>
    </div>

    <!-- Communes à la verticale -->
    <div
      v-for="band in communeBands"
      :key="`commune-${band.key}`"
      class="tbm-commune"
      :style="{
        left: `${SIDEBAR_W / 2}em`,
        top: `${(band.start + band.end) / 2}em`,
      }"
    >
      <span :style="{ fontSize: `${COMMUNE_FONT}em` }">{{ band.name }}</span>
    </div>

    <!-- Noms des stations -->
    <div
      v-for="model in stopModels"
      :key="`name-${model.key}`"
      class="tbm-name"
      :class="{
        'is-terminus': model.terminus,
        'is-bold': model.bold,
        'is-closed': model.closed,
        'is-future': model.future,
      }"
      :style="{
        left: `${xOf(model.lane) + NAME_GAP}em`,
        top: `${rowCenter(model.rowIndex)}em`,
        color: nameColor(model),
      }"
    >
      <span
        v-for="(part, index) in model.nameLines"
        :key="`line-${index}`"
        class="tbm-name-line"
      >{{ model.terminus ? part.toUpperCase() : part }}</span>
      <span
        v-if="model.subtitle"
        class="tbm-name-sub"
      >{{ model.subtitle }}</span>
    </div>

    <!-- Correspondances -->
    <div
      v-for="model in stopModels.filter(item => item.itemLines.length > 0)"
      :key="`items-${model.key}`"
      class="tbm-items"
      :class="{ 'is-boxed': model.boxed }"
      :style="itemsStyle(model)"
    >
      <div
        v-for="(items, index) in model.itemLines"
        :key="`items-line-${index}`"
        class="tbm-items-line"
      >
        <TbmItem
          v-for="item in items"
          :key="item.key"
          :item="item"
        />
      </div>
    </div>

    <!-- Mention des stations non desservies -->
    <div
      v-for="note in closedNotes"
      :key="`note-${note.key}`"
      class="tbm-closed-note"
      :style="{ left: `${note.x}em`, top: `${note.y}em` }"
    >
      <span>{{ note.plural ? 'Stations' : 'Station' }}</span>
      <span>{{ note.plural ? 'non desservies' : 'non desservie' }}</span>
    </div>

    <!-- Accessibilité -->
    <div
      v-if="accessibleNote"
      class="tbm-access"
      :style="{ left: `${SIDEBAR_W + 2}em`, top: `${footerY}em` }"
    >
      <svg
        viewBox="0 0 24 24"
        aria-hidden="true"
      >
        <path d="M12 2a2 2 0 1 1 0 4 2 2 0 0 1 0-4zm7 11v-2c-1.54.02-3.09-.75-4.07-1.83l-1.29-1.43c-.17-.19-.38-.34-.61-.45-.01 0-.01-.01-.02-.01H13c-.35-.2-.75-.3-1.19-.26C10.76 7.11 10 8.04 10 9.09V15c0 1.1.9 2 2 2h5v5h2v-5.5c0-1.1-.9-2-2-2h-3v-3.45c1.29 1.07 3.25 1.94 5 1.95zm-6.17 5c-.41 1.16-1.52 2-2.83 2-1.66 0-3-1.34-3-3 0-1.31.84-2.41 2-2.83V12.1c-2.28.46-4 2.48-4 4.9 0 2.76 2.24 5 5 5 2.42 0 4.44-1.72 4.9-4h-2.07z" />
      </svg>
      <span>{{ accessibleNote }}</span>
    </div>

    <div
      class="tbm-credit"
      :style="{ left: `${SIDEBAR_W + 2}em` }"
    >
      <span>{{ signature }} · Inspiré des fiches de ligne TBM — document non officiel</span>
    </div>
  </div>
</template>

<style>
/*
 * Nunito Sans (licence SIL OFL 1.1) : police libre très proche de
 * l'Avenir Next des fiches TBM.
 */
@font-face {
  font-family: 'CLU TBM Sans';
  src: url('~/assets/fonts/NunitoSans-Light.woff2') format('woff2');
  font-weight: 300;
  font-style: normal;
  font-display: block;
}

@font-face {
  font-family: 'CLU TBM Sans';
  src: url('~/assets/fonts/NunitoSans-Regular.woff2') format('woff2');
  font-weight: 400;
  font-style: normal;
  font-display: block;
}

@font-face {
  font-family: 'CLU TBM Sans';
  src: url('~/assets/fonts/NunitoSans-Bold.woff2') format('woff2');
  font-weight: 700;
  font-style: normal;
  font-display: block;
}

@font-face {
  font-family: 'CLU TBM Sans';
  src: url('~/assets/fonts/NunitoSans-ExtraBold.woff2') format('woff2');
  font-weight: 800;
  font-style: normal;
  font-display: block;
}

@font-face {
  font-family: 'CLU TBM Sans';
  src: url('~/assets/fonts/NunitoSans-Black.woff2') format('woff2');
  font-weight: 900;
  font-style: normal;
  font-display: block;
}
</style>

<style scoped lang="scss">
/* Les éléments positionnés gardent la taille de base (1em = tracé). */
.tbm-plan {
  font-size: 14px;
  font-family: 'CLU TBM Sans', 'Nunito Sans', 'Avenir Next', sans-serif;

  position: relative;

  overflow: hidden;

  background: #ffffff;
  color: var(--tbm-ink);

  line-height: 1;
  text-align: left;

  user-select: none;
  -webkit-font-smoothing: antialiased;
}

.tbm-svg {
  position: absolute;
  top: 0;
  left: 0;

  display: block;
}

.tbm-badge {
  position: absolute;
  z-index: 2;

  transform: translate(-50%, -50%);

  span {
    display: block;

    font-weight: 900;
    line-height: 1;

    transform: translateY(.02em);
  }
}

.tbm-commune {
  position: absolute;
  z-index: 1;

  transform: translate(-50%, -50%) rotate(-90deg);

  white-space: nowrap;

  span {
    display: block;

    color: var(--tbm-line);

    font-weight: 300;
    line-height: 1;
    letter-spacing: .06em;
  }
}

.tbm-name {
  position: absolute;
  z-index: 2;

  display: flex;
  flex-direction: column;

  transform: translateY(-50%);

  white-space: nowrap;
}

.tbm-name-line {
  font-size: 1.57em;
  font-weight: 400;
  line-height: 1.12;
}

.tbm-name.is-bold .tbm-name-line {
  font-weight: 700;
}

.tbm-name.is-terminus .tbm-name-line {
  font-size: 1.9em;
  font-weight: 800;
  line-height: .98;
}

.tbm-name-sub {
  font-size: 1.13em;
  font-weight: 400;
  line-height: 1.1;
}

.tbm-name.is-terminus .tbm-name-sub {
  font-size: 1.9em;
  line-height: .98;
}

.tbm-items {
  position: absolute;
  z-index: 2;

  box-sizing: border-box;

  display: flex;
  flex-direction: column;
  gap: .1em;

  &.is-boxed {
    padding: .18em;

    background: #ffffff;
    border: .06em solid var(--tbm-ink);
  }
}

.tbm-items-line {
  display: flex;
  gap: .08em;
}

:deep(.tbm-item) {
  box-sizing: border-box;

  display: inline-flex;
  align-items: center;
  justify-content: center;

  flex: 0 0 auto;

  height: 1.42em;

  color: #ffffff;

  span {
    font-size: 1.12em;
    font-weight: 800;
    line-height: 1;
    letter-spacing: -.02em;
    white-space: nowrap;
  }

  &.is-circle {
    border-radius: .71em;

    span {
      font-size: 1.05em;
    }
  }
}

:deep(.tbm-service) {
  box-sizing: border-box;

  display: inline-flex;
  align-items: center;
  justify-content: center;

  flex: 0 0 auto;

  width: 1.42em;
  height: 1.42em;

  background: #ffffff;
  border: .07em solid var(--tbm-ink);
  border-radius: 50%;

  svg {
    width: .92em;
    height: .92em;

    fill: var(--tbm-ink);
  }
}

:deep(.tbm-item-image) {
  display: block;

  height: 1.42em;

  object-fit: contain;
}

.tbm-closed-note {
  position: absolute;
  z-index: 2;

  display: flex;
  flex-direction: column;

  transform: translateY(-50%);

  white-space: nowrap;

  span {
    color: var(--tbm-closed);

    font-size: 1.15em;
    font-weight: 800;
    line-height: 1.05;
  }
}

.tbm-access {
  position: absolute;
  z-index: 2;

  display: flex;
  align-items: center;
  gap: .4em;

  transform: translateY(-50%);

  white-space: nowrap;

  svg {
    width: 1.3em;
    height: 1.3em;

    fill: var(--tbm-ink);
  }

  span {
    font-size: 1.15em;
    font-weight: 400;
  }
}

.tbm-credit {
  position: absolute;
  bottom: .8em;
  z-index: 2;

  span {
    font-size: .72em;
    font-weight: 400;

    color: #a0a0a0;
  }
}
</style>
