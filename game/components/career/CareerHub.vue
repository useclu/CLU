<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import CountryFlag from '../common/CountryFlag.vue'
import CuIcon from '../ui/CuIcon.vue'
import CareerApply from './CareerApply.vue'
import CareerAvatar from './CareerAvatar.vue'
import CareerContractSheet from './CareerContractSheet.vue'
import CareerCreation from './CareerCreation.vue'
import CareerJourney from './CareerJourney.vue'
import CareerNotifications from './CareerNotifications.vue'
import CareerObjectiveList from './CareerObjectiveList.vue'
import CareerPotential from './CareerPotential.vue'
import CareerProfileSettings from './CareerProfileSettings.vue'
import CareerSlots from './CareerSlots.vue'
import { MAX_CAREER_GAME_SAVES } from '../../storage'
import { CAREER_DIFFICULTIES } from '../../config/career'
import { getTransportModeDefinition } from '../../config/transportModes'
import { careerContractTitle, careerEmployerName, careerGradeTitle, careerPosition } from '../../engine/career'
import { useGameCareer } from '../../composables/useGameCareer'
import { useMetropoleGame } from '../../composables/useMetropoleGame'
import { useGameAudio } from '../../composables/useGameAudio'
import { useGameI18n } from '../../composables/useGameI18n'
import type { GameCareerContract } from '../../types/career'

/**
 * Mode carrière — le bureau : le badge du personnage, les propositions de
 * contrat, le contrat en cours, le parcours et le profil.
 */
const career = useGameCareer()
const game = useMetropoleGame()
const audio = useGameAudio()
const i18n = useGameI18n()

type View = { kind: 'OFFER'; id: string } | { kind: 'ACTIVE' } | { kind: 'JOURNEY' } | { kind: 'PROFILE' } | { kind: 'NOTIFICATIONS' } | { kind: 'APPLY' }
const view = ref<View | null>(null)
const busy = ref(false)
const error = ref<string | null>(null)
/** Création d'un personnage dans un emplacement libre. */
const creating = ref(false)
const gameDate = (value: string) => i18n.date(`${value}T12:00:00`, { day: 'numeric', month: 'long', year: 'numeric' })
const difficultyLabel = (contract: GameCareerContract) => CAREER_DIFFICULTIES[contract.difficulty ?? 'STANDARD'].label

const profile = computed(() => career.profile.value)
const standing = computed(() => career.standing.value)
const identity = computed(() => profile.value?.identity ?? null)
const fullName = computed(() => identity.value ? `${identity.value.firstName} ${identity.value.lastName}` : '')
const active = computed(() => profile.value?.active ?? null)
const activeSave = computed(() => active.value ? game.saves.value.find(save => save.id === active.value!.saveId) ?? null : null)
const activeDay = computed(() => {
  const runtime = activeSave.value?.data.career
  if (!runtime || !active.value) return null
  return Math.max(1, Math.min(active.value.contract.durationDays, activeSave.value!.data.simulationDay - runtime.startDay + 1))
})
const careerSlotsFull = computed(() => game.careerSaves.value.length >= MAX_CAREER_GAME_SAVES)

function sync() {
  if (!profile.value) return
  career.syncFromSaves()
  career.ensureOffers()
}

function switchCareer() {
  audio.playUi('CLICK')
  closeSheet()
  view.value = null
  career.selectSlot(null)
}

onMounted(() => {
  void game.refreshSaves().finally(sync)
  sync()
})
watch(() => game.saves.value, sync)

/* Sélection par défaut : le contrat en cours, sinon la première proposition. */
watch([profile, () => profile.value?.offers.map(offer => offer.id).join('|')], () => {
  if (!profile.value) { view.value = null; return }
  const current = view.value
  if (current?.kind === 'OFFER' && profile.value.offers.some(offer => offer.id === current.id)) return
  if (current && current.kind !== 'OFFER' && (current.kind !== 'ACTIVE' || active.value)) return
  view.value = active.value ? { kind: 'ACTIVE' } : profile.value.offers[0] ? { kind: 'OFFER', id: profile.value.offers[0].id } : { kind: 'JOURNEY' }
}, { immediate: true })

const selectedOffer = computed(() => view.value?.kind === 'OFFER' ? profile.value?.offers.find(offer => offer.id === (view.value as { id: string }).id) ?? null : null)

const detailRef = ref<HTMLElement | null>(null)

function select(next: View) {
  audio.playUi('CLICK')
  error.value = null
  view.value = next
  // Sur téléphone, la fiche est sous la liste : on y descend.
  if (typeof window !== 'undefined' && window.innerWidth <= 760) void nextTick(() => detailRef.value?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
}

const modesOf = (contract: GameCareerContract) => contract.allowedModes.length >= 11 ? ['Tous les modes'] : contract.allowedModes.map(mode => getTransportModeDefinition(mode).label)
const position = (contract: GameCareerContract) => identity.value ? careerPosition(contract, identity.value.civility) : ''
const money = (value: number) => i18n.currency(value, { maximumFractionDigits: 0 })
const compactMoney = (value: number) => i18n.currency(value, { notation: 'compact', maximumFractionDigits: 1 })
const requiredGrade = (contract: GameCareerContract) => identity.value ? careerGradeTitle(contract.requiredGradeIndex, identity.value.civility) : ''

function refresh() {
  if (career.refreshOffers()) {
    audio.playUi('CONFIRM')
    const first = profile.value?.offers[0]
    if (first) view.value = { kind: 'OFFER', id: first.id }
  }
}

/* ---------- Feuille de contrat ---------- */

const sheet = ref<{ contract: GameCareerContract; mode: 'offer' | 'signed' } | null>(null)
const sheetRef = ref<InstanceType<typeof CareerContractSheet> | null>(null)
const sheetScroll = ref<HTMLElement | null>(null)
const signing = ref(false)
const signedReady = ref(false)
let readyTimer: ReturnType<typeof setTimeout> | null = null

function openSheet(contract: GameCareerContract, mode: 'offer' | 'signed') {
  audio.playUi('CLICK')
  error.value = null
  signing.value = false
  signedReady.value = false
  sheet.value = { contract, mode }
  void nextTick(() => sheetScroll.value?.scrollTo({ top: 0 }))
}

function closeSheet() {
  if (busy.value) return
  if (readyTimer) clearTimeout(readyTimer)
  sheet.value = null
  signing.value = false
  signedReady.value = false
}

const sheetBlocker = computed(() => {
  const contract = sheet.value?.contract
  if (!contract || sheet.value?.mode !== 'offer') return null
  if (active.value) return 'Vous avez déjà un contrat en cours. Terminez-le avant d’en signer un autre.'
  if (!career.canSign(contract)) return `Ce contrat est réservé au grade ${requiredGrade(contract)} et au-delà.`
  if (careerSlotsFull.value) return `Vos ${MAX_CAREER_GAME_SAVES} emplacements de contrats sont pleins. Supprimez un ancien contrat dans Sauvegardes, dossier Carrière.`
  return null
})

function signContract() {
  if (!sheet.value || sheetBlocker.value || signing.value) return
  audio.playUi('CONFIRM')
  signing.value = true
  sheetRef.value?.showStamp()
  // La signature se pose, puis on fait défiler jusqu'à elle.
  void nextTick(() => sheetScroll.value?.scrollTo({ top: sheetScroll.value.scrollHeight, behavior: 'smooth' }))
  readyTimer = setTimeout(() => { signedReady.value = true }, 1400)
}

async function takePost() {
  const contract = sheet.value?.contract
  if (!contract || busy.value) return
  busy.value = true
  error.value = null
  try {
    await career.sign(contract)
  }
  catch (cause) {
    audio.playUi('ERROR')
    error.value = cause instanceof Error ? cause.message : 'Impossible de prendre ce poste.'
  }
  finally { busy.value = false }
}

async function resume() {
  if (!active.value || busy.value) return
  busy.value = true
  error.value = null
  try {
    audio.playUi('CONFIRM')
    if (!await game.loadGame(active.value.saveId)) throw new Error(game.storageError.value || 'Impossible de reprendre ce contrat.')
  }
  catch (cause) { error.value = cause instanceof Error ? cause.message : 'Impossible de reprendre ce contrat.' }
  finally { busy.value = false }
}

function onCreated() {
  creating.value = false
  view.value = null
  sync()
}

function openOffer(id: string) {
  select({ kind: 'OFFER', id })
}
</script>

<template>
  <div class="career-hub">
    <template v-if="!profile">
      <CareerCreation v-if="creating || !career.slots.value.length" :cancellable="career.slots.value.length > 0" @created="onCreated" @cancel="creating = false" />
      <CareerSlots v-else @create="creating = true" />
    </template>

    <div v-else class="cu-split hub">
      <nav class="cu-list hub-list" aria-label="Carrière">
        <section class="hub-badge" :class="{ warned: profile.failStreak >= 2 }">
          <div class="hub-badge__top">
            <CareerAvatar :first-name="identity!.firstName" :last-name="identity!.lastName" :hue="identity!.hue" :size="52" />
            <div class="hub-badge__who">
              <strong data-i18n-skip>{{ fullName }}</strong>
              <span>{{ standing!.title }}</span>
            </div>
            <CountryFlag :code="identity!.nationality" />
          </div>
          <div class="hub-badge__bar" aria-hidden="true"><i :style="{ width: `${Math.round(standing!.progress * 100)}%` }" /></div>
          <div class="hub-badge__meta">
            <span>Réputation <b data-i18n-skip>{{ i18n.number(standing!.reputation) }}</b> / <span data-i18n-skip>{{ i18n.number(standing!.nextAt) }}</span></span>
            <span>Patrimoine <b data-i18n-skip>{{ compactMoney(profile.earnings) }}</b></span>
          </div>
          <small class="hub-badge__next">Prochain grade&nbsp;: {{ standing!.nextTitle }}</small>
          <p class="hub-badge__date"><span>Date du jeu</span> <b data-i18n-skip>{{ gameDate(profile.calendarDate) }}</b></p>
          <p v-if="profile.failStreak >= 2" class="hub-badge__warn">Avertissement&nbsp;: un troisième échec d’affilée entraînerait un licenciement.</p>
          <button type="button" class="cu-btn cu-btn--sm cu-btn--quiet hub-badge__switch" @click="switchCareer">Changer de carrière</button>
        </section>

        <button type="button" class="cu-row hub-row hub-row--inbox" :aria-current="view?.kind === 'NOTIFICATIONS'" @click="select({ kind: 'NOTIFICATIONS' })">
          <span class="hub-tile hub-tile--plain"><CuIcon name="bell" :size="16" /></span>
          <span class="cu-row__copy"><span class="cu-row__title">Notifications</span><span class="cu-row__sub">{{ career.unreadCount.value ? (career.unreadCount.value > 1 ? `${career.unreadCount.value} nouveaux messages` : '1 nouveau message') : 'Réponses, résultats, propositions' }}</span></span>
          <span v-if="career.unreadCount.value" class="hub-unread">{{ career.unreadCount.value }}</span>
        </button>

        <template v-if="active">
          <p class="cu-group">Contrat en cours</p>
          <button type="button" class="cu-row hub-row" :aria-current="view?.kind === 'ACTIVE'" @click="select({ kind: 'ACTIVE' })">
            <span class="hub-tile hub-tile--live"><CuIcon name="play" :size="16" /></span>
            <span class="cu-row__copy"><span class="cu-row__title" data-i18n-skip>{{ active.contract.world.cityName }}</span><span class="cu-row__sub">{{ activeDay ? `Jour ${activeDay} sur ${active.contract.durationDays}` : careerContractTitle(active.contract) }}</span></span>
          </button>
        </template>

        <p class="cu-group">Propositions</p>
        <button v-for="offer in profile.offers" :key="offer.id" type="button" class="cu-row hub-row" :class="{ locked: !career.canSign(offer) && !active }" :aria-current="view?.kind === 'OFFER' && view.id === offer.id" @click="select({ kind: 'OFFER', id: offer.id })">
          <span class="hub-tile" :class="{ 'hub-tile--milestone': offer.kind === 'MILESTONE', 'hub-tile--applied': offer.source === 'APPLICATION' }">{{ offer.tier }}</span>
          <span class="cu-row__copy"><span class="cu-row__title" data-i18n-skip>{{ offer.world.cityName }}</span><span class="cu-row__sub"><span>{{ careerContractTitle(offer) }}</span> · <span>{{ offer.source === 'APPLICATION' ? 'Candidature' : difficultyLabel(offer) }}</span></span></span>
          <span class="hub-row__meta">
            <CuIcon v-if="!career.canSign(offer)" name="lock" :size="16" />
            <CuIcon v-else-if="offer.kind === 'MILESTONE'" name="star" :size="16" />
          </span>
        </button>
        <div class="hub-refresh">
          <button v-if="!active" type="button" class="cu-btn cu-btn--sm cu-btn--quiet" :disabled="profile.refreshesLeft <= 0" @click="refresh">Demander d’autres propositions</button>
          <small>{{ active ? 'Nouvelles propositions à la fin de votre contrat.' : profile.refreshesLeft > 0 ? 'Une fois par contrat.' : 'De nouvelles propositions arriveront après votre prochain contrat.' }}</small>
        </div>
        <button type="button" class="cu-row hub-row hub-row--apply" :aria-current="view?.kind === 'APPLY'" @click="select({ kind: 'APPLY' })">
          <span class="hub-tile hub-tile--plain"><CuIcon name="mail" :size="16" /></span>
          <span class="cu-row__copy"><span class="cu-row__title">Proposer mes services</span><span class="cu-row__sub">{{ profile.applicationsLeft > 1 ? `${profile.applicationsLeft} candidatures possibles` : profile.applicationsLeft === 1 ? '1 candidature possible' : 'Après votre prochain contrat' }}</span></span>
        </button>

        <p class="cu-group">Ma carrière</p>
        <button type="button" class="cu-row hub-row" :aria-current="view?.kind === 'JOURNEY'" @click="select({ kind: 'JOURNEY' })">
          <span class="hub-tile hub-tile--plain"><CuIcon name="chart" :size="16" /></span>
          <span class="cu-row__copy"><span class="cu-row__title">Mon parcours</span><span class="cu-row__sub">Contrats, promotions, gains</span></span>
        </button>
        <button type="button" class="cu-row hub-row" :aria-current="view?.kind === 'PROFILE'" @click="select({ kind: 'PROFILE' })">
          <span class="hub-tile hub-tile--plain"><CuIcon name="settings" :size="16" /></span>
          <span class="cu-row__copy"><span class="cu-row__title">Mon profil</span><span class="cu-row__sub">Identité, signature, export</span></span>
        </button>
      </nav>

      <section ref="detailRef" class="cu-detail hub-detail">
        <template v-if="selectedOffer">
          <header class="offer-head">
            <span class="offer-kicker">
              <span>{{ selectedOffer.kind === 'MILESTONE' ? 'Contrat marquant' : selectedOffer.source === 'APPLICATION' ? 'Réponse à votre candidature' : 'Proposition' }}</span>
              <span>Niveau {{ selectedOffer.tier }}</span>
              <span>{{ difficultyLabel(selectedOffer) }}</span>
            </span>
            <h3><CountryFlag :code="selectedOffer.world.countryCode" /><span data-i18n-skip>{{ selectedOffer.world.cityName }}</span></h3>
            <p class="offer-employer">{{ careerEmployerName(selectedOffer) }}</p>
            <p class="offer-position"><span>{{ position(selectedOffer) }}</span> · <q><span>{{ careerContractTitle(selectedOffer) }}</span></q></p>
          </header>

          <div class="offer-facts">
            <div><span>Durée</span><strong>{{ selectedOffer.durationDays }} jours</strong></div>
            <div><span>Budget</span><strong data-i18n-skip>{{ compactMoney(selectedOffer.startingCapital) }}</strong></div>
            <div><span>Salaire</span><strong data-i18n-skip>{{ money(selectedOffer.salary) }}</strong></div>
            <div><span>Prime jusqu’à</span><strong data-i18n-skip>{{ money(selectedOffer.primeMax) }}</strong></div>
          </div>
          <p class="offer-modes"><span class="offer-modes__label">Modes autorisés</span><span v-for="label in modesOf(selectedOffer)" :key="label" class="offer-mode">{{ label }}</span></p>

          <CareerObjectiveList :objectives="selectedOffer.objectives" mode="preview" compact />
          <CareerPotential :contract="selectedOffer" compact />

          <p v-if="!career.canSign(selectedOffer)" class="cu-note cu-note--warn">Réservé au grade {{ requiredGrade(selectedOffer) }} et au-delà. Remplissez d’autres contrats pour le décrocher.</p>
          <p v-else-if="active" class="cu-note">Vous avez déjà un contrat en cours. Terminez-le avant d’en signer un autre.</p>

          <div class="hub-actions">
            <span class="hub-actions__hint">{{ selectedOffer.kind === 'MILESTONE' ? 'Un contrat qui compte dans une carrière.' : 'Lisez le contrat avant de le signer.' }}</span>
            <button type="button" class="cu-btn cu-btn--primary cu-btn--lg" @click="openSheet(selectedOffer, 'offer')">Lire le contrat</button>
          </div>
        </template>

        <template v-else-if="view?.kind === 'ACTIVE' && active">
          <header class="offer-head">
            <span class="offer-kicker"><span>Contrat en cours</span><span>Niveau {{ active.contract.tier }}</span></span>
            <h3><CountryFlag :code="active.contract.world.countryCode" /><span data-i18n-skip>{{ active.contract.world.cityName }}</span></h3>
            <p class="offer-employer">{{ careerEmployerName(active.contract) }}</p>
            <p class="offer-position"><span>{{ position(active.contract) }}</span> · <q><span>{{ careerContractTitle(active.contract) }}</span></q></p>
          </header>
          <div v-if="activeDay" class="active-days">
            <strong><span>Jour {{ activeDay }} sur {{ active.contract.durationDays }}</span><template v-if="(activeSave?.data.career?.attempt ?? 1) > 1"> · <span>Tentative {{ activeSave?.data.career?.attempt }} sur {{ career.maxAttempts }}</span></template></strong>
            <div class="active-days__bar" aria-hidden="true"><i :style="{ width: `${Math.round((activeDay - 1) / active.contract.durationDays * 100)}%` }" /></div>
          </div>
          <CareerObjectiveList :objectives="active.contract.objectives" mode="preview" compact />
          <p v-if="!activeSave" class="cu-note cu-note--warn">La partie de ce contrat est introuvable. Elle a peut-être été supprimée.</p>
          <p v-if="error" class="cu-note cu-note--danger" role="alert">{{ error }}</p>
          <div class="hub-actions">
            <button type="button" class="cu-btn cu-btn--quiet" @click="openSheet(active.contract, 'signed')">Relire le contrat</button>
            <button type="button" class="cu-btn cu-btn--primary cu-btn--lg" :disabled="busy || !activeSave" @click="resume">Reprendre mon poste</button>
          </div>
        </template>

        <CareerNotifications v-else-if="view?.kind === 'NOTIFICATIONS'" @open-offer="openOffer" />
        <CareerApply v-else-if="view?.kind === 'APPLY'" @open-offer="openOffer" />
        <CareerJourney v-else-if="view?.kind === 'JOURNEY'" />
        <CareerProfileSettings v-else-if="view?.kind === 'PROFILE'" @reset="view = null" />
      </section>
    </div>

    <div v-if="sheet && profile" class="sheet-layer" role="dialog" aria-modal="true" aria-label="Contrat de mission" @keydown.esc.stop="closeSheet">
      <div ref="sheetScroll" class="sheet-layer__scroll">
        <CareerContractSheet
          ref="sheetRef"
          :contract="sheet.contract"
          :identity="identity!"
          :grade-title="standing!.title"
          :mode="sheet.mode"
          :signed-at="sheet.mode === 'signed' ? active?.signedAt ?? null : null"
          :signing="signing"
        />
      </div>
      <footer class="sheet-layer__bar">
        <button type="button" class="cu-btn cu-btn--quiet" :disabled="busy" @click="closeSheet">{{ signing ? 'Annuler' : 'Retour' }}</button>
        <p v-if="error" class="sheet-layer__msg sheet-layer__msg--error" role="alert">{{ error }}</p>
        <p v-else-if="sheetBlocker" class="sheet-layer__msg">{{ sheetBlocker }}</p>
        <p v-else-if="signedReady" class="sheet-layer__msg">Contrat signé. Votre bureau vous attend.</p>
        <template v-if="sheet.mode === 'offer'">
          <button v-if="!signedReady" type="button" class="cu-btn cu-btn--primary cu-btn--lg" :disabled="Boolean(sheetBlocker) || signing" @click="signContract">{{ signing ? 'Signature…' : 'Signer le contrat' }}</button>
          <button v-else type="button" class="cu-btn cu-btn--primary cu-btn--lg" :disabled="busy" @click="takePost">{{ busy ? 'Préparation de la ville…' : 'Prendre mon poste' }}</button>
        </template>
      </footer>
    </div>
  </div>
</template>

<style scoped>
.career-hub{position:relative;height:100%;min-height:min(620px,76vh);display:grid}
.hub{--cu-list-width:320px;height:100%;min-height:0}
.hub-list{gap:2px}
.hub-badge{display:grid;gap:10px;margin:0 0 6px;padding:16px;border-radius:var(--cu-r-l);background:var(--cu-raised);border:1px solid var(--cu-line)}
.hub-badge.warned{border-color:color-mix(in srgb,var(--cu-amber) 45%,transparent)}
.hub-badge__top{display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:12px}
.hub-badge__who{display:grid;gap:2px;min-width:0}
.hub-badge__who strong{font-family:var(--cu-font-display);font-size:calc(19px * var(--cu-s));font-weight:700;line-height:1.1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.hub-badge__who span{color:var(--cu-amber);font-size:calc(13.5px * var(--cu-s));font-weight:600}
.hub-badge__bar{height:6px;border-radius:99px;background:var(--cu-line-strong);overflow:hidden}
.hub-badge__bar i{display:block;height:100%;border-radius:inherit;background:var(--cu-amber)}
.hub-badge__meta{display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;color:var(--cu-text-3);font-size:calc(12.5px * var(--cu-s))}
.hub-badge__meta b{color:var(--cu-text);font-weight:600;font-variant-numeric:tabular-nums}
.hub-badge__next{color:var(--cu-text-2);font-size:calc(12.5px * var(--cu-s))}
.hub-badge__warn{margin:0;color:var(--cu-amber);font-size:calc(12.5px * var(--cu-s));line-height:1.4}
.hub-badge__date{display:flex;justify-content:space-between;gap:10px;margin:0;color:var(--cu-text-3);font-size:calc(12.5px * var(--cu-s))}
.hub-badge__date b{color:var(--cu-text);font-weight:600}
.hub-badge__switch{justify-self:start;margin:-2px 0 -4px -8px}
.hub-unread{min-width:22px;height:22px;display:grid;place-items:center;padding:0 6px;border-radius:99px;background:var(--cu-amber);color:#1d1503;font-size:calc(12px * var(--cu-s));font-weight:700}
.hub-tile--applied{background:var(--cu-accent-soft);color:var(--cu-accent)}
.hub-row{grid-template-columns:38px minmax(0,1fr) auto}
.hub-tile{width:38px;height:38px;display:grid;place-items:center;border-radius:11px;background:var(--cu-raised-2);color:var(--cu-text);font-family:var(--cu-font-display);font-size:calc(17px * var(--cu-s));font-weight:700}
.hub-tile--milestone{background:var(--cu-amber);color:#1d1503}
.hub-tile--live{background:var(--cu-accent);color:var(--cu-accent-ink)}
.hub-tile--plain{color:var(--cu-text-2)}
.hub-row.locked .cu-row__copy,.hub-row.locked .hub-tile{opacity:.55}
.hub-row__meta{display:flex;color:var(--cu-text-3)}
.hub-row[aria-current='true'] .hub-row__meta{color:var(--cu-amber)}
.hub-refresh{display:grid;justify-items:start;gap:2px;margin:4px 6px 2px}
.hub-refresh small{color:var(--cu-text-3);font-size:calc(12px * var(--cu-s));padding-left:12px}
.hub-detail{gap:18px;container-type:inline-size}
.offer-head{display:grid;gap:3px}
.offer-kicker{display:inline-flex;gap:8px;color:var(--cu-amber);font-size:calc(13px * var(--cu-s));font-weight:600}
.offer-kicker span+span::before{content:'·';margin-right:8px;color:var(--cu-text-3)}
.offer-head h3{display:flex;align-items:center;gap:12px;margin:2px 0 0;font-family:var(--cu-font-display);font-size:calc(40px * var(--cu-s));font-weight:700;line-height:1;letter-spacing:-.01em}
.offer-head h3 :deep(.country-flag){width:30px;height:20px}
.offer-employer{margin:6px 0 0;color:var(--cu-text);font-size:calc(15px * var(--cu-s));font-weight:600}
.offer-position{margin:0;color:var(--cu-text-2);font-size:calc(14.5px * var(--cu-s))}
.offer-facts{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}
.offer-facts>div{display:grid;gap:2px;padding:10px 12px;border-radius:var(--cu-r-m);background:var(--cu-raised)}
.offer-facts>div>span{color:var(--cu-text-3);font-size:calc(12.5px * var(--cu-s))}
.offer-facts strong{font-family:var(--cu-font-display);font-size:calc(17px * var(--cu-s));font-weight:700;font-variant-numeric:tabular-nums}
.offer-modes{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin:0}
.offer-modes__label{margin-right:4px;color:var(--cu-text-3);font-size:calc(12.5px * var(--cu-s))}
.offer-mode{padding:4px 10px;border-radius:99px;background:var(--cu-raised-2);font-size:calc(13px * var(--cu-s));font-weight:600}
.active-days{display:grid;gap:8px;padding:14px 16px;border-radius:var(--cu-r-l);background:var(--cu-raised)}
.active-days strong{font-family:var(--cu-font-display);font-size:calc(18px * var(--cu-s))}
.active-days__bar{height:6px;border-radius:99px;background:var(--cu-line-strong);overflow:hidden}
.active-days__bar i{display:block;height:100%;background:var(--cu-accent)}
.hub-actions{position:sticky;bottom:-28px;z-index:1;display:flex;align-items:center;justify-content:flex-end;gap:10px;flex-wrap:wrap;margin:0 -26px -28px;padding:14px 26px 18px;border-top:1px solid var(--cu-line);background:var(--cu-panel-solid)}
.hub-actions__hint{margin-right:auto;color:var(--cu-text-3);font-size:calc(13px * var(--cu-s))}
.hub-detail :deep(.cob li){padding:8px 12px}
@container (max-width:560px){.offer-facts{grid-template-columns:1fr 1fr}.offer-head h3{font-size:calc(32px * var(--cu-s))}}

/* Feuille de contrat : un document posé sur le bureau. */
.sheet-layer{position:absolute;inset:0;z-index:5;display:grid;grid-template-rows:minmax(0,1fr) auto;border-radius:var(--cu-r-xl);background:color-mix(in srgb,var(--cu-night) 92%,transparent);-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);animation:sheet-in .28s var(--cu-ease) both}
.sheet-layer__scroll{min-height:0;overflow:auto;padding:26px 22px 34px;scrollbar-width:thin}
.sheet-layer__bar{display:flex;align-items:center;justify-content:flex-end;gap:12px;padding:12px 20px 14px;border-top:1px solid var(--cu-line);background:var(--cu-panel-solid);border-radius:0 0 var(--cu-r-xl) var(--cu-r-xl)}
.sheet-layer__bar>.cu-btn--quiet{margin-right:auto}
.sheet-layer__msg{margin:0;color:var(--cu-text-2);font-size:calc(13px * var(--cu-s));text-align:right;max-width:52ch}
.sheet-layer__msg--error{color:var(--cu-rose)}
@keyframes sheet-in{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:none}}
@media(prefers-reduced-motion:reduce){.sheet-layer{animation:none}}
@media(max-width:760px){
  .career-hub{height:auto;min-height:0}
  .hub{height:auto;grid-template-columns:1fr;grid-template-rows:auto auto;overflow:visible}
  .hub-list{min-height:auto;max-height:none;border-right:0;border-bottom:1px solid var(--cu-line);overflow:visible}
  .hub-detail{min-height:auto;overflow:visible}
  .hub-actions{position:static;margin:0;padding:12px 0 0;background:transparent}
  .hub-actions__hint{display:none}
  .sheet-layer{position:fixed;inset:0;border-radius:0}
  .sheet-layer__scroll{padding:12px 8px 20px}
  .sheet-layer__bar{flex-wrap:wrap;border-radius:0}
  .sheet-layer__msg{flex-basis:100%;order:-1;text-align:left}
}
q{quotes:'“' '”'}
:lang(fr) q{quotes:'« ' ' »'}
:lang(de) q{quotes:'„' '“'}
:lang(pl) q{quotes:'„' '”'}
:lang(nl) q,:lang(es) q,:lang(it) q,:lang(pt) q{quotes:'“' '”'}
</style>
