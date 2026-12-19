<script setup lang="ts">
import {translateUI} from "~/locales/translate"
const {locale:uiLocale}=useI18n()
const tr=(fr:string,en:string)=>translateUI(uiLocale.value,fr,en)
import {useI18n} from "vue-i18n"
import {parseServiceWorkspace,saveServiceSnapshot,replaceServiceTab,type ServiceWorkspaceState} from '../../../core/desserte/saved-projects.ts'
import {computed,provide,onMounted,onBeforeUnmount,nextTick,ref,shallowRef,watch} from 'vue'
import Icon from '../Icon.vue'
import Mode from '../../../components/editor/picto/Mode.vue'
import {serviceToolbarTools,orderedEditorTools} from '../preferences'
import GrillWait from '../GrillWait.vue'
import {waitForLoaderPaint,exportLoaderPaint} from '../export-presentation'
import {downloadDirect,type DirectFormat} from '../export-direct'
import { svgCover } from '../share-cover'
import type { ShareSource } from '../library-share'
import ConnectionsEditor from '../../../components/editor/connection/ConnectionsEditor.vue'
import PrimeDialog from 'primevue/dialog'
import {dockedDialogKey,type DockedDialogHost} from '../docked-dialog'
import {SessionIndicesKey,createSessionIndices} from '../../../stores/useCustomLineIndices'
import {serviceStations} from '../../../core/desserte/table.ts'
import {makeAutomaticMission,toggleAutomaticStop,removeAutomaticStation,moveServiceMission,stationSide,stationRoute,addDefaultPeriods,ensureVisualPeriods,sharedFrequencyPeriod,visualMissionFrequency,addGridStops,dropGridStation,swapGridStations,moveGridRelative,displayStationSide} from '../../../core/desserte/model.ts'
import Dialog from '../DockedDialog.vue'
import {defaultServiceDisplay,normalizeServiceDisplay,serializeServiceProject,restoreServiceProject,setServiceStationFlag,serviceStationDetails,type ServiceDisplayOptions} from '../../../core/desserte/presentation.ts'
import {splitRatioAt} from '../split-workspace.ts'
import ServiceTable from './ServiceTable.vue'
import {addStations,copy,createServiceLine,createServiceProject,emptyServiceLibrary,ensureOpenServiceProject,nextMissionColor,makeMission,parseServiceLibrary,uid,validateServiceProject,type ServiceLibrary,type ServiceProject,type ServiceLine,type ServiceMission} from '../../../core/desserte/model.ts'
import {importGeographicLines,importSchematicLines,importDessertePreset} from '../../../core/desserte/import.ts'
import type {ClassicEntry,ClassicProjectData} from '../../../core/classic/library.ts'
import {getPreset,listPresets} from '../../../data/presets/index.ts'
import {layoutServicePreset,planServicePreset} from '../../../core/desserte/preset-layout.ts'
import {servicePresetStatus,servicePresetReason} from '../../../core/desserte/preset-availability.ts'
import {BUILTIN_LINES} from '../../../data/lines'
import {useCustomLineIndices} from '../../../stores/useCustomLineIndices'
import {indexBadge,connectionBadges} from './connection-badges.ts'
import {RENDER_MODES,readTransportCatalog,transportIcon} from '../transport-catalog.ts'
const props=defineProps<{sources:{mode:'schematic'|'geographic';entry:ClassicEntry}[];english?:boolean; enabled?:boolean;customizing?:boolean;toolDock?:'left'|'right'|'bottom'|'top';toolOrder?:string[];panelLeft?:boolean}>()
const serviceTools=computed(()=>orderedEditorTools(serviceToolbarTools,props.toolOrder))
const emit=defineEmits<{'panel-resize':[event:PointerEvent];'panel-key':[event:KeyboardEvent];'panel-reset':[];'open-community':[];'open-projects':[];'open-file':[]}>()
const indices=useCustomLineIndices();const localIndices=createSessionIndices(indices,[]);provide(SessionIndicesKey,localIndices);provide(dockedDialogKey,null as unknown as DockedDialogHost)
const KEY='clu.desserte.library.v1';const lib=shallowRef<ServiceWorkspaceState>({...emptyServiceLibrary(),saved:[]}),blocked=ref(false),notice=ref(''),history=new Map<string,{undo:ServiceProject[];redo:ServiceProject[]}>()
const active=computed(()=>lib.value.projects.find(p=>p.id===lib.value.activeId));const selections=ref<Record<string,string>>({}),routeId=ref(''),missionId=ref(''),stationId=ref(''),tool=ref<'select'|'stop'|'delete'>('select'),preview=ref(false)
const lineFor=(p:ServiceProject)=>p.lines.find(l=>l.id===selections.value[p.id])??p.lines[0];const line=computed(()=>active.value&&lineFor(active.value));const route=computed(()=>line.value?.routes.find(r=>r.id===routeId.value)??line.value?.routes[0]);const mission=computed(()=>line.value?.missions.find(m=>m.id===missionId.value));const station=computed(()=>line.value?.stations.find(s=>s.id===stationId.value));const periodFor=(p:ServiceProject)=>p.periods.find(t=>t.id===p.displayPeriodId)??p.periods.find(t=>t.name==='Journée')??p.periods[0]
const panes=computed(()=>lib.value.split?lib.value.openIds.map(id=>lib.value.projects.find(p=>p.id===id)!).filter(Boolean):active.value?[active.value]:[])
const panel=ref<'layers'|'line'|'station'|'mission'>('layers'),modal=ref<'project'|'add-line'|'indices'|'line'|'stations'|'mission'|'import'|'display'|'close-project'|'replace-project'|null>(null),tables=new Map<string,InstanceType<typeof ServiceTable>>(),busy=ref(false)
const lineForm=ref({name:'',mode:'METRO',index:'',color:'#16894d'}),editLine=ref(false),names=ref(''),projectName=ref(''),missionForm=ref({code:'',color:'#008d59',hideName:false,frequency:0}),importChoices=ref<ServiceLine[]>([]),importSelected=ref<string[]>([]),query=ref('')
const branchSide=ref<'left'|'right'>('left'),visualAfter=ref(''),drag=ref<{kind:'station'|'mission';id:string}|null>(null),connectionDraft=ref<Stop>(),connectionOpen=ref(false),connectionStation=ref('')
const orderedStations=computed(()=>line.value?serviceStations(line.value):[])
const stationPosition=computed(()=>{const i=orderedStations.value.findIndex(s=>s.id===stationId.value);return i>0?orderedStations.value[i-1].id:''})
function changeStationSide(side:'left'|'right'){if(mutateLine(l=>moveGridRelative(l,stationId.value,side)))branchSide.value=side}
function changeStationPosition(target:string){const id=stationId.value;const first=orderedStations.value.find(s=>s.id!==id)?.id;if(target||first)mutateLine(l=>moveGridRelative(l,id,displayStationSide(l,id),target||first,!!target))}
function chooseAddSide(side:'left'|'right'){branchSide.value=side}
function moveOnPlan(id:string,row:number,side:'left'|'right',targetId?:string){if(tool.value==='delete')return;if(mutateLine(l=>targetId?swapGridStations(l,id,targetId):dropGridStation(l,id,side,row))){tool.value='select';stationId.value=id;branchSide.value=side;if(panel.value==='station')panel.value='station'}}
const canAlignBranches=computed(()=>{const p=line.value&&planServicePreset(line.value);return !!p&&(p.upper.length===2||p.lower.length===2)})
function alignBranches(){if(!canAlignBranches.value)return;mutateLine(l=>{layoutServicePreset(l,false)})}
function exchangePosition(target:string){if(!target||!stationId.value)return;if(mutateLine(l=>swapGridStations(l,stationId.value,target)))branchSide.value=displayStationSide(line.value!,stationId.value)}
const sideChoices=[{id:'left',label:'Gauche',icon:'left'},{id:'right',label:'Droite',icon:'right'}] as const
const missionFrequency=(m:ServiceMission,p:ServiceProject)=>visualMissionFrequency(m,sharedFrequencyPeriod(p))

function beginConnections(){if(!station.value)return;localIndices.setProjectIndices(line.value?.customIndices??[]);connectionSaveError.value=false;connectionStation.value=station.value.id;connectionDraft.value={id:station.value.id,$stop:copy(serviceStationDetails(station.value))};connectionOpen.value=true}
// The common editor mutates nested connection groups in place. Watch the serialized
// connection fields (not the whole station) and commit each user edit through history.
const connectionFields=(d:Stop['$stop']|undefined)=>JSON.stringify([d?.connections??[],d?.customConnections??null])
const storedConnectionStation=computed(()=>line.value?.stations.find(s=>s.id===connectionStation.value))
const connectionSaveError=ref(false)
function syncConnectionDraft(){const st=storedConnectionStation.value;if(st)connectionDraft.value={id:st.id,$stop:copy(serviceStationDetails(st))}}
function applyConnections(){
 if(!connectionOpen.value||!connectionDraft.value||!storedConnectionStation.value)return
 const id=connectionStation.value,d=copy(connectionDraft.value.$stop)
 if(connectionFields(d)===connectionFields(serviceStationDetails(storedConnectionStation.value)))return
 const ok=mutateLine(l=>{const st=l.stations.find(s=>s.id===id);if(!st)throw Error('Cet arrêt n’existe plus.');const details=copy(serviceStationDetails(st));details.connections=d.connections;details.customConnections=d.customConnections;st.details=details;const known=new Map([...(l.customIndices??[]),...indices.indices].map(i=>[i.id,i]));l.customIndices=copy([...known.values()])})
 connectionSaveError.value=!ok
 if(!ok)syncConnectionDraft()
}
watch(()=>connectionFields(connectionDraft.value?.$stop),applyConnections)
watch(()=>storedConnectionStation.value?connectionFields(serviceStationDetails(storedConnectionStation.value)):'',()=>{if(connectionOpen.value&&storedConnectionStation.value&&connectionFields(connectionDraft.value?.$stop)!==connectionFields(serviceStationDetails(storedConnectionStation.value)))syncConnectionDraft()})
function dropItem(e:DragEvent,kind:'station'|'mission',target:string){const d=drag.value;drag.value=null;if(!d||d.kind!==kind)return;const rect=(e.currentTarget as HTMLElement).getBoundingClientRect();const after=e.clientY>rect.top+rect.height/2;mutateLine(l=>kind==='station'?swapGridStations(l,d.id,target):moveServiceMission(l,d.id,target,after))}
function deleteStation(id:string){if(window.confirm('Supprimer cet arrêt ? Les terminus seront recalculés.')){if(mutateLine(l=>removeAutomaticStation(l,id)))panel.value='layers'}}
function deleteMission(id:string){if(window.confirm('Supprimer cette mission ?')){if(mutateLine(l=>{l.missions=l.missions.filter(m=>m.id!==id)}))panel.value='layers'}}
const indexMode=ref('METRO'),indexQuery=ref(''),indexEditing=ref(false),draftIdentity=ref<LineIndex>(),draftCustom=ref<CustomLineIndexDescription>()
const indexChoices=computed(()=>[...BUILTIN_LINES.map(i=>({key:i.value.mode+':'+i.value.$builtinLineIndex.index,label:i.label,identity:i.value as LineIndex,custom:undefined as CustomLineIndexDescription|undefined})),...([...new Map([...(line.value?.customIndices??[]),...indices.indices].map(i=>[i.id,i])).values()]).map(i=>({key:'custom:'+i.id,label:[i.prefix,i.index,i.suffix].filter(Boolean).join('')||'Indice personnalisé',identity:{mode:i.mode,$customLineIndex:{id:i.id}} as LineIndex,custom:i}))])
const filteredIndices=computed(()=>indexChoices.value.filter(i=>(indexMode.value==='custom'?!!i.custom:!i.custom&&i.identity.mode===indexMode.value)&&i.label.toLowerCase().includes(indexQuery.value.toLowerCase())))
function openIndices(edit=false){indexEditing.value=edit;indexMode.value=edit?lineForm.value.mode:'METRO';indexQuery.value='';modal.value='indices'}
function createFromIndex(key:string){const i=indexChoices.value.find(v=>v.key===key);if(!i)return;const b=indexBadge(i.identity,i.custom?[i.custom]:indices.indices);if(indexEditing.value){draftIdentity.value=copy(i.identity);draftCustom.value=i.custom?copy(i.custom):undefined;lineForm.value={...lineForm.value,mode:i.identity.mode,index:b.label,color:b.color};modal.value='line';return}const l=createServiceLine(i.custom?`${modeNames[i.identity.mode]??i.identity.mode} ${i.label}`:i.label,i.identity.mode,b.label,b.color);l.identity=copy(i.identity);if(i.custom)l.customIndices=[copy(i.custom)];if(update(p=>p.lines.push(l))){chooseLine(l.id);modal.value=null}}
const modeNames:Record<string,string>={METRO:'Métro',RER:'RER',TRAIN:'Transilien',TRAM:'Tramway',TRAM_TRAIN:'Tram-train',BUS:'Bus',BRT:'BHNS',BOAT:'Bateau',CABLE:'Téléphérique',FUNICULAR:'Funiculaire',VAL:'VAL',NOCTILIEN:'Noctilien',VELO:'Vélo',TRAIN_RER:'Train / RER'}
const catalogModes=computed(()=>{void modal.value;return readTransportCatalog(localStorage)})
const modes=computed(()=>[...RENDER_MODES.map(m=>({id:m,name:modeNames[m]??m})),...catalogModes.value.filter(m=>!m.id.startsWith('mode:')&&!m.id.startsWith('service:')).map(m=>({id:m.id,name:m.name}))])
const drawingKeys=new Set(listPresets().map(p=>p.mode+':'+p.index))
const statusFor=(key:string)=>servicePresetStatus(key,drawingKeys.has(key))
const presetMode=ref('METRO'),pickerError=ref('')
const pickerModes=computed(()=>[...modes.value.map(m=>({...m,icon:catalogModes.value.find(c=>c.id===m.id||c.id==='mode:'+m.id)?transportIcon(catalogModes.value.find(c=>c.id===m.id||c.id==='mode:'+m.id)!):undefined})),{id:'custom',name:'Indices personnalisés',icon:undefined},{id:'projects',name:'Mes lignes',icon:undefined}])
const pickerModeName=computed(()=>pickerModes.value.find(m=>m.id===presetMode.value)?.name??presetMode.value)
const pickerCards=computed(()=>indexChoices.value.filter(i=>{
 const mode=i.custom?.transportModeId??i.identity.mode
 if(presetMode.value==='custom'?!i.custom:mode!==presetMode.value&&!(i.custom&&mode==='mode:'+presetMode.value))return false
 if(!i.custom&&i.identity.mode==='TRAM'&&'$builtinLineIndex' in i.identity&&['4','11','12','13'].includes(i.identity.$builtinLineIndex.index))return false
 return i.label.toLocaleLowerCase().includes(query.value.trim().toLocaleLowerCase())
}).map(i=>({...i,status:statusFor(i.key),hasPreset:!i.custom&&statusFor(i.key)==='available',badge:indexBadge(i.identity,i.custom?[i.custom]:indices.indices)})))
const completeCards=computed(()=>pickerCards.value.filter(i=>i.hasPreset)),blankCards=computed(()=>pickerCards.value.filter(i=>!i.hasPreset))
const filteredSources=computed(()=>props.sources.filter(s=>s.entry.name.toLocaleLowerCase().includes(query.value.trim().toLocaleLowerCase())))
function choosePresetMode(mode:string){presetMode.value=mode;query.value='';pickerError.value=''}
function chooseBlankIndex(key:string){if(busy.value||active.value?.lines.length)return;indexEditing.value=false;createFromIndex(key)}

function fail(e:unknown){notice.value=e instanceof Error?e.message:'Opération impossible'}
function save(next:ServiceWorkspaceState){if(blocked.value)throw Error('Sauvegarde bloquée : exporte tes données avant toute modification.');ensureOpenServiceProject(next);const valid=parseServiceWorkspace(next);valid.projects.forEach(ensureVisualPeriods);try{localStorage.setItem(KEY,JSON.stringify(valid))}catch{throw Error('Sauvegarde locale impossible. Libère de l’espace ou exporte ton projet.')}lib.value=valid}
function update(fn:(p:ServiceProject)=>void){try{if(!active.value)return false;const before=copy(active.value),next=copy(lib.value),p=next.projects.find(p=>p.id===before.id)!;fn(p);if(p.lines.length>Math.max(1,before.lines.length))throw Error('Une seule ligne par projet Desserte.');validateServiceProject(p);if(JSON.stringify(p)===JSON.stringify(before))return true;save(next);const h=history.get(p.id)??{undo:[],redo:[]};h.undo.push(before);if(h.undo.length>80)h.undo.shift();h.redo=[];history.set(p.id,h);return true}catch(e){fail(e);return false}}
function changeLibrary(fn:(s:ServiceWorkspaceState)=>void){try{const s=copy(lib.value);fn(s);save(s);return true}catch(e){fail(e);return false}}
function setVisualPeriod(projectId:string,id:string){const p=lib.value.projects.find(x=>x.id===projectId);if(!p)return;if(!id){storeDisplay(projectId,{...optionsFor(p),showPeriod:false});return}if(p.periods.some(t=>t.id===id)&&changeLibrary(s=>{s.projects.find(x=>x.id===projectId)!.displayPeriodId=id}))storeDisplay(projectId,{...optionsFor(p),showPeriod:true})}
const canUndo=computed(()=>{void lib.value;return !!active.value&&!!history.get(active.value.id)?.undo.length});const canRedo=computed(()=>{void lib.value;return !!active.value&&!!history.get(active.value.id)?.redo.length})
function undoRedo(dir:'undo'|'redo'){const p=active.value,h=p&&history.get(p.id);if(!p||!h)return;const target=h[dir].at(-1);if(!target)return;if(changeLibrary(s=>{s.projects=s.projects.map(v=>v.id===p.id?{...target,displayPeriodId:p.displayPeriodId}:v)})){h[dir].pop();h[dir==='undo'?'redo':'undo'].push(copy(p));panel.value='layers'}}
function resetSelection(){connectionOpen.value=false;panel.value='layers';missionId.value='';stationId.value='';routeId.value='';tool.value='select';preview.value=false}
function activate(id:string){const wasPreview=preview.value;if(id===lib.value.activeId){modal.value=null;return true}const saved=lib.value.saved.find(r=>r.project.id===id),wasOpen=lib.value.openIds.includes(id);if(!wasOpen&&!saved)return false;if(changeLibrary(s=>{if(!s.openIds.includes(id)){if(s.openIds.length===2)throw Error('Ferme un onglet avant d’ouvrir un troisième projet.');s.projects.push(copy(saved!.project));s.openIds.push(id)}s.activeId=id})){if(saved&&!wasOpen)storeDisplay(id,saved.display);resetSelection();preview.value=wasPreview;modal.value=null;return true}return false}
const replacingProject=ref<string|null>(null)
function newProject(){
 if(blocked.value||busy.value)return
 if(lib.value.openIds.length===2){replacingProject.value=lib.value.activeId;modal.value='replace-project';return}
 const p=createServiceProject(projectName.value.trim()||nextServiceName())
 if(changeLibrary(s=>{if(s.openIds.length===2)throw Error('Ferme un onglet avant de créer un troisième projet.');s.projects.push(p);s.openIds.push(p.id);s.activeId=p.id})){resetSelection();modal.value=null;projectName.value=''}
}
function nextServiceName(){const names=new Set([...lib.value.projects,...lib.value.saved.map(r=>r.project)].map(p=>p.name));let n=1;while(names.has('Projet '+n))n++;return 'Projet '+n}
function confirmReplaceProject(keep:boolean){
 const id=replacingProject.value,previous=lib.value.projects.find(p=>p.id===id)
 if(!id||!previous||blocked.value||busy.value)return
 const next=createServiceProject(projectName.value.trim()||nextServiceName())
 if(changeLibrary(s=>{replaceServiceTab(s,id,next,keep,optionsFor(previous))})){history.delete(id);replacingProject.value=null;modal.value=null;projectName.value='';resetSelection()}
}
function importPublicProject(project:ServiceProject,display:ServiceDisplayOptions,fromAdd=false):'opened'|false{
 // The explicit Add line → Library action can use its empty tab rather than
 // consuming a third one. Ordinary library browsing still opens a new copy.
 const blank=fromAdd&&active.value&&!active.value.lines.length?active.value.id:undefined
 const next=copy(project);if(!blank&&lib.value.openIds.length>=2){notice.value='Ferme un onglet puis ouvre à nouveau cette création.';return false}
 if(!changeLibrary(s=>{if(s.projects.some(p=>p.id===next.id)||s.saved.some(r=>r.project.id===next.id))throw Error('Identifiant déjà utilisé.');if(blank){const target=s.projects.find(p=>p.id===blank);if(!target||target.lines.length)throw Error('Le projet vierge a changé.');s.projects=s.projects.map(p=>p.id===blank?next:p);s.openIds=s.openIds.map(id=>id===blank?next.id:id)}else{s.projects.push(next);s.openIds.push(next.id)}s.activeId=next.id}))return false
 if(blank)history.delete(blank);storeDisplay(next.id,display);resetSelection();modal.value=null;notice.value='Création ouverte, non enregistrée.';return 'opened'
}
const closingProject=ref<string|null>(null)
function closeProject(id:string,remove=false){if(remove){if(window.confirm('Supprimer définitivement ce projet de desserte ?'))manageSaved(id,'delete');return}closingProject.value=id;modal.value='close-project'}
function finishCloseProject(keep:boolean){const id=closingProject.value,p=lib.value.projects.find(p=>p.id===id);if(!id||!p)return;if(changeLibrary(s=>{if(keep){const exists=s.saved.some(r=>r.project.id===id);saveServiceSnapshot(s,p,optionsFor(p),exists?undefined:p.name)}s.openIds=s.openIds.filter(x=>x!==id);s.projects=s.projects.filter(p=>p.id!==id);if(s.activeId===id)s.activeId=s.openIds[0]??null;if(s.openIds.length<2)s.split=false})){history.delete(id);closingProject.value=null;modal.value=null;resetSelection()}}
const savedProjects=computed(()=>lib.value.saved.map(r=>({id:r.project.id,name:r.project.name,mode:'service' as const})))
function manageSaved(id:string,action:'rename'|'duplicate'|'delete',name?:string){const record=lib.value.saved.find(r=>r.project.id===id);if(!record)return false;if(action==='export'){download(new Blob([serializeServiceProject(record.project,record.display)],{type:'application/json'}),record.project.name.replace(/[\\/:*?"<>|]/g,'_')+'.clu');return true}return changeLibrary(s=>{if(action==='delete'){s.saved=s.saved.filter(r=>r.project.id!==id);return}if(!name?.trim())throw Error('Nom requis');if(action==='duplicate')saveServiceSnapshot(s,record.project,record.display,name);else {s.saved=s.saved.map(r=>r.project.id===id?{...r,project:{...r.project,name:name.trim()}}:r);const working=s.projects.find(p=>p.id===id);if(working)working.name=name.trim()}})}
function chooseLine(id:string){if(!active.value)return;selections.value={...selections.value,[active.value.id]:id};resetSelection()}
function mutateLine(fn:(l:ServiceLine,p:ServiceProject)=>void){const id=line.value?.id;return update(p=>{const l=p.lines.find(l=>l.id===id);if(!l)throw Error('Crée d’abord une ligne.');fn(l,p)})}
function openLine(edit=false){editLine.value=edit;draftIdentity.value=edit&&line.value?.identity?copy(line.value.identity):undefined;draftCustom.value=undefined;lineForm.value=edit&&line.value?{name:line.value.name,mode:line.value.mode,index:line.value.index,color:line.value.color}:{name:'',mode:'METRO',index:'',color:'#16894d'};modal.value='line'}
function openCommunity(){const l=line.value,f=lineForm.value;if(l&&(l.name!==f.name||l.mode!==f.mode||l.index!==f.index||l.color!==f.color||JSON.stringify(l.identity)!==JSON.stringify(draftIdentity.value))&&!window.confirm('Ouvrir la bibliothèque sans enregistrer les modifications de cette ligne ?'))return;emit('open-community')}
function finishLine(){const f=lineForm.value;if(!f.name.trim())return;if(editLine.value){if(mutateLine(l=>{const previousMode=l.mode,previousIndex=l.index;Object.assign(l,{...f,name:f.name.trim()});const available=[...(draftCustom.value?[draftCustom.value]:[]),...(l.customIndices??[]),...indices.indices];if(draftIdentity.value&&draftIdentity.value.mode===f.mode&&indexBadge(draftIdentity.value,available).label===f.index){l.identity=copy(draftIdentity.value);if(draftCustom.value)l.customIndices=copy([...new Map([...(l.customIndices??[]),draftCustom.value].map(i=>[i.id,i])).values()])}else if(previousMode!==f.mode||previousIndex!==f.index)delete l.identity}))modal.value=null}else{const l=createServiceLine(f.name,f.mode,f.index,f.color);if(update(p=>p.lines.push(l))){chooseLine(l.id);modal.value=null}}}
function deleteLine(id:string){if(!window.confirm('Supprimer cette ligne et ses missions ?'))return;if(update(p=>{p.lines=p.lines.filter(l=>l.id!==id)}))resetSelection()}
function openStations(){if(!line.value){notice.value='Crée d’abord une ligne.';return}names.value='';const selected=panel.value==='station'?stationId.value:'';branchSide.value=selected?displayStationSide(line.value,selected):'left';visualAfter.value=selected||orderedStations.value.at(-1)?.id||'';modal.value='stations'}
function finishStations(){if(mutateLine(l=>addGridStops(l,names.value.split(/\r?\n/),branchSide.value,visualAfter.value||null))){modal.value=null;panel.value='layers';tool.value='select'}}
function openMission(){if(!line.value){notice.value='Crée d’abord une ligne.';return}missionForm.value={code:'',color:nextMissionColor(line.value),hideName:false,frequency:0};modal.value='mission'}
function finishMission(){let id='';const f=missionForm.value;if(mutateLine((l,p)=>{const m=makeAutomaticMission(l,f.code);m.color=f.color;m.hideName=f.hideName;m.frequencies[sharedFrequencyPeriod(p)]=Number(f.frequency);id=m.id})){missionId.value=id;panel.value='mission';tool.value='select';modal.value=null}}
function selectMission(id:string){missionId.value=id;const m=line.value?.missions.find(m=>m.id===id);if(m)routeId.value=m.routeId;panel.value='mission';tool.value='select'}
function selectStation(id:string){if(tool.value==='delete'){deleteStation(id);return}stationId.value=id;routeId.value=stationRoute(line.value!,id)?.id??'';branchSide.value=displayStationSide(line.value!,id);panel.value='station'}
function clickCell(mid:string,sid:string){if(!line.value)return;selectMission(mid);mutateLine(l=>{const m=l.missions.find(m=>m.id===mid)!;toggleAutomaticStop(l,m,sid)})}
function changeMissionStop(mid:string,sid:string,e:Event){const el=e.target as HTMLInputElement;const m=line.value?.missions.find(m=>m.id===mid);if(m&&m.servedIds.includes(sid)!==el.checked)clickCell(mid,sid);el.checked=!!line.value?.missions.find(m=>m.id===mid)?.servedIds.includes(sid)}
function editMission(fn:(m:ServiceMission)=>void){const id=missionId.value;mutateLine(l=>{const m=l.missions.find(m=>m.id===id);if(m)fn(m)})}
function renameStation(value:string){if(value.trim())mutateLine(l=>{const s=l.stations.find(s=>s.id===stationId.value);if(s){s.name=value.trim();if(s.details)s.details.name=s.name}})}
function freq(value:string){const n=Number(value);if(!Number.isFinite(n)||n<0)return;const id=active.value&&sharedFrequencyPeriod(active.value);if(id)editMission(m=>{m.frequencies[id]=n})}
function doTool(t:typeof tool.value){if(t!=='select'&&!line.value){notice.value='Crée ou importe d’abord une ligne.';return}tool.value=t;preview.value=false;if(t==='stop')openStations();if(t==='select')panel.value='layers'}
function prepareImport(kind:'projects'|'presets'){if(active.value?.lines.length){notice.value='Ouvre un projet vierge pour importer une autre ligne.';return}indexEditing.value=false;pickerError.value='';query.value='';presetMode.value=kind==='projects'?'projects':'METRO';importChoices.value=[];importSelected.value=[];modal.value='import'}
function fromClassic(p:ClassicProjectData,name:string,preferGeo=false){return p.line.cluGeography&&(preferGeo||!p.line.topology?.length)?importGeographicLines(p.line.cluGeography,p.customIndices):importSchematicLines(p,name)}
function setChoices(ls:ServiceLine[]){if(!ls.length)throw Error('Aucune ligne exploitable dans ce projet.');importChoices.value=ls;importSelected.value=[ls[0].id]}
async function loadSource(key:string,kind:'project'|'preset'){
 if(busy.value||!active.value||active.value.lines.length)return
 const projectId=active.value.id;busy.value=true;pickerError.value=''
 try{
  await waitForLoaderPaint()
  let ls:ServiceLine[]
  if(kind==='project'){
   const s=props.sources.find(s=>s.mode+':'+s.entry.id===key);if(!s)throw Error('Projet introuvable.')
   ls=fromClassic(s.entry.project,s.entry.name,s.mode==='geographic')
  }else{
   const item=indexChoices.value.find(i=>i.key===key)
   if(!item||statusFor(key)!=='available'||!('$builtinLineIndex' in item.identity))throw Error('Préréglage indisponible.')
   const {mode,$builtinLineIndex:{index}}=item.identity
   const p=await getPreset(mode,item.identity);if(!p)throw Error('Ligne introuvable.')
   ls=importDessertePreset(p,item.label,mode,index)
  }
  if(props.enabled===false||active.value?.id!==projectId||active.value.lines.length||modal.value!=='import')return
  setChoices(ls)
  if(ls.length===1){finishImport();if(modal.value==='import')pickerError.value=notice.value}
 }catch(e){pickerError.value=e instanceof Error?e.message:'Import impossible.'}
 finally{busy.value=false}
}
function finishImport(){const ls=importChoices.value.filter(l=>importSelected.value.includes(l.id));if(ls.length&&update(p=>p.lines.push(copy(ls[0])))){chooseLine(ls[0].id);modal.value=null;notice.value=ls[0].importNote?.startsWith('Certains itinéraires')?ls[0].importNote:''}else if(ls.length)pickerError.value=notice.value}
function download(data:Blob,name:string){const url=URL.createObjectURL(data),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),30000)}
function exportProject(){if(active.value)download(new Blob([serializeServiceProject(active.value,optionsFor(active.value))],{type:'application/json'}),active.value.name+'.clu')}
function downloadAll(){
 if(blocked.value)return
 const records=new Map(lib.value.saved.map(r=>[r.project.id,r]))
 for(const project of lib.value.projects)records.set(project.id,{project,display:optionsFor(project)})
 const archive={type:'CLU_SERVICE_LIBRARY',entries:[...records.values()].map(r=>JSON.parse(serializeServiceProject(r.project,r.display)))}
 download(new Blob([JSON.stringify(archive,null,2)],{type:'application/json'}),'CLU-projets-desserte.json')
}
function importArchive(raw:unknown){
 try{
  const data=raw as {type?:string;entries?:unknown}
  if(data?.type!=='CLU_SERVICE_LIBRARY'||!Array.isArray(data.entries))throw Error('Sauvegarde Desserte invalide.')
  const entries=data.entries.map(restoreServiceProject)
  if(!changeLibrary(s=>{for(const r of entries)saveServiceSnapshot(s,r.project,r.display,r.project.name)}))return false
  notice.value='Sauvegarde importée dans Mes projets.'
  return true
 }catch(e){fail(e);return false}
}
function register(id:string,el:unknown){if(el)tables.set(id,el as InstanceType<typeof ServiceTable>);else tables.delete(id)}
// Render an independent, non-interactive export, so the choice of table never
// alters the editor or the project preferences (including in split mode).
const exportSummary=ref(true),exportTable=ref<InstanceType<typeof ServiceTable>>()
const exportJob=shallowRef<{line:ServiceLine;periodId:string;periodName:string;options:ServiceDisplayOptions}|null>(null)
async function prepareExportSvg(p:ServiceProject){
 const l=lineFor(p);if(!l)throw Error('Ajoute une ligne avant d’exporter.')
 exportJob.value={line:copy(l),periodId:sharedFrequencyPeriod(p),periodName:periodFor(p).name,options:normalizeServiceDisplay({...optionsFor(p),showSummary:exportSummary.value})}
 try{await nextTick();const result=exportTable.value?.exportSvg();if(!result)throw Error('Le rendu du schéma a échoué.');return result}finally{exportJob.value=null}
}
function shareSource():ShareSource|undefined{const p=active.value;if(!p||blocked.value||busy.value)return;if(!lineFor(p)){notice.value=tr('Ajoute une ligne avant de partager.','Add a line before sharing.');return}return {name:p.name,type:'service',project:JSON.parse(serializeServiceProject(p,optionsFor(p)))}}
async function shareCover(){const p=active.value;if(!p||busy.value)throw Error('Aperçu indisponible.');busy.value=true;const previous=exportSummary.value;try{exportSummary.value=optionsFor(p).showSummary;return await svgCover(await prepareExportSvg(p))}finally{exportSummary.value=previous;busy.value=false}}
function demo(){const p=createServiceProject('Découverte de la desserte');const l=createServiceLine('RER fictif','RER','D','#16894d');p.lines.push(l);const r=l.routes[0];const stations=addStations(l,r.id,['Creil','Chantilly – Gouvieux','Orry-la-Ville','Survilliers – Fosses','Louvres','Goussainville','Paris Gare du Nord']);const m=makeMission(l,r.id,stations[0].id,stations[6].id,'OMNI');m.frequencies[p.periods[0].id]=4;const exp=makeMission(l,r.id,stations[0].id,stations[6].id,'EXPR',true);exp.servedIds.push(stations[1].id);exp.frequencies[p.periods[0].id]=2;const short=makeMission(l,r.id,stations[3].id,stations[6].id,'COURT');short.frequencies[p.periods[0].id]=4;if(changeLibrary(s=>{if(s.openIds.length===2)throw Error('Ferme un onglet avant d’ouvrir la démonstration.');s.projects.push(p);s.openIds.push(p.id);s.activeId=p.id})){resetSelection()}}
function key(e:KeyboardEvent){if(props.enabled===false)return;if(document.querySelector('.p-dialog-mask')&&e.key!=='Escape')return;if(e.target instanceof HTMLElement&&e.target.closest('input,textarea,select,[contenteditable]'))return;if(e.key==='Escape'&&!busy.value){modal.value=null;panel.value='layers'}}
onMounted(()=>{try{const raw=localStorage.getItem(KEY);if(raw){let display={};try{display=JSON.parse(localStorage.getItem('clu.desserte.display.v1')??'{}')}catch{}lib.value=parseServiceWorkspace(JSON.parse(raw),display)}const next=copy(lib.value);ensureOpenServiceProject(next);save(next)}catch{blocked.value=true;notice.value='Sauvegarde Desserte illisible. Elle n’a pas été écrasée.'}try{const display=JSON.parse(localStorage.getItem('clu.desserte.display.v1')??'{}');for(const [id,o] of Object.entries(display??{})){if(lib.value.projects.some(p=>p.id===id))tableOptions.value[id]=normalizeServiceDisplay(o)}}catch{}window.addEventListener('keydown',key,true)})
onBeforeUnmount(()=>window.removeEventListener('keydown',key,true))
watch(line,()=>{if(!line.value?.missions.some(m=>m.id===missionId.value))missionId.value='';if(!line.value?.stations.some(s=>s.id===stationId.value))stationId.value='';if(!line.value?.routes.some(r=>r.id===routeId.value))routeId.value=line.value?.routes[0]?.id??''})
const value=(e:Event)=>(e.target as HTMLInputElement).value
const named=(id:string)=>line.value?.stations.find(s=>s.id===id)?.name??id
const tabs=computed(()=>lib.value.openIds.map(id=>lib.value.projects.find(p=>p.id===id)!).filter(Boolean))
const activeProjectId=computed(()=>lib.value.activeId),activeProjectName=computed(()=>active.value?.name)
const isSplit=computed(()=>lib.value.split),isPreview=computed(()=>preview.value)
const splitRatio=ref(50), root=ref<HTMLElement>()
function setSplit(v:boolean){if(v&&lib.value.openIds.length!==2)return;if(changeLibrary(s=>{s.split=v}))nextTick(()=>{for(const pane of root.value?.querySelectorAll('.service-paper-scroll')??[]){pane.scrollLeft=0;pane.scrollTop=0}})}
function setPreview(v:boolean){preview.value=v;if(v)tool.value='select'}
function fitTable(){const pane=root.value?.querySelector('.service-pane.selected .service-paper-scroll');if(pane){pane.scrollLeft=0;pane.scrollTop=0}}
function resizeSplit(e:PointerEvent){if(e.button!==0)return;const el=e.currentTarget as HTMLElement;const parent=el.parentElement;if(!parent)return;const rect=parent.getBoundingClientRect();e.preventDefault();el.setPointerCapture(e.pointerId);const move=(ev:PointerEvent)=>{if(ev.pointerId!==e.pointerId)return;const v=splitRatioAt(ev.clientX,rect.left,rect.width);if(v!==null)splitRatio.value=v};const end=()=>{el.removeEventListener('pointermove',move);el.removeEventListener('pointerup',end);el.removeEventListener('pointercancel',end);el.removeEventListener('lostpointercapture',end)};el.addEventListener('pointermove',move);el.addEventListener('pointerup',end);el.addEventListener('pointercancel',end);el.addEventListener('lostpointercapture',end)}
function splitKey(e:KeyboardEvent){if(!['ArrowLeft','ArrowRight','Home'].includes(e.key))return;e.preventDefault();splitRatio.value=e.key==='Home'?50:Math.max(25,Math.min(75,splitRatio.value+(e.key==='ArrowLeft'?-5:5)))}
function saveCurrent(){const p=active.value;if(!p)return false;if(!lib.value.saved.some(r=>r.project.id===p.id)){saveCopy();return true}return changeLibrary(s=>{saveServiceSnapshot(s,p,optionsFor(p))})}
function deleteSelection(){if(preview.value)return;if(panel.value==='station'&&station.value)deleteStation(station.value.id);else if(panel.value==='mission'&&mission.value)deleteMission(mission.value.id);else if(panel.value==='line'&&line.value)deleteLine(line.value.id)}
function shortcutReady(){return props.enabled!==false&&!props.customizing&&!modal.value&&!connectionOpen.value&&!busy.value&&!blocked.value}
function openProjects(){emit('open-projects')}
function openFile(){modal.value=null;emit('open-file')}
function renameProject(id:string){const p=lib.value.projects.find(p=>p.id===id);if(!p)return;const name=window.prompt('Nom du projet',p.name)?.trim().slice(0,80);if(name)changeLibrary(s=>{const target=s.projects.find(p=>p.id===id);if(target)target.name=name})}
function saveCopy(){const p=active.value;if(!p)return;const name=window.prompt('Nom de la copie',p.name+' — copie')?.trim().slice(0,80);if(!name)return;if(changeLibrary(s=>{saveServiceSnapshot(s,p,optionsFor(p),name)}))notice.value='Copie enregistrée dans Mes projets.'}
const tableOptions=ref<Record<string,ServiceDisplayOptions>>({})
function optionsFor(p:ServiceProject){return tableOptions.value[p.id]??defaultServiceDisplay}
function storeDisplay(id:string,options:ServiceDisplayOptions){tableOptions.value={...tableOptions.value,[id]:normalizeServiceDisplay(options)};try{localStorage.setItem('clu.desserte.display.v1',JSON.stringify(tableOptions.value))}catch{notice.value='Préférences d’affichage non enregistrées.'}}
function setTableOption(key:keyof ServiceDisplayOptions,v:boolean|number|string){if(active.value)storeDisplay(active.value.id,normalizeServiceDisplay({...optionsFor(active.value),[key]:v}))}
function openDisplay(){modal.value='display'}
async function openExport(format:DirectFormat='png'){
 const p=active.value;if(!p||busy.value)return;if(!lineFor(p)){notice.value=tr('Ajoute une ligne avant d’exporter.','Add a line before exporting.');return}
 const job=JSON.stringify([p,optionsFor(p)]),name=lineFor(p)?.name??p.name
 busy.value=true;notice.value='';exportSummary.value=optionsFor(p).showSummary
 let removeLoader:(()=>void)|undefined
 try{
  removeLoader=await exportLoaderPaint(!!props.english)
  const raw=await prepareExportSvg(p),doc=new DOMParser().parseFromString(raw,'image/svg+xml')
  doc.querySelector('[data-clu-signature]')?.remove()
  if(props.enabled===false||active.value?.id!==p.id||job!==JSON.stringify([active.value,optionsFor(p)]))throw Error('Le document a changé.')
  await downloadDirect(format,name,new XMLSerializer().serializeToString(doc.documentElement),!!props.english)
 }catch(e){notice.value=e instanceof Error?e.message:'Export impossible.'}
 finally{removeLoader?.();busy.value=false}
}
function editStationDetail(key:'accessible'|'future'|'closed'|'outOfFareZone'|'terminus',v:boolean|'undefined'){const id=stationId.value;mutateLine(l=>{const s=l.stations.find(s=>s.id===id);if(s)setServiceStationFlag(s,key,v)})}
watch(()=>props.enabled,enabled=>{if(!enabled){modal.value=null;connectionOpen.value=false;notice.value=''}})
defineExpose({shareSource,shareCover,savedProjects,manageSaved,importPublicProject,tabs,activeProjectId,activeProjectName,isSplit,isPreview,canUndo,canRedo,activate,newProject,closeProject,renameProject,setSplit,setPreview,fitTable,undoRedo,openProjects,openFile,saveCopy,exportProject,downloadAll,importArchive,prepareImport,openDisplay,openExport,saveCurrent,deleteSelection,shortcutReady})
</script>
<template>
<div ref="root" class="service-workspace classic-body geo-body" :class="{'hide-panel':!customizing&&(preview||!active)}">
 <section v-if="!active" class="classic-canvas service-welcome classic-glass"><div><Icon name="desserte" :size="40"/><h2> {{tr('Projet indisponible','Project unavailable')}} </h2><button class="geo-primary" @click="newProject()"> {{tr('Créer un projet','Create a project')}} </button><button @click="openProjects"> {{tr('Mes projets','My projects')}} </button></div></section>
 <aside v-if="!active&&customizing" class="classic-inspector classic-glass geo-inspector"><div id="clu-customize-service" class="clu-customize-host"/></aside><template v-if="active"><section :inert="customizing" class="geo-canvas service-canvas" :class="{'geo-tools-right':toolDock==='right','geo-tools-bottom':toolDock==='bottom','geo-tools-top':toolDock==='top','service-preview':preview}"><div v-if="!preview" class="geo-toolbar classic-glass" role="group" aria-label="Outils de desserte"><button v-for="t in serviceTools" :key="t.id" :data-creation-tool-id="t.id" :title="tr(t.fr,t.en)" :aria-label="tr(t.fr,t.en)" :class="{'geo-tool-active':tool===t.id}" :aria-pressed="t.id==='center'?undefined:tool===t.id" @click="t.id==='center'?fitTable():doTool(t.id)"><Icon :name="t.icon" :size="21"/><span>{{tr(t.fr,t.en)}}</span></button></div>
 <div class="service-panes geo-panes" :class="{'geo-side-by-side':lib.split}" :style="{'--geo-top':splitRatio+'fr','--geo-bottom':(100-splitRatio)+'fr'}"><template v-for="(p,i) in panes" :key="p.id"><div v-if="i===1" class="geo-divider project-divider" role="separator" aria-orientation="vertical" aria-label="Redimensionner les tableaux" :aria-valuenow="Math.round(splitRatio)" :aria-valuemin="25" :aria-valuemax="75" tabindex="0" @pointerdown="resizeSplit" @keydown="splitKey" @dblclick="splitRatio=50"/><section class="service-pane geo-pane" :class="{selected:p.id===active.id,'pane-bottom':i===1}" @pointerdown="p.id!==active.id&&activate(p.id)"><div v-if="lib.split&&!preview" class="service-pane-head"><strong>{{p.name}}</strong><span v-if="lineFor(p)">{{lineFor(p)?.name}}</span><select v-if="lineFor(p)" :value="optionsFor(p).showPeriod===false?'':periodFor(p).id" aria-label="Période" @change="setVisualPeriod(p.id,value($event))"><option value=""> {{tr('Masquer','Hide')}} </option><option v-for="period in p.periods" :key="period.id" :value="period.id">{{period.name}}</option></select></div><div v-if="lineFor(p)" class="service-paper-scroll"><div class="service-paper"><ServiceTable :ref="el=>register(p.id,el)" :line="lineFor(p)!" :period-id="sharedFrequencyPeriod(p)" :visual-period="true" :period-name="periodFor(p).name" :show-frequency="optionsFor(p).showFrequency" :row-height="optionsFor(p).rowHeight" :column-width="optionsFor(p).missionWidth" :options="optionsFor(p)" :interactive="!preview&&p.id===active.id" :draggable-stations="tool!=='delete'" @move-station="moveOnPlan" :selected-mission="p.id===active.id?missionId:undefined" :selected-station="p.id===active.id?stationId:undefined" @station="selectStation" @mission="selectMission" @cell="clickCell"/></div></div><div v-else class="service-empty"><Icon name="desserte" :size="40"/><h2> {{tr('Ajoute ta première ligne','Add your first line')}} </h2><p> {{tr('Tu peux créer un réseau fictif ou reprendre une ligne existante.','You can create a fictional network or reuse an existing line.')}} </p><button class="primary" @click="modal='add-line'"> {{tr('Ajouter une ligne','Add a line')}} </button></div></section></template></div></section>
 <aside v-if="!preview||customizing" class="service-inspector classic-inspector classic-glass geo-inspector"><div class="classic-panel-resize" role="separator" aria-orientation="vertical" tabindex="0" aria-label="Redimensionner le panneau" @pointerdown="emit('panel-resize',$event)" @keydown="emit('panel-key',$event)" @dblclick="emit('panel-reset')"/><div id="clu-customize-service" v-show="customizing" class="clu-customize-host"/><div v-show="!customizing" class="classic-panel-head service-inspector-head"><button v-if="panel!=='layers'" :title="tr('Retour','Back')" @click="panel='layers'"><Icon name="back"/></button><Icon v-else name="layers"/><b>{{panel==='station'?tr('Propriétés de l’arrêt','Station properties'):panel==='mission'?tr('Propriétés de la mission','Mission properties'):tr('Projet et calques','Project and layers')}}</b></div><div v-show="!customizing" class="geo-panel-content service-inspector-content" :class="{'geo-properties-open':panel!=='layers'}">
 <template v-if="panel==='station'&&station">
  <label> {{tr('Nom de l’arrêt','Station name')}} <input :value="station.name" @change="renameStation(value($event))"/></label>
  <label> {{tr('Accessibilité UFR','Wheelchair accessibility')}} <select :value="String(station.details?.accessible??'undefined')" @change="editStationDetail('accessible',value($event)==='undefined'?'undefined':value($event)==='true')"><option value="undefined"> {{tr('Non renseignée','Not specified')}} </option><option value="true"> {{tr('Accessible','Accessible')}} </option><option value="false"> {{tr('Non accessible','Not accessible')}} </option></select></label>
  <label v-for="flag in [{key:'future',label:tr('Arrêt futur','Future station')},{key:'closed',label:tr('Arrêt fermé','Closed station')},{key:'outOfFareZone',label:tr('Hors zone tarifaire','Outside fare zone')}] as const" :key="flag.key" class="service-check"><input type="checkbox" :checked="!!station.details?.[flag.key]" @change="editStationDetail(flag.key,($event.target as HTMLInputElement).checked)"/> {{flag.label}}</label>
  <button type="button" class="geo-connections-action" @click="beginConnections"><Icon name="branch"/><span> {{tr('Correspondances','Interchanges')}} </span><small>{{station.details?.connections.length??0}}</small><Icon name="chevron"/></button>
  <div class="service-connection-chips"><template v-for="(b,i) in connectionBadges(station.details?.connections??[],line?.customIndices??[],station.details?.customConnections??[])" :key="i"><img v-if="b.image" :src="b.image" class="service-picker-picto" :alt="b.label"/><span v-else class="service-index" :style="{background:b.color}">{{b.label}}</span></template></div>
  <section class="service-layer-section"><b> {{tr('Position sur le schéma','Position on diagram')}} </b><div class="service-side-picker"><button v-for="o in sideChoices" :key="o.id" type="button" :class="{selected:displayStationSide(line!,station.id)===o.id}" @click="changeStationSide(o.id)"><Icon :name="o.icon"/>{{o.label}}</button></div><label> {{tr('Échanger avec','Swap with')}} <select value="" aria-label="Échanger avec un arrêt" @change="exchangePosition(value($event));($event.target as HTMLSelectElement).value=''"><option value=""> {{tr('Choisir un arrêt','Choose a station')}} </option><option v-for="s in orderedStations.filter(s=>s.id!==station.id)" :key="s.id" :value="s.id">{{s.name}}</option></select></label><label> {{tr('Insérer après','Insert after')}} <select :value="stationPosition" @change="changeStationPosition(value($event))"><option value=""> {{tr('Au début du schéma','At the start of the diagram')}} </option><option v-for="s in orderedStations.filter(s=>s.id!==station.id)" :key="s.id" :value="s.id">{{s.name}}</option></select></label></section>
 </template>
 <template v-else-if="panel==='mission'&&mission&&line"><label> {{tr('Nom de la mission','Mission name')}} <input :value="mission.code" @change="editMission(m=>{m.code=value($event).trim()})"/></label><label> {{tr('Couleur de la mission','Mission color')}} <input type="color" :value="mission.color??line.color" @change="editMission(m=>{m.color=value($event)})"/></label><label class="service-check"><input type="checkbox" :checked="mission.hideName??false" @change="editMission(m=>{m.hideName=($event.target as HTMLInputElement).checked})"/> {{tr('Masquer le nom de la mission','Hide mission name')}} </label><label> {{tr('Trains par heure','Trains per hour')}} <input type="number" min="0" max="120" step="any" :value="missionFrequency(mission,active!)" @change="freq(value($event))"/></label><div class="service-layer-section"><b> {{tr('Arrêts desservis','Served stops')}} </b><small class="service-muted">Coche les arrêts ici ou clique directement sur la colonne de la mission. Les terminus sont calculés automatiquement.</small><label v-for="s in orderedStations" :key="s.id" class="service-check service-stop-check"><input type="checkbox" :checked="mission.servedIds.includes(s.id)" @change="changeMissionStop(mission.id,s.id,$event)"/>{{s.name}}</label></div></template>
 <template v-else><strong>{{active.name}}</strong><div class="service-section-head"><b>{{active.lines.length>1?'Lignes conservées (ancien projet)':tr('Ligne du projet','Line of the project')}}</b><button v-if="!active.lines.length" class="geo-primary" @click="modal='add-line'"><Icon name="plus"/> {{tr('Créer une ligne','Create a line')}} </button></div><div v-for="l in active.lines" :key="l.id" class="service-line-row" :class="{selected:line?.id===l.id}" :style="{'--line-color':l.color}"><button class="service-line-name" @click="chooseLine(l.id)"><img v-if="l.identity&&indexBadge(l.identity,l.customIndices??[]).image" :src="indexBadge(l.identity,l.customIndices??[]).image" class="service-picker-picto" :alt="l.index"/><span v-else class="service-index" :style="{background:l.color}">{{l.index||'•'}}</span><span>{{l.name}}</span></button><button :title="tr('Modifier','Edit')" @click="chooseLine(l.id);openLine(true)"><Icon name="edit" :size="15"/></button><button class="danger" :title="tr('Supprimer','Delete')" @click="deleteLine(l.id)"><Icon name="trash" :size="15"/></button></div>
 <template v-if="line"><button v-if="canAlignBranches" type="button" class="service-align-branches" @click="alignBranches"><Icon name="branch" :size="16"/> {{tr('Aligner les branches','Align branches')}} </button><section class="service-layer-section"><div class="service-section-head"><b>Arrêts ({{orderedStations.length}})</b><button :title="tr('Ajouter des arrêts','Add stations')" @click="openStations"><Icon name="plus" :size="17"/></button></div><div v-for="s in orderedStations" :key="s.id" class="service-layer-row" draggable="true" @dragstart="drag={kind:'station',id:s.id};$event.dataTransfer?.setData('text/plain',s.id)" @dragend="drag=null" @dragover.prevent @drop.prevent="dropItem($event,'station',s.id)"><span class="service-grip" title="Glisser pour déplacer">⠿</span><button class="service-layer-name" @click="selectStation(s.id)">{{s.name}}</button><Icon v-if="displayStationSide(line,s.id)==='right'" name="right" :size="13"/><button :title="$clu('Modifier l’arrêt','Edit stop')" @click="selectStation(s.id)"><Icon name="edit" :size="15"/></button><button class="danger" :title="$clu('Supprimer l’arrêt','Delete stop')" @click="deleteStation(s.id)"><Icon name="trash" :size="15"/></button></div><small v-if="!orderedStations.length" class="service-muted">Ajoute les arrêts de ta ligne.</small></section>
 <section class="service-layer-section"><div class="service-section-head"><b>Missions ({{line.missions.length}})</b><button :title="tr('Créer une mission','Create a mission')" @click="openMission"><Icon name="plus" :size="17"/></button></div><div v-for="m in line.missions" :key="m.id" class="service-layer-row" draggable="true" @dragstart="drag={kind:'mission',id:m.id};$event.dataTransfer?.setData('text/plain',m.id)" @dragend="drag=null" @dragover.prevent @drop.prevent="dropItem($event,'mission',m.id)"><span class="service-grip">⠿</span><span class="service-mission-dot" :style="{background:m.color??line.color}"/><button class="service-layer-name" @click="selectMission(m.id)">{{m.code||'Mission sans nom'}}</button><small>{{Number((missionFrequency(m,active)).toFixed(2))}} tr/h</small><button title="Modifier la mission" @click="selectMission(m.id)"><Icon name="edit" :size="15"/></button><button class="danger" title="Supprimer la mission" @click="deleteMission(m.id)"><Icon name="trash" :size="15"/></button></div><small v-if="!line.missions.length" class="service-muted">Crée une mission pour définir sa desserte.</small></section></template>
 <section class="service-layer-section service-period-section"><div class="service-section-head"><b> {{tr('Période d’exploitation','Operating period')}} </b></div><select :value="optionsFor(active).showPeriod===false?'':periodFor(active).id" @change="setVisualPeriod(active.id,value($event))"><option value=""> {{tr('Masquer','Hide')}} </option><option v-for="p in active.periods" :key="p.id" :value="p.id">{{p.name}}</option></select></section></template></div></aside></template>
 <PrimeDialog v-model:visible="connectionOpen" modal :header="'Correspondances · '+(connectionDraft?.$stop.name??'')" :style="{width:'min(900px, 94vw)'}" :dismissable-mask="false"><ConnectionsEditor v-if="connectionOpen&&connectionDraft" v-model:stop="connectionDraft" :visible="true" inline/><template #footer><small v-if="connectionSaveError" role="alert">Modification non enregistrée. Réessaie.</small><small v-else>{{$clu('Modifications enregistrées automatiquement','Changes saved automatically')}}</small><button type="button" class="geo-modal-button" @click="connectionOpen=false"> {{tr('Fermer','Close')}} </button></template></PrimeDialog>
 <div v-if="notice" class="service-notice classic-glass" role="alert"><span>{{notice}}</span><button @click="notice=''"><Icon name="close"/></button></div>
 <Dialog :visible="enabled!==false&&!!modal" management modal :closable="!busy" :style="{width:modal==='import'?'min(890px,94vw)':'min(470px,94vw)'}" :header="modal?({project:'Mes projets de desserte','close-project':tr('Fermer le projet','Close project'),'replace-project':tr('Remplacer un projet','Replace a project'),'add-line':tr('Ajouter une ligne','Add a line'),indices:'Utiliser un indice de ligne',line:editLine?'Modifier la ligne':tr('Créer une ligne','Create a line'),stations:tr('Ajouter des arrêts','Add stations'),mission:tr('Créer une mission','Create a mission'),import:tr('Utiliser un préréglage & lignes personnalisées','Use a preset & custom lines'),display:tr('Affichage · Desserte','Display · Service')} as const)[modal]:''" @update:visible="v=>{if(!v&&!busy)modal=null}">
 <form v-if="modal==='project'" class="service-dialog-body" @submit.prevent="newProject"><label> {{tr('Nom du nouveau projet','Name of the new project')}} <input v-model="projectName" placeholder="Mon réseau" maxlength="80"/></label><button class="primary" type="submit"> {{tr('Créer un projet','Create a project')}} </button><div v-for="{project:p} in lib.saved" :key="p.id" class="service-project-row"><button type="button" @click="activate(p.id);modal=null">{{p.name}}</button><button type="button" class="danger" :title="tr('Supprimer','Delete')" @click="closeProject(p.id,true)"><Icon name="trash"/></button></div><hr/><button type="button" @click="openFile"> {{tr('Importer un fichier CLU','Import a CLU file')}} </button><button type="button" :disabled="!active" @click="exportProject"> {{tr('Exporter le projet CLU','Export the CLU project')}} </button><button type="button" @click="modal=null;demo()"> {{tr('Projet de démonstration','Demo project')}} </button></form>
 <div v-else-if="modal==='close-project'||modal==='replace-project'" class="clu-replace-project clu-close-project">
  <template v-if="modal==='replace-project'">
   <p>Deux projets sont déjà ouverts. Choisis celui que tu veux remplacer.</p>
   <div class="clu-replace-grid">
    <button v-for="p in tabs" :key="p.id" type="button"  :aria-pressed="replacingProject===p.id" :class="{active:replacingProject===p.id}" @click="replacingProject=p.id"><span class="clu-replace-icon"><Icon name="desserte" :size="24"/></span><span class="clu-replace-card-name"><strong>{{p.name}}</strong><small>{{p.id===activeProjectId?'Projet actif':tr('Projet ouvert','Open project')}}</small></span><span class="clu-replace-radio"><Icon v-if="replacingProject===p.id" name="check" :size="14"/></span></button>
   </div>
  </template>
  <div v-else class="clu-close-summary"><span class="clu-replace-icon"><Icon name="desserte" :size="26"/></span><div class="clu-replace-card-name"><strong>{{tabs.find(t=>t.id===closingProject)?.name}}</strong><small>Projet de desserte</small></div></div>
  <div class="clu-replace-warning"><Icon name="alert"/><span>Sans enregistrer, les modifications de cet onglet seront perdues. Les copies déjà enregistrées dans Mes projets sont conservées.</span></div>
  <div class="clu-close-options">
   <button class="clu-close-save" :disabled="blocked" @click="modal==='replace-project'?confirmReplaceProject(true):finishCloseProject(true)"><Icon name="save" :size="20"/><span><strong>{{modal==='replace-project'?'Enregistrer et remplacer':tr('Enregistrer et fermer','Save and close')}}</strong><small>Conserver le projet dans Mes projets</small></span></button>
   <button class="clu-close-discard" :disabled="blocked" @click="modal==='replace-project'?confirmReplaceProject(false):finishCloseProject(false)"><Icon name="close" :size="20"/><span><strong>{{modal==='replace-project'?'Remplacer sans enregistrer':tr('Fermer sans enregistrer','Close without saving')}}</strong><small>Abandonner les modifications de cet onglet</small></span></button>
  </div>
  <div class="clu-replace-actions"><button @click="modal=null;closingProject=null;replacingProject=null"> {{tr('Annuler','Cancel')}} </button></div>
 </div>
 <div v-else-if="modal==='add-line'" class="service-dialog-body"><button class="service-choice" @click="openLine()"><Icon name="plus"/><span><b> {{tr('Créer une ligne','Create a line')}} </b><small>Une ligne entièrement personnalisée.</small></span></button><button class="service-choice" @click="prepareImport('presets')"><Icon name="library"/><span><b>Utiliser un préréglage &amp; lignes personnalisées</b><small>Importer les arrêts d’une ligne ou choisir son identité.</small></span></button><button type="button" class="service-choice" @click="modal=null;emit('open-community')"><Icon name="library"/><span><b>Retrouver un projet dans la bibliothèque</b><small>Découvrir les projets de desserte de la communauté.</small></span><Icon name="chevron"/></button></div>
 <div v-else-if="modal==='indices'" class="service-dialog-body"><button @click="modal=indexEditing?'line':'add-line'">← Retour</button><label> {{tr('Mode de transport','Transport mode')}} <select v-model="indexMode"><option v-for="m in modes" :key="m.id" :value="m.id">{{m.name}}</option><option value="custom">{{$clu('Indices personnalisés','Custom indices')}}</option></select></label><input v-model="indexQuery" placeholder="Rechercher un indice"/><div class="service-index-picker"><button v-for="i in filteredIndices" :key="i.key" type="button" @click="createFromIndex(i.key)"><img v-if="indexBadge(i.identity,i.custom?[i.custom]:indices.indices).image" :src="indexBadge(i.identity,i.custom?[i.custom]:indices.indices).image" class="service-picker-picto" :alt="i.label"/><span v-else class="service-index" :style="{background:indexBadge(i.identity,i.custom?[i.custom]:indices.indices).color}">{{indexBadge(i.identity,i.custom?[i.custom]:indices.indices).label}}</span>{{i.label}}</button></div><p v-if="!filteredIndices.length">Aucun indice disponible.</p></div>
 <form v-else-if="modal==='line'" class="service-dialog-body" @submit.prevent="finishLine"><label> {{tr('Nom de la ligne','Line name')}} <input v-model="lineForm.name" required maxlength="100" placeholder="Métro 19"/></label><label> {{tr('Mode de transport','Transport mode')}} <select v-model="lineForm.mode"><option v-if="!modes.some(m=>m.id===lineForm.mode)" :value="lineForm.mode">{{lineForm.mode}}</option><option v-for="m in modes" :key="m.id" :value="m.id">{{m.name}}</option></select></label><div class="service-field-pair"><label>{{$clu('Indice','Index')}}<input v-model="lineForm.index" maxlength="20"/></label><label> {{tr('Couleur','Color')}} <input v-model="lineForm.color" type="color"/></label></div><template v-if="editLine"><button type="button" class="service-choice" @click="openIndices(true)"><Icon name="desserte"/><span><b>Indices de lignes</b><small>Indices prédéfinis et personnalisés.</small></span><Icon name="chevron"/></button><button type="button" class="service-choice" @click="openCommunity"><Icon name="library"/><span><b> {{tr('Bibliothèque','Library')}} </b><small>Lignes partagées par la communauté.</small></span><Icon name="chevron"/></button></template><button class="primary" type="submit">{{editLine?'Enregistrer':'Créer la ligne'}}</button></form>
 <form v-else-if="modal==='stations'" class="service-dialog-body" @submit.prevent="finishStations"><label>Nom des arrêts<small>Tu peux ajouter plusieurs arrêts en même temps. Saisis un arrêt par ligne.</small><textarea v-model="names" rows="5" required placeholder="Nom des arrêts"/></label><div class="service-side-picker"><button v-for="o in sideChoices" :key="o.id" type="button" :class="{selected:branchSide===o.id}" @click="chooseAddSide(o.id)"><Icon :name="o.icon"/>{{o.label}}</button></div><label v-if="orderedStations.length"> {{tr('Insérer après','Insert after')}} <select v-model="visualAfter"><option value=""> {{tr('Au début du schéma','At the start of the diagram')}} </option><option v-for="s in orderedStations" :key="s.id" :value="s.id">{{s.name}}</option></select></label><button class="primary" type="submit">{{$clu('Ajouter les arrêts','Add stops')}}</button></form>
 <form v-else-if="modal==='mission'" class="service-dialog-body" @submit.prevent="finishMission"><label>Nom / code (facultatif)<input v-model="missionForm.code" placeholder="DOCA" maxlength="40"/></label><label> {{tr('Couleur de la mission','Mission color')}} <input v-model="missionForm.color" type="color"/></label><label class="service-check"><input v-model="missionForm.hideName" type="checkbox"/> {{tr('Masquer le nom de la mission','Hide mission name')}} </label><label>Fréquence (trains/h)<input v-model.number="missionForm.frequency" type="number" min="0" max="120" step="any" required/></label><button class="primary">Créer la mission</button></form>
 <div v-else-if="modal==='import'" class="service-dialog-body">
  <template v-if="!importChoices.length">
   <div class="service-preset-manager service-unified-picker" :aria-busy="busy">
    <aside aria-label="Modes de transport"><small>Modes de transport</small><button v-for="m in pickerModes" :key="m.id" type="button" :disabled="busy" :class="{selected:presetMode===m.id}" :aria-pressed="presetMode===m.id" @click="choosePresetMode(m.id)"><img v-if="m.icon" :src="m.icon" class="service-mode-picto" alt=""/><Mode v-else-if="RENDER_MODES.some(id=>id===m.id)" :mode="m.id as Mode" catalog/><Icon v-else :name="m.id==='projects'?'library':'desserte'"/><span>{{m.name}}</span></button></aside>
    <section>
     <div class="service-picker-heading"><b>{{pickerModeName}}</b><input v-model="query" :disabled="busy" placeholder="Rechercher une ligne" aria-label="Rechercher une ligne"/></div>
     <GrillWait v-if="busy" compact label="Chargement de la ligne…"/>
     <template v-else-if="presetMode==='projects'">
      <p class="service-hint">Reprendre le tracé d’un projet ouvert ou enregistré.</p>
      <button v-for="s in filteredSources" :key="s.mode+':'+s.entry.id" type="button" class="service-source-card" @click="loadSource(s.mode+':'+s.entry.id,'project')"><Icon :name="s.mode==='schematic'?'schematic':'geographic'"/><span><b>{{s.entry.name}}</b><small>{{s.mode==='schematic'?'Schématique':tr('Géographique','Geographic')}}</small></span><span>Importer ›</span></button>
      <p v-if="!filteredSources.length" class="service-hint">Aucun projet disponible.</p>
     </template>
     <template v-else>
      <template v-for="group in [{id:'preset',label:'Avec préréglage',description:'Le tracé et les arrêts existants sont importés.',cards:completeCards},{id:'blank',label:'Sans préréglage',description:'Seuls l’indice et l’identité sont repris. Ajoute ensuite tes arrêts.',cards:blankCards}]" :key="group.id">
       <div v-if="group.cards.length" class="service-picker-group"><h3 :class="'service-status-'+group.id"><span aria-hidden="true" class="service-status-dot"/>{{group.label}}</h3><p class="service-hint">{{group.description}}</p><div class="service-preset-choices"><button v-for="i in group.cards" :key="i.key" type="button" :data-preset-kind="group.id" :title="servicePresetReason(i.status)" @click="i.hasPreset?loadSource(i.key,'preset'):chooseBlankIndex(i.key)"><img v-if="i.badge.image" :src="i.badge.image" class="service-picker-picto" alt=""/><span v-else class="service-index" :style="{background:i.badge.color}">{{i.badge.label}}</span><span>{{i.label}}</span><small class="service-preset-state">{{i.hasPreset?'Prêt à importer':'Indice seul'}}</small></button></div></div>
      </template>
      <p v-if="!pickerCards.length" class="service-hint">Aucune ligne disponible.</p>
     </template>
     <p v-if="pickerError" class="service-picker-error" role="alert">{{pickerError}}</p>
    </section>
   </div>
  </template>
  <template v-else><label v-for="l in importChoices" :key="l.id" class="service-check"><input type="radio" :checked="importSelected[0]===l.id" @change="importSelected=[l.id]"/> {{l.name}} · {{l.stations.length}} arrêts</label><p class="service-hint">Une copie indépendante sera créée. Une seule ligne par projet.</p><button class="primary" :disabled="!importSelected.length||busy" @click="finishImport">Importer la sélection</button><p v-if="pickerError" class="service-picker-error" role="alert">{{pickerError}}</p></template>
 </div>

 <div v-else-if="modal==='display'" class="service-dialog-body"><template v-if="active"><label class="service-check"><input type="checkbox" :checked="optionsFor(active).showFrequency" @change="setTableOption('showFrequency',($event.target as HTMLInputElement).checked)"/> Afficher les fréquences</label><label v-for="o in [{key:'showPeriod',name:'Afficher la période d’exploitation'},{key:'showNames',name:'Afficher les noms des missions'},{key:'differentColors',name:'Une couleur différente par mission'},{key:'showConnections',name:'Afficher les correspondances'},{key:'showSummary',name:'Afficher le tableau récapitulatif'}] as const" :key="o.key" class="service-check"><input type="checkbox" :checked="optionsFor(active)[o.key]" @change="setTableOption(o.key,($event.target as HTMLInputElement).checked)"/> {{o.name}}</label><label v-if="optionsFor(active).showSummary">Emplacement du tableau<select :value="optionsFor(active).summaryPosition" @change="setTableOption('summaryPosition',value($event))"><option value="bottom">Sous le schéma</option><option value="left">À gauche</option><option value="right">{{$clu('À droite','Right')}}</option></select></label><label>Espacement des arrêts<select :value="optionsFor(active).rowHeight" @change="setTableOption('rowHeight',Number(value($event)))"><option :value="30">Compact</option><option :value="38"> {{tr('Normal','Normal')}} </option><option :value="46">Aéré</option><option :value="54">Très aéré</option></select></label><label>Largeur des missions<select :value="optionsFor(active).missionWidth" @change="setTableOption('missionWidth',Number(value($event)))"><option :value="98">{{$clu('Normale','Normal')}}</option><option :value="120">Large</option><option :value="150">Très large</option></select></label></template><p v-else>Ouvre un projet pour personnaliser son tableau.</p><button @click="modal=null"> {{tr('Fermer','Close')}} </button></div>

 </Dialog>
 <div v-if="exportJob" aria-hidden="true" style="position:fixed;left:-100000px;top:0;pointer-events:none"><ServiceTable ref="exportTable" :line="exportJob.line" :period-id="exportJob.periodId" :visual-period="true" :period-name="exportJob.periodName" :show-frequency="exportJob.options.showFrequency" :row-height="exportJob.options.rowHeight" :column-width="exportJob.options.missionWidth" :options="exportJob.options" :interactive="false"/></div>
</div>
</template>
<style scoped src="./service.css"></style>
