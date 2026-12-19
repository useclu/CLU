import {getLinesByMode} from '../../../data/lines'
import {modeToShape} from '../../../data/modes'
import {indexGraphic} from '../../../core/index-visual.ts'
import type {PrintGroup,PrintIndex} from '../../../core/geographic/print-model.ts'
import {readTransportCatalog,safeTransportImage,transportIcon,type PersonalTransport} from '../transport-catalog.ts'
import {CATALOG_SERVICES} from '../catalog-services.ts'
import regularFont from '../../../assets/fonts/RobotoCondensed-Regular.woff2'
import boldFont from '../../../assets/fonts/RobotoCondensed-Bold.woff2'
import wheelchair from '../../../assets/svg/wheelchair.svg?url'

const urls=import.meta.glob(['../../../assets/svg/modes/*.{svg,png}','../../../assets/svg/lines/**/*.{svg,png}','../../../assets/svg/services/*.svg','../../../assets/svg/airport/*.svg'],{eager:true,query:'?url',import:'default'}) as Record<string,string>
const asset=(path:string)=>urls['../../../assets/svg/'+path]
const servicePaths:Partial<Record<Service,string>>={MAIN_STATION:'main_station',BULLET_TRAIN:'bullet_train',SUBURBAN_TRAIN:'suburban_train',TGV:'tgv',TER:'ter',LONG_DISTANCE_BUS:'long_distance_bus',FUNICULAR:'funicular',ROISSY_BUS:'roissybus',ORLY_BUS:'orlybus',CDGVAL:'cdgval',ORLYVAL:'orlyval',ORLYVAL_LARGE:'orlyval_lg',ORLYVAL_LARGE_2:'orlyval_lg_2',CDG_EXPRESS:'cdg_express'}
const modePaths:Record<string,string>={METRO:'modes/metro.svg',RER:'modes/rer.svg',TRAIN:'modes/train.svg',TRAIN_RER:'modes/train_rer.svg',TRAM:'modes/tram.svg',TRAM_TRAIN:'modes/tram_train.png',BUS:'modes/bus.svg',BRT:'modes/brt.svg',NOCTILIEN:'modes/noctilien_1.svg',VAL:'modes/val.png',CABLE:'modes/cable.svg',FUNICULAR:'services/funicular.svg',BOAT:'modes/boat.svg',VELO:'modes/velo.svg',AIRPORT:'airport/airport-generic.svg'}
const modeText:Record<string,string>={METRO:'M',RER:'RER',TRAIN:'TRAIN',TRAIN_RER:'TRAIN',TRAM:'T',TRAM_TRAIN:'TT',BUS:'BUS',BRT:'BHNS',NOCTILIEN:'N',VAL:'VAL',CABLE:'C',FUNICULAR:'F',BOAT:'B',VELO:'VÉLO',AIRPORT:'✈',OTHER:'L'}
export type GeoPrintIdentity={indices?:readonly CustomLineIndexDescription[];modePictograms?:Partial<Record<Mode,{image:string}>>;catalog?:PersonalTransport[]}
type Icon={label:string;image?:HTMLImageElement;color?:string;shape?:IndexShape;ratio:number;note?:string;ornament?:HTMLImageElement;ornamentText?:string}
export type PrintGlyph=Icon
export type GlyphGroup={mode:string;icon:Icon;indices:Icon[]}
export const PRINT_FONT='"CLU Geographic Print", "Arial Narrow", Arial, sans-serif'
let fonts:Promise<unknown>|undefined
export function readyPrintFonts(){
 return fonts??=Promise.all([new FontFace('CLU Geographic Print',`url(${regularFont})`,{weight:'400'}),new FontFace('CLU Geographic Print',`url(${boldFont})`,{weight:'700'})].map(async f=>{try{document.fonts.add(await f.load())}catch{/* canvas falls back safely */}}))
}
export async function printAccessibilityIcon():Promise<HTMLImageElement|undefined>{
 const img=new Image()
 img.src=wheelchair
 try{await img.decode();return img}catch{return undefined}
}
const validColor=(c:string|undefined)=>typeof c==='string'&&/^#[0-9a-f]{6}$/i.test(c)
function builtinAsset(mode:string,index:string){
 switch(mode){
 case 'METRO':return asset('lines/metro/metro_'+index+'.svg')
 case 'RER':return asset('lines/rer/RER_'+index.toUpperCase()+'.svg')
 case 'TRAIN':return asset('lines/train/train_'+index.toUpperCase()+'.svg')
 case 'TRAM':return asset('lines/tram/tram_T'+index.replace(/^T/i,'')+'.svg')
 case 'BUS':return asset('lines/bus/'+index.toLowerCase()+'.svg')
 case 'CABLE':return asset('lines/cable/cable_'+index+'.svg')
 case 'VAL':return asset('services/'+index.toLowerCase()+'.svg')
 case 'FUNICULAR':return asset('services/funicular.svg')
 }
}
function fallbackShape(mode:string):IndexShape{
 return mode in modePaths?modeToShape(mode as Mode)??'ROUNDED_SQUARE':'RECTANGLE'
}
function modeSource(key:string,settings:GeoPrintIdentity,catalog:PersonalTransport[]){
 const personal=catalog.find(x=>x.id===key||x.id==='mode:'+key)
 if(personal)return {url:transportIcon(personal),label:personal.symbol||personal.name,mode:personal.renderMode}
 const service=CATALOG_SERVICES.find(s=>'service:'+s.id===key)
 if(service)return {url:asset('services/'+service.asset+'.svg'),label:service.name,mode:service.mode}
 return {url:safeTransportImage(settings.modePictograms?.[key as Mode]?.image)||asset(modePaths[key]||''),label:modeText[key]??key,mode:key}
}
function ornamentValue(ornament?:Ornament){
 if(!ornament)return {}
 if('$airportOrnament' in ornament){const a=ornament.$airportOrnament.airport;return {url:asset('airport/airport-'+(a==='CDG'?'cdg':a==='ORY'?'ory':a==='BOTH'?'both':'generic')+'.svg')}}
 if('$airportNameOrnament' in ornament)return {text:ornament.$airportNameOrnament.name}
 if('$textOrnament' in ornament)return {text:ornament.$textOrnament.text}
 return {}
}
export async function createPrintGlyphs(groups:PrintGroup[],settings:GeoPrintIdentity={}){
 const cache=new Map<string,Promise<HTMLImageElement|undefined>>()
 const catalog=settings.catalog??readTransportCatalog(localStorage)
 const customs=new Map(settings.indices?.map(i=>[i.id,i])??[])
 const read=(src?:string|null)=>{
  if(!src)return Promise.resolve(undefined)
  if(!cache.has(src))cache.set(src,new Promise(resolve=>{
   const img=new Image();let finished=false;const done=(ok:boolean)=>{if(finished)return;finished=true;clearTimeout(timer);resolve(ok&&img.naturalWidth&&img.naturalHeight?img:undefined)}
   const timer=setTimeout(()=>done(false),4000);img.onload=()=>done(true);img.onerror=()=>done(false);img.src=src
  }))
  return cache.get(src)!
 }
 async function glyph(label:string,source:string|undefined|null,opts:Partial<Icon>={}):Promise<Icon>{
  const image=await read(source)
  return {...opts,label,image,ratio:image?Math.max(.65,Math.min(6,image.naturalWidth/image.naturalHeight)):1}
 }
 async function groupIcon(group:PrintGroup){
  const source=modeSource(group.mode,settings,catalog)
  return glyph(source.label,safeTransportImage(group.image)||source.url,{shape:'ROUNDED_SQUARE'})
 }
 async function indexIcon(index:PrintIndex){
  const m=modeSource(index.mode,settings,catalog).mode
  const identity=index.identity,custom=identity&&'$customLineIndex'in identity?customs.get(identity.$customLineIndex.id):undefined
  const builtinId=identity&&'$builtinLineIndex'in identity?identity.$builtinLineIndex.index:undefined
  let label=custom?[custom.prefix,custom.index,custom.suffix].filter(Boolean).join(''):index.label||builtinId||'?'
  let color=custom?.color??index.color
  let shape=custom?.shape??fallbackShape(m)
  let source=safeTransportImage(index.image)||safeTransportImage(custom?.image)
  if(!source&&custom?.visual)source=indexGraphic(label,custom.color,custom.visual).src
  if(!source&&index.service){
   source=index.service==='AIRPORT'?asset('airport/airport-generic.svg')??null:asset('services/'+servicePaths[index.service]+'.svg')??null
  }
  if(!source&&!custom&&!index.service){
   const raw=builtinId??label
   const builtin=getLinesByMode(m as Mode).find(l=>l.value.$builtinLineIndex.index.toLowerCase()===raw.toLowerCase().replace(m==='TRAM'?/^t/i:/^$/,''))
   // Do not replace a manually chosen route colour by a different official colour.
   if(builtinId||(builtin&&(!color||builtin.color?.toLowerCase()===color.toLowerCase()))){
    source=builtinAsset(m,builtinId??builtin!.value.$builtinLineIndex.index)??null
   }
   color=color??builtin?.color
   if(m==='TRAM'&&!/^T/i.test(label))label='T'+label
   if(m==='TRAM_TRAIN'&&!/^TT/i.test(label))label='TT'+label.replace(/^T/i,'')
  }
  const orn=ornamentValue(index.ornament)
  return glyph(label,source,{color:validColor(color)?color:'#314454',shape,ornament:await read(orn.url),ornamentText:orn.text,note:index.note})
 }
 // Every asset is resolved before layout; its true aspect ratio is used for wrapping.
 const resolved=new Map<PrintGroup,GlyphGroup>()
 await Promise.all(groups.map(async group=>resolved.set(group,{mode:group.mode,icon:await groupIcon(group),indices:await Promise.all(group.indices.map(indexIcon))})))
 return resolved
}
const textColor=(color:string)=>{const r=parseInt(color.slice(1,3),16),g=parseInt(color.slice(3,5),16),b=parseInt(color.slice(5,7),16);return .299*r+.587*g+.114*b>160?'#15212a':'#fff'}
export function glyphWidth(ctx:CanvasRenderingContext2D,glyph:PrintGlyph,h:number){
 ctx.font=`700 ${h*.68}px ${PRINT_FONT}`
 const basic=glyph.image?h*glyph.ratio:Math.max(h,glyph.shape==='CIRCLE'&&glyph.label.length<=2?h:ctx.measureText(glyph.label).width+h*.42)
 ctx.font=`400 ${h*.56}px ${PRINT_FONT}`
 return basic+(glyph.ornament?h*.88:0)+(glyph.ornamentText?ctx.measureText(glyph.ornamentText).width+h*.22:0)+(glyph.note?ctx.measureText(glyph.note).width+h*.22:0)
}
export function drawGlyph(ctx:CanvasRenderingContext2D,glyph:PrintGlyph,x:number,y:number,h:number,mode=false){
 const width=glyphWidth(ctx,glyph,h)
 ctx.font=`700 ${h*.68}px ${PRINT_FONT}`
 const w=glyph.image?h*glyph.ratio:Math.max(h,glyph.shape==='CIRCLE'&&glyph.label.length<=2?h:ctx.measureText(glyph.label).width+h*.42)
 if(glyph.image){
  if(mode){ctx.fillStyle='#fff';ctx.beginPath();ctx.roundRect(x,y,w,h,h*.07);ctx.fill()}
  const img=glyph.image,ratio=Math.min(w/img.naturalWidth,h/img.naturalHeight);ctx.drawImage(img,x+(w-img.naturalWidth*ratio)/2,y+(h-img.naturalHeight*ratio)/2,img.naturalWidth*ratio,img.naturalHeight*ratio)
 }else{
  const color=glyph.color??'#fff'
  if(glyph.shape==='LINES'&&!mode){
   ctx.fillStyle='#fff';ctx.fillRect(x,y,w,h);ctx.fillStyle=color;ctx.fillRect(x,y,w,h*.13);ctx.fillRect(x,y+h*.87,w,h*.13);ctx.fillStyle='#18252f'
  }else{
   ctx.fillStyle=color;ctx.beginPath();ctx.roundRect(x,y,w,h,glyph.shape==='CIRCLE'?h/2:h*.12);ctx.fill()
   if(mode){ctx.lineWidth=Math.max(1,h*.07);ctx.strokeStyle='#1b2831';ctx.stroke()}
   ctx.fillStyle=textColor(color)
  }
  ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(glyph.label,x+w/2,y+h*.51,w-h*.10);ctx.textAlign='left'
 }
 let next=x+w
 if(glyph.ornament){ctx.drawImage(glyph.ornament,next+h*.04,y+h*.10,h*.78,h*.78);next+=h*.88}
 ctx.font=`400 ${h*.56}px ${PRINT_FONT}`;ctx.fillStyle='#233442';ctx.textBaseline='middle'
 for(const t of [glyph.ornamentText,glyph.note])if(t){next+=h*.12;ctx.fillStyle='#fff';const tw=ctx.measureText(t).width;ctx.fillRect(next-h*.04,y+h*.15,tw+h*.08,h*.7);ctx.fillStyle='#233442';ctx.fillText(t,next,y+h/2);next+=tw+h*.1}
 return width
}
