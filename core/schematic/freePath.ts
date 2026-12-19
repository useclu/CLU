import { parseJunctionId } from './freePathPlacement.ts'
export type PathPoint={x:number;y:number}
export type FreePath={name?:string;points:PathPoint[];rounding:number;snap:boolean;closed:boolean;positions:Record<string,number>;placement?:import('./freePathPlacement').PathPlacement}
const dist=(a:PathPoint,b:PathPoint)=>Math.hypot(a.x-b.x,a.y-b.y)
const lerp=(a:PathPoint,b:PathPoint,t:number):PathPoint=>({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t})
export function projectSegment(p:PathPoint,a:PathPoint,b:PathPoint){const dx=b.x-a.x,dy=b.y-a.y;const t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy||1)));const q=lerp(a,b,t);return {t,point:q,distance:dist(p,q)}}
export function simplifyPath(points:PathPoint[],tolerance=4):PathPoint[]{if(points.length<3)return points.slice();let max=0,index=0;for(let i=1;i<points.length-1;i++){const d=projectSegment(points[i],points[0],points.at(-1)!).distance;if(d>max){max=d;index=i}}return max>tolerance?[...simplifyPath(points.slice(0,index+1),tolerance).slice(0,-1),...simplifyPath(points.slice(index),tolerance)]:[points[0],points.at(-1)!]}
export function snapPoint(origin:PathPoint,p:PathPoint){const a=Math.round(Math.atan2(p.y-origin.y,p.x-origin.x)/(Math.PI/4))*Math.PI/4;const d=dist(origin,p);return {x:origin.x+Math.cos(a)*d,y:origin.y+Math.sin(a)*d}}
export function preparePath(raw:PathPoint[],snap:boolean,closed:boolean,hand:boolean):PathPoint[]{let points=raw.filter((p,i)=>!i||dist(p,raw[i-1])>2);if(closed&&points.length>3&&dist(points[0],points.at(-1)!)<12)points.pop();if(hand)points=simplifyPath(points,4);if(snap&&points.length>1){const out=[points[0]];for(let i=1;i<points.length;i++)out.push(snapPoint(out[i-1],points[i]));points=out}return points}
export function pathBounds(points:PathPoint[]){const xs=points.map(p=>p.x),ys=points.map(p=>p.y);const left=Math.min(...xs),top=Math.min(...ys);return {left,top,width:Math.max(...xs)-left,height:Math.max(...ys)-top}}
export function normalizePath(points:PathPoint[],scale=1){const b=pathBounds(points);return points.map(p=>({x:(p.x-b.left)*scale,y:(p.y-b.top)*scale}))}
export function samplePath(points:PathPoint[],rounding:number,closed:boolean):PathPoint[]{if(points.length<2)return points.slice();const n=points.length;const corner=(i:number)=>{const p=points[i],a=points[(i+n-1)%n],b=points[(i+1)%n];const r=Math.min(Math.max(0,rounding),dist(a,p)/2,dist(b,p)/2);return {p,in:lerp(p,a,r/(dist(a,p)||1)),out:lerp(p,b,r/(dist(b,p)||1))}};const out:PathPoint[]=[];for(let i=0;i<n;i++){if(!closed&&(i===0||i===n-1)){out.push(points[i]);continue}const c=corner(i);out.push(c.in);for(let j=1;j<=12;j++){const t=j/12;out.push(lerp(lerp(c.in,c.p,t),lerp(c.p,c.out,t),t))}}if(closed)out.push(out[0]);return out}
export function pathLength(points:PathPoint[]){return points.slice(1).reduce((s,p,i)=>s+dist(points[i],p),0)}
export function pointAt(points:PathPoint[],fraction:number):PathPoint{if(!points.length)return {x:0,y:0};let target=pathLength(points)*Math.max(0,Math.min(1,fraction));for(let i=1;i<points.length;i++){const d=dist(points[i-1],points[i]);if(target<=d)return lerp(points[i-1],points[i],target/(d||1));target-=d}return points.at(-1)!}
export function nearestFraction(points:PathPoint[],p:PathPoint){let best=Infinity,result=0,offset=0;const total=pathLength(points);for(let i=1;i<points.length;i++){const d=dist(points[i-1],points[i]),q=projectSegment(p,points[i-1],points[i]);if(q.distance<best){best=q.distance;result=(offset+d*q.t)/(total||1)}offset+=d}return result}
export function pathD(points:PathPoint[]){return points.map((p,i)=>`${i?'L':'M'}${p.x} ${p.y}`).join(' ')}
/** Stable station positions along the actual curved path, not the x axis. */
export function stationFraction(path:FreePath,ids:readonly string[],id:string):number{const i=ids.indexOf(id);const value=path.positions[id];return Number.isFinite(value)?Math.max(0,Math.min(1,value)):Math.max(0,i)/Math.max(1,ids.length-(path.closed?0:1))}
export function stationRange(path:FreePath,ids:readonly string[],id:string):[number,number]{const i=ids.indexOf(id);return [i>0?stationFraction(path,ids,ids[i-1]):0,i>=0&&i<ids.length-1?stationFraction(path,ids,ids[i+1]):1]}
export function repositionStation(path:FreePath,ids:readonly string[],id:string,value:number){const [a,b]=stationRange(path,ids,id);const min=Math.min(a,b),max=Math.max(a,b);const gap=Math.min(.005,(max-min)/4);path.positions[id]=Math.max(min+gap,Math.min(max-gap,value))}

/** Placed paths are real Branch records, but not members of the horizontal layout flow. */
type FreeBranch=Branch & {$branch:Branch['$branch'] & {freePath:FreePath}}
type PlacedFreeBranch=FreeBranch & {$branch:{freePath:FreePath & {placement:NonNullable<FreePath['placement']>}}}
export function isFreeBranch(e:LineElement):e is FreeBranch{return '$branch' in e&&!!e.$branch.freePath}
export function isPlacedFreeBranch(e:LineElement):e is PlacedFreeBranch{return isFreeBranch(e)&&!!e.$branch.freePath.placement}
export function replaceFlowElements(original:LineElement[],flow:LineElement[]):LineElement[]{return [...flow.filter(e=>!isPlacedFreeBranch(e)),...original.filter(isPlacedFreeBranch)]}
export function mergeOrdinaryBranches(elements:LineElement[]):boolean{let merged=false;for(let i=0;i<elements.length-1;i++){const a=elements[i],b=elements[i+1];if('$branch' in a&&'$branch' in b&&!isFreeBranch(a)&&!isFreeBranch(b)){a.$branch.elements.push(...b.$branch.elements);elements.splice(i+1,1);i--;merged=true}}return merged}
export function findFreeBranchSlot(value:unknown,id:string):{items:LineElement[];index:number;branch:Branch}|undefined{const seen=new Set<object>();function walk(v:unknown):{items:LineElement[];index:number;branch:Branch}|undefined{if(!v||typeof v!=='object'||seen.has(v))return;seen.add(v);if(Array.isArray(v)){const i=v.findIndex(e=>e&&e.id===id&&e.$branch?.freePath);if(i>=0)return {items:v,index:i,branch:v[i]};for(const child of v){const found=walk(child);if(found)return found}}else for(const [k,child] of Object.entries(v)){if(k!=='$stop'&&k!=='freePath'){const found=walk(child);if(found)return found}}}return walk(value)}
export function detachRemovedAnchors(topology:unknown,removed:ReadonlySet<string>){const seen=new Set<object>();function walk(v:unknown){if(!v||typeof v!=='object'||seen.has(v))return;seen.add(v);if(Array.isArray(v)){v.forEach(walk);return}const b=(v as Branch).$branch;const placement=b?.freePath?.placement;if(placement){if(placement.startId&&(removed.has(placement.startId)||removed.has(parseJunctionId(placement.startId)?.branchId??'')))delete placement.startId;if(placement.endId&&(removed.has(placement.endId)||removed.has(parseJunctionId(placement.endId)?.branchId??'')))delete placement.endId}for(const [k,c] of Object.entries(v))if(k!=='$stop'&&k!=='freePath')walk(c)}walk(topology)}
/** Duplicate the entire native subtree, preserving internal links and allocating independent IDs. */
export function cloneNativeBranch(branch:Branch,idFactory:()=>string):Branch{
 const copy:Branch=JSON.parse(JSON.stringify(branch)), ids=new Map<string,string>();
 function visit(v:unknown,fn:(o:Record<string,any>)=>void){if(!v||typeof v!=='object')return;if(Array.isArray(v)){v.forEach(e=>visit(e,fn));return}const o=v as Record<string,any>;fn(o);for(const [k,c] of Object.entries(o))if(k!=='freePath'&&k!=='$stop')visit(c,fn)}
 visit(copy,o=>{if(typeof o.id==='string'){const old=o.id;o.id=idFactory();ids.set(old,o.id)}});
 function link(id:string|undefined){if(!id)return undefined;const j=parseJunctionId(id);return j?(ids.has(j.branchId)?`free-junction:${ids.get(j.branchId)}:${j.fraction.toFixed(8)}`:undefined):ids.get(id)}
 visit(copy,o=>{for(const key of ['forkId','parallelBranchesId','afterStopId'] as const)if(typeof o[key]==='string'){const id=ids.get(o[key]);if(id)o[key]=id;else delete o[key]};if(typeof o.lineId==='string'&&ids.has(o.lineId))o.lineId=ids.get(o.lineId);const path=o.freePath as FreePath|undefined;if(!path)return;path.positions=Object.fromEntries(Object.entries(path.positions).flatMap(([id,f])=>ids.has(id)?[[ids.get(id)!,f]]:[]));if(path.placement){const startId=link(path.placement.startId),endId=link(path.placement.endId);path.placement={...(startId?{startId}:{}),...(endId?{endId}:{})};path.points=path.points.map(p=>({x:p.x+32,y:p.y+32}))}});
 const path=copy.$branch.freePath;if(path?.name)path.name+= ' (copie)';return copy
}
export const cloneFreeBranch=cloneNativeBranch
/** Fit one of eight schematic directions, using projected segment lengths instead of accumulating freehand jitter. */
export function cleanSchematicPath(raw:PathPoint[],snap:boolean,closed:boolean,fixedEnd?:PathPoint):PathPoint[]{
 const clean=raw.filter((p,i)=>Number.isFinite(p.x)&&Number.isFinite(p.y)&&(!i||dist(p,raw[i-1])>2));if(clean.length<2)return clean
 if(closed&&clean.length>3&&dist(clean[0],clean.at(-1)!)<16)clean.pop();if(fixedEnd&&!closed)clean[clean.length-1]=fixedEnd
 const tolerance=Math.max(5,Math.min(11,pathLength(clean)*.025));let reduced=simplifyPath(clean,tolerance)
 if(closed&&reduced.length<3)reduced=clean.filter((_,i)=>i%Math.max(1,Math.floor(clean.length/4))===0)
 if(!snap)return reduced
 if(closed)reduced=[...reduced,reduced[0]]
 const start=reduced[0],end=closed?start:fixedEnd;const legs:{x:number;y:number;length:number}[]=[]
 for(let i=1;i<reduced.length;i++){const a=reduced[i-1],b=reduced[i],dx=b.x-a.x,dy=b.y-a.y;const angle=Math.round(Math.atan2(dy,dx)/(Math.PI/4))*Math.PI/4;const x=Math.round(Math.cos(angle)*1e8)/1e8,y=Math.round(Math.sin(angle)*1e8)/1e8;const length=dx*x+dy*y;if(length<2)continue;const prev=legs.at(-1);if(prev&&Math.abs(prev.x-x)<1e-6&&Math.abs(prev.y-y)<1e-6)prev.length+=length;else legs.push({x,y,length})}
 if(!legs.length)return reduced.slice(0,closed?-1:undefined)
 if(end&&legs.length===1){const dx=end.x-start.x,dy=end.y-start.y,ax=Math.abs(dx),ay=Math.abs(dy),d=Math.min(ax,ay);if(d<.01||Math.abs(ax-ay)<.01)return [{...start},{...end}];const elbow=ax>=ay?{x:end.x-Math.sign(dx)*d,y:start.y}:{x:start.x,y:end.y-Math.sign(dy)*d};return [{...start},elbow,{...end}]}
 if(end){const predicted=legs.reduce((p,l)=>({x:p.x+l.x*l.length,y:p.y+l.y*l.length}),{...start});const dx=end.x-predicted.x,dy=end.y-predicted.y;const xx=legs.reduce((s,l)=>s+l.x*l.x,0),xy=legs.reduce((s,l)=>s+l.x*l.y,0),yy=legs.reduce((s,l)=>s+l.y*l.y,0);const determinant=xx*yy-xy*xy;if(determinant>1e-6){const a=(yy*dx-xy*dy)/determinant,b=(xx*dy-xy*dx)/determinant;const fit=legs.map(l=>l.length+a*l.x+b*l.y);if(fit.every(v=>v>2))legs.forEach((l,i)=>l.length=fit[i])}}
 const out=[{...start}];for(const l of legs){const p=out.at(-1)!;out.push({x:p.x+l.x*l.length,y:p.y+l.y*l.length})}
 if(end){const last=out.at(-1)!;if(dist(last,end)<.01)out[out.length-1]={...end};else{const dx=end.x-last.x,dy=end.y-last.y,d=Math.min(Math.abs(dx),Math.abs(dy));const elbow={x:last.x+Math.sign(dx)*d,y:last.y+Math.sign(dy)*d};if(dist(last,elbow)>.01&&dist(elbow,end)>.01)out.push(elbow);out.push({...end})}}
 if(closed&&dist(out[0],out.at(-1)!)<.01)out.pop();return out
}
export function insertStationOnPath(path:FreePath,items:BranchElement[],stop:Stop,fraction:number):boolean{const f=Math.max(0,Math.min(1,fraction)),ids=items.map(e=>e.id);if(items.some(e=>Math.abs(stationFraction(path,ids,e.id)-f)<.015))return false;if(path.placement?.startId&&f<.012||path.placement?.endId&&f>.988)return false;for(const e of items)path.positions[e.id]=stationFraction(path,ids,e.id);const index=items.findIndex(e=>path.positions[e.id]>f);path.positions[stop.id]=f;items.splice(index<0?items.length:index,0,stop);return true}
export function redrawFreeBranch(branch:Branch,path:FreePath){const old=branch.$branch.freePath!;const ids=branch.$branch.elements.map(e=>e.id);branch.$branch.freePath={...path,name:old.name,positions:Object.fromEntries(ids.map(id=>[id,stationFraction(old,ids,id)]))}}

/** Stations in this path and in paths transitively attached to it cannot anchor its redraw. */
export function dependentAnchorIds(topology:unknown,pathId:string):string[]{
 const paths:FreeBranch[]=[];const seen=new Set<object>();
 function walk(v:unknown){if(!v||typeof v!=='object'||seen.has(v))return;seen.add(v);if(Array.isArray(v)){v.forEach(walk);return}const o=v as Record<string,unknown>;if(o.$branch&&(o.$branch as Branch['$branch']).freePath)paths.push(v as FreeBranch);for(const [k,c] of Object.entries(o))if(k!=='$stop'&&k!=='freePath')walk(c)}
 walk(topology);const ids=new Set<string>(),included=new Set<string>();
 let changed=true;while(changed){changed=false;for(const path of paths){if(included.has(path.id))continue;const a=path.$branch.freePath.placement;if(path.id!==pathId&&!((a?.startId&&ids.has(a.startId))||(a?.endId&&ids.has(a.endId))||included.has(parseJunctionId(a?.startId)?.branchId??'')||included.has(parseJunctionId(a?.endId)?.branchId??'')))continue;included.add(path.id);for(const stop of path.$branch.elements)ids.add(stop.id);changed=true}}
 return [...ids];
}

/** Stable ordering for the same BranchElement list used by the native sortable editor. */
export function placeBranchElement(path:FreePath,items:BranchElement[],id:string,fraction:number,previous:readonly string[]=items.map(e=>e.id)){
 const f=Math.max(0,Math.min(1,fraction));for(const e of items)if(e.id!==id&&!Number.isFinite(path.positions[e.id]))path.positions[e.id]=stationFraction(path,previous,e.id);
 path.positions[id]=f;items.sort((a,b)=>stationFraction(path,previous,a.id)-stationFraction(path,previous,b.id));return f
}
export function pruneBranchPositions(path:FreePath,items:readonly BranchElement[]){const ids=new Set(items.map(e=>e.id));for(const id of Object.keys(path.positions))if(!ids.has(id))delete path.positions[id]}
