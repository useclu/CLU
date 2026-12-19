<script setup lang="ts">
import GrillWait from "~/src/workspace/GrillWait.vue"
import { waitForLoaderPaint } from "~/src/workspace/export-presentation"
import { storeToRefs } from 'pinia'
import { computed, ref, watch, onBeforeUnmount } from 'vue'
import { useConfirm } from 'primevue/useconfirm'
import { useI18n } from 'vue-i18n'
import useVersion from '~/composables/useVersion'
import { METRO_LINES, RER_LINES, TRAM_LINES, TRANSILIEN_LINES, TRAMTRAIN_LINES, VAL_LINES, CABLE_LINES, FUNICULAR_LINES } from '~/data/lines'
import { getPreset, hasPreset } from '~/data/presets'
import { useProject } from '~/stores/useProject'
import {
  modeToDotsColorPolicy,
  modeToLineStyle,
  modeToLineThickness,
  modeToTerminusFramePolicy,
} from '~/utils/properties'

function hasFullPreset(mode: Mode, index: LineIndex) {
  return hasPreset(mode, index)
}


const visible = defineModel<boolean>('visible')
const props = defineProps<{ projectKey?: string }>()
const loading = ref(false)
const loadError = ref('')
let request = 0
function invalidateLoad() { request++; loading.value = false; loadError.value = '' }
watch([visible, () => props.projectKey], invalidateLoad, { flush: 'sync' })
onBeforeUnmount(invalidateLoad)

const { line, version, presetBased } = storeToRefs(useProject())
const { applicationVersion } = useVersion()
const confirm = useConfirm()
const { t } = useI18n()
// Seul Tram-train reste proposé en plus des modes historiques.
// Les modes Bus, Câble, VAL et Funiculaire restent disponibles ailleurs,
// mais n'ont pas encore de plans complets prêts à l'emploi dans cette fenêtre.
// Les indices historiques restent dans les données pour les projets existants.
// Dans « Utiliser un préréglage », les lignes 4/11/12/13 appartiennent
// exclusivement à Tram-train (affichées TT4/TT11/TT12/TT13).
const tramTrainOnlyIndices = new Set(['4', '11', '12', '13'])
const tramPresets = TRAM_LINES.filter(
  item => !tramTrainOnlyIndices.has(item.value.$builtinLineIndex.index),
)
type PresetItem={label:string;value:LineIndex;color?:string}
const groups:{mode:Mode;label:string;items:PresetItem[];fullOnly?:boolean}[]=[
 {mode:'METRO',label:'data.mode.metro',items:METRO_LINES},
 {mode:'RER',label:'data.mode.rer',items:RER_LINES},
 {mode:'TRAIN',label:'data.mode.transilien',items:TRANSILIEN_LINES},
 {mode:'TRAM',label:'data.mode.tram',items:tramPresets},
 {mode:'TRAM_TRAIN',label:'data.mode.tram_train',items:TRAMTRAIN_LINES},
 {mode:'VAL',label:'VAL',items:VAL_LINES,fullOnly:true},
 {mode:'CABLE',label:'Téléphérique',items:CABLE_LINES,fullOnly:true},
 {mode:'FUNICULAR',label:'Funiculaire',items:FUNICULAR_LINES,fullOnly:true},
]
const selected=ref<Mode>('METRO'),query=ref('')
const active=computed(()=>groups.find(g=>g.mode===selected.value)??groups[0])
const displayed=computed(()=>active.value.items.filter(item=>item.label.toLocaleLowerCase().includes(query.value.trim().toLocaleLowerCase())||('$builtinLineIndex' in item.value&&String(item.value.$builtinLineIndex.index).toLocaleLowerCase().includes(query.value.trim().toLocaleLowerCase()))))
function selectMode(mode:Mode){selected.value=mode;query.value=''}
function groupLabel(g:typeof groups[number]){return g.label.startsWith('data.')?t(g.label):g.label}

function loadFullPreset(preset: Project, stillCurrent: () => boolean) {
  confirm.require({
    header: t('ui.dialogs.use_full_preset.header'),
    message: t('ui.dialogs.use_full_preset.message'),
    acceptProps: {
      label: t('ui.dialogs.use_full_preset.accept'),
      severity: 'warn',
    },
    rejectProps: {
      label: t('ui.dialogs.use_full_preset.reject'),
      severity: 'secondary',
      text: true,
    },
    accept: () => {
      if (!stillCurrent()) return
      presetBased.value = true
      version.value = applicationVersion
      line.value.mode = preset.line.mode
      line.value.index = preset.line.index
      line.value.color = preset.line.color
      line.value.lineThickness = preset.line.lineThickness
      line.value.lineStyle = preset.line.lineStyle
      line.value.dotsColorPolicy = preset.line.dotsColorPolicy
      line.value.fullyAccessible = preset.line.fullyAccessible
      line.value.mapSize = preset.line.mapSize
      line.value.topology = preset.line.topology
      // Les quatre plans locaux doivent garder leurs propriétés exportées
      // (style, annotations, noms des terminus, etc.), pas seulement la couleur.
      if (['VAL', 'CABLE', 'FUNICULAR'].includes(preset.line.mode)
        || (preset.line.mode === 'TRAIN' && '$builtinLineIndex' in preset.line.index
          && ['H', 'J', 'S'].includes(preset.line.index.$builtinLineIndex.index))) {
        Object.assign(line.value, structuredClone(preset.line))
      }
      visible.value = false
      // Signal uniquement après confirmation de remplacement du plan.
      // L'éditeur remet alors la vue au début de la nouvelle feuille,
      // sans modifier sa géométrie ni son niveau de zoom.
      window.dispatchEvent(new Event('clu-editor:preset-loaded'))
    },
  })
}

async function loadPreset(mode: Mode, index: LineIndex, color?: string) {
  if (loading.value) return
  const id = ++request
  const target = line.value
  const projectKey = props.projectKey
  const stillCurrent = () => id === request && visible.value === true && line.value === target && props.projectKey === projectKey
  loading.value = true
  loadError.value = ''
  try {
    await waitForLoaderPaint()
    if (!stillCurrent()) return
    const preset = await getPreset(mode, index)
    if (!stillCurrent()) return
    if (preset !== null) {
      loadFullPreset(preset, stillCurrent)
    } else {
      line.value.mode = mode
      line.value.index = index
      if (color) line.value.color = color
      line.value.lineThickness = modeToLineThickness(mode)
      line.value.lineStyle = modeToLineStyle(mode)
      line.value.dotsColorPolicy = modeToDotsColorPolicy(mode)
      line.value.frameTerminusNames = modeToTerminusFramePolicy(mode)
    }
  } catch {
    if (stillCurrent()) loadError.value = 'Impossible de charger ce préréglage. Réessayez.'
  } finally {
    if (id === request) loading.value = false
  }
}
</script>

<template>
  <Dialog management v-model:visible="visible" modal :draggable="false" :style="{width:'min(960px,96vw)',maxHeight:'94vh'}" :header="$t('ui.dialogs.use_preset.header')">
    <div class="preset-manager">
      <div class="preset-manager-grid">
        <aside class="preset-manager-catalog" aria-label="Modes de transport">
          <small>Modes de transport</small>
          <button v-for="group in groups" :key="group.mode" type="button" :disabled="loading" :class="{active:group.mode===selected}" :aria-pressed="group.mode===selected" @click="selectMode(group.mode)">
            <Mode :mode="group.mode" catalog/><span>{{groupLabel(group)}}</span>
          </button>
        </aside>
        <section class="preset-manager-content" :aria-busy="loading">
          <div class="preset-manager-identity"><div class="preset-manager-icon"><Mode :mode="active.mode" catalog/></div><div><h2>{{groupLabel(active)}}</h2><p>{{active.items.length}} préréglage(s)</p></div></div>
          <input v-model="query" :disabled="loading" type="search" placeholder="Rechercher une ligne…" aria-label="Rechercher une ligne"/>
          <GrillWait v-if="loading" compact label="Chargement du préréglage…"/>
          <p v-if="loadError" role="alert" class="preset-error">{{loadError}}</p>
          <div class="preset-manager-lines">
            <button v-for="item in displayed" :key="active.mode+item.label" type="button" :disabled="loading||(active.fullOnly&&!hasFullPreset(active.mode,item.value))" :aria-label="item.label" @click="loadPreset(active.mode,item.value,item.color)">
              <LineIndex class="preset-line-symbol" :mode="active.mode" :index="item.value"/>
              <span>{{item.label}}</span>
              
              <small v-if="active.fullOnly&&!hasFullPreset(active.mode,item.value)">Indisponible</small>
            </button>
          </div>
          <p v-if="!displayed.length">Aucune ligne trouvée.</p>
        </section>
      </div>
      <footer class="preset-manager-footer"><button type="button" :disabled="loading" @click="visible=false">{{$clu('Fermer','Close')}}</button></footer>
    </div>
  </Dialog>
</template>
<style scoped>
.preset-manager{display:flex;flex-direction:column;gap:12px;font-size:14px}.preset-manager-grid{display:grid;grid-template-columns:minmax(160px,215px) minmax(0,1fr);gap:16px;min-height:390px}.preset-manager-catalog,.preset-manager-content{display:flex;flex-direction:column;gap:8px;min-width:0;padding:12px;border:1px solid var(--p-content-border-color);background:var(--p-content-background);border-radius:16px;max-height:60vh;overflow:auto}.preset-manager small,.preset-manager-identity p{font-size:12px;color:var(--p-text-muted-color)}.preset-manager button,.preset-manager input{font:inherit;color:inherit;border:1px solid var(--p-content-border-color);background:var(--p-content-background);border-radius:9px;padding:8px 11px;min-width:0}.preset-manager button{cursor:pointer}.preset-manager button:disabled{opacity:.45;cursor:not-allowed}.preset-manager button:not(:disabled):hover,.preset-manager button.active{border-color:var(--p-primary-color);background:var(--p-content-hover-background)}.preset-manager-catalog>button{display:flex;align-items:center;gap:10px;text-align:left;flex:none}.preset-manager-catalog :deep(.picto-wrapper){width:28px;height:28px;font-size:28px;flex:none}.preset-manager-identity{display:flex;align-items:center;gap:12px;padding-bottom:8px}.preset-manager-identity h2{font-size:19px;margin:0;font-weight:700}.preset-manager-identity p{margin:4px 0}.preset-manager-icon{display:grid;place-items:center;width:56px;height:56px;font-size:46px;border-radius:12px;background:var(--p-content-hover-background)}.preset-manager-lines{display:grid;grid-template-columns:repeat(auto-fill,minmax(105px,1fr));gap:10px;padding-top:10px}.preset-manager-lines>button{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:5px;padding:10px 5px;text-align:center;min-height:100px}.preset-manager-lines .preset-line-symbol{font-size:34px;line-height:1.1;min-height:34px;display:flex;align-items:center;justify-content:center}.preset-line-symbol :deep(.tram-train-pictogram){white-space:nowrap}.preset-line-symbol :deep(.special-line-pictogram){max-width:94px;height:34px;object-fit:contain}.preset-manager-lines>button>span{font-size:12px;overflow-wrap:anywhere}.preset-manager .full-preset{color:var(--p-primary-color)}.preset-manager-footer{display:flex;justify-content:flex-end;border-top:1px solid var(--p-content-border-color);padding-top:12px}.preset-error{color:#d85e64}@media(max-width:600px){.preset-manager-grid{grid-template-columns:1fr;min-height:0}.preset-manager-catalog{flex-direction:row;max-height:none;overflow-x:auto}.preset-manager-catalog>small{display:none}.preset-manager-content{max-height:54vh}.preset-manager-lines{grid-template-columns:repeat(auto-fill,minmax(90px,1fr))}}
</style>
