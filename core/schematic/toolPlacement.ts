import { railAt, railHitsAt, classicInsertion, classicMarkerCenters, type ScreenPoint, type RailHit } from './dropRail.ts'
import type { NativeTool, NativeElement } from './nativeBranch.ts'
export type ToolPlacementStarter=(type:NativeTool,item:NativeElement,event:PointerEvent)=>void
export const isRailContent=(type:NativeTool)=>['STOP','SPACER','AREA_SEPARATOR','ONE_WAY_LOOP'].includes(type)
export type LoopSide='mainStops'|'stops'
type RailToolTarget = {kind:'free'|'classic'|'loop';owner:HTMLElement;point:ScreenPoint;cursor:ScreenPoint;index?:number;angle?:number;loopSide?:LoopSide;distance?:number}
export type ToolTarget = RailToolTarget|{kind:'section';owner:HTMLElement;point:ScreenPoint;cursor:ScreenPoint;index:number;pairPoints?:ScreenPoint[]}
export const STOP_SNAP_RADIUS=34
export type StopTargetOptions={draft?:boolean;excludeId?:string;previous?:{ownerId:string;index:number;kind?:RailToolTarget['kind'];loopSide?:LoopSide}}
const excluded='.native-placement-preview,.native-preview-bank,.placement-simulation,.section-ghost,.branch-element-ghost,.toolbox-item,.sortable-fallback,.free-path-redrawing'
const distance=(a:ScreenPoint,b:ScreenPoint)=>Math.hypot(a.x-b.x,a.y-b.y)
function valid(el:Element,draft=false){return !el.closest(draft?excluded.replace('.placement-simulation,',''):excluded)}
export function nearestInsertionGap(bounds:readonly {left:number;right:number}[],x:number):{index:number;x:number}|null{
 if(!bounds.length)return null
 const candidates=[bounds[0].left,...bounds.slice(1).map((b,i)=>(bounds[i].right+b.left)/2),bounds[bounds.length-1].right]
 let index=0;for(let i=1;i<candidates.length;i++)if(Math.abs(candidates[i]-x)<Math.abs(candidates[index]-x))index=i
 return {index,x:candidates[index]}
}
function railOwner(scope:Element,hit:RailHit,draft=false){return Array.from(scope.querySelectorAll<HTMLElement>('.branch-wrapper[data-branch-id]')).find(e=>e.dataset.branchId===hit.id&&valid(e,draft))}
function freeAngle(owner:HTMLElement,p:ScreenPoint){
 const path=owner.querySelector<SVGPathElement>('.free-path-rail'),m=path?.getScreenCTM();if(!path||!m)return 0
 const length=path.getTotalLength(),n=Math.max(2,Math.min(800,Math.ceil(length*Math.hypot(m.a,m.b)/3)));let nearest=Infinity,angle=0,a=path.getPointAtLength(0).matrixTransform(m)
 for(let i=1;i<=n;i++){const b=path.getPointAtLength(length*i/n).matrixTransform(m),dx=b.x-a.x,dy=b.y-a.y,t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy||1))),d=Math.hypot(p.x-a.x-t*dx,p.y-a.y-t*dy);if(d<nearest){nearest=d;angle=Math.atan2(dy,dx)*180/Math.PI}a=b}
 return angle
}
function forkOutputs(node:HTMLElement):ScreenPoint[]|undefined{
 const path=node.querySelector<SVGPathElement>('.fork-svg path'),matrix=path?.getScreenCTM(),d=path?.getAttribute('d');if(!path||!matrix||!d)return
 const sub=d.match(/[Mm][^Mm]+/g);if(sub?.length!==2)return
 // Fork uses two independent SVG subpaths. Measure the endpoints using the
 // same path geometry as the actual renderer, not an estimated fork width.
 const points=sub.map(segment=>{const p=document.createElementNS('http://www.w3.org/2000/svg','path');p.setAttribute('d',segment);const a=p.getPointAtLength(0),b=p.getPointAtLength(p.getTotalLength());return [a.matrixTransform(matrix),b.matrixTransform(matrix)]})
 const left=distance(points[0][0],points[1][0]),right=distance(points[0][1],points[1][1]);return points.map(p=>left>right?p[0]:p[1]).map(p=>({x:p.x,y:p.y}))
}
function sectionCandidate(list:HTMLElement,p:ScreenPoint,type:NativeTool,preferred:HTMLElement|undefined):{target:ToolTarget;score:number}|null{
 if(!valid(list)||!list.dataset.nativeSectionId)return null
 if(type==='LOOP'&&list.parentElement?.classList.contains('inner')&&list.closest('.child-branch'))return null
 const r=list.getBoundingClientRect();if(!r.width||!r.height)return null
 // Use direct native elements only; nested branches and preview nodes cannot
 // accidentally turn into siblings of the current section.
 const children=Array.from(list.children).filter((e):e is HTMLElement=>e instanceof HTMLElement&&!!e.dataset.sectionElementId&&valid(e))
 const rects=children.map(e=>e.getBoundingClientRect()),visible=rects.filter(v=>v.width>0&&v.height>0)
 const top=Math.min(r.top,...visible.map(v=>v.top)),bottom=Math.max(r.bottom,...visible.map(v=>v.bottom))
 const left=Math.min(r.left,...visible.map(v=>v.left)),right=Math.max(r.right,...visible.map(v=>v.right))
 let preferredList=preferred?.closest('.elements.open');if(type==='LOOP'){const parallel=preferredList?.closest('.parallel-branches');if(parallel)preferredList=parallel.closest('.section-element')?.parentElement??preferredList}
 const preferredSection=preferredList===list
 if(!preferredSection&&(p.x<left-16||p.x>right+16||p.y<top-12||p.y>bottom+12))return null
 const gaps=nearestInsertionGap(rects,p.x),index=gaps?.index??0
 if(type==='BRANCH'&&[children[index-1],children[index]].some(e=>e?.dataset.sectionElementKind==='BRANCH'&&!e.querySelector('.free-path-branch')))return null
 let point={x:gaps?.x??r.left+r.width/2,y:r.top+r.height/2}
 let pairPoints:ScreenPoint[]|undefined
 if(type==='PARALLEL_BRANCHES'){
  const adjacent=[children[index-1],children[index]].find(e=>e?.dataset.sectionElementKind==='FORK'&&!e.dataset.pairedParallel)
  if(adjacent){pairPoints=forkOutputs(adjacent);if(pairPoints?.length===2)point={x:(pairPoints[0].x+pairPoints[1].x)/2,y:(pairPoints[0].y+pairPoints[1].y)/2}}
 }
 const score=(preferredSection?-10000:0)+Math.abs(p.y-(r.top+r.height/2))*3+Math.abs(p.x-(gaps?.x??point.x))*.25
 return {target:{kind:'section',owner:list,point,cursor:p,index,pairPoints},score}
}
/** A classic branch advertises a rectangular reception area, not a thin
 * SVG path. Read the live list box (including its CSS transform and zoom)
 * and the exact highlighted pseudo-element height. Before Vue has flushed
 * the highlight, use its equivalent prospective geometry. */
export function classicStopZone(list:HTMLElement){
 const r=list.getBoundingClientRect();if(!r.width||!r.height||!list.offsetHeight)return null
 const scale=r.height/list.offsetHeight,css=getComputedStyle(list),font=Number.parseFloat(css.fontSize)||16
 const highlighted=list.classList.contains('emphasize')
 const pseudoHeight=highlighted?Number.parseFloat(getComputedStyle(list,'::after').height):NaN
 const height=(Number.isFinite(pseudoHeight)&&pseudoHeight>0?pseudoHeight:Math.max(list.offsetHeight/2,5*font))*scale
 const extra=highlighted&&!list.classList.contains('stop-targeting')?0:2*font*(list.offsetWidth?r.width/list.offsetWidth:scale)
 return {left:r.left-extra,right:r.right+extra,top:r.top+r.height/2-height/2,bottom:r.top+r.height/2+height/2}
}
const END_REACH=50
const SWITCH_MARGIN=5
/** Rank candidates by physical distance. A small switch margin suppresses
 * flicker on neighbouring rails without trapping a deliberate branch change. */
export function chooseStableStop<T extends {ownerId:string;kind:string;loopSide?:LoopSide;distance:number}>(candidates:readonly T[],previous?:{ownerId:string;kind?:string;loopSide?:LoopSide}):T|null{
 const ordered=[...candidates].sort((a,b)=>a.distance-b.distance)
 const best=ordered[0];if(!best)return null
 const old=previous&&ordered.find(t=>t.ownerId===previous.ownerId&&(!previous.kind||t.kind===previous.kind)&&t.loopSide===previous.loopSide)
 return old&&old.distance<=best.distance+SWITCH_MARGIN?old:best
}
function classicStopCandidates(scope:HTMLElement,p:ScreenPoint,options:StopTargetOptions={}):RailToolTarget[]{
 const results:RailToolTarget[]=[]
 for(const owner of scope.querySelectorAll<HTMLElement>('.branch-wrapper[data-branch-id]:not(.free-path-branch)')){
  if(!valid(owner,options.draft)||owner.closest('[data-clu-layer-hidden],[data-clu-layer-locked]'))continue
  const list=owner.querySelector<HTMLElement>(':scope > .branch-elements');if(!list||!valid(list,options.draft))continue
  const zone=classicStopZone(list);if(!zone)continue
  const centers=classicMarkerCenters(owner,options.excludeId),first=centers[0],last=centers.at(-1)
  const left=first===undefined?zone.left-24:first-END_REACH,right=last===undefined?zone.right+24:last+END_REACH
  if(p.x<left||p.x>right||p.y<zone.top-14||p.y>zone.bottom+14)continue
  const r=owner.getBoundingClientRect();if(!r.width||!r.height)continue
  let y=(zone.top+zone.bottom)/2,dist=Infinity
  // Groups remain present on an empty branch and on split/coloured rails.
  for(const group of owner.querySelectorAll<SVGGElement>(':scope > .line > svg > g[data-line-id]')){
   const m=group.getScreenCTM();if(!m)continue
   const railY=m.f,d=Math.abs(railY-p.y);if(Number.isFinite(railY)&&d<dist){dist=d;y=railY}
  }
  const outside=first===undefined||last===undefined?0:Math.max(first-p.x,p.x-last,0)
  // End zones are extensions, not a large invisible rail overriding a real
  // nearby free path. A generous horizontal reach is intentional; the score
  // still favours a physical neighbouring rail.
  const score=Math.hypot(Math.abs(y-p.y),outside*.35)
  if(Math.abs(y-p.y)>Math.max(18,Math.min(STOP_SNAP_RADIUS,(zone.bottom-zone.top)/2+10)))continue
  const insert=classicInsertion(owner,{x:p.x,y},options.excludeId,options.previous?.ownerId===owner.dataset.branchId?options.previous?.index:undefined)
  results.push({kind:'classic',owner,point:insert.point,cursor:p,index:insert.index,distance:score})
 }
 return results
}
/** The loop already owns two native station lists. Its SVG detour and
 * horizontal main lane are independent targets, including when the loop is
 * attached to a rotated free path. Measure in screen coordinates. */
function loopStopCandidates(scope:HTMLElement,p:ScreenPoint,options:StopTargetOptions):RailToolTarget[]{
 const results:RailToolTarget[]=[]
 for(const owner of scope.querySelectorAll<HTMLElement>('.one-way-loop-wrapper[data-id]')){
  if(!valid(owner,options.draft)||owner.closest('[data-clu-layer-hidden],[data-clu-layer-locked]'))continue
  const path=owner.querySelector<SVGPathElement>('.one-way-loop-detour-path'),m=path?.getScreenCTM();if(!path||!m)continue
  const screen=(x:number,y:number)=>new DOMPoint(x,y).matrixTransform(m)
  const total=path.getTotalLength();if(!total)continue
  const project=(a:ScreenPoint,b:ScreenPoint)=>{const dx=b.x-a.x,dy=b.y-a.y;const t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy||1)));const point={x:a.x+t*dx,y:a.y+t*dy};return {point,distance:distance(p,point)}}
  // Use the two actual station-bearing horizontal lanes. Curved junctions
  // stay structural and do not advertise a station on the merge itself.
  const local=new DOMPoint(p.x,p.y).matrixTransform(m.inverse());if(local.x<2||local.x>98)continue
  const detourY=owner.querySelector('.placement-bottom')?86:14
  for(const side of ['mainStops','stops'] as const){
   const y=side==='mainStops'?50:detourY,hit=project(screen(side==='mainStops'?2:20,y),screen(side==='mainStops'?98:80,y));
   if(hit.distance>STOP_SNAP_RADIUS)continue
   const list=owner.querySelector(side==='mainStops'?'.one-way-loop-stops-main':'.one-way-loop-stops-detour')
   const centers=Array.from(list?.querySelectorAll<HTMLElement>(':scope > .one-way-loop-stop-slot')??[]).filter(e=>e.dataset.id!==options.excludeId).map(e=>{const r=e.getBoundingClientRect();return new DOMPoint(r.left+r.width/2,r.top+r.height/2).matrixTransform(m.inverse()).x})
   let index=centers.findIndex(x=>local.x<x);if(index<0)index=centers.length
   const prev=options.previous;if(prev&&prev.ownerId===owner.dataset.id&&prev.loopSide===side&&prev.index>=0&&prev.index<=centers.length){const margin=1.25/Math.max(.01,Math.hypot(m.a,m.b));if(local.x>=(centers[prev.index-1]??-Infinity)-margin&&local.x<=(centers[prev.index]??Infinity)+margin)index=prev.index}
   // Before commit the loop does not grow or move. The preview identifies
   // the selected gap on this lane; the native distribution takes over
   // after insertion, using exactly the same index.
   const a=centers[index-1],b=centers[index]
   const x=a!==undefined&&b!==undefined?(a+b)/2:b!==undefined?Math.min(local.x,b-3):a!==undefined?Math.max(local.x,a+3):28
   const anchor=screen(Math.max(side==='mainStops'?2:20,Math.min(side==='mainStops'?98:80,x)),y)
   results.push({kind:'loop',owner,loopSide:side,point:anchor,cursor:p,index,distance:hit.distance})
  }
 }
 return results
}
/** One authoritative target for the preview and the actual pointer release. */
export function resolveToolTarget(scope:HTMLElement,p:ScreenPoint,type:NativeTool,options:StopTargetOptions={}):ToolTarget|null{
 const stop=type==='STOP',draft=stop&&!!options.draft;
 if(stop){
  const candidates:RailToolTarget[]=[]
  for(const hit of railHitsAt(scope,p,STOP_SNAP_RADIUS,draft)){
   const owner=railOwner(scope,hit,draft);if(!owner)continue
   if(hit.kind==='free')candidates.push({kind:'free',owner,point:hit.point,cursor:p,angle:0,distance:hit.distance})
   else {
    const insert=classicInsertion(owner,{x:p.x,y:hit.point.y},options.excludeId,options.previous?.ownerId===owner.dataset.branchId?options.previous?.index:undefined)
    candidates.push({kind:'classic',owner,point:insert.point,cursor:p,index:insert.index,distance:hit.distance})
   }
  }
  const zones=classicStopCandidates(scope,p,options),loop=loopStopCandidates(scope,p,options)
  // A real rail is preferable to a speculative reception zone for that
  // branch, except for the two outer insertion areas.
  for(const zone of zones){
   const actual=candidates.find(t=>t.kind==='classic'&&t.owner===zone.owner)
   if(!actual||(zone.distance??Infinity)<(actual.distance??Infinity))candidates.push(zone)
  }
  // At a one-way loop the main lane is physically the same rail as its
  // parent. The station belongs to the loop, not to the parent's list.
  for(const t of loop){
   for(let i=candidates.length-1;i>=0;i--){
    const c=candidates[i]
    if(c.kind==='classic'&&c.owner.contains(t.owner)&&(t.distance??Infinity)<=(c.distance??Infinity)+1)candidates.splice(i,1)
   }
   candidates.push(t)
  }
  const ranked=candidates.map(target=>({target,ownerId:target.kind==='loop'?target.owner.dataset.id!:target.owner.dataset.branchId!,kind:target.kind,loopSide:target.loopSide,distance:target.distance??Infinity}))
  return chooseStableStop(ranked,options.previous)?.target??null
 }
 const hit=railAt(scope,p,12),owner=hit?railOwner(scope,hit):undefined
 if(hit&&owner&&hit.kind==='free')return {kind:'free',owner,point:hit.point,cursor:p,angle:['ONE_WAY_LOOP','AREA_SEPARATOR'].includes(type)?freeAngle(owner,hit.point):0}
 if(isRailContent(type)){
  if(!hit||!owner)return null
  const insert=classicInsertion(owner,hit.point);return {kind:'classic',owner,point:insert.point,cursor:p,index:insert.index}
 }
 const candidates=Array.from(scope.querySelectorAll<HTMLElement>('.elements.open[data-native-section-id]')).map(e=>sectionCandidate(e,p,type,owner)).filter((e):e is NonNullable<typeof e>=>!!e)
 candidates.sort((a,b)=>a.score-b.score);return candidates[0]?.target??null
}
