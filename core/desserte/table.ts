import {missionPath,displayStationSides,displayedStationIds,visualMissionFrequency,type ServiceLine} from './model.ts'
/** Only compute the station list when no mission matrix is needed. */
export function serviceStations(l:ServiceLine,sides?:ReadonlyMap<string,'left'|'right'>){
 const byId=new Map(l.stations.map(s=>[s.id,s]));return displayedStationIds(l,sides).map(id=>byId.get(id)!).filter(Boolean)
}
export function serviceTable(l:ServiceLine,periodId:string,visualPeriod=false){
 const sides=displayStationSides(l),stations=serviceStations(l,sides);
 const missions=l.missions.map(m=>({id:m.id,code:m.code,color:m.color??l.color,hideName:m.hideName??false,originId:m.originId,destinationId:m.destinationId,direction:m.direction,frequency:visualPeriod?visualMissionFrequency(m,periodId):m.frequencies[periodId]??0,path:missionPath(l,m),served:new Set(m.servedIds)}))
 // Keep the first occurrence, exactly like indexOf, even for legacy repeated IDs.
 const positions=missions.map(m=>{const index=new Map<string,number>();m.path.forEach((id,i)=>{if(!index.has(id))index.set(id,i)});return index})
 return {stations,missions,rows:stations.map((station,row)=>({station,row:station.displayRow??row,side:sides.get(station.id)??'left',cells:missions.map((m,j)=>{const i=positions[j].get(station.id)??-1;return {missionId:m.id,status:i<0?'outside':i===0||i===m.path.length-1?'terminus':m.served.has(station.id)?'served':'passed',frequency:i>=0&&m.served.has(station.id)?m.frequency:0}})}))}
}
