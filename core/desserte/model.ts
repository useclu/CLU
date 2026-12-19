/** Independent commercial service model. A route is an ordered list of station IDs;
 * legacy missions cover one route; automatic missions may span any stops. */
export type ServiceStation = {id:string; name:string; displaySide?:'left'|'right'; displayRow?:number; details?:Stop['$stop']}
export type ServiceRoute = {id:string; name:string; stationIds:string[]; side?:'left'|'right'}
export type ServiceMission = {id:string; code:string; color?:string; hideName?:boolean; routeId:string; originId:string; destinationId:string; direction:'one'|'both'; servedIds:string[]; automatic?:boolean; freePath?:string[]; frequencies:Record<string,number>}
export type ServiceLine = {id:string; name:string; mode:string; index:string; color:string; stations:ServiceStation[]; displayOrder?:string[]; routes:ServiceRoute[]; missions:ServiceMission[]; identity?:LineIndex; customIndices?:CustomLineIndexDescription[]; importNote?:string}
export type ServicePeriod = {id:string; name:string}
export type ServiceProject = {id:string; name:string; lines:ServiceLine[]; periods:ServicePeriod[];periodDefaults?:boolean; displayPeriodId?:string}
export type ServiceLibrary = {schema:1; projects:ServiceProject[]; openIds:string[]; activeId:string|null; split:boolean}
export const uid=()=>crypto.randomUUID()
export const copy=<T>(v:T):T=>JSON.parse(JSON.stringify(v))
export const servicePeriodNames=['Journée','Heures de pointe','Heures creuses','Matin','Soirée','Nuit','Samedi','Dimanche et jours fériés','Week-end']
export const createServiceProject=(name='Projet 1'):ServiceProject=>({id:uid(),name,lines:[],periods:servicePeriodNames.map(name=>({id:uid(),name})),periodDefaults:true})
export function addDefaultPeriods(p:ServiceProject){if(p.periodDefaults)return;for(const name of servicePeriodNames)if(!p.periods.some(t=>t.name.toLocaleLowerCase()===name.toLocaleLowerCase()))p.periods.push({id:uid(),name});p.periodDefaults=true}
export const createServiceLine=(name:string,mode='METRO',index='',color='#16894d'):ServiceLine=>({id:uid(),name:name.trim(),mode,index,color,stations:[],routes:[{id:uid(),name:'Itinéraire principal',stationIds:[]}],missions:[]})
export const emptyServiceLibrary=():ServiceLibrary=>({schema:1,projects:[],openIds:[],activeId:null,split:false})
const text=(v:unknown):v is string=>typeof v==='string'&&v.trim().length>0
const unique=(ids:string[])=>new Set(ids).size===ids.length
function ensure(ok:unknown,msg:string):asserts ok{if(!ok)throw Error(msg)}
export function missionPath(line:ServiceLine,m:ServiceMission):string[]{if(m.freePath!==undefined)return m.freePath;const r=line.routes.find(r=>r.id===m.routeId);if(!r)return [];const a=r.stationIds.indexOf(m.originId),b=r.stationIds.indexOf(m.destinationId);if(a<0||b<0)return [];if(a===b)return m.automatic&&m.servedIds.includes(m.originId)?[m.originId]:[];const path=r.stationIds.slice(Math.min(a,b),Math.max(a,b)+1);return a>b?path.reverse():path}
export function validateServiceProject(p:ServiceProject){
 ensure(p&&text(p.id)&&text(p.name)&&Array.isArray(p.lines)&&Array.isArray(p.periods)&&p.periods.length,'Projet de desserte invalide')
 ensure(p.periods.every(s=>text(s.id)&&text(s.name))&&unique(p.periods.map(s=>s.id)),'Périodes invalides')
 ensure(unique(p.lines.map(l=>l.id)),'Lignes en double')
 for(const l of p.lines){ensure(text(l.id)&&text(l.name)&&typeof l.mode==='string'&&typeof l.index==='string'&&/^#[0-9a-f]{6}$/i.test(l.color)&&Array.isArray(l.stations)&&Array.isArray(l.routes)&&Array.isArray(l.missions),'Ligne invalide');ensure(unique(l.stations.map(s=>s.id))&&l.stations.every(s=>text(s.id)&&text(s.name)),'Arrêts invalides');const ids=new Set(l.stations.map(s=>s.id));ensure(l.stations.every(s=>s.displaySide===undefined||s.displaySide==='left'||s.displaySide==='right'),'Côté d’affichage invalide');ensure(l.stations.every(s=>s.displayRow===undefined||(Number.isSafeInteger(s.displayRow)&&s.displayRow>=0)),'Case d’affichage invalide');ensure(l.stations.every(s=>s.displayRow===undefined)||l.stations.every(s=>s.displayRow!==undefined)&&unique(l.stations.map(s=>`${s.displayRow}:${displayStationSide(l,s.id)}`)),'Cases d’affichage en double ou incomplètes');ensure(l.displayOrder===undefined||(Array.isArray(l.displayOrder)&&unique(l.displayOrder)&&l.displayOrder.every(id=>ids.has(id))),'Ordre d’affichage invalide');ensure(unique(l.routes.map(r=>r.id))&&l.routes.every(r=>text(r.id)&&text(r.name)&&Array.isArray(r.stationIds)&&unique(r.stationIds)&&r.stationIds.every(s=>ids.has(s))),'Itinéraire invalide');ensure(unique(l.missions.map(m=>m.id)),'Missions en double');for(const m of l.missions){ensure(m.freePath===undefined||(m.automatic===true&&Array.isArray(m.freePath)&&unique(m.freePath)&&m.freePath.every(id=>ids.has(id))&&(m.freePath[0]??'')===m.originId&&(m.freePath.at(-1)??'')===m.destinationId),'Parcours libre invalide');const path=missionPath(l,m);ensure(text(m.id)&&typeof m.code==='string'&&(m.color===undefined||/^#[0-9a-f]{6}$/i.test(m.color))&&(m.hideName===undefined||typeof m.hideName==='boolean')&&(m.automatic?(m.servedIds.length===0?path.length===0:path.length>=1):path.length>=2)&&['one','both'].includes(m.direction)&&Array.isArray(m.servedIds)&&unique(m.servedIds)&&m.servedIds.every(s=>path.includes(s))&&(!path.length||m.servedIds.includes(path[0])&&m.servedIds.includes(path[path.length-1])),'Mission invalide');ensure(m.frequencies&&Object.entries(m.frequencies).every(([id,n])=>p.periods.some(t=>t.id===id)&&Number.isFinite(n)&&n>=0&&n<=120),'Fréquence invalide')}}
 return p
}
export function parseServiceLibrary(raw:unknown):ServiceLibrary{const s=copy(raw) as ServiceLibrary;ensure(s?.schema===1&&Array.isArray(s.projects)&&Array.isArray(s.openIds)&&typeof s.split==='boolean','Bibliothèque Desserte invalide');s.projects.forEach(p=>{validateServiceProject(p);addDefaultPeriods(p)});ensure(unique(s.projects.map(p=>p.id))&&unique(s.openIds)&&s.openIds.length<=2&&s.openIds.every(id=>s.projects.some(p=>p.id===id))&&((!s.openIds.length&&s.activeId===null)||(s.activeId!==null&&s.openIds.includes(s.activeId)))&&(!s.split||s.openIds.length===2),'Onglets invalides');return s}
export function addStations(l:ServiceLine,routeId:string,names:string[],afterId?:string){const r=l.routes.find(r=>r.id===routeId);ensure(r,'Itinéraire introuvable');const stations=names.map(n=>n.trim()).filter(Boolean).map(name=>({id:uid(),name}));ensure(stations.length,'Saisis au moins un arrêt');const pos=afterId?r.stationIds.indexOf(afterId)+1:r.stationIds.length;ensure(!afterId||pos>0,'Arrêt introuvable');l.stations.push(...stations);r.stationIds.splice(pos,0,...stations.map(s=>s.id));return stations}
export function addRoute(l:ServiceLine,name:string,ids:string[]){ensure(text(name)&&unique(ids)&&ids.every(id=>l.stations.some(s=>s.id===id)),'Itinéraire invalide');const r:ServiceRoute={id:uid(),name:name.trim(),stationIds:[...ids]};l.routes.push(r);return r}
export function makeMission(l:ServiceLine,routeId:string,originId:string,destinationId:string,code:string,express=false):ServiceMission{const m:ServiceMission={id:uid(),code:code.trim(),routeId,originId,destinationId,direction:'both',servedIds:[],frequencies:{}};const path=missionPath(l,m);ensure(path.length>=2,'Choisis deux arrêts différents sur cet itinéraire');m.servedIds=express?[path[0],path[path.length-1]]:path;l.missions.push(m);return m}
export function toggleServed(l:ServiceLine,m:ServiceMission,id:string){const path=missionPath(l,m);ensure(path.includes(id)&&id!==path[0]&&id!==path[path.length-1],'Les terminus doivent être desservis');m.servedIds=m.servedIds.includes(id)?m.servedIds.filter(s=>s!==id):[...m.servedIds,id]}
export function removeStation(l:ServiceLine,id:string){l.stations=l.stations.filter(s=>s.id!==id);if(l.displayOrder)l.displayOrder=l.displayOrder.filter(s=>s!==id);for(const r of l.routes)r.stationIds=r.stationIds.filter(s=>s!==id);l.missions=l.missions.filter(m=>m.originId!==id&&m.destinationId!==id&&missionPath(l,m).length>=2);for(const m of l.missions)m.servedIds=m.servedIds.filter(s=>s!==id)}
export function moveStation(l:ServiceLine,routeId:string,id:string,delta:number){const r=l.routes.find(r=>r.id===routeId);ensure(r,'Itinéraire introuvable');const i=r.stationIds.indexOf(id),j=i+delta;ensure(i>=0&&j>=0&&j<r.stationIds.length,'Déplacement impossible');const before=[...r.stationIds];[r.stationIds[i],r.stationIds[j]]=[r.stationIds[j],r.stationIds[i]];if(l.missions.some(m=>m.routeId===r.id&&m.servedIds.some(s=>!missionPath(l,m).includes(s)))){r.stationIds=before;throw Error('Ce déplacement modifierait une mission. Modifie d’abord la mission.') }}
/** Frequency is departures per hour, per direction, not a timetable. */
export function serviceFrequency(l:ServiceLine,stationId:string,periodId:string,direction:'forward'|'reverse'='forward'){return l.missions.reduce((total,m)=>{const path=missionPath(l,m);if(!m.servedIds.includes(stationId)||!path.includes(stationId))return total;const r=l.routes.find(r=>r.id===m.routeId);const forward=m.freePath!==undefined||!r||r.stationIds.indexOf(m.originId)<r.stationIds.indexOf(m.destinationId);return total+(m.direction==='both'||forward===(direction==='forward')?(m.frequencies[periodId]??0):0)},0)}

/** Keep one editable project open without deleting stored projects. */
export function ensureOpenServiceProject(s:ServiceLibrary){if(s.openIds.length)return false;let n=1;while(s.projects.some(p=>p.name===`Projet ${n}`))n++;const p=createServiceProject(`Projet ${n}`);s.projects.push(p);s.openIds=[p.id];s.activeId=p.id;s.split=false;return true}
export const missionPalette=['#008d59','#3478cf','#ae469b','#c87916','#d33140','#7950c5','#007f90','#8b8000','#c25483','#333333']
export function nextMissionColor(l:ServiceLine){return missionPalette.find(c=>!l.missions.some(m=>(m.color??l.color).toLowerCase()===c))??'#'+((l.missions.length*2654435761>>>8)&0xffffff).toString(16).padStart(6,'0')}

/** Preserve traditional single-route service when possible. If no existing route
 * contains the selection, the mission owns its own ordered path, independent
 * of branch topology. The graphical order resolves the first mixed selection;
 * subsequent edits within that path preserve its order after visual moves. */
export function recalculateMission(l:ServiceLine,m:ServiceMission,ids=m.servedIds){
 const valid=new Set(l.stations.map(s=>s.id));
 const served=new Set(ids.filter(id=>valid.has(id)));
 const candidates=l.routes.filter(r=>[...served].every(id=>r.stationIds.includes(id)));
 const route=candidates.find(r=>r.id===m.routeId)??candidates[0];
 let order:string[];
 if(!served.size){order=[];delete m.freePath}
 else if(route){order=route.stationIds;delete m.freePath}
 else{
  const previous=m.freePath?.filter(id=>valid.has(id));
  order=previous&&[...served].every(id=>previous.includes(id))?previous:displayedStationIds(l);
  const selected=order.filter(id=>served.has(id));
  m.freePath=order.slice(order.indexOf(selected[0]),order.indexOf(selected.at(-1)!)+1);
 }
 m.automatic=true;m.servedIds=order.filter(id=>served.has(id));
 m.routeId=route?.id??l.routes[0]?.id??'';m.originId=m.servedIds[0]??'';m.destinationId=m.servedIds.at(-1)??'';
}
export function makeAutomaticMission(l:ServiceLine,code:string){const m:ServiceMission={id:uid(),code:code.trim(),routeId:l.routes[0]?.id??'',originId:'',destinationId:'',direction:'both',automatic:true,servedIds:[],frequencies:{}};l.missions.push(m);return m}
export function toggleAutomaticStop(l:ServiceLine,m:ServiceMission,id:string){ensure(l.stations.some(s=>s.id===id),'Arrêt introuvable');recalculateMission(l,m,m.servedIds.includes(id)?m.servedIds.filter(s=>s!==id):[...m.servedIds,id])}
export function removeAutomaticStation(l:ServiceLine,id:string){l.stations=l.stations.filter(s=>s.id!==id);if(l.displayOrder)l.displayOrder=l.displayOrder.filter(s=>s!==id);for(const r of l.routes)r.stationIds=r.stationIds.filter(s=>s!==id);for(const m of l.missions)recalculateMission(l,m,m.servedIds.filter(s=>s!==id))}
export function stationRoute(l:ServiceLine,id:string){return l.routes.find(r=>r.stationIds.includes(id))??l.routes[0]}
export function addServiceStops(l:ServiceLine,names:string[],anchor:string,side:'continue'|'left'|'right',routeId?:string){
 const r=l.routes.find(r=>r.id===routeId&&(!anchor||r.stationIds.includes(anchor)))??stationRoute(l,anchor);ensure(r,'Parcours introuvable');
 if(side!=='continue'&&anchor){const at=r.stationIds.indexOf(anchor);ensure(at>=0,'Arrêt de rattachement introuvable');const b=addRoute(l,'Branche '+(l.routes.length),r.stationIds.slice(0,at+1));b.side=side;return addStations(l,b.id,names)}
 const pos=anchor?r.stationIds.indexOf(anchor):-1;const next=r.stationIds[pos+1];const added=addStations(l,r.id,names,anchor||undefined);
 // When inserting on a common segment, insert the same stop IDs on other paths.
 if(anchor&&next)for(const other of l.routes){if(other===r)continue;const i=other.stationIds.indexOf(anchor);if(i>=0&&other.stationIds[i+1]===next)other.stationIds.splice(i+1,0,...added.map(s=>s.id))}
 return added
}
export function stationSide(l:ServiceLine,id:string){const paths=l.routes.filter(r=>r.stationIds.includes(id));return paths[0]?.side??'left'}
/** Reorder stops in the selected path, keeping shared junctions and served IDs. */
export function reorderServiceStation(l:ServiceLine,id:string,target:string,after=false){if(id===target)return;const paths=l.routes.filter(r=>r.stationIds.includes(id));ensure(paths.length,'Arrêt introuvable');const matching=paths.filter(r=>r.stationIds.includes(target));if(!matching.length&&paths.length===1){const r=stationRoute(l,target);ensure(r,'Arrêt de destination introuvable');paths[0].stationIds=paths[0].stationIds.filter(s=>s!==id);const i=r.stationIds.indexOf(target);r.stationIds.splice(i+(after?1:0),0,id);for(const m of l.missions)recalculateMission(l,m);return}ensure(matching.length===paths.length,'Déplace les arrêts communs dans leur branche d’origine.');for(const r of matching){r.stationIds=r.stationIds.filter(s=>s!==id);const i=r.stationIds.indexOf(target);r.stationIds.splice(i+(after?1:0),0,id)}for(const m of l.missions)recalculateMission(l,m)}
export function moveServiceMission(l:ServiceLine,id:string,target:string,after=false){if(id===target)return;const i=l.missions.findIndex(m=>m.id===id);if(i<0)return;const [m]=l.missions.splice(i,1);const j=l.missions.findIndex(m=>m.id===target);l.missions.splice(j<0?l.missions.length:j+(after?1:0),0,m)}
export function setStationBranch(l:ServiceLine,id:string,anchor:string,side:'continue'|'left'|'right'){ensure(id!==anchor,'Choisis un autre arrêt');const s=l.stations.find(s=>s.id===id);ensure(s,'Arrêt introuvable');const old=l.routes.filter(r=>r.stationIds.includes(id));ensure(old.length===1,'Un arrêt commun ne peut pas être déplacé vers une seule branche.');const r=stationRoute(l,anchor);ensure(r&&r.stationIds.includes(anchor),'Arrêt de rattachement introuvable');old[0].stationIds=old[0].stationIds.filter(x=>x!==id);const pos=r.stationIds.indexOf(anchor);if(side==='continue')r.stationIds.splice(pos+1,0,id);else{const b=addRoute(l,'Branche '+l.routes.length,[...r.stationIds.slice(0,pos+1),id]);b.side=side}for(const m of l.missions)recalculateMission(l,m)}

/** Keep old custom periods and their data, while ensuring R5's standard labels exist. */
export function ensureVisualPeriods(p:ServiceProject){for(const name of servicePeriodNames)if(!p.periods.some(t=>t.name.toLocaleLowerCase()===name.toLocaleLowerCase()))p.periods.push({id:uid(),name})}
/** R5: the exploitation period labels the document, not its service data. */
export function sharedFrequencyPeriod(p:ServiceProject){return (p.periods.find(t=>t.name.toLocaleLowerCase()==='journée')??p.periods[0]).id}
export function visualMissionFrequency(m:ServiceMission,periodId:string){return m.frequencies[periodId]??Object.values(m.frequencies)[0]??0}
export function rightStationIds(l:ServiceLine,exclude=''){return l.stations.filter(s=>s.id!==exclude&&stationSide(l,s.id)==='right').map(s=>s.id)}
function leftRoute(l:ServiceLine){return l.routes.find(r=>r.side!=='right')??addRoute(l,'Itinéraire principal',[])}
function rightRoute(l:ServiceLine,anchor:string){const r=stationRoute(l,anchor);if(anchor&&stationSide(l,anchor)==='right'&&r?.stationIds.includes(anchor))return r;const base=anchor&&r?.stationIds.includes(anchor)?r:leftRoute(l);const at=anchor?base.stationIds.indexOf(anchor):-1;const branch=addRoute(l,'Branche '+l.routes.length,base.stationIds.slice(0,at+1));branch.side='right';return branch}
/** First right branch is automatic; subsequent right stops may continue or fork. */
export function addPositionedStops(l:ServiceLine,names:string[],side:'left'|'right',anchor=''){
 const clean=names.map(n=>n.trim()).filter(Boolean);ensure(clean.length,'Saisis au moins un arrêt');
 if(side==='left'){const r=leftRoute(l);return addServiceStops(l,clean,anchor&&r.stationIds.includes(anchor)?anchor:'','continue',r.id)}
 const right=rightStationIds(l);const target=anchor||right.at(-1)||leftRoute(l).stationIds.at(-1)||'';const r=rightRoute(l,target);return addServiceStops(l,clean,target&&r.stationIds.includes(target)?target:'','continue',r.id)
}
export function movePositionedStation(l:ServiceLine,id:string,side:'left'|'right',anchor=''){
 const old=l.routes.filter(r=>r.stationIds.includes(id));ensure(old.length,'Arrêt introuvable');if(stationSide(l,id)===side&&!anchor)return;
 ensure(old.length===1,'Un arrêt commun ne peut pas être déplacé vers une seule branche.');ensure(anchor!==id,'Choisis un autre arrêt');
 const source=old[0];const before=source.stationIds.slice(0,source.stationIds.indexOf(id));
 const target=side==='left'?leftRoute(l):rightRoute(l,anchor||rightStationIds(l,id).at(-1)||before.filter(s=>stationSide(l,s)==='left').at(-1)||'');
 if(target===source&&!anchor)return;
 source.stationIds=source.stationIds.filter(s=>s!==id);if(target!==source)target.stationIds=target.stationIds.filter(s=>s!==id);const i=anchor?target.stationIds.indexOf(anchor):-1;
 target.stationIds.splice(i>=0?i+1:target.stationIds.length,0,id);for(const m of l.missions)recalculateMission(l,m)
}

/** R6: display order and label side are independent of the actual routes. Old
 * projects retain their R5 appearance until the first explicit visual edit. */
/** Resolve all default sides in route order, preserving the first route rule. */
export function displayStationSides(l:ServiceLine):Map<string,'left'|'right'>{
 const sides=new Map<string,'left'|'right'>();
 for(const r of l.routes)for(const id of r.stationIds)if(!sides.has(id))sides.set(id,r.side??'left');
 for(const s of l.stations)if(s.displaySide!==undefined||!sides.has(s.id))sides.set(s.id,s.displaySide??'left');
 return sides
}
export function displayedStationIds(l:ServiceLine,sides?:ReadonlyMap<string,'left'|'right'>):string[]{
 const valid=new Set(l.stations.map(s=>s.id));
 const order=[...new Set([...(l.displayOrder??[]),...l.routes.flatMap(r=>r.stationIds),...valid])].filter(id=>valid.has(id));
 if(l.stations.some(s=>s.displayRow!==undefined)){const byId=new Map(l.stations.map(s=>[s.id,s]));const ranks=new Map(order.map((id,i)=>[id,i]));const side=sides??displayStationSides(l);order.sort((a,b)=>(byId.get(a)?.displayRow??ranks.get(a)!)-(byId.get(b)?.displayRow??ranks.get(b)!)||Number(side.get(a)==='right')-Number(side.get(b)==='right')||ranks.get(a)!-ranks.get(b)!)}
 return order
}
export function displayStationSide(l:ServiceLine,id:string){return l.stations.find(s=>s.id===id)?.displaySide??stationSide(l,id)}
/** Move only the presentation. The selected station, served IDs, topology and
 * termini remain intact, including when changing the side of a shared stop. */
export function moveDisplayedStation(l:ServiceLine,id:string,side:'left'|'right',target?:string,after=true){
 const s=l.stations.find(s=>s.id===id);ensure(s,'Arrêt introuvable');const order=displayedStationIds(l);
 ensure(target===undefined||order.includes(target),'Emplacement introuvable');
 if(target!==undefined&&target!==id){const from=order.indexOf(id);order.splice(from,1);const i=order.indexOf(target);order.splice(i+(after?1:0),0,id)}
 if(displayStationSide(l,id)!==side)s.displaySide=side;
 if(target!==undefined)l.displayOrder=order;
}
/** Add stops to a route, then independently insert their visual rows. An
 * explicit route anchor on the opposite side makes a new branch; a visual
 * insertion after a different branch never silently creates a connection. */
export function addDisplayedStops(l:ServiceLine,names:string[],side:'left'|'right',position:string|null|undefined,routeAnchor=''){
 const old=displayedStationIds(l);ensure(position==null||old.includes(position),'Emplacement introuvable');
 ensure(!routeAnchor||old.includes(routeAnchor),'Rattachement introuvable');
 const sameSide=(id:string)=>stationSide(l,id)===side;
 const anchor=routeAnchor||(position&&sameSide(position)?position:'');
 let added:ServiceStation[];
 if(side==='left'&&anchor){const r=stationRoute(l,anchor);ensure(r,'Parcours introuvable');added=addServiceStops(l,names,anchor,sameSide(anchor)?'continue':'left',r.id)}
 else added=addPositionedStops(l,names,side,anchor);
 for(const s of added)s.displaySide=side;
 const at=position===null?0:position===undefined?old.length:old.indexOf(position)+1;
 old.splice(at,0,...added.map(s=>s.id));l.displayOrder=old;
 return added
}
/** Row insertion hit-testing in natural SVG coordinates (not CSS pixels). */
export function serviceDropTarget(rows:{top:number;height:number}[],chartWidth:number,x:number,y:number,splitX=chartWidth/2){
 if(!rows.length||x<0||x>chartWidth||y<rows[0].top-20||y>rows.at(-1)!.top+rows.at(-1)!.height+20)return null;
 let i=rows.findIndex(r=>y<r.top+r.height);if(i<0)i=rows.length-1;
 const r=rows[i];return {index:i,after:y>=r.top+r.height/2,side:x<splitX?'left' as const:'right' as const,y:y>=r.top+r.height/2?r.top+r.height:r.top};
}

/** R7: a persisted, sparse two-sided grid, independent from railway topology.
 * Old projects map their R6 ordering to consecutive rows until an edit. */
export function displayGrid(l:ServiceLine){const order=displayedStationIds(l),byId=new Map(l.stations.map(s=>[s.id,s]));return new Map(order.map((id,i)=>[id,byId.get(id)?.displayRow??i]))}
function materializeGrid(l:ServiceLine){const rows=displayGrid(l);for(const s of l.stations)s.displayRow=rows.get(s.id)!}
function syncGridOrder(l:ServiceLine){l.displayOrder=displayedStationIds(l)}
/** A collision inserts a full row, preserving the existing stop and its opposite side.
 * Negative rows extend the grid upwards; a distant positive row leaves empty cells. */
export function moveGridStation(l:ServiceLine,id:string,side:'left'|'right',row:number){
 const s=l.stations.find(s=>s.id===id);ensure(s,'Arrêt introuvable');ensure(Number.isSafeInteger(row),'Case invalide');materializeGrid(l);
 if(s.displayRow===row&&displayStationSide(l,id)===side)return;
 const others=l.stations.filter(s=>s.id!==id);
 if(row<0){for(const o of others)o.displayRow!-=row;row=0}
 if(others.some(o=>o.displayRow===row&&displayStationSide(l,o.id)===side)){for(const o of others)if(o.displayRow!>=row)o.displayRow!++}
 s.displayRow=row;s.displaySide=side;syncGridOrder(l)
}
/** A direct drop onto a named stop swaps only their grid positions, including
 * opposite sides. Route membership, mission calls and station properties stay
 * attached to their original IDs. */
export function swapGridStations(l:ServiceLine,id:string,target:string){
 const s=l.stations.find(s=>s.id===id),t=l.stations.find(s=>s.id===target)
 ensure(s&&t,'Arrêt introuvable')
 if(id===target)return
 materializeGrid(l)
 const row=s.displayRow!,side=displayStationSide(l,id)
 s.displayRow=t.displayRow!;s.displaySide=displayStationSide(l,target)
 t.displayRow=row;t.displaySide=side
 syncGridOrder(l)
}
/** A drop on an empty cell still moves freely; occupied cells exchange places. */
export function dropGridStation(l:ServiceLine,id:string,side:'left'|'right',row:number){
 const rows=displayGrid(l)
 const target=l.stations.find(s=>s.id!==id&&rows.get(s.id)===row&&displayStationSide(l,s.id)===side)
 if(target)swapGridStations(l,id,target.id)
 else moveGridStation(l,id,side,row)
}
/** Insertion controls in the layer panel use the same grid without compacting gaps. */
export function moveGridRelative(l:ServiceLine,id:string,side:'left'|'right',target?:string,after=true){
 const rows=displayGrid(l),current=rows.get(id);ensure(current!==undefined,'Arrêt introuvable');
 if(target===id)return;
 if(target===undefined){moveGridStation(l,id,side,current);return}
 const row=rows.get(target);ensure(row!==undefined,'Emplacement introuvable');
 const dest=row+(after?1:0);if(dest===current&&displayStationSide(l,id)===side)return;
 // A relative insertion before a stop is a distinct row even on the other side.
 materializeGrid(l);for(const o of l.stations)if(o.id!==id&&o.displayRow!>=dest)o.displayRow!++;
 const s=l.stations.find(s=>s.id===id)!;s.displayRow=dest;s.displaySide=side;syncGridOrder(l)
}
/** Infer a route anchor from the visual predecessor and the requested side.
 * Existing missions never change just because a stop is moved on the grid. */
export function addGridStops(l:ServiceLine,names:string[],side:'left'|'right',position:string|null|undefined){
 const rows=displayGrid(l),order=displayedStationIds(l);ensure(position==null||rows.has(position),'Emplacement introuvable');
 const row=position===null?0:position===undefined?Math.max(-1,...rows.values())+1:rows.get(position)!+1;
 const before=order.filter(id=>rows.get(id)!<row);const same=before.filter(id=>stationSide(l,id)===side).at(-1);
 const anchor=side==='right'?(same??before.at(-1)??''):(same??'');
 materializeGrid(l);
 let added:ServiceStation[];
 if(!anchor&&side==='left'){
  const r=leftRoute(l),first=r.stationIds[0];added=addStations(l,r.id,names);const ids=added.map(s=>s.id);
  if(first){r.stationIds.splice(r.stationIds.length-ids.length,ids.length);r.stationIds.unshift(...ids);for(const other of l.routes)if(other!==r&&other.stationIds[0]===first)other.stationIds.unshift(...ids)}
 }else if(!anchor&&side==='right'){
  const r=addRoute(l,'Branche '+l.routes.length,[]);r.side='right';added=addStations(l,r.id,names)
 }else added=addDisplayedStops(l,names,side,position,anchor);
 const ids=new Set(added.map(s=>s.id));for(const s of l.stations)if(!ids.has(s.id)&&s.displayRow!>=row)s.displayRow!+=added.length;
 added.forEach((s,i)=>{s.displayRow=row+i;s.displaySide=side});syncGridOrder(l);return added
}
/** Hit-test real or virtual grid slots. Never reject an in-pane drop just because
 * the pointer is below the last occupied cell. */
export function gridDropTarget(slots:{top:number;height:number}[],chartWidth:number,x:number,y:number,splitX=chartWidth/2,rowHeight=38){
 const first=slots[0]?.top??118,last=slots.at(-1);const end=last?last.top+last.height:first;let row:number,top:number,height:number;
 if(y<first){row=-1;top=Math.max(72,first-rowHeight);height=rowHeight}
 else if(y>=end){row=slots.length+Math.floor((y-end)/rowHeight);top=end+(row-slots.length)*rowHeight;height=rowHeight}
 else {row=slots.findIndex(s=>y<s.top+s.height);top=slots[row].top;height=slots[row].height}
 return {row,side:x<splitX?'left' as const:'right' as const,y:top+height/2,top,height}
}
