import {createExportLoader,waitForLoaderPaint} from '~/src/workspace/export-presentation'
import * as htmlToImage from 'html-to-image'
import { useToast } from 'primevue/usetoast'
import { useI18n } from 'vue-i18n'
import { waitForRegionalPreview } from '~/src/app/preview-readiness'
import { classicSheetCropOptions, measureRightCropWidth } from '~/utils/exportAutoCrop'

export default function useExportMap() {
  const toast = useToast()
  const { t } = useI18n()

  let exporting = false

  async function exportMap(
    mapContainer: HTMLElement,
    mode: string | null = null,
    current: () => boolean = () => true,
  ) {
    /*
     * Empêche plusieurs exportations PNG
     * simultanées.
     */
    if (exporting) {
      return
    }

    exporting = true

    const removeLoader =
      createExportLoader(t)

    try {
      /*
       * Le loader est d'abord rendu à l'écran.
       */
      await waitForLoaderPaint()

      /*
       * Attend également que la police sélectionnée soit
       * réellement chargée avant de rasteriser le plan.
       */
      await waitForRegionalPreview(mapContainer, mode, current)
      await document.fonts.ready
      if (!current()) throw new Error('Le projet ou la prévisualisation a changé.')

      /*
       * Puis seulement commence l'export.
       */
      const canvas = await htmlToImage.toCanvas(mapContainer, {
        pixelRatio: 4,
        canvasWidth: mapContainer.clientWidth,
        canvasHeight: mapContainer.clientHeight,
        filter: element => !element.className?.toString()?.includes('export-hide'),
      })

      // Recadrer seulement la marge DROITE après le rendu. Les stations,
      // correspondances, annotations et tracés ne sont jamais recalculés.
      const cropOptions = classicSheetCropOptions(mapContainer, canvas.width, canvas.height)
      const cropWidth = cropOptions
        ? measureRightCropWidth(canvas, canvas.width, canvas.height, cropOptions)
        : canvas.width

      let outputCanvas = canvas
      if (cropWidth < canvas.width) {
        outputCanvas = document.createElement('canvas')
        outputCanvas.width = cropWidth
        outputCanvas.height = canvas.height
        const ctx = outputCanvas.getContext('2d')
        if (!ctx) throw new Error('Failed to create export canvas')
        ctx.drawImage(canvas, 0, 0)
      }

      const blob = await new Promise<Blob | null>((resolve) => {
        outputCanvas.toBlob(resolve, 'image/png')
      })

      if (blob === null) {
        throw new Error(
          'Failed to export map',
        )
      }

      const url =
        URL.createObjectURL(blob)

      const a =
        document.createElement('a')

      a.href = url
      a.download = 'map.png'

      document.body.append(a)

      if (!current()) { a.remove(); URL.revokeObjectURL(url); throw new Error('Le projet ou la prévisualisation a changé.') }
      a.click()

      a.remove()

      /*
       * Petit délai avant de libérer l'URL
       * pour une meilleure compatibilité
       * entre navigateurs.
       */
      window.setTimeout(
        () => {
          URL.revokeObjectURL(url)
        },
        1000,
      )

      toast.add({
        summary:
          t('ui.toasts.export.success.title'),

        detail:
          t('ui.toasts.export.success.detail'),

        severity: 'success',

        life: 5000,
      })
    }
    catch (err) {
      console.error(err)

      toast.add({
        summary:
          t('ui.toasts.export.failure.title'),

        detail:
          t('ui.toasts.export.failure.detail'),

        severity: 'error',

        life: 5000,
      })
    }
    finally {
      removeLoader()

      exporting = false
    }
  }

  return exportMap
}