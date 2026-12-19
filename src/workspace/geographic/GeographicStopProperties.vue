<script setup lang="ts">
import {translateUI} from "~/locales/translate"
import {useI18n} from "vue-i18n"
const {locale:uiLocale}=useI18n()
import { provide, ref, watch } from 'vue'
import { PlacementProjectKey } from '../../../stores/useProject'
import { SessionIndicesKey } from '../../../stores/useCustomLineIndices'
import type { ProjectSession } from '../project-sessions'
import GeographicLineBadge from './GeographicLineBadge.vue'
import { dockedDialogKey, type DockedDialogHost } from '../docked-dialog'
import { geographicStopDraft, type GeographicNode, type GeographicLine, type GeographicStopDetails } from '../../../core/geographic/model.ts'
import ConnectionsEditor from '../../../components/editor/connection/ConnectionsEditor.vue'
import Dialog from 'primevue/dialog'
import Icon from '../Icon.vue'
const props=defineProps<{node:GeographicNode;line?:GeographicLine;session:ProjectSession;servedLines:GeographicLine[];english:boolean;locked:boolean;applyDetails:(details:GeographicStopDetails)=>boolean}>()
const emit=defineEmits<{close:[];move:[]}>()
provide(dockedDialogKey,null as unknown as DockedDialogHost)
provide(PlacementProjectKey,props.session.project)
provide(SessionIndicesKey,props.session.indices)
const stop=ref(geographicStopDraft(props.node)),connections=ref(false),connectionDraft=ref<Stop>(geographicStopDraft(props.node))
let baseline=JSON.stringify(stop.value.$stop)
const saveError=ref(false)
const tr=(fr:string,en:string)=>translateUI(uiLocale.value,fr,en)
function openConnections(){saveError.value=false;connectionDraft.value=JSON.parse(JSON.stringify(stop.value));connections.value=true}
const connectionFields=(d:Stop['$stop'])=>JSON.stringify([d.connections,d.customConnections??null])
function applyConnections(){
 if(!connections.value||props.locked||connectionFields(connectionDraft.value.$stop)===connectionFields(stop.value.$stop))return
 const draft=JSON.parse(JSON.stringify(connectionDraft.value.$stop)) as Stop['$stop']
 stop.value.$stop.connections=draft.connections;stop.value.$stop.customConnections=draft.customConnections
 save()
 if(saveError.value){const stored=geographicStopDraft(props.node);stop.value.$stop.connections=stored.$stop.connections;stop.value.$stop.customConnections=stored.$stop.customConnections;connectionDraft.value=JSON.parse(JSON.stringify(stop.value))}
}
watch(()=>connectionFields(connectionDraft.value.$stop),applyConnections)
function isDirty(){return !props.locked&&(JSON.stringify(stop.value.$stop)!==baseline)}
function canLeave(){return !isDirty()||window.confirm(tr('Quitter les propriétés sans enregistrer les modifications ?','Discard unsaved station changes?'))}
function save(){if(props.locked)return;if(!stop.value.$stop.name.trim()){saveError.value=true;return}const next=JSON.stringify(stop.value.$stop);if(next===baseline){saveError.value=false;return}if(props.applyDetails(JSON.parse(next))){baseline=next;saveError.value=false}else saveError.value=true}
// Discrete controls commit immediately; text commits on change/blur to keep undo meaningful.
watch(()=>props.node.station,()=>{const next=geographicStopDraft(props.node);const serialized=JSON.stringify(next.$stop);if(serialized!==baseline){baseline=serialized;stop.value=next;if(connections.value)connectionDraft.value=JSON.parse(JSON.stringify(next))}},{deep:true})
defineExpose({canLeave,isDirty})
</script>
<template>
  <form class="geo-stop-properties geo-stop-form" @submit.prevent="save">
    <div class="geo-form-heading"><button type="button" class="geo-back" :title="tr('Retour aux calques','Back to layers')" @click="emit('close')"><Icon name="back"/></button><b>{{tr('Propriétés de l’arrêt','Station properties')}}</b></div>
    <div v-if="servedLines.length" class="geo-served-lines"><small>{{tr('Lignes du projet','Project lines')}}</small><div><GeographicLineBadge v-for="served in servedLines" :key="served.id" :line="served"/></div></div>
    <p v-if="locked" class="geo-property-note">{{tr('Arrêt verrouillé.','Locked station.')}}</p>
    <fieldset :disabled="locked" class="geo-stop-fieldset">
      <label>{{tr('Nom de l’arrêt','Station name')}}<input v-model="stop.$stop.name" @change="save" @blur="save" required maxlength="160"/></label>
      <div class="geo-field-pair"><label>{{tr('Accessibilité UFR','Accessibility')}}<select v-model="stop.$stop.accessible" @change="save"><option value="undefined">{{tr('Non renseignée','Unknown')}}</option><option :value="true">{{tr('Accessible','Accessible')}}</option><option :value="false">{{tr('Non accessible','Not accessible')}}</option></select></label><label>{{tr('État','Status')}}<select v-model="stop.$stop.closed" @change="save"><option :value="false">{{tr('Ouvert','Open')}}</option><option :value="true">{{tr('Fermé','Closed')}}</option></select></label></div>
      <label>{{tr('Type d’arrêt','Station type')}}<select v-model="stop.$stop.terminus" @change="save"><option :value="false">{{tr('Arrêt classique','Regular station')}}</option><option :value="true">{{tr('Terminus','Terminus')}}</option></select></label>
      <div class="geo-option-list"><label><input type="checkbox" v-model="stop.$stop.future" @change="save"/>{{tr('Arrêt futur','Future station')}}</label><label><input type="checkbox" v-model="stop.$stop.outOfFareZone" @change="save"/>{{tr('Hors de la zone tarifaire','Outside fare zone')}}</label><label><input type="checkbox" v-model="stop.$stop.offLine" @change="save"/>{{tr('Arrêt hors plan','Off-map station')}}</label></div>
      <button type="button" class="geo-connections-action" @click="openConnections"><Icon name="branch"/><span>{{tr('Correspondances','Interchanges')}}</span><small>{{stop.$stop.connections.length}}</small><Icon name="chevron"/></button>
      <button type="button" class="geo-move-station" @click="emit('move')"><Icon name="map"/>{{tr('Déplacer sur la carte','Move on map')}}</button>
      <small v-if="saveError" role="alert" class="geo-property-note">{{tr('Modification non enregistrée. Vérifie les propriétés.','Change not saved. Check the properties.')}}</small><small v-else class="geo-property-note">{{tr('Modifications enregistrées automatiquement','Changes saved automatically')}}</small>
    </fieldset>
    <Dialog v-model:visible="connections" modal :header="tr('Correspondances · ','Interchanges · ')+stop.$stop.name" :style="{width:'min(900px, 94vw)'}" :dismissable-mask="false">
      <ConnectionsEditor v-if="connections" v-model:stop="connectionDraft" :visible="true" inline/>
      <template #footer><small v-if="saveError" role="alert">{{tr('Modification non enregistrée. Réessaie.','Change not saved. Try again.')}}</small><small v-else>{{tr('Modifications enregistrées automatiquement','Changes saved automatically')}}</small><button type="button" class="geo-modal-button" @click="connections=false">{{tr('Fermer','Close')}}</button></template>
    </Dialog>
  </form>
</template>
