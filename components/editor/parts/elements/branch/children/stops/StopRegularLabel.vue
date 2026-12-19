<script setup lang="ts">
import { stopNameAngle, labelFootprint } from '~/core/schematic/visual-options'
import { computed, inject, watch } from 'vue'
import { useProject } from '~/stores/useProject'
import { StopContextKey } from '~/utils/symbols'
import { goesBelowLine } from '~/utils/text'

type TramStyle =
  | 'ANGLED'
  | 'HORIZONTAL'

const {
  value,
  preventSubtitleOverlapping,
  subtitle = '',
  interestPoint = false,
  accessible = 'undefined',
  reverse = false,
  future = false,
  terminus = false,
  nameStyle,
} = defineProps<{
  value: string
  preventSubtitleOverlapping: boolean
  placeName: string | null
  subtitle?: string | null
  accessible?: boolean | 'undefined' | undefined
  interestPoint?: boolean
  reverse?: boolean
  future?: boolean
  terminus?: boolean
  nameStyle?: StopNameStyle
}>()

const stopContext = inject<StopContext>(StopContextKey)!

const project = useProject()

const isTramMode = computed(() =>
  (['TRAM','TRAM_TRAIN','FUNICULAR'].includes(project.line.mode)),
)

const tramStyle = computed<TramStyle>(() =>
  (
    project.line as Line & {
      tramStyle?: TramStyle
    }
  ).tramStyle
  ?? 'ANGLED',
)

const isTramHorizontal = computed(() =>
  isTramMode.value
  && stopNameAngle(project.line) === 0,
)

const isTramAngled = computed(() =>
  isTramMode.value
  && stopNameAngle(project.line) !== 0,
)

const valueParts = computed(() =>
  value
    .split('\n')
    .filter(part => part.trim() !== ''),
)

const isMultiline = computed(() =>
  valueParts.value.length > 1,
)

const hasSubtitle = computed(() =>
  Boolean(subtitle?.trim()),
)

const shift = computed(() => {
  if (valueParts.value.length === 0) {
    return false
  }

  return (
    goesBelowLine(
      valueParts.value[valueParts.value.length - 1],
    )
    && preventSubtitleOverlapping
  )
})

watch(
  [
    shift,
    () => interestPoint,
    () => subtitle,
    isTramMode,
  ],
  ([
    _shift,
    _interestPoint,
    _subtitle,
    _isTramMode,
  ]) => {
    if (_isTramMode) {
      stopContext.margins.rightMargin.subtitle = '0em'
      return
    }

    let margin = 1

    if (_shift) {
      margin += 0.25
    }

    if (_interestPoint) {
      margin += 0.5
    }

    if (_subtitle) {
      stopContext.margins.rightMargin.subtitle =
        `${margin}em`
    }
    else {
      stopContext.margins.rightMargin.subtitle =
        '0em'
    }
  },
  { immediate: true },
)
</script>

<template>
  <div
    class="regular-label"
    :class="{
      reverse,
      future,
      'tram-mode': isTramMode,
      'tram-horizontal': isTramHorizontal,
      'tram-angled': isTramAngled,
      'tram-multiline': isMultiline,
      'tram-has-subtitle': isTramMode && hasSubtitle,
      'tram-interest-subtitle': isTramAngled && hasSubtitle && interestPoint,
      'is-terminus': terminus,
      'opacity-50 export-hide': valueParts.length === 0,
    }"
  >
    <!--
      ======================================================
      TRAMWAY
      ======================================================
    -->
    <div
      v-if="isTramMode && valueParts.length > 0"
      class="tram-label-wrapper"
    >
      <TiltedText
        :reverse="reverse"
      >
        <div class="tram-title-holder">
          <div
            v-for="(part, index) in valueParts"
            :key="`${part}-${index}`"
            class="tram-title-line"
          >
            <TitleLabel
              :value="part"
              :name-style="nameStyle"
              :terminus="terminus"
            />

            <Wheelchair
              v-if="
                index === valueParts.length - 1
                  && accessible !== 'undefined'
              "
              class="tram-wheelchair"
              :off="!accessible"
            />
          </div>

          <div
            v-if="subtitle"
            class="tram-subtitle"
            :class="{
              'interest-point': interestPoint,
            }"
          >
            <StopSubtitle
              :interest-point="interestPoint"
              :value="subtitle"
            />
          </div>
        </div>
      </TiltedText>
    </div>

    <!--
      ======================================================
      RENDU CLASSIQUE
      ======================================================
    -->
    <div
      v-else
      class="flex gap-1em"
    >
      <TiltedText
        v-for="(part, index) in valueParts"
        :key="`${part}-${index}`"
        :reverse="reverse"
      >
        <div class="title-holder">
          <TitleLabel
            :value="part"
            :name-style="nameStyle"
            :terminus="terminus"
          />

          <Wheelchair
            v-if="
              index === valueParts.length - 1
                && accessible !== 'undefined'
            "
            :off="!accessible"
          />
        </div>
      </TiltedText>

      <TiltedText
        v-if="valueParts.length === 0"
        :reverse="reverse"
      >
        <TitleLabel
          :value="$t('ui.map_editor.toolbox.untitled_stop')"
          :name-style="nameStyle"
          :terminus="terminus"
        />
      </TiltedText>
    </div>

    <!--
      ======================================================
      SOUS-TITRE CLASSIQUE
      ======================================================
    -->
    <div
      v-if="!isTramMode && subtitle"
      class="subtitle-holder"
      :class="{
        'interest-point': interestPoint,
        shift,
      }"
    >
      <TiltedText :reverse="reverse">
        <StopSubtitle
          :interest-point="interestPoint"
          :value="subtitle"
        />
      </TiltedText>
    </div>
  </div>
</template>

<style scoped lang="scss">
.regular-label {
  position: relative;

  display: flex;
  flex-direction: row;
  align-items: end;
  justify-content: center;

  min-width: 1em;
  height: 0;

  transition:
    opacity .2s ease,
    filter .2s ease;

  &.future {
    opacity: .55;
  }
}

/*
 * =========================================================
 * RENDU CLASSIQUE
 * =========================================================
 */

.title-holder {
  display: flex;
  flex-direction: row;
  align-items: center;

  gap: .25em;

  .reverse & {
    flex-direction: row-reverse;
  }
}

/*
 * =========================================================
 * TRAMWAY
 * =========================================================
 */

.tram-label-wrapper {
  display: flex;

  width: 0;

  justify-content: center;
  align-items: flex-end;
}

.tram-title-holder {
  display: flex;
  flex-direction: column;

  align-items: center;
  justify-content: flex-end;

  width: max-content;

  gap: .08em;
  position: relative;
}

.tram-title-line {
  display: flex;
  flex-direction: row;

  align-items: center;
  justify-content: center;

  width: max-content;

  gap: .25em;
}

/*
 * =========================================================
 * PMR TRAMWAY
 * =========================================================
 */

.tram-wheelchair {
  position: relative;

  top: -.06em;

  flex-shrink: 0;
}

/*
 * =========================================================
 * SOUS-TITRE TRAMWAY
 * =========================================================
 */

.tram-subtitle {
  display: flex;

  width: max-content;

  align-items: center;
  justify-content: center;

  margin-top: .12em;

  line-height: 1;
}

/*
 * =========================================================
 * TRAMWAY HORIZONTAL — UNE LIGNE
 * =========================================================
 */

.regular-label.tram-horizontal {
  width: max-content;
  min-width: max-content;

  .tram-label-wrapper {
    width: max-content;
    min-width: max-content;

    // Le parent n'a pas de hauteur propre (TiltedText mesure 0px).
    // Un décalage fixe le ferait varier avec le nombre de lignes.
    transform: none;
  }

  .tram-title-holder {
    align-items: center;
    gap: .08em;

    // L'ensemble titre + sous-titre se termine à distance fixe du rail.
    // Sa hauteur est réellement mesurée : un retour à la ligne fait
    // monter le titre plutôt que descendre « Parc des Expositions ».
    transform: translateY(calc(-100% - .40em));
  }

  .tram-title-line {
    justify-content: center;
  }

  .tram-subtitle {
    // Reste dans le flux de la colonne : la hauteur du cartouche marron
    // et celle d'un éventuel sous-titre multiligne comptent vraiment.
    position: static;
    transform: none;
    display: flex;
    width: max-content;
    max-width: none;
    align-items: center;
    justify-content: center;
    margin-top: .10em;
    line-height: 1.08;
    opacity: 1;

    :deep(.subtitle) {
      font-size: .60em;
      font-weight: 700;
      letter-spacing: .006em;
    }

    &.interest-point {
      // L'encart marron doit commencer APRES les lettres du nom
      // (les glyphes dépassent légèrement leur boîte dans Typography).
      margin-top: .40em;

      :deep(.subtitle) {
        font-size: 1em;
      }

      :deep(.subtitle .name) {
        // Taille intermédiaire : lisible, mais plus petite que le nom de station.
        font-size: .72em;
        line-height: 1.06;
      }
    }
  }

  .tram-wheelchair {
    top: -.06em;
  }
}

/* Sur une voie épaisse, .40em du centre du point ne suffit pas : le bas
 * du cartouche arrive presque au bord du rail. Avec un sous-titre, on
 * laisse un dégagement réel entre son bord inférieur et la voie. Le
 * transform -100% prend en compte la hauteur entière du bloc, donc le
 * retour à la ligne remonte le titre plutôt que de descendre le sous-titre.
 * Les arrêts sans sous-titre restent STRICTEMENT à leur place. */
.regular-label.tram-horizontal.tram-has-subtitle {
  .tram-title-holder {
    transform: translateY(calc(-100% - .36em));
  }
}

/* En sens inverse, les noms restent sous la voie. */
.regular-label.tram-horizontal.reverse {
  .tram-title-holder {
    transform: translateY(.40em);
  }
  &.tram-has-subtitle .tram-title-holder {
    transform: translateY(.36em);
  }
}

/* Les terminus Tram horizontaux ont besoin d'un sous-titre collé au nom
 * (par ex. "Pont du Garigliano") tout en gardant un léger dégagement
 * avec la voie. */
.regular-label.tram-horizontal.tram-has-subtitle.is-terminus {
  .tram-title-holder {
    gap: .05em;
    transform: translateY(calc(-100% - .52em));
  }

  .tram-subtitle {
    margin-top: .04em;
  }
}

.regular-label.tram-horizontal.reverse.tram-has-subtitle.is-terminus {
  .tram-title-holder {
    transform: translateY(.52em);
  }
}

/*
 * =========================================================
 * TRAMWAY HORIZONTAL — PLUSIEURS LIGNES
 * =========================================================
 *
 * Ici on ne déplace plus artificiellement
 * uniquement la seconde ligne.
 *
 * Chaque ligne possède désormais une vraie hauteur.
 *
 * Le navigateur réserve donc réellement :
 *
 * Couilly–Saint-Germain
 *
 * Quincy
 *
 * au lieu de laisser leurs boîtes se chevaucher.
 */

.regular-label.tram-horizontal.tram-multiline {
  /* La hauteur du titre multiligne est incluse dans le transform -100 %.
   * On ne rajoute donc plus de translation verticale spécifique ici. */

  .tram-title-holder {
    gap: .10em;
  }

  /*
   * C'est la correction principale.
   *
   * Chaque ligne possède une vraie hauteur minimale,
   * au lieu de dépendre uniquement de la hauteur
   * interne de Typography / TitleLabel.
   */
  .tram-title-line {
    min-height: 1.12em;

    line-height: 1.12em;

    align-items: center;
  }

  /*
   * La première ligne reste naturelle.
   */
  .tram-title-line:first-child {
    margin-bottom: 0;
  }

  /*
   * Les lignes suivantes ont une petite respiration
   * supplémentaire.
   */
  .tram-title-line + .tram-title-line {
    margin-top: .04em;
  }

  .tram-subtitle {
    margin-top: .06em;
  }
}

/*
 * =========================================================
 * TRAMWAY INCLINÉ — ARRÊTS ORDINAIRES
 * =========================================================
 *
 * Les noms et leurs sous-titres forment un seul bloc tourné autour
 * de la base du point (TiltedText). Avec l'ancien translateY(+.20em),
 * leur bas touchait / traversait la voie alors que les terminus
 * étaient correctement dégagés par leur propre ancrage.
 *
 * On corrige seulement les libellés ordinaires : ni les terminus,
 * ni le mode horizontal, ni la géométrie de la ligne ne changent.
 */
.regular-label.tram-angled {
  .tram-label-wrapper {
    width: 0;

    // Garde un dégagement visible avec le cercle et le rail.
    // Le déplacement s'applique au bloc COMPLET, et non au seul titre.
    transform: translateY(-.52em);
  }

  .tram-title-holder {
    align-items: flex-start;
    gap: .08em;
  }

  .tram-title-line {
    justify-content: flex-start;
    min-height: 1.14em;
    line-height: 1.14;
  }

  .tram-subtitle {
    // Le sous-titre reste directement SOUS son nom, sans glisser
    // jusqu'au rail lors de la rotation du bloc.
    justify-content: flex-start;
    align-items: flex-start;
    margin-top: .10em;
    line-height: 1.06;
    opacity: .86;

    // SubtitleLabel fixe lui-même .5em. Le surcharger directement
    // évite un texte deux fois réduit et donc illisible à l'export.
    :deep(.subtitle) {
      font-size: .68em;
      font-weight: 600;
      letter-spacing: .005em;
      line-height: 1.06;
    }

    // Le libellé des points d'intérêt imbrique une autre réduction
    // de police (.name à .5em) : on la neutralise pour ce seul rendu.
    &.interest-point {
      :deep(.subtitle) {
        font-size: 1em;
      }
      :deep(.subtitle .name) {
        font-size: .68em;
        line-height: 1.06;
      }
    }
  }

  .tram-wheelchair {
    top: -.06em;
  }
}

/* Tram incliné : le titre et le sous-titre sont dans le même bloc
 * tourné autour de l'ancre du point. Le bas du sous-titre se retrouve
 * autrement SUR le rail. Le déplacement ci-dessous dégage son bas
 * (y compris si preventSubtitleOverlapping est désactivé) sans
 * toucher aux libellés dépourvus de sous-titre ni aux terminus. */
.regular-label.tram-angled:not(.reverse):not(.is-terminus).tram-has-subtitle {
  .tram-label-wrapper {
    transform: translateY(-.74em);
  }

  .tram-subtitle {
    margin-top: .18em;
  }
}

/* Le cartouche de point d'intérêt a un fond et un padding : il doit
 * conserver un espace blanc plus grand au-dessus de la voie. */
.regular-label.tram-angled:not(.reverse):not(.is-terminus).tram-interest-subtitle {
  .tram-label-wrapper {
    transform: translateY(-.90em);
  }

  // Le fond marron possède un padding propre : espacer le cartouche
  // des glyphes du nom évite tout contact après la rotation de -30°.
  .tram-subtitle.interest-point {
    margin-top: .32em;
    opacity: 1;
  }
}

/* Les noms inversés se lisent SOUS le rail : dégagement symétrique.
 * La règle est ici explicite pour éviter qu'un nom inversé soit
 * repoussé vers l'intérieur de la voie. */
.regular-label.tram-angled.reverse {
  .tram-label-wrapper {
    transform: translateY(.52em);
  }
}
.regular-label.tram-angled.reverse.tram-has-subtitle {
  .tram-label-wrapper {
    transform: translateY(.92em);
  }
}

/*
 * =========================================================
 * ARRÊT INVERSÉ
 * =========================================================
 */

.regular-label.tram-mode.reverse {
  .tram-title-holder {
    flex-direction: column;
  }

  .tram-title-line {
    flex-direction: row-reverse;
  }
}

/*
 * =========================================================
 * SOUS-TITRE CLASSIQUE
 * =========================================================
 */

.subtitle-holder {
  --initial: 0em;
  --interest-point: 0em;
  --shift: 0em;

  transform:
    translate(
      calc(
        var(--initial)
        + var(--interest-point)
        + var(--shift)
      ),
      -.125em
    );

  width: 0;

  .reverse & {
    --initial: 0.5625em;

    transform:
      translate(
        calc(
          var(--initial)
          + var(--interest-point)
          + var(--shift)
        ),
        .25em
      );
  }

  &.shift {
    --shift: .25em;
  }

  &.interest-point {
    --interest-point: .5em;

    .reverse & {
      --interest-point: 0em;
    }
  }
}
</style>