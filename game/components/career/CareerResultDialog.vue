<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import CareerStars from './CareerStars.vue'
import CareerObjectiveList from './CareerObjectiveList.vue'
import { careerContractTitle, careerLevelFor, careerLevelTitle, careerMaxTier, careerOutcomeLabel, careerStanding } from '../../engine/career'
import { CAREER_RETRY_PRIME_FACTOR } from '../../config/career'
import { useGameCareer } from '../../composables/useGameCareer'
import { useMetropoleGame } from '../../composables/useMetropoleGame'
import { useGameAudio } from '../../composables/useGameAudio'
import { useGameI18n } from '../../composables/useGameI18n'

/**
 * Mode carrière — rapport de fin de contrat : étoiles, score, salaire,
 * prime, réputation, grade. Puis retour au bureau ou partie libre.
 */
const emit = defineEmits<{ close: [] }>()
const career = useGameCareer()
const game = useMetropoleGame()
const audio = useGameAudio()
const i18n = useGameI18n()
const busy = ref(false)
const error = ref<string | null>(null)

const contract = computed(() => career.contract.value)
const result = computed(() => career.result.value)
const settlement = computed(() => result.value?.settlement ?? null)
const civility = computed(() => career.runtimeIdentity.value?.civility ?? 'X')
const outcome = computed(() => settlement.value?.outcome ?? 'FAILED')
/** Dette laissée à la ville, et ce qu'elle coûte (une seule phrase, traduisible d'un bloc). */
const debtSentence = computed(() => {
  const value = settlement.value
  if (!value || !(value.debtLeft ?? 0)) return ''
  const base = `Dette laissée à la ville : ${money(value.debtLeft ?? 0)}.`
  if (!(value.debtPrimeCut ?? 0) && !(value.debtReputationCut ?? 0)) return base
  return `${base} Elle vous coûte ${money(value.debtPrimeCut ?? 0)} de prime et ${value.debtReputationCut ?? 0} points de réputation.`
})
/** Pourquoi le réseau a fait faillite : découvert trop long, ou dette impayée. */
const bankruptCause = computed(() => {
  const days = game.state.value.save?.data.economy.negativeBalanceDays ?? 0
  return days > 0
    ? `La trésorerie est restée négative ${days} jour${days > 1 ? 's' : ''} de suite au jour ${result.value?.daysUsed ?? '—'} : le réseau ne pouvait plus payer ses dépenses.`
    : 'Des échéances de dette n’ont pas été tenues : le réseau ne pouvait plus payer ses dépenses.'
})
const success = computed(() => outcome.value === 'SUCCESS')
const standingAfter = computed(() => settlement.value ? careerStanding(settlement.value.reputationAfter, civility.value) : null)
const titleBefore = computed(() => settlement.value ? careerLevelTitle(careerLevelFor(settlement.value.reputationBefore), civility.value) : '')
const tierOpened = computed(() => {
  if (!settlement.value) return null
  const before = careerMaxTier(settlement.value.gradeBefore)
  const after = careerMaxTier(settlement.value.gradeAfter)
  return after > before ? after : null
})
const earningsAfter = computed(() => {
  const runtime = career.runtime.value
  if (!runtime || !settlement.value) return 0
  return runtime.profileSnapshot.earnings + settlement.value.salaryPaid + settlement.value.primePaid
})
const money = (value: number) => i18n.currency(value, { maximumFractionDigits: 0 })
const signed = (value: number) => value === 0 ? '0' : `${value > 0 ? '+' : '−'}${i18n.number(Math.abs(value))}`
/** Échec : le personnage choisit de réessayer ou d'abandonner avant que rien ne compte. */
const pending = computed(() => career.awaitingDecision.value)
const nextAttempt = computed(() => career.attempt.value + 1)
const retryPrime = computed(() => contract.value ? Math.round(contract.value.primeMax * CAREER_RETRY_PRIME_FACTOR / 100) * 100 : 0)
const resumeOn = computed(() => result.value?.finishedOn ? i18n.date(`${result.value.finishedOn}T12:00:00`, { day: 'numeric', month: 'long', year: 'numeric' }) : '')

onMounted(() => {
  // Le parcours est mis à jour une seule fois, même si le rapport est rouvert.
  career.settleSave(game.state.value.save)
  audio.playUi(success.value ? 'CONFIRM' : 'ERROR')
})

async function run(action: () => Promise<unknown>) {
  if (busy.value) return
  busy.value = true
  error.value = null
  try { await action() }
  catch (cause) { error.value = cause instanceof Error ? cause.message : 'Action impossible.' }
  finally { busy.value = false }
}

const office = () => run(() => career.backToOffice())
const keepPlaying = () => run(async () => {
  await career.continueInFreePlay()
  emit('close')
})
const home = () => run(async () => {
  await game.persistCurrentGame()
  game.returnHome()
})
const retry = () => run(async () => {
  audio.playUi('CONFIRM')
  await career.retry()
  emit('close')
})
const abandon = () => run(async () => {
  await career.abandon()
  audio.playUi('ERROR')
})
</script>

<template>
  <section v-if="contract && result && settlement" class="cu-shell career-result" :class="{ failed: !success }" role="dialog" aria-modal="true" aria-labelledby="career-result-title">
    <header class="cr-hero">
      <span class="cr-kicker"><span>Rapport de fin de contrat</span><b data-i18n-skip>{{ contract.world.cityName }}</b><span>{{ careerContractTitle(contract) }}</span></span>
      <CareerStars v-if="success" class="cr-stars" :value="result.stars" :size="52" />
      <h2 id="career-result-title">{{ careerOutcomeLabel(outcome) }}</h2>
      <p v-if="pending && outcome === 'BANKRUPT'" class="cr-cause">{{ bankruptCause }}</p>
      <p v-if="pending">
        <span>Rien n’est encore inscrit à votre parcours.</span>
        <strong>Tentative {{ career.attempt.value }} sur {{ career.maxAttempts }}</strong>
      </p>
      <p v-else>
        <template v-if="outcome === 'RESIGNED'">Départ au jour {{ result.daysUsed }} sur {{ contract.durationDays }}.</template>
        <template v-else-if="outcome === 'BANKRUPT'">Le réseau a fait faillite au jour {{ result.daysUsed }} sur {{ contract.durationDays }}.</template>
        <template v-else-if="result.early">Terminé en avance&nbsp;: {{ result.daysUsed }} jours sur {{ contract.durationDays }}.</template>
        <template v-else>Bilan à la fin du jour {{ contract.durationDays }}.</template>
        <strong v-if="outcome === 'SUCCESS' || outcome === 'FAILED'">{{ result.score }} points</strong>
      </p>
    </header>

    <div v-if="pending" class="cr-body">
      <div class="cr-choice">
        <div class="cr-choice__card cr-choice__card--retry">
          <strong>Réessayer</strong>
          <p>Le contrat reprend depuis le début, le <span data-i18n-skip>{{ resumeOn }}</span>&nbsp;: une ville vierge, le même budget, les mêmes objectifs. Le temps a passé, il ne revient pas en arrière.</p>
          <small><span>Tentative {{ nextAttempt }} sur {{ career.maxAttempts }}</span> · <span>Prime possible</span> <b data-i18n-skip>{{ money(retryPrime) }}</b></small>
        </div>
        <div class="cr-choice__card cr-choice__card--quit">
          <strong>Abandonner</strong>
          <p>L’échec est inscrit à votre parcours&nbsp;: salaire versé, sans prime, réputation <b v-if="settlement.reputationDelta" data-i18n-skip>{{ signed(settlement.reputationDelta) }}</b><b v-else>inchangée</b>.</p>
          <small v-if="settlement.warning || settlement.dismissed">{{ settlement.dismissed ? 'Ce serait votre troisième échec d’affilée : licenciement et perte d’un grade.' : 'Ce serait votre deuxième échec d’affilée : avertissement.' }}</small>
        </div>
      </div>
      <CareerObjectiveList :objectives="result.objectives" mode="result" />
      <p v-if="error" class="cu-note cu-note--danger" role="alert">{{ error }}</p>
    </div>

    <div v-else class="cr-body">
      <div class="cr-pay">
        <div><span>Salaire versé</span><strong data-i18n-skip>{{ money(settlement.salaryPaid) }}</strong></div>
        <div><span>Prime de résultat</span><strong data-i18n-skip>{{ settlement.primePaid ? money(settlement.primePaid) : '—' }}</strong></div>
        <div :class="{ up: settlement.reputationDelta > 0, down: settlement.reputationDelta < 0 }"><span>Réputation</span><strong data-i18n-skip>{{ signed(settlement.reputationDelta) }}</strong></div>
        <div><span>Patrimoine</span><strong data-i18n-skip>{{ money(earningsAfter) }}</strong></div>
      </div>
      <p v-if="(settlement.debtLeft ?? 0) > 0" class="cu-note cu-note--warn cr-debt">{{ debtSentence }}</p>

      <div class="cr-career">
        <div v-if="settlement.dismissed" class="bad">
          <span>Licenciement</span>
          <strong>{{ standingAfter?.title }}</strong>
          <small>Trois contrats manqués d’affilée&nbsp;: vous perdez un grade. Vous étiez {{ titleBefore }}.</small>
        </div>
        <div v-else-if="settlement.promoted" class="good">
          <span>Promotion</span>
          <strong>{{ standingAfter?.title }}</strong>
          <small>Vous étiez {{ titleBefore }}.</small>
        </div>
        <div v-else>
          <span>Grade</span>
          <strong>{{ standingAfter?.title }}</strong>
          <small>Encore {{ i18n.number(Math.max(0, (standingAfter?.nextAt ?? 0) - settlement.reputationAfter)) }} points de réputation pour devenir {{ standingAfter?.nextTitle }}.</small>
        </div>
        <div v-if="settlement.warning" class="warn">
          <span>Avertissement</span>
          <strong>Deux échecs d’affilée</strong>
          <small>Un troisième contrat manqué entraînerait un licenciement.</small>
        </div>
        <div v-else>
          <span>Au bureau</span>
          <strong>Nouvelles propositions</strong>
          <small v-if="tierOpened">Les contrats de niveau {{ tierOpened }} vous sont désormais ouverts.</small>
          <small v-else>De nouveaux employeurs vous attendent.</small>
        </div>
      </div>

      <CareerObjectiveList :objectives="result.objectives" mode="result" />

      <p v-if="outcome === 'FAILED'" class="cu-note cu-note--warn">Il fallait les trois objectifs obligatoires à la fin du contrat. Le salaire est versé, mais pas la prime.</p>
      <p v-if="error" class="cu-note cu-note--danger" role="alert">{{ error }}</p>
    </div>

    <footer v-if="pending" class="cr-foot">
      <button type="button" class="cu-btn cu-btn--quiet" :disabled="busy" @click="home">Menu principal</button>
      <button type="button" class="cu-btn cu-btn--danger cr-abandon" :disabled="busy" @click="abandon">Abandonner le contrat</button>
      <button type="button" class="cu-btn cu-btn--primary cu-btn--lg cr-retry" :disabled="busy" @click="retry">{{ busy ? 'Préparation de la ville…' : 'Réessayer' }}</button>
    </footer>
    <footer v-else class="cr-foot">
      <button type="button" class="cu-btn cu-btn--quiet" :disabled="busy" @click="home">Menu principal</button>
      <button type="button" class="cu-btn" :disabled="busy" @click="keepPlaying">Continuer en partie libre</button>
      <button type="button" class="cu-btn cu-btn--primary cu-btn--lg" :disabled="busy" @click="office">Retour au bureau</button>
    </footer>
  </section>
</template>

<style scoped>
.career-result{width:min(860px,calc(100vw - 32px));max-height:calc(100dvh - 40px);display:grid;grid-template-rows:auto minmax(0,1fr) auto;overflow:hidden;border-radius:var(--cu-r-xl);background:var(--cu-panel-solid);box-shadow:var(--cu-shadow),var(--cu-rim);border:1px solid var(--cu-line)}
.cr-hero{display:grid;justify-items:center;gap:8px;padding:26px 24px 18px;text-align:center;background:linear-gradient(180deg,var(--cu-amber-soft),transparent)}
.career-result.failed .cr-hero{background:linear-gradient(180deg,var(--cu-rose-soft),transparent)}
.cr-kicker{display:inline-flex;flex-wrap:wrap;justify-content:center;gap:6px;color:var(--cu-text-2);font-size:calc(13px * var(--cu-s))}
.cr-kicker b{font-weight:600;color:var(--cu-text)}
.cr-kicker>*+*::before{content:'·';margin-right:6px;color:var(--cu-text-3)}
.cr-stars{margin:6px 0 2px}
.cr-stars :deep(svg.on){animation:cr-star .5s var(--cu-ease) both}
.cr-stars :deep(svg:nth-child(2).on){animation-delay:.18s}
.cr-stars :deep(svg:nth-child(3).on){animation-delay:.36s}
@keyframes cr-star{from{transform:scale(.4);opacity:0}to{transform:scale(1);opacity:1}}
@media(prefers-reduced-motion:reduce){.cr-stars :deep(svg.on){animation:none}}
.cr-hero h2{margin:0;font-family:var(--cu-font-display);font-size:calc(34px * var(--cu-s));font-weight:700;line-height:1.05}
.cr-hero p{margin:0;display:flex;flex-wrap:wrap;justify-content:center;align-items:baseline;gap:6px 14px;color:var(--cu-text-2);font-size:calc(14px * var(--cu-s))}
.cr-hero p strong{font-family:var(--cu-font-display);font-size:calc(20px * var(--cu-s));color:var(--cu-amber)}
.cr-hero p.cr-cause{display:block;max-width:56ch;color:var(--cu-text);line-height:1.45}
.career-result.failed .cr-hero p strong{color:var(--cu-text)}
.cr-body{min-height:0;overflow:auto;display:grid;align-content:start;gap:16px;padding:6px 24px 20px;scrollbar-width:thin}
.cr-pay{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}
.cr-pay>div,.cr-career>div{display:grid;gap:2px;padding:12px 14px;border-radius:var(--cu-r-m);background:var(--cu-raised)}
.cr-pay span,.cr-career span{color:var(--cu-text-3);font-size:calc(12.5px * var(--cu-s))}
.cr-pay strong{font-family:var(--cu-font-display);font-size:calc(19px * var(--cu-s));font-weight:700;font-variant-numeric:tabular-nums}
.cr-pay .up strong{color:var(--cu-green)}
.cr-pay .down strong{color:var(--cu-rose)}
.cr-career{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:8px}
.cr-career strong{font-family:var(--cu-font-display);font-size:calc(18px * var(--cu-s));font-weight:700}
.cr-career small{color:var(--cu-text-2);font-size:calc(12.5px * var(--cu-s));line-height:1.4}
.cr-career .good{box-shadow:inset 3px 0 0 var(--cu-green)}
.cr-career .warn{box-shadow:inset 3px 0 0 var(--cu-amber)}
.cr-career .bad{box-shadow:inset 3px 0 0 var(--cu-rose)}
.cr-choice{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.cr-choice__card{display:grid;align-content:start;gap:6px;padding:14px 16px;border-radius:var(--cu-r-m);background:var(--cu-raised)}
.cr-choice__card strong{font-family:var(--cu-font-display);font-size:calc(19px * var(--cu-s));font-weight:700}
.cr-choice__card p{margin:0;color:var(--cu-text-2);font-size:calc(13.5px * var(--cu-s));line-height:1.45}
.cr-choice__card small{color:var(--cu-text-3);font-size:calc(12.5px * var(--cu-s))}
.cr-choice__card small b{color:var(--cu-text);font-weight:600}
.cr-choice__card--retry{box-shadow:inset 3px 0 0 var(--cu-accent)}
.cr-choice__card--quit{box-shadow:inset 3px 0 0 var(--cu-rose)}
@media(max-width:620px){.cr-choice{grid-template-columns:1fr}}
.cr-foot{display:flex;align-items:center;justify-content:flex-end;flex-wrap:wrap;gap:8px;padding:14px 24px 18px;border-top:1px solid var(--cu-line)}
.cr-foot .cu-btn--quiet:first-child{margin-right:auto}
@media(max-width:620px){.cr-pay{grid-template-columns:1fr 1fr}}
</style>
