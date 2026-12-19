/** Native drag image: capture the painted element in screen pixels, never the
 * layout box of the paper. No async rendering or modification of the source. */
export type ScreenPoint = {x:number;y:number}
export type PaintBounds = {left:number;top:number;right:number;bottom:number}
export function dragImageLayout(box:PaintBounds, pointer:ScreenPoint, maxSize=768) {
  const padding=5, left=box.left-padding, top=box.top-padding
  const width=Math.max(1,box.right-box.left+padding*2), height=Math.max(1,box.bottom-box.top+padding*2)
  const scale=Math.min(1,maxSize/Math.max(width,height))
  return {left,top,scale,width:Math.ceil(width*scale),height:Math.ceil(height*scale),
    offsetX:Math.max(0,Math.min(Math.ceil(width*scale)-1,Math.round((pointer.x-left)*scale))),
    offsetY:Math.max(0,Math.min(Math.ceil(height*scale)-1,Math.round((pointer.y-top)*scale)))}
}
const ignored='.native-placement-preview,.placement-simulation,.export-hide,.free-path-hit,.free-path-node,defs,clipPath,mask,pattern,marker'
function visible(el:Element) {
  if(el.closest(ignored))return false
  for(let e:Element|null=el;e;e=e.parentElement){const s=getComputedStyle(e);if(s.display==='none'||s.visibility==='hidden'||Number(s.opacity)===0)return false;if(e.classList.contains('editor-map-surface'))break}
  return true
}
function painted(color:string){return !!color&&color!=='none'&&color!=='transparent'&&!/^rgba\([^)]*,\s*0\s*\)$/.test(color)&&!color.startsWith('url(')}
function geometry(el:SVGGeometryElement):Path2D|null {
  if(el instanceof SVGPathElement)return new Path2D(el.getAttribute('d')??'')
  const p=new Path2D()
  if(el instanceof SVGLineElement){p.moveTo(el.x1.baseVal.value,el.y1.baseVal.value);p.lineTo(el.x2.baseVal.value,el.y2.baseVal.value)}
  else if(el instanceof SVGCircleElement){p.arc(el.cx.baseVal.value,el.cy.baseVal.value,el.r.baseVal.value,0,Math.PI*2)}
  else if(el instanceof SVGEllipseElement){p.ellipse(el.cx.baseVal.value,el.cy.baseVal.value,el.rx.baseVal.value,el.ry.baseVal.value,0,0,Math.PI*2)}
  else if(el instanceof SVGRectElement){const x=el.x.baseVal.value,y=el.y.baseVal.value,w=el.width.baseVal.value,h=el.height.baseVal.value,r=Math.min(w/2,h/2,Math.max(el.rx.baseVal.value,el.ry.baseVal.value));if(r&&typeof p.roundRect==='function')p.roundRect(x,y,w,h,r);else p.rect(x,y,w,h)}
  else if(el instanceof SVGPolylineElement||el instanceof SVGPolygonElement){for(let i=0;i<el.points.numberOfItems;i++){const q=el.points.getItem(i);if(i)p.lineTo(q.x,q.y);else p.moveTo(q.x,q.y)}if(el instanceof SVGPolygonElement)p.closePath()}
  else return null
  return p
}
type Paint={box:PaintBounds;draw:(ctx:CanvasRenderingContext2D)=>void}
function finiteBox(b:PaintBounds){return [b.left,b.top,b.right,b.bottom].every(Number.isFinite)&&b.right>=b.left&&b.bottom>=b.top}
function svgPaint(el:SVGGeometryElement):Paint|null {
  if(!visible(el))return null
  const s=getComputedStyle(el), fill=painted(s.fill),stroke=painted(s.stroke), sw=Number.parseFloat(s.strokeWidth)||0
  if(!fill&&(!stroke||!sw))return null
  try{
    const m=el.getScreenCTM(),r=el.getBoundingClientRect(),p=geometry(el);if(!m||!p)return null
    const pad=stroke?sw*Math.max(Math.hypot(m.a,m.b),Math.hypot(m.c,m.d))/2:0
    const box={left:r.left-pad,top:r.top-pad,right:r.right+pad,bottom:r.bottom+pad};if(!finiteBox(box)||box.right===box.left&&box.bottom===box.top)return null
    return {box,draw(ctx){ctx.save();ctx.transform(m.a,m.b,m.c,m.d,m.e,m.f);ctx.globalAlpha*=Number(s.opacity)||1;if(fill){ctx.save();ctx.globalAlpha*=Number(s.fillOpacity);ctx.fillStyle=s.fill;ctx.fill(p,s.fillRule==='evenodd'?'evenodd':'nonzero');ctx.restore()}if(stroke&&sw){ctx.globalAlpha*=Number(s.strokeOpacity);ctx.strokeStyle=s.stroke;ctx.lineWidth=sw;ctx.lineCap=s.strokeLinecap as CanvasLineCap;ctx.lineJoin=s.strokeLinejoin as CanvasLineJoin;const dash=s.strokeDasharray.split(/[,\s]+/).map(Number.parseFloat);if(dash.length&&dash.every(v=>Number.isFinite(v)&&v>=0))ctx.setLineDash(dash);ctx.stroke(p)}ctx.restore()}}
  }catch{return null}
}
function markerPaint(el:HTMLElement):Paint|null {
  if(!visible(el))return null;const s=getComputedStyle(el),r=el.getBoundingClientRect(),fill=painted(s.backgroundColor),border=painted(s.borderTopColor)&&Number.parseFloat(s.borderTopWidth)>0
  if(!r.width||!r.height||(!fill&&!border))return null
  return {box:r,draw(ctx){ctx.save();ctx.beginPath();const radius=Math.min(r.width/2,r.height/2,Math.max(0,Number.parseFloat(s.borderTopLeftRadius)||0));if(s.borderTopLeftRadius.includes('%'))ctx.ellipse(r.left+r.width/2,r.top+r.height/2,r.width/2,r.height/2,0,0,Math.PI*2);else ctx.roundRect(r.left,r.top,r.width,r.height,radius);if(fill){ctx.fillStyle=s.backgroundColor;ctx.fill()}if(border){ctx.lineWidth=Math.min(r.width,r.height)/7;ctx.strokeStyle=s.borderTopColor;ctx.stroke()}ctx.restore()}}
}
function textPaint(el:HTMLElement):Paint|null {
  if(!visible(el))return null;const text=(el.innerText||el.textContent||'').trim();if(!text)return null
  const r=el.getBoundingClientRect(),s=getComputedStyle(el);if(!r.width||!r.height||!painted(s.color))return null
  return {box:r,draw(ctx){ctx.save();ctx.fillStyle=s.color;ctx.textBaseline='middle';ctx.font=`${s.fontWeight} ${Math.max(8,Math.min(28,r.height*.65))}px ${s.fontFamily}`;ctx.fillText(text,r.left,r.top+r.height/2,r.width);ctx.restore()}}
}
/** A canvas contains only the selected subtree's painted rails, markers and text.
 * Screen CTMs already include the editor zoom, nested rotations and scrolling. */
export function createElementDragImage(source:Element,pointer:ScreenPoint){
  const paints:Paint[]=[]
  const svgSelector='path,line,circle,ellipse,rect,polyline,polygon'
  const svgNodes=[...(source.matches(svgSelector)?[source]:[]),...source.querySelectorAll(svgSelector)]
  for(const el of svgNodes)if(el instanceof SVGGeometryElement){const paint=svgPaint(el);if(paint)paints.push(paint)}
  for(const el of source.querySelectorAll<HTMLElement>('.dot-wrapper .dot,.shared-stop,.vertical-stop,.shared-stop-dot,.vertical-stop-dot')){const paint=markerPaint(el);if(paint)paints.push(paint)}
  for(const el of source.querySelectorAll<HTMLElement>('.annotation-text,.names')){const paint=textPaint(el);if(paint)paints.push(paint)}
  if(!paints.length){const r=source.getBoundingClientRect(),w=Math.max(16,Math.min(90,r.width||24)),h=Math.max(12,Math.min(30,r.height||20)),left=pointer.x-w/2,top=pointer.y-h/2;paints.push({box:{left,top,right:left+w,bottom:top+h},draw(ctx){ctx.strokeStyle='#8795a5';ctx.lineWidth=2;ctx.beginPath();ctx.roundRect(left,top,w,h,4);ctx.stroke()}})}
  const box=paints.reduce((b,p)=>({left:Math.min(b.left,p.box.left),top:Math.min(b.top,p.box.top),right:Math.max(b.right,p.box.right),bottom:Math.max(b.bottom,p.box.bottom)}),{left:Infinity,top:Infinity,right:-Infinity,bottom:-Infinity})
  const layout=dragImageLayout(box,pointer),canvas=document.createElement('canvas');canvas.width=layout.width;canvas.height=layout.height
  canvas.setAttribute('aria-hidden','true');canvas.dataset.cluDragImage='true';const ctx=canvas.getContext('2d');if(ctx){ctx.globalAlpha=.75;ctx.scale(layout.scale,layout.scale);ctx.translate(-layout.left,-layout.top);for(const p of paints)p.draw(ctx)}
  return {canvas,...layout}
}
export function setElementDragImage(event:DragEvent,source:Element){
  if(!event.dataTransfer)return
  const image=createElementDragImage(source,{x:event.clientX,y:event.clientY});const canvas=image.canvas
  // Safari requires the image to be in the document. Remove only after the
  // browser has captured it. Fixed positioning never changes paper geometry.
  Object.assign(canvas.style,{position:'fixed',left:'0',top:'0',pointerEvents:'none',zIndex:'2147483647'});document.body.append(canvas)
  try{event.dataTransfer.setDragImage(canvas,image.offsetX,image.offsetY)}finally{window.setTimeout(()=>canvas.remove(),0)}
}
/** Same image for rails that use pointer capture instead of native HTML drag. */
export function floatingElementDragImage(source:Element,pointer:ScreenPoint){
  const image=createElementDragImage(source,pointer),canvas=image.canvas
  Object.assign(canvas.style,{position:'fixed',pointerEvents:'none',zIndex:'2147483647'});document.body.append(canvas)
  const move=(p:ScreenPoint)=>{canvas.style.left=`${p.x-image.offsetX}px`;canvas.style.top=`${p.y-image.offsetY}px`};move(pointer)
  return {move,remove:()=>canvas.remove()}
}
