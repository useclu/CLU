import { storeToRefs } from 'pinia'
import { useToast } from 'primevue/usetoast'
import { useI18n } from 'vue-i18n'
import { useCustomLineIndices } from '~/stores/useCustomLineIndices'
import { useProject } from '~/stores/useProject'
import { getCustomIndicesIds } from '~/utils/project'

export default function useSaveProject() {
  const toast = useToast()
  const { t } = useI18n()
  const { version, line, presetBased } = storeToRefs(useProject())
  const customIndicesStore = useCustomLineIndices()

  function stringifyLine() {
    const involvedCustomIndices = getCustomIndicesIds(line.value)

    /*
     * Phase 24 : findIndexById résout d'abord les indices embarqués dans le
     * projet, puis la bibliothèque. Un plan importé depuis Métropole reste donc
     * autonome lors de ses sauvegardes suivantes, sans forcer l'ajout global.
     */
    const customIndices = involvedCustomIndices
      .map(id => customIndicesStore.findIndexById(id))
      .filter((index): index is CustomLineIndexDescription => index !== null)

    return JSON.stringify({
      format: 'clu-classic',
      schema: 2,
      version: version.value,
      line: line.value,
      presetBased: presetBased.value,
      customIndices,
    })
  }

  function save(name: string) {
    const blob = new Blob([stringifyLine()], { type: 'application/json' })
    const url = URL.createObjectURL(blob)

    const a = document.createElement('a')
    a.href = url
    a.download = `${name?.replace(/\.(json|clu)$/i, '')}.clu`
    a.click()
    URL.revokeObjectURL(url)

    toast.add({
      summary: t('ui.toasts.save.success.title'),
      detail: t('ui.toasts.save.success.detail'),
      severity: 'success',
      life: 5000,
    })
  }

  return save
}
