<script setup lang="ts">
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
  && tramStyle.value === 'HORIZONTAL',
)

const isTramAngled = computed(() =>
  isTramMode.value
  && tramStyle.value === 'ANGLED',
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
    margin-top: .18em;
    line-height: 1.08;
    opacity: 1;

    :deep(.subtitle) {
      font-size: .62em;
      font-weight: 700;
      letter-spacing: .006em;
    }

    &.interest-point {
      :deep(.subtitle) {
        font-size: 1em;
      }

      :deep(.subtitle .name) {
        font-size: .88em;
        line-height: 1.06;
      }
    }
  }

  .tram-wheelchair {
    top: -.06em;
  }
}

/* Aucun décalage supplémentaire selon la présence d'un sous-titre :
 * le bloc s'ancre sur sa hauteur effective, pas sur un nombre fixe de em. */

/* En sens inverse, les noms restent sous la voie. */
.regular-label.tram-horizontal.reverse {
  .tram-title-holder {
    transform: translateY(.40em);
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
    gap: .12em;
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
    margin-top: .06em;
  }
}

/*
 * =========================================================
 * TRAMWAY INCLINÉ
 * =========================================================
 */

.regular-label.tram-angled {
  .tram-label-wrapper {
    width: 0;

    // Abaisse le nom incliné vers le point sans rapprocher les correspondances.
    // Ce réglage ne touche ni les noms horizontaux ni les autres modes.
    transform:
      translateY(.20em);
  }

  .tram-title-holder {
    align-items: flex-start;

    gap: .14em;
  }

  .tram-title-line {
    justify-content: flex-start;

    /*
     * Une petite hauteur réelle aide aussi
     * les noms inclinés multilignes.
     */
    min-height: 1.22em;
    line-height: 1.22;
  }

  .tram-subtitle {
    justify-content: flex-start;

    margin-top: .13em;

    opacity: .72;

    :deep(.subtitle) {
      font-size: .43em;
      font-weight: 600;
      letter-spacing: .012em;
    }
  }

  /*
   * Le PMR incliné reste comme validé.
   */
  .tram-wheelchair {
    top: -.06em;
  }
}

/*
 * =========================================================
 * TRAMWAY INCLINÉ — DÉGAGEMENT DU SOUS-TITRE
 * =========================================================
 *
 * TiltedText ancre le bloc par son bord inférieur. Quand le
 * sous-titre fait partie du même bloc, il devient donc l'élément
 * le plus proche du point d'arrêt. Sur un nom long comme
 * « Crécy-la-Chapelle », le sous-titre pouvait pratiquement toucher
 * le cercle de station.
 *
 * On réserve ici un espace transparent ENTRE le sous-titre et
 * l'ancre du point. Le cartouche entier est ainsi repoussé sans
 * modifier l'angle, la largeur du nom ni la géométrie de la ligne.
 */
.regular-label.tram-angled.tram-has-subtitle {
  /*
   * Le wrapper est la vraie ancre de TiltedText. Le déplacer produit
   * donc un écart VISUEL réel avec le point, contrairement au simple
   * padding interne qui pouvait rester presque invisible après rotation.
   */
  .tram-label-wrapper {
    transform:
      translateY(-.20em);
  }

  .tram-subtitle {
    margin-top: .16em;
  }

  &.reverse {
    .tram-label-wrapper {
      transform:
        translateY(.30em);
    }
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