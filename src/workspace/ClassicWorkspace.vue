<script setup lang="ts">
import { WELCOME_OPEN_EVENT } from "../app/welcome"
import { welcomeText } from "../app/welcome-text"
import {languages, normalizeLocale} from "~/core/locale"
import {translateUI} from "~/locales/translate"
import {projectWorkspaceMode,routeClassicArchive} from '../../core/classic/import-routing.ts'
import {restoreServiceProject} from '../../core/desserte/presentation.ts'
import { loadLibraryImport } from './library-import'
import ShareProjectDialog from './ShareProjectDialog.vue'
import { schematicCover } from './share-cover'
import type { ShareSource } from './library-share'
import { computed, defineAsyncComponent, onMounted, onBeforeUnmount, provide, ref, watch, nextTick, shallowReactive } from 'vue'
import { printableSchematic, printableCanvas } from './schematic-print'
import { schematicPrintScale } from '../../core/schematic/paper-identity.ts'
import GrillWait from './GrillWait.vue'
import { waitForLoaderPaint, exportLoaderPaint } from './export-presentation'
import { bestExportScale, downloadDirect, cropCanvas, cropSvg, measureProtectedIdentity, type DirectFormat } from './export-direct'
import { normalizePaperCrop, noPaperCrop, type PaperCrop } from '../../core/schematic/visual-options'
import { waitForRegionalPreview } from '../app/preview-readiness'
import { getActivePinia } from 'pinia'
import ProjectPane from './ProjectPane.vue'
import { geographicFeatures, emptyGeography, type GeographicCamera, type GeographicStyle } from '../../core/geographic/model.ts'
import type { GeographicExportOptions } from '../../core/geographic/export-layout.ts'
import type { GeographicEditorView } from '../../core/classic/session-view.ts'
import { activeStore, createProjectSession, normalizedSplit, type ProjectSession, type SessionView, type EditorHandle } from './project-sessions'
import { createNativeElement } from '~/core/schematic/nativeBranch'
import { railAt } from '~/core/schematic/dropRail'
import type { ToolPlacementStarter } from '~/core/schematic/toolPlacement'
import { createSharedPlacement } from './shared-placement'
import { splitRatioAt } from './split-workspace'
import { canOpenProject, recoverOpenProjects, nextProjectName, isDefaultProjectName, normalizedProjectRename } from './compact-workspace'
import { readClassicState, readModeWorkspaces, writeModeWorkspaces, migrateClassicLibrary, CLASSIC_KEY, type ClassicState } from './classic-storage'
import { selectionAfterClick, ensureIndependentStops } from './classic-selection'
import { layerRows, filteredRows, metadata, effectiveFlags, protectedSelection, groupLayers, ungroupLayers, toggleFlag, moveLayers, removeLayers, copyLayers, pasteLayers, expandSelection, renameLayerGroup, pruneLayerMetadata, sourceBranchId, type LayerClipboard } from './layer-commands'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useProject, PlacementProjectKey } from '~/stores/useProject'
import { useCustomLineIndices, SessionIndicesKey } from '~/stores/useCustomLineIndices'
import useLocale from '~/composables/useLocale'
import useCluPreviewMode, { PREVIEW_MODES, SessionPreviewKey, type PreviewMode } from '~/composables/useCluPreviewMode'
import useLoadProject from '~/composables/useLoadProject'
import { useColorMode } from '~/src/app/services'
import Icon from './Icon.vue'
import { dockedDialogKey, pushDockedDialog, type DockedDialogEntry } from './docked-dialog'
import { defaults, creationTools, geographicToolbarTools, serviceToolbarTools, accentThemes, readPreferences, readModePreferences, writeModePreferences, readModeToolbar, writeModeNav, defaultToolbar, visibleToolbar, toolbarRuns, toolbarZones, moveIsland, clampIslandPosition, normalizeIslandDock, islandDockOrigin, type IslandDock, type ToolbarId } from './preferences'
import { referencedCustomIndexIds } from '~/utils/busPresetIndexMigration'
import { createBlankLine, type ClassicEntry } from './classic-library'
import { libraryProjects, copyProject, serializeProject, projectFilename, removeProjectRecords, replaceActiveProjectRecords } from './project-files'
import { defaultShortcuts, readLayout, resolveSidePanel, keyboardShortcut, shortcutAction, type NavId } from './classic-layout'
import {splitLegacyWorkspaces,type ModeWorkspaces,type WorkspaceMode} from '../../core/classic/mode-workspaces.ts'
let banks:ModeWorkspaces|undefined
const ServiceWorkspace = defineAsyncComponent(() => import('./desserte/ServiceWorkspace.vue'))
const serviceWorkspace=ref<InstanceType<typeof ServiceWorkspace>>()
const serviceMode=ref(false),serviceLoaded=ref(false),serviceSources=ref<{mode:'schematic'|'geographic';entry:ClassicEntry}[]>([])
function openService(){if(!ready.value||blocked.value||switching.value||freeDrawing.value||customize.value||placement.pointerId!==null||fileActionBusy.value||geoExportBusy.value)return;if(geoMode.value&&geoWorkspace.value&&!geoWorkspace.value.canLeave())return;stashAll();void persist();if(!banks)return;serviceSources.value=(['schematic','geographic'] as const).flatMap(mode=>libraryProjects(banks![mode].entries,banks![mode].drafts).map(entry=>({mode,entry:JSON.parse(JSON.stringify(entry))})));closeAllDocked();closeMenu();closeTools();previewPicker.value=false;serviceLoaded.value=true;serviceMode.value=true}
function leaveService(mode:WorkspaceMode){if(customize.value)return;closeMenu();serviceMode.value=false;if(mode==='schematic')schematic();else geographic()}
const GeographicWorkspace = defineAsyncComponent(() => import('./geographic/GeographicWorkspace.vue'))
const geoMode=ref(false), geoStyle=ref<GeographicStyle>('liberty'), geoPanelOpen=ref(true)
const geoWorkspace=ref<InstanceType<typeof GeographicWorkspace>>()
const PresetSelector = defineAsyncComponent(() => import('~/components/navigation/dialogs/PresetSelector.vue'))
const TransportManager = defineAsyncComponent(() => import('~/components/navigation/dialogs/TransportManager.vue'))
const legacyProject=useProject(), libraryIndices=useCustomLineIndices(), pinia=getActivePinia()!, color=useColorMode(), router=useRouter()
const activeId=ref(crypto.randomUUID()), sessions=shallowReactive(new Map<string,ProjectSession>())
const activeSession=computed(()=>sessions.get(activeId.value))
const project=activeStore(legacyProject,()=>activeSession.value?.project??legacyProject), indices=activeStore(libraryIndices,()=>activeSession.value?.indices??libraryIndices)
const fallbackPreview=ref<PreviewMode|null>(null), activePreview=computed({get:()=>activeSession.value?.preview.value??null,set:v=>{if(activeSession.value)activeSession.value.preview.value=v;else fallbackPreview.value=v}})
provide(PlacementProjectKey,project);provide(SessionIndicesKey,indices);provide(SessionPreviewKey,activePreview)
const {locale}=useI18n();useLocale()
const tr=(fr:string,en:string)=>translateUI(locale.value,fr,en)
const previewLogos:Record<PreviewMode,string>={SNCF:new URL('../../assets/preview-logos/sncf.png',import.meta.url).href,RATP:new URL('../../assets/preview-logos/ratp.svg',import.meta.url).href,TCL:new URL('../../assets/preview-logos/tcl.svg',import.meta.url).href,RTM:new URL('../../assets/preview-logos/rtm.svg',import.meta.url).href,ILEVIA:new URL('../../assets/preview-logos/ilevia.svg',import.meta.url).href,STAR:new URL('../../assets/preview-logos/star.svg',import.meta.url).href,TBM:new URL('../../assets/preview-logos/tbm.svg',import.meta.url).href,BIBUS:new URL('../../assets/preview-logos/brest.png',import.meta.url).href,TISSEO:new URL('../../assets/preview-logos/toulouse.png',import.meta.url).href,ASTUCE:new URL('../../assets/preview-logos/rouen.svg',import.meta.url).href,CLU_DESIGN:new URL('../../assets/preview-logos/clu-design.png',import.meta.url).href}
const menuSheet=ref<NavId|null>(null), previewPicker=ref(false)
const dialogStack=ref<DockedDialogEntry[]>([])
const activeDialog=computed(()=>dialogStack.value.at(-1)?.id??null)
function closeDocked(){dialogStack.value.at(-1)?.close()}
function closeAllDocked(){for(const entry of [...dialogStack.value].reverse())entry.close();dialogStack.value=[]}
provide(dockedDialogKey,{active:activeDialog,open(entry){dialogStack.value=pushDockedDialog(dialogStack.value,entry);focus.value=false;panelOpen.value=true},remove(id){dialogStack.value=dialogStack.value.filter(e=>e.id!==id)}})
function togglePreviewPicker(){if(serviceMode.value||geoMode.value||customize.value||switching.value||freeDrawing.value||placement.pointerId!==null)return;closeAllDocked();closeMenu();closeTools();previewPicker.value=!previewPicker.value;focus.value=false;panelOpen.value=true}
const exportChoices=ref(false)
const exportFormats=['png','svg','pdf'] as const
function openFormat(format:DirectFormat){closeMenu();if(serviceMode.value){void serviceWorkspace.value?.openExport(format);return}void exportDocument(format)}
function closeMenu(){exportChoices.value=false;menuSheet.value=null;selecting.value=false}
function showReleaseNotes(){closeMenu();window.dispatchEvent(new Event(WELCOME_OPEN_EVENT))}
function toggleMenu(id:NavId){exportChoices.value=false;if(id==='edit')previewPicker.value=false;selecting.value=false;const next=menuSheet.value===id?null:id;if(id==='edit')toolsOpen.value=false;menuSheet.value=next;if(next&&id==='edit'){focus.value=false;panelOpen.value=true}}
function commitSettings(){saveInterface();color.preference=prefs.value.theme}
function resetSettings(){prefs.value={...defaults,rightWidth:300};locale.value='fr';layout.value={nav:[...defaultToolbar],shortcuts:{...defaultShortcuts}};shortcuts.value={...defaultShortcuts};focus.value=false;panelOpen.value=true;commitSettings();try{localStorage.setItem('clu.classic.layout.v1',JSON.stringify({...layout.value,nav:interfaceMode.value==='schematic'?layout.value.nav:readModeToolbar('schematic',readLayout().nav)}))}catch{}}

const {previewMode,isPreviewing,setPreviewMode,exitPreview}=useCluPreviewMode(activePreview)
const importProject=useLoadProject(prepareFileProject, importWorkspaceFile,project,indices)
const prefs=ref(readPreferences());
if(color.preference==='light'||color.preference==='dark'||color.preference==='system')prefs.value.theme=color.preference;
const creationOrderKey=computed((): 'toolOrder'|'geoToolOrder'|'serviceToolOrder'=>serviceMode.value?'serviceToolOrder':geoMode.value?'geoToolOrder':'toolOrder')
const currentCreationOrder=computed(()=>prefs.value[creationOrderKey.value])
const creationNames=computed(()=>Object.fromEntries(serviceMode.value?serviceToolbarTools.map(t=>[t.id,tr(t.fr,t.en)]):geoMode.value?geographicToolbarTools.map(t=>[t.id,tr(t.fr,t.en)]):creationTools))
const toolOrderCss=computed(()=>Object.fromEntries(prefs.value.toolOrder.map((id,i)=>['--tool-order-'+id,String(i)])))
function moveCreation(id:string,delta:number){const items=[...currentCreationOrder.value],i=items.indexOf(id),j=i+delta;if(i<0||j<0||j>=items.length)return;[items[i],items[j]]=[items[j],items[i]];prefs.value[creationOrderKey.value]=items}
function chooseAccent(value:string){prefs.value.accent=value}

const temporaryPanelWidth=ref<number|null>(null)
const currentPanelWidth=computed(()=>customize.value?Math.max(320,temporaryPanelWidth.value??prefs.value.rightWidth):temporaryPanelWidth.value??prefs.value.rightWidth)
function resizeInspector(e:PointerEvent){if(e.button!==0)return;e.preventDefault();const el=e.currentTarget as HTMLElement;const start=e.clientX, width=el.parentElement?.getBoundingClientRect().width??currentPanelWidth.value;el.setPointerCapture(e.pointerId);const move=(ev:PointerEvent)=>{temporaryPanelWidth.value=Math.round(Math.min(650,Math.max(210,Math.min(window.innerWidth*.65,width+(ev.clientX-start)*(prefs.value.swap?1:-1)))))};const end=()=>{el.removeEventListener('pointermove',move);el.removeEventListener('pointerup',end);el.removeEventListener('pointercancel',end);el.removeEventListener('lostpointercapture',end)};el.addEventListener('pointermove',move);el.addEventListener('pointerup',end);el.addEventListener('pointercancel',end);el.addEventListener('lostpointercapture',end)}
function resizeInspectorKey(e:KeyboardEvent){if(!['ArrowLeft','ArrowRight','Home'].includes(e.key))return;e.preventDefault();if(e.key==='Home'){temporaryPanelWidth.value=null;return}temporaryPanelWidth.value=Math.min(650,Math.max(210,Math.min(window.innerWidth*.65,currentPanelWidth.value+(e.key==='ArrowLeft'?1:-1)*(prefs.value.swap?-1:1)*20)))}
const before=ref<typeof prefs.value|null>(null)
const branchInspector=ref<string|null>(null)
provide('clu-classic-branch-inspector',branchInspector)
const inspector=ref<string|null>(null), section=ref<'line'|'stop'>('line'), panelOpen=ref(true), treeOpen=ref(true), focus=ref(false), toolsOpen=ref(false)
const layout=ref({...readLayout(),nav:readModeToolbar('schematic',readLayout().nav)}), previousLayout=ref<typeof layout.value|null>(null), beforeLocale=ref('fr'), beforeFocus=ref(false), beforePanel=ref(true), dragged=ref<ToolbarId|null>(null), editTab=ref('layout'), mapEditor=computed(()=>activeSession.value?.editor), editSelection=ref<string|null>(null), selecting=ref(false), shortcuts=ref({...defaultShortcuts,...layout.value.shortcuts})
const basePanelView=computed(()=>resolveSidePanel(customize.value,menuSheet.value==='edit'?menuSheet.value:null,toolsOpen.value))
const panelView=computed(()=>customize.value?'customize':activeDialog.value?'dialog':previewPicker.value?'preview':basePanelView.value)
const freeDrawing=ref(false)
const showSidePanel=computed(()=>!freeDrawing.value&&(panelView.value!=='tree'||(panelOpen.value&&!focus.value)))
const showPosition=computed(()=>!freeDrawing.value&&panelView.value==='tools'&&section.value==='stop'&&!!inspector.value&&!isPreviewing.value&&!switching.value)
provide('clu-classic-inspector',inspector)
function openStopInspector(id:string){if(customize.value||lockedIds.value.has(id))return;branchInspector.value=null;editSelection.value=null;previewPicker.value=false;if(inspector.value!==id)closeAllDocked();inspector.value=id;closeMenu();section.value='stop';toolsOpen.value=true;focus.value=false;panelOpen.value=true}
function inspectCanvasStop(id:string){selectedIds.value=[];selectionAnchor.value=null;contextId.value=null;openStopInspector(id)}
provide('clu-classic-open-stop',inspectCanvasStop)
provide('clu-classic-edit-selecting',computed(()=>false))
provide('clu-classic-selected-ids',computed(()=>expandSelection(project.line,selectedIds.value)))
provide('clu-classic-select-stop',null)
watch(inspector,id=>{if(id)openStopInspector(id);else section.value='line'})
function showTools(){if(geoMode.value){geoPanelOpen.value=true;return}closeMenu();exitPreview();if(customize.value) return;toolsOpen.value=!toolsOpen.value;if(toolsOpen.value){section.value=inspector.value?'stop':'line';focus.value=false;panelOpen.value=true}}
function lineTools(){closeMenu();inspector.value=null;editSelection.value=null;section.value='line';toolsOpen.value=true;panelOpen.value=true;focus.value=false}
function closeTools(){branchInspector.value=null;toolsOpen.value=false;inspector.value=null;editSelection.value=null;selecting.value=false}
function moveNav(from:ToolbarId,to:ToolbarId){const next=[...layout.value.nav];const a=next.indexOf(from),b=next.indexOf(to);if(a<0||b<0||a===b)return;next.splice(a,1);next.splice(b,0,from);layout.value.nav=next}
function moveNavBy(id:ToolbarId,delta:number){const list=visibleNav.value,i=list.indexOf(id),j=i+delta;if(i>=0&&j>=0&&j<list.length)moveNav(id,list[j])}
function dragNav(id:ToolbarId,e:DragEvent){dragged.value=id;if(e.dataTransfer){e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',id)}}
function onDrop(id:ToolbarId){if(customize.value&&dragged.value)moveNav(dragged.value,id);dragged.value=null}
function triggerNav(id:NavId,e:MouseEvent){if(customize.value||switching.value||geoExportBusy.value)return;if(serviceMode.value){if(id==='file'||id==='settings')toggleMenu(id);else if(id==='undo'||id==='redo')serviceWorkspace.value?.undoRedo(id);else if(id==='customize')startCustom();else if(id==='community')void openDestination('/communaute');return}if(customize.value||switching.value||navDisabled(id))return;if(id!=='undo'&&id!=='redo'&&id!=='file'&&id!=='settings'){closeAllDocked();previewPicker.value=false}switch(id){case 'file':case 'edit':case 'settings':toggleMenu(id);break;case 'community':void openDestination('/communaute');break;case 'tools':showTools();break;case 'undo':if(geoMode.value&&geoWorkspace.value?.handleDraftHistory('undo'))break;if(geoMode.value&&geoWorkspace.value&&!geoWorkspace.value.canLeave())break;if(geoMode.value)geoWorkspace.value?.cancelEdit();project.undo();break;case 'redo':if(geoMode.value&&geoWorkspace.value?.handleDraftHistory('redo'))break;if(geoMode.value&&geoWorkspace.value&&!geoWorkspace.value.canLeave())break;if(geoMode.value)geoWorkspace.value?.cancelEdit();project.redo();break;case 'customize':startCustom();break;}}
const navItems=computed(()=>({file:{icon:'folder',label:tr('Fichier','File')},edit:{icon:'edit',label:tr('Édition','Edit')},tools:{icon:'gear',label:tr('Outils','Tools')},undo:{icon:'undo',label:tr('Annuler','Undo')},redo:{icon:'redo',label:tr('Rétablir','Redo')},community:{icon:'library',label:tr('Bibliothèque','Library')},customize:{icon:'settings',label:tr('Personnaliser','Customize')},settings:{icon:'menu',label:tr('Réglages','Settings')},display:{icon:'eye',label:tr('Affichage','Display')},schematic:{icon:'line',label:tr('Schématique','Schematic')},geographic:{icon:'map',label:tr('Géographique','Geographic')},service:{icon:'desserte',label:tr('Desserte','Service')},preview:{icon:'eye',label:tr('Prévisualiser','Preview')}}))
function navDisabled(id:NavId){if(serviceMode.value)return id==='undo'?!serviceWorkspace.value?.canUndo:id==='redo'?!serviceWorkspace.value?.canRedo:!serviceWorkspace.value&&id!=='community';if(geoMode.value&&geoWorkspace.value?.isDrawing){if(id==='undo')return !geoWorkspace.value.canUndoDraft;if(id==='redo')return !geoWorkspace.value.canRedoDraft}return !customize.value&&((id==='undo'&&!project.canUndo)||(id==='redo'&&!project.canRedo))}
const layerClipboard=ref<LayerClipboard|null>(null), clipboardIndices=ref<CustomLineIndexDescription[]>([]), clipboardOrigin=ref<{project:string;branch?:string}|null>(null)
const canPaste=computed(()=>!!layerClipboard.value&&(!selectedIds.value.length||!protectedSelection(project.line,selectedIds.value)))
function editAction(action:string){
 if(geoMode.value)return
 if(action==='delete'){removeSelected();return}
 if(action==='clear'){clearSelection();return}
 if(action==='copy'||action==='cut'||action==='duplicate'){
  if(action!=='copy'&&protectedSelection(project.line,selectedIds.value))return;
  const clip=copyLayers(project.line,selectedIds.value);if(!clip){notice.value=tr('Sélection incompatible avec cette commande.','Selection incompatible with this command.');return}
  if(action==='duplicate'){const ids=pasteLayers(project.line,clip,selectedIds.value.at(-1));if(ids.length)setSelection(ids);else notice.value=tr('Duplication incompatible avec cette structure.','Cannot duplicate this structure.');return}
  layerClipboard.value=clip;clipboardOrigin.value={project:activeId.value,branch:sourceBranchId(project.line,selectedIds.value)};clipboardIndices.value=Array.from(referencedCustomIndexIds(clip.items)).map(id=>indices.findIndexById(id)).filter(Boolean) as CustomLineIndexDescription[];
  if(action==='cut')removeSelected();return
 }
 if(action==='paste'&&layerClipboard.value){const ids=pasteLayers(project.line,layerClipboard.value,selectedIds.value.at(-1)||(clipboardOrigin.value?.project===activeId.value?clipboardOrigin.value.branch:undefined));if(ids.length){const missing=clipboardIndices.value.filter(i=>!indices.findIndexById(i.id));if(missing.length)indices.setProjectIndices([...indices.projectIndices,...missing]);setSelection(ids)}else notice.value=tr('Sélectionnez une branche ou un arrêt compatible pour coller.','Select a compatible branch or stop to paste.');}
}
function beginSelection(){inspector.value=null;editSelection.value=null;selecting.value=true;closeAllDocked()}
function captureShortcut(id:keyof typeof defaultShortcuts,e:KeyboardEvent){e.preventDefault();e.stopPropagation();if(e.key==='Escape')return;if(['Control','Meta','Shift','Alt'].includes(e.key))return;const key=keyboardShortcut(e);if(e.repeat||!key.startsWith('Mod+')&&key!=='delete'&&key!=='backspace')return;if(Object.entries(shortcuts.value).some(([k,v])=>k!==id&&v===key)){notice.value=tr('Raccourci déjà utilisé.','Shortcut already used.');return}shortcuts.value[id]=key}
function shortcutLabel(k:string){const mac=/Mac|iPhone|iPad/.test(navigator.platform);return k.replace('Mod+',mac?'⌘ ':'Ctrl + ').replace('Alt+',mac?'⌥ ':'Alt + ').replace('Shift+',mac?'⇧ ':'Shift + ')}
const shortcutDialog=ref(false), shortcutBefore=ref<typeof defaultShortcuts|null>(null)
function openShortcutDialog(){shortcutBefore.value={...shortcuts.value};closeMenu();shortcutDialog.value=true}
function closeShortcutDialog(apply:boolean){if(!apply&&shortcutBefore.value)shortcuts.value={...shortcutBefore.value};if(apply){layout.value.shortcuts={...shortcuts.value};try{localStorage.setItem('clu.classic.layout.v1',JSON.stringify({...layout.value,nav:interfaceMode.value==='schematic'?layout.value.nav:readModeToolbar('schematic',readLayout().nav)}))}catch{notice.value=tr('Raccourcis non enregistrés.','Shortcuts not saved.')}}shortcutBefore.value=null;shortcutDialog.value=false}
const shortcutNames=computed(()=>({new:tr('Nouveau projet','New project'),open:tr('Ouvrir un projet','Open a project'),save:tr('Enregistrer','Save'),export:tr('Enregistrer le projet','Save project'),undo:tr('Annuler','Undo'),redo:tr('Rétablir','Redo'),copy:tr('Copier','Copy'),cut:tr('Couper','Cut'),paste:tr('Coller','Paste'),duplicate:tr('Dupliquer','Duplicate'),delete:tr('Supprimer','Delete')}))
const tree=computed(()=>layerRows(project.line))
const selectedIds=ref<string[]>([]), selectionAnchor=ref<string|null>(null), dragStops=ref<string[]>([]), dropTarget=ref<string|null>(null), treeQuery=ref(''), contextId=ref<string|null>(null), editingGroup=ref<string|null>(null), groupName=ref('')
const lockedIds=computed(()=>effectiveFlags(project.line,'locked')), hiddenIds=computed(()=>effectiveFlags(project.line,'hidden'))
const selectionLocked=computed(()=>protectedSelection(project.line,selectedIds.value))
const layerMeta=computed(()=>metadata(project.line))
function lineName(p:typeof legacyProject,ix:typeof libraryIndices){const i=p.line.index;const modes:Record<string,string>={METRO:tr('Métro','Metro'),TRAMWAY:'Tramway',BUS:'Bus',RER:'RER',TRANSILIEN:'Transilien',TRAIN:tr('Train','Train')};const mode=modes[p.line.mode||'']||p.line.mode||tr('Ligne','Line');const index=i&&('$builtinLineIndex'in i?i.$builtinLineIndex.index:'$customLineIndex'in i?ix.findIndexById(i.$customLineIndex.id)?.index:null);return [mode,index].filter(Boolean).join(' ')}
const layerLineName=computed(()=>lineName(project,indices))
provide('clu-classic-layer-locked',lockedIds);provide('clu-classic-layer-hidden',hiddenIds)
provide('clu-classic-layer-selection',computed(()=>expandSelection(project.line,selectedIds.value)))
function clearSelection(){selectedIds.value=[];selectionAnchor.value=null;editSelection.value=null;inspector.value=null;branchInspector.value=null;toolsOpen.value=false;contextId.value=null;closeAllDocked()}
function setSelection(ids:string[]){selectedIds.value=ids;selectionAnchor.value=ids.at(-1)||null;editSelection.value=selectionAnchor.value;inspector.value=null;branchInspector.value=null;toolsOpen.value=false;closeAllDocked();contextId.value=null}
function selectTree(id:string,e:MouseEvent){if(customize.value)return;panelOpen.value=true;const order=visibleTree.value.map(r=>r.id);const anchor=selectionAnchor.value;setSelection(selectionAfterClick(order,selectedIds.value,anchor,id,e));if(e.shiftKey)selectionAnchor.value=anchor}
function startStopDrag(id:string,e:DragEvent){if(!selectedIds.value.includes(id))setSelection([id]);if(selectionLocked.value){e.preventDefault();return}dragStops.value=[...selectedIds.value];e.dataTransfer?.setData('application/x-clu-layer',id);e.dataTransfer?.setData('text/plain',id);if(e.dataTransfer)e.dataTransfer.effectAllowed='move'}
function onTreeDragOver(id:string,e:DragEvent){if(dragStops.value.length){e.preventDefault();dropTarget.value=id}}
function dropStops(id:string){if(dragStops.value.length&&!moveLayers(project.line,dragStops.value,id))notice.value=tr('Déplacement incompatible avec les connexions du plan.','Move incompatible with the plan connections.');dragStops.value=[];dropTarget.value=null}
function deleteIds(ids:string[]){if(protectedSelection(project.line,ids)){notice.value=tr('Un élément est verrouillé.','An element is locked.');return}const removed=removeLayers(project.line,ids);if(!removed.size)return;selectedIds.value=selectedIds.value.filter(x=>!removed.has(x));if(editSelection.value&&removed.has(editSelection.value))editSelection.value=null;if(inspector.value&&removed.has(inspector.value))inspector.value=null;if(branchInspector.value&&removed.has(branchInspector.value)){branchInspector.value=null;closeAllDocked()}}
function removeSelected(){deleteIds([...selectedIds.value])}
function removeOne(id:string){deleteIds([id])}
function selectFreeBranch(id:string,e?:MouseEvent){if(customize.value)return;if(e)selectTree(id,e);else setSelection([id]);panelOpen.value=true}
function openFreeBranch(id:string){if(lockedIds.value.has(id))return;selectFreeBranch(id);branchInspector.value=id}
function saveGroupName(){if(editingGroup.value)renameLayerGroup(project.line,editingGroup.value,groupName.value);editingGroup.value=null}
function openLayer(id:string){const item=tree.value.find(r=>r.id===id);if(!item||lockedIds.value.has(id))return;if(item.kind==='group'){editingGroup.value=id;groupName.value=item.name;return}if(item.kind==='stop')openStopInspector(id);else if(item.kind==='annotation'){setSelection([id]);window.dispatchEvent(new CustomEvent('clu-editor:open-annotation',{detail:id}))}else openFreeBranch(id)}
provide('clu-classic-select-branch',null)
provide('clu-classic-remove-element',removeOne)
provide('clu-classic-clear-selection',clearSelection)
provide('clu-classic-context-layer',null)
function selectAllStops(){setSelection(tree.value.map(r=>r.id))}
function selectContext(id:string){if(!selectedIds.value.includes(id))setSelection([id]);contextId.value=contextId.value===id?null:id}
function groupSelected(){if(groupLayers(project.line,selectedIds.value)){setSelection([layerMeta.value.groups.at(-1)!.id])}}
function ungroupSelected(){const members=expandSelection(project.line,selectedIds.value);if(ungroupLayers(project.line,selectedIds.value))setSelection(members)}
function flagLayer(id:string,flag:'locked'|'hidden'){if((flag==='locked'?lockedIds.value:hiddenIds.value).has(id)&&!layerMeta.value[flag].includes(id)){notice.value=tr('Ce réglage est hérité du groupe ou de la branche.','This setting is inherited from the group or branch.');return}toggleFlag(project.line,[id],flag);contextId.value=null}
function flagSelected(flag:'locked'|'hidden'){toggleFlag(project.line,selectedIds.value,flag);contextId.value=null}
const collapsed=ref(new Set<string>())
const visibleTree=computed(()=>filteredRows(project.line,collapsed.value,treeQuery.value))
const expandable=computed(()=>new Set(tree.value.filter((row,i)=>tree.value[i+1]?.depth>row.depth).map(row=>row.id)))
function toggleBranch(id:string){const next=new Set(collapsed.value);if(next.has(id))next.delete(id);else next.add(id);collapsed.value=next}
const customize=ref(false), libraryOpen=ref(false), historyOpen=ref(false), transportOpen=ref(false), transportLoaded=ref(false), presetOpen=ref(false), presetLoaded=ref(false), backupOpen=ref(false), customSize=ref(false), customThickness=ref(false), size=ref(15), thickness=ref('0.375'), notice=ref('')
const ready=ref(false), blocked=ref(false), entries=ref<ClassicEntry[]>([]), drafts=ref<ClassicEntry[]>([]), activeName=computed({get:()=>activeSession.value?.name.value??'Projet 1',set:v=>{if(activeSession.value){activeSession.value.name.value=v;schedule()}}}), openIds=ref<string[]>([])
const fileAction=ref<'copy'|'export'|null>(null), fileActionId=ref<string|null>(null), fileActionName=ref(''), fileActionBusy=ref(false)
const projectList=computed(()=>entries.value)
type UniversalMode=WorkspaceMode|'service'
type UniversalRecord={id:string;name:string;mode:UniversalMode}
const projectFilter=ref<UniversalMode|'all'>('all'),projectSearch=ref(''),libraryRevision=ref(0)
const modeLabel=(mode:UniversalMode)=>mode==='schematic'?tr('Schématique','Schematic'):mode==='geographic'?tr('Géographique','Geographic'):tr('Desserte','Service')
const projectModes:UniversalMode[]=['schematic','geographic','service']
const universalProjects=computed<UniversalRecord[]>(()=>{void libraryRevision.value;const current=geoMode.value?'geographic':'schematic';return [...(['schematic','geographic'] as const).flatMap(mode=>(mode===current?entries.value:banks?.[mode].entries??[]).map(e=>({id:e.id,name:e.name,mode}))),...(serviceWorkspace.value?.savedProjects??[])]})
const filteredProjects=computed(()=>universalProjects.value.filter(p=>(projectFilter.value==='all'||p.mode===projectFilter.value)&&p.name.toLocaleLowerCase().includes(projectSearch.value.trim().toLocaleLowerCase())))
function openSavedProject(record:UniversalRecord){
 if(blocked.value||switching.value)return
 if(record.mode==='service'){if(!serviceMode.value)openService();if(serviceMode.value&&serviceWorkspace.value?.activate(record.id))libraryOpen.value=false;else projectLimitNotice();return}
 const current=geoMode.value?'geographic':'schematic';const target=record.mode===current?state():banks?.[record.mode];if(!target||!canOpenProject(target.openIds,record.id)){projectLimitNotice();return}
 if(serviceMode.value)leaveService(record.mode);if(!switchMode(record.mode))return
 const entry=entryFor(record.id);if(entry)activate(entry)
}
async function manageSavedProject(record:UniversalRecord,action:'rename'|'duplicate'|'delete'|'export'){
 if(blocked.value||switching.value)return
 const name=action==='rename'||action==='duplicate'?window.prompt(tr('Nom du projet','Project name'),record.name+(action==='duplicate'?' — '+tr('copie','copy'):''))?.trim().slice(0,80):undefined
 if((action==='rename'||action==='duplicate')&&!name)return
 if(action==='delete'&&!window.confirm(tr('Supprimer cette sauvegarde ? Un projet ouvert reste un brouillon.','Delete this saved copy? An open project remains a draft.')))return
 if(record.mode==='service'){serviceWorkspace.value?.manageSaved(record.id,action,name);return}
 if(!banks)return;const current=geoMode.value?'geographic':'schematic';const list=record.mode===current?entries.value:banks[record.mode].entries;const entry=list.find(e=>e.id===record.id);if(!entry)return
 if(action==='export'){download(serializeProject(entry,record.mode),projectFilename(entry.name));return}
 const next=action==='delete'?list.filter(e=>e.id!==record.id):action==='rename'?list.map(e=>e.id===record.id?{...e,name:name!}:e):[...list,copyProject(entry,name!)]
 if(record.mode===current){stashAll();entries.value=next}else{const bank=banks[record.mode];const missing=bank.openIds.filter(id=>!bank.drafts.some(d=>d.id===id)).flatMap(id=>bank.entries.filter(e=>e.id===id));banks[record.mode]={...bank,entries:next,drafts:[...bank.drafts,...missing]}}
 switching.value=true;clearTimeout(timer);libraryRevision.value++;try{if(!await persist()){if(record.mode===current)entries.value=list;else banks[record.mode]={...banks[record.mode],entries:list};libraryRevision.value++}}finally{switching.value=false;schedule()}
}

const split=ref(false), splitIds=ref<string[]>([]), ratio=ref(50), closeId=ref<string|null>(null), deleteId=ref<string|null>(null)
const replaceId=ref<string|null>(null)
const storedViews=new Map<string,SessionView>()
const openTabs=computed(()=>openIds.value.map(id=>({id,name:sessions.get(id)?.name.value??entryFor(id)?.name??'Projet'})))
const renamingId=ref<string|null>(null), renameDraft=ref('')
function startProjectRename(id:string){
 if(!ready.value||blocked.value||switching.value||freeDrawing.value||customize.value||placement.pointerId!==null)return
 const session=sessions.get(id);if(!session||!openIds.value.includes(id))return
 renamingId.value=id;renameDraft.value=session.name.value
 void nextTick(()=>{const input=document.querySelector<HTMLInputElement>('.project-tab-rename');input?.focus();input?.select()})
}
function finishProjectRename(commit:boolean){
 const id=renamingId.value;if(!id)return;renamingId.value=null
 const session=sessions.get(id);if(!commit||!session||blocked.value||switching.value)return
 const name=normalizedProjectRename(renameDraft.value,session.name.value);if(name===session.name.value)return
 session.name.value=name
 // Explicit tab rename updates metadata only, never commits unrelated working edits.
 entries.value=entries.value.map(entry=>entry.id===id?{...entry,name}:entry)
 recoverCurrent()
}
const paneIds=computed(()=>split.value&&splitIds.value.length===2?splitIds.value:[activeId.value])
const secondaryId=computed(()=>paneIds.value.find(id=>id!==activeId.value))
const scopedIds=computed(()=>paneIds.value)
const layerTabs=computed(()=>paneIds.value.map(id=>{const session=sessions.get(id);return {id,name:session?lineName(session.project,session.indices):'Ligne',color:session?.project.line.color||'currentColor',projectName:session?.name.value??''}}))
const scopedPreview=computed(()=>{const modes=scopedIds.value.map(id=>sessions.get(id)?.preview.value??null);return modes.every(m=>m===modes[0])?modes[0]:null})
const scopedPreviewing=computed(()=>scopedIds.value.some(id=>!!sessions.get(id)?.preview.value))
const sharedDockVisible=computed(()=>split.value&&!focus.value&&!freeDrawing.value&&paneIds.value.some(id=>!sessions.get(id)?.preview.value))
function switchMode(target:WorkspaceMode){
 const old:WorkspaceMode=geoMode.value?'geographic':'schematic';if(old===target)return true
 if(!banks||!ready.value||blocked.value||switching.value||freeDrawing.value||customize.value||placement.pointerId!==null||fileActionBusy.value||geoExportBusy.value)return false
 if(geoMode.value&&geoWorkspace.value&&!geoWorkspace.value.canLeave())return false
 stashAll();banks[old]=state();clearTimeout(timer);switching.value=true
 resetProjectSelection();closeMenu();inspector.value=null;branchInspector.value=null;fileAction.value=null;fileActionId.value=null;closeId.value=null;deleteId.value=null;replaceId.value=null;renamingId.value=null;libraryOpen.value=false;focus.value=false
 geoMode.value=target==='geographic';banks.active=target
 loadModeState(banks[target]);switching.value=false;recoverCurrent();return true
}
function schematic(){if(geoMode.value){if(!switchMode('schematic'))return}closeAllDocked();previewPicker.value=false;closeMenu();if(split.value){for(const id of scopedIds.value){const session=sessions.get(id);if(session)session.preview.value=null}}else exitPreview();schedule()}
function geographic(){switchMode('geographic')}
const geoSessions=computed(()=>paneIds.value.map(id=>sessions.get(id)).filter((s):s is ProjectSession=>!!s))
function geoCameraChanged(id:string,camera:GeographicCamera){const session=sessions.get(id);if(!session)return;session.view.geographicCamera=camera;captureSessionView(id);schedule()}
function geoEditorViewChanged(id:string,view:GeographicEditorView){const session=sessions.get(id);if(!session)return;session.view.geographicEditor={...view,expandedLines:[...view.expandedLines]};captureSessionView(id);schedule()}
function geoStyleChanged(style:GeographicStyle){geoStyle.value=style;schedule()}
const switching=ref(false)
watch(panelView,()=>{temporaryPanelWidth.value=null})
let timer:ReturnType<typeof setTimeout>|undefined, pending=Promise.resolve(), disposed=false
function entryFor(id:string){return drafts.value.find(p=>p.id===id)||entries.value.find(p=>p.id===id)}
function snapshot(id=activeId.value):ClassicEntry {const session=sessions.get(id);if(!session)throw Error('Session indisponible');const p=session.project;return {id,name:session.name.value,updatedAt:Date.now(),project:JSON.parse(JSON.stringify({version:p.version,presetBased:p.presetBased,line:p.line,customIndices:Array.from(referencedCustomIndexIds(p.line)).map(i=>session.indices.findIndexById(i)).filter(Boolean)}))}}
function upsert(list:ClassicEntry[],entry:ClassicEntry){return [...list.filter(p=>p.id!==entry.id),entry]}
function captureSessionView(id:string){const s=sessions.get(id);if(!s)return;if(s.editor)Object.assign(s.view,s.editor.captureView());s.view.preview=s.preview.value;storedViews.set(id,{...s.view,selected:[...s.view.selected],collapsed:[...s.view.collapsed]})}
function stashActive(){const s=activeSession.value;if(!s)return;s.view.selected=[...selectedIds.value];s.view.anchor=selectionAnchor.value;s.view.collapsed=[...collapsed.value];s.view.query=treeQuery.value;s.view.treeScroll=document.querySelector<HTMLElement>('.classic-tree-page .classic-tree')?.scrollTop??s.view.treeScroll;captureSessionView(s.id)}
function stashAll(){stashActive();for(const id of openIds.value){if(sessions.has(id)){captureSessionView(id);drafts.value=upsert(drafts.value,snapshot(id))}}}
function state():ClassicState{return {schema:2,activeId:activeId.value,entries:entries.value,drafts:drafts.value,openIds:openIds.value,workspace:{split:split.value,splitIds:splitIds.value,ratio:ratio.value,...(geoMode.value?{mode:'geographic' as const}:{}),geographicStyle:geoStyle.value,views:Object.fromEntries([...storedViews].filter(([id])=>openIds.value.includes(id)))}}}
function persist(){if(blocked.value||!ready.value)return Promise.resolve(false);if(!banks)return Promise.resolve(false);const mode:WorkspaceMode=geoMode.value?'geographic':'schematic';banks[mode]=state();banks.active=mode;const data=JSON.stringify(banks);const task=pending.then(()=>writeModeWorkspaces(data));pending=task.catch(()=>{});return task.then(()=>true,(error)=>{console.error('CLU: local workspace save',error);notice.value=tr('Sauvegarde locale impossible : exportez le projet.','Local storage failed: export your project.');return false})}
function saveCurrent(){if(blocked.value||!ready.value||switching.value)return false;if(!geoReadyForSave())return false;if(!entries.value.some(e=>e.id===activeId.value)){beginFileAction('copy');return true}stashAll();entries.value=upsert(entries.value,snapshot());void persist();return true}
function recoverCurrent(){if(switching.value||!ready.value||blocked.value)return;stashAll();void persist()}
function schedule(){if(switching.value||!ready.value||blocked.value)return;clearTimeout(timer);timer=setTimeout(recoverCurrent,350)}
function ensureSession(entry:ClassicEntry){const old=sessions.get(entry.id);if(old)return old;const s=createProjectSession(entry,pinia,libraryIndices,storedViews.get(entry.id));sessions.set(entry.id,s);ensureIndependentStops(s.project.line.topology);pruneLayerMetadata(s.project.line);s.project.clearHistory();const a=watch(()=>[s.project.line,s.project.version,s.project.presetBased,s.indices.projectIndices,s.name.value,s.preview.value],schedule,{deep:true,flush:'post'});const b=watch(()=>[s.project.line.topology,s.project.line.annotations],()=>{ensureIndependentStops(s.project.line.topology);pruneLayerMetadata(s.project.line)},{deep:true,flush:'post'});s.disposeWatch=()=>{a();b()};return s}
function disposeSession(id:string){const s=sessions.get(id);if(!s)return;s.disposeWatch?.();s.project.$dispose();delete pinia.state.value[s.project.$id];sessions.delete(id);cropCache.delete(id)}
function resetProjectSelection(){contextId.value=null;editingGroup.value=null;closeAllDocked();closeTools();selectedIds.value=[];selectionAnchor.value=null;dragStops.value=[];dropTarget.value=null;freeDrawing.value=false;previewPicker.value=false}
function restoreSelection(s:ProjectSession){const ids=new Set(layerRows(s.project.line).map(r=>r.id));selectedIds.value=s.view.selected.filter(id=>ids.has(id));selectionAnchor.value=s.view.anchor&&ids.has(s.view.anchor)?s.view.anchor:null;collapsed.value=new Set(s.view.collapsed.filter(id=>ids.has(id)));treeQuery.value=s.view.query;void nextTick(()=>{if(activeId.value===s.id){const tree=document.querySelector<HTMLElement>('.classic-tree-page .classic-tree');if(tree)tree.scrollTop=s.view.treeScroll}})}
function activateSession(id:string,allowDrawing=false){if(id===activeId.value)return true;if(geoMode.value&&geoWorkspace.value&&!geoWorkspace.value.canLeave())return false;if(switching.value||(!allowDrawing&&freeDrawing.value)||customize.value||!openIds.value.includes(id)||!sessions.has(id))return false;stashActive();resetProjectSelection();activeId.value=id;restoreSelection(sessions.get(id)!);schedule();return true}
function knownProjectNames(){return [...entries.value.map(p=>p.name),...drafts.value.map(p=>p.name),...openIds.value.map(id=>sessions.get(id)?.name.value??'')]}
function blankEntry():ClassicEntry{return {id:crypto.randomUUID(),name:nextProjectName(knownProjectNames(),tr('Projet','Project')),updatedAt:Date.now(),project:{version:project.version,presetBased:false,line:createBlankLine(),customIndices:[]}}}
// Repair only generated duplicate names in live sessions. IDs, contents and saved library entries stay unchanged.
function disambiguateOpenNames(){const seen=new Set<string>();for(const id of openIds.value){const s=sessions.get(id);if(!s)continue;const name=s.name.value;if(seen.has(name)&&isDefaultProjectName(name))s.name.value=nextProjectName(knownProjectNames(),tr('Projet','Project'));seen.add(s.name.value)}}
function projectLimitNotice(){notice.value=tr('Deux projets maximum : fermez un projet avant d’en ouvrir un autre.','Two projects maximum: close one before opening another.')}
function newProject(){if(geoMode.value&&geoWorkspace.value&&!geoWorkspace.value.canLeave())return false;if(geoMode.value)geoWorkspace.value?.cancelEdit();if(!ready.value||blocked.value||switching.value||freeDrawing.value||customize.value)return false;if(!canOpenProject(openIds.value)){projectLimitNotice();return false}const entry=blankEntry();drafts.value=upsert(drafts.value,entry);activate(entry);return true}
// Explicit user action only: imports retain their original non-destructive capacity guard.
function requestNewProject(){
 if(!ready.value||blocked.value||switching.value||freeDrawing.value||customize.value||placement.pointerId!==null||replaceId.value)return
 if(canOpenProject(openIds.value)){newProject();return}
 if(geoMode.value&&geoWorkspace.value&&!geoWorkspace.value.canLeave())return
 if(geoMode.value)geoWorkspace.value?.cancelEdit()
 replaceId.value=activeId.value
 closeMenu();libraryOpen.value=false
}
async function confirmNewProject(save=false){
 const id=replaceId.value
 if(!id||!openIds.value.includes(id)||!ready.value||blocked.value||switching.value||freeDrawing.value||customize.value||placement.pointerId!==null||canOpenProject(openIds.value)||!sessions.has(id))return
 const next=blankEntry()
 stashAll()
 const previous={entries:entries.value,drafts:drafts.value,open:openIds.value,active:activeId.value,splitIds:splitIds.value}
 const replacement=replaceActiveProjectRecords(drafts.value,openIds.value,splitIds.value,id,next)
 switching.value=true;clearTimeout(timer)
 let committed=false
 try{
  ensureSession(next)
  if(save){const source=snapshot(id);entries.value=upsert(entries.value,entries.value.some(e=>e.id===id)?source:copyProject(source,source.name))}
  drafts.value=replacement.drafts;openIds.value=replacement.openIds;splitIds.value=replacement.splitIds;activeId.value=next.id
  if(!await persist())return
  committed=true
  disposeSession(id);storedViews.delete(id);resetProjectSelection();restoreSelection(activeSession.value!)
  replaceId.value=null;libraryOpen.value=false;closeMenu()
 }finally{
  if(!committed){entries.value=previous.entries;drafts.value=previous.drafts;openIds.value=previous.open;activeId.value=previous.active;splitIds.value=previous.splitIds;disposeSession(next.id);storedViews.delete(next.id)}
  switching.value=false;schedule()
 }
}
function activate(entry:ClassicEntry){if(!ready.value||blocked.value||switching.value||freeDrawing.value||customize.value)return;if(!canOpenProject(openIds.value,entry.id)){projectLimitNotice();return}if(entry.id!==activeId.value&&geoMode.value&&geoWorkspace.value){if(!geoWorkspace.value.canLeave())return;geoWorkspace.value.cancelEdit()}ensureSession(entry);if(!openIds.value.includes(entry.id))openIds.value.push(entry.id);disambiguateOpenNames();if(split.value&&!splitIds.value.includes(entry.id))splitIds.value=splitIds.value.map(id=>id===activeId.value?entry.id:id);activateSession(entry.id);libraryOpen.value=false;closeMenu();schedule()}
function activateId(id:string){const entry=entryFor(id);if(entry)activate(entry)}
function toggleSplit(){if(openIds.value.length<2||freeDrawing.value||customize.value||switching.value)return;if(split.value){split.value=false;schedule();return}splitIds.value=normalizedSplit(openIds.value,activeId.value,splitIds.value);ratio.value=50;split.value=true;schedule()}
function singleView(){if(freeDrawing.value||switching.value||customize.value)return;split.value=false;schedule()}
const canvasRef=ref<HTMLElement|null>(null)
function resetSplit(){ratio.value=50;schedule()}
function startResize(e:PointerEvent){
 if(e.button!==0||placement.pointerId!==null||freeDrawing.value)return
 const el=e.currentTarget as HTMLElement,parent=el.parentElement;if(!parent)return
 const top=parent.querySelector<HTMLElement>(':scope > .project-active-pane:not(.pane-bottom), :scope > .geo-pane:not(.pane-bottom)'),bottom=parent.querySelector<HTMLElement>(':scope > .pane-bottom');if(!top||!bottom)return
 const horizontal=geoMode.value;const first=horizontal?top.getBoundingClientRect().width:top.getBoundingClientRect().height,total=first+(horizontal?bottom.getBoundingClientRect().width:bottom.getBoundingClientRect().height),startY=horizontal?e.clientX:e.clientY
 if(total<=0)return;e.preventDefault();el.setPointerCapture(e.pointerId)
 const move=(ev:PointerEvent)=>{if(ev.pointerId!==e.pointerId)return;const value=splitRatioAt(horizontal?first+ev.clientX-startY:first+ev.clientY-startY,0,total);if(value!==null)ratio.value=value}
 const end=()=>{el.removeEventListener('pointermove',move);el.removeEventListener('pointerup',end);el.removeEventListener('pointercancel',end);el.removeEventListener('lostpointercapture',end);schedule()}
 el.addEventListener('pointermove',move);el.addEventListener('pointerup',end);el.addEventListener('pointercancel',end);el.addEventListener('lostpointercapture',end)
}
function resizeSplitKey(e:KeyboardEvent){if(!(geoMode.value?['ArrowLeft','ArrowRight','Home']:['ArrowUp','ArrowDown','Home']).includes(e.key)||placement.pointerId!==null||freeDrawing.value)return;e.preventDefault();ratio.value=e.key==='Home'?50:Math.max(25,Math.min(75,ratio.value+(['ArrowUp','ArrowLeft'].includes(e.key)?-5:5)));schedule()}

function registerEditor(id:string,editor:EditorHandle|undefined){const s=sessions.get(id);if(!s)return;if(!editor){captureSessionView(id);s.editor=undefined;return}s.editor=editor;editor.restoreView(s.view)}
// The first stroke, rather than the previous active tab, chooses the drawing session.
let sharedDrawArmed=false, sharedDrawOwner:string|null=null
function startSharedDraw(){const ids=paneIds.value.filter(id=>!sessions.get(id)?.preview.value&&sessions.get(id)?.editor);if(!ids.length)return;if(ids.length===1){activateSession(ids[0]);sessions.get(ids[0])?.editor?.drawFree();return}sharedDrawArmed=true;sharedDrawOwner=null;freeDrawing.value=true;for(const id of ids)sessions.get(id)?.editor?.drawFree()}
function chooseDrawPane(id:string){if(!sharedDrawArmed||sharedDrawOwner)return;sharedDrawOwner=id;activateSession(id,true);freeDrawing.value=true;for(const other of paneIds.value)if(other!==id)sessions.get(other)?.editor?.cancelDraw()}
function drawingChanged(id:string,value:boolean){if(sharedDrawArmed){if(value)return;if(sharedDrawOwner&&sharedDrawOwner!==id)return;sharedDrawArmed=false;sharedDrawOwner=null;freeDrawing.value=false;for(const other of paneIds.value)if(other!==id)sessions.get(other)?.editor?.cancelDraw();return}if(id===activeId.value)freeDrawing.value=value}
// Shared tools belong to the pane under the real pointer, not the dock or tab.
const toolTargetId=ref<string|null>(null)
const editablePaneIds=computed(()=>paneIds.value.filter(id=>sessions.get(id)?.editor&&!sessions.get(id)?.preview.value))
const toolContext=computed(()=>sessions.get(toolTargetId.value??(editablePaneIds.value.includes(activeId.value)?activeId.value:editablePaneIds.value[0]))?.project.line.mode??null)
provide('clu-shared-tool-mode',toolContext)
const placement=createSharedPlacement(p=>{
 if(switching.value||customize.value||freeDrawing.value)return null
 const under=document.elementFromPoint(p.x,p.y),content=under?.closest('.editor-content'),pane=content?.closest<HTMLElement>('[data-project-session]'),id=pane?.dataset.projectSession
 if(!id||!editablePaneIds.value.includes(id))return null
 const editor=sessions.get(id)?.editor;return editor?{id,editor}:null
},id=>{toolTargetId.value=id})
// A tap on Arrêt keeps the tool armed for successive placements. Normal
// drag and drop remains a one-shot gesture, including in split views.
let tapStart:{x:number;y:number;source:Element}|null=null
let stampSource:Element|null=null
let stampDown:number|null=null
function disarmStamp(){
 stampSource?.removeAttribute('data-stamping')
 document.body.classList.remove('clu-stamping')
 stampSource=null;stampDown=null;tapStart=null
}
function stampMove(e:PointerEvent){
 if(!stampSource||e.buttons||e.pointerType==='touch')return
 if(!stampSource.isConnected){cancelSharedPlacement();return}
 if(placement.pointerId===null){
  const r=stampSource.getBoundingClientRect()
  placement.begin({id:e.pointerId,type:'STOP',item:createNativeElement('STOP',()=>crypto.randomUUID()),start:{x:r.left,y:r.top},source:stampSource})
 }
}
function stampPress(e:PointerEvent){
 if(!stampSource)return
 const node=e.target instanceof Element?e.target:null
 if(stampSource.contains(node)){cancelSharedPlacement();e.preventDefault();e.stopImmediatePropagation();return}
 if(e.button!==0||!node?.closest('.editor-content')){cancelSharedPlacement();return}
 if(placement.pointerId!==e.pointerId){placement.cancel();placement.begin({id:e.pointerId,type:'STOP',item:createNativeElement('STOP',()=>crypto.randomUUID()),start:{x:-10,y:-10},source:stampSource})}
 stampDown=e.pointerId;e.preventDefault();e.stopImmediatePropagation();placement.move(e)
}
function blockStampClick(e:MouseEvent){
 if(stampSource&&e.target instanceof Element&&e.target.closest('.editor-content')){e.preventDefault();e.stopImmediatePropagation()}
}
onMounted(()=>{window.addEventListener('pointerdown',stampPress,true);window.addEventListener('pointermove',stampMove,true);window.addEventListener('click',blockStampClick,true)})
onBeforeUnmount(()=>{window.removeEventListener('pointerdown',stampPress,true);window.removeEventListener('pointermove',stampMove,true);window.removeEventListener('click',blockStampClick,true);disarmStamp()})
const beginSharedPlacement:ToolPlacementStarter=(type,item,event)=>{
 if(event.button!==0||switching.value||customize.value||freeDrawing.value||!editablePaneIds.value.length)return
 const source=event.currentTarget as Element
 if(!source||!placement.begin({id:event.pointerId,type,item,start:{x:event.clientX,y:event.clientY},source}))return
 tapStart=type==='STOP'?{x:event.clientX,y:event.clientY,source}:null
 event.preventDefault();event.stopPropagation();try{source.setPointerCapture(event.pointerId)}catch{}
}
function releaseSharedCapture(){const source=placement.source,id=placement.pointerId;return ()=>{try{if(source&&id!==null&&source.hasPointerCapture(id))source.releasePointerCapture(id)}catch{}}}
function cancelSharedPlacement(){disarmStamp();const release=releaseSharedCapture();placement.cancel();release()}
function sharedPlacementUp(e:PointerEvent){
 if(e.pointerId!==placement.pointerId)return
 const tap=tapStart;tapStart=null
 const release=releaseSharedCapture()
 try{
  if(tap&&Math.hypot(e.clientX-tap.x,e.clientY-tap.y)<4){
   placement.cancel();stampSource=tap.source;stampSource.setAttribute('data-stamping','yes');document.body.classList.add('clu-stamping')
  }else if(!stampSource||stampDown===e.pointerId){placement.finish(e);stampDown=null}
 }finally{release()}
}
function sharedPlacementCancel(e:PointerEvent){if(e.pointerId===placement.pointerId)cancelSharedPlacement()}
function sharedPlacementLost(e:PointerEvent){if(e.target===placement.source)sharedPlacementCancel(e)}
function sharedPlacementKey(e:KeyboardEvent){if(e.key==='Escape'&&(placement.pointerId!==null||stampSource)){e.preventDefault();cancelSharedPlacement()}}
function addSharedAnnotation(){const id=editablePaneIds.value.includes(activeId.value)?activeId.value:editablePaneIds.value[0];if(id&&activateSession(id))sessions.get(id)?.editor?.addAnnotation()}
watch(paneIds,()=>cancelSharedPlacement())
watch(split,value=>{if(value){for(const id of paneIds.value){const session=sessions.get(id);if(session)session.view.fit=true}}void nextTick(()=>{for(const id of paneIds.value){const session=sessions.get(id);if(session&&(value||session.editor?.autoFit))session.editor?.enableFit()}})},{flush:'post'})
const paneActions={activate:activateSession,select:(pid:string,id:string,e:MouseEvent)=>{if(activateSession(pid))selectTree(id,e)},selectBranch:(pid:string,id:string,e?:MouseEvent)=>{if(activateSession(pid))selectFreeBranch(id,e)},openStop:(pid:string,id:string)=>{if(activateSession(pid))inspectCanvasStop(id)},remove:(pid:string,id:string)=>{if(activateSession(pid))removeOne(id)},clear:(pid:string)=>{if(activateSession(pid))clearSelection()},context:(pid:string,id:string)=>{if(activateSession(pid))selectContext(id)},register:registerEditor,drawing:drawingChanged,drawStart:chooseDrawPane,copyAcross:copyAcrossPanes,beginPlacement:beginSharedPlacement,drawFree:startSharedDraw,addAnnotation:addSharedAnnotation}
function copyAcrossPanes(sourceId:string,id:string,p:{x:number;y:number}){const pane=document.elementFromPoint(p.x,p.y)?.closest<HTMLElement>('[data-project-session]'),destId=pane?.dataset.projectSession;if(!destId||destId===sourceId||!paneIds.value.includes(destId))return false;const source=sessions.get(sourceId),dest=sessions.get(destId);if(!source||!dest||dest.preview.value)return false;const paper=pane.querySelector<HTMLElement>('.editor-map-surface:not(.simulation-paper)');if(!paper)return false;const clip=copyLayers(source.project.line,[id]);if(!clip)return false;const hit=railAt(paper,p);if(clip.kind==='stop'&&!hit)return false;const target=clip.kind==='stop'?hit?.id:undefined;const ids=pasteLayers(dest.project.line,clip,target);if(!ids.length)return false;const imported=Array.from(referencedCustomIndexIds(clip.items)).map(i=>source.indices.findIndexById(i)).filter((i):i is CustomLineIndexDescription=>!!i&&!dest.indices.findIndexById(i.id));if(imported.length)dest.indices.setProjectIndices([...dest.indices.projectIndices,...imported]);if(activateSession(destId))setSelection(ids);schedule();return true}
async function finishClose(save:boolean,deleteProject=false){const id=deleteProject?deleteId.value:closeId.value;if(!id||switching.value||blocked.value||!ready.value||freeDrawing.value||customize.value||placement.pointerId!==null)return;if(id===activeId.value&&geoMode.value&&geoWorkspace.value){if(!geoWorkspace.value.canLeave())return;geoWorkspace.value.cancelEdit()}stashAll();const previous={entries:entries.value,drafts:drafts.value,open:openIds.value,active:activeId.value,split:split.value,splitIds:splitIds.value};const entry=sessions.has(id)?snapshot(id):entryFor(id);switching.value=true;clearTimeout(timer);if(deleteProject){const next=removeProjectRecords(entries.value,drafts.value,id);entries.value=next.entries;drafts.value=next.drafts}else{if(save&&entry)entries.value=upsert(entries.value,entries.value.some(e=>e.id===id)?entry:copyProject(entry,entry.name));drafts.value=drafts.value.filter(p=>p.id!==id)}openIds.value=openIds.value.filter(p=>p!==id);let created:string|undefined;if(!openIds.value.length){const next=blankEntry();created=next.id;ensureSession(next);openIds.value=[next.id];drafts.value=upsert(drafts.value,next)}if(id===activeId.value)activeId.value=openIds.value[0];if(splitIds.value.includes(id)||openIds.value.length<2){split.value=false;splitIds.value=[]}const ok=await persist();if(!ok){entries.value=previous.entries;drafts.value=previous.drafts;openIds.value=previous.open;activeId.value=previous.active;split.value=previous.split;splitIds.value=previous.splitIds;if(created)disposeSession(created);switching.value=false;return}disposeSession(id);storedViews.delete(id);if(previous.active===id){resetProjectSelection();restoreSelection(activeSession.value!)}if(deleteProject){deleteId.value=null;notice.value=tr('Projet supprimé.','Project deleted.')}else closeId.value=null;switching.value=false;closeMenu();schedule()}
function download(data:string,name:string,type='application/json'){const url=URL.createObjectURL(new Blob([data],{type}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
const shareSource=ref<ShareSource|null>(null), shareCapture=shallowReactive<{run:()=>Promise<string>}>({run:async()=>{throw Error('Aperçu indisponible.')}})
function startShare(){
 if(!ready.value||blocked.value||switching.value||customize.value||freeDrawing.value||placement.pointerId!==null||fileActionBusy.value||geoExportBusy.value)return
 if(serviceMode.value){const source=serviceWorkspace.value?.shareSource();if(!source){closeMenu();return}shareCapture.run=async()=>{const result=await serviceWorkspace.value?.shareCover();if(!result)throw Error('Aperçu indisponible.');return result};closeMenu();shareSource.value=source;return}
 if(!sessions.has(activeId.value)||!geoReadyForSave())return
 const id=activeId.value,mode=geoMode.value?'geographic':'schematic',name=activeName.value,raw=serializeProject(snapshot(id),mode),preview=previewMode.value
 const current=()=>activeId.value===id&&geoMode.value===(mode==='geographic')&&!serviceMode.value&&previewMode.value===preview&&serializeProject(snapshot(id),mode)===raw
 shareCapture.run=async()=>{await nextTick();if(!current())throw Error('Le projet a changé.');if(mode==='geographic'){const image=await geoWorkspace.value?.exportImage({width:1600,height:1000,title:true,legend:true,statistics:false});if(!image||!current())throw Error('Aperçu indisponible.');return image.data}const paper=document.querySelector<HTMLElement>('.project-active-pane.is-active .editor-map-surface:not(.simulation-paper)');if(!paper)throw Error('Aperçu indisponible.');return schematicCover(paper,preview,current)}
 closeMenu();shareSource.value={name,type:mode,project:JSON.parse(raw)}
}
function exportGeographicJson(){if(!geoReadyForSave())return;try{const network=activeSession.value?.project.line.cluGeography??emptyGeography();download(JSON.stringify(geographicFeatures(network),null,2),projectFilename(activeName.value).replace(/\.clu$/i,'')+'.geojson','application/geo+json')}catch{notice.value=tr('Export GeoJSON impossible.','GeoJSON export failed.')}}
const geoExportOptions:GeographicExportOptions={width:4096,height:3906,title:true,legend:false,statistics:false,signature:true,travelerFit:true}
const cropOpen=ref(false),cropDraft=ref<PaperCrop>(noPaperCrop()),cropTarget=ref(''),cropError=ref(false),cropReady=ref(false)
const cropStage=ref<HTMLElement|null>(null),cropImage=ref('')
const cropCache=new Map<string,{key:string;image:string;width:number;height:number}>()
const cropSize=ref({width:0,height:0}),cropScale=ref(1)
let cropObserver:ResizeObserver|null=null,cropGeneration=0
const cropSides=[{key:'top',label:'Haut'},{key:'bottom',label:'Bas'},{key:'left',label:'Gauche'},{key:'right',label:'Droite'}] as const
function fitCropPreview(){
 const stage=cropStage.value,{width,height}=cropSize.value
 if(!stage||!width||!height)return
 cropScale.value=Math.min(stage.clientWidth/width,stage.clientHeight/height,1)
}
function closeCrop(){
 ++cropGeneration;cropObserver?.disconnect();cropObserver=null;cropOpen.value=false;cropReady.value=false
}
async function openCrop(){
 const generation=++cropGeneration
 cropObserver?.disconnect();cropTarget.value=activeId.value;cropDraft.value=normalizePaperCrop(project.line.paperCrop);cropReady.value=false;cropError.value=false;cropImage.value='';cropOpen.value=true
 const target=cropTarget.value
 try{
  await nextTick()
  // Give the visible loading state a full paint before capturing the image.
  await new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())))
  if(generation!==cropGeneration||!cropOpen.value||activeId.value!==target)return
  const el=document.querySelector<HTMLElement>('.project-active-pane.is-active .editor-map-surface:not(.simulation-paper)')
  if(!el||!el.offsetWidth||!el.offsetHeight)throw Error('map')
  const {paperCrop:ignored,...visual}=project.line
  const key=JSON.stringify([visual,indices.projectIndices,previewMode.value,el.offsetWidth,el.offsetHeight,locale.value])
  const cached=cropCache.get(target)
  if(cached?.key===key){cropSize.value={width:cached.width,height:cached.height};cropImage.value=cached.image}
  else{
   await waitForRegionalPreview(el,previewMode.value,()=>cropOpen.value&&generation===cropGeneration&&el.isConnected)
   await document.fonts.ready
   if(generation!==cropGeneration||!cropOpen.value)return
   const width=el.clientWidth,height=el.clientHeight
   const {paperCanvas,getFontEmbedCSS}=await import('./paper-snapshot')
   const fontEmbedCSS=await getFontEmbedCSS(el).catch(()=> '')
   if(generation!==cropGeneration||!cropOpen.value)return
   const canvas=await paperCanvas(el,{pixelRatio:Math.min(1,1300/Math.max(width,height)),fontEmbedCSS:fontEmbedCSS||undefined,filter:(e:HTMLElement)=>!(e instanceof Element)||!e.classList.contains('export-hide')})
   if(generation!==cropGeneration||!cropOpen.value||activeId.value!==target)return
   cropImage.value=canvas.toDataURL('image/png');cropSize.value={width,height}
   if(cropCache.size>=2&&!cropCache.has(target))cropCache.delete(cropCache.keys().next().value!)
   cropCache.set(target,{key,image:cropImage.value,width,height})
  }
  cropReady.value=true;await nextTick()
  if(generation!==cropGeneration||!cropOpen.value)return
  fitCropPreview()
  if(cropStage.value){cropObserver=new ResizeObserver(fitCropPreview);cropObserver.observe(cropStage.value)}
 }catch{if(cropOpen.value&&generation===cropGeneration)cropError.value=true}
}
function applyCrop(){if(activeId.value===cropTarget.value)project.line.paperCrop=normalizePaperCrop(cropDraft.value);closeCrop()}
const geoExportBusy=ref(false)
async function exportDocument(format:DirectFormat){
 if(geoExportBusy.value||!ready.value||blocked.value||switching.value||freeDrawing.value||!geoReadyForSave())return
 const id=activeId.value,mode=geoMode.value,preview=previewMode.value,name=projectFilename(activeName.value).replace(/\.clu$/i,'')
 const key=()=>JSON.stringify([activeSession.value?.project.line,activeSession.value?.indices.projectIndices,previewMode.value])
 const before=key(),current=()=>!disposed&&activeId.value===id&&geoMode.value===mode&&!serviceMode.value&&key()===before
 geoExportBusy.value=true;notice.value='';let removeLoader:(()=>void)|undefined
 try{
  removeLoader=await exportLoaderPaint(locale.value!=='fr')
  if(mode){
   const image=await geoWorkspace.value?.exportImage(geoExportOptions)
   if(!image||!current())throw Error('map-changed')
   try{await downloadDirect(format,name,image.canvas,locale.value!=='fr',2,false,true)}
   finally{image.canvas.width=image.canvas.height=0}
  }else{
   const el=document.querySelector<HTMLElement>('.project-active-pane.is-active .editor-map-surface:not(.simulation-paper)')
   if(!el)throw Error('map-unavailable')
   await waitForRegionalPreview(el,preview,()=>current()&&el.isConnected);await document.fonts.ready
   const filter=(e:HTMLElement)=>!(e instanceof Element)||!e.classList.contains('export-hide')
   if(!current())throw Error('map-changed')
   const identity=measureProtectedIdentity(el),tramBrand=!!el.querySelector('.tram-idfm-header')
   const {paperSvg,paperCanvas}=await import('./paper-snapshot')
   if(!current())throw Error('map-changed')
   if(format==='svg'){
    const raw=await paperSvg(el,{filter});if(!current())throw Error('map-changed')
    await downloadDirect(format,name,cropSvg(printableSchematic(raw,el),normalizePaperCrop(project.line.paperCrop),identity),locale.value!=='fr',1,true,tramBrand)
   }else{
    const scale=bestExportScale(el.clientWidth,el.clientHeight).scale
    const print=el.querySelector('.sections-group')&&schematicPrintScale(el.clientWidth,parseFloat(getComputedStyle(el).fontSize)).rail>1
    let canvas:HTMLCanvasElement
    if(print){
     const raw=await paperSvg(el,{filter})
     canvas=await printableCanvas(printableSchematic(raw,el),el.clientWidth,el.clientHeight,scale)
    }else{
     canvas=await paperCanvas(el,{pixelRatio:scale,filter})
    }
    if(!current())throw Error('map-changed')
    await downloadDirect(format,name,cropCanvas(canvas,normalizePaperCrop(project.line.paperCrop),identity),locale.value!=='fr',scale,true,tramBrand)
   }
  }
 }catch(e){const code=e instanceof Error?e.message:'';notice.value=code==='empty-network'?tr('Dessine une ligne avant d’exporter.','Draw a line before exporting.'):code==='export-label-density'?tr('Le réseau est trop dense pour placer tous les noms sans chevauchement. Masque quelques lignes et réessaie.','The network is too dense to place every label without overlap. Hide some lines and try again.'):tr('Export impossible. Vérifie que le plan est chargé et réessaie.','Export failed. Make sure the map is loaded and try again.')}
 finally{removeLoader?.();geoExportBusy.value=false}
}
function downloadAll(){if(!ready.value||blocked.value||switching.value)return;if(serviceMode.value){serviceWorkspace.value?.downloadAll();return}stashAll();download(JSON.stringify({type:'CLU_CLASSIC_LIBRARY',mode:geoMode.value?'geographic':'schematic',entries:libraryProjects(entries.value,drafts.value)},null,2),(geoMode.value?'CLU-projets-geographiques.json':'CLU-projets-schematiques.json'))}
function prepareFileProject(incoming:Project){
 if(!ready.value||blocked.value||switching.value||freeDrawing.value||customize.value||!banks)return false
 const target=projectWorkspaceMode(incoming),current=geoMode.value?'geographic':'schematic'
 if(!canOpenProject(target===current?openIds.value:banks[target].openIds)){projectLimitNotice();return false}
 if(!switchMode(target))return false
 if(serviceMode.value){serviceMode.value=false;closeMenu()}
 return newProject()
}
async function waitForServiceWorkspace(){
 await nextTick()
 if(serviceWorkspace.value)return serviceWorkspace.value
 return await new Promise<NonNullable<typeof serviceWorkspace.value>>((resolve,reject)=>{
  const timer=setTimeout(()=>{stop();reject(Error(tr('Desserte indisponible.','Service editor unavailable.')))},10000)
  const stop=watch(serviceWorkspace,v=>{if(v){clearTimeout(timer);stop();resolve(v)}},{flush:'post'})
 })
}
async function importWorkspaceFile(parsed:unknown):Promise<boolean>{
 if(!parsed||typeof parsed!=='object')return false
 const raw=parsed as {format?:string;type?:string}
 if(raw.format==='clu-desserte'||raw.type==='CLU_SERVICE_LIBRARY'){
  if(!ready.value||blocked.value||switching.value)throw Error('Bibliothèque indisponible')
  const restored=raw.format==='clu-desserte'?restoreServiceProject(parsed):undefined
  if(!serviceMode.value)openService()
  if(!serviceMode.value)throw Error(tr('Impossible d’ouvrir la Desserte.','Unable to open the Service editor.'))
  const service=await waitForServiceWorkspace()
  if(restored){restored.project.id=crypto.randomUUID();if(!service.importPublicProject(restored.project,restored.display))projectLimitNotice()}
  else if(service.importArchive(parsed))openLibrary()
  return true
 }
 const incoming=routeClassicArchive(parsed)
 if(!incoming)return false
 if(!ready.value||blocked.value||switching.value||!banks)throw Error('Bibliothèque indisponible')
 stashAll()
 const current=geoMode.value?'geographic':'schematic',other=current==='geographic'?'schematic':'geographic'
 const previous=entries.value,previousOther=banks[other]
 entries.value=[...entries.value,...incoming[current]]
 banks[other]={...previousOther,entries:[...previousOther.entries,...incoming[other]]}
 switching.value=true;clearTimeout(timer)
 try{
  if(!await persist()){entries.value=previous;banks[other]=previousOther;return true}
  libraryRevision.value++;openLibrary()
  notice.value=tr('Sauvegarde importée dans Mes projets.','Backup imported into My projects.')
 }finally{switching.value=false;schedule()}
 return true
}
function openLibrary(){recoverCurrent();serviceLoaded.value=true;projectFilter.value='all';projectSearch.value='';libraryOpen.value=true;closeMenu()}
function preserveTransportIndex(id:string){for(const session of sessions.values()){if(!referencedCustomIndexIds(session.project.line).has(id)||session.indices.projectIndices.some(i=>i.id===id))continue;const index=session.indices.findIndexById(id);if(index)session.indices.setProjectIndices([...session.indices.projectIndices,JSON.parse(JSON.stringify(index))])}schedule()}
async function openDestination(path:'/communaute'|'/communaute?type=service'){
 if(!ready.value||blocked.value||switching.value||freeDrawing.value)return
 if(!serviceMode.value&&geoMode.value&&geoWorkspace.value&&!geoWorkspace.value.canLeave())return
 // Commit recovery snapshots before the editor is unmounted by navigation.
 stashAll();if(!await persist())return
 closeMenu();await router.push(path)
}
function geoReadyForSave(){if(geoMode.value&&geoWorkspace.value?.hasPendingEdits()){notice.value=tr('Termine ou annule le tracé, ou enregistre les propriétés avant cette opération.','Finish or cancel the path, or save the properties before this operation.');return false}return true}
function beginFileAction(action:'copy'|'export'){
 if(!ready.value||blocked.value||switching.value||freeDrawing.value||!sessions.has(activeId.value)||!geoReadyForSave())return
 fileActionId.value=activeId.value
 fileActionName.value=action==='copy'?`${activeName.value} — ${tr('copie','copy')}`.slice(0,80):activeName.value
 closeMenu();fileAction.value=action
}
async function finishFileAction(){
 const id=fileActionId.value,action=fileAction.value,name=fileActionName.value.trim()
 if(!id||!action||!name||fileActionBusy.value||switching.value||blocked.value||!sessions.has(id)||!geoReadyForSave())return
 fileActionBusy.value=true;switching.value=true;clearTimeout(timer)
 const previous=entries.value
 try{
  await waitForLoaderPaint()
  const source=snapshot(id)
  if(action==='export'){download(serializeProject(source,geoMode.value?'geographic':'schematic'),projectFilename(name));fileAction.value=null;return}
  const copy=copyProject(source,name)
  stashAll();entries.value=upsert(entries.value,copy)
  if(!await persist()){entries.value=previous;return}
  fileAction.value=null
  notice.value=tr('Copie enregistrée dans Fichier → Mes projets.','Copy saved in File → My projects.')
 }finally{switching.value=false;fileActionBusy.value=false;schedule()}
}

function openFile(){if(!ready.value||blocked.value)return;recoverCurrent();closeMenu();importProject()}
function loadModeState(data:ClassicState){
 entries.value=data.entries;drafts.value=data.drafts;openIds.value=recoverOpenProjects(data.openIds,data.activeId,data.workspace?.splitIds??[],!!data.workspace?.split).filter(id=>!!entryFor(id))
 for(const [id,v] of Object.entries(data.workspace?.views??{}))if(!sessions.has(id))storedViews.set(id,v)
 let entry=entryFor(data.activeId)
 if(!entry){entry=blankEntry();if(!geoMode.value&&!data.entries.length&&!data.drafts.length&&!sessions.size){entry.project=JSON.parse(JSON.stringify({version:legacyProject.version,presetBased:legacyProject.presetBased,line:legacyProject.line,customIndices:libraryIndices.projectIndices}))}drafts.value=upsert(drafts.value,entry)}
 if(!openIds.value.includes(entry.id))openIds.value.push(entry.id)
 for(const id of openIds.value){const e=entryFor(id);if(e)ensureSession(e)}
 disambiguateOpenNames();activeId.value=entry.id;restoreSelection(activeSession.value!);ratio.value=data.workspace?.ratio??50;splitIds.value=normalizedSplit(openIds.value,activeId.value,data.workspace?.splitIds??[]);split.value=!!data.workspace?.split&&splitIds.value.length===2;geoStyle.value=data.workspace?.geographicStyle??'liberty';if(geoMode.value)for(const id of openIds.value){const session=sessions.get(id);if(session)session.preview.value=null}
}
async function initialize(){try{let data=await readModeWorkspaces();if(disposed)return;if(!data){const legacy=await readClassicState();if(disposed)return;data=splitLegacyWorkspaces(legacy??migrateClassicLibrary(localStorage.getItem(CLASSIC_KEY)))}banks=data;geoMode.value=data.active==='geographic';switching.value=true;loadModeState(data[data.active]);switching.value=false;ready.value=true;recoverCurrent()}catch(e){console.error(e);blocked.value=true;ready.value=true;switching.value=false;notice.value=tr('Bibliothèque locale illisible : aucune sauvegarde ne sera écrasée.','Local library could not be read. No backup will be overwritten.')}}
// Opening from the public library always creates an independent local copy.
const publicImportBusy=ref(false)
let publicImportAbort:AbortController|undefined
async function openPublicCreation(id:string){
 if(publicImportBusy.value||!ready.value||disposed)return
 if(blocked.value){notice.value=tr('Sauvegarde locale indisponible.','Local storage unavailable.');return}
 publicImportBusy.value=true
 const controller=new AbortController();publicImportAbort=controller
 try{
  const incoming=await loadLibraryImport(import.meta.env.BASE_URL+'bibliotheque/',id,controller.signal)
  if(disposed||controller.signal.aborted)return
  if(incoming.type==='service'){
   if(!serviceMode.value)openService()
   if(!serviceMode.value)throw Error(tr('Impossible d’ouvrir la Desserte.','Unable to open the Service editor.'))
   await nextTick()
   const service=await new Promise<NonNullable<typeof serviceWorkspace.value>>((resolve,reject)=>{
    if(serviceWorkspace.value){resolve(serviceWorkspace.value);return}
    const timer=setTimeout(()=>{stop();reject(Error(tr('Desserte indisponible.','Service editor unavailable.')))},10000)
    const stop=watch(serviceWorkspace,v=>{if(v){clearTimeout(timer);stop();resolve(v)}},{flush:'post'})
   })
   if(disposed||controller.signal.aborted||!serviceMode.value)return
   const result=service.importPublicProject(incoming.project,incoming.display,router.currentRoute.value.query.serviceAdd==='1')
   if(!result)throw Error(tr('Fermez un onglet puis ouvrez à nouveau la création.','Close a tab and open the creation again.'))
  }else{
   if(serviceMode.value)leaveService(incoming.type)
   if(!switchMode(incoming.type))throw Error(tr('Impossible de changer d’éditeur.','Unable to switch editors.'))
   const entry=incoming.entry
   if(!canOpenProject(openIds.value,entry.id))throw Error(tr('Fermez un onglet puis ouvrez à nouveau la création.','Close a tab and open the creation again.'))
   if(geoMode.value&&geoWorkspace.value&&!geoWorkspace.value.canLeave())throw Error(tr('Terminez le tracé en cours avant d’ouvrir une création.','Finish the current path before opening a creation.'))
   if(disposed||controller.signal.aborted)return
   drafts.value=upsert(drafts.value,entry);activate(entry);recoverCurrent();notice.value=tr('Création ouverte, non enregistrée.','Creation opened, not saved.')
  }
 }catch(e){if(!disposed&&!controller.signal.aborted)notice.value=e instanceof Error?e.message:tr('Création indisponible.','Creation unavailable.')}
 finally{
  publicImportBusy.value=false;publicImportAbort=undefined
  if(!disposed&&router.currentRoute.value.path==='/'&&router.currentRoute.value.query.creation===id){const query={...router.currentRoute.value.query};delete query.creation;delete query.serviceAdd;void router.replace({path:'/',query})}
 }
}
watch([ready,()=>router.currentRoute.value.query.creation],([loaded,id])=>{if(loaded&&typeof id==='string')void openPublicCreation(id)},{flush:'post'})
onBeforeUnmount(()=>publicImportAbort?.abort())
const interfaceMode=computed(()=>serviceMode.value?'service':geoMode.value?'geographic':'schematic')
const visibleNav=computed(()=>visibleToolbar(layout.value.nav,interfaceMode.value))
const navGroups=computed(()=>toolbarZones(layout.value.nav,interfaceMode.value).map(toolbarRuns))
const isModeButton=(id:ToolbarId)=>['schematic','geographic','service','preview'].includes(id)
function toolbarActive(id:ToolbarId){switch(id){case 'schematic':return !serviceMode.value&&!geoMode.value&&(split.value?!scopedPreviewing.value:!isPreviewing.value);case 'geographic':return !serviceMode.value&&geoMode.value;case 'service':return serviceMode.value;case 'preview':return !!(split.value?scopedPreviewing.value:isPreviewing.value);default:return (id==='tools'&&toolsOpen.value)||menuSheet.value===id||(id==='customize'&&customize.value)}}
function toolbarDisabled(id:ToolbarId){if(customize.value||switching.value||freeDrawing.value)return true;if(isModeButton(id))return false;if(id==='display')return !serviceWorkspace.value;return navDisabled(id as NavId)}
function triggerToolbar(id:ToolbarId,e:MouseEvent){if(toolbarDisabled(id))return;switch(id){case 'schematic':serviceMode.value?leaveService('schematic'):schematic();break;case 'geographic':serviceMode.value?leaveService('geographic'):geographic();break;case 'service':if(!serviceMode.value)openService();break;case 'preview':togglePreviewPicker();break;case 'display':closeMenu();serviceWorkspace.value?.openDisplay();break;default:triggerNav(id as NavId,e)}}
const islandArea=ref<HTMLElement>(), islandPositioner=ref<HTMLElement>()
function chooseIslandDock(dock:IslandDock){
 const next=normalizeIslandDock(dock)
 if(next==='free'&&prefs.value.islandDock!=='free'){
   const origin=islandDockOrigin(prefs.value.islandDock)
   prefs.value.islandX=origin.x;prefs.value.islandY=origin.y
 }
 prefs.value.islandDock=next
}
const islandBottom=computed(()=>prefs.value.islandDock.startsWith('bottom'))
const islandLeft=computed(()=>prefs.value.islandDock.endsWith('-left'))
const islandRight=computed(()=>prefs.value.islandDock.endsWith('-right'))
function dragIsland(e:PointerEvent){
 if(e.button!==0||!islandArea.value||!islandPositioner.value)return
 e.preventDefault();const target=e.currentTarget as HTMLElement,area=islandArea.value.getBoundingClientRect(),pill=islandPositioner.value.getBoundingClientRect(),startX=e.clientX,startY=e.clientY,x=prefs.value.islandX,y=prefs.value.islandY
 target.setPointerCapture(e.pointerId)
 const move=(ev:PointerEvent)=>{prefs.value.islandX=moveIsland(x,ev.clientX-startX,area.width-pill.width);prefs.value.islandY=moveIsland(y,ev.clientY-startY,area.height-pill.height)}
 const end=()=>{target.removeEventListener('pointermove',move);target.removeEventListener('pointerup',end);target.removeEventListener('pointercancel',end);target.removeEventListener('lostpointercapture',end)}
 target.addEventListener('pointermove',move);target.addEventListener('pointerup',end);target.addEventListener('pointercancel',end);target.addEventListener('lostpointercapture',end)
}
function nudgeIsland(e:KeyboardEvent){if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;e.preventDefault();const d=e.shiftKey?5:1;if(e.key==='ArrowLeft'||e.key==='ArrowRight')prefs.value.islandX=clampIslandPosition(prefs.value.islandX+(e.key==='ArrowLeft'?-d:d));else prefs.value.islandY=clampIslandPosition(prefs.value.islandY+(e.key==='ArrowUp'?-d:d))}
function saveInterface(mode=interfaceMode.value){writeModePreferences(mode,prefs.value);writeModeNav(mode,layout.value.nav)}
watch(interfaceMode,(mode,old)=>{saveInterface(old);const theme=prefs.value.theme;prefs.value={...readModePreferences(mode),theme};layout.value.nav=readModeToolbar(mode,readLayout().nav);temporaryPanelWidth.value=null;focus.value=false})
function startCustom(){if(customize.value||freeDrawing.value)return;closeAllDocked();previewPicker.value=false;closeMenu();before.value={...prefs.value,toolOrder:[...prefs.value.toolOrder]};previousLayout.value=JSON.parse(JSON.stringify({...layout.value,shortcuts:shortcuts.value}));beforeLocale.value=locale.value;beforeFocus.value=focus.value;beforePanel.value=panelOpen.value;toolsOpen.value=false;focus.value=false;panelOpen.value=true;editTab.value='layout';customize.value=true}
function finishCustom(apply:boolean){if(!apply&&before.value){prefs.value={...before.value};if(previousLayout.value){layout.value=previousLayout.value;shortcuts.value={...layout.value.shortcuts}}locale.value=beforeLocale.value;focus.value=beforeFocus.value;panelOpen.value=beforePanel.value}customize.value=false;before.value=null;previousLayout.value=null;saveInterface();layout.value.shortcuts={...shortcuts.value};try{localStorage.setItem('clu.classic.layout.v1',JSON.stringify({...layout.value,nav:interfaceMode.value==='schematic'?layout.value.nav:readModeToolbar('schematic',readLayout().nav)}))}catch{}color.preference=prefs.value.theme}
function resetCustom(){prefs.value={...defaults,rightWidth:300};layout.value={nav:[...defaultToolbar],shortcuts:{...defaultShortcuts}};shortcuts.value={...defaultShortcuts};focus.value=false;panelOpen.value=true}
function undoCustom(){if(before.value&&previousLayout.value){prefs.value={...before.value};layout.value=JSON.parse(JSON.stringify(previousLayout.value));shortcuts.value={...layout.value.shortcuts};locale.value=beforeLocale.value;focus.value=beforeFocus.value}}
watch(()=>prefs.value.theme,t=>{color.preference=t},{immediate:true})
function selectPreview(mode:PreviewMode){if(geoMode.value||serviceMode.value)return;closeMenu();closeTools();previewPicker.value=false;if(split.value){for(const id of scopedIds.value){const session=sessions.get(id);if(session)session.preview.value=mode}}else setPreviewMode(mode);schedule()}
function keyboard(e:KeyboardEvent){if(cropOpen.value){if(e.key==='Escape'){e.preventDefault();closeCrop()}return}if(geoExportBusy.value||shareSource.value||!keyboardShortcut(e))return;if(customize.value&&e.key==='Escape'&&!e.defaultPrevented){finishCustom(false);return}if(customize.value)return;if(serviceMode.value){if(e.defaultPrevented||shortcutDialog.value||menuSheet.value||document.querySelector('.p-dialog-mask')||e.target instanceof HTMLElement&&e.target.closest('input,textarea,select,[contenteditable]')||!serviceWorkspace.value?.shortcutReady())return;const action=shortcutAction(shortcuts.value,e);if(e.repeat&&!action&&Object.values(shortcuts.value).includes(keyboardShortcut(e))){e.preventDefault();return}if(!action||!['new','open','save','export','undo','redo','delete'].includes(action))return;e.preventDefault();const service=serviceWorkspace.value;if(action==='new')service.newProject();else if(action==='open')service.openFile();else if(action==='save')service.saveCurrent();else if(action==='export')service.saveCopy();else if(action==='undo'||action==='redo')service.undoRedo(action);else if(action==='delete')service.deleteSelection();return;}if(e.defaultPrevented||freeDrawing.value||document.querySelector('.p-dialog-mask'))return;if(e.key==='Escape'){if(activeDialog.value)closeDocked();else if(previewPicker.value)previewPicker.value=false;else if(customize.value)finishCustom(false);else {closeMenu();clearSelection()}return}if(switching.value||replaceId.value||closeId.value||customize.value||e.target instanceof HTMLElement&&e.target.closest('input,textarea,select,[contenteditable]'))return;const action=shortcutAction(shortcuts.value,e);if(e.repeat&&!action&&Object.values(shortcuts.value).includes(keyboardShortcut(e))){e.preventDefault();return}if(geoMode.value&&(!action||!['new','open','save','export','undo','redo'].includes(action)))return;if(!action){if(!e.repeat&&keyboardShortcut(e)==='Mod+a'){e.preventDefault();selectAllStops()}return}if(['copy','cut','duplicate'].includes(action)&&!selectedIds.value.length||action==='delete'&&!selectedIds.value.length||action==='paste'&&!canPaste.value)return;e.preventDefault();if(action==='new')requestNewProject();else if(action==='open')openFile();else if(action==='save'){saveCurrent()}else if(action==='export')beginFileAction('copy');else if(action==='undo'){if(geoMode.value&&geoWorkspace.value?.handleDraftHistory('undo'))return;if(geoMode.value&&geoWorkspace.value&&!geoWorkspace.value.canLeave())return;if(geoMode.value)geoWorkspace.value?.cancelEdit();project.undo()}else if(action==='redo'){if(geoMode.value&&geoWorkspace.value?.handleDraftHistory('redo'))return;if(geoMode.value&&geoWorkspace.value&&!geoWorkspace.value.canLeave())return;if(geoMode.value)geoWorkspace.value?.cancelEdit();project.redo()}else editAction(action)}
let blockedBeforeProfile=false
function suspendForProfile(event:Event){blockedBeforeProfile=blocked.value;clearTimeout(timer);if(ready.value&&!blocked.value&&!switching.value){stashAll();void persist()}blocked.value=true;(event as CustomEvent<Promise<unknown>[]>).detail?.push(pending)}
function flushForProfile(event:Event){
 const waits=(event as CustomEvent<Promise<unknown>[]>).detail
 if(!ready.value||blocked.value||switching.value||freeDrawing.value||!geoReadyForSave()){waits?.push(Promise.reject(Error('Projet non prêt pour la sauvegarde')));return}
 clearTimeout(timer);stashAll()
 waits?.push(persist().then(ok=>{if(!ok)throw Error('Sauvegarde locale impossible')}))
}
function resumeProfile(){blocked.value=blockedBeforeProfile;recoverCurrent()}
onMounted(()=>{window.addEventListener('pointermove',placement.move,{capture:true,passive:false});window.addEventListener('pointerup',sharedPlacementUp,true);window.addEventListener('pointercancel',sharedPlacementCancel,true);window.addEventListener('lostpointercapture',sharedPlacementLost,true);window.addEventListener('keydown',sharedPlacementKey,true);window.addEventListener('blur',cancelSharedPlacement);void initialize();window.addEventListener('keydown',keyboard);window.addEventListener('pagehide',recoverCurrent);window.addEventListener('clu-profile:restored',suspendForProfile);window.addEventListener('clu-profile:flush',flushForProfile);window.addEventListener('clu-profile:resume',resumeProfile)})
onBeforeUnmount(()=>{cropObserver?.disconnect();++cropGeneration;cancelSharedPlacement();window.removeEventListener('pointermove',placement.move,true);window.removeEventListener('pointerup',sharedPlacementUp,true);window.removeEventListener('pointercancel',sharedPlacementCancel,true);window.removeEventListener('lostpointercapture',sharedPlacementLost,true);window.removeEventListener('keydown',sharedPlacementKey,true);window.removeEventListener('blur',cancelSharedPlacement);disposed=true;clearTimeout(timer);recoverCurrent();for(const id of [...sessions.keys()])disposeSession(id);window.removeEventListener('keydown',keyboard);window.removeEventListener('pagehide',recoverCurrent);window.removeEventListener('clu-profile:restored',suspendForProfile);window.removeEventListener('clu-profile:flush',flushForProfile);window.removeEventListener('clu-profile:resume',resumeProfile)})
</script>
<template>
<main class="classic-workspace clu-topbar-layout" :lang="locale" :class="{solid:!prefs.glass,focused:focus&&!customize,customizing:customize,'tools-right':prefs.toolDock==='right','tools-bottom':prefs.toolDock==='bottom','tools-top':prefs.toolDock==='top','island-left':islandLeft,'island-right':islandRight,'island-bottom':islandBottom,'island-free':prefs.islandDock==='free','labels-icons':prefs.labels==='icons','labels-text':prefs.labels==='text','accent-gradient':prefs.accentEffect==='gradient','panel-left':prefs.swap,'nav-left':prefs.fileDock==='left','nav-right':prefs.fileDock==='right','nav-bottom':prefs.fileDock==='bottom','has-project-tabs':true,'free-drawing-mode':freeDrawing,'r25-multiproject':serviceMode?serviceWorkspace?.isSplit:split,'geo-mode':geoMode&&!serviceMode,'service-mode':serviceMode}" :style="{...toolOrderCss,'--clu-user-accent':prefs.accent,'--island-x':prefs.islandX+'%','--island-y':prefs.islandY+'%','--classic-panel':currentPanelWidth+'px','--classic-alpha':String(1-prefs.glassLevel*.003)}">
  <header class="classic-header classic-glass" :class="['labels-'+prefs.labels]">
    <div class="classic-nav clu-topbar" :class="['labels-'+prefs.labels]">
      <div v-for="(group,g) in navGroups" :key="g" class="classic-nav-group" :class="'group-'+g">
        <strong v-if="g===0" class="classic-brand">CLU<span class="clu-brand-dot">.</span></strong>
        <div v-for="(run,r) in group" :key="r" :class="{'clu-mode-selector':run.kind==='mode','clu-history-selector':run.kind==='history','clu-plain-selector':run.kind==='plain'}">
          <button v-for="id in run.ids" :key="id" :data-nav-id="id" :title="navItems[id].label" :aria-label="navItems[id].label" :disabled="toolbarDisabled(id)" :class="{active:toolbarActive(id)}" :aria-pressed="isModeButton(id)?toolbarActive(id):undefined" @click="triggerToolbar(id,$event)"><Icon :name="navItems[id].icon"/><small v-if="!['settings','undo','redo'].includes(id)||prefs.labels==='text'">{{navItems[id].label}}</small></button>
        </div>
      </div>
    </div>
  </header>
  <div ref="islandArea" class="classic-view-stack clu-project-strip" :inert="switching||freeDrawing">
    <div ref="islandPositioner" class="clu-project-positioner">
      <div class="clu-project-capsule classic-glass" :inert="customize">
        <div v-if="serviceMode" class="classic-project-tabs"><div class="project-tab-list"><div v-for="tab in serviceWorkspace?.tabs??[]" :key="tab.id" class="project-tab" :class="{active:tab.id===serviceWorkspace?.activeProjectId}"><button class="project-tab-name" :title="tab.name" @click="serviceWorkspace?.activate(tab.id)" @dblclick.stop="serviceWorkspace?.renameProject(tab.id)" @keydown.f2.stop.prevent="serviceWorkspace?.renameProject(tab.id)">{{tab.name}}</button><button :aria-label="tr('Fermer le projet','Close project')+' '+tab.name" @click="serviceWorkspace?.closeProject(tab.id)"><Icon class="classic-danger-icon" name="close" :size="14"/></button></div><button v-if="(serviceWorkspace?.tabs.length??0)<2" @click="serviceWorkspace?.newProject()" :title="tr('Nouveau projet','New project')" :aria-label="tr('Nouveau projet','New project')"><Icon name="plus"/></button></div><div class="project-tab-list"><button :class="{active:!serviceWorkspace?.isSplit}" @click="serviceWorkspace?.setSplit(false)" :title="tr('Vue unique','Single view')" :aria-label="tr('Vue unique','Single view')"><Icon name="file"/></button><button :class="{active:serviceWorkspace?.isSplit}" :disabled="(serviceWorkspace?.tabs.length??0)<2" @click="serviceWorkspace?.setSplit(true)" :title="tr('Vue gauche / droite','Side by side')" :aria-label="tr('Vue gauche / droite','Side by side')"><Icon name="stack"/></button></div></div><div v-else class="classic-project-tabs"><div class="project-tab-list"><div v-for="tab in openTabs" :key="tab.id" class="project-tab" :class="{active:tab.id===activeId}"><input v-if="renamingId===tab.id" v-model="renameDraft" class="project-tab-rename" maxlength="80" :aria-label="tr('Nom du projet','Project name')" @click.stop @dblclick.stop @keydown.enter.stop.prevent="finishProjectRename(true)" @keydown.esc.stop.prevent="finishProjectRename(false)" @blur="finishProjectRename(true)"><button v-else class="project-tab-name" :title="tab.name+' — '+tr('Double-cliquer pour renommer','Double-click to rename')" @click="activateId(tab.id)" @dblclick.stop.prevent="startProjectRename(tab.id)" @keydown.f2.stop.prevent="startProjectRename(tab.id)">{{tab.name}}</button><button :aria-label="tr('Fermer le projet','Close project')+' '+tab.name" @click="closeId=tab.id"><Icon class="classic-danger-icon" name="close" :size="14"/></button></div><button v-if="openIds.length<2" @click="newProject" :title="tr('Nouveau projet','New project')" :aria-label="tr('Nouveau projet','New project')"><Icon name="plus"/></button></div><div class="project-tab-list"><button :class="{active:!split}" @click="singleView" :title="tr('Vue unique','Single view')" :aria-label="tr('Vue unique','Single view')"><Icon name="file"/></button><button :class="{active:split}" :disabled="openIds.length<2" @click="toggleSplit"  :title="geoMode?tr('Vue gauche / droite','Side by side'):tr('Vue haut / bas','Stacked view')" :aria-label="geoMode?tr('Vue gauche / droite','Side by side'):tr('Vue haut / bas','Stacked view')"><Icon name="stack"/></button></div></div>
        <div v-show="!serviceMode&&!geoMode&&!split" id="clu-zoom-slot" class="classic-zoom-slot"></div>
      </div>
      <button v-if="customize&&prefs.islandDock==='free'" type="button" class="clu-island-drag classic-glass" :title="tr('Déplacer l’encoche','Move project bar')" :aria-label="tr('Déplacer l’encoche','Move project bar')" @pointerdown="dragIsland" @keydown="nudgeIsland"><Icon name="move"/></button>
    </div>
  </div>
  <ServiceWorkspace v-if="serviceLoaded" v-show="serviceMode" ref="serviceWorkspace" :enabled="serviceMode" :customizing="customize&&serviceMode" :sources="serviceSources" :english="locale!=='fr'" :tool-dock="prefs.toolDock" :tool-order="prefs.serviceToolOrder" :panel-left="prefs.swap" @panel-resize="resizeInspector" @panel-key="resizeInspectorKey" @panel-reset="temporaryPanelWidth=null" @open-community="openDestination('/communaute?type=service')" @open-projects="openLibrary" @open-file="openFile"/>
  <GeographicWorkspace v-if="!serviceMode&&geoMode" ref="geoWorkspace" :customizing="customize" :sessions="geoSessions" :active-id="activeId" :split="split" :ratio="ratio" :style-id="geoStyle" :english="locale!=='fr'" :panel-open="geoPanelOpen" :panel-left="prefs.swap" :switching="switching" :tool-dock="prefs.toolDock" :tool-order="prefs.geoToolOrder" @activate="activateSession" @camera-change="geoCameraChanged" @editor-view-change="geoEditorViewChanged" @style-change="geoStyleChanged" @panel-toggle="geoPanelOpen=true" @split-resize="startResize" @split-key="resizeSplitKey" @split-reset="resetSplit" @panel-resize="resizeInspector" @panel-key="resizeInspectorKey" @panel-reset="temporaryPanelWidth=null"/>
  <div v-else-if="!serviceMode" class="classic-body" :class="{'hide-panel':!showSidePanel}">
    <section ref="canvasRef" class="classic-canvas" :class="{'project-split':split&&secondaryId,'r25-dock-visible':sharedDockVisible}" :style="{'--split-ratio':ratio+'%','--r25-top-track':ratio+'fr','--r25-bottom-track':(100-ratio)+'fr'}" :inert="switching||customize"><div id="clu-shared-tool-dock" v-show="sharedDockVisible" class="r25-shared-dock" :class="{'map-editor':split,'classic-docked':split,'classic-tools-right':prefs.toolDock==='right','classic-tools-bottom':prefs.toolDock==='bottom','classic-tools-top':prefs.toolDock==='top'}"/><template v-if="ready"><template v-for="(id,i) in paneIds" :key="id"><div v-if="i===1" class="project-divider" role="separator" aria-orientation="horizontal" tabindex="0" :aria-label="tr('Redimensionner les plans','Resize plans')" :aria-valuenow="Math.round(ratio)" :aria-valuemin="25" :aria-valuemax="75" @pointerdown="startResize" @keydown="resizeSplitKey" @dblclick="resetSplit"/><ProjectPane v-if="sessions.get(id)" :session="sessions.get(id)!" :active="id===activeId" :class="{'pane-bottom':i===1}" :tools-visible="paneIds.some(pid=>!sessions.get(pid)?.preview.value)" :dock="!split||id===paneIds[0]" :tool-dock="prefs.toolDock" :focus-mode="focus&&!customize" :shared-drawing="freeDrawing" :split="split" :inspector="id===activeId?inspector:null" :branch-inspector="id===activeId?branchInspector:null" :selected="id===activeId?selectedIds:sessions.get(id)!.view.selected" :actions="paneActions" :zoom-target="!geoMode&&id===activeId&&!split?'#clu-zoom-slot':undefined" @new-project="newProject" @view-change="schedule" @clear-inspector="id===activeId&&(branchInspector=null,inspector=null)"/></template></template><div id="clu-stop-position" v-show="showPosition" class="classic-position-area" :class="{'position-top':split&&paneIds[0]===activeId,'position-bottom':split&&paneIds[1]===activeId}"/></section>
    <aside v-show="showSidePanel" class="classic-inspector classic-glass" :data-panel="panelView"><div class="classic-panel-resize" role="separator" aria-orientation="vertical" tabindex="0" :aria-label="tr('Redimensionner le panneau (double-clic pour réinitialiser)','Resize panel (double-click to reset)')" :aria-valuenow="currentPanelWidth" @pointerdown="resizeInspector" @keydown="resizeInspectorKey" @dblclick="temporaryPanelWidth=null"></div>
      <div v-show="panelView==='dialog'" id="clu-docked-dialogs" class="classic-panel-page classic-dialog-page"></div>
      <section v-show="panelView==='preview'" class="classic-panel-page classic-command-page"><div class="classic-panel-head"><Icon name="eye"/><b>{{tr('Prévisualiser','Preview')}}</b><button @click="previewPicker=false" :title="tr('Fermer','Close')"><Icon name="close"/></button></div><div class="classic-inspector-content classic-menu-items classic-preview-items"><button v-for="mode in PREVIEW_MODES" :key="mode" @click="selectPreview(mode)"><span class="classic-preview-logo"><img :src="previewLogos[mode]" alt=""/></span>{{mode==='CLU_DESIGN'?'CLU Design':mode==='ILEVIA'?'ILÉVIA':mode==='TISSEO'?'TISSÉO':mode}}<Icon v-if="(split?scopedPreview:previewMode)===mode" name="check" class="classic-preview-check"/></button></div></section>
      <div id="clu-customize-schematic" v-show="panelView==='customize'" class="clu-customize-host"/>

      <div v-show="panelView==='tree'" class="classic-panel-page classic-tree-page"><div class="classic-panel-head"><button @click="treeOpen=!treeOpen"><Icon name="layers"/><b>{{tr('Projet et calques','Project and layers')}}</b><Icon :name="treeOpen?'minus':'plus'" :size="13"/></button><button @click="panelOpen=false" :aria-label="tr('Masquer','Hide')"><Icon name="right"/></button></div>
      <div v-if="treeOpen" class="classic-layer-search"><input v-model="treeQuery" :placeholder="tr('Rechercher un élément... (stations, outils)','Search elements... (stations, tools)')" :aria-label="tr('Rechercher un élément','Search elements')"/><button v-if="treeQuery" @click="treeQuery=''" :title="tr('Effacer','Clear')"><Icon name="close" :size="14"/></button></div>
      <div v-if="treeOpen&&split" class="r251-layer-tabs" role="group" :aria-label="tr('Calques par projet','Layers by project')"><button v-for="tab in layerTabs" :key="tab.id" :class="{active:tab.id===activeId}" :aria-pressed="tab.id===activeId" :title="tab.projectName" @click="activateId(tab.id)"><span class="classic-layer-line-color" :style="{background:tab.color}"/><span>{{tab.name}}</span><small>{{tab.projectName}}</small></button></div><div v-if="treeOpen&&!split" class="classic-layer-line"><span class="classic-layer-line-color" :style="{background:project.line.color||'currentColor'}"/><span>{{layerLineName}}</span></div><div v-if="treeOpen" class="classic-tree" @click.self="clearSelection"><div v-for="item in visibleTree" :key="item.id" class="classic-tree-row" :class="{'drop-target':dropTarget===item.id,'layer-muted':hiddenIds.has(item.id)||layerMeta.hidden.includes(item.id)}" :style="{paddingLeft:(8+item.depth*12)+'px'}" @dragover="onTreeDragOver(item.id,$event)" @drop.prevent.stop="dropStops(item.id)" @contextmenu.prevent="selectContext(item.id)"><button v-if="expandable.has(item.id)" class="classic-tree-toggle" :aria-expanded="!collapsed.has(item.id)" @click="toggleBranch(item.id)"><span>{{collapsed.has(item.id)?'▸':'▾'}}</span></button><span v-else class="classic-tree-indent"/><button :class="{active:inspector===item.id||selectedIds.includes(item.id)}" :draggable="!lockedIds.has(item.id)" @dragstart="startStopDrag(item.id,$event)" @dragend="dragStops=[];dropTarget=null" @click="selectTree(item.id,$event)" @dblclick="openLayer(item.id)"><Icon v-if="item.kind!=='stop'" :name="item.kind==='group'?'folder':item.kind==='annotation'?'edit':item.free?'edit':item.kind==='fork'?'branch':item.kind==='parallelBranches'?'parallel':item.kind==='loop'||item.kind==='oneWayLoop'?'loop':'layers'" :size="15"/><span>{{item.name||tr('Arrêt sans nom','Unnamed stop')}}</span></button><button class="tree-flag" :title="tr('Visibilité','Visibility')" :aria-label="tr('Visibilité','Visibility')+' '+item.name" @click="flagLayer(item.id,'hidden')"><Icon :name="hiddenIds.has(item.id)||layerMeta.hidden.includes(item.id)?'eyeoff':'eye'" :size="14"/></button><button class="tree-flag" :title="tr('Verrouiller / déverrouiller','Lock / unlock')" :aria-label="tr('Verrouiller / déverrouiller','Lock / unlock')+' '+item.name" @click="flagLayer(item.id,'locked')"><Icon :name="lockedIds.has(item.id)||layerMeta.locked.includes(item.id)?'lock':'unlock'" :size="14"/></button><button class="tree-trash" :disabled="lockedIds.has(item.id)" :title="tr('Supprimer','Delete')" @click="removeOne(item.id)"><Icon class="classic-danger-icon" name="trash" :size="14"/></button></div><span v-if="!visibleTree.length" class="classic-empty">{{tr('Aucun élément','No elements')}}</span></div>
      <form v-if="editingGroup" class="classic-layer-search" @submit.prevent="saveGroupName"><input v-model="groupName" :aria-label="tr('Nom du groupe','Group name')"/><button type="submit" :title="tr('Enregistrer','Save')"> {{tr('OK','OK')}} </button><button type="button" @click="editingGroup=null"><Icon name="close" :size="14"/></button></form><div v-if="contextId" class="classic-layer-context"><button @click="openLayer(contextId);contextId=null">{{tree.find(r=>r.id===contextId)?.kind==='group'?tr('Renommer le dossier','Rename folder'):tr('Propriétés','Properties')}}</button><button @click="editAction('copy');contextId=null">{{tr('Copier','Copy')}}</button><button @click="editAction('cut');contextId=null">{{tr('Couper','Cut')}}</button><button @click="editAction('paste');contextId=null">{{tr('Coller','Paste')}}</button><button @click="editAction('duplicate');contextId=null">{{tr('Dupliquer','Duplicate')}}</button><button @click="flagSelected('locked')">{{tr('Verrouiller / déverrouiller','Lock / unlock')}}</button><button @click="removeSelected();contextId=null">{{tr('Supprimer','Delete')}}</button><button @click="contextId=null">{{tr('Fermer','Close')}}</button></div>
      <div v-if="selectedIds.length" class="classic-layer-count">{{selectedIds.length}} {{tr('élément(s) sélectionné(s)','selected item(s)')}}</div><div class="classic-layer-actions"><button :disabled="!selectedIds.length||selectionLocked" @click="editAction('cut')" :title="tr('Couper','Cut')"><Icon name="cut"/></button><button :disabled="!selectedIds.length" @click="editAction('copy')" :title="tr('Copier','Copy')"><Icon name="copy"/></button><button :disabled="!canPaste" @click="editAction('paste')" :title="tr('Coller','Paste')"><Icon name="paste"/></button><button :disabled="!selectedIds.length||selectionLocked" @click="editAction('duplicate')" :title="tr('Dupliquer','Duplicate')"><Icon name="copyplus"/></button><button :disabled="selectedIds.length<2||selectionLocked" @click="groupSelected" title="Grouper"><Icon name="group"/></button><button :disabled="!selectedIds.some(id=>layerMeta.groups.some(g=>g.id===id))||selectionLocked" @click="ungroupSelected" title="Dégrouper"><Icon name="ungroup"/></button><button :disabled="!selectedIds.length" @click="flagSelected('locked')" :title="tr('Verrouiller / déverrouiller','Lock / unlock')"><Icon name="lock"/></button><button :disabled="!selectedIds.length||selectionLocked" @click="removeSelected" :title="tr('Supprimer','Delete')"><Icon class="classic-danger-icon" name="trash"/></button><button @click="selectAllStops" :title="tr('Tout sélectionner','Select all')"><Icon name="selectall"/></button></div></div>

    <Transition name="classic-panel-swap"><section v-show="panelView==='tools'" class="classic-panel-page classic-tools-page"><div class="classic-panel-head"><b>{{tr('Outils','Tools')}}</b><div class="classic-tool-tabs"><button :class="{active:section==='line'}" @click="lineTools">{{tr('Ligne','Line')}}</button><button v-if="inspector" :class="{active:section==='stop'}" @click="section='stop'">{{tr('Arrêt','Stop')}}</button></div><button @click="closeTools" :title="tr('Fermer','Close')"><Icon name="close"/></button></div><div class="classic-inspector-content"><div v-show="section==='line'"><GeneralMapSettings preserve-loaded-style @open-crop="openCrop" @open-custom-map-size="size=Number(project.line.mapSize);customSize=true" @open-custom-line-thickness="thickness=project.line.lineThickness;customThickness=true"/></div><div id="clu-stop-inspector" v-show="section==='stop'"></div></div></section></Transition>
    <Transition name="classic-panel-swap"><section v-if="menuSheet==='edit'" v-show="panelView==='menu'" class="classic-panel-page classic-command-page"><div class="classic-panel-head"><Icon name="edit"/><b>{{navItems.edit.label}}</b><button @click="closeMenu" :title="tr('Fermer','Close')"><Icon name="close"/></button></div><div class="classic-inspector-content classic-menu-items"><button :disabled="!selectedIds.length||selectionLocked" @click="editAction('cut')"><Icon name="cut"/>{{tr('Couper','Cut')}}<kbd>{{shortcutLabel(shortcuts.cut)}}</kbd></button><button :disabled="!selectedIds.length" @click="editAction('copy')"><Icon name="copy"/>{{tr('Copier','Copy')}}<kbd>{{shortcutLabel(shortcuts.copy)}}</kbd></button><button :disabled="!canPaste" @click="editAction('paste')"><Icon name="paste"/>{{tr('Coller','Paste')}}<kbd>{{shortcutLabel(shortcuts.paste)}}</kbd></button><button :disabled="!selectedIds.length||selectionLocked" @click="editAction('duplicate')"><Icon name="copyplus"/>{{tr('Dupliquer','Duplicate')}}</button><button @click="selectAllStops"><Icon name="selectall"/>{{tr('Tout sélectionner','Select all')}}</button><button :disabled="!selectedIds.length||selectionLocked" @click="removeSelected"><Icon name="trash"/>{{tr('Supprimer','Delete')}}</button></div></section></Transition>
    </aside>
    <button v-if="!showSidePanel&&!focus&&!freeDrawing" class="classic-show-panel classic-glass" @click="panelOpen=true" :title="tr('Projet et calques','Project and layers')"><Icon name="right"/></button>
  </div>
  <div v-if="customize" class="classic-panel-page classic-custom-page clu-custom-floating classic-glass" :style="{width:currentPanelWidth+'px'}">
        <div class="classic-panel-head"><b>{{tr('Personnaliser','Customize')}}</b><button @click="finishCustom(false)" :title="tr('Annuler','Cancel')"><Icon name="close"/></button></div>
        <div class="classic-custom-tabs"><button v-for="tab in [{id:'layout',name:tr('Disposition','Layout')},{id:'style',name:tr('Apparence','Appearance')},{id:'keys',name:tr('Raccourcis','Shortcuts')}]" :key="tab.id" :class="{active:editTab===tab.id}" @click="editTab=tab.id">{{tab.name}}</button></div>
        <div class="classic-inspector-content classic-library custom-content">
          <template v-if="editTab==='layout'"><label>{{tr('Barre principale','Main bar')}}<select v-model="prefs.fileDock"><option value="top">{{tr('Haut','Top')}}</option><option value="bottom">{{tr('Bas','Bottom')}}</option><option value="left">{{tr('Gauche','Left')}}</option><option value="right">{{tr('Droite','Right')}}</option></select></label><label>{{tr('Barre de création','Creation toolbar')}}<select v-model="prefs.toolDock"><option value="left">{{tr('Gauche','Left')}}</option><option value="right">{{tr('Droite','Right')}}</option><option value="bottom">{{tr('Bas','Bottom')}}</option><option value="top">{{tr('Haut','Top')}}</option></select></label><label>{{tr('Encoche projets & zoom','Project & zoom bar')}}<select :value="prefs.islandDock" @change="chooseIslandDock(($event.target as HTMLSelectElement).value as IslandDock)"><option value="top">{{tr('Haut — centre','Top — center')}}</option><option value="bottom">{{tr('Bas — centre','Bottom — center')}}</option><option value="top-left">{{tr('Haut à gauche','Top left')}}</option><option value="top-right">{{tr('Haut à droite','Top right')}}</option><option value="bottom-left">{{tr('Bas à gauche','Bottom left')}}</option><option value="bottom-right">{{tr('Bas à droite','Bottom right')}}</option><option value="free">{{tr('Position libre','Free position')}}</option></select></label><div v-if="prefs.islandDock==='free'" class="clu-island-settings"><p>{{tr('Glisse la poignée de l’encoche ou règle sa position.','Drag the bar handle or adjust its position.')}}</p><label>{{tr('Horizontal','Horizontal')}}<input type="range" min="0" max="100" v-model.number="prefs.islandX"><output>{{Math.round(prefs.islandX)}} %</output></label><label>{{tr('Vertical','Vertical')}}<input type="range" min="0" max="100" v-model.number="prefs.islandY"><output>{{Math.round(prefs.islandY)}} %</output></label></div><label>{{tr('Panneau à gauche','Panel on left')}}<input type="checkbox" v-model="prefs.swap"></label><label>{{tr('Largeur du panneau','Panel width')}}<input type="range" min="220" max="420" v-model.number="prefs.rightWidth"></label><b class="clu-order-heading">{{tr('Ordre des boutons de la barre principale','Main toolbar button order')}}</b><div v-for="(id,i) in visibleNav" :key="id" class="classic-order clu-nav-order" :data-order-id="id" draggable="true" @dragstart="dragNav(id,$event)" @dragend="dragged=null" @dragover.prevent @drop.prevent="onDrop(id)"><Icon :name="navItems[id].icon"/><span>{{navItems[id].label}}</span><button :disabled="i===0" @click="moveNavBy(id,-1)" :aria-label="tr('Monter ','Move up ')+navItems[id].label" :title="tr('Monter','Move up')">↑</button><button :disabled="i===visibleNav.length-1" @click="moveNavBy(id,1)" :aria-label="tr('Descendre ','Move down ')+navItems[id].label" :title="tr('Descendre','Move down')">↓</button></div><div class="clu-creation-order"><b>{{tr('Ordre des outils de création','Creation tool order')}}</b><div v-for="(id,i) in currentCreationOrder" :key="id" class="classic-order" :data-creation-order-id="id"><span>{{creationNames[id]||id}}</span><button :disabled="i===0" @click="moveCreation(id,-1)" :aria-label="'Monter '+creationNames[id]">↑</button><button :disabled="i===currentCreationOrder.length-1" @click="moveCreation(id,1)" :aria-label="'Descendre '+creationNames[id]">↓</button></div></div></template>
          <template v-else-if="editTab==='style'"><label>{{tr('Thème','Theme')}}<select v-model="prefs.theme"><option value="system"> {{tr('Auto','Auto')}} </option><option value="light">{{tr('Clair','Light')}}</option><option value="dark">{{tr('Sombre','Dark')}}</option></select></label><div class="clu-accent-options"><b>{{tr('Couleur d’accent','Accent color')}}</b><label>{{tr('Style du thème','Theme style')}}<select v-model="prefs.accentEffect" @change="!customize&&commitSettings()"><option value="gradient">{{tr('Dégradé coloré','Color gradient')}}</option><option value="solid">{{tr('Fond uni','Solid background')}}</option></select></label><div class="clu-accent-grid"><button v-for="[name,value] in accentThemes" :key="value" :title="name" :aria-label="name" :aria-pressed="prefs.accent===value" :style="{'--swatch':value}" @click="chooseAccent(value);if(!customize)commitSettings()">{{name}}</button></div><label>{{$clu('Personnalisée','Custom')}} <input type="color" v-model="prefs.accent" @change="!customize&&commitSettings()"></label></div><label>{{tr('Langue','Language')}}<select v-model="locale"><option v-for="language in languages" :key="language.code" :value="language.code">{{language.flag}} {{language.name}}</option></select></label><label>Glass<input type="checkbox" v-model="prefs.glass"><input type="range" min="0" max="100" v-model.number="prefs.glassLevel"></label><label>{{tr('Libellés','Labels')}}<select v-model="prefs.labels"><option value="both">{{tr('Icônes + texte','Icons + text')}}</option><option value="icons">{{tr('Icônes','Icons')}}</option><option value="text">{{tr('Texte','Text')}}</option></select></label><label v-if="!geoMode&&!serviceMode">{{tr('Mode concentration','Focus mode')}}<input type="checkbox" v-model="focus"></label></template>
          <template v-else><label v-for="(name,id) in shortcutNames" :key="id">{{name}}<input readonly :value="shortcutLabel(shortcuts[id])" @keydown="captureShortcut(id,$event)" :aria-label="name"/></label><button @click="shortcuts={...defaultShortcuts}">{{tr('Rétablir les raccourcis','Reset shortcuts')}}</button></template>
        </div><div class="classic-custom-footer"><button @click="undoCustom">{{tr('Revenir','Revert')}}</button><button @click="resetCustom">{{tr('Réinitialiser','Reset')}}</button><button class="primary" @click="finishCustom(true)">{{tr('Appliquer','Apply')}}</button></div>
      </div>

  <Dialog :visible="menuSheet==='file'||menuSheet==='settings'" @update:visible="v=>{if(!v)closeMenu()}" management modal :header="menuSheet?navItems[menuSheet].label:''" :style="{width:'min(420px,94vw)'}"><div class="classic-menu-items clu-management-menu">
    <template v-if="menuSheet==='file'"><template v-if="!serviceMode">
      <button :disabled="!ready||blocked||switching||freeDrawing||customize" @click="requestNewProject"><Icon name="fileplus"/>{{tr('Nouveau projet','New project')}}<kbd>{{shortcutLabel(shortcuts.new)}}</kbd></button>
      <button @click="openFile"><Icon name="folder"/>{{tr('Ouvrir un projet','Open a project')}}<kbd>{{shortcutLabel(shortcuts.open)}}</kbd></button>
      <button @click="openLibrary"><Icon name="folder"/>{{tr('Mes projets','My projects')}}</button><hr>
      <button v-if="entries.some(e=>e.id===activeId)" @click="closeMenu();saveCurrent()"><Icon name="save"/>{{tr('Enregistrer les modifications','Save changes')}}<kbd>{{shortcutLabel(shortcuts.save)}}</kbd></button><button @click="beginFileAction('copy')"><Icon name="save"/>{{tr('Enregistrer une copie','Save a copy')}}<kbd>{{shortcutLabel(shortcuts.export)}}</kbd></button>
      <button @click="beginFileAction('export')"><Icon name="download"/>{{tr('Exporter un projet','Export a project')}}</button><button @click="startShare"><Icon name="upload"/>{{tr('Partager le projet','Share project')}}</button><hr>
      <button @click="presetLoaded=true;presetOpen=true;closeMenu()"><Icon name="grid"/>{{tr('Utiliser un préréglage','Use a preset')}}</button>
      <button @click="transportLoaded=true;transportOpen=true;closeMenu()"><Icon name="library"/>{{tr('Gestionnaire de transport','Transport manager')}}</button><hr>
      <button @click="backupOpen=true;closeMenu()"><Icon name="download"/>{{tr('Sauvegardes locales','Local backups')}}<Icon class="classic-format-chevron" name="chevron"/></button><hr>
      <button :aria-expanded="exportChoices" @click="exportChoices=!exportChoices"><Icon name="image"/>{{tr('Exporter au format','Export as')}}<Icon class="classic-format-chevron" name="chevron"/></button><template v-if="exportChoices"><button v-for="format in exportFormats" :key="format" class="clu-format-choice" @click="openFormat(format)"><Icon name="file"/>{{format.toUpperCase()}}</button><button v-if="geoMode" class="clu-format-choice" @click="closeMenu();exportGeographicJson()"><Icon name="map"/>GeoJSON</button></template>
    </template>
    <template v-else>
      <button @click="closeMenu();serviceWorkspace?.newProject()"><Icon name="fileplus"/>{{tr('Nouveau projet','New project')}}<kbd>{{shortcutLabel(shortcuts.new)}}</kbd></button>
      <button @click="closeMenu();serviceWorkspace?.openFile()"><Icon name="folder"/>{{tr('Ouvrir un projet','Open a project')}}<kbd>{{shortcutLabel(shortcuts.open)}}</kbd></button>
      <button @click="openLibrary"><Icon name="folder"/>{{tr('Mes projets','My projects')}}</button><hr>
      <button v-if="serviceWorkspace?.savedProjects.some(p=>p.id===serviceWorkspace?.activeProjectId)" @click="closeMenu();serviceWorkspace?.saveCurrent()"><Icon name="save"/>{{tr('Enregistrer les modifications','Save changes')}}<kbd>{{shortcutLabel(shortcuts.save)}}</kbd></button><button :disabled="!serviceWorkspace?.activeProjectId" @click="closeMenu();serviceWorkspace?.saveCopy()"><Icon name="save"/>{{tr('Enregistrer une copie','Save a copy')}}<kbd>{{shortcutLabel(shortcuts.export)}}</kbd></button>
      <button :disabled="!serviceWorkspace?.activeProjectId" @click="closeMenu();serviceWorkspace?.exportProject()"><Icon name="download"/>{{tr('Exporter un projet','Export a project')}}</button><button @click="startShare"><Icon name="upload"/>{{tr('Partager le projet','Share project')}}</button><hr>
      <button :disabled="!serviceWorkspace?.activeProjectId" @click="closeMenu();serviceWorkspace?.prepareImport('presets')"><Icon name="grid"/>{{tr('Utiliser un préréglage','Use a preset')}}</button>
      <button @click="transportLoaded=true;transportOpen=true;closeMenu()"><Icon name="library"/>{{tr('Gestionnaire de transport','Transport manager')}}</button><hr>
      <button @click="backupOpen=true;closeMenu()"><Icon name="download"/>{{tr('Sauvegardes locales','Local backups')}}</button><hr>
      <button :disabled="!serviceWorkspace?.activeProjectId" :aria-expanded="exportChoices" @click="exportChoices=!exportChoices"><Icon name="image"/>{{tr('Exporter au format','Export as')}}<Icon class="classic-format-chevron" name="chevron"/></button><template v-if="exportChoices"><button v-for="format in exportFormats" :key="format" class="clu-format-choice" @click="openFormat(format)"><Icon name="file"/>{{format.toUpperCase()}}</button></template>
    </template></template>
    <template v-else-if="menuSheet==='settings'"><div class="classic-library classic-settings-menu"><a href="https://x.com/Bot_CLU" target="_blank" rel="noopener noreferrer"><Icon name="twitter"/>X / Twitter</a><a href="https://discord.gg/3n66er9vGD" target="_blank" rel="noopener noreferrer"><Icon name="discord"/>Discord</a><hr><label>{{tr('Thème','Theme')}}<select v-model="prefs.theme" @change="commitSettings"><option value="system"> {{tr('Auto','Auto')}} </option><option value="light">{{tr('Clair','Light')}}</option><option value="dark">{{tr('Sombre','Dark')}}</option></select></label><div class="clu-accent-options"><b>{{tr('Couleur d’accent','Accent color')}}</b><label>{{tr('Style du thème','Theme style')}}<select v-model="prefs.accentEffect" @change="!customize&&commitSettings()"><option value="gradient">{{tr('Dégradé coloré','Color gradient')}}</option><option value="solid">{{tr('Fond uni','Solid background')}}</option></select></label><div class="clu-accent-grid"><button v-for="[name,value] in accentThemes" :key="value" :title="name" :aria-label="name" :aria-pressed="prefs.accent===value" :style="{'--swatch':value}" @click="chooseAccent(value);if(!customize)commitSettings()">{{name}}</button></div><label>{{$clu('Personnalisée','Custom')}} <input type="color" v-model="prefs.accent" @change="!customize&&commitSettings()"></label></div><label>{{tr('Traduction','Language')}}<select v-model="locale"><option v-for="language in languages" :key="language.code" :value="language.code">{{language.flag}} {{language.name}}</option></select></label><button @click="showReleaseNotes"><Icon name="file"/>{{welcomeText[normalizeLocale(locale)][3]}}</button><button @click="openShortcutDialog"><Icon name="settings"/>{{tr('Raccourcis clavier','Keyboard shortcuts')}}</button><button @click="resetSettings"><Icon name="history"/>{{tr('Réinitialiser les réglages','Reset settings')}}</button></div></template>
  </div></Dialog>
  <ShareProjectDialog v-if="shareSource" :source="shareSource" :capture="shareCapture.run" :english="locale!=='fr'" @close="shareSource=null"/>
  <Dialog v-model:visible="backupOpen" management modal :header="tr('Sauvegardes locales','Local backups')"><div class="classic-library clu-management-menu"><MainMenu profile-only classic-rows/><button @click="downloadAll"><Icon name="download"/>{{tr('Exporter les projets de ce mode','Export projects in this mode')}}</button></div></Dialog>
  <Dialog v-model:visible="libraryOpen" management modal :header="tr('Mes projets','My projects')" :style="{width:'min(960px,96vw)',maxHeight:'94vh'}">
    <div class="clu-project-manager">
      <aside class="clu-project-manager-catalog" :aria-label="tr('Filtrer les projets','Filter projects')">
        <small>{{tr('Espaces de travail','Workspaces')}}</small>
        <button :class="{selected:projectFilter==='all'}" :aria-pressed="projectFilter==='all'" @click="projectFilter='all'"><Icon name="folder"/>{{tr('Tous les projets','All projects')}}</button>
        <button v-for="mode in projectModes" :key="mode" :class="{selected:projectFilter===mode}" :aria-pressed="projectFilter===mode" @click="projectFilter=mode"><Icon :name="mode==='service'?'desserte':mode==='geographic'?'map':'line'"/>{{modeLabel(mode)}}</button>
      </aside>
      <section class="clu-project-manager-content">
        <div class="clu-project-manager-heading"><div><h2>{{projectFilter==='all'?tr('Projets enregistrés','Saved projects'):modeLabel(projectFilter)}}</h2><small>{{filteredProjects.length}} {{tr('projet(s)','project(s)')}}</small></div></div>
        <input v-model="projectSearch" type="search" :placeholder="tr('Rechercher un projet…','Search projects…')" :aria-label="tr('Rechercher un projet','Search projects')"/>
        <GrillWait v-if="!serviceWorkspace" :label="tr('Chargement des projets Desserte…','Loading service projects…')"/>
        <div v-if="!filteredProjects.length" class="clu-project-manager-empty"><Icon name="folder" :size="36"/><b>{{tr('Aucun projet enregistré.','No saved projects.')}}</b><span>{{tr('Les copies enregistrées volontairement apparaissent ici.','Explicitly saved copies appear here.')}}</span></div>
        <div class="clu-project-manager-grid">
          <article v-for="entry in filteredProjects" :key="entry.mode+':'+entry.id" class="clu-project-manager-record">
            <button class="clu-project-manager-open" :disabled="switching||blocked" @click="openSavedProject(entry)">
              <div class="clu-project-manager-mode"><Icon :name="entry.mode==='service'?'desserte':entry.mode==='geographic'?'map':'line'" :size="26"/></div>
              <div><strong>{{entry.name}}</strong><small>{{modeLabel(entry.mode)}}</small></div>
            </button>
            <div class="clu-project-manager-actions">
              <button :disabled="switching||blocked" :title="tr('Renommer','Rename')" :aria-label="tr('Renommer','Rename')" @click="manageSavedProject(entry,'rename')"><Icon name="edit"/></button>
              <button :disabled="switching||blocked" :title="tr('Dupliquer','Duplicate')" :aria-label="tr('Dupliquer','Duplicate')" @click="manageSavedProject(entry,'duplicate')"><Icon name="copy"/></button>
              <button :disabled="switching||blocked" :title="tr('Exporter','Export')" :aria-label="tr('Exporter','Export')" @click="manageSavedProject(entry,'export')"><Icon name="download"/></button>
              <button :disabled="switching||blocked" class="classic-project-delete" :title="tr('Supprimer','Delete')" :aria-label="tr('Supprimer','Delete')" @click="manageSavedProject(entry,'delete')"><Icon name="trash"/></button>
            </div>
          </article>
        </div>
        <p v-if="notice" role="status">{{notice}}</p>
      </section>
      <footer class="clu-project-manager-footer"><small>{{tr('Les onglets ouverts sont conservés séparément.','Open tabs are recovered separately.')}}</small><button @click="libraryOpen=false">{{tr('Fermer','Close')}}</button></footer>
    </div>
  </Dialog>
  <Dialog :visible="!!replaceId" management @update:visible="v=>{if(!v&&!switching)replaceId=null}" modal
    :header="tr('Remplacer un projet','Replace a project')" :style="{width:'min(560px,94vw)'}">
    <div class="clu-replace-project">
      <p>{{tr('Deux projets sont déjà ouverts. Choisis celui à remplacer par ton nouveau projet.','Two projects are already open. Choose which one to replace with your new project.')}}</p>
      <div class="clu-replace-grid" role="group" :aria-label="tr('Projet à remplacer','Project to replace')">
        <button v-for="tab in openTabs" :key="tab.id" type="button" :disabled="switching" :aria-pressed="replaceId===tab.id" :class="{active:replaceId===tab.id}" @click="replaceId=tab.id">
          <span class="clu-replace-icon"><Icon :name="geoMode?'map':'line'" :size="24"/></span>
          <span class="clu-replace-card-name"><strong>{{tab.name}}</strong><small>{{tab.id===activeId?tr('Projet actif','Active project'):tr('Projet ouvert','Open project')}}</small></span>
          <span class="clu-replace-radio"><Icon v-if="replaceId===tab.id" name="check" :size="14"/></span>
        </button>
      </div>
      <div class="clu-replace-warning"><Icon name="alert"/><span>{{tr('Les modifications non enregistrées seront perdues si tu poursuis sans enregistrer. Les copies déjà présentes dans Mes projets seront conservées.','Unsaved changes will be lost if you continue without saving. Existing saved copies will be kept.')}}</span></div>
      <div class="clu-replace-actions">
        <button :disabled="switching" @click="replaceId=null">{{tr('Annuler','Cancel')}}</button>
        <button class="clu-replace-discard" :disabled="switching" @click="confirmNewProject(false)">{{tr('Remplacer sans enregistrer','Replace without saving')}}</button>
        <button class="clu-replace-save" :disabled="switching" @click="confirmNewProject(true)">{{entries.some(e=>e.id===replaceId)?tr('Enregistrer et remplacer','Save and replace'):tr('Enregistrer une copie et remplacer','Save a copy and replace')}}</button>
      </div>
    </div>
  </Dialog>
  <Dialog :visible="!!deleteId" management @update:visible="v=>{if(!v&&!switching)deleteId=null}" modal :header="tr('Supprimer le projet','Delete project')"><div class="classic-library"><p>{{tr('Supprimer définitivement','Permanently delete')}} « {{projectList.find(p=>p.id===deleteId)?.name}} » ? {{tr('Cette action supprime aussi le brouillon local et ferme le projet s’il est ouvert.','This also removes the local draft and closes the project if open.')}}</p><button class="classic-project-delete" :disabled="switching||blocked" @click="finishClose(false,true)"><Icon name="trash"/>{{tr('Supprimer définitivement','Delete permanently')}}</button><button :disabled="switching" @click="deleteId=null">{{tr('Annuler','Cancel')}}</button></div></Dialog>
  <Dialog :visible="!!closeId" management @update:visible="v=>{if(!v&&!switching)closeId=null}" modal
    :header="tr('Fermer le projet','Close project')" :style="{width:'min(520px,94vw)'}" :closable="!switching">
    <div class="clu-replace-project clu-close-project">
      <div class="clu-close-summary">
        <span class="clu-replace-icon"><Icon :name="geoMode?'map':'line'" :size="26"/></span>
        <div class="clu-replace-card-name"><strong>{{openTabs.find(t=>t.id===closeId)?.name}}</strong><small>{{geoMode?tr('Projet géographique','Geographic project'):tr('Projet schématique','Schematic project')}}</small></div>
      </div>
      <p>{{tr('Veux-tu conserver les dernières modifications avant de fermer ce projet ?','Would you like to keep the latest changes before closing this project?')}}</p>
      <div class="clu-replace-warning"><Icon name="alert"/><span>{{tr('Fermer sans enregistrer abandonne les modifications non enregistrées. Les copies déjà enregistrées dans Mes projets restent disponibles.','Closing without saving discards unsaved changes. Previously saved copies remain available in My projects.')}}</span></div>
      <div class="clu-close-options">
        <button class="clu-close-save" :disabled="switching||blocked" @click="finishClose(true)"><Icon name="save" :size="20"/><span><strong>{{entries.some(e=>e.id===closeId)?tr('Enregistrer et fermer','Save and close'):tr('Enregistrer une copie et fermer','Save a copy and close')}}</strong><small>{{tr('Conserver le projet dans Mes projets','Keep the project in My projects')}}</small></span></button>
        <button class="clu-close-discard" :disabled="switching||blocked" @click="finishClose(false)"><Icon name="close" :size="20"/><span><strong>{{tr('Fermer sans enregistrer','Close without saving')}}</strong><small>{{tr('Les modifications de cet onglet seront perdues','Changes in this tab will be lost')}}</small></span></button>
      </div>
      <div class="clu-replace-actions"><button :disabled="switching" @click="closeId=null">{{tr('Annuler','Cancel')}}</button></div>
    </div>
  </Dialog>
  <Dialog :visible="!!fileAction" management @update:visible="v=>{if(!v&&!fileActionBusy)fileAction=null}" modal :header="fileAction==='copy'?tr('Enregistrer une copie','Save a copy'):tr('Exporter un projet','Export a project')">
    <form class="classic-library" @submit.prevent="finishFileAction">
      <p>{{fileAction==='copy'?tr('Créer une copie indépendante dans Mes projets, sans ouvrir de troisième projet.','Create an independent copy in My projects without opening a third project.'):tr('Télécharger un fichier CLU réimportable, avec les indices personnalisés utilisés.','Download a reusable CLU file with its referenced custom indices.')}}</p>
      <label>{{fileAction==='copy'?tr('Nom du projet','Project name'):tr('Nom du fichier (.clu)','File name (.clu)')}}<input v-model="fileActionName" :maxlength="fileAction==='copy'?80:160" :disabled="fileActionBusy" required autocomplete="off"/></label>
      <GrillWait v-if="fileActionBusy" compact :label="fileAction==='copy'?tr('Enregistrement…','Saving…'):tr('Préparation du fichier…','Preparing file…')"/><button type="submit" :disabled="!fileActionName.trim()||fileActionBusy"><Icon :name="fileAction==='copy'?'save':'download'"/>{{fileAction==='copy'?tr('Enregistrer la copie','Save copy'):tr('Exporter','Export')}}</button>
      <button type="button" :disabled="fileActionBusy" @click="fileAction=null">{{tr('Annuler','Cancel')}}</button>
    </form>
  </Dialog>
  <Dialog :visible="shortcutDialog" @update:visible="v=>{if(!v)closeShortcutDialog(false)}" management modal :header="tr('Raccourcis clavier','Keyboard shortcuts')" :style="{width:'min(440px,94vw)'}"><div class="classic-library clu-shortcut-settings"><p>{{tr('Les raccourcis communs s’appliquent aux trois modes. Les commandes propres à un éditeur ne sont actives que dans cet éditeur.','Common shortcuts apply to all three modes. Editor-specific commands work only in their editor.')}}</p><label v-for="(name,id) in shortcutNames" :key="id">{{name}}<input readonly :value="shortcutLabel(shortcuts[id])" @keydown="captureShortcut(id,$event)" :aria-label="name"/></label><button @click="shortcuts={...defaultShortcuts}">{{tr('Rétablir les raccourcis','Reset shortcuts')}}</button><div class="classic-custom-footer"><button @click="closeShortcutDialog(false)">{{tr('Annuler','Cancel')}}</button><button class="primary" @click="closeShortcutDialog(true)">{{tr('Enregistrer','Save')}}</button></div></div></Dialog>

  <Dialog v-model:visible="customSize" modal :header="tr('Taille du cadre','Frame size')"><input type="number" min="1" v-model.number="size"><button @click="Number.isFinite(size)&&size>0&&(project.line.mapSize=size);customSize=false">{{tr('Appliquer','Apply')}}</button></Dialog>
  <Dialog v-model:visible="customThickness" modal :header="tr('Épaisseur de ligne','Line thickness')"><input type="number" min="0.01" step="0.05" v-model="thickness"><button @click="Number(thickness)>0&&(project.line.lineThickness=String(thickness));customThickness=false">{{tr('Appliquer','Apply')}}</button></Dialog>
  <PresetSelector v-if="presetLoaded" v-model:visible="presetOpen" :project-key="activeId"/><TransportManager v-if="transportLoaded" v-model:visible="transportOpen" :project-name="serviceMode?(serviceWorkspace?.activeProjectName??'Desserte'):activeName" :preserve-index="preserveTransportIndex"/><ConfirmDialog/><BToast/>
  <div v-if="publicImportBusy" class="classic-notice classic-glass" ><GrillWait compact :label="tr('Ouverture de la création…','Opening creation…')"/></div>
  <div v-if="notice&&!publicImportBusy" class="classic-notice classic-glass" role="alert">{{notice}} <button type="button" class="clu-notice-dismiss" :aria-label="tr('Fermer la notification','Dismiss notification')" @click="notice=''"><Icon name="close"/></button></div>
<div v-if="cropOpen" class="clu-crop-backdrop" @click.self="closeCrop"><section class="clu-crop-modal" role="dialog" aria-modal="true" :aria-label="tr('Rogner le plan','Crop map')">
  <header><div><h2> {{tr('Rogner le plan','Crop map')}} </h2><p>Ajustez les quatre côtés de la feuille.</p></div><button :aria-label="tr('Fermer','Close')" @click="closeCrop">×</button></header>
  <div ref="cropStage" class="clu-crop-stage" :style="cropReady?{aspectRatio:cropSize.width+'/'+cropSize.height,height:'auto'}:undefined" :aria-busy="!cropReady&&!cropError">
    <div v-if="!cropReady" class="clu-crop-status" role="status"><GrillWait v-if="!cropError" :label="tr('Préparation de l’aperçu…','Preparing preview…')"/><span v-else>Aperçu indisponible.</span><button v-if="cropError" @click="openCrop"> {{tr('Réessayer','Try again')}} </button></div>
    <div v-show="cropReady" class="clu-crop-preview" :style="{width:cropSize.width*cropScale+'px',height:cropSize.height*cropScale+'px'}" aria-label="Aperçu du plan entier">
      <img :src="cropImage||undefined" alt="Aperçu du plan entier" draggable="false">
      <div class="clu-crop-window" :style="{left:cropDraft.left+'%',top:cropDraft.top+'%',right:cropDraft.right+'%',bottom:cropDraft.bottom+'%'}"/>
    </div>
  </div>
  <div class="clu-crop-sliders"><label v-for="side in cropSides" :key="side.key"><span>{{side.label}}</span><input type="range" min="0" max="45" step="1" v-model.number="cropDraft[side.key]" :aria-label="side.label"><span>{{cropDraft[side.key]}} %</span></label></div>
  <p>Le cadre est appliqué au plan et à l’export. Les éléments restent modifiables et l’identité de la ligne est protégée.</p>
  <footer><button @click="cropDraft=noPaperCrop()"> {{tr('Réinitialiser','Reset')}} </button><div><button @click="closeCrop"> {{tr('Annuler','Cancel')}} </button><button class="clu-crop-primary" :disabled="!cropReady" @click="applyCrop"> {{tr('Appliquer','Apply')}} </button></div></footer>
</section></div>
</main>
</template>
<style src="./classic-workspace.css"></style>
