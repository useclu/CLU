import type {ServiceLine,ServiceStation} from './model.ts'

/**
 * Assign a two-column grid to a fresh imported snapshot, not to a user's
 * existing service table. Shared station IDs are never duplicated. A row can
 * contain two stations only if neither has to precede the other.
 */
export function layoutImportedServiceLine(line:ServiceLine):boolean {
 const stations=new Map(line.stations.map(s=>[s.id,s]))
 const paths=[...line.routes].sort((a,b)=>b.stationIds.length-a.stationIds.length)
 const sides=new Map<string,'left'|'right'>(), ranks=new Map<string,number>()
 const successors=new Map<string,Set<string>>(),predecessors=new Map<string,Set<string>>(),incoming=new Map<string,number>()
 for(const id of stations.keys()){successors.set(id,new Set());predecessors.set(id,new Set());incoming.set(id,0)}
 for(const path of paths)for(let i=1;i<path.stationIds.length;i++){
  const a=path.stationIds[i-1],b=path.stationIds[i],out=successors.get(a)
  if(!out||!incoming.has(b)||a===b||out.has(b))continue
  out.add(b);predecessors.get(b)!.add(a);incoming.set(b,incoming.get(b)!+1)
 }
 let nextRank=0
 const counts={left:0,right:0}
 for(const [i,path] of paths.entries()){
  let left=0,right=0
  for(let pos=0;pos<path.stationIds.length;){
   if(sides.has(path.stationIds[pos])){pos++;continue}
   const start=pos
   while(pos<path.stationIds.length&&!sides.has(path.stationIds[pos]))pos++
   // A fresh branch should oppose a previously assigned alternative at its
   // split or merge, even when another fork occurs much later on this route.
   const before=path.stationIds[start-1],after=path.stationIds[pos]
   const neighbors=new Set([...(successors.get(before)??[]),...(predecessors.get(after)??[])])
   const votes={left:0,right:0}
   for(const id of neighbors){const side=sides.get(id);if(side)votes[side]++}
   const side:'left'|'right'=i===0?'left':votes.left!==votes.right?votes.left>votes.right?'right':'left':counts.left>counts.right?'right':'left'
   for(const id of path.stationIds.slice(start,pos)){
    if(!stations.has(id))continue
    sides.set(id,side);ranks.set(id,nextRank++);counts[side]++;if(side==='left')left++;else right++
   }
  }
  path.side=right>left?'right':'left'
 }
 for(const id of stations.keys())if(!sides.has(id)){sides.set(id,'left');ranks.set(id,nextRank++)}
 const ready:{left:string[];right:string[]}={left:[],right:[]}
 const pending=new Set(stations.keys())
 const enqueue=(id:string)=>{ready[sides.get(id)!].push(id)}
 for(const [id,count] of incoming)if(!count)enqueue(id)
 const order:string[]=[]
 const rank=(a:string,b:string)=>ranks.get(a)!-ranks.get(b)!
 let row=0
 function place(id:string,side:'left'|'right'){
  const s=stations.get(id) as ServiceStation;s.displayRow=row;s.displaySide=side;order.push(id);pending.delete(id)
 }
 const previous:{left?:string;right?:string}={}
 function take(side:'left'|'right'){
  const items=ready[side],last=previous[side],next=last?successors.get(last):undefined
  items.sort((a,b)=>Number(!next?.has(a))-Number(!next?.has(b))||rank(a,b))
  const id=items.shift();if(id)previous[side]=id
  return id
 }
 while(ready.left.length||ready.right.length){
  const ids=[take('left'),take('right')]
  ids.forEach((id,i)=>{if(id)place(id,i===0?'left':'right')})
  for(const id of ids)if(id)for(const child of successors.get(id)!){const n=incoming.get(child)!-1;incoming.set(child,n);if(n===0)enqueue(child)}
  row++
 }
 const acyclic=pending.size===0
 // Opposite directions or loops may make a total topological order impossible.
 // Fall back to a stable, collision-free primary-route order; retain the paths.
 if(!acyclic){
  order.length=0;row=0
  for(const id of [...stations.keys()].sort(rank)){place(id,sides.get(id)!);row++}
  line.importNote='Certains itinéraires se croisent ou se parcourent en sens opposés. Vérifie leur ordre visuel avant de créer tes missions.'
 }
 line.displayOrder=order
 return acyclic
}
