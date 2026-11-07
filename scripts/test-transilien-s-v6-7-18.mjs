import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
const installed=JSON.parse(readFileSync(new URL('../data/presets/train/train_s.json',import.meta.url),'utf8'))
assert.equal(installed.line.mode,'TRAIN')
assert.ok(installed.line.index.$customLineIndex, 'user JSON remains unchanged')
assert.equal(installed.line.color,'#0d4f38')
assert.equal(createHash('sha256').update(JSON.stringify(installed.line.topology)).digest('hex'),
  'c3493e9da4680d04b462fe646f66b96547da31491aab82717042ba73a88e5acc',
  'exact topology, stop names and connections from the provided Transilien S export')
assert.equal(installed.customIndices.length,1, 'source user custom index retained, not reinjected in personal library')
assert.equal(installed.customIndices[0].index,'S')
const files=[['../data/lines/transilien.ts',"index: 'S'"],['../data/presets/train/index.ts','TRAIN_S'],['../data/presets/index.ts',"case 'S':"],['../components/editor/picto/Train.vue',"case 'S':"],['../components/navigation/dialogs/PresetSelector.vue',"preset.line.index.$builtinLineIndex.index === 'S'"]]
for(const [file,needle] of files){assert.ok(readFileSync(new URL(file,import.meta.url),'utf8').includes(needle),file)}
const stops=installed.line.topology[0].$lineSection.elements[0].$branch.elements.filter(e=>e.$stop)
assert.equal(stops.length,16)
assert.equal(stops[0].$stop.name,'Gare de Lyon')
assert.equal(stops.at(-1).$stop.name,'Malesherbes')
console.log('PASS Transilien S: 16 stops and all user connections preserved; built-in index and preset mapping')
