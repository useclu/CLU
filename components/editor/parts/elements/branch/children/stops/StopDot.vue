<script setup lang="ts">
import { computed, inject } from 'vue'
import { useProject } from '~/stores/useProject'
import { LineContextKey } from '~/utils/symbols'

const {
  color,
  terminus = false,
  connection = false,
  closed = false,
  future = false,
  vertical = false,
  shared = false,
} = defineProps<{
  color: string
  terminus?: boolean
  connection?: boolean
  closed?: boolean
  future?: boolean
  vertical?: boolean
  shared?: boolean
}>()

const lineContext = inject<LineContext>(LineContextKey)!

const project = useProject()

/*
 * Rendu spécifique aux plans :
 *
 * - BUS
 * - BRT / BHNS
 * - NOCTILIEN
 * - CABLE
 * - VELO
 * - BOAT
 *
 * Tous ces modes utilisent le même langage
 * graphique pour les arrêts.
 *
 * Tous les autres modes conservent
 * exactement le rendu CLU classique.
 */
const isBusMode = computed(() =>
  project.line.mode === 'BUS'
  || project.line.mode === 'BRT'
  || project.line.mode === 'NOCTILIEN'
  || project.line.mode === 'CABLE'
  || project.line.mode === 'VELO'
  || project.line.mode === 'BOAT',
)

/*
 * Rendu spécifique au Tram.
 *
 * Il reste volontairement séparé du rendu Bus
 * afin de pouvoir reproduire son propre langage
 * graphique sans modifier les autres modes.
 */
const isTramMode = computed(() =>
  (['TRAM','TRAM_TRAIN','FUNICULAR'].includes(project.line.mode)),
)

const isHeavyRailMode = computed(() => ['RER','TRAIN','TRAIN_RER'].includes(project.line.mode))
const isMetroMode = computed(() => ['METRO','VAL'].includes(project.line.mode))

const railSize = computed(() => (Number(lineContext.lineThickness.value)||1.5)+'em')
const dotColor = computed(() => {
  if (lineContext.dotsColorPolicy.value === 'WHITE') {
    return 'white'
  }

  return color
})

/*
 * =========================================================
 * ARRÊT COMMUN MULTI-LIGNES
 * =========================================================
 *
 * Branch.vue expose sur le wrapper de l'arrêt :
 *
 * --shared-line-top
 * --shared-line-bottom
 * --shared-line-span
 *
 * Ces valeurs suivent l'écart réel entre les rails.
 *
 * StopDot ne duplique donc jamais le point :
 * un arrêt partagé devient UNE SEULE capsule verticale
 * qui traverse exactement toutes les lignes sélectionnées.
 *
 * L'option "Arrêt vertical" historique reste indépendante :
 * elle conserve son rendu CLU classique lorsqu'il ne
 * s'agit pas d'un arrêt partagé.
 */
const sharedMarkerExtra = '.9em'
</script>

<template>
  <div
    class="dot-wrapper flex items-center justify-center relative"
    :class="{
      vertical,
      shared,
      'bus-mode': isBusMode,
      'tram-mode': isTramMode,
      'metro-mode': isMetroMode,
      'heavy-rail-mode': isHeavyRailMode,
      'rer-mode': ['RER','TRAIN_RER'].includes(project.line.mode),
      'transilien-mode': project.line.mode === 'TRAIN',
    }"
  >
    <!--
      Arrêt partagé multi-lignes :
      un seul marqueur traverse les rails concernés.
    -->
    <div
      v-if="shared"
      class="absolute shared-stop dynamic-part"
      :class="{
        terminus,
        connection: connection || closed,
        future,
      }"
    >
      <div class="shared-stop-dot shared-stop-dot-top" />
      <div class="shared-stop-dot shared-stop-dot-bottom" />
    </div>

    <div
      v-else-if="!vertical"
      class="absolute dot dynamic-part"
      :class="{
        terminus,
        connection: connection || closed,
        future,
      }"
    />

    <div
      v-else
      class="absolute vertical-stop dynamic-part"
      :class="{
        terminus,
        connection: connection || closed,
        future,
      }"
    >
      <div class="vertical-stop-dot vertical-stop-dot-top" />
      <div class="vertical-stop-dot vertical-stop-dot-bottom" />
    </div>

    <img
      v-if="closed"
      class="absolute closed"
      src="~/assets/svg/closed.svg"
    >
  </div>
</template>

<style scoped lang="scss">
.dot-wrapper {
  width: 1em;
  height: 1em;
  flex: 0 0 1em;
  box-sizing: border-box;

  &.vertical {
    overflow: visible;
  }
}

/*
 * =========================================================
 * RENDU CLU CLASSIQUE
 * =========================================================
 */

.dot {
  /*
   * ARRÊT CLASSIQUE
   *
   * Le marqueur est explicitement centré sur le point logique
   * de l'arrêt. Sa taille reste indépendante de l'épaisseur
   * du trait : le cercle dépasse donc proprement de la ligne,
   * tout en conservant exactement le même centre vertical.
   */
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);

  box-sizing: border-box;
  width: 1.125em;
  height: 1.125em;
  aspect-ratio: 1;
  border-radius: 50%;

  background-color: v-bind(dotColor);
  border: calc(2em / 16) solid v-bind(color);

  transition:
    filter .2s ease,
    opacity .2s ease,
    width .2s ease,
    height .2s ease,
    background-color .2s ease,
    border-color .2s ease,
    border-width .2s ease,
    box-shadow .2s ease;

  &:hover {
    filter: brightness(.5);
  }

  &.connection {
    background-color: white;
    border: calc(2em / 16) solid black;
  }

  &.terminus {
    background-color: v-bind(color);
    border: calc(2em / 16) solid black;
    box-shadow: inset 0 0 0 calc(3em / 16) white;
  }

  &.future {
    background-color: white;
    border: calc(2em / 16) dashed v-bind(color);
    box-shadow: none;
    opacity: .65;
  }

  &.future.connection {
    background-color: white;
    border: calc(2em / 16) dashed black;
  }

  &.future.terminus {
    background-color: white;
    border: calc(2em / 16) dashed v-bind(color);
    box-shadow: none;
  }
}

/*
 * =========================================================
 * ARRÊT COMMUN MULTI-LIGNES
 * =========================================================
 *
 * Une seule capsule, dimensionnée avec l'écart réel calculé
 * dans Branch.vue. Elle traverse les rails sans créer deux
 * cercles superposés.
 */
.shared-stop {
  top: 50%;
  left: 50%;

  transform:
    translate(-50%, -50%);

  width: 1.125em;

  height:
    calc(
      var(--shared-line-span, 0px)
      + v-bind(sharedMarkerExtra)
    );

  min-height: 1.125em;

  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: space-between;

  padding:
    .22em
    0;

  box-sizing: border-box;

  background-color: white;

  border:
    calc(2em / 16)
    solid
    black;

  border-radius: .5625em;

  z-index: 2;

  transition:
    filter .2s ease,
    opacity .2s ease,
    height .2s ease,
    border-color .2s ease,
    border-width .2s ease,
    background-color .2s ease;

  &:hover {
    filter: brightness(.5);
  }

  &.future {
    border:
      calc(2em / 16)
      dashed
      v-bind(color);

    opacity: .65;
  }

  &.connection {
    border-color: black;
  }

  &.future.connection {
    border-color: black;
    border-style: dashed;
  }

  &.terminus {
    border-color: black;
  }

  &.future.terminus {
    border-color: v-bind(color);
    border-style: dashed;
  }
}

.shared-stop-dot {
  width: .3em;
  height: .3em;

  flex-shrink: 0;

  border-radius: 50%;

  background-color:
    v-bind(color);

  transition:
    opacity .2s ease,
    background-color .2s ease;
}

.shared-stop.future {
  .shared-stop-dot {
    opacity: .65;
  }
}

/*
 * =========================================================
 * ARRÊT VERTICAL CLU CLASSIQUE
 * =========================================================
 */

.vertical-stop {
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);

  width: 1.125em;
  height: 1.75em;

  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: space-between;

  padding-top: .22em;
  padding-bottom: .22em;

  background-color: white;

  border:
    calc(2em / 16)
    solid
    black;

  border-radius: .5625em;

  box-sizing: border-box;

  transition:
    filter .2s ease,
    opacity .2s ease,
    width .2s ease,
    height .2s ease,
    border-color .2s ease,
    border-width .2s ease,
    background-color .2s ease;

  &:hover {
    filter: brightness(.5);
  }

  &.future {
    border:
      calc(2em / 16)
      dashed
      v-bind(color);

    opacity: .65;
  }
}

.vertical-stop-dot {
  width: .3em;
  height: .3em;

  flex-shrink: 0;

  border-radius: 50%;

  background-color: v-bind(color);

  transition:
    width .2s ease,
    height .2s ease,
    background-color .2s ease;
}

.vertical-stop.future {
  .vertical-stop-dot {
    opacity: .65;
  }
}

.vertical-stop.connection {
  border-color: black;
}

.vertical-stop.future.connection {
  border-color: black;
  border-style: dashed;
}

.vertical-stop.terminus {
  border-color: black;
}

.vertical-stop.future.terminus {
  border-color: v-bind(color);
  border-style: dashed;
}

/*
 * =========================================================
 * BUS / BRT / NOCTILIEN / CABLE / VELO / BOAT
 * =========================================================
 *
 * Petits points blancs cerclés de noir
 * directement posés sur la ligne.
 *
 * La couleur de la ligne reste l'élément
 * graphique principal.
 */

.dot-wrapper.bus-mode {
  .dot {
    width: .68em;
    height: .68em;

    background-color: white;

    border:
      .115em
      solid
      #222;

    box-shadow: none;

    opacity: 1;
  }

  .dot.connection {
    width: .76em;
    height: .76em;

    background-color: white;

    border:
      .12em
      solid
      #222;

    box-shadow: none;
  }

  .dot.terminus {
    width: .92em;
    height: .92em;

    background:
      radial-gradient(
        circle at center,
        #222 0,
        #222 .17em,
        white .18em,
        white 100%
      );

    border:
      .125em
      solid
      #222;

    box-shadow: none;
  }

  .dot.terminus.connection {
    width: .92em;
    height: .92em;

    background:
      radial-gradient(
        circle at center,
        #222 0,
        #222 .17em,
        white .18em,
        white 100%
      );

    border:
      .125em
      solid
      #222;

    box-shadow: none;
  }

  .dot.future {
    width: .68em;
    height: .68em;

    background-color: white;

    border:
      .115em
      dashed
      v-bind(color);

    box-shadow: none;

    opacity: .65;
  }

  .dot.future.connection {
    width: .76em;
    height: .76em;

    background-color: white;

    border:
      .12em
      dashed
      #222;

    box-shadow: none;

    opacity: .65;
  }

  .dot.future.terminus {
    width: .92em;
    height: .92em;

    background:
      radial-gradient(
        circle at center,
        rgb(34 34 34 / .65) 0,
        rgb(34 34 34 / .65) .17em,
        white .18em,
        white 100%
      );

    border:
      .125em
      dashed
      v-bind(color);

    box-shadow: none;

    opacity: .65;
  }

  /*
   * Un arrêt commun multi-lignes reste un marqueur commun :
   * le langage Bus ne doit pas le réduire à un petit point.
   */
  .shared-stop {
    width: .88em;

    border-width: .115em;
    border-color: #222;

    border-radius: .44em;
  }

  .shared-stop-dot {
    width: .22em;
    height: .22em;

    background-color: #222;
  }

  /*
   * =======================================================
   * CAPSULE VERTICALE
   * =======================================================
   */

  .vertical-stop {
    width: .88em;
    height: 1.48em;

    padding-top: .19em;
    padding-bottom: .19em;

    background-color: white;

    border:
      .115em
      solid
      #222;

    border-radius: .44em;
  }

  .vertical-stop-dot {
    width: .22em;
    height: .22em;

    background-color: #222;
  }

  .vertical-stop.connection {
    width: .94em;

    border-color: #222;
    border-width: .12em;
  }

  .vertical-stop.terminus {
    width: .94em;

    border-color: #222;
    border-width: .125em;
  }

  .vertical-stop.future {
    border:
      .105em
      dashed
      v-bind(color);

    opacity: .65;
  }

  .vertical-stop.future.connection {
    border-color: #222;
    border-style: dashed;
  }

  .vertical-stop.future.terminus {
    border-color: v-bind(color);
    border-style: dashed;
  }
}

/*
 * =========================================================
 * TRAMWAY
 * =========================================================
 *
 * Le Tram possède son propre rendu.
 *
 * - ligne plus fine gérée dans Branch.vue ;
 * - petits arrêts blancs cerclés de noir ;
 * - correspondances légèrement renforcées ;
 * - terminus plus grands avec double anneau.
 */

.dot-wrapper.tram-mode {
  /*
   * Arrêt Tram classique.
   */
  .dot {
    width: .49em;
    height: .49em;

    background-color: white;

    border:
      .095em
      solid
      #222;

    box-shadow: none;

    opacity: 1;
  }

  /*
   * Arrêt avec correspondance.
   */
  .dot.connection {
    width: .59em;
    height: .59em;

    background-color: white;

    border:
      .105em
      solid
      #222;

    box-shadow: none;
  }

  /*
   * Terminus Tram.
   *
   * Le cercle est plus important que celui
   * d'un arrêt classique et possède un
   * deuxième anneau intérieur.
   */
  .dot.terminus {
    width: .78em;
    height: .78em;

    background-color: white;

    border:
      .12em
      solid
      #222;

    box-shadow:
      inset 0 0 0 .10em white,
      inset 0 0 0 .19em #222;
  }

  .dot.terminus.connection {
    width: .78em;
    height: .78em;

    background-color: white;

    border:
      .12em
      solid
      #222;

    box-shadow:
      inset 0 0 0 .10em white,
      inset 0 0 0 .19em #222;
  }

  /*
   * Arrêt futur.
   */
  .dot.future {
    width: .49em;
    height: .49em;

    background-color: white;

    border:
      .095em
      dashed
      v-bind(color);

    box-shadow: none;

    opacity: .65;
  }

  /*
   * Arrêt futur avec correspondance.
   */
  .dot.future.connection {
    width: .59em;
    height: .59em;

    background-color: white;

    border:
      .105em
      dashed
      #222;

    box-shadow: none;

    opacity: .65;
  }

  /*
   * Terminus futur.
   */
  .dot.future.terminus {
    width: .78em;
    height: .78em;

    background-color: white;

    border:
      .12em
      dashed
      v-bind(color);

    box-shadow: none;

    opacity: .65;
  }

  /*
   * Un arrêt commun multi-lignes Tram reste une capsule
   * unique traversant les rails concernés.
   */
  .shared-stop {
    width: .72em;

    border-width: .095em;
    border-color: #222;

    border-radius: .36em;
  }

  .shared-stop-dot {
    width: .17em;
    height: .17em;

    background-color: #222;
  }

  /*
   * =======================================================
   * SEGMENT VERTICAL TRAM
   * =======================================================
   */

  .vertical-stop {
    width: .72em;
    height: 1.25em;

    padding-top: .16em;
    padding-bottom: .16em;

    background-color: white;

    border:
      .095em
      solid
      #222;

    border-radius: .36em;

    box-shadow: none;
  }

  .vertical-stop-dot {
    width: .17em;
    height: .17em;

    background-color: #222;
  }

  .vertical-stop.connection {
    width: .78em;

    border-color: #222;
    border-width: .105em;
  }

  .vertical-stop.terminus {
    width: .82em;

    border-color: #222;
    border-width: .12em;
  }

  .vertical-stop.future {
    border:
      .095em
      dashed
      v-bind(color);

    opacity: .65;
  }

  .vertical-stop.future.connection {
    border-color: #222;
    border-style: dashed;
  }

  .vertical-stop.future.terminus {
    border-color: v-bind(color);
    border-style: dashed;
  }
}

/* Regular metro stops: compact, circular marks centred on the rail.
 * Shared and vertical stops retain their capsule semantics. */
.dot-wrapper.metro-mode .dot {
  box-sizing: border-box;
  width: .96em;
  height: .96em;
  min-width: .96em;
  min-height: .96em;
  aspect-ratio: 1;
  border-radius: 50%;
  border-width: .10em;
  &.connection, &.terminus {
    width: 1.12em;
    height: 1.12em;
    min-width: 1.12em;
    min-height: 1.12em;
    border-width: .12em;
  }
  &.terminus:not(.future) {
    box-shadow: inset 0 0 0 .13em white;
  }
}

/* Circular railway station rings extend evenly beyond both sides of the rail. */
.dot-wrapper.heavy-rail-mode .dot {
  --station-diameter: clamp(1.125em, calc(v-bind(railSize) + .16em), 2.25em);
  width:var(--station-diameter);
  height:var(--station-diameter);
  aspect-ratio:1;
  background: white;
  border: .115em solid #151515;
  border-radius: 50%;
  box-shadow: none;
  &.terminus { background: v-bind(color); box-shadow: inset 0 0 0 .135em white; }
  &.future { background:white; border-style:dashed; border-color:v-bind(color); box-shadow:none; }
  &.future.connection {border-color:#20242a}
}
/* Ordinary railway stops use their own line conventions. Transfer and
 * terminal markers retain the distinct dark outline. */
.dot-wrapper.rer-mode .dot:not(.terminus):not(.connection):not(.future) {
  background:white;
  /* RER ordinary stations sit entirely within the coloured band. The outer
     marker is smaller than the rail, leaving a visible margin on both sides. */
  width:calc(v-bind(railSize) * .80);
  height:calc(v-bind(railSize) * .80);
  min-width:0;
  min-height:0;
  border-width:min(.10em,calc(v-bind(railSize) * .10));
  border-color:var(--line-identity-change-color,v-bind(color));
}
.dot-wrapper.transilien-mode .dot:not(.terminus):not(.connection):not(.future) {
  background:white;
  border-color:var(--line-identity-change-color,v-bind(color));
}
.closed {
  display: flex;
  width: 1em;
  height: 1em;
  flex: 0 0 1em;
  box-sizing: border-box;
  scale: 1.375;
  object-fit: cover;
  pointer-events: none;
}

/* Keep the logical anchor and the visible station concentric in all workspaces. */
.dot-wrapper > .dot {position:absolute;inset:50% auto auto 50%;transform:translate(-50%,-50%)}
.dot-wrapper.metro-mode .dot:not(.terminus):not(.connection):not(.future) {
  width:.87em;height:.87em;min-width:0;min-height:0;
}
.dot-wrapper:not(.heavy-rail-mode) .dot:not(.terminus):not(.connection):not(.future) {
  background:var(--line-identity-change-color,v-bind(color)); border-color:var(--line-identity-change-color,v-bind(color));box-shadow:none;
}
.dot-wrapper.tram-mode .dot:not(.terminus):not(.connection){width:.82em;height:.82em;border-width:.095em}
.dot-wrapper.tram-mode .dot.connection:not(.terminus){width:.82em;height:.82em}
.dot-wrapper.bus-mode .dot:not(.terminus):not(.connection):not(.future) { width:.84em;height:.84em }
/* Every circular stop has the same external diameter in its mode, even
 * when it has a transfer outline, terminal ring or future dashed outline.
 * The ordinary stops' validated fill and diameter remain unchanged.
 * Shared and vertical capsules are independent of this rule. */
.dot-wrapper.metro-mode .dot:is(.connection,.terminus,.future,.terminus.connection,.future.connection,.future.terminus) {width:.87em;height:.87em;min-width:0;min-height:0}
.dot-wrapper.rer-mode .dot:is(.connection,.terminus,.future,.terminus.connection,.future.connection,.future.terminus) {width:calc(v-bind(railSize) * .80);height:calc(v-bind(railSize) * .80);min-width:0;min-height:0;border-width:min(.10em,calc(v-bind(railSize) * .10))}
.dot-wrapper.bus-mode .dot:is(.connection,.terminus,.future,.terminus.connection,.future.connection,.future.terminus) {width:.84em;height:.84em;min-width:0;min-height:0}
.dot-wrapper.tram-mode .dot:is(.connection,.terminus,.future,.terminus.connection,.future.connection,.future.terminus) {width:.82em;height:.82em;min-width:0;min-height:0}
</style>
