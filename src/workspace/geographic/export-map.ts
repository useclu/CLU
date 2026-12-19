import { Map as MapLibreMap, type StyleSpecification } from 'maplibre-gl'
import { documentSignature } from '../../../core/document-signature.ts'
import { geographicDisplayFeatures } from '../../../core/geographic/display.ts'
import { geographicServedLines, type GeographicNetwork, type GeographicNode } from '../../../core/geographic/model.ts'
import { geographicStatistics } from '../../../core/geographic/statistics.ts'
import { geographicBounds, geographicExportSize, geographicPrintMetrics, type GeographicExportOptions } from '../../../core/geographic/export-layout.ts'
import { printRouteHeaders, printLineTermini, printStationGroups, travelerAspect } from '../../../core/geographic/print-model.ts'
import { createPrintGlyphs, readyPrintFonts,printAccessibilityIcon, PRINT_FONT, type GeoPrintIdentity } from './print-pictograms.ts'
import { drawLabel,drawLeader,measureRouteHeaders,placeLabels,travelerBasemap,NAVY,type LabelEntry,type RouteSegment,type StationPoint } from './print-layout.ts'

function outputSize(options:GeographicExportOptions,network:GeographicNetwork){
 const max=geographicExportSize(options.width,options.height)
 if(!options.travelerFit)return max
 const aspect=travelerAspect(network.nodes.map(n=>n.coordinates))
 return geographicExportSize(Math.max(640,Math.min(max.width,Math.round(max.height*aspect))),Math.max(480,Math.min(max.height,Math.round(max.width/aspect))))
}
function drawStation(ctx:CanvasRenderingContext2D,point:StationPoint,node:GeographicNode,terminal:boolean,color:string,u:number){
 const d=node.station?.details,{x,y,r}=point
 ctx.save();ctx.globalAlpha=d?.offLine?.38:d?.future?.76:1
 if(d?.outOfFareZone){ctx.beginPath();ctx.arc(x,y,r+3*u,0,Math.PI*2);ctx.fillStyle='rgba(222,166,63,.28)';ctx.fill()}
 ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fillStyle=d?.closed?'#c3c5c2':'#fff';ctx.fill()
 ctx.strokeStyle='#3d4241';ctx.lineWidth=(terminal?1.35:1)*u
 if(d?.future)ctx.setLineDash([2*u,1.3*u]);ctx.stroke();ctx.setLineDash([])
 if(terminal){ctx.beginPath();ctx.arc(x,y,r*.47,0,Math.PI*2);ctx.fillStyle=color;ctx.fill()}
 if(d?.closed){ctx.beginPath();ctx.moveTo(x-r*.52,y-r*.52);ctx.lineTo(x+r*.52,y+r*.52);ctx.moveTo(x+r*.52,y-r*.52);ctx.lineTo(x-r*.52,y+r*.52);ctx.stroke()}
 ctx.restore()
}

function drawScale(ctx:CanvasRenderingContext2D,map:MapLibreMap,u:number,header:number,logicalWidth:number,logicalHeight:number,english:boolean){
 const a=map.unproject([logicalWidth/2,logicalHeight/2]),b=map.unproject([logicalWidth/2+90,logicalHeight/2])
 const rad=Math.PI/180,lat1=a.lat*rad,lat2=b.lat*rad,dLng=(b.lng-a.lng)*rad
 const q=Math.sin((lat2-lat1)/2)**2+Math.cos(lat1)*Math.cos(lat2)*Math.sin(dLng/2)**2
 const meters=6371008.8*2*Math.asin(Math.min(1,Math.sqrt(q)))
 if(!Number.isFinite(meters)||meters<=0)return
 const power=10**Math.floor(Math.log10(meters)),distance=([5,2,1].find(n=>n*power<=meters)??.5)*power
 const length=distance/meters*90*u
 const x=13*u,y=header+logicalHeight*u-15*u
 ctx.save();ctx.fillStyle='rgba(255,254,249,.92)';ctx.fillRect(x-5*u,y-29*u,Math.max(length+10*u,56*u),35*u)
 ctx.strokeStyle='#28363c';ctx.fillStyle='#28363c';ctx.lineWidth=Math.max(1,1.15*u)
 ctx.beginPath();ctx.moveTo(x,y-4*u);ctx.lineTo(x,y);ctx.lineTo(x+length,y);ctx.lineTo(x+length,y-4*u);ctx.stroke()
 ctx.fillRect(x,y-3*u,length/2,3*u)
 ctx.textBaseline='bottom';ctx.font=`700 ${11*u}px ${PRINT_FONT}`;ctx.textAlign='left';ctx.fillText(distance>=1000?(distance/1000).toLocaleString(english?'en':'fr')+' km':Math.round(distance)+' m',x,y-7*u)
 ctx.restore()
}
function drawNorth(ctx:CanvasRenderingContext2D,x:number,y:number,u:number){
 ctx.save();ctx.fillStyle='rgba(255,254,249,.94)';ctx.beginPath();ctx.arc(x,y,13*u,0,Math.PI*2);ctx.fill()
 ctx.strokeStyle='#4d5658';ctx.lineWidth=.8*u;ctx.stroke();ctx.fillStyle='#263640'
 ctx.beginPath();ctx.moveTo(x,y-7*u);ctx.lineTo(x-3.8*u,y+6*u);ctx.lineTo(x,y+3*u);ctx.lineTo(x+3.8*u,y+6*u);ctx.closePath();ctx.fill()
 ctx.textAlign='center';ctx.textBaseline='bottom';ctx.font=`700 ${9*u}px ${PRINT_FONT}`;ctx.fillText('N',x,y-8*u);ctx.restore()
}

/** Independent render surface: no map camera, theme, topology or project property is modified. */
export async function renderGeographicExport(style:StyleSpecification,network:GeographicNetwork,name:string,credit:string,options:GeographicExportOptions,english:boolean,settings:GeoPrintIdentity={}){
 const bounds=geographicBounds(network.nodes.map(n=>n.coordinates))
 if(!bounds)throw Error('empty-network')
 const {width,height}=outputSize(options,network),u=Math.max(.62,width/1200),ink=geographicPrintMetrics(1)
 const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height
 const context=canvas.getContext('2d');if(!context)throw Error('canvas');const ctx=context
 await readyPrintFonts()
 const members=geographicServedLines(network)
 const stations=network.nodes.filter(n=>n.station)
 const termini=new Set(network.lines.flatMap(l=>printLineTermini(network,l.id).map(n=>n.id)))
 for(const n of stations)if(n.station?.details?.terminus)termini.add(n.id)
 const routeHeaders=printRouteHeaders(network,english)
 const headerGroups=routeHeaders.flatMap(h=>h.groups)
 const stationGroups=stations.map(n=>printStationGroups(n,members.get(n.id)??[],settings.indices))
 const [glyphs,accessibility]=await Promise.all([createPrintGlyphs([...headerGroups,...stationGroups.flat()],settings),stations.some(n=>n.station?.details?.accessible===true)?printAccessibilityIcon():Promise.resolve(undefined)])
 const heading=measureRouteHeaders(ctx,routeHeaders.map(h=>({groups:h.groups.map(g=>glyphs.get(g)!),title:h.title})),u,width,height*.26,options.title)
 const header=heading.height,footer=Math.ceil(20*u),mapHeight=height-header-footer
 if(mapHeight<Math.max(200,height*.35))throw Error('legend-too-large')
 const logicalWidth=width/u,logicalHeight=mapHeight/u
 // The basemap is rendered at traveller-map scale, not at print-pixel scale:
 // labels and roads retain the same relative prominence in a 4K export.
 const container=document.createElement('div');Object.assign(container.style,{position:'fixed',left:'-12000px',top:'0',width:`${logicalWidth}px`,height:`${logicalHeight}px`,pointerEvents:'none'});document.body.append(container)
 let map:MapLibreMap|undefined
 try{
  const copy:StyleSpecification=JSON.parse(JSON.stringify(style))
  copy.layers=copy.layers.filter(l=>!['clu-selected-path','clu-edit-nodes','clu-draft-path','clu-station-label','clu-station','clu-fare-zone'].includes(l.id))
  delete copy.sources['clu-geographic-edit']
  travelerBasemap(copy)
  const features=geographicDisplayFeatures(network)
  // Parallel corridors must grow width and offset together.
  for(const feature of features.features){
   if(feature.properties.kind==='path'&&'width' in feature.properties){
    feature.properties.width*=ink.track;feature.properties.offset*=ink.track
   }
  }
  copy.sources['clu-geographic-network']={type:'geojson',data:features}
  for(const layer of copy.layers){
   if(layer.id==='clu-path-casing'&&layer.type==='line'&&layer.paint)layer.paint['line-width']=['+',['get','width'],1.8]
  }
  map=new MapLibreMap({container,style:copy,center:[(bounds[0][0]+bounds[1][0])/2,(bounds[0][1]+bounds[1][1])/2],zoom:5,interactive:false,attributionControl:false,pixelRatio:u,canvasContextAttributes:{preserveDrawingBuffer:true},maxPitch:0,maxZoom:19})
  const instance=map
  const padX=Math.round(Math.min(logicalWidth*.2,112)),padY=Math.round(Math.min(logicalHeight*.22,104))
  await new Promise<void>((resolve,reject)=>{
   const timer=setTimeout(()=>{cleanup();reject(Error('export-map-timeout'))},40000)
   let loadError=false,fitted=false
   function cleanup(){clearTimeout(timer);instance.off('load',fit);instance.off('idle',idle);instance.off('error',error)}
   function error(){loadError=true}
   function fit(){try{instance.fitBounds(bounds!,{padding:{left:padX,right:padX,top:padY,bottom:padY},maxZoom:17,duration:0});fitted=true;instance.triggerRepaint()}catch(e){cleanup();reject(e)}}
   function idle(){if(fitted&&instance.areTilesLoaded()&&instance.isStyleLoaded()){cleanup();if(loadError)reject(Error('export-map-tile-error'));else resolve()}}
   instance.once('load',fit);instance.on('idle',idle);instance.on('error',error)
  })
  ctx.fillStyle='#fff';ctx.fillRect(0,0,width,height)
  ctx.drawImage(map.getCanvas(),0,header,width,mapHeight)
  const center=map.getCenter().lng
  const project=(coords:number[])=>{const p=map!.project([coords[0]+360*Math.round((center-coords[0])/360),coords[1]]);return{x:p.x*u,y:p.y*u+header}}
  const points:StationPoint[]=stations.map(n=>({...project(n.coordinates),id:n.id,r:(termini.has(n.id)?6.3:(members.get(n.id)?.length??0)>1?5.2:4.5)*u}))
  const tracks:RouteSegment[]=[]
  for(const feature of features.features){
   if(feature.geometry.type!=='LineString'||!('width' in feature.properties))continue
   const p=feature.geometry.coordinates.map(project)
   const pad=(feature.properties.width/2+Math.abs(feature.properties.offset)+1)*u
   for(let i=1;i<p.length;i++)tracks.push({ax:p[i-1].x,ay:p[i-1].y,bx:p[i].x,by:p[i].y,pad})
  }
  const entries:LabelEntry[]=stations.map((n,i)=>{
   const d=n.station!.details
   return {point:points[i],name:n.station!.name,accessibility:d?.accessible===true?accessibility:undefined,subtitle:d?.subtitle??'',secondary:[d?.future?(english?'Future':'À venir'):'',d?.outOfFareZone?(english?'Outside fare zone':'Hors zone tarifaire'):'',d?.offLine?(english?'Off route':'Hors tracé'):''].filter(Boolean).join(' · '),groups:stationGroups[i].map(g=>glyphs.get(g)!),terminal:termini.has(n.id),muted:!!d?.offLine,closed:!!d?.closed}
  })
  const reserved=[{x:5*u,y:header+mapHeight-51*u,w:130*u,h:47*u},{x:width-42*u,y:header+mapHeight-44*u,w:38*u,h:39*u}]
  const placements=placeLabels(ctx,entries,{x:5*u,y:header+5*u,w:width-10*u,h:mapHeight-10*u},tracks,u,reserved)
  // Never silently omit a passenger's stop on an overcrowded export.
  if(placements.length!==entries.length)throw Error('export-label-density')
  ctx.save();ctx.beginPath();ctx.rect(0,header,width,mapHeight);ctx.clip()
  for(const p of placements)drawLeader(ctx,p,u)
  for(let i=0;i<stations.length;i++)drawStation(ctx,points[i],stations[i],termini.has(stations[i].id),members.get(stations[i].id)?.[0]?.color??NAVY,u)
  for(const p of placements)drawLabel(ctx,p,u)
  drawScale(ctx,map,u,header,logicalWidth,logicalHeight,english)
  drawNorth(ctx,width-21*u,header+mapHeight-23*u,u)
  ctx.restore()
  heading.draw()
  ctx.fillStyle='#fff';ctx.fillRect(0,height-footer,width,footer)
  ctx.fillStyle='#33434c';ctx.font=`400 ${11*u}px ${PRINT_FONT}`;ctx.textBaseline='middle';ctx.textAlign='left'
  const signature=options.signature===false?'':documentSignature()
  const y=height-footer/2
  if(signature)ctx.fillText(signature,8*u,y,width*.48)
  ctx.textAlign='right';ctx.fillText(credit,width-8*u,y,width*.48)
  if(options.statistics){const s=geographicStatistics(network);ctx.textAlign='center';ctx.fillText(`${s.lines} · ${s.stations} · ${s.totalKm.toFixed(1)} km`,width/2,y,width*.18)}
  // Direct document exports consume the original canvas; only sharing needs
  // a data URL. Avoid a full PNG encode/decode round trip at print resolution.
  return {canvas,get data(){return canvas.toDataURL('image/png')},width,height,diagnostics:{header,routeTitles:routeHeaders.map(h=>h.title),mapHeight,footer,labels:placements.length,terminals:termini.size,groups:stationGroups.map(gs=>gs.map(g=>({mode:g.mode,count:g.indices.length}))),overTrack:placements.filter(p=>p.overTrack).length}}
 }finally{map?.remove();container.remove()}
}
