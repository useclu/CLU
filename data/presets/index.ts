import * as BusPresets from '~/data/presets/bus'

import * as Metros from '~/data/presets/metro'

import * as Rers from '~/data/presets/rer'

import * as Trains from '~/data/presets/train'

import * as Trams from '~/data/presets/tram'

import { isCustom } from '~/utils/types'

// Les quatre JSON préparés par l'utilisateur sont facultatifs dans le dépôt.
// Ils sont découverts à la compilation dès qu'ils sont copiés aux chemins
// data/presets/{val,cable,funicular}/*.json ; aucun plan fictif n'est généré.
const optionalSpecialPresets = import.meta.glob('./{val,cable,funicular}/*.json', {
  eager: true,
  import: 'default',
}) as Record<string, unknown>

const specialPresetPaths: Record<'VAL' | 'CABLE' | 'FUNICULAR', Record<string, string>> = {
  VAL: {
    cdgval: './val/val_cdg.json',
    orlyval: './val/val_orly.json',
  },
  CABLE: {
    '1': './cable/cable_c1.json',
  },
  FUNICULAR: {
    montmartre: './funicular/funicular_montmartre.json',
  },
}

function getOptionalSpecialPreset(
  mode: 'VAL' | 'CABLE' | 'FUNICULAR',
  index: BuiltinLineIndex,
): Project | null {
  const filePath = specialPresetPaths[mode][index.$builtinLineIndex.index]
  const raw = filePath ? optionalSpecialPresets[filePath] : null
  if (!raw || typeof raw !== 'object' || !('line' in raw)) return null

  const project = raw as Project
  if (!project.line || !Array.isArray(project.line.topology)) return null

  // L'indice et le mode viennent de la catégorie sélectionnée : un JSON
  // exporté sous un ancien mode ne change pas l'identité de la nouvelle ligne.
  return {
    ...project,
    line: {
      ...project.line,
      mode,
      index: { mode, $builtinLineIndex: { index: index.$builtinLineIndex.index } },
    },
  }
}


export function getPreset(mode: Mode, index: LineIndex): Project | null {

  if (isCustom(index)) return null

  switch (mode) {

    case 'VAL':
    case 'CABLE':
    case 'FUNICULAR':
      return getOptionalSpecialPreset(mode, index as BuiltinLineIndex)


    case 'BUS':
      switch (index.$builtinLineIndex.index) {
        case 'tvm': return BusPresets.BUS_TVM as unknown as Project
        case '393': return BusPresets.BUS_393 as unknown as Project
        case 'tzen1': return BusPresets.BUS_TZEN1 as unknown as Project
        case 'tzen4': return BusPresets.BUS_TZEN4 as unknown as Project
        case '1620': return BusPresets.BUS_1620 as unknown as Project
        case '3702': return BusPresets.BUS_3702 as unknown as Project
        case '9111': return BusPresets.BUS_9111 as unknown as Project
        case 'orlybus': return BusPresets.BUS_ORLYBUS as unknown as Project
        case '9517': return BusPresets.BUS_9517 as unknown as Project
        case 'tzen2': return BusPresets.BUS_TZEN2 as unknown as Project
        case 'tzen3': return BusPresets.BUS_TZEN3 as unknown as Project
        case 'tzen5': return BusPresets.BUS_TZEN5 as unknown as Project
        case 'bords-de-marne': return BusPresets.BUS_BORDS_DE_MARNE as unknown as Project
        case 'entre-seine': return BusPresets.BUS_ENTRE_SEINE as unknown as Project
        case 'eve': return BusPresets.BUS_EVE as unknown as Project
        case 'altival': return BusPresets.BUS_ALTIVAL as unknown as Project
        case 'senia-orly': return BusPresets.BUS_SENIA_ORLY as unknown as Project
        case 'mantois': return BusPresets.BUS_MANTOIS as unknown as Project
        // Canevas sans arrêts inventés ; ce ne sont PAS des plans officiels.
        case 'est-eclair': return BusPresets.BUS_EST_ECLAIR as unknown as Project
        case 'bus-des-lacs': return BusPresets.BUS_DES_LACS as unknown as Project
        case 'massy-champarts': return BusPresets.BUS_MASSY_CHAMPARTS as unknown as Project
        default: return null
      }

    case 'METRO':

      switch (index.$builtinLineIndex.index) {

        case '1':

          return Metros.METRO_1 as unknown as Project

        case '2':

          return Metros.METRO_2 as unknown as Project

        case '3':

          return Metros.METRO_3 as unknown as Project

        case '3bis':

          return Metros.METRO_3_bis as unknown as Project

        case '4':

          return Metros.METRO_4 as unknown as Project

        case '5':

          return Metros.METRO_5 as unknown as Project

        case '6':

          return Metros.METRO_6 as unknown as Project

        case '7':

          return Metros.METRO_7 as unknown as Project

        case '7bis':

          return Metros.METRO_7_bis as unknown as Project

        case '8':

          return Metros.METRO_8 as unknown as Project

        case '9':

          return Metros.METRO_9 as unknown as Project

        case '10':

          return Metros.METRO_10 as unknown as Project

        case '11':

          return Metros.METRO_11 as unknown as Project

        case '12':

          return Metros.METRO_12 as unknown as Project

        case '13':

          return Metros.METRO_13 as unknown as Project

        case '14':

          return Metros.METRO_14 as unknown as Project

        case '15':

          return Metros.METRO_15 as unknown as Project

        case '16':

          return Metros.METRO_16 as unknown as Project

        case '17':

          return Metros.METRO_17 as unknown as Project

        case '18':

          return Metros.METRO_18 as unknown as Project

        case '19':

          return Metros.METRO_19 as unknown as Project

        default:

          return null

      }

    case 'RER':

      switch (index.$builtinLineIndex.index) {

        case 'A':

          return Rers.RER_A as unknown as Project

        case 'B':

          return Rers.RER_B as unknown as Project

        case 'C':

          return Rers.RER_C as unknown as Project

        case 'D':

          return Rers.RER_D as unknown as Project

        case 'E':

          return Rers.RER_E as unknown as Project

        default:

          return null

      }

    case 'TRAIN':

      switch (index.$builtinLineIndex.index) {

        case 'H':

          return Trains.TRAIN_H as unknown as Project

        case 'J':

          return Trains.TRAIN_J as unknown as Project

        case 'K':

          return Trains.TRAIN_K as unknown as Project

        case 'L':

          return Trains.TRAIN_L as unknown as Project

        case 'N':

          return Trains.TRAIN_N as unknown as Project

        case 'P':

          return Trains.TRAIN_P as unknown as Project

        case 'R':

          return Trains.TRAIN_R as unknown as Project

        case 'S':
          // Le fichier utilisateur conserve son indice personnalisé.
          // L'instance chargée par le préréglage reçoit une identité
          // intégrée S, sans dépendre de la bibliothèque personnelle.
          return {
            ...Trains.TRAIN_S,
            line: {
              ...Trains.TRAIN_S.line,
              index: { mode: 'TRAIN', $builtinLineIndex: { index: 'S' } },
            },
          } as unknown as Project

        case 'U':

          return Trains.TRAIN_U as unknown as Project

        case 'V':

          return Trains.TRAIN_V as unknown as Project

        case 'Y':

          return Trains.TRAIN_Y as unknown as Project

        default:

          return null

      }

    // Les quatre tram-trains possèdent déjà des plans complets historiques
    // dans les préréglages Tramway. Les réutiliser sans modifier la source.
    case 'TRAM_TRAIN': {
      const tramIndex = index.$builtinLineIndex.index
      if (!['4', '11', '12', '13'].includes(tramIndex)) return null

      const original = getPreset('TRAM', {
        mode: 'TRAM',
        $builtinLineIndex: { index: tramIndex },
      })
      if (original === null) return null

      return {
        ...original,
        line: {
          ...original.line,
          mode: 'TRAM_TRAIN',
          index: {
            mode: 'TRAM_TRAIN',
            $builtinLineIndex: { index: tramIndex },
          },
        },
      }
    }

    case 'TRAM':

      switch (index.$builtinLineIndex.index) {

        case '1':

          return Trams.TRAM_1 as unknown as Project

        case '2':

          return Trams.TRAM_2 as unknown as Project

        case '3a':

          return Trams.TRAM_3A as unknown as Project

        case '3b':

          return Trams.TRAM_3B as unknown as Project

        case '4':

          return Trams.TRAM_4 as unknown as Project

        case '5':

          return Trams.TRAM_5 as unknown as Project

        case '6':

          return Trams.TRAM_6 as unknown as Project

        case '7':

          return Trams.TRAM_7 as unknown as Project

        case '8':

          return Trams.TRAM_8 as unknown as Project

        case '9':

          return Trams.TRAM_9 as unknown as Project

        case '10':

          return Trams.TRAM_10 as unknown as Project

        case '11':

          return Trams.TRAM_11 as unknown as Project

        case '12':

          return Trams.TRAM_12 as unknown as Project

        case '13':

          return Trams.TRAM_13 as unknown as Project

        case '14':

          return Trams.TRAM_14 as unknown as Project

        default:

          return null

      }

  }

  return null

}