/** Exécuter avec : node --experimental-strip-types scripts/test-editor-layout.mjs */
import assert from 'node:assert/strict'
import { angledLabelWidthEm, stopGapEm, oneWayLoopMergeRow, annotationPositionInViewport } from '../core/schematic/editorLayout.ts'

assert(angledLabelWidthEm('Victor Hugo', false) > angledLabelWidthEm('Hugo', false))
assert(angledLabelWidthEm('Gustave\nCourbet', false) > angledLabelWidthEm('Gustave', false))
assert(angledLabelWidthEm('A very very very very long station name', false) <= 17)
assert(angledLabelWidthEm('A', true) > 0)
assert.equal(stopGapEm(0, true), 0)
assert.equal(stopGapEm(100, true), 16)
assert.equal(stopGapEm(-100, true), -16)
assert.equal(stopGapEm(100, false), 0)
assert.equal(stopGapEm(Number.NaN, true), 0)
assert.equal(stopGapEm(999, true), 16)
assert.equal(oneWayLoopMergeRow(5, 0, 0), 9)
assert.equal(oneWayLoopMergeRow(5, 1, 3), 10)
assert.equal(oneWayLoopMergeRow(5, 5, 1), 12)
// Une annotation doit apparaître dans la portion du plan actuellement visible.
const scrolled = annotationPositionInViewport(
  { left: -500, top: -300, width: 1800, height: 1200 },
  { left: 0, top: 0, width: 1000, height: 700 },
  20,
)
const annotationScreenLeft = -500 + scrolled.x * 20
const annotationScreenTop = -300 + scrolled.y * 20
assert(annotationScreenLeft >= 0 && annotationScreenLeft <= 1000)
assert(annotationScreenTop >= 0 && annotationScreenTop <= 700)
const atOrigin = annotationPositionInViewport(
  { left: 100, top: 100, width: 600, height: 450 },
  { left: 0, top: 0, width: 1200, height: 800 },
  16,
)
assert(atOrigin.x >= 0 && atOrigin.y >= 0)
const tiny = annotationPositionInViewport(
  { left: 50, top: 40, width: 80, height: 60 },
  { left: 0, top: 0, width: 1200, height: 800 },
  0,
)
assert.equal(tiny.x, 0)
assert(tiny.y >= 0 && tiny.y <= 1)
console.log('16 vérifications : espacement, boucle et annotation visible réussies.')
