<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import CountryFlag from '../common/CountryFlag.vue'
import CareerSignaturePad from './CareerSignaturePad.vue'
import { CAREER_AVATAR_HUES, CAREER_BACKGROUNDS, CAREER_NATIONALITIES } from '../../config/career'
import { careerNameIsValid } from '../../engine/career'
import { currentGameLocale, translateGameText } from '../../config/i18n'
import { useGameCareer } from '../../composables/useGameCareer'
import { useGameAudio } from '../../composables/useGameAudio'
import { useGameDialog } from '../../composables/useGameDialog'
import { useGameI18n } from '../../composables/useGameI18n'
import type { GameCareerBackground, GameCareerCivility, GameCareerSignature } from '../../types/career'

/** Mode carrière — fiche du personnage : identité, signature, export, nouvelle carrière. */
const emit = defineEmits<{ reset: [] }>()
const career = useGameCareer()
const audio = useGameAudio()
const dialogs = useGameDialog()
const i18n = useGameI18n()

const identity = computed(() => career.profile.value!.identity)
const draft = reactive({
  civility: identity.value.civility as GameCareerCivility,
  firstName: identity.value.firstName,
  lastName: identity.value.lastName,
  nationality: identity.value.nationality,
  background: identity.value.background as GameCareerBackground,
  hue: identity.value.hue,
})
const signature = ref<GameCareerSignature | null>(identity.value.signature)
const saved = ref(false)
const error = ref<string | null>(null)
const importInput = ref<HTMLInputElement | null>(null)

watch(signature, value => {
  career.updateIdentity({ signature: value })
})

const regionNames = computed(() => {
  try { return new Intl.DisplayNames([i18n.localeTag.value], { type: 'region' }) }
  catch { return null }
})
const nationalities = computed(() => [...CAREER_NATIONALITIES].map(code => ({ code, name: regionNames.value?.of(code) ?? code })).sort((a, b) => a.name.localeCompare(b.name, i18n.localeTag.value)))
const dirty = computed(() => draft.civility !== identity.value.civility || draft.firstName.trim() !== identity.value.firstName || draft.lastName.trim() !== identity.value.lastName || draft.nationality !== identity.value.nationality || draft.background !== identity.value.background || draft.hue !== identity.value.hue)
const valid = computed(() => careerNameIsValid(draft.firstName) && careerNameIsValid(draft.lastName))

function save() {
  if (!valid.value) return
  career.updateIdentity({ civility: draft.civility, firstName: draft.firstName.trim(), lastName: draft.lastName.trim(), nationality: draft.nationality, background: draft.background, hue: draft.hue })
  audio.playUi('CONFIRM')
  saved.value = true
  setTimeout(() => { saved.value = false }, 2200)
}

function download() {
  try {
    const file = career.exportProfile()
    const url = URL.createObjectURL(new Blob([file.content], { type: 'application/json' }))
    const link = document.createElement('a')
    link.href = url
    link.download = file.filename
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 2000)
    audio.playUi('CONFIRM')
  }
  catch (cause) { error.value = cause instanceof Error ? cause.message : 'Export impossible.' }
}

async function importFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  const locale = currentGameLocale()
  const confirmed = await dialogs.confirm(
    translateGameText('La carrière importée remplacera celle-ci sur cet appareil.', locale),
    { title: translateGameText('Importer une carrière ?', locale), confirmLabel: translateGameText('Importer', locale), cancelLabel: translateGameText('Annuler', locale), tone: 'DANGER' },
  )
  if (!confirmed) return
  try {
    career.importProfile(await file.text())
    audio.playUi('CONFIRM')
  }
  catch (cause) {
    audio.playUi('ERROR')
    error.value = cause instanceof Error ? cause.message : 'Import impossible.'
  }
}

async function reset() {
  const locale = currentGameLocale()
  const confirmed = await dialogs.confirm(
    translateGameText('Votre personnage, sa réputation et son parcours seront effacés de cet appareil. Les parties déjà jouées restent dans Sauvegardes.', locale),
    { title: translateGameText('Supprimer cette carrière ?', locale), confirmLabel: translateGameText('Supprimer', locale), cancelLabel: translateGameText('Annuler', locale), tone: 'DANGER' },
  )
  if (!confirmed) return
  career.resetCareer()
  audio.playUi('CONFIRM')
  emit('reset')
}
</script>

<template>
  <div class="profile-settings">
    <header class="ps-head">
      <h3>Mon profil</h3>
      <p>Ce qui figure sur vos contrats. La carrière est enregistrée sur cet appareil&nbsp;: exportez-la pour la garder ailleurs.</p>
    </header>

    <section class="cu-section">
      <h4 class="cu-section__title">Identité</h4>
      <div class="cu-field">
        <span>Civilité</span>
        <div class="cu-segment">
          <button type="button" :aria-pressed="draft.civility === 'F'" @click="draft.civility = 'F'">Madame</button>
          <button type="button" :aria-pressed="draft.civility === 'M'" @click="draft.civility = 'M'">Monsieur</button>
          <button type="button" :aria-pressed="draft.civility === 'X'" @click="draft.civility = 'X'">Ne pas préciser</button>
        </div>
      </div>
      <div class="cu-fields">
        <label class="cu-field"><span>Prénom</span><input v-model="draft.firstName" maxlength="40" data-i18n-skip></label>
        <label class="cu-field"><span>Nom</span><input v-model="draft.lastName" maxlength="40" data-i18n-skip></label>
        <label class="cu-field">
          <span>Nationalité</span>
          <span class="ps-select"><CountryFlag :code="draft.nationality" /><select v-model="draft.nationality" class="cu-input" data-i18n-skip><option v-for="item in nationalities" :key="item.code" :value="item.code">{{ item.name }}</option></select></span>
        </label>
        <label class="cu-field">
          <span>Parcours d’origine</span>
          <select v-model="draft.background" class="cu-input"><option v-for="item in CAREER_BACKGROUNDS" :key="item.id" :value="item.id">{{ item.titles[draft.civility] }}</option></select>
        </label>
      </div>
      <div class="cu-field">
        <span>Couleur du badge</span>
        <div class="ps-hues" role="radiogroup" aria-label="Couleur du badge">
          <button v-for="hue in CAREER_AVATAR_HUES" :key="hue" type="button" role="radio" :aria-checked="draft.hue === hue" :style="{ '--hue': hue }" :aria-label="`Teinte ${hue}`" @click="draft.hue = hue" />
        </div>
      </div>
      <div class="cu-actions">
        <button type="button" class="cu-btn cu-btn--primary" :disabled="!dirty || !valid" @click="save">{{ saved ? 'Enregistré' : 'Enregistrer' }}</button>
      </div>
    </section>

    <section class="cu-section">
      <h4 class="cu-section__title">Signature</h4>
      <p class="cu-section__hint">Elle est enregistrée dès que vous levez le doigt. Les contrats déjà signés gardent l’ancienne.</p>
      <CareerSignaturePad v-model="signature" />
    </section>

    <section class="cu-section">
      <h4 class="cu-section__title">Sauvegarde de la carrière</h4>
      <p class="cu-section__hint">Un fichier avec votre personnage, votre réputation, vos propositions et votre parcours.</p>
      <div class="cu-actions">
        <button type="button" class="cu-btn" @click="download">Exporter ma carrière</button>
        <button type="button" class="cu-btn" @click="importInput?.click()">Importer une carrière</button>
        <input ref="importInput" type="file" accept=".clucarriere,application/json" hidden @change="importFile">
      </div>
      <p v-if="error" class="cu-note cu-note--danger" role="alert">{{ error }}</p>
    </section>

    <section class="cu-section">
      <h4 class="cu-section__title">Supprimer cette carrière</h4>
      <p class="cu-section__hint">Libère son emplacement pour un autre personnage. Vos parties restent dans Sauvegardes. Vous pouvez mener jusqu’à {{ career.slotCount }} carrières en parallèle.</p>
      <div class="cu-actions"><button type="button" class="cu-btn cu-btn--danger" :disabled="Boolean(career.profile.value?.active)" @click="reset">Supprimer cette carrière</button></div>
      <p v-if="career.profile.value?.active" class="cu-note">Terminez ou résiliez votre contrat en cours avant de supprimer cette carrière.</p>
    </section>
  </div>
</template>

<style scoped>
.profile-settings{display:grid;gap:22px}
.ps-head{display:grid;gap:4px}
.ps-head h3{margin:0;font-family:var(--cu-font-display);font-size:calc(28px * var(--cu-s));font-weight:700;line-height:1.05}
.ps-head p{margin:0;max-width:62ch;color:var(--cu-text-2)}
.ps-select{position:relative;display:block}
.ps-select :deep(.country-flag){position:absolute;left:14px;top:50%;transform:translateY(-50%);pointer-events:none}
.ps-select select{padding-left:46px}
.ps-hues{display:flex;flex-wrap:wrap;gap:8px}
.ps-hues button{width:28px;height:28px;border-radius:50%;border:0;background:hsl(var(--hue) 46% 42%);cursor:pointer}
.ps-hues button[aria-checked='true']{box-shadow:0 0 0 2px var(--cu-panel-solid),0 0 0 4px hsl(var(--hue) 60% 58%)}
.profile-settings :deep(.sig-pad){max-width:520px}
</style>
