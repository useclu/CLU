export const PREVIEW_MODES = [
  'SNCF',
  'RATP',
  'TCL',
  'RTM',
  'ILEVIA',
  'STAR',
  'TBM',
  'BIBUS',
  'TISSEO',
  'ASTUCE',
  'CLU_DESIGN',
] as const

export type PreviewMode =
  typeof PREVIEW_MODES[number]

export function isPreviewMode(value: unknown): value is PreviewMode {
  return typeof value === 'string' && PREVIEW_MODES.includes(value as PreviewMode)
}
