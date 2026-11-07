<script setup lang="ts">
import { useEventBus } from '@vueuse/core'
import { storeToRefs } from 'pinia'
import { computed, nextTick, onBeforeUnmount, onMounted, provide, ref, watch } from 'vue'
import useExportMap from '~/composables/useExportMap'
import useCluPreviewMode from '~/composables/useCluPreviewMode'
import { useProjectVersionCheck } from '~/composables/useProjectVersionCheck'
import useVersion from '~/composables/useVersion'
import { useProject } from '~/stores/useProject'
import { ExportSignal, LineContextKey } from '~/utils/symbols'
import { clampEditorViewZoom } from '~/utils/editorViewportZoom'

const { version, line } = storeToRefs(useProject())
const exportMap = useExportMap()
const exportSignal = useEventBus(ExportSignal)
const { projectMinimumVersion } = useVersion()
const checkVersion = useProjectVersionCheck()

const el = ref<HTMLElement | null>(null)
const error = ref(false)

/**
 * Le zoom agit sur le vrai plan éditable, et non sur une copie inerte.
 * Le niveau reste local à la vue : aucune valeur de la ligne n'est écrite.
 * La zone de défilement reçoit les dimensions de la feuille à l'écran,
 * tandis que les tailles CSS internes du plan restent à leur valeur native.
 */
const viewZoom = ref(1)
const mapSurfaceSize = ref({ width: 0, height: 0 })
let mapSurfaceObserver: ResizeObserver | null = null

function syncMapSurfaceSize() {
  if (!el.value) return
  const width = el.value.offsetWidth
  const height = el.value.offsetHeight
  if (width !== mapSurfaceSize.value.width || height !== mapSurfaceSize.value.height) {
    mapSurfaceSize.value = { width, height }
  }
}

function setViewZoom(value: number) {
  viewZoom.value = Math.round(clampEditorViewZoom(value) * 100) / 100
}

function zoomIn() { setViewZoom(viewZoom.value + .1) }
function zoomOut() { setViewZoom(viewZoom.value - .1) }
/* Après un chargement CONFIRMÉ de préréglage, ne pas conserver le scroll
 * horizontal hérité du plan précédent. Aucun recentrage pendant l'édition,
 * le glisser-déposer ou la fonction Avant/Après. */
const editorContent = ref<HTMLElement | null>(null)
let presetScrollFrame: number | null = null

async function resetPresetViewport() {
    await nextTick()
    if (typeof window === 'undefined') return
    if (presetScrollFrame !== null) cancelAnimationFrame(presetScrollFrame)
    presetScrollFrame = requestAnimationFrame(() => {
      presetScrollFrame = requestAnimationFrame(() => {
        presetScrollFrame = null
        const viewport = editorContent.value
        if (!viewport) return
        viewport.scrollLeft = 0
        viewport.scrollTop = 0
      })
    })
}

const toolboxCollapsed = ref(false)
function addFreeAnnotation() {
  window.dispatchEvent(new Event('clu-editor:add-annotation'))
}

const {
  previewMode,
  isPreviewing,
  exitPreview,
} = useCluPreviewMode()
// En entrant dans un aperçu, démarrer à 100 %, puis laisser le zoom
// fonctionner dans tous les réseaux (RATP, SNCF, TCL, RTM, Ilévia, etc.).
watch(isPreviewing, value => { if (value) viewZoom.value = 1 })

/*
 * =========================================================
 * ÉCHELLE GLOBALE DU PLAN
 * =========================================================
 *
 * Jusqu'ici --base-size restait fixé à 2, quelle que soit
 * la taille du cadre. Résultat : mapSize agrandissait surtout
 * la surface blanche, mais les noms, arrêts, fourches et
 * pictogrammes gardaient quasiment la même échelle.
 *
 * On fait maintenant évoluer --base-size avec mapSize :
 *
 * 15em = rendu historique (base-size 2)
 * 20em = légèrement plus grand
 * 30em = nettement plus grand
 * 50em = agrandissement plafonné pour rester exploitable
 *
 * La progression est volontairement douce afin de ne pas
 * rendre les gros plans gigantesques.
 */
const mapBaseSize = computed(() => {
  const rawMapSize =
    Number.parseFloat(
      String(
        line.value.mapSize
        ?? 15,
      ),
    )

  const mapSize =
    Number.isFinite(rawMapSize)
      ? rawMapSize
      : 15

  const scale =
    Math.sqrt(
      Math.max(
        15,
        mapSize,
      ) / 15,
    )

  return Math.min(
    3.6,
    Math.max(
      2,
      2 * scale,
    ),
  )
})


/* Sécurité : le calcul et l'export du plan gardent toujours leur échelle
 * native. Seule une copie visuelle indépendante peut être dézoomée. */
const effectiveBaseSize = computed(() => mapBaseSize.value)

// La taille du cadre est la source de vérité commune pour tous les rails.
// Les variables CSS héritées ne notifient pas systématiquement useCssVar
// lors des changements en direct (mais sont correctes après F5).
provide('editorMapBaseSize', effectiveBaseSize)

provide<LineContext>(LineContextKey, {
  color: computed(() => line.value.color ?? '#000000'),
  lineThickness: computed(() => Number.parseFloat(line.value.lineThickness ?? '1') || 1),
  lineStyle: computed(() => line.value.lineStyle ?? 'PLAIN'),
  dotsColorPolicy: computed(() => line.value.dotsColorPolicy ?? 'INHERIT'),
  frameTerminusNames: computed(() => line.value.frameTerminusNames),
})

async function doExport() {
  if (!el.value) return
  await exportMap(el.value)
}

function onError(e: unknown) {
  console.error(e)
  error.value = true
}

onMounted(async () => {
  exportSignal.on(doExport)
  window.addEventListener('clu-editor:preset-loaded', resetPresetViewport)
  checkVersion(version.value, projectMinimumVersion)
  exitPreview()
  await nextTick()
  syncMapSurfaceSize()
  if (el.value && typeof ResizeObserver !== 'undefined') {
    mapSurfaceObserver = new ResizeObserver(syncMapSurfaceSize)
    mapSurfaceObserver.observe(el.value)
  }
})

onBeforeUnmount(() => {
  window.removeEventListener('clu-editor:preset-loaded', resetPresetViewport)
  if (presetScrollFrame !== null) cancelAnimationFrame(presetScrollFrame)
  mapSurfaceObserver?.disconnect()
  exportSignal.off(doExport)
})

</script>

<template>
  <div
    class="map-editor"
    :style="{
      '--base-size':
        effectiveBaseSize,
      '--font-size':
        `calc(${effectiveBaseSize} * 16px)`,
    }"
  >
    <div ref="editorContent" class="editor-content">
      <div class="dead-zone">
        <NuxtErrorBoundary v-if="!error" @error="onError">
          <div
            class="editor-zoom-space"
            :style="mapSurfaceSize.width && mapSurfaceSize.height ? {
              width: `${mapSurfaceSize.width * viewZoom}px`,
              height: `${mapSurfaceSize.height * viewZoom}px`,
            } : undefined"
          >
            <div
              class="editor-zoom-transform"
              :data-view-zoom="viewZoom"
              :style="{ transform: `scale(${viewZoom})` }"
            >
              <div ref="el" class="editor-map-surface" :class="{ 'is-preview-mode': isPreviewing }">
                <LineCanvas
                  :key="previewMode ?? 'EDIT'"
                  :preview-mode="previewMode"
                />
              </div>
            </div>
          </div>
        </NuxtErrorBoundary>

        <LineCanvasError v-if="error" />
      </div>
    </div>

    <!-- Zoom d'affichage disponible dans l'éditeur et tous les aperçus. -->
    <div class="editor-view-controls" role="group" aria-label="Zoom du plan">
      <button type="button" aria-label="Dézoomer" title="Dézoomer" @click="zoomOut">−</button>
      <span class="editor-view-percentage">{{ Math.round(viewZoom * 100) }} %</span>
      <button type="button" aria-label="Zoomer" title="Zoomer" @click="zoomIn">+</button>
    </div>

    <!--
      =========================================================
      DOCK D'OUTILS FLOTTANT
      =========================================================
    -->
    <div
      v-if="!isPreviewing"
      class="toolbox-area"
    >
      <button
        type="button"
        class="toolbox-fold-button"
        :aria-expanded="!toolboxCollapsed"
        :aria-label="toolboxCollapsed ? 'Déplier les outils' : 'Replier les outils'"
        :title="toolboxCollapsed ? 'Afficher les outils' : 'Masquer les outils'"
        @click="toolboxCollapsed = !toolboxCollapsed"
      >
        <i :class="toolboxCollapsed ? 'i-tabler-layout-bottombar-expand' : 'i-tabler-layout-bottombar-collapse'" />
      </button>
      <Transition name="toolbox-roll">
      <div v-if="!toolboxCollapsed" class="editor-toolbox">
        <!--
          MODULE 1 — structure de ligne
          Les wrappers restent display: contents sur desktop afin de
          conserver exactement la topbar d'outils historique.
        -->
        <div class="toolbox-module toolbox-module-structure">
          <LineSectionToolbox />
        </div>

        <!--
          MODULE 2 — contenu de branche + suppression
        -->
        <div class="toolbox-module toolbox-module-content">
          <BranchToolbox />
          <button type="button" class="toolbox-annotation-button" title="Ajouter un texte libre au plan" @click="addFreeAnnotation">
            <i class="i-tabler-text-caption" aria-hidden="true" />
            <span>Annotation</span>
          </button>
          <Trash />
        </div>
      </div>
      </Transition>
    </div>

  </div>
</template>

<style>
:root {
  /*
   * Valeur de secours.
   * .map-editor redéfinit --base-size dynamiquement selon mapSize.
   */
  --base-size: 2;

  /*
   * Dock d'outils — verre clair (thème clair).
   */
  --clu-dock-top: rgb(255 255 255 / 74%);
  --clu-dock-bottom: rgb(246 247 250 / 66%);
  --clu-dock-top-solid: rgb(255 255 255 / 84%);
  --clu-dock-bottom-solid: rgb(246 247 250 / 78%);
  --clu-dock-border: rgb(15 23 42 / 9%);
  --clu-dock-shadow:
    0 1rem 2.4rem -.6rem rgb(15 23 42 / 24%),
    0 .2rem .6rem rgb(15 23 42 / 8%),
    inset 0 1px 0 rgb(255 255 255 / 95%);
  --clu-dock-sheen: rgb(255 255 255 / 100%);
  --clu-dock-color: rgb(30 41 59);
  --clu-dock-separator: rgb(15 23 42 / 24%);
  --clu-dock-hover: rgb(15 23 42 / 6%);
  --clu-dock-hover-border: rgb(15 23 42 / 4%);
  --clu-dock-danger: rgb(220 38 38);
  --clu-dock-danger-hover: rgb(185 28 28);
  --clu-dock-danger-bg: rgb(239 68 68 / 8%);
  --clu-dock-danger-bg-hover: rgb(239 68 68 / 14%);
  --clu-dock-danger-border: rgb(239 68 68 / 18%);
  --clu-dock-danger-border-hover: rgb(239 68 68 / 28%);

  /* Fond rayé du plan de travail (thème clair inchangé). */
  --clu-deadzone-a: var(--p-gray-50);
  --clu-deadzone-b: var(--p-gray-100);
}

/*
 * Dock d'outils — verre fumé (thème sombre), identique au dock
 * historique de CLU.
 */
:root.dark-mode {
  --clu-dock-top: rgb(39 39 42 / 82%);
  --clu-dock-bottom: rgb(22 22 25 / 78%);
  --clu-dock-top-solid: rgb(39 39 42 / 88%);
  --clu-dock-bottom-solid: rgb(22 22 25 / 84%);
  --clu-dock-border: rgb(255 255 255 / 16%);
  --clu-dock-shadow:
    0 .75rem 2rem rgb(0 0 0 / 34%),
    0 .15rem .5rem rgb(0 0 0 / 20%),
    inset 0 1px 0 rgb(255 255 255 / 16%);
  --clu-dock-sheen: rgb(255 255 255 / 34%);
  --clu-dock-color: rgb(245 245 247);
  --clu-dock-separator: rgb(255 255 255 / 42%);
  --clu-dock-hover: rgb(255 255 255 / 12%);
  --clu-dock-hover-border: rgb(255 255 255 / 7%);
  --clu-dock-danger: rgb(255 105 105);
  --clu-dock-danger-hover: rgb(255 135 135);
  --clu-dock-danger-bg: rgb(255 70 70 / 8%);
  --clu-dock-danger-bg-hover: rgb(255 70 70 / 16%);
  --clu-dock-danger-border: rgb(255 100 100 / 18%);
  --clu-dock-danger-border-hover: rgb(255 110 110 / 28%);

  /* Plan de travail sombre : le plan (blanc) ressort comme une feuille. */
  --clu-deadzone-a: #141417;
  --clu-deadzone-b: #19191d;
}
</style>

<style scoped lang="scss">
.map-editor {
  position: relative;

  border: 1px solid var(--clu-glass-edge, var(--p-content-border-color));
  border-radius: .9rem;

  color: var(--p-gray-700);

  height: 100%;
  max-height: 100%;

  display: grid;
  grid-template-rows: minmax(0, 1fr);

  overflow: hidden;
}

/*
 * =========================================================
 * ZONE DU PLAN
 * =========================================================
 */

.editor-content {
  overflow-anchor: none;
  overflow: auto;

  width: 100%;
  height: 100%;

  min-width: 0;
  min-height: 0;

  /*
   * La zone de défilement possède maintenant une vraie
   * hauteur limitée par l'éditeur.
   *
   * Si le plan dépasse horizontalement ou verticalement,
   * les deux directions deviennent accessibles.
   */
  box-sizing: border-box;
}

.dead-zone {
  display: flex;
  align-items: center;
  justify-content: center;

  /*
   * Espace libre autour du plan afin de pouvoir atteindre
   * confortablement ses quatre côtés.
   */
  padding:
    5em
    5em
    8em;

  box-sizing: border-box;

  /*
   * La zone occupe au minimum tout l'éditeur mais peut
   * grandir naturellement avec les dimensions du plan.
   */
  width: max-content;
  min-width: 100%;

  height: max-content;
  min-height: 100%;

  background:
    repeating-linear-gradient(
      45deg,
      var(--clu-deadzone-a) 0,
      var(--clu-deadzone-a) 1em,
      var(--clu-deadzone-b) calc(1em + 1px),
      var(--clu-deadzone-b) 2em
    );

  background-size: 100% 100%;
}

/* The fold tab always stays reachable when the dock is hidden. */
.toolbox-fold-button, .toolbox-annotation-button {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  flex-direction: column;
  gap: .16rem;
  min-height: 3.2rem;
  padding: .35rem .55rem;
  color: var(--clu-dock-color);
  border: 1px solid var(--clu-dock-border);
  border-radius: .85rem;
  background: linear-gradient(180deg, var(--clu-dock-top-solid), var(--clu-dock-bottom-solid));
  box-shadow: var(--clu-dock-shadow);
  -webkit-backdrop-filter: blur(18px);
  backdrop-filter: blur(18px);
  font: inherit;
  font-size: .76rem;
  cursor: pointer;
  pointer-events: auto;
}
.toolbox-fold-button i, .toolbox-annotation-button i { font-size: 1.3rem; }
.toolbox-fold-button:hover, .toolbox-annotation-button:hover { background: var(--clu-dock-hover); }
.toolbox-roll-enter-active, .toolbox-roll-leave-active {
  transition: opacity .32s ease, transform .32s cubic-bezier(.2,.9,.2,1), max-width .32s ease;
  transform-origin: left center;
}
.toolbox-roll-enter-from, .toolbox-roll-leave-to { opacity: 0; transform: scaleX(.05) translateY(12px); max-width: 0; }
.toolbox-roll-enter-to, .toolbox-roll-leave-from { opacity: 1; transform: scaleX(1) translateY(0); max-width: 100vw; }
@media (prefers-reduced-motion: reduce) {
  .toolbox-roll-enter-active, .toolbox-roll-leave-active { transition: none; }
}

/*
 * =========================================================
 * POSITION DU DOCK
 * =========================================================
 */

.toolbox-area {
  position: absolute;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: .5rem;

  left: 50%;
  bottom: .85rem;

  z-index: 30;

  width: calc(100% - 2rem);
  max-width: calc(100% - 2rem);

  transform: translateX(-50%);

  pointer-events: none;
}

/*
 * =========================================================
 * CAPSULE PRINCIPALE
 * =========================================================
 */

.editor-toolbox {
  position: relative;

  display: flex;
  flex-direction: row;
  align-items: center;

  gap: .2rem;

  width: max-content;
  max-width: 100%;

  margin: 0;

  padding: .45rem .55rem;

  overflow-x: auto;
  overflow-y: hidden;

  pointer-events: auto;

  /*
   * Dock en verre (esprit Dock macOS Tahoe) : clair en thème
   * clair, fumé en thème sombre (bloc non scopé en fin de fichier).
   */
  background:
    linear-gradient(
      180deg,
      var(--clu-dock-top) 0%,
      var(--clu-dock-bottom) 100%
    );

  -webkit-backdrop-filter:
    blur(28px)
    saturate(190%);

  backdrop-filter:
    blur(28px)
    saturate(190%);

  border:
    1px solid
    var(--clu-dock-border);

  border-radius: 1.6rem;

  box-shadow: var(--clu-dock-shadow);

  color: var(--clu-dock-color);

  scrollbar-width: thin;

  & > * {
    flex-shrink: 0;
  }
}


/* Wrappers purement structurels sur desktop : aucun changement visuel. */
.toolbox-module {
  display: contents;
}


.editor-toolbox::before {
  content: '';

  position: absolute;

  top: 0;
  left: 1.2rem;
  right: 1.2rem;

  height: 1px;

  pointer-events: none;

  background:
    linear-gradient(
      90deg,
      transparent,
      var(--clu-dock-sheen),
      transparent
    );
}

/*
 * =========================================================
 * SÉPARATEUR |
 * =========================================================
 */

.toolbox-group-separator {
  display: flex;
  align-items: center;
  justify-content: center;

  align-self: stretch;

  padding: 0 .35rem;

  color: var(--clu-dock-separator);

  font-size: 1.25rem;
  font-weight: 300;
  line-height: 1;

  user-select: none;
}

/*
 * =========================================================
 * TOUS LES OUTILS ENFANTS
 * =========================================================
 */

.editor-toolbox :deep(.toolbox-item),
.editor-toolbox > .toolbox-item {
  min-width: 5rem;

  padding: .5rem .65rem;

  background: transparent !important;

  border-color: transparent !important;
  border-style: solid !important;
  border-width: 1px !important;

  border-radius: 1rem !important;

  color: inherit !important;

  box-shadow: none !important;

  transform: none !important;

  transition:
    background-color .16s ease,
    color .16s ease,
    border-color .16s ease !important;
}

/*
 * Survol léger dans le verre.
 */

.editor-toolbox :deep(.toolbox-item:hover),
.editor-toolbox > .toolbox-item:hover {
  background:
    var(--clu-dock-hover) !important;

  border-color:
    var(--clu-dock-hover-border) !important;

  box-shadow: none !important;

  transform: none !important;
}

/*
 * Taille du texte conservée.
 */

.editor-toolbox :deep(.toolbox-item span),
.editor-toolbox > .toolbox-item span {
  font-size: 1rem !important;

  line-height: 1.2;

  white-space: nowrap;

  color: inherit;

  user-select: none;
}

.editor-toolbox :deep(.toolbox-item i),
.editor-toolbox > .toolbox-item i {
  color: inherit;
}

/*
 * =========================================================
 * GROUPES INTERNES
 * =========================================================
 */

.editor-toolbox :deep(.toolbox-section),
.editor-toolbox :deep(.draggable-elements) {
  gap: .15rem;
}

/*
 * =========================================================
 * BOUTON SUPPRIMER
 * =========================================================
 */

.editor-toolbox :deep(.toolbox-item:has(.i-tabler-trash)) {
  color: var(--clu-dock-danger) !important;

  background:
    var(--clu-dock-danger-bg) !important;

  border-color:
    var(--clu-dock-danger-border) !important;
}

.editor-toolbox :deep(.toolbox-item:has(.i-tabler-trash):hover) {
  color: var(--clu-dock-danger-hover) !important;

  background:
    var(--clu-dock-danger-bg-hover) !important;

  border-color:
    var(--clu-dock-danger-border-hover) !important;
}

.editor-toolbox :deep(.toolbox-item:has(.i-tabler-trash).active) {
  color: white !important;

  background:
    rgb(220 38 38 / 90%) !important;

  border-color:
    rgb(248 113 113 / 75%) !important;
}

/*
 * =========================================================
 * PETITS ÉCRANS
 * =========================================================
 */

@media (max-width: 1024px) {
  .toolbox-area {
    bottom: .6rem;

    width: calc(100% - 1rem);
    max-width: calc(100% - 1rem);
  }

  .editor-toolbox {
    padding: .4rem .45rem;

    border-radius: 1.4rem;
  }
}


/* =========================================================
 * RESPONSIVE ÉDITEUR — TABLETTE / MOBILE
 *
 * Le plan conserve sa vraie échelle de données. On ne dézoome que
 * la surface de travail, afin que les exports restent identiques.
 * ========================================================= */
.editor-content {
  -webkit-overflow-scrolling: touch;
  overscroll-behavior: contain;
  scrollbar-gutter: stable;
}

@media (max-width: 1100px) {
  .editor-content {
    touch-action: pan-x pan-y;
  }

  .dead-zone {
    align-items: flex-start;
    justify-content: flex-start;

    padding: 1rem 1rem 8.5rem;
  }

  /*
   * Le dock appartient au viewport, pas au contenu scrollable du plan :
   * il reste donc disponible après un pan horizontal ou vertical.
   */
  .toolbox-area {
    position: fixed;

    left: 50%;
    right: auto;
    bottom: calc(2.9rem + env(safe-area-inset-bottom));

    width: fit-content;
    max-width: calc(100vw - 1rem);

    transform: translateX(-50%);

    z-index: 90;
    overscroll-behavior: none;
  }

  .editor-toolbox {
    width: fit-content;
    max-width: calc(100vw - .75rem);

    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: .2rem;

    margin-inline: auto;
    padding: .3rem .34rem;

    overflow: visible;

    /*
     * Mobile / tablette : un seul dock continu en deux rangées.
     * Les modules ne portent plus chacun leur propre carte visuelle.
     */
    background:
      linear-gradient(
        180deg,
        var(--clu-dock-top-solid) 0%,
        var(--clu-dock-bottom-solid) 100%
      );

    -webkit-backdrop-filter: blur(24px) saturate(180%);
    backdrop-filter: blur(24px) saturate(180%);

    border: 1px solid var(--clu-dock-border);
    border-radius: 1.15rem;

    box-shadow: var(--clu-dock-shadow);
  }

  .editor-toolbox::before {
    display: none;
  }

  /*
   * Deux modules horizontaux indépendants. Les vrais conteneurs Sortable
   * restent les .toolbox-section internes, donc le drag tactile reste intact.
   */
  .toolbox-module {
    display: flex;
    flex-direction: row;
    align-items: stretch;
    justify-content: center;

    width: fit-content;
    max-width: 100%;
    padding: 0;

    background: transparent;
    border: 0;
    border-radius: 0;
    box-shadow: none;
    -webkit-backdrop-filter: none;
    backdrop-filter: none;
  }

  .toolbox-module-content {
    gap: .18rem;
  }

  .editor-toolbox :deep(.toolbox-section),
  .editor-toolbox :deep(.draggable-elements) {
    display: flex !important;
    flex-flow: row nowrap;
    align-items: stretch;
    justify-content: center;
    gap: .16rem !important;

    width: fit-content;
    max-width: 100%;
  }

  .editor-toolbox,
  .editor-toolbox :deep(.toolbox-item) {
    touch-action: none;
  }

  /* Les éléments déjà présents dans le plan restent eux aussi déplaçables. */
  .editor-content :deep(.branch-element-handle) {
    touch-action: none;
    -webkit-user-select: none;
    user-select: none;
  }

  .toolbox-group-separator,
  .editor-toolbox > .flex-grow {
    display: none !important;
  }

  .editor-toolbox :deep(.toolbox-item),
  .editor-toolbox > .toolbox-item {
    min-width: 4.55rem !important;
    min-height: 3.35rem;

    padding: .38rem .28rem !important;

    display: flex;
    align-items: center;
    justify-content: center;

    border-radius: .75rem !important;

    touch-action: none;
    -webkit-user-select: none;
    user-select: none;
    -webkit-touch-callout: none;
  }

  .editor-toolbox :deep(.toolbox-item span),
  .editor-toolbox > .toolbox-item span {
    max-width: 4.8rem;

    font-size: .67rem !important;
    line-height: 1.08;

    white-space: normal;
    text-align: center;
    overflow-wrap: anywhere;
  }

  .editor-toolbox :deep(.toolbox-item i),
  .editor-toolbox > .toolbox-item i {
    font-size: 1rem;
  }
}

@media (max-width: 720px) {
  .map-editor {
    border-radius: 0;
  }

  .dead-zone {
    padding: .55rem .55rem 9.5rem;
  }

  .toolbox-area {
    left: 50%;
    right: auto;
    bottom: calc(3.15rem + env(safe-area-inset-bottom));

    width: fit-content;
    max-width: calc(100vw - 1rem);

    transform: translateX(-50%);
  }

  .editor-toolbox {
    width: fit-content;
    max-width: calc(100vw - .55rem);
    gap: .18rem;
    padding: .26rem .26rem .3rem;
    border-radius: .9rem;
  }

  .toolbox-module {
    max-width: 100%;
    padding: 0;
  }

  .toolbox-module-content {
    gap: .14rem;
  }

  .editor-toolbox :deep(.toolbox-section),
  .editor-toolbox :deep(.draggable-elements) {
    gap: .1rem !important;
  }

  .editor-toolbox :deep(.toolbox-item),
  .editor-toolbox > .toolbox-item {
    min-width: 3.72rem !important;
    min-height: 3.05rem;
    padding: .3rem .16rem !important;
  }

  .editor-toolbox :deep(.toolbox-item span),
  .editor-toolbox > .toolbox-item span {
    max-width: 3.95rem;
    font-size: .64rem !important;
    line-height: 1.1;
  }
}

@media (max-width: 390px) {
  .editor-toolbox :deep(.toolbox-item),
  .editor-toolbox > .toolbox-item {
    min-width: 3.48rem !important;
  }

  .editor-toolbox :deep(.toolbox-item span),
  .editor-toolbox > .toolbox-item span {
    max-width: 3.62rem;
    font-size: .6rem !important;
  }
}

/* Téléphone paysage : plan encore plus compact, dock sur deux lignes courtes. */
@media (max-height: 560px) and (orientation: landscape) and (max-width: 1000px) {
  .dead-zone {
    padding-bottom: 6.5rem;
  }

  .editor-toolbox :deep(.toolbox-item),
  .editor-toolbox > .toolbox-item {
    min-height: 2.45rem;
  }
}


</style>

<style scoped>
.editor-view-controls {
  position: absolute;
  z-index: 125;
  top: 14px;
  right: 14px;
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 5px 8px;
  border-radius: 13px;
  background: rgba(34, 36, 42, .92);
  color: #fff;
  box-shadow: 0 10px 24px rgba(0,0,0,.18);
  font: 650 13px/1.3 system-ui, sans-serif;
}
.editor-view-controls button { background: transparent; color: inherit; padding: 6px 8px; border: 0; border-radius: 8px; cursor: pointer; font: inherit; }
.editor-view-controls button:hover, .editor-view-controls button:focus-visible { background: rgba(255,255,255,.16); outline: none; }
.editor-view-percentage { min-width: 46px; text-align: center; font-variant-numeric: tabular-nums; }
.editor-zoom-space { display: inline-block; flex: none; position: relative; width: max-content; height: max-content; }
.editor-zoom-transform { display: inline-block; width: max-content; max-width: none; transform-origin: top left; }
/* Surface native : aucune transformation de la géométrie de l’éditeur. */
.editor-map-surface { display: inline-block; width: max-content; max-width: none; vertical-align: top; }
.editor-map-surface.is-preview-mode {
  display: inline-block;
  position: relative;
  width: max-content;
  max-width: none;
  vertical-align: top;
}
</style>
