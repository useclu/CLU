import { describe, expect, it } from 'vitest'
import { modeToShape } from '../data/modes'
import { getLinesByMode } from '../data/lines'
import {
  modeToDotsColorPolicy,
  modeToLineStyle,
  modeToLineThickness,
} from './properties'
import { clampEditorViewZoom, fitEditorViewZoom } from './editorViewportZoom'

describe('éditeur V6.6 — familles de transport', () => {
  it('rend VAL comme le métro', () => {
    expect(modeToShape('VAL')).toBe('CIRCLE')
    expect(modeToLineThickness('VAL')).toBe(modeToLineThickness('METRO'))
    expect(modeToDotsColorPolicy('VAL')).toBe(modeToDotsColorPolicy('METRO'))
  })
  it('rend le tram-train et le funiculaire comme le tramway', () => {
    for (const mode of ['TRAM_TRAIN', 'FUNICULAR'] as const) {
      expect(modeToShape(mode)).toBe(modeToShape('TRAM'))
      expect(modeToLineStyle(mode)).toBe(modeToLineStyle('TRAM'))
      expect(modeToLineThickness(mode)).toBe(modeToLineThickness('TRAM'))
    }
  })
  it('propose les indices structurants demandés', () => {
    const indices = (mode: Mode) => new Set(getLinesByMode(mode).map(item => item.value.$builtinLineIndex.index))
    for (const id of ['tvm', '393', 'eve', 'entre-seine', 'bords-de-marne', '91.06']) expect(indices('BUS').has(id)).toBe(true)
    expect(indices('CABLE').has('1')).toBe(true)
    expect(indices('VAL').has('cdgval')).toBe(true)
    expect(indices('TRAM_TRAIN').has('12')).toBe(true)
    expect(indices('FUNICULAR').has('montmartre')).toBe(true)
  })
})

describe('éditeur V6.6 — zoom de consultation', () => {
  it('borne le zoom sans produire de NaN', () => {
    expect(clampEditorViewZoom(.3)).toBe(.3)
    expect(clampEditorViewZoom(0)).toBe(.1)
    expect(clampEditorViewZoom(Infinity)).toBe(1)
  })
  it('ajuste une grande feuille au viewport sans modifier ses données', () => {
    const paper = { width: 3200, height: 1600 }
    const original = { ...paper }
    const zoom = fitEditorViewZoom(1, { width: 1280, height: 800 }, paper)
    expect(zoom).toBeGreaterThan(.1)
    expect(zoom).toBeLessThan(1)
    expect(paper).toEqual(original)
  })
})
