<script setup lang="ts">
import { useDocumentSignature } from '~/composables/useDocumentSignature'
const signature = useDocumentSignature()

/*
 * =========================================================
 * APERÇU « STAR — RENNES » (lecture seule)
 * =========================================================
 *
 * Rendu calqué sur les plans de ligne du métro de Rennes (STAR,
 * ex. « PLI-1001 », ligne a) :
 * - fond de ville blanc : rues gris clair, parcs vert pâle, cours
 *   d'eau bleu clair, voies ferrées ;
 * - tracé épais à la couleur de la ligne, bordé de noir, qui part
 *   à l'horizontale, plonge en diagonale, descend puis repart à
 *   l'horizontale (comme la ligne a entre J.F. Kennedy et La Poterie) ;
 * - mot « métro » écrit en blanc dans le tracé ;
 * - stations : anneau noir fin, anneau blanc, cœur couleur de ligne ;
 * - étiquettes bleu STAR reliées à la station par un trait noir :
 *     · simple bandeau du nom,
 *     · bandeau + pastilles bus (petites correspondances),
 *     · grande carte (bandeau + cadre blanc) pour les pôles, avec
 *       les rangées « m », « bus », « train »… et les pastilles ;
 * - noms de communes en capitales grises (séparations de zones) ;
 * - légende encadrée.
 *
 * Le fond de ville est généré (un projet CLU n'a pas de coordonnées
 * réelles) : aucune rue ni lieu réel n'est représenté. Il reste stable
 * pour un même projet.
 *
 * Les étiquettes sont placées automatiquement pour ne chevaucher ni
 * le tracé, ni les stations, ni les autres étiquettes.
 *
 * Toute la topologie vient du calcul déjà utilisé par les autres
 * aperçus dans LineCanvas.vue. Ce composant ne modifie JAMAIS le projet.
 *
 * Unité : 1em = largeur du tracé (hors bordure noire).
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
 * Charte (valeurs relevées sur le plan PLI-1001)
 * ---------------------------------------------------------
 */
const INK = '#1d1d1b'
const NAVY = '#004996'
const ROAD = '#e3e3e3'
const ROAD_MINOR = '#e8e8e8'
const PARK = '#f7f8e4'
const WATER = '#d5ecf4'
const RAIL = '#8f8f8f'
const FIELD = '#dadada'
const COMMUNE = '#9d9d9c'
const TRAIN_GREY = '#7a7a7a'
const DEFAULT_COLOR = '#e30613'

/* Tracé et stations */
const OUTLINE = 0.2
const MARKER_R = 0.925
const MARKER_CORE_R = 0.6
const MARKER_STROKE = 0.075
const LEADER_W = 0.085

/* Disposition le long du tracé */
const STEP_MIN = 6.2
const STEP_MAX = 17
const FORK_MIN = 6.5
const LANE_GAP = 9
const MARGIN = 3.2

/* Étiquettes */
const PILL_FONT = 1.55
const PILL_LH = 1.1
const PILL_PAD_X = 0.42
const PILL_PAD_Y = 0.2
const PILL_SUB_FONT = 1.05

const HEADER_FONT = 1.72
const HEADER_LH = 1.06
const HEADER_PAD_Y = 0.3
const HEADER_PAD_X = 0.85
const HEADER_SUB_FONT = 1.1

const BADGE = 1.9
const BADGE_GAP = 0.1
const BADGE_LINE_GAP = 0.14
const MODE_ICON = 1.8
const DIVIDER_SPACE = 0.72
const CARD_PAD_X = 0.55
const CARD_PAD_TOP = 0.5
const CARD_PAD_BOTTOM = 0.55
const CARD_BORDER = 0.1
const CARD_ROW_GAP = 0.42
const SERVICE_GAP = 0.35
const MAX_BADGES_PER_LINE = 6
const MAX_BADGE_LINE_WIDTH = 12.4

const COMPACT_GAP = 0.24
const COMPACT_ICON_GAP = 0.2

/* Placement automatique */
const LEADER_LENGTHS = [1.3, 2.6, 4.2, 6.4, 9.2, 12.6, 17, 22, 28, 35]
const BOX_CLEARANCE = 0.4
const LINE_CLEARANCE = 0.95
const MARKER_CLEARANCE = 1.15

interface ModeMeta {
  order: number
  icon: string
  iconSize: number
  word: string
  legend: string
  badge: 'ring' | 'fill' | 'square'
}

const MODE_META: Record<Mode, ModeMeta> = {
  METRO: { order: 0, icon: 'm', iconSize: 1.4, word: 'métro', legend: 'Métro', badge: 'ring' },

  VAL: { order: 0, icon: 'm', iconSize: 1.4, word: 'métro', legend: 'Métro', badge: 'ring' },
  TRAM: { order: 1, icon: 'tram', iconSize: 0.66, word: 'tram', legend: 'Tramway', badge: 'ring' },
  TRAM_TRAIN: { order: 1, icon: 'tram', iconSize: 0.66, word: 'tram', legend: 'Tramway', badge: 'ring' },
  FUNICULAR: { order: 1, icon: 'tram', iconSize: 0.66, word: 'tram', legend: 'Tramway', badge: 'ring' },
  CABLE: { order: 2, icon: 'câble', iconSize: 0.56, word: 'câble', legend: 'Transport par câble', badge: 'ring' },
  BRT: { order: 3, icon: 'bus', iconSize: 0.82, word: 'bus', legend: 'Bus', badge: 'fill' },
  BUS: { order: 4, icon: 'bus', iconSize: 0.82, word: 'bus', legend: 'Bus', badge: 'fill' },
  NOCTILIEN: { order: 5, icon: 'bus', iconSize: 0.82, word: 'bus', legend: 'Bus de nuit', badge: 'fill' },
  BOAT: { order: 6, icon: 'bateau', iconSize: 0.5, word: 'navette', legend: 'Navette fluviale', badge: 'fill' },
  RER: { order: 7, icon: 'train', iconSize: 0.64, word: 'train', legend: 'Train', badge: 'square' },
  TRAIN: { order: 8, icon: 'train', iconSize: 0.64, word: 'train', legend: 'Train', badge: 'square' },
  TRAIN_RER: { order: 8, icon: 'train', iconSize: 0.64, word: 'train', legend: 'Train', badge: 'square' },
  VELO: { order: 9, icon: 'vélo', iconSize: 0.62, word: 'vélo', legend: 'Vélo', badge: 'fill' },
}

function modeMeta(mode: Mode | null | undefined): ModeMeta {
  return MODE_META[mode ?? 'METRO'] ?? MODE_META.METRO
}

const mainMode = computed<Mode>(() => line.value.mode ?? 'METRO')

/*
 * ---------------------------------------------------------
 * Largeur réelle des caractères (Roboto Condensed Bold, en em)
 * ---------------------------------------------------------
 */
const RC_CHARS = ' !"#$%&\'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[\\]^_`abcdefghijklmnopqrstuvwxyz{|}~àâäéèêëîïôöùûüçÀÂÄÉÈÊËÎÏÔÖÙÛÜÇœŒ’–—«»·'
const RC_WIDTHS = [230, 261, 321, 528, 505, 638, 579, 162, 323, 324, 454, 476, 245, 361, 291, 332, 505, 505, 505, 505, 505, 505, 505, 505, 505, 505, 273, 253, 447, 503, 454, 447, 766, 597, 561, 570, 565, 491, 476, 585, 614, 270, 490, 553, 479, 758, 612, 604, 568, 604, 553, 540, 542, 571, 578, 750, 560, 542, 530, 264, 381, 264, 391, 400, 331, 471, 495, 460, 496, 479, 312, 495, 492, 240, 239, 465, 240, 742, 492, 499, 495, 498, 318, 461, 293, 491, 445, 653, 445, 440, 445, 307, 236, 307, 590, 471, 471, 471, 479, 479, 479, 479, 240, 240, 499, 499, 491, 491, 491, 460, 597, 597, 597, 491, 491, 491, 491, 270, 270, 604, 604, 571, 571, 571, 570, 803, 911, 245, 485, 819, 444, 444, 291]

const RC_TABLE = new Map<string, number>(
  Array.from(RC_CHARS).map((char, index) => [char, (RC_WIDTHS[index] ?? 500) / 1000]),
)

function textWidth(text: string, size: number) {
  let width = 0

  for (const char of text) {
    width += RC_TABLE.get(char) ?? 0.55
  }

  return width * size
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

/*
 * ---------------------------------------------------------
 * Pastilles
 * ---------------------------------------------------------
 */
type ServiceKind = 'TRAIN' | 'AIRPORT' | 'COACH' | 'FUNICULAR'

interface Badge {
  key: string
  text: string
  sub: string | null
  color: string
  textColor: string
  image: string | null
  shape: 'ring' | 'fill' | 'square'
  width: number
}

function badgeShape(mode: Mode, text: string): Badge['shape'] {
  const base = modeMeta(mode).badge

  /* Lignes « Chronostar » et assimilées (C1, C4…) : carré arrondi. */
  if (base === 'fill' && /^[a-z]+\d/i.test(text)) {
    return 'square'
  }

  return base
}

function badgeTextSize(text: string, sub: string | null, shape: Badge['shape']) {
  if (sub) {
    return 0.95
  }

  if (shape === 'square') {
    return 1.22
  }

  if (shape === 'ring' && text.length === 1) {
    return 1.32
  }

  return text.length >= 3 ? 0.98 : 1.22
}

function badgeWidth(text: string, sub: string | null, shape: Badge['shape'], image: string | null) {
  if (image) {
    return BADGE * 1.35
  }

  if (sub) {
    return BADGE
  }

  if (shape === 'square') {
    return Math.max(BADGE, textWidth(text, 1.22) + 0.36)
  }

  return Math.max(BADGE, textWidth(text, badgeTextSize(text, sub, shape)) + 0.5)
}

function makeBadge(
  mode: Mode,
  raw: string,
  color: string,
  image: string | null,
  key: string,
): Badge {
  const express = raw.match(/^(\d+)\s*ex$/i)
  const text = express ? express[1] : raw
  const sub = express ? 'ex' : null
  const shape = badgeShape(mode, text)

  return {
    key,
    text,
    sub,
    color,
    textColor: shape === 'ring' ? color : readableOn(color),
    image,
    shape,
    width: badgeWidth(text, sub, shape, image),
  }
}

function describeIndex(
  mode: Mode,
  index: LineIndex | null,
  fallbackColor: string | null,
  key: string,
): Badge | null {
  if (index === null) {
    return null
  }

  if (isBuiltin(index)) {
    const builtin = findLineByValue(index)
    const color = fallbackColor || builtin?.color || '#7c7c7c'

    return makeBadge(mode, index.$builtinLineIndex.index, color, null, key)
  }

  if (isCustom(index)) {
    const custom = findIndexById(index.$customLineIndex.id)
    const color = fallbackColor || custom?.color || '#7c7c7c'
    const raw = custom
      ? `${custom.prefix ?? ''}${custom.index ?? ''}${custom.suffix ?? ''}`.trim()
      : '?'

    return makeBadge(mode, raw || '•', color, custom?.image ?? null, key)
  }

  return null
}

/*
 * ---------------------------------------------------------
 * Identités des lignes dessinées
 * ---------------------------------------------------------
 */
interface StarIdentity {
  key: string
  mode: Mode
  badge: Badge | null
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

const identities = computed<StarIdentity[]>(() => {
  const list: StarIdentity[] = [
    {
      key: identityKey(mainMode.value, line.value.index),
      mode: mainMode.value,
      badge: describeIndex(mainMode.value, line.value.index, mainColor.value, 'main'),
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
      badge: describeIndex(extra.mode, extra.index, extra.color, extra.id),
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
    const badge = describeIndex(
      transition.lineAfterStopMode,
      index,
      transition.lineAfterStopColor ?? null,
      `t-${stop.id}`,
    )

    list.push({
      key: identityKey(transition.lineAfterStopMode, index),
      mode: transition.lineAfterStopMode,
      badge,
      color: transition.lineAfterStopColor ?? badge?.color ?? mainColor.value,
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
 * Correspondances d'un arrêt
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

interface BadgeRow {
  key: string
  mode: Mode
  lines: Badge[][]
  width: number
  height: number
}

function wrapBadges(badges: Badge[]) {
  const lines: Badge[][] = []
  let current: Badge[] = []
  let width = 0

  for (const badge of badges) {
    const extra = (current.length > 0 ? BADGE_GAP : 0) + badge.width

    if (
      current.length > 0
      && (current.length >= MAX_BADGES_PER_LINE || width + extra > MAX_BADGE_LINE_WIDTH)
    ) {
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

function lineWidth(badges: Badge[]) {
  return badges.reduce((total, badge) => total + badge.width, 0)
    + Math.max(0, badges.length - 1) * BADGE_GAP
}

function makeRow(key: string, mode: Mode, badges: Badge[]): BadgeRow {
  const lines = wrapBadges(badges)

  return {
    key,
    mode,
    lines,
    width: Math.max(0, ...lines.map(lineWidth)),
    height: lines.length * BADGE + Math.max(0, lines.length - 1) * BADGE_LINE_GAP,
  }
}

function stopConnectionRows(stop: Stop): BadgeRow[] {
  const byMode = new Map<Mode, Badge[]>()

  const push = (mode: Mode, badge: Badge) => {
    const list = byMode.get(mode) ?? []
    list.push(badge)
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
        push(mode, makeBadge(mode, '', 'transparent', elementData.customPictogram.image, element.id))
        continue
      }

      const badge = describeIndex(mode, elementData.lineIndex, null, element.id)

      if (badge) {
        push(mode, badge)
      }
    }

    for (const legacy of data.customConnections ?? []) {
      if (legacy.image) {
        push(mode, makeBadge(mode, legacy.label ?? '', 'transparent', legacy.image, legacy.id))
      }
    }
  }

  for (const legacy of stop.$stop.customConnections ?? []) {
    if (legacy.image) {
      push(legacy.mode ?? 'BUS', makeBadge(legacy.mode ?? 'BUS', legacy.label ?? '', 'transparent', legacy.image, legacy.id))
    }
  }

  /* Bus, BHNS et bus de nuit partagent la rangée « bus », comme sur le plan. */
  const merged = new Map<string, { mode: Mode, badges: Badge[] }>()

  for (const [mode, badges] of byMode) {
    const groupKey = modeMeta(mode).icon
    const entry = merged.get(groupKey) ?? { mode, badges: [] }

    entry.badges.push(...badges)
    merged.set(groupKey, entry)
  }

  return [...merged.values()]
    .sort((a, b) => modeMeta(a.mode).order - modeMeta(b.mode).order)
    .map((entry) => {
      const seen = new Set<string>()
      const badges = entry.badges.filter((badge) => {
        const key = badge.image ?? `${badge.text}|${badge.sub}|${badge.color}`

        if (seen.has(key)) {
          return false
        }

        seen.add(key)
        return true
      })

      return makeRow(`${stop.id}-${entry.mode}`, entry.mode, badges)
    })
    .filter(row => row.lines.length > 0)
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
 * Modèle d'étiquette de chaque station
 * ---------------------------------------------------------
 */
type LabelKind = 'pill' | 'compact' | 'card'

interface StopModel {
  key: string
  stop: Stop
  lane: number
  rowIndex: number
  nameLines: string[]
  subtitle: string | null
  kind: LabelKind
  rows: BadgeRow[]
  services: ServiceKind[]
  color: string
  width: number
  height: number
  headerHeight: number
  pillWidth: number
  pillHeight: number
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

function servicesWidth(services: ServiceKind[]) {
  return services.length * BADGE + Math.max(0, services.length - 1) * SERVICE_GAP
}

function buildStopModel(entry: NetStop, rowIndex: number): StopModel {
  const stop = entry.stop
  const rawName = stop.$stop.name?.trim() || t('ui.map_editor.toolbox.untitled_stop')
  const nameLines = rawName.split(/\n+/).map(part => part.trim()).filter(Boolean)
  const subtitle = stop.$stop.subtitle?.trim() || null
  const color = stopLineColor(entry.lane, rowIndex)
  const connectionRows = stopConnectionRows(stop)
  const services = stopServices(stop)
  const terminus = stop.$stop.terminus || endpointIds.value.has(stop.id)

  const railModes = connectionRows.some(row => modeMeta(row.mode).badge !== 'fill')
  const busCount = connectionRows.reduce(
    (total, row) => total + row.lines.reduce((sum, lineBadges) => sum + lineBadges.length, 0),
    0,
  )

  let kind: LabelKind = 'pill'

  if (connectionRows.length > 0 || services.length > 0) {
    kind = railModes || busCount > 4 || (terminus && busCount > 2) || services.length > 2
      ? 'card'
      : 'compact'
  }

  /* Sur une grande carte, la ligne elle-même figure en tête (« m | a »). */
  let rows = connectionRows

  if (kind === 'card') {
    const own = identityForColor(color)

    if (own.badge) {
      const ownMeta = modeMeta(own.mode)
      const sameIcon = rows.find(row => modeMeta(row.mode).icon === ownMeta.icon)
      const ownBadge = { ...own.badge, key: `${stop.id}-own` }

      if (sameIcon) {
        const others = sameIcon.lines.flat().filter(
          badge => !(badge.text === ownBadge.text && sameColor(badge.color, ownBadge.color)),
        )
        rows = rows.map(row =>
          row === sameIcon ? makeRow(row.key, row.mode, [ownBadge, ...others]) : row,
        )
      } else {
        rows = [makeRow(`${stop.id}-own-row`, own.mode, [ownBadge]), ...rows]
          .sort((a, b) => modeMeta(a.mode).order - modeMeta(b.mode).order)
      }
    }
  }

  const pillWidth = Math.max(
    ...nameLines.map(part => textWidth(part, PILL_FONT)),
    subtitle ? textWidth(subtitle, PILL_SUB_FONT) : 0,
  ) + PILL_PAD_X * 2
  const pillHeight = nameLines.length * PILL_FONT * PILL_LH
    + (subtitle ? PILL_SUB_FONT * PILL_LH : 0)
    + PILL_PAD_Y * 2

  let width = pillWidth
  let height = pillHeight
  let headerHeight = 0

  if (kind === 'compact') {
    const rowWidths = rows.map(row => MODE_ICON + COMPACT_ICON_GAP + row.width)
    width = Math.max(pillWidth, ...rowWidths, servicesWidth(services))
    height = pillHeight
      + rows.reduce((total, row) => total + COMPACT_GAP + row.height, 0)
      + (services.length > 0 ? COMPACT_GAP + BADGE : 0)
  } else if (kind === 'card') {
    headerHeight = nameLines.length * HEADER_FONT * HEADER_LH
      + (subtitle ? HEADER_SUB_FONT * 1.1 + 0.05 : 0)
      + HEADER_PAD_Y * 2

    const headerWidth = Math.max(
      ...nameLines.map(part => textWidth(part, HEADER_FONT)),
      subtitle ? textWidth(subtitle, HEADER_SUB_FONT) : 0,
    ) + HEADER_PAD_X * 2

    const contentWidth = Math.max(
      0,
      ...rows.map(row => MODE_ICON + DIVIDER_SPACE + row.width),
    ) + CARD_PAD_X * 2 + CARD_BORDER * 2

    width = Math.max(
      headerWidth,
      contentWidth,
      servicesWidth(services) + CARD_PAD_X * 2 + CARD_BORDER * 2,
      8.5,
    )

    const bodyHeight = CARD_PAD_TOP
      + rows.reduce((total, row, index) => total + row.height + (index > 0 ? CARD_ROW_GAP : 0), 0)
      + (services.length > 0 ? (rows.length > 0 ? CARD_ROW_GAP : 0) + BADGE : 0)
      + CARD_PAD_BOTTOM
      + CARD_BORDER

    height = headerHeight + bodyHeight
  }

  return {
    key: entry.key,
    stop,
    lane: entry.lane,
    rowIndex,
    nameLines,
    subtitle,
    kind,
    rows,
    services,
    color,
    width,
    height,
    headerHeight,
    pillWidth,
    pillHeight,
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
 * Voies : décalage perpendiculaire au tracé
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

const laneOffsets = computed(() => {
  const lanes = visibleLanes.value
  const zeroRank = lanes.includes(0) ? lanes.indexOf(0) : (lanes.length - 1) / 2
  const offsets = new Map<number, number>()

  lanes.forEach((lane, rank) => offsets.set(lane, (rank - zeroRank) * LANE_GAP))

  return offsets
})

function offsetOf(lane: number) {
  return laneOffsets.value.get(lane) ?? 0
}

const maxOffset = computed(() =>
  Math.max(0, ...[...laneOffsets.value.values()].map(value => Math.abs(value))),
)

/*
 * ---------------------------------------------------------
 * Abscisse curviligne de chaque rangée
 * ---------------------------------------------------------
 */
interface RowSpan { start: number, center: number, end: number }

function alongExtent(model: StopModel) {
  /*
   * Encombrement d'une étiquette le long du tracé : les étiquettes sont
   * le plus souvent posées au-dessus / au-dessous d'un tronçon
   * horizontal, c'est donc surtout leur largeur qui compte.
   */
  return model.width * 0.62 + model.height * 0.38
}

const rowSpans = computed(() => {
  const spans = new Map<number, RowSpan>()
  const stopRows = props.rows.filter(item => item.row.stops.length > 0 && item.row.forks.length === 0)
  const stepAfter = new Map<number, number>()

  stopRows.forEach((item, index) => {
    const next = stopRows[index + 1]

    if (!next) {
      return
    }

    const here = Math.max(0, ...(stopsByRow.value.get(item.rowIndex) ?? []).map(alongExtent))
    const there = Math.max(0, ...(stopsByRow.value.get(next.rowIndex) ?? []).map(alongExtent))

    stepAfter.set(
      item.rowIndex,
      Math.min(STEP_MAX, Math.max(STEP_MIN, (here + there) * 0.48 + 1.6)),
    )
  })

  /*
   * s avance de station en station. Une rangée de fourche prend la place
   * d'une partie de l'écart : le tracé diverge entre deux stations.
   */
  let s = 0
  let pending = 0

  for (const item of props.rows) {
    if (item.row.forks.length > 0) {
      const delta = Math.max(
        0,
        ...item.row.forks.map(fork => Math.abs(offsetOf(fork.toLane) - offsetOf(fork.fromLane))),
      )
      /*
       * La fourche commence exactement à la station précédente : aucune
       * coupure entre la voie qui s'arrête et la courbe qui prend le relais.
       */
      const length = Math.max(FORK_MIN, delta * 0.95) + pending * 0.5
      const start = s

      spans.set(item.rowIndex, { start, center: start + length / 2, end: start + length })
      s = start + length
      pending *= 0.5
      continue
    }

    if (item.row.stops.length > 0) {
      const center = s + pending

      spans.set(item.rowIndex, { start: s, center, end: center })
      s = center
      pending = stepAfter.get(item.rowIndex) ?? STEP_MIN
      continue
    }

    spans.set(item.rowIndex, { start: s, center: s, end: s })
  }

  return { spans, length: s }
})

function spanOf(rowIndex: number): RowSpan {
  return rowSpans.value.spans.get(rowIndex) ?? { start: 0, center: 0, end: 0 }
}

/*
 * ---------------------------------------------------------
 * Tracé général (« tortue ») : horizontale, diagonale, verticale,
 * horizontale, aux virages arrondis.
 * ---------------------------------------------------------
 */
interface PathPiece { kind: 'line' | 'arc', length: number, turn: number, radius: number }
interface Pose { x: number, y: number, heading: number }

const pathPieces = computed<PathPiece[]>(() => {
  const total = rowSpans.value.length
  const stopCount = stopModels.value.length
  const radius = Math.max(8, maxOffset.value + 6)
  const q = Math.PI / 4

  const arcs = radius * (q + q + 2 * q)

  if (stopCount <= 6 || total - arcs < total * 0.45) {
    return [{ kind: 'line', length: Math.max(total, 0.001), turn: 0, radius: 0 }]
  }

  const straight = total - arcs

  return [
    { kind: 'line', length: straight * 0.3, turn: 0, radius: 0 },
    { kind: 'arc', length: radius * q, turn: q, radius },
    { kind: 'line', length: straight * 0.15, turn: 0, radius: 0 },
    { kind: 'arc', length: radius * q, turn: q, radius },
    { kind: 'line', length: straight * 0.23, turn: 0, radius: 0 },
    { kind: 'arc', length: radius * 2 * q, turn: -2 * q, radius },
    { kind: 'line', length: straight * 0.32, turn: 0, radius: 0 },
  ]
})

function normalOf(heading: number) {
  return { x: -Math.sin(heading), y: Math.cos(heading) }
}

function poseAt(s: number): Pose {
  let x = 0
  let y = 0
  let heading = 0
  let remaining = Math.max(0, s)
  const pieces = pathPieces.value

  for (let index = 0; index < pieces.length; index++) {
    const piece = pieces[index]
    const isLast = index === pieces.length - 1
    const take = isLast ? remaining : Math.min(remaining, piece.length)

    if (piece.kind === 'line') {
      x += Math.cos(heading) * take
      y += Math.sin(heading) * take
    } else {
      const sign = Math.sign(piece.turn)
      const n0 = normalOf(heading)
      const cx = x + sign * piece.radius * n0.x
      const cy = y + sign * piece.radius * n0.y
      const newHeading = heading + sign * (take / piece.radius)
      const n1 = normalOf(newHeading)

      x = cx - sign * piece.radius * n1.x
      y = cy - sign * piece.radius * n1.y
      heading = newHeading
    }

    remaining -= take

    if (remaining <= 0 && !isLast) {
      break
    }
  }

  return { x, y, heading }
}

interface Point { x: number, y: number }

function pointAt(s: number, offset: number): Point {
  const pose = poseAt(s)
  const normal = normalOf(pose.heading)

  return {
    x: pose.x + normal.x * offset,
    y: pose.y + normal.y * offset,
  }
}

function smoothstep(value: number) {
  const clamped = Math.min(1, Math.max(0, value))
  return clamped * clamped * (3 - 2 * clamped)
}

function sampleConstant(s1: number, s2: number, offset: number) {
  const points: Point[] = []
  const steps = Math.max(1, Math.ceil(Math.abs(s2 - s1) / 0.4))

  for (let step = 0; step <= steps; step++) {
    points.push(pointAt(s1 + ((s2 - s1) * step) / steps, offset))
  }

  return points
}

function sampleTransition(s1: number, s2: number, o1: number, o2: number) {
  const points: Point[] = []
  const steps = Math.max(2, Math.ceil(Math.abs(s2 - s1) / 0.25))

  for (let step = 0; step <= steps; step++) {
    const progress = step / steps
    points.push(pointAt(s1 + (s2 - s1) * progress, o1 + (o2 - o1) * smoothstep(progress)))
  }

  return points
}

/*
 * ---------------------------------------------------------
 * Tracés (en coordonnées « monde »)
 * ---------------------------------------------------------
 */
interface Stroke { key: string, points: Point[], color: string }

function laneStartsFromFork(lane: number, rowIndex: number) {
  return props.allRows[rowIndex - 1]?.forks.some(fork => fork.toLane === lane) ?? false
}

function laneEndsIntoFork(lane: number, rowIndex: number) {
  return props.allRows[rowIndex]?.forks.some(fork => fork.fromLane === lane) ?? false
}

const strokes = computed<Stroke[]>(() => {
  const result: Stroke[] = []

  for (const lane of props.lanes) {
    let current: { s1: number, s2: number, color: string, key: string } | null = null
    const pieces: Array<{ s1: number, s2: number, color: string, key: string }> = []

    for (const item of props.rows) {
      const rowIndex = item.rowIndex

      if (!lane.activeRows.has(rowIndex)) {
        current = null
        continue
      }

      const span = spanOf(rowIndex)
      const starts = !lane.activeRows.has(rowIndex - 1)
      const ends = !lane.activeRows.has(rowIndex + 1)
      const s1 = starts
        ? (laneStartsFromFork(lane.lane, rowIndex) ? span.start : span.center)
        : span.start
      const s2 = ends
        ? (laneEndsIntoFork(lane.lane, rowIndex) ? span.start : span.center)
        : span.end

      if (s2 - s1 < 0.05) {
        current = null
        continue
      }

      const color = laneColorAtRow(lane.lane, rowIndex)

      if (current && sameColor(current.color, color) && Math.abs(current.s2 - s1) < 0.05) {
        current.s2 = s2
        continue
      }

      current = { key: `lane-${lane.lane}-${rowIndex}`, s1, s2, color }
      pieces.push(current)
    }

    for (const piece of pieces) {
      result.push({
        key: piece.key,
        points: sampleConstant(piece.s1, piece.s2, offsetOf(lane.lane)),
        color: piece.color,
      })
    }
  }

  for (const item of props.rows) {
    const span = spanOf(item.rowIndex)

    for (const fork of item.row.forks) {
      result.push({
        key: fork.key,
        points: sampleTransition(span.start, span.end, offsetOf(fork.fromLane), offsetOf(fork.toLane)),
        color: fork.color,
      })
    }
  }

  for (const range of props.localRanges) {
    if (!rowSpans.value.spans.has(range.startRow) || !rowSpans.value.spans.has(range.endRow)) {
      continue
    }

    result.push({
      key: `local-${range.key}`,
      points: sampleConstant(spanOf(range.startRow).center, spanOf(range.endRow).center, offsetOf(range.lane)),
      color: range.color,
    })
  }

  return result
})

/*
 * ---------------------------------------------------------
 * Placement automatique des étiquettes
 * ---------------------------------------------------------
 */
interface Rect { x1: number, y1: number, x2: number, y2: number }
interface Segment { a: Point, b: Point }

interface LabelCandidate {
  rect: Rect
  leader: Segment
  cost: number
  collisions: number
}

interface PlacedLabel {
  model: StopModel
  station: Point
  rect: Rect
  leader: Segment
}

interface Placed {
  labels: PlacedLabel[]
  stations: Array<{ model: StopModel, point: Point }>
  communes: Array<{ key: string, lines: string[], rect: Rect }>
  words: Array<{ key: string, text: string, point: Point, angle: number }>
  legend: Rect
  bounds: Rect
}

function rectsOverlap(a: Rect, b: Rect, margin = 0) {
  return a.x1 - margin < b.x2 && a.x2 + margin > b.x1 && a.y1 - margin < b.y2 && a.y2 + margin > b.y1
}

function rectCircle(rect: Rect, point: Point, radius: number) {
  const dx = Math.max(rect.x1 - point.x, 0, point.x - rect.x2)
  const dy = Math.max(rect.y1 - point.y, 0, point.y - rect.y2)
  return dx * dx + dy * dy < radius * radius
}

function segmentPointDistance(segment: Segment, point: Point) {
  const vx = segment.b.x - segment.a.x
  const vy = segment.b.y - segment.a.y
  const length = vx * vx + vy * vy
  const ratio = length === 0
    ? 0
    : Math.min(1, Math.max(0, ((point.x - segment.a.x) * vx + (point.y - segment.a.y) * vy) / length))
  const px = segment.a.x + vx * ratio
  const py = segment.a.y + vy * ratio
  return Math.hypot(point.x - px, point.y - py)
}

function segmentRect(segment: Segment, rect: Rect) {
  if (
    Math.max(segment.a.x, segment.b.x) < rect.x1
    || Math.min(segment.a.x, segment.b.x) > rect.x2
    || Math.max(segment.a.y, segment.b.y) < rect.y1
    || Math.min(segment.a.y, segment.b.y) > rect.y2
  ) {
    return false
  }

  const steps = Math.max(1, Math.ceil(Math.hypot(segment.b.x - segment.a.x, segment.b.y - segment.a.y) / 0.3))

  for (let step = 0; step <= steps; step++) {
    const x = segment.a.x + ((segment.b.x - segment.a.x) * step) / steps
    const y = segment.a.y + ((segment.b.y - segment.a.y) * step) / steps

    if (x > rect.x1 && x < rect.x2 && y > rect.y1 && y < rect.y2) {
      return true
    }
  }

  return false
}

function segmentsCross(p: Segment, q: Segment) {
  const orient = (a: Point, b: Point, c: Point) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)
  const d1 = orient(q.a, q.b, p.a)
  const d2 = orient(q.a, q.b, p.b)
  const d3 = orient(p.a, p.b, q.a)
  const d4 = orient(p.a, p.b, q.b)
  return d1 * d2 < 0 && d3 * d4 < 0
}

/* Grille d'indexation des points du tracé (accélère les tests). */
const CELL = 4

function cellKey(cx: number, cy: number) {
  return `${cx}:${cy}`
}

function buildGrid(points: Point[]) {
  const grid = new Map<string, Point[]>()

  for (const point of points) {
    const key = cellKey(Math.floor(point.x / CELL), Math.floor(point.y / CELL))
    const list = grid.get(key) ?? []
    list.push(point)
    grid.set(key, list)
  }

  return grid
}

function gridQuery(grid: Map<string, Point[]>, rect: Rect) {
  const found: Point[] = []

  for (let cx = Math.floor(rect.x1 / CELL); cx <= Math.floor(rect.x2 / CELL); cx++) {
    for (let cy = Math.floor(rect.y1 / CELL); cy <= Math.floor(rect.y2 / CELL); cy++) {
      const list = grid.get(cellKey(cx, cy))

      if (list) {
        found.push(...list)
      }
    }
  }

  return found
}

function inflate(rect: Rect, amount: number): Rect {
  return { x1: rect.x1 - amount, y1: rect.y1 - amount, x2: rect.x2 + amount, y2: rect.y2 + amount }
}

function union(a: Rect, b: Rect): Rect {
  return {
    x1: Math.min(a.x1, b.x1),
    y1: Math.min(a.y1, b.y1),
    x2: Math.max(a.x2, b.x2),
    y2: Math.max(a.y2, b.y2),
  }
}

/*
 * ---------------------------------------------------------
 * Légende
 * ---------------------------------------------------------
 */
const LEGEND_ROW = 1.95
const LEGEND_FONT = 1.12
const LEGEND_SAMPLE = 4.2

const lineLegendText = computed(() => {
  const identity = identities.value[0]
  const meta = modeMeta(identity?.mode)
  const index = identity?.badge?.text
  return `Ligne et station de ${meta.legend.toLowerCase()}${index ? ` ${index}` : ''}`
})

const SERVICE_TEXT: Record<ServiceKind, string> = {
  TRAIN: 'Gare ferroviaire',
  AIRPORT: 'Aéroport',
  COACH: 'Car / gare routière',
  FUNICULAR: 'Funiculaire',
}

const legendModes = computed(() => {
  const modes = new Map<string, Mode>()

  for (const model of stopModels.value) {
    for (const row of model.rows) {
      const icon = modeMeta(row.mode).icon

      if (!modes.has(icon)) {
        modes.set(icon, row.mode)
      }
    }
  }

  return [...modes.values()].sort((a, b) => modeMeta(a).order - modeMeta(b).order)
})

const legendServices = computed(() => {
  const kinds = new Set<ServiceKind>()
  stopModels.value.forEach(model => model.services.forEach(kind => kinds.add(kind)))

  return (['TRAIN', 'AIRPORT', 'COACH', 'FUNICULAR'] as ServiceKind[]).filter(kind => kinds.has(kind))
})

const legendBox = computed(() => {
  const texts = [
    ...legendModes.value.map(mode => modeMeta(mode).legend),
    ...legendServices.value.map(kind => SERVICE_TEXT[kind]),
  ]
  const textW = Math.max(
    textWidth(lineLegendText.value, LEGEND_FONT) + 0.8,
    ...texts.map(text => textWidth(text, LEGEND_FONT) * 1.03),
  )
  const rows = 1 + texts.length

  return {
    w: LEGEND_SAMPLE + 0.9 + textW + 1.6,
    h: rows * LEGEND_ROW + (texts.length > 0 ? 0.5 : 0) + 1,
  }
})

/* Séparations de communes : nom affiché près du premier arrêt qui suit. */
interface CommuneMark { key: string, name: string, stopId: string }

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

        if (!name) {
          return
        }

        const next = children.slice(index + 1).find(isStop)
          ?? children.slice(0, index).reverse().find(isStop)

        if (next) {
          into.push({ key: child.id, name, stopId: next.id })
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

const communeMarks = computed(() => {
  const marks: CommuneMark[] = []
  line.value.topology.forEach(section => collectCommunes(section, marks))

  const seen = new Set<string>()

  return marks.filter((mark) => {
    if (seen.has(mark.name)) {
      return false
    }

    seen.add(mark.name)
    return true
  })
})

function communeLines(name: string) {
  const upper = name.toUpperCase()

  if (upper.length <= 14 || !upper.includes('-')) {
    return [upper]
  }

  /* Coupe au tiret le plus proche du milieu, comme « SAINT-JACQUES- / DE-LA-LANDE ». */
  const middle = upper.length / 2
  let best = -1

  for (let index = 0; index < upper.length; index++) {
    if (upper[index] === '-' && (best < 0 || Math.abs(index - middle) < Math.abs(best - middle))) {
      best = index
    }
  }

  return [upper.slice(0, best + 1), upper.slice(best + 1)]
}

const COMMUNE_FONT = 1.5

/* Mot écrit dans le tracé (« métro ») */
const WORD_FONT = 0.92

const placement = computed<Placed>(() => {
  const strokeList = strokes.value
  const linePoints = strokeList.flatMap(stroke => stroke.points)
  const lineGrid = buildGrid(linePoints)

  const stations = stopModels.value.map(model => ({
    model,
    point: pointAt(spanOf(model.rowIndex).center, offsetOf(model.lane)),
    heading: poseAt(spanOf(model.rowIndex).center).heading,
  }))

  let lineBounds: Rect = { x1: 0, y1: 0, x2: 1, y2: 1 }

  if (linePoints.length > 0 || stations.length > 0) {
    const xs = [...linePoints.map(point => point.x), ...stations.map(item => item.point.x)]
    const ys = [...linePoints.map(point => point.y), ...stations.map(item => item.point.y)]
    lineBounds = { x1: Math.min(...xs), y1: Math.min(...ys), x2: Math.max(...xs), y2: Math.max(...ys) }
  }

  const softBounds = inflate(lineBounds, 7)

  const placedRects: Rect[] = []
  const placedLeaders: Segment[] = []
  const labels: PlacedLabel[] = []

  function collisionScore(rect: Rect, leader: Segment | null, ownStation: Point | null) {
    let score = 0
    const inflated = inflate(rect, BOX_CLEARANCE)

    for (const other of placedRects) {
      if (rectsOverlap(inflated, other)) {
        score += 1
      }
    }

    for (const station of stations) {
      if (rectCircle(rect, station.point, MARKER_CLEARANCE)) {
        score += 1
      }
    }

    for (const point of gridQuery(lineGrid, inflate(rect, LINE_CLEARANCE + 0.1))) {
      if (rectCircle(rect, point, LINE_CLEARANCE)) {
        score += 1
        break
      }
    }

    for (const other of placedLeaders) {
      if (segmentRect(other, inflate(rect, 0.15))) {
        score += 1
      }
    }

    if (leader && ownStation) {
      for (const other of placedRects) {
        if (segmentRect(leader, other)) {
          score += 1
        }
      }

      for (const other of placedLeaders) {
        if (segmentsCross(leader, other)) {
          score += 1
        }
      }

      for (const station of stations) {
        if (
          Math.hypot(station.point.x - ownStation.x, station.point.y - ownStation.y) > 0.01
          && segmentPointDistance(leader, station.point) < MARKER_R + 0.15
        ) {
          score += 1
        }
      }

      const leaderRect: Rect = {
        x1: Math.min(leader.a.x, leader.b.x) - 1,
        y1: Math.min(leader.a.y, leader.b.y) - 1,
        x2: Math.max(leader.a.x, leader.b.x) + 1,
        y2: Math.max(leader.a.y, leader.b.y) + 1,
      }

      for (const point of gridQuery(lineGrid, leaderRect)) {
        if (
          Math.hypot(point.x - ownStation.x, point.y - ownStation.y) > MARKER_R + 0.9
          && segmentPointDistance(leader, point) < 0.62
        ) {
          score += 1
          break
        }
      }
    }

    return score
  }

  function outsidePenalty(rect: Rect) {
    return Math.max(0, softBounds.x1 - rect.x1)
      + Math.max(0, rect.x2 - softBounds.x2)
      + Math.max(0, softBounds.y1 - rect.y1)
      + Math.max(0, rect.y2 - softBounds.y2)
  }

  const DIRECTIONS = [
    { x: 0, y: -1 },
    { x: 0, y: 1 },
    { x: 1, y: 0 },
    { x: -1, y: 0 },
  ]

  /* Les grandes cartes d'abord : elles ont le plus besoin de place. */
  const order = [...stations].sort((a, b) =>
    b.model.width * b.model.height - a.model.width * a.model.height,
  )

  for (const station of order) {
    const { model, point, heading } = station
    const tangent = { x: Math.cos(heading), y: Math.sin(heading) }
    const w = model.width
    const hgt = model.height
    let best = null as LabelCandidate | null

    for (const length of LEADER_LENGTHS) {
      for (const direction of DIRECTIONS) {
        const alignment = Math.abs(direction.x * tangent.x + direction.y * tangent.y)

        if (alignment > 0.8) {
          continue
        }

        const lateral = direction.x === 0 ? w : hgt
        const reach = Math.max(0, lateral / 2 - 0.8)
        const shifts = [0, reach * 0.55, -reach * 0.55, reach, -reach]

        for (const shift of shifts) {
          const start = { x: point.x + direction.x * MARKER_R, y: point.y + direction.y * MARKER_R }
          const end = { x: point.x + direction.x * (MARKER_R + length), y: point.y + direction.y * (MARKER_R + length) }
          let rect: Rect

          if (direction.y === -1) {
            rect = { x1: end.x - w / 2 + shift, x2: end.x + w / 2 + shift, y1: end.y - hgt, y2: end.y }
          } else if (direction.y === 1) {
            rect = { x1: end.x - w / 2 + shift, x2: end.x + w / 2 + shift, y1: end.y, y2: end.y + hgt }
          } else if (direction.x === 1) {
            rect = { x1: end.x, x2: end.x + w, y1: end.y - hgt / 2 + shift, y2: end.y + hgt / 2 + shift }
          } else {
            rect = { x1: end.x - w, x2: end.x, y1: end.y - hgt / 2 + shift, y2: end.y + hgt / 2 + shift }
          }

          const leader = { a: start, b: end }
          const collisions = collisionScore(rect, leader, point)
          const cost = collisions * 1000
            + length
            + Math.abs(shift) * 0.22
            + outsidePenalty(rect) * 0.7
            + alignment * 2

          if (!best || cost < best.cost) {
            best = { rect, leader, cost, collisions }
          }
        }
      }

      /* Le trait le plus court sans chevauchement l'emporte. */
      if (best && best.collisions === 0) {
        break
      }
    }

    if (best) {
      placedRects.push(best.rect)
      placedLeaders.push(best.leader)
      labels.push({ model, station: point, rect: best.rect, leader: best.leader })
    }
  }

  /* Noms de communes */
  const communes: Placed['communes'] = []

  for (const mark of communeMarks.value) {
    const station = stations.find(item => item.model.stop.id === mark.stopId)

    if (!station) {
      continue
    }

    const lines = communeLines(mark.name)
    const w = Math.max(...lines.map(part => textWidth(part, COMMUNE_FONT) * 1.06)) + 0.4
    const hgt = lines.length * COMMUNE_FONT * 1.08
    let best: { rect: Rect, cost: number } | null = null

    for (const distance of [7, 10, 14, 19, 25]) {
      for (let step = 0; step < 12; step++) {
        const angle = (step / 12) * Math.PI * 2
        const cx = station.point.x + Math.cos(angle) * distance
        const cy = station.point.y + Math.sin(angle) * distance
        const rect = { x1: cx - w / 2, x2: cx + w / 2, y1: cy - hgt / 2, y2: cy + hgt / 2 }
        const cost = collisionScore(rect, null, null) * 1000 + distance + outsidePenalty(rect) * 2

        if (!best || cost < best.cost) {
          best = { rect, cost }
        }
      }

      if (best && best.cost < 1000) {
        break
      }
    }

    if (best && best.cost < 1000) {
      placedRects.push(best.rect)
      communes.push({ key: mark.key, lines, rect: best.rect })
    }
  }

  /* Mot « métro » écrit dans le tracé, entre deux stations éloignées */
  const words: Placed['words'] = []
  const word = modeMeta(mainMode.value).word
  const wordLength = textWidth(word, WORD_FONT) + 0.6

  for (const lane of visibleLanes.value) {
    const laneStations = stations
      .filter(item => item.model.lane === lane)
      .sort((a, b) => a.model.rowIndex - b.model.rowIndex)
    let lastIndex = -10

    for (let index = 0; index < laneStations.length - 1; index++) {
      const a = laneStations[index]
      const b = laneStations[index + 1]
      const s1 = spanOf(a.model.rowIndex).center
      const s2 = spanOf(b.model.rowIndex).center

      if (index - lastIndex < 3 || s2 - s1 < wordLength + MARKER_R * 2 + 1.2) {
        continue
      }

      let continuous = true

      for (let row = a.model.rowIndex; row <= b.model.rowIndex; row++) {
        const laneData = props.lanes.find(item => item.lane === lane)

        if (!laneData?.activeRows.has(row) || props.allRows[row]?.forks.length) {
          continuous = false
          break
        }
      }

      if (!continuous) {
        continue
      }

      const middle = (s1 + s2) / 2
      const pose = poseAt(middle)
      let angle = (pose.heading * 180) / Math.PI

      if (angle > 90) {
        angle -= 180
      }

      if (angle < -90) {
        angle += 180
      }

      words.push({
        key: `word-${lane}-${a.model.key}`,
        text: word,
        point: pointAt(middle, offsetOf(lane)),
        angle,
      })
      lastIndex = index
    }
  }

  /* Légende : un coin libre, sinon sous le plan */
  let content = lineBounds

  for (const rect of placedRects) {
    content = union(content, rect)
  }

  const legendSize = legendBox.value
  const corners = [
    { x: content.x2 - legendSize.w, y: content.y2 - legendSize.h },
    { x: content.x2 - legendSize.w, y: content.y1 },
    { x: content.x1, y: content.y2 - legendSize.h },
    { x: content.x1, y: content.y1 },
  ]
  let legend: Rect | null = null

  for (const corner of corners) {
    const rect = { x1: corner.x, y1: corner.y, x2: corner.x + legendSize.w, y2: corner.y + legendSize.h }

    if (collisionScore(inflate(rect, 0.6), null, null) === 0) {
      legend = rect
      break
    }
  }

  if (!legend) {
    legend = {
      x1: content.x2 - legendSize.w,
      y1: content.y2 + 2.2,
      x2: content.x2,
      y2: content.y2 + 2.2 + legendSize.h,
    }
  }

  const bounds = inflate(union(content, legend), MARGIN)

  /* Crédit sous la légende / en bas à gauche */
  bounds.y2 += 1.4

  return {
    labels,
    stations: stations.map(({ model, point }) => ({ model, point })),
    communes,
    words,
    legend,
    bounds,
  }
})

/*
 * ---------------------------------------------------------
 * Dimensions finales (origine en haut à gauche)
 * ---------------------------------------------------------
 */
const MIN_W = 40
const MIN_H = 26

const frame = computed(() => {
  const bounds = placement.value.bounds
  const width = Math.max(MIN_W, bounds.x2 - bounds.x1)
  const height = Math.max(MIN_H, bounds.y2 - bounds.y1)

  return {
    width,
    height,
    ox: -bounds.x1 + (width - (bounds.x2 - bounds.x1)) / 2,
    oy: -bounds.y1 + (height - (bounds.y2 - bounds.y1)) / 2,
  }
})

function sx(x: number) {
  return x + frame.value.ox
}

function sy(y: number) {
  return y + frame.value.oy
}

function pathD(points: Point[]) {
  return points
    .map((point, index) => `${index === 0 ? 'M' : 'L'} ${sx(point.x).toFixed(3)} ${sy(point.y).toFixed(3)}`)
    .join(' ')
}

/*
 * ---------------------------------------------------------
 * Fond de ville généré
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

  return (hash ^ 0x5741) >>> 0
})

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

function blob(cx: number, cy: number, radius: number, random: () => number) {
  const points: Point[] = []
  const count = 7

  for (let index = 0; index < count; index++) {
    const angle = (index / count) * Math.PI * 2
    const r = radius * (0.65 + random() * 0.55)
    points.push({ x: cx + Math.cos(angle) * r, y: cy + Math.sin(angle) * r * 0.8 })
  }

  return smoothPath(points, true)
}

function wander(
  random: () => number,
  start: Point,
  heading: number,
  step: [number, number],
  drift: number,
  limit: Rect,
  maxSteps: number,
) {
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

function edgeStart(random: () => number, width: number, height: number) {
  const side = Math.floor(random() * 4)

  if (side === 0) {
    return { point: { x: -2, y: random() * height }, heading: (random() - 0.5) * 1.1 }
  }

  if (side === 1) {
    return { point: { x: width + 2, y: random() * height }, heading: Math.PI + (random() - 0.5) * 1.1 }
  }

  if (side === 2) {
    return { point: { x: random() * width, y: -2 }, heading: Math.PI / 2 + (random() - 0.5) * 1.1 }
  }

  return { point: { x: random() * width, y: height + 2 }, heading: -Math.PI / 2 + (random() - 0.5) * 1.1 }
}

const cityBackground = computed(() => {
  const { width, height } = frame.value
  const random = seededRandom(projectSeed.value)
  const between = (min: number, max: number) => min + random() * (max - min)
  const limit: Rect = { x1: -4, y1: -4, x2: width + 4, y2: height + 4 }
  const area = width * height

  /* Parcs */
  const parks: string[] = []

  for (let index = 0; index < Math.max(2, Math.round(area / 900)); index++) {
    parks.push(blob(between(0, width), between(0, height), between(2.2, 5.5), random))
  }

  /* Cours d'eau : une rivière qui traverse, quelques plans d'eau */
  const riverStart = edgeStart(random, width, height)
  const river = smoothPath(wander(random, riverStart.point, riverStart.heading, [2.2, 3.6], 0.42, limit, 120))
  const lakes: string[] = []

  for (let index = 0; index < Math.max(1, Math.round(area / 2600)); index++) {
    lakes.push(blob(between(0, width), between(0, height), between(0.9, 2), random))
  }

  /* Petites rues en îlots */
  const minor: string[] = []
  const districts = Math.max(8, Math.round(area / 140))

  for (let index = 0; index < districts; index++) {
    const cx = between(0, width)
    const cy = between(0, height)
    const radius = between(2.4, 5.2)
    const angle = between(0, Math.PI)
    const spacing = between(1.15, 1.9)
    const dx = Math.cos(angle)
    const dy = Math.sin(angle)

    for (const [ux, uy, vx, vy] of [[dx, dy, -dy, dx], [-dy, dx, dx, dy]]) {
      for (let offset = -radius; offset <= radius; offset += spacing * between(0.8, 1.25)) {
        const half = Math.sqrt(Math.max(0, radius * radius - offset * offset))

        if (half < 0.7 || random() < 0.25) {
          continue
        }

        const ox = cx + vx * offset
        const oy = cy + vy * offset
        const from = -half * between(0.35, 1)
        const to = half * between(0.35, 1)

        minor.push(
          `M ${(ox + ux * from).toFixed(2)} ${(oy + uy * from).toFixed(2)} `
          + `L ${(ox + ux * to).toFixed(2)} ${(oy + uy * to).toFixed(2)}`,
        )
      }
    }
  }

  /* Rues sinueuses */
  for (let index = 0; index < Math.max(20, Math.round(area / 38)); index++) {
    minor.push(smoothPath(wander(
      random,
      { x: between(0, width), y: between(0, height) },
      between(0, Math.PI * 2),
      [0.9, 2.2],
      0.6,
      limit,
      Math.round(between(2, 7)),
    )))
  }

  /* Grands axes qui traversent la ville */
  const major: string[] = []

  for (let index = 0; index < Math.max(5, Math.round((width + height) / 14)); index++) {
    const start = edgeStart(random, width, height)
    major.push(smoothPath(wander(random, start.point, start.heading, [3, 5.2], 0.22, limit, 60)))
  }

  /* Voies ferrées */
  const rails: string[] = []

  for (let index = 0; index < Math.max(1, Math.round((width + height) / 90)); index++) {
    const start = edgeStart(random, width, height)
    rails.push(smoothPath(wander(random, start.point, start.heading, [3.5, 5.5], 0.1, limit, 60)))
  }

  /* Terrains de sport */
  const fields: Array<{ x: number, y: number, angle: number }> = []

  for (let index = 0; index < Math.max(1, Math.round(area / 1600)); index++) {
    fields.push({ x: between(1, width - 1), y: between(1, height - 1), angle: between(0, 180) })
  }

  return { parks, river, lakes, minor: minor.join(' '), major: major.join(' '), rails, fields }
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

const StarBadge: FunctionalComponent<{ badge: Badge }> = (badgeProps) => {
  const { badge } = badgeProps

  if (badge.image) {
    return h('img', {
      class: 'star-badge-image',
      src: badge.image,
      alt: badge.text,
      style: { width: `${badge.width}em` },
    })
  }

  const size = badgeTextSize(badge.text, badge.sub, badge.shape)

  return h('span', {
    class: ['star-badge', `is-${badge.shape}`, { 'has-sub': badge.sub }],
    style: {
      width: `${badge.width}em`,
      background: badge.shape === 'ring' ? '#ffffff' : badge.color,
      borderColor: badge.shape === 'ring' ? badge.color : 'transparent',
      color: badge.textColor,
    },
  }, [
    h('span', { class: 'star-badge-text', style: { fontSize: `${size}em` } }, badge.text),
    badge.sub ? h('span', { class: 'star-badge-sub' }, badge.sub) : null,
  ])
}

const StarModeIcon: FunctionalComponent<{ mode: Mode }> = (iconProps) => {
  const meta = modeMeta(iconProps.mode)

  return h('span', { class: ['star-mode', { 'is-metro': meta.icon === 'm' }] }, [
    h('span', { style: { fontSize: `${meta.iconSize}em` } }, meta.icon),
  ])
}

const StarService: FunctionalComponent<{ kind: ServiceKind }> = (serviceProps) => {
  const { kind } = serviceProps

  return h('span', { class: ['star-service', `is-${kind.toLowerCase()}`] }, [
    h('svg', { 'viewBox': '0 0 24 24', 'aria-hidden': 'true' }, [
      h('path', { d: ICON_PATHS[kind] }),
    ]),
  ])
}

function labelStyle(label: PlacedLabel) {
  return {
    left: `${sx(label.rect.x1)}em`,
    top: `${sy(label.rect.y1)}em`,
    width: `${label.rect.x2 - label.rect.x1}em`,
    height: `${label.rect.y2 - label.rect.y1}em`,
  }
}

/* Une étiquette placée à gauche de sa station s'aligne à droite. */
function alignOf(label: PlacedLabel) {
  if (label.rect.x2 <= label.station.x - MARKER_R) {
    return 'end'
  }

  if (label.rect.x1 >= label.station.x + MARKER_R) {
    return 'start'
  }

  return 'center'
}

function isFutureOrClosed(model: StopModel) {
  return model.stop.$stop.future || model.stop.$stop.closed
}
</script>

<template>
  <div
    class="star-plan"
    :style="{
      'width': `${frame.width}em`,
      'height': `${frame.height}em`,
      '--star-navy': NAVY,
      '--star-ink': INK,
      '--star-commune': COMMUNE,
      '--star-train': TRAIN_GREY,
    }"
  >
    <svg
      class="star-svg"
      :viewBox="`0 0 ${frame.width} ${frame.height}`"
      :width="`${frame.width}em`"
      :height="`${frame.height}em`"
      aria-hidden="true"
    >
      <!-- Fond de ville -->
      <rect
        x="0"
        y="0"
        :width="frame.width"
        :height="frame.height"
        fill="#ffffff"
      />

      <path
        v-for="(park, index) in cityBackground.parks"
        :key="`park-${index}`"
        :d="park"
        :fill="PARK"
      />

      <path
        :d="cityBackground.river"
        fill="none"
        :stroke="WATER"
        stroke-width="0.55"
        stroke-linecap="round"
      />

      <path
        v-for="(lake, index) in cityBackground.lakes"
        :key="`lake-${index}`"
        :d="lake"
        :fill="WATER"
      />

      <g
        fill="none"
        stroke-linecap="round"
        stroke-linejoin="round"
      >
        <path
          :d="cityBackground.minor"
          :stroke="ROAD_MINOR"
          stroke-width="0.15"
        />
        <path
          :d="cityBackground.major"
          :stroke="ROAD"
          stroke-width="0.4"
        />
      </g>

      <g fill="none">
        <template
          v-for="(rail, index) in cityBackground.rails"
          :key="`rail-${index}`"
        >
          <path
            :d="rail"
            :stroke="RAIL"
            stroke-width="0.3"
          />
          <path
            :d="rail"
            stroke="#ffffff"
            stroke-width="0.13"
            stroke-dasharray="0.55 0.55"
          />
        </template>
      </g>

      <g
        v-for="(field, index) in cityBackground.fields"
        :key="`field-${index}`"
        :transform="`translate(${field.x} ${field.y}) rotate(${field.angle})`"
      >
        <rect
          x="-1.35"
          y="-0.85"
          width="2.7"
          height="1.7"
          rx="0.85"
          :fill="FIELD"
        />
        <path
          d="M 0 -0.6 L 0 0.6 M -0.9 -0.5 L 0.9 -0.5 L 0.9 0.5 L -0.9 0.5 Z"
          fill="none"
          stroke="#ffffff"
          stroke-width="0.07"
        />
      </g>

      <!-- Tracé : bordure noire puis couleur de ligne -->
      <g
        fill="none"
        stroke-linecap="butt"
        stroke-linejoin="round"
      >
        <path
          v-for="stroke in strokes"
          :key="`outline-${stroke.key}`"
          :d="pathD(stroke.points)"
          :stroke="INK"
          :stroke-width="1 + OUTLINE * 2"
        />
        <path
          v-for="stroke in strokes"
          :key="`color-${stroke.key}`"
          :d="pathD(stroke.points)"
          :stroke="stroke.color"
          stroke-width="1"
        />
      </g>

      <!-- Traits vers les étiquettes -->
      <line
        v-for="label in placement.labels"
        :key="`leader-${label.model.key}`"
        :x1="sx(label.leader.a.x)"
        :y1="sy(label.leader.a.y)"
        :x2="sx(label.leader.b.x)"
        :y2="sy(label.leader.b.y)"
        :stroke="INK"
        :stroke-width="LEADER_W"
      />

      <!-- Stations -->
      <g
        v-for="station in placement.stations"
        :key="`marker-${station.model.key}`"
      >
        <circle
          :cx="sx(station.point.x)"
          :cy="sy(station.point.y)"
          :r="MARKER_R - MARKER_STROKE / 2"
          fill="#ffffff"
          :stroke="INK"
          :stroke-width="MARKER_STROKE"
        />
        <circle
          :cx="sx(station.point.x)"
          :cy="sy(station.point.y)"
          :r="MARKER_CORE_R"
          :fill="isFutureOrClosed(station.model) ? '#c8c8c8' : station.model.color"
        />
      </g>
    </svg>

    <!-- Mot écrit dans le tracé -->
    <div
      v-for="item in placement.words"
      :key="item.key"
      class="star-word"
      :style="{
        left: `${sx(item.point.x)}em`,
        top: `${sy(item.point.y)}em`,
        transform: `translate(-50%, -50%) rotate(${item.angle}deg)`,
      }"
    >
      <span>{{ item.text }}</span>
    </div>

    <!-- Communes -->
    <div
      v-for="commune in placement.communes"
      :key="commune.key"
      class="star-commune"
      :style="{
        left: `${sx(commune.rect.x1)}em`,
        top: `${sy(commune.rect.y1)}em`,
        width: `${commune.rect.x2 - commune.rect.x1}em`,
      }"
    >
      <span
        v-for="(part, index) in commune.lines"
        :key="`part-${index}`"
      >{{ part }}</span>
    </div>

    <!-- Étiquettes des stations -->
    <div
      v-for="label in placement.labels"
      :key="`label-${label.model.key}`"
      class="star-label"
      :class="[
        `is-${label.model.kind}`,
        `align-${alignOf(label)}`,
        {
          'is-future': label.model.stop.$stop.future,
          'is-closed': label.model.stop.$stop.closed,
        },
      ]"
      :style="labelStyle(label)"
    >
      <!-- Bandeau simple / bandeau + pastilles -->
      <template v-if="label.model.kind !== 'card'">
        <div
          class="star-pill"
          :style="{ width: `${label.model.pillWidth}em`, height: `${label.model.pillHeight}em` }"
        >
          <span
            v-for="(part, index) in label.model.nameLines"
            :key="`name-${index}`"
            class="star-pill-line"
          >{{ part }}</span>
          <span
            v-if="label.model.subtitle"
            class="star-pill-line is-sub"
          >{{ label.model.subtitle }}</span>
        </div>

        <div
          v-for="row in label.model.rows"
          :key="row.key"
          class="star-compact-row"
        >
          <StarModeIcon :mode="row.mode" />
          <div class="star-badge-lines">
            <div
              v-for="(badges, index) in row.lines"
              :key="`line-${index}`"
              class="star-badge-line"
            >
              <StarBadge
                v-for="badge in badges"
                :key="badge.key"
                :badge="badge"
              />
            </div>
          </div>
        </div>

        <div
          v-if="label.model.services.length > 0"
          class="star-services"
        >
          <StarService
            v-for="kind in label.model.services"
            :key="kind"
            :kind="kind"
          />
        </div>
      </template>

      <!-- Grande carte -->
      <template v-else>
        <div
          class="star-card-header"
          :style="{ height: `${label.model.headerHeight}em` }"
        >
          <span
            v-for="(part, index) in label.model.nameLines"
            :key="`name-${index}`"
            class="star-card-title"
          >{{ part }}</span>
          <span
            v-if="label.model.subtitle"
            class="star-card-sub"
          >{{ label.model.subtitle }}</span>
        </div>

        <div class="star-card-body">
          <div
            v-for="row in label.model.rows"
            :key="row.key"
            class="star-card-row"
          >
            <StarModeIcon :mode="row.mode" />
            <span class="star-divider" />
            <div class="star-badge-lines">
              <div
                v-for="(badges, index) in row.lines"
                :key="`line-${index}`"
                class="star-badge-line"
              >
                <StarBadge
                  v-for="badge in badges"
                  :key="badge.key"
                  :badge="badge"
                />
              </div>
            </div>
          </div>

          <div
            v-if="label.model.services.length > 0"
            class="star-services is-card"
          >
            <StarService
              v-for="kind in label.model.services"
              :key="kind"
              :kind="kind"
            />
          </div>
        </div>
      </template>
    </div>

    <!-- Légende -->
    <div
      class="star-legend"
      :style="{
        left: `${sx(placement.legend.x1)}em`,
        top: `${sy(placement.legend.y1)}em`,
        width: `${placement.legend.x2 - placement.legend.x1}em`,
        height: `${placement.legend.y2 - placement.legend.y1}em`,
      }"
    >
      <div class="star-legend-row">
        <svg
          class="star-legend-sample"
          viewBox="0 0 4.2 1.95"
          aria-hidden="true"
        >
          <path
            d="M 0 0.975 L 4.2 0.975"
            :stroke="INK"
            :stroke-width="1 + OUTLINE * 2"
          />
          <path
            d="M 0 0.975 L 4.2 0.975"
            :stroke="mainColor"
            stroke-width="1"
          />
          <circle
            cx="2.1"
            cy="0.975"
            :r="MARKER_R - MARKER_STROKE / 2"
            fill="#ffffff"
            :stroke="INK"
            :stroke-width="MARKER_STROKE"
          />
          <circle
            cx="2.1"
            cy="0.975"
            :r="MARKER_CORE_R"
            :fill="mainColor"
          />
        </svg>

        <span class="star-legend-pill">
          <span>{{ lineLegendText }}</span>
        </span>
      </div>

      <div
        v-if="legendModes.length > 0 || legendServices.length > 0"
        class="star-legend-rule"
      />

      <div
        v-for="mode in legendModes"
        :key="`legend-mode-${mode}`"
        class="star-legend-row"
      >
        <span class="star-legend-icon">
          <StarModeIcon :mode="mode" />
        </span>
        <span class="star-legend-text">{{ modeMeta(mode).legend }}</span>
      </div>

      <div
        v-for="kind in legendServices"
        :key="`legend-service-${kind}`"
        class="star-legend-row"
      >
        <span class="star-legend-icon">
          <StarService :kind="kind" />
        </span>
        <span class="star-legend-text">{{ SERVICE_TEXT[kind] }}</span>
      </div>
    </div>

    <div class="star-credit">
      <span>{{ signature }} · Inspiré des plans de ligne STAR — document non officiel</span>
    </div>
  </div>
</template>

<style>
/*
 * Roboto Condensed (licence SIL OFL 1.1) : police libre proche de
 * l'Helvetica Neue Condensed des plans STAR.
 */
@font-face {
  font-family: 'CLU STAR Condensed';
  src: url('~/assets/fonts/RobotoCondensed-Regular.woff2') format('woff2');
  font-weight: 400;
  font-style: normal;
  font-display: block;
}

@font-face {
  font-family: 'CLU STAR Condensed';
  src: url('~/assets/fonts/RobotoCondensed-Medium.woff2') format('woff2');
  font-weight: 500;
  font-style: normal;
  font-display: block;
}

@font-face {
  font-family: 'CLU STAR Condensed';
  src: url('~/assets/fonts/RobotoCondensed-Bold.woff2') format('woff2');
  font-weight: 700;
  font-style: normal;
  font-display: block;
}

@font-face {
  font-family: 'CLU STAR Condensed';
  src: url('~/assets/fonts/RobotoCondensed-BoldItalic.woff2') format('woff2');
  font-weight: 700;
  font-style: italic;
  font-display: block;
}
</style>

<style scoped lang="scss">
/*
 * Tous les éléments positionnés gardent la taille de base (1em = largeur
 * du tracé) : seules les balises de texte changent de taille.
 */
.star-plan {
  font-size: 15px;
  font-family: 'CLU STAR Condensed', 'Roboto Condensed', 'Helvetica Neue', sans-serif;

  position: relative;

  overflow: hidden;

  background: #ffffff;
  color: var(--star-ink);

  line-height: 1;
  text-align: left;

  user-select: none;
  -webkit-font-smoothing: antialiased;
}

.star-svg {
  position: absolute;
  top: 0;
  left: 0;

  display: block;
}

/* ===================== MOT DANS LE TRACÉ ===================== */

.star-word {
  position: absolute;
  z-index: 2;

  white-space: nowrap;
  pointer-events: none;

  span {
    display: block;

    color: #ffffff;

    font-size: .92em;
    font-weight: 700;
    line-height: 1;

    transform: translateY(-.03em);
  }
}

/* ===================== COMMUNES ===================== */

.star-commune {
  position: absolute;
  z-index: 1;

  display: flex;
  flex-direction: column;
  align-items: center;

  span {
    color: var(--star-commune);

    font-size: 1.5em;
    font-weight: 500;
    line-height: 1.08;
    letter-spacing: .04em;
    white-space: nowrap;
  }
}

/* ===================== ÉTIQUETTES ===================== */

.star-label {
  position: absolute;
  z-index: 3;

  box-sizing: border-box;

  display: flex;
  flex-direction: column;
}

.star-label.align-start {
  align-items: flex-start;
}

.star-label.align-end {
  align-items: flex-end;
}

.star-label.align-center {
  align-items: center;
}

.star-label.is-future,
.star-label.is-closed {
  opacity: .55;
}

.star-label.is-closed .star-pill-line,
.star-label.is-closed .star-card-title {
  text-decoration: line-through;
}

.star-pill {
  box-sizing: border-box;

  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;

  flex: 0 0 auto;

  background: var(--star-navy);
  border-radius: .32em;

  color: #ffffff;
}

.star-pill-line {
  font-size: 1.55em;
  font-weight: 700;
  line-height: 1.1;
  white-space: nowrap;

  &.is-sub {
    font-size: 1.05em;
    font-weight: 500;
    line-height: 1.1;
  }
}

.star-compact-row {
  display: flex;
  align-items: flex-start;
  gap: .2em;

  margin-top: .24em;
}

.star-services {
  display: flex;
  gap: .35em;

  margin-top: .24em;

  &.is-card {
    justify-content: center;

    margin-top: 0;
  }
}

/* ===================== GRANDE CARTE ===================== */

.star-label.is-card {
  align-items: stretch;
}

.star-card-header {
  box-sizing: border-box;

  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;

  flex: 0 0 auto;

  background: var(--star-navy);
  border-radius: .85em .85em 0 0;

  color: #ffffff;
}

.star-card-title {
  font-size: 1.72em;
  font-weight: 700;
  line-height: 1.06;
  white-space: nowrap;
}

.star-card-sub {
  margin-top: .05em;

  font-size: 1.1em;
  font-weight: 500;
  line-height: 1.1;
  white-space: nowrap;
}

.star-card-body {
  box-sizing: border-box;

  flex: 1 1 auto;

  display: flex;
  flex-direction: column;
  gap: .42em;

  padding: .5em .55em .55em;

  background: #ffffff;
  border: .1em solid var(--star-navy);
  border-top: none;
  border-radius: 0 0 .9em .9em;
}

.star-card-row {
  display: flex;
  align-items: stretch;
}

.star-divider {
  flex: 0 0 auto;

  width: .1em;
  margin: 0 .31em;

  background: var(--star-navy);
}

.star-badge-lines {
  display: flex;
  flex-direction: column;
  gap: .14em;
}

.star-badge-line {
  display: flex;
  gap: .1em;
}

/* ===================== PICTOGRAMMES ===================== */

:deep(.star-mode) {
  box-sizing: border-box;

  display: inline-flex;
  align-items: center;
  justify-content: center;

  flex: 0 0 auto;

  width: 1.8em;
  height: 1.8em;
  margin-top: .05em;

  border-radius: 50%;
  background: var(--star-navy);

  color: #ffffff;

  span {
    font-weight: 700;
    line-height: 1;

    transform: translateY(-.03em);
  }
}

:deep(.star-mode.is-metro span) {
  letter-spacing: -.02em;

  transform: translateY(-.08em);
}

:deep(.star-badge) {
  box-sizing: border-box;

  display: inline-flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;

  flex: 0 0 auto;

  height: 1.9em;

  border: .14em solid transparent;
  border-radius: .95em;
}

:deep(.star-badge.is-square) {
  border-radius: .3em;
}

:deep(.star-badge.is-ring) {
  border-width: .19em;
}

:deep(.star-badge-text) {
  font-weight: 700;
  line-height: .95;
  letter-spacing: -.02em;
  white-space: nowrap;
}

:deep(.star-badge-sub) {
  margin-top: -.1em;

  font-size: .7em;
  font-weight: 700;
  line-height: 1;
}

:deep(.star-badge-image) {
  display: block;

  height: 1.9em;

  object-fit: contain;
}

:deep(.star-service) {
  box-sizing: border-box;

  display: inline-flex;
  align-items: center;
  justify-content: center;

  flex: 0 0 auto;

  width: 1.9em;
  height: 1.9em;

  border-radius: 50%;
  background: var(--star-navy);

  svg {
    width: 1.15em;
    height: 1.15em;

    fill: #ffffff;
  }
}

:deep(.star-service.is-train) {
  background: #ffffff;
  border: .12em solid var(--star-train);

  svg {
    fill: var(--star-train);
  }
}

/* ===================== LÉGENDE ===================== */

.star-legend {
  position: absolute;
  z-index: 3;

  box-sizing: border-box;

  display: flex;
  flex-direction: column;
  justify-content: center;

  padding: .5em .8em;

  background: #ffffff;
  border: .08em solid var(--star-ink);
}

.star-legend-row {
  display: flex;
  align-items: center;
  gap: .9em;

  height: 1.95em;
}

.star-legend-sample {
  flex: 0 0 auto;

  width: 4.2em;
  height: 1.95em;

  overflow: visible;
}

.star-legend-icon {
  display: inline-flex;
  justify-content: center;

  flex: 0 0 auto;

  width: 4.2em;
}

.star-legend-pill {
  box-sizing: border-box;

  display: inline-flex;
  align-items: center;

  height: 1.6em;
  padding: 0 .4em;

  background: var(--star-navy);
  border-radius: .32em;

  color: #ffffff;

  span {
    font-size: 1.12em;
    font-weight: 700;
    white-space: nowrap;
  }
}

.star-legend-text {
  font-size: 1.12em;
  font-weight: 500;
  white-space: nowrap;
}

.star-legend-rule {
  height: .08em;
  margin: .25em -.8em;

  background: var(--star-ink);
}

.star-credit {
  position: absolute;
  left: 1.2em;
  bottom: .9em;
  z-index: 3;

  span {
    font-size: .72em;
    font-weight: 500;

    color: #a0a0a0;
  }
}
</style>
