import type { GeoAnchor } from './edit.ts'
export function undoGeographicPoint(points:GeoAnchor[],redo:GeoAnchor[]):boolean {
  const last=points.pop();if(!last)return false;redo.push(last);return true
}
export function redoGeographicPoint(points:GeoAnchor[],redo:GeoAnchor[]):boolean {
  const last=redo.pop();if(!last)return false;points.push(last);return true
}
export function appendGeographicPoint(points:GeoAnchor[],redo:GeoAnchor[],anchor:GeoAnchor):boolean {
  const previous=points.at(-1);if(previous&&previous.coordinates.every((v,i)=>v===anchor.coordinates[i]))return false
  points.push(anchor);redo.length=0;return true
}
