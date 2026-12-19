import { createExportLoader as sharedLoader, waitForLoaderPaint } from "~/src/workspace/export-presentation"
import { navigateTo } from '~/src/app/services'
import { useI18n } from 'vue-i18n'
import { useProject } from '~/stores/useProject'
import { useCustomLineIndices } from '~/stores/useCustomLineIndices'
import useCluPreviewMode from '~/composables/useCluPreviewMode'
import { referencedCustomIndexIds } from '~/utils/busPresetIndexMigration'

export default function usePdfExportMap() {
  const { t } = useI18n()
  const project=useProject(), indices=useCustomLineIndices(), {previewMode}=useCluPreviewMode()
  let exporting = false

  function createExportLoader(){
    return sharedLoader(key=>t(key.replace('.png.','.pdf.')))
  }

  async function exportMap() {
    /*
     * Évite les doubles clics et plusieurs
     * fenêtres PDF ouvertes simultanément.
     */
    if (exporting) {
      return
    }

    exporting = true

    const removeLoader =
      createExportLoader()

    try {
      /*
       * On affiche d'abord réellement
       * l'animation à l'écran.
       */
      await waitForLoaderPaint()

      /*
       * Puis on ouvre la page dédiée
       * à l'export PDF.
       */
      const key='clu.pdf.'+crypto.randomUUID()
      const snapshot={createdAt:Date.now(),project:{version:project.version,presetBased:project.presetBased,line:project.line,customIndices:Array.from(referencedCustomIndexIds(project.line)).map(id=>indices.findIndexById(id)).filter(Boolean)},preview:previewMode.value}
      for(let i=localStorage.length-1;i>=0;i--){const k=localStorage.key(i);if(k?.startsWith('clu.pdf.'))try{if(Date.now()-JSON.parse(localStorage.getItem(k)??'{}').createdAt>300000)localStorage.removeItem(k)}catch{localStorage.removeItem(k)}}
      localStorage.setItem(key,JSON.stringify(snapshot))
      try { await navigateTo(
        '/editor/export-pdf?cluExport='+encodeURIComponent(key),
        {
          open: {
            target: '',

            windowFeatures: {
              popup: true,
            },
          },
        },
      )

      } catch(error){localStorage.removeItem(key);throw error}

      /*
       * On conserve brièvement l'overlay
       * pendant l'ouverture de la fenêtre.
       */
      
    }
    catch (err) {
      console.error(
        'Failed to open PDF export',
        err,
      )
    }
    finally {
      removeLoader()

      exporting = false
    }
  }

  return exportMap
}