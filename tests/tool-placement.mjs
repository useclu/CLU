import test from 'node:test';import assert from 'node:assert/strict';import {nearestInsertionGap,isRailContent,chooseStableStop} from '../core/schematic/toolPlacement.ts';
test('the section insertion gap is selected in native visual order, not in a broad branch hitbox',()=>{const b=[{left:10,right:110},{left:110,right:160},{left:160,right:200}];assert.deepEqual(nearestInsertionGap(b,14),{index:0,x:10});assert.deepEqual(nearestInsertionGap(b,109),{index:1,x:110});assert.deepEqual(nearestInsertionGap(b,155),{index:2,x:160});assert.deepEqual(nearestInsertionGap(b,195),{index:3,x:200});assert.equal(nearestInsertionGap([],0),null)});
test('native content and structural tools use the same placement categories for both rail types',()=>{for(const t of ['STOP','SPACER','AREA_SEPARATOR','ONE_WAY_LOOP'])assert.equal(isRailContent(t),true);for(const t of ['BRANCH','FORK','PARALLEL_BRANCHES','LOOP'])assert.equal(isRailContent(t),false)});

test('R5 branch targeting keeps a free path during tiny jitter and releases it for a clearly nearer classic rail',()=>{
 const free={ownerId:'free-1',kind:'free',distance:8},classic={ownerId:'other',kind:'classic',distance:5};
 assert.equal(chooseStableStop([free,classic],free),free);assert.equal(chooseStableStop([free,classic]),classic);
 assert.equal(chooseStableStop([{...free,distance:15},classic],free),classic);
 assert.equal(chooseStableStop([classic],free),classic);
 assert.equal(chooseStableStop([],free),null)
});
test('R5 one-way loop lanes retain their own identity, then switch across a clear distance margin',()=>{
 const a={ownerId:'loop',kind:'loop',loopSide:'stops',distance:8},b={ownerId:'loop',kind:'loop',loopSide:'mainStops',distance:5};
 assert.equal(chooseStableStop([a,b],a),a);assert.equal(chooseStableStop([{...a,distance:12},b],a),b);
});
