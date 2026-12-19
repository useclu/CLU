/**
 * Calculs de mise en page de CLU Editor.
 * Ne dépendent ni de Vue ni du DOM : testables et stables à l'export.
 */
export function angledLabelWidthEm(name: string, tram: boolean): number {
  const parts = name.split('\n').filter(part => part.trim().length > 0)
  const longest = parts.reduce((max, part) => Math.max(max, part.trim().length), 0)
  const factor = tram ? .53 : .62
  return Math.max(2, Math.min(17, longest * factor + Math.max(0, parts.length - 1) * 1.2))
}

/**
 * Unité d'espacement du plan (em) indépendante de la résolution de l'écran.
 * La dernière station de branche ne doit jamais ajouter un écart vide.
 */
export function stopGapEm(value: number, hasFollowingStop: boolean): number {
  if (!hasFollowingStop || !Number.isFinite(value)) return 0
  return Math.max(-100, Math.min(100, value)) * .16
}

/**
 * La fusion d'une boucle a lieu après les deux groupes de stations.
 * On réserve au moins une rangée vide avant le raccord.
 */
export function oneWayLoopMergeRow(startRow: number, mainStopCount: number, detourStopCount: number): number {
  return Math.max(
    startRow + 3,
    startRow + 1 + Math.max(0, mainStopCount),
    startRow + 1 + Math.max(0, detourStopCount),
  ) + 1
}

/**
 * Nouvelle annotation : position visible dans l'éditeur, même lorsque le
 * document est très grand ou que l'utilisateur a déjà défilé.
 * Les positions sont en em du CONTENU (pas du viewport), comme le déplacement.
 */
export function annotationPositionInViewport(
  content: { left: number; top: number; width: number; height: number },
  viewport: { left: number; top: number; width: number; height: number },
  fontSizePx: number,
): { x: number; y: number } {
  const px = Number.isFinite(fontSizePx) && fontSizePx > 0 ? fontSizePx : 16
  const visibleLeft = Math.max(content.left, viewport.left)
  const visibleRight = Math.min(content.left + content.width, viewport.left + viewport.width)
  const visibleTop = Math.max(content.top, viewport.top)
  const visibleBottom = Math.min(content.top + content.height, viewport.top + viewport.height)
  const centerX = (visibleRight > visibleLeft ? (visibleLeft + visibleRight) / 2 : viewport.left + viewport.width / 2)
  const centerY = (visibleBottom > visibleTop ? (visibleTop + visibleBottom) / 2 : viewport.top + viewport.height / 2)
  const contentWidthEm = Math.max(0, content.width / px)
  const contentHeightEm = Math.max(0, content.height / px)
  const x = Math.max(0, Math.min(Math.max(0, contentWidthEm - 9), (centerX - content.left) / px - 4))
  const y = Math.max(0, Math.min(Math.max(0, contentHeightEm - 3), (centerY - content.top) / px - 1))
  return { x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100 }
}
