import { geographicStationFeatures, geographicServedLines, validateGeography, type GeographicNetwork } from './model.ts'

/** Rendering only: no topology or stored properties are changed. Intermediate geometry points
 * inherit the style of their bounding stations, as in the schematic representation. */
export function geographicDisplayFeatures(network: GeographicNetwork, served?:ReturnType<typeof geographicServedLines>) {
  validateGeography(network)
  const nodes=new Map(network.nodes.map(n=>[n.id,n]))
  const lines=new Map(network.lines.map(l=>[l.id,l]))
  const key=(a:number[],b:number[])=>{const aa=a.join(','),bb=b.join(',');return aa<bb?`${aa}|${bb}`:`${bb}|${aa}`}
  const tracks=new Map<string,Set<string>>()
  const endpoints=new Map<string,[string,string]>()
  for(const path of network.paths)for(let i=1;i<path.nodeIds.length;i++){
    const k=key(nodes.get(path.nodeIds[i-1])!.coordinates,nodes.get(path.nodeIds[i])!.coordinates)
    if(!tracks.has(k))tracks.set(k,new Set());tracks.get(k)!.add(path.lineId)
    endpoints.set(k,[nodes.get(path.nodeIds[i-1])!.coordinates.join(','),nodes.get(path.nodeIds[i])!.coordinates.join(',')].sort() as [string,string])
  }
  // A shared corridor keeps the same ordering around curves, even when the
  // coordinate sort order reverses. Each junction ends a chain.
  const groups=new Map<string,string[]>(), direction=new Map<string,string>()
  for(const [k,ids] of tracks){if(ids.size<2)continue;const g=JSON.stringify([...ids].sort());if(!groups.has(g))groups.set(g,[]);groups.get(g)!.push(k)}
  for(const edges of groups.values()){
    const adjacent=new Map<string,string[]>()
    for(const edge of edges)for(const point of endpoints.get(edge)!){if(!adjacent.has(point))adjacent.set(point,[]);adjacent.get(point)!.push(edge)}
    const walk=(first:string,at:string)=>{let edge=first,point=at;while(!direction.has(edge)){direction.set(edge,point);const [a,b]=endpoints.get(edge)!;point=point===a?b:a;const next=adjacent.get(point)!;if(next.length!==2)break;edge=next.find(k=>k!==edge)!}}
    for(const [point,edges] of [...adjacent].sort(([a],[b])=>a.localeCompare(b)))if(edges.length!==2)for(const edge of [...edges].sort())if(!direction.has(edge))walk(edge,point)
    for(const edge of [...edges].sort())if(!direction.has(edge))walk(edge,endpoints.get(edge)![0])
  }
  const emitted=new Set<string>()
  const features=network.paths.flatMap(path=>{
    const line=lines.get(path.lineId)!
    const list=path.nodeIds.map(id=>nodes.get(id)!)
    const previous: (typeof list[number]|undefined)[]=[]
    const following: (typeof list[number]|undefined)[]=[]
    let station: typeof list[number]|undefined
    for(let i=0;i<list.length;i++){if(list[i].station)station=list[i];previous[i]=station}
    station=undefined
    for(let i=list.length-1;i>=0;i--){if(list[i].station)station=list[i];following[i]=station}
    const result:{type:'Feature';id:string;geometry:{type:'LineString';coordinates:number[][]};properties:{kind:string;lineId:string;color:string;width:number;name:string;dashed:boolean;offset:number}}[]=[]
    for(let i=0;i<list.length-1;i++){
      const a=previous[i]?.station?.details,b=following[i+1]?.station?.details
      const off=!!a?.offLine||!!b?.offLine
      const dashed=off?!!a?.offLine&&!!b?.offLine:!!a?.future||!!b?.future
      const color=off?'#9097a2':line.color
      const start=list[i].coordinates,end=list[i+1].coordinates,k=key(start,end)
      const shared=[...tracks.get(k)!].sort(), dedup=JSON.stringify([k,line.id])
      if(emitted.has(dedup))continue
      emitted.add(dedup)
      const widths=shared.map(id=>(lines.get(id)?.width??5)+2)
      const j=shared.indexOf(line.id), total=widths.reduce((a,b)=>a+b,0)
      const offset=(widths.slice(0,j).reduce((a,b)=>a+b,0)+widths[j]/2-total/2)*(start.join(',')===(direction.get(k)??endpoints.get(k)![0])?1:-1)
      const last=result.at(-1)
      if(last&&last.properties.color===color&&last.properties.dashed===dashed&&last.properties.offset===offset&&last.geometry.coordinates.at(-1)?.every((v,j)=>v===start[j])){last.geometry.coordinates.push([...list[i+1].coordinates]);continue}
      result.push({type:'Feature',id:`${path.id}:${i}`,geometry:{type:'LineString',coordinates:[[...list[i].coordinates],[...list[i+1].coordinates]]},properties:{kind:'path',lineId:line.id,color,width:line.width??5,name:line.name,dashed,offset}})
    }
    return result
  })
  return {type:'FeatureCollection' as const,features:[...features,...geographicStationFeatures(network,served)]}
}
