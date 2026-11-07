<script setup lang="ts">
/**
 * Calque commun pour tous les modes d'aperçu CLU.
 * L'éditeur reste le seul endroit où modifier / déplacer les annotations.
 * Ce calque est aussi capturé lors de l'export du plan.
 */
import { computed } from 'vue'
import { storeToRefs } from 'pinia'
import { useProject } from '~/stores/useProject'
import type { PreviewMode } from '~/composables/useCluPreviewMode'
import {
  previewAnnotationFontFactor,
  projectPreviewAnnotation,
  type PreviewAnnotationReference,
} from '~/utils/previewAnnotations'
import { getMapFontCssFamily } from '~/utils/mapFonts'

const props = defineProps<{
  mode: PreviewMode
  reference: PreviewAnnotationReference
}>()

const { line } = storeToRefs(useProject())

interface PreviewAnnotationData {
  id: string
  $annotation: {
    text: string
    color?: string | null
    fontSize?: number
    bold?: boolean
    italic?: boolean
    underline?: boolean
    highlight?: boolean
    highlightColor?: string
    offsetX: number
    offsetY: number
  }
}

const annotations = computed(() =>
  ((line.value as typeof line.value & { annotations?: PreviewAnnotationData[] }).annotations ?? [])
    .filter(annotation => annotation?.$annotation && annotation.$annotation.text?.trim()),
)

const localFonts: Partial<Record<PreviewMode, string>> = {
  TCL: "'CLU TCL Sans', 'Source Sans 3', sans-serif",
  RTM: "'CLU RTM DIN', 'DIN Pro', sans-serif",
  ILEVIA: "'CLU Ilevia Montserrat', Montserrat, sans-serif",
  STAR: "'CLU STAR Condensed', 'Roboto Condensed', sans-serif",
  TBM: "'CLU TBM Sans', 'Nunito Sans', sans-serif",
  BIBUS: "'CLU Bibus Sans', 'Fira Sans', sans-serif",
  TISSEO: "'CLU Tisseo Condensed', 'Roboto Condensed', sans-serif",
  ASTUCE: "'CLU Astuce Condensed', 'Roboto Condensed', sans-serif",
  CLU_DESIGN: "'CLU Design Sans', Poppins, sans-serif",
}

const layerStyle = computed(() => ({
  '--preview-annotation-font-size': `${Math.round(27 * previewAnnotationFontFactor(props.mode))}px`,
  '--preview-annotation-font': localFonts[props.mode] ?? getMapFontCssFamily(line.value.fontFamily),
}))

function placement(annotation: PreviewAnnotationData) {
  const anchor = projectPreviewAnnotation(
    annotation.$annotation.offsetX,
    annotation.$annotation.offsetY,
    props.reference,
  )
  return {
    left: anchor.left,
    top: anchor.top,
  }
}

function annotationTextStyle(annotation: PreviewAnnotationData) {
  const value = annotation.$annotation
  const color = String(value.color ?? '#234080').trim()
  const validColor = /^[0-9a-f]{3,8}$/i.test(color) ? `#${color}` : color || '#234080'
  const size = Number.isFinite(value.fontSize) ? Math.min(4, Math.max(.3, value.fontSize!)) : .85
  return {
    color: validColor,
    fontSize: `${size}em`,
    fontWeight: value.bold ? 'bold' : 'normal',
    fontStyle: value.italic ? 'italic' : 'normal',
    textDecoration: value.underline ? 'underline' : 'none',
    backgroundColor: value.highlight ? value.highlightColor || '#fff3a0' : 'transparent',
    boxDecorationBreak: 'clone' as const,
    WebkitBoxDecorationBreak: 'clone' as const,
    padding: value.highlight ? '0 .13em' : '0',
  }
}

function annotationClasses(annotation: PreviewAnnotationData) {
  const anchor = projectPreviewAnnotation(
    annotation.$annotation.offsetX,
    annotation.$annotation.offsetY,
    props.reference,
  )
  return {
    'anchor-right': anchor.rightAnchored,
    'anchor-bottom': anchor.bottomAnchored,
  }
}
</script>

<template>
  <div
    v-if="annotations.length"
    class="preview-annotations"
    :class="`preview-annotations--${mode.toLowerCase()}`"
    :style="layerStyle"
    aria-label="Annotations du plan"
  >
    <div
      v-for="annotation in annotations"
      :key="annotation.id"
      class="preview-annotation"
      :class="annotationClasses(annotation)"
      :style="placement(annotation)"
    >
      <span class="preview-annotation__text" :style="annotationTextStyle(annotation)">{{ annotation.$annotation.text }}</span>
    </div>
  </div>
</template>

<style scoped>
.preview-annotations {
  position: absolute;
  inset: 0;
  z-index: 50;
  overflow: hidden;
  pointer-events: none;
  color: #234080;
  font-family: var(--preview-annotation-font, Arial, sans-serif);
  font-size: var(--preview-annotation-font-size, 22px);
}
.preview-annotation {
  position: absolute;
  box-sizing: border-box;
  max-width: min(26em, 35%);
  width: max-content;
  padding: .26em .42em;
  border: 1px solid rgba(31, 52, 68, .12);
  border-radius: .28em;
  background: rgba(255, 255, 255, .9);
  box-shadow: 0 .1em .45em rgba(0, 0, 0, .11);
  line-height: 1.18;
  text-align: left;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.preview-annotation.anchor-right { transform: translateX(-100%); }
.preview-annotation.anchor-bottom { transform: translateY(-100%); }
.preview-annotation.anchor-right.anchor-bottom { transform: translate(-100%, -100%); }
.preview-annotation__text { white-space: pre-wrap; overflow-wrap: anywhere; }
/* L'aperçu SNCF se décline sur un fond foncé ; garder les choix de couleur
   de l'utilisateur lisibles sans les remplacer par une couleur imposée. */
.preview-annotations--sncf .preview-annotation {
  background: rgba(249, 251, 253, .95);
  border-color: rgba(255,255,255,.32);
}
/* Identités proches du papier pour les réseaux urbains. */
.preview-annotations--rtm .preview-annotation,
.preview-annotations--tcl .preview-annotation,
.preview-annotations--ilevia .preview-annotation,
.preview-annotations--star .preview-annotation,
.preview-annotations--tbm .preview-annotation,
.preview-annotations--bibus .preview-annotation,
.preview-annotations--tisseo .preview-annotation,
.preview-annotations--astuce .preview-annotation,
.preview-annotations--clu_design .preview-annotation {
  background: rgba(255, 255, 255, .88);
}
</style>
