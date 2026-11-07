/**
 * CLU Éditor — projection des annotations libres vers les aperçus en lecture seule.
 * Une annotation est stockée en em du plan d'édition. Les aperçus RATP, SNCF,
 * TCL, RTM, etc. ont des dimensions différentes : on projette donc l'ancre
 * proportionnellement, sans écrire de nouvelles coordonnées dans la sauvegarde.
 */
export interface PreviewAnnotationReference {
  widthEm: number
  heightEm: number
}

export interface PreviewAnnotationAnchor {
  left: string
  top: string
  rightAnchored: boolean
  bottomAnchored: boolean
}

function safeDimension(value: number, fallback: number): number {
  return Number.isFinite(value) && value > 0 ? value : fallback
}

function clamp(value: number, minimum: number, maximum: number) {
  return Math.max(minimum, Math.min(maximum, value))
}

export function projectPreviewAnnotation(
  offsetX: number,
  offsetY: number,
  source: PreviewAnnotationReference,
): PreviewAnnotationAnchor {
  const width = safeDimension(source.widthEm, 100)
  const height = safeDimension(source.heightEm, 50)
  const x = Number.isFinite(offsetX) ? offsetX : 0
  const y = Number.isFinite(offsetY) ? offsetY : 0
  const rawX = clamp(x / width, 0, 1)
  const rawY = clamp(y / height, 0, 1)
  // Les annotations proches d'un bord ne doivent pas déborder du papier.
  // Sur le côté droit/bas, l'étiquette est orientée vers l'intérieur.
  const rightAnchored = rawX >= .72
  const bottomAnchored = rawY >= .83
  return {
    left: `${(clamp(rawX, .025, .975) * 100).toFixed(3)}%`,
    top: `${(clamp(rawY, .04, .96) * 100).toFixed(3)}%`,
    rightAnchored,
    bottomAnchored,
  }
}

export function previewAnnotationFontFactor(mode: string) {
  // Le rendu SNCF a des textes plutôt compacts, tandis que les aperçus
  // régionaux reposent sur des plans plus illustrés et spacieux.
  if (mode === 'SNCF') return .72
  if (mode === 'RTM' || mode === 'STAR') return .78
  if (mode === 'TCL' || mode === 'TBM') return .85
  return .8
}
