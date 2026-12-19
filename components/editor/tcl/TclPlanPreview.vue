<script setup lang="ts">
import { useDocumentSignature } from '~/composables/useDocumentSignature'
const signature = useDocumentSignature()

/*
 * =========================================================
 * APERÇU « TCL — LYON » (lecture seule)
 * =========================================================
 *
 * Rendu calqué sur le « Plan lignes fortes » TCL :
 * - colonne de légende grise à gauche (marque, modes, lignes, services) ;
 * - plan blanc avec Saône / Rhône en bleu clair ;
 * - tracés épais aux couleurs des lignes ;
 * - stations : point blanc dans le tracé (métro / tram) ou
 *   petit cercle cerné (trambus / bus) ;
 * - correspondances : capsule blanche cerclée de noir ;
 * - terminus : grand cercle blanc cerclé de noir ;
 * - pôles et terminus : cartouche gris foncé (ou couleur de ligne
 *   pour un terminus de tram) + pastilles [M][A] / [T][1] ;
 * - pastilles de ligne posées sur le tracé.
 *
 * Toute la géométrie (branches, fourches, couleurs locales) vient du
 * calcul de topologie déjà utilisé par l'aperçu RATP dans LineCanvas.vue.
 * Ce composant ne modifie JAMAIS le projet : il ne fait que le lire.
 *
 * Unité : 1em = épaisseur d'un tracé de métro TCL.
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
 * Données de topologie fournies par LineCanvas.vue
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
 * Charte (valeurs relevées sur le PDF « Plan lignes fortes »)
 * ---------------------------------------------------------
 */
const INK = '#231f20'
const BOX_GREY = '#47494d'
const MODE_RED = '#ee2722'
const RIVER = '#bfe6f9'
const RIVER_INK = '#1574c4'
const LIGHT_INK = '#656263'
const SIDEBAR_BG = '#dedcde'

const SIDEBAR_SCALE = 0.84
const SIDEBAR_WIDTH = 33 * SIDEBAR_SCALE
const MAP_LEFT = 8.5
const MAP_TOP = 3.4
const MAP_BOTTOM = 3.6
const MAP_RIGHT_PAD = 3.5
const MIN_MAP_WIDTH = 34
const MIN_LANE_GAP = 7
const FORK_HEIGHT = 3.4
const STACK_GAP = 0.62

const BOX_FONT = 1.3
const BOX_SUB_FONT = 0.86
const BOX_PAD_X = 0.28
const BOX_PAD_Y = 0.15
const BADGE_H = 1.24
const BADGE_GAP = 0.12
const BADGE_ROW_GAP = 0.15
const BADGE_TOP = 0.2
const MAX_BADGES_PER_ROW = 6

interface ModeMeta {
  badge: string
  label: string
  section: string
  sectionEn?: string
  order: number
}

const MODE_META: Record<Mode, ModeMeta> = {
  METRO: { badge: 'M', label: 'Métro', section: 'Métro', sectionEn: 'Subway', order: 0 },

  VAL: { badge: 'M', label: 'Métro', section: 'Métro', sectionEn: 'Subway', order: 0 },
  CABLE: { badge: 'F', label: 'Funiculaire', section: 'Funiculaire', sectionEn: 'Funicular', order: 1 },
  TRAM: { badge: 'T', label: 'Tramway', section: 'Tramway', order: 2 },
  TRAM_TRAIN: { badge: 'T', label: 'Tramway', section: 'Tramway', order: 2 },
  FUNICULAR: { badge: 'T', label: 'Tramway', section: 'Tramway', order: 2 },
  BRT: { badge: 'TB', label: 'Trambus', section: 'Trambus', order: 3 },
  BOAT: { badge: 'NAVI', label: 'Navigône', section: 'Navigône', order: 4 },
  BUS: { badge: 'BUS', label: 'Bus', section: 'Bus', order: 5 },
  NOCTILIEN: { badge: 'N', label: 'Bus de nuit', section: 'Bus de nuit', order: 6 },
  RER: { badge: 'RER', label: 'RER', section: 'RER', order: 7 },
  TRAIN: { badge: 'TER', label: 'Train', section: 'Train', order: 8 },
  TRAIN_RER: { badge: 'TER', label: 'Train', section: 'Train', order: 8 },
  VELO: { badge: 'V', label: 'Vélo', section: 'Vélo', order: 9 },
}

function modeMeta(mode: Mode | null | undefined): ModeMeta {
  return MODE_META[mode ?? 'METRO'] ?? MODE_META.METRO
}

const mainMode = computed<Mode>(() =>
  line.value.mode ?? 'METRO',
)

interface LineLook {
  width: number
  marker: 'dot' | 'ring'
  dashed: boolean
  labelSize: number
  labelWeight: number
  labelColor: string
  minHalf: number
  terminusD: number
  capsuleW: number
  capsuleH: number
  tagH: number
}

const look = computed<LineLook>(() => {
  switch (mainMode.value) {
    case 'TRAM':
    case 'CABLE':
      return {
        width: 0.54,
        marker: 'dot',
        dashed: false,
        labelSize: 1.02,
        labelWeight: 400,
        labelColor: INK,
        minHalf: 1.62,
        terminusD: 1.26,
        capsuleW: 1.86,
        capsuleH: 1.2,
        tagH: 0.96,
      }
    case 'BRT':
    case 'BUS':
    case 'NOCTILIEN':
    case 'VELO':
      return {
        width: 0.3,
        marker: 'ring',
        dashed: false,
        labelSize: 1,
        labelWeight: 300,
        labelColor: LIGHT_INK,
        minHalf: 1.55,
        terminusD: 1,
        capsuleW: 1.56,
        capsuleH: 1.02,
        tagH: 0.82,
      }
    case 'BOAT':
      return {
        width: 0.34,
        marker: 'ring',
        dashed: true,
        labelSize: 1,
        labelWeight: 400,
        labelColor: INK,
        minHalf: 1.6,
        terminusD: 1.05,
        capsuleW: 1.6,
        capsuleH: 1.05,
        tagH: 0.86,
      }
    default:
      return {
        width: 1,
        marker: 'dot',
        dashed: false,
        labelSize: 1.08,
        labelWeight: 700,
        labelColor: INK,
        minHalf: 1.78,
        terminusD: 1.52,
        capsuleW: 2.06,
        capsuleH: 1.5,
        tagH: 1.02,
      }
  }
})

/*
 * ---------------------------------------------------------
 * Couleurs & libellés des indices
 * ---------------------------------------------------------
 */
function hexLuminance(value: string | null | undefined) {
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
  return hexLuminance(color) >= 0.62 ? INK : '#ffffff'
}

function sameColor(a: string | null | undefined, b: string | null | undefined) {
  return (a ?? '').trim().toLowerCase() === (b ?? '').trim().toLowerCase()
}

interface BadgeItem {
  key: string
  text: string
  color: string
  textColor: string
  image: string | null
}

interface BadgeGroup {
  key: string
  mode: Mode
  badge: string
  items: BadgeItem[]
  /* Groupe de continuation (trop d'indices pour une seule rangée). */
  continuation?: boolean
}

function describeIndex(
  index: LineIndex | null,
  fallbackColor: string | null,
  key: string,
): BadgeItem | null {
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
    }
  }

  if (isCustom(index)) {
    const custom = findIndexById(index.$customLineIndex.id)
    const color = fallbackColor || custom?.color || '#7c7c7c'
    const text = custom
      ? `${custom.prefix ?? ''}${custom.index ?? ''}${custom.suffix ?? ''}`
      : '?'

    return {
      key,
      text: text.trim() || '•',
      color,
      textColor: readableOn(color),
      image: custom?.image ?? null,
    }
  }

  return null
}

/*
 * ---------------------------------------------------------
 * Identités des lignes dessinées sur le plan
 * ---------------------------------------------------------
 */
interface TclIdentity {
  key: string
  mode: Mode
  item: BadgeItem | null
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
    return findLineByValue(index)?.color ?? MODE_RED
  }

  return MODE_RED
})

const identities = computed<TclIdentity[]>(() => {
  const list: TclIdentity[] = [
    {
      key: identityKey(mainMode.value, line.value.index),
      mode: mainMode.value,
      item: describeIndex(line.value.index, mainColor.value, 'main'),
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
      item: describeIndex(extra.index, extra.color, extra.id),
      color: extra.color,
      main: false,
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
    const item = describeIndex(index, transition.lineAfterStopColor ?? null, `t-${stop.id}`)

    list.push({
      key: identityKey(transition.lineAfterStopMode, index),
      mode: transition.lineAfterStopMode,
      item,
      color: transition.lineAfterStopColor ?? item?.color ?? mainColor.value,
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
 * Correspondances d'un arrêt -> pastilles TCL
 * ---------------------------------------------------------
 */
type ServiceKind = 'TRAIN' | 'AIRPORT' | 'COACH'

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

function stopConnectionGroups(stop: Stop): BadgeGroup[] {
  const groups = new Map<Mode, BadgeGroup>()

  const groupFor = (mode: Mode) => {
    let group = groups.get(mode)

    if (!group) {
      group = {
        key: `${stop.id}-${mode}`,
        mode,
        badge: modeMeta(mode).badge,
        items: [],
      }
      groups.set(mode, group)
    }

    return group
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

    const group = groupFor(mode)

    for (const element of data.elements) {
      const elementData = element.$modeConnectionElement

      if (elementData.customPictogram?.image) {
        group.items.push({
          key: element.id,
          text: '',
          color: 'transparent',
          textColor: INK,
          image: elementData.customPictogram.image,
        })
        continue
      }

      const item = describeIndex(elementData.lineIndex, null, element.id)

      if (item) {
        group.items.push(item)
      }
    }

    for (const legacy of data.customConnections ?? []) {
      if (legacy.image) {
        group.items.push({
          key: legacy.id,
          text: legacy.label ?? '',
          color: 'transparent',
          textColor: INK,
          image: legacy.image,
        })
      }
    }
  }

  for (const legacy of stop.$stop.customConnections ?? []) {
    if (!legacy.image) {
      continue
    }

    groupFor(legacy.mode ?? 'BUS').items.push({
      key: legacy.id,
      text: legacy.label ?? '',
      color: 'transparent',
      textColor: INK,
      image: legacy.image,
    })
  }

  /* Une même ligne citée deux fois n'apparaît qu'une fois. */
  for (const group of groups.values()) {
    const seen = new Set<string>()

    group.items = group.items.filter((item) => {
      const key = item.image ?? `${item.text}|${item.color}`

      if (seen.has(key)) {
        return false
      }

      seen.add(key)
      return true
    })
  }

  return Array.from(groups.values())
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

function stopHasFunicularService(stop: Stop) {
  return stop.$stop.connections.some(
    connection =>
      '$serviceConnection' in connection
      && connection.$serviceConnection.elements.some(
        element => element.$serviceConnectionElement.service === 'FUNICULAR',
      ),
  )
}

/*
 * ---------------------------------------------------------
 * Estimation des largeurs de texte (Source Sans 3)
 * ---------------------------------------------------------
 */
function textWidth(text: string, size: number, weight = 400) {
  let width = 0

  for (const char of text) {
    if (char === ' ') {
      width += 0.2
    } else if ('iIljtfr.,:;\'’!|()'.includes(char)) {
      width += 0.28
    } else if ('mwMW'.includes(char)) {
      width += 0.78
    } else if ('-–—'.includes(char)) {
      width += 0.34
    } else if (char !== char.toLowerCase()) {
      width += 0.6
    } else {
      width += 0.5
    }
  }

  return width * size * (weight >= 600 ? 1.05 : 1)
}

function badgeRowWidth(group: BadgeGroup, height = BADGE_H) {
  const modeWidth = Math.max(
    1.26,
    textWidth(group.badge, group.badge.length > 2 ? 0.62 : 0.95, 600) + 0.5,
  ) * height

  return group.items.reduce(
    (total, item) =>
      total
      + BADGE_GAP
      + (item.image
        ? height * 1.3
        : Math.max(height, textWidth(item.text, 0.95 * height, 600) + 0.3 * height)),
    group.continuation ? 0 : modeWidth,
  ) + (group.continuation ? modeWidth : 0)
}

/*
 * ---------------------------------------------------------
 * Modèle de chaque arrêt
 * ---------------------------------------------------------
 */
type MarkerKind = 'dot' | 'ring' | 'terminus' | 'capsule'

interface StopModel {
  key: string
  stop: Stop
  lane: number
  rowIndex: number
  name: string
  nameLines: string[]
  subtitle: string | null
  terminus: boolean
  marker: MarkerKind
  boxed: boolean
  boxColor: string
  boxTextColor: string
  badgeRows: BadgeGroup[]
  services: ServiceKind[]
  labelOffset: number
  width: number
  above: number
  below: number
  markerHalfH: number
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

function splitBadgeRows(groups: BadgeGroup[]) {
  const rows: BadgeGroup[] = []

  for (const group of groups) {
    if (group.items.length <= MAX_BADGES_PER_ROW) {
      rows.push(group)
      continue
    }

    for (let start = 0; start < group.items.length; start += MAX_BADGES_PER_ROW) {
      rows.push({
        ...group,
        key: `${group.key}-${start}`,
        items: group.items.slice(start, start + MAX_BADGES_PER_ROW),
        continuation: start > 0,
      })
    }
  }

  return rows
}

function buildStopModel(entry: NetStop, rowIndex: number): StopModel {
  const stop = entry.stop
  const lineLook = look.value
  const rawName = stop.$stop.name?.trim() || t('ui.map_editor.toolbox.untitled_stop')
  const nameLines = rawName.split(/\n+/).map(part => part.trim()).filter(Boolean)
  const subtitle = stop.$stop.subtitle?.trim() || null
  const terminus = stop.$stop.terminus || endpointIds.value.has(stop.id)

  const connectionGroups = stopConnectionGroups(stop)

  if (stopHasFunicularService(stop) && !connectionGroups.some(group => group.mode === 'CABLE')) {
    connectionGroups.push({
      key: `${stop.id}-funicular`,
      mode: 'CABLE',
      badge: 'F',
      items: [],
    })
  }

  const hasModeConnections = connectionGroups.length > 0
  const services = stopServices(stop)
  const boxed = terminus || hasModeConnections

  /*
   * Comme sur le plan TCL : un pôle ou un terminus liste toutes ses
   * lignes, y compris celle que l'on regarde ([M][A][C], [T][1][4]…).
   */
  let badgeGroups: BadgeGroup[] = []

  if (boxed) {
    const ownColor = stopLineColor(entry.lane, rowIndex)
    const own = identityForColor(ownColor)
    const ownGroup: BadgeGroup = {
      key: `${stop.id}-own`,
      mode: own.mode,
      badge: modeMeta(own.mode).badge,
      items: own.item ? [{ ...own.item, key: `${stop.id}-own-item` }] : [],
    }

    const sameMode = connectionGroups.find(group => group.mode === own.mode)

    if (sameMode) {
      const known = new Set(ownGroup.items.map(item => `${item.text}|${item.color}`))
      ownGroup.items.push(
        ...sameMode.items.filter(item => !known.has(`${item.text}|${item.color}`)),
      )
    }

    /* Ordre TCL : Métro, Funiculaire, Tramway, Trambus… */
    badgeGroups = [
      ownGroup,
      ...connectionGroups.filter(group => group.mode !== own.mode),
    ].sort((a, b) => modeMeta(a.mode).order - modeMeta(b.mode).order)
  }

  const badgeRows = splitBadgeRows(badgeGroups)

  const tramTerminus
    = terminus
      && (mainMode.value === 'TRAM' || mainMode.value === 'CABLE')

  const boxColor = tramTerminus
    ? stopLineColor(entry.lane, rowIndex)
    : BOX_GREY

  let marker: MarkerKind = lineLook.marker

  if (hasModeConnections) {
    marker = 'capsule'
  } else if (terminus) {
    marker = 'terminus'
  }

  const markerHalfW = marker === 'capsule'
    ? lineLook.capsuleW / 2
    : marker === 'terminus'
      ? lineLook.terminusD / 2
      : marker === 'ring'
        ? 0.32
        : lineLook.width / 2

  const markerHalfH = marker === 'capsule'
    ? lineLook.capsuleH / 2
    : marker === 'terminus'
      ? lineLook.terminusD / 2
      : 0.4

  let width = 0
  let above = 0
  let below = 0
  let labelOffset = 0

  if (boxed) {
    labelOffset = markerHalfW + 0.34
    const boxWidth = Math.max(
      ...nameLines.map(part => textWidth(part, BOX_FONT, 600)),
      subtitle ? textWidth(subtitle, BOX_SUB_FONT * BOX_FONT, 600) : 0,
    ) + BOX_PAD_X * 2
    const boxHeight
      = nameLines.length * BOX_FONT
        + (subtitle ? BOX_SUB_FONT * BOX_FONT : 0)
        + BOX_PAD_Y * 2

    const rowCount = badgeRows.length + (services.length > 0 ? 1 : 0)
    const badgesHeight = rowCount > 0
      ? BADGE_TOP + rowCount * BADGE_H + (rowCount - 1) * BADGE_ROW_GAP
      : 0

    width = Math.max(
      boxWidth,
      ...badgeRows.map(group => badgeRowWidth(group)),
      services.length * (BADGE_H + BADGE_GAP),
    )
    above = boxHeight / 2
    below = boxHeight / 2 + badgesHeight
  } else {
    labelOffset = markerHalfW + 0.42
    const size = lineLook.labelSize
    const nameHeight = nameLines.length * size
    width = Math.max(
      ...nameLines.map(part => textWidth(part, size, lineLook.labelWeight)),
      subtitle ? textWidth(subtitle, size * 0.78) : 0,
      services.length * (BADGE_H + BADGE_GAP),
    )
    above = nameHeight / 2
    below = nameHeight / 2
      + (subtitle ? size * 0.82 : 0)
      + (services.length > 0 ? 0.16 + BADGE_H : 0)
  }

  return {
    key: entry.key,
    stop,
    lane: entry.lane,
    rowIndex,
    name: rawName,
    nameLines,
    subtitle,
    terminus,
    marker,
    boxed,
    boxColor,
    boxTextColor: readableOn(boxColor),
    badgeRows,
    services,
    labelOffset,
    width,
    above,
    below,
    markerHalfH,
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
 * Géométrie verticale : hauteur de chaque rangée
 * ---------------------------------------------------------
 */
interface RowGeom { start: number, center: number, end: number }

const rowGeometry = computed(() => {
  const geometry = new Map<number, RowGeom>()
  const lineLook = look.value
  let y = MAP_TOP

  for (const item of props.rows) {
    const stops = stopsByRow.value.get(item.rowIndex) ?? []
    const hasForks = item.row.forks.length > 0
    let top = 0.6
    let bottom = 0.6

    if (stops.length > 0) {
      top = Math.max(
        lineLook.minHalf,
        ...stops.map(model => Math.max(model.above, model.markerHalfH) + STACK_GAP / 2),
      )
      bottom = Math.max(
        lineLook.minHalf,
        ...stops.map(model => Math.max(model.below, model.markerHalfH) + STACK_GAP / 2),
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

/*
 * ---------------------------------------------------------
 * Géométrie horizontale : position des voies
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
  const lineLook = look.value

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
          x = Math.max(
            x,
            previousX
            + model.labelOffset
            + model.width
            + 1.3
            + lineLook.capsuleW / 2,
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
 * Colonne de légende
 * ---------------------------------------------------------
 */
const legendModes = computed(() => {
  const modes = new Set<Mode>()

  identities.value.forEach(identity => modes.add(identity.mode))

  for (const model of stopModels.value) {
    model.badgeRows.forEach(group => modes.add(group.mode))
  }

  return [...modes]
    .sort((a, b) => modeMeta(a).order - modeMeta(b).order)
    .filter((mode, index, list) =>
      list.findIndex(other => modeMeta(other).badge === modeMeta(mode).badge) === index,
    )
})

const terminiLines = computed(() => {
  const termini = props.termini

  if (termini.length === 0) {
    return []
  }

  if (termini.length === 1) {
    return [termini[0]]
  }

  return [termini[0], termini.slice(1).join(' / ')]
})

interface SidebarSection {
  key: string
  title: string
  titleEn?: string
  lines: Array<{ key: string, group: BadgeGroup, termini: string[] }>
}

const sidebarSections = computed<SidebarSection[]>(() => {
  const sections = new Map<string, SidebarSection>()

  const ordered = [...identities.value].sort((a, b) => {
    if (a.main !== b.main) {
      return a.main ? -1 : 1
    }

    return modeMeta(a.mode).order - modeMeta(b.mode).order
  })

  for (const identity of ordered) {
    const meta = modeMeta(identity.mode)
    let section = sections.get(meta.section)

    if (!section) {
      section = {
        key: meta.section,
        title: meta.section,
        titleEn: meta.sectionEn,
        lines: [],
      }
      sections.set(meta.section, section)
    }

    section.lines.push({
      key: identity.key,
      group: {
        key: identity.key,
        mode: identity.mode,
        badge: meta.badge,
        items: identity.item ? [identity.item] : [],
      },
      termini: identity.main ? terminiLines.value : [],
    })
  }

  return [...sections.values()]
})

const SERVICE_LABELS: Record<ServiceKind, string> = {
  TRAIN: 'Gare ferroviaire',
  AIRPORT: 'Aéroport',
  COACH: 'Car longue distance',
}

const sidebarServices = computed(() => {
  const kinds = new Set<ServiceKind>()

  for (const model of stopModels.value) {
    model.services.forEach(kind => kinds.add(kind))
  }

  return (['TRAIN', 'AIRPORT', 'COACH'] as ServiceKind[])
    .filter(kind => kinds.has(kind))
    .map(kind => ({ kind, label: SERVICE_LABELS[kind] }))
})

/*
 * Hauteur minimale imposée par la colonne de légende.
 */
const sidebarMinHeight = computed(() => {
  let height = 9.5 // marque + titre
  height += legendModes.value.length * 2.95 + 1.2
  height += 2 // filet

  for (const section of sidebarSections.value) {
    height += 3.1 + section.lines.length * 2.9
  }

  if (sidebarServices.value.length > 0) {
    height += 2 + 3.1 + sidebarServices.value.length * 2.2
  }

  height += 9 // accessibilité + crédit
  return height * SIDEBAR_SCALE
})

const mapSize = computed(() => {
  let width = MIN_MAP_WIDTH

  for (const lane of visibleLanes.value) {
    let reach = xOf(lane) + look.value.capsuleW

    for (const model of stopModels.value) {
      if (model.lane === lane) {
        reach = Math.max(reach, xOf(lane) + model.labelOffset + model.width)
      }
    }

    width = Math.max(width, reach + MAP_RIGHT_PAD)
  }

  const height = Math.max(
    rowGeometry.value.contentBottom + MAP_BOTTOM,
    sidebarMinHeight.value,
  )

  return { width, height }
})

/*
 * ---------------------------------------------------------
 * Tracés (SVG)
 * ---------------------------------------------------------
 */
interface Segment { key: string, x: number, y1: number, y2: number, color: string }

function laneStartsFromFork(lane: number, rowIndex: number) {
  return props.allRows[rowIndex - 1]?.forks.some(fork => fork.toLane === lane) ?? false
}

function laneEndsIntoMerge(lane: number, rowIndex: number) {
  return props.allRows[rowIndex]?.forks.some(
    fork => fork.kind === 'MERGE' && fork.fromLane === lane,
  ) ?? false
}

function stationY(lane: number, rowIndex: number) {
  const geom = rowGeometry.value.geometry.get(rowIndex)

  if (!geom) {
    return 0
  }

  return geom.center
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
      /*
       * Léger recouvrement (.03) aux jonctions avec les fourches :
       * évite le fin liseré clair dû à l'anticrénelage.
       */
      const y1 = starts
        ? (laneStartsFromFork(lane.lane, rowIndex) ? geom.start - 0.03 : geom.center)
        : geom.start
      /*
       * Une voie qui se jette dans une fusion s'arrête au bord haut de la
       * rangée de fourche : c'est le tracé arrondi qui prend le relais.
       */
      const y2 = ends
        ? (laneEndsIntoMerge(lane.lane, rowIndex) ? geom.start + 0.03 : geom.center)
        : geom.end

      if (y2 - y1 < 0.07) {
        current = null
        continue
      }
      const color = laneColorAtRow(lane.lane, rowIndex)

      if (
        current
        && sameColor(current.color, color)
        && Math.abs(current.y2 - y1) < 0.05
      ) {
        current.y2 = y2
        continue
      }

      current = {
        key: `lane-${lane.lane}-${rowIndex}`,
        x: xOf(lane.lane),
        y1,
        y2,
        color,
      }
      segments.push(current)
    }
  }

  return segments
})

const localSegments = computed<Segment[]>(() =>
  props.localRanges
    .filter(range =>
      rowGeometry.value.geometry.has(range.startRow)
      && rowGeometry.value.geometry.has(range.endRow),
    )
    .map(range => ({
      key: range.key,
      x: xOf(range.lane),
      y1: stationY(range.lane, range.startRow),
      y2: stationY(range.lane, range.endRow),
      color: range.color,
    })),
)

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
        paths.push({
          key: fork.key,
          d: `M ${fromX} ${top} L ${toX} ${bottom}`,
          color: fork.color,
        })
        continue
      }

      const direction = Math.sign(toX - fromX)
      const mid = (top + bottom) / 2
      const radius = Math.min(
        1.15,
        Math.abs(toX - fromX) / 2,
        (bottom - top) / 2,
      )
      const firstSweep = direction > 0 ? 0 : 1
      const secondSweep = direction > 0 ? 1 : 0

      /*
       * Petit pont horizontal côté tronc commun : la jonction reste pleine
       * (pas d'encoche blanche entre deux branches qui partent de part et
       * d'autre, comme sur le plan TCL).
       */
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
 * ---------------------------------------------------------
 * Pastilles de ligne posées sur le tracé (« M|C » vertical)
 * ---------------------------------------------------------
 */
interface LineTag {
  key: string
  x: number
  y: number
  identity: TclIdentity
}

const lineTags = computed(() => {
  const tags: LineTag[] = []
  const lineLook = look.value

  for (const lane of visibleLanes.value) {
    const laneStops = stopModels.value
      .filter(model => model.lane === lane)
      .sort((a, b) => a.rowIndex - b.rowIndex)

    let lastTagStop = -100
    let tagCount = 0

    for (let index = 0; index < laneStops.length - 1; index++) {
      const a = laneStops[index]
      const b = laneStops[index + 1]

      if (index - lastTagStop < 9 || tagCount >= 4) {
        continue
      }

      let continuous = true

      for (let row = a.rowIndex; row <= b.rowIndex; row++) {
        if (!laneIsActive(lane, row)) {
          continuous = false
          break
        }
      }

      if (!continuous) {
        continue
      }

      const identity = identityForColor(stopLineColor(lane, a.rowIndex))
      const group: BadgeGroup = {
        key: 'tag',
        mode: identity.mode,
        badge: modeMeta(identity.mode).badge,
        items: identity.item ? [identity.item] : [],
      }
      const tagLength = badgeRowWidth(group, lineLook.tagH)
      const yA = stationY(lane, a.rowIndex) + a.markerHalfH
      const yB = stationY(lane, b.rowIndex) - b.markerHalfH

      if (yB - yA < tagLength + 0.55) {
        continue
      }

      tags.push({
        key: `tag-${lane}-${a.key}`,
        x: xOf(lane),
        y: (yA + yB) / 2,
        identity,
      })

      lastTagStop = index
      tagCount++
    }
  }

  return tags
})

/*
 * ---------------------------------------------------------
 * Saône et Rhône
 * ---------------------------------------------------------
 */
interface Point { x: number, y: number }
type Bezier = [Point, Point, Point, Point]

function bezierPoint(curve: Bezier, t: number): Point {
  const u = 1 - t
  return {
    x: u * u * u * curve[0].x + 3 * u * u * t * curve[1].x + 3 * u * t * t * curve[2].x + t * t * t * curve[3].x,
    y: u * u * u * curve[0].y + 3 * u * u * t * curve[1].y + 3 * u * t * t * curve[2].y + t * t * t * curve[3].y,
  }
}

function bezierAngle(curve: Bezier, t: number) {
  const u = 1 - t
  const dx = 3 * u * u * (curve[1].x - curve[0].x) + 6 * u * t * (curve[2].x - curve[1].x) + 3 * t * t * (curve[3].x - curve[2].x)
  const dy = 3 * u * u * (curve[1].y - curve[0].y) + 6 * u * t * (curve[2].y - curve[1].y) + 3 * t * t * (curve[3].y - curve[2].y)
  return Math.atan2(dy, dx) * 180 / Math.PI
}

function curvePath(curve: Bezier) {
  return `M ${curve[0].x} ${curve[0].y} C ${curve[1].x} ${curve[1].y} ${curve[2].x} ${curve[2].y} ${curve[3].x} ${curve[3].y}`
}

function splitBezier(curve: Bezier, t: number): [Bezier, Bezier] {
  const lerp = (a: Point, b: Point): Point => ({
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
  })
  const p01 = lerp(curve[0], curve[1])
  const p12 = lerp(curve[1], curve[2])
  const p23 = lerp(curve[2], curve[3])
  const p012 = lerp(p01, p12)
  const p123 = lerp(p12, p23)
  const middle = lerp(p012, p123)

  return [
    [curve[0], p01, p012, middle],
    [middle, p123, p23, curve[3]],
  ]
}

const rivers = computed(() => {
  const { width, height } = mapSize.value

  /*
   * La Saône descend le long du bord gauche jusqu'en bas du plan ;
   * le Rhône longe le bord droit puis la rejoint (confluence) en
   * aboutissant exactement sur l'axe de la Saône : même largeur,
   * jonction lisse.
   */
  const saone: Bezier = [
    { x: 2.4, y: -2 },
    { x: 6.4, y: height * 0.3 },
    { x: 0.4, y: height * 0.62 },
    { x: 4.4, y: height + 2 },
  ]

  const [, downstream] = splitBezier(saone, 0.86)
  const confluence = downstream[0]
  const confluenceTangentX = downstream[1].x - confluence.x
  const confluenceTangentY = downstream[1].y - confluence.y

  const rhone: Bezier = [
    { x: width - 1.6, y: -2 },
    { x: width - 1.2, y: height * 0.58 },
    {
      x: confluence.x - confluenceTangentX * 0.4 + 3.2,
      y: confluence.y - confluenceTangentY * 0.4,
    },
    confluence,
  ]

  function riverLabel(curve: Bezier, t: number, text: string) {
    const point = bezierPoint(curve, t)
    let angle = bezierAngle(curve, t)
    let flowForward = true

    if (angle > 90 || angle < -90) {
      angle += 180
      flowForward = false
    }

    return {
      text,
      x: point.x,
      y: point.y,
      angle,
      flowForward,
    }
  }

  return {
    saone: curvePath(saone),
    rhone: curvePath(rhone),
    labels: [
      riverLabel(saone, Math.min(0.22, 14 / Math.max(height, 1)), 'La Saône'),
      riverLabel(rhone, Math.min(0.12, 8 / Math.max(height, 1)), 'Le Rhône'),
    ],
  }
})

/*
 * ---------------------------------------------------------
 * Petits composants de rendu
 * ---------------------------------------------------------
 */
const MODE_BADGE_LEFT = 'M16 0 H100 V100 H16 Q-16 50 16 0 Z'
const MODE_BADGE_BOTH = 'M14 0 H86 Q114 50 86 100 H14 Q-14 50 14 0 Z'

const TclBadges: FunctionalComponent<{
  group: BadgeGroup
  size: number
  standalone?: boolean
}> = (badgeProps) => {
  const { group, size, standalone } = badgeProps
  const children = []

  if (group.continuation) {
    children.push(h('span', { class: 'tcl-mode-badge is-spacer' }))
  } else {
    const label = group.badge === 'TB'
      ? [h('span', { class: 'tcl-tb' }, ['T', h('small', 'B')])]
      : [group.badge]

    children.push(
      h('span', {
        class: [
          'tcl-mode-badge',
          {
            'is-standalone': standalone,
            'is-long': group.badge.length > 2,
          },
        ],
      }, [
        h('svg', {
          'class': 'tcl-mode-badge-shape',
          'viewBox': '0 0 100 100',
          'preserveAspectRatio': 'none',
          'aria-hidden': 'true',
        }, [
          h('path', {
            d: standalone ? MODE_BADGE_BOTH : MODE_BADGE_LEFT,
            fill: MODE_RED,
          }),
        ]),
        h('span', { class: 'tcl-mode-badge-text' }, label),
      ]),
    )
  }

  if (!standalone) {
    for (const item of group.items) {
      if (item.image) {
        children.push(
          h('img', {
            key: item.key,
            class: 'tcl-index-image',
            src: item.image,
            alt: item.text,
          }),
        )
        continue
      }

      children.push(
        h('span', {
          key: item.key,
          class: ['tcl-index', { 'is-wide': item.text.length > 2 }],
          style: { background: item.color, color: item.textColor },
        }, item.text),
      )
    }
  }

  return h('span', {
    class: 'tcl-badges',
    style: { fontSize: `${size}em` },
  }, children)
}

const SERVICE_ICON_PATHS: Record<ServiceKind, string> = {
  TRAIN: 'M12 2c-4 0-8 .5-8 4v9.5C4 17.43 5.57 19 7.5 19L6 20.5v.5h2.23l2-2H14l2 2h2v-.5L16.5 19c1.93 0 3.5-1.57 3.5-3.5V6c0-3.5-3.58-4-8-4zM7.5 17c-.83 0-1.5-.67-1.5-1.5S6.67 14 7.5 14s1.5.67 1.5 1.5S8.33 17 7.5 17zm3.5-7H6V6h5v4zm2 0V6h5v4h-5zm3.5 7c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5z',
  AIRPORT: 'M21 16v-2l-8-5V3.5c0-.83-.67-1.5-1.5-1.5S10 2.67 10 3.5V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5z',
  COACH: 'M4 16c0 .88.39 1.67 1 2.22V20c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-1h8v1c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-1.78c.61-.55 1-1.34 1-2.22V6c0-3.5-3.58-4-8-4s-8 .5-8 4v10zm3.5 1c-.83 0-1.5-.67-1.5-1.5S6.67 14 7.5 14s1.5.67 1.5 1.5S8.33 17 7.5 17zm9 0c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5zm1.5-6H6V6h12v5z',
}

const SERVICE_ICON_CAPTION: Partial<Record<ServiceKind, string>> = {
  TRAIN: 'Train',
  COACH: 'Car',
}

const TclServiceIcon: FunctionalComponent<{ kind: ServiceKind, size: number }> = (iconProps) => {
  const { kind, size } = iconProps
  const caption = SERVICE_ICON_CAPTION[kind]

  return h('span', {
    class: ['tcl-service', `is-${kind.toLowerCase()}`],
    style: { fontSize: `${size}em` },
  }, [
    caption ? h('span', { class: 'tcl-service-caption' }, caption) : null,
    h('svg', {
      'class': 'tcl-service-glyph',
      'viewBox': '0 0 24 24',
      'aria-hidden': 'true',
    }, [h('path', { d: SERVICE_ICON_PATHS[kind] })]),
  ])
}

const WHEELCHAIR_PATH = 'M12 2a2 2 0 1 1 0 4 2 2 0 0 1 0-4zm7 11v-2c-1.54.02-3.09-.75-4.07-1.83l-1.29-1.43c-.17-.19-.38-.34-.61-.45-.01 0-.01-.01-.02-.01H13c-.35-.2-.75-.3-1.19-.26C10.76 7.11 10 8.04 10 9.09V15c0 1.1.9 2 2 2h5v5h2v-5.5c0-1.1-.9-2-2-2h-3v-3.45c1.29 1.07 3.25 1.94 5 1.95zm-6.17 5c-.41 1.16-1.52 2-2.83 2-1.66 0-3-1.34-3-3 0-1.31.84-2.41 2-2.83V12.1c-2.28.46-4 2.48-4 4.9 0 2.76 2.24 5 5 5 2.42 0 4.44-1.72 4.9-4h-2.07z'

function stopStackStyle(model: StopModel) {
  return {
    left: `${xOf(model.lane) + model.labelOffset}em`,
    top: `${stationY(model.lane, model.rowIndex)}em`,
  }
}

function markerFor(model: StopModel) {
  return {
    x: xOf(model.lane),
    y: stationY(model.lane, model.rowIndex),
  }
}

function isFutureOrClosed(model: StopModel) {
  return model.stop.$stop.future || model.stop.$stop.closed
}
</script>

<template>
  <div
    class="tcl-plan"
    :style="{
      '--tcl-sidebar-width': `${SIDEBAR_WIDTH}em`,
      '--tcl-sidebar-scale': `${SIDEBAR_SCALE}em`,
      '--tcl-sidebar-inner-width': `${SIDEBAR_WIDTH / SIDEBAR_SCALE}em`,
      '--tcl-map-width': `${mapSize.width}em`,
      '--tcl-map-height': `${mapSize.height}em`,
      '--tcl-sidebar-bg': SIDEBAR_BG,
      '--tcl-ink': INK,
      '--tcl-box-grey': BOX_GREY,
      '--tcl-river-ink': RIVER_INK,
      '--tcl-light-ink': LIGHT_INK,
      '--tcl-red': MODE_RED,
    }"
  >
    <!-- =================== COLONNE DE LÉGENDE =================== -->
    <aside class="tcl-sidebar">
      <div class="tcl-brand">
        <div class="tcl-brand-mark">
          TCL
        </div>

        <div class="tcl-brand-title">
          <span>Plan</span>
          <span>lignes fortes</span>
        </div>
      </div>

      <div class="tcl-legend-modes">
        <div
          v-for="mode in legendModes"
          :key="`legend-${mode}`"
          class="tcl-legend-mode"
        >
          <TclBadges
            :group="{ key: mode, mode, badge: modeMeta(mode).badge, items: [] }"
            :size="2.08"
            :standalone="true"
          />

          <span class="tcl-legend-mode-label">{{ modeMeta(mode).label }}</span>
        </div>
      </div>

      <div class="tcl-rule" />

      <section
        v-for="section in sidebarSections"
        :key="`section-${section.key}`"
        class="tcl-side-section"
      >
        <h3 class="tcl-side-title">
          <span>{{ section.title }}</span>
          <template v-if="section.titleEn">
            <span class="tcl-side-title-sep"> / </span>
            <em>{{ section.titleEn }}</em>
          </template>
        </h3>

        <div
          v-for="entry in section.lines"
          :key="`side-line-${entry.key}`"
          class="tcl-side-line"
        >
          <TclBadges
            :group="entry.group"
            :size="1.86"
          />

          <div
            v-if="entry.termini.length > 0"
            class="tcl-side-termini"
          >
            <div
              v-for="(terminus, index) in entry.termini"
              :key="`terminus-${index}`"
            >
              {{ terminus }}
            </div>
          </div>
        </div>
      </section>

      <template v-if="sidebarServices.length > 0">
        <div class="tcl-rule" />

        <section class="tcl-side-section">
          <h3 class="tcl-side-title">
            <span>Services</span>
          </h3>

          <div
            v-for="service in sidebarServices"
            :key="`service-${service.kind}`"
            class="tcl-side-service"
          >
            <TclServiceIcon
              :kind="service.kind"
              :size="1.5"
            />

            <span>{{ service.label }}</span>
          </div>
        </section>
      </template>

      <div class="tcl-side-spacer" />

      <div
        v-if="line.fullyAccessible"
        class="tcl-side-access"
      >
        <svg
          class="tcl-side-access-icon"
          viewBox="0 0 24 24"
          aria-hidden="true"
        >
          <rect
            width="24"
            height="24"
            rx="2"
            fill="#3f5aa8"
          />
          <g transform="translate(3 3) scale(.75)">
            <path
              :d="WHEELCHAIR_PATH"
              fill="#ffffff"
            />
          </g>
        </svg>

        <span>
          Toutes les stations de cette ligne sont accessibles.
        </span>
      </div>

      <div class="tcl-side-credit">
        {{ signature }} · Inspiré du plan TCL — document non officiel
      </div>
    </aside>

    <!-- =================== PLAN =================== -->
    <div class="tcl-map">
      <svg
        class="tcl-map-svg"
        :viewBox="`0 0 ${mapSize.width} ${mapSize.height}`"
        :width="`${mapSize.width}em`"
        :height="`${mapSize.height}em`"
        aria-hidden="true"
      >
        <!-- Saône / Rhône -->
        <g
          class="tcl-rivers"
          fill="none"
          :stroke="RIVER"
          stroke-linecap="round"
        >
          <path
            :d="rivers.saone"
            stroke-width="2.6"
          />
          <path
            :d="rivers.rhone"
            stroke-width="2.6"
          />
        </g>

        <g class="tcl-river-labels">
          <g
            v-for="label in rivers.labels"
            :key="`river-${label.text}`"
            :transform="`translate(${label.x} ${label.y}) rotate(${label.angle})`"
          >
            <text
              x="0"
              y=".46"
              text-anchor="middle"
              style="font-size: 1.32px; font-style: italic; font-weight: 400;"
              :fill="RIVER_INK"
            >
              {{ label.text }}
            </text>
            <path
              :transform="`translate(${label.text.length * 0.35 + 0.6} 0) rotate(${label.flowForward ? 0 : 180})`"
              d="M -.3 -.32 L .3 0 L -.3 .32 M .3 0 L -.42 0"
              fill="none"
              :stroke="RIVER_INK"
              stroke-width=".11"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </g>
        </g>

        <!-- Tracés -->
        <g
          class="tcl-lines"
          fill="none"
          :stroke-width="look.width"
          :stroke-dasharray="look.dashed ? `${look.width * 2.2} ${look.width * 1.4}` : undefined"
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

          <line
            v-for="segment in localSegments"
            :key="segment.key"
            :x1="segment.x"
            :x2="segment.x"
            :y1="segment.y1"
            :y2="segment.y2"
            :stroke="segment.color"
          />
        </g>

        <!-- Stations -->
        <g class="tcl-markers">
          <template
            v-for="model in stopModels"
            :key="`marker-${model.key}`"
          >
            <rect
              v-if="model.marker === 'capsule'"
              :x="markerFor(model).x - look.capsuleW / 2"
              :y="markerFor(model).y - look.capsuleH / 2"
              :width="look.capsuleW"
              :height="look.capsuleH"
              :rx="look.capsuleH / 2"
              fill="#ffffff"
              :stroke="INK"
              stroke-width=".14"
            />

            <circle
              v-else-if="model.marker === 'terminus'"
              :cx="markerFor(model).x"
              :cy="markerFor(model).y"
              :r="look.terminusD / 2 - .07"
              fill="#ffffff"
              :stroke="INK"
              stroke-width=".14"
            />

            <circle
              v-else-if="model.marker === 'ring'"
              :cx="markerFor(model).x"
              :cy="markerFor(model).y"
              r=".3"
              fill="#ffffff"
              :stroke="LIGHT_INK"
              stroke-width=".085"
            />

            <circle
              v-else
              :cx="markerFor(model).x"
              :cy="markerFor(model).y"
              :r="Math.max(.19, look.width * .355)"
              :fill="isFutureOrClosed(model) ? '#d9d9d9' : '#ffffff'"
            />
          </template>
        </g>
      </svg>

      <!-- Pastilles posées sur le tracé -->
      <div
        v-for="tag in lineTags"
        :key="tag.key"
        class="tcl-line-tag"
        :style="{
          left: `${tag.x}em`,
          top: `${tag.y}em`,
        }"
      >
        <TclBadges
          :group="{
            key: tag.key,
            mode: tag.identity.mode,
            badge: modeMeta(tag.identity.mode).badge,
            items: tag.identity.item ? [tag.identity.item] : [],
          }"
          :size="look.tagH"
        />
      </div>

      <!-- Noms de stations -->
      <div
        v-for="model in stopModels"
        :key="`label-${model.key}`"
        class="tcl-stop"
        :class="{
          'is-boxed': model.boxed,
          'is-future': model.stop.$stop.future,
          'is-closed': model.stop.$stop.closed,
        }"
        :style="stopStackStyle(model)"
      >
        <div
          v-if="model.boxed"
          class="tcl-stop-box"
          :style="{
            background: model.boxColor,
            color: model.boxTextColor,
          }"
        >
          <div
            v-for="(part, index) in model.nameLines"
            :key="`name-${index}`"
            class="tcl-stop-box-line"
          >
            {{ part }}
          </div>

          <div
            v-if="model.subtitle"
            class="tcl-stop-box-sub"
          >
            {{ model.subtitle }}
          </div>

          <div
            v-if="model.badgeRows.length > 0 || model.services.length > 0"
            class="tcl-stop-badges"
          >
            <TclBadges
              v-for="group in model.badgeRows"
              :key="group.key"
              :group="group"
              :size="BADGE_H"
            />

            <div
              v-if="model.services.length > 0"
              class="tcl-stop-services"
            >
              <TclServiceIcon
                v-for="kind in model.services"
                :key="`${model.key}-${kind}`"
                :kind="kind"
                :size="BADGE_H"
              />
            </div>
          </div>
        </div>

        <div
          v-else
          class="tcl-stop-name"
          :style="{
            fontSize: `${look.labelSize}em`,
            fontWeight: model.stop.$stop.nameStyle?.bold ? Math.max(look.labelWeight, 600) : look.labelWeight,
            color: model.stop.$stop.nameStyle?.color || look.labelColor,
          }"
        >
          <div
            v-for="(part, index) in model.nameLines"
            :key="`name-${index}`"
          >
            {{ part }}
          </div>

          <div class="tcl-stop-after">
            <div
              v-if="model.subtitle"
              class="tcl-stop-subtitle"
              :class="{ 'is-poi': model.stop.$stop.interestPoint }"
            >
              {{ model.subtitle }}
            </div>

            <div
              v-if="model.services.length > 0"
              class="tcl-stop-services"
            >
              <TclServiceIcon
                v-for="kind in model.services"
                :key="`${model.key}-${kind}`"
                :kind="kind"
                :size="BADGE_H / look.labelSize"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style>
/*
 * Police libre proche de la typographie TCL (Source Sans 3, licence OFL).
 * Embarquée dans le projet pour un rendu et des exports identiques
 * partout, sans dépendre d'un service de polices.
 */
@font-face {
  font-family: 'CLU TCL Sans';
  src: url('~/assets/fonts/SourceSans3-Light.woff2') format('woff2');
  font-weight: 300;
  font-style: normal;
  font-display: block;
}

@font-face {
  font-family: 'CLU TCL Sans';
  src: url('~/assets/fonts/SourceSans3-Regular.woff2') format('woff2');
  font-weight: 400;
  font-style: normal;
  font-display: block;
}

@font-face {
  font-family: 'CLU TCL Sans';
  src: url('~/assets/fonts/SourceSans3-Italic.woff2') format('woff2');
  font-weight: 400;
  font-style: italic;
  font-display: block;
}

@font-face {
  font-family: 'CLU TCL Sans';
  src: url('~/assets/fonts/SourceSans3-SemiBold.woff2') format('woff2');
  font-weight: 600;
  font-style: normal;
  font-display: block;
}

@font-face {
  font-family: 'CLU TCL Sans';
  src: url('~/assets/fonts/SourceSans3-Bold.woff2') format('woff2');
  font-weight: 700;
  font-style: normal;
  font-display: block;
}

@font-face {
  font-family: 'CLU TCL Sans';
  src: url('~/assets/fonts/SourceSans3-BoldItalic.woff2') format('woff2');
  font-weight: 700;
  font-style: italic;
  font-display: block;
}

@font-face {
  font-family: 'CLU TCL Sans';
  src: url('~/assets/fonts/SourceSans3-Black.woff2') format('woff2');
  font-weight: 900;
  font-style: normal;
  font-display: block;
}
</style>

<style scoped lang="scss">
.tcl-plan {
  /* 1em = épaisseur d'un tracé de métro */
  font-size: 22px;
  font-family: 'CLU TCL Sans', 'Source Sans 3', 'Myriad Pro', sans-serif;
  color: var(--tcl-ink);

  display: flex;
  align-items: stretch;

  width: calc(var(--tcl-sidebar-width) + var(--tcl-map-width));
  min-height: var(--tcl-map-height);

  background: #ffffff;

  line-height: 1;
  text-align: left;

  user-select: none;
  -webkit-font-smoothing: antialiased;
}

/* ===================== COLONNE GRISE ===================== */

.tcl-sidebar {
  box-sizing: border-box;

  /* La colonne garde les proportions du PDF, à une échelle un peu réduite. */
  font-size: var(--tcl-sidebar-scale);

  flex: 0 0 var(--tcl-sidebar-inner-width);
  width: var(--tcl-sidebar-inner-width);

  display: flex;
  flex-direction: column;

  padding: 5.2em 2.6em 2.6em 3.9em;

  background: var(--tcl-sidebar-bg);
}

.tcl-brand {
  display: flex;
  align-items: center;
  gap: 1.15em;

  margin-bottom: 3.1em;
}

.tcl-brand-mark {
  font-size: 6.6em;
  font-weight: 900;
  line-height: .78;
  letter-spacing: -.06em;

  color: var(--tcl-ink);
}

.tcl-brand-title {
  display: flex;
  flex-direction: column;

  font-size: 2.42em;
  font-weight: 600;
  line-height: 1.02;
  letter-spacing: .01em;
}

.tcl-legend-modes {
  display: flex;
  flex-direction: column;
  gap: .88em;
}

.tcl-legend-mode {
  display: flex;
  align-items: center;
  gap: .62em;
}

.tcl-legend-mode-label {
  font-size: 2.36em;
  font-weight: 600;
  line-height: 1;
}

.tcl-rule {
  height: .14em;
  margin: 2.1em 0 2.05em;

  background: var(--tcl-ink);
}

.tcl-side-section {
  display: flex;
  flex-direction: column;
  gap: .62em;

  margin-bottom: 2.3em;
}

.tcl-side-title {
  margin: 0 0 .35em;

  font-size: 1.98em;
  font-weight: 600;
  line-height: 1;
  text-transform: uppercase;
  letter-spacing: .01em;

  em {
    font-style: italic;
    font-weight: 700;
  }
}

.tcl-side-line {
  display: flex;
  align-items: center;
  gap: .55em;

  min-height: 1.86em;
}

.tcl-side-termini {
  font-size: 1.46em;
  font-weight: 400;
  line-height: .98;
}

.tcl-side-service {
  display: flex;
  align-items: center;
  gap: .5em;

  font-size: 1.3em;

  .tcl-service {
    font-size: 1.12em !important;
  }
}

.tcl-side-spacer {
  flex: 1 1 auto;
  min-height: 2em;
}

.tcl-side-access {
  display: flex;
  align-items: flex-start;
  gap: .55em;

  margin-bottom: 1.4em;

  font-size: 1.05em;
  line-height: 1.15;
}

.tcl-side-access-icon {
  flex: 0 0 auto;

  width: 1.6em;
  height: 1.6em;
}

.tcl-side-credit {
  font-size: .78em;
  line-height: 1.2;

  color: #5f5d5e;
}

/* ===================== PLAN ===================== */

.tcl-map {
  position: relative;

  flex: 0 0 var(--tcl-map-width);
  width: var(--tcl-map-width);
  min-height: var(--tcl-map-height);

  overflow: hidden;

  background: #ffffff;
}

.tcl-map-svg {
  position: absolute;
  top: 0;
  left: 0;

  display: block;
  overflow: visible;
}

.tcl-river-labels text {
  font-family: 'CLU TCL Sans', 'Source Sans 3', sans-serif;
}

.tcl-line-tag {
  position: absolute;
  z-index: 2;

  transform: translate(-50%, -50%) rotate(90deg);

  line-height: 1;

  :deep(.tcl-badges) {
    gap: .08em;
    padding: .06em;

    background: #ffffff;
  }
}

.tcl-stop {
  position: absolute;
  z-index: 3;

  white-space: nowrap;
}

.tcl-stop.is-future,
.tcl-stop.is-closed {
  opacity: .5;
}

.tcl-stop.is-closed .tcl-stop-name,
.tcl-stop.is-closed .tcl-stop-box-line {
  text-decoration: line-through;
}

/* Nom simple : centré verticalement sur la station */
.tcl-stop-name {
  position: relative;

  transform: translateY(-50%);

  line-height: .98;
  letter-spacing: -.004em;
}

.tcl-stop-after {
  position: absolute;
  top: 100%;
  left: 0;

  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: .14em;
}

.tcl-stop-subtitle {
  margin-top: .06em;

  font-size: .78em;
  font-weight: 400;
  line-height: 1;

  color: var(--tcl-light-ink);

  &.is-poi {
    color: #2b7381;
  }
}

/* Cartouche : centré sur la station, pastilles dessous */
.tcl-stop-box {
  position: relative;

  display: inline-flex;
  flex-direction: column;

  box-sizing: border-box;
  padding: .15em .28em .15em;

  transform: translateY(-50%);

  font-weight: 600;
}

.tcl-stop-box-line {
  font-size: 1.3em;
  line-height: 1;
  letter-spacing: .005em;
}

.tcl-stop-box-sub {
  font-size: 1.12em;
  line-height: 1;
}

.tcl-stop-badges {
  position: absolute;
  top: calc(100% + .2em);
  left: 0;

  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: .15em;
}

.tcl-stop-services {
  display: flex;
  gap: .12em;
}

/* ===================== PASTILLES ===================== */

:deep(.tcl-badges) {
  display: inline-flex;
  align-items: stretch;
  gap: .1em;

  height: 1em;

  line-height: 1;
  white-space: nowrap;
}

:deep(.tcl-mode-badge) {
  position: relative;

  display: inline-flex;
  align-items: center;
  justify-content: center;

  box-sizing: border-box;
  min-width: 1.26em;
  height: 1em;
  padding: 0 .2em 0 .3em;

  color: #ffffff;
}

:deep(.tcl-mode-badge.is-spacer) {
  visibility: hidden;
}

:deep(.tcl-mode-badge.is-standalone) {
  min-width: 1.9em;
  padding: 0 .4em;
}

:deep(.tcl-mode-badge-shape) {
  position: absolute;
  inset: 0;

  width: 100%;
  height: 100%;

  overflow: visible;
}

:deep(.tcl-mode-badge-text) {
  position: relative;

  font-size: .98em;
  font-weight: 600;
  line-height: 1;

  transform: translateY(.02em);
}

:deep(.tcl-mode-badge.is-long .tcl-mode-badge-text) {
  font-size: .56em;
  letter-spacing: .02em;
}

:deep(.tcl-tb) {
  display: inline-flex;
  align-items: baseline;

  small {
    font-size: .6em;
    margin-left: -.06em;
    transform: translateY(.12em);
  }
}

:deep(.tcl-index) {
  display: inline-flex;
  align-items: center;
  justify-content: center;

  box-sizing: border-box;
  min-width: calc(1em / .98);
  height: calc(1em / .98);
  padding: 0 .1em;

  font-size: .98em;
  font-weight: 600;
  line-height: 1;
}

:deep(.tcl-index.is-wide) {
  padding: 0 .16em;

  letter-spacing: -.02em;
}

:deep(.tcl-index-image) {
  display: block;

  height: 1em;
  width: auto;
  max-width: 3em;

  object-fit: contain;
}

/* ===================== PICTOGRAMMES SERVICES ===================== */

:deep(.tcl-service) {
  position: relative;

  display: inline-flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;

  box-sizing: border-box;
  width: 1em;
  height: 1em;

  background: #ffffff;
  border: .05em solid var(--tcl-ink);

  color: var(--tcl-ink);
}

:deep(.tcl-service.is-airport) {
  background: var(--tcl-red);
  border-color: var(--tcl-red);

  color: #ffffff;
}

:deep(.tcl-service-caption) {
  font-size: .22em;
  font-weight: 700;
  line-height: 1;

  margin-bottom: .05em;
}

:deep(.tcl-service-glyph) {
  width: .6em;
  height: .6em;

  fill: currentColor;
}

:deep(.tcl-service.is-airport .tcl-service-glyph) {
  width: .76em;
  height: .76em;
}
</style>
