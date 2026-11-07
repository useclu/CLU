<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import CountryFlag from '../common/CountryFlag.vue'
import CareerAvatar from './CareerAvatar.vue'
import CareerSignature from './CareerSignature.vue'
import CareerSignaturePad from './CareerSignaturePad.vue'
import { CAREER_AVATAR_HUES, CAREER_BACKGROUNDS, CAREER_NATIONALITIES } from '../../config/career'
import { careerGradeTitle, careerNameIsValid } from '../../engine/career'
import { useGameCareer } from '../../composables/useGameCareer'
import { useGameAudio } from '../../composables/useGameAudio'
import { useGameI18n } from '../../composables/useGameI18n'
import type { GameCareerBackground, GameCareerCivility, GameCareerSignature } from '../../types/career'

/**
 * Mode carrière — création du personnage en quatre étapes : identité,
 * parcours d'origine, signature, puis l'arrivée au premier poste.
 */
const props = defineProps<{ cancellable?: boolean }>()
const emit = defineEmits<{ created: []; cancel: [] }>()
const career = useGameCareer()
const audio = useGameAudio()
const i18n = useGameI18n()

type Step = 'IDENTITY' | 'BACKGROUND' | 'SIGNATURE' | 'WELCOME'
const steps: Array<{ id: Step; title: string; sub: string }> = [
  { id: 'IDENTITY', title: 'Identité', sub: 'Nom, prénom, nationalité' },
  { id: 'BACKGROUND', title: 'Métier', sub: 'D’où vous venez' },
  { id: 'SIGNATURE', title: 'Signature', sub: 'Pour signer vos contrats' },
  { id: 'WELCOME', title: 'Premier poste', sub: 'Votre carrière commence' },
]
const step = ref<Step>('IDENTITY')
const stepIndex = computed(() => steps.findIndex(item => item.id === step.value))

const draft = reactive({
  civility: 'X' as GameCareerCivility,
  firstName: '',
  lastName: '',
  nationality: 'FR',
  background: 'PLANNER' as GameCareerBackground,
  signature: null as GameCareerSignature | null,
  hue: CAREER_AVATAR_HUES[Math.floor(Math.random() * CAREER_AVATAR_HUES.length)]!,
})
const error = ref<string | null>(null)
const importInput = ref<HTMLInputElement | null>(null)

const regionNames = computed(() => {
  try { return new Intl.DisplayNames([i18n.localeTag.value], { type: 'region' }) }
  catch { return null }
})
const countryName = (code: string) => regionNames.value?.of(code) ?? code
const nationalities = computed(() => [...CAREER_NATIONALITIES].map(code => ({ code, name: countryName(code) })).sort((a, b) => a.name.localeCompare(b.name, i18n.localeTag.value)))

const identityValid = computed(() => careerNameIsValid(draft.firstName) && careerNameIsValid(draft.lastName))
const gradeTitle = computed(() => careerGradeTitle(0, draft.civility))
const fullName = computed(() => `${draft.firstName.trim()} ${draft.lastName.trim()}`)
const backgroundTitle = (id: GameCareerBackground) => CAREER_BACKGROUNDS.find(item => item.id === id)!.titles[draft.civility]

const recoverable = computed(() => career.recoverable.value)
const recoverableName = computed(() => recoverable.value ? `${recoverable.value.identity.firstName} ${recoverable.value.identity.lastName}` : '')

function go(target: Step) {
  const index = steps.findIndex(item => item.id === target)
  if (index > 0 && !identityValid.value) {
    error.value = 'Indiquez un prénom et un nom pour continuer.'
    step.value = 'IDENTITY'
    return
  }
  error.value = null
  audio.playUi('CLICK')
  step.value = target
}

function next() {
  const following = steps[stepIndex.value + 1]
  if (following) go(following.id)
}

function create() {
  if (!identityValid.value) { go('IDENTITY'); return }
  career.createProfile({
    civility: draft.civility,
    firstName: draft.firstName.trim(),
    lastName: draft.lastName.trim(),
    nationality: draft.nationality,
    background: draft.background,
    signature: draft.signature,
    hue: draft.hue,
  })
  audio.playUi('CONFIRM')
  emit('created')
}

function restore() {
  if (career.restoreFromSaves()) {
    audio.playUi('CONFIRM')
    emit('created')
  }
}

async function importFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  try {
    career.importProfile(await file.text())
    audio.playUi('CONFIRM')
    emit('created')
  }
  catch (cause) {
    audio.playUi('ERROR')
    error.value = cause instanceof Error ? cause.message : 'Import impossible.'
  }
}
</script>

<template>
  <div class="cu-split creation">
    <nav class="cu-list creation-steps" aria-label="Étapes">
      <p class="creation-intro">Créez le personnage qui portera votre carrière, du premier stage aux plus grands réseaux du monde.</p>
      <button v-for="(item, index) in steps" :key="item.id" type="button" class="cu-row" :aria-current="step === item.id" :disabled="index > 0 && !identityValid" @click="go(item.id)">
        <span class="creation-step" :class="{ done: index < stepIndex }">{{ index + 1 }}</span>
        <span class="cu-row__copy"><span class="cu-row__title">{{ item.title }}</span><span class="cu-row__sub">{{ item.sub }}</span></span>
      </button>
      <button v-if="props.cancellable" type="button" class="cu-btn cu-btn--sm cu-btn--quiet creation-cancel" @click="emit('cancel')">Retour à mes carrières</button>
    </nav>

    <section class="cu-detail creation-detail">
      <template v-if="step === 'IDENTITY'">
        <header class="creation-head">
          <h3>Qui êtes-vous&nbsp;?</h3>
          <p>Votre nom figure sur chaque contrat que vous signerez.</p>
        </header>
        <div v-if="recoverable" class="cu-note creation-restore">
          <span>Une carrière est enregistrée dans vos sauvegardes&nbsp;: <strong data-i18n-skip>{{ recoverableName }}</strong>.</span>
          <button type="button" class="cu-btn cu-btn--sm" @click="restore">Reprendre cette carrière</button>
        </div>
        <div class="cu-field">
          <span>Civilité</span>
          <div class="cu-segment">
            <button type="button" :aria-pressed="draft.civility === 'F'" @click="draft.civility = 'F'">Madame</button>
            <button type="button" :aria-pressed="draft.civility === 'M'" @click="draft.civility = 'M'">Monsieur</button>
            <button type="button" :aria-pressed="draft.civility === 'X'" @click="draft.civility = 'X'">Ne pas préciser</button>
          </div>
        </div>
        <div class="cu-fields">
          <label class="cu-field"><span>Prénom</span><input v-model="draft.firstName" maxlength="40" autocomplete="given-name" data-i18n-skip></label>
          <label class="cu-field"><span>Nom</span><input v-model="draft.lastName" maxlength="40" autocomplete="family-name" data-i18n-skip></label>
        </div>
        <label class="cu-field creation-nationality">
          <span>Nationalité</span>
          <span class="creation-select"><CountryFlag :code="draft.nationality" /><select v-model="draft.nationality" class="cu-input" data-i18n-skip><option v-for="item in nationalities" :key="item.code" :value="item.code">{{ item.name }}</option></select></span>
        </label>
        <div class="cu-field">
          <span>Couleur du badge</span>
          <div class="creation-hues" role="radiogroup" aria-label="Couleur du badge">
            <button v-for="hue in CAREER_AVATAR_HUES" :key="hue" type="button" role="radio" :aria-checked="draft.hue === hue" :style="{ '--hue': hue }" :aria-label="`Teinte ${hue}`" @click="draft.hue = hue" />
          </div>
        </div>
        <p v-if="error" class="cu-note cu-note--danger" role="alert">{{ error }}</p>
        <div class="creation-actions">
          <button type="button" class="cu-btn cu-btn--quiet" @click="importInput?.click()">Importer une carrière</button>
          <input ref="importInput" type="file" accept=".clucarriere,application/json" hidden @change="importFile">
          <button type="button" class="cu-btn cu-btn--primary cu-btn--lg" :disabled="!identityValid" @click="next">Continuer</button>
        </div>
      </template>

      <template v-else-if="step === 'BACKGROUND'">
        <header class="creation-head">
          <h3>Votre parcours</h3>
          <p>Votre métier d’origine oriente les premières propositions que vous recevrez. Tous les contrats restent possibles.</p>
        </header>
        <div class="cu-options creation-backgrounds">
          <button v-for="item in CAREER_BACKGROUNDS" :key="item.id" type="button" class="cu-option" :aria-pressed="draft.background === item.id" @click="draft.background = item.id">
            <span class="cu-option__title">{{ backgroundTitle(item.id) }}</span>
            <span class="cu-option__text">{{ item.text }}</span>
          </button>
        </div>
        <div class="creation-actions">
          <button type="button" class="cu-btn cu-btn--quiet" @click="go('IDENTITY')">Retour</button>
          <button type="button" class="cu-btn cu-btn--primary cu-btn--lg" @click="next">Continuer</button>
        </div>
      </template>

      <template v-else-if="step === 'SIGNATURE'">
        <header class="creation-head">
          <h3>Votre signature</h3>
          <p>Signez une fois&nbsp;: elle sera apposée sur chaque contrat. Sans signature, votre nom est écrit à la main.</p>
        </header>
        <CareerSignaturePad v-model="draft.signature" />
        <div class="creation-actions">
          <button type="button" class="cu-btn cu-btn--quiet" @click="go('BACKGROUND')">Retour</button>
          <button type="button" class="cu-btn cu-btn--primary cu-btn--lg" @click="next">{{ draft.signature ? 'Continuer' : 'Continuer sans signer' }}</button>
        </div>
      </template>

      <template v-else>
        <header class="creation-head">
          <h3>Bienvenue dans le métier</h3>
          <p>Vous commencez au bas de l’échelle. Chaque contrat rempli vous apporte de la réputation, et la réputation ouvre des villes plus grandes, des budgets plus gros et de meilleurs salaires.</p>
        </header>
        <div class="creation-badge">
          <CareerAvatar :first-name="draft.firstName" :last-name="draft.lastName" :hue="draft.hue" :size="72" />
          <div class="creation-badge__copy">
            <strong data-i18n-skip>{{ fullName }}</strong>
            <span><span>{{ gradeTitle }}</span> · <span>{{ backgroundTitle(draft.background) }}</span></span>
            <span class="creation-badge__country"><CountryFlag :code="draft.nationality" /><span data-i18n-skip>{{ countryName(draft.nationality) }}</span></span>
          </div>
          <div class="creation-badge__sig"><CareerSignature :signature="draft.signature" :name="fullName" /></div>
        </div>
        <p class="cu-note">Votre premier contrat vous attend à Rennes. D’autres propositions arriveront après chaque mission.</p>
        <div class="creation-actions">
          <button type="button" class="cu-btn cu-btn--quiet" @click="go('SIGNATURE')">Retour</button>
          <button type="button" class="cu-btn cu-btn--primary cu-btn--lg" @click="create">Voir mes propositions</button>
        </div>
      </template>
    </section>
  </div>
</template>

<style scoped>
.creation{--cu-list-width:280px;height:100%;min-height:min(600px,74vh)}
.creation-cancel{justify-self:start;margin:10px 6px 0}
.creation-intro{margin:4px 10px 14px;color:var(--cu-text-2);font-size:calc(13.5px * var(--cu-s));line-height:1.5}
.creation-step{width:34px;height:34px;display:grid;place-items:center;border-radius:50%;border:2px solid var(--cu-line-strong);font-family:var(--cu-font-display);font-weight:700;color:var(--cu-text-2)}
.cu-row[aria-current='true'] .creation-step{border-color:var(--cu-amber);color:var(--cu-amber)}
.creation-step.done{border-color:transparent;background:var(--cu-amber);color:#1d1503}
.creation-detail{gap:20px}
.creation-head{display:grid;gap:6px}
.creation-head h3{margin:0;font-family:var(--cu-font-display);font-size:calc(30px * var(--cu-s));font-weight:700;line-height:1.05}
.creation-head p{margin:0;max-width:60ch;color:var(--cu-text-2);font-size:calc(14.5px * var(--cu-s));line-height:1.55}
.creation-restore{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
.creation-select{position:relative;display:block}
.creation-select :deep(.country-flag){position:absolute;left:14px;top:50%;transform:translateY(-50%);pointer-events:none}
.creation-select select{padding-left:46px}
.creation-hues{display:flex;flex-wrap:wrap;gap:8px}
.creation-hues button{width:30px;height:30px;border-radius:50%;border:0;background:hsl(var(--hue) 46% 42%);cursor:pointer;box-shadow:inset 0 0 0 2px hsl(var(--hue) 60% 62% / .5)}
.creation-hues button[aria-checked='true']{box-shadow:0 0 0 2px var(--cu-panel-solid),0 0 0 4px hsl(var(--hue) 60% 58%)}
.creation-backgrounds{grid-template-columns:repeat(auto-fill,minmax(230px,1fr))}
.creation-actions{display:flex;align-items:center;justify-content:flex-end;gap:10px;flex-wrap:wrap;padding-top:6px}
.creation-actions .cu-btn--quiet:first-child{margin-right:auto}
.creation-badge{display:grid;grid-template-columns:auto minmax(0,1fr) 200px;align-items:center;gap:18px;padding:20px 22px;border-radius:var(--cu-r-l);background:var(--cu-raised);border:1px solid var(--cu-line)}
.creation-badge__copy{display:grid;gap:3px;min-width:0}
.creation-badge__copy strong{font-family:var(--cu-font-display);font-size:calc(24px * var(--cu-s));font-weight:700;line-height:1.1}
.creation-badge__copy>span{color:var(--cu-text-2);font-size:calc(13.5px * var(--cu-s))}
.creation-badge__country{display:inline-flex;align-items:center;gap:8px}
.creation-badge__sig{height:70px;padding:4px 10px;border-radius:var(--cu-r-m);background:#fbfcfd;--ink:#1d3f8f}
@media(max-width:760px){
  .creation{grid-template-columns:1fr;min-height:0}
  .creation-steps{display:flex;overflow-x:auto;border-right:0;border-bottom:1px solid var(--cu-line);padding:8px}
  .creation-steps .cu-row{width:auto;min-height:44px}
  .creation-steps .cu-row__sub,.creation-intro{display:none}
  .creation-badge{grid-template-columns:auto minmax(0,1fr)}
  .creation-badge__sig{grid-column:1/-1;width:100%}
}
</style>
