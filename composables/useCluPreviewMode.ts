import { computed, inject, getCurrentInstance, type Ref, type InjectionKey } from 'vue'
import { useState } from '~/src/app/services'

import { isPreviewMode, type PreviewMode } from '../core/preview-modes.ts'
export { PREVIEW_MODES, type PreviewMode } from '../core/preview-modes.ts'

export const PREVIEW_MODE_STORAGE_KEY =
  'clu-preview-mode'

const LEGACY_SNCF_PREVIEW_STORAGE_KEY =
  'clu-sncf-preview'

export const SessionPreviewKey:InjectionKey<Ref<PreviewMode|null>>=Symbol('clu-session-preview')
export default function useCluPreviewMode(explicit?:Ref<PreviewMode|null>) {
  const scoped=explicit??(getCurrentInstance()?inject(SessionPreviewKey,null):null)
  const previewMode =
    scoped??useState<PreviewMode | null>(
      'clu-preview-mode',
      () => null,
    )

  const isPreviewing =
    computed(
      () => previewMode.value !== null,
    )

  function persistPreviewMode(
    mode: PreviewMode | null,
  ) {
    if (scoped || typeof window === 'undefined') {
      return
    }

    if (mode) {
      window.localStorage.setItem(
        PREVIEW_MODE_STORAGE_KEY,
        mode,
      )
    }
    else {
      window.localStorage.removeItem(
        PREVIEW_MODE_STORAGE_KEY,
      )
    }

    window.localStorage.setItem(
      LEGACY_SNCF_PREVIEW_STORAGE_KEY,
      mode === 'SNCF' ? '1' : '0',
    )
  }

  function setPreviewMode(
    mode: PreviewMode,
  ) {
    previewMode.value = mode
    persistPreviewMode(mode)
  }

  function exitPreview() {
    previewMode.value = null
    persistPreviewMode(null)
  }

  function restorePreviewMode() {
    if (scoped || typeof window === 'undefined') {
      return previewMode.value
    }

    const storedMode =
      window.localStorage.getItem(
        PREVIEW_MODE_STORAGE_KEY,
      )

    if (isPreviewMode(storedMode)) {
      previewMode.value = storedMode
      return storedMode
    }

    // Nettoie les anciens modes supprimés (IDFM / CARTOGRAPHIC).
    if (
      storedMode === 'IDFM'
      || storedMode === 'CARTOGRAPHIC'
    ) {
      previewMode.value = null
      persistPreviewMode(null)
      return null
    }

    if (
      window.localStorage.getItem(
        LEGACY_SNCF_PREVIEW_STORAGE_KEY,
      ) === '1'
    ) {
      previewMode.value = 'SNCF'
      persistPreviewMode('SNCF')
      return 'SNCF'
    }

    previewMode.value = null
    return null
  }

  return {
    previewMode,
    isPreviewing,
    setPreviewMode,
    exitPreview,
    restorePreviewMode,
  }
}
