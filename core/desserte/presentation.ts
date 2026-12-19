import { assertSafeData } from '../import-security.ts'
import {addDefaultPeriods,copy,validateServiceProject,type ServiceProject,type ServiceStation} from './model.ts'
export type ServiceDisplayOptions={showFrequency:boolean;showPeriod:boolean;rowHeight:number;missionWidth:number;showNames:boolean;showConnections:boolean;showSummary:boolean;differentColors:boolean;summaryPosition:'bottom'|'left'|'right'}
export const defaultServiceDisplay:Readonly<ServiceDisplayOptions>=Object.freeze({showFrequency:true,showPeriod:true,rowHeight:38,missionWidth:98,showNames:true,showConnections:true,showSummary:true,differentColors:true,summaryPosition:'bottom'})
export function normalizeServiceDisplay(raw:unknown):ServiceDisplayOptions{
 const value=raw&&typeof raw==='object'?raw as Partial<ServiceDisplayOptions>:{}
 return {showPeriod:value.showPeriod!==false,showNames:value.showNames!==false,showConnections:value.showConnections!==false,showSummary:value.showSummary!==false,differentColors:value.differentColors!==false,summaryPosition:value.summaryPosition==='left'||value.summaryPosition==='right'?value.summaryPosition:'bottom',showFrequency:typeof value.showFrequency==='boolean'?value.showFrequency:defaultServiceDisplay.showFrequency,rowHeight:[30,38,46,54].includes(value.rowHeight??0)?value.rowHeight!:defaultServiceDisplay.rowHeight,missionWidth:[98,120,150].includes(value.missionWidth??0)?value.missionWidth!:defaultServiceDisplay.missionWidth}
}
export function serviceFitZoom(width:number,height:number,viewportWidth:number,viewportHeight:number,padding=36):number{
 if(![width,height,viewportWidth,viewportHeight,padding].every(Number.isFinite)||width<=0||height<=0||viewportWidth<=0||viewportHeight<=0)return 100
 return Math.max(5,Math.min(200,Math.floor(100*Math.min(Math.max(1,viewportWidth-padding)/width,Math.max(1,viewportHeight-padding)/height))))
}
export function serviceStationDetails(s:ServiceStation):Stop['$stop']{
 return {subtitle:null,placeName:null,accessible:'undefined',preventSubtitleOverlapping:false,interestPoint:false,terminus:false,closed:false,future:false,reverse:false,connections:[],...s.details,name:s.name}
}
export function setServiceStationFlag(s:ServiceStation,key:'accessible'|'future'|'closed'|'outOfFareZone'|'terminus',value:boolean|'undefined'){
 if(typeof value!=='boolean'&&(key!=='accessible'||value!=='undefined'))throw Error('Propriété d’arrêt invalide')
 const details=serviceStationDetails(s);if(key==='accessible')details.accessible=value;else if(typeof value==='boolean')details[key]=value;s.details=details
}

/** Keep the file schema compatible with R9 and older Desserte files. */
export function serializeServiceProject(project:ServiceProject,display:ServiceDisplayOptions){
 return JSON.stringify({format:'clu-desserte',schema:1,project:validateServiceProject(project),display:normalizeServiceDisplay(display)},null,2)
}
export function restoreServiceProject(raw:unknown){
 assertSafeData(raw)
 const file=raw as {format?:string;schema?:number;project:ServiceProject;display?:unknown}
 if(!file||file.format!=='clu-desserte'||file.schema!==1)throw Error('Fichier de desserte incompatible.')
 const project=validateServiceProject(copy(file.project));addDefaultPeriods(project)
 return {project,display:normalizeServiceDisplay(file.display)}
}
export function servicePngDimensions(width:number,height:number,requested:number){
 if(!Number.isFinite(width)||!Number.isFinite(height)||width<=0||height<=0||![1,2,3,4].includes(requested))throw Error('Dimensions PNG invalides.')
 // Conservative canvas limits for browser compatibility, especially Safari.
 const scale=Math.min(requested,8192/Math.max(width,height),Math.sqrt(16000000/(width*height)))
 if(scale<0.5)throw Error('Ce tableau est très grand. Utilise le SVG pour garder toute la qualité.')
 return {width:Math.max(1,Math.floor(width*scale)),height:Math.max(1,Math.floor(height*scale)),scale,limited:scale<requested}
}
