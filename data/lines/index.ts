import { BUS_LINES, BUS_SERVICE_PRESETS, BUS_PROJECT_PRESETS } from './bus'
import { CABLE_LINES } from './cable'
import { VAL_LINES } from './val'
import { TRAMTRAIN_LINES } from './tramtrain'
import { FUNICULAR_LINES } from './funicular'
import { METRO_LINES } from './metro'
import { RER_LINES } from './rer'
import { TRAM_LINES } from './tram'
import { TRANSILIEN_LINES } from './transilien'

const BUILTIN_LINES: IndexChoice<BuiltinLineIndex>[] = Array.of(
  ...BUS_LINES,
  ...CABLE_LINES,
  ...VAL_LINES,
  ...TRAMTRAIN_LINES,
  ...FUNICULAR_LINES,
  ...METRO_LINES,
  ...RER_LINES,
  ...TRAM_LINES,
  ...TRANSILIEN_LINES,
)

export {
  BUILTIN_LINES,
  BUS_LINES,
  BUS_SERVICE_PRESETS,
  BUS_PROJECT_PRESETS,
  CABLE_LINES,
  VAL_LINES,
  TRAMTRAIN_LINES,
  FUNICULAR_LINES,
  METRO_LINES,
  RER_LINES,
  TRAM_LINES,
  TRANSILIEN_LINES,
}

export function getLinesByMode(mode: Mode | null): IndexChoice<BuiltinLineIndex>[] {
  return BUILTIN_LINES.filter(it => it.value?.mode === mode)
}

export function findLineByValue(index: BuiltinLineIndex): IndexChoice<BuiltinLineIndex> | null {
  return getLinesByMode(index.mode)
    .find(it => it.value.$builtinLineIndex.index === index.$builtinLineIndex.index) ?? null
}
