/**
 * RER C parallel-branch join geometry checks: no save/preset rewritten.
 * The real Fork.vue function is evaluated with measured DOM rectangles.
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import ts from 'typescript'

const file = new URL('../components/editor/parts/elements/sections/children/Fork.vue', import.meta.url)
const source = readFileSync(file, 'utf8')
const start = source.indexOf('let pairedJoinMarginPx = 0')
const end = source.indexOf('const legacyMergeMarginPx = ref(0)', start)
assert.ok(start > -1 && end > start, 'targeted join implementation present')
const code = ts.transpileModule(source.slice(start, end), {
  compilerOptions: { target: ts.ScriptTarget.ES2022 },
}).outputText

function testJoin({ forkWidth = 200, outputStart = 130, pair = true, toward = 'RIGHT', mode = 'RER', index = 'C' } = {}) {
  const root = { style: { marginLeft: '' } }
  const rail = { kind: 'rail' }
  const svg = { kind: 'fork' }
  const el = { querySelector: name => name === '.fork-svg' ? svg : null }
  const ctx = {
    window: {},
    hasExternalParallelBranches: { value: pair },
    meta: { $fork: { toward } },
    project: { line: { mode, index: { $builtinLineIndex: { index } } } },
    el: { value: el },
    externalParallelBranchesRoot: () => root,
    forkOutputSlots: () => [{ querySelector: () => rail }, { querySelector: () => rail }],
    targetLineId: { value: 'primary' },
    CSS: { escape: str => str },
    editorLayoutRect: element => element === svg
      ? { left: 0, right: forkWidth, width: forkWidth }
      : { left: outputStart + (parseFloat(root.style.marginLeft) || 0) },
  }
  vm.createContext(ctx)
  vm.runInContext(code + '\nalignExternalParallelRailStart();alignExternalParallelRailStart();', ctx)
  return parseFloat(root.style.marginLeft) || 0
}

assert.equal(testJoin(), 70, 'shifts an overlapping output so it starts at the fork endpoint')
assert.equal(testJoin({ forkWidth: 220, outputStart: 220 }), 0, 'does not shift an already aligned junction')
assert.equal(testJoin({ forkWidth: 150, outputStart: 170 }), 0, 'does not pull a separate branch backward')
assert.equal(testJoin({ pair: false }), 0, 'leaves unpaired forks unchanged')
assert.equal(testJoin({ mode: 'METRO' }), 0, 'does not modify the metro')
assert.equal(testJoin({ index: 'D' }), 0, 'does not modify the RER D')
assert.equal(testJoin({ toward: 'LEFT' }), 0, 'leaves reverse forks unchanged')
assert.equal(testJoin({ forkWidth: 100, outputStart: 5 }), 95, 'supports an early output start')

const rerC = JSON.parse(readFileSync(new URL('../data/presets/rer/rer_c.json', import.meta.url), 'utf8'))
let checked = 0
function walk(value) {
  if (!value || typeof value !== 'object') return
  if (value.$fork) {
    const fork = value.$fork
    // The file's authored level settings must remain untouched.
    if (fork.linksOffset) {
      assert.equal(fork.linksOffset.length, 2)
      checked++
    }
  }
  if (Array.isArray(value)) for (const item of value) walk(item)
  else for (const child of Object.values(value)) walk(child)
}
walk(rerC.line.topology)
assert.ok(checked >= 3, 'RER C includes its real forks')
console.log(`PASS fork junction test: 8 DOM cases and ${checked} RER C forks`)
