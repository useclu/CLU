<script setup lang="ts">
import { labelPairGap, labelQuad } from '~/core/schematic/label-spacing'
import { bubbleOpacity, directionCaption, stopNameAngle, terminalArrowGeometry } from '~/core/schematic/visual-options'
import { railAt, dragPoint, classicInsertion, type ScreenPoint } from '~/core/schematic/dropRail'
import { branchContent, type NativeElement } from '~/core/schematic/nativeBranch'
import { editorLayoutRect } from '~/core/schematic/editorViewportZoom'
import type { DraggableEvent, SortableEvent } from 'vue-draggable-plus'
import { useElementSize } from '@vueuse/core'
import {
  computed,
  inject,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
} from 'vue'
import { VueDraggable } from 'vue-draggable-plus'
import { useI18n } from 'vue-i18n'
import useElementGrabbing from '~/composables/useElementGrabbing'
import { useProject } from '~/stores/useProject'
import { LineContextKey } from '~/utils/symbols'
import { stopMarkerBridgeEdge } from '~/core/schematic/editorViewportZoom'

const {
  fluid = false,
} = defineProps<{
  fluid?: boolean
}>()

const el = ref<HTMLElement>()
const line = ref()

// Même échelle réactive que MapEditor, sans observer une variable CSS héritée.
const sizeFactor = inject(
  'editorMapBaseSize',
  computed(() => 2),
)

const { width: branchLength } = useElementSize(line)

const branch = defineModel<Branch>({ required: true })

const project = useProject()
const { t } = useI18n()
type TramStyle =
  | 'ANGLED'
  | 'HORIZONTAL'

const tramStyle = computed<TramStyle>(() =>
  (
    project.line as Line & {
      tramStyle?: TramStyle
    }
  ).tramStyle
  ?? 'ANGLED',
)

const isTramHorizontal = computed(() =>
  (['TRAM','TRAM_TRAIN','FUNICULAR'].includes(project.line.mode))
  && tramStyle.value === 'HORIZONTAL',
)

const isBusAreaMode = computed(() =>
  project.line.mode === 'BUS'
  || project.line.mode === 'BRT'
  || project.line.mode === 'NOCTILIEN',
)

const showOutOfFareZoneBackground =
  computed(
    () =>
      project.line
        .showOutOfFareZoneBackground
      !== false,
  )

const defaultOutOfFareZoneText = computed(() =>
  t('ui.map_editor.out_of_fare_zone_default'),
)

interface OutOfFareZoneLabelDrag {
  pointerId: number
  zoneKey: string
  startX: number
  startY: number
  offsetX: number
  offsetY: number
  hasMoved: boolean
}

const outOfFareZoneLabelDrag =
  ref<OutOfFareZoneLabelDrag | null>(null)

const showOutOfFareZoneLabelProperties =
  ref(false)

const activeOutOfFareZoneLabelZoneKey =
  ref<string | null>(null)

function ensureOutOfFareZoneLabel() {
  if (!project.line.outOfFareZoneLabel) {
    project.line.outOfFareZoneLabel = {
      text: defaultOutOfFareZoneText.value,
      bold: true,
      italic: false,
      underline: false,
      color: '#000000',
      fontSize: 0.7,
      zones: {},
      positions: {},
    }
  }

  const label =
    project.line.outOfFareZoneLabel

  if (
    !label.text
    || label.text.trim().length === 0
  ) {
    label.text =
      defaultOutOfFareZoneText.value
  }

  if (!label.zones) {
    label.zones = {}
  }

  if (!label.positions) {
    label.positions = {}
  }

  return label
}

function ensureOutOfFareZoneLabelSettings(
  zoneKey: string,
) {
  const label =
    ensureOutOfFareZoneLabel()

  const zones =
    label.zones!

  if (!zones[zoneKey]) {
    const legacyPosition =
      label.positions?.[zoneKey]

    zones[zoneKey] = {
      /*
       * Une nouvelle zone utilise toujours la mention
       * officielle par défaut.
       *
       * On ne recopie plus l'ancien texte global
       * (qui pouvait par exemple contenir "test").
       */
      text:
        defaultOutOfFareZoneText.value,

      bold:
        label.bold
        ?? true,

      italic:
        label.italic
        ?? false,

      underline:
        label.underline
        ?? false,

      color:
        label.color
        ?? '#000000',

      fontSize:
        label.fontSize
        ?? 0.7,

      offsetX:
        legacyPosition?.offsetX
        ?? label.offsetX
        ?? 0,

      offsetY:
        legacyPosition?.offsetY
        ?? label.offsetY
        ?? 0,
    }
  }

  if (
    !zones[zoneKey].text
    || zones[zoneKey].text.trim().length === 0
  ) {
    zones[zoneKey].text =
      defaultOutOfFareZoneText.value
  }

  return zones[zoneKey]
}

function getOutOfFareZoneLabelSettings(
  zoneKey: string,
) {
  const label =
    project.line.outOfFareZoneLabel

  const zoneSettings =
    label?.zones?.[zoneKey]

  if (zoneSettings) {
    return {
      ...zoneSettings,

      text:
        zoneSettings.text?.trim().length > 0
          ? zoneSettings.text
          : defaultOutOfFareZoneText.value,
    }
  }

  const legacyPosition =
    label?.positions?.[zoneKey]

  return {
    text:
      label?.text?.trim().length
        ? label.text
        : defaultOutOfFareZoneText.value,

    bold:
      label?.bold
      ?? true,

    italic:
      label?.italic
      ?? false,

    underline:
      label?.underline
      ?? false,

    color:
      label?.color
      ?? '#000000',

    fontSize:
      label?.fontSize
      ?? 0.7,

    offsetX:
      legacyPosition?.offsetX
      ?? label?.offsetX
      ?? 0,

    offsetY:
      legacyPosition?.offsetY
      ?? label?.offsetY
      ?? 0,
  }
}

function ensureOutOfFareZoneLabelPosition(
  zoneKey: string,
) {
  return ensureOutOfFareZoneLabelSettings(
    zoneKey,
  )
}

function getOutOfFareZoneLabelPosition(
  zoneKey: string,
) {
  const settings =
    getOutOfFareZoneLabelSettings(
      zoneKey,
    )

  return {
    offsetX: settings.offsetX,
    offsetY: settings.offsetY,
  }
}

function openOutOfFareZoneLabelProperties(
  zoneKey: string,
) {
  ensureOutOfFareZoneLabel()

  activeOutOfFareZoneLabelZoneKey.value =
    zoneKey

  showOutOfFareZoneLabelProperties.value =
    true
}

function moveOutOfFareZoneLabel(
  event: PointerEvent,
) {
  const drag =
    outOfFareZoneLabelDrag.value

  if (
    !drag
    || drag.pointerId !== event.pointerId
  ) {
    return
  }

  const deltaX =
    event.clientX - drag.startX

  const deltaY =
    event.clientY - drag.startY

  /*
   * Un petit mouvement de souris ne doit pas
   * transformer un simple clic en déplacement.
   */
  if (
    !drag.hasMoved
    && Math.hypot(deltaX, deltaY) < 4
  ) {
    return
  }

  drag.hasMoved = true

  const position =
    ensureOutOfFareZoneLabelPosition(
      drag.zoneKey,
    )

  position.offsetX =
    drag.offsetX + deltaX

  position.offsetY =
    drag.offsetY + deltaY
}

function stopOutOfFareZoneLabelDrag(
  event: PointerEvent,
) {
  const drag =
    outOfFareZoneLabelDrag.value

  if (
    !drag
    || drag.pointerId !== event.pointerId
  ) {
    return
  }

  const hasMoved =
    drag.hasMoved

  outOfFareZoneLabelDrag.value = null

  window.removeEventListener(
    'pointermove',
    moveOutOfFareZoneLabel,
  )

  window.removeEventListener(
    'pointerup',
    stopOutOfFareZoneLabelDrag,
  )

  window.removeEventListener(
    'pointercancel',
    stopOutOfFareZoneLabelDrag,
  )

  /*
   * Aucun déplacement réel :
   * il s'agissait d'un simple clic.
   */
  if (!hasMoved) {
  openOutOfFareZoneLabelProperties(
    drag.zoneKey,
  )
}
}

function startOutOfFareZoneLabelDrag(
  event: PointerEvent,
  zoneKey: string,
) {
  event.stopPropagation()

  const position =
    ensureOutOfFareZoneLabelPosition(
      zoneKey,
    )

  outOfFareZoneLabelDrag.value = {
    pointerId: event.pointerId,
    zoneKey,
    startX: event.clientX,
    startY: event.clientY,
    offsetX: position.offsetX,
    offsetY: position.offsetY,
    hasMoved: false,
  }

  window.addEventListener(
    'pointermove',
    moveOutOfFareZoneLabel,
  )

  window.addEventListener(
    'pointerup',
    stopOutOfFareZoneLabelDrag,
  )

  window.addEventListener(
    'pointercancel',
    stopOutOfFareZoneLabelDrag,
  )
}

const emphasize = ref(false)
const stopTargeting = ref(false)

const { grab, release } = useElementGrabbing((event) => {
  stopTargeting.value = event.type === 'STOP'
  emphasize.value = [
    'STOP',
    'SPACER',
    'AREA_SEPARATOR',
    'LOOP',
    'ONE_WAY_LOOP',
  ].includes(event.type ?? '')
})

const elements = computed({
  get: () => branch.value.$branch.elements ?? [],
  set: val => branch.value.$branch.elements = val,
})

const lineContext = inject<LineContext>(LineContextKey)!

const elementSpacing = computed(
  () => `${branch.value.$branch.elementSpacing}em`,
)

const leftMargin = computed(
  () => `${branch.value.$branch.marginLeft || 0}em`,
)

const rightMargin = computed(
  () => `${branch.value.$branch.marginRight || 0}em`,
)

const color = computed(
  () => lineContext?.color.value ?? '#000000',
)

/*
 * =========================================================
 * CORRIDOR MULTI-LIGNES
 * =========================================================
 *
 * Une Branch peut maintenant contenir plusieurs identités
 * de ligne tout en restant un seul objet topologique.
 *
 * Ordre visuel :
 *
 * - les lignes supplémentaires sont au-dessus ;
 * - la ligne principale du projet reste en dessous.
 *
 * On conserve également le mode et l'indice dans cette
 * structure afin que les prochains composants (arrêts,
 * bifurcations, changements de ligne) puissent s'appuyer
 * sur exactement la même source de vérité.
 */
/*
 * Une ligne transmise par une Fork reste disponible LOGIQUEMENT
 * dans la Branch enfant (donc visible dans les propriétés d'arrêt),
 * mais elle ne doit pas être dessinée tant qu'aucun arrêt de cette
 * Branch ne l'utilise réellement.
 *
 * Exemple Fork D :
 * - D est la ligne bifurquée : visible immédiatement ;
 * - S est seulement "disponible en continuité" ;
 * - S n'apparaît que lorsqu'un arrêt de cette sortie est coché S.
 */
type BranchWithPassthrough = Branch['$branch'] & {
  passthroughLineIds?: string[]
}

/*
 * Ligne implicite d'un Stop qui ne possède pas encore lineIds.
 *
 * Ancien comportement :
 *   pas de lineIds => primary
 *
 * Cela est faux dans une sortie de Fork S : D peut être seulement
 * passthrough tandis que S est la vraie ligne cible de la Branch.
 *
 * On déduit donc la ligne naturelle uniquement depuis l'état logique
 * déjà présent sur la Branch, sans modifier le Stop et sans écrire
 * pendant un drag Sortable.
 */
function defaultStopLineIdForBranch() {
  const branchData =
    branch.value.$branch as BranchWithPassthrough

  const passthroughIds =
    new Set(
      branchData.passthroughLineIds
      ?? [],
    )

  if (
    branch.value.$branch.primaryLineVisible
    !== false
    && !passthroughIds.has(
      'primary',
    )
  ) {
    return 'primary'
  }

  const directAdditionalLine =
    (
      branch.value.$branch.additionalLines
      ?? []
    ).find(
      line =>
        !passthroughIds.has(
          line.id,
        ),
    )

  if (directAdditionalLine) {
    return directAdditionalLine.id
  }

  /*
   * Fallback de sécurité pour les anciens projets :
   * si toute la structure est marquée passthrough, on conserve quand
   * même un rail existant plutôt que d'inventer D.
   */
  if (
    branch.value.$branch.primaryLineVisible
    !== false
  ) {
    return 'primary'
  }

  return (
    branch.value.$branch.additionalLines?.[0]?.id
    ?? 'primary'
  )
}


/*
 * Appartenance implicite d'un Stop sans lineIds.
 *
 * Une seule ligne naturelle est utilisée par défaut. Le caractère
 * "arrêt commun" doit toujours venir d'un choix explicite utilisateur.
 */
function implicitStopLineIdsForBranch() {
  /*
   * IMPORTANT : un Stop sans lineIds explicites n'est plus considéré
   * comme commun à toutes les lignes directes de la Branch.
   *
   * Il appartient uniquement à sa ligne naturelle. Le multi-ligne
   * devient explicite : une deuxième ligne n'est rendue pour cet arrêt
   * qu'après sélection réelle dans Propriétés de l'arrêt.
   */
  return [
    defaultStopLineIdForBranch(),
  ]
}

function branchUsesLine(
  lineId: string,
) {
  return (
    branch.value.$branch.elements ?? []
  ).some((element) => {
    if (!('$stop' in element)) {
      return false
    }

    const ids =
      (
        element.$stop as Stop['$stop'] & {
          lineIds?: string[]
        }
      ).lineIds

    if (
      !ids
      || ids.length === 0
    ) {
      return implicitStopLineIdsForBranch()
        .includes(lineId)
    }

    return ids.includes(lineId)
  })
}

function branchLineIsVisible(
  lineId: string,
) {
  const branchData =
    branch.value.$branch as BranchWithPassthrough

  const passthroughIds =
    branchData.passthroughLineIds
    ?? []

  return (
    !passthroughIds.includes(lineId)
    || branchUsesLine(lineId)
  )
}

/*
 * Lignes réellement dessinées dans cette Branch.
 *
 * La principale est toujours en haut lorsqu'elle est visible.
 */
const branchLines = computed(() => {
  const lines = [] as Array<{
    id: string
    mode: Mode | null
    index: LineIndex | null
    color: string
    primary: boolean
  }>

  if (
    branch.value.$branch.primaryLineVisible
    !== false
    && branchLineIsVisible('primary')
  ) {
    lines.push({
      id: 'primary',
      mode: project.line.mode,
      index: project.line.index,
      color: color.value,
      primary: true,
    })
  }

  lines.push(
    ...(
      branch.value.$branch.additionalLines ?? []
    )
      .filter(
        branchLine =>
          branchLineIsVisible(
            branchLine.id,
          ),
      )
      .map(branchLine => ({
        id: branchLine.id,
        mode: branchLine.mode,
        index: branchLine.index,
        color:
          branchLine.color
          || '#000000',
        primary: false,
      })),
  )

  return lines
})

/*
 * =========================================================
 * SLOTS VERTICAUX DU CORRIDOR
 * =========================================================
 *
 * Très important :
 *
 * masquer la ligne principale dans une Branch ne doit PAS
 * recentrer une ligne secondaire.
 *
 * Exemple :
 *
 * D  ─────────────
 * S  ─────────────
 *
 * puis une Branch S seule :
 *
 *    (slot D conservé)
 * S  ─────────────
 *
 * On conserve donc toujours le slot vertical de "primary"
 * dans la géométrie, même lorsque son trait n'est pas dessiné.
 *
 * branchLines       = rails visibles
 * branchLayoutLines = places verticales du corridor
 */
const branchLayoutLines = computed(() => [
  {
    id: 'primary',
    mode: project.line.mode,
    index: project.line.index,
    color: color.value,
    primary: true,
  },

  ...(
    branch.value.$branch.additionalLines ?? []
  ).map(branchLine => ({
    id: branchLine.id,
    mode: branchLine.mode,
    index: branchLine.index,
    color:
      branchLine.color
      || '#000000',
    primary: false,
  })),
])

function branchLayoutIndex(
  visibleLineIndex: number,
) {
  const lineId =
    branchLines.value[
      visibleLineIndex
    ]?.id

  if (!lineId) {
    return visibleLineIndex
  }

  const layoutIndex =
    branchLayoutLines.value.findIndex(
      branchLine =>
        branchLine.id === lineId,
    )

  return layoutIndex >= 0
    ? layoutIndex
    : visibleLineIndex
}

const lineWidth = computed(() => {
  const value = Number(
    lineContext.lineThickness.value,
  )

  return (
    Number.isFinite(value)
    && value > 0
  )
    ? value
    : 0.375
})

/*
 * Espace minimum entre deux lignes secondaires.
 *
 * Même lorsque les arrêts ne demandent aucun espace
 * particulier, deux traits ne doivent plus se toucher.
 */
const minimumLineGap = computed(
  () =>
    Math.max(
      /*
       * CORRIDOR D / S :
       *
       * On ne déforme plus les Fork et on ne déplace plus
       * individuellement les noms / correspondances.
       *
       * Une Fork symétrique d'origine occupe 2.75em vers
       * l'intérieur de son rail. Avec une Fork D et une Fork S,
       * il faut donc au moins 5.5em entre leurs centres, plus
       * l'épaisseur des traits et une respiration visuelle.
       *
       * En imposant ce minimum GLOBAL, la ligne S entière descend
       * de façon cohérente partout : avant, pendant et après les Fork.
       * Les raccords restent donc alignés.
       */
      5.85,
      lineWidth.value * 0.35,
    ),
)

/*
 * Espace mesuré entre la ligne principale et
 * la ligne supplémentaire la plus proche.
 *
 * Cette valeur est recalculée à partir de la hauteur
 * réelle des noms placés au-dessus de la ligne.
 */
const measuredPrimaryLineGap =
  ref(0)


/*
 * Minimum structurel calculé directement depuis les Fork du
 * SectionEditor parent. Il existe dès le premier rendu après F5.
 */
const getSectionStructuralPrimaryLineGap =
  inject<
    () => number
  >(
    'sectionStructuralPrimaryLineGapEm',
    () => 0,
  )

const sectionStructuralPrimaryLineGap =
  computed(() =>
    Math.max(
      0,
      getSectionStructuralPrimaryLineGap(),
    ),
  )

/*
 * Dans une sortie de Fork, le rail non bifurqué doit rester
 * exactement à la même hauteur que dans le corridor d'entrée.
 *
 * Fork.vue fournit donc l'écart D/S nécessaire à cette sortie.
 * C'est uniquement une valeur de rendu CSS, jamais persistée.
 */
const getForkOutputPrimaryLineGap =
  inject<
    (
      branchId: string,
    ) => number
  >(
    'forkOutputPrimaryLineGapForBranch',
    () => 0,
  )

const forkOutputPrimaryLineGap =
  computed(() =>
    Math.max(
      0,
      getForkOutputPrimaryLineGap(
        branch.value.id,
      ),
    ),
  )


/*
 * L'écart dynamique ne concerne que la séparation
 * immédiatement au-dessus de la ligne principale.
 *
 * Avec trois lignes ou plus, les lignes secondaires
 * restent compactes entre elles tandis que le bloc
 * complet s'écarte juste assez pour laisser respirer
 * les noms de la ligne principale.
 */
const primaryLineGap = computed(() => {
  if (
    branchLayoutLines.value.length <= 1
  ) {
    return 0
  }

  /*
   * Dans une sortie de Fork qui transporte une ligne tout droit,
   * l'écart imposé par la Fork est la géométrie de référence.
   * Le recalcul local ne doit jamais déplacer S après un F5.
   */
  if (
    forkOutputPrimaryLineGap.value > 0
  ) {
    return Math.max(
      minimumLineGap.value,
      forkOutputPrimaryLineGap.value,
    )
  }

  /*
   * La Section nous donne l'emprise verticale des Fork présentes :
   *
   *   primaryDown + secondaryUp + 0.68em de respiration.
   *
   * Avec le corridor D/S désormais volontairement large, cette
   * emprise ne doit plus REMPLACER l'écart de base : elle doit
   * s'AJOUTER à lui.
   *
   * C'est précisément ce qui manquait sur la portion avant la Fork :
   * S restait un cran plus haut, alors qu'après la Fork elle était
   * déjà descendue avec la géométrie de sortie.
   *
   * On retire seulement les 0.68em de respiration déjà inclus dans
   * le calcul structurel, afin de n'ajouter que le déplacement réel
   * provoqué par les Fork.
   */
  const structuralForkMovement =
    Math.max(
      0,
      sectionStructuralPrimaryLineGap.value
      - 0.68,
    )

  return Math.max(
    minimumLineGap.value
    + structuralForkMovement,
    measuredPrimaryLineGap.value,
    sectionStructuralPrimaryLineGap.value,
  )
})

/*
 * Espace situé APRÈS une ligne du tableau visuel.
 *
 * Le dernier espace avant la ligne principale est
 * dynamique. Tous les autres restent compacts.
 */
function gapAfterBranchLine(
  index: number,
) {
  /*
   * Le slot de primary existe toujours dans la géométrie,
   * même lorsque son trait est masqué.
   *
   * Le premier espace du corridor reste donc l'espace D/S.
   * C'est précisément ce qui empêche S de se recentrer.
   */
  if (
    branchLayoutLines.value.length > 1
    && index === 0
  ) {
    return primaryLineGap.value
  }

  return minimumLineGap.value
}

/*
 * Hauteur totale réelle du corridor.
 *
 * Elle comprend :
 * - l'épaisseur de chaque ligne ;
 * - chaque espace entre deux lignes.
 *
 * En mono-ligne, le résultat reste strictement égal
 * à l'épaisseur historique de la ligne.
 */
const totalLineWidth = computed(() => {
  /*
   * La hauteur du corridor repose sur les SLOTS logiques.
   * Ainsi une Branch S seule garde la même hauteur / position
   * qu'une S située sous D dans un corridor D + S.
   */
  const count =
    Math.max(
      1,
      branchLayoutLines.value.length,
    )

  let total =
    lineWidth.value * count

  for (
    let index = 0;
    index < count - 1;
    index++
  ) {
    total +=
      gapAfterBranchLine(index)
  }

  return total
})

/*
 * Hauteur physique du SVG de rail.
 *
 * Les offsets verticaux de Branch.vue utilisent depuis l'origine
 * l'unité historique `sizeFactor * 16` pixels par em. Le SVG utilisait
 * pourtant `totalLineWidth` en em CSS, ce qui pouvait être plus petit.
 * Le trait était alors visuellement rogné au raccord avec une Fork.
 *
 * On ne change ni lineWidth, ni les offsets, ni le layout : on donne
 * simplement au SVG la hauteur correspondant à la même unité que celle
 * déjà utilisée pour positionner ses rails.
 */
const branchSvgHeightPx = computed(() =>
  totalLineWidth.value
  * sizeFactor.value
  * 16,
)

/*
 * Position verticale d'une ligne dans le SVG,
 * exprimée en em à partir du haut du corridor.
 */
function branchLineOffsetEm(
  visibleLineIndex: number,
) {
  const index =
    branchLayoutIndex(
      visibleLineIndex,
    )

  let offset =
    lineWidth.value / 2

  for (
    let currentIndex = 0;
    currentIndex < index;
    currentIndex++
  ) {
    offset +=
      lineWidth.value
      + gapAfterBranchLine(
        currentIndex,
      )
  }

  return offset
}

/*
 * Le SVG travaille en pixels.
 *
 * Le projet utilise déjà --base-size comme facteur
 * de conversion ; on conserve donc exactement
 * la même logique que le rendu historique.
 */
function branchLineOffset(
  index: number,
) {
  return (
    sizeFactor.value
    * 16
    * branchLineOffsetEm(index)
  )
}

/*
 * Décalage d'une ligne par rapport au centre logique
 * historique de la Branch.
 *
 * Cette valeur est utilisée par les overlays
 * (hors tarification / hors plan) afin qu'ils suivent
 * chaque ligne séparément au lieu de remplir tout
 * l'espace blanc entre les lignes.
 */
function branchLineCenterOffset(
  index: number,
) {
  return (
    sizeFactor.value
    * 16
    * (
      branchLineOffsetEm(index)
      - totalLineWidth.value / 2
    )
  )
}


/*
 * =========================================================
 * ZONE DE DROP = RAIL RÉELLEMENT VISIBLE
 * =========================================================
 *
 * Une sortie de Fork peut conserver plusieurs SLOTS logiques
 * (ex. D + S) alors qu'un seul rail est réellement dessiné.
 *
 * Exemple Fork S :
 *   slot D conservé
 *   S visible plus bas
 *
 * Le rail S était donc correctement dessiné plus bas, mais la zone
 * VueDraggable de la Branch restait au CENTRE du corridor.
 * Visuellement on lâchait le Stop sur S, alors que la vraie zone de
 * drop se trouvait ailleurs.
 *
 * On déplace uniquement le CONTENEUR draggable sur l'unique rail
 * visible. Aucun rail, aucune Fork et aucune donnée du projet ne bouge.
 */
const branchDropRailOffsetPx =
  computed(() => {
    if (branchLines.value.length !== 1) {
      return 0
    }

    return branchLineCenterOffset(0)
  })

const branchDropRailOffsetCss =
  computed(
    () =>
      `${branchDropRailOffsetPx.value}px`,
  )

/*
 * Mesure la place réellement prise par les noms
 * d'arrêts situés AU-DESSUS de la ligne principale.
 *
 * Exemple :
 *
 * "Aéroport Charles de Gaulle"
 *
 * Si son bloc monte haut, la ligne supplémentaire
 * monte automatiquement juste assez pour ne pas
 * traverser le texte.
 *
 * Si les noms sont courts ou placés dessous,
 * l'écart revient naturellement au minimum.
 */
function updateMultiLineSpacing() {
  if (
    !el.value
    || branchLines.value.length <= 1
  ) {
    measuredPrimaryLineGap.value = 0
    return
  }

  /*
   * =========================================================
   * RÈGLE DU CORRIDOR : RIEN NE TOUCHE RIEN
   * =========================================================
   *
   * À ce stade D et S restent DEUX RAILS DROITS.
   * Une différence d'appartenance des arrêts ne crée JAMAIS
   * automatiquement une pente / une bifurcation.
   *
   * L'unique rôle de ce calcul est d'augmenter l'espace entre
   * la dernière ligne supplémentaire (au-dessus) et primary
   * (en dessous) lorsqu'un contenu visuel risque de toucher
   * l'autre rail :
   *
   * - point d'arrêt ;
   * - nom ;
   * - sous-titre / nom de lieu ;
   * - correspondances ;
   * - tout descendant visible du Stop.
   *
   * On mesure les débordements PAR RAPPORT AU CENTRE DE LEUR
   * PROPRE RAIL. Le résultat est donc stable : agrandir l'écart
   * ne s'ajoute pas au calcul suivant.
   */
  const upperLine =
    branchLines.value[
      branchLines.value.length - 2
    ]

  const lowerLine =
    branchLines.value[
      branchLines.value.length - 1
    ]

  if (!upperLine || !lowerLine) {
    measuredPrimaryLineGap.value = 0
    return
  }

  const upperRail =
    el.value.querySelector<SVGGElement>(
      `.line > svg [data-line-id="${CSS.escape(upperLine.id)}"]`,
    )

  const lowerRail =
    el.value.querySelector<SVGGElement>(
      `.line > svg [data-line-id="${CSS.escape(lowerLine.id)}"]`,
    )

  if (!upperRail || !lowerRail) {
    measuredPrimaryLineGap.value =
      minimumLineGap.value
    return
  }

  const upperRailRect =
    editorLayoutRect(upperRail)

  const lowerRailRect =
    editorLayoutRect(lowerRail)

  const upperCenterY =
    upperRailRect.top
    + upperRailRect.height / 2

  const lowerCenterY =
    lowerRailRect.top
    + lowerRailRect.height / 2

  let upperDownPx =
    upperRailRect.height / 2

  let lowerUpPx =
    lowerRailRect.height / 2

  const stopElements =
    el.value.querySelectorAll<HTMLElement>(
      '.stop-wrapper',
    )

  function displayedIds(
    stopElement: HTMLElement,
  ) {
    const ids =
      (stopElement.getAttribute(
        'data-line-ids',
      ) ?? '')
        .split(/\s+/)
        .map(id => id.trim())
        .filter(Boolean)

    return ids.length > 0
      ? ids
      : implicitStopLineIdsForBranch()
  }

  function visibleRects(
    stopElement: HTMLElement,
  ) {
    const candidates = [
      stopElement,
      ...Array.from(
        stopElement.querySelectorAll<HTMLElement>(
          '*',
        ),
      ),
    ]

    return candidates
      .filter((candidate) => {
        const style =
          window.getComputedStyle(candidate)

        if (
          style.display === 'none'
          || style.visibility === 'hidden'
          || Number.parseFloat(
            style.opacity || '1',
          ) === 0
        ) {
          return false
        }

        const rect =
          editorLayoutRect(candidate)

        return (
          rect.width > 0
          && rect.height > 0
        )
      })
      .map(candidate =>
        editorLayoutRect(candidate),
      )
  }

  stopElements.forEach((stopElement) => {
    const ids =
      displayedIds(stopElement)

    /*
     * Un arrêt partagé appartient aux deux rails :
     * son marqueur de liaison est volontairement autorisé à
     * occuper l'espace ENTRE les rails. On ne l'utilise donc
     * pas pour repousser artificiellement D et S à l'infini.
     *
     * Les arrêts exclusifs, eux, doivent rester entièrement
     * dans leur propre territoire.
     */
    if (ids.length !== 1) {
      return
    }

    const [lineId] = ids
    const rects =
      visibleRects(stopElement)

    if (lineId === upperLine.id) {
      rects.forEach((rect) => {
        upperDownPx =
          Math.max(
            upperDownPx,
            rect.bottom - upperCenterY,
          )
      })
    }

    if (lineId === lowerLine.id) {
      rects.forEach((rect) => {
        lowerUpPx =
          Math.max(
            lowerUpPx,
            lowerCenterY - rect.top,
          )
      })
    }
  })

  /*
   * =========================================================
   * FOURCHES : CLEARANCE DÉTERMINISTE
   * =========================================================
   *
   * SectionEditor expose l'encombrement intrinsèque des Fork
   * en em via des variables CSS. On ne dépend donc plus de la
   * position DOM actuelle des Fork, ce qui supprime la différence
   * entre le rendu immédiat et le rendu après F5.
   */
  const sectionStyle =
    window.getComputedStyle(
      el.value,
    )

  function inheritedEm(
    name: string,
  ) {
    const value =
      Number.parseFloat(
        sectionStyle
          .getPropertyValue(name)
          .trim(),
      )

    return Number.isFinite(value)
      ? Math.max(0, value)
      : 0
  }

  const forkPrimaryDownEm =
    inheritedEm(
      '--fork-primary-down-em',
    )

  const forkSecondaryUpEm =
    inheritedEm(
      '--fork-secondary-up-em',
    )


  const pixelsPerEm =
    Math.max(
      1,
      sizeFactor.value * 16,
    )

  /*
   * D est le rail principal haut, S (ou autre ligne additionnelle)
   * est située dessous. La Fork D peut déborder vers le bas et la
   * Fork secondaire vers le haut.
   */
  if (upperLine.id === 'primary') {
    upperDownPx =
      Math.max(
        upperDownPx,
        forkPrimaryDownEm
        * pixelsPerEm
        + lineWidth.value
        * pixelsPerEm / 2,
      )
  }

  if (lowerLine.id !== 'primary') {
    lowerUpPx =
      Math.max(
        lowerUpPx,
        forkSecondaryUpEm
        * pixelsPerEm
        + lineWidth.value
        * pixelsPerEm / 2,
      )
  }

  const safetyPx =
    Math.max(
      12,
      /*
       * Le corridor est maintenant plus large globalement.
       * Cette marge garde encore de l'air autour des noms et
       * correspondances, sans déplacer leur contenu séparément.
       */
      pixelsPerEm * 0.82,
    )

  /*
   * Distance nécessaire entre les CENTRES des deux rails.
   */
  const requiredCentersPx =
    upperDownPx
    + lowerUpPx
    + safetyPx

  /*
   * gapAfterBranchLine() représente l'espace LIBRE entre les
   * deux traits, donc on retire une épaisseur complète de rail.
   */
  const requiredGapEm =
    Math.max(
      minimumLineGap.value,
      requiredCentersPx / pixelsPerEm
      - lineWidth.value,
    )

  if (
    Math.abs(
      measuredPrimaryLineGap.value
      - requiredGapEm,
    ) > 0.02
  ) {
    measuredPrimaryLineGap.value =
      requiredGapEm
  }
}

/*
 * Un assemblage correspond à une suite complète
 * d'arrêts consécutifs possédant exactement
 * le même ensemble de correspondances.
 */
interface ConnectionBridge {
  key: string
  path: string
}

const connectionBridges =
  ref<ConnectionBridge[]>([])


/*
 * Prolongement très simple d'un rail jusqu'à la Fork suivante.
 *
 * La Branch garde la main sur son propre rail :
 * elle ne change ni de ligne, ni de hauteur, ni de topologie.
 * Elle continue seulement horizontalement jusqu'à l'entrée
 * de la bifurcation qui cible cette même ligne.
 */
interface LineToForkExtension {
  key: string
  lineId: string
  path: string
  color: string
}

const lineToForkExtensions =
  ref<LineToForkExtension[]>([])

let lineToForkMutationObserver:
  MutationObserver | null = null

interface OutOfFareZoneSegment {
  lineIds: string[]
  key: string
  startX: number
  endX: number
}

const outOfFareZoneSegments =
  ref<OutOfFareZoneSegment[]>([])

/*
 * Segments visuels liés aux arrêts
 * "hors plan / atténués".
 *
 * SOLID :
 * raccord entre un arrêt normal
 * et un arrêt hors plan.
 *
 * DASHED :
 * raccord entre deux arrêts
 * hors plan consécutifs.
 */
interface OffLineSegment {
  key: string
  startX: number
  endX: number
  style: 'SOLID' | 'DASHED'
}

const offLineSegments =
  ref<OffLineSegment[]>([])

/*
 * =========================================================
 * SÉPARATION LÉGÈRE DES LIGNES
 * =========================================================
 *
 * Lorsqu'un corridor commun se termine sur un arrêt
 * partagé, cet arrêt devient le point de départ d'une
 * vraie séparation visuelle.
 *
 * Chaque rail :
 * - reste d'abord droit après le dernier arrêt commun ;
 * - réserve automatiquement la place prise par les
 *   correspondances de cet arrêt ;
 * - commence ensuite une vraie diagonale haute et nette ;
 * - continue enfin parfaitement droit dans sa
 *   nouvelle position.
 *
 * Il ne s'agit plus d'une petite courbe douce :
 * le rendu doit réellement se lire comme une fourche.
 */
interface MultiLineSeparationCue {
  key: string
  path: string
  color: string
  maskPath?: string
}

const multiLineSeparationCues =
  ref<MultiLineSeparationCue[]>([])

/*
 * =========================================================
 * CHANGEMENT D'IDENTITÉ DE LIGNE APRÈS UN ARRÊT
 * =========================================================
 *
 * StopPropertiesDialog peut maintenant définir librement
 * l'identité utilisée après un arrêt :
 *
 * - mode ;
 * - indice ;
 * - couleur automatique issue de l'indice.
 *
 * Cette nouvelle identité n'a PAS besoin d'exister dans
 * "Lignes de cette branche".
 *
 * Exemple :
 *
 * RER C -------- Versailles -------- Ligne V
 *
 * La branche reste donc mono-ligne si on le souhaite,
 * mais une portion du même tracé peut changer d'identité.
 *
 * lineAfterStopId est conservé uniquement pour les projets
 * créés avec la première version expérimentale du système.
 */
type MultiLineTransitionStopData = Stop['$stop'] & {
  lineIds?: string[]
  lineAfterStopId?: string | null
  lineAfterStopMode?: Mode | null
  lineAfterStopIndex?: LineIndex | null
  lineAfterStopColor?: string | null
}

interface TransitionLineIdentity {
  id: string
  mode: Mode
  index: LineIndex | null
  color: string
}

interface LineIdentityChangeVisual {
  key: string
  path: string
  color: string
  sourceLineId: string
  startX: number
  endX: number
}

const lineIdentityChangeVisuals =
  ref<LineIdentityChangeVisual[]>([])


/*
 * Bornes du rail pour les vraies extrémités libres.
 * Le calcul ne change rien aux sections intermédiaires, aux fourches,
 * aux boucles ni aux couloirs multi-lignes (notamment le RER C).
 */
const horizontalTerminusStartX = ref<number | null>(null)
const horizontalTerminusEndX = ref<number | null>(null)

/*
 * Retrouve l'identité demandée sur un arrêt.
 *
 * Priorité :
 *
 * 1. nouvelle identité libre enregistrée directement
 *    sur l'arrêt ;
 * 2. ancien lineAfterStopId, pour compatibilité avec
 *    les projets déjà créés pendant nos essais.
 */
function transitionIdentityOnStop(
  stop: Stop,
): TransitionLineIdentity | null {
  const data = stop.$stop as MultiLineTransitionStopData

  if (data.lineAfterStopMode) {
    return {
      id:
        `transition-${stop.id}`,
      mode:
        data.lineAfterStopMode,
      index:
        data.lineAfterStopIndex
        ?? null,
      color:
        data.lineAfterStopColor
        || '#000000',
    }
  }

  if (!data.lineAfterStopId) {
    return null
  }

  const branchLine =
    branchLines.value.find(
      line =>
        line.id === data.lineAfterStopId,
    )

  if (!branchLine) {
    return null
  }

  return {
    id:
      branchLine.id,
    mode:
      branchLine.mode,
    index:
      branchLine.index,
    color:
      branchLine.color,
  }
}

let resizeObserver:
  ResizeObserver | null = null

let mutationObserver:
  MutationObserver | null = null

/*
 * Observe les éléments structurels voisins (notamment les Fork)
 * dans la même Section. Sans cela, une Fork ajoutée APRÈS le
 * montage de la Branch n'entrait dans le calcul d'espacement
 * qu'au prochain rechargement de page.
 */
let sectionStyleObserver:
  MutationObserver | null = null

let bridgeUpdateFrame:
  number | null = null

/*
 * Liste logique des arrêts de la branche.
 *
 * Spacer et AreaSeparator servent uniquement
 * au dessin : ils n'interrompent pas la suite
 * logique des stations.
 */
const branchStops = computed(() =>
  elements.value.filter(
    (element): element is Stop =>
      '$stop' in element,
  ),
)

const BUS_AREA_START_KEY = '__start__'

interface BusAreaBoundaryVisual {
  x: number
  cityKey: string | null
  zoneKey: string | null
}

interface BusAreaNamedRegion {
  key: string
  startX: number
  endX: number
  label: string
}

interface BusAreaHitRegion {
  startX: number
  endX: number
  cityRegionKey: string
  zoneRegionKey: string
  cityName: string
  zoneName: string | null
}

const busAreaBoundaryVisuals =
  ref<BusAreaBoundaryVisual[]>([])

const busCityVisualRegions =
  ref<BusAreaNamedRegion[]>([])

const busZoneVisualRegions =
  ref<BusAreaNamedRegion[]>([])

const busAreaHitRegions =
  ref<BusAreaHitRegion[]>([])

const busAreaRailY = ref(0)
const busAreaBaselineY = ref(0)
const busAreaBottomY = ref(0)
const busAreaWrapperHeight = ref(0)

const activeBusAreaCityRegionKey =
  ref<string | null>(null)

const activeBusAreaZoneRegionKey =
  ref<string | null>(null)

const activeBusAreaRegionIndex = ref(0)

const showBusAreaRegionProperties = ref(false)

const busAreaExtraBottom = computed(() => {
  if (
    !isBusAreaMode.value
    || busAreaHitRegions.value.length === 0
  ) {
    return '0px'
  }

  return `${Math.max(
    0,
    busAreaBottomY.value
    - busAreaWrapperHeight.value
    + 8,
  )}px`
})

function openBusAreaRegion(
  region: BusAreaHitRegion,
  index: number,
) {
  activeBusAreaCityRegionKey.value =
    region.cityRegionKey

  activeBusAreaZoneRegionKey.value =
    region.zoneRegionKey

  activeBusAreaRegionIndex.value = index
  showBusAreaRegionProperties.value = true
}


interface ParentForkContext {
  fork: Fork
  sourceBranch: Branch
  outputIndex: 0 | 1
}

/*
 * Retrouve la Fork propriétaire de CETTE Branch directement dans
 * project.line.topology.
 *
 * Aucun DOM n'est utilisé ici. Donc le résultat est identique :
 * - juste après l'édition ;
 * - après F5.
 */
function findParentForkContext(
  targetBranchId: string,
): ParentForkContext | null {
  type LinkedForkData =
    Fork['$fork'] & {
      parallelBranchesId?: string
    }

  type LinkedParallelData =
    ParallelBranches['$parallelBranches'] & {
      forkId?: string
    }

  function sourceBranchForFork(
    elements: LineElement[],
    forkIndex: number,
    fork: Fork,
  ): Branch | null {
    const step =
      fork.$fork.toward === 'LEFT'
        ? 1
        : -1

    for (
      let index = forkIndex + step;
      index >= 0
      && index < elements.length;
      index += step
    ) {
      const candidate =
        elements[index]

      if ('$branch' in candidate) {
        return candidate
      }

      if ('$parallelBranches' in candidate) {
        continue
      }

      if ('$fork' in candidate) {
        break
      }
    }

    return null
  }

  function scanSection(
    currentSection: LineSection,
    ownerFork: Fork | null = null,
    ownerForkSourceBranch: Branch | null = null,
    ownerOutputIndex: 0 | 1 | null = null,
  ): ParentForkContext | null {
    const sectionElements =
      currentSection.$lineSection.elements
      ?? []

    for (
      let elementIndex = 0;
      elementIndex < sectionElements.length;
      elementIndex++
    ) {
      const element =
        sectionElements[elementIndex]

      if ('$branch' in element) {
        if (
          element.id === targetBranchId
          && ownerFork
          && ownerForkSourceBranch
          && ownerOutputIndex !== null
        ) {
          return {
            fork:
              ownerFork,

            sourceBranch:
              ownerForkSourceBranch,

            outputIndex:
              ownerOutputIndex,
          }
        }

        continue
      }

      if ('$parallelBranches' in element) {
        const linkedForkId =
          (
            element.$parallelBranches as LinkedParallelData
          ).forkId

        const linkedForkIndex =
          linkedForkId
            ? sectionElements.findIndex(
                candidate =>
                  '$fork' in candidate
                  && candidate.id
                    === linkedForkId,
              )
            : -1

        const linkedFork =
          linkedForkIndex >= 0
            ? sectionElements[
                linkedForkIndex
              ]
            : null

        const actualFork =
          linkedFork
          && '$fork' in linkedFork
            ? linkedFork
            : ownerFork

        const actualSourceBranch =
          actualFork
          && '$fork' in actualFork
          && linkedForkIndex >= 0
            ? sourceBranchForFork(
                sectionElements,
                linkedForkIndex,
                actualFork,
              )
            : ownerForkSourceBranch

        const childSections =
          element.$parallelBranches.sections
          ?? []

        for (
          let index = 0;
          index < childSections.length;
          index++
        ) {
          const found =
            scanSection(
              childSections[index],
              actualFork,
              actualSourceBranch,
              linkedForkIndex >= 0
                ? index as 0 | 1
                : ownerOutputIndex,
            )

          if (found) {
            return found
          }
        }

        continue
      }

      if ('$fork' in element) {
        const linkedPairId =
          (
            element.$fork as LinkedForkData
          ).parallelBranchesId

        /*
         * Une Fork appairée possède ses sorties dans le vrai
         * ParallelBranches sibling, qui sera parcouru séparément.
         */
        if (linkedPairId) {
          continue
        }

        /*
         * Compatibilité avec les anciens projets encore autonomes.
         */
        const sourceBranch =
          sourceBranchForFork(
            sectionElements,
            elementIndex,
            element,
          )

        if (!sourceBranch) {
          continue
        }

        const childSections =
          element.$fork.sections
          ?? []

        for (
          let index = 0;
          index < childSections.length;
          index++
        ) {
          const found =
            scanSection(
              childSections[index],
              element,
              sourceBranch,
              index as 0 | 1,
            )

          if (found) {
            return found
          }
        }
      }
    }

    return null
  }

  for (
    const rootSection
    of project.line.topology ?? []
  ) {
    const found =
      scanSection(
        rootSection,
      )

    if (found) {
      return found
    }
  }

  return null
}


function stopRequestedLineIds() {
  const ids =
    new Set<string>()

  for (
    const stop
    of branchStops.value
  ) {
    const stored =
      (
        stop.$stop as Stop['$stop'] & {
          lineIds?: string[]
        }
      ).lineIds

    if (
      !stored
      || stored.length === 0
    ) {
      implicitStopLineIdsForBranch()
        .forEach(
          lineId =>
            ids.add(lineId),
        )

      continue
    }

    stored.forEach(
      lineId =>
        ids.add(lineId),
    )
  }

  return ids
}

/*
 * Une ligne non ciblée par la Fork n'a le droit de continuer que
 * dans UNE sortie.
 *
 * D + S, Fork D :
 * - sortie haute : D
 * - sortie basse : D + S
 */
function lineBelongsToForkOutput(
  context: ParentForkContext,
  lineId: string,
) {
  const targetLineId =
    context.fork.$fork.lineId
    || 'primary'

  if (lineId === targetLineId) {
    return true
  }

  const inputIds = [
    ...(
      context.sourceBranch.$branch.primaryLineVisible
      !== false
        ? ['primary']
        : []
    ),

    ...(
      context.sourceBranch.$branch.additionalLines
      ?? []
    ).map(
      line =>
        line.id,
    ),
  ]

  const targetRank =
    inputIds.indexOf(
      targetLineId,
    )

  const lineRank =
    inputIds.indexOf(
      lineId,
    )

  if (
    targetRank < 0
    || lineRank < 0
  ) {
    return false
  }

  const topOutputIndex: 0 | 1 =
    context.fork.$fork.linksOffset[0]
      >= context.fork.$fork.linksOffset[1]
      ? 0
      : 1

  const bottomOutputIndex: 0 | 1 =
    topOutputIndex === 0
      ? 1
      : 0

  const destination =
    lineRank < targetRank
      ? topOutputIndex
      : bottomOutputIndex

  return (
    destination
    === context.outputIndex
  )
}

/*
 * C'est le déclencheur qui manquait.
 *
 * Quand l'utilisateur coche S sur un arrêt de la sortie :
 * Branch.vue ajoute immédiatement S à CETTE Branch de sortie,
 * uniquement si S existe dans le corridor d'entrée et si cette
 * sortie est bien celle dans laquelle S doit continuer.
 *
 * passthroughLineIds garde ensuite S invisible dès qu'aucun arrêt
 * ne la demande.
 */
function ensureRequestedForkLinesImmediately() {
  const context =
    findParentForkContext(
      branch.value.id,
    )

  if (!context) {
    return
  }

  const requested =
    stopRequestedLineIds()

  if (requested.size === 0) {
    return
  }

  const targetLineId =
    context.fork.$fork.lineId
    || 'primary'

  const branchData =
    branch.value.$branch as BranchWithPassthrough

  const nextPassthrough =
    new Set(
      branchData.passthroughLineIds
      ?? [],
    )

  for (
    const lineId
    of requested
  ) {
    if (
      !lineBelongsToForkOutput(
        context,
        lineId,
      )
    ) {
      continue
    }

    if (lineId === 'primary') {
      if (
        branch.value.$branch.primaryLineVisible
        === false
      ) {
        branch.value.$branch.primaryLineVisible =
          true
      }

      if (
        targetLineId !== 'primary'
      ) {
        nextPassthrough.add(
          'primary',
        )
      }

      continue
    }

    const sourceLine =
      (
        context.sourceBranch
          .$branch
          .additionalLines
        ?? []
      ).find(
        line =>
          line.id === lineId,
      )

    if (!sourceLine) {
      continue
    }

    const alreadyPresent =
      (
        branch.value.$branch.additionalLines
        ?? []
      ).some(
        line =>
          line.id === lineId,
      )

    if (!alreadyPresent) {
      branch.value.$branch.additionalLines = [
        ...(
          branch.value.$branch.additionalLines
          ?? []
        ),
        {
          ...sourceLine,
        },
      ]
    }

    if (
      lineId !== targetLineId
    ) {
      nextPassthrough.add(
        lineId,
      )
    }
  }

  const nextPassthroughIds =
    Array.from(
      nextPassthrough,
    )

  if (
    JSON.stringify(
      branchData.passthroughLineIds
      ?? [],
    )
    !== JSON.stringify(
      nextPassthroughIds,
    )
  ) {
    branchData.passthroughLineIds =
      nextPassthroughIds
  }
}

const stopLineMembershipSignature =
  computed(() =>
    JSON.stringify(
      branchStops.value.map(
        stop => ({
          id:
            stop.id,

          lineIds:
            (
              stop.$stop as Stop['$stop'] & {
                lineIds?: string[]
              }
            ).lineIds
            ?? [],
        }),
      ),
    ),
  )

watch(
  stopLineMembershipSignature,
  async () => {
    ensureRequestedForkLinesImmediately()

    await nextTick()

    scheduleConnectionBridgeUpdate()
  },
  {
    immediate: true,
    flush: 'post',
  },
)

/*
 * Groupe logique d'arrêts consécutifs situés
 * hors de la zone tarifaire principale.
 */
interface OutOfFareZoneGroup {
  key: string
  stops: Stop[]
}

interface OutOfFareZoneVisualZone {
  key: string
  startX: number
  endX: number
  top: number
  bottom: number
  labelTop: number
}

const outOfFareZoneVisualZones =
  ref<OutOfFareZoneVisualZone[]>([])

/*
 * Détecte automatiquement les groupes d'arrêts
 * consécutifs marqués "Hors de la zone tarifaire".
 *
 * Spacer et AreaSeparator sont ignorés puisque
 * branchStops contient uniquement les arrêts.
 *
 * Un arrêt normal interrompt immédiatement le groupe.
 */
const outOfFareZoneGroups = computed<
  OutOfFareZoneGroup[]
>(() => {
  const groups: OutOfFareZoneGroup[] = []

  let currentGroup: Stop[] = []

  function addCurrentGroup() {
    if (currentGroup.length === 0) {
      return
    }

    groups.push({
      /*
       * L'identité de la zone repose sur les arrêts
       * réellement hors tarification.
       *
       * Elle reste donc indépendante des autres
       * groupes présents dans la branche.
       */
      key:
        `out-of-fare-zone-group`
        + `-${currentGroup
          .map(stop => stop.id)
          .join('-')}`,
      stops: currentGroup,
    })

    currentGroup = []
  }

  branchStops.value.forEach((stop) => {
    if (stop.$stop.outOfFareZone === true) {
      currentGroup.push(stop)
      return
    }

    /*
     * Un arrêt normal coupe obligatoirement
     * la zone hors tarification.
     */
    addCurrentGroup()
  })

  addCurrentGroup()

  return groups
})

/*
 * Retrouve l'élément DOM correspondant
 * à un arrêt précis.
 */
function findStopElement(
  stopId: string,
) {
  if (!el.value) {
    return null
  }

  const stopElements =
    el.value.querySelectorAll<HTMLElement>(
      '.stop-wrapper[data-id]',
    )

  return Array.from(
    stopElements,
  ).find(
    stopElement =>
      stopElement.getAttribute('data-id')
      === stopId,
  ) ?? null
}

/*
 * Lit l'appartenance multi-lignes exposée par Stop.vue.
 *
 * Un arrêt ancien ou dépourvu de data-line-ids reste
 * considéré comme appartenant à la ligne principale.
 */
function stopDisplayedLineIds(
  stopElement: HTMLElement,
) {
  const ids =
    (stopElement.getAttribute('data-line-ids') ?? '')
      .split(/\s+/)
      .map(id => id.trim())
      .filter(Boolean)

  if (ids.length > 0) {
    return ids
  }

  /*
   * Compatibilité :
   * - corridor normal : ancien arrêt => primary ;
   * - Branch S seule : ancien arrêt => première ligne visible,
   *   afin de ne pas remettre le Stop au centre du slot primary.
   */
  return implicitStopLineIdsForBranch()
}

/*
 * Appartenance logique d'un arrêt lue directement dans
 * les données du projet.
 *
 * On conserve exactement la même compatibilité que Stop.vue :
 * un ancien arrêt sans lineIds appartient à "primary".
 */
function stopStoredLineIds(
  stop: Stop,
) {
  const data =
    stop.$stop as MultiLineTransitionStopData

  const stored =
    data.lineIds

  if (
    !stored
    || stored.length === 0
  ) {
    return implicitStopLineIdsForBranch()
  }

  const availableIds =
    new Set(
      branchLines.value.map(
        branchLine =>
          branchLine.id,
      ),
    )

  const validIds =
    stored.filter(
      id =>
        availableIds.has(id),
    )

  return validIds.length > 0
    ? validIds
    : (
        branchLines.value[0]
          ? [branchLines.value[0].id]
          : ['primary']
      )
}

/*
 * Ligne physique sur laquelle on applique le changement.
 *
 * Une transition libre ne crée pas un deuxième rail :
 * elle repeint le rail réellement desservi par l'arrêt.
 *
 * Si l'arrêt est partagé par plusieurs lignes, on préfère
 * la ligne principale lorsqu'elle fait partie de l'arrêt ;
 * sinon on utilise la première ligne desservie.
 *
 * Une sélection explicite du rail source pourra être ajoutée
 * plus tard pour les cas multi-lignes très complexes.
 */
function sourceLineIdForIdentityChange(
  stop: Stop,
) {
  const ids =
    stopStoredLineIds(stop)

  if (ids.includes('primary')) {
    return 'primary'
  }

  return (
    ids[0]
    ?? 'primary'
  )
}

/*
 * Construit les portions colorées correspondant aux
 * changements d'identité locaux enregistrés sur les arrêts.
 *
 * Le chemin part exactement du centre de l'arrêt.
 * Il s'arrête au prochain changement d'identité, ou à
 * l'extrémité de la branche.
 *
 * Les points intermédiaires suivent les positions réelles
 * des arrêts du rail source afin de rester compatibles avec
 * la géométrie multi-lignes et les fourches déjà calculées.
 */
function updateLineIdentityChangeVisuals() {
  if (
    !el.value
    || !line.value
  ) {
    lineIdentityChangeVisuals.value = []
    return
  }

  const wrapperRect =
    editorLayoutRect(el.value)

  const lineRect =
    editorLayoutRect(line.value)

  const corridorCenterY =
    lineRect.top
    - wrapperRect.top
    + lineRect.height / 2

  const stopElements =
    branchStops.value.map(
      stop =>
        findStopElement(stop.id),
    )

  /*
   * Le changement de ligne est strictement LOCAL à l'arrêt.
   * On nettoie donc d'abord toutes les décorations calculées
   * lors de la passe précédente.
   */
  stopElements.forEach((stopElement) => {
    if (!stopElement) {
      return
    }

    stopElement.classList.remove(
      'line-identity-changed-stop',
      'line-identity-boundary-stop',
    )

    stopElement.style.removeProperty(
      '--line-identity-change-color',
    )
    stopElement.style.removeProperty(
      '--line-identity-boundary-color',
    )
  })

  const visuals:
    LineIdentityChangeVisual[] = []

  branchStops.value.forEach(
    (stop, stopIndex) => {
      const identity =
        transitionIdentityOnStop(stop)

      if (!identity) {
        return
      }

      const stopElement =
        stopElements[stopIndex]

      if (!stopElement) {
        return
      }

      const sourceLineId =
        sourceLineIdForIdentityChange(
          stop,
        )

      const currentMarker =
        stopMarkerHorizontalEdges(
          stopElement,
          wrapperRect,
        )

      const previousElement =
        stopIndex > 0
          ? stopElements[stopIndex - 1]
          : null

      const nextElement =
        stopIndex
          < stopElements.length - 1
          ? stopElements[stopIndex + 1]
          : null

      const previousMarker =
        previousElement
          ? stopMarkerHorizontalEdges(
              previousElement,
              wrapperRect,
            )
          : null

      const nextMarker =
        nextElement
          ? stopMarkerHorizontalEdges(
              nextElement,
              wrapperRect,
            )
          : null

      /*
       * Règle visuelle exacte :
       * - le rouge démarre sous le CENTRE du point coché afin
       *   d'arriver jusqu'à son bord droit sans laisser de violet ;
       * - il s'arrête au BORD GAUCHE du point suivant afin de ne
       *   jamais passer sous ce point non coché ni réapparaître
       *   sur sa droite.
       *
       * Si le dernier arrêt de la branche est coché, on applique
       * la même logique dans le sens inverse : bord droit de
       * l'arrêt précédent -> centre du dernier arrêt.
       */
      let startX = currentMarker.center
      let endX =
        nextMarker?.left
        ?? currentMarker.center

      if (
        nextMarker == null
        && previousMarker != null
      ) {
        startX = previousMarker.right
        endX = currentMarker.center
      }

      if (endX <= startX) {
        return
      }

      const y =
        corridorCenterY
        + displayedLineCenterOffsetAtStop(
          sourceLineId,
          stopIndex,
          stopElements,
        )

      stopElement.classList.add(
        'line-identity-changed-stop',
      )

      stopElement.style.setProperty(
        '--line-identity-change-color',
        identity.color,
      )

      /*
       * Seul l'arrêt sur lequel l'utilisateur a activé
       * « Changer de ligne sur cet arrêt » reprend la couleur
       * locale sur son contour.
       *
       * L'arrêt suivant reste totalement dans son style normal
       * tant qu'il n'est pas lui-même configuré.
       */
      stopElement.classList.add(
        'line-identity-boundary-stop',
      )
      stopElement.style.setProperty(
        '--line-identity-boundary-color',
        identity.color,
      )

      visuals.push({
        key:
          `line-identity-stop`
          + `-${stop.id}`
          + `-${identity.mode}`
          + `-${String(
            identity.index ?? '',
          )}`,
        path:
          `M ${startX} ${y} L ${endX} ${y}`,
        color:
          identity.color,
        sourceLineId,
        startX,
        endX,
      })
    },
  )

  lineIdentityChangeVisuals.value =
    visuals
}

/*
 * Segments de la ligne historique qui doivent rester visibles.
 *
 * Contrairement aux versions précédentes, on ne recouvre plus
 * l'ancienne couleur avec un trait plus large.
 *
 * On NE DESSINE tout simplement PAS la couleur d'origine sous
 * une portion dont l'identité change.
 *
 * Résultat :
 * - aucun liseré jaune possible ;
 * - aucune surépaisseur ;
 * - aucune bordure artificielle.
 */
function baseLineVisibleSegments(
  lineId: string,
) {
  const {
    startX: routeStartX,
    endX: routeEndX,
  } = visibleRailBounds()

  if (routeEndX <= routeStartX) {
    return []
  }

  const ranges =
    lineIdentityChangeVisuals.value
      .filter(
        visual =>
          visual.sourceLineId === lineId,
      )
      .map(visual => ({
        startX:
          Math.max(
            routeStartX,
            Math.min(
              routeEndX,
              visual.startX,
            ),
          ),
        endX:
          Math.max(
            routeStartX,
            Math.min(
              routeEndX,
              visual.endX,
            ),
          ),
      }))
      .filter(
        range =>
          range.endX > range.startX,
      )
      .sort(
        (first, second) =>
          first.startX - second.startX,
      )

  if (ranges.length === 0) {
    return [
      {
        key: `${lineId}-full`,
        startX: routeStartX,
        endX: routeEndX,
      },
    ]
  }

  const segments:
    Array<{
      key: string
      startX: number
      endX: number
    }> = []

  let cursor = routeStartX

  ranges.forEach((range, index) => {
    if (range.startX > cursor) {
      segments.push({
        key:
          `${lineId}-before-${index}`,
        startX: cursor,
        endX: range.startX,
      })
    }

    cursor =
      Math.max(
        cursor,
        range.endX,
      )
  })

  if (cursor < routeEndX) {
    segments.push({
      key: `${lineId}-after`,
      startX: cursor,
      endX: routeEndX,
    })
  }

  return segments
}

/*
 * Portions de remplacement d'une ligne donnée.
 *
 * En mono-ligne elles sont dessinées directement dans le
 * même <g> SVG que la ligne historique. Cela garantit une
 * hauteur strictement identique, au pixel près.
 */
function lineIdentitySegmentsForLine(
  lineId: string,
) {
  const {
    startX: routeStartX,
    endX: routeEndX,
  } = visibleRailBounds()

  return lineIdentityChangeVisuals.value
    .filter(
      visual =>
        visual.sourceLineId === lineId,
    )
    .map(visual => ({
      key: `${visual.key}-same-rail`,
      startX:
        Math.max(
          routeStartX,
          visual.startX,
        ),
      endX:
        Math.min(
          routeEndX,
          visual.endX,
        ),
      color: visual.color,
    }))
    .filter(
      segment =>
        segment.endX > segment.startX,
    )
}


/*
 * Mesure l'espace horizontal réellement occupé par les
 * correspondances au dernier arrêt commun.
 *
 * La fourche ne doit jamais démarrer au milieu des
 * pictogrammes RER / Tram / Bus / etc.
 *
 * On laisse donc les deux rails continuer DROITS après
 * l'arrêt, juste assez longtemps pour dépasser le bloc
 * de correspondances, puis seulement on commence la pente.
 *
 * Si l'arrêt n'a presque rien dessous, le tronçon droit
 * reste court : aucun grand espace fixe inutile.
 */
function forkStraightClearance(
  forkElement: HTMLElement,
  wrapperRect: DOMRect,
  direction: number,
) {
  const forkX =
    stopAnchorX(
      forkElement,
      wrapperRect,
    )

  const connections =
    forkElement.querySelector<HTMLElement>(
      '.connections',
    )

  /*
   * Même sans correspondance, une petite portion droite
   * rend la naissance de la fourche beaucoup plus propre.
   */
  const minimumClearance =
    Math.max(
      16,
      sizeFactor.value * 16 * 0.9,
    )

  if (!connections) {
    return minimumClearance
  }

  const visualElements = [
    connections,
    ...Array.from(
      connections.querySelectorAll<HTMLElement>(
        '*',
      ),
    ),
  ]

  let furthestX =
    forkX

  visualElements.forEach((element) => {
    const style =
      window.getComputedStyle(element)

    if (
      style.display === 'none'
      || style.visibility === 'hidden'
    ) {
      return
    }

    const rect =
      editorLayoutRect(element)

    if (
      rect.width === 0
      || rect.height === 0
    ) {
      return
    }

    if (direction >= 0) {
      furthestX =
        Math.max(
          furthestX,
          rect.right - wrapperRect.left,
        )
    }
    else {
      furthestX =
        Math.min(
          furthestX,
          rect.left - wrapperRect.left,
        )
    }
  })

  const occupied =
    direction >= 0
      ? furthestX - forkX
      : forkX - furthestX

  const safetyPadding =
    Math.max(
      10,
      sizeFactor.value * 16 * 0.55,
    )

  return Math.max(
    minimumClearance,
    occupied + safetyPadding,
  )
}

/*
 * =========================================================
 * POSITION RÉELLE DES ARRÊTS SUR LEURS LIGNES
 * =========================================================
 *
 * Stop.vue expose maintenant data-line-ids.
 *
 * Branch.vue connaît, lui, la position verticale exacte de
 * chaque rail, y compris l'écart dynamique calculé à partir
 * des noms d'arrêts.
 *
 * On réunit donc ici les deux informations :
 *
 * - arrêt sur une seule ligne :
 *   son marqueur / nom / correspondances suivent ce rail ;
 *
 * - arrêt partagé :
 *   son centre est placé au milieu des rails sélectionnés
 *   et on expose la hauteur totale à Stop.vue via des
 *   variables CSS pour construire ensuite un marqueur commun.
 *
 * IMPORTANT :
 * on utilise "top" sur le wrapper plutôt que "transform"
 * afin de ne pas gêner VueDraggable / les autres effets qui
 * peuvent déjà utiliser transform.
 */
/*
 * =========================================================
 * RÉPARTITION HORIZONTALE INDÉPENDANTE APRÈS UNE FOURCHE
 * =========================================================
 *
 * Une Branch conserve une seule liste d'éléments pour rester
 * compatible avec tout l'éditeur existant.
 *
 * Visuellement, en revanche, chaque ligne séparée doit avoir
 * sa PROPRE suite d'arrêts.
 *
 * Sans ce recalcul, les arrêts du Métro 17 peuvent se retrouver
 * "après" tous ceux du Métro 16 simplement parce qu'ils arrivent
 * plus tard dans le tableau global.
 *
 * Ici :
 * - le dernier arrêt commun reste le point de départ ;
 * - les arrêts exclusifs de chaque ligne sont redistribués
 *   indépendamment entre la fourche et la fin du tracé ;
 * - le premier arrêt du 17 commence donc juste après la fourche,
 *   exactement comme le premier arrêt du 16.
 */
function updateMultiLineStopHorizontalPositions() {
  if (!el.value) {
    return
  }

  /*
   * Sans bifurcation implicite, tous les arrêts conservent leur
   * position horizontale naturelle dans la Branch.
   *
   * Une future Fork explicite pourra gérer ses propres sections
   * enfants sans déplacer artificiellement les arrêts du corridor.
   */
  branchStops.value.forEach((stop) => {
    const stopElement =
      findStopElement(stop.id)

    if (stopElement) {
      stopElement.style.left = ''
    }
  })
}

function displayedLineCenterOffsetAtStop(
  lineId: string,
  _stopIndex: number,
  _stopElements: Array<HTMLElement | null>,
) {
  const lineIndex =
    branchLines.value.findIndex(
      branchLine =>
        branchLine.id === lineId,
    )

  if (lineIndex < 0) {
    return 0
  }

  /*
   * MODE SIMPLE :
   *
   * D et S restent toujours sur leurs rails droits du corridor.
   * Un changement d'appartenance des arrêts ne crée plus
   * automatiquement une pente vers le haut / vers le bas.
   *
   * Les vraies bifurcations restent gérées uniquement par Fork.vue.
   */
  return branchLineCenterOffset(
    lineIndex,
  )
}

/*
 * =========================================================
 * POSITION RÉELLE DES ARRÊTS SUR LEURS LIGNES
 * =========================================================
 *
 * Cette version suit maintenant la GÉOMÉTRIE RÉELLE
 * de la fourche.
 *
 * Donc :
 *
 * - un arrêt de la ligne haute monte AVEC la pente ;
 * - un arrêt de la ligne basse descend AVEC la pente ;
 * - après la pente, les arrêts restent parfaitement
 *   centrés sur les nouvelles lignes droites ;
 * - un arrêt partagé reste centré entre les rails concernés.
 */
function updateMultiLineStopPositions() {
  if (!el.value) {
    return
  }

  const stopElements =
    branchStops.value.map(
      stop =>
        findStopElement(stop.id),
    )

  stopElements.forEach(
    (stopElement, stopIndex) => {
      if (!stopElement) {
        return
      }

      const ids =
        stopDisplayedLineIds(
          stopElement,
        )

      const centers =
        ids
          .map(lineId =>
            displayedLineCenterOffsetAtStop(
              lineId,
              stopIndex,
              stopElements,
            ),
          )

      if (centers.length === 0) {
        stopElement.style.top = ''
        stopElement.style.removeProperty(
          '--shared-line-span',
        )
        stopElement.style.removeProperty(
          '--shared-line-top',
        )
        stopElement.style.removeProperty(
          '--shared-line-bottom',
        )
        return
      }

      const minCenter =
        Math.min(...centers)

      const maxCenter =
        Math.max(...centers)

      const stopCenter =
        (minCenter + maxCenter) / 2

      /*
       * .branch-elements est lui-même translaté sur l'unique rail
       * visible pour rendre le drop naturel.
       *
       * On retire donc ce même offset à l'enfant afin que sa position
       * VISUELLE finale reste exactement celle calculée auparavant.
       */
      stopElement.style.top =
        `${
          stopCenter
          - branchDropRailOffsetPx.value
        }px`

      stopElement.style.setProperty(
        '--shared-line-top',
        `${minCenter - stopCenter}px`,
      )

      stopElement.style.setProperty(
        '--shared-line-bottom',
        `${maxCenter - stopCenter}px`,
      )

      stopElement.style.setProperty(
        '--shared-line-span',
        `${Math.max(
          0,
          maxCenter - minCenter,
        )}px`,
      )
    },
  )
}

/*
 * Détecte uniquement les transitions où l'on passe :
 *
 * - d'un arrêt partagé à un arrêt moins partagé ;
 * - ou d'un arrêt moins partagé à un arrêt partagé.
 *
 * Il faut conserver au moins une ligne commune entre
 * les deux arrêts : sinon il ne s'agit plus d'une
 * simple séparation du corridor et on laisse la
 * topologie classique gérer le cas.
 */
function updateMultiLineSeparationCues() {
  /*
   * MODE SIMPLE :
   *
   * Plus de séparation graphique implicite entre D et S.
   * Les deux rails restent parallèles et droits.
   *
   * Une bifurcation réelle doit venir d'un élément Fork explicite,
   * ce qui évite qu'une Branch fasse croire aux Fork suivantes
   * qu'un rail a changé de niveau alors que la topologie ne l'a pas fait.
   */
  multiLineSeparationCues.value = []
}

function connectionGroupsBySignature(
  stopElement: HTMLElement,
) {
  const result =
    new Map<string, HTMLElement[]>()

  const groups =
    stopElement.querySelectorAll<HTMLElement>(
      '.connection-group[data-connection-signature]',
    )

  groups.forEach((group) => {
    const signature =
      group.getAttribute(
        'data-connection-signature',
      )

    if (!signature) {
      return
    }

    const existing =
      result.get(signature) ?? []

    existing.push(group)

    result.set(
      signature,
      existing,
    )
  })

  return result
}

/*
 * Construit une signature représentant
 * TOUTES les correspondances d'un arrêt.
 *
 * L'ordre d'affichage ne compte pas :
 * les signatures sont triées.
 *
 * Les doublons sont conservés grâce à leur
 * répétition dans le tableau.
 *
 * Ainsi :
 *
 * Arrêt A :
 * - RER A
 *
 * Arrêt B :
 * - RER A
 * - Métro 1
 *
 * ne sont PAS considérés comme identiques.
 */
function completeConnectionsSignature(
  groups: Map<string, HTMLElement[]>,
) {
  const signatures: string[] = []

  groups.forEach(
    (matchingGroups, signature) => {
      for (
        let index = 0;
        index < matchingGroups.length;
        index++
      ) {
        signatures.push(signature)
      }
    },
  )

  signatures.sort()

  return JSON.stringify(signatures)
}

/*
 * Deux arrêts sont assemblables uniquement
 * si leur ensemble COMPLET de correspondances
 * est strictement identique.
 */
function sameCompleteConnections(
  firstGroups: Map<string, HTMLElement[]>,
  secondGroups: Map<string, HTMLElement[]>,
) {
  const firstSignature =
    completeConnectionsSignature(
      firstGroups,
    )

  const secondSignature =
    completeConnectionsSignature(
      secondGroups,
    )

  return (
    firstSignature !== '[]'
    && firstSignature === secondSignature
  )
}

/*
 * Avant chaque nouveau calcul, toutes les
 * correspondances sont rendues visibles.
 *
 * On remet également à zéro les éventuels
 * décalages appliqués au bloc représentatif.
 */
function resetSharedConnectionGroups() {
  if (!el.value) {
    return
  }

  el.value
    .querySelectorAll<HTMLElement>(
      '.connection-group[data-connection-signature]',
    )
    .forEach((group) => {
      group.classList.remove(
        'shared-connection-hidden',
      )

      group.style.position = ''
      group.style.left = ''
      group.style.top = ''
    })
}

/*
 * Centre horizontal réel du rond de station.
 */
function stopAnchorX(
  stopElement: HTMLElement,
  wrapperRect: DOMRect,
) {
  // Le premier `.dot` est parfois un conteneur 1em. Le marqueur
  // visible, lui, est un cercle absolu 1.4em : il faut lire SON bord.
  const dot =
    stopElement.querySelector<HTMLElement>(
      '.dot-wrapper > .dot.dynamic-part, .dot-wrapper > .vertical-stop.dynamic-part, .dot-wrapper > .shared-stop.dynamic-part',
    )

  const rect =
    editorLayoutRect(dot ?? stopElement)

  return (
    rect.left
    + rect.width / 2
    - wrapperRect.left
  )
}


/*
 * Une extrémité ne peut être raccourcie que si elle est réellement libre.
 * Une section interne de fourche/branches parallèles, une section voisine
 * ou un élément topologique suivant interdit tout raccourcissement.
 * La même vérification protège les plans RER et Transilien complexes.
 */
/*
 * Une branche interne de ParallelBranches ne peut être considérée
 * libre à droite que si le ParallelBranches LUI-MÊME ne rejoint pas
 * une fourche ou une autre section à droite.
 *
 * Le RER C (Massy–Palaiseau) termine sa dernière sortie parallèle
 * au bord du réseau ; elle doit donc être raccourcie au dernier rond,
 * même si l'option « Terminus » a été désactivée lors de l'édition.
 */
function isUnconnectedOuterBranchEnd(
  side: 'start' | 'end',
  explicitTerminalStop = false,
) {
  const sectionElement =
    el.value?.closest<HTMLElement>('.section-element')
  const section =
    el.value?.closest<HTMLElement>('.section')

  if (!sectionElement || !section) return false

  const sibling = (element: Element) =>
    side === 'start'
      ? element.previousElementSibling
      : element.nextElementSibling

  const isContinuation = (element: Element | null) =>
    !!element
    && element.classList.contains('section-element')
    && !element.classList.contains('fully-invisible-branch')
    && element.getAttribute('data-section-element-kind') !== 'ANNOTATION'

  // Un raccord directement placé après la branche est toujours prioritaire.
  let neighbour = sibling(sectionElement)
  while (neighbour) {
    if (isContinuation(neighbour)) return false
    neighbour = sibling(neighbour)
  }

  // Un terminus explicitement marqué au bout de SA section intérieure
  // termine uniquement ce rail. Une fourche dans la section parente peut
  // relier d'autres branches, sans prolonger celle-ci : c'est le cas de
  // Montargis (Transilien R, sous-branche parallèle imbriquée).
  // Vérifier d'abord les voisins dans cette même section (fait plus haut).
  // Les arrêts non terminus conservent la protection de la topologie parente.
  if (section.classList.contains('inner')) {
    if (side === 'end' && explicitTerminalStop) return true

    const parallel = section.closest<HTMLElement>('.parallel-branches')
    const outerElement = parallel?.closest<HTMLElement>('.section-element')
    if (!outerElement) return false

    neighbour = sibling(outerElement)
    while (neighbour) {
      if (isContinuation(neighbour)) return false
      neighbour = sibling(neighbour)
    }

    return true
  }

  neighbour = sibling(section)
  while (neighbour) {
    if (neighbour.classList.contains('section')
      && !neighbour.classList.contains('empty')) return false
    neighbour = sibling(neighbour)
  }
  return true
}

function updateHorizontalTerminusBounds() {
  horizontalTerminusStartX.value = null
  horizontalTerminusEndX.value = null

  // Tous les modes sont concernés, mais UNIQUEMENT pour une branche
  // mono-voie réellement extérieure au réseau. La présence d'une voie
  // supplémentaire interdit l'inférence d'un terminus physique.
  const trimIsolatedSingleRail =
    branchLines.value.length === 1

  if (
    (!isTramHorizontal.value && !trimIsolatedSingleRail)
    || !el.value
    || branchStops.value.length === 0
  ) {
    return
  }

  const railSvg =
    line.value?.querySelector<SVGSVGElement>(
      'svg',
    )

  const wrapperRect =
    railSvg ? editorLayoutRect(railSvg) : editorLayoutRect(el.value)

  const firstStop = branchStops.value[0]
  const lastStop =
    branchStops.value[
      branchStops.value.length - 1
    ]

  /*
   * Nommer le dernier arrêt allonge parfois le conteneur flex sans
   * déplacer le cercle. Un rail ne doit jamais suivre cette largeur
   * artificielle au-delà d'une vraie extrémité libre (Câble C1,
   * Métro, Bus, VAL, Tram-train, etc.).
   *
   * Les réseaux RER/Transilien à fourches et les autres topologies
   * connectées ne sont pas tronqués : isUnconnectedOuterBranchEnd()
   * et la vérification mono-voie bloquent ce cas.
   */
  const lastStopIndex =
    elements.value.findIndex(
      element => element.id === lastStop?.id,
    )

  const endsWithLastStop =
    lastStopIndex >= 0
    && !elements.value
      .slice(lastStopIndex + 1)
      .some(
        element =>
          '$loop' in element
          || '$oneWayLoop' in element,
      )

  const freeEnd = isUnconnectedOuterBranchEnd(
    'end',
    lastStop?.$stop.terminus === true,
  )

  // A new standalone one-stop branch must retain a visible working rail.
  // Trimming to the only marker can collapse the path to zero length.
  // Leave connected/fork outputs and established presets unchanged.
  if (branchStops.value.length === 1
    && !firstStop?.$stop.terminus
    && !project.presetBased
    && freeEnd
    && isUnconnectedOuterBranchEnd('start')) return

  // Les bouts intérieurs d'un parallèle NE sont pas systématiquement des
  // terminus : il faut que la topologie parente soit elle aussi ouverte.
  // Massy–Palaiseau est le dernier arrêt d'une telle branche sans sortie.
  const shouldTrimLastStop =
    trimIsolatedSingleRail
    && endsWithLastStop
    && lastStop?.$stop.offLine !== true
    && freeEnd

  if (
    firstStop?.$stop.terminus
    && (
      isTramHorizontal.value
      || isUnconnectedOuterBranchEnd('start')
    )
  ) {
    const firstElement =
      findStopElement(firstStop.id)

    if (firstElement) {
      horizontalTerminusStartX.value =
        Math.max(
          0,
          Math.min(
            branchLength.value,
            stopAnchorX(
              firstElement,
              wrapperRect,
            ),
          ),
        )
    }
  }

  if (
    lastStop
    && shouldTrimLastStop
    && freeEnd
  ) {
    const lastElement =
      findStopElement(lastStop.id)

    if (lastElement) {
      horizontalTerminusEndX.value =
        Math.max(
          0,
          Math.min(
            branchLength.value,
            stopAnchorX(
              lastElement,
              wrapperRect,
            ),
          ),
        )
    }
  }
}

function visibleRailBounds() {
  const startX =
    horizontalTerminusStartX.value
    ?? 0

  const endX =
    horizontalTerminusEndX.value
    ?? branchLength.value

  return {
    startX,
    endX: Math.max(startX, endX),
  }
}

function stopMarkerHorizontalEdges(
  stopElement: HTMLElement,
  wrapperRect: DOMRect,
) {
  const marker =
    stopElement.querySelector<HTMLElement>(
      '.dot-wrapper > .dot.dynamic-part',
    )

  if (!marker) {
    const center =
      stopAnchorX(
        stopElement,
        wrapperRect,
      )

    return {
      left: center,
      right: center,
      center,
    }
  }

  const rect =
    editorLayoutRect(marker)

  const left =
    rect.left - wrapperRect.left
  const right =
    rect.right - wrapperRect.left

  return {
    left,
    right,
    center: (left + right) / 2,
  }
}



/*
 * Limites horizontales réelles du NOM d'un arrêt.
 *
 * Le fond gris "hors tarification" doit suivre le nom
 * de la station, et non le centre du rond de station
 * ni l'arrêt normal précédent.
 *
 * On cherche le plus petit élément DOM dont le texte
 * correspond exactement au nom de l'arrêt.
 *
 * En cas de nom sur plusieurs lignes, les espaces et
 * retours à la ligne sont normalisés avant comparaison.
 *
 * Si aucun élément précis n'est trouvé, on revient
 * prudemment au centre du rond de station.
 */

function updateLineToForkExtensions() {
  if (
    typeof window === 'undefined'
    || !el.value
  ) {
    lineToForkExtensions.value = []
    return
  }

  const host =
    el.value.closest<HTMLElement>(
      '.section-element',
    )

  if (!host) {
    lineToForkExtensions.value = []
    return
  }

  const wrapperRect =
    editorLayoutRect(el.value)

  const extensions:
    LineToForkExtension[] = []

  /*
   * IMPORTANT :
   *
   * On ne cherche JAMAIS une Fork avec un querySelector descendant
   * dans n'importe quel SectionElement voisin.
   *
   * Un vrai ParallelBranches contient lui-même des SectionEditor,
   * qui peuvent contenir d'autres Fork (cas typique des lignes P/N/L).
   * L'ancienne recherche descendante prenait alors une Fork IMBRIQUÉE
   * pour une Fork voisine de la Branch source et traçait un immense
   * rail horizontal jusqu'à elle.
   *
   * SectionElement expose désormais son type directement dans le DOM.
   * On ne considère donc que les Fork qui sont de vrais siblings
   * topologiques de cette Branch.
   */
  function directFork(
    sectionElement: HTMLElement,
  ) {
    if (
      sectionElement.dataset
        .sectionElementKind !== 'FORK'
    ) {
      return null
    }

    return (
      sectionElement
        .querySelector<HTMLElement>(
          '.fork[data-fork-line-id]',
        )
      ?? null
    )
  }

  function directParallelBranches(
    sectionElement: HTMLElement,
  ) {
    if (
      sectionElement.dataset
        .sectionElementKind
      !== 'PARALLEL_BRANCHES'
    ) {
      return null
    }

    return (
      sectionElement
        .querySelector<HTMLElement>(
          '.parallel-branches[data-parallel-branches-id]',
        )
      ?? null
    )
  }

  function addExtensionToFork(
    fork: HTMLElement,
    direction:
      | 'LEFT'
      | 'RIGHT',
  ) {
    const lineId =
      fork.dataset.forkLineId

    if (!lineId) {
      return
    }

    const visibleLine =
      branchLines.value.find(
        candidate =>
          candidate.id === lineId,
      )

    /*
     * Rien n'est inventé :
     * si cette Branch ne dessine pas cette ligne,
     * elle ne peut pas être sa source.
     */
    if (!visibleLine) {
      return
    }

    const rail =
      el.value?.querySelector<SVGGElement>(
        `.line > svg [data-line-id="${CSS.escape(lineId)}"]`,
      )

    const forkSvg =
      fork.querySelector<SVGSVGElement>(
        '.fork-svg',
      )

    if (
      !rail
      || !forkSvg
    ) {
      return
    }

    const railRect =
      editorLayoutRect(rail)

    const forkRect =
      editorLayoutRect(forkSvg)

    /*
     * Centre vertical réel des deux morceaux.
     *
     * Le précédent raccord utilisait uniquement railY puis un H.
     * À cause des sous-pixels / translations verticales de Fork.vue,
     * un écart d'1 ou 2 px pouvait rester visible au raccord.
     *
     * On relie maintenant le centre réel du rail au centre réel
     * de l'entrée de la Fork. Si les deux Y sont identiques, le
     * segment reste parfaitement horizontal ; sinon la correction
     * est imperceptiblement diagonale et supprime la cassure.
     */
    const railY =
      railRect.top
      + railRect.height / 2
      - wrapperRect.top

    const forkY =
      forkRect.top
      + forkRect.height / 2
      - wrapperRect.top

    const towardLeft =
      direction === 'LEFT'

    const railEdgeX =
      (
        towardLeft
          ? railRect.left
          : railRect.right
      )
      - wrapperRect.left

    const forkEntryX =
      (
        towardLeft
          ? forkRect.right
          : forkRect.left
      )
      - wrapperRect.left

    /*
     * Petite superposition géométrique égale à environ un demi-trait :
     * assez pour absorber l'anti-aliasing, sans créer de bosse visible.
     */
    const overlap =
      Math.max(
        0.75,
        railRect.height * 0.5,
      )

    const startX =
      towardLeft
        ? railEdgeX + overlap
        : railEdgeX - overlap

    const endX =
      towardLeft
        ? forkEntryX - overlap
        : forkEntryX + overlap

    extensions.push({
      key:
        `line-to-fork-${direction}-${lineId}-${extensions.length}`,
      lineId,
      color:
        visibleLine.color,
      path:
        `M ${startX} ${railY} L ${endX} ${forkY}`,
    })
  }

  /*
   * Une paire externe est ordonnée ainsi :
   *
   * RIGHT :
   *   Branch -> Fork -> ParallelBranches
   *
   * LEFT :
   *   ParallelBranches -> Fork -> Branch
   *
   * Plusieurs Fork D/S peuvent partager le même X. On doit donc pouvoir
   * traverser LE ParallelBranches explicitement appairé d'une Fork pour
   * atteindre la Fork sibling suivante, sans jamais entrer dans son arbre.
   */
  function scanSiblings(
    direction:
      | 'LEFT'
      | 'RIGHT',
  ) {
    const step = (
      node: Element,
    ) =>
      direction === 'RIGHT'
        ? node.nextElementSibling
        : node.previousElementSibling

    let sibling =
      step(host)

    let expectedParallelBranchesId:
      string | null = null

    while (
      sibling instanceof HTMLElement
      && sibling.classList.contains(
        'section-element',
      )
    ) {
      const fork =
        directFork(sibling)

      if (fork) {
        const forkToward =
          fork.classList.contains(
            'toward-left',
          )
            ? 'LEFT'
            : 'RIGHT'

        /*
         * Une Branch située à gauche ne peut alimenter qu'une Fork RIGHT.
         * Une Branch située à droite ne peut alimenter qu'une Fork LEFT.
         */
        if (forkToward !== direction) {
          break
        }

        addExtensionToFork(
          fork,
          direction,
        )

        expectedParallelBranchesId =
          fork.dataset
            .pairedParallelBranchesId
          ?? null

        sibling =
          step(sibling)

        continue
      }

      const parallelBranches =
        directParallelBranches(
          sibling,
        )

      if (
        parallelBranches
        && expectedParallelBranchesId
        && parallelBranches.dataset
          .parallelBranchesId
          === expectedParallelBranchesId
      ) {
        expectedParallelBranchesId = null

        sibling =
          step(sibling)

        continue
      }

      /*
       * Tout autre élément termine le groupe de Fork adjacent.
       * On ne saute jamais arbitrairement une Branch, une annotation,
       * un ParallelBranches non appairé ou une structure imbriquée.
       */
      break
    }
  }

  scanSiblings('RIGHT')
  scanSiblings('LEFT')

  lineToForkExtensions.value =
    extensions
}

function stopNameBoundsX(
  stop: Stop,
  stopElement: HTMLElement,
  wrapperRect: DOMRect,
) {
  const expectedName =
    stop.$stop.name
      .replace(/\s+/g, ' ')
      .trim()

  const candidates =
    Array.from(
      stopElement.querySelectorAll<HTMLElement>('*'),
    )
      .filter((element) => {
        const text =
          (element.textContent ?? '')
            .replace(/\s+/g, ' ')
            .trim()

        if (
          expectedName === ''
          || text !== expectedName
        ) {
          return false
        }

        const style =
          window.getComputedStyle(element)

        if (
          style.display === 'none'
          || style.visibility === 'hidden'
        ) {
          return false
        }

        const rect =
          editorLayoutRect(element)

        return (
          rect.width > 0
          && rect.height > 0
        )
      })
      .map((element) => {
        const rect =
          editorLayoutRect(element)

        return {
          element,
          rect,
          area:
            rect.width
            * rect.height,
        }
      })
      .sort(
        (first, second) =>
          first.area - second.area,
      )

  const bestCandidate =
    candidates[0]

  if (bestCandidate) {
    /*
     * Petite marge visuelle afin que le gris commence
     * juste avant la première lettre et finisse juste
     * après la dernière.
     */
    const horizontalPadding =
      Math.max(
        2,
        sizeFactor.value * 0.12,
      )

    return {
      left:
        Math.max(
          0,
          bestCandidate.rect.left
          - wrapperRect.left
          - horizontalPadding,
        ),

      right:
        Math.min(
          wrapperRect.width,
          bestCandidate.rect.right
          - wrapperRect.left
          + horizontalPadding,
        ),
    }
  }

  const x =
    stopAnchorX(
      stopElement,
      wrapperRect,
    )

  const fallbackHalfWidth =
    Math.max(
      18,
      sizeFactor.value * 1.25,
    )

  return {
    left:
      Math.max(
        0,
        x - fallbackHalfWidth,
      ),

    right:
      Math.min(
        wrapperRect.width,
        x + fallbackHalfWidth,
      ),
  }
}

function updateOutOfFareZoneSegments() {
  if (!el.value) {
    outOfFareZoneSegments.value = []
    outOfFareZoneVisualZones.value = []
    return
  }

  const wrapperRect =
    editorLayoutRect(el.value)

  const stops =
    branchStops.value

  const segments:
    OutOfFareZoneSegment[] = []

  const visualZones:
    OutOfFareZoneVisualZone[] = []

  /*
   * Chaque groupe est traité indépendamment.
   *
   * Un arrêt normal coupe donc réellement deux
   * zones hors tarification, même si les deux
   * zones sont très proches visuellement.
   */
  outOfFareZoneGroups.value.forEach(
    (group) => {
      if (group.stops.length === 0) {
        return
      }

      const firstStop =
        group.stops[0]

      const lastStop =
        group.stops[
          group.stops.length - 1
        ]

      const firstStopElement =
        findStopElement(firstStop.id)

      const lastStopElement =
        findStopElement(lastStop.id)

      if (
        !firstStopElement
        || !lastStopElement
      ) {
        return
      }

      const firstGroupStopIndex =
        stops.findIndex(
          stop => stop.id === firstStop.id,
        )

      const lastGroupStopIndex =
        stops.findIndex(
          stop => stop.id === lastStop.id,
        )

      /*
       * Le raccord vers la zone commence au dernier
       * arrêt normal situé juste avant le groupe,
       * lorsqu'il existe.
       */
      const previousStop =
  firstGroupStopIndex > 0
    ? stops[firstGroupStopIndex - 1]
    : null

const previousStopElement =
  previousStop
    ? findStopElement(previousStop.id)
    : null

const nextStop =
  lastGroupStopIndex >= 0
  && lastGroupStopIndex < stops.length - 1
    ? stops[lastGroupStopIndex + 1]
    : null

const nextStopElement =
  nextStop
    ? findStopElement(nextStop.id)
    : null

      const firstX =
        stopAnchorX(
          firstStopElement,
          wrapperRect,
        )

      const lastX =
        stopAnchorX(
          lastStopElement,
          wrapperRect,
        )

      /*
       * Limites visuelles du fond gris.
       *
       * Le gris suit maintenant les NOMS des arrêts :
       *
       * - un seul arrêt hors zone :
       *   juste avant la première lettre du nom
       *   jusqu'à juste après la dernière ;
       *
       * - plusieurs arrêts hors zone consécutifs :
       *   du nom du premier arrêt au nom du dernier.
       *
       * Le centre du rond et les arrêts normaux voisins
       * ne servent plus à dimensionner le fond.
       */
      const firstNameBounds =
        stopNameBoundsX(
          firstStop,
          firstStopElement,
          wrapperRect,
        )

      const lastNameBounds =
        stopNameBoundsX(
          lastStop,
          lastStopElement,
          wrapperRect,
        )

      let zoneStartX =
        Math.min(
          firstNameBounds.left,
          lastNameBounds.left,
        )

      let zoneEndX =
        Math.max(
          firstNameBounds.right,
          lastNameBounds.right,
        )

      const unit=sizeFactor.value*16
      for(const stop of group.stops){
        const stopElement=findStopElement(stop.id);if(!stopElement)continue
        const bounds=stopNameBoundsX(stop,stopElement,wrapperRect),x=stopAnchorX(stopElement,wrapperRect)
        zoneStartX=Math.min(zoneStartX,bounds.left,x-unit*.55)
        zoneEndX=Math.max(zoneEndX,bounds.right,x+unit*.55)
      }

      /*
       * Segment d'entrée :
       *
       * dernier arrêt normal -> premier arrêt
       * hors tarification.
       *
       * Il appartient uniquement à CE groupe.
       */
      if (previousStopElement) {
        const previousX =
          stopAnchorX(
            previousStopElement,
            wrapperRect,
          )

        if (previousX !== firstX) {
          segments.push({
            lineIds:stopDisplayedLineIds(previousStopElement).filter(id=>stopDisplayedLineIds(firstStopElement).includes(id)),
            key:
              `${group.key}-entry`
              + `-${previousStop!.id}`
              + `-${firstStop.id}`,
            startX:
              Math.min(previousX, firstX),
            endX:
              Math.max(previousX, firstX),
          })

        }
      }

      /*
       * Micro-segments internes au groupe.
       *
       * Ils ne traversent jamais un arrêt normal.
       */
      for (
        let index = 0;
        index < group.stops.length - 1;
        index++
      ) {
        const currentStop =
          group.stops[index]

        const nextStop =
          group.stops[index + 1]

        const currentStopElement =
          findStopElement(currentStop.id)

        const nextStopElement =
          findStopElement(nextStop.id)

        if (
          !currentStopElement
          || !nextStopElement
        ) {
          continue
        }

        const currentX =
          stopAnchorX(
            currentStopElement,
            wrapperRect,
          )

        const nextX =
          stopAnchorX(
            nextStopElement,
            wrapperRect,
          )

        if (currentX === nextX) {
          continue
        }

        segments.push({
          lineIds:stopDisplayedLineIds(currentStopElement).filter(id=>stopDisplayedLineIds(nextStopElement).includes(id)),
          key:
            `${group.key}`
            + `-${currentStop.id}`
            + `-${nextStop.id}`,
          startX:
            Math.min(currentX, nextX),
          endX:
            Math.max(currentX, nextX),
        })

      }

      /*
       * Segment de sortie :
       *
       * dernier arrêt hors tarification
       * -> premier arrêt normal après la zone.
       *
       * On prolonge uniquement la ligne
       * micro-segmentée.
       *
       * Le fond gris ne bouge pas.
       */
      const nextStopAfterGroup =
        lastGroupStopIndex >= 0
        && lastGroupStopIndex
          < stops.length - 1
          ? stops[lastGroupStopIndex + 1]
          : null

      const nextStopAfterGroupElement =
        nextStopAfterGroup
          ? findStopElement(
              nextStopAfterGroup.id,
            )
          : null

      if (nextStopAfterGroupElement) {
        const nextX =
          stopAnchorX(
            nextStopAfterGroupElement,
            wrapperRect,
          )

        if (lastX !== nextX) {
          segments.push({
            lineIds:stopDisplayedLineIds(lastStopElement).filter(id=>stopDisplayedLineIds(nextStopAfterGroupElement).includes(id)),
            key:
              `${group.key}-exit`
              + `-${lastStop.id}`
              + `-${nextStopAfterGroup!.id}`,

            startX:
              Math.min(
                lastX,
                nextX,
              ),

            endX:
              Math.max(
                lastX,
                nextX,
              ),
          })
        }
      }

      /*
       * Pour calculer la hauteur du fond gris,
       * on regarde uniquement les arrêts appartenant
       * réellement à ce groupe.
       *
       * Un arrêt normal placé entre deux groupes
       * n'est donc jamais absorbé par le fond.
       */
      let top =
        wrapperRect.height / 2 - 20

      let bottom =
        wrapperRect.height / 2 + 20

      group.stops.forEach((stop) => {
        const stopElement =
          findStopElement(stop.id)

        if (!stopElement) {
          return
        }

        const visualElements = [
          stopElement,
          ...Array.from(
            stopElement
              .querySelectorAll<HTMLElement>(
                '*',
              ),
          ),
        ]

        visualElements.forEach(
          (visualElement) => {
            const style =
              window.getComputedStyle(
                visualElement,
              )

            if (
              style.display === 'none'
              || style.visibility === 'hidden'
            ) {
              return
            }

            const rect =
              editorLayoutRect(visualElement)

            if (
              rect.width === 0
              || rect.height === 0
            ) {
              return
            }

            top =
              Math.min(
                top,
                rect.top
                - wrapperRect.top,
              )

            bottom =
              Math.max(
                bottom,
                rect.bottom
                - wrapperRect.top,
              )
          },
        )
      })

      const padding = Math.max(4,unit*.15)

      const backgroundTop =
        top - padding

      const labelGap = Math.max(8,unit*.45)

      const labelTop =
        bottom + labelGap

/*
 * On réserve davantage de hauteur sous les arrêts
 * pour permettre à une mention longue de s'afficher
 * sur plusieurs lignes.
 *
 * La largeur de la zone ne change jamais :
 * aucun arrêt normal voisin n'est donc absorbé
 * par le fond gris.
 */
const zoneWidth =
  Math.max(
    1,
    zoneEndX - zoneStartX,
  )

const labelSettings =
  getOutOfFareZoneLabelSettings(
    group.key,
  )

const estimatedCharacterWidth =
  Math.max(
    4,
    labelSettings.fontSize
    * sizeFactor.value
    * 0.55,
  )

const charactersPerLine =
  Math.max(
    2,
    Math.floor(
      (zoneWidth - 12)
      / estimatedCharacterWidth,
    ),
  )

const estimatedLineCount =
  Math.max(
    1,
    Math.ceil(
      labelSettings.text.length
      / charactersPerLine,
    ),
  )

const estimatedLineHeight =
  Math.max(
    12,
    labelSettings.fontSize
    * sizeFactor.value
    * 1.2,
  )

const labelHeight =
  estimatedLineCount
  * estimatedLineHeight
  + 12

const backgroundBottom =
  labelTop + labelHeight

      visualZones.push({
        /*
         * IMPORTANT :
         *
         * contrairement à l'ancien système,
         * la clé vient directement du groupe.
         *
         * Elle pourra donc servir juste après
         * pour enregistrer la position propre
         * de sa mention.
         */
        key: group.key,
        startX: zoneStartX,
        endX: zoneEndX,
        top: backgroundTop,
        bottom: backgroundBottom,
        labelTop,
      })
    },
  )

    outOfFareZoneSegments.value =
    segments

  outOfFareZoneVisualZones.value =
    visualZones
}

/*
 * Calcule l'apparence de la ligne entre
 * chaque paire d'arrêts consécutifs.
 *
 * La propriété offLine appartient uniquement
 * à l'arrêt lui-même : aucune zone ou continuité
 * n'est imposée automatiquement.
 *
 * Règles :
 *
 * normal -> normal
 * = ligne CLU normale.
 *
 * normal -> hors plan
 * hors plan -> normal
 * = segment gris plein.
 *
 * hors plan -> hors plan
 * = segment gris micro-segmenté.
 *
 * Spacer et AreaSeparator sont ignorés
 * puisque branchStops contient uniquement
 * les vrais arrêts.
 */
function updateOffLineSegments() {
  if (!el.value) {
    offLineSegments.value = []
    return
  }

  const wrapperRect =
    editorLayoutRect(el.value)

  const stops =
    branchStops.value

  const segments: OffLineSegment[] = []

  for (
    let index = 0;
    index < stops.length - 1;
    index++
  ) {
    const currentStop =
      stops[index]

    const nextStop =
      stops[index + 1]

    const currentOffLine =
      currentStop.$stop.offLine === true

    const nextOffLine =
      nextStop.$stop.offLine === true

    /*
     * Deux arrêts normaux :
     * aucun overlay.
     */
    if (
      !currentOffLine
      && !nextOffLine
    ) {
      continue
    }

    const currentStopElement =
      findStopElement(currentStop.id)

    const nextStopElement =
      findStopElement(nextStop.id)

    if (
      !currentStopElement
      || !nextStopElement
    ) {
      continue
    }

    const currentX =
      stopAnchorX(
        currentStopElement,
        wrapperRect,
      )

    const nextX =
      stopAnchorX(
        nextStopElement,
        wrapperRect,
      )

    if (currentX === nextX) {
      continue
    }

    /*
     * Deux arrêts hors plan :
     * micro-segmenté.
     *
     * Sinon :
     * gris plein.
     */
    const style: OffLineSegment['style'] =
      currentOffLine && nextOffLine
        ? 'DASHED'
        : 'SOLID'

        /*
     * On dépasse très légèrement derrière
     * les deux points d'arrêt.
     *
     * Sans cette marge, la ligne originale
     * peut rester visible sous forme d'un
     * petit croissant coloré au bord du rond.
     */
    const overlap =
      Math.max(
        2,
        sizeFactor.value * 0.12,
      )

    segments.push({
      key:
        `off-line-${currentStop.id}`
        + `-${nextStop.id}`,

      startX:
        Math.max(
          0,
          Math.min(currentX, nextX)
          - overlap,
        ),

      endX:
        Math.min(
          wrapperRect.width,
          Math.max(currentX, nextX)
          + overlap,
        ),

      style,
    })
  }

  offLineSegments.value =
    segments
}

/*
 * Point de départ vertical de la tige.
 *
 * On part du rond de station lui-même.
 */
function stopAnchorY(
  stopElement: HTMLElement,
  wrapperRect: DOMRect,
  reverse: boolean,
) {
  const dot =
    stopElement.querySelector<HTMLElement>(
      '.dot-wrapper > .dot.dynamic-part, .dot-wrapper > .vertical-stop.dynamic-part, .dot-wrapper > .shared-stop.dynamic-part',
    )

  const rect =
    editorLayoutRect(dot ?? stopElement)

  // Mesure le bord du marqueur réellement dessiné (pas le conteneur).
  return stopMarkerBridgeEdge(rect, wrapperRect.top, reverse)
}

/*
 * Construit tous les assemblages automatiques.
 *
 * Règle importante :
 *
 * une suite ne peut exister que si chaque arrêt
 * possède exactement le même ensemble COMPLET
 * de correspondances.
 *
 * Une correspondance supplémentaire sur un seul
 * arrêt casse donc entièrement l'assemblage.
 */
function updateConnectionBridges() {
  if (!el.value) {
    connectionBridges.value = []
    return
  }

  resetSharedConnectionGroups()

  const wrapperRect =
    editorLayoutRect(el.value)

  const stops =
    branchStops.value

  const stopElements =
    stops.map(
      stop =>
        findStopElement(stop.id),
    )

  const groupsPerStop =
    stopElements.map(
      stopElement =>
        stopElement
          ? connectionGroupsBySignature(
              stopElement,
            )
          : new Map<
              string,
              HTMLElement[]
            >(),
    )

  /*
   * Signature COMPLETE des correspondances
   * de chaque arrêt.
   *
   * Exemple :
   *
   * RER B + Métro 17
   *
   * devient un seul ensemble logique.
   */
  const completeSignatures =
    groupsPerStop.map(
      groups =>
        completeConnectionsSignature(groups),
    )

  const bridges:
    ConnectionBridge[] = []

  let runStart = 0

  while (
    runStart < stops.length
  ) {
    const signature =
      completeSignatures[runStart]

    /*
     * Aucun assemblage possible lorsqu'il
     * n'y a aucune correspondance.
     */
    if (
      !signature
      || signature === '[]'
    ) {
      runStart++
      continue
    }

    let runEnd =
      runStart

    /*
     * On prolonge la série tant que les arrêts
     * possèdent exactement le même ensemble
     * COMPLET de correspondances.
     */
    while (
      runEnd + 1 < stops.length
      && completeSignatures[runEnd + 1]
        === signature
      && sameCompleteConnections(
        groupsPerStop[runStart],
        groupsPerStop[runEnd + 1],
      )
    ) {
      runEnd++
    }

    const runLength =
      runEnd - runStart + 1

    /*
     * Un arrêt isolé conserve son affichage normal.
     */
    if (runLength < 2) {
      runStart++
      continue
    }

    const representativeIndex =
      Math.floor(
        (
          runStart
          + runEnd
        ) / 2,
      )

    const representativeStopElement =
      stopElements[
        representativeIndex
      ]

    const firstStopElement =
      stopElements[runStart]

    const lastStopElement =
      stopElements[runEnd]

    if (
      !representativeStopElement
      || !firstStopElement
      || !lastStopElement
    ) {
      runStart =
        runEnd + 1

      continue
    }

    const reverse =
      representativeStopElement
        .classList
        .contains('reverse')

    /*
     * Tous les arrêts de l'assemblage doivent
     * être affichés du même côté de la ligne.
     */
    let sameDirection = true

    for (
      let index = runStart;
      index <= runEnd;
      index++
    ) {
      const stopElement =
        stopElements[index]

      if (!stopElement) {
        sameDirection = false
        break
      }

      const currentReverse =
        stopElement
          .classList
          .contains('reverse')

      if (
        currentReverse !== reverse
      ) {
        sameDirection = false
        break
      }
    }

    if (!sameDirection) {
      runStart =
        runEnd + 1

      continue
    }

    /*
     * Tous les groupes du représentant :
     *
     * RER B
     * Métro 17
     * Tram...
     *
     * Ils sont maintenant considérés comme
     * UN SEUL bloc visuel.
     */
    const representativeGroups =
      Array.from(
        groupsPerStop[
          representativeIndex
        ].values(),
      ).flat()

    if (
      representativeGroups.length === 0
    ) {
      runStart =
        runEnd + 1

      continue
    }

    /*
     * On masque TOUTES les correspondances
     * des autres arrêts de la série.
     *
     * Le représentant central conserve
     * l'ensemble complet.
     */
    for (
      let index = runStart;
      index <= runEnd;
      index++
    ) {
      if (
        index === representativeIndex
      ) {
        continue
      }

      groupsPerStop[index]
        .forEach((groups) => {
          groups.forEach((group) => {
            group.classList.add(
              'shared-connection-hidden',
            )
          })
        })
    }

    const firstX =
      stopAnchorX(
        firstStopElement,
        wrapperRect,
      )

    const lastX =
      stopAnchorX(
        lastStopElement,
        wrapperRect,
      )

    const sharedCenterX =
      (firstX + lastX) / 2

    /*
     * Rectangle total du bloc complet :
     *
     * ┌─────────────┐
     * │ RER B       │
     * │ Métro 17    │
     * └─────────────┘
     *
     * On ne mesure plus une correspondance
     * indépendamment des autres.
     */
    const representativeRects =
      representativeGroups.map(
        group =>
          editorLayoutRect(group),
      )

    const blockLeft =
      Math.min(
        ...representativeRects.map(
          rect => rect.left,
        ),
      )

    const blockRight =
      Math.max(
        ...representativeRects.map(
          rect => rect.right,
        ),
      )

    const blockTop =
      Math.min(
        ...representativeRects.map(
          rect => rect.top,
        ),
      )

    const blockBottom =
      Math.max(
        ...representativeRects.map(
          rect => rect.bottom,
        ),
      )

    const blockCenterX =
      (
        blockLeft
        + blockRight
      ) / 2
      - wrapperRect.left

    const horizontalOffset =
      sharedCenterX
      - blockCenterX

    /*
     * Espace réservé entre le U et
     * le premier pictogramme.
     */
    const pixelsPerEm =
      Math.max(
        1,
        sizeFactor.value * 16,
      )

    const stemLength =
      pixelsPerEm * 0.50

    /*
     * On déplace TOUS les groupes ensemble.
     *
     * Ils conservent donc leur disposition :
     *
     * RER B
     * M 17
     *
     * au lieu d'être traités séparément.
     */
    representativeGroups.forEach(
      (group) => {
        group.style.position =
          'relative'

        group.style.left =
          `${horizontalOffset}px`

        group.style.top =
          reverse
            ? '-0.75em'
            : '0.75em'
      },
    )

    /*
     * Barre horizontale du U.
     *
     * Elle se place avant l'ensemble complet
     * des correspondances.
     */
    const baselineY =
      reverse
        ? blockBottom
          - wrapperRect.top
        : blockTop
          - wrapperRect.top

    let path =
      `M ${firstX} ${baselineY}`
      + ` H ${lastX}`

    /*
     * Tige entre chaque arrêt
     * et la barre commune.
     */
    for (
      let index = runStart;
      index <= runEnd;
      index++
    ) {
      const currentStopElement =
        stopElements[index]

      if (!currentStopElement) {
        continue
      }

      const x =
        stopAnchorX(
          currentStopElement,
          wrapperRect,
        )

      const y =
        stopAnchorY(
          currentStopElement,
          wrapperRect,
          reverse,
        )

      path +=
        ` M ${x} ${y}`
        + ` V ${baselineY}`
    }

    /*
     * Une SEULE tige centrale pour
     * l'ensemble complet.
     *
     *      │       │
     *      └───┬───┘
     *          │
     *        RER B
     *         M17
     */
    const stemEndY =
      reverse
        ? baselineY - stemLength
        : baselineY + stemLength

    path +=
      ` M ${sharedCenterX} ${baselineY}`
      + ` V ${stemEndY}`

    bridges.push({
      key:
        `complete-connections`
        + `-${runStart}`
        + `-${runEnd}`
        + `-${signature}`,
      path,
    })

    runStart =
      runEnd + 1
  }

  connectionBridges.value =
    bridges
}

function updateBusAreaVisuals() {
  const reset = () => {
    busAreaBoundaryVisuals.value = []
    busCityVisualRegions.value = []
    busZoneVisualRegions.value = []
    busAreaHitRegions.value = []
    busAreaRailY.value = 0
    busAreaBaselineY.value = 0
    busAreaBottomY.value = 0
    busAreaWrapperHeight.value = 0
  }

  if (
    !isBusAreaMode.value
    || !el.value
  ) {
    reset()
    return
  }

  const root = el.value
  const branchElements =
    root.querySelector<HTMLElement>(
      '.branch-elements',
    )

  if (!branchElements) {
    reset()
    return
  }

  const areaSeparators =
    elements.value.filter(
      (element): element is AreaSeparator =>
        '$areaSeparator' in element,
    )

  /*
   * Le plan Bus historique reste strictement inchangé tant
   * qu'aucune limite Zone / commune n'a été ajoutée.
   */
  if (areaSeparators.length === 0) {
    reset()
    busAreaWrapperHeight.value =
      editorLayoutRect(root).height
    return
  }

  const wrapperRect =
    editorLayoutRect(root)

  busAreaWrapperHeight.value =
    wrapperRect.height

  const renderedById = new Map<
    string,
    HTMLElement
  >()

  for (
    const child
    of Array.from(branchElements.children)
  ) {
    if (!(child instanceof HTMLElement)) {
      continue
    }

    const id = child.dataset.id

    if (id) {
      renderedById.set(id, child)
    }
  }

  const stopPosition = (stop: Stop) => {
    const stopElement =
      renderedById.get(stop.id)

    if (!stopElement) {
      return null
    }

    return stopAnchorX(
      stopElement,
      wrapperRect,
    )
  }

  const stopsWithPositions =
    branchStops.value
      .map(stop => ({
        stop,
        x: stopPosition(stop),
      }))
      .filter(
        (item): item is {
          stop: Stop
          x: number
        } => item.x !== null,
      )

  if (stopsWithPositions.length === 0) {
    reset()
    return
  }

  const stopXs =
    stopsWithPositions.map(item => item.x)

  const routeStartX = Math.min(...stopXs)
  const routeEndX = Math.max(...stopXs)

  if (routeEndX - routeStartX < 1) {
    reset()
    return
  }

  const fontSize =
    Number.parseFloat(
      getComputedStyle(root).fontSize,
    )
    || 16

  const railY = wrapperRect.height / 2
  let contentBottom = railY

  /*
   * Le bandeau descend sous le contenu réellement affiché
   * (noms, sous-titres, correspondances), pas sous une hauteur
   * fixe. Il reste ainsi compatible avec les arrêts très chargés.
   */
  for (const { stop } of stopsWithPositions) {
    const stopElement =
      renderedById.get(stop.id)

    if (!stopElement) {
      continue
    }

    const candidates = [
      stopElement,
      ...Array.from(
        stopElement.querySelectorAll<HTMLElement>('*'),
      ),
    ]

    for (const candidate of candidates) {
      if (candidate.closest('.export-hide')) {
        continue
      }

      const rect =
        editorLayoutRect(candidate)

      if (
        rect.width <= 0
        && rect.height <= 0
      ) {
        continue
      }

      contentBottom = Math.max(
        contentBottom,
        rect.bottom - wrapperRect.top,
      )
    }
  }

  const baselineY = Math.max(
    railY + fontSize * 4.6,
    contentBottom + fontSize * 1.45,
  )

  const bottomY =
    baselineY + fontSize * 2.05

  const boundaryVisuals: BusAreaBoundaryVisual[] = []

  for (
    let index = 0;
    index < elements.value.length;
    index++
  ) {
    const element = elements.value[index]

    if (!('$areaSeparator' in element)) {
      continue
    }

    const cityBoundary =
      element.$areaSeparator.busCityBoundary
      !== false

    const zoneBoundary =
      element.$areaSeparator.busZoneBoundary
      !== false

    if (!cityBoundary && !zoneBoundary) {
      continue
    }

    let previousStop: Stop | null = null
    let nextStop: Stop | null = null

    for (let i = index - 1; i >= 0; i--) {
      const candidate = elements.value[i]

      if ('$stop' in candidate) {
        previousStop = candidate
        break
      }
    }

    for (
      let i = index + 1;
      i < elements.value.length;
      i++
    ) {
      const candidate = elements.value[i]

      if ('$stop' in candidate) {
        nextStop = candidate
        break
      }
    }

    const previousX =
      previousStop
        ? stopPosition(previousStop)
        : null

    const nextX =
      nextStop
        ? stopPosition(nextStop)
        : null

    let x: number

    if (
      previousX !== null
      && nextX !== null
    ) {
      x = (previousX + nextX) / 2
    }
    else if (previousX !== null) {
      x = routeEndX
    }
    else if (nextX !== null) {
      x = routeStartX
    }
    else {
      continue
    }

    boundaryVisuals.push({
      x: Math.min(
        routeEndX,
        Math.max(routeStartX, x),
      ),
      cityKey:
        cityBoundary
          ? element.id
          : null,
      zoneKey:
        zoneBoundary
          ? element.id
          : null,
    })
  }

  boundaryVisuals.sort(
    (a, b) => a.x - b.x,
  )

  /*
   * Plusieurs limites peuvent tomber exactement au même endroit
   * (par exemple une limite Commune et une limite Zone distinctes).
   * On les fusionne graphiquement tout en conservant les deux clés.
   */
  const uniqueBoundaries: BusAreaBoundaryVisual[] = []

  for (const boundary of boundaryVisuals) {
    const previous =
      uniqueBoundaries[
        uniqueBoundaries.length - 1
      ]

    if (
      previous
      && Math.abs(previous.x - boundary.x) < 1
    ) {
      previous.cityKey =
        boundary.cityKey
        ?? previous.cityKey

      previous.zoneKey =
        boundary.zoneKey
        ?? previous.zoneKey

      continue
    }

    uniqueBoundaries.push({ ...boundary })
  }

  const settings =
    branch.value.$branch.busAreaRegions
    ?? {}

  const buildNamedRegions = (
    kind: 'CITY' | 'ZONE',
  ) => {
    const regions: BusAreaNamedRegion[] = []

    let startX = routeStartX
    let key = BUS_AREA_START_KEY

    const addRegion = (endX: number) => {
      if (endX - startX < 1) {
        startX = endX
        return
      }

      const regionSettings = settings[key]

      regions.push({
        key,
        startX,
        endX,
        label:
          kind === 'CITY'
            ? regionSettings?.cityName ?? ''
            : regionSettings?.zoneName ?? '',
      })

      startX = endX
    }

    for (const boundary of uniqueBoundaries) {
      const nextKey =
        kind === 'CITY'
          ? boundary.cityKey
          : boundary.zoneKey

      if (!nextKey) {
        continue
      }

      addRegion(boundary.x)
      key = nextKey
    }

    addRegion(routeEndX)

    return regions
  }

  const hitRegions: BusAreaHitRegion[] = []
  let hitStartX = routeStartX
  let cityRegionKey = BUS_AREA_START_KEY
  let zoneRegionKey = BUS_AREA_START_KEY

  const addHitRegion = (endX: number) => {
    if (endX - hitStartX < 1) {
      hitStartX = endX
      return
    }

    hitRegions.push({
      startX: hitStartX,
      endX,
      cityRegionKey,
      zoneRegionKey,
      cityName:
        settings[cityRegionKey]?.cityName
        ?? '',
      zoneName:
        settings[zoneRegionKey]?.zoneName
        ?? null,
    })

    hitStartX = endX
  }

  for (const boundary of uniqueBoundaries) {
    addHitRegion(boundary.x)

    if (boundary.cityKey) {
      cityRegionKey = boundary.cityKey
    }

    if (boundary.zoneKey) {
      zoneRegionKey = boundary.zoneKey
    }
  }

  addHitRegion(routeEndX)

  busAreaRailY.value = railY
  busAreaBaselineY.value = baselineY
  busAreaBottomY.value = bottomY
  busAreaBoundaryVisuals.value =
    uniqueBoundaries.filter(
      boundary =>
        boundary.x > routeStartX + .5
        && boundary.x < routeEndX - .5,
    )
  busCityVisualRegions.value =
    buildNamedRegions('CITY')
  busZoneVisualRegions.value =
    buildNamedRegions('ZONE')
  busAreaHitRegions.value = hitRegions
}

const urbanZones=ref<{key:string;x:number;y:number;width:number;height:number;radius:number;label:string;opacity:number}[]>([])
const terminalArrows=ref<{key:string;path:string;fill:string;x:number;y:number;label:string;side:string;unit:number;anchor:string;space:number}[]>([])
// Reserve room outside a free terminal, without changing the distances
// between its stops or extending the native rail through the caption.
const arrowMargins=computed(()=>{
 const start=Math.max(0,...terminalArrows.value.filter(a=>a.side==='start').map(a=>a.space))
 const end=Math.max(0,...terminalArrows.value.filter(a=>a.side==='end').map(a=>a.space))
 return {
  ...(start?{marginLeft:`calc(${(branch.value.$branch.marginLeft??0)<0?leftMargin.value:'0px'} + ${start}px)`}:{}),
  ...(end?{marginRight:`calc(${(branch.value.$branch.marginRight??0)<0?rightMargin.value:'0px'} + ${end}px)`}:{}),
 }
})
function fareLabelFits(zone:{key:string;startX:number;endX:number}){
 const settings=getOutOfFareZoneLabelSettings(zone.key)
 const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d')
 if(!ctx||!el.value)return false
 const fs=parseFloat(getComputedStyle(el.value).fontSize)*Number(settings.fontSize||1)
 ctx.font=(settings.bold?'700 ':'400 ')+fs+'px '+getComputedStyle(el.value).fontFamily
 return ctx.measureText(settings.text??'').width+fs*.6<=zone.endX-zone.startX
}
function updateBranchDecorations(){
 if(!el.value){urbanZones.value=[];terminalArrows.value=[];return}
 const rect=editorLayoutRect(el.value),unit=Math.max(1,sizeFactor.value*16),groups:Stop[][]=[]
 for(const stop of branchStops.value){
  if(stop.$stop.urbanBubble===true){
   const previous=groups.at(-1), index=branchStops.value.indexOf(stop)
   if(previous&&index>0&&branchStops.value[index-1].id===previous.at(-1)?.id)previous.push(stop)
   else groups.push([stop])
  }
 }
 urbanZones.value=groups.flatMap(group=>{
  const anchors=group.flatMap(stop=>{
   const node=findStopElement(stop.id),marker=node?.querySelector('.dot-wrapper')
   if(!node||!marker)return []
   const m=editorLayoutRect(marker)
   return [{x:m.left+m.width/2-rect.left,y:m.top+m.height/2-rect.top}]
  })
  if(!anchors.length)return []
  const xs=anchors.map(a=>a.x),ys=anchors.map(a=>a.y),pad=unit*(1.2+Math.min(.65,group.length*.10))
  const left=Math.min(...xs)-pad,right=Math.max(...xs)+pad,top=Math.min(...ys)-pad,bottom=Math.max(...ys)+pad
  return [{key:group[0].id,x:left,y:top,width:right-left,height:bottom-top,radius:pad,opacity:bubbleOpacity(group.length),label:'Paris'}]
 })
 const arrows:typeof terminalArrows.value=[];const seen=new Set<string>()
 for(const side of ['start','end'] as const){
  const stop=side==='start'?branchStops.value[0]:branchStops.value.at(-1)
  if(!stop||seen.has(stop.id)||!stop.$stop.terminus||!stop.$stop.terminusArrow||!isUnconnectedOuterBranchEnd(side,true))continue
  const node=findStopElement(stop.id);if(!node)continue;seen.add(stop.id)
  const x=stopAnchorX(node,rect)
  const caption=directionCaption(stop.$stop.name??"",stop.$stop.terminusArrowText)
  const ctx=document.createElement('canvas').getContext('2d')
  if(ctx)ctx.font=`600 ${unit*.43}px ${getComputedStyle(el.value).fontFamily}`
  let labelled=false
  for(const id of stopDisplayedLineIds(node)){
   const railIndex=branchLines.value.findIndex(l=>l.id===id);if(railIndex<0)continue
   const rail=branchLines.value[railIndex],y=rect.height/2+branchLineCenterOffset(railIndex)
   const g=terminalArrowGeometry(x,y,unit,lineWidth.value,side)
   const label=labelled?'':caption
   labelled=true
   const width=label?(ctx?.measureText(label).width??label.length*unit*.28):0
   arrows.push({key:stop.id+id,path:g.path,fill:rail.color,x:g.x,y:g.y,anchor:g.anchor,label,side,unit,space:Math.ceil(g.reach+width+unit*.35)})
  }
 }
 terminalArrows.value=arrows
}

// Measure visible names at native scale, including custom fonts, multiline
// labels and rotated titles. Only add space to the affected adjacent pair;
// the normal flex spacing and manual spacing continue to be authoritative.
function updateLabelSpacing(){
 const list=el.value?.querySelector<HTMLElement>(':scope > .branch-elements');if(!list)return
 const nodes=Array.from(list.children).filter((n):n is HTMLElement=>n instanceof HTMLElement)
 const unit=parseFloat(getComputedStyle(list).fontSize)||16
 const gap=parseFloat(getComputedStyle(list).columnGap)||0
 const stations=nodes.map(node=>{
  if(!node.matches('.stop-wrapper[data-id]')||node.matches('[data-clu-layer-hidden]'))return null
  const dot=node.querySelector<HTMLElement>('.dot-wrapper');if(!dot)return null
  const d=editorLayoutRect(dot),x=d.left+d.width/2,y=d.top+d.height/2,rect=editorLayoutRect(node),style=getComputedStyle(node)
  const shapes=Array.from(node.querySelectorAll<HTMLElement>('.names .tilted-text > *')).flatMap(label=>{
   if(!label.offsetWidth||!label.offsetHeight||getComputedStyle(label).visibility==='hidden')return []
   const r=editorLayoutRect(label),transform=getComputedStyle(label).transform,m=transform==='none'?{a:1,b:0,c:0,d:1}:new DOMMatrixReadOnly(transform)
   return [labelQuad(r.left-x,r.top-y,label.offsetWidth,label.offsetHeight,m)]
  })
  const extra=parseFloat(node.style.getPropertyValue('--clu-label-gap'))||0
  return {node,x,y,rect,shapes,extra,marginRight:parseFloat(style.marginRight)||0,marginLeft:parseFloat(style.marginLeft)||0}
 })
 for(let i=0;i<stations.length;i++){
  const a=stations[i];if(!a)continue
  const b=stations[i+1];let extra=0
  if(b&&a.shapes.length&&b.shapes.length){
   const shift=b.y-a.y
   let required=0
   for(const left of a.shapes)for(const right of b.shapes)required=Math.max(required,labelPairGap(left,right.map(p=>({x:p.x,y:p.y+shift})),unit*.10))
   const natural=a.rect.right-a.x+b.x-b.rect.left+gap+a.marginRight-a.extra+b.marginLeft
   extra=Math.max(0,Math.ceil(required-natural))
  }
  if(Math.abs(extra-a.extra)>=1){if(extra)a.node.style.setProperty('--clu-label-gap',extra+'px');else a.node.style.removeProperty('--clu-label-gap')}
 }
}

function scheduleConnectionBridgeUpdate() {
  if (
    typeof window === 'undefined'
  ) {
    return
  }

  if (
    bridgeUpdateFrame !== null
  ) {
    cancelAnimationFrame(
      bridgeUpdateFrame,
    )
  }

  bridgeUpdateFrame =
    requestAnimationFrame(
      async () => {
        bridgeUpdateFrame = null

        await nextTick()

        updateLabelSpacing()
        updateMultiLineStopHorizontalPositions()
        updateMultiLineStopPositions()

        await nextTick()

        updateMultiLineSpacing()

        await nextTick()

        /*
         * L'écart D/S vient éventuellement de changer :
         * on replace les arrêts exactement sur leurs rails.
         */
        updateMultiLineStopPositions()

        await nextTick()

        updateMultiLineSeparationCues()
        updateHorizontalTerminusBounds()
        updateLineIdentityChangeVisuals()
        updateLineToForkExtensions()
        updateConnectionBridges()
        updateOutOfFareZoneSegments()
        updateBranchDecorations()
        updateOffLineSegments()
        updateBusAreaVisuals()
      },
    )
}

watch(
  branch,
  () => {
    scheduleConnectionBridgeUpdate()
  },
  {
    deep: true,
  },
)

// The SVG width is delivered asynchronously by ResizeObserver. Recompute
// endpoint clipping once its final native width becomes available.
watch(() => [stopNameAngle(project.line),project.line.fontFamily], () => scheduleConnectionBridgeUpdate(), {flush:'post'})
watch(branchLength, () => scheduleConnectionBridgeUpdate(), { flush: 'post' })

watch(
  isTramHorizontal,
  () => {
    scheduleConnectionBridgeUpdate()
  },
)
// Après un changement de taille du cadre, refaire les calculs DOM
// (ponts, rails multiples et attaches) à la nouvelle échelle.
watch(
  sizeFactor,
  () => scheduleConnectionBridgeUpdate(),
  { flush: 'post' },
)


// Changer de mode (par ex. METRO → CABLE) doit également recalculer
// les extrémités, même sans modifier les arrêts de la branche.
watch(
  () => project.line.mode,
  () => {
    scheduleConnectionBridgeUpdate()
  },
)

onMounted(
  async () => {
    await nextTick()

    scheduleConnectionBridgeUpdate()

    if (!el.value) {
      return
    }

    const branchElements =
      el.value.querySelector<HTMLElement>(
        '.branch-elements',
      )

    resizeObserver =
      new ResizeObserver(
        () => {
          scheduleConnectionBridgeUpdate()
        },
      )

    resizeObserver.observe(
      el.value,
    )

    if (branchElements) {
      resizeObserver.observe(
        branchElements,
      )

      mutationObserver =
        new MutationObserver(
          () => {
            scheduleConnectionBridgeUpdate()
          },
        )

      mutationObserver.observe(
        branchElements,
        {
          subtree: true,
          childList: true,
          attributes: true,
          attributeFilter: [
            'data-connection-signature',
            'data-line-ids',
            'class',
          ],
        },
      )
    }

    /*
     * SectionEditor modifie uniquement les variables CSS de clearance
     * lorsque les Fork changent. On observe donc uniquement le style
     * de la Section, sans observer tout le sous-arbre.
     */
    const sectionRoot =
      el.value.closest<HTMLElement>(
        '.section',
      )

    if (sectionRoot) {
      sectionStyleObserver =
        new MutationObserver(
          () => {
            scheduleConnectionBridgeUpdate()
          },
        )

      sectionStyleObserver.observe(
        sectionRoot,
        {
          attributes: true,
          attributeFilter: ['style'],
        },
      )

      lineToForkMutationObserver =
        new MutationObserver(
          () => {
            scheduleConnectionBridgeUpdate()
          },
        )

      lineToForkMutationObserver.observe(
        sectionRoot,
        {
          childList: true,
          subtree: true,
          attributes: true,
          attributeFilter: [
            'data-fork-line-id',
          ],
        },
      )

      resizeObserver?.observe(
        sectionRoot,
      )
    }

    window.addEventListener(
      'resize',
      scheduleConnectionBridgeUpdate,
    )
  },
)

onBeforeUnmount(
  () => {
    resizeObserver?.disconnect()
    mutationObserver?.disconnect()
    sectionStyleObserver?.disconnect()
    lineToForkMutationObserver?.disconnect()

    window.removeEventListener(
      'resize',
      scheduleConnectionBridgeUpdate,
    )

    if (
      bridgeUpdateFrame !== null
    ) {
      cancelAnimationFrame(
        bridgeUpdateFrame,
      )
    }
  },
)

/* Simply because the lib is muffin broken */
function moveOut(event: DraggableEvent<BranchElement>) {
  const el = event.from

  for (let i = 0; i < el.children.length; i++) {
    const child = el.children.item(i)!

    if (
      child.hasAttribute('data-id')
      && child.getAttribute('data-id') === event.data.id
    ) {
      el.removeChild(child)
    }
  }
}

function getElementType(element: BranchElement) {
  if ('$areaSeparator' in element) {
    return 'AREA_SEPARATOR'
  }

  if ('$spacer' in element) {
    return 'SPACER'
  }

  if ('$loop' in element) {
    return 'LOOP'
  }

  if ('$oneWayLoop' in element) {
    return 'ONE_WAY_LOOP'
  }

  return 'STOP'
}

function allowClassicDrop(to:any,from:any,_el:any,event:unknown){if(to.el.closest('[data-clu-layer-locked],[data-clu-layer-hidden]')||to.el.closest('[data-project-session]')!==from.el.closest('[data-project-session]'))return false;if(from.options.group?.name!=='branchElements')return false;const p=dragPoint(event);const hit=p&&railAt(to.el.closest('.editor-map-surface'),p);return !hit||(hit.kind==='classic'&&hit.id===branch.value.id)}
function finishClassicTool(e:Event){const {point,item,index}=(e as CustomEvent<{point:ScreenPoint;item:NativeElement;index?:number}>).detail;if(!el.value||!item||!branchContent(item)||elements.value.some(v=>v.id===item.id))return;const hit=railAt(el.value.closest('.editor-map-surface'),point);if(hit?.kind!=='classic'||hit.id!==branch.value.id)return;elements.value.splice(index??classicInsertion(el.value,hit.point).index,0,item);e.preventDefault()}
onMounted(()=>el.value?.addEventListener('clu-native-tool-drop',finishClassicTool));onBeforeUnmount(()=>el.value?.removeEventListener('clu-native-tool-drop',finishClassicTool))
function onStart(event: DraggableEvent<BranchElement>) {
  grab(getElementType(event.data))
}
</script>

<template>
  <div
    ref="el"
    class="branch-wrapper"
    :style="arrowMargins"
    :data-branch-id="branch.id"
    :class="{
      empty: elements?.length === 0,
      'single-editable-stop': !project.presetBased && elements.length === 1 && '$stop' in elements[0] && !elements[0].$stop.terminus,
      fluid,
      negativeLeftMargin: (branch.$branch.marginLeft ?? 0) < 0,
      negativeRightMargin: (branch.$branch.marginRight ?? 0) < 0,
      positiveLeftMargin: (branch.$branch.marginLeft ?? 0) > 0,
      positiveRightMargin: (branch.$branch.marginRight ?? 0) > 0,
      'bus-area-map':
        isBusAreaMode
        && busAreaHitRegions.length > 0,
    }"
  >
    <svg v-if="urbanZones.length" class="clu-urban-zones" width="100%" height="100%" aria-hidden="true">
      <g v-for="zone in urbanZones" :key="zone.key">
        <rect :x="zone.x" :y="zone.y" :width="zone.width" :height="zone.height" :rx="zone.radius" fill="#bfe1d7" :fill-opacity="zone.opacity" stroke="#a6cfc2" stroke-width="1"/>
        <text v-if="zone.label" :x="zone.x+zone.width/2" :y="zone.y+zone.height+zone.radius*.62" text-anchor="middle" font-size=".54em" font-weight="700" fill="#33766a">{{zone.label}}</text>
      </g>
    </svg>
    <svg v-if="terminalArrows.length" class="clu-terminal-arrows" width="100%" height="100%" aria-hidden="true">
      <g v-for="arrow in terminalArrows" :key="arrow.key"><path :d="arrow.path" :fill="arrow.fill"/><text v-if="arrow.label" :x="arrow.x" :y="arrow.y" :text-anchor="arrow.anchor" dominant-baseline="central" :font-size="arrow.unit*.43" font-weight="600" fill="#263b51">{{arrow.label}}</text></g>
    </svg>
    <VueDraggable
      :revert-on-spill="true"
      v-model="elements"
      :animation="150"
      class="branch-elements open"
      :class="{
      emphasize,
      'stop-targeting': stopTargeting,
      'tram-horizontal': isTramHorizontal,
      }"
      :group="{name:'branchElements',put:allowClassicDrop}"
      ghost-class="branch-element-ghost"
      :move="(e:any)=>!e.related?.closest('[data-clu-layer-locked],[data-clu-layer-hidden]')&&!e.to?.closest('[data-clu-layer-locked],[data-clu-layer-hidden]')"
      :swap-threshold=".75"
      handle=".branch-element-handle"
      @remove="(e: SortableEvent) => moveOut(e as DraggableEvent<BranchElement>)"
      @start="e => onStart(e as DraggableEvent<BranchElement>)"
      @end="release()"
    >
      <BranchElement v-for="(element,i) in elements" :key="element.id"
        v-model="elements[i]" :data-id="element.id"
        :reverse="branch.$branch.invertedElements" :branch="branch" />
    </VueDraggable>

    <!--
      Bande Commune / Zone des plans Bus.

      Les limites de commune et de zone sont indépendantes :
      une même AreaSeparator peut agir sur l'une, l'autre ou les deux.
      Les noms de commune se placent au-dessus de la ligne basse ;
      les zones occupent leurs propres plages en dessous.
    -->
    <template
      v-if="
        isBusAreaMode
        && busAreaHitRegions.length > 0
      "
    >
      <svg
        class="bus-area-band-lines"
        width="100%"
        :height="busAreaBottomY"
        overflow="visible"
        aria-hidden="true"
      >
        <template
          v-for="(boundary, boundaryIndex) in busAreaBoundaryVisuals"
          :key="`bus-area-boundary-${boundaryIndex}-${boundary.x}`"
        >
          <line
            v-if="boundary.cityKey"
            class="bus-area-guide"
            :x1="boundary.x"
            :y1="busAreaRailY"
            :x2="boundary.x"
            :y2="busAreaBaselineY"
          />

          <line
            v-if="boundary.zoneKey && !boundary.cityKey"
            class="bus-area-zone-tick"
            :x1="boundary.x"
            :y1="busAreaBaselineY - 6"
            :x2="boundary.x"
            :y2="busAreaBaselineY + 6"
          />
        </template>

        <g
          v-for="region in busZoneVisualRegions"
          :key="`bus-zone-line-${region.key}`"
        >
          <line
            class="bus-area-baseline"
            :x1="region.startX"
            :y1="busAreaBaselineY"
            :x2="region.endX"
            :y2="busAreaBaselineY"
          />

          <polygon
            class="bus-area-arrow"
            :points="`
              ${region.startX + 7},${busAreaBaselineY}
              ${region.startX},${busAreaBaselineY - 4}
              ${region.startX},${busAreaBaselineY + 4}
            `"
          />

          <polygon
            class="bus-area-arrow"
            :points="`
              ${region.endX - 7},${busAreaBaselineY}
              ${region.endX},${busAreaBaselineY - 4}
              ${region.endX},${busAreaBaselineY + 4}
            `"
          />
        </g>
      </svg>

      <div
        v-for="region in busCityVisualRegions"
        :key="`bus-city-label-${region.key}`"
        class="bus-area-city-label"
        :style="{
          left: `${region.startX}px`,
          top: `${busAreaBaselineY - 29}px`,
          width: `${Math.max(1, region.endX - region.startX)}px`,
        }"
      >
        <span v-if="region.label">
          {{ region.label }}
        </span>
      </div>

      <div
        v-for="region in busZoneVisualRegions"
        :key="`bus-zone-label-${region.key}`"
        class="bus-area-zone-label"
        :style="{
          left: `${region.startX}px`,
          top: `${busAreaBaselineY + 8}px`,
          width: `${Math.max(1, region.endX - region.startX)}px`,
        }"
      >
        <span v-if="region.label">
          {{ region.label }}
        </span>
      </div>

      <div
        v-for="(region, regionIndex) in busAreaHitRegions"
        :key="`bus-area-hit-${regionIndex}-${region.startX}`"
        class="bus-area-region"
        :style="{
          left: `${region.startX}px`,
          top: `${busAreaBaselineY - 32}px`,
          width: `${Math.max(1, region.endX - region.startX)}px`,
        }"
        role="button"
        tabindex="0"
        :title="$t('ui.dialogs.bus_area_region_properties.edit_hint')"
        @click.stop="openBusAreaRegion(region, regionIndex)"
        @keydown.enter.stop.prevent="openBusAreaRegion(region, regionIndex)"
        @keydown.space.stop.prevent="openBusAreaRegion(region, regionIndex)"
      >
        <span
          v-if="
            !region.cityName
            && !region.zoneName
          "
          class="bus-area-empty-hint export-hide"
        >
          {{ $t('ui.dialogs.bus_area_region_properties.empty') }}
        </span>
      </div>

      <BusAreaRegionPropertiesDialog
        v-model:visible="showBusAreaRegionProperties"
        :branch="branch"
        :city-region-key="activeBusAreaCityRegionKey"
        :zone-region-key="activeBusAreaZoneRegionKey"
        :region-index="activeBusAreaRegionIndex"
      />
    </template>

    <svg
      v-if="connectionBridges.length > 0"
      class="connection-bridges"
      width="100%"
      height="100%"
      overflow="visible"
      aria-hidden="true"
    >
      <path
        v-for="bridge in connectionBridges"
        :key="bridge.key"
        :d="bridge.path"
      />
    </svg>

      <svg
  v-if="
    showOutOfFareZoneBackground
    && outOfFareZoneVisualZones.length > 0
  "
  class="out-of-fare-zone-lines"
  width="100%"
  height="100%"
  overflow="visible"
  aria-hidden="true"
>
  <g
    v-for="zone in outOfFareZoneVisualZones"
    :key="zone.key"
  >
    <rect
      class="out-of-fare-zone-background"
      :x="zone.startX"
      :y="zone.top"
      :width="zone.endX - zone.startX"
      :height="zone.bottom - zone.top"
    />
  </g>
</svg>

<svg
  v-if="outOfFareZoneSegments.length > 0"
  class="out-of-fare-zone-lines"
  width="100%"
  height="100%"
  overflow="visible"
  aria-hidden="true"
>
  <template
    v-for="segment in outOfFareZoneSegments"
    :key="segment.key"
  >
    <line
      v-for="(branchLine, lineIndex) in branchLines"
      v-show="segment.lineIds.includes(branchLine.id)"
      :key="`${segment.key}-${branchLine.id}-mask`"
      class="out-of-fare-zone-mask"
      :x1="segment.startX"
      y1="50%"
      :x2="segment.endX"
      y2="50%"
      :transform="
        `translate(0 ${branchLineCenterOffset(lineIndex)})`
      "
    />

    <line
      v-for="(branchLine, lineIndex) in branchLines"
      v-show="segment.lineIds.includes(branchLine.id)"
      :key="`${segment.key}-${branchLine.id}-dashes`"
      class="out-of-fare-zone-dashes"
      :style="{
        stroke: branchLine.color,
      }"
      :x1="segment.startX"
      y1="50%"
      :x2="segment.endX"
      y2="50%"
      :transform="
        `translate(0 ${branchLineCenterOffset(lineIndex)})`
      "
    />
  </template>
</svg>

<svg
  v-if="offLineSegments.length > 0"
  class="off-line-segments"
  width="100%"
  height="100%"
  overflow="visible"
  aria-hidden="true"
>
  <template
    v-for="segment in offLineSegments"
    :key="segment.key"
  >
    <line
      v-for="(branchLine, lineIndex) in branchLines"
      :key="`${segment.key}-${branchLine.id}-mask`"
      class="off-line-segment-mask"
      :x1="segment.startX"
      y1="50%"
      :x2="segment.endX"
      y2="50%"
      :transform="
        `translate(0 ${branchLineCenterOffset(lineIndex)})`
      "
    />

    <line
      v-for="(branchLine, lineIndex) in branchLines"
      :key="`${segment.key}-${branchLine.id}`"
      :class="[
        'off-line-segment',
        {
          'off-line-segment-solid':
            segment.style === 'SOLID',

          'off-line-segment-dashed':
            segment.style === 'DASHED',
        },
      ]"
      :x1="segment.startX"
      y1="50%"
      :x2="segment.endX"
      y2="50%"
      :transform="
        `translate(0 ${branchLineCenterOffset(lineIndex)})`
      "
    />
  </template>
</svg>

    <div
  v-for="zone in (
    showOutOfFareZoneBackground
      ? outOfFareZoneVisualZones
      : []
  )"
  :key="`${zone.key}-label`"
  v-show="fareLabelFits(zone)"
      class="out-of-fare-zone-label"
      :class="{
  dragging:
    outOfFareZoneLabelDrag?.zoneKey
    === zone.key,
      }"
      :style="{
  left: `${zone.startX}px`,
  top: `${zone.labelTop}px`,
  width: `${zone.endX - zone.startX}px`,
  transform: `translate(${getOutOfFareZoneLabelPosition(zone.key).offsetX}px, ${getOutOfFareZoneLabelPosition(zone.key).offsetY}px)`,
  fontSize: `${getOutOfFareZoneLabelSettings(zone.key).fontSize}em`,
  fontWeight: getOutOfFareZoneLabelSettings(zone.key).bold ? '700' : '400',
  fontStyle: getOutOfFareZoneLabelSettings(zone.key).italic ? 'italic' : 'normal',
  textDecoration: getOutOfFareZoneLabelSettings(zone.key).underline ? 'underline' : 'none',
  color: getOutOfFareZoneLabelSettings(zone.key).color,
}"
>
  <span
    class="out-of-fare-zone-label-text"
    @pointerdown.stop="
      startOutOfFareZoneLabelDrag(
        $event,
        zone.key,
      )
    "
    @click.stop.prevent
  >
    {{ getOutOfFareZoneLabelSettings(zone.key).text }}
  </span>
    </div>

    <OutOfFareZoneLabelPropertiesDialog
  v-model:visible="showOutOfFareZoneLabelProperties"
  :zone-key="activeOutOfFareZoneLabelZoneKey"
  />

    <!--
      Vraie fourche multi-lignes.
      Depuis le dernier arrêt commun, le rail supérieur monte
      franchement et le rail inférieur descend franchement
      pendant environ deux arrêts, puis chacun continue droit.
    -->
    <svg
      v-if="multiLineSeparationCues.length > 0"
      class="multi-line-separation-cues"
      width="100%"
      height="100%"
      overflow="visible"
      aria-hidden="true"
    >
      <template
        v-for="cue in multiLineSeparationCues"
        :key="cue.key"
      >
        <path
          v-if="cue.maskPath"
          class="multi-line-fork-mask"
          :d="cue.maskPath"
        />

        <path
          class="multi-line-fork-path"
          :d="cue.path"
          :stroke="cue.color"
        />
      </template>
    </svg>

    <!--
      Toc toc : la Branch prolonge son rail jusqu'à la bifurcation
      suivante qui cible exactement cette ligne.
    -->
    <svg
      v-if="lineToForkExtensions.length > 0"
      class="line-to-fork-extensions"
      width="100%"
      height="100%"
      overflow="visible"
      aria-hidden="true"
    >
      <path
        v-for="extension in lineToForkExtensions"
        :key="extension.key"
        class="line-to-fork-extension"
        :d="extension.path"
        :stroke="extension.color"
      />
    </svg>

    <div ref="line" class="line">
      <svg
        width="100%"
        :height="`${branchSvgHeightPx}px`"
        overflow="visible"
      >
        <g
          v-for="(branchLine, lineIndex) in branchLines"
          :key="branchLine.id"
          :data-line-id="branchLine.id"
          :data-line-mode="branchLine.mode"
          :data-line-primary="branchLine.primary ? 'true' : 'false'"
          :transform="
            `translate(0 ${branchLineOffset(lineIndex)})`
          "
        >
          <SvgLine
            v-for="segment in baseLineVisibleSegments(
              branchLine.id,
            )"
            :key="segment.key"
            :path="`
              M ${segment.startX} 0
              L ${segment.endX} 0
            `"
            :color="branchLine.color"
            :line-width="lineWidth"
            :striped="
              lineContext.lineStyle.value
              === 'STRIPED'
            "
          />

          <!--
            En mono-ligne, la portion changée est dessinée dans
            exactement le même groupe que le rail original :
            aucun décalage vertical n'est alors possible.
          -->
          <SvgLine
            v-for="segment in (
              branchLines.length === 1
                ? lineIdentitySegmentsForLine(
                    branchLine.id,
                  )
                : []
            )"
            :key="segment.key"
            :path="`
              M ${segment.startX} 0
              L ${segment.endX} 0
            `"
            :color="segment.color"
            :line-width="lineWidth"
            :striped="false"
          />

          <!--
            Le dernier arrêt est hors plan :
            chaque ligne du corridor conserve
            exactement la même extrémité
            puis est repeinte en gris.
          -->
          <SvgLine
            v-if="
              branchStops.length > 0
              && branchStops[
                branchStops.length - 1
              ].$stop.offLine === true
            "
            :path="`
              M ${
                branchLength
                - Math.max(
                  8,
                  sizeFactor * 0.55,
                )
              } 0
              L ${branchLength} 0
            `"
            color="#8a8a8a"
            :line-width="lineWidth"
            :striped="false"
          />
        </g>
      </svg>
    </div>

    <!--
      Portion dont l'identité change.
      Aucun pictogramme n'est ajouté sur les arrêts :
      seule la couleur du tracé change.
    -->
    <svg
      v-if="
        branchLines.length > 1
        && lineIdentityChangeVisuals.length > 0
      "
      class="line-identity-change-lines"
      width="100%"
      height="100%"
      overflow="visible"
      aria-hidden="true"
    >
      <path
        v-for="visual in lineIdentityChangeVisuals"
        :key="visual.key"
        class="line-identity-change-color"
        :d="visual.path"
        :stroke="visual.color"
      />
    </svg>
  </div>
</template>

<style lang="scss">
.element-ghost {
  opacity: .5;
}

/*
 * Les correspondances identiques sont toujours
 * présentes dans les données du projet.
 *
 * On masque uniquement leur représentation
 * graphique lorsqu'elles font partie d'un
 * assemblage automatique.
 */
.shared-connection-hidden {
  display: none !important;
}

.out-of-fare-zone-label-text{white-space:nowrap!important;overflow-wrap:normal!important;word-break:normal!important}
</style>

<style scoped lang="scss">
.branch-wrapper {
  .debug & {
    outline: 1px solid orange;
    outline-offset: 1px;
  }

  position: relative;
  z-index: 2;

  &.fluid {
    flex-grow: 1;
  }

  &.empty {
    min-width: 3em;
  }

  // Keep the same minimum working length after the first stop is placed.
  // A fork output retains its original geometry.
  .section:not(.inner) > .elements > .section-element:only-child > &.single-editable-stop {
    min-width: 3em;
  }

  &.negativeLeftMargin {
    margin-left: v-bind(leftMargin);
  }

  &.negativeRightMargin {
    margin-right: v-bind(rightMargin);
  }

  &.positiveLeftMargin {
    padding-left: v-bind(leftMargin);
  }

  &.positiveRightMargin {
    padding-right: v-bind(rightMargin);
  }

  .section-element + .section-element & {
    .line {
      padding-left: 0;
      clip: rect(
        auto,
        calc(v-bind(branchLength) * 1px + 1em),
        auto,
        0
      );
    }
  }

  .section-element:not(:last-child) & {
    .line {
      padding-right: 0;
      clip: rect(
        auto,
        calc(v-bind(branchLength) * 1px + .5em),
        auto,
        calc(v-bind(lineWidth) * -.25em)
      );
    }
  }

  .section-element:not(:last-child):has(+ .section-element)
  .section-element:not(:first-child) &,
  .section-element + .section-element
  .section-element:not(:last-child) &,
  .section-element + .section-element:not(:last-child) & {
    .line {
      padding: 0;
      clip: rect(
        auto,
        calc(v-bind(branchLength) * 1px),
        auto,
        0
      );
    }
  }
}

.branch-wrapper.bus-area-map {
  /*
   * Le bandeau géographique déborde sous les noms et les
   * correspondances. La marge réserve réellement cette place
   * dans le plan sans déplacer le rail principal (qui reste à 50 %).
   */
  margin-bottom: v-bind(busAreaExtraBottom);
}

.bus-area-band-lines {
  position: absolute;
  inset: 0 auto auto 0;

  overflow: visible;

  pointer-events: none;

  z-index: 2;
}

.bus-area-guide {
  stroke: #c9c9c9;
  stroke-width: 1px;
}

.bus-area-zone-tick {
  stroke: #252525;
  stroke-width: 1.1px;
}

.bus-area-baseline {
  stroke: #252525;
  stroke-width: 1.25px;
  stroke-linecap: butt;
}

.bus-area-arrow {
  fill: #252525;
}

.bus-area-region {
  position: absolute;

  display: block;

  height: 62px;

  padding: 0;
  margin: 0;

  border: 0;
  outline: 0;
  background: transparent;

  color: #222222;

  cursor: pointer;

  z-index: 8;
}

.bus-area-region:focus-visible {
  outline: 1px dashed #777777;
  outline-offset: 2px;
}

.bus-area-city-label,
.bus-area-zone-label {
  position: absolute;

  overflow: hidden;

  pointer-events: none;

  text-align: center;
  line-height: 1.1;

  z-index: 7;
}

.bus-area-city-label span,
.bus-area-zone-label span {
  display: block;

  max-width: calc(100% - 10px);
  margin: 0 auto;

  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.bus-area-city-label {
  color: #777777;
  font-size: .62em;
  font-weight: 500;
}

.bus-area-zone-label {
  color: #222222;
  font-size: .64em;
  font-weight: 750;
  text-transform: uppercase;
}

.bus-area-empty-hint {
  position: absolute;
  left: 50%;
  top: 34px;

  width: max-content;
  max-width: calc(100% - 12px);

  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;

  transform: translateX(-50%);

  padding: .18em .45em;

  border: 1px dashed #a6a6a6;
  border-radius: 999px;

  background: rgb(255 255 255 / 80%);

  color: #777777;
  font-size: .52em;
  font-weight: 600;
  line-height: 1.1;
  text-align: center;

  opacity: 0;

  transition: opacity .15s ease;
}

.bus-area-region:hover
.bus-area-empty-hint,
.bus-area-region:focus-visible
.bus-area-empty-hint {
  opacity: 1;
}

.clu-urban-zones,.clu-terminal-arrows{position:absolute;inset:0;overflow:visible;pointer-events:none}
.clu-urban-zones{z-index:-2}
.clu-terminal-arrows{z-index:4}
.branch-elements {
  position: relative;

  /*
   * Hitbox du drag/drop alignée sur le rail réellement visible.
   * transform ne modifie pas le flux : la géométrie validée du plan
   * reste donc strictement inchangée.
   */
  transform:
    translateY(
      v-bind(branchDropRailOffsetCss)
    );

  min-height: 4em;
  display: flex;
  z-index: 10;
  flex-grow: 1;
  flex-direction: row;
  justify-content: space-evenly;
  align-items: center;
  gap: max(.18em, v-bind(elementSpacing));
  pointer-events: fill;

  &:after {
    position: absolute;
    pointer-events: none;
    content: '';
    top: 50%;
    left: 0;
    right: 0;
    bottom: 0;
    min-height: 5em;
    transform: translateY(-50%);
    background-color: transparent;
    border: 2px dashed transparent;
    border-radius: .25em;
    padding: 0 2em;
    margin: 0 -2em;
    transition:
      background-color .2s ease,
      border-color .2s ease;
  }
}

/*
 * =========================================================
 * TRAMWAY HORIZONTAL
 * =========================================================
 *
 * Dans ce style, la largeur réelle des noms doit
 * participer à la largeur de la branche.
 *
 * Les arrêts ne sont donc plus compressés pour
 * rentrer artificiellement dans l'espace disponible.
 */
.branch-elements.tram-horizontal {
  justify-content: flex-start;

  > * {
    flex-shrink: 0;
  }
}

.emphasize {
  --border-color: var(--p-blue-400);
  padding: 0 2em;
  margin: 0 -2em;

  &.stop-targeting {
    padding: 0;
    margin: 0;
    &:after { left: -2em; right: -2em; }
  }

  &:after {
    background: color-mix(
      in srgb,
      var(--border-color),
      transparent 85%
    );
    border-color: var(--border-color);
    padding: 0;
    margin: 0;
    /* Explicit border-box geometry shared with the STOP hit test. */
    box-sizing: border-box;
    bottom: auto;
    height: max(50%, 5em);
    min-height: 0;
  }
}

:deep(.stop-wrapper[data-line-ids]) {
  /*
   * Lorsqu'on coche / décoche une ligne dans les propriétés
   * de l'arrêt, le marqueur rejoint son rail sans saut brutal.
   */
  position: relative;

  transition:
    top .18s ease,
    left .18s ease;
}

.multi-line-separation-cues {
  position: absolute;
  inset: 0;

  width: 100%;
  height: 100%;

  overflow: visible;
  pointer-events: none;

  /*
   * La fourche est dessinée au-dessus du tracé de base,
   * mais toujours sous les arrêts et leurs informations.
   */
  z-index: 4;

  path {
    fill: none;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .multi-line-fork-mask {
    stroke: white;
    stroke-width:
      calc(v-bind(lineWidth) * 1em + .18em);
  }

  .multi-line-fork-path {
    stroke-width:
      calc(v-bind(lineWidth) * 1em);
  }
}

/*
 * =========================================================
 * CHANGEMENT D'IDENTITÉ DE LIGNE
 * =========================================================
 */

.line-identity-change-lines {
  position: absolute;
  inset: 0;

  width: 100%;
  height: 100%;

  overflow: visible;
  pointer-events: none;

  /*
   * Au-dessus de la ligne de base et de la fourche,
   * sous les arrêts et les correspondances.
   */
  z-index: 5;

  path {
    fill: none;

    stroke-linecap: butt;
    stroke-linejoin: round;
  }

  /*
   * La nouvelle couleur recouvre directement l'ancienne.
   *
   * On la dessine très légèrement plus large que le rail
   * historique : assez pour supprimer le fin liseré de
   * l'ancienne couleur, mais sans créer de contour ou de
   * masque visible autour du nouveau tracé.
   */
  .line-identity-change-color {
    stroke-width:
      calc(v-bind(lineWidth) * 1em);
  }
}



/*
 * Les arrêts qui bordent une portion locale reprennent seulement
 * la couleur de cette portion sur le contour du point.
 * Le remplissage et la géométrie restent inchangés.
 */
:deep(
  .stop-wrapper.line-identity-boundary-stop
  .dot-wrapper > .dot.dynamic-part:not(.terminus)
) {
  border-color:
    var(--line-identity-boundary-color) !important;
}

/*
 * Si l'arrêt portant le changement local est un terminus,
 * son point doit prendre la couleur locale.
 */
:deep(
  .stop-wrapper.line-identity-changed-stop
  .dot.dynamic-part.terminus
) {
  background-color:
    var(--line-identity-change-color) !important;
}


.connection-bridges {  position: absolute;
  inset: 0;

  width: 100%;
  height: 100%;

  overflow: visible;

  pointer-events: none;

  z-index: 15;

  path {
    fill: none;

    stroke: #000000;
    stroke-width: .0625em;

    stroke-linecap: round;
    stroke-linejoin: round;
  }
}

.out-of-fare-zone-lines {
  position: absolute;
  inset: 0;

  width: 100%;
  height: 100%;

  overflow: visible;
  pointer-events: none;

  z-index: 3;
}

.out-of-fare-zone-background {
  fill: #e7ebef;
  opacity: .80;
  rx: 6px;
}

.out-of-fare-zone-mask {
  stroke: white;
  stroke-width:
    calc(v-bind(lineWidth) * 1em + .08em);
  stroke-linecap: butt;
}

.out-of-fare-zone-dashes {
  stroke: v-bind(color);
  stroke-width:
    calc(v-bind(lineWidth) * 1em);
  stroke-linecap: butt;

  stroke-dasharray: .36em .20em;
}

/*
 * Portions de ligne associées
 * aux arrêts hors plan / atténués.
 */
.off-line-segments {
  position: absolute;
  inset: 0;

  width: 100%;
  height: 100%;

  overflow: visible;
  pointer-events: none;

  z-index: 4;
}

/*
 * Masque la ligne colorée originale.
 */
.off-line-segment-mask {
  stroke: white;
  stroke-width:
    calc(v-bind(lineWidth) * 1em + .08em);
  stroke-linecap: butt;
}

/*
 * Ligne hors plan.
 */
.off-line-segment {
  stroke: #7d7d7d;
  stroke-width:
    calc(v-bind(lineWidth) * 1em);
  stroke-linecap: butt;
}

/*
 * Normal <-> hors plan.
 */
.off-line-segment-solid {
  stroke-dasharray: none;
}

/*
 * Hors plan <-> hors plan.
 */
.off-line-segment-dashed {
  stroke-dasharray: .36em .20em;
}

.out-of-fare-zone-label {
  position: absolute;

  display: block;

  box-sizing: border-box;

  padding: 0 .3em;

  overflow: hidden;

  line-height: 1.15;
  text-align: center;

  cursor: grab;
  touch-action: none;
  user-select: none;

  z-index: 20;

  &.dragging {
    cursor: grabbing;
  }
}

.out-of-fare-zone-label-text {
  display: block;

  width: 100%;
  max-width: 100%;

  white-space: normal !important;
  overflow-wrap: anywhere;
  word-break: break-word;

  text-align: center;

  cursor: grab;
  pointer-events: auto;
  touch-action: none;
  user-select: none;

  .dragging & {
    cursor: grabbing;
  }
}

.out-of-fare-zone-label-text {
  display: inline-block;

  max-width: none;

  white-space: nowrap;

  cursor: grab;
  pointer-events: auto;
  touch-action: none;
  user-select: none;

  transform-origin: center top;

  .dragging & {
    cursor: grabbing;
  }
}

.line-to-fork-extensions {
  position: absolute;
  inset: 0;

  width: 100%;
  height: 100%;

  overflow: visible;
  pointer-events: none;

  z-index: 4;
}

.line-to-fork-extension {
  fill: none;

  stroke-width:
    calc(v-bind(lineWidth) * 1em);

  stroke-linecap: butt;
  stroke-linejoin: round;
}

.line {
  position: absolute;
  left: 0;
  top: 50%;
  transform: translateY(-50%);
  width: 100%;
  padding: 0 calc(v-bind(lineWidth) * .5em / v-bind(lineWidth));
  z-index: -1;

  /*
   * L'espace du corridor peut évoluer lorsque
   * la hauteur réelle d'un nom change.
   *
   * Une courte transition évite un déplacement
   * brutal pendant l'édition du nom.
   */
  transition:
    height .12s ease;
}

.out-of-fare-zone-label-text{white-space:nowrap!important;overflow-wrap:normal!important;word-break:normal!important}
</style>