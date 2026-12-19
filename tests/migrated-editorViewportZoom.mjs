import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { clampEditorViewZoom, fitEditorViewZoom, initialEditorViewZoom, stopMarkerBridgeEdge, } from '../core/schematic/editorViewportZoom.ts';
describe('CLU Éditeur V6.5 — échelle de consultation', () => {
    it('conserve les valeurs de consultation desktop et mobile validées', () => {
        assert.equal(initialEditorViewZoom(1920), .55);
        assert.equal(initialEditorViewZoom(1280), .62);
        assert.equal(initialEditorViewZoom(800), .64);
        assert.equal(initialEditorViewZoom(390), .50);
    });
    it('garantit des bornes et une valeur finie', () => {
        assert.equal(clampEditorViewZoom(-1), .10);
        assert.equal(clampEditorViewZoom(9), 1.8);
        assert.equal(clampEditorViewZoom(Number.NaN), 1);
    });
    it('ajuste le papier à la fenêtre sans toucher aux données du projet', () => {
        const zoom = fitEditorViewZoom(.55, { width: 1440, height: 800 }, { width: 3000, height: 1200 });
        assert.ok((zoom) > (.1));
        assert.ok((zoom) < (.55));
        assert.equal(fitEditorViewZoom(.55, { width: 1440, height: 800 }, { width: 0, height: 0 }), .55);
    });
});
describe('CLU Éditeur V6.5 — raccord au cercle d’arrêt', () => {
    it('fait démarrer la ligne sous le bord du cercle sans le traverser', () => {
        assert.equal(stopMarkerBridgeEdge({ top: 100, bottom: 120 }, 50, false), 71);
    });
    it('respecte les arrêts inversés au-dessus du cercle', () => {
        assert.equal(stopMarkerBridgeEdge({ top: 100, bottom: 120 }, 50, true), 49);
    });
});
