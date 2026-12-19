import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { projectPreviewAnnotation, previewAnnotationFontFactor } from '../utils/previewAnnotations.ts';
describe('projections des annotations dans les aperçus', () => {
    it('reprojette un point central de l’éditeur dans n’importe quel format', () => {
        assert.partialDeepStrictEqual(projectPreviewAnnotation(50, 25, { widthEm: 100, heightEm: 50 }), {
            left: '50.000%', top: '50.000%', rightAnchored: false, bottomAnchored: false,
        });
        assert.partialDeepStrictEqual(projectPreviewAnnotation(240, 15, { widthEm: 480, heightEm: 30 }), {
            left: '50.000%', top: '50.000%',
        });
    });
    it('maintient les annotations à l’intérieur du plan en cas de valeurs extrêmes', () => {
        const reference = { widthEm: 90, heightEm: 125 };
        for (const [x, y] of [[-120, -20], [99999, 99999], [Number.NaN, Infinity]]) {
            const position = projectPreviewAnnotation(x, y, reference);
            assert.ok((Number.parseFloat(position.left)) >= (2.5));
            assert.ok((Number.parseFloat(position.left)) <= (97.5));
            assert.ok((Number.parseFloat(position.top)) >= (4));
            assert.ok((Number.parseFloat(position.top)) <= (96));
        }
    });
    it('oriente vers l’intérieur du papier les annotations près des bords', () => {
        const last = projectPreviewAnnotation(95, 95, { widthEm: 100, heightEm: 100 });
        assert.equal(last.rightAnchored, true);
        assert.equal(last.bottomAnchored, true);
    });
    it('adapte la typographie aux onze styles d’aperçu', () => {
        for (const mode of ['SNCF', 'RATP', 'TCL', 'RTM', 'ILEVIA', 'STAR', 'TBM', 'BIBUS', 'TISSEO', 'ASTUCE', 'CLU_DESIGN']) {
            assert.ok((previewAnnotationFontFactor(mode)) > (.5));
            assert.ok((previewAnnotationFontFactor(mode)) <= (1));
        }
    });
});
