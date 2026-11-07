import { describe, expect, it } from 'vitest'
import {
  clampEditorViewZoom,
  fitEditorViewZoom,
  initialEditorViewZoom,
  stopMarkerBridgeEdge,
} from './editorViewportZoom'

describe('CLU Éditeur V6.5 — échelle de consultation', () => {
  it('ouvre un plan desktop dézoomé même lorsque le navigateur reste à 100 %', () => {
    expect(initialEditorViewZoom(1920)).toBe(.55)
    expect(initialEditorViewZoom(1280)).toBe(.62)
    expect(initialEditorViewZoom(800)).toBe(.78)
    expect(initialEditorViewZoom(390)).toBe(1)
  })
  it('garantit des bornes et une valeur finie', () => {
    expect(clampEditorViewZoom(-1)).toBe(.10)
    expect(clampEditorViewZoom(9)).toBe(1.8)
    expect(clampEditorViewZoom(Number.NaN)).toBe(1)
  })
  it('ajuste le papier à la fenêtre sans toucher aux données du projet', () => {
    const zoom = fitEditorViewZoom(.55, { width: 1440, height: 800 }, { width: 3000, height: 1200 })
    expect(zoom).toBeGreaterThan(.1)
    expect(zoom).toBeLessThan(.55)
    expect(fitEditorViewZoom(.55, { width: 1440, height: 800 }, { width: 0, height: 0 })).toBe(.55)
  })
})

describe('CLU Éditeur V6.5 — raccord au cercle d’arrêt', () => {
  it('fait démarrer la ligne sous le bord du cercle sans le traverser', () => {
    expect(stopMarkerBridgeEdge({ top: 100, bottom: 120 }, 50, false)).toBe(71)
  })
  it('respecte les arrêts inversés au-dessus du cercle', () => {
    expect(stopMarkerBridgeEdge({ top: 100, bottom: 120 }, 50, true)).toBe(49)
  })
})
