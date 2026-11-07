<script setup lang="ts">
import { definePageMeta } from '#imports'
import * as htmlToImage from 'html-to-image'
import { storeToRefs } from 'pinia'
import { computed, onMounted, provide, ref } from 'vue'
import useCluPreviewMode from '~/composables/useCluPreviewMode'
import { useProject } from '~/stores/useProject.js'
import { LineContextKey } from '~/utils/symbols.js'
import { classicSheetCropOptions, measureRightCropWidth } from '~/utils/exportAutoCrop'

const PIXEL_DENSITY = 144
const CHARSET_DECLARATION = encodeURIComponent('<?xml version="1.0" encoding="UTF-8" standalone="no"?>')

const { line } = storeToRefs(useProject())
const el = ref()
const {
  previewMode,
  restorePreviewMode,
} = useCluPreviewMode()


provide<LineContext>(LineContextKey, {
  color: computed(() => line.value.color ?? '#000000'),
  lineThickness: computed(() => Number.parseFloat(line.value.lineThickness ?? '1') || 1),
  lineStyle: computed(() => line.value.lineStyle ?? 'PLAIN'),
  dotsColorPolicy: computed(() => line.value.dotsColorPolicy ?? 'INHERIT'),
  frameTerminusNames: computed(() => line.value.frameTerminusNames),
})

definePageMeta({
  layout: 'reset',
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

onMounted(() => {
  restorePreviewMode()

  setTimeout(generateSvg, 100)
})
</script>

<template>
  <div id="canvas-holder" class="absolute top-0 inline-block opacity-0">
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

html, body, #__nuxt {
  min-height: 0;
}

@page {
  margin: 0 !important;
}
</style>
