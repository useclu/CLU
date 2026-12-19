import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { safeRoundedPath } from '../core/schematic/safeRoundedPath.ts'
import ts from 'typescript'
import {createRequire} from 'node:module'
const {roundCorners}=createRequire(import.meta.url)('svg-round-corners')

test('fork geometry reads its reactive flow rather than a shadowed uninitialized variable',()=>{
 const source=readFileSync(new URL('../components/editor/parts/elements/sections/SectionEditor.vue',import.meta.url),'utf8');
 const start=source.indexOf('function forkOverlayPeerForElement('),end=source.indexOf("provide(\n  'forkOverlayPeerForElement'",start);
 assert.ok(start>=0&&end>start);
 const code=ts.transpileModule(source.slice(start,end),{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
 const a={id:'a',$fork:{lineId:'primary',originOffset:0,linksOffset:[1,-1]}},b={id:'b',$fork:{lineId:'secondary',originOffset:2,linksOffset:[3,4]}};
 const elements={value:[a,b]};const run=new Function('elements','isFork','isParallelBranches','pairedForkForParallelBranches',code+'\nreturn forkOverlayPeerForElement')(elements,e=>!!e.$fork,e=>!!e.$parallelBranches,()=>false);
 assert.equal(run('a').id,'b');assert.equal(run('b').id,'a');assert.equal(run('missing'),null);elements.value=[a];assert.equal(run('a'),null);
})
test('rounding degenerate lines never sends NaN or Infinity to SVG',()=>{
 for(const path of ['M 0 0 L 0 0 L 100 0','M 0 0 L 0 0 L 0 0','M 0 0 L 0 1 L 0 1 L 20 20','M 0 0 L 1 1 L 2 2','M NaN 0 L 4 2','M Infinity 0 L 4 2'])assert.doesNotMatch(safeRoundedPath(path,roundCorners),/NaN|Infinity/);
 assert.ok(safeRoundedPath('M 0 0 L 100 0',roundCorners).length>0);
})
