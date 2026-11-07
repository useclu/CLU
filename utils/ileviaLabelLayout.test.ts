import { describe, expect, it } from 'vitest'
import {
  angledIleviaLabelBox,
  layoutIleviaRows,
  terminusIleviaLabelBox,
  type IleviaLabelBox,
} from './ileviaLabelLayout'

const laneY = 60
const textWidth = (name: string, font = 2.3) => name.length * 0.58 * font
const angled = (name: string, y = laneY) => angledIleviaLabelBox(textWidth(name), 2.3 * 1.06, -.35, -1.8, y)
const horizontal = (name: string, y: number, endpoint: 'START' | 'END') =>
  terminusIleviaLabelBox(textWidth(name, 3.35), 3.35 * 1.02, y, endpoint, 2.84, 3.35)

function assertNoOverlaps(rowModels: Array<{ rowIndex: number, width: number, boxes: IleviaLabelBox[] }>) {
  const layout = layoutIleviaRows(rowModels, 12)
  const labels = layout.flatMap((r, i) => rowModels[i]!.boxes.map(box => ({
    left: r.center + box.left, right: r.center + box.right,
    top: box.top, bottom: box.bottom,
  })))
  for (let a = 0; a < labels.length; a++) {
    for (let b = a + 1; b < labels.length; b++) {
      const l = labels[a]!, r = labels[b]!
      const overlapX = Math.min(l.right, r.right) - Math.max(l.left, r.left)
      const overlapY = Math.min(l.bottom, r.bottom) - Math.max(l.top, r.top)
      expect(overlapX <= 0 || overlapY <= 0).toBe(true)
    }
  }
  for (let i = 0; i < layout.length - 1; i++) {
    expect(layout[i]!.end).toBeCloseTo(layout[i + 1]!.start, 9)
    expect(layout[i]!.center).toBeLessThan(layout[i + 1]!.center)
  }
  return layout
}

describe('aperçu Ilévia — auto-dégagement', () => {
  it('évite les chevauchements des stations serrées, même plusieurs rangées plus loin', () => {
    const rows = [
      'Épinay-sur-Seine - Gare', 'Gilbert Bonnemaison', 'test', 'Lacépède',
      'Rose Bertin - Centre Commercial', 'Les Béatus', 'Les Mobiles', 'Blumenthal',
    ].map((name, rowIndex) => ({ rowIndex, width: 8.7, boxes: [angled(name)] }))
    const layout = assertNoOverlaps(rows)
    expect(layout[1]!.center - layout[0]!.center).toBeGreaterThan(9)
  })

  it('rehausse l’espacement seulement si les rectangles se touchent', () => {
    const a = layoutIleviaRows([0, 1, 2].map(rowIndex => ({
      rowIndex, width: 8.7, boxes: [angled('A')],
    })), 12)
    expect(a[1]!.center - a[0]!.center).toBeCloseTo(8.7, 7)
  })

  it('protège le titre horizontal de terminus des libellés voisins', () => {
    assertNoOverlaps([
      { rowIndex: 0, width: 9, boxes: [angled('Les Mobiles')] },
      { rowIndex: 1, width: 9, boxes: [horizontal('Villetaneuse Université', laneY, 'END')] },
      { rowIndex: 2, width: 9, boxes: [angled('Pablo Neruda')] },
    ])
  })

  it('ne rajoute pas d’espace inutile entre les stations de voies verticalement éloignées', () => {
    const r = layoutIleviaRows([
      { rowIndex: 0, width: 9, boxes: [angled('Épinay-sur-Seine - Gare', 40)] },
      { rowIndex: 1, width: 9, boxes: [angled('Gilbert Bonnemaison', 150)] },
    ], 12)
    expect(r[1]!.center - r[0]!.center).toBe(9)
  })

  it('conserve les mêmes positions à chaque recalcul et les embranchements continus', () => {
    const rows = [
      { rowIndex: 12, width: 17, boxes: [angled('Nom de station particulièrement long')] },
      { rowIndex: 13, width: 26, boxes: [] },
      { rowIndex: 14, width: 10, boxes: [angled('Centre Commercial')] },
    ]
    expect(layoutIleviaRows(rows, 8)).toEqual(layoutIleviaRows(rows, 8))
    assertNoOverlaps(rows)
  })

  it('calcule des boîtes finies pour les libellés multilignes', () => {
    const rect = angledIleviaLabelBox(30, 7, -.35, -1.8, 60)
    expect(rect.right).toBeGreaterThan(20)
    expect(rect.top).toBeLessThan(40)
    expect(rect.bottom).toBeLessThan(60)
  })
})
