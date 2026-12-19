<script setup lang="ts">
import { computed, onBeforeUnmount, provide, ref, watch } from 'vue'
import { PlacementProjectKey } from '~/stores/useProject'
import { SessionIndicesKey } from '~/stores/useCustomLineIndices'
import { SessionPreviewKey } from '~/composables/useCluPreviewMode'
import MapEditor from '~/components/editor/MapEditor.vue'
import { effectiveFlags } from './layer-commands'
import type { EditorHandle, ProjectSession } from './project-sessions'
import type { ToolPlacementStarter } from '~/core/schematic/toolPlacement'
const props=defineProps<{session:ProjectSession;active:boolean;dock:boolean;toolsVisible:boolean;toolDock:'left'|'right'|'bottom'|'top';focusMode:boolean;sharedDrawing:boolean;split:boolean;zoomTarget?:string;inspector:string|null;branchInspector:string|null;selected:string[];actions:{activate:(pid:string)=>boolean;select:(pid:string,id:string,e:MouseEvent)=>void;selectBranch:(pid:string,id:string,e?:MouseEvent)=>void;openStop:(pid:string,id:string)=>void;remove:(pid:string,id:string)=>void;clear:(pid:string)=>void;context:(pid:string,id:string)=>void;register:(pid:string,editor:EditorHandle|undefined)=>void;drawing:(pid:string,v:boolean)=>void;drawStart:(pid:string)=>void;copyAcross:(pid:string,id:string,p:{x:number;y:number})=>boolean;beginPlacement:ToolPlacementStarter;drawFree:()=>void;addAnnotation:()=>void}}>()
const emit=defineEmits<{'new-project':[];'view-change':[];'clear-inspector':[]}>()
const id=props.session.id,project=props.session.project
provide(PlacementProjectKey,project);provide(SessionIndicesKey,props.session.indices);provide(SessionPreviewKey,props.session.preview)
provide('clu-session-id',id);provide('clu-session-active',computed(()=>props.active));provide('clu-session-grabbing',Symbol(id));provide('clu-shared-placement',props.actions.beginPlacement);provide('clu-shared-draw',props.actions.drawFree);provide('clu-shared-annotation',props.actions.addAnnotation);provide('clu-cross-project-copy',(element:string,p:{x:number;y:number})=>props.actions.copyAcross(id,element,p));provide('clu-session-activate',()=>props.actions.activate(id))
provide('clu-classic-layer-locked',computed(()=>effectiveFlags(project.line,'locked')));provide('clu-classic-layer-hidden',computed(()=>effectiveFlags(project.line,'hidden')))
provide('clu-classic-layer-selection',computed(()=>[]));provide('clu-classic-selected-ids',computed(()=>[]))
provide('clu-classic-inspector',computed({get:()=>props.active?props.inspector:null,set:v=>{if(v)props.actions.openStop(id,v);else if(props.active)emit('clear-inspector')}}))
provide('clu-classic-branch-inspector',computed({get:()=>props.active?props.branchInspector:null,set:v=>{if(!v&&props.active)emit('clear-inspector')}}))
provide('clu-classic-open-stop',(element:string)=>props.actions.openStop(id,element));provide('clu-classic-select-stop',null);provide('clu-classic-select-branch',null);provide('clu-classic-remove-element',(element:string)=>props.actions.remove(id,element));provide('clu-classic-clear-selection',()=>props.actions.clear(id));provide('clu-classic-context-layer',null)
const editor=ref<EditorHandle>()
watch(editor,value=>{if(value)props.actions.register(id,value)},{flush:'post'})
onBeforeUnmount(()=>props.actions.register(id,undefined))
function activate(e:Event){if(e.target instanceof Element&&e.target.closest('.toolbox-area,.free-draw,.placement-simulation'))return;props.actions.activate(id)}
</script>
<template><div class="project-active-pane" :class="{'is-active':active,'shared-tool-pane':dock,'without-shared-tools':!dock}" :data-project-session="id" @pointerdown.capture="activate" @wheel.passive="activate" @contextmenu.capture="activate"><MapEditor ref="editor" docked :zoom-target="zoomTarget" :shared-dock-target="split?'#clu-shared-tool-dock':undefined" :tool-dock="toolDock" :focus-mode="focusMode" :show-shared-tools="dock&&toolsVisible&&!sharedDrawing" :shared-session="true" :split="split" @drawing-change="actions.drawing(id,$event)" @draw-start="actions.drawStart(id)" @new-project="emit('new-project')" @view-change="emit('view-change')"/></div></template>
