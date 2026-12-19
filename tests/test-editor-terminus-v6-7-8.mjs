/*
 * Regression checks for terminal rails in every editor transport mode.
 * Synthetic measured DOM + the real RER C topology; no save is rewritten.
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import ts from 'typescript'

const sourceFile = new URL('../components/editor/parts/elements/sections/children/Branch.vue', import.meta.url)
const source = readFileSync(sourceFile, 'utf8')
const start = source.indexOf('function isUnconnectedOuterBranchEnd(')
const end = source.indexOf('function visibleRailBounds()', start)
assert.ok(start > -1 && end > start, 'terminal geometry functions present')
const js = ts.transpileModule(source.slice(start, end), {
  compilerOptions: { target: ts.ScriptTarget.ES2022 },
}).outputText

const modes = [
  'BOAT', 'BRT', 'BUS', 'CABLE', 'METRO', 'NOCTILIEN',
  'RER', 'TRAIN', 'TRAIN_RER', 'TRAM', 'TRAM_TRAIN',
  'FUNICULAR', 'VAL', 'VELO',
]

function item(classes = [], kind = null) {
  const set = new Set(classes)
  return {
    classList: { contains: c => set.has(c) },
    getAttribute: key => key === 'data-section-element-kind' ? kind : null,
    previousElementSibling: null,
    nextElementSibling: null,
  }
}

function linkSiblings(items) {
  items.forEach((child, i) => {
    child.previousElementSibling = items[i - 1] ?? null
    child.nextElementSibling = items[i + 1] ?? null
  })
  return items
}

function scenario({
  mode = 'CABLE', lineCount = 1,
  lastTerminus = false, lastName = 'Pointe du Lac',
  firstTerminus = false, lastOffLine = false,
  neighbour = false, neighbourIsAnnotation = false,
  nextSection = false, previousSection = false,
  inner = false, outerContinuation = false, tramHorizontal = false,
  followedByLoop = false, followedByOneWayLoop = false,
  followedBySpacer = false,
  lastStopX = 80, branchWidth = 480,
  sectionElements = null, sectionIndex = 0,
} = {}) {
  const section = item(inner ? ['section', 'inner'] : ['section'])
  if (inner) {
    const parallel = item(['parallel-branches'])
    const outside = item(['section-element'], 'PARALLEL_BRANCHES')
    if (outerContinuation) linkSiblings([outside, item(['section-element'], 'FORK')])
    section.closest = selector => selector === '.parallel-branches' ? parallel : null
    parallel.closest = selector => selector === '.section-element' ? outside : null
  }
  let sectionElement
  if (sectionElements) {
    const siblings = linkSiblings(sectionElements.map(e => item(['section-element'], e)))
    sectionElement = siblings[sectionIndex]
  } else {
    sectionElement = item(['section-element'])
    if (neighbour) {
      linkSiblings([sectionElement, item(['section-element'], neighbourIsAnnotation ? 'ANNOTATION' : 'FORK')])
    }
  }
  if (nextSection) section.nextElementSibling = item(['section'])
  if (previousSection) section.previousElementSibling = item(['section'])
  const host = {
    closest(selector) {
      if (selector === '.section-element') return sectionElement
      if (selector === '.section') return section
      return null
    },
  }
  const stops = [
    { id: 'first', $stop: { terminus: firstTerminus } },
    { id: 'last', $stop: { terminus: lastTerminus, name: lastName, offLine: lastOffLine } },
  ]
  const elements = [...stops]
  if (followedBySpacer) elements.push({ id: 'spacer', $spacer: {} })
  if (followedByLoop) elements.push({ id: 'loop', $loop: {} })
  if (followedByOneWayLoop) elements.push({ id: 'oneway', $oneWayLoop: {} })
  const context = {
    el: { value: host },
    line: { value: { querySelector: () => ({ id: 'rail' }) } },
    project: { line: { mode } },
    branchLines: { value: Array.from({ length: lineCount }) },
    isTramHorizontal: { value: tramHorizontal },
    branchStops: { value: stops },
    elements: { value: elements },
    branchLength: { value: branchWidth },
    horizontalTerminusStartX: { value: 999 },
    horizontalTerminusEndX: { value: 999 },
    findStopElement: id => ({ id }),
    stopAnchorX: node => node.id === 'first' ? 32 : lastStopX,
    editorLayoutRect: () => ({ left: 0, top: 0, width: branchWidth, height: 20 }),
  }
  vm.runInNewContext(`${js}\nupdateHorizontalTerminusBounds()`, context)
  return [context.horizontalTerminusStartX.value, context.horizontalTerminusEndX.value]
}

let checks = 0
function check(label, settings, expected) {
  assert.deepEqual(scenario(settings), expected, label)
  checks++
}

for (const mode of modes) {
  check(`isolated final stop with a name, ${mode}`, { mode }, [null, 80])
  check(`no final name, ${mode}`, { mode, lastName: '' }, [null, 80])
  check(`name widens branch but not the rail, ${mode}`, { mode, branchWidth: 700 }, [null, 80])
  check(`fork continues, ${mode}`, { mode, neighbour: true }, [null, null])
  check(`free inner branch ends, ${mode}`, { mode, inner: true }, [null, 80])
  check(`inner branch followed by a parent junction, ${mode}`, { mode, inner: true, outerContinuation: true }, [null, null])
  check(`another Section follows, ${mode}`, { mode, nextSection: true }, [null, null])
  check(`multiple lines are drawn, ${mode}`, { mode, lineCount: 2 }, [null, null])
  check(`loop follows, ${mode}`, { mode, followedByLoop: true }, [null, null])
  check(`one-way loop follows, ${mode}`, { mode, followedByOneWayLoop: true }, [null, null])
  check(`annotation follows, ${mode}`, { mode, neighbour: true, neighbourIsAnnotation: true }, [null, 80])
  check(`spacer is not a continuation, ${mode}`, { mode, followedBySpacer: true }, [null, 80])
  check(`offline stop keeps special overlay, ${mode}`, { mode, lastOffLine: true }, [null, null])
  check(`real first terminus, ${mode}`, { mode, firstTerminus: true }, [32, 80])
  check(`connected first stop never clipped, ${mode}`, { mode, firstTerminus: true, previousSection: true }, [null, 80])
}

check('historical horizontal tram terminal retained', { mode: 'TRAM', tramHorizontal: true, lastTerminus: true }, [null, 80])
check('horizontal tram without a following section ends at the circle', { mode: 'TRAM', tramHorizontal: true }, [null, 80])
check('horizontal tram-train terminal retained', { mode: 'TRAM_TRAIN', tramHorizontal: true, lastTerminus: true }, [null, 80])
check('Câble C1 matches screenshot Pointe du Lac', { mode: 'CABLE', lastStopX: 80, branchWidth: 480, lastName: 'Pointe du Lac' }, [null, 80])
check('paired fork does not trim', { mode: 'CABLE', sectionElements: ['FORK', 'BRANCH', 'PARALLEL_BRANCHES'], sectionIndex: 1 }, [null, null])
check('RER C Massy terminal in inner parallel branch', { mode: 'RER', inner: true, lastTerminus: true, lastName: 'Massy – Palaiseau' }, [null, 80])
check('RER parallel branch at a real free end is trimmed even if the Terminus setting is off', { mode: 'RER', inner: true, lastTerminus: false }, [null, 80])
check('RER parallel terminal preceding a fork must stay connected', { mode: 'RER', inner: true, lastTerminus: true, neighbour: true }, [null, null])
check('RER outer section containing terminal branch but followed by a section stays connected', { mode: 'RER', lastTerminus: true, nextSection: true }, [null, null])

check('last branch after a fork can physically end', { mode: 'CABLE', sectionElements: ['FORK', 'BRANCH'], sectionIndex: 1 }, [null, 80])

// Montargis (Transilien R): an explicit terminal inside a nested parallel
// section must not inherit the later fork of a different sibling route.
check('Montargis: explicit inner terminal despite parent fork', {
  mode: 'TRAIN', inner: true, outerContinuation: true,
  lastTerminus: true, lastName: 'Montargis',
  branchWidth: 320, lastStopX: 115,
}, [null, 115])
check('nested branch without terminal flag still inherits parent continuation', {
  mode: 'TRAIN', inner: true, outerContinuation: true,
  lastTerminus: false,
}, [null, null])
check('even an explicit nested terminal must not cut a local next fork', {
  mode: 'TRAIN', inner: true, outerContinuation: true,
  lastTerminus: true, neighbour: true,
}, [null, null])
check('even an explicit nested terminal must not cut a second local branch', {
  mode: 'TRAIN', inner: true, outerContinuation: true,
  lastTerminus: true, sectionElements: ['BRANCH','BRANCH'], sectionIndex: 0,
}, [null, null])
check('terminal on multiple train tracks must not trim the whole corridor', {
  mode: 'TRAIN', inner: true, outerContinuation: true,
  lastTerminus: true, lineCount: 2,
}, [null, null])
check('terminal with a loop after it must remain connected', {
  mode: 'TRAIN', inner: true, outerContinuation: true,
  lastTerminus: true, followedByLoop: true,
}, [null, null])

// Confirm the exact official local preset triggers this case, rather than
// relying only on a synthetic name that happens to match the screenshot.
const trainR = JSON.parse(readFileSync(new URL('../data/presets/train/train_r.json', import.meta.url), 'utf8'))
const montargisMatches = []
function scanTrainR(sections, nestedDepth = 0, hasParentContinuation = false) {
  for (const section of sections) {
    const members = section.$lineSection.elements
    members.forEach((element, i) => {
      if (element.$branch) {
        const lastStop = element.$branch.elements.filter(item => item.$stop).at(-1)?.$stop
        if (lastStop?.name === 'Montargis') {
          montargisMatches.push({ lastStop, nestedDepth, hasParentContinuation,
            branch: element.$branch })
        }
      }
      if (element.$parallelBranches) {
        scanTrainR(element.$parallelBranches.sections,
          nestedDepth + 1, hasParentContinuation || members.slice(i + 1).some(e => e.$branch || e.$fork))
      }
    })
  }
}
scanTrainR(trainR.line.topology)
assert.equal(montargisMatches.length, 1, 'Transilien R must contain precisely one Montargis terminus')
assert.equal(montargisMatches[0].lastStop.terminus, true)
assert.ok(montargisMatches[0].nestedDepth >= 2, 'Montargis is nested in parallel branches')
assert.equal(montargisMatches[0].hasParentContinuation, true,
  'the misleading parent continuation is present in the real preset')
assert.equal(montargisMatches[0].branch.additionalLines.length, 0)

// Reproduce actual topology rather than assuming an entire transport category
// is safe or unsafe. Every RER C branch embedded in a Fork or adjacent to
// another topological section must remain untrimmed.
const rerC = JSON.parse(readFileSync(new URL('../data/presets/rer/rer_c.json', import.meta.url), 'utf8'))
let rerBranches = 0
function walkRerC(sections, inner = false, outerHasContinuation = false) {
  for (const section of sections) {
    const elements = section.$lineSection.elements
    const kinds = elements.map(e => {
      if (e.$branch) return 'BRANCH'
      if (e.$fork) return 'FORK'
      if (e.$parallelBranches) return 'PARALLEL_BRANCHES'
      if (e.$annotation) return 'ANNOTATION'
      return 'OTHER'
    })
    elements.forEach((el, index) => {
      const hasFollowingTopology = kinds.slice(index + 1).some(kind => kind !== 'ANNOTATION')
      if (el.$branch) {
        rerBranches++
        const stops = el.$branch.elements.filter(child => child.$stop)
        const actualLast = stops.at(-1)?.$stop
        const expectedTrim = !hasFollowingTopology && !outerHasContinuation
        check(`real RER C branch ${el.id}`, {
          mode: 'RER', inner, outerContinuation: outerHasContinuation,
          sectionElements: kinds, sectionIndex: index,
          lastTerminus: actualLast?.terminus === true,
        }, [null, expectedTrim ? 80 : null])
      }
      if (el.$parallelBranches) walkRerC(el.$parallelBranches.sections, true, outerHasContinuation || hasFollowingTopology)
      if (el.$fork?.sections) walkRerC(el.$fork.sections, true, outerHasContinuation || hasFollowingTopology)
    })
  }
}
walkRerC(rerC.line.topology)
assert.ok(rerBranches >= 6, `expected multiple RER C branches, found ${rerBranches}`)
console.log(`PASS ${checks} rail-end tests across ${modes.length} modes and ${rerBranches} real RER C branches`)
