import type { GeographicLine, GeographicNetwork, GeographicNode, Coordinates } from './model.ts'
import { geographicBounds } from './export-layout.ts'

/** Presentation-only identities. A mode is printed once, with all its indices on the same row. */
export type PrintIndex={key:string;label:string;mode:string;color?:string;identity?:LineIndex;image?:string;note?:string;ornament?:Ornament;service?:Service}
export type PrintGroup={mode:string;image?:string;indices:PrintIndex[]}
const modes=['METRO','RER','TRAIN','TRAIN_RER','TRAM','TRAM_TRAIN','BUS','BRT','NOCTILIEN','VAL','CABLE','FUNICULAR','BOAT','VELO','AIRPORT','OTHER']
const order=(m:string)=>{const i=modes.indexOf(m);return i<0?modes.length:i}
export function printMode(line:GeographicLine):string{
 if(line.mode)return line.mode
 if(line.identity)return line.identity.mode
 const n=line.name.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase()
 if(/^METRO\b/.test(n))return 'METRO'
 if(/^RER\b/.test(n))return 'RER'
 if(/^(TRANSILIEN|TRAIN)\b/.test(n))return 'TRAIN'
 if(/^TRAM[ -]?TRAIN\b/.test(n))return 'TRAM_TRAIN'
 if(/^TRAM\b/.test(n))return 'TRAM'
 if(/^BUS\b/.test(n))return 'BUS'
 if(/^CABLE\b|^TELEPHERIQUE\b/.test(n))return 'CABLE'
 return 'OTHER'
}
const serviceModes:Partial<Record<Service,string>>={AIRPORT:'AIRPORT',MAIN_STATION:'TRAIN',BULLET_TRAIN:'TRAIN',SUBURBAN_TRAIN:'TRAIN',TGV:'TRAIN',TER:'TRAIN',LONG_DISTANCE_BUS:'BUS',FUNICULAR:'FUNICULAR',ROISSY_BUS:'BUS',ORLY_BUS:'BUS',CDGVAL:'VAL',ORLYVAL:'VAL',ORLYVAL_LARGE:'VAL',ORLYVAL_LARGE_2:'VAL',CDG_EXPRESS:'TRAIN'}
const serviceNames:Partial<Record<Service,string>>={LONG_DISTANCE_BUS:'Car',SUBURBAN_TRAIN:'Train',MAIN_STATION:'Gare',BULLET_TRAIN:'TGV',ROISSY_BUS:'RoissyBus',ORLY_BUS:'OrlyBus',CDG_EXPRESS:'CDG Express',ORLYVAL_LARGE:'Orlyval',ORLYVAL_LARGE_2:'Orlyval',FUNICULAR:'Funiculaire',AIRPORT:'Aéroport'}
const normalized=(s:string)=>s.toLocaleUpperCase().replace(/\s+/g,'').replace(/^(TRAM|METRO|RER|TRAIN)(?=\d)/,'')
const lineKey=(mode:string,label:string)=>mode+':'+normalized(label).replace(mode==='TRAM'?/^T(?=\d)/:mode==='TRAM_TRAIN'?/^(?:TT|T)(?=\d)/:/^$/,'')
const identityKey=(id:LineIndex)=>'$customLineIndex' in id?'custom:'+id.$customLineIndex.id:lineKey(id.mode,id.$builtinLineIndex.index)
function lineIndex(l:GeographicLine):PrintIndex{
 const mode=printMode(l),label=l.index?.trim()||l.name
 return {key:l.identity?identityKey(l.identity):lineKey(mode,label),label,mode,color:l.color,identity:l.identity}
}
function collect(){
 const groups=new Map<string,PrintGroup>()
 function add(mode:string,index?:PrintIndex,image?:string){
  let group=groups.get(mode);if(!group){group={mode,indices:[]};groups.set(mode,group)}
  if(image)group.image=image
  if(index){
   const same=group.indices.findIndex(x=>x.key===index.key||(!x.service&&!index.service&&!!x.label&&!!index.label&&!(x.identity&&'$customLineIndex' in x.identity&&index.identity&&'$customLineIndex' in index.identity)&&lineKey(mode,x.label)===lineKey(mode,index.label)))
   if(same<0)group.indices.push(index)
   else if(index.image||index.ornament||index.note)group.indices[same]={...group.indices[same],...index,label:index.label||group.indices[same].label,color:index.color??group.indices[same].color}
  }
 }
 return {add,groups:()=>[...groups.values()].sort((a,b)=>order(a.mode)-order(b.mode))}
}
export function printHeaderGroups(lines:GeographicLine[]){
 const c=collect();for(const line of lines){const i=lineIndex(line);c.add(i.mode,i)}return c.groups()
}
export function printStationGroups(node:GeographicNode,served:GeographicLine[],indices:readonly CustomLineIndexDescription[]=[]):PrintGroup[]{
 const c=collect(),details=node.station?.details
 const customById=new Map(indices.map(i=>[i.id,i]))
 // Serving lines are printed as an interchange only when the node is truly shared.
 if(served.length>1)for(const l of served){const i=lineIndex(l);c.add(i.mode,i)}
 function legacy(items:CustomConnection[]|null|undefined){
  for(const item of items??[])if(item.image)c.add(item.mode,{key:'image:'+item.image,label:item.label||'',mode:item.mode,image:item.image})
 }
 for(const conn of details?.connections??[]){
  if('$modeConnection' in conn){
   const group=conn.$modeConnection
   const mode=group.mode??group.elements.find(e=>e.$modeConnectionElement.lineIndex)?.$modeConnectionElement.lineIndex?.mode??'OTHER'
   if(!group.elements.some(e=>e.$modeConnectionElement.lineIndex||e.$modeConnectionElement.customPictogram?.image)&&(group.mode||group.customPictogram?.image))c.add(mode,undefined,group.customPictogram?.image)
   for(const el of group.elements){
    const item=el.$modeConnectionElement,id=item.lineIndex
    if(!id&&!item.customPictogram?.image)continue
    const custom=id&&'$customLineIndex' in id?customById.get(id.$customLineIndex.id):undefined
    const key=id?identityKey(id):'image:'+item.customPictogram!.image
    const label=id&&'$builtinLineIndex' in id?id.$builtinLineIndex.index:custom?[custom.prefix,custom.index,custom.suffix].filter(Boolean).join(''):''
    const m=custom?.transportModeId??group.mode??id?.mode??mode
    const transfer=item.transfer??group.transfer
    const note=transfer?.durationMinutes!=null?String(transfer.durationMinutes)+' min':transfer?.label
    c.add(m,{key,label,mode:m,identity:id??undefined,color:custom?.color,image:item.customPictogram?.image,ornament:item.ornament??undefined,note},group.customPictogram?.image)
   }
   legacy(group.customConnections)
  }else for(const el of conn.$serviceConnection.elements){
   const {service,ornament}=el.$serviceConnectionElement;if(!service)continue
   const mode=serviceModes[service]??'OTHER'
   c.add(mode,{key:'service:'+service,label:serviceNames[service]??service,mode,service,ornament:ornament??undefined})
  }
 }
 legacy(details?.customConnections)
 return c.groups()
}

/** Infer real terminal stations from graph leaves, not from every independent path end.
 * Walk past unnamed curve vertices; explicit terminal flags remain authoritative for loops. */
export function printLineTermini(network:GeographicNetwork,lineId:string):GeographicNode[]{
 const nodes=new Map(network.nodes.map(n=>[n.id,n])),adj=new Map<string,Set<string>>()
 for(const p of network.paths.filter(p=>p.lineId===lineId))for(let i=1;i<p.nodeIds.length;i++){
  const a=p.nodeIds[i-1],b=p.nodeIds[i]
  if(a===b)continue
  if(!adj.has(a))adj.set(a,new Set());if(!adj.has(b))adj.set(b,new Set())
  adj.get(a)!.add(b);adj.get(b)!.add(a)
 }
 const result=new Map<string,GeographicNode>()
 for(const [id,neighbors] of adj){
  if(neighbors.size!==1)continue
  let current=id,previous='';const seen=new Set<string>()
  while(!seen.has(current)){
   seen.add(current);const node=nodes.get(current)
   if(node?.station){result.set(current,node);break}
   const next=[...(adj.get(current)??[])].filter(n=>n!==previous)
   if(next.length!==1)break
   previous=current;current=next[0]
  }
 }
 for(const id of adj.keys()){const n=nodes.get(id);if(n?.station?.details?.terminus)result.set(id,n)}
 return [...result.values()]
}

/** Group only routes sharing the same mode and real endpoints, never the project name.
 * A branched line prints every distinct terminus rather than inventing a single destination. */
export function printRouteHeaders(network:GeographicNetwork,english=false){
 const entries=new Map<string,{names:string[];lines:GeographicLine[];title:string}>()
 for(const line of network.lines){
  const names=[...new Set(printLineTermini(network,line.id).map(n=>n.station?.name?.trim()).filter((name):name is string=>!!name))]
  const paths=network.paths.filter(p=>p.lineId===line.id)
  // Closed geometry without a marked terminus has no fictitious endpoint.
  const loop=paths.some(p=>p.nodeIds.length>2&&p.nodeIds[0]===p.nodeIds.at(-1))
  const title=names.length>1?names[0]+'  ↔  '+names.slice(1).join(' / '):names[0]||(loop?(english?'Loop':'Boucle'):(english?'Termini not specified':'Terminus non renseignés'))
  const key=JSON.stringify([printMode(line),names.length?[...names].sort():title])
  const existing=entries.get(key)
  if(existing)existing.lines.push(line)
  else entries.set(key,{names,lines:[line],title})
 }
 return [...entries.values()].sort((a,b)=>order(printMode(a.lines[0]))-order(printMode(b.lines[0]))).map(e=>({title:e.title,groups:printHeaderGroups(e.lines)}))
}

/** Fit geographic extent without using a square image for a horizontal bus route.
 * Horizontal/vertical limits avoid excessively long or narrow bitmaps. */
export function travelerAspect(points:Coordinates[]):number{
 const b=geographicBounds(points);if(!b)return 1.6
 const rad=(d:number)=>d*Math.PI/180
 const merc=(lat:number)=>Math.log(Math.tan(Math.PI/4+rad(lat)/2))
 const w=rad(b[1][0]-b[0][0]),h=Math.abs(merc(b[1][1])-merc(b[0][1]))
 if(w<1e-9&&h<1e-9)return 1.6
 return Math.max(.78,Math.min(2.45,(w+Math.max(w,h)*.17)/(h+Math.max(w,h)*.17)))
}
