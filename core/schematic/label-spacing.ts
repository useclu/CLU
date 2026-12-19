export type LabelPoint={x:number;y:number}
export type LabelQuad=readonly LabelPoint[]
/** Smallest positive horizontal separation between two oriented bounding
 * boxes, measured from their own station markers. The drawn glyphs may use
 * less space; this deliberately leaves a small legibility margin. */
export function labelPairGap(a:LabelQuad,b:LabelQuad,padding:number):number {
 if(a.length<3||b.length<3)return 0
 let best=Infinity
 for(const polygon of [a,b]){
  for(let i=0;i<polygon.length;i++){
   const p=polygon[i],q=polygon[(i+1)%polygon.length],dx=q.x-p.x,dy=q.y-p.y,length=Math.hypot(dx,dy)
   if(length<.0001)continue
   let x=-dy/length,y=dx/length
   if(x<0){x=-x;y=-y}
   const pa=a.map(p=>p.x*x+p.y*y),pb=b.map(p=>p.x*x+p.y*y)
   if(x<.0001){if(Math.max(...pa)+padding<=Math.min(...pb)||Math.max(...pb)+padding<=Math.min(...pa))return 0;continue}
   best=Math.min(best,(Math.max(...pa)+padding-Math.min(...pb))/x)
  }
 }
 return Number.isFinite(best)?Math.max(0,best):0
}
/** Recover the actual oriented rectangle using the measured transformed
 * bounding box, rather than estimating text width from character count. */
export function labelQuad(left:number,top:number,width:number,height:number,m:{a:number;b:number;c:number;d:number}):LabelQuad {
 const points=[{x:0,y:0},{x:width*m.a,y:width*m.b},{x:width*m.a+height*m.c,y:width*m.b+height*m.d},{x:height*m.c,y:height*m.d}]
 const x=Math.min(...points.map(p=>p.x)),y=Math.min(...points.map(p=>p.y))
 return points.map(p=>({x:p.x-x+left,y:p.y-y+top}))
}
