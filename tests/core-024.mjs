import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync, existsSync } from 'node:fs'
import { schematic, geographic, desserte, classic, distanceMeters } from '../core/index.ts'
import { isStop as legacyIsStop, isAnnotation as legacyIsAnnotation } from '../utils/types.ts'
import { getCustomIndicesIds as legacyIndices } from '../utils/project.ts'
const source = path => readFileSync(new URL('../'+path, import.meta.url), 'utf8')
test('CLU Core exposes native domains while retaining the old UI adapters', () => {
  assert.equal(schematic.isStop, legacyIsStop)
  assert.equal(schematic.isAnnotation, legacyIsAnnotation)
  assert.equal(schematic.getCustomIndicesIds, legacyIndices)
  assert.equal(schematic.isAnnotation({id:'a',$annotation:{text:'A'}}),true)
  assert.equal(schematic.isStop({id:'s',$stop:{name:'A'}}),true)
  assert.equal(typeof schematic.placement.resolveToolTarget,'function')
  assert.equal(typeof classic.workspaces.parseModeWorkspaces,'function')
  assert.equal(typeof geographic.editing.editGeography,'function')
  assert.equal(typeof desserte.presentation.restoreServiceProject,'function')
})
test('native formats remain unchanged through domain entry points', () => {
  const p = desserte.createServiceProject('Ma desserte')
  const file = JSON.parse(desserte.presentation.serializeServiceProject(p,desserte.presentation.defaultServiceDisplay))
  assert.equal(file.format,'clu-desserte');assert.equal(file.schema,1)
  assert.deepEqual(desserte.presentation.restoreServiceProject(file).project,p)
  const n = geographic.emptyGeography();geographic.validateGeography(n)
  assert.equal(geographic.geographicStatistics(n).stations,0)
  const legacy={version:'1.0.0',presetBased:false,line:{topology:[],annotations:[],customModePictograms:{}},customIndices:[]}
  const normalized=classic.normalizeProjectForLoad(legacy).project
  assert.deepEqual(normalized.line.topology,legacy.line.topology)
  const raw=JSON.parse(classic.serializeProject({id:'a',name:'A',updatedAt:0,project:normalized}))
  assert.equal(raw.format,'clu-classic');assert.equal(raw.schema,2)
  assert.deepEqual(classic.normalizeProjectForLoad(raw).project,normalized)
})
test('geographic distance uses common CLU geometry with correct coordinate order', () => {
  for (const [a,b] of [[[2,48],[3,49]],[[179,0],[-179,0]],[[0,90],[0,-90]],[[0,0],[0,0]]]) {
    assert.equal(geographic.distanceKm(a,b), distanceMeters(a[1],a[0],b[1],b[0])/1000)
  }
})
test('static distribution has no retired worker or development proxy and retains historical notices', () => {
  assert.equal(existsSync(new URL('../clu-api',import.meta.url)),false)
  assert.doesNotMatch(source('vite.config.ts'), /api\.useclu\.pro|\/clu-api/)
  assert.match(source('LICENSE'), /Copyright © 2023 notKamui/)
  assert.match(source('NOTICE'), /BULB — SlamaFR/)
  assert.equal(source('public/LICENSE.txt'),source('LICENSE'))
  assert.equal(source('public/NOTICE.txt'),source('NOTICE'))
})
