/** Render-independent description of the individual elements of a connection.
 * Prefixes and decorations are packed as one unit with their parent badge. */
export type BadgeRole='index'|'mode'|'service'|'transfer'|'ornament'
export type BadgePart={label:string;color:string;shape?:string;image?:string;foreground?:string;ratio?:number;role?:BadgeRole;plain?:boolean}
export type Badge=BadgePart&{prefix?:BadgePart[];ornament?:{position:'RIGHT'|'BOTTOM';part:BadgePart}}
export type PositionedPart=BadgePart&{x:number;y:number;width:number;height:number;fontSize:number;lines:string[]}
export type PositionedBadge=Badge&{x:number;y:number;width:number;height:number;parts:PositionedPart[]}

export function svgAspectRatio(svg:string):number|undefined{
 const root=svg.match(/<svg\b[^>]*>/i)?.[0];if(!root)return
 const box=root.match(/\bviewBox\s*=\s*["']([^"']+)["']/i)?.[1]?.trim().split(/[\s,]+/).map(Number)
 const w=box?.length===4?box[2]:Number(root.match(/\swidth\s*=\s*["']([\d.]+)(?:px)?["']/i)?.[1])
 const h=box?.length===4?box[3]:Number(root.match(/\sheight\s*=\s*["']([\d.]+)(?:px)?["']/i)?.[1])
 return Number.isFinite(w)&&Number.isFinite(h)&&w!>0&&h!>0?w!/h!:undefined
}
const imageRatios=new Map<string,number>()
/** Local-only inspection, no fetch/decode in the paint loop. An unknown image
 * still uses SVG's contain behavior and can never be stretched. */
export function imageAspectRatio(image:string|undefined):number|undefined{
 if(!image||!image.startsWith('data:image/'))return
 if(imageRatios.has(image))return imageRatios.get(image)
 let ratio:number|undefined
 try{
  const comma=image.indexOf(',');if(comma<0)return
  const head=image.slice(0,comma),payload=image.slice(comma+1),base64=head.includes(';base64')
  if(head.includes('svg+xml')){
   const s=base64?atob(payload.slice(0,Math.min(payload.length,65536))):decodeURIComponent(payload.slice(0,65536))
   ratio=svgAspectRatio(s)
  }else if(base64){
   const data=atob(payload.slice(0,Math.min(payload.length,65536)))
   const byte=(i:number)=>data.charCodeAt(i)
   const be=(i:number,n:number)=>{let x=0;for(let j=0;j<n;j++)x=x*256+byte(i+j);return x}
   const le=(i:number,n:number)=>{let x=0;for(let j=n-1;j>=0;j--)x=x*256+byte(i+j);return x}
   if(head.includes('png')&&data.slice(12,16)==='IHDR')ratio=be(16,4)/be(20,4)
   else if(head.includes('jpeg')||head.includes('jpg')){
    let p=2
    while(p+8<data.length&&byte(p)===255){
     const marker=byte(p+1);if(marker===255){p++;continue}
     const size=be(p+2,2);if(size<2)break
     if([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker)){ratio=be(p+7,2)/be(p+5,2);break}
     p+=2+size
    }
   }else if(head.includes('webp')&&data.slice(8,12)==='WEBP'){
    const kind=data.slice(12,16)
    if(kind==='VP8X')ratio=(1+le(24,3))/(1+le(27,3))
    else if(kind==='VP8L'&&byte(20)===47){const bits=le(21,4);ratio=(1+(bits&0x3fff))/(1+((bits>>>14)&0x3fff))}
    else if(kind==='VP8 '&&byte(23)===157&&byte(24)===1&&byte(25)===42)ratio=(le(26,2)&0x3fff)/(le(28,2)&0x3fff)
   }
  }
 }catch{/* contain fallback */}
 const value=ratio&&Number.isFinite(ratio)&&ratio>0?ratio:1
 if(image.length<200000){if(imageRatios.size>=96)imageRatios.clear();imageRatios.set(image,value)}
 return value
}
export const BADGE_GAP=5
export const NAME_BADGE_GAP=12
export const BADGE_ROW_GAP=5
type Width=(s:string,size:number,bold?:boolean)=>number
function partBox(part:BadgePart,measure:Width):PositionedPart{
 const fontSize=part.role==='ornament'||part.role==='transfer'?10:11
 const nominal=part.role==='service'?18:part.role==='transfer'||part.role==='ornament'?16:20
 const lines=part.label.split(/\r?\n/)
 let width:number,height:number
 if(part.image){
  const ratio=part.ratio??imageAspectRatio(part.image)??1
  const w=nominal*Math.max(.05,Math.min(20,ratio))
  width=Math.min(100,w);height=nominal*width/w
 }else{
  width=Math.max(part.plain?1:nominal,Math.ceil(Math.max(0,...lines.map(s=>measure(s,fontSize,!part.plain)))+(part.plain?2:10)))
  height=Math.max(nominal,lines.length*(fontSize+2)+4)
 }
 return {...part,x:0,y:0,width,height,fontSize,lines}
}
/** Geometry of a complete badge. Its related transfer and ornament never wrap
 * independently from the line/service they describe. */
export function badgeGeometry(badge:Badge,measure:Width):PositionedBadge{
 const prefix=(badge.prefix??[]).map(p=>partBox(p,measure))
 const main=partBox(badge,measure)
 const ornament=badge.ornament?partBox(badge.ornament.part,measure):undefined
 const bottom=badge.ornament?.position==='BOTTOM'
 const topParts=[...prefix,main,...(ornament&&!bottom?[ornament]:[])]
 const topHeight=Math.max(20,...topParts.map(p=>p.height));let x=0
 for(const p of topParts){p.x=x;p.y=(topHeight-p.height)/2;x+=p.width+BADGE_GAP}
 let width=x-BADGE_GAP,height=topHeight
 if(ornament&&bottom){
  ornament.x=Math.max(main.x,main.x+(main.width-ornament.width)/2);ornament.y=topHeight+3
  width=Math.max(width,ornament.x+ornament.width);height=ornament.y+ornament.height
 }
 return {...badge,x:0,y:0,width,height,parts:bottom&&ornament?[...topParts,ornament]:topParts}
}
