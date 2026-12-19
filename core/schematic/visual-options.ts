/** Shared visual choices, independent of view zoom and export format. */
export const STOP_ANGLES=[0,-30,-45,-60,-90] as const
export function normalizeStopAngle(v:unknown,fallback=-30):number {
 return typeof v==='number'&&Number.isFinite(v)?Math.max(-90,Math.min(90,v)):fallback
}
export function stopNameAngle(line:{mode?:string|null;stopNameAngle?:number;tramStyle?:string}):number {
 const tram=['TRAM','TRAM_TRAIN','FUNICULAR'].includes(line.mode??'')
 return normalizeStopAngle(line.stopNameAngle,tram&&line.tramStyle==='HORIZONTAL'?0:-30)
}
export function labelFootprint(name:string,subtitle:string,angle:number):number {
 const lines=(name||'Arrêt sans nom').split('\n'),longest=Math.max(...lines.map(s=>s.length),subtitle.length*.8)
 const a=Math.abs(angle)*Math.PI/180
 // Near-parallel angled labels can overlap in X but must be separated perpendicular to their baselines.
 const width=longest*.34, height=.72+Math.max(0,lines.length-1)*.42+(subtitle.trim().length? .45:0)
 return Math.max(2.15, Math.min(40,Math.min(width*Math.cos(a)+height*Math.sin(a)+.72,angle===0?Infinity:height/Math.max(.10,Math.sin(a))+1.25)))
}
export const EXTRA_LINE_STYLES=['DOTTED','DASHED','LONG_DASH','DASH_DOT','DOUBLE','HOLLOW'] as const
export function trackDash(style:string|undefined|null):string|undefined{
 switch(style){case'DOTTED':return '.08em .48em';case'DASHED':return '.85em .52em';case'LONG_DASH':return '1.7em .60em';case'DASH_DOT':return '1.15em .45em .08em .45em';default:return undefined}
}
export function bubbleOpacity(count:number){return Math.max(.19,.67-Math.log2(Math.max(1,count))*.14)}
export function directionCaption(name:string,custom?:string|null){const dest=(custom??'').trim().replace(/^vers(?:\s+|$)/i,'').trim()||name.trim();return dest?'Vers '+dest:''}
/** Compact terminal arrow with its caption outside the tip, on the rail axis. */
export function terminalArrowGeometry(x:number,y:number,unit:number,lineWidth:number,side:'start'|'end'){
 const sign=side==='start'?-1:1,half=Math.max(unit*.18,unit*lineWidth*.5)
 const head=Math.max(unit*.38,half*1.16)
 const base=x+sign*Math.max(unit*.65,half*1.13+unit*.05)
 const tip=base+sign*Math.max(unit*.37,half*.90)
 const captionX=tip+sign*unit*.26
 return {path:`M${x} ${y-half} L${base} ${y-half} L${base} ${y-head} L${tip} ${y} L${base} ${y+head} L${base} ${y+half} L${x} ${y+half}Z`,x:captionX,y,tip,reach:Math.abs(captionX-x),anchor:side==='start'?'end':'start'}
}
export type PaperCrop={left:number;top:number;right:number;bottom:number}
export const noPaperCrop=():PaperCrop=>({left:0,top:0,right:0,bottom:0})
export function normalizePaperCrop(value:unknown):PaperCrop {
 const raw=(value&&typeof value==='object'?value:{}) as Partial<PaperCrop>;const n=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)?Math.min(45,Math.max(0,v)):0
 return {left:n(raw.left),top:n(raw.top),right:n(raw.right),bottom:n(raw.bottom)}
}
