import type { Coordinates } from './model.ts'
export type GeographicExportOptions={width:number;height:number;title:boolean;legend:boolean;statistics:boolean;signature?:boolean;travelerFit?:boolean}
export function geographicExportSize(width:number,height:number){
 if(!Number.isInteger(width)||!Number.isInteger(height)||width<640||height<480||width>4096||height>4096||width*height>16000000)throw Error('invalid-export-size')
 return {width,height}
}
/** Smallest longitude interval containing the network, including networks across ±180°. */
export function geographicBounds(points:Coordinates[]):[[number,number],[number,number]]|undefined{
 if(!points.length)return undefined
 const sorted=points.map(p=>(p[0]+360)%360).sort((a,b)=>a-b)
 let gap=-1,start=sorted[0],south=90,north=-90
 for(let i=0;i<sorted.length;i++){const next=sorted[i+1]??sorted[0]+360;if(next-sorted[i]>gap){gap=next-sorted[i];start=next%360}}
 for(const p of points){south=Math.min(south,p[1]);north=Math.max(north,p[1])}
 const west=start>180?start-360:start
 const clamp=(lat:number)=>Math.max(-85.051129,Math.min(85.051129,lat))
 return [[west,clamp(south)],[west+360-gap,clamp(north)]]
}
export function exportFrames(options:GeographicExportOptions,lineCount:number){
 const {width,height}=geographicExportSize(options.width,options.height)
 const unit=Math.max(1,Math.min(2.4,width/1200)), pad=Math.round(16*unit), row=Math.round(26*unit)
 const columns=Math.max(1,Math.floor((width-2*pad)/(220*unit)))
 const header=options.title?Math.round(55*unit):0
 const legendRows=options.legend?Math.ceil(lineCount/columns):0
 // Never silently cut off a legend or squeeze the map down to nothing.
 const footer=pad+row*(1+Number(options.statistics)+legendRows)+pad
 if(height-header-footer<Math.max(200,height*.35))throw Error('legend-too-large')
 return {width,height,header,footer,mapHeight:height-header-footer,pad,row,unit,columns}
}

/** Export dimensions are image pixels, not the CSS pixels of the interactive map.
 * Use consistent physical prominence at every supported export resolution. */
export function geographicPrintMetrics(unit:number){
 const u=Number.isFinite(unit)&&unit>=1?unit:1
 return {track:u*1.35,station:u*1.10,label:Math.round(19*u),minimumLabel:Math.round(12*u),
  badge:Math.round(14*u),halo:Math.max(3,Math.round(2.3*u)),gap:Math.round(16*u)}
}

/** Rectangle/line clipping without allocating arrays for the common reject case. */
export function segmentCoversLabel(ax:number,ay:number,bx:number,by:number,x:number,y:number,w:number,h:number,pad:number){
 const left=x-pad,top=y-pad,right=x+w+pad,bottom=y+h+pad
 if(Math.max(ax,bx)<left||Math.min(ax,bx)>right||Math.max(ay,by)<top||Math.min(ay,by)>bottom)return false
 const dx=bx-ax,dy=by-ay
 let lo=0,hi=1
 if(dx===0){if(ax<left||ax>right)return false}
 else{const p=(left-ax)/dx,q=(right-ax)/dx;lo=Math.max(lo,Math.min(p,q));hi=Math.min(hi,Math.max(p,q))}
 if(dy===0){if(ay<top||ay>bottom)return false}
 else{const p=(top-ay)/dy,q=(bottom-ay)/dy;lo=Math.max(lo,Math.min(p,q));hi=Math.min(hi,Math.max(p,q))}
 return lo<=hi
}
