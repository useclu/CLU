import { it } from 'node:test';
import assert from 'node:assert/strict';
import { compareVersions } from '../utils/versions.ts';
for (const [a, b, expected] of [
    ['1.0.0', '1.0.1', -1],
    ['1.0.1', '1.0.0', 1],
    ['1.0.0', '1.0.0', 0],
    ['1.0.0-alpha', '1.0.0', -1],
    ['1.0.0', '1.0.0-alpha', 1],
    ['1.0.0-alpha', '1.0.0-alpha', 0],
    ['1.0.0-alpha', '1.0.0-beta', -1],
    ['1.0.0-beta', '1.0.0-alpha', 1],
    ['1.1.0', '1.0.0', 1],
    ['1.0.0', '1.1.0', -1],
    ['2.0.0', '1.9.9', 1],
    ['1.9.9', '2.0.0', -1],
    ['1.0.0', null, 1],
    [null, '1.0.0', -1],
    [null, null, 0],
    ['1.0.0', 'wrong', 1],
    ['wrong', '1.0.0', -1],
    ['wrong', 'wrong', 0],
]) {
    it(`compare versions ${a} and ${b}`, () => {
        assert.equal(compareVersions(a, b), expected);
    });
}
