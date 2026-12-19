import { placeBranchElement, type FreePath } from './freePath.ts'
export type NativeTool = 'BRANCH' | 'FORK' | 'PARALLEL_BRANCHES' | 'LOOP' | 'ONE_WAY_LOOP' | 'STOP' | 'SPACER' | 'AREA_SEPARATOR'
export type NativeElement = LineElement | BranchElement
export function createNativeBranch(id:()=>string, geometry?:FreePath):Branch {
  return {id:id(),$branch:{elementSpacing:0,marginLeft:0,marginRight:0,invertedElements:false,elements:[],...(geometry?{freePath:geometry}:{})}}
}
export function createNativeSection(id:()=>string,levelOffset=0,elements:LineElement[]=[createNativeBranch(id)]):LineSection {
  return {id:id(),$lineSection:{levelOffset,elements}}
}
export function createNativeElement(type:NativeTool,id:()=>string,labels={city:'Ville',zone:'Zone 1'}):NativeElement {
  switch(type){
    case 'BRANCH':return createNativeBranch(id)
    case 'FORK':return {id:id(),$fork:{toward:'RIGHT',originOffset:0,linksOffset:[1,-1],offsetMultiplier:1,lineId:'primary'}}
    case 'PARALLEL_BRANCHES':return {id:id(),$parallelBranches:{alignement:'FLUID',sections:[createNativeSection(id,1),createNativeSection(id,-1)]}}
    case 'LOOP':return {id:id(),$loop:{toward:'LEFT',linksOffsets:[1,-1]}}
    case 'ONE_WAY_LOOP':return {id:id(),$oneWayLoop:{size:6,direction:'RIGHT',position:'TOP'}}
    case 'STOP':return {id:id(),$stop:{name:'',subtitle:'',placeName:'',accessible:'undefined',reverse:false,interestPoint:false,preventSubtitleOverlapping:true,terminus:false,closed:false,future:false,spacingAfter:0,outOfFareZone:false,connections:[],nameStyle:{bold:true,italic:false,underline:false,color:null,image:null,imageSize:1}}}
    case 'SPACER':return {id:id(),$spacer:{size:5}}
    case 'AREA_SEPARATOR':return {id:id(),$areaSeparator:{cityName:labels.city,zoneName:labels.zone,autoSpacing:true,spacing:3,height:10,busCityBoundary:true,busZoneBoundary:true}}
  }
}
export function branchContent(e:NativeElement): e is BranchElement {return '$stop' in e||'$spacer' in e||'$areaSeparator' in e||'$oneWayLoop' in e}
export function nativeElementType(e:NativeElement):NativeTool {
 if('$branch' in e)return 'BRANCH';if('$fork' in e)return 'FORK';if('$parallelBranches' in e)return 'PARALLEL_BRANCHES';if('$loop' in e)return 'LOOP';if('$oneWayLoop' in e)return 'ONE_WAY_LOOP';if('$areaSeparator' in e)return 'AREA_SEPARATOR';if('$spacer' in e)return 'SPACER';return 'STOP'
}
/** An attached section contains the same native objects as a horizontal section. Geometry only describes where it is placed. */
export function attachNativeSection(branch:Branch,element:LineElement,fraction:number,id:()=>string):LineSection {
 const section=createNativeSection(id,0,[element]);section.$lineSection.anchorFraction=Math.max(0,Math.min(1,fraction));(branch.$branch.sections??=[]).push(section);return section
}
/** Recursively find native elements in any section, including attached sections. */
export function findNativeSlot(value:unknown,id:string):{items:NativeElement[];index:number}|undefined {
 const seen=new Set<object>();function walk(v:unknown):{items:NativeElement[];index:number}|undefined{if(!v||typeof v!=='object'||seen.has(v))return;seen.add(v);if(Array.isArray(v)){const i=v.findIndex(e=>e&&e.id===id&&['$branch','$fork','$parallelBranches','$loop','$verticalSegment','$annotation','$stop','$spacer','$oneWayLoop','$areaSeparator'].some(k=>k in e));if(i>=0)return {items:v,index:i};for(const child of v){const a=walk(child);if(a)return a}}else for(const [k,child] of Object.entries(v))if(k!=='$stop'&&k!=='freePath'){const a=walk(child);if(a)return a}}return walk(value)
}
export function subtreeIds(v:unknown):Set<string>{const result=new Set<string>();function walk(x:unknown){if(!x||typeof x!=='object')return;if(Array.isArray(x)){x.forEach(walk);return}const o=x as Record<string,unknown>;if(typeof o.id==='string')result.add(o.id);for(const [k,c] of Object.entries(o))if(k!=='freePath'&&k!=='$stop')walk(c)}walk(v);return result}
export function removeEmptyAttachedSections(value:unknown){if(!value||typeof value!=='object')return;if(Array.isArray(value)){value.forEach(removeEmptyAttachedSections);return}const o=value as Record<string,any>;if(o.$branch?.sections?.some((s:LineSection)=>!s.$lineSection.elements.length))o.$branch.sections=o.$branch.sections.filter((s:LineSection)=>s.$lineSection.elements.length>0);for(const [k,c] of Object.entries(o))if(k!=='freePath'&&k!=='$stop')removeEmptyAttachedSections(c)}

/** Commit the exact native object onto a selected drawn rail. No DOM event required. */
export function placeNativeOnFreeBranch(topology:unknown,branchId:string,item:NativeElement,fraction:number,id:()=>string):boolean {
 const slot=findNativeSlot(topology,branchId),branch=slot?.items[slot.index];if(!branch||!('$branch' in branch)||!branch.$branch.freePath||findNativeSlot(topology,item.id))return false
 if(branchContent(item)){const elements=branch.$branch.elements,previous=elements.map(e=>e.id);elements.push(item);placeBranchElement(branch.$branch.freePath,elements,item.id,fraction,previous)}else attachNativeSection(branch,item as LineElement,fraction,id)
 return true
}
