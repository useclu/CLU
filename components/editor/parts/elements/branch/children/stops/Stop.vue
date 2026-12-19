<script setup lang="ts">
import { stopNameAngle, labelFootprint } from '~/core/schematic/visual-options'
import { useElementHover, useElementSize } from '@vueuse/core'
import { computed, inject, provide, reactive, ref, watch, type Ref } from 'vue'
import { useProject } from '~/stores/useProject'
import { STOP_PADDING } from '~/utils/dimensions'
import { angledLabelWidthEm, stopGapEm } from '~/core/schematic/editorLayout'
import { LineContextKey, StopContextKey } from '~/utils/symbols'

type TramStyle =
  | 'ANGLED'
  | 'HORIZONTAL'

const {
  reverse = false,
  branch,
} = defineProps<{
  reverse?: boolean
  branch?: Branch
}>()

const stop = defineModel<Stop>({
  required: true,
})

const emit = defineEmits<{
  lineMembershipChange: [
    lineId: string,
    enabled: boolean,
  ]
}>()

const lineContext = inject<LineContext>(LineContextKey)!

const project = useProject()

const showPropertiesDialog = ref(false)
const dockedSelection=inject<Ref<string|null>|null>('clu-classic-inspector',null)
const openDockedStop=inject<((id:string)=>void)|null>('clu-classic-open-stop',null)
function captureEditSelection(event:MouseEvent){if(!(event.target instanceof Element)||!event.target.closest('.names,.dot')||!openDockedStop)return;event.stopPropagation();event.preventDefault();if(openDockedStop)openDockedStop(stop.value.id);else showPropertiesDialog.value=true}
function openOnDoubleClick(event:MouseEvent){if(!openDockedStop||!(event.target instanceof Element)||!event.target.closest('.names,.dot'))return;event.stopPropagation();event.preventDefault();openDockedStop(stop.value.id)}
if(dockedSelection)watch(dockedSelection,id=>{showPropertiesDialog.value=id===stop.value.id},{immediate:true})
const showConnectionsEditor = ref(false)

const el = ref()
const hovering = useElementHover(el)

const padding = computed(() => STOP_PADDING)

const margins = reactive({
  leftMargin: {
    name: '0px',
    connections: '0px',
  },
  rightMargin: {
    name: '0px',
    subtitle: '0px',
    connections: '0px',
  },
})

const leftMargin = computed(() =>
  `max(${margins.leftMargin.name}, ${margins.leftMargin.connections})`,
)

const rightMargin = computed(() =>
  `max(${margins.rightMargin.name}, ${margins.rightMargin.subtitle}, ${margins.rightMargin.connections})`,
)

/*
 * Plus la ligne est épaisse, plus le bloc d'informations
 * autour de l'arrêt doit s'éloigner du centre du rail.
 *
 * On ne change jamais la taille du point d'arrêt :
 * seuls le nom et les correspondances se déplacent.
 *
 * L'écart supplémentaire part de l'épaisseur historique
 * de 0.375em et augmente ensuite linéairement.
 */
const lineThicknessSpacing = computed(() =>
  Math.max(
    0,
    Number(lineContext.lineThickness.value ?? 0.375)
    - 0.375,
  ),
)

/*
 * Pour les textes, on ne reprend plus 100 % de
 * l'augmentation d'épaisseur de la ligne.
 *
 * Avec les très grosses lignes, cela envoyait TOUS
 * les noms beaucoup trop haut, même les arrêts simples.
 *
 * 55 % garde l'adaptation sans exagérer le déplacement.
 */
const textThicknessSpacing = computed(() =>
  lineThicknessSpacing.value * 0.55,
)

/*
 * Les noms restent calés sur leur arrêt.
 *
 * IMPORTANT :
 * on ne les fait plus dépendre de la hauteur totale
 * d'une bifurcation / d'un arrêt partagé.
 * Sinon un grand écart D / S faisait monter le texte
 * de plusieurs em et pouvait le faire chevaucher
 * le nom de l'arrêt voisin.
 */
const namesMargin = computed(() => {
  if (isSharedStop.value) {
    /*
     * Arrêt partagé D / S :
     *
     * le wrapper de l'arrêt est centré entre les deux rails.
     * La capsule commune fait :
     *
     *   span des rails + .9em
     *
     * donc son bord supérieur se trouve exactement à :
     *
     *   -(span / 2) - .45em
     *
     * Le nom est placé juste au-dessus de CE bord.
     * Il ne dépend plus d'un quart arbitraire du corridor.
     */
    return `calc(
      calc(var(--shared-line-span, 0px) / -2)
      - .45em
      - ${textThicknessSpacing.value * 0.12}em
    )`
  }

  // Le métro gagne un peu d'air au-dessus de la voie. Les modes
  // RER / Transilien / train conservent exactement leur alignement.
  const metroLift = (['METRO','VAL'].includes(project.line.mode)) ? .38 : 0
  const compactLift = project.line.mode==='CABLE' ? .13 : ['TRAM','TRAM_TRAIN','FUNICULAR'].includes(project.line.mode) ? .28 : 0
  return `calc(
    .06em + ${compactLift}em
    - ${metroLift}em
    - ${textThicknessSpacing.value}em
  )`
})

const verticalNamesMargin = computed(() =>
  isSharedStop.value
    ? namesMargin.value
    : `calc(
        ${namesMargin.value}
        - .6em
      )`,
)

const connectionsMargin = computed(() => {
  if (isSharedStop.value) {
    /*
     * Même principe sous la capsule :
     *
     * bord inférieur =
     *   +(span / 2) + .45em
     *
     * Les correspondances commencent juste après,
     * avec seulement .18em de respiration.
     *
     * Elles suivent donc exactement une ligne secondaire
     * qui descend, sans finir beaucoup trop bas.
     */
    return `calc(
      calc(var(--shared-line-span, 0px) / 2)
      + .34em
      + ${textThicknessSpacing.value * 0.12}em
    )`
  }

  // Le tram rapproche ses pictogrammes de la voie ; le métro laisse
  // plus de respiration avec son nom. Aucun changement pour RER et trains.
  const modeAdjustment = (['TRAM','TRAM_TRAIN','FUNICULAR'].includes(project.line.mode))
    ? -.16
    : (['METRO','VAL'].includes(project.line.mode)) ? .18 : 0
  return `calc(
    -.02em
    + ${modeAdjustment}em
    + ${textThicknessSpacing.value * .7}em
  )`
})

/* The stop-name angle has a real horizontal footprint. Reserve its width
 * in flex layout, otherwise neighbouring diagonal labels collide. */
const angledLabelMinWidth = computed(() =>
  `${labelFootprint(stop.value.$stop.name ?? '',stop.value.$stop.subtitle ?? '',stopNameAngle(project.line))}em`,
)

/* `spacingAfter` existed in the dialog but was never consumed by the canvas.
 * Convert plan centimetres to scale-independent layout em units. Negative
 * values pull stops together, positive values separate them. */
const afterStopSpacing = computed(() => {
  const raw = Number(stop.value.$stop.spacingAfter ?? 0)
  const next = branch?.$branch.elements ?? []
  const index = next.findIndex(element => element.id === stop.value.id)
  const hasFollowingStop = index >= 0 && next.slice(index + 1).some(element => '$stop' in element || '$oneWayLoop' in element)
  const gap=stopGapEm(raw, hasFollowingStop)
  const footprint=labelFootprint(stop.value.$stop.name ?? '',stop.value.$stop.subtitle ?? '',stopNameAngle(project.line))
  return `${Math.max(gap, -Math.max(0, footprint - 2.2))}em`
})

const connectionsInverted = computed(() =>
  isSharedStop.value
    ? false
    : inverted.value,
)

const inverted = computed(() =>
  !!stop.value.$stop.reverse !== reverse,
)

// Compatibilité avec les anciens projets.
const isFuture = computed(() =>
  stop.value.$stop.future === true,
)

// Compatibilité avec les anciens projets.
// Un arrêt sans propriété "vertical" reste un arrêt classique.
const isVertical = computed(() =>
  stop.value.$stop.vertical === true,
)

/*
 * Arrêt affiché hors plan / atténué.
 *
 * Chaque arrêt possède son propre état.
 * Aucun autre arrêt n'est automatiquement modifié.
 */
const isOffLine = computed(() =>
  stop.value.$stop.offLine === true,
)


/*
 * Bulle urbaine : état uniquement graphique.
 * Les voisins activés ne modifient pas la topologie ; ils servent
 * seulement à arrondir les extrémités du groupe visuel.
 */
const isUrbanBubble = computed(() =>
  stop.value.$stop.urbanBubble === true,
)

const urbanBubbleNeighbors = computed(() => {
  const stops =
    (branch?.$branch.elements ?? [])
      .filter(
        (element): element is Stop =>
          '$stop' in element,
      )

  const index =
    stops.findIndex(
      candidate => candidate.id === stop.value.id,
    )

  return {
    previous:
      index > 0
      && stops[index - 1]?.$stop.urbanBubble === true,
    next:
      index >= 0
      && index < stops.length - 1
      && stops[index + 1]?.$stop.urbanBubble === true,
  }
})

/*
 * =========================================================
 * APPARTENANCE MULTI-LIGNES DE L'ARRÊT
 * =========================================================
 *
 * Compatibilité :
 * - un ancien arrêt sans lineIds appartient à la ligne
 *   principale ;
 * - "primary" désigne toujours la ligne principale ;
 * - les autres identifiants correspondent aux lignes
 *   supplémentaires de la Branch.
 *
 * Le champ est volontairement lu de façon compatible
 * avant l'ajout définitif au schéma TypeScript global.
 */
type MultiLineStopData = Stop['$stop'] & {
  lineIds?: string[]
  terminusArrow?: boolean
  terminusArrowText?: string | null
}

type StopBranchLine = {
  id: string
  mode: Mode
  index: LineIndex | null
  color: string
  primary: boolean
}

const stopData = computed(() =>
  stop.value.$stop as MultiLineStopData,
)

const isFirstStopInBranch = computed(() => {
  if (!branch) {
    return false
  }

  const firstStop =
    (branch.$branch.elements ?? [])
      .find(
        element =>
          '$stop' in element,
      )

  return firstStop?.id === stop.value.id
})

/*
 * Même notion que dans StopPropertiesDialog :
 * lignes disponibles dans le corridor parent, sans les rendre
 * physiquement dans la Branch interne.
 */
function mergeInheritedLines(
  base: BranchAdditionalLine[],
  additions: BranchAdditionalLine[],
) {
  const result = [...base]
  const ids =
    new Set(
      result.map(line => line.id),
    )

  additions.forEach((line) => {
    if (ids.has(line.id)) {
      return
    }

    result.push(line)
    ids.add(line.id)
  })

  return result
}

function findInheritedLinesForBranch(
  sections: LineSection[],
  targetBranchId: string,
  inherited: BranchAdditionalLine[] = [],
  insideParallel = false,
): BranchAdditionalLine[] | null {
  for (const section of sections) {
    let activeLines = [...inherited]

    for (
      const element
      of section.$lineSection.elements
    ) {
      if ('$branch' in element) {
        if (element.id === targetBranchId) {
          return insideParallel
            ? activeLines
            : []
        }

        activeLines =
          mergeInheritedLines(
            activeLines,
            element.$branch.additionalLines
            ?? [],
          )
      }

      if ('$parallelBranches' in element) {
        const found =
          findInheritedLinesForBranch(
            element.$parallelBranches.sections,
            targetBranchId,
            activeLines,
            true,
          )

        if (found !== null) {
          return found
        }
      }
    }
  }

  return null
}

const inheritedCorridorLines =
  computed(
    () =>
      branch
        ? (
            findInheritedLinesForBranch(
              project.line.topology,
              branch.id,
            ) ?? []
          )
        : [],
  )

const branchLines =
  computed<StopBranchLine[]>(() => {
    const result: StopBranchLine[] = [
      {
        id: 'primary',
        mode: project.line.mode,
        index: project.line.index,
        color:
          lineContext.color.value,
        primary: true,
      },
    ]

    const ids =
      new Set<string>(['primary'])

    const append =
      (branchLine: BranchAdditionalLine) => {
        if (ids.has(branchLine.id)) {
          return
        }

        ids.add(branchLine.id)

        result.push({
          id: branchLine.id,
          mode: branchLine.mode,
          index: branchLine.index,
          color:
            branchLine.color
            || '#000000',
          primary: false,
        })
      }

    ;(
      branch?.$branch.additionalLines
      ?? []
    ).forEach(append)

    inheritedCorridorLines
      .value
      .forEach(append)

    return result
  })

type StopBranchWithPassthrough =
  Branch['$branch'] & {
    passthroughLineIds?: string[]
  }

const defaultStopLineId =
  computed(() => {
    const branchData:
      | StopBranchWithPassthrough
      | undefined =
        branch?.$branch

    const passthroughIds =
      new Set(
        branchData?.passthroughLineIds
        ?? [],
      )

    /*
     * La ligne cible de la Fork est précisément celle qui n'est PAS
     * marquée passthrough dans la Branch de sortie.
     *
     * Fork D :
     *   D = cible
     *   S = éventuellement passthrough
     *
     * Fork S :
     *   S = cible
     *   D = éventuellement passthrough
     *
     * Un Stop fraîchement déposé prend donc naturellement la ligne
     * de sa branche, sans empêcher ensuite le choix D/S en propriétés.
     */
    const target =
      branchLines.value.find(
        line => {
          if (
            line.id === 'primary'
            && branchData?.primaryLineVisible
              === false
          ) {
            return false
          }

          return !passthroughIds.has(
            line.id,
          )
        },
      )

    return (
      target?.id
      ?? branchLines.value[0]?.id
      ?? 'primary'
    )
  })

const stopLineIds = computed(() => {
  const stored =
    stopData.value.lineIds

  if (
    !stored
    || stored.length === 0
  ) {
    return [defaultStopLineId.value]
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

  return (
    validIds.length > 0
      ? validIds
      : [defaultStopLineId.value]
  )
})

const stopLines = computed(() =>
  branchLines.value.filter(
    branchLine =>
      stopLineIds.value.includes(
        branchLine.id,
      ),
  ),
)

const isSharedStop = computed(
  () =>
    stopLines.value.length > 1,
)

const stopLineColor = computed(() => {
  if (isOffLine.value) {
    return '#8a8a8a'
  }

  return (
    stopLines.value[0]?.color
    ?? lineContext.color.value
  )
})

const stopLineIdsAttribute =
  computed(() =>
    stopLineIds.value.join(' '),
  )

/*
 * =========================================================
 * STYLE TRAMWAY
 * =========================================================
 *
 * Le style Horizontal nécessite un traitement
 * particulier de l'espacement.
 *
 * Contrairement aux noms inclinés, les noms
 * horizontaux occupent directement l'espace
 * entre deux arrêts.
 *
 * On va donc utiliser leur largeur réelle afin
 * que chaque arrêt réserve suffisamment de place.
 */
const tramStyle = computed<TramStyle>(() =>
  (
    project.line as Line & {
      tramStyle?: TramStyle
    }
  ).tramStyle
  ?? 'ANGLED',
)

// Le calcul de largeur du libellé et les classes du rendu s'appuient
// sur ce ref. Il doit être déclaré dans Stop.vue (et pas seulement
// dans les composants enfants StopRegularLabel / StopTerminusLabel).
const isTramMode = computed(() =>
  (['TRAM','TRAM_TRAIN','FUNICULAR'].includes(project.line.mode)),
)

const isTramHorizontal = computed(() =>
  isTramMode.value
  && stopNameAngle(project.line) === 0,
)

// Style par défaut si le projet est ancien
// et ne possède pas encore nameStyle.
const nameStyle = computed<StopNameStyle>(() =>
  stop.value.$stop.nameStyle ?? {
    bold: true,
    italic: false,
    underline: false,
    color: null,
    image: null,
    imageSize: 1,
  },
)

const hasConnections = computed(() =>
  stop.value.$stop.connections.length > 0
  || (stop.value.$stop.customConnections?.length ?? 0) > 0,
)

const names = ref()

const { width } = useElementSize(names)

const namesWidth = computed(() =>
  `${width.value}px`,
)

/*
 * =========================================================
 * ESPACEMENT AUTOMATIQUE DU TRAM HORIZONTAL
 * =========================================================
 *
 * On utilise directement la largeur mesurée du
 * bloc contenant le nom.
 *
 * Cela signifie qu'un nom court conserve un
 * espacement compact alors qu'un nom long pousse
 * réellement les arrêts voisins.
 *
 * STOP_PADDING est ajouté de chaque côté pour
 * éviter que deux noms se touchent exactement.
 */
const tramHorizontalMinWidth = computed(() =>
  `max(
    1em,
    calc(
      ${namesWidth.value}
      + ${padding.value}
      + ${padding.value}
    )
  )`,
)

provide<StopContext>(
  StopContextKey,
  {
    margins,
    namesWidth,
    inverted,
  },
)
</script>

<template>
  <div
    ref="el"
    v-bind="$attrs"
    class="stop-wrapper relative z-100"
    @click.capture="captureEditSelection"
    @dblclick.capture="openOnDoubleClick"
    :class="{
      reverse: inverted,
      future: isFuture,
      vertical: isVertical,
      'off-line': isOffLine,
      'tram-horizontal': stopNameAngle(project.line)===0,
      'tram-angled': isTramMode && !isTramHorizontal,
      'angled-label': stopNameAngle(project.line)!==0,
      'bus-angle': ['BUS', 'BRT', 'NOCTILIEN', 'CABLE', 'VELO', 'BOAT'].includes(project.line.mode ?? ''),
      'multi-line-stop': branchLines.length > 1,
      'shared-line-stop': isSharedStop,
      'urban-bubble': isUrbanBubble,
      'urban-bubble-start':
        isUrbanBubble && !urbanBubbleNeighbors.previous,
      'urban-bubble-end':
        isUrbanBubble && !urbanBubbleNeighbors.next,
    }"
    :style="{ marginRight: 'calc('+afterStopSpacing+' + var(--clu-label-gap, 0px))' }"
    :data-line-ids="stopLineIdsAttribute"
    :data-shared-lines="
      isSharedStop
        ? 'true'
        : 'false'
    "
  >

    <div
      class="stop-anchor flex items-start relative z-1"
      :class="{
        'flex-col-reverse': inverted,
        'flex-col': !inverted,
      }"
    >
      <div
        ref="names"
        class="names dynamic-part"
      >
        <StopLabel
          :value="stop.$stop.name"
          :subtitle="stop.$stop.subtitle"
          :place-name="stop.$stop.placeName"
          :interest-point="!!stop.$stop.subtitle?.trim() && stop.$stop.interestPoint"
          :prevent-subtitle-overlapping="stop.$stop.preventSubtitleOverlapping"
          :terminus="stop.$stop.terminus"
          :accessible="stop.$stop.accessible"
          :reverse="inverted"
          :future="isFuture"
          :name-style="nameStyle"
          :terminus-arrow="false"
          :terminus-arrow-text="stopData.terminusArrowText ?? null"
          :branch-start="isFirstStopInBranch"
          @click="(e: Event) => {
            e.stopPropagation()
            if(openDockedStop) openDockedStop(stop.id)
            else if(dockedSelection) dockedSelection.value=stop.id
            else showPropertiesDialog = true
          }"
        />
      </div>

      <div class="dot-connections">
        <div
          class="dot"
          :class="{
            'shared-dot':
              isSharedStop,
          }"
        >
          <StopDot
            class="branch-element-handle z-1"
            :terminus="stop.$stop.terminus"
            :connection="hasConnections"
            :color="stopLineColor"
            :closed="stop.$stop.closed"
            :future="isFuture"
            :vertical="isVertical"
            :shared="isSharedStop"
            @click="(e: Event) => e.stopPropagation()"
          />
        </div>

        <div
          class="w-0 connections dynamic-part"
          :class="{
            'connections-primary-side': isSharedStop,
          }"
        >
          <div
            @click="(e: Event) => {
              e.stopPropagation()
              showConnectionsEditor = true
            }"
          >
            <Connections
              :connections="stop.$stop.connections"
              :custom-connections="stop.$stop.customConnections ?? []"
              :reverse="connectionsInverted"
            />

            <Transition
              v-if="!hasConnections"
              name="fade"
            >
              <div
                v-show="hovering"
                class="button-holder export-hide"
              >
                <Button
                  icon="i-tabler-playlist-add"
                  rounded
                  @click="showConnectionsEditor = true"
                />
              </div>
            </Transition>
          </div>
        <!-- Les directions inclinées occupent une vraie rangée après les
             correspondances, au lieu de recouvrir les pictogrammes. -->
        </div>

      </div>
    </div>
  </div>

  <StopPropertiesDialog
    v-if="branch"
    v-model:visible="showPropertiesDialog"
    v-model="stop"
    :allow-city="lineContext.frameTerminusNames.value"
    :branch="branch"
    @open-connections="showConnectionsEditor = true"
    @line-membership-change="
      (lineId, enabled) =>
        emit(
          'lineMembershipChange',
          lineId,
          enabled,
        )
    "
  />

  <ConnectionsEditor
    v-model:visible="showConnectionsEditor"
    v-model:stop="stop"
    :branch="branch"
  />
</template>

<style scoped lang="scss">
.stop-wrapper {
  padding-left: v-bind(leftMargin);
  padding-right: v-bind(rightMargin);
  min-width: 1em;
  min-height: 5em;
  flex-shrink: 0;
  z-index: 20;

  display: flex;
  flex-direction: column;
  align-items: start;
  justify-content: center;

  /*
   * =======================================================
   * TRAMWAY HORIZONTAL
   * =======================================================
   *
   * Le wrapper réserve maintenant au minimum
   * la largeur réelle du nom de l'arrêt.
   *
   * Le layout de la branche est donc obligé
   * d'écarter les arrêts voisins lorsque le
   * texte devient long.
   */
  &.tram-horizontal {
    min-width: v-bind(tramHorizontalMinWidth);
  }
  &.angled-label {
    min-width: v-bind(angledLabelMinWidth);
  }

  .branch-elements > &:first-child,
  .branch-elements > .branch-element-ghost:first-child & {
    margin-left: calc((v-bind(namesWidth) - 1em) / -2) !important;
    padding-left: 0;

    .names {
      margin-left: 0;
    }

    /*
 * =========================================================
 * BASE VISUELLE DES ARRÊTS MULTI-LIGNES
 * =========================================================
 *
 * La position sur la ligne haute/basse est pilotée par
 * l'appartenance choisie dans les propriétés de l'arrêt.
 *
 * Pour un arrêt partagé, Stop.vue transmet maintenant
 * explicitement "shared" à StopDot : un seul marqueur commun
 * peut donc traverser les rails sélectionnés.
 *
 * Les classes et data-* restent exposées à Branch.vue pour
 * conserver la géométrie dynamique et la compatibilité avec
 * les anciens plans mono-ligne.
 */
.multi-line-stop {
  --stop-multi-line-ready: 1;
}

.shared-line-stop {
  --stop-shared-line-ready: 1;
}

.shared-dot {
  position: relative;
  z-index: 2;
}

.dot-connections {
      margin-left: calc((v-bind(namesWidth) - 1em) / 2);
    }
  }

  .branch-elements > &:last-child,
  .branch-elements > .branch-element-ghost:last-child & {
    margin-right: calc((v-bind(namesWidth) - 1em) / -2) !important;
    padding-right: 0;

    .names {
      margin-right: 0;
    }

    .dot-connections {
      width: 1em;
    }
  }

  /*
   * Le fonctionnement CLU classique autorise le
   * premier et le dernier nom à dépasser de la branche.
   *
   * C'est pratique pour les noms inclinés mais beaucoup
   * moins pour le Tram horizontal : un long terminus peut
   * alors recouvrir le panneau d'identité situé à gauche.
   *
   * On annule donc uniquement ces marges négatives
   * pour le style Tram Horizontal.
   */
  .branch-elements > &:first-child.tram-horizontal,
  .branch-elements > .branch-element-ghost:first-child &.tram-horizontal {
    margin-left: 0 !important;
  }

  .branch-elements > &:last-child.tram-horizontal,
  .branch-elements > .branch-element-ghost:last-child &.tram-horizontal {
    margin-right: 0 !important;
  }

  .debug & {
    outline: 1px solid cyan;
  }
}


/*
 * =========================================================
 * BULLE URBAINE — RENDU STANDARD / IDFM
 * =========================================================
 */
.urban-bubble-background {
  position: absolute;
  top: 50%;
  left: -.95em;
  right: -.95em;

  height: 4.15em;

  transform: translateY(-50%);

  background: rgb(0 122 105 / 15%);
  border-radius: 2.15em;

  pointer-events: none;
  z-index: 0;
}

.stop-wrapper.urban-bubble:not(.urban-bubble-start)
.urban-bubble-background {
  left: -1.3em;
  border-top-left-radius: .8em;
  border-bottom-left-radius: .8em;
}

.stop-wrapper.urban-bubble:not(.urban-bubble-end)
.urban-bubble-background {
  right: -1.3em;
  border-top-right-radius: .8em;
  border-bottom-right-radius: .8em;
}

.names {
  .debug & {
    outline: 1px solid blue;
  }

  position: relative;
  top: v-bind(namesMargin);
  height: 0;
  cursor: pointer;
  margin: 0 v-bind(STOP_PADDING);
  transition:
    filter .2s ease,
    opacity .2s ease;

  .reverse & {
    top: auto;
    bottom: v-bind(namesMargin);
  }

  /*
   * La capsule verticale dépasse davantage
   * au-dessus et au-dessous de la ligne.
   *
   * Son nom est donc repoussé pour conserver
   * la même respiration visuelle qu'un rond.
   */
  .vertical & {
    top: v-bind(verticalNamesMargin);
  }

  .vertical.reverse & {
    top: auto;
    bottom: v-bind(verticalNamesMargin);
  }

  &:hover {
    filter: brightness(.5);
  }

  /*
   * Le nom d'un arrêt hors plan reste
   * personnalisable mais visuellement atténué.
   */
  .off-line & {
    opacity: .48;
    filter: grayscale(1);
  }

  .off-line &:hover {
    opacity: .65;
    filter:
      grayscale(1)
      brightness(.75);
  }
}

.stop-anchor { height: 1em; flex: 0 0 1em; }
.dot-connections {
  height: 1em;
  flex: 0 0 1em;
  display: flex;
  flex-direction: column;
  align-items: start;

  margin-left: calc((v-bind(namesWidth) - 1em) / 2 + v-bind(padding));

  .reverse & {
    flex-direction: column-reverse;
  }
}

/* Direction aligned with the dot rather than the text, which can be
 * 45° rotated, multiline or inside a terminus frame. */
.stop-direction-indicator {
  position: absolute;
  z-index: 22;
  left: 2.6em;
  top: -.15em;
  display: inline-flex;
  flex-direction: row;
  align-items: center;
  gap: .28em;
  width: max-content;
  max-width: 19em;
  padding: .11em .3em;
  border-radius: .15em;
  background: rgba(255, 255, 255, .94);
  color: #111;
  font-size: .58em;
  font-weight: 700;
  line-height: 1.18;
  white-space: nowrap;
  pointer-events: none;
  transform-origin: left center;
}
.stop-direction-indicator > span:last-child {
  display: block;
  overflow: hidden;
  max-width: 18em;
  text-overflow: ellipsis;
}
.stop-direction-indicator.at-branch-start {
  left: auto;
  right: 2.6em;
  flex-direction: row-reverse;
}
/* Le cartouche incliné occupe la diagonale AU-DESSUS du rail.
 * L'indicateur de direction reste horizontal SOUS le rail, indépendant
 * de la longueur et de la rotation du nom : aucun recouvrement possible. */
.stop-wrapper.tram-angled .stop-direction-indicator:not(.at-branch-start),
.stop-wrapper.bus-angle .stop-direction-indicator:not(.at-branch-start),
.stop-wrapper.angled-label:not(.tram-horizontal):not(.tram-angled):not(.bus-angle) .stop-direction-indicator:not(.at-branch-start) {
  left: 3.0em;
  top: 1.55em;
  transform: none;
}
.stop-wrapper.tram-angled .stop-direction-indicator.at-branch-start,
.stop-wrapper.bus-angle .stop-direction-indicator.at-branch-start,
.stop-wrapper.angled-label:not(.tram-horizontal):not(.tram-angled):not(.bus-angle) .stop-direction-indicator.at-branch-start {
  right: 3.0em;
  top: 1.55em;
  transform: none;
}
.stop-wrapper.tram-angled .stop-direction-indicator,
.stop-wrapper.bus-angle .stop-direction-indicator,
.stop-wrapper.angled-label:not(.tram-horizontal) .stop-direction-indicator {
  font-size: .53em;
  padding: .18em .4em;
  max-width: 18em;
  box-shadow: 0 1px 5px rgb(0 0 0 / 10%);
}
.stop-wrapper.tram-horizontal .stop-direction-indicator { top: -.35em; }
/* Les modes inclinés plaçaient l'indication sous le rail mais au même
 * niveau que les correspondances : c'est ce qui recouvrait la pastille M13.
 * Désormais l'indication suit la liste de correspondances dans le flux. */
.stop-wrapper .connections > .stop-direction-indicator--after-connections {
  position: relative;
  top: auto;
  right: auto;
  bottom: auto;
  left: auto;
  margin-top: .45em;
  margin-left: 1.05em;
  transform: none;
  max-width: 20em;
}

.dot {
  position: relative;
  .debug & {
    outline: 1px solid magenta;
  }

  display: flex;
  flex-direction: row;
  align-items: center;

  /*
   * IMPORTANT :
   *
   * le point d'un arrêt hors plan doit rester
   * totalement opaque.
   *
   * Sa couleur est déjà remplacée par du gris
   * dans le template via la prop "color".
   *
   * On évite donc toute opacité ici afin que
   * la ligne colorée située derrière l'arrêt
   * ne puisse pas apparaître à travers le point.
   */
  .off-line & {
    opacity: 1;
    filter: none;
  }
}

.connections {
  min-width: 1em;
  position: relative;
  top: v-bind(connectionsMargin);
  height: 0;

  &.connections-primary-side {
    top: v-bind(connectionsMargin) !important;
    bottom: auto !important;

    > div {
      transform: none !important;
    }
  }

  .reverse & {
    top: auto;
    bottom: v-bind(connectionsMargin);
  }

  > div {
    display: flex;
    flex-direction: column;
    align-items: start;
    cursor: pointer;

    .reverse & {
      transform: translateY(-100%);
    }

    .button-holder {
      left: .5em;
      transform: translateX(-50%);
      top: calc(v-bind(connectionsMargin) * -1);
      padding-top: .5em;
      width: .125em;
      position: absolute;
      display: flex;
      flex-direction: column;
      align-items: center;
      background: var(--p-button-primary-background);

      .reverse & {
        top: auto;
        bottom: calc(v-bind(connectionsMargin) * -1);
        padding-top: 0;
        padding-bottom: .5em;
      }
    }

    transition: filter .2s ease;

    &:hover {
      filter: brightness(.5);
    }
  }
}

.fade-enter-active,
.fade-leave-active {
  transition: opacity .2s;
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}
</style>