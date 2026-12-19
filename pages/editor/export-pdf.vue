<script setup lang="ts">
import * as htmlToImage from 'html-to-image'
import { getActivePinia, storeToRefs } from 'pinia'
import { useRoute } from 'vue-router'
import { createSessionIndices, SessionIndicesKey, useCustomLineIndices } from '~/stores/useCustomLineIndices'
import { computed, nextTick, onMounted, provide, ref } from 'vue'
import { waitForRegionalPreview } from '~/src/app/preview-readiness'
import useCluPreviewMode, { SessionPreviewKey, PREVIEW_MODES, type PreviewMode } from '~/composables/useCluPreviewMode'
import { createSessionProject, PlacementProjectKey, useProject } from '~/stores/useProject'
import { LineContextKey } from '~/utils/symbols'
import { classicSheetCropOptions, measureRightCropWidth } from '~/utils/exportAutoCrop'

const PIXEL_DENSITY = 144
const CHARSET_DECLARATION = encodeURIComponent('<?xml version="1.0" encoding="UTF-8" standalone="no"?>')

const key=useRoute().query.cluExport
const fallback=useProject(),library=useCustomLineIndices()
let project=fallback
const exportError=ref(false)
let scopedPreview:ReturnType<typeof ref<PreviewMode|null>>|undefined
if(typeof key==='string'){
 try{
  if(!key.startsWith('clu.pdf.'))throw Error('Invalid export')
  const saved=JSON.parse(localStorage.getItem(key)??'null');localStorage.removeItem(key)
  if(!saved?.project?.line||!Array.isArray(saved.project.line.topology))throw Error('Missing export')
  project=createSessionProject(key,getActivePinia()!);Object.assign(project.line,saved.project.line);project.version=saved.project.version;project.presetBased=saved.project.presetBased
  provide(PlacementProjectKey,project);provide(SessionIndicesKey,createSessionIndices(library,saved.project.customIndices??[]))
  scopedPreview=ref(PREVIEW_MODES.includes(saved.preview)?saved.preview:null);provide(SessionPreviewKey,scopedPreview)
 }catch{exportError.value=true}
}
const { line } = storeToRefs(project)
const el = ref()
const {
  previewMode,
  restorePreviewMode,
} = useCluPreviewMode(scopedPreview)


provide<LineContext>(LineContextKey, {
  color: computed(() => line.value.color ?? '#000000'),
  lineThickness: computed(() => Number.parseFloat(line.value.lineThickness ?? '1') || 1),
  lineStyle: computed(() => line.value.lineStyle ?? 'PLAIN'),
  dotsColorPolicy: computed(() => line.value.dotsColorPolicy ?? 'INHERIT'),
  frameTerminusNames: computed(() => line.value.frameTerminusNames),
})


async function generateSvg() {
  const mapContainer = document.getElementById('canvas')!
  await document.fonts.ready

  const sourceWidth = mapContainer.clientWidth
  const sourceHeight = mapContainer.clientHeight
  const dataUrl = await htmlToImage.toSvg(mapContainer, {
    canvasWidth: sourceWidth,
    canvasHeight: sourceHeight,
  })
  const [header, svg] = dataUrl.split(',')
  const svgUrl = `${header},${CHARSET_DECLARATION}${svg}`

  const image = document.createElement('img')
  image.src = svgUrl
  // Même calcul de marge droite que pour le PNG, à partir du rendu final.
  // Si la lecture du SVG est bloquée par le navigateur, l'export reste entier.
  const cropOptions = classicSheetCropOptions(mapContainer, sourceWidth, sourceHeight)
  let outputWidth = sourceWidth
  if (cropOptions) {
    try {
      await image.decode()
      outputWidth = measureRightCropWidth(
        image,
        sourceWidth,
        sourceHeight,
        cropOptions,
      )
    }
    catch {
      outputWidth = sourceWidth
    }
  }

  const frame = document.createElement('div')
  Object.assign(frame.style, {
    width: `${outputWidth}px`,
    height: `${sourceHeight}px`,
    overflow: 'hidden',
    position: 'relative',
    background: '#fff',
  })
  Object.assign(image.style, {
    display: 'block',
    width: `${sourceWidth}px`,
    height: `${sourceHeight}px`,
    maxWidth: 'none',
  })
  frame.append(image)
  document.body.append(frame)
  document.getElementById('canvas-holder')!.remove()

  const styles = `
    @media print {
      @page {
        size: ${((outputWidth + 1) / PIXEL_DENSITY).toFixed(7)}in ${((sourceHeight + 1) / PIXEL_DENSITY).toFixed(7)}in !important;
      }
    }`
  const stylesheet = document.createElement('style')
  stylesheet.textContent = styles
  document.head.appendChild(stylesheet)

  setTimeout(() => {
    window.print()
    setTimeout(() => window.close(), 100)
  }, 1000)
}

onMounted(async () => {
  if (exportError.value) return
  if (!scopedPreview) restorePreviewMode()
  await nextTick()
  try {
    const holder = document.getElementById('canvas-holder')
    if (!holder) throw new Error('Plan indisponible.')
    const mode = previewMode.value
    await waitForRegionalPreview(holder, mode, () => previewMode.value === mode)
    // Retain the original layout settling interval after the preview exists.
    await new Promise(resolve => setTimeout(resolve, 100))
    if (!holder.isConnected || previewMode.value !== mode) throw new Error('Le plan a changé.')
    await generateSvg()
  } catch (error) {
    console.error(error)
    exportError.value = true
  }
})
</script>

<template>
  <div v-if="exportError" role="alert" style="padding: 2rem">Export PDF indisponible. Relancez l’export depuis le projet.</div>
  <div v-else id="canvas-holder" class="absolute top-0 inline-block opacity-0">
    <LineCanvas
      id="canvas"
      ref="el"
      :preview-mode="previewMode"
    />
  </div>
</template>

<style lang="scss">
:root {
  --base-size: 2;
  --font-size: calc(var(--base-size) * 16px);
}

#canvas * {
  pointer-events: none;
  touch-action: none;

  -webkit-print-color-adjust: exact !important; /* Chrome, Safari 6 – 15.3, Edge */
  color-adjust: exact !important; /* Firefox 48 – 96 */
  print-color-adjust: exact !important; /* Firefox 97+, Safari 15.4+ */
}

.export-hide {
  display: none !important;
}

html, body, #app {
  min-height: 0;
}

@page {
  margin: 0 !important;
}
</style>
