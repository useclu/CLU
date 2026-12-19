/** Regional previews are separate chunks. Never capture a loading placeholder. */
export const REGIONAL_PREVIEWS = ['TCL', 'RTM', 'ILEVIA', 'STAR', 'TBM', 'BIBUS', 'TISSEO', 'ASTUCE', 'CLU_DESIGN'] as const
export type RegionalPreview = typeof REGIONAL_PREVIEWS[number]
export function isRegionalPreview(mode: string | null | undefined): mode is RegionalPreview {
  return REGIONAL_PREVIEWS.includes(mode as RegionalPreview)
}

export function previewRenderStatus(container: Element, mode: string | null | undefined): 'ready' | 'pending' | 'failed' {
  if (!container.isConnected) return 'failed'
  if (!isRegionalPreview(mode)) return 'ready'
  if (container.matches(`[data-clu-preview-mode="${mode}"]`) || container.querySelector(`[data-clu-preview-mode="${mode}"]`)) return 'ready'
  if (container.querySelector('[data-clu-preview-error]')) return 'failed'
  return 'pending'
}

/** Wait for the actual preview root, not just the network request. A changed
 * session or mode invalidates the export. Always disconnect the observer. */
export function waitForRegionalPreview(container: Element, mode: string | null | undefined, current: () => boolean = () => true, timeout = 20000): Promise<void> {
  return new Promise((resolve, reject) => {
    let observer: MutationObserver | undefined
    let timer: ReturnType<typeof setTimeout> | undefined
    let settled = false
    function finish(error?: Error) {
      if (settled) return
      settled = true
      observer?.disconnect()
      if (timer !== undefined) clearTimeout(timer)
      if (error) reject(error)
      else resolve()
    }
    function check() {
      if (!current()) { finish(new Error('Le projet ou la prévisualisation a changé.')); return }
      const status = previewRenderStatus(container, mode)
      if (status === 'ready') finish()
      else if (status === 'failed') finish(new Error('Prévisualisation indisponible.'))
    }
    check()
    if (settled) return
    observer = new MutationObserver(check)
    observer.observe(container, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-clu-preview-mode', 'data-clu-preview-error'] })
    timer = setTimeout(() => finish(new Error('Le chargement de la prévisualisation a expiré.')), timeout)
    check()
  })
}
