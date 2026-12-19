/** All dimensions are content-driven, independent from editor zoom. */
import {badgeGeometry,BADGE_GAP,NAME_BADGE_GAP,BADGE_ROW_GAP,type Badge,type PositionedBadge} from './badge-geometry.ts'
export type {Badge,PositionedBadge} from './badge-geometry.ts'
let measure:CanvasRenderingContext2D|null|undefined
export const stationLabel=(s:string)=>s.replace(/[\t\r\n ]+/g,' ').trim()
export const textWidth=(s:string,size=13,bold=false)=>{if(typeof document!=='undefined'){if(measure===undefined)measure=document.createElement('canvas').getContext('2d');if(measure){measure.font=`${bold?'700':'400'} ${size}px Arial`;return measure.measureText(s).width}}return Array.from(s).reduce((n,c)=>n+(/[^\u0000-\u024f]|[MW@%Œ]/.test(c)?size: /[ilI1., ']/.test(c)?size*.48:size*.79),0)*(bold?1.08:1)}
export const serviceLegend = '● Desservi    — Traversé    ○ Terminus    · vide : hors mission'
/** A compact footer may use two baselines instead of overlapping the signature. */
export function serviceFooter(chartWidth:number,chartHeight:number,signature:string){
 const stacked=24+textWidth(serviceLegend,11)+textWidth(signature,10)+20+14>chartWidth
 return {stacked,legendY:chartHeight-(stacked?36:20),signatureY:chartHeight-20}
}
export function serviceLayout(rows:{name:string;badges:Badge[];side?:'left'|'right';row?:number;accessible?:boolean;bold?:boolean}[],missions:{code:string;origin:string;destination:string}[],options:{rowHeight:number;missionWidth:number;showNames:boolean;showSummary:boolean;summaryPosition:'bottom'|'left'|'right';extraRows?:number},title:string){
 // Measure the same font and pictogram boxes that will actually be drawn.
 const packed=rows.map(r=>{
  const nameWidth=Math.ceil(textWidth(stationLabel(r.name),13,!!r.bold))
  const accessWidth=r.accessible?Math.ceil(textWidth('♿',13))+12:0
  const nameSpan=nameWidth+accessWidth
  const badges=r.badges.map(b=>badgeGeometry(b,textWidth))
  const desired=nameSpan+(badges.length?NAME_BADGE_GAP+badges.reduce((n,b)=>n+b.width,0)+(badges.length-1)*BADGE_GAP:0)
  return {r,nameWidth,nameSpan,badges,desired}
 })
 // A typical stop uses one line. Exceptionally dense stops can wrap, without
 // forcing every station/mission column to expand to the width of 100 badges.
 const widthFor=(side:'left'|'right')=>Math.max(300,...packed.filter(p=>(p.r.side??'left')===side).map(p=>Math.ceil(Math.max(Math.min(520,p.desired),p.nameSpan+(p.badges.length?NAME_BADGE_GAP+p.badges[0].width:0),...p.badges.map(b=>b.width))+48)))
 const labelWidth=widthFor('left'),rightWidth=rows.some(r=>r.side==='right')?widthFor('right'):0
 const columnWidth=Math.max(options.missionWidth,...missions.map(m=>Math.ceil(textWidth(m.code,12,true)*1.15+28)))
 const rightX=labelWidth+missions.length*columnWidth+18
 let top=118
 const measured=packed.map(p=>{
  const right=p.r.side==='right',base=right?rightX:30,limit=base+(right?rightWidth:labelWidth)-48
  const badges:PositionedBadge[]=[];let x=base+p.nameSpan+NAME_BADGE_GAP,y=0,lineHeight=20
  for(const b of p.badges){
   if(x+b.width>limit+.001){x=base;y+=lineHeight+BADGE_ROW_GAP;lineHeight=20}
   badges.push({...b,x,y});x+=b.width+BADGE_GAP;lineHeight=Math.max(lineHeight,b.height)
  }
  const height=Math.max(options.rowHeight,p.badges.length?12+y+lineHeight:30)
  return {height,badges,labelX:base,labelLimit:limit,nameWidth:p.nameWidth}
 })
 const rowKeys=rows.map((r,i)=>r.row??i);const count=Math.max(-1,...rowKeys)+1;const heights=Array.from({length:count+ (options.extraRows??0)},()=>options.rowHeight);const counts=new Map<number,number>();rowKeys.forEach((r,i)=>{counts.set(r,(counts.get(r)??0)+1);heights[r]=Math.max(heights[r],measured[i].height,missions.length&&counts.get(r)!>1?38:0)});
 const slots=heights.map(height=>{const slot={top,center:top+16,height};top+=height;return slot});
 const positioned=measured.map((r,i)=>({...r,...slots[rowKeys[i]]}));
 const chartWidth=Math.max(600,Math.ceil(textWidth(title,21)*1.12+120),labelWidth+missions.length*columnWidth+36+rightWidth)
 const summaryWidths=[48,...(options.showNames?[Math.max(85,...missions.map(m=>Math.ceil(textWidth(m.code,12)+24)))]:[]),Math.max(105,...missions.map(m=>Math.ceil(textWidth(m.origin,12)+24))),Math.max(105,...missions.map(m=>Math.ceil(textWidth(m.destination,12)+24))),104]
 const summaryWidth=summaryWidths.reduce((a,b)=>a+b,0)+32;const summaryHeight=missions.length*28+78;const chartHeight=Math.max(230,top+48);const show=options.showSummary&&missions.length>0;const side=show&&options.summaryPosition!=='bottom';const left=side&&options.summaryPosition==='left';const chartX=left?summaryWidth+12:0;const summaryX=side?(left?0:chartWidth+12):0;const summaryY=side?12:chartHeight;const width=side?chartWidth+summaryWidth+12:Math.max(chartWidth,show?summaryWidth:0);const height=side?Math.max(chartHeight,summaryHeight+12):chartHeight+(show?summaryHeight:0)
 return {labelWidth,columnWidth,rows:positioned,slots,width,height,chartWidth,chartHeight,chartX,summaryX,summaryY,summaryWidths,summaryWidth,showSummary:show}
}
