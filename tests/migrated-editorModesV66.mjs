import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { modeToShape } from '../data/modes.ts';
import loadTS from './helpers/load-ts.cjs';
const { getLinesByMode } = loadTS('data/lines/index.ts');
import { modeToDotsColorPolicy, modeToLineStyle, modeToLineThickness, } from '../utils/properties.ts';
import { clampEditorViewZoom, fitEditorViewZoom } from '../core/schematic/editorViewportZoom.ts';
describe('éditeur V6.6 — familles de transport', () => {
    it('rend VAL comme le métro', () => {
        assert.equal(modeToShape('VAL'), 'CIRCLE');
        assert.equal(modeToLineThickness('VAL'), modeToLineThickness('METRO'));
        assert.equal(modeToDotsColorPolicy('VAL'), modeToDotsColorPolicy('METRO'));
    });
    it('rend le tram-train et le funiculaire comme le tramway', () => {
        for (const mode of ['TRAM_TRAIN', 'FUNICULAR']) {
            assert.equal(modeToShape(mode), modeToShape('TRAM'));
            assert.equal(modeToLineStyle(mode), modeToLineStyle('TRAM'));
            assert.equal(modeToLineThickness(mode), modeToLineThickness('TRAM'));
        }
    });
    it('propose les indices structurants demandés', () => {
        const indices = (mode) => new Set(getLinesByMode(mode).map(item => item.value.$builtinLineIndex.index));
        for (const id of ['tvm', '393', 'eve', 'entre-seine', 'bords-de-marne', '91.06'])
            assert.equal(indices('BUS').has(id), true);
        assert.equal(indices('CABLE').has('1'), true);
        assert.equal(indices('VAL').has('cdgval'), true);
        assert.equal(indices('TRAM_TRAIN').has('12'), true);
        assert.equal(indices('FUNICULAR').has('montmartre'), true);
    });
});
describe('éditeur V6.6 — zoom de consultation', () => {
    it('borne le zoom sans produire de NaN', () => {
        assert.equal(clampEditorViewZoom(.3), .3);
        assert.equal(clampEditorViewZoom(0), .1);
        assert.equal(clampEditorViewZoom(Infinity), 1);
    });
    it('ajuste une grande feuille au viewport sans modifier ses données', () => {
        const paper = { width: 3200, height: 1600 };
        const original = { ...paper };
        const zoom = fitEditorViewZoom(1, { width: 1280, height: 800 }, paper);
        assert.ok((zoom) > (.1));
        assert.ok((zoom) < (1));
        assert.deepEqual(paper, original);
    });
});
