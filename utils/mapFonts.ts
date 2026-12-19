export const MAP_FONT_OPTIONS: ReadonlyArray<{
  value: MapFontFamily
  label: string
}> = [
  {
    value: 'PARISINE',
    label: 'Parisine',
  },
  {
    value: 'IDF_VOYAGEUR',
    label: 'IDF Voyageur (IDFM)',
  },
  {value:'ACHEMINE',label:'Achemine (Transilien)'},
  {value:'HUMANIST',label:'Humaniste (style TCL)'},
  {value:'GROTESK',label:'Grotesque (style RTM)'},
  {value:'CONDENSED',label:'Condensée (signalétique)'},
  {value:'GEOMETRIC',label:'Géométrique (style STAR)'},
  {value:'SYSTEM',label:'Système — sans-serif'},
]

const MAP_FONT_CSS_FAMILIES: Record<MapFontFamily, string> = {
  HUMANIST: "'Trebuchet MS', 'Segoe UI', sans-serif",
  GROTESK: "Arial, Helvetica, sans-serif",
  CONDENSED: "'Arial Narrow', 'Liberation Sans Narrow', sans-serif",
  GEOMETRIC: "Verdana, 'Century Gothic', sans-serif",
  SYSTEM: "system-ui, sans-serif",
  PARISINE: "'Parisine Ptf', sans-serif",
  IDF_VOYAGEUR: "'IDF Voyageur', 'Parisine Ptf', sans-serif",
  ACHEMINE: "'Achemine', 'Parisine Ptf', sans-serif",
}

export function normalizeMapFontFamily(
  value: MapFontFamily | string | null | undefined,
): MapFontFamily {
  if (MAP_FONT_OPTIONS.some(option=>option.value===value)) return value as MapFontFamily

  return 'PARISINE'
}

export function getMapFontCssFamily(
  value: MapFontFamily | string | null | undefined,
): string {
  return MAP_FONT_CSS_FAMILIES[
    normalizeMapFontFamily(value)
  ]
}
