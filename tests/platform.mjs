import assert from 'node:assert/strict'
import {test} from 'node:test'
import {compareVersions} from '../utils/versions.ts'
test('numeric version sorting',()=>{assert.equal(compareVersions('1.10.0','1.9.0'),1);assert.equal(compareVersions('10.0.0','9.0.0'),1);assert.equal(compareVersions('1.0.0','1.0.10'),-1);assert.equal(compareVersions('1.0.0','1.0.0-alpha'),1)})
