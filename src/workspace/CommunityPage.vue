<script setup lang="ts">
import useLocale from "~/composables/useLocale"
import {translateUI} from "~/locales/translate"
import {readResponseJson,CATALOGUE_IMPORT_LIMIT} from '../../core/import-security'
import { computed, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import { useColorMode } from '../app/services'
import Icon from './Icon.vue'
import GrillWait from './GrillWait.vue'
import { BOOKMARK_KEY, indexLibrary, searchLibrary, parseBookmarks, parseCatalogue, socialPresentation, toggleBookmark, type LibraryFilter, type LibraryProject } from './library-catalogue'
const {locale}=useI18n();const route=useRoute();useColorMode();useLocale()
const tr=(fr:string,en:string)=>translateUI(locale.value,fr,en)
const root=import.meta.env.BASE_URL+'bibliotheque/'
const projects=shallowRef<LibraryProject[]>([]), query=ref(''), filter=ref<LibraryFilter>(route.query.type==='service'?'service':'all'), loading=ref(true), failed=ref(false), storageFailed=ref(false)
const publicationGuide=ref(false)
const saved=ref<string[]>([]), localWarning=ref(''), revision=ref('')
let refreshTimer:ReturnType<typeof setInterval>|undefined, request:AbortController|undefined, disposed=false
const filters=computed<{id:LibraryFilter;label:string}[]>(()=>[{id:'all',label:tr('Tout','All')},{id:'schematic',label:tr('Schématique','Schematic')},{id:'geographic',label:tr('Géographique','Geographic')},{id:'service',label:tr('Desserte','Service')},{id:'saved',label:tr('Enregistrés','Saved')}])
const searchIndex=computed(()=>indexLibrary(projects.value)),savedSet=computed(()=>new Set(saved.value))
const visible=computed(()=>searchLibrary(searchIndex.value,filter.value,query.value,savedSet.value))
const pageSize=24,limit=ref(pageSize),displayed=computed(()=>visible.value.slice(0,limit.value))
watch([query,filter],()=>{limit.value=pageSize})
const socialLinks=computed(()=>new Map(displayed.value.map(p=>[p.id,socialPresentation(p.social)])))
const typeLabel=(type:string)=>filters.value.find(f=>f.id===type)?.label??type
const dateFormat=computed(()=>new Intl.DateTimeFormat(locale.value,{dateStyle:'medium',timeZone:'UTC'}))
const dateLabel=(date:string)=>dateFormat.value.format(new Date(date))
async function loadCatalogue(background=false){
  if(request||disposed)return
  if(!background){loading.value=true;failed.value=false}
  const controller=new AbortController();request=controller
  const timeout=setTimeout(()=>controller.abort(),20000)
  try{
    const known=import.meta.env.DEV&&background&&!failed.value?revision.value:''
    const response=await fetch(root+'catalogue.json',{cache:'no-cache',signal:controller.signal,redirect:'error',...(known?{headers:{'X-CLU-Library-Known-Revision':known}}:{})})
    if(!response.ok&&!(known&&response.status===304))throw Error('Catalogue unavailable')
    const nextRevision=import.meta.env.DEV?response.headers.get('X-CLU-Library-Revision')??'':''
    if(nextRevision&&nextRevision===revision.value&&!failed.value){
      await response.body?.cancel().catch(()=>{})
    }else{
      const next=parseCatalogue(await readResponseJson(response,CATALOGUE_IMPORT_LIMIT))
      if(disposed)return
      projects.value=next;failed.value=false
    }
    if(disposed)return
    if(import.meta.env.DEV){
      const warning=response.headers.get('X-CLU-Library-Error')
      localWarning.value=warning?decodeURIComponent(warning):''
      revision.value=nextRevision
    }
  }catch{if(!disposed&&!background)failed.value=true}
  finally{clearTimeout(timeout);request=undefined;if(!disposed)loading.value=false}
}
function imageUrl(path:string){return root+path+(revision.value?'?v='+encodeURIComponent(revision.value):'')}
const refreshOnFocus=()=>{void loadCatalogue(true)}
onMounted(()=>{
  try{saved.value=parseBookmarks(localStorage.getItem(BOOKMARK_KEY))}catch{storageFailed.value=true}
  void loadCatalogue()
  if(import.meta.env.DEV)refreshTimer=setInterval(()=>{void loadCatalogue(true)},1500)
  if(import.meta.env.DEV)window.addEventListener('focus',refreshOnFocus)
})
onUnmounted(()=>{disposed=true;request?.abort();if(refreshTimer!==undefined)clearInterval(refreshTimer);window.removeEventListener('focus',refreshOnFocus)})
function save(id:string){const next=toggleBookmark(saved.value,id);saved.value=next;try{localStorage.setItem(BOOKMARK_KEY,JSON.stringify(next));storageFailed.value=false}catch{storageFailed.value=true}}
function isSaved(id:string){return savedSet.value.has(id)}
function resetSearch(){query.value='';filter.value='all'}
function imageError(event:Event){const img=event.target as HTMLImageElement;img.hidden=true}
</script>
<template>
  <main class="classic-workspace library-page">
    <header class="classic-glass library-header">
      <RouterLink to="/" class="lib-button lib-back"><Icon name="back"/>{{tr('Éditeur','Editor')}}</RouterLink>
      <strong class="classic-brand">CLU<span class="clu-brand-dot">.</span></strong>
      <span class="lib-header-title"><Icon name="library"/>{{tr('Bibliothèque','Library')}}</span>
    </header>
    <section class="library-scroll">
      <div class="library-inner">
        <div class="library-intro">
          <div><div class="lib-eyebrow">{{tr('CRÉER · PARTAGER · RÉUTILISER','CREATE · SHARE · REUSE')}}</div><h1>{{tr('Bibliothèque','Library')}}</h1><p>{{tr('Découvrez les réseaux imaginés par les créateurs de CLU.','Discover networks imagined by CLU creators.')}}</p></div>
          <div class="lib-contribute"><button type="button" class="lib-button primary lib-publish" :aria-expanded="publicationGuide" aria-controls="clu-publication-guide" @click="publicationGuide=!publicationGuide"><Icon name="upload"/>{{tr('Publier ma création','Publish my creation')}}</button></div>
        </div>
        <section v-if="publicationGuide" id="clu-publication-guide" class="lib-publication-guide" aria-labelledby="clu-publication-title">
          <header><h2 id="clu-publication-title">{{tr('Comment publier un projet ?','How to publish a project')}}</h2><button type="button" class="lib-icon" :aria-label="tr('Fermer le guide','Close guide')" @click="publicationGuide=false"><Icon name="close"/></button></header>
          <ol>
            <li><strong>{{tr('Ouvre ton projet dans CLU.','Open your project in CLU.')}}</strong></li>
            <li>{{tr('Dans Fichier, sélectionne « Partager le projet ».','In File, select “Share project”.')}}</li>
            <li>{{tr('Renseigne le titre, la description et, si tu le souhaites, ton nom et ton réseau social. Vérifie la couverture.','Enter the title, description and optionally your name and social link. Check the cover.')}}</li>
            <li>{{tr('Télécharge le fichier .clushare et transmets-le à CLU sur Discord ou X.','Download the .clushare file and send it to CLU on Discord or X.')}}</li>
            <li>{{tr('Après validation, ton projet apparaîtra dans la Bibliothèque.','After review, your project will appear in the Library.')}}</li>
          </ol>
          <p>{{tr('Rien n’est publié automatiquement. Le fichier contient ton projet modifiable : vérifie ce que tu souhaites rendre public avant de le transmettre. Sur X, demande comment envoyer le fichier si besoin.','Nothing is published automatically. The file contains your editable project: check what you want to make public before sending it. On X, ask how to send the file if necessary.')}}</p>
          <div class="lib-publication-actions"><RouterLink class="lib-button primary" to="/"><Icon name="back"/>{{tr('Ouvrir l’éditeur','Open editor')}}</RouterLink><a class="lib-button" href="https://discord.gg/3n66er9vGD" target="_blank" rel="noopener noreferrer"><Icon name="discord"/>Discord</a><a class="lib-button" href="https://x.com/Bot_CLU" target="_blank" rel="noopener noreferrer"><Icon name="twitter"/>X / Twitter</a></div>
        </section>
        <div class="library-controls">
          <label class="lib-search"><Icon name="search"/><input v-model="query" type="search" :placeholder="tr('Rechercher un projet, un auteur…','Search a project, an author…')" :aria-label="tr('Rechercher un projet','Search projects')"/><button v-if="query" class="lib-icon" :aria-label="tr('Effacer la recherche','Clear search')" @click="query=''"><Icon name="close"/></button></label>
          <div class="library-filters" :aria-label="tr('Filtrer les projets','Filter projects')"><button v-for="f in filters" :key="f.id" :class="{active:filter===f.id}" :aria-pressed="filter===f.id" @click="filter=f.id"><Icon v-if="f.id==='saved'" name="bookmark" :size="16"/>{{f.label}}</button></div>
        </div>
        <p v-if="localWarning" class="lib-warning" role="alert">{{tr('Un fichier de partage ne peut pas être publié. Le dernier catalogue valide est conservé :','A share file cannot be published. The last valid catalogue is preserved:')}} {{localWarning}}</p>
        <p v-if="storageFailed" class="lib-warning" role="status">{{tr('Le stockage local est indisponible. Les enregistrements ne seront conservés que pendant cette visite.','Local storage is unavailable. Bookmarks will only last for this visit.')}}</p>
        <div class="library-section-head"><h2>{{filter==='saved'?tr('Mes créations enregistrées','My saved projects'):tr('Explorer les créations','Explore creations')}}</h2><span v-if="!loading&&!failed">{{visible.length}} {{tr(visible.length===1?'création':'créations',visible.length===1?'creation':'creations')}} · {{tr('Les plus récentes','Newest first')}}</span></div>
        <div v-if="loading" class="lib-empty"><GrillWait :label="tr('Chargement du catalogue…','Loading catalogue…')"/></div>
        <div v-else-if="failed" class="lib-empty" role="alert"><Icon name="library" :size="30"/><h3>{{tr('La Bibliothèque est indisponible.','The Library is unavailable.')}}</h3><p>{{tr('Vérifiez votre connexion ou réessayez.','Check your connection or try again.')}}</p><button class="lib-button" @click="loadCatalogue()">{{tr('Réessayer','Try again')}}</button></div>
        <div v-else-if="!visible.length" class="lib-empty"><Icon :name="filter==='saved'?'bookmark':'search'" :size="34"/><h3>{{tr('Aucune création à afficher','No creations to display')}}</h3><p>{{filter==='saved'?tr('Enregistrez vos créations préférées pour les retrouver ici.','Save your favourite creations to find them here.'):tr('Essayez une autre recherche ou un autre filtre.','Try another search or filter.')}}</p><button class="lib-button" @click="resetSearch">{{tr('Explorer les créations','Explore creations')}}</button></div>
        <div v-else class="library-grid">
          <article v-for="p in displayed" :key="p.id" class="library-card">
            <div class="lib-cover"><span class="lib-cover-placeholder"><Icon name="image" :size="32"/></span><img :key="imageUrl(p.image)" :src="imageUrl(p.image)" :alt="p.title" loading="lazy" @error="imageError"/></div>
            <div class="lib-card-content">
              <div class="lib-card-title"><div><span class="lib-kind">{{typeLabel(p.type)}} · {{dateLabel(p.date)}}</span><h3 class="lib-project-title">{{p.title}}</h3><div class="lib-author">{{tr('Par','By')}} {{p.author}}</div><a v-if="p.social && socialLinks.get(p.id)" class="lib-author-social" :href="p.social" target="_blank" rel="noopener noreferrer" :aria-label="tr('Réseau social du créateur : ','Creator social link: ')+socialLinks.get(p.id)?.label" :title="p.social"><Icon :name="socialLinks.get(p.id)?.icon ?? 'link'" :size="15"/><span>{{socialLinks.get(p.id)?.label}}</span></a></div><button class="lib-icon lib-bookmark" :class="{saved:isSaved(p.id)}" :aria-pressed="isSaved(p.id)" :title="isSaved(p.id)?tr('Retirer des favoris','Remove bookmark'):tr('Enregistrer','Save')" :aria-label="(isSaved(p.id)?tr('Retirer ','Remove '):tr('Enregistrer ','Save '))+p.title" @click="save(p.id)"><Icon :name="isSaved(p.id)?'bookmarkcheck':'bookmark'" :size="23"/></button></div>
              <p class="lib-card-description">{{p.description}}</p>
              <div class="lib-card-footer"><RouterLink class="lib-button primary lib-open-project" :to="route.query.type==='service'&&p.type==='service'?{path:'/',query:{creation:p.id,serviceAdd:'1'}}:{path:'/',query:{creation:p.id}}"><Icon name="folder" :size="18"/>{{tr('Ouvrir dans CLU','Open in CLU')}}</RouterLink><a class="lib-button lib-download" :href="root+p.file" :download="p.title+'.clu'" :title="tr('Télécharger le projet','Download project')" :aria-label="tr('Télécharger le projet','Download project')"><Icon name="download" :size="18"/></a></div>
            </div>
          </article>
        </div>
        <div v-if="!loading&&!failed&&visible.length>displayed.length" class="lib-more"><button class="lib-button" @click="limit+=pageSize">{{tr('Afficher plus de créations','Show more creations')}} · {{displayed.length}} / {{visible.length}}</button></div>
        <footer class="lib-footer">{{tr('Les créations sont sélectionnées par CLU. Vos favoris restent sur cet appareil.','Creations are curated by CLU. Your bookmarks stay on this device.')}}</footer>
      </div>
    </section>
  </main>
</template>
<style src="./classic-workspace.css"></style>
<style src="./library-page.css"></style>

<style scoped>
.lib-publication-guide{margin:0 0 22px;padding:20px;border:1px solid var(--p-content-border-color);background:var(--p-content-background);color:var(--p-text-color);border-radius:16px;display:grid;gap:12px}.lib-publication-guide header{display:flex;align-items:center;justify-content:space-between;gap:12px}.lib-publication-guide h2{font-size:19px;margin:0}.lib-publication-guide ol{list-style:decimal outside;padding-left:22px;margin:0;display:grid;gap:8px;font-size:14px;line-height:1.5}.lib-publication-guide p{font-size:13px;margin:0;color:var(--p-text-muted-color);line-height:1.45}.lib-publication-actions .lib-button.primary{width:auto;flex:none}.lib-publication-actions{display:flex;gap:8px;flex-wrap:wrap}.lib-publish{white-space:normal}
</style>
