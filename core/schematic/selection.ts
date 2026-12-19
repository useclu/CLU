/** Only reorder direct siblings that are ordinary stops. Other graph elements are not moved implicitly. */
export function reorderStops(items:any[],ids:readonly string[],before:string):boolean {
 const selected=new Set(ids);if(!selected.size||selected.has(before))return false
 const target=items.findIndex(v=>v.id===before&&v.$stop);if(target<0)return false
 const moving=items.filter(v=>selected.has(v.id)&&v.$stop)
 if(moving.length!==selected.size)return false
 const positions=[target,...moving.map(v=>items.indexOf(v))]
 if(items.slice(Math.min(...positions),Math.max(...positions)+1).some(v=>!v.$stop))return false
 const rest=items.filter(v=>!selected.has(v.id));rest.splice(rest.findIndex(v=>v.id===before),0,...moving);items.splice(0,items.length,...rest);return true
}
export function selectionAfterClick(order:string[],selected:string[],anchor:string|null,id:string,modifier:{shiftKey?:boolean;ctrlKey?:boolean;metaKey?:boolean}):string[]{
 if(modifier.shiftKey&&anchor&&order.includes(anchor)&&order.includes(id)){const a=order.indexOf(anchor),b=order.indexOf(id);return order.slice(Math.min(a,b),Math.max(a,b)+1)}
 if(modifier.ctrlKey||modifier.metaKey)return selected.includes(id)?selected.filter(x=>x!==id):[...selected,id]
 return [id]
}
/** Shift a station by changing both adjacent gaps, preserving their combined length. */
export function shiftedStopGaps(before:number,after:number,delta:number):[number,number]{
 const d=Math.max(-100-before,after-100,Math.min(100-before,after+100,delta));return [before+d,after-d]
}

/** Keep ordinary stop instances independent, even after importing or duplicating a malformed topology. */
export function ensureIndependentStops(topology:unknown):number {
 const ids=new Set<string>(), bodies=new Set<object>(), visited=new Set<object>();let repaired=0
 function walk(value:unknown){
  if(!value||typeof value!=='object'||visited.has(value))return;visited.add(value)
  if(Array.isArray(value)){
   for(let i=0;i<value.length;i++){
    const item=value[i];if(item&&typeof item==='object'&&item.$stop&&typeof item.$stop==='object'){
     const repeatedId=typeof item.id!=='string'||!item.id||ids.has(item.id), repeatedBody=bodies.has(item.$stop)
     if(repeatedId||repeatedBody){const next=JSON.parse(JSON.stringify(item));if(repeatedId)next.id=crypto.randomUUID();value[i]=next;ids.add(next.id);bodies.add(value[i].$stop);repaired++}
     else {ids.add(item.id);bodies.add(item.$stop)}
    }else walk(item)
   }
  }else for(const [key,child] of Object.entries(value)){if(key!=='$stop')walk(child)}
 }
 walk(topology);return repaired
}
/** Relative position represented by the two adjacent spacing adjustments. */
export function stopPositionOffset(before:number,after:number):number{return Math.max(-1,Math.min(1,(before-after)/24))}

/** Keep the handle within its visible range without snapping a legacy out-of-range gap. */
export function boundedPositionDelta(before:number,after:number,delta:number):number{const difference=before-after;return Math.max(Math.min(0,(-24-difference)/2),Math.min(Math.max(0,(24-difference)/2),delta))}

/** Label anchors match the SVG track; shrink adjacent labels before they can overlap. */
export function stopPositionLabels(offset:number, names:readonly (string | undefined | null)[]) {
 const left=50/480*100, right=430/480*100
 const center=(240+Math.max(-136,Math.min(136,Number.isFinite(offset)?offset:0)))/480*100
 const xs=[left,center,right]
 return xs.map((x,i)=>{
  const previous=i===0?Infinity:x-xs[i-1]
  const next=i===2?Infinity:xs[i+1]-x
  const width=Math.min(34,2*Math.min(x,100-x),previous-2,next-2)
  return {name:names[i]?.trim()||'',left:x,width:Math.max(0,width)}
 })
}
