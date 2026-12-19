import {BUILTIN_LINES} from '../../../data/lines'
import {indexGraphic} from '../../../core/index-visual.ts'
import {embeddedPictoInfo} from './pictograms.ts'
import {imageAspectRatio,type Badge,type BadgePart} from '../../../core/desserte/badge-geometry.ts'

const imageProps=(image:string|null|undefined)=>image?{image,ratio:imageAspectRatio(image)}:{}
const picto=(path:string)=>embeddedPictoInfo(path)??{}
const airportPath=(airport:Airport|null)=>'airport/airport-'+({CDG:'cdg',ORY:'ory',BOTH:'both',GENERIC:'generic'}[airport??'GENERIC']??'generic')+'.svg'
const modePath=(mode:string)=>mode==='FUNICULAR'?'services/funicular.svg':'modes/'+(mode==='NOCTILIEN'?'noctilien_1':mode.toLowerCase())+'.svg'
const serviceNames:Record<string,string>={MAIN_STATION:'Gare grandes lignes',BULLET_TRAIN:'Train à grande vitesse',SUBURBAN_TRAIN:'Train de banlieue',LONG_DISTANCE_BUS:'Cars longue distance',AIRPORT:'Aéroport',ROISSY_BUS:'RoissyBus',ORLY_BUS:'Orlybus',ORLYVAL_LARGE:'Orlyval',ORLYVAL_LARGE_2:'Orlyval',CDG_EXPRESS:'CDG Express',FUNICULAR:'Funiculaire'}
export function indexBadge(index:LineIndex,indices:CustomLineIndexDescription[]):Badge{
 if('$customLineIndex' in index){
  const c=indices.find(i=>i.id===index.$customLineIndex.id)
  if(c){const label=[c.prefix,c.index,c.suffix].filter(Boolean).join('');const image=c.image??(c.visual?indexGraphic(label,c.color,c.visual).src:undefined);return {label,color:c.color,shape:c.shape,role:'index',...imageProps(image)}}
  return {label:'?',color:'#687789',role:'index'}
 }
 const n=index.$builtinLineIndex.index
 const path=({METRO:`lines/metro/metro_${n}.svg`,RER:`lines/rer/RER_${n}.svg`,TRAIN:`lines/train/train_${n}.svg`,TRAM:`lines/tram/tram_T${n.replace(/^T/i,'')}.svg`,BUS:`lines/bus/${n}.svg`,CABLE:`lines/cable/cable_${n}.svg`,VAL:`services/${n}.svg`,FUNICULAR:'services/funicular.svg'} as Record<string,string>)[index.mode]
 const c=BUILTIN_LINES.find(i=>i.value.mode===index.mode&&i.value.$builtinLineIndex.index===n)
 return {label:index.mode==='TRAM_TRAIN'?'TT'+n.replace(/^(TT|T)/i,''):n,color:c?.color??'#687789',role:'index',...(path?picto(path):{}),shape:index.mode==='METRO'?'CIRCLE':index.mode==='RER'||index.mode==='TRAIN'?'ROUNDED_SQUARE':'RECTANGLE'}
}
function transferParts(walk:boolean|undefined,transfer:TransferDetails|null|undefined):BadgePart[]{
 const active=transfer??(walk?{mode:'WALK' as const,durationMinutes:null}:null)
 if(!active)return []
 const names:Record<TransferMode,string>={WALK:'À pied',BIKE:'Vélo',CAR:'Voiture',BUS:'Bus',OTHER:'Correspondance'}
 const name=names[active.mode]??'Correspondance'
 const base:BadgePart=active.mode==='WALK'?{label:name,color:'#233345',role:'transfer',...picto('pedestrian.svg')}:{label:name,color:'#233345',role:'transfer',plain:true}
 const duration=active.durationMinutes
 return [base,...(typeof duration==='number'&&Number.isFinite(duration)&&duration>=0?[{label:duration+' min',color:'#233345',role:'transfer' as const,plain:true}]:[])]
}
function ornamentPart(ornament:Ornament|null|undefined):Badge['ornament']{
 if(!ornament)return
 const position=ornament.position==='BOTTOM'?'BOTTOM':'RIGHT'
 if('$airportOrnament'in ornament){
  const airport=ornament.$airportOrnament.airport
  return {position,part:{label:airport==='BOTH'?'CDG / Orly':airport??'Aéroport',color:'#233345',role:'ornament',...picto(airportPath(airport))}}
 }
 if('$airportNameOrnament'in ornament){
  const label=ornament.$airportNameOrnament.name.trim()
  return label?{position:'RIGHT',part:{label,color:'#414241',foreground:'#ffce00',role:'ornament',shape:'RECTANGLE'}}:undefined
 }
 if('$textOrnament'in ornament){
  const label=ornament.$textOrnament.text.trim()
  return label?{position,part:{label,color:'#233345',role:'ornament',plain:true}}:undefined
 }
}
function legacyBadge(v:CustomConnection):Badge{return {label:v.label??v.mode,color:'#687789',role:'index',...imageProps(v.image)}}
function withGroupTransfer(badges:Badge[],walk:boolean|undefined,transfer:TransferDetails|null|undefined){
 const prefix=transferParts(walk,transfer)
 if(badges.length&&prefix.length)badges[0]={...badges[0],prefix:[...prefix,...(badges[0].prefix??[])]}
 return badges
}
/** Keep groups in input order, preserve custom pictograms and attach each
 * transfer/decoration to its own index. No independent wrap of ornaments. */
export function connectionBadges(connections:Connection[],indices:CustomLineIndexDescription[],legacy:CustomConnection[]=[]):Badge[]{
 return [...connections.flatMap(c=>{
  if('$modeConnection' in c){
   const m=c.$modeConnection
   const list:Badge[]=m.elements.flatMap(e=>{
    const x=e.$modeConnectionElement
    // An empty chooser is not a real index; keep the mode only if no indices exist.
    if(!x.lineIndex&&!x.customPictogram?.image)return []
    const b=x.lineIndex?indexBadge(x.lineIndex,indices):{label:m.mode??'Ligne',color:'#687789',role:'index' as const}
    return [{...b,...(x.customPictogram?.image?imageProps(x.customPictogram.image):{}),prefix:transferParts(x.walk,x.transfer),ornament:ornamentPart(x.ornament)}]
   })
   for(const v of m.customConnections??[])list.push(legacyBadge(v))
   if(!list.length&&m.mode)list.push({label:m.mode,color:'#687789',role:'mode',...(m.customPictogram?.image?imageProps(m.customPictogram.image):picto(modePath(m.mode)))})
   return withGroupTransfer(list,m.walk,m.transfer)
  }
  const g=c.$serviceConnection
  const list:Badge[]=g.elements.flatMap(e=>{
   const {service,ornament}=e.$serviceConnectionElement;if(!service)return []
   const key=({ROISSY_BUS:'roissybus',ORLY_BUS:'orlybus',ORLYVAL_LARGE:'orlyval_lg',ORLYVAL_LARGE_2:'orlyval_lg_2'} as Record<string,string>)[service]??service.toLowerCase()
   return [{label:serviceNames[service]??service,color:'#426680',role:'service' as const,...picto(service==='AIRPORT'?airportPath(null):'services/'+key+'.svg'),ornament:ornamentPart(ornament)}]
  })
  return withGroupTransfer(list,g.walk,g.transfer)
 }),...legacy.map(legacyBadge)]
}
