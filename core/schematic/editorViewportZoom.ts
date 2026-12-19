/**
 * Zoom de consultation de CLU Éditor.
 * Ne modifie jamais la sauvegarde, les géométries en em ou l'export.
 */
export const MIN_EDITOR_VIEW_ZOOM = 0.10
export const MAX_EDITOR_VIEW_ZOOM = 1.8

export function initialEditorViewZoom(viewportWidth: number): number {
  if (viewportWidth >= 1500) return 0.55
  if (viewportWidth > 1100) return 0.62
  if (viewportWidth > 720) return 0.64
  return 0.50
}

export function clampEditorViewZoom(value: number): number {
  if (!Number.isFinite(value)) return 1
  return Math.min(MAX_EDITOR_VIEW_ZOOM, Math.max(MIN_EDITOR_VIEW_ZOOM, value))
}

/** La feuille peut être immense : permet un ajustement réaliste sans NaN. */
export function fitEditorViewZoom(
  currentZoom: number,
  viewport: { width: number; height: number },
  paper: { width: number; height: number },
): number {
  if (paper.width <= 0 || paper.height <= 0 || viewport.width <= 0 || viewport.height <= 0) {
    return clampEditorViewZoom(currentZoom)
  }
  const ratio = Math.min(
    Math.max(10, viewport.width - 32) / paper.width,
    Math.max(10, viewport.height - 100) / paper.height,
  )
  return clampEditorViewZoom(currentZoom * ratio * .96)
}

/** Bord réel d'un cercle : la tige part à l'extérieur du trait noir. */
export function stopMarkerBridgeEdge(
  marker: { top: number; bottom: number },
  wrapperTop: number,
  reverse: boolean,
): number {
  const gap = 1
  return reverse ? marker.top - wrapperTop - gap : marker.bottom - wrapperTop + gap
}

/**
 * Mesure native du plan, indépendante du zoom d'affichage.
 *
 * Les SVG de fourches et de correspondances sont calculés en pixels CSS
 * natifs. `getBoundingClientRect()` renvoie les pixels après la transformation
 * visuelle : sans cette normalisation, un raccord à 50 % serait enregistré à
 * la moitié de sa position et pourrait disparaître à la prochaine édition.
 *
 * Le comportement à 100 % est strictement inchangé (rectangle DOM original).
 */
export function editorLayoutRect(element: Element): DOMRect {
  const raw = element.getBoundingClientRect()
  const wrapper = element.closest<HTMLElement>('.editor-zoom-transform')
  if (!wrapper) return raw
  const zoom = Number(wrapper.dataset.viewZoom ?? 1)
  if (!Number.isFinite(zoom) || zoom <= 0 || Math.abs(zoom - 1) < .0001) return raw
  const anchor = wrapper.getBoundingClientRect()
  return new DOMRect(
    anchor.left + (raw.left - anchor.left) / zoom,
    anchor.top + (raw.top - anchor.top) / zoom,
    raw.width / zoom,
    raw.height / zoom,
  )
}

/** Fit native paper dimensions to the unobstructed editing area. */
export function fitNativePaperZoom(viewport:{width:number;height:number},paper:{width:number;height:number}):number|null {
  if (![viewport.width,viewport.height,paper.width,paper.height].every(v=>Number.isFinite(v)&&v>0))return null
  return clampEditorViewZoom(Math.min(1,Math.floor(Math.min(viewport.width/paper.width,viewport.height/paper.height)*100)/100))
}

/** A split pane can be narrower than the manual zoom floor. Keep automatic
 * fitting independent of that floor; do not modify saved map dimensions. */
export function fitSplitPaperZoom(viewport:{width:number;height:number},paper:{width:number;height:number}):number|null {
  if (![viewport.width,viewport.height,paper.width,paper.height].every(v=>Number.isFinite(v)&&v>0))return null
  const ratio=Math.min(1,viewport.width/paper.width,viewport.height/paper.height)
  return ratio>=.1?Math.floor(ratio*100)/100:ratio*(1-1e-9)
}

/** R25.3: working zoom for a stacked pane. Prefer full fit when readable;
 * for long, flat sheets use at least 60% of the available height, even if
 * horizontal scrolling is necessary. Never introduce vertical overflow or
 * upscale above native size. The other project has no influence. */
export function fitSplitWorkingZoom(viewport:{width:number;height:number},paper:{width:number;height:number}):number|null {
  const full=fitSplitPaperZoom(viewport,paper)
  if(full===null)return null
  const reading=Math.min(1,viewport.height/paper.height*.60)
  const ratio=Math.max(full,reading)
  return ratio>=.1?Math.floor((ratio+1e-12)*100)/100:ratio
}
