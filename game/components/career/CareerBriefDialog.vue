<script setup lang="ts">
import { computed, ref } from 'vue'
import CuIcon from '../ui/CuIcon.vue'
import CareerStars from './CareerStars.vue'
import CareerObjectiveList from './CareerObjectiveList.vue'
import CareerPotential from './CareerPotential.vue'
import { currentGameLocale, formatGameCurrencyCompact, translateGameText } from '../../config/i18n'
import { getTransportModeDefinition } from '../../config/transportModes'
import { careerBriefSentences, careerContractTitle, careerPosition, careerReputationLoss, frA } from '../../engine/career'
import { CAREER_RETRY_PRIME_FACTOR } from '../../config/career'
import { useGameCareer } from '../../composables/useGameCareer'
import { useGameAudio } from '../../composables/useGameAudio'
import { useGameDialog } from '../../composables/useGameDialog'
import { useGameI18n } from '../../composables/useGameI18n'

/**
 * Mode carrière — « Mon contrat » : la prise de poste au premier jour, puis
 * le suivi des objectifs, la fin anticipée et la résiliation.
 */
const emit = defineEmits<{ close: [] }>()
const career = useGameCareer()
const audio = useGameAudio()
const dialogs = useGameDialog()
const i18n = useGameI18n()
const busy = ref(false)
const error = ref<string | null>(null)

const contract = computed(() => career.contract.value)
const identity = computed(() => career.runtimeIdentity.value)
const firstTime = computed(() => Boolean(career.runtime.value && !career.runtime.value.briefSeen))
const hasDay = computed(() => (career.dayInfo.value?.day ?? 1) > 1)
const metCount = computed(() => career.objectives.value.filter(item => !item.bonus && item.met).length)
const modes = computed(() => !contract.value ? [] : contract.value.allowedModes.length >= 11
  ? ['Tous les modes']
  : contract.value.allowedModes.map(mode => getTransportModeDefinition(mode).label))
const brief = computed(() => contract.value ? careerBriefSentences(contract.value) : [])
const position = computed(() => contract.value && identity.value ? careerPosition(contract.value, identity.value.civility) : '')
const greeting = computed(() => contract.value ? `Premier jour ${frA(contract.value.world.cityName)}` : '')

async function close() {
  if (firstTime.value) await career.markBriefSeen()
  emit('close')
}

async function finishNow() {
  if (busy.value) return
  busy.value = true
  error.value = null
  try {
    audio.playUi('CONFIRM')
    await career.markBriefSeen()
    await career.finishEarly()
    emit('close')
  }
  catch (cause) { error.value = cause instanceof Error ? cause.message : 'Impossible de terminer le contrat.' }
  finally { busy.value = false }
}

async function resign() {
  if (busy.value || !contract.value) return
  const locale = currentGameLocale()
  const loss = careerReputationLoss(contract.value, 'RESIGNED')
  const confirmed = await dialogs.confirm(
    translateGameText(`Vous quittez le poste : salaire au prorata des jours travaillés, sans prime, réputation −${loss}.`, locale),
    { title: translateGameText('Résilier le contrat ?', locale), confirmLabel: translateGameText('Résilier', locale), cancelLabel: translateGameText('Annuler', locale), tone: 'DANGER' },
  )
  if (!confirmed) return
  busy.value = true
  error.value = null
  try {
    await career.markBriefSeen()
    await career.resign()
    emit('close')
  }
  catch (cause) { error.value = cause instanceof Error ? cause.message : 'Impossible de résilier le contrat.' }
  finally { busy.value = false }
}

/** Recommencer le contrat en cours, sans attendre sa fin (une tentative de plus). */
async function restart() {
  if (busy.value || !contract.value || career.retriesLeft.value <= 0) return
  const locale = currentGameLocale()
  const next = career.attempt.value + 1
  const prime = formatGameCurrencyCompact(Math.round(contract.value.primeMax * CAREER_RETRY_PRIME_FACTOR / 100) * 100)
  const confirmed = await dialogs.confirm(
    translateGameText(`Le contrat reprend depuis le début : une ville vierge, le même budget, les mêmes objectifs. Rien n’est inscrit à votre parcours, mais la prime possible baisse à ${prime}. Tentative ${next} sur ${career.maxAttempts}.`, locale),
    { title: translateGameText('Recommencer le contrat ?', locale), confirmLabel: translateGameText('Recommencer', locale), cancelLabel: translateGameText('Annuler', locale) },
  )
  if (!confirmed) return
  busy.value = true
  error.value = null
  try {
    audio.playUi('CONFIRM')
    await career.markBriefSeen()
    emit('close')
    await career.restart()
  }
  catch (cause) { error.value = cause instanceof Error ? cause.message : 'Impossible de recommencer le contrat.' }
  finally { busy.value = false }
}
</script>

<template>
  <section v-if="contract && career.runtime.value" class="cu-shell career-brief" role="dialog" aria-modal="true" aria-labelledby="career-brief-title">
    <header class="cb-head">
      <div>
        <span class="cb-kicker"><span>{{ firstTime ? greeting : 'Mon contrat' }}</span><span>Niveau {{ contract.tier }}</span><span v-if="career.attempt.value > 1">Tentative {{ career.attempt.value }} sur {{ career.maxAttempts }}</span></span>
        <h2 id="career-brief-title">{{ careerContractTitle(contract) }}</h2>
        <p class="cb-position">{{ position }}</p>
      </div>
      <button type="button" class="cu-close" aria-label="Fermer" @click="close"><CuIcon name="close" :size="18" /></button>
    </header>

    <div class="cb-body">
      <p class="cb-text"><template v-for="(sentence, index) in brief" :key="index"><span>{{ i18n.typo(sentence) }}</span>{{ index < brief.length - 1 ? ' ' : '' }}</template></p>

      <div v-if="career.dayInfo.value" class="cb-days">
        <div class="cb-days__copy">
          <strong>Jour {{ career.dayInfo.value.day }} sur {{ career.dayInfo.value.total }}</strong>
          <span>{{ career.dayInfo.value.left > 1 ? `${career.dayInfo.value.left} journées avant la fin du contrat` : career.dayInfo.value.left === 1 ? 'Dernière journée du contrat' : 'Fin du contrat' }}</span>
        </div>
        <div class="cb-days__bar" aria-hidden="true"><i :style="{ width: `${Math.round(((career.dayInfo.value.day - 1) / career.dayInfo.value.total) * 100)}%` }" /></div>
        <div class="cb-days__facts">
          <span>Budget de départ <b data-i18n-skip>{{ formatGameCurrencyCompact(contract.startingCapital) }}</b></span>
          <span>Modes <b class="cb-modes"><span v-for="label in modes" :key="label">{{ label }}</span></b></span>
        </div>
      </div>

      <CareerObjectiveList :objectives="hasDay ? career.objectives.value : contract.objectives" :mode="hasDay ? 'live' : 'preview'" />

      <CareerPotential v-if="firstTime" :contract="contract" compact />
      <p v-if="firstTime" class="cu-note">Le temps ne s’arrête pas pendant un contrat&nbsp;: dès que vous prenez votre poste, l’horloge tourne (×1, ×3 ou ×10). Le contrat se termine à la fin du jour {{ career.dayInfo.value?.total }}, et les objectifs se lisent sur la dernière journée jouée.</p>
      <p v-else-if="career.mainMet.value" class="cu-note cu-note--good">Les trois objectifs sont atteints. Déclarez le contrat terminé pour gagner du temps au score, ou continuez pour décrocher les bonus.</p>
      <p v-if="error" class="cu-note cu-note--danger" role="alert">{{ error }}</p>
    </div>

    <footer class="cb-foot">
      <span class="cb-foot__stars">
        <CareerStars :value="career.liveStars.value" :size="18" />
        <small>{{ metCount }} objectif{{ metCount > 1 ? 's' : '' }} sur 3 atteint{{ metCount > 1 ? 's' : '' }}</small>
      </span>
      <button v-if="!firstTime" type="button" class="cu-btn cu-btn--quiet cu-btn--danger" :disabled="busy" @click="resign">Résilier</button>
      <button v-if="!firstTime" type="button" class="cu-btn cu-btn--quiet cb-restart" :disabled="busy || career.retriesLeft.value <= 0" :title="career.retriesLeft.value > 0 ? 'Reprendre ce contrat depuis le début : une tentative de plus, prime possible réduite' : 'Plus de nouvelle tentative possible pour ce contrat'" @click="restart"><CuIcon name="refresh" :size="16" />Recommencer</button>
      <button v-if="career.mainMet.value && !firstTime" type="button" class="cu-btn" :disabled="busy" @click="finishNow">Déclarer le contrat terminé</button>
      <button type="button" class="cu-btn cu-btn--primary cu-btn--lg" @click="close">{{ firstTime ? 'Prendre mon poste' : 'Reprendre' }}</button>
    </footer>
  </section>
</template>

<style scoped>
.career-brief{width:min(740px,calc(100vw - 32px));max-height:calc(100dvh - 40px);display:grid;grid-template-rows:auto minmax(0,1fr) auto;overflow:hidden;border-radius:var(--cu-r-xl);background:var(--cu-panel-solid);box-shadow:var(--cu-shadow),var(--cu-rim);border:1px solid var(--cu-line)}
.cb-head{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;padding:22px 24px 6px}
.cb-kicker{display:inline-flex;gap:8px;color:var(--cu-amber);font-size:calc(13px * var(--cu-s));font-weight:600}
.cb-kicker span+span::before{content:'·';margin-right:8px;color:var(--cu-text-3)}
.cb-head h2{margin:4px 0 0;font-family:var(--cu-font-display);font-size:calc(32px * var(--cu-s));font-weight:700;line-height:1.05}
.cb-position{margin:4px 0 0;color:var(--cu-text-2);font-size:calc(14.5px * var(--cu-s))}
.cb-modes span+span::before{content:', '}
.cb-body{min-height:0;overflow:auto;display:grid;align-content:start;gap:18px;padding:10px 24px 20px;scrollbar-width:thin}
.cb-text{margin:0;max-width:62ch;font-size:calc(15px * var(--cu-s));line-height:1.6}
.cb-days{display:grid;gap:8px;padding:14px 16px;border-radius:var(--cu-r-l);background:var(--cu-raised)}
.cb-days__copy{display:flex;align-items:baseline;justify-content:space-between;gap:12px;flex-wrap:wrap}
.cb-days__copy strong{font-family:var(--cu-font-display);font-size:calc(18px * var(--cu-s));font-weight:700}
.cb-days__copy span{color:var(--cu-text-2);font-size:calc(13px * var(--cu-s))}
.cb-days__bar{height:6px;border-radius:99px;background:var(--cu-line-strong);overflow:hidden}
.cb-days__bar i{display:block;height:100%;border-radius:inherit;background:var(--cu-accent)}
.cb-days__facts{display:flex;flex-wrap:wrap;gap:6px 18px;color:var(--cu-text-3);font-size:calc(12.5px * var(--cu-s))}
.cb-days__facts b{color:var(--cu-text-2);font-weight:600}
.cb-foot{display:flex;align-items:center;justify-content:flex-end;gap:10px;flex-wrap:wrap;padding:14px 24px 18px;border-top:1px solid var(--cu-line)}
.cb-foot__stars{display:flex;align-items:center;gap:10px;margin-right:auto}
.cb-foot__stars small{color:var(--cu-text-2);font-size:calc(13px * var(--cu-s))}
@media(max-width:620px){.cb-foot__stars{width:100%}}
</style>
