import { describe, expect, it } from 'vitest'
import { projectPreviewAnnotation, previewAnnotationFontFactor } from './previewAnnotations'

describe('projections des annotations dans les aperçus', () => {
  it('reprojette un point central de l’éditeur dans n’importe quel format', () => {
    expect(projectPreviewAnnotation(50, 25, { widthEm: 100, heightEm: 50 })).toMatchObject({
      left: '50.000%', top: '50.000%', rightAnchored: false, bottomAnchored: false,
    })
    expect(projectPreviewAnnotation(240, 15, { widthEm: 480, heightEm: 30 })).toMatchObject({
      left: '50.000%', top: '50.000%',
    })
  })

  it('maintient les annotations à l’intérieur du plan en cas de valeurs extrêmes', () => {
    const reference = { widthEm: 90, heightEm: 125 }
    for (const [x, y] of [[-120, -20], [99999, 99999], [Number.NaN, Infinity]]) {
      const position = projectPreviewAnnotation(x, y, reference)
      expect(Number.parseFloat(position.left)).toBeGreaterThanOrEqual(2.5)
      expect(Number.parseFloat(position.left)).toBeLessThanOrEqual(97.5)
      expect(Number.parseFloat(position.top)).toBeGreaterThanOrEqual(4)
      expect(Number.parseFloat(position.top)).toBeLessThanOrEqual(96)
    }
  })

  it('oriente vers l’intérieur du papier les annotations près des bords', () => {
    const last = projectPreviewAnnotation(95, 95, { widthEm: 100, heightEm: 100 })
    expect(last.rightAnchored).toBe(true)
    expect(last.bottomAnchored).toBe(true)
  })

  it('adapte la typographie aux onze styles d’aperçu', () => {
    for (const mode of ['SNCF', 'RATP', 'TCL', 'RTM', 'ILEVIA', 'STAR', 'TBM', 'BIBUS', 'TISSEO', 'ASTUCE', 'CLU_DESIGN']) {
      expect(previewAnnotationFontFactor(mode)).toBeGreaterThan(.5)
      expect(previewAnnotationFontFactor(mode)).toBeLessThanOrEqual(1)
    }
  })
})
