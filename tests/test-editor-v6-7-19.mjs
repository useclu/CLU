import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import ts from 'typescript'

const branchFile = fs.readFileSync('components/editor/parts/elements/sections/children/Branch.vue', 'utf8')
const mapEditor = fs.readFileSync('components/editor/MapEditor.vue', 'utf8')
const selector = fs.readFileSync('components/navigation/dialogs/PresetSelector.vue', 'utf8')
const rerC = JSON.parse(fs.readFileSync('data/presets/rer/rer_c.json', 'utf8'))
const outer = rerC.line.topology[0].$lineSection.elements
const branchData = outer[4].$parallelBranches.sections[1].$lineSection.elements[0].$branch
assert.equal(outer.length, 5)
assert.equal('$parallelBranches' in outer[4], true)
assert.equal(branchData.elements.at(-1).$stop.name.includes('Massy'), true)
assert.equal(branchData.elements.at(-1).$stop.terminus, true)

const extract = (begin, end) => {
  const from = branchFile.indexOf(`function ${begin}(`)
  const to = branchFile.indexOf(`function ${end}(`, from + 1)
  assert.ok(from !== -1 && to !== -1)
  return branchFile.slice(from, to)
}
const code = ts.transpileModule(
  extract('stopAnchorX', 'isUnconnectedOuterBranchEnd')
  + extract('isUnconnectedOuterBranchEnd', 'updateHorizontalTerminusBounds')
  + extract('updateHorizontalTerminusBounds', 'visibleRailBounds'),
  { compilerOptions: { target: ts.ScriptTarget.ES2022 } },
).outputText
class MockElement {
  constructor(classes = [], kind = '') {
    this.classes = new Set(classes)
    this.classList = { contains: x => this.classes.has(x) }
    this.kind = kind
    this.previousElementSibling = null
    this.nextElementSibling = null
    this.parents = new Map()
  }
  getAttribute(name) { return name === 'data-section-element-kind' ? this.kind : null }
  closest(sel) { return this.parents.get(sel) ?? null }
}
const testCase = ({ joined = false, terminus = true, trailingLoop = false, lastName = 'Massy – Palaiseau' } = {}) => {
  const section = new MockElement(['section', 'inner'])
  const branchElement = new MockElement(['section-element'], 'BRANCH')
  const parallel = new MockElement(['parallel-branches'])
  const outerElement = new MockElement(['section-element'], 'PARALLEL_BRANCHES')
  if (joined) {
    const join = new MockElement(['section-element'], 'FORK')
    outerElement.nextElementSibling = join
    join.previousElementSibling = outerElement
  }
  parallel.parents.set('.section-element', outerElement)
  section.parents.set('.parallel-branches', parallel)
  const svg = { rect: { left: 100, top: 100, width: 500, height: 50 } }
  const marker = { rect: { left: 320, top: 100, width: 20, height: 20 } }
  const stop = { rect: { left: 300, top: 60, width: 80, height: 120 }, querySelector() { return marker } }
  const branchHost = {
    closest(selector) {
      return selector === '.section-element' ? branchElement : selector === '.section' ? section : null
    },
  }
  const firstStop = { id: 'first', $stop: { terminus: false } }
  const lastStop = { id: 'massy', $stop: { name: lastName, terminus, offLine: false } }
  const elements = [firstStop, lastStop]
  if (trailingLoop) elements.push({ id: 'loop', $loop: {} })
  const ctx = {
    el: { value: { ...branchHost } },
    line: { value: { querySelector: () => svg } },
    branchLength: { value: 500 },
    branchLines: { value: [{ id: 'primary' }] },
    branchStops: { value: [firstStop, lastStop] },
    elements: { value: elements },
    isTramHorizontal: { value: false },
    horizontalTerminusStartX: { value: null },
    horizontalTerminusEndX: { value: null },
    findStopElement: id => id === 'massy' ? stop : null,
    editorLayoutRect: node => node.rect,
  }
  vm.runInNewContext(code + '; updateHorizontalTerminusBounds()', ctx)
  return ctx.horizontalTerminusEndX.value
}
assert.equal(testCase(), 230, 'Terminus libre dans la dernière branche parallèle')
assert.equal(testCase({ terminus: false }), 230, 'Le nom/option Terminus ne rallonge pas une voie libre')
assert.equal(testCase({ joined: true, terminus: false }), null, 'Une jonction parent reste intacte si la branche ne termine pas explicitement')
assert.equal(testCase({ joined: true }), 230, 'Un terminus explicite dans la sous-branche reste indépendant de la fourche parente')
assert.equal(testCase({ trailingLoop: true }), null, 'La boucle finale conserve sa voie')
assert.ok(mapEditor.includes("window.addEventListener('clu-editor:preset-loaded', resetPresetViewport)"))
assert.ok(mapEditor.includes("window.removeEventListener('clu-editor:preset-loaded', resetPresetViewport)"))
assert.ok(selector.includes("window.dispatchEvent(new Event('clu-editor:preset-loaded'))"))
assert.equal(mapEditor.includes('() => line.value.topology,'), false, 'Pas de recentrage au déplacement/undo')
console.log('V6.7.19 : terminus Massy (nommé ou non), jonction, boucle et chargement de préréglage : OK')
