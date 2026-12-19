<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { languages, normalizeLocale, LOCALE_STORAGE_KEY } from '~/core/locale'
import { welcomeCookie, welcomeSeen } from './welcome'
import { welcomeText } from './welcome-text'
import { releaseNotes } from './release-notes'
import { WELCOME_OPEN_EVENT } from './welcome'
const {locale}=useI18n()
const visible=ref(false), expanded=ref(false), dialog=ref<HTMLDialogElement>()
const selected=ref(normalizeLocale(locale.value))
const copy=computed(()=>welcomeText[selected.value])
async function openWelcome(showHistory=false){
  if(visible.value)return
  selected.value=normalizeLocale(locale.value)
  expanded.value=showHistory
  visible.value=true
  await nextTick()
  dialog.value?.showModal()
}
const reopen=()=>void openWelcome(true)
onMounted(()=>{
  window.addEventListener(WELCOME_OPEN_EVENT,reopen)
  try{if(welcomeSeen(document.cookie))return}catch{}
  void openWelcome()
})
onUnmounted(()=>window.removeEventListener(WELCOME_OPEN_EVENT,reopen))
function enter(){
  locale.value=selected.value
  try{localStorage.setItem(LOCALE_STORAGE_KEY,selected.value)}catch{}
  try{document.cookie=welcomeCookie(location.protocol==='https:')}catch{}
  dialog.value?.close()
  visible.value=false
}
</script>
<template>
  <dialog v-if="visible" ref="dialog" class="clu-welcome" :lang="selected" :dir="selected==='ar'?'rtl':'ltr'" aria-labelledby="welcome-title" @cancel.prevent @keydown.stop @keyup.stop>
    <div class="welcome-content">
      <header><strong class="brand">CLU<span>.</span></strong><span class="version">038 R1</span></header>
      <h1 id="welcome-title">{{copy[0]}}</h1><p>{{copy[1]}}</p>
      <div class="language-grid" role="group" :aria-label="copy[1]">
        <button v-for="language of languages" :key="language.code" type="button" :aria-pressed="selected===language.code" :class="{selected:selected===language.code}" @click="selected=language.code"><span class="flag" aria-hidden="true">{{language.flag}}</span><span :lang="language.code">{{language.name}}</span><span v-if="selected===language.code" class="tick" aria-hidden="true">✓</span></button>
      </div>
      <details :open="expanded" @toggle="expanded=($event.target as HTMLDetailsElement).open">
        <summary>{{copy[3]}}</summary>
        <div class="release-list" role="region" :aria-label="copy[3]" tabindex="0">
          <section v-for="section in releaseNotes[selected]" :key="section[0]" class="release-section">
            <h2>{{section[0]}}</h2>
            <ul><li v-for="line in section.slice(1)" :key="line">{{line}}</li></ul>
          </section>
        </div>
      </details>
      <button class="continue" type="button" @click="enter">{{copy[2]}}</button>
    </div>
  </dialog>
</template>
<style scoped>
.clu-welcome{width:min(740px,calc(100vw - 28px));max-height:calc(100dvh - 32px);padding:0;box-sizing:border-box;border:1px solid #ffffff26;border-radius:26px;background:#1d222b;color:#f5f7fd;box-shadow:0 26px 100px #0009;font-family:system-ui,sans-serif;overflow:auto}
.clu-welcome::backdrop{background:#070a12b8;backdrop-filter:blur(12px)}
.welcome-content{padding:clamp(18px,4vw,34px);display:flex;flex-direction:column;gap:18px}
header{display:flex;align-items:center;justify-content:space-between}
.brand{font-size:30px;font-weight:850;letter-spacing:-2px}.brand span{color:#6faaff}.version{font-size:12px;color:#b4c1d4}
h1{font-size:clamp(25px,4vw,35px);margin:0;line-height:1.15;letter-spacing:-.035em}p{color:#c1cad9;line-height:1.45;margin:-6px 0 0}
.language-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
.language-grid button{display:flex;gap:9px;align-items:center;text-align:start;min-width:0;min-height:49px;padding:9px 10px;border:1px solid #ffffff1c;border-radius:12px;background:#ffffff08;color:inherit;font:inherit;cursor:pointer}
.language-grid button:hover,.language-grid button.selected{background:#6faaff22;border-color:#6faaff}
.flag{font-size:22px;flex:none}.tick{margin-inline-start:auto;color:#80b8ff;font-size:14px}
details{background:#ffffff09;border:1px solid #ffffff1a;padding:12px 15px;border-radius:12px;font-size:14px}
summary{cursor:pointer;font-weight:650;line-height:1.45}
.release-list{max-height:min(27dvh,290px);overflow:auto;overscroll-behavior:contain;scrollbar-color:#5e7290 transparent;scrollbar-width:thin;margin-top:13px;padding-inline-end:9px}
.release-section{border-top:1px solid #ffffff18;padding:14px 0}
.release-section:first-child{border-top:0;padding-top:2px}
.release-section:last-child{padding-bottom:3px}
.release-section h2{font-size:15px;font-weight:750;color:#a8d0ff;line-height:1.4;margin:0 0 7px}
.release-section ul{padding-inline-start:18px;color:#d4ddea;line-height:1.55;margin:0;overflow-wrap:anywhere}
.release-section li+li{margin-top:7px}
.release-list:focus-visible{outline:2px solid #a8d0ff;outline-offset:3px;border-radius:4px}
.continue{background:#80b8ff;border:0;border-radius:13px;padding:13px 18px;color:#112036;font:inherit;font-weight:750;cursor:pointer;display:flex;justify-content:space-between}
.continue::after{content:"→"}[dir=rtl] .continue::after{content:"←"}
button:focus-visible,summary:focus-visible{outline:2px solid #a8d0ff;outline-offset:3px}
@media(max-width:510px){.language-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.welcome-content{gap:13px}.language-grid{gap:6px}.language-grid button{min-height:43px;padding:7px 9px}.release-list{max-height:26dvh}.continue{position:sticky;bottom:0;z-index:1;box-shadow:0 -7px 12px #1d222bdd}}
</style>
