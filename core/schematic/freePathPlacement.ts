import type { PathPoint } from './freePath'
export type PathAnchor = PathPoint & {id:string}
export type PathPlacement = {startId?:string;endId?:string}
export function nearestAnchor(point:PathPoint, anchors:readonly PathAnchor[], threshold:number, exclude?:string):PathAnchor|undefined {
  let nearest:PathAnchor|undefined, distance=threshold
  for(const anchor of anchors){if(anchor.id===exclude)continue;const d=Math.hypot(point.x-anchor.x,point.y-anchor.y);if(d<=distance){nearest=anchor;distance=d}}
  return nearest
}
export function resolvePlacedPoints(points:readonly PathPoint[], placement:PathPlacement|undefined, anchors:readonly PathAnchor[]):PathPoint[]{
  const out=points.map(p=>({...p}));if(!out.length||!placement)return out
  const start=anchors.find(a=>a.id===placement.startId),end=anchors.find(a=>a.id===placement.endId)
  if(start&&!end||end&&!start){const anchor=start??end!;const base=start?out[0]:out[out.length-1];const dx=anchor.x-base.x,dy=anchor.y-base.y;return out.map(p=>({x:p.x+dx,y:p.y+dy}))}
  if(start)out[0]={x:start.x,y:start.y};if(end)out[out.length-1]={x:end.x,y:end.y};return out
}
export function nativePoint(client:PathPoint, origin:PathPoint, zoom:number):PathPoint{return {x:(client.x-origin.x)/zoom,y:(client.y-origin.y)/zoom}}
export function screenPoint(point:PathPoint, origin:PathPoint, zoom:number):PathPoint{return {x:origin.x+point.x*zoom,y:origin.y+point.y*zoom}}
export function readPathAnchors(paper:HTMLElement,zoom:number):PathAnchor[]{const r=paper.getBoundingClientRect();return Array.from((paper.parentElement??paper).querySelectorAll<HTMLElement>('.stop-wrapper[data-id]')).flatMap(stop=>{if(stop.closest('.native-placement-preview,.toolbox-item'))return [];const dot=stop.querySelector<HTMLElement>('.dot .branch-element-handle');const id=stop.dataset.id;if(!dot||!id)return [];const d=dot.getBoundingClientRect();if(!d.width||!d.height)return [];return [{id,...nativePoint({x:d.left+d.width/2,y:d.top+d.height/2},{x:r.left,y:r.top},zoom)}]})}

export function junctionId(branchId:string,fraction:number){return `free-junction:${branchId}:${Math.max(0,Math.min(1,fraction)).toFixed(8)}`}
export function parseJunctionId(id:string|undefined):{branchId:string;fraction:number}|undefined{if(!id?.startsWith('free-junction:'))return;const i=id.lastIndexOf(':');const branchId=id.slice(14,i),fraction=Number(id.slice(i+1));if(!branchId||!Number.isFinite(fraction)||fraction<0||fraction>1)return;return {branchId,fraction}}
export function readRequestedAnchors(paper:HTMLElement,zoom:number,ids:readonly (string|undefined)[]):PathAnchor[]{const out=readPathAnchors(paper,zoom).filter(a=>ids.includes(a.id));const origin=paper.getBoundingClientRect();for(const id of ids){const junction=parseJunctionId(id);if(!junction||!id)continue;const holder=Array.from((paper.parentElement??paper).querySelectorAll<HTMLElement>('.free-path-branch[data-branch-id]')).find(el=>el.dataset.branchId===junction.branchId);const path=holder?.querySelector<SVGPathElement>('.free-path-rail');const matrix=path?.getScreenCTM();if(!path||!matrix)continue;const point=path.getPointAtLength(path.getTotalLength()*junction.fraction).matrixTransform(matrix);if(Number.isFinite(point.x)&&Number.isFinite(point.y))out.push({id,...nativePoint(point,{x:origin.left,y:origin.top},zoom)})}return out}
