import {layoutServicePreset} from './preset-layout.ts'
import {layoutImportedServiceLine} from './import-layout.ts'
import {copy,createServiceLine,uid,type ServiceLine,type ServiceStation,type ServiceRoute} from './model.ts'
import {validateGeography,type GeographicNetwork} from '../geographic/model.ts'
import type {ClassicProjectData} from '../classic/library.ts'
/** Imports are snapshots, not shared references. Never infer service from a geometric crossing. */
export function importGeographicLines(n:GeographicNetwork,indices:CustomLineIndexDescription[]=[]):ServiceLine[]{validateGeography(n);return n.lines.map(source=>{const l=createServiceLine(source.name,source.mode??'',source.index??'',source.color);l.customIndices=copy(indices);if(source.identity)l.identity=copy(source.identity);const map=new Map<string,string>();l.routes=[];for(const path of n.paths.filter(p=>p.lineId===source.id)){const ids:string[]=[];for(const id of path.nodeIds){const node=n.nodes.find(n=>n.id===id);if(!node?.station)continue;let fresh=map.get(id);if(!fresh){fresh=uid();map.set(id,fresh);l.stations.push({id:fresh,name:node.station.name,details:node.station.details?copy(node.station.details):undefined})}if(!ids.includes(fresh))ids.push(fresh)}if(ids.length)l.routes.push({id:uid(),name:'Itinéraire '+(l.routes.length+1),stationIds:ids})}if(!l.routes.length)l.routes.push({id:uid(),name:'Itinéraire principal',stationIds:[]});if(l.routes.length>1)l.importNote='Vérifie les itinéraires et raccordements avant de créer tes missions.';if(!layoutServicePreset(l))layoutImportedServiceLine(l);return l})}
/** Native branch order is preserved. Complex schematic branch lists are proposals, not validated timetables. */
export function importSchematicLine(p:ClassicProjectData,name:string,lineId='primary',metadata?:BranchAdditionalLine):ServiceLine{
 const source=p.line;if(!source||!Array.isArray(source.topology))throw Error('Fichier CLU incompatible');const identity=metadata?metadata.index:source.index;const index=identity&&'$builtinLineIndex' in identity?identity.$builtinLineIndex.index:identity&&'$customLineIndex' in identity?p.customIndices?.find(i=>i.id===identity.$customLineIndex.id)?.index??'':'';const mode=metadata?.mode??source.mode??'',color=metadata?.color??source.color;const l=createServiceLine(metadata?`${mode} ${index}`.trim():name||`${mode||'Ligne'} ${index}`.trim(),mode,index,color&&/^#[0-9a-f]{6}$/i.test(color)?color:'#16894d');if(identity)l.identity=copy(identity);l.customIndices=copy(p.customIndices??[]);const map=new Map<string,ServiceStation>();let complex=false
 function stop(s:Stop){if(!s?.$stop||!s.$stop.name?.trim())return '';let station=map.get(s.id);if(!station){station={id:uid(),name:s.$stop.name,details:copy(s.$stop)};map.set(s.id,station);l.stations.push(station)}return station.id}
 function sections(secs:LineSection[]):string[][]{return secs.flatMap(sec=>sequence(sec.$lineSection.elements))}
 function sequence(elements:LineElement[]):string[][]{let paths:string[][]=[[]];for(const e of elements){let parts:string[][]=[[]];if('$branch' in e){const b=e.$branch;const serves=lineId==='primary'?b.primaryLineVisible!==false:!!b.additionalLines?.some(x=>x.id===lineId);const stops=b.elements.filter((x):x is Stop=>'$stop' in x).filter(s=>serves&&(s.$stop.lineIds??['primary']).includes(lineId));if(b.freePath){complex=true;stops.sort((a,b2)=>(b.freePath?.positions[a.id]??0)-(b.freePath?.positions[b2.id]??0))}if(b.additionalLines?.length||b.primaryLineVisible===false||b.sections?.length)complex=true;parts=[stops.map(stop).filter(Boolean)];if(b.sections?.length)parts.push(...sections(b.sections))}else if('$parallelBranches' in e){complex=true;parts=sections(e.$parallelBranches.sections)}else if('$fork' in e&&e.$fork.sections){complex=true;parts=sections(e.$fork.sections)}else if('$verticalSegment' in e&&e.$verticalSegment.stop&&(e.$verticalSegment.stop.$stop.lineIds??['primary']).includes(lineId)){parts=[[stop(e.$verticalSegment.stop)].filter(Boolean)]}else if('$loop' in e){complex=true;if(e.$loop.stop&&(e.$loop.stop.$stop.lineIds??['primary']).includes(lineId))parts=[[stop(e.$loop.stop)].filter(Boolean)]}if(parts.length){if(paths.length*parts.length>128)throw Error('Trop de combinaisons de branches : importe un tracé plus simple');paths=paths.flatMap(a=>parts.map(b=>[...new Set([...a,...b])]))}}return paths}
 const routes=[...new Map(sections(source.topology).filter(ids=>ids.length).map(ids=>[ids.join('|'),ids])).values()];l.routes=routes.map((ids,i):ServiceRoute=>({id:uid(),name:routes.length===1?'Itinéraire principal':'Itinéraire '+(i+1),stationIds:ids}));if(!l.routes.length)l.routes.push({id:uid(),name:'Itinéraire principal',stationIds:[]});if(complex||l.routes.length>1)l.importNote='Import schématique : les itinéraires proposés sont à contrôler, notamment les bifurcations, lignes secondaires et boucles.';if(!layoutServicePreset(l))layoutImportedServiceLine(l);return l
}

/** Existing secondary lines are offered separately; branch membership is retained. */
export function importSchematicLines(p:ClassicProjectData,name:string):ServiceLine[]{const secondary=new Map<string,BranchAdditionalLine>();function walk(sections:LineSection[]){for(const sec of sections)for(const e of sec.$lineSection.elements){if('$branch' in e){for(const l of e.$branch.additionalLines??[])if(!secondary.has(l.id))secondary.set(l.id,l);if(e.$branch.sections)walk(e.$branch.sections)}else if('$fork' in e&&e.$fork.sections)walk(e.$fork.sections);else if('$parallelBranches' in e)walk(e.$parallelBranches.sections)}}walk(p.line.topology);return [importSchematicLine(p,name),...[...secondary.values()].map(l=>importSchematicLine(p,name,l.id,l))].filter(l=>l.stations.length>0||secondary.size===0)}

/** Preset-only corrections for repeated copies of the same named junction in
 * CLU's bundled schematic data. User projects are never merged by name. */
export function importServicePreset(p:ClassicProjectData,name:string,mode:string,index:string):ServiceLine[]{
 const lines=importSchematicLines(p,name)
 const l=lines[0]
 if(!l?.stations.length)throw Error('Ce préréglage ne contient pas encore d’arrêts.')
 const repeated:Record<string,string[]>={
  'TRAIN:H':['Valmondois','L’Isle-Adam - Parmain','Champagne-sur-Oise','Persan - Beaumont'],
  'TRAIN:J':['Mantes-Station','Mantes-la-Jolie'],
  'RER:D':['Melun'],
 }
 const canonical=new Map<string,string>()
 for(const stopName of repeated[mode+':'+index]??[]){
  const matches=l.stations.filter(s=>s.name===stopName),first=matches[0]
  if(!first||matches.length<2)continue
  const ids=new Set(matches.map(s=>s.id))
  if(l.routes.some(r=>r.stationIds.filter(id=>ids.has(id)).length>1))continue
  for(const other of matches.slice(1)){
   canonical.set(other.id,first.id)
   if(!first.details&&other.details)first.details=copy(other.details)
   else if(first.details&&other.details){
    const existing=first.details.connections??[]
    const comparable=(v:unknown)=>JSON.stringify(v,(key,value)=>key==='id'?undefined:value)
    const known=new Set(existing.map(comparable))
    for(const c of other.details.connections??[]){const key=comparable(c);if(!known.has(key)){existing.push(copy(c));known.add(key)}}
    first.details.connections=existing
   }
  }
 }
 if(canonical.size){
  for(const r of l.routes)r.stationIds=r.stationIds.map(id=>canonical.get(id)??id)
  l.stations=l.stations.filter(s=>!canonical.has(s.id))
 }
 // T8's upper arm sits before a left-facing fork in the original drawing.
 // The alternate arm has its own origin, not a journey through both origins.
 if(mode==='TRAM'&&index==='8'){
  const origin=l.stations.find(s=>s.name==='Villetaneuse Université')?.id
  if(origin)for(const r of l.routes){const at=r.stationIds.indexOf(origin);if(at>0)r.stationIds=r.stationIds.slice(at)}
 }
 layoutImportedServiceLine(l)
 return lines
}


/** Approved preset import. Reject incompatible future data rather than
 * silently producing a confusing table. Manual project imports remain available. */
export function importDessertePreset(p:ClassicProjectData,name:string,mode:string,index:string):ServiceLine[]{
 const lines=importServicePreset(p,name,mode,index)
 if(lines.length!==1||!layoutServicePreset(lines[0]))throw Error('Ce tracé est trop complexe pour un préréglage de desserte. Utilise son indice seul.')
 return lines
}
