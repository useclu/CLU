<script setup lang="ts">
import {translateUI} from "~/locales/translate"
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const visible=defineModel<boolean>('visible',{required:true})
const annotation=defineModel<Annotation>({required:true})
const {t,locale}=useI18n()
const tr=(fr:string,en:string)=>translateUI(locale.value,fr,en)
type HighlightableAnnotation=Annotation['$annotation'] & {highlight?:boolean;highlightColor?:string}
const data=computed(()=>annotation.value.$annotation as HighlightableAnnotation)
const styles=computed(()=>[
 {key:'bold' as const,label:t('ui.dialogs.annotation_properties.bold'),icon:'i-tabler-bold'},
 {key:'italic' as const,label:t('ui.dialogs.annotation_properties.italic'),icon:'i-tabler-italic'},
 {key:'underline' as const,label:t('ui.dialogs.annotation_properties.underline'),icon:'i-tabler-underline'},
 {key:'highlight' as const,label:tr('Surligner','Highlight'),icon:'i-tabler-highlight'},
])
function toggle(key:'bold'|'italic'|'underline'|'highlight'){data.value[key]=!data.value[key]}
function hex(value:unknown,fallback:string){
 const v=String(value??'').trim().replace(/^#/,'')
 if(/^[0-9a-f]{6}$/i.test(v))return '#'+v.toLowerCase()
 if(/^[0-9a-f]{3}$/i.test(v))return '#'+v.split('').map(c=>c+c).join('').toLowerCase()
 return fallback
}
const textColor=computed({get:()=>hex(data.value.color,'#000000'),set:v=>{data.value.color=hex(v,textColor.value)}})
const highlightColor=computed({get:()=>hex(data.value.highlightColor,'#fff3a0'),set:v=>{data.value.highlightColor=hex(v,highlightColor.value)}})
function editColor(event:Event,kind:'text'|'highlight'){
 const input=event.target as HTMLInputElement,target=kind==='text'?textColor:highlightColor
 target.value=input.value;input.value=target.value
}
</script>

<template>
 <Dialog v-model:visible="visible" append-to="self" modal :draggable="false"
   :style="{width:'min(520px,94vw)'}" class="annotation-properties-dialog">
  <template #header>
   <div class="annotation-heading"><i class="i-tabler-text-caption"/><strong data-pc-section="title">{{ $t('ui.dialogs.annotation_properties.header') }}</strong></div>
  </template>
  <div class="annotation-properties">
   <section class="annotation-section">
    <label class="annotation-label" for="annotation-body">{{ $t('ui.dialogs.annotation_properties.text') }}</label>
    <Textarea id="annotation-body" v-model="data.text" rows="4" class="annotation-textarea" :placeholder="tr('Écrire sur le plan…','Write on the map…')"/>
   </section>
   <section class="annotation-section">
    <h3>{{ $t('ui.dialogs.annotation_properties.text_style') }}</h3>
    <div class="annotation-styles" role="group" :aria-label="$t('ui.dialogs.annotation_properties.text_style')">
     <button v-for="style in styles" :key="style.key" type="button" :aria-pressed="!!data[style.key]" :class="{active:!!data[style.key]}" @click="toggle(style.key)">
      <i :class="style.icon" aria-hidden="true"/><span>{{style.label}}</span>
     </button>
    </div>
   </section>
   <section class="annotation-section">
    <h3>{{tr('Apparence','Appearance')}}</h3>
    <label class="annotation-label" for="annotation-color-value">{{ $t('ui.dialogs.annotation_properties.color') }}</label>
    <div class="annotation-color"><input type="color" v-model="textColor" :aria-label="tr('Couleur du texte','Text color')"/><input id="annotation-color-value" :value="textColor" maxlength="7" @change="editColor($event,'text')" @keydown.enter.prevent="($event.target as HTMLInputElement).blur()"/></div>
    <template v-if="data.highlight">
     <label class="annotation-label" for="annotation-highlight-color">{{tr('Couleur du surlignage','Highlight color')}}</label>
     <div class="annotation-color"><input type="color" v-model="highlightColor" :aria-label="tr('Couleur du surlignage','Highlight color')"/><input id="annotation-highlight-color" :value="highlightColor" maxlength="7" @change="editColor($event,'highlight')" @keydown.enter.prevent="($event.target as HTMLInputElement).blur()"/></div>
    </template>
    <label class="annotation-label">{{ $t('ui.dialogs.annotation_properties.text_size') }}</label>
    <BInputNumber v-model="data.fontSize" :min=".25" :max="5" :step=".1" />
   </section>
  </div>
  <template #footer><Button severity="secondary" :label="$t('ui.common.close')" @click="visible=false"/></template>
 </Dialog>
</template>

<style scoped>
.annotation-heading{display:flex;align-items:center;gap:9px;min-width:0;font-size:15px;line-height:1.25}
.annotation-heading i{flex:none;color:var(--p-primary-color);font-size:21px}
.annotation-heading strong{min-width:0;overflow-wrap:break-word}
.annotation-properties{display:flex;flex-direction:column;gap:10px;width:100%;min-width:0;box-sizing:border-box;font:inherit;color:var(--p-text-color)}
.annotation-section{display:flex;flex-direction:column;gap:9px;min-width:0;padding:12px;border:1px solid var(--p-content-border-color);border-radius:13px;background:var(--p-content-background)}
.annotation-section h3,.annotation-label{font-size:13px;line-height:1.35;font-weight:650;margin:0;overflow-wrap:normal}
.annotation-label:not(:first-child){margin-top:3px}
.annotation-textarea{width:100%;min-width:0;box-sizing:border-box;resize:vertical;min-height:90px;max-height:220px;font-size:14px;line-height:1.5}
.annotation-styles{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,100px),1fr));gap:6px}
.annotation-styles button{display:flex;align-items:center;justify-content:flex-start;gap:7px;min-width:0;min-height:36px;padding:6px 8px;color:inherit;background:var(--p-content-background);border:1px solid var(--p-content-border-color);border-radius:8px;font:inherit;font-size:12px;cursor:pointer;white-space:nowrap;overflow-wrap:normal}
.annotation-styles button i{font-size:16px;flex:none}
.annotation-styles button.active{background:color-mix(in srgb,var(--p-primary-color) 12%,var(--p-content-background));border-color:var(--p-primary-color);color:var(--p-primary-color)}
.annotation-styles button:hover{background:var(--p-content-hover-background)}
.annotation-styles button:focus-visible,.annotation-color input:focus-visible{outline:2px solid var(--p-primary-color);outline-offset:2px}
.annotation-color{display:grid;grid-template-columns:40px minmax(0,1fr);gap:8px;align-items:center;min-width:0}
.annotation-color input{border:1px solid var(--p-content-border-color);background:var(--p-content-background);color:var(--p-text-color);border-radius:8px;width:100%;min-width:0;box-sizing:border-box;min-height:36px;padding:6px 9px;font:inherit;font-size:13px}
.annotation-color input[type=color]{padding:3px;cursor:pointer;height:36px}
.annotation-section :deep(.p-inputnumber){width:100%;min-width:0}
.annotation-section :deep(.p-inputnumber-input){min-width:0;width:100%}
</style>
