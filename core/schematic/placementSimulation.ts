import { findNativeSlot, placeNativeOnFreeBranch, branchContent, type NativeElement } from './nativeBranch.ts'
export type PlacementIntent = {kind:'classic'|'free'|'section'|'loop';ownerId:string;index:number;fraction?:number;loopSide?:'mainStops'|'stops';item:NativeElement}
export const copyPlacement = <T>(value:T):T => JSON.parse(JSON.stringify(value))
export function placementKey(intent:PlacementIntent) { return [intent.kind,intent.ownerId,intent.index,intent.fraction??'',intent.loopSide??'',intent.item.id].join(':') }
export function simulateRailPlacement(topology:LineSection[],intent:PlacementIntent,id:()=>string):boolean {
 if(intent.kind==='section'||findNativeSlot(topology,intent.item.id))return false
 const item=copyPlacement(intent.item)
 if(intent.kind==='loop'){
  if(!('$stop' in item)||!Number.isInteger(intent.index)||!['mainStops','stops'].includes(intent.loopSide??''))return false
  const slot=findNativeSlot(topology,intent.ownerId),loop=slot?.items[slot.index];if(!loop||!('$oneWayLoop' in loop))return false
  const data=loop.$oneWayLoop,side=intent.loopSide!;
  // Restore the previous mono-stop format without dropping that station.
  if(!Array.isArray(data.stops))data.stops=data.stop?[data.stop]:[];
  delete data.stop;const items=data[side]??(data[side]=[]);
  items.splice(Math.max(0,Math.min(items.length,intent.index)),0,item);return true
 }
 if(intent.kind==='free')return placeNativeOnFreeBranch(topology,intent.ownerId,item,intent.fraction??0,id)
 const slot=findNativeSlot(topology,intent.ownerId),branch=slot?.items[slot.index];if(!branch||!('$branch' in branch)||branch.$branch.freePath||!branchContent(item))return false
 const elements=branch.$branch.elements;elements.splice(Math.max(0,Math.min(elements.length,intent.index)),0,item);return true
}
/** Rendering may add non-enumerable runtime aliases; only persist the model. */
export function canCommitPlacement(base:string,current:LineSection[],result:LineSection[],itemId:string):boolean {
 return base===JSON.stringify(current)&&!!findNativeSlot(result,itemId)
}

/** Rail placement is a model operation, not a render transaction. Resolve the
 * release target against the live topology and never depend on a preview token.
 * Return an independent topology so a rejected drop leaves the project intact. */
export function railTopologyForDrop(current:LineSection[],intent:PlacementIntent,id:()=>string):LineSection[]|null {
 if(intent.kind==='section')return null
 if(intent.kind==='classic'&&!Number.isInteger(intent.index))return null
 if(intent.kind==='free'&&!Number.isFinite(intent.fraction))return null
 const next=copyPlacement(current)
 return simulateRailPlacement(next,intent,id)?next:null
}

export function stopTopologyForDrop(current:LineSection[],intent:PlacementIntent,id:()=>string):LineSection[]|null {
 return '$stop' in intent.item ? railTopologyForDrop(current,intent,id) : null
}
