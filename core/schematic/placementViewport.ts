/** A placement preview has its own render surface, but shares the view that
 * existed when the gesture began. Never fit that view to a draft's dimensions. */
export type ViewPoint = {x:number;y:number}
export type PlacementView = {origin:ViewPoint;zoom:number;anchors:{selector:string;point:ViewPoint}[]}
export function lockedPlacementLayout(view:PlacementView, anchor?:{screen:ViewPoint;local:ViewPoint}) {
 const {zoom,origin}=view
 return {left:anchor?anchor.screen.x-anchor.local.x*zoom:origin.x,top:anchor?anchor.screen.y-anchor.local.y*zoom:origin.y,zoom,scale:zoom}
}
function visiblePoint(node:Element):ViewPoint|null {
 const rect=node.getBoundingClientRect()
 if(!rect.width&&!rect.height)return null
 if(node instanceof SVGPathElement){
  const matrix=node.getScreenCTM();if(matrix){try{const p=node.getPointAtLength(0).matrixTransform(matrix);return {x:p.x,y:p.y}}catch{}}
 }
 return {x:rect.left+rect.width/2,y:rect.top+rect.height/2}
}
/** Use the same existing marker for every target in a gesture. This cancels
 * the change in native paper padding/centering when a new fork grows a sheet. */
export function capturePlacementView(paper:HTMLElement,overlay:HTMLElement,zoom:number):PlacementView {
 const overlayRect=overlay.getBoundingClientRect(),paperRect=paper.getBoundingClientRect(),relative=(p:ViewPoint)=>({x:p.x-overlayRect.left,y:p.y-overlayRect.top})
 const anchors:PlacementView['anchors']=[],seen=new Set<string>()
 const append=(selector:string,node:Element)=>{if(seen.has(selector))return;const point=visiblePoint(node);if(!point)return;seen.add(selector);anchors.push({selector,point:relative(point)})}
 for(const item of paper.querySelectorAll<HTMLElement>('.branch-elements > [data-id],.free-stop-anchor[data-id]')){
  if(!item.dataset.id||item.closest('.branch-element-ghost,.section-ghost,.native-placement-preview'))continue
  const handle=item.querySelector('.dot .branch-element-handle'),marker=handle??item.querySelector('.dot');if(!marker)continue
  append(`[data-id="${CSS.escape(item.dataset.id)}"] .dot${handle?' .branch-element-handle':''}`,marker)
  if(anchors.length>=4)break
 }
 // A newly created branch may not yet contain any stop. Keep its first rail
 // endpoint fixed instead; fallback to the frozen paper origin on empty plans.
 for(const rail of paper.querySelectorAll<SVGPathElement>('.free-path-rail,.branch-wrapper:not(.free-path-branch) > .line > svg > g > path')){
  const id=rail.closest<HTMLElement>('[data-branch-id]')?.dataset.branchId;if(!id||rail.closest('.section-ghost,.branch-element-ghost,.native-placement-preview'))continue
  const owner=`.branch-wrapper[data-branch-id="${CSS.escape(id)}"]`
  append(rail.classList.contains('free-path-rail')?`${owner} .free-path-rail`:`${owner} > .line > svg > g > path`,rail)
  if(anchors.length>=8)break
 }
 return {origin:relative({x:paperRect.left,y:paperRect.top}),zoom,anchors}
}
export function layoutPlacementDraft(view:PlacementView,draft:HTMLElement){
 const rect=draft.getBoundingClientRect()
 for(const anchor of view.anchors){const node=draft.querySelector(anchor.selector);if(!node)continue;const p=visiblePoint(node);if(!p)continue
  return lockedPlacementLayout(view,{screen:anchor.point,local:{x:(p.x-rect.left)/view.zoom,y:(p.y-rect.top)/view.zoom}})
 }
 return lockedPlacementLayout(view)
}
