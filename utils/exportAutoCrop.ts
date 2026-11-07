/**
 * Recadrage NON DESTRUCTIF de la marge droite d'une feuille CLU classique.
 * La topologie est déjà dessinée : on n'en modifie aucune coordonnée.
 * Les aperçus régionaux conservent volontairement leurs formats propres.
 */
export function measureRightCropWidth(
  image: CanvasImageSource,
  originalWidth: number,
  originalHeight: number,
  options: { skipTopPx?: number; marginPx?: number } = {},
): number {
  if (
    typeof document === 'undefined'
    || originalWidth <= 0
    || originalHeight <= 0
  ) return originalWidth

  const probe = document.createElement('canvas')
  const factor = Math.min(1, 1100 / originalWidth, 720 / originalHeight)
  probe.width = Math.max(1, Math.round(originalWidth * factor))
  probe.height = Math.max(1, Math.round(originalHeight * factor))

  try {
    const ctx = probe.getContext('2d', { willReadFrequently: true })
    if (!ctx) return originalWidth
    ctx.drawImage(image, 0, 0, probe.width, probe.height)
    const { data } = ctx.getImageData(0, 0, probe.width, probe.height)

    const scanStartY = Math.min(
      probe.height - 1,
      Math.max(0, Math.ceil((options.skipTopPx ?? 0) * probe.height / originalHeight)),
    )
    // Ignorer la bordure de feuille (outline 1px), la couleur de fond et
    // les artefacts très pâles de l'anticrénelage.
    const borderPixels = Math.max(2, Math.ceil(probe.width * 2 / originalWidth))
    const requiredHits = Math.max(2, Math.floor((probe.height - scanStartY) * 0.002))
    let lastInkX = -1

    for (let x = probe.width - borderPixels - 1; x >= 0; x--) {
      let hits = 0
      for (let y = scanStartY; y < probe.height; y++) {
        const index = (y * probe.width + x) * 4
        const alpha = data[index + 3]
        // Le contenu blanc ou transparent ne doit pas agrandir la page.
        if (alpha > 96 && (
          data[index] < 205 || data[index + 1] < 205 || data[index + 2] < 205
        )) {
          hits++
          if (hits >= requiredHits) break
        }
      }
      if (hits >= requiredHits) {
        lastInkX = x
        break
      }
    }

    if (lastInkX < 0) return originalWidth

    const margin = Math.max(60, options.marginPx ?? 132)
    const wanted = Math.ceil((lastInkX + 1) * originalWidth / probe.width + margin)
    // Conserver la largeur d'origine quand le blanc final est déjà normal.
    if (originalWidth - wanted < margin / 2) return originalWidth
    return Math.min(originalWidth, Math.max(1, wanted))
  }
  catch {
    // Notamment si le navigateur interdit la lecture d'un SVG foreignObject.
    // Ne jamais casser l'export en cas d'échec du recadrage.
    return originalWidth
  }
}

export function classicSheetCropOptions(
  mapContainer: HTMLElement,
  captureWidth: number,
  captureHeight: number,
): { skipTopPx: number; marginPx: number } | null {
  const sheet = mapContainer.matches('.content')
    ? mapContainer
    : mapContainer.querySelector<HTMLElement>('.content')
  if (!sheet) return null

  const fontSize = Number.parseFloat(getComputedStyle(sheet).fontSize) || 32
  const containerRect = mapContainer.getBoundingClientRect()
  // clientWidth est indépendant du zoom de consultation ; getBoundingClientRect
  // ne l'est pas. Toutes les mesures d'export restent à l'échelle native.
  const ratioX = captureWidth / (mapContainer.clientWidth || captureWidth)
  const ratioY = captureHeight / (mapContainer.clientHeight || captureHeight)
  const visualToNativeY = (mapContainer.clientHeight || captureHeight)
    / (containerRect.height || mapContainer.clientHeight || captureHeight)
  const header = sheet.querySelector<HTMLElement>('.bus-header')
  const skipTopPx = header
    ? Math.max(0, (
        (header.getBoundingClientRect().bottom - containerRect.top)
          * visualToNativeY + 8
      ) * ratioY)
    : 0

  return {
    skipTopPx,
    marginPx: Math.max(75, Math.min(220, fontSize * 3.6)) * ratioX,
  }
}
