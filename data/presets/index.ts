/** CLU preset catalogue. Only the selected route is downloaded. */
const files = import.meta.glob(['./{bus,metro,rer,train,tram,val,cable,funicular}/*.json', '!./bus/sources.json'], { import: 'default' }) as Record<string, () => Promise<unknown>>

const paths: Partial<Record<Mode, Record<string, string>>> = {
  BUS: {
    "tvm": './bus/bus_tvm.json',
    "393": './bus/bus_393.json',
    "tzen1": './bus/bus_tzen1.json',
    "tzen4": './bus/bus_tzen4.json',
    "1620": './bus/bus_1620.json',
    "3702": './bus/bus_3702.json',
    "9111": './bus/bus_9111.json',
    "orlybus": './bus/bus_orlybus.json',
    "9517": './bus/bus_9517.json',
    "tzen2": './bus/bus_tzen2.json',
    "tzen3": './bus/bus_tzen3.json',
    "tzen5": './bus/bus_tzen5.json',
    "bords-de-marne": './bus/bus_bords_de_marne.json',
    "entre-seine": './bus/bus_entre_seine.json',
    "eve": './bus/bus_eve.json',
    "altival": './bus/bus_altival.json',
    "senia-orly": './bus/bus_senia_orly.json',
    "mantois": './bus/bus_mantois.json',
    "est-eclair": './bus/bus_est_eclair.json',
    "bus-des-lacs": './bus/bus_des_lacs.json',
    "massy-champarts": './bus/bus_massy_champarts.json',
  },
  METRO: {
    "1": './metro/metro_1.json',
    "2": './metro/metro_2.json',
    "3": './metro/metro_3.json',
    "3bis": './metro/metro_3bis.json',
    "4": './metro/metro_4.json',
    "5": './metro/metro_5.json',
    "6": './metro/metro_6.json',
    "7": './metro/metro_7.json',
    "7bis": './metro/metro_7bis.json',
    "8": './metro/metro_8.json',
    "9": './metro/metro_9.json',
    "10": './metro/metro_10.json',
    "11": './metro/metro_11.json',
    "12": './metro/metro_12.json',
    "13": './metro/metro_13.json',
    "14": './metro/metro_14.json',
    "15": './metro/metro_15.json',
    "16": './metro/metro_16.json',
    "17": './metro/metro_17.json',
    "18": './metro/metro_18.json',
    "19": './metro/metro_19.json',
  },
  RER: {
    "A": './rer/rer_a.json',
    "B": './rer/rer_b.json',
    "C": './rer/rer_c.json',
    "D": './rer/rer_d.json',
    "E": './rer/rer_e.json',
  },
  TRAIN: {
    "H": './train/train_h.json',
    "J": './train/train_j.json',
    "K": './train/train_k.json',
    "L": './train/train_l.json',
    "N": './train/train_n.json',
    "P": './train/train_p.json',
    "R": './train/train_r.json',
    "U": './train/train_u.json',
    "V": './train/train_v.json',
    "Y": './train/train_y.json',
    "S": './train/train_s.json',
  },
  TRAM: {
    "1": './tram/tram_1.json',
    "2": './tram/tram_2.json',
    "3a": './tram/tram_3a.json',
    "3b": './tram/tram_3b.json',
    "4": './tram/tram_4.json',
    "5": './tram/tram_5.json',
    "6": './tram/tram_6.json',
    "7": './tram/tram_7.json',
    "8": './tram/tram_8.json',
    "9": './tram/tram_9.json',
    "10": './tram/tram_10.json',
    "11": './tram/tram_11.json',
    "12": './tram/tram_12.json',
    "13": './tram/tram_13.json',
    "14": './tram/tram_14.json',
  },
  VAL: {
    "cdgval": './val/val_cdg.json',
    "orlyval": './val/val_orly.json',
  },
  CABLE: {
    "1": './cable/cable_c1.json',
  },
  FUNICULAR: {
    "montmartre": './funicular/funicular_montmartre.json',
  },
  TRAM_TRAIN: {
    "4": './tram/tram_4.json',
    "11": './tram/tram_11.json',
    "12": './tram/tram_12.json',
    "13": './tram/tram_13.json',
  },
}

function presetPath(mode: Mode, index: LineIndex): string | undefined {
  if (!('$builtinLineIndex' in index)) return undefined
  const group = Object.hasOwn(paths, mode) ? paths[mode] : undefined
  const key = index.$builtinLineIndex.index
  return group && Object.hasOwn(group, key) ? group[key] : undefined
}

export function hasPreset(mode: Mode, index: LineIndex): boolean {
  const path = presetPath(mode, index)
  return !!path && Object.hasOwn(files, path)
}

export async function getPreset(mode: Mode, index: LineIndex): Promise<Project | null> {
  const path = presetPath(mode, index)
  if (!path || !Object.hasOwn(files, path)) return null
  const raw = await files[path]()
  if (!raw || typeof raw !== 'object' || !('line' in raw)) throw new Error('Préréglage invalide')
  const project = structuredClone(raw) as Project
  if (!project.line || !Array.isArray(project.line.topology)) throw new Error('Préréglage invalide')
  // Special exports and tram-trains retain their complete original geometry.
  if ('$builtinLineIndex' in index && (['VAL', 'CABLE', 'FUNICULAR', 'TRAM_TRAIN'].includes(mode) || (mode === 'TRAIN' && index.$builtinLineIndex.index === 'S'))) {
    project.line.mode = mode
    project.line.index = { mode, $builtinLineIndex: { index: index.$builtinLineIndex.index } }
  }
  return project
}

/** Catalogue metadata without eagerly loading route JSON. */
export function listPresets():{mode:Mode;index:string}[]{return Object.entries(paths).flatMap(([mode,group])=>Object.entries(group).filter(([,path])=>Object.hasOwn(files,path)).map(([index])=>({mode:mode as Mode,index})))}
