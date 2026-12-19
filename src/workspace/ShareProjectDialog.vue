<script setup lang="ts">
import {translateUI} from "~/locales/translate"
import {useI18n} from "vue-i18n"
const {locale:uiLocale}=useI18n()
import { onMounted, onBeforeUnmount, ref } from 'vue'
import Dialog from './DockedDialog.vue'
import Icon from './Icon.vue'
import GrillWait from './GrillWait.vue'
import { waitForLoaderPaint } from './export-presentation'
import { makeShare, validateCover, type ShareSource } from './library-share'
import { fileCover } from './share-cover'
const props=defineProps<{source:ShareSource;capture:()=>Promise<string>;english:boolean}>()
const emit=defineEmits<{close:[]}>()
const tr=(fr:string,en:string)=>translateUI(uiLocale.value,fr,en)
const fields=ref({title:props.source.name,author:'',social:'',description:''}),cover=ref(''),busy=ref(true),error=ref(''),done=ref(false),packaging=ref(false)
let disposed=false
onBeforeUnmount(()=>{disposed=true})
onMounted(async()=>{try{await waitForLoaderPaint();if(disposed)return;const data=validateCover(await props.capture());if(!disposed)cover.value=data}catch{error.value=tr('La couverture automatique est indisponible. Importe un export PNG de ton projet.','Automatic cover unavailable. Import a PNG export of your project.')}finally{busy.value=false}})
async function choose(e:Event){const input=e.target as HTMLInputElement,file=input.files?.[0];if(!file)return;busy.value=true;error.value='';try{await waitForLoaderPaint();cover.value=await fileCover(file)}catch(e){error.value=e instanceof Error?e.message:String(e)}finally{busy.value=false;input.value=''}}
async function share(){if(busy.value||packaging.value)return;packaging.value=true;error.value='';try{await waitForLoaderPaint();if(disposed)return;const packageData=makeShare(props.source,fields.value,cover.value);const url=URL.createObjectURL(new Blob([JSON.stringify(packageData)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download=packageData.title.replace(/[\\/:*?"<>|\x00-\x1f]/g,'_').slice(0,120)+'.clushare';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);done.value=true}catch(e){error.value=e instanceof Error?e.message:String(e)}finally{packaging.value=false}}
</script>
<template>
 <Dialog visible management modal :header="tr('Partager le projet','Share project')" :style="{width:'min(530px,94vw)'}" @update:visible="v=>{if(!v)emit('close')}">
  <div v-if="done" class="clu-share-form"><div class="share-success"><Icon name="check" :size="30"/><h3>{{tr('Fichier préparé !','File prepared!')}}</h3><p>{{tr('Envoie le fichier .clushare téléchargé à CLU. La création sera publiée après validation.','Send the downloaded .clushare file to CLU. Your creation will be published after review.')}}</p></div><div class="share-contacts"><a href="https://discord.gg/3n66er9vGD" target="_blank" rel="noopener noreferrer"><Icon name="discord"/>Discord</a><a href="https://x.com/Bot_CLU" target="_blank" rel="noopener noreferrer"><Icon name="twitter"/>X / Twitter</a></div><small>{{tr('Sur X, demande comment transmettre le fichier si les pièces jointes ne sont pas disponibles.','On X, ask how to send the file if attachments are unavailable.')}}</small><button type="button" @click="emit('close')">{{tr('Terminer','Done')}}</button></div>
  <form v-else class="clu-share-form" @submit.prevent="share">
   <div class="share-cover"><GrillWait v-if="busy" :label="tr('Préparation de la couverture…','Preparing cover…')"/><img v-else-if="cover" :src="cover" :alt="tr('Couverture du projet','Project cover')"/><span v-else>{{tr('Couverture à ajouter','Add a cover')}}</span></div>
   <label class="share-file">{{tr('Remplacer la couverture (PNG)','Replace cover (PNG)')}}<input type="file" accept="image/png" :disabled="busy||packaging" @change="choose"/></label>
   <label>{{tr('Nom du projet','Project title')}}<input v-model="fields.title" required maxlength="160"/></label>
   <label>{{tr('Auteur (facultatif)','Author (optional)')}}<input v-model="fields.author" maxlength="100" :placeholder="tr('CLU par défaut','CLU by default')"/></label>
   <label>{{tr('Réseau social (facultatif)','Social link (optional)')}}<input v-model="fields.social" type="url" placeholder="https://…" maxlength="2048"/></label>
   <label>{{tr('Description','Description')}}<textarea v-model="fields.description" required maxlength="4000" rows="3" :placeholder="tr('Présente ta création…','Describe your creation…')"/></label>
   <p v-if="error" class="share-error" role="alert">{{error}}</p>
   <small>{{tr('Le fichier contient ton projet modifiable et les informations ci-dessus. Vérifie que tu souhaites les rendre publics. Rien n’est envoyé automatiquement.','The file contains your editable project and the information above. Check that you want to make them public. Nothing is sent automatically.')}}</small>
   <GrillWait v-if="packaging" compact :label="tr('Préparation du fichier .clushare…','Preparing .clushare file…')"/><button class="share-primary" type="submit" :disabled="busy||packaging||!cover||!fields.title.trim()||!fields.description.trim()"><Icon name="upload"/>{{tr('Partager le projet','Share project')}}</button>
  </form>
 </Dialog>
</template>
<style scoped>
.clu-share-form{display:flex;flex-direction:column;gap:12px;min-width:0;color:var(--p-text-color);font-size:13px}.clu-share-form label{display:flex;flex-direction:column;gap:5px;font-weight:550}.clu-share-form input,.clu-share-form textarea{box-sizing:border-box;width:100%;padding:9px 11px;border:1px solid var(--p-content-border-color);border-radius:9px;background:var(--p-content-background);color:inherit;font:inherit}.clu-share-form textarea{resize:vertical}.share-cover{height:145px;display:grid;place-items:center;background:#f3f4f2;border-radius:12px;overflow:hidden;color:#637080}.share-cover img{width:100%;height:145px;object-fit:contain}.clu-share-form small{color:var(--p-text-muted-color);line-height:1.5}.clu-share-form button,.share-contacts a{display:flex;align-items:center;justify-content:center;gap:8px;padding:10px;border-radius:10px;border:1px solid var(--p-content-border-color);background:var(--p-content-background);color:inherit;text-decoration:none;cursor:pointer;font:inherit}.clu-share-form .share-primary{background:var(--p-text-color);color:var(--p-content-background);font-weight:650}.share-primary:disabled{opacity:.45;cursor:default}.share-contacts{display:flex;gap:8px}.share-contacts a{flex:1}.share-error{color:#db5454;margin:0}.share-success{text-align:center}.share-success svg{color:#16956a}.share-success p{line-height:1.5}
</style>
