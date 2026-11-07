/**
 * Identités visuelles originales, inspirées des réseaux cités.
 * Il ne s'agit ni de reproductions officielles de leurs chartes,
 * ni de logos de ces opérateurs.
 *
 * Les lignes, stations et correspondances viennent exclusivement
 * du projet CLU existant ; le mode choisi n'en modifie jamais les données.
 */
export const REGIONAL_PREVIEW_THEMES = {
  TCL: {
    slug: 'tcl',
    network: 'TCL',
    city: 'Lyon',
    ink: '#2b3038',
    accent: '#e6332a',
    background: '#f4f4f4',
    header: '#f4f4f4',
    muted: '#72777f',
  },
  RTM: {
    slug: 'rtm',
    network: 'RTM',
    city: 'Marseille',
    ink: '#07577f',
    accent: '#0d9cc5',
    background: '#e8f2f5',
    header: '#ffffff',
    muted: '#53778a',
  },
  ILEVIA: {
    slug: 'ilevia',
    network: 'Ilévia',
    city: 'Lille',
    ink: '#38313d',
    accent: '#cc2479',
    background: '#f5edf1',
    header: '#fffafd',
    muted: '#786a75',
  },
  TISSEO: {
    slug: 'tisseo',
    network: 'Tisséo',
    city: 'Toulouse',
    ink: '#14446c',
    accent: '#007dba',
    background: '#edf3f8',
    header: '#ffffff',
    muted: '#627a8e',
  },
  STAR: {
    slug: 'star',
    network: 'STAR',
    city: 'Rennes',
    ink: '#382567',
    accent: '#8c58cd',
    background: '#f1edf7',
    header: '#ffffff',
    muted: '#786992',
  },
} as const

export type RegionalPreviewMode =
  keyof typeof REGIONAL_PREVIEW_THEMES

export function getRegionalPreviewTheme(
  mode: string | null | undefined,
) {
  if (
    mode
    && Object.prototype.hasOwnProperty.call(
      REGIONAL_PREVIEW_THEMES,
      mode,
    )
  ) {
    return REGIONAL_PREVIEW_THEMES[
      mode as RegionalPreviewMode
    ]
  }

  return null
}
