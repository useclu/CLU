/** Screen-space rail targeting, independent of zoom and of large label/branch boxes. */
export interface ScreenPoint {x:number;y:number}
export interface RailCandidate {id:string;kind:'free'|'classic';points:ScreenPoint[];selected?:boolean}
export interface RailHit {id:string;kind:RailCandidate['kind'];point:ScreenPoint;distance:number}
export function closestRail(p:ScreenPoint, rails:readonly RailCandidate[], radius=12):RailHit|null {
 let best:RailHit|null=null,bestSelected=false
 for(const rail of rails)for(let i=1;i<rail.points.length;i++){
  const a=rail.points[i-1],b=rail.points[i],dx=b.x-a.x,dy=b.y-a.y,d=dx*dx+dy*dy
  if(!d)continue
  const t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/d)),point={x:a.x+t*dx,y:a.y+t*dy},distance=Math.hypot(point.x-p.x,point.y-p.y)
  // At a junction the ordinary rail wins a geometric tie, not an overlapping bounding box.
  if(distance<=radius&&(!best||distance<best.distance-.5||Math.abs(distance-best.distance)<=.5&&(!!rail.selected!==bestSelected?!!rail.selected:rail.kind==='classic'&&best.kind==='free'))){best={id:rail.id,kind:rail.kind,point,distance};bestSelected=!!rail.selected}
 }
 return best
}
export function dragPoint(event:unknown):ScreenPoint|null{const e=event as MouseEvent|TouchEvent|undefined;const p=e&&('touches' in e?(e.touches[0]??e.changedTouches[0]):e);return p&&Number.isFinite(p.clientX)&&Number.isFinite(p.clientY)?{x:p.clientX,y:p.clientY}:null}
function measuredRails(scope:Element|null,p:ScreenPoint,radius=12,allowDraft=false):RailCandidate[]{
 if(!scope)return []
 const candidates:RailCandidate[]=[]
 for(const path of scope.querySelectorAll<SVGPathElement>('.free-path-rail,.branch-wrapper:not(.free-path-branch) > .line > svg > g > path')){
  const owner=path.closest<HTMLElement>('[data-branch-id]');if(!owner?.dataset.branchId||path.closest('[data-clu-layer-hidden],[data-clu-layer-locked],.section-ghost,.branch-element-ghost,.sortable-fallback,.free-path-redrawing,.native-placement-preview,.native-preview-bank,.toolbox-item')||(!allowDraft&&path.closest('.placement-simulation')))continue
  const rect=path.getBoundingClientRect(),padding=radius+2;if(p.x<rect.left-padding||p.x>rect.right+padding||p.y<rect.top-padding||p.y>rect.bottom+padding)continue
  const matrix=path.getScreenCTM();if(!matrix)continue
  let len:number;try{len=path.getTotalLength()}catch{continue}if(!Number.isFinite(len)||len<=0)continue
  const kind=path.classList.contains('free-path-rail')?'free':'classic',n=kind==='classic'?1:Math.max(2,Math.min(400,Math.ceil(len*Math.hypot(matrix.a,matrix.b)/6)))
  const points:ScreenPoint[]=[];
  // The free-path renderer produces an absolute M/L polyline, including
  // sampled rounded corners. Use every vertex instead of skipping short
  // legs on long or highly zoomed paths. Other SVG syntax uses sampling.
  const d=path.getAttribute('d')??'',vertices=kind==='free'&&!d.replace(/[-+]?(?:\d*\.)?\d+(?:e[-+]?\d+)?/gi,'').replace(/[ML,\s]/g,'')?d.match(/[-+]?(?:\d*\.)?\d+(?:e[-+]?\d+)?/gi)?.map(Number):undefined;
  if(vertices&&vertices.length>=4&&vertices.length%2===0){for(let i=0;i<vertices.length;i+=2){const q=new DOMPoint(vertices[i],vertices[i+1]).matrixTransform(matrix);points.push({x:q.x,y:q.y})}}
  else for(let i=0;i<=n;i++){const q=path.getPointAtLength(len*i/n).matrixTransform(matrix);points.push({x:q.x,y:q.y})}
  candidates.push({id:owner.dataset.branchId,kind,points,selected:owner.dataset.dropSelected==='yes'})
 }
 return candidates
}
export function railAt(scope:Element|null,p:ScreenPoint,radius=12,allowDraft=false):RailHit|null{
 return closestRail(p,measuredRails(scope,p,radius,allowDraft),radius)
}
/** The individual hits allow a gesture to keep its current rail until an
 * adjacent rail is genuinely nearer, rather than switching at every pixel. */
export function railHitsAt(scope:Element|null,p:ScreenPoint,radius=12,allowDraft=false):RailHit[]{
 return measuredRails(scope,p,radius,allowDraft).flatMap(rail=>{const hit=closestRail(p,[rail],radius);return hit?[hit]:[]})
}

/** Sortable can decline a valid SVG drop when its rectangular list has no matching child.
 * Only for toolbox clones: commit the already previewed native item if the source kept it.
 */
export function finishPreviewedToolDrop(event:{from:HTMLElement;to:HTMLElement;originalEvent?:unknown},item:unknown,commitFree?:(id:string,fraction:number)=>boolean):boolean{
 if(event.from!==event.to||!item)return false
 const p=dragPoint(event.originalEvent),scope=event.from.closest('.map-editor')?.querySelector('.editor-map-surface')??null
 if(!p||!scope)return false
 const hit=railAt(scope,p);if(!hit)return false
 const owner=Array.from(scope.querySelectorAll<HTMLElement>(hit.kind==='free'?'.free-path-branch[data-branch-id]':'.branch-wrapper[data-branch-id]:not(.free-path-branch)')).find(el=>el.dataset.branchId===hit.id&&!el.closest('.native-placement-preview,.toolbox-item,.section-ghost'))
 if(!owner||(hit.kind==='classic'&&owner.dataset.classicDropPreview!=='yes'))return false
 if(hit.kind==='free'&&commitFree){const path=owner.querySelector<SVGPathElement>('.free-path-rail'),m=path?.getScreenCTM();if(!path||!m)return false;const total=path.getTotalLength();if(!total)return false;const n=Math.max(2,Math.min(1000,Math.ceil(total*Math.hypot(m.a,m.b)/4)));let distance=Infinity,f=0;let a=path.getPointAtLength(0).matrixTransform(m);for(let i=1;i<=n;i++){const b=path.getPointAtLength(total*i/n).matrixTransform(m),dx=b.x-a.x,dy=b.y-a.y,t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy||1))),d=Math.hypot(p.x-a.x-t*dx,p.y-a.y-t*dy);if(d<distance){distance=d;f=(i-1+t)/n}a=b}return commitFree(hit.id,f)}
 return !owner.dispatchEvent(new CustomEvent('clu-native-tool-drop',{cancelable:true,detail:{point:p,item}}))
}

/** Native marker coordinates, independent of the widths of station names. */
export function classicMarkerCenters(owner:HTMLElement,excludeId?:string):number[]{
 const children=Array.from(owner.querySelectorAll<HTMLElement>(':scope > .branch-elements > [data-id]')).filter(el=>!el.classList.contains('branch-element-ghost')&&el.dataset.id!==excludeId)
 return children.map(el=>{const r=((el.matches('.one-way-loop-wrapper,.branch-loop-wrapper')?el:el.querySelector('.dot-wrapper')??el.querySelector('.dot .branch-element-handle'))??el).getBoundingClientRect();return r.left+r.width/2})
}
/** Insertion into the existing ordered native list, using the visible stop markers. */
export function classicInsertion(owner:HTMLElement,p:ScreenPoint,excludeId?:string,preferredIndex?:number):{index:number;point:ScreenPoint}{
 const centers=classicMarkerCenters(owner,excludeId)
 let index=centers.findIndex(x=>p.x<x);if(index<0)index=centers.length
 // Keep the selected gap until the pointer clearly crosses a neighbouring
 // marker. This screen-pixel hysteresis prevents oscillation during reflow.
 if(preferredIndex!==undefined&&Number.isInteger(preferredIndex)&&preferredIndex>=0&&preferredIndex<=centers.length){
  const left=centers[preferredIndex-1]??-Infinity,right=centers[preferredIndex]??Infinity;
  const tolerance=Math.min(1.25,Math.max(.25,(right-left)*.06))
  if(p.x>=left-tolerance&&p.x<=right+tolerance)index=preferredIndex
 }
 const prev=centers[index-1],next=centers[index]
 const edge=12
 const x=prev!==undefined&&next!==undefined?(prev+next)/2:next!==undefined?Math.min(p.x,next-edge):prev!==undefined?Math.max(p.x,prev+edge):p.x
 return {index,point:{x,y:p.y}}
}
