import { isCoordinates, validateGeography, type Coordinates, type GeographicLine, type GeographicNetwork, type GeographicNode, type GeographicStopDetails } from './model.ts'

export type GeoAnchor = { coordinates: Coordinates; stationName?: string; nodeId?: string; segment?: { pathId: string; a: string; b: string; fraction?: number } }
export type GeoSelection = { kind: 'node'|'line'|'path'; id: string }
export type GeoTool = 'pan'|'select'|'draw'|'station'|'move'|'branch'|'delete'|'vertex'|'measure'
export type GeoCommand =
  | { type: 'add-line'; line: GeographicLine }
  | { type: 'line-properties'; id: string; changes: Partial<Pick<GeographicLine,'name'|'color'|'mode'|'index'|'identity'|'width'|'hidden'|'locked'>> }
  | { type: 'draw'; lineId: string; anchors: GeoAnchor[]; pathId: string; branch?: boolean; extendPathId?: string }
  | { type: 'vertex'; anchor: GeoAnchor }
  | { type: 'station'; anchor: GeoAnchor; name: string }
  | { type: 'station-properties'; id: string; details: GeographicStopDetails }
  | { type: 'rename-station'; id: string; name: string }
  | { type: 'move'; id: string; coordinates: Coordinates }
  | { type: 'remove'; selection: GeoSelection }
  | { type: 'remove-station'; id: string }

function fail(message: string): never { throw new Error(message) }
const copy = <T>(v:T):T => JSON.parse(JSON.stringify(v))
/** Never silently switch a selected drawing target to another line. */
export function geographicDrawingTarget(n:GeographicNetwork, selected:string):string {
  const available=n.lines.filter(l=>!l.hidden&&!l.locked)
  if(selected)return available.some(l=>l.id===selected)?selected:''
  return available.length===1?available[0].id:''
}
/** A unique open endpoint can extend its existing path without creating a second path. */
export function geographicExtensionPath(n:GeographicNetwork,lineId:string,nodeId:string):string|undefined {
  const candidates=n.paths.filter(p=>p.lineId===lineId&&p.nodeIds[0]!==p.nodeIds.at(-1)&&(p.nodeIds[0]===nodeId||p.nodeIds.at(-1)===nodeId))
  return candidates.length===1?candidates[0].id:undefined
}
export function nodeLineIds(n: GeographicNetwork, id: string): string[] { return [...new Set(n.paths.filter(p=>p.nodeIds.includes(id)).map(p=>p.lineId))] }
export function nodeLocked(n: GeographicNetwork,id:string):boolean { return nodeLineIds(n,id).some(l=>n.lines.find(x=>x.id===l)?.locked) }
export function nodeVisible(n: GeographicNetwork,id:string):boolean { const ids=nodeLineIds(n,id); return !ids.length || ids.some(l=>!n.lines.find(x=>x.id===l)?.hidden) }
export function visibleGeography(n: GeographicNetwork): GeographicNetwork {
  const lines=n.lines.filter(l=>!l.hidden),ids=new Set(lines.map(l=>l.id)),paths=n.paths.filter(p=>ids.has(p.lineId)),used=new Set(n.paths.flatMap(p=>p.nodeIds)),visible=new Set(paths.flatMap(p=>p.nodeIds))
  return {schema:1,lines,paths,nodes:n.nodes.filter(v=>visible.has(v.id)||!used.has(v.id))}
}
export function editGeography(original: GeographicNetwork, command: GeoCommand, newId:()=>string = ()=>crypto.randomUUID()): GeographicNetwork {
  validateGeography(original)
  const n=copy(original)
  const previouslyUsed=new Set(original.paths.flatMap(p=>p.nodeIds));const priorOrphans=new Set(original.nodes.filter(v=>!previouslyUsed.has(v.id)).map(v=>v.id))
  const line=(id:string)=>n.lines.find(l=>l.id===id)??fail('line-missing')
  const node=(id:string)=>n.nodes.find(v=>v.id===id)??fail('node-missing')
  const editableLine=(id:string)=>{const l=line(id);if(l.locked)fail('locked');return l}
  const editableNode=(id:string)=>{const v=node(id);if(nodeLocked(n,id))fail('locked');return v}
  const splits=new Map<string,{id:string;fraction:number}[]>()
  function resolve(a:GeoAnchor, allowNew:boolean): GeographicNode {
    if(a.nodeId)return node(a.nodeId)
    if(!isCoordinates(a.coordinates))fail('invalid-coordinate')
    if(!a.segment&&!allowNew)fail('choose-track')
    const v:GeographicNode={id:newId(),coordinates:[...a.coordinates]}
    if(a.segment){
      const s=a.segment, p=n.paths.find(p=>p.id===s.pathId)??fail('path-missing')
      editableLine(p.lineId)
      // All paths of the same line sharing this edge must share its inserted nodes.
      const forward=s.a<s.b, first=forward?s.a:s.b, last=forward?s.b:s.a
      const rawFraction=s.fraction??.5
      if(!Number.isFinite(rawFraction)||rawFraction<0||rawFraction>1)fail('invalid-segment')
      const f=forward?rawFraction:1-rawFraction
      const key=JSON.stringify([p.lineId,first,last]), prior=splits.get(key)??[]
      const chain=[first,...prior.map(x=>x.id),last]
      const directed=forward?chain:[...chain].reverse()
      if(!p.nodeIds.some((id,i)=>id===directed[0]&&directed.every((v,j)=>p.nodeIds[i+j]===v)))fail('segment-changed')
      if(f<=1e-9||f>=1-1e-9)return node(f<=1e-9?first:last)
      const same=prior.find(x=>Math.abs(x.fraction-f)<1e-9)
      if(same)return node(same.id)
      const before=prior.filter(x=>x.fraction<f).at(-1)?.id??first
      const after=prior.find(x=>x.fraction>f)?.id??last
      for(const path of n.paths){
        if(path.lineId!==p.lineId)continue
        for(let i=path.nodeIds.length-2;i>=0;i--){
          const x=path.nodeIds[i],y=path.nodeIds[i+1]
          if((x===before&&y===after)||(x===after&&y===before))path.nodeIds.splice(i+1,0,v.id)
        }
      }
      splits.set(key,[...prior,{id:v.id,fraction:f}].sort((a,b)=>a.fraction-b.fraction))
    }
    n.nodes.push(v);return v
  }
  function cleanOrphans() {const used=new Set(n.paths.flatMap(p=>p.nodeIds));n.nodes=n.nodes.filter(v=>used.has(v.id)||priorOrphans.has(v.id))}
  switch(command.type){
    case 'add-line': n.lines.push(copy(command.line));break
    case 'line-properties': {const l=line(command.id);if(l.locked&&Object.keys(command.changes).some(k=>k!=='locked'&&k!=='hidden'))fail('locked');if(!command.changes.identity&&(['index','color','mode'] as const).some(k=>k in command.changes&&command.changes[k]!==l[k]))delete l.identity;Object.assign(l,copy(command.changes));if(!l.identity)delete l.identity;break}
    case 'draw': {
      const target=editableLine(command.lineId);if(target.hidden)fail('hidden');if(command.anchors.length<2)fail('two-points')
      const extension=command.extendPathId?n.paths.find(p=>p.id===command.extendPathId):undefined
      if(command.extendPathId&&(!extension||command.branch||extension.lineId!==command.lineId||!command.anchors[0].nodeId||geographicExtensionPath(n,command.lineId,command.anchors[0].nodeId)!==extension.id))fail('extension-changed')
      if(command.branch){const a=command.anchors[0];if(!(a.nodeId&&nodeLineIds(n,a.nodeId).includes(command.lineId))&&!(a.segment&&n.paths.find(p=>p.id===a.segment!.pathId)?.lineId===command.lineId))fail('branch-start')}
      const ids=command.anchors.map(a=>{const v=resolve(a,true);if(a.stationName?.trim()&&!v.station){editableNode(v.id);v.station={name:a.stationName.trim()}}return v.id})
      if(ids.some((id,i)=>i>0&&(id===ids[i-1]||node(id).coordinates.every((v,j)=>v===node(ids[i-1]).coordinates[j]))))fail('duplicate-point')
      if(extension){if(extension.nodeIds.at(-1)===ids[0])extension.nodeIds.push(...ids.slice(1));else extension.nodeIds.unshift(...ids.slice(1).reverse())}
      else n.paths.push({id:command.pathId,lineId:command.lineId,nodeIds:ids});break
    }
    case 'vertex': {resolve(command.anchor,false);break}
    case 'station': {const v=resolve(command.anchor,false);editableNode(v.id);if(!nodeLineIds(n,v.id).length)fail('choose-track');if(v.station)fail('station-exists');v.station={name:command.name.trim()||'Station'};break}
    case 'station-properties': {const v=editableNode(command.id);if(!v.station)fail('station-missing');const details=copy(command.details);details.name=details.name.trim()||'Station';v.station={...v.station,name:details.name,details};break}
    case 'rename-station': {const v=editableNode(command.id);if(!v.station)fail('station-missing');v.station.name=command.name.trim()||'Station';if(v.station.details)v.station.details.name=v.station.name;break}
    case 'move': {if(!isCoordinates(command.coordinates))fail('invalid-coordinate');const v=editableNode(command.id);for(const p of n.paths){for(let i=0;i<p.nodeIds.length;i++){if(p.nodeIds[i]!==v.id)continue;for(const other of [p.nodeIds[i-1],p.nodeIds[i+1]])if(other&&other!==v.id&&node(other).coordinates.every((c,j)=>c===command.coordinates[j]))fail('duplicate-point')}}v.coordinates=[...command.coordinates];break}
    case 'remove-station': {delete editableNode(command.id).station;break}
    case 'remove': {const s=command.selection;if(s.kind==='line'){editableLine(s.id);n.lines=n.lines.filter(l=>l.id!==s.id);n.paths=n.paths.filter(p=>p.lineId!==s.id);cleanOrphans()}else if(s.kind==='path'){const p=n.paths.find(p=>p.id===s.id)??fail('path-missing');editableLine(p.lineId);n.paths=n.paths.filter(p=>p.id!==s.id);cleanOrphans()}else{editableNode(s.id);n.paths=n.paths.map(p=>{if(!p.nodeIds.includes(s.id))return p;const remaining=p.nodeIds.filter(id=>id!==s.id);const nodeIds=remaining.filter((id,i)=>i===0||id!==remaining[i-1]);for(let i=1;i<nodeIds.length;i++)if(node(nodeIds[i]).coordinates.every((c,j)=>c===node(nodeIds[i-1]).coordinates[j]))fail('duplicate-point');return {...p,nodeIds}}).filter(p=>p.nodeIds.length>=2);cleanOrphans();n.nodes=n.nodes.filter(v=>v.id!==s.id)}break}
  }
  validateGeography(n);return n
}
export type Pixel = {x:number;y:number}
export function nearestAnchor(network:GeographicNetwork, point:Pixel, project:(c:Coordinates)=>Pixel, unproject:(p:Pixel)=>Coordinates, radius=12, lineId?:string): GeoAnchor|undefined {
  const n=visibleGeography(network), nodes=new Map(n.nodes.map(v=>[v.id,v])), projected=new Map(n.nodes.map(v=>[v.id,project(v.coordinates)]));const paths=n.paths.filter(p=>!lineId||p.lineId===lineId);const allowed=lineId?new Set(paths.flatMap(p=>p.nodeIds)):null
  let best=radius**2, result:GeoAnchor|undefined
  for(const v of n.nodes){if(allowed&&!allowed.has(v.id))continue;const p=projected.get(v.id)!,d=(p.x-point.x)**2+(p.y-point.y)**2;if(d<=best){best=d;result={coordinates:[...v.coordinates],nodeId:v.id}}}
  if(result)return result
  for(const p of paths)for(let i=1;i<p.nodeIds.length;i++){const a=nodes.get(p.nodeIds[i-1])!,b=nodes.get(p.nodeIds[i])!;if(!a||!b)continue;const x=projected.get(a.id)!,y=projected.get(b.id)!,dx=y.x-x.x,dy=y.y-x.y;const denom=dx*dx+dy*dy;if(!denom)continue;const t=Math.max(0,Math.min(1,((point.x-x.x)*dx+(point.y-x.y)*dy)/denom));const q={x:x.x+t*dx,y:x.y+t*dy},d=(q.x-point.x)**2+(q.y-point.y)**2;if(d<=best){best=d;result={coordinates:unproject(q),segment:{pathId:p.id,a:a.id,b:b.id,fraction:t}}}}
  return result
}
