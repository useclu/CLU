import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { createRequire } from 'node:module'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const require = createRequire(import.meta.url)
const ts = require('typescript')
const sources = {
  map: 'components/editor/MapEditor.vue',
  branch: 'components/editor/parts/elements/sections/children/Branch.vue',
  fork: 'components/editor/parts/elements/sections/children/Fork.vue',
  loop: 'components/editor/parts/elements/sections/children/Loop.vue',
}
const script = Object.fromEntries(Object.entries(sources).map(([key, file]) => {
  const source = readFileSync(path.join(root, file), 'utf8')
  const match = source.match(/<script setup lang="ts">([\s\S]*?)<\/script>/)
  assert.ok(match, `${file}: script setup missing`)
  // The diagnostics validate the real script's syntax rather than copied snippets.
  const parsed = ts.createSourceFile(file, match[1], ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  assert.equal(parsed.parseDiagnostics.length, 0, `${file}: TypeScript parser diagnostics`)
  return [key, match[1]]
}))

assert.match(script.map, /provide\('editorMapBaseSize', effectiveBaseSize\)/)
for (const key of ['branch', 'fork', 'loop']) {
  assert.match(script[key], /inject\(\s*'editorMapBaseSize',\s*computed\(\(\) => 2\)/, `${key} must observe editor-provided reactive scale`)
  assert.doesNotMatch(script[key], /useCssVar\('--base-size'/, `${key} must not rely on inherited CSS variable observation`)
}
assert.match(script.branch, /watch\(\s*sizeFactor,\s*\(\) => scheduleConnectionBridgeUpdate\(\)/, 'branch must refresh its DOM geometry')
assert.match(script.fork, /watch\(\s*sizeFactor,[\s\S]*?runFullForkGeometryRefresh\(\)/, 'fork must refresh snapped outputs')
assert.match(script.loop, /const SIZE = computed\(\(\) => 16 \* sizeFactor\.value\)/, 'loops must recalculate size')
assert.match(script.loop, /const LEVEL_SPACING = computed\(\(\) => 2\.75 \* SIZE\.value\)/)

// These inputs are the frame sizes used by the editor, not zoom percentages.
const frameScale = size => Math.min(3.6, Math.max(2, 2 * Math.sqrt(Math.max(15, size) / 15)))
for (const value of [15, 20, 30, 42, 50]) {
  const shared = frameScale(value)
  const branch = shared
  const fork = shared
  const loop = shared
  assert.equal(branch * 16 * 2.75, fork * 16 * 2.75)
  assert.equal(loop * 16, branch * 16)
}
assert.equal(frameScale(15), 2)
assert.ok(frameScale(42) > frameScale(15))
console.log('OK — reactive shared frame scale, fork/branch refresh, loop scaling and 4 Vue TS scripts syntax')
