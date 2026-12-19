import type {StyleSpecification} from 'maplibre-gl'
import {segmentCoversLabel} from '../../../core/geographic/export-layout.ts'
import {drawGlyph,glyphWidth,PRINT_FONT,type GlyphGroup,type PrintGlyph} from './print-pictograms.ts'

export const NAVY='#1e303e'
export const TEXT='#252c30'
export type Rect={x:number;y:number;w:number;h:number}
export type Point={x:number;y:number}
export type StationPoint=Point&{id:string;r:number}
export type RouteSegment={ax:number;ay:number;bx:number;by:number;pad:number}
type GlyphRow={icon:PrintGlyph;indices:PrintGlyph[];w:number}
type Card={title:string[];subtitle:string[];rows:GlyphRow[];font:number;subFont:number;badge:number;line:number;gap:number;pad:number;nameH:number;w:number;h:number;terminal:boolean;rich:boolean;secondary:string}
export type LabelEntry={point:StationPoint;name:string;subtitle:string;secondary:string;groups:GlyphGroup[];terminal:boolean;muted:boolean;closed:boolean;accessibility?:HTMLImageElement}
export type LabelPlacement={entry:LabelEntry;card:Card;rect:Rect;leader:Point[];overTrack:boolean}

function wrapText(ctx:CanvasRenderingContext2D,value:string,maxWidth:number):string[]{
 const words=value.trim().split(/\s+/),lines:string[]=[];let current=''
 for(const word of words){
  if(!word)continue
  if(ctx.measureText(current?current+' '+word:word).width<=maxWidth){current=current?current+' '+word:word;continue}
  if(current){lines.push(current);current=''}
  if(ctx.measureText(word).width<=maxWidth){current=word;continue}
  // Split even unusually long unspaced names, without truncation.
  let part=''
  for(const char of word){if(part&&ctx.measureText(part+char).width>maxWidth){lines.push(part);part=char}else part+=char}
  current=part
 }
 if(current)lines.push(current);return lines.length?lines:['']
}
function rowsFor(ctx:CanvasRenderingContext2D,groups:GlyphGroup[],badge:number,maxWidth:number,gap:number){
 const rows:GlyphRow[]=[]
 for(const g of groups){
  const base=glyphWidth(ctx,g.icon,badge)
  let row:GlyphRow={icon:g.icon,indices:[],w:base}
  for(const glyph of g.indices){
   const w=glyphWidth(ctx,glyph,badge)
   if(row.indices.length&&row.w+gap+w>maxWidth){rows.push(row);row={icon:g.icon,indices:[],w:base}}
   row.indices.push(glyph);row.w+=gap+w
  }
  rows.push(row)
 }
 return rows
}
function drawRow(ctx:CanvasRenderingContext2D,row:GlyphRow,x:number,y:number,badge:number,gap:number){
 x+=drawGlyph(ctx,row.icon,x,y,badge,true)
 for(const item of row.indices){x+=gap;x+=drawGlyph(ctx,item,x,y,badge)}
}
function measureCard(ctx:CanvasRenderingContext2D,entry:LabelEntry,u:number,scale:number,maxW:number):Card{
 const font=Math.max(10,Math.round((entry.terminal?16.6:15.1)*u*scale)),subFont=Math.max(8,Math.round(font*.82)),line=font*1.02
 const badge=Math.max(9,Math.round(15*u*scale)),gap=Math.max(2,Math.round(3*u*scale)),pad=Math.max(2,Math.round(3.4*u*scale))
 const limit=Math.min(maxW,Math.max(85*u,entry.groups.length?180*u:145*u)*Math.max(.8,scale))
 ctx.font=`700 ${font}px ${PRINT_FONT}`
 const iconWidth=entry.accessibility?font*.94+gap:0
 const title=wrapText(ctx,entry.name||'—',limit-pad*2-iconWidth)
 const textW=Math.max(...title.map((t,i)=>ctx.measureText(t).width+(i===0?iconWidth:0)))
 ctx.font=`400 ${subFont}px ${PRINT_FONT}`
 const subtitle=entry.subtitle?wrapText(ctx,entry.subtitle,limit-pad*2):[]
 const secondary=entry.secondary
 const secondaryLines=secondary?wrapText(ctx,secondary,limit-pad*2):[]
 const rows=rowsFor(ctx,entry.groups,badge,limit-pad*2,gap)
 const w=Math.max(textW,...subtitle.map(t=>ctx.measureText(t).width),...secondaryLines.map(t=>ctx.measureText(t).width),...rows.map(r=>r.w),1)+2*pad
 const nameH=title.length*line+2*pad+subtitle.length*subFont*1.12
 const bodyH=(rows.length?pad+rows.length*(badge+gap)-gap:0)+(secondaryLines.length?pad+secondaryLines.length*subFont*1.12:0)
 const h=nameH+(bodyH?bodyH+pad:0)
 return {title,subtitle,secondary:secondaryLines.join('\n'),rows,font,subFont,badge,line,gap,pad,nameH,w,h,terminal:entry.terminal,rich:!!(rows.length||secondaryLines.length)}
}
const overlap=(a:Rect,b:Rect,gap=0)=>a.x<b.x+b.w+gap&&a.x+a.w+gap>b.x&&a.y<b.y+b.h+gap&&a.y+a.h+gap>b.y
const inside=(a:Rect,b:Rect)=>a.x>=b.x&&a.y>=b.y&&a.x+a.w<=b.x+b.w&&a.y+a.h<=b.y+b.h
const clamp=(n:number,a:number,b:number)=>Math.max(a,Math.min(b,n))
/** Lightweight spatial grid limits the number of collision tests for dense networks. */
class Grid<T>{
 private cells=new Map<string,Set<T>>()
 constructor(private size:number){}
 private keys(r:Rect){const arr:string[]=[];for(let y=Math.floor(r.y/this.size);y<=Math.floor((r.y+r.h)/this.size);y++)for(let x=Math.floor(r.x/this.size);x<=Math.floor((r.x+r.w)/this.size);x++)arr.push(x+','+y);return arr}
 add(r:Rect,t:T){for(const k of this.keys(r)){if(!this.cells.has(k))this.cells.set(k,new Set());this.cells.get(k)!.add(t)}}
 query(r:Rect){const result=new Set<T>();for(const k of this.keys(r))for(const t of this.cells.get(k)??[])result.add(t);return result}
}
function segmentRect(s:RouteSegment):Rect{return {x:Math.min(s.ax,s.bx)-s.pad,y:Math.min(s.ay,s.by)-s.pad,w:Math.abs(s.ax-s.bx)+2*s.pad,h:Math.abs(s.ay-s.by)+2*s.pad}}
function pointRect(p:StationPoint):Rect{return{x:p.x-p.r,y:p.y-p.r,w:p.r*2,h:p.r*2}}
function leaderTo(p:Point,r:Rect):Point[]{
 const x=clamp(p.x,r.x,r.x+r.w),y=clamp(p.y,r.y,r.y+r.h)
 // Orthogonal, short cartographic callout. Where both coordinates differ,
 // start on the axis with most room and finish perpendicular to the label.
 if(x===p.x||y===p.y)return [p,{x,y}]
 return Math.abs(x-p.x)>Math.abs(y-p.y)?[p,{x:p.x,y},{x,y}]:[p,{x,y:p.y},{x,y}]
}
function legBounds(a:Point,b:Point):Rect{return{x:Math.min(a.x,b.x)-1,y:Math.min(a.y,b.y)-1,w:Math.abs(a.x-b.x)+2,h:Math.abs(a.y-b.y)+2}}
function pathHits(points:Point[],r:Rect,pad=0){
 for(let i=1;i<points.length;i++)if(segmentCoversLabel(points[i-1].x,points[i-1].y,points[i].x,points[i].y,r.x,r.y,r.w,r.h,pad))return true
 return false
}
export function placeLabels(ctx:CanvasRenderingContext2D,entries:LabelEntry[],bounds:Rect,tracks:RouteSegment[],u:number,reserved:Rect[]=[]){
 const allPoints=new Grid<StationPoint>(100*u),allTracks=new Grid<RouteSegment>(100*u)
 for(const e of entries)allPoints.add(pointRect(e.point),e.point)
 for(const t of tracks)allTracks.add(segmentRect(t),t)
 const ordered=[...entries].sort((a,b)=>Number(b.terminal)-Number(a.terminal)||b.groups.length-a.groups.length||b.name.length-a.name.length||a.point.id.localeCompare(b.point.id))
 // Retry the whole composition at a smaller type size before giving up.
 let best:LabelPlacement[]=[]
 for(const globalScale of [1,.9,.8,.7,.6]){
  const placed:LabelPlacement[]=[],labels=new Grid<Rect>(100*u),leaders=new Grid<Point[]>(100*u)
  for(const r of reserved)labels.add(r,r)
  for(const entry of ordered){
   const p=entry.point
   let candidate:LabelPlacement|undefined
   for(const avoidTrack of [true,false]){
    if(candidate)break
    for(const scale of [globalScale,globalScale*.88]){
     const card=measureCard(ctx,entry,u,scale,bounds.w*.64)
     if(card.w>bounds.w||card.h>bounds.h)continue
     const gap=Math.max(p.r+4*u,10*u)
     // Prefer vertical callouts, then neighbouring corners; progressively search outward.
     let score=Infinity
     for(const mult of [1,1.6,2.4,3.5,5,7,10,14,20]){
      const d=gap*mult
      const positions=[[p.x-card.w/2,p.y-d-card.h],[p.x-card.w/2,p.y+d],[p.x+d,p.y-card.h/2],[p.x-d-card.w,p.y-card.h/2],
       [p.x+d*.72,p.y-d-card.h],[p.x-d*.72-card.w,p.y+d],[p.x-d*.72-card.w,p.y-d-card.h],[p.x+d*.72,p.y+d]]
      for(const [x0,y0] of positions){
       const r={x:clamp(x0,bounds.x,bounds.x+bounds.w-card.w),y:clamp(y0,bounds.y,bounds.y+bounds.h-card.h),w:card.w,h:card.h}
       if(!inside(r,bounds)||[...labels.query({x:r.x-3*u,y:r.y-3*u,w:r.w+6*u,h:r.h+6*u})].some(label=>overlap(label,r,2.8*u)))continue
       const stationOverlap=[...allPoints.query({x:r.x-u,y:r.y-u,w:r.w+2*u,h:r.h+2*u})].some(station=>overlap(r,pointRect(station),1*u))
       if(stationOverlap)continue
       const routeOverlap=[...allTracks.query(r)].some(t=>segmentCoversLabel(t.ax,t.ay,t.bx,t.by,r.x,r.y,r.w,r.h,t.pad))
       if(avoidTrack&&routeOverlap)continue
       const leader=leaderTo(p,r)
       if(leader.length<2)continue
       const distance=leader.slice(1).reduce((sum,v,i)=>sum+Math.hypot(v.x-leader[i].x,v.y-leader[i].y),0)
       if(distance<p.r)continue
       let conflicts=0
       for(let i=1;i<leader.length;i++){
        const l=legBounds(leader[i-1],leader[i])
        if([...labels.query(l)].some(box=>pathHits([leader[i-1],leader[i]],box,1)))conflicts+=4
        if([...allPoints.query(l)].some(q=>q.id!==p.id&&pathHits([leader[i-1],leader[i]],pointRect(q),0)))conflicts+=5
        if([...leaders.query(l)].some(other=>other.some((v,j)=>j>0&&pathHits([leader[i-1],leader[i]],legBounds(other[j-1],v),0))))conflicts+=2
       }
       const crossesLeader=[...leaders.query(r)].some(other=>pathHits(other,r,1))
       if(crossesLeader)conflicts+=3
       const value=distance+conflicts*40*u+(routeOverlap?100*u:0)
       if(value<score){score=value;candidate={entry,card,rect:r,leader,overTrack:routeOverlap}}
      }
      if(candidate&&score<Math.max(35*u,d+card.w*.05))break
     }
     if(candidate)break
    }
   }
   // Final deterministic scan only when nearby callouts are exhausted.
   if(!candidate){
    const card=measureCard(ctx,entry,u,globalScale*.8,bounds.w*.64)
    let distance=Infinity
    if(card.w<=bounds.w&&card.h<=bounds.h)for(let y=bounds.y;y+card.h<=bounds.y+bounds.h;y+=Math.max(8*u,card.h*.3))for(let x=bounds.x;x+card.w<=bounds.x+bounds.w;x+=Math.max(8*u,card.w*.25)){
     const r={x,y,w:card.w,h:card.h},d=Math.hypot(x+card.w/2-p.x,y+card.h/2-p.y)
     if(d>=distance||[...labels.query(r)].some(b=>overlap(r,b,2*u))||[...allPoints.query(r)].some(b=>overlap(r,pointRect(b),1*u)))continue
     distance=d;candidate={entry,card,rect:r,leader:leaderTo(p,r),overTrack:true}
    }
   }
   if(candidate){placed.push(candidate);labels.add(candidate.rect,candidate.rect);for(let i=1;i<candidate.leader.length;i++)leaders.add(legBounds(candidate.leader[i-1],candidate.leader[i]),candidate.leader)}
  }
  if(placed.length>best.length)best=placed
  if(placed.length===entries.length)return placed
 }
 return best
}
export function drawLeader(ctx:CanvasRenderingContext2D,p:LabelPlacement,u:number){
 const points=p.leader
 if(points.length<2)return
 ctx.save();ctx.globalAlpha=p.entry.muted?.55:.88;ctx.lineWidth=Math.max(1,u*.8);ctx.strokeStyle='#465052';ctx.lineJoin='round';ctx.beginPath();ctx.moveTo(points[0].x,points[0].y);for(const q of points.slice(1))ctx.lineTo(q.x,q.y);ctx.stroke();ctx.restore()
}
export function drawLabel(ctx:CanvasRenderingContext2D,placement:LabelPlacement,u:number){
 const {entry,card,rect:{x,y,w,h}}=placement,{font,subFont,pad,line,nameH,terminal,rich,rows,badge,gap}=card
 ctx.save();ctx.globalAlpha=entry.muted?.68:1
 ctx.fillStyle=rich?'#fffefa':'rgba(255,254,249,.94)';ctx.fillRect(x,y,w,h)
 if(terminal){ctx.fillStyle=NAVY;ctx.fillRect(x,y,w,nameH)}
 ctx.fillStyle=terminal?'#fff':TEXT;ctx.font=`700 ${font}px ${PRINT_FONT}`;ctx.textBaseline='top';ctx.textAlign='left'
 let cy=y+pad
 for(const [i,name] of card.title.entries()){
  ctx.fillText(name,x+pad,cy)
  if(i===0&&entry.accessibility)ctx.drawImage(entry.accessibility,x+pad+ctx.measureText(name).width+gap,cy,font*.94,font*.94)
  cy+=line
 }
 if(entry.closed){ctx.strokeStyle=terminal?'#fff':TEXT;ctx.lineWidth=Math.max(1,u*.9);ctx.beginPath();ctx.moveTo(x+pad,y+pad+font*.6);ctx.lineTo(x+w-pad,y+pad+font*.6);ctx.stroke()}
 ctx.font=`400 ${subFont}px ${PRINT_FONT}`
 for(const s of card.subtitle){ctx.fillText(s,x+pad,cy);cy+=subFont*1.12}
 if(rich){
  ctx.strokeStyle=terminal?NAVY:'#a0a39e';ctx.lineWidth=Math.max(1,u*.75);ctx.strokeRect(x+ctx.lineWidth/2,y+ctx.lineWidth/2,w-ctx.lineWidth,h-ctx.lineWidth)
  if(!terminal){ctx.strokeStyle='#dbdcd6';ctx.beginPath();ctx.moveTo(x,y+nameH);ctx.lineTo(x+w,y+nameH);ctx.stroke()}
  cy=y+nameH+pad
  for(const row of rows){drawRow(ctx,row,x+pad,cy,badge,gap);cy+=badge+gap}
  ctx.textBaseline='top';ctx.font=`400 ${subFont}px ${PRINT_FONT}`;ctx.fillStyle='#505b60'
  if(card.secondary)for(const text of card.secondary.split('\n')){ctx.fillText(text,x+pad,cy);cy+=subFont*1.12}
 }
 ctx.restore()
}

export function measureHeader(ctx:CanvasRenderingContext2D,groups:GlyphGroup[],title:string,u:number,width:number,maxHeight:number,show:boolean){
 if(!show)return{height:0,draw:()=>{}}
 let badge=25*u,pad=5.5*u,gap=4*u,titleFont=19*u
 let rows:GlyphRow[]=[],titleLines:string[]=[],height=0,leftW=0
 for(let i=0;i<8;i++){
  // The group stays together when it fits; genuinely long groups wrap under their mode.
  const maxGroup=width*(groups.length===1&&groups[0].indices.length===1?.32:.54)-2*pad
  rows=rowsFor(ctx,groups,badge,maxGroup,gap)
  leftW=Math.max(0,...rows.map(row=>row.w))+2*pad
  ctx.font=`700 ${titleFont}px ${PRINT_FONT}`
  const textWidth=Math.max(width*.25,width-leftW-3*pad)
  titleLines=wrapText(ctx,title,textWidth)
  height=Math.ceil(Math.max(rows.length*(badge+gap)-gap+2*pad,titleLines.length*titleFont*1.1+2*pad,badge+2*pad))
  if(height<=maxHeight&&leftW<width*.72)break
  badge*=.86;titleFont*=.9;pad*=.9;gap*=.9
 }
 return {height,draw:()=>{
  ctx.fillStyle=NAVY;ctx.fillRect(0,0,width,height)
  const startY=(height-(rows.length*(badge+gap)-gap))/2
  for(let i=0;i<rows.length;i++)drawRow(ctx,rows[i],pad,startY+i*(badge+gap),badge,gap)
  if(rows.length){ctx.strokeStyle='rgba(255,255,255,.30)';ctx.lineWidth=Math.max(1,u*.6);ctx.beginPath();ctx.moveTo(leftW,height*.16);ctx.lineTo(leftW,height*.84);ctx.stroke()}
  ctx.fillStyle='#fff';ctx.font=`700 ${titleFont}px ${PRINT_FONT}`;ctx.textBaseline='middle';ctx.textAlign='left'
  const start=(height-titleLines.length*titleFont*1.1)/2+titleFont*.55
  titleLines.forEach((s,i)=>{
   const x=rows.length?leftW+pad:pad,y=start+i*titleFont*1.1,max=width-(rows.length?leftW+2*pad:2*pad)
   if(!s.includes('↔')){ctx.fillText(s,x,y,max);return}
   const [before,after]=s.split('↔').map(v=>v.trim()),a=ctx.measureText(before).width,b=ctx.measureText(after).width,arrow=titleFont*1.24,gap=titleFont*.41
   const required=a+b+arrow+2*gap
   ctx.save();ctx.translate(x,y);ctx.scale(Math.min(1,max/required),1)
   ctx.fillText(before,0,0);const ax=a+gap,head=titleFont*.25
   ctx.strokeStyle='#e7eff3';ctx.lineWidth=Math.max(1,titleFont*.09);ctx.lineCap='round';ctx.lineJoin='round'
   ctx.beginPath();ctx.moveTo(ax,-titleFont*.1);ctx.lineTo(ax+arrow,-titleFont*.1);ctx.lineTo(ax+arrow-head,-titleFont*.1-head*.71)
   ctx.moveTo(ax+arrow,titleFont*.1);ctx.lineTo(ax,titleFont*.1);ctx.lineTo(ax+head,titleFont*.1+head*.71);ctx.stroke()
   ctx.fillText(after,a+arrow+2*gap,0);ctx.restore()
  })
 }}
}

/** Each strip keeps mode and line indices together with their own termini. */
export function measureRouteHeaders(ctx:CanvasRenderingContext2D,routes:{groups:GlyphGroup[];title:string}[],u:number,width:number,maxHeight:number,show:boolean){
 if(!show||!routes.length)return {height:0,draw:()=>{}}
 let scale=u,rows=routes.map(r=>measureHeader(ctx,r.groups,r.title,scale,width,maxHeight,true))
 let height=rows.reduce((n,r)=>n+r.height,0)
 for(let i=0;i<10&&height>maxHeight;i++){
  scale*=Math.max(.5,Math.min(.9,maxHeight/height))
  rows=routes.map(r=>measureHeader(ctx,r.groups,r.title,scale,width,maxHeight,true))
  height=rows.reduce((n,r)=>n+r.height,0)
 }
 return {height,draw:()=>{
  let y=0
  for(const row of rows){ctx.save();ctx.translate(0,y);row.draw();ctx.restore();y+=row.height}
 }}
}


/** Separate export map palette. The map in the editor is never restyled. */
export function travelerBasemap(copy:StyleSpecification){
 for(const layer of copy.layers){
  if(layer.id.startsWith('clu-'))continue
  const id=(layer.id+' '+('source-layer' in layer?layer['source-layer']??'':'')).toLowerCase()
  if(layer.type==='background')layer.paint={...layer.paint,'background-color':'#e9e5dc'}
  else if(layer.type==='raster')layer.paint={...layer.paint,'raster-saturation':-.46,'raster-contrast':-.12,'raster-brightness-min':.12,'raster-brightness-max':1}
  else if(layer.type==='fill'){
   let color:string|undefined
   if(/water|ocean|lake|river/.test(id))color='#c7dfe3'
   else if(/park|grass|forest|wood|garden|nature|recreation|cemetery|landcover/.test(id))color='#dce5cd'
   else if(/building/.test(id))color='#d9d5cd'
   else if(/industrial|commercial|residential|landuse|land|sand|airport|aeroway/.test(id))color='#e6e1d7'
   if(color)layer.paint={...layer.paint,'fill-color':color,...('fill-outline-color' in (layer.paint??{})?{'fill-outline-color':color}:{})}
  }else if(layer.type==='line'){
   let color:string|undefined
   if(/water|river|stream/.test(id))color='#b5d4db'
   else if(/rail|transit|aeroway/.test(id))color='#b8b7ae'
   else if(/road|street|highway|motorway|bridge|tunnel|transportation/.test(id))color=/case|casing|outline/.test(id)?'#d7d2c7':/motorway|trunk|primary/.test(id)?'#fff7df':'#fffefa'
   else if(/boundary|admin/.test(id))color='#bcb8ae'
   if(color)layer.paint={...layer.paint,'line-color':color}
  }else if(layer.type==='symbol'){
   const place=/place|city|town|village|settlement/.test(id)
   layer.paint={...layer.paint,'text-color':place?'#77786e':'#929086','text-halo-color':'#f5f2ea','text-halo-width':1,'icon-opacity':/poi|transit|bus|station/.test(id)?.24:.55}
   if(/poi|transit|bus|station/.test(id)&&!place)layer.paint['text-opacity']=.36
  }else if(layer.type==='fill-extrusion')layer.layout={...layer.layout,visibility:'none'}
 }
 return copy
}
