import { computed } from 'vue'
import { useState } from '#app'
import { CAREER_MAX_RETRIES, CAREER_PROFILE_STORAGE_KEY, CAREER_REFRESHES_PER_ROUND, CAREER_RETRY_PRIME_FACTOR, CAREER_SLOT_COUNT, CAREER_SLOTS_STORAGE_KEY } from '../config/career'
import { formatGameCurrencyCompact, formatGameNumber } from '../config/i18n'
import {
  applyCareerSettlement,
  careerAddDays,
  careerCanSign,
  careerContractSummary,
  careerDayInfo,
  careerFileName,
  careerMainObjectivesMet,
  careerResultAwaitsDecision,
  careerRetriesLeft,
  careerResultIsFinal,
  careerStanding,
  careerStars,
  careerStats,
  careerUnreadCount,
  cloneCareerProfile,
  computeCareerSettlement,
  createCareerProfile,
  evaluateCareerApplication,
  evaluateCareerObjectives,
  generateCareerOffers,
  isCareerContractSettled,
  isCareerDate,
  normalizeCareerProfile,
  parseCareerProfileExport,
  pushCareerNotification,
  serializeCareerProfile,
} from '../engine/career'
import { useMetropoleGame } from './useMetropoleGame'
import type { GameCareerContract, GameCareerIdentity, GameCareerObjective, GameCareerProfile, GameCareerThemeId } from '../types/career'
import type { GameSave } from '../types/game'

interface CareerSlotsStore {
  version: 3
  selectedId: string | null
  profiles: GameCareerProfile[]
}

function readStore(): CareerSlotsStore {
  const empty: CareerSlotsStore = { version: 3, selectedId: null, profiles: [] }
  if (typeof window === 'undefined') return empty
  try {
    const raw = JSON.parse(window.localStorage.getItem(CAREER_SLOTS_STORAGE_KEY) || 'null') as Partial<CareerSlotsStore> | null
    if (raw && raw.version === 3 && Array.isArray(raw.profiles)) {
      const profiles = raw.profiles.map(item => normalizeCareerProfile(item)).filter((item): item is GameCareerProfile => Boolean(item)).slice(0, CAREER_SLOT_COUNT)
      return { version: 3, selectedId: profiles.some(item => item.id === raw.selectedId) ? raw.selectedId ?? null : null, profiles }
    }
    // Carrière unique d'avant les emplacements : elle devient la première.
    const legacy = normalizeCareerProfile(JSON.parse(window.localStorage.getItem(CAREER_PROFILE_STORAGE_KEY) || 'null'))
    return legacy ? { version: 3, selectedId: legacy.id, profiles: [legacy] } : empty
  }
  catch { return empty }
}

function writeStore(store: CareerSlotsStore) {
  if (typeof window === 'undefined') return
  try { window.localStorage.setItem(CAREER_SLOTS_STORAGE_KEY, JSON.stringify(store)) }
  catch { /* Stockage indisponible : chaque carrière reste restaurable depuis ses sauvegardes de contrat. */ }
}

/** Valeur d'objectif lisible : voyageurs, notes sur 100, pourcentages, euros. */
export function formatCareerValue(objective: Pick<GameCareerObjective, 'metric'>, value: number) {
  switch (objective.metric) {
    case 'DAILY_PASSENGERS': return formatGameNumber(value)
    case 'SERVICE_QUALITY':
    case 'NETWORK_MORALE':
    case 'MIN_LINE_REGULARITY': return `${Math.round(value)}/100`
    case 'DEMAND_SATISFACTION': return `${Math.round(value)} %`
    case 'MAX_TRACK_LOAD': return value < 0 ? 'aucune ligne ferroviaire' : `${Math.round(value)} %`
    case 'DAILY_RESULT':
    case 'MAX_DEBT': return formatGameCurrencyCompact(value)
    default: return formatGameNumber(value)
  }
}

/** Sauvegardes qui portent un contrat de ce personnage. */
function careerRuntimeOf(save: GameSave, profileId: string) {
  const runtime = save.data?.career
  return runtime && runtime.version === 2 && runtime.profileId === profileId ? runtime : null
}

/**
 * Mode carrière : jusqu'à trois personnages sur cet appareil, leurs
 * propositions, leurs candidatures, leur boîte de réception, le contrat en
 * cours dans la partie et le règlement de fin de contrat.
 */
export function useGameCareer() {
  const game = useMetropoleGame()
  const store = useState<CareerSlotsStore>('clu-metropole-career-slots', () => readStore())
  /** Demande d'ouverture de l'écran Carrière en revenant à l'accueil. */
  const homeRequest = useState<boolean>('clu-metropole-career-home-request', () => false)

  const slots = computed(() => store.value.profiles)
  const profile = computed(() => store.value.profiles.find(item => item.id === store.value.selectedId) ?? null)
  const slotsFull = computed(() => store.value.profiles.length >= CAREER_SLOT_COUNT)

  function save(next: CareerSlotsStore) {
    store.value = next
    writeStore(next)
  }

  function commit(next: GameCareerProfile | null) {
    const current = store.value
    if (!next) {
      // Efface la carrière choisie. Les contrats déjà joués restent dans Sauvegardes.
      save({ ...current, selectedId: null, profiles: current.profiles.filter(item => item.id !== current.selectedId) })
      return
    }
    next.updatedAt = new Date().toISOString()
    const exists = current.profiles.some(item => item.id === next.id)
    const profiles = exists ? current.profiles.map(item => item.id === next.id ? next : item) : [...current.profiles, next].slice(0, CAREER_SLOT_COUNT)
    save({ ...current, selectedId: next.id, profiles })
  }

  function edit(mutate: (draft: GameCareerProfile) => void) {
    if (!profile.value) return null
    const draft = cloneCareerProfile(profile.value)
    mutate(draft)
    commit(draft)
    return draft
  }

  /* ---------- Emplacements ---------- */

  function selectSlot(id: string | null) {
    if (id && !store.value.profiles.some(item => item.id === id)) return false
    save({ ...store.value, selectedId: id })
    if (id) {
      syncFromSaves()
      ensureOffers()
    }
    return true
  }

  function deleteSlot(id: string) {
    const current = store.value
    save({ ...current, selectedId: current.selectedId === id ? null : current.selectedId, profiles: current.profiles.filter(item => item.id !== id) })
  }

  /* ---------- Personnage ---------- */

  const standing = computed(() => profile.value ? careerStanding(profile.value.reputation, profile.value.identity.civility) : null)
  const stats = computed(() => profile.value ? careerStats(profile.value) : null)
  const unreadCount = computed(() => careerUnreadCount(profile.value))

  function createProfile(identity: GameCareerIdentity) {
    if (slotsFull.value) throw new Error(`Vos ${CAREER_SLOT_COUNT} emplacements de carrière sont occupés. Supprimez une carrière pour en commencer une autre.`)
    const created = createCareerProfile(identity)
    created.offers = generateCareerOffers(created)
    commit(created)
    return created
  }

  function updateIdentity(patch: Partial<GameCareerIdentity>) {
    return edit(draft => { draft.identity = { ...draft.identity, ...patch } })
  }

  /** Efface la carrière choisie. Les contrats déjà joués restent dans Sauvegardes. */
  function resetCareer() {
    commit(null)
  }

  function exportProfile() {
    if (!profile.value) throw new Error('Aucune carrière à exporter.')
    return { filename: careerFileName(profile.value), content: serializeCareerProfile(profile.value) }
  }

  function importProfile(content: string) {
    const imported = parseCareerProfileExport(content)
    if (slotsFull.value && !store.value.profiles.some(item => item.id === imported.id)) {
      throw new Error(`Vos ${CAREER_SLOT_COUNT} emplacements de carrière sont occupés. Supprimez une carrière avant d’en importer une.`)
    }
    commit(imported)
    syncFromSaves()
    return imported
  }

  /* ---------- Restauration depuis les sauvegardes ---------- */

  /**
   * Si une carrière a disparu de ce navigateur, la sauvegarde de contrat la
   * plus récente contient sa copie au moment de la signature.
   */
  const recoverable = computed(() => {
    if (slotsFull.value) return null
    const known = new Set(store.value.profiles.map(item => item.id))
    let best: { save: GameSave; snapshot: GameCareerProfile } | null = null
    for (const item of game.saves.value) {
      const runtime = item.data?.career
      if (!runtime || runtime.version !== 2 || !runtime.profileSnapshot || known.has(runtime.profileId)) continue
      if (!best || item.updatedAt > best.save.updatedAt) best = { save: item, snapshot: runtime.profileSnapshot }
    }
    return best ? best.snapshot : null
  })

  function restoreFromSaves() {
    const snapshot = recoverable.value
    if (!snapshot) return null
    const restored = normalizeCareerProfile(cloneCareerProfile(snapshot))
    if (!restored) return null
    restored.active = null
    commit(restored)
    syncFromSaves()
    return profile.value
  }

  /* ---------- Propositions ---------- */

  const offers = computed(() => profile.value?.offers ?? [])

  /** Un nouveau tirage est fait après chaque contrat, à la première ouverture. */
  function ensureOffers() {
    if (!profile.value || profile.value.offers.length) return
    edit(draft => { draft.offers = generateCareerOffers(draft) })
  }

  function refreshOffers() {
    if (!profile.value || profile.value.refreshesLeft <= 0 || profile.value.active) return false
    edit(draft => {
      draft.refreshesLeft = Math.max(0, draft.refreshesLeft - 1)
      // Les contrats obtenus par candidature restent sur la table.
      const kept = draft.offers.filter(offer => offer.source === 'APPLICATION')
      draft.offers = [...generateCareerOffers(draft), ...kept]
    })
    return true
  }

  function canSign(contract: GameCareerContract) {
    return Boolean(profile.value && !profile.value.active && careerCanSign(profile.value, contract))
  }

  /** Signature et prise de poste : la partie du contrat s'ouvre aussitôt, à la date du parcours. */
  async function sign(contract: GameCareerContract) {
    const current = profile.value
    if (!current) throw new Error('Créez votre personnage avant de signer un contrat.')
    if (current.active) throw new Error('Terminez votre contrat en cours avant d’en signer un autre.')
    if (!careerCanSign(current, contract)) throw new Error('Votre grade ne permet pas encore de signer ce contrat.')
    if (!current.offers.some(offer => offer.id === contract.id)) throw new Error('Cette proposition n’est plus disponible.')
    const firstContract = !current.history.some(entry => entry.kind === 'CONTRACT')
    const signedAt = new Date().toISOString()
    const created = await game.createCareerGame(contract, current, { tutorial: firstContract, calendarStartDate: current.calendarDate })
    // Le contrat de la partie peut avoir été ajusté par l'étude de terrain.
    const signed = created.data.career?.contract ?? contract
    edit(draft => {
      draft.active = { contract: signed, saveId: created.id, signedAt }
      draft.history = [{ id: `signed:${contract.id}`, kind: 'SIGNED' as const, at: signedAt, gameDate: draft.calendarDate, gradeIndex: standing.value?.gradeIndex ?? 0, echelon: standing.value?.echelon ?? 1, contract: careerContractSummary(signed) }, ...draft.history]
      if (signed.revisedFrom) {
        pushCareerNotification(draft, {
          id: `revision:${signed.id}`,
          kind: 'REVISION',
          tone: 'neutral',
          contractId: signed.id,
          title: `Objectif revu · ${signed.world.cityName}`,
          lines: [
            'L’étude de terrain sur les vraies localités revoit l’objectif de fréquentation à la baisse.',
            `Voyageurs par jour : ${formatGameNumber(signed.objectives.find(item => item.metric === 'DAILY_PASSENGERS')?.target ?? 0)} au lieu de ${formatGameNumber(signed.revisedFrom)}.`,
          ],
        })
      }
    })
    return created
  }

  /* ---------- Candidatures spontanées ---------- */

  const applications = computed(() => profile.value?.applications ?? [])

  /** Propose ses services à une ville. La réponse arrive dans Notifications. */
  function apply(cityId: string, theme: GameCareerThemeId | null = null) {
    const current = profile.value
    if (!current) throw new Error('Créez votre personnage avant de postuler.')
    if (current.active) throw new Error('Terminez votre contrat en cours avant de postuler ailleurs.')
    if (current.applicationsLeft <= 0) throw new Error('Vous avez déjà envoyé vos deux candidatures. De nouvelles seront possibles après votre prochain contrat.')
    if (current.applications.some(item => item.cityId === cityId && item.round === current.offerRound)) throw new Error('Vous avez déjà écrit à cette ville.')
    const outcome = evaluateCareerApplication(current, cityId, theme)
    edit(draft => {
      draft.applicationsLeft = Math.max(0, draft.applicationsLeft - 1)
      draft.applications = [outcome.application, ...draft.applications].slice(0, 60)
      if (outcome.contract) draft.offers = [...draft.offers, outcome.contract]
      const city = outcome.application.cityName
      const lines = applicationLines(outcome.application.reason)
      pushCareerNotification(draft, {
        id: `application:${outcome.application.id}`,
        kind: 'APPLICATION',
        tone: outcome.application.accepted ? 'good' : 'bad',
        contractId: outcome.contract?.id ?? null,
        title: outcome.application.accepted ? `Candidature acceptée · ${city}` : `Candidature refusée · ${city}`,
        lines,
      })
    })
    return outcome
  }

  /* ---------- Boîte de réception ---------- */

  const notifications = computed(() => profile.value?.notifications ?? [])

  function markNotificationsRead() {
    if (!profile.value || !unreadCount.value) return
    edit(draft => { draft.notifications = draft.notifications.map(item => item.read ? item : { ...item, read: true }) })
  }

  /* ---------- Règlement ---------- */

  /** Inscrit la fin d'un contrat au parcours. Sans effet si c'est déjà fait ou si un choix est attendu. */
  function settleSave(target: GameSave | null | undefined) {
    if (!target) return false
    const owner = store.value.profiles.find(item => careerRuntimeOf(target, item.id))
    if (!owner) return false
    const runtime = careerRuntimeOf(target, owner.id)
    const result = runtime?.result
    if (!runtime || !result || !careerResultIsFinal(result) || isCareerContractSettled(owner, runtime.contract.id)) return false
    const draft = cloneCareerProfile(owner)
    applyCareerSettlement(draft, runtime.contract, result.settlement, { stars: result.stars, score: result.score, daysUsed: result.daysUsed, finishedAt: result.finishedAt, finishedOn: result.finishedOn ?? null })
    draft.updatedAt = new Date().toISOString()
    save({ ...store.value, profiles: store.value.profiles.map(item => item.id === draft.id ? draft : item) })
    return true
  }

  /**
   * Rattrape les contrats terminés hors de l'écran de jeu, et résilie le
   * contrat en cours si sa partie a été supprimée.
   */
  function syncFromSaves(saves: GameSave[] = game.saves.value) {
    for (const item of saves) settleSave(item)
    const current = profile.value
    const active = current?.active
    if (current && active && game.storageReady.value && !saves.some(item => item.id === active.saveId)) {
      const settlement = computeCareerSettlement(current, active.contract, 'RESIGNED', 0, 0, 0)
      edit(draft => {
        applyCareerSettlement(draft, active.contract, settlement, { stars: 0, score: 0, daysUsed: 0, finishedAt: new Date().toISOString(), finishedOn: draft.calendarDate })
      })
    }
  }

  /* ---------- Contrat de la partie en cours ---------- */

  const runtime = computed(() => game.state.value.save?.data.career ?? null)
  const contract = computed(() => runtime.value?.contract ?? null)
  /** Un contrat en cours : objectifs et limites actifs. */
  const isActive = computed(() => runtime.value?.status === 'ACTIVE')
  /** La partie appartient à la carrière et n'est pas passée en partie libre. */
  const isCareer = computed(() => Boolean(runtime.value && !runtime.value.freePlay))
  /** Premier contrat du personnage : le tutoriel l'accompagne. */
  const isFirstContract = computed(() => Boolean(runtime.value && !runtime.value.profileSnapshot.history.some(entry => entry.kind === 'CONTRACT')))
  /** Le personnage de cette partie, tel qu'à la signature (pour la civilité et le nom). */
  const runtimeIdentity = computed(() => runtime.value?.profileSnapshot.identity ?? profile.value?.identity ?? null)
  const objectives = computed(() => {
    const current = game.state.value.save
    if (!current || !runtime.value) return []
    // Lecture explicite des dépendances : nouveau bilan de journée, réseau modifié.
    void current.data.simulation.history.length
    void current.data.network.lines.length
    return runtime.value.result?.objectives ?? evaluateCareerObjectives(current)
  })
  const mainMet = computed(() => careerMainObjectivesMet(objectives.value))
  const liveStars = computed(() => careerStars(objectives.value))
  const dayInfo = computed(() => runtime.value ? careerDayInfo(runtime.value, game.state.value.save?.data.simulationDay ?? 1) : null)
  const result = computed(() => runtime.value?.result ?? null)
  const awaitingDecision = computed(() => careerResultAwaitsDecision(result.value))
  const attempt = computed(() => Math.max(1, runtime.value?.attempt ?? 1))
  const maxAttempts = 1 + CAREER_MAX_RETRIES
  /** Tentatives encore possibles après celle en cours. */
  const retriesLeft = computed(() => careerRetriesLeft(runtime.value))

  async function finishEarly() {
    return game.finishCareerContract('EARLY')
  }

  async function resign() {
    return game.finishCareerContract('RESIGNED')
  }

  async function bankrupt() {
    return game.finishCareerContract('BANKRUPT')
  }

  /** Échec : on abandonne, et l'échec est inscrit au parcours. */
  async function abandon() {
    const decided = await game.decideCareerResult('ABANDON')
    if (decided) settleSave(game.state.value.save)
    return decided
  }

  /**
   * Échec : on retente le même contrat depuis le début. Le temps continue —
   * la nouvelle tentative commence à la date où la précédente s'est arrêtée —
   * et la prime possible baisse à chaque tentative.
   */
  async function retry() {
    const current = game.state.value.save
    const currentRuntime = current?.data.career
    const failed = currentRuntime?.result
    if (!current || !currentRuntime || !failed || failed.decision !== 'PENDING' || (failed.retriesLeft ?? 0) <= 0) throw new Error('Ce contrat ne peut plus être retenté.')
    const owner = store.value.profiles.find(item => item.id === currentRuntime.profileId) ?? null
    const nextAttempt = Math.max(1, currentRuntime.attempt ?? 1) + 1
    const resumeOn = failed.finishedOn && isCareerDate(failed.finishedOn) ? failed.finishedOn : careerAddDays(current.data.calendarStartDate, Math.max(0, failed.finishedDay - 1))
    const nextContract: GameCareerContract = { ...currentRuntime.contract, primeMax: Math.round(currentRuntime.contract.primeMax * CAREER_RETRY_PRIME_FACTOR / 100) * 100 }
    await game.decideCareerResult('RETRY')
    const person = owner ? cloneCareerProfile(owner) : cloneCareerProfile(currentRuntime.profileSnapshot)
    person.calendarDate = resumeOn
    const created = await game.createCareerGame(nextContract, person, { tutorial: false, attempt: nextAttempt, calendarStartDate: resumeOn, replaceSaveId: current.id })
    if (owner) {
      const draft = cloneCareerProfile(owner)
      draft.calendarDate = resumeOn
      if (draft.active?.contract.id === nextContract.id) draft.active = { ...draft.active, contract: created.data.career?.contract ?? nextContract, saveId: created.id }
      pushCareerNotification(draft, {
        id: `retry:${nextContract.id}:${nextAttempt}`,
        kind: 'RETRY',
        tone: 'neutral',
        contractId: nextContract.id,
        title: `Nouvelle tentative · ${nextContract.world.cityName}`,
        lines: [`Tentative ${nextAttempt} sur ${maxAttempts}.`, `Prime possible : ${formatGameCurrencyCompact(nextContract.primeMax)}.`],
      })
      draft.updatedAt = new Date().toISOString()
      save({ ...store.value, profiles: store.value.profiles.map(item => item.id === draft.id ? draft : item) })
    }
    return created
  }

  /**
   * En cours de contrat : recommencer depuis le début, sans attendre la fin.
   * La tentative en cours compte comme manquée (prime possible réduite), rien
   * n'est inscrit au parcours, et le temps continue à la date du jour.
   */
  async function restart() {
    if (!runtime.value || runtime.value.status !== 'ACTIVE') throw new Error('Aucun contrat en cours à recommencer.')
    if (retriesLeft.value <= 0) throw new Error('Ce contrat ne peut plus être retenté.')
    await game.finishCareerContract('RESTART')
    return retry()
  }

  /** Quitte la partie et rouvre l'écran Carrière à l'accueil. */
  async function backToOffice() {
    await game.persistCurrentGame()
    homeRequest.value = true
    game.returnHome()
  }

  return {
    slots,
    slotsFull,
    slotCount: CAREER_SLOT_COUNT,
    selectSlot,
    deleteSlot,
    profile,
    standing,
    stats,
    offers,
    applications,
    notifications,
    unreadCount,
    homeRequest,
    recoverable,
    refreshesPerRound: CAREER_REFRESHES_PER_ROUND,
    createProfile,
    updateIdentity,
    resetCareer,
    exportProfile,
    importProfile,
    restoreFromSaves,
    ensureOffers,
    refreshOffers,
    canSign,
    sign,
    apply,
    markNotificationsRead,
    settleSave,
    syncFromSaves,
    runtime,
    contract,
    isActive,
    isCareer,
    isFirstContract,
    runtimeIdentity,
    objectives,
    mainMet,
    liveStars,
    dayInfo,
    result,
    awaitingDecision,
    attempt,
    maxAttempts,
    retriesLeft,
    restart,
    finishEarly,
    resign,
    bankrupt,
    abandon,
    retry,
    backToOffice,
    continueInFreePlay: game.continueCareerInFreePlay,
    markCareerBriefSeen: game.markCareerBriefSeen,
    markBriefSeen: game.markCareerBriefSeen,
  }
}

/** Réponse de la ville, en phrases courtes traduites à l'affichage. */
function applicationLines(reason: string): string[] {
  switch (reason) {
    case 'ACCEPTED': return ['La ville a besoin de vous et vous propose un contrat.', 'Il vous attend dans Propositions.']
    case 'ACCEPTED_LOWER_PAY': return ['La ville accepte, mais son réseau est plus petit que votre niveau : le salaire suit sa taille.', 'Le contrat vous attend dans Propositions.']
    case 'ACCEPTED_TRIAL': return ['La ville vous confie un poste à l’essai, au-dessus de votre grade, un peu moins payé.', 'Le contrat vous attend dans Propositions.']
    case 'NO_NEED': return ['La ville n’a pas de projet à confier en ce moment.']
    case 'TOO_JUNIOR': return ['Votre expérience est encore trop courte pour un réseau de cette taille.']
    case 'BAD_MEMORY': return ['La ville garde un mauvais souvenir de votre dernier contrat chez elle.']
    case 'ALREADY_OFFERED': return ['Cette ville vous a déjà fait une proposition.']
    default: return ['Un autre candidat a été retenu.']
  }
}
