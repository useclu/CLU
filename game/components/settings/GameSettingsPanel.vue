<script setup lang="ts">
import { computed, ref } from 'vue'
import CuIcon, { type CuIconName } from '../ui/CuIcon.vue'
import { GAME_GRAPHICS_OPTIONS } from '../../config/settings'
import { useGameSettings } from '../../composables/useGameSettings'
import { useGameHelp } from '../../composables/useGameHelp'
import { useGameI18n } from '../../composables/useGameI18n'
import { useGameDialog } from '../../composables/useGameDialog'

const preferences = useGameSettings()
const help = useGameHelp()
const i18n = useGameI18n()
const dialogs = useGameDialog()
const settings = computed(() => preferences.settings.value)
const tutorialProgressLabel = computed(() => help.tutorial.value.completed
  ? 'Terminé'
  : help.tutorial.value.startedAt
    ? `Étape ${help.tutorial.value.stepIndex + 1}`
    : 'Pas encore commencé')
const mapThemeOptions = [
  { id: 'DARK' as const, label: 'Carte sombre', description: 'Fond sombre, idéal pour faire ressortir les lignes colorées.' },
  { id: 'LIGHT' as const, label: 'Carte claire', description: 'Fond clair, proche d’un plan de transport imprimé.' },
]

const themeOptions = [
  { id: 'DARK' as const, label: 'Sombre', description: 'Interface sombre, idéale sur la carte.' },
  { id: 'LIGHT' as const, label: 'Clair', description: 'Panneaux clairs et textes foncés.' },
]

const poiDisplayOptions = [
  { id: 'FULL' as const, label: 'Activé', description: 'Tous les lieux utiles visibles aux niveaux de zoom adaptés.' },
  { id: 'MEDIUM' as const, label: 'Moyen', description: 'Affiche surtout les pôles importants et réduit la densité des libellés.' },
  { id: 'MINIMUM' as const, label: 'Minimum', description: 'Conserve uniquement les grands pôles utiles pour lire la ville.' },
  { id: 'OFF' as const, label: 'Désactivé', description: 'Masque les lieux sur la carte sans désactiver leur effet dans la simulation.' },
]

const textSizeOptions = [
  { id: 'SMALL' as const, label: 'Petit', description: 'Taille compacte, proche de l’interface actuelle.' },
  { id: 'MEDIUM' as const, label: 'Moyen', description: 'Lisibilité renforcée sans agrandir excessivement les panneaux.' },
  { id: 'LARGE' as const, label: 'Grand', description: 'Texte nettement agrandi pour un meilleur confort visuel.' },
]


function eventChecked(event: Event) {
  return (event.target as HTMLInputElement).checked
}

function eventVolume(event: Event) {
  const value = Number((event.target as HTMLInputElement).value)
  return Number.isFinite(value) ? Math.max(0, Math.min(100, Math.round(value))) : 0
}

/* V2 — les catégories à gauche, leurs réglages à droite. Un seul niveau. */
type SettingsSection = 'DISPLAY' | 'MAP' | 'SOUND' | 'COMFORT'
const sections: Array<{ id: SettingsSection; icon: CuIconName; title: string; sub: string; text: string }> = [
  { id: 'DISPLAY', icon: 'eye', title: 'Affichage', sub: 'Thème, taille des textes', text: 'L’apparence des panneaux et la lisibilité des textes.' },
  { id: 'MAP', icon: 'territory', title: 'Carte', sub: 'Rendu, lieux, animations', text: 'La qualité de rendu et ce que la carte affiche. Rien ne change dans la simulation.' },
  { id: 'SOUND', icon: 'bell', title: 'Son', sub: 'Musique et effets', text: 'Le volume de la musique et des effets sonores.' },
  { id: 'COMFORT', icon: 'help', title: 'Confort et aide', sub: 'Mouvement, conseils, tutoriel', text: 'Les aides à la lecture et au mouvement. Elles ne changent jamais les règles d’une partie.' },
]
const section = ref<SettingsSection>('DISPLAY')
const activeSection = computed(() => sections.find(item => item.id === section.value) ?? sections[0]!)

const audioRows = computed(() => [
  { id: 'master', title: 'Volume général', text: 'Tout l’audio du jeu.', volume: settings.value.masterVolume, muted: settings.value.masterMuted },
  { id: 'music', title: 'Musique', text: 'Accueil et ambiance en partie.', volume: settings.value.musicVolume, muted: settings.value.musicMuted },
  { id: 'sfx', title: 'Effets sonores', text: 'Validations, alertes et construction.', volume: settings.value.sfxVolume, muted: settings.value.sfxMuted },
])

function setVolume(id: string, value: number) {
  if (id === 'master') preferences.update({ masterVolume: value })
  else if (id === 'music') preferences.update({ musicVolume: value })
  else preferences.update({ sfxVolume: value })
}

function toggleMute(id: string) {
  if (id === 'master') preferences.update({ masterMuted: !settings.value.masterMuted })
  else if (id === 'music') preferences.update({ musicMuted: !settings.value.musicMuted })
  else preferences.update({ sfxMuted: !settings.value.sfxMuted })
}

async function resetTutorial() {
  const confirmed = await dialogs.confirm(
    i18n.t('Recommencer le tutoriel depuis le début ?'),
    {
      title: i18n.t('Tutoriel'),
      confirmLabel: i18n.t('Recommencer'),
      cancelLabel: i18n.t('Annuler'),
    },
  )
  if (confirmed) help.resetTutorial()
}

async function resetSettings() {
  const confirmed = await dialogs.confirm(
    i18n.t('Réinitialiser les paramètres de CLU Métropole ?'),
    {
      title: i18n.t('Réinitialiser les paramètres'),
      confirmLabel: i18n.t('Réinitialiser'),
      cancelLabel: i18n.t('Annuler'),
      tone: 'DANGER',
    },
  )
  if (confirmed) preferences.reset()
}
</script>

<template>
  <div class="cu-shell settings-v2">
    <div class="cu-split settings-split">
      <nav class="cu-list" aria-label="Catégories de paramètres">
        <button v-for="item in sections" :key="item.id" type="button" class="cu-row" :aria-current="section === item.id" @click="section = item.id">
          <span class="cu-tile"><CuIcon :name="item.icon" /></span>
          <span class="cu-row__copy"><span class="cu-row__title">{{ item.title }}</span><span class="cu-row__sub">{{ item.sub }}</span></span>
        </button>
        <div class="settings-list-foot">
          <p>Enregistrés sur cet appareil, pour toutes vos parties.</p>
          <button type="button" class="cu-btn cu-btn--quiet cu-btn--sm" @click="resetSettings">Réinitialiser</button>
        </div>
      </nav>

      <section class="cu-detail settings-detail">
        <header class="settings-detail__head">
          <h3>{{ activeSection.title }}</h3>
          <p>{{ activeSection.text }}</p>
        </header>

        <template v-if="section === 'DISPLAY'">
          <div class="cu-field">
            <span>Thème de l’interface</span>
            <div class="cu-segment" role="radiogroup" aria-label="Thème de l’interface">
              <button v-for="option in themeOptions" :key="option.id" type="button" role="radio" :aria-checked="settings.theme === option.id" :aria-pressed="settings.theme === option.id" @click="preferences.update({ theme: option.id })">{{ option.label }}</button>
            </div>
            <span class="cu-field__hint">{{ themeOptions.find(option => option.id === settings.theme)?.description }}</span>
          </div>
          <div class="cu-field">
            <span>Taille des textes</span>
            <div class="cu-segment" role="radiogroup" aria-label="Taille des textes">
              <button v-for="option in textSizeOptions" :key="option.id" type="button" role="radio" :aria-checked="settings.textSize === option.id" :aria-pressed="settings.textSize === option.id" @click="preferences.update({ textSize: option.id })">{{ option.label }}</button>
            </div>
            <span class="cu-field__hint">{{ textSizeOptions.find(option => option.id === settings.textSize)?.description }}</span>
          </div>
          <label class="cu-switch">
            <input type="checkbox" :checked="settings.highContrast" @change="preferences.update({ highContrast: eventChecked($event) })">
            <span class="cu-switch__copy"><strong>Contraste renforcé</strong><small>Textes secondaires, bordures et sélections plus marqués.</small></span>
          </label>
        </template>

        <template v-else-if="section === 'MAP'">
          <div class="cu-field">
            <span>Qualité de rendu</span>
            <div class="cu-options settings-options">
              <button v-for="option in GAME_GRAPHICS_OPTIONS" :key="option.id" type="button" class="cu-option" :aria-pressed="settings.graphicsQuality === option.id" @click="preferences.update({ graphicsQuality: option.id })">
                <span class="cu-option__title">{{ option.label }}</span>
                <span class="cu-option__text">{{ option.description }}</span>
              </button>
            </div>
          </div>
          <div class="cu-field">
            <span>Thème de la carte</span>
            <div class="cu-segment" role="radiogroup" aria-label="Thème de la carte">
              <button v-for="option in mapThemeOptions" :key="option.id" type="button" role="radio" :aria-checked="settings.mapTheme === option.id" :aria-pressed="settings.mapTheme === option.id" @click="preferences.update({ mapTheme: option.id })">{{ option.label }}</button>
            </div>
            <span class="cu-field__hint">{{ mapThemeOptions.find(option => option.id === settings.mapTheme)?.description }}</span>
          </div>
          <div class="cu-field">
            <span>Lieux et points d’intérêt</span>
            <div class="cu-segment" role="radiogroup" aria-label="Lieux et points d’intérêt">
              <button v-for="option in poiDisplayOptions" :key="option.id" type="button" role="radio" :aria-checked="settings.poiDisplayLevel === option.id" :aria-pressed="settings.poiDisplayLevel === option.id" @click="preferences.update({ poiDisplayLevel: option.id })">{{ option.label }}</button>
            </div>
            <span class="cu-field__hint">{{ poiDisplayOptions.find(option => option.id === settings.poiDisplayLevel)?.description }}</span>
          </div>
          <div class="settings-switches">
            <label class="cu-switch">
              <input type="checkbox" :checked="settings.vehicleAnimations" @change="preferences.update({ vehicleAnimations: eventChecked($event) })">
              <span class="cu-switch__copy"><strong>Véhicules animés</strong><small>Les trains et bus circulent sur la carte.</small></span>
            </label>
            <label class="cu-switch">
              <input type="checkbox" :checked="settings.buildings2D5" @change="preferences.update({ buildings2D5: eventChecked($event) })">
              <span class="cu-switch__copy"><strong>Bâtiments en relief</strong><small>Volume des bâtiments aux zooms rapprochés.</small></span>
            </label>
          </div>
        </template>

        <template v-else-if="section === 'SOUND'">
          <div v-for="row in audioRows" :key="row.id" class="settings-audio" :class="{ muted: row.muted }">
            <div class="settings-audio__copy"><strong>{{ row.title }}</strong><small>{{ row.text }}</small></div>
            <b>{{ row.muted ? 'Muet' : `${row.volume} %` }}</b>
            <input class="cu-range" type="range" min="0" max="100" step="1" :value="row.volume" :style="{ '--cu-range': `${row.volume}%` }" :aria-label="row.title" :disabled="row.muted" @input="setVolume(row.id, eventVolume($event))">
            <button type="button" class="cu-btn cu-btn--sm" :class="{ 'cu-btn--primary': row.muted }" @click="toggleMute(row.id)">{{ row.muted ? 'Réactiver' : 'Couper' }}</button>
          </div>
        </template>

        <template v-else>
          <div class="settings-switches">
            <label class="cu-switch">
              <input type="checkbox" :checked="settings.reducedMotion" @change="preferences.update({ reducedMotion: eventChecked($event) })">
              <span class="cu-switch__copy"><strong>Réduire les animations</strong><small>Moins de transitions, véhicules immobiles.</small></span>
            </label>
            <label class="cu-switch">
              <input type="checkbox" :checked="settings.contextualTips" @change="preferences.update({ contextualTips: eventChecked($event) })">
              <span class="cu-switch__copy"><strong>Conseils contextuels</strong><small>Petites indications dans les modules.</small></span>
            </label>
            <label class="cu-switch">
              <input type="checkbox" :checked="settings.wikiEnabled" @change="preferences.update({ wikiEnabled: eventChecked($event) })">
              <span class="cu-switch__copy"><strong>Wiki</strong><small>Aide complète et boutons d’aide dans les modules.</small></span>
            </label>
          </div>
          <div class="cu-facts">
            <div class="cu-fact"><span>Tutoriel</span><strong>{{ tutorialProgressLabel }}</strong></div>
          </div>
          <div class="cu-actions"><button type="button" class="cu-btn cu-btn--quiet" @click="resetTutorial">Recommencer le tutoriel</button></div>
        </template>
      </section>
    </div>
  </div>
</template>

<style scoped>
.settings-v2{height:100%;min-height:min(560px,70vh);overflow:hidden;display:grid}
.settings-v2 .cu-field>.cu-field__hint{color:var(--cu-text-3);font-size:calc(12.5px * var(--cu-s));font-weight:400}
.settings-v2 .cu-field>span:first-child{color:var(--cu-text-2);font-weight:600}
.settings-split{--cu-list-width:280px;height:100%}
.settings-list-foot{display:grid;gap:8px;margin-top:14px;padding:14px 10px 0;border-top:1px solid var(--cu-line)}
.settings-list-foot p{margin:0;color:var(--cu-text-3);font-size:calc(12.5px * var(--cu-s));line-height:1.45}
.settings-list-foot .cu-btn{justify-self:start}
.settings-detail{gap:22px}
.settings-detail__head{display:grid;gap:4px}
.settings-detail__head h3{margin:0;font-family:var(--cu-font-display);font-size:calc(26px * var(--cu-s));font-weight:700;line-height:1.1}
.settings-detail__head p{margin:0;color:var(--cu-text-2);font-size:calc(14px * var(--cu-s));max-width:56ch}
.settings-options{grid-template-columns:repeat(auto-fill,minmax(170px,1fr))}
.settings-switches{display:grid;gap:8px}
.settings-audio{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:4px 14px;padding:14px 16px;border-radius:var(--cu-r-m);background:var(--cu-raised)}
.settings-audio__copy{display:grid;gap:2px}
.settings-audio__copy strong{font-size:calc(15px * var(--cu-s));font-weight:600}
.settings-audio__copy small{color:var(--cu-text-2);font-size:calc(13px * var(--cu-s))}
.settings-audio>b{font-family:var(--cu-font-display);font-size:calc(18px * var(--cu-s));font-weight:700;font-variant-numeric:tabular-nums}
.settings-audio .cu-range{grid-column:1;margin:8px 0 4px}
.settings-audio .cu-btn{grid-column:2;justify-self:end}
.settings-audio.muted>b{color:var(--cu-text-3)}
</style>
