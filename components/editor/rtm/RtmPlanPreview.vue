<script setup lang="ts">
import { useDocumentSignature } from '~/composables/useDocumentSignature'
const signature = useDocumentSignature()

/*
 * =========================================================
 * APERÇU « RTM — MARSEILLE » (lecture seule)
 * =========================================================
 *
 * Rendu calqué sur les plans de ligne RTM (ex. « plan M1 ») :
 * - bandeau supérieur à la couleur de la ligne, grand pictogramme
 *   carré « Métro / M1 » et titre « Terminus <> Terminus » ;
 * - fond de ville gris clair : rues blanches, voies ferrées, mer ;
 * - tracé épais et « bombé » (reflet clair au centre), qui serpente ;
 * - stations : point blanc cerclé de noir ; terminus : anneau noir,
 *   anneau blanc et cœur à la couleur de la ligne ;
 * - chaque station : trait noir vers un cartouche (bandeau couleur
 *   + correspondances en pastilles arrondies) ;
 * - mention « Métro M1 » écrite le long du tracé ;
 * - légende en cartes blanches à bandeau orange, flèche du Nord.
 *
 * Le fond de ville est généré (il n'y a pas de coordonnées réelles
 * dans un projet CLU) : il est stable pour un même projet.
 *
 * Toute la topologie (branches, fourches, couleurs) vient du calcul
 * déjà utilisé par les autres aperçus dans LineCanvas.vue.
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
 * Charte (valeurs relevées sur le PDF « plan M1 »)
 * ---------------------------------------------------------
 */
const INK = '#231f20'
const LAND = '#dedddb'
const ROAD = '#f0efef'
const SEA = '#b3e6fa'
const RAIL = '#a9b4bc'
const CARD_BODY = '#f1f1f0'
const LEGEND_RED = '#f14624'
const LEGEND_RULE = '#c0c0be'
const DEFAULT_COLOR = '#00adef'

/* Bandeau supérieur */
const HEADER_H = 6.6
const BADGE_SIZE = 8.6
const BADGE_LEFT = 2.6

/* Plan */
const MAP_TOP = HEADER_H + 5.4
const MAP_LEFT = 17
const MAP_BOTTOM = 3.5
const MAP_RIGHT_PAD = 3
const MIN_MAP_WIDTH = 54
const MIN_LANE_GAP = 9
const FORK_HEIGHT = 4.2
const STACK_GAP = 0.9

/* Méandres du tracé (deux ondulations superposées : courbes irrégulières) */
const MEANDER_A1 = 6
const MEANDER_L1 = 74
const MEANDER_A2 = 1.2
const MEANDER_L2 = 19
const MEANDER_AMPLITUDE = MEANDER_A1 + MEANDER_A2

/* Stations */
const DOT_R = 0.39
const TERMINUS_R = 0.72
const LEADER_MIN = 1.5

/* Cartouches */
const CARD_HEADER_H = 1.06
const CARD_NAME_FONT = 0.86
const CARD_SUB_FONT = 0.6
const CARD_PAD = 0.2
const PILL = 1
const PILL_GAP = 0.13
const MAX_PILLS_PER_ROW = 7

/* Légende */
const LEGEND_CARD_W = 16.5
const LEGEND_HEADER_H = 1.3
const LEGEND_ROW_H = 1.5
const LEGEND_GAP = 0.7

interface ModeMeta {
  word: string
  legend: string
  prefix: string
  order: number
}

const MODE_META: Record<Mode, ModeMeta> = {
  METRO: { word: 'Métro', legend: 'Métro', prefix: 'M', order: 0 },

  VAL: { word: 'Métro', legend: 'Métro', prefix: 'M', order: 0 },
  TRAM: { word: 'Tram', legend: 'Tram', prefix: 'T', order: 1 },
  TRAM_TRAIN: { word: 'Tram', legend: 'Tram', prefix: 'T', order: 1 },
  FUNICULAR: { word: 'Tram', legend: 'Tram', prefix: 'T', order: 1 },
  BRT: { word: 'BHNS', legend: 'Bus à haut niveau de service', prefix: '', order: 2 },
  BUS: { word: 'Bus', legend: 'Bus', prefix: '', order: 3 },
  NOCTILIEN: { word: 'Bus', legend: 'Bus de nuit', prefix: '', order: 4 },
  CABLE: { word: 'Câble', legend: 'Transport par câble', prefix: '', order: 5 },
  BOAT: { word: 'Navette', legend: 'Lignes maritimes', prefix: '', order: 6 },
  RER: { word: 'RER', legend: 'RER', prefix: '', order: 7 },
  TRAIN: { word: 'Train', legend: 'Train', prefix: '', order: 8 },
  TRAIN_RER: { word: 'Train', legend: 'Train', prefix: '', order: 8 },
  VELO: { word: 'Vélo', legend: 'Vélo', prefix: '', order: 9 },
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

  if (!rgb) {
    return 0
  }

  return (0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]) / 255
}

function readableOn(color: string) {
  return luminance(color) >= 0.66 ? INK : '#ffffff'
}

function mixWithWhite(color: string, amount: number) {
  const rgb = parseHex(color)

  if (!rgb) {
    return color
  }

  const channel = (value: number) =>
    Math.round(value + (255 - value) * amount)
      .toString(16)
      .padStart(2, '0')

  return `#${channel(rgb[0])}${channel(rgb[1])}${channel(rgb[2])}`
}

function sameColor(a: string | null | undefined, b: string | null | undefined) {
  return (a ?? '').trim().toLowerCase() === (b ?? '').trim().toLowerCase()
}

/*
 * ---------------------------------------------------------
 * Indices de ligne -> pastilles RTM
 * ---------------------------------------------------------
 */
interface Pill {
  key: string
  text: string
  color: string
  textColor: string
  image: string | null
  icon: ServiceKind | null
}

function prefixedIndexText(mode: Mode, raw: string) {
  const prefix = modeMeta(mode).prefix

  if (prefix && /^\d/.test(raw)) {
    return `${prefix}${raw}`
  }

  return raw
}

function describeIndex(
  mode: Mode,
  index: LineIndex | null,
  fallbackColor: string | null,
  key: string,
): Pill | null {
  if (index === null) {
    return null
  }

  if (isBuiltin(index)) {
    const builtin = findLineByValue(index)
    const color = fallbackColor || builtin?.color || '#7c7c7c'

    return {
      key,
      text: prefixedIndexText(mode, index.$builtinLineIndex.index),
      color,
      textColor: readableOn(color),
      image: null,
      icon: null,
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
      text: prefixedIndexText(mode, raw || '•'),
      color,
      textColor: readableOn(color),
      image: custom?.image ?? null,
      icon: null,
    }
  }

  return null
}

/*
 * ---------------------------------------------------------
 * Identités des lignes dessinées
 * ---------------------------------------------------------
 */
interface RtmIdentity {
  key: string
  mode: Mode
  pill: Pill | null
  color: string
  main: boolean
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

const allStops = computed(() => {
  const stops: Stop[] = []
  line.value.topology.forEach(section => collectSectionStops(section, stops))
  return stops
})

const identities = computed<RtmIdentity[]>(() => {
  const list: RtmIdentity[] = [
    {
      key: identityKey(mainMode.value, line.value.index),
      mode: mainMode.value,
      pill: describeIndex(mainMode.value, line.value.index, mainColor.value, 'main'),
      color: mainColor.value,
      main: true,
    },
  ]

  const additional: BranchAdditionalLine[] = []
  line.value.topology.forEach(section => collectAdditionalLines(section, additional))

  for (const extra of additional) {
    list.push({
      key: identityKey(extra.mode, extra.index),
      mode: extra.mode,
      pill: describeIndex(extra.mode, extra.index, extra.color, extra.id),
      color: extra.color,
      main: false,
    })
  }

  for (const stop of allStops.value) {
    const transition = stop.$stop as StopWithLineTransition

    if (!transition.lineAfterStopMode) {
      continue
    }

    const index = transition.lineAfterStopIndex ?? null
    const pill = describeIndex(
      transition.lineAfterStopMode,
      index,
      transition.lineAfterStopColor ?? null,
      `t-${stop.id}`,
    )

    list.push({
      key: identityKey(transition.lineAfterStopMode, index),
      mode: transition.lineAfterStopMode,
      pill,
      color: transition.lineAfterStopColor ?? pill?.color ?? mainColor.value,
      main: false,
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
 * Correspondances
 * ---------------------------------------------------------
 */
type ServiceKind = 'TRAIN' | 'AIRPORT' | 'COACH' | 'FUNICULAR'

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

interface ConnectionLine {
  mode: Mode
  pill: Pill
}

function stopConnectionLines(stop: Stop): ConnectionLine[] {
  const lines: ConnectionLine[] = []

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
        lines.push({
          mode,
          pill: {
            key: element.id,
            text: '',
            color: 'transparent',
            textColor: INK,
            image: elementData.customPictogram.image,
            icon: null,
          },
        })
        continue
      }

      const pill = describeIndex(mode, elementData.lineIndex, null, element.id)

      if (pill) {
        lines.push({ mode, pill })
      }
    }

    for (const legacy of data.customConnections ?? []) {
      if (legacy.image) {
        lines.push({
          mode,
          pill: {
            key: legacy.id,
            text: legacy.label ?? '',
            color: 'transparent',
            textColor: INK,
            image: legacy.image,
            icon: null,
          },
        })
      }
    }
  }

  for (const legacy of stop.$stop.customConnections ?? []) {
    if (legacy.image) {
      lines.push({
        mode: legacy.mode ?? 'BUS',
        pill: {
          key: legacy.id,
          text: legacy.label ?? '',
          color: 'transparent',
          textColor: INK,
          image: legacy.image,
          icon: null,
        },
      })
    }
  }

  const seen = new Set<string>()

  return lines
    .filter((entry) => {
      const key = entry.pill.image ?? `${entry.pill.text}|${entry.pill.color}`

      if (seen.has(key)) {
        return false
      }

      seen.add(key)
      return true
    })
    .sort((a, b) => modeMeta(a.mode).order - modeMeta(b.mode).order)
}

function stopServices(stop: Stop): ServiceKind[] {
  const kinds: ServiceKind[] = []

  for (const connection of stop.$stop.connections) {
    if (!('$serviceConnection' in connection)) {
      continue
    }

    for (const element of connection.$serviceConnection.elements) {
      const kind = serviceKind(element.$serviceConnectionElement.service)

      if (kind && !kinds.includes(kind)) {
        kinds.push(kind)
      }
    }
  }

  return kinds
}

/*
 * ---------------------------------------------------------
 * Largeurs de texte (D-DIN-PRO)
 * ---------------------------------------------------------
 */
function textWidth(text: string, size: number, bold = true) {
  let width = 0

  for (const char of text) {
    if (char === ' ') {
      width += 0.22
    } else if ('iIljtfr.,:;\'’!|()'.includes(char)) {
      width += 0.27
    } else if ('mwMW'.includes(char)) {
      width += 0.78
    } else if ('-–—'.includes(char)) {
      width += 0.36
    } else if (char !== char.toLowerCase()) {
      width += 0.6
    } else if (/\d/.test(char)) {
      width += 0.53
    } else {
      width += 0.5
    }
  }

  return width * size * (bold ? 1.04 : 1)
}

function pillWidth(pill: Pill) {
  if (pill.image) {
    return PILL * 1.4
  }

  return Math.max(PILL, textWidth(pill.text, 0.66) + 0.28)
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
  terminus: boolean
  pillRows: Pill[][]
  cardWidth: number
  cardHeight: number
  headerHeight: number
  color: string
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

const SERVICE_PILL_COLOR: Record<ServiceKind, string> = {
  TRAIN: INK,
  AIRPORT: INK,
  COACH: INK,
  FUNICULAR: INK,
}

function buildStopModel(entry: NetStop, rowIndex: number): StopModel {
  const stop = entry.stop
  const rawName = stop.$stop.name?.trim() || t('ui.map_editor.toolbox.untitled_stop')
  const nameLines = rawName.split(/\n+/).map(part => part.trim()).filter(Boolean)
  const subtitle = stop.$stop.subtitle?.trim() || null
  const terminus = stop.$stop.terminus || endpointIds.value.has(stop.id)

  const pills: Pill[] = stopConnectionLines(stop).map(entry => entry.pill)

  for (const kind of stopServices(stop)) {
    pills.push({
      key: `${stop.id}-${kind}`,
      text: '',
      color: SERVICE_PILL_COLOR[kind],
      textColor: '#ffffff',
      image: null,
      icon: kind,
    })
  }

  const pillRows: Pill[][] = []

  for (let start = 0; start < pills.length; start += MAX_PILLS_PER_ROW) {
    pillRows.push(pills.slice(start, start + MAX_PILLS_PER_ROW))
  }

  const headerHeight
    = CARD_HEADER_H
      + Math.max(0, nameLines.length - 1) * CARD_NAME_FONT
      + (subtitle ? CARD_SUB_FONT : 0)

  const headerWidth = Math.max(
    ...nameLines.map(part => textWidth(part, CARD_NAME_FONT)),
    subtitle ? textWidth(subtitle, CARD_SUB_FONT, false) : 0,
  ) + 1.1

  const rowsWidth = Math.max(
    0,
    ...pillRows.map(row =>
      row.reduce((total, pill) => total + pillWidth(pill), 0)
      + Math.max(0, row.length - 1) * PILL_GAP
      + CARD_PAD * 2,
    ),
  )

  const bodyHeight = pillRows.length > 0
    ? CARD_PAD * 2 + pillRows.length * PILL + (pillRows.length - 1) * PILL_GAP
    : 0

  return {
    key: entry.key,
    stop,
    lane: entry.lane,
    rowIndex,
    nameLines,
    subtitle,
    terminus,
    pillRows,
    cardWidth: Math.max(headerWidth, rowsWidth, 3.4),
    cardHeight: headerHeight + bodyHeight,
    headerHeight,
    color: stopLineColor(entry.lane, rowIndex),
  }
}

/*
 * Distance entre le haut du cartouche et le trait qui le relie à la
 * station : bas du bandeau couleur s'il y a des correspondances,
 * milieu du bandeau sinon.
 */
function anchorOffset(model: StopModel) {
  return model.pillRows.length > 0
    ? model.headerHeight
    : model.headerHeight / 2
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
 *
 * Le trait vers le cartouche arrive sur le bas du bandeau couleur :
 * le cartouche dépasse donc de headerHeight au-dessus de la station.
 */
interface RowGeom { start: number, center: number, end: number }

const MIN_HALF = 2.55

const rowGeometry = computed(() => {
  const geometry = new Map<number, RowGeom>()
  let y = MAP_TOP

  for (const item of props.rows) {
    const stops = stopsByRow.value.get(item.rowIndex) ?? []
    const hasForks = item.row.forks.length > 0
    let top = 0.8
    let bottom = 0.8

    if (stops.length > 0) {
      top = Math.max(
        MIN_HALF,
        ...stops.map(model => Math.max(anchorOffset(model), TERMINUS_R) + STACK_GAP / 2),
      )
      bottom = Math.max(
        MIN_HALF,
        ...stops.map(model =>
          Math.max(model.cardHeight - anchorOffset(model), TERMINUS_R) + STACK_GAP / 2,
        ),
      )

      if (hasForks && top + bottom < FORK_HEIGHT) {
        const extra = (FORK_HEIGHT - top - bottom) / 2
        top += extra
        bottom += extra
      }
    } else if (hasForks) {
      top = FORK_HEIGHT / 2
      bottom = FORK_HEIGHT / 2
    }

    geometry.set(item.rowIndex, {
      start: y,
      center: y + top,
      end: y + top + bottom,
    })

    y += top + bottom
  }

  return {
    geometry,
    contentBottom: y,
  }
})

function stationY(rowIndex: number) {
  return rowGeometry.value.geometry.get(rowIndex)?.center ?? 0
}

/*
 * Méandre global : tout le réseau serpente comme le tracé RTM, sans
 * modifier les positions relatives des branches entre elles.
 */
function meander(y: number) {
  const v = y - MAP_TOP

  return MEANDER_A1 * Math.sin((2 * Math.PI * v) / MEANDER_L1)
    + MEANDER_A2 * Math.sin((2 * Math.PI * v) / MEANDER_L2 + 1.3)
}

function meanderSlope(y: number) {
  const v = y - MAP_TOP

  return MEANDER_A1 * (2 * Math.PI / MEANDER_L1) * Math.cos((2 * Math.PI * v) / MEANDER_L1)
    + MEANDER_A2 * (2 * Math.PI / MEANDER_L2) * Math.cos((2 * Math.PI * v) / MEANDER_L2 + 1.3)
}

/* Positions extrêmes du tracé sur une hauteur donnée. */
function meanderMax(y1: number, y2: number) {
  let max = -Infinity

  for (let y = y1; y <= y2 + 0.001; y += 0.25) {
    max = Math.max(max, meander(y))
  }

  return max
}

function meanderMin(y1: number, y2: number) {
  let min = Infinity

  for (let y = y1; y <= y2 + 0.001; y += 0.25) {
    min = Math.min(min, meander(y))
  }

  return min
}

function cardSpan(model: StopModel) {
  const y = stationY(model.rowIndex)
  return [y - anchorOffset(model) - 0.4, y - anchorOffset(model) + model.cardHeight + 0.4] as const
}

/*
 * ---------------------------------------------------------
 * Géométrie horizontale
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

const laneX = computed(() => {
  const positions = new Map<number, number>()
  const lanes = visibleLanes.value

  lanes.forEach((lane, index) => {
    if (index === 0) {
      positions.set(lane, MAP_LEFT)
      return
    }

    let x = (positions.get(lanes[index - 1]) ?? MAP_LEFT) + MIN_LANE_GAP

    for (let previous = 0; previous < index; previous++) {
      const previousLane = lanes[previous]
      const previousX = positions.get(previousLane) ?? MAP_LEFT

      for (const model of stopModels.value) {
        if (model.lane !== previousLane) {
          continue
        }

        if (
          laneIsActive(lane, model.rowIndex)
          || laneIsActive(lane, model.rowIndex - 1)
          || laneIsActive(lane, model.rowIndex + 1)
        ) {
          /*
           * Tout le réseau serpente ensemble : il suffit que le
           * cartouche de la voie de gauche reste à gauche du tracé de
           * droite sur toute sa hauteur.
           */
          const [top, bottom] = cardSpan(model)
          x = Math.max(
            x,
            previousX
            + meanderMax(top, bottom) - meanderMin(top, bottom)
            + TERMINUS_R * 2 + LEADER_MIN + model.cardWidth + 1.4,
          )
        }
      }
    }

    positions.set(lane, x)
  })

  return positions
})

function xOf(lane: number) {
  return laneX.value.get(lane) ?? MAP_LEFT
}

/*
 * ---------------------------------------------------------
 * Légende (cartes blanches à bandeau orange)
 * ---------------------------------------------------------
 */
interface LegendRow {
  key: string
  pill: Pill | null
  icon: ServiceKind | null
  text: string
  drawn?: boolean
}

interface LegendCard {
  key: string
  title: string
  icon: 'METRO' | 'TRAM' | 'BUS' | 'BOAT' | 'TRAIN' | 'OTHER'
  rows: LegendRow[]
}

function legendIcon(mode: Mode): LegendCard['icon'] {
  switch (mode) {
    case 'METRO':
      return 'METRO'
    case 'TRAM':
      return 'TRAM'
    case 'BOAT':
      return 'BOAT'
    case 'RER':
    case 'TRAIN':
    case 'TRAIN_RER':
      return 'TRAIN'
    default:
      return 'BUS'
  }
}

const headerTitle = computed(() => {
  const termini = props.termini

  if (termini.length === 0) {
    return ''
  }

  if (termini.length === 1) {
    return termini[0]
  }

  return `${termini[0]} <> ${termini.slice(1).join(' / ')}`
})

const legendCards = computed<LegendCard[]>(() => {
  const byMode = new Map<string, LegendCard>()

  const cardFor = (mode: Mode) => {
    const title = modeMeta(mode).legend.toUpperCase()
    let card = byMode.get(title)

    if (!card) {
      card = {
        key: `legend-${title}`,
        title,
        icon: legendIcon(mode),
        rows: [],
      }
      byMode.set(title, card)
    }

    return card
  }

  /* Lignes dessinées sur le plan */
  for (const identity of identities.value) {
    cardFor(identity.mode).rows.push({
      key: identity.key,
      drawn: true,
      pill: identity.pill,
      icon: null,
      text: identity.main && headerTitle.value
        ? headerTitle.value
        : `Ligne ${identity.pill?.text ?? ''}`.trim(),
    })
  }

  /* Métros et trams en correspondance (comme la légende RTM) */
  const seen = new Set(identities.value.map(identity => `${identity.pill?.text}|${identity.pill?.color}`))

  for (const stop of allStops.value) {
    for (const connection of stopConnectionLines(stop)) {
      if (connection.mode !== 'METRO' && connection.mode !== 'TRAM') {
        continue
      }

      const key = `${connection.pill.text}|${connection.pill.color}`

      if (seen.has(key) || connection.pill.image) {
        continue
      }

      seen.add(key)

      const card = cardFor(connection.mode)

      if (card.rows.length < 7) {
        card.rows.push({
          key: `conn-${key}`,
          pill: connection.pill,
          icon: null,
          text: `${modeMeta(connection.mode).word} ${connection.pill.text}`,
        })
      }
    }
  }

  /* Lignes dessinées d'abord, puis correspondances triées (M1, M2… / T1, T2…). */
  for (const card of byMode.values()) {
    const drawn = card.rows.filter(row => row.drawn)
    const others = card.rows
      .filter(row => !row.drawn)
      .sort((a, b) =>
        (a.pill?.text ?? '').localeCompare(b.pill?.text ?? '', 'fr', { numeric: true }),
      )

    card.rows = [...drawn, ...others]
  }

  /* La carte de la ligne dessinée vient en premier, puis métro, tram… */
  const cards = [...byMode.values()].sort((a, b) => {
    const order = (card: LegendCard) =>
      card.rows.some(row => row.drawn)
        ? -1
        : card.icon === 'METRO' ? 0 : card.icon === 'TRAM' ? 1 : 2
    return order(a) - order(b)
  })

  /* AUTRES : services présents sur la ligne */
  const services = new Set<ServiceKind>()
  stopModels.value.forEach(model =>
    model.pillRows.flat().forEach((pill) => {
      if (pill.icon) {
        services.add(pill.icon)
      }
    }),
  )

  const SERVICE_TEXT: Record<ServiceKind, string> = {
    TRAIN: 'Gare ferroviaire',
    AIRPORT: 'Aéroport',
    COACH: 'Gare routière',
    FUNICULAR: 'Funiculaire',
  }

  if (services.size > 0) {
    cards.push({
      key: 'legend-autres',
      title: 'AUTRES',
      icon: 'OTHER',
      rows: (['TRAIN', 'AIRPORT', 'COACH', 'FUNICULAR'] as ServiceKind[])
        .filter(kind => services.has(kind))
        .map(kind => ({
          key: `service-${kind}`,
          pill: null,
          icon: kind,
          text: SERVICE_TEXT[kind],
        })),
    })
  }

  return cards
})

/* Largeur commune des cartes : assez pour le plus long libellé. */
const legendCardWidth = computed(() => {
  let width = LEGEND_CARD_W

  for (const card of legendCards.value) {
    for (const row of card.rows) {
      width = Math.max(width, textWidth(row.text, 0.64, false) + 3.4)
    }
  }

  return Math.min(width, 30)
})

function legendCardHeight(card: LegendCard) {
  return LEGEND_HEADER_H + card.rows.length * LEGEND_ROW_H + 0.25
}

/* Deux colonnes, comme sur le plan RTM. */
const legendColumns = computed(() => {
  const columns: [LegendCard[], LegendCard[]] = [[], []]
  const heights = [0, 0]

  for (const card of legendCards.value) {
    const column = heights[0] <= heights[1] ? 0 : 1
    columns[column].push(card)
    heights[column] += legendCardHeight(card) + LEGEND_GAP
  }

  return {
    columns,
    height: Math.max(...heights, 0),
  }
})

/*
 * ---------------------------------------------------------
 * Dimensions du plan
 * ---------------------------------------------------------
 */
const titleFontSize = computed(() => 2.5)

const mapSize = computed(() => {
  let width = MIN_MAP_WIDTH

  for (const lane of visibleLanes.value) {
    let reach = xOf(lane) + MEANDER_AMPLITUDE + TERMINUS_R

    for (const model of stopModels.value) {
      if (model.lane === lane) {
        reach = Math.max(reach, cardLeft(model) + model.cardWidth)
      }
    }

    width = Math.max(width, reach + MAP_RIGHT_PAD)
  }

  /* Le titre du bandeau doit tenir sur une ligne. */
  const titleLeft = BADGE_LEFT + BADGE_SIZE + 3
  width = Math.max(
    width,
    titleLeft + textWidth(headerTitle.value, titleFontSize.value) + 3,
  )

  /* Légende sur deux colonnes */
  width = Math.max(width, legendCardWidth.value * 2 + LEGEND_GAP + 9)

  const legendTop = rowGeometry.value.contentBottom + 2.4
  const height = legendTop + legendColumns.value.height + MAP_BOTTOM

  return { width, height, legendTop }
})

/*
 * ---------------------------------------------------------
 * Tracé (polylignes échantillonnées puis « méandrées »)
 * ---------------------------------------------------------
 */
interface Point { x: number, y: number }
interface Stroke { key: string, d: string, color: string }

function polylineToPath(points: Point[]) {
  return points
    .map((point, index) =>
      `${index === 0 ? 'M' : 'L'} ${(point.x + meander(point.y)).toFixed(3)} ${point.y.toFixed(3)}`,
    )
    .join(' ')
}

function verticalPoints(x: number, y1: number, y2: number) {
  const points: Point[] = []
  const steps = Math.max(1, Math.ceil(Math.abs(y2 - y1) / 0.3))

  for (let step = 0; step <= steps; step++) {
    points.push({ x, y: y1 + ((y2 - y1) * step) / steps })
  }

  return points
}

function laneStartsFromFork(lane: number, rowIndex: number) {
  return props.allRows[rowIndex - 1]?.forks.some(fork => fork.toLane === lane) ?? false
}

function laneEndsIntoMerge(lane: number, rowIndex: number) {
  return props.allRows[rowIndex]?.forks.some(
    fork => fork.kind === 'MERGE' && fork.fromLane === lane,
  ) ?? false
}

const laneStrokes = computed<Stroke[]>(() => {
  const strokes: Stroke[] = []

  for (const lane of props.lanes) {
    let current: { x: number, y1: number, y2: number, color: string, key: string } | null = null
    const pieces: Array<{ x: number, y1: number, y2: number, color: string, key: string }> = []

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
        ? (laneEndsIntoMerge(lane.lane, rowIndex) ? geom.start + 0.03 : geom.center)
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
      pieces.push(current)
    }

    for (const piece of pieces) {
      strokes.push({
        key: piece.key,
        d: polylineToPath(verticalPoints(piece.x, piece.y1, piece.y2)),
        color: piece.color,
      })
    }
  }

  for (const range of props.localRanges) {
    if (
      !rowGeometry.value.geometry.has(range.startRow)
      || !rowGeometry.value.geometry.has(range.endRow)
    ) {
      continue
    }

    strokes.push({
      key: `local-${range.key}`,
      d: polylineToPath(
        verticalPoints(xOf(range.lane), stationY(range.startRow), stationY(range.endRow)),
      ),
      color: range.color,
    })
  }

  return strokes
})

function arcPoints(cx: number, cy: number, radius: number, from: number, to: number) {
  const points: Point[] = []
  const steps = 10

  for (let step = 0; step <= steps; step++) {
    const angle = from + ((to - from) * step) / steps
    points.push({ x: cx + radius * Math.cos(angle), y: cy + radius * Math.sin(angle) })
  }

  return points
}

const forkStrokes = computed<Stroke[]>(() => {
  const strokes: Stroke[] = []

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
        strokes.push({
          key: fork.key,
          d: polylineToPath(verticalPoints(fromX, top, bottom)),
          color: fork.color,
        })
        continue
      }

      const direction = Math.sign(toX - fromX)
      const mid = (top + bottom) / 2
      const radius = Math.min(1.4, Math.abs(toX - fromX) / 2, (bottom - top) / 2)
      const points: Point[] = []

      points.push(...verticalPoints(fromX, top, mid - radius))

      /* Premier virage : vertical -> horizontal */
      points.push(...arcPoints(
        fromX + direction * radius,
        mid - radius,
        radius,
        direction > 0 ? Math.PI : 0,
        Math.PI / 2,
      ))

      /* Palier horizontal (échantillonné : il suit le méandre) */
      const startX = fromX + direction * radius
      const endX = toX - direction * radius
      const steps = Math.max(1, Math.ceil(Math.abs(endX - startX) / 0.5))

      for (let step = 1; step < steps; step++) {
        points.push({ x: startX + ((endX - startX) * step) / steps, y: mid })
      }

      /* Second virage : horizontal -> vertical */
      points.push(...arcPoints(
        toX - direction * radius,
        mid + radius,
        radius,
        -Math.PI / 2,
        direction > 0 ? 0 : -Math.PI,
      ))

      points.push(...verticalPoints(toX, mid + radius, bottom))

      strokes.push({ key: fork.key, d: polylineToPath(points), color: fork.color })

      const trunkX = fork.kind === 'MERGE' ? toX : fromX
      const trunkSide = fork.kind === 'MERGE' ? -direction : direction

      strokes.push({
        key: `${fork.key}-bridge`,
        d: polylineToPath([
          { x: trunkX - trunkSide * 0.06, y: mid },
          { x: trunkX + trunkSide * radius, y: mid },
        ]),
        color: fork.color,
      })
    }
  }

  return strokes
})

const allStrokes = computed(() => [...laneStrokes.value, ...forkStrokes.value])

/* Effet « tube » : dégradé du bord vers un reflet clair au centre. */
const TUBE_LAYERS = [
  { width: 1, light: 0 },
  { width: 0.8, light: 0.1 },
  { width: 0.6, light: 0.2 },
  { width: 0.4, light: 0.31 },
  { width: 0.2, light: 0.42 },
]

/*
 * ---------------------------------------------------------
 * Mentions « Métro M1 » le long du tracé
 * ---------------------------------------------------------
 */
const lineLabels = computed(() => {
  const labels: Array<{ key: string, x: number, y: number, angle: number, text: string }> = []

  for (const lane of visibleLanes.value) {
    const laneStops = stopModels.value
      .filter(model => model.lane === lane)
      .sort((a, b) => a.rowIndex - b.rowIndex)

    let lastIndex = -100

    for (let index = 0; index < laneStops.length - 1; index++) {
      if (index - lastIndex < 7 || labels.length > 12) {
        continue
      }

      const a = laneStops[index]
      const b = laneStops[index + 1]
      let continuous = true

      for (let row = a.rowIndex; row <= b.rowIndex; row++) {
        if (!laneIsActive(lane, row)) {
          continuous = false
          break
        }
      }

      const yA = stationY(a.rowIndex) + TERMINUS_R
      const yB = stationY(b.rowIndex) - TERMINUS_R

      if (!continuous || yB - yA < 3.4) {
        continue
      }

      const identity = identityForColor(stopLineColor(lane, a.rowIndex))
      const y = (yA + yB) / 2
      const direction = Math.atan2(1, meanderSlope(y)) * 180 / Math.PI
      const angle = direction > 90 ? direction - 180 : direction

      labels.push({
        key: `label-${lane}-${a.key}`,
        x: xOf(lane) + meander(y),
        y,
        angle,
        text: `${modeMeta(identity.mode).word} ${identity.pill?.text ?? ''}`.trim(),
      })

      lastIndex = index
    }
  }

  return labels
})

/*
 * ---------------------------------------------------------
 * Fond de ville généré (stable pour un même projet)
 * ---------------------------------------------------------
 */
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

  for (const stop of allStops.value) {
    for (const char of stop.$stop.name ?? '') {
      hash ^= char.charCodeAt(0)
      hash = Math.imul(hash, 16777619)
    }
  }

  return hash >>> 0
})

function smoothPath(points: Point[]) {
  if (points.length < 2) {
    return ''
  }

  let d = `M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)}`

  for (let index = 0; index < points.length - 1; index++) {
    const p0 = points[Math.max(0, index - 1)]
    const p1 = points[index]
    const p2 = points[index + 1]
    const p3 = points[Math.min(points.length - 1, index + 2)]

    const c1 = { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 }
    const c2 = { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 }

    d += ` C ${c1.x.toFixed(2)} ${c1.y.toFixed(2)} ${c2.x.toFixed(2)} ${c2.y.toFixed(2)} ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`
  }

  return d
}

const cityBackground = computed(() => {
  const { width, height } = mapSize.value
  const random = seededRandom(projectSeed.value)
  const between = (min: number, max: number) => min + random() * (max - min)

  /* --- Mer et quais, sur le bord gauche --- */
  const seaTop = HEADER_H + height * 0.12
  const seaBottom = Math.min(height - 4, seaTop + Math.max(26, height * 0.55))
  const coast: Point[] = []
  const coastSteps = Math.max(6, Math.round((seaBottom - seaTop) / 3))

  for (let step = 0; step <= coastSteps; step++) {
    const progress = step / coastSteps
    const bulge = Math.sin(progress * Math.PI)
    coast.push({
      x: 1.2 + bulge * between(3.2, 5.4),
      y: seaTop + (seaBottom - seaTop) * progress,
    })
  }

  const sea = `M -1 ${seaTop - 2} L ${coast[0].x.toFixed(2)} ${coast[0].y.toFixed(2)} ${smoothPath(coast).replace(/^M [^C]+/, '')} L -1 ${seaBottom + 2} Z`

  const piers: string[] = []
  const pierCount = Math.round(between(3, 6))

  for (let index = 0; index < pierCount; index++) {
    const y = seaTop + (seaBottom - seaTop) * (0.15 + 0.6 * random())
    const progress = (y - seaTop) / (seaBottom - seaTop)
    const coastX = 1.2 + Math.sin(progress * Math.PI) * 4.2
    const length = between(1.6, 3.4)
    const thickness = between(0.5, 1.1)
    piers.push(
      `M ${(coastX + 0.4).toFixed(2)} ${y.toFixed(2)} `
      + `L ${(coastX - length).toFixed(2)} ${(y + between(-0.6, 0.6)).toFixed(2)} `
      + `L ${(coastX - length).toFixed(2)} ${(y + thickness).toFixed(2)} `
      + `L ${(coastX + 0.4).toFixed(2)} ${(y + thickness).toFixed(2)} Z`,
    )
  }

  /* --- Quartiers en damier (petits îlots, rues interrompues) --- */
  const minor: string[] = []
  const districtCount = Math.max(6, Math.round((width * height) / 290))

  for (let index = 0; index < districtCount; index++) {
    const cx = between(0, width)
    const cy = between(HEADER_H, height)
    const radius = between(3, 6.5)
    const angle = between(0, Math.PI)
    const spacing = between(1.25, 2.1)
    const dx = Math.cos(angle)
    const dy = Math.sin(angle)

    for (const [ux, uy, vx, vy] of [[dx, dy, -dy, dx], [-dy, dx, dx, dy]]) {
      for (let offset = -radius; offset <= radius; offset += spacing * between(0.8, 1.2)) {
        const half = Math.sqrt(Math.max(0, radius * radius - offset * offset))

        if (half < 0.8 || random() < 0.22) {
          continue
        }

        const ox = cx + vx * offset
        const oy = cy + vy * offset
        const from = -half * between(0.4, 1)
        const to = half * between(0.4, 1)

        minor.push(
          `M ${(ox + ux * from).toFixed(2)} ${(oy + uy * from).toFixed(2)} `
          + `L ${(ox + ux * to).toFixed(2)} ${(oy + uy * to).toFixed(2)}`,
        )
      }
    }
  }

  /* --- Rues sinueuses (collines, lotissements) --- */
  const winding: string[] = []
  const windingCount = Math.max(18, Math.round((width * height) / 44))

  for (let index = 0; index < windingCount; index++) {
    let x = between(-2, width + 2)
    let y = between(HEADER_H, height)
    let heading = between(0, Math.PI * 2)
    const points: Point[] = [{ x, y }]
    const steps = Math.round(between(3, 8))

    for (let step = 0; step < steps; step++) {
      heading += between(-0.7, 0.7)
      const length = between(1, 2.4)
      x += Math.cos(heading) * length
      y += Math.sin(heading) * length
      points.push({ x, y })
    }

    winding.push(smoothPath(points))
  }

  /* --- Grands axes : longues courbes qui traversent la ville --- */
  const major: string[] = []
  const majorCount = Math.max(5, Math.round(height / 13))

  for (let index = 0; index < majorCount; index++) {
    const side = Math.floor(random() * 4)
    let x = side === 0 ? -2 : side === 1 ? width + 2 : between(0, width)
    let y = side === 2 ? HEADER_H - 1 : side === 3 ? height + 2 : between(HEADER_H, height)
    let heading = side === 0
      ? between(-0.5, 0.5)
      : side === 1
        ? Math.PI + between(-0.5, 0.5)
        : side === 2
          ? Math.PI / 2 + between(-0.6, 0.6)
          : -Math.PI / 2 + between(-0.6, 0.6)
    const points: Point[] = [{ x, y }]

    for (let step = 0; step < 40; step++) {
      heading += between(-0.32, 0.32)
      const length = between(3, 5.5)
      x += Math.cos(heading) * length
      y += Math.sin(heading) * length
      points.push({ x, y })

      if (x < -4 || x > width + 4 || y < HEADER_H - 3 || y > height + 4) {
        break
      }
    }

    major.push(smoothPath(points))
  }

  /* --- Voies ferrées --- */
  const rails: string[] = []
  const railCount = Math.max(2, Math.round(height / 45) + 1)

  for (let index = 0; index < railCount; index++) {
    const points: Point[] = []
    const startX = between(0.2, 0.8) * width
    const drift = between(-0.4, 0.4) * width
    const startY = index === 0 ? HEADER_H - 1 : between(HEADER_H, height * 0.6)
    const endY = Math.min(height + 2, startY + between(0.5, 1) * height)
    const steps = 5

    for (let step = 0; step <= steps; step++) {
      const progress = step / steps
      points.push({
        x: startX + drift * progress + Math.sin(progress * Math.PI * between(0.8, 1.6)) * 3,
        y: startY + (endY - startY) * progress,
      })
    }

    rails.push(smoothPath(points))
  }

  return {
    sea,
    piers: piers.join(' '),
    minor: minor.join(' '),
    winding: winding.join(' '),
    major: major.join(' '),
    rails,
  }
})

/*
 * ---------------------------------------------------------
 * Pictogrammes
 * ---------------------------------------------------------
 */
const ICON_PATHS: Record<ServiceKind | 'METRO' | 'TRAM' | 'BUS' | 'BOAT' | 'OTHER', string> = {
  TRAIN: 'M12 2c-4 0-8 .5-8 4v9.5C4 17.43 5.57 19 7.5 19L6 20.5v.5h2.23l2-2H14l2 2h2v-.5L16.5 19c1.93 0 3.5-1.57 3.5-3.5V6c0-3.5-3.58-4-8-4zM7.5 17c-.83 0-1.5-.67-1.5-1.5S6.67 14 7.5 14s1.5.67 1.5 1.5S8.33 17 7.5 17zm3.5-7H6V6h5v4zm2 0V6h5v4h-5zm3.5 7c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5z',
  METRO: 'M12 2c-4 0-8 .5-8 4v9.5C4 17.43 5.57 19 7.5 19L6 20.5v.5h2.23l2-2H14l2 2h2v-.5L16.5 19c1.93 0 3.5-1.57 3.5-3.5V6c0-3.5-3.58-4-8-4zM7.5 17c-.83 0-1.5-.67-1.5-1.5S6.67 14 7.5 14s1.5.67 1.5 1.5S8.33 17 7.5 17zm3.5-7H6V6h5v4zm2 0V6h5v4h-5zm3.5 7c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5z',
  TRAM: 'M19 16.94V8.5c0-2.79-2.61-3.4-6.01-3.49l.76-1.51H17V2H7v1.5h4.75l-.76 1.52C7.86 5.11 5 5.73 5 8.5v8.44c0 1.45 1.19 2.66 2.59 2.97L6 21.5v.5h2.23l2-2H14l2 2h2v-.5L16.5 20h-.08c1.69 0 2.58-1.37 2.58-3.06zm-7 1.56c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5zm5-4.5H7V9h10v5z',
  BUS: 'M4 16c0 .88.39 1.67 1 2.22V20c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-1h8v1c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-1.78c.61-.55 1-1.34 1-2.22V6c0-3.5-3.58-4-8-4s-8 .5-8 4v10zm3.5 1c-.83 0-1.5-.67-1.5-1.5S6.67 14 7.5 14s1.5.67 1.5 1.5S8.33 17 7.5 17zm9 0c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5zm1.5-6H6V6h12v5z',
  COACH: 'M4 16c0 .88.39 1.67 1 2.22V20c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-1h8v1c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-1.78c.61-.55 1-1.34 1-2.22V6c0-3.5-3.58-4-8-4s-8 .5-8 4v10zm3.5 1c-.83 0-1.5-.67-1.5-1.5S6.67 14 7.5 14s1.5.67 1.5 1.5S8.33 17 7.5 17zm9 0c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5zm1.5-6H6V6h12v5z',
  BOAT: 'M20 21c-1.39 0-2.78-.47-4-1.32-2.44 1.71-5.56 1.71-8 0C6.78 20.53 5.39 21 4 21H2v2h2c1.38 0 2.74-.35 4-.99 2.52 1.29 5.48 1.29 8 0 1.26.65 2.62.99 4 .99h2v-2h-2zM3.95 19H4c1.6 0 3.02-.88 4-2 .98 1.12 2.4 2 4 2s3.02-.88 4-2c.98 1.12 2.4 2 4 2h.05l1.89-6.68c.08-.26.06-.54-.06-.78s-.34-.42-.6-.5L20 10.62V6c0-1.1-.9-2-2-2h-3V1H9v3H6c-1.1 0-2 .9-2 2v4.62l-1.29.42c-.26.08-.48.26-.6.5s-.15.52-.06.78L3.95 19zM6 6h12v3.97L12 8 6 9.97V6z',
  AIRPORT: 'M21 16v-2l-8-5V3.5c0-.83-.67-1.5-1.5-1.5S10 2.67 10 3.5V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5z',
  FUNICULAR: 'M19 16.94V8.5c0-2.79-2.61-3.4-6.01-3.49l.76-1.51H17V2H7v1.5h4.75l-.76 1.52C7.86 5.11 5 5.73 5 8.5v8.44c0 1.45 1.19 2.66 2.59 2.97L6 21.5v.5h2.23l2-2H14l2 2h2v-.5L16.5 20h-.08c1.69 0 2.58-1.37 2.58-3.06zm-7 1.56c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5zm5-4.5H7V9h10v5z',
  OTHER: 'M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5a2.5 2.5 0 0 1 0-5 2.5 2.5 0 0 1 0 5z',
}

const RtmPill: FunctionalComponent<{ pill: Pill }> = (pillProps) => {
  const { pill } = pillProps

  if (pill.image) {
    return h('img', { class: 'rtm-pill-image', src: pill.image, alt: pill.text })
  }

  if (pill.icon) {
    return h('span', { class: 'rtm-pill is-icon', style: { background: pill.color } }, [
      h('svg', { 'viewBox': '0 0 24 24', 'aria-hidden': 'true' }, [
        h('path', { d: ICON_PATHS[pill.icon], fill: '#ffffff' }),
      ]),
    ])
  }

  return h('span', {
    class: ['rtm-pill', { 'is-long': pill.text.length >= 3 }],
    style: { background: pill.color, color: pill.textColor },
  }, pill.text)
}

/*
 * ---------------------------------------------------------
 * Bandeau
 * ---------------------------------------------------------
 */
const lineText = computed(() => {
  const pill = identities.value[0]?.pill
  return pill?.text || modeMeta(mainMode.value).prefix || '•'
})

const lineTextSize = computed(() => {
  const length = lineText.value.length

  if (length <= 2) {
    return 6.1
  }

  if (length === 3) {
    return 4.3
  }

  if (length === 4) {
    return 3.3
  }

  return 2.5
})

const headerTextColor = computed(() => readableOn(mainColor.value))

function stopMarker(model: StopModel) {
  const y = stationY(model.rowIndex)
  return { x: xOf(model.lane) + meander(y), y }
}

/*
 * Le cartouche suit le tracé (comme sur le plan RTM) : il se place
 * juste à droite du point le plus à droite du tracé sur sa hauteur.
 */
function cardLeft(model: StopModel) {
  const [top, bottom] = cardSpan(model)

  return xOf(model.lane) + meanderMax(top, bottom) + TERMINUS_R + LEADER_MIN
}

function cardStyle(model: StopModel) {
  const y = stationY(model.rowIndex)

  return {
    left: `${cardLeft(model)}em`,
    top: `${y - anchorOffset(model)}em`,
    width: `${model.cardWidth}em`,
  }
}

function leaderPath(model: StopModel) {
  const marker = stopMarker(model)
  const radius = model.terminus ? TERMINUS_R : DOT_R
  const y = marker.y

  return `M ${(marker.x + radius).toFixed(3)} ${y.toFixed(3)} L ${cardLeft(model).toFixed(3)} ${y.toFixed(3)}`
}

function legendColumnLeft(column: number) {
  const right = mapSize.value.width - 2.2

  return right - (2 - column) * legendCardWidth.value - (1 - column) * LEGEND_GAP
}
</script>

<template>
  <div
    class="rtm-plan"
    :style="{
      'width': `${mapSize.width}em`,
      'height': `${mapSize.height}em`,
      '--rtm-line': mainColor,
      '--rtm-header-ink': headerTextColor,
      '--rtm-card-body': CARD_BODY,
      '--rtm-legend-red': LEGEND_RED,
      '--rtm-legend-rule': LEGEND_RULE,
    }"
  >
    <svg
      class="rtm-svg"
      :viewBox="`0 0 ${mapSize.width} ${mapSize.height}`"
      :width="`${mapSize.width}em`"
      :height="`${mapSize.height}em`"
      aria-hidden="true"
    >
      <!-- Fond de ville -->
      <rect
        x="0"
        y="0"
        :width="mapSize.width"
        :height="mapSize.height"
        :fill="LAND"
      />
      <path
        :d="cityBackground.sea"
        :fill="SEA"
      />
      <path
        :d="cityBackground.piers"
        :fill="LAND"
      />
      <g
        fill="none"
        :stroke="ROAD"
        stroke-linecap="round"
        stroke-linejoin="round"
      >
        <path
          :d="cityBackground.minor"
          stroke-width="0.11"
        />
        <path
          :d="cityBackground.winding"
          stroke-width="0.13"
        />
        <path
          :d="cityBackground.major"
          stroke-width="0.3"
        />
      </g>
      <g
        fill="none"
        stroke-linecap="butt"
      >
        <template
          v-for="(rail, index) in cityBackground.rails"
          :key="`rail-${index}`"
        >
          <path
            :d="rail"
            :stroke="RAIL"
            stroke-width="0.36"
          />
          <path
            :d="rail"
            stroke="#ffffff"
            stroke-width="0.22"
          />
          <path
            :d="rail"
            :stroke="RAIL"
            stroke-width="0.22"
            stroke-dasharray="0.6 0.6"
          />
        </template>
      </g>

      <!-- Tracé « tube » -->
      <g
        fill="none"
        stroke-linecap="butt"
        stroke-linejoin="round"
      >
        <template
          v-for="layer in TUBE_LAYERS"
          :key="`layer-${layer.width}`"
        >
          <path
            v-for="stroke in allStrokes"
            :key="`${stroke.key}-${layer.width}`"
            :d="stroke.d"
            :stroke="mixWithWhite(stroke.color, layer.light)"
            :stroke-width="layer.width"
          />
        </template>
      </g>

      <!-- Mentions le long du tracé -->
      <g
        v-for="label in lineLabels"
        :key="label.key"
        :transform="`translate(${label.x} ${label.y}) rotate(${label.angle})`"
      >
        <text
          x="0"
          y="0.2"
          text-anchor="middle"
          fill="#ffffff"
          style="font-size: 0.58px; font-weight: 700; font-style: italic;"
        >
          {{ label.text }}
        </text>
      </g>

      <!-- Traits vers les cartouches -->
      <path
        v-for="model in stopModels"
        :key="`leader-${model.key}`"
        :d="leaderPath(model)"
        :stroke="INK"
        stroke-width="0.1"
        fill="none"
      />

      <!-- Stations -->
      <template
        v-for="model in stopModels"
        :key="`marker-${model.key}`"
      >
        <g v-if="model.terminus">
          <circle
            :cx="stopMarker(model).x"
            :cy="stopMarker(model).y"
            :r="TERMINUS_R - 0.075"
            fill="#ffffff"
            :stroke="INK"
            stroke-width="0.15"
          />
          <circle
            :cx="stopMarker(model).x"
            :cy="stopMarker(model).y"
            r="0.4"
            :fill="model.color"
          />
        </g>

        <circle
          v-else
          :cx="stopMarker(model).x"
          :cy="stopMarker(model).y"
          :r="DOT_R"
          :fill="model.stop.$stop.future || model.stop.$stop.closed ? '#d8d8d8' : '#ffffff'"
          :stroke="INK"
          stroke-width="0.075"
        />
      </template>

      <!-- Flèche du Nord -->
      <g
        :transform="`translate(3 ${mapSize.height - 3.2})`"
        class="rtm-north"
      >
        <text
          x="0"
          y="-1.15"
          text-anchor="middle"
          :fill="INK"
          style="font-size: 0.7px; font-weight: 700;"
        >
          N
        </text>
        <circle
          r="0.75"
          fill="#ffffff"
          :stroke="INK"
          stroke-width="0.08"
        />
        <path
          d="M 0 -0.55 L 0.32 0.42 L 0 0.24 L -0.32 0.42 Z"
          :fill="INK"
        />
      </g>
    </svg>

    <!-- Bandeau -->
    <div class="rtm-header">
      <div class="rtm-header-badge">
        <span class="rtm-header-badge-mode">{{ modeMeta(mainMode).word }}</span>
        <span
          class="rtm-header-badge-index"
          :style="{ fontSize: `${lineTextSize}em` }"
        >{{ lineText }}</span>
      </div>

      <div class="rtm-header-title">
        <span :style="{ fontSize: `${titleFontSize}em` }">{{ headerTitle }}</span>
      </div>
    </div>

    <!-- Cartouches des stations -->
    <div
      v-for="model in stopModels"
      :key="`card-${model.key}`"
      class="rtm-card"
      :class="{
        'is-future': model.stop.$stop.future,
        'is-closed': model.stop.$stop.closed,
      }"
      :style="cardStyle(model)"
    >
      <div
        class="rtm-card-header"
        :style="{
          background: model.color,
          color: readableOn(model.color),
        }"
      >
        <div
          v-for="(part, index) in model.nameLines"
          :key="`name-${index}`"
          class="rtm-card-name"
        >
          {{ part }}
        </div>

        <div
          v-if="model.subtitle"
          class="rtm-card-sub"
        >
          {{ model.subtitle }}
        </div>
      </div>

      <div
        v-if="model.pillRows.length > 0"
        class="rtm-card-body"
      >
        <div
          v-for="(row, rowIndex) in model.pillRows"
          :key="`row-${rowIndex}`"
          class="rtm-card-row"
        >
          <RtmPill
            v-for="pill in row"
            :key="pill.key"
            :pill="pill"
          />
        </div>
      </div>
    </div>

    <!-- Légende -->
    <template
      v-for="(column, columnIndex) in legendColumns.columns"
      :key="`legend-column-${columnIndex}`"
    >
      <div
        class="rtm-legend-column"
        :style="{
          left: `${legendColumnLeft(columnIndex)}em`,
          top: `${mapSize.legendTop}em`,
          width: `${legendCardWidth}em`,
        }"
      >
        <div
          v-for="card in column"
          :key="card.key"
          class="rtm-legend-card"
        >
          <div class="rtm-legend-header">
            <span>{{ card.title }}</span>

            <svg
              class="rtm-legend-header-icon"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <circle
                cx="12"
                cy="12"
                r="10.5"
                fill="none"
                stroke="#ffffff"
                stroke-width="1.6"
              />
              <g transform="translate(6 6) scale(.5)">
                <path
                  :d="ICON_PATHS[card.icon]"
                  fill="#ffffff"
                />
              </g>
            </svg>
          </div>

          <div
            v-for="row in card.rows"
            :key="row.key"
            class="rtm-legend-row"
          >
            <RtmPill
              v-if="row.pill"
              :pill="row.pill"
            />

            <RtmPill
              v-else-if="row.icon"
              :pill="{
                key: row.key,
                text: '',
                color: INK,
                textColor: '#ffffff',
                image: null,
                icon: row.icon,
              }"
            />

            <span class="rtm-legend-text">{{ row.text }}</span>
          </div>
        </div>
      </div>
    </template>

    <div class="rtm-credit">
      {{ signature }} · Inspiré des plans RTM — document non officiel
    </div>
  </div>
</template>

<style>
/*
 * D-DIN-PRO (Datto, licence SIL OFL 1.1) : police libre dessinée
 * d'après la DIN, très proche de la DIN Pro des plans RTM.
 * Fichiers OTF d'origine, sans modification.
 */
@font-face {
  font-family: 'CLU RTM DIN';
  src: url('~/assets/fonts/D-DIN-PRO-Regular.otf') format('opentype');
  font-weight: 400;
  font-style: normal;
  font-display: block;
}

@font-face {
  font-family: 'CLU RTM DIN';
  src: url('~/assets/fonts/D-DIN-PRO-Medium.otf') format('opentype');
  font-weight: 500;
  font-style: normal;
  font-display: block;
}

@font-face {
  font-family: 'CLU RTM DIN';
  src: url('~/assets/fonts/D-DIN-PRO-Bold.otf') format('opentype');
  font-weight: 700;
  font-style: normal;
  font-display: block;
}

@font-face {
  font-family: 'CLU RTM DIN';
  src: url('~/assets/fonts/D-DIN-PRO-Heavy.otf') format('opentype');
  font-weight: 900;
  font-style: normal;
  font-display: block;
}
</style>

<style scoped lang="scss">
.rtm-plan {
  /* 1em = épaisseur du tracé */
  font-size: 24px;
  font-family: 'CLU RTM DIN', 'DIN Pro', 'DIN Alternate', sans-serif;

  position: relative;

  overflow: hidden;

  background: #dedddb;
  color: #231f20;

  line-height: 1;
  text-align: left;

  user-select: none;
  -webkit-font-smoothing: antialiased;
}

.rtm-svg {
  position: absolute;
  top: 0;
  left: 0;

  display: block;

  text {
    font-family: 'CLU RTM DIN', 'DIN Pro', sans-serif;
  }
}

/* ===================== BANDEAU ===================== */

.rtm-header {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  z-index: 4;

  height: 6.6em;

  background: var(--rtm-line);
}

.rtm-header-badge {
  position: absolute;
  top: 1.9em;
  left: 2.6em;

  box-sizing: border-box;
  width: 8.6em;
  height: 8.6em;

  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;

  padding-top: .7em;

  background: var(--rtm-line);
  border: .42em solid #ffffff;
  border-radius: 1.25em;

  color: var(--rtm-header-ink);
}

.rtm-header-badge-mode {
  position: absolute;
  top: .55em;
  left: .62em;

  font-size: .78em;
  font-weight: 700;
}

.rtm-header-badge-index {
  font-weight: 700;
  letter-spacing: -.03em;
  line-height: .8;
}

.rtm-header-title {
  position: absolute;
  top: 50%;
  left: 14.2em;

  transform: translateY(-50%);

  color: var(--rtm-header-ink);

  font-weight: 700;
  white-space: nowrap;
}

/* ===================== CARTOUCHES ===================== */

.rtm-card {
  position: absolute;
  z-index: 3;

  box-sizing: border-box;

  display: flex;
  flex-direction: column;

  box-shadow: 0 .04em .14em rgb(0 0 0 / 12%);
}

.rtm-card.is-future,
.rtm-card.is-closed {
  opacity: .55;
}

.rtm-card.is-closed .rtm-card-name {
  text-decoration: line-through;
}

.rtm-card-header {
  box-sizing: border-box;
  min-height: 1.06em;

  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;

  padding: .1em .5em .08em;

  text-align: center;
}

.rtm-card-name {
  font-size: .86em;
  font-weight: 700;
  line-height: 1;
  white-space: nowrap;
}

.rtm-card-sub {
  margin-top: .04em;

  font-size: .6em;
  font-weight: 500;
  line-height: 1;
  white-space: nowrap;

  opacity: .92;
}

.rtm-card-body {
  display: flex;
  flex-direction: column;
  gap: .13em;

  padding: .2em;

  background: var(--rtm-card-body);
}

.rtm-card-row {
  display: flex;
  gap: .13em;
}

/* ===================== PASTILLES ===================== */

:deep(.rtm-pill) {
  box-sizing: border-box;

  display: inline-flex;
  align-items: center;
  justify-content: center;

  flex: 0 0 auto;

  min-width: 1em;
  height: 1em;
  padding: 0 .12em;

  border-radius: .14em;

  font-size: 1em;
  font-weight: 700;
  line-height: 1;
  white-space: nowrap;
}

:deep(.rtm-pill) {
  font-size: .66em;
  min-width: calc(1em / .66);
  height: calc(1em / .66);
  border-radius: calc(.14em / .66);
}

:deep(.rtm-pill.is-long) {
  letter-spacing: -.04em;
}

:deep(.rtm-pill.is-icon) {
  font-size: 1em;
  min-width: 1em;
  height: 1em;
  border-radius: .14em;

  svg {
    width: .72em;
    height: .72em;
  }
}

:deep(.rtm-pill-image) {
  display: block;

  height: 1em;
  width: auto;
  max-width: 2.2em;

  object-fit: contain;
}

/* ===================== LÉGENDE ===================== */

.rtm-legend-column {
  position: absolute;
  z-index: 3;

  display: flex;
  flex-direction: column;
  gap: .7em;
}

.rtm-legend-card {
  background: #ffffff;

  box-shadow: 0 .04em .16em rgb(0 0 0 / 14%);

  padding-bottom: .25em;
}

.rtm-legend-header {
  box-sizing: border-box;
  height: 1.3em;

  display: flex;
  align-items: center;
  justify-content: space-between;

  padding: 0 .4em 0 .45em;

  background: var(--rtm-legend-red);
  color: #ffffff;

  font-size: 1em;

  span {
    font-size: .78em;
    font-weight: 700;
    letter-spacing: .02em;
  }
}

.rtm-legend-header-icon {
  width: .92em;
  height: .92em;
}

.rtm-legend-row {
  box-sizing: border-box;
  height: 1.5em;

  display: flex;
  align-items: center;
  gap: .4em;

  margin: 0 .45em;

  border-bottom: .04em solid var(--rtm-legend-rule);

  &:last-child {
    border-bottom: none;
  }
}

.rtm-legend-text {
  overflow: hidden;

  font-size: .64em;
  font-weight: 500;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.rtm-credit {
  position: absolute;
  /* em de la mention (.45) : 11.6em = 5.2 épaisseurs de tracé */
  left: 11.6em;
  bottom: 2.3em;
  z-index: 3;

  font-size: .45em;

  color: #5f5d5e;
}
</style>
