import test from 'node:test'
import assert from 'node:assert/strict'
import { simplifyPath, snapPoint, normalizePath, samplePath, pathLength, pointAt, nearestFraction, preparePath, stationFraction, repositionStation } from '../core/schematic/freePath.ts'
const p=(x,y)=>({x,y})
test('freehand simplifies noise without losing corners and returns',()=>{const path=simplifyPath([p(0,0),p(10,.1),p(20,0),p(20,20),p(0,20)],1);assert.deepEqual(path,[p(0,0),p(20,0),p(20,20),p(0,20)])})
test('45-degree magnetism and normalization',()=>{const q=snapPoint(p(0,0),p(10,8));assert.ok(Math.abs(q.x-q.y)<1e-8);assert.deepEqual(normalizePath([p(30,40),p(50,60)]),[p(0,0),p(20,20)])})
test('rounding retains endpoints and closed path returns to its start',()=>{const points=[p(0,0),p(100,0),p(100,100),p(0,100)];const open=samplePath(points,15,false);assert.deepEqual(open[0],points[0]);assert.deepEqual(open.at(-1),points.at(-1));assert.ok(pathLength(open)<300);const closed=samplePath(points,15,true);assert.deepEqual(closed[0],closed.at(-1));assert.ok(pathLength(closed)>300)})
test('stations follow arc length including backwards sections',()=>{const line=[p(0,0),p(100,0),p(100,100),p(0,100)];assert.deepEqual(pointAt(line, .5),p(100,50));assert.equal(nearestFraction(line,p(25,100)),275/300)})
test('station movement remains between its neighbors and persists via JSON',()=>{const model={points:[p(0,0),p(10,0)],rounding:0,snap:false,closed:false,positions:{a:.1,b:.5,c:.9}};repositionStation(model,['a','b','c'],'b',1);assert.ok(model.positions.b<.9);assert.equal(stationFraction(JSON.parse(JSON.stringify(model)),['a','b','c'],'b'),model.positions.b)})
test('closed freehand removes redundant end point',()=>{const points=preparePath([p(0,0),p(50,0),p(50,50),p(0,50),p(0,0)],false,true,true);assert.equal(points.length,4)})
