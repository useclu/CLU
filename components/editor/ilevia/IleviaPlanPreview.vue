<script setup lang="ts">
import { useDocumentSignature } from '~/composables/useDocumentSignature'
const signature = useDocumentSignature()

/*
 * =========================================================
 * APERÇU « ILÉVIA — LILLE » (lecture seule)
 * =========================================================
 *
 * Rendu calqué sur les plans de ligne du métro de Lille (ilévia) :
 * - bande horizontale sur fond blanc, tracé fin à la couleur de la ligne ;
 * - stations : cercles blancs cerclés de gris foncé ;
 * - noms inclinés à 45° au-dessus des stations (Montserrat gras) ;
 * - correspondances en petits pictogrammes sous chaque station,
 *   séparées par des « / » ;
 * - terminus : pastille ronde à la couleur de la ligne avec son
 *   numéro, grand nom horizontal et commune en italique ;
 * - arrêt marqué « terminus » au milieu de la ligne : bulle bleue
 *   « TERMINUS PARTIEL » ;
 * - branches : la ligne s'écarte en losange (diagonales à 45° aux
 *   angles arrondis), comme M1 et M2 entre Porte des Postes et
 *   Gare Lille Flandres.
 *
 * Toute la topologie vient du calcul déjà utilisé par les autres
 * aperçus dans LineCanvas.vue. Ce composant ne modifie JAMAIS le projet.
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
import { layoutIleviaRows, angledIleviaLabelBox, terminusIleviaLabelBox, type IleviaLabelBox } from '~/utils/ileviaLabelLayout'
import {
  isBranch,
  isBuiltin,
  isCustom,
  isFork,
  isParallelBranches,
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
 * Charte (relevée sur le plan de ligne M1)
 * ---------------------------------------------------------
 */
const INK = '#1d1d1b'
const STATION_STROKE = '#3c3c3b'
const PARTIAL_BLUE = '#7cc8ec'
const DEFAULT_COLOR = '#f9c414'

const STATION_R = 1.3
const STATION_STROKE_W = 0.36
const TERMINUS_R = 1.42

const LABEL_FONT = 2.3
const LABEL_LH = 1.06
const LABEL_ANCHOR_X = -0.35
const LABEL_ANCHOR_Y = -1.8

const TERM_FONT = 3.35
const CITY_FONT = 2.15

const ITEM_H = 2.15
const ITEM_GAP = 0.22
const ITEM_ROW_GAP = 0.32
const ITEM_ROW_MAX = 12
const SEPARATOR_W = 1.15

const STATION_SPACING = 8.7
const FORK_STRAIGHT = 2.4
const MIN_LANE_GAP = 7
const MARGIN = 4

const PARTIAL_STEM = 1.4
const PARTIAL_BOX_W = 8.4

interface ModeMeta { order: number, round: boolean }

const MODE_META: Record<Mode, ModeMeta> = {
  METRO: { order: 0, round: true },

  VAL: { order: 0, round: true },
  TRAM: { order: 1, round: true },
  TRAM_TRAIN: { order: 1, round: true },
  FUNICULAR: { order: 1, round: true },
  CABLE: { order: 2, round: true },
  BRT: { order: 3, round: false },
  BUS: { order: 4, round: false },
  NOCTILIEN: { order: 5, round: false },
  BOAT: { order: 6, round: true },
  RER: { order: 7, round: false },
  TRAIN: { order: 8, round: false },
  TRAIN_RER: { order: 8, round: false },
  VELO: { order: 9, round: false },
}

function modeMeta(mode: Mode | null | undefined): ModeMeta {
  return MODE_META[mode ?? 'METRO'] ?? MODE_META.METRO
}

const mainMode = computed<Mode>(() => line.value.mode ?? 'METRO')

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

/* Ilévia écrit en blanc même sur le jaune de la M1 ; on bascule en
 * noir seulement pour les couleurs vraiment très claires. */
function readableOn(color: string) {
  return luminance(color) >= 0.86 ? INK : '#ffffff'
}

function sameColor(a: string | null | undefined, b: string | null | undefined) {
  return (a ?? '').trim().toLowerCase() === (b ?? '').trim().toLowerCase()
}

/*
 * ---------------------------------------------------------
 * Indices
 * ---------------------------------------------------------
 */
type ServiceKind = 'TRAIN' | 'AIRPORT' | 'COACH' | 'FUNICULAR'

interface Item {
  key: string
  text: string
  color: string
  textColor: string
  image: string | null
  icon: ServiceKind | null
  round: boolean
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
    const color = fallbackColor || builtin?.color || '#7c7c7c'

    return {
      key,
      text: index.$builtinLineIndex.index,
      color,
      textColor: readableOn(color),
      image: null,
      icon: null,
      round: modeMeta(mode).round,
    }
  }

  if (isCustom(index)) {
    const custom = findIndexById(index.$customLineIndex.id)
    const color = fallbackColor || custom?.color || '#7c7c7c'
    const raw = custom
      ? `${custom.prefix ?? ''}${custom.index ?? ''}${custom.suffix ?? ''}`.trim()
      : '?'

    return {
      key,
      text: raw || '•',
      color,
      textColor: readableOn(color),
      image: custom?.image ?? null,
      icon: null,
      round: modeMeta(mode).round,
    }
  }

  return null
}

/*
 * ---------------------------------------------------------
 * Identités des lignes dessinées
 * ---------------------------------------------------------
 */
interface IleviaIdentity {
  key: string
  mode: Mode
  item: Item | null
  color: string
}

type StopWithLineTransition = Stop['$stop'] & {
  lineAfterStopMode?: Mode | null
  lineAfterStopIndex?: LineIndex | null
  lineAfterStopColor?: string | null
}

function identityKey(mode: Mode, index: LineIndex | null) {
  if (index === null) {
    return `${mode}:none`
  }

  if (isBuiltin(index)) {
    return `${mode}:b:${index.$builtinLineIndex.index}`
  }

  if (isCustom(index)) {
    return `${mode}:c:${index.$customLineIndex.id}`
  }

  return `${mode}:?`
}

function collectSectionStops(section: LineSection, into: Stop[]) {
  for (const element of section.$lineSection.elements) {
    if (isBranch(element)) {
      for (const child of element.$branch.elements) {
        if ('$stop' in child) {
          into.push(child)
        }
      }
      continue
    }

    if (isFork(element) && element.$fork.sections) {
      element.$fork.sections.forEach(sub => collectSectionStops(sub, into))
      continue
    }

    if (isParallelBranches(element)) {
      element.$parallelBranches.sections.forEach(sub => collectSectionStops(sub, into))
    }
  }
}

function collectAdditionalLines(section: LineSection, into: BranchAdditionalLine[]) {
  for (const element of section.$lineSection.elements) {
    if (isBranch(element)) {
      into.push(...(element.$branch.additionalLines ?? []))
      continue
    }

    if (isFork(element) && element.$fork.sections) {
      element.$fork.sections.forEach(sub => collectAdditionalLines(sub, into))
      continue
    }

    if (isParallelBranches(element)) {
      element.$parallelBranches.sections.forEach(sub => collectAdditionalLines(sub, into))
    }
  }
}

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

const identities = computed<IleviaIdentity[]>(() => {
  const list: IleviaIdentity[] = [
    {
      key: identityKey(mainMode.value, line.value.index),
      mode: mainMode.value,
      item: describeIndex(mainMode.value, line.value.index, mainColor.value, 'main'),
      color: mainColor.value,
    },
  ]

  const additional: BranchAdditionalLine[] = []
  line.value.topology.forEach(section => collectAdditionalLines(section, additional))

  for (const extra of additional) {
    list.push({
      key: identityKey(extra.mode, extra.index),
      mode: extra.mode,
      item: describeIndex(extra.mode, extra.index, extra.color, extra.id),
      color: extra.color,
    })
  }

  const stops: Stop[] = []
  line.value.topology.forEach(section => collectSectionStops(section, stops))

  for (const stop of stops) {
    const transition = stop.$stop as StopWithLineTransition

    if (!transition.lineAfterStopMode) {
      continue
    }

    const index = transition.lineAfterStopIndex ?? null
    const item = describeIndex(
      transition.lineAfterStopMode,
      index,
      transition.lineAfterStopColor ?? null,
      `t-${stop.id}`,
    )

    list.push({
      key: identityKey(transition.lineAfterStopMode, index),
      mode: transition.lineAfterStopMode,
      item,
      color: transition.lineAfterStopColor ?? item?.color ?? mainColor.value,
    })
  }

  const seen = new Set<string>()

  return list.filter((identity) => {
    if (seen.has(identity.key)) {
      return false
    }

    seen.add(identity.key)
    return true
  })
})

function identityForColor(color: string | null | undefined) {
  return identities.value.find(identity => sameColor(identity.color, color))
    ?? identities.value[0]
}

/*
 * ---------------------------------------------------------
 * Correspondances -> pictogrammes sous la station
 * ---------------------------------------------------------
 */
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

/* Un groupe = une suite de pictogrammes ; les groupes sont séparés par « / ». */
type ItemGroup = Item[]

function stopItemGroups(stop: Stop): ItemGroup[] {
  const byMode = new Map<Mode, Item[]>()

  const push = (mode: Mode, item: Item) => {
    const list = byMode.get(mode) ?? []
    list.push(item)
    byMode.set(mode, list)
  }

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
        push(mode, {
          key: element.id,
          text: '',
          color: 'transparent',
          textColor: INK,
          image: elementData.customPictogram.image,
          icon: null,
          round: false,
        })
        continue
      }

      const item = describeIndex(mode, elementData.lineIndex, null, element.id)

      if (item) {
        push(mode, item)
      }
    }

    for (const legacy of data.customConnections ?? []) {
      if (legacy.image) {
        push(mode, {
          key: legacy.id,
          text: legacy.label ?? '',
          color: 'transparent',
          textColor: INK,
          image: legacy.image,
          icon: null,
          round: false,
        })
      }
    }
  }

  for (const legacy of stop.$stop.customConnections ?? []) {
    if (legacy.image) {
      push(legacy.mode ?? 'BUS', {
        key: legacy.id,
        text: legacy.label ?? '',
        color: 'transparent',
        textColor: INK,
        image: legacy.image,
        icon: null,
        round: false,
      })
    }
  }

  const groups: ItemGroup[] = [...byMode.entries()]
    .sort((a, b) => modeMeta(a[0]).order - modeMeta(b[0]).order)
    .map(([, items]) => {
      const seen = new Set<string>()

      return items.filter((item) => {
        const key = item.image ?? `${item.text}|${item.color}`

        if (seen.has(key)) {
          return false
        }

        seen.add(key)
        return true
      })
    })
    .filter(group => group.length > 0)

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

  for (const kind of services) {
    groups.push([{
      key: `${stop.id}-${kind}`,
      text: '',
      color: 'transparent',
      textColor: STATION_STROKE,
      image: null,
      icon: kind,
      round: false,
    }])
  }

  return groups
}

/*
 * ---------------------------------------------------------
 * Largeurs de texte (Montserrat)
 * ---------------------------------------------------------
 */
function textWidth(text: string, size: number, weight = 700) {
  let width = 0

  for (const char of text) {
    if (char === ' ') {
      width += 0.27
    } else if ('iIljtfr.,:;\'’!|()'.includes(char)) {
      width += 0.32
    } else if ('mwMW'.includes(char)) {
      width += 0.92
    } else if ('-–—'.includes(char)) {
      width += 0.42
    } else if (char !== char.toLowerCase()) {
      width += 0.72
    } else if (/\d/.test(char)) {
      width += 0.62
    } else {
      width += 0.6
    }
  }

  return width * size * (weight >= 700 ? 1.04 : 1)
}

function itemWidth(item: Item) {
  if (item.image) {
    return ITEM_H * 1.5
  }

  if (item.icon) {
    return ITEM_H
  }

  return Math.max(ITEM_H, textWidth(item.text, ITEM_H * 0.62) + 0.6)
}

function groupWidth(group: ItemGroup) {
  return group.reduce((total, item) => total + itemWidth(item), 0)
    + Math.max(0, group.length - 1) * ITEM_GAP
}

/*
 * Répartit les groupes en rangées (comme « L / 8 / fx » puis
 * « P+R / P vélo » sur le plan), sans dépasser une largeur utile.
 */
function layoutItemRows(groups: ItemGroup[]) {
  const rows: ItemGroup[][] = []
  let current: ItemGroup[] = []
  let currentWidth = 0

  const flush = () => {
    if (current.length > 0) {
      rows.push(current)
    }
    current = []
    currentWidth = 0
  }

  for (const group of groups) {
    /* Un groupe trop long est lui-même découpé. */
    const pieces: ItemGroup[] = []
    let piece: ItemGroup = []
    let pieceWidth = 0

    for (const item of group) {
      const width = itemWidth(item) + (piece.length > 0 ? ITEM_GAP : 0)

      if (piece.length > 0 && pieceWidth + width > ITEM_ROW_MAX) {
        pieces.push(piece)
        piece = []
        pieceWidth = 0
      }

      piece.push(item)
      pieceWidth += itemWidth(item) + (piece.length > 1 ? ITEM_GAP : 0)
    }

    if (piece.length > 0) {
      pieces.push(piece)
    }

    for (const part of pieces) {
      const width = groupWidth(part) + (current.length > 0 ? SEPARATOR_W : 0)

      if (current.length > 0 && currentWidth + width > ITEM_ROW_MAX) {
        flush()
      }

      current.push(part)
      currentWidth += groupWidth(part) + (current.length > 1 ? SEPARATOR_W : 0)
    }
  }

  flush()

  return rows
}

function rowsWidth(rows: ItemGroup[][]) {
  return Math.max(
    0,
    ...rows.map(row =>
      row.reduce((total, group) => total + groupWidth(group), 0)
      + Math.max(0, row.length - 1) * SEPARATOR_W,
    ),
  )
}

function rowsHeight(rows: ItemGroup[][]) {
  return rows.length > 0
    ? rows.length * ITEM_H + (rows.length - 1) * ITEM_ROW_GAP
    : 0
}

/*
 * ---------------------------------------------------------
 * Modèle de chaque station
 * ---------------------------------------------------------
 */
interface StopModel {
  key: string
  stop: Stop
  lane: number
  rowIndex: number
  nameLines: string[]
  subtitle: string | null
  city: string | null
  endpoint: 'START' | 'END' | null
  partial: boolean
  itemRows: ItemGroup[][]
  color: string
  identity: IleviaIdentity

  /* Encombrements (en épaisseurs de tracé) */
  labelWidth: number
  labelHeight: number
  above: number
  below: number
  halfWidth: number
  sideWidth: number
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

/* Premier / dernier arrêt de chaque voie, pour savoir de quel côté
 * écrire le grand nom horizontal d'un terminus. */
const laneEnds = computed(() => {
  const first = new Map<number, string>()
  const last = new Map<number, string>()

  for (const item of props.rows) {
    for (const entry of item.row.stops) {
      if (!first.has(entry.lane)) {
        first.set(entry.lane, entry.stop.id)
      }

      last.set(entry.lane, entry.stop.id)
    }
  }

  return { first, last }
})

function buildStopModel(entry: NetStop, rowIndex: number): StopModel {
  const stop = entry.stop
  const rawName = stop.$stop.name?.trim() || t('ui.map_editor.toolbox.untitled_stop')
  const nameLines = rawName.split(/\n+/).map(part => part.trim()).filter(Boolean)
  const subtitle = stop.$stop.subtitle?.trim() || null
  const city = subtitle || stop.$stop.placeName?.trim() || null
  const color = stopLineColor(entry.lane, rowIndex)
  const identity = identityForColor(color)

  let endpoint: StopModel['endpoint'] = null

  if (endpointIds.value.has(stop.id)) {
    endpoint = laneEnds.value.first.get(entry.lane) === stop.id ? 'START' : 'END'
  }

  const partial = !endpoint && stop.$stop.terminus
  const itemRows = layoutItemRows(stopItemGroups(stop))
  const itemsWidth = rowsWidth(itemRows)
  const itemsHeight = rowsHeight(itemRows)
  const markerR = endpoint ? TERMINUS_R : STATION_R

  let labelWidth: number
  let labelHeight: number
  let above: number
  let below: number
  let sideWidth = 0

  if (endpoint) {
    /* Grand nom horizontal à côté de la pastille */
    labelWidth = Math.max(
      ...nameLines.map(part => textWidth(part, TERM_FONT, 800)),
      city ? textWidth(city, CITY_FONT, 600) : 0,
    )
    labelHeight = nameLines.length * TERM_FONT * 1.02 + (city ? CITY_FONT * 1.15 : 0)
    above = Math.max(markerR, TERM_FONT * 0.62)
    below = Math.max(
      labelHeight - TERM_FONT * 0.62,
      markerR + (itemsHeight > 0 ? 0.6 + itemsHeight : 0),
    )
    sideWidth = labelWidth + markerR + 1
  } else {
    /* Nom incliné à 45° au-dessus de la station */
    const lines = [...nameLines, ...(subtitle ? [subtitle] : [])]
    labelWidth = Math.max(...lines.map(part => textWidth(part, LABEL_FONT)))
    labelHeight = lines.length * LABEL_FONT * LABEL_LH
    above = (labelWidth + labelHeight) * 0.7072 - LABEL_ANCHOR_Y
    below = markerR + (itemsHeight > 0 ? 0.55 + itemsHeight : 0)
      + (partial ? PARTIAL_STEM + 4.2 : 0)
  }

  const halfWidth = Math.max(
    STATION_SPACING / 2,
    endpoint ? itemsWidth + 0.6 - TERMINUS_R : itemsWidth / 2 + 0.6,
    endpoint ? 0 : labelHeight / (2 * 0.7072) + 0.35,
    partial ? PARTIAL_BOX_W / 2 + 0.4 : 0,
  )

  return {
    key: entry.key,
    stop,
    lane: entry.lane,
    rowIndex,
    nameLines,
    subtitle,
    city,
    endpoint,
    partial,
    itemRows,
    color,
    identity,
    labelWidth,
    labelHeight,
    above,
    below,
    halfWidth,
    sideWidth,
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
 * Voies (ordonnées)
 * ---------------------------------------------------------
 *
 * Les numéros de voie du calcul de topologie suivent l'éditeur
 * horizontal : la voie la plus petite est la plus haute.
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

function laneActiveNear(laneNumber: number, rowIndex: number) {
  return laneIsActive(laneNumber, rowIndex)
    || laneIsActive(laneNumber, rowIndex - 1)
    || laneIsActive(laneNumber, rowIndex + 1)
}

const laneY = computed(() => {
  const positions = new Map<number, number>()
  const lanes = visibleLanes.value

  const topLane = lanes[0]
  const topAbove = Math.max(
    6,
    ...stopModels.value
      .filter(model => model.lane === topLane)
      .map(model => model.above),
  )

  /* Les noms inclinés de toutes les voies peuvent dépasser au-dessus. */
  positions.set(topLane, MARGIN + topAbove)

  lanes.forEach((lane, index) => {
    if (index === 0) {
      return
    }

    let y = (positions.get(lanes[index - 1]) ?? 0) + MIN_LANE_GAP

    for (let previous = 0; previous < index; previous++) {
      const upperLane = lanes[previous]
      const upperY = positions.get(upperLane) ?? 0
      let below = 0
      let above = 0

      for (const model of stopModels.value) {
        if (model.lane === upperLane && laneActiveNear(lane, model.rowIndex)) {
          below = Math.max(below, model.below)
        }

        if (model.lane === lane && laneActiveNear(upperLane, model.rowIndex)) {
          above = Math.max(above, model.above)
        }
      }

      if (below > 0 || above > 0) {
        y = Math.max(y, upperY + Math.max(below, STATION_R) + Math.max(above, STATION_R) + 1.2)
      }
    }

    positions.set(lane, y)
  })

  return positions
})

function yOf(lane: number) {
  return laneY.value.get(lane) ?? MARGIN
}

/*
 * ---------------------------------------------------------
 * Rangées (abscisses)
 * ---------------------------------------------------------
 */
interface RowGeom { start: number, center: number, end: number }

const leftMargin = computed(() =>
  Math.max(
    MARGIN,
    ...stopModels.value
      .filter(model => model.endpoint === 'START')
      .map(model => model.sideWidth + 1.5),
  ),
)

/**
 * Ilévia est un aperçu non éditable : les libellés doivent se dégager seuls.
 * Chaque rangée part de son espacement nominal, puis s'élargit uniquement si
 * son nom incliné ou son terminus horizontal recouvre un nom antérieur.
 * Les boîtes tiennent compte de la rotation, des sous-titres et des voies.
 */
const rowGeometry = computed(() => {
  const inputs = props.rows.map((item) => {
    const stops = stopsByRow.value.get(item.rowIndex) ?? []
    let width = stops.length > 0
      ? 2 * Math.max(...stops.map(model => model.halfWidth))
      : 1

    if (item.row.forks.length > 0) {
      const spans = item.row.forks.map(fork =>
        Math.abs(yOf(fork.toLane) - yOf(fork.fromLane)) + FORK_STRAIGHT * 2,
      )
      width = Math.max(width, STATION_SPACING * 1.2, ...spans)
    }

    const boxes: IleviaLabelBox[] = stops.map((model) => {
      const y = yOf(model.lane)
      if (model.endpoint) {
        const badgeText = model.identity.item?.text || '•'
        const badgeWidth = badgeText.length <= 2
          ? TERMINUS_R * 2
          : textWidth(badgeText, 1.75, 800) + 1.1
        return terminusIleviaLabelBox(
          model.labelWidth, model.labelHeight, y, model.endpoint,
          badgeWidth, TERM_FONT,
        )
      }
      return angledIleviaLabelBox(
        model.labelWidth, model.labelHeight,
        LABEL_ANCHOR_X, LABEL_ANCHOR_Y, y,
      )
    })

    return { rowIndex: item.rowIndex, width, boxes }
  })

  const resolved = layoutIleviaRows(inputs, leftMargin.value)
  const geometry = new Map<number, RowGeom>()
  for (const entry of resolved) {
    geometry.set(entry.rowIndex, {
      start: entry.start, center: entry.center, end: entry.end,
    })
  }

  return { geometry, contentRight: resolved.at(-1)?.end ?? leftMargin.value }
})

function rowCenter(rowIndex: number) {
  return rowGeometry.value.geometry.get(rowIndex)?.center ?? 0
}

/*
 * ---------------------------------------------------------
 * Dimensions
 * ---------------------------------------------------------
 */
const mapSize = computed(() => {
  let width = rowGeometry.value.contentRight + MARGIN
  let height = MARGIN * 2

  for (const model of stopModels.value) {
    const cx = rowCenter(model.rowIndex)
    const cy = yOf(model.lane)

    if (model.endpoint === 'END') {
      width = Math.max(width, cx + model.sideWidth + MARGIN)
    } else if (!model.endpoint) {
      width = Math.max(width, cx + LABEL_ANCHOR_X + model.labelWidth * 0.7072 + MARGIN)
    }

    height = Math.max(height, cy + model.below + MARGIN + 1.5)
  }

  for (const lane of visibleLanes.value) {
    height = Math.max(height, yOf(lane) + STATION_R + MARGIN + 1.5)
  }

  return { width: Math.max(width, 40), height }
})

/*
 * ---------------------------------------------------------
 * Tracés
 * ---------------------------------------------------------
 */
interface Point { x: number, y: number }
interface Stroke { key: string, d: string, color: string }

function laneStartsFromFork(lane: number, rowIndex: number) {
  return props.allRows[rowIndex - 1]?.forks.some(fork => fork.toLane === lane) ?? false
}

/*
 * Une voie qui s'arrête dans une rangée de fourche d'où elle part
 * (fusion OU séparation) s'arrête au bord gauche de cette rangée :
 * les tracés de la fourche prennent le relais dès ce point.
 */
function laneEndsIntoFork(lane: number, rowIndex: number) {
  return props.allRows[rowIndex]?.forks.some(
    fork => fork.fromLane === lane,
  ) ?? false
}

/* Polyligne aux angles arrondis (rayon limité par les segments). */
function roundedPath(points: Point[], radius: number) {
  if (points.length < 2) {
    return ''
  }

  let d = `M ${points[0].x.toFixed(3)} ${points[0].y.toFixed(3)}`

  for (let index = 1; index < points.length - 1; index++) {
    const previous = points[index - 1]
    const corner = points[index]
    const next = points[index + 1]

    const inLength = Math.hypot(corner.x - previous.x, corner.y - previous.y)
    const outLength = Math.hypot(next.x - corner.x, next.y - corner.y)
    const r = Math.min(radius, inLength / 2, outLength / 2)

    const before = {
      x: corner.x - ((corner.x - previous.x) / inLength) * r,
      y: corner.y - ((corner.y - previous.y) / inLength) * r,
    }
    const after = {
      x: corner.x + ((next.x - corner.x) / outLength) * r,
      y: corner.y + ((next.y - corner.y) / outLength) * r,
    }

    d += ` L ${before.x.toFixed(3)} ${before.y.toFixed(3)}`
      + ` Q ${corner.x.toFixed(3)} ${corner.y.toFixed(3)} ${after.x.toFixed(3)} ${after.y.toFixed(3)}`
  }

  const last = points[points.length - 1]
  d += ` L ${last.x.toFixed(3)} ${last.y.toFixed(3)}`

  return d
}

const strokes = computed<Stroke[]>(() => {
  const result: Stroke[] = []

  /* Voies horizontales */
  for (const lane of props.lanes) {
    let current: { x1: number, x2: number, color: string, key: string } | null = null
    const pieces: Array<{ x1: number, x2: number, color: string, key: string }> = []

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
      const x1 = starts
        ? (laneStartsFromFork(lane.lane, rowIndex) ? geom.start - 0.03 : geom.center)
        : geom.start
      const x2 = ends
        ? (laneEndsIntoFork(lane.lane, rowIndex) ? geom.start + 0.03 : geom.center)
        : geom.end

      if (x2 - x1 < 0.07) {
        current = null
        continue
      }

      const color = laneColorAtRow(lane.lane, rowIndex)

      if (current && sameColor(current.color, color) && Math.abs(current.x2 - x1) < 0.05) {
        current.x2 = x2
        continue
      }

      current = { key: `lane-${lane.lane}-${rowIndex}`, x1, x2, color }
      pieces.push(current)
    }

    for (const piece of pieces) {
      const y = yOf(lane.lane)

      result.push({
        key: piece.key,
        d: `M ${piece.x1.toFixed(3)} ${y.toFixed(3)} L ${piece.x2.toFixed(3)} ${y.toFixed(3)}`,
        color: piece.color,
      })
    }
  }

  /* Changements de ligne locaux */
  for (const range of props.localRanges) {
    if (
      !rowGeometry.value.geometry.has(range.startRow)
      || !rowGeometry.value.geometry.has(range.endRow)
    ) {
      continue
    }

    const y = yOf(range.lane)

    result.push({
      key: `local-${range.key}`,
      d: `M ${rowCenter(range.startRow).toFixed(3)} ${y.toFixed(3)} L ${rowCenter(range.endRow).toFixed(3)} ${y.toFixed(3)}`,
      color: range.color,
    })
  }

  /* Fourches : palier, diagonale à 45°, palier, angles arrondis */
  for (const item of props.rows) {
    const geom = rowGeometry.value.geometry.get(item.rowIndex)

    if (!geom) {
      continue
    }

    for (const fork of item.row.forks) {
      const y1 = yOf(fork.fromLane)
      const y2 = yOf(fork.toLane)
      const x1 = geom.start - 0.03
      const x2 = geom.end + 0.03
      const dy = Math.abs(y2 - y1)

      if (dy < 0.001) {
        result.push({
          key: fork.key,
          d: `M ${x1.toFixed(3)} ${y1.toFixed(3)} L ${x2.toFixed(3)} ${y2.toFixed(3)}`,
          color: fork.color,
        })
        continue
      }

      /*
       * Le tronc commun garde un court palier, puis la diagonale à 45°
       * part tout de suite : toutes les branches d'une même fourche
       * se séparent (ou se rejoignent) au même point, en « Y » régulier.
       */
      const straight = Math.min(FORK_STRAIGHT, Math.max(0, (x2 - x1 - dy) / 2))
      const diagonalStart = fork.kind === 'MERGE'
        ? x2 - straight - dy
        : x1 + straight
      const points: Point[] = [
        { x: x1, y: y1 },
        { x: Math.max(x1, diagonalStart), y: y1 },
        { x: Math.min(x2, diagonalStart + dy), y: y2 },
        { x: x2, y: y2 },
      ]

      result.push({
        key: fork.key,
        d: roundedPath(points, 3.2),
        color: fork.color,
      })
    }
  }

  return result
})

/*
 * ---------------------------------------------------------
 * Positionnement HTML
 * ---------------------------------------------------------
 */
function markerOf(model: StopModel) {
  return { x: rowCenter(model.rowIndex), y: yOf(model.lane) }
}

/* Nom incliné : coin bas-gauche du bloc ancré au-dessus de la station. */
function slantedLabelStyle(model: StopModel) {
  const marker = markerOf(model)

  return {
    left: `${marker.x + LABEL_ANCHOR_X}em`,
    bottom: `${mapSize.value.height - (marker.y + LABEL_ANCHOR_Y)}em`,
  }
}

function terminusLabelStyle(model: StopModel) {
  const marker = markerOf(model)
  const top = `${marker.y - TERM_FONT * 0.62}em`

  /*
   * Comme sur le plan : le bloc du terminus de départ est aligné à
   * gauche (commune sous le début du nom), celui d'arrivée à droite.
   */
  if (model.endpoint === 'START') {
    return {
      right: `${mapSize.value.width - (marker.x - terminusBadgeWidth(model) / 2 - 0.9)}em`,
      top,
      textAlign: 'left' as const,
    }
  }

  return {
    left: `${marker.x + terminusBadgeWidth(model) / 2 + 0.9}em`,
    top,
    textAlign: 'right' as const,
  }
}

/*
 * Sous un terminus, les pictogrammes partent de la pastille vers
 * l'intérieur de la ligne, pour ne jamais chevaucher le grand nom.
 */
function itemsStyle(model: StopModel) {
  const marker = markerOf(model)

  if (model.endpoint === 'START') {
    return {
      left: `${marker.x - terminusBadgeWidth(model) / 2}em`,
      top: `${marker.y + TERMINUS_R + 0.5}em`,
      transform: 'none',
      alignItems: 'flex-start',
    }
  }

  if (model.endpoint === 'END') {
    return {
      right: `${mapSize.value.width - (marker.x + terminusBadgeWidth(model) / 2)}em`,
      top: `${marker.y + TERMINUS_R + 0.5}em`,
      transform: 'none',
      alignItems: 'flex-end',
    }
  }

  return {
    left: `${marker.x}em`,
    top: `${marker.y + STATION_R + 0.5}em`,
  }
}

function partialStyle(model: StopModel) {
  const marker = markerOf(model)
  const itemsHeight = rowsHeight(model.itemRows)

  return {
    left: `${marker.x}em`,
    top: `${marker.y + STATION_R + (itemsHeight > 0 ? itemsHeight + 0.75 : 0.2)}em`,
  }
}

function terminusBadgeText(model: StopModel) {
  return model.identity.item?.text || '•'
}

function terminusBadgeWidth(model: StopModel) {
  const text = terminusBadgeText(model)

  return text.length <= 2
    ? TERMINUS_R * 2
    : textWidth(text, 1.75, 800) + 1.1
}

/*
 * ---------------------------------------------------------
 * Pictogrammes
 * ---------------------------------------------------------
 */
const ICON_PATHS: Record<ServiceKind, string> = {
  TRAIN: 'M12 2c-4 0-8 .5-8 4v9.5C4 17.43 5.57 19 7.5 19L6 20.5v.5h2.23l2-2H14l2 2h2v-.5L16.5 19c1.93 0 3.5-1.57 3.5-3.5V6c0-3.5-3.58-4-8-4zM7.5 17c-.83 0-1.5-.67-1.5-1.5S6.67 14 7.5 14s1.5.67 1.5 1.5S8.33 17 7.5 17zm3.5-7H6V6h5v4zm2 0V6h5v4h-5zm3.5 7c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5z',
  AIRPORT: 'M21 16v-2l-8-5V3.5c0-.83-.67-1.5-1.5-1.5S10 2.67 10 3.5V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5z',
  COACH: 'M4 16c0 .88.39 1.67 1 2.22V20c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-1h8v1c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-1.78c.61-.55 1-1.34 1-2.22V6c0-3.5-3.58-4-8-4s-8 .5-8 4v10zm3.5 1c-.83 0-1.5-.67-1.5-1.5S6.67 14 7.5 14s1.5.67 1.5 1.5S8.33 17 7.5 17zm9 0c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5zm1.5-6H6V6h12v5z',
  FUNICULAR: 'M19 16.94V8.5c0-2.79-2.61-3.4-6.01-3.49l.76-1.51H17V2H7v1.5h4.75l-.76 1.52C7.86 5.11 5 5.73 5 8.5v8.44c0 1.45 1.19 2.66 2.59 2.97L6 21.5v.5h2.23l2-2H14l2 2h2v-.5L16.5 20h-.08c1.69 0 2.58-1.37 2.58-3.06zm-7 1.56c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5zm5-4.5H7V9h10v5z',
}

const IleviaItem: FunctionalComponent<{ item: Item }> = (itemProps) => {
  const { item } = itemProps

  if (item.image) {
    return h('img', { class: 'ilv-item-image', src: item.image, alt: item.text })
  }

  if (item.icon) {
    return h('svg', {
      'class': 'ilv-item-icon',
      'viewBox': '0 0 24 24',
      'aria-hidden': 'true',
    }, [h('path', { d: ICON_PATHS[item.icon], fill: STATION_STROKE })])
  }

  return h('span', {
    class: ['ilv-item', { 'is-round': item.round && item.text.length <= 2 }],
    style: { background: item.color, color: item.textColor },
  }, item.text)
}

function rowKey(row: ItemGroup[], index: number) {
  return `${index}-${row.map(group => group.map(item => item.key).join('.')).join('|')}`
}
</script>

<template>
  <div
    class="ilv-plan"
    :style="{
      width: `${mapSize.width}em`,
      height: `${mapSize.height}em`,
    }"
  >
    <svg
      class="ilv-svg"
      :viewBox="`0 0 ${mapSize.width} ${mapSize.height}`"
      :width="`${mapSize.width}em`"
      :height="`${mapSize.height}em`"
      aria-hidden="true"
    >
      <!-- Tracés -->
      <g
        fill="none"
        stroke-width="1"
        stroke-linecap="butt"
        stroke-linejoin="round"
      >
        <path
          v-for="stroke in strokes"
          :key="stroke.key"
          :d="stroke.d"
          :stroke="stroke.color"
        />
      </g>

      <!-- Traits des terminus partiels -->
      <template
        v-for="model in stopModels"
        :key="`stem-${model.key}`"
      >
        <line
          v-if="model.partial"
          :x1="markerOf(model).x"
          :x2="markerOf(model).x"
          :y1="markerOf(model).y + STATION_R"
          :y2="markerOf(model).y + STATION_R + (model.itemRows.length > 0 ? 0.75 + (model.itemRows.length * ITEM_H) + ((model.itemRows.length - 1) * ITEM_ROW_GAP) : 0.2) + 0.2"
          :stroke="PARTIAL_BLUE"
          stroke-width="0.9"
        />
      </template>

      <!-- Stations -->
      <template
        v-for="model in stopModels"
        :key="`marker-${model.key}`"
      >
        <!-- Terminus : pastille pleine à la couleur de la ligne -->
        <g v-if="model.endpoint">
          <rect
            :x="markerOf(model).x - terminusBadgeWidth(model) / 2"
            :y="markerOf(model).y - TERMINUS_R"
            :width="terminusBadgeWidth(model)"
            :height="TERMINUS_R * 2"
            :rx="TERMINUS_R"
            :fill="model.color"
          />
        </g>

        <!-- Terminus partiel : anneau bleu, cœur couleur de ligne -->
        <g v-else-if="model.partial">
          <circle
            :cx="markerOf(model).x"
            :cy="markerOf(model).y"
            :r="STATION_R + 0.25"
            :fill="PARTIAL_BLUE"
          />
          <circle
            :cx="markerOf(model).x"
            :cy="markerOf(model).y"
            r="0.62"
            :fill="model.color"
          />
        </g>

        <circle
          v-else
          :cx="markerOf(model).x"
          :cy="markerOf(model).y"
          :r="STATION_R - STATION_STROKE_W / 2"
          :fill="model.stop.$stop.future || model.stop.$stop.closed ? '#e4e4e4' : '#ffffff'"
          :stroke="STATION_STROKE"
          :stroke-width="STATION_STROKE_W"
        />
      </template>
    </svg>

    <!-- Noms inclinés -->
    <template
      v-for="model in stopModels"
      :key="`label-${model.key}`"
    >
      <div
        v-if="!model.endpoint"
        class="ilv-label"
        :class="{
          'is-future': model.stop.$stop.future,
          'is-closed': model.stop.$stop.closed,
        }"
        :style="slantedLabelStyle(model)"
      >
        <div
          v-for="(part, index) in model.nameLines"
          :key="`name-${index}`"
          class="ilv-label-line"
          :style="{ color: model.stop.$stop.nameStyle?.color || undefined }"
        >
          {{ part }}
        </div>

        <div
          v-if="model.subtitle"
          class="ilv-label-line is-subtitle"
          :class="{ 'is-poi': model.stop.$stop.interestPoint }"
        >
          {{ model.subtitle }}
        </div>
      </div>

      <!-- Terminus : grand nom horizontal + commune -->
      <div
        v-else
        class="ilv-terminus"
        :style="terminusLabelStyle(model)"
      >
        <div
          v-for="(part, index) in model.nameLines"
          :key="`name-${index}`"
          class="ilv-terminus-name"
        >
          {{ part }}
        </div>

        <div
          v-if="model.city"
          class="ilv-terminus-city"
        >
          {{ model.city }}
        </div>
      </div>

      <!-- Numéro de ligne dans la pastille du terminus (HTML : export fiable) -->
      <div
        v-if="model.endpoint"
        class="ilv-badge-text"
        :style="{
          left: `${markerOf(model).x}em`,
          top: `${markerOf(model).y}em`,
          color: readableOn(model.color),
        }"
      >
        <span>{{ terminusBadgeText(model) }}</span>
      </div>

      <!-- Correspondances -->
      <div
        v-if="model.itemRows.length > 0"
        class="ilv-items"
        :style="itemsStyle(model)"
      >
        <div
          v-for="(row, rowIndex) in model.itemRows"
          :key="rowKey(row, rowIndex)"
          class="ilv-items-row"
        >
          <template
            v-for="(group, groupIndex) in row"
            :key="`group-${groupIndex}`"
          >
            <span
              v-if="groupIndex > 0"
              class="ilv-separator"
            >/</span>

            <span class="ilv-group">
              <IleviaItem
                v-for="item in group"
                :key="item.key"
                :item="item"
              />
            </span>
          </template>
        </div>
      </div>

      <!-- Bulle « terminus partiel » -->
      <div
        v-if="model.partial"
        class="ilv-partial"
        :style="partialStyle(model)"
      >
        <span>Terminus</span>
        <span>partiel</span>
      </div>
    </template>

    <div class="ilv-credit">
      {{ signature }} · Inspiré des plans de ligne ilévia — document non officiel
    </div>
  </div>
</template>

<style>
/*
 * Montserrat (licence SIL OFL 1.1) : la police des plans de ligne ilévia.
 */
@font-face {
  font-family: 'CLU Ilevia Montserrat';
  src: url('~/assets/fonts/Montserrat-Medium.woff2') format('woff2');
  font-weight: 500;
  font-style: normal;
  font-display: block;
}

@font-face {
  font-family: 'CLU Ilevia Montserrat';
  src: url('~/assets/fonts/Montserrat-SemiBold.woff2') format('woff2');
  font-weight: 600;
  font-style: normal;
  font-display: block;
}

@font-face {
  font-family: 'CLU Ilevia Montserrat';
  src: url('~/assets/fonts/Montserrat-SemiBoldItalic.woff2') format('woff2');
  font-weight: 600;
  font-style: italic;
  font-display: block;
}

@font-face {
  font-family: 'CLU Ilevia Montserrat';
  src: url('~/assets/fonts/Montserrat-Bold.woff2') format('woff2');
  font-weight: 700;
  font-style: normal;
  font-display: block;
}

@font-face {
  font-family: 'CLU Ilevia Montserrat';
  src: url('~/assets/fonts/Montserrat-ExtraBold.woff2') format('woff2');
  font-weight: 800;
  font-style: normal;
  font-display: block;
}
</style>

<style scoped lang="scss">
.ilv-plan {
  /* 1em = épaisseur du tracé */
  font-size: 10px;
  font-family: 'CLU Ilevia Montserrat', 'Montserrat', sans-serif;

  position: relative;

  overflow: hidden;

  background: #ffffff;
  color: #1d1d1b;

  line-height: 1;
  text-align: left;

  user-select: none;
  -webkit-font-smoothing: antialiased;
}

.ilv-svg {
  position: absolute;
  top: 0;
  left: 0;

  display: block;

  text {
    font-family: 'CLU Ilevia Montserrat', 'Montserrat', sans-serif;
  }
}

/* ===================== NOMS INCLINÉS ===================== */

/* La taille est portée par les lignes : left/bottom restent en épaisseurs de tracé. */
.ilv-label {
  position: absolute;
  z-index: 2;

  transform: rotate(-45deg);
  transform-origin: 0 100%;

  font-weight: 700;
  white-space: nowrap;
}

.ilv-label-line {
  font-size: 2.3em;
  line-height: 1.06;
}

.ilv-label.is-future,
.ilv-label.is-closed {
  color: #9d9d9c;
}

.ilv-label.is-closed .ilv-label-line {
  text-decoration: line-through;
}

.ilv-label-line.is-subtitle {
  font-size: 1.8em;
  font-weight: 500;

  color: #6f6f6e;

  &.is-poi {
    color: #2b7381;
  }
}

/* ===================== TERMINUS ===================== */

.ilv-terminus {
  position: absolute;
  z-index: 2;

  white-space: nowrap;
}

.ilv-terminus-name {
  font-size: 3.35em;
  font-weight: 800;
  line-height: 1.02;
  letter-spacing: -.005em;
}

.ilv-terminus-city {
  margin-top: .12em;

  font-size: 2.15em;
  font-style: italic;
  font-weight: 600;
  line-height: 1.05;
}

/* left/top en épaisseurs de tracé : la taille est portée par le span. */
.ilv-badge-text {
  position: absolute;
  z-index: 3;

  transform: translate(-50%, -50%);

  white-space: nowrap;

  span {
    display: block;

    font-size: 1.85em;
    font-weight: 800;
    line-height: 1;

    transform: translateY(.04em);
  }
}

/* ===================== CORRESPONDANCES ===================== */

.ilv-items {
  position: absolute;
  z-index: 2;

  display: flex;
  flex-direction: column;
  align-items: center;
  gap: .32em;

  transform: translateX(-50%);
}

.ilv-items-row {
  display: flex;
  align-items: center;

  height: 2.15em;

  white-space: nowrap;
}

.ilv-group {
  display: inline-flex;
  align-items: center;
  gap: .22em;
}

.ilv-separator {
  display: inline-block;

  width: .72em;

  color: #9d9d9c;

  font-size: 1.6em;
  font-weight: 500;
  text-align: center;

  transform: scaleX(.75);
}

:deep(.ilv-item) {
  box-sizing: border-box;

  display: inline-flex;
  align-items: center;
  justify-content: center;

  min-width: calc(2.15em / 1.3);
  height: calc(2.15em / 1.3);
  padding: 0 .28em;

  border-radius: .22em;

  font-size: 1.3em;
  font-weight: 800;
  line-height: 1;
}

:deep(.ilv-item.is-round) {
  padding: 0;

  border-radius: 50%;
}

:deep(.ilv-item-icon) {
  width: 2.15em;
  height: 2.15em;
}

:deep(.ilv-item-image) {
  display: block;

  height: 2.15em;
  width: auto;
  max-width: 2.6em;

  object-fit: contain;
}

/* ===================== TERMINUS PARTIEL ===================== */

.ilv-partial {
  position: absolute;
  z-index: 2;

  box-sizing: border-box;
  width: 8.4em;

  display: flex;
  flex-direction: column;
  align-items: center;

  padding: .55em .4em .5em;

  transform: translateX(-50%);

  background: #7cc8ec;
  border-radius: 1em;

  color: #ffffff;

  span {
    font-size: 1.45em;
    font-weight: 700;
    line-height: 1.12;
    text-transform: uppercase;
  }
}

.ilv-credit {
  position: absolute;
  right: 2.2em;
  bottom: 1.4em;

  color: #b2b2b2;

  font-size: 1em;
  font-weight: 500;
}
</style>
