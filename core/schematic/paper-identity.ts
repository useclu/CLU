import type { PaperCrop } from './visual-options.ts'

/** Size the badge to the actual route width in native font units, not the viewport
 * or the (self-influenced) full paper width. Keep the original short-map sizing. */
export function schematicIdentityScale(topologyWidthEm:number,stops:number):number {
 const width = Number.isFinite(topologyWidthEm) ? Math.max(0,topologyWidthEm) : 0
 const count = Number.isFinite(stops) ? Math.max(0,stops) : 0
 return Math.max(Math.min(1.7,1+Math.max(0,count-12)/70),width/95)
}
export function signatureFooterHeight(width:number,height:number,adaptive=false):number {
 const base=Math.min(72,Math.max(32,Math.min(width/7,height/14)))
 // Keep schematic credits proportional to paper height, not route length.
 return adaptive ? Math.max(12,Math.min(width*.018,height*.075)) : base
}
export type PaperRect={x:number;y:number;width:number;height:number}
/** Bounds measured against the full, unzoomed source paper, in fractions (0..1). */
export type ProtectedIdentity=PaperRect
export function cropDimensions(w:number,h:number,crop:PaperCrop):PaperRect{
 const x=Math.round(w*crop.left/100),y=Math.round(h*crop.top/100)
 return {x,y,width:Math.max(1,w-x-Math.round(w*crop.right/100)),height:Math.max(1,h-y-Math.round(h*crop.bottom/100))}
}
/** A cut identity is relocated into a separate top band. The chosen crop of
 * the actual track is exact; no stations are shifted, erased or scaled. */
export function protectedCropLayout(w:number,h:number,crop:PaperCrop,identity?:ProtectedIdentity|null) {
 const body=cropDimensions(w,h,crop)
 const plain={body,width:body.width,height:body.height,header:0,source:null,target:null}
 if(!identity||!Object.values(crop).some(Boolean))return plain
 const x=Math.max(0,Math.floor(identity.x*w)),y=Math.max(0,Math.floor(identity.y*h))
 const right=Math.min(w,Math.ceil((identity.x+identity.width)*w)),bottom=Math.min(h,Math.ceil((identity.y+identity.height)*h))
 const source={x,y,width:right-x,height:bottom-y}
 if(source.width<=0||source.height<=0)return plain
 if(x>=body.x&&y>=body.y&&right<=body.x+body.width&&bottom<=body.y+body.height)return plain
 const pad=Math.max(1,Math.min(body.width*.014,body.height*.035,source.height*.22))
 const scale=Math.min(1,Math.max(1,body.width-2*pad)/source.width)
 const target={x:pad,y:pad,width:source.width*scale,height:source.height*scale}
 const header=Math.ceil(target.height+2*pad)
 return {body,width:body.width,height:body.height+header,header,source,target}
}

/** Long sheets are commonly viewed as a single image. A modest print boost
 * retains the geometry and room between the labels, unlike scaling the whole
 * image. The compact editor and normal-size sheets are unchanged. */
export function schematicPrintScale(width:number,fontPx:number) {
 const units=Number.isFinite(width)&&Number.isFinite(fontPx)&&fontPx>0?width/fontPx:0
 const t=Math.min(1,Math.max(0,(units-90)/190))
 return {rail:1+.22*t,label:1+.20*t}
}
