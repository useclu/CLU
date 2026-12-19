export const islandDocks=['top','bottom','top-left','top-right','bottom-left','bottom-right','free'] as const
export type IslandDock=typeof islandDocks[number]
export function normalizeIslandDock(value:unknown):IslandDock {if(value==='left')return 'top-left';if(value==='right')return 'top-right';return islandDocks.includes(value as IslandDock)?value as IslandDock:'top'}
export function clampIslandPosition(value:unknown,fallback=50){return typeof value==='number'&&Number.isFinite(value)?Math.min(100,Math.max(0,value)):fallback}
export function moveIsland(start:number,delta:number,available:number){return available>0?clampIslandPosition(start+delta/available*100):start}
export type Preferences={theme:'light'|'dark'|'system';left:boolean;right:boolean;leftWidth:number;rightWidth:number;swap:boolean;grid:boolean;magnet:boolean;glass:boolean;fileDock:"top"|"left"|"right"|"bottom";toolDock:"left"|"right"|"bottom"|"top";islandDock:IslandDock;islandX:number;islandY:number;accent:string;accentEffect:"gradient"|"solid";toolOrder:string[];geoToolOrder:string[];serviceToolOrder:string[];labels:"both"|"icons"|"text";glassLevel:number}
export const creationTools=[['BRANCH','Branche'],['FORK','Fourche'],['PARALLEL_BRANCHES','Branches parallèles'],['LOOP','Demi-tour'],['ONE_WAY_LOOP','Boucle sens unique'],['FREE_DRAW','Tracé libre'],['STOP','Arrêt'],['AREA_SEPARATOR','Séparateur'],['ANNOTATION','Annotation'],['TRASH','Supprimer']] as const
export const geographicToolbarTools=[{id:'select',icon:'select',fr:'Sélection',en:'Select'},{id:'draw',icon:'line',fr:'Tracer',en:'Draw'},{id:'branch',icon:'branch',fr:'Branche',en:'Branch'},{id:'delete',icon:'trash',fr:'Supprimer',en:'Delete'},{id:'center',icon:'fit',fr:'Centrer',en:'Center'}] as const
export const serviceToolbarTools=[{id:'select',icon:'select',fr:'Sélection',en:'Select'},{id:'stop',icon:'station',fr:'Arrêt',en:'Station'},{id:'delete',icon:'trash',fr:'Supprimer',en:'Delete'},{id:'center',icon:'fit',fr:'Centrer',en:'Center'}] as const
export function normalizeEditorToolOrder(value:unknown,tools:readonly {id:string}[]):string[]{
 const valid=tools.map(t=>t.id);return [...new Set([...(Array.isArray(value)?value.filter(v=>valid.includes(v)):[]),...valid])]
}
export function orderedEditorTools<T extends {id:string}>(tools:readonly T[],value:unknown):T[]{
 return normalizeEditorToolOrder(value,tools).map(id=>tools.find(t=>t.id===id)!)
}
export const accentThemes=[['Océan','#539cef'],['Rubis','#ef626f'],['Émeraude','#30c99a'],['Violet','#a788f9'],['Ambre','#f5b84f'],['Rose','#ec79b9'],['Cyan','#39bfd7'],['Argent','#a8b6c8']] as const
export function normalizeToolOrder(value:unknown){const valid=creationTools.map(t=>t[0] as string);return [...new Set([...(Array.isArray(value)?value.filter(v=>valid.includes(v)):[]),...valid])]}
export const defaults:Preferences={theme:'system',left:true,right:true,leftWidth:200,rightWidth:236,swap:false,grid:true,magnet:false,glass:true,fileDock:"top",toolDock:"left",islandDock:"top",islandX:50,islandY:0,accent:"#539cef",accentEffect:"gradient",toolOrder:normalizeToolOrder(null),geoToolOrder:normalizeEditorToolOrder(null,geographicToolbarTools),serviceToolOrder:normalizeEditorToolOrder(null,serviceToolbarTools),labels:"both",glassLevel:80}
export function normalizePreferences(value:unknown):Preferences {const p=(value&&typeof value==='object'?value:{}) as Partial<Preferences>;const width=(v:unknown,f:number)=>typeof v==='number'&&Number.isFinite(v)?Math.min(420,Math.max(180,v)):f;return {theme:p.theme==='light'||p.theme==='dark'?p.theme:'system',left:typeof p.left==='boolean'?p.left:true,right:typeof p.right==='boolean'?p.right:true,leftWidth:width(p.leftWidth,200),rightWidth:width(p.rightWidth,236),swap:p.swap===true,grid:p.grid!==false,magnet:p.magnet===true,glass:p.glass!==false,fileDock:p.fileDock==="left"||p.fileDock==="right"||p.fileDock==="bottom"?p.fileDock:"top",toolDock:p.toolDock==="right"||p.toolDock==="bottom"||p.toolDock==="top"?p.toolDock:"left",islandDock:normalizeIslandDock(p.islandDock),islandX:clampIslandPosition(p.islandX),islandY:clampIslandPosition(p.islandY,0),accentEffect:p.accentEffect==="solid"?"solid":"gradient",accent:typeof p.accent==="string"&&/^#[0-9a-f]{6}$/i.test(p.accent)?p.accent:defaults.accent,toolOrder:normalizeToolOrder(p.toolOrder),geoToolOrder:normalizeEditorToolOrder(p.geoToolOrder,geographicToolbarTools),serviceToolOrder:normalizeEditorToolOrder(p.serviceToolOrder,serviceToolbarTools),labels:p.labels==="icons"||p.labels==="text"?p.labels:"both",glassLevel:typeof p.glassLevel==="number"&&Number.isFinite(p.glassLevel)?Math.max(0,Math.min(100,p.glassLevel)):80}}
export function readPreferences(){try{return normalizePreferences(JSON.parse(localStorage.getItem('clu.workspace.preferences')||'null'))}catch{return {...defaults}}}
export function writePreferences(p:Preferences){try{localStorage.setItem('clu.workspace.preferences',JSON.stringify(p))}catch{}}

export type InterfaceMode='schematic'|'geographic'|'service'
const modePreferenceKey=(mode:InterfaceMode)=>mode==='schematic'?'clu.workspace.preferences':`clu.workspace.preferences.${mode}`
export function readModePreferences(mode:InterfaceMode):Preferences {try{const raw=localStorage.getItem(modePreferenceKey(mode));return raw?normalizePreferences(JSON.parse(raw)):readPreferences()}catch{return readPreferences()}}
export function writeModePreferences(mode:InterfaceMode,p:Preferences){try{localStorage.setItem(modePreferenceKey(mode),JSON.stringify(p))}catch{}}
export function readModeNav<T extends string>(mode:InterfaceMode,fallback:readonly T[]):T[]{try{const raw=JSON.parse(localStorage.getItem(`clu.workspace.nav.${mode}`)||'null');if(Array.isArray(raw)){if(raw.join(',')==='file,tools,edit,undo,redo,profile,community,customize,settings')return [...fallback];const result:T[]=[];for(const id of raw)if(fallback.includes(id)&&!result.includes(id))result.push(id);for(const id of fallback)if(!result.includes(id))result.push(id);return result}}catch{}return [...fallback]}
export function writeModeNav(mode:InterfaceMode,nav:readonly string[]){try{localStorage.setItem(`clu.workspace.nav.${mode}`,JSON.stringify(nav))}catch{}}

// The editing menu is contextual; the primary bar contains only actual buttons.
export const defaultToolbar=['file','tools','display','community','undo','redo','schematic','geographic','service','preview','customize','settings'] as const
export type ToolbarId=typeof defaultToolbar[number]
export function normalizeToolbar(value:unknown):ToolbarId[]{
  if(!Array.isArray(value))return [...defaultToolbar]
  const valid=value.filter((id):id is ToolbarId=>defaultToolbar.includes(id))
  if(!valid.some(id=>['schematic','geographic','service'].includes(id))){
    // Earlier builds always fixed the mode buttons and history; retain the old File/Tools order.
    const legacy=valid.filter(id=>id==='file'||id==='tools')
    return [...new Set([...legacy,...defaultToolbar])]
  }
  return [...new Set([...valid,...defaultToolbar])]
}
export function readModeToolbar(mode:InterfaceMode,fallback:readonly string[]=defaultToolbar){
  try{return normalizeToolbar(JSON.parse(localStorage.getItem(`clu.workspace.nav.${mode}`)||'null')??fallback)}catch{return normalizeToolbar(fallback)}
}
export function visibleToolbar(order:readonly ToolbarId[],mode:InterfaceMode){
  return order.filter(id=>id==='display'?mode==='service':id==='tools'||id==='preview'?mode==='schematic':true)
}
export function toolbarRuns(ids:readonly ToolbarId[]){
  const runs:{kind:'mode'|'history'|'plain';ids:ToolbarId[]}[]=[]
  for(const id of ids){const kind=['schematic','geographic','service','preview'].includes(id)?'mode':id==='undo'||id==='redo'?'history':'plain';const last=runs.at(-1);if(last?.kind===kind)last.ids.push(id);else runs.push({kind,ids:[id]})}
  return runs
}

// The default left/center/right slot boundaries are stable, even after a
// reorder. Only the contents of the slots change; no toolbar switches to a
// different layout just because a preference has been customized.
export function toolbarZones(order:readonly ToolbarId[],mode:InterfaceMode){
  const visible=visibleToolbar(order,mode),leftSlots=visibleToolbar(defaultToolbar,mode).indexOf('undo')
  return [visible.slice(0,leftSlots),visible.slice(leftSlots,leftSlots+2),visible.slice(leftSlots+2)]
}
export function islandDockOrigin(dock:IslandDock){
  return {x:dock.endsWith('-left')?0:dock.endsWith('-right')?100:50,y:dock.startsWith('bottom')?100:0}
}
