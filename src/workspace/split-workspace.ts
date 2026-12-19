/** Ordered visible pair. A duplicate choice swaps the two slots rather than
 * mounting the same session twice. No project data is changed here. */
export function chooseSplitSlot(open:readonly string[],pair:readonly string[],slot:0|1,id:string):string[]{
 if(pair.length!==2||!open.includes(id)||pair[slot]===id)return [...pair]
 const next=[...pair];const other=slot===0?1:0
 if(next[other]===id)next[other]=next[slot]
 next[slot]=id;return next
}
export function splitRatioAt(y:number,top:number,height:number):number|null{
 if(!Number.isFinite(y)||!Number.isFinite(top)||!Number.isFinite(height)||height<=0)return null
 return Math.max(25,Math.min(75,(y-top)/height*100))
}
export function splitTargets(pair:readonly string[],active:string,split:boolean,scope:'both'|'top'|'bottom'):string[]{
 if(!split||pair.length!==2)return [active]
 return scope==='both'?[...pair]:[pair[scope==='top'?0:1]]
}
