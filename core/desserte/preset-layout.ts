import type {ServiceLine} from './model.ts'

/** A preset is representable when its routes consist of disjoint incoming arms,
 * a single contiguous shared trunk and disjoint outgoing arms. No invented
 * connections or duplicate stations: each end can have at most two arms. */
export type PresetLayoutPlan={upper:string[][];trunk:string[];lower:string[][]}
export function planServicePreset(line:ServiceLine):PresetLayoutPlan|null {
 const stations=new Set(line.stations.map(s=>s.id))
 const paths=line.routes.map(r=>r.stationIds).filter(ids=>ids.length)
 if(!paths.length||!stations.size||paths.some(ids=>new Set(ids).size!==ids.length||ids.some(id=>!stations.has(id))))return null
 const trunk=paths[0].filter(id=>paths.every(ids=>ids.includes(id)))
 if(!trunk.length)return null
 const upper:string[][]=[],lower:string[][]=[]
 const addArm=(arms:string[][],ids:string[])=>{if(ids.length&&!arms.some(a=>a.length===ids.length&&a.every((id,i)=>id===ids[i])))arms.push(ids)}
 for(const path of paths){
  const start=path.indexOf(trunk[0])
  if(start<0||!trunk.every((id,i)=>path[start+i]===id))return null
  addArm(upper,path.slice(0,start))
  addArm(lower,path.slice(start+trunk.length))
 }
 if(upper.length>2||lower.length>2)return null
 const all=[...upper.flat(),...trunk,...lower.flat()]
 // In particular, refuse nested forks or routes that split and rejoin.
 if(all.length!==stations.size||new Set(all).size!==all.length||all.some(id=>!stations.has(id)))return null
 return {upper,trunk,lower}
}

/** Parallel arms share horizontal rows, without sharing station identities.
 * Both start at the same row. A single blank strip separates the upper fork
 * from the common trunk; lower arms start directly after the last trunk stop.
 * The first source route defines the right-hand main arm. */
export function layoutServicePreset(line:ServiceLine,assignRouteSides=true):boolean {
 const plan=planServicePreset(line);if(!plan)return false
 const cells=new Map<string,{row:number;side:'left'|'right'}>()
 const add=(ids:string[]|undefined,side:'left'|'right',start:number)=>{for(const [i,id] of (ids??[]).entries())cells.set(id,{row:start+i,side})}
 const upperLength=Math.max(0,...plan.upper.map(a=>a.length))
 add(plan.upper[0],'right',0);add(plan.upper[1],'left',0)
 const trunkStart=upperLength+(plan.upper.length===2?1:0)
 add(plan.trunk,'right',trunkStart)
 const lowerStart=trunkStart+plan.trunk.length
 add(plan.lower[0],'right',lowerStart);add(plan.lower[1],'left',lowerStart)
 for(const s of line.stations){const cell=cells.get(s.id)!;s.displayRow=cell.row;s.displaySide=cell.side}
 if(assignRouteSides)for(const r of line.routes)r.side=r.stationIds.some(id=>cells.get(id)?.side==='left')?'left':'right'
 line.displayOrder=[...cells.keys()].sort((a,b)=>cells.get(a)!.row-cells.get(b)!.row||Number(cells.get(a)!.side==='right')-Number(cells.get(b)!.side==='right'))
 return true
}
