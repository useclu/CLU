/** Bus structurants : les plans des lignes en service sont séparés des projets.
 * Les projets sans inventaire officiel complet sont signalés comme schématiques.
 * Aucun indice historique n'est supprimé pour les sauvegardes existantes.
 */
export const BUS_SERVICE_PRESETS: IndexChoice<BuiltinLineIndex>[] = [
  { value: { mode: 'BUS', $builtinLineIndex: { index: 'tvm' } }, label: "TVM", color: '#006DB8' },
  { value: { mode: 'BUS', $builtinLineIndex: { index: '393' } }, label: "Ligne 393", color: '#87D3DF' },
  { value: { mode: 'BUS', $builtinLineIndex: { index: 'tzen1' } }, label: "T Zen 1", color: '#CEC92A' },
  { value: { mode: 'BUS', $builtinLineIndex: { index: 'tzen4' } }, label: "T Zen 4", color: '#CEC92A' },
  { value: { mode: 'BUS', $builtinLineIndex: { index: '1620' } }, label: "Ligne 1620", color: '#3277AD' },
  { value: { mode: 'BUS', $builtinLineIndex: { index: '3702' } }, label: "Ligne 3702", color: '#45895B' },
  { value: { mode: 'BUS', $builtinLineIndex: { index: '9111' } }, label: "Express 9111 (ex-91.06)", color: '#276CC3' },
  { value: { mode: 'BUS', $builtinLineIndex: { index: 'roissybus' } }, label: 'Roissybus', color: '#8e4b9d' },
  { value: { mode: 'BUS', $builtinLineIndex: { index: 'orlybus' } }, label: "Orlybus", color: '#E94F35' },
  { value: { mode: 'BUS', $builtinLineIndex: { index: '9517' } }, label: "Express 9517 (ex-Roissybus)", color: '#276CC3' },
]

export const BUS_PROJECT_PRESETS: IndexChoice<BuiltinLineIndex>[] = [
  { value: { mode: 'BUS', $builtinLineIndex: { index: 'tzen2' } }, label: "T Zen 2", color: '#CEC92A' },
  { value: { mode: 'BUS', $builtinLineIndex: { index: 'tzen3' } }, label: "T Zen 3", color: '#CEC92A' },
  { value: { mode: 'BUS', $builtinLineIndex: { index: 'tzen5' } }, label: "T Zen 5", color: '#CEC92A' },
  { value: { mode: 'BUS', $builtinLineIndex: { index: 'bords-de-marne' } }, label: "Bus Bords de Marne", color: '#54A6BC' },
  { value: { mode: 'BUS', $builtinLineIndex: { index: 'entre-seine' } }, label: "Bus entre Seine", color: '#3277AD' },
  { value: { mode: 'BUS', $builtinLineIndex: { index: 'eve' } }, label: "Bus EVE", color: '#2B9CB4' },
  { value: { mode: 'BUS', $builtinLineIndex: { index: 'altival' } }, label: "Altival — voies bus", color: '#87D3DF' },
  { value: { mode: 'BUS', $builtinLineIndex: { index: 'senia-orly' } }, label: "Bus Sénia - Orly (393)", color: '#87D3DF' },
  { value: { mode: 'BUS', $builtinLineIndex: { index: 'est-eclair' } }, label: "Est-Éclair", color: '#77859B' },
  { value: { mode: 'BUS', $builtinLineIndex: { index: 'bus-des-lacs' } }, label: "Bus des Lacs", color: '#77859B' },
  { value: { mode: 'BUS', $builtinLineIndex: { index: 'mantois' } }, label: "Bus en site propre du Mantois", color: '#77859B' },
  { value: { mode: 'BUS', $builtinLineIndex: { index: 'massy-champarts' } }, label: "TCSP Massy - Les Champarts", color: '#77859B' },
]

const BUS_LEGACY_INDICES: IndexChoice<BuiltinLineIndex>[] = [
  { value: { mode: 'BUS', $builtinLineIndex: { index: 'tzen6' } }, label: "T Zen 6", color: '#CEC92A' },
  { value: { mode: 'BUS', $builtinLineIndex: { index: '183' } }, label: "Ligne 183", color: '#ED1C2A' },
  { value: { mode: 'BUS', $builtinLineIndex: { index: '91.06' } }, label: "Express 91.06 (ancienne référence)", color: '#276CC3' },
]

export const BUS_LINES: IndexChoice<BuiltinLineIndex>[] = [
  ...BUS_SERVICE_PRESETS, ...BUS_PROJECT_PRESETS, ...BUS_LEGACY_INDICES,
]
