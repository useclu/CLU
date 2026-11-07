/**
 * Mode carrière — réputation, grades, échelons, fin de contrat (salaire,
 * prime, réputation, avertissement, licenciement) et parcours.
 */
import {
  CAREER_APPLICATIONS_PER_ROUND,
  CAREER_DEBT_PRIME_CUT,
  CAREER_DEBT_REPUTATION_CUT,
  CAREER_DEBT_REPUTATION_CUT_MAX,
  CAREER_DISMISSAL_STREAK,
  CAREER_ECHELON_STEP,
  CAREER_GRADES,
  CAREER_HISTORY_LIMIT,
  CAREER_OFFER_COUNT,
  CAREER_PRIME_BY_STARS,
  CAREER_REFRESHES_PER_ROUND,
  CAREER_REPUTATION_BY_STARS,
  CAREER_REPUTATION_PENALTY,
} from '../../config/career'
import type {
  GameCareerCivility,
  GameCareerContract,
  GameCareerContractSummary,
  GameCareerHistoryEntry,
  GameCareerOutcome,
  GameCareerProfile,
  GameCareerSettlement,
  GameCareerTier,
} from '../../types/career'
import { formatGameCurrencyCompact, formatGameNumber } from '../../config/i18n'
import { careerDaysBetween, isCareerDate, pushCareerNotification } from './calendar'

const LAST_GRADE = CAREER_GRADES.length - 1

/**
 * Un niveau combine grade et échelon : 0 à 6 pour les grades, puis un niveau
 * de plus par échelon au-delà de Directeur·rice général·e.
 */
export function careerLevelFloor(level: number) {
  const safe = Math.max(0, Math.floor(level))
  if (safe <= LAST_GRADE) return CAREER_GRADES[safe]!.minReputation
  return CAREER_GRADES[LAST_GRADE]!.minReputation + (safe - LAST_GRADE) * CAREER_ECHELON_STEP
}

export function careerLevelFor(reputation: number) {
  const value = Math.max(0, reputation)
  let level = 0
  for (let index = 0; index <= LAST_GRADE; index += 1) if (value >= CAREER_GRADES[index]!.minReputation) level = index
  if (level === LAST_GRADE) level += Math.floor((value - CAREER_GRADES[LAST_GRADE]!.minReputation) / CAREER_ECHELON_STEP)
  return level
}

export function careerGradeIndexOfLevel(level: number) {
  return Math.min(LAST_GRADE, Math.max(0, level))
}

export function careerEchelonOfLevel(level: number) {
  return level >= LAST_GRADE ? level - LAST_GRADE + 1 : 1
}

export function careerGradeTitle(gradeIndex: number, civility: GameCareerCivility) {
  const grade = CAREER_GRADES[careerGradeIndexOfLevel(gradeIndex)]!
  return grade.titles[civility] ?? grade.titles.M
}

/** Titre complet, avec l'échelon au-delà du dernier grade. */
export function careerLevelTitle(level: number, civility: GameCareerCivility) {
  const title = careerGradeTitle(careerGradeIndexOfLevel(level), civility)
  const echelon = careerEchelonOfLevel(level)
  return echelon > 1 ? `${title} · échelon ${echelon}` : title
}

export interface CareerStanding {
  level: number
  gradeIndex: number
  echelon: number
  title: string
  reputation: number
  floor: number
  /** Seuil du niveau suivant. */
  nextAt: number
  nextTitle: string
  /** Avancement vers le niveau suivant (0 à 1). */
  progress: number
  /** Plus haut niveau de contrat ouvert. */
  maxTier: GameCareerTier
}

export function careerStanding(reputation: number, civility: GameCareerCivility): CareerStanding {
  const level = careerLevelFor(reputation)
  const floor = careerLevelFloor(level)
  const nextAt = careerLevelFloor(level + 1)
  return {
    level,
    gradeIndex: careerGradeIndexOfLevel(level),
    echelon: careerEchelonOfLevel(level),
    title: careerLevelTitle(level, civility),
    reputation: Math.max(0, Math.round(reputation)),
    floor,
    nextAt,
    nextTitle: careerLevelTitle(level + 1, civility),
    progress: Math.max(0, Math.min(1, (reputation - floor) / Math.max(1, nextAt - floor))),
    maxTier: careerMaxTier(careerGradeIndexOfLevel(level)),
  }
}

/** Chaque grade ouvre un niveau de contrat : Stagiaire le niveau 1, Directeur·rice du réseau le niveau 6. */
export function careerMaxTier(gradeIndex: number): GameCareerTier {
  return Math.max(1, Math.min(6, gradeIndex + 1)) as GameCareerTier
}

export function careerRequiredGradeForTier(tier: GameCareerTier) {
  return Math.max(0, tier - 1)
}

/** Les échelons font monter salaires et primes de 10 % chacun. */
export function careerEchelonPayFactor(echelon: number) {
  return 1 + 0.1 * Math.max(0, echelon - 1)
}

/* ---------- Fin de contrat ---------- */

export function careerReputationGain(contract: Pick<GameCareerContract, 'reputationBase'>, stars: number, score: number) {
  const multiplier = CAREER_REPUTATION_BY_STARS[Math.max(0, Math.min(3, stars))] ?? 0
  return Math.round(contract.reputationBase * multiplier * (0.8 + 0.4 * Math.max(0, Math.min(1000, score)) / 1000))
}

export function careerReputationLoss(contract: Pick<GameCareerContract, 'reputationBase'>, outcome: Exclude<GameCareerOutcome, 'SUCCESS'>) {
  return Math.round(contract.reputationBase * CAREER_REPUTATION_PENALTY[outcome])
}

/**
 * Ce que la fin du contrat change. Calculé une seule fois à partir du
 * personnage au moment de la signature (un seul contrat à la fois).
 */
export function computeCareerSettlement(
  profile: Pick<GameCareerProfile, 'reputation' | 'failStreak'>,
  contract: GameCareerContract,
  outcome: GameCareerOutcome,
  stars: number,
  score: number,
  daysUsed: number,
  /** Dette laissée à la ville à la fin du contrat (emprunts + découvert). */
  debtLeft = 0,
): GameCareerSettlement {
  const reputationBefore = Math.max(0, Math.round(profile.reputation))
  const levelBefore = careerLevelFor(reputationBefore)
  const duration = Math.max(1, contract.durationDays)
  const worked = Math.max(0, Math.min(duration, daysUsed))

  const salaryPaid = outcome === 'SUCCESS' || outcome === 'FAILED'
    ? contract.salary
    : Math.round(contract.salary * worked / duration)
  const primeEarned = outcome === 'SUCCESS'
    ? Math.round(contract.primeMax * (CAREER_PRIME_BY_STARS[Math.max(0, Math.min(3, stars))] ?? 0))
    : 0
  // La dette laissée à la ville pèse sur le bilan : prime et réputation gagnée.
  const debt = Math.max(0, Math.round(debtLeft))
  const debtShare = debt / Math.max(1, contract.startingCapital)
  const primeCut = Math.min(primeEarned, Math.round(primeEarned * Math.min(1, debtShare * CAREER_DEBT_PRIME_CUT)))
  const primePaid = primeEarned - primeCut

  let failStreak = outcome === 'SUCCESS' ? 0 : Math.max(0, Math.floor(profile.failStreak)) + 1
  let reputationAfter: number
  let dismissed = false
  let reputationCut = 0
  if (outcome === 'SUCCESS') {
    const gain = careerReputationGain(contract, stars, score)
    reputationCut = Math.round(gain * Math.min(CAREER_DEBT_REPUTATION_CUT_MAX, debtShare * CAREER_DEBT_REPUTATION_CUT))
    reputationAfter = reputationBefore + gain - reputationCut
  }
  else {
    // Un échec seul ne fait pas perdre de grade : la réputation s'arrête au seuil du niveau.
    reputationAfter = Math.max(careerLevelFloor(levelBefore), reputationBefore - careerReputationLoss(contract, outcome))
    if (failStreak >= CAREER_DISMISSAL_STREAK) {
      dismissed = true
      failStreak = 0
      reputationAfter = careerLevelFloor(Math.max(0, levelBefore - 1))
    }
  }
  const levelAfter = careerLevelFor(reputationAfter)
  return {
    outcome,
    salaryPaid,
    primePaid,
    reputationBefore,
    reputationAfter,
    reputationDelta: reputationAfter - reputationBefore,
    gradeBefore: careerGradeIndexOfLevel(levelBefore),
    gradeAfter: careerGradeIndexOfLevel(levelAfter),
    echelonBefore: careerEchelonOfLevel(levelBefore),
    echelonAfter: careerEchelonOfLevel(levelAfter),
    failStreakAfter: failStreak,
    warning: !dismissed && failStreak === CAREER_DISMISSAL_STREAK - 1,
    dismissed,
    promoted: levelAfter > levelBefore,
    debtLeft: debt,
    debtPrimeCut: primeCut,
    debtReputationCut: reputationCut,
  }
}

export function careerContractSummary(contract: GameCareerContract): GameCareerContractSummary {
  return {
    id: contract.id,
    kind: contract.kind,
    milestoneId: contract.milestoneId ?? null,
    tier: contract.tier,
    theme: contract.theme,
    cityId: contract.cityId,
    cityName: contract.world.cityName,
    countryCode: contract.world.countryCode,
    durationDays: contract.durationDays,
  }
}

function historyId(prefix: string, contractId: string) {
  return `${prefix}:${contractId}`
}

/** Le contrat a-t-il déjà été réglé dans ce parcours ? */
export function isCareerContractSettled(profile: GameCareerProfile, contractId: string) {
  return profile.history.some(entry => entry.kind === 'CONTRACT' && entry.contract?.id === contractId)
}

/**
 * Applique la fin d'un contrat au personnage. Sans effet si elle est déjà
 * inscrite au parcours : la fonction peut être rappelée sans risque.
 */
export function applyCareerSettlement(
  profile: GameCareerProfile,
  contract: GameCareerContract,
  settlement: GameCareerSettlement,
  details: { stars: number; score: number; daysUsed: number; finishedAt: string; finishedOn?: string | null },
): boolean {
  if (isCareerContractSettled(profile, contract.id)) return false
  const at = details.finishedAt || new Date().toISOString()
  // Le temps du jeu avance jusqu'à la fin du contrat ; il ne recule jamais.
  if (details.finishedOn && isCareerDate(details.finishedOn) && careerDaysBetween(profile.calendarDate, details.finishedOn) > 0) profile.calendarDate = details.finishedOn
  const gameDate = profile.calendarDate
  const summary = careerContractSummary(contract)
  const levelAfter = careerLevelFor(settlement.reputationAfter)
  const entries: GameCareerHistoryEntry[] = [{
    id: historyId('contract', contract.id),
    kind: 'CONTRACT',
    at,
    gameDate,
    gradeIndex: settlement.gradeBefore,
    echelon: settlement.echelonBefore,
    contract: summary,
    outcome: settlement.outcome,
    stars: settlement.outcome === 'SUCCESS' ? details.stars : 0,
    score: details.score,
    salaryPaid: settlement.salaryPaid,
    primePaid: settlement.primePaid,
    reputationDelta: settlement.reputationDelta,
    daysUsed: details.daysUsed,
  }]
  if (settlement.promoted) {
    entries.push({ id: historyId('promotion', contract.id), kind: 'PROMOTION', at, gameDate, gradeIndex: careerGradeIndexOfLevel(levelAfter), echelon: careerEchelonOfLevel(levelAfter), contract: summary })
  }
  if (settlement.warning) {
    entries.push({ id: historyId('warning', contract.id), kind: 'WARNING', at, gameDate, gradeIndex: settlement.gradeAfter, echelon: settlement.echelonAfter, contract: summary })
  }
  if (settlement.dismissed) {
    entries.push({ id: historyId('dismissal', contract.id), kind: 'DISMISSAL', at, gameDate, gradeIndex: careerGradeIndexOfLevel(levelAfter), echelon: careerEchelonOfLevel(levelAfter), contract: summary })
  }

  profile.history = [...entries.reverse(), ...profile.history].slice(0, CAREER_HISTORY_LIMIT)
  profile.reputation = settlement.reputationAfter
  profile.failStreak = settlement.failStreakAfter
  profile.earnings = Math.max(0, Math.round(profile.earnings + settlement.salaryPaid + settlement.primePaid))
  if (contract.milestoneId && settlement.outcome === 'SUCCESS' && !profile.milestonesDone.includes(contract.milestoneId)) {
    profile.milestonesDone = [...profile.milestonesDone, contract.milestoneId]
  }
  profile.recentCityIds = [contract.cityId, ...profile.recentCityIds.filter(id => id !== contract.cityId)].slice(0, 4)
  if (profile.active?.contract.id === contract.id) profile.active = null
  // Nouveau tirage de propositions après chaque contrat.
  profile.offerRound += 1
  profile.offers = []
  profile.refreshesLeft = CAREER_REFRESHES_PER_ROUND
  profile.applicationsLeft = CAREER_APPLICATIONS_PER_ROUND
  profile.updatedAt = new Date().toISOString()
  notifySettlement(profile, contract, settlement, details.stars, at, gameDate, levelAfter)
  return true
}

function notifySettlement(profile: GameCareerProfile, contract: GameCareerContract, settlement: GameCareerSettlement, stars: number, at: string, gameDate: string, levelAfter: number) {
  const city = contract.world.cityName
  const delta = settlement.reputationDelta
  const reputationLine = delta === 0 ? 'Réputation inchangée.' : `Réputation : ${delta > 0 ? '+' : '−'}${formatGameNumber(Math.abs(delta))}.`
  const id = (kind: string) => `${kind}:${contract.id}`
  // Ajoutés du moins important au plus important : le résultat arrive en tête.
  pushCareerNotification(profile, {
    id: `offers:${profile.offerRound}`, kind: 'OFFERS', at, gameDate, tone: 'neutral',
    title: 'Nouvelles propositions',
    lines: ['Cinq nouveaux contrats vous attendent dans Propositions.', 'Vous pouvez de nouveau proposer vos services à deux villes.'],
  })
  if (settlement.dismissed) {
    pushCareerNotification(profile, {
      id: id('dismissal'), kind: 'DISMISSAL', at, gameDate, tone: 'bad', contractId: contract.id,
      title: 'Licenciement',
      lines: ['Trois échecs d’affilée : vous redescendez d’un grade.'],
    })
  }
  if (settlement.warning) {
    pushCareerNotification(profile, {
      id: id('warning'), kind: 'WARNING', at, gameDate, tone: 'bad', contractId: contract.id,
      title: 'Avertissement',
      lines: ['Un troisième échec d’affilée entraînerait un licenciement.'],
    })
  }
  if (settlement.promoted) {
    pushCareerNotification(profile, {
      id: id('promotion'), kind: 'PROMOTION', at, gameDate, tone: 'good', contractId: contract.id,
      title: `Promotion : ${careerLevelTitle(levelAfter, profile.identity.civility)}`,
      lines: [`Vous accédez aux contrats de niveau ${careerMaxTier(careerGradeIndexOfLevel(levelAfter))}.`],
    })
  }
  if (settlement.outcome === 'SUCCESS') {
    pushCareerNotification(profile, {
      id: id('result'), kind: 'RESULT', at, gameDate, tone: 'good', contractId: contract.id,
      title: `Contrat rempli · ${city}`,
      lines: [
        stars === 1 ? '1 étoile sur 3.' : `${stars} étoiles sur 3.`,
        `Salaire : ${formatGameCurrencyCompact(settlement.salaryPaid)} · prime : ${formatGameCurrencyCompact(settlement.primePaid)}.`,
        reputationLine,
      ],
    })
  }
  else {
    const title = settlement.outcome === 'RESIGNED' ? `Contrat résilié · ${city}` : settlement.outcome === 'BANKRUPT' ? `Faillite du réseau · ${city}` : `Contrat abandonné · ${city}`
    pushCareerNotification(profile, {
      id: id('result'), kind: 'RESULT', at, gameDate, tone: 'bad', contractId: contract.id,
      title,
      lines: [
        settlement.outcome === 'FAILED' ? 'Objectifs manqués : le contrat compte comme un échec.' : 'Le contrat compte comme un échec.',
        `Salaire : ${formatGameCurrencyCompact(settlement.salaryPaid)}.`,
        reputationLine,
      ],
    })
  }
}

/* ---------- Statistiques du parcours ---------- */

export interface CareerStats {
  signed: number
  succeeded: number
  failed: number
  resigned: number
  bankrupt: number
  stars: number
  bestScore: number
  cities: number
  countries: number
  successRate: number
  promotions: number
  dismissals: number
}

export function careerStats(profile: GameCareerProfile): CareerStats {
  const contracts = profile.history.filter(entry => entry.kind === 'CONTRACT')
  const succeeded = contracts.filter(entry => entry.outcome === 'SUCCESS').length
  return {
    signed: contracts.length + (profile.active ? 1 : 0),
    succeeded,
    failed: contracts.filter(entry => entry.outcome === 'FAILED').length,
    resigned: contracts.filter(entry => entry.outcome === 'RESIGNED').length,
    bankrupt: contracts.filter(entry => entry.outcome === 'BANKRUPT').length,
    stars: contracts.reduce((sum, entry) => sum + (entry.stars ?? 0), 0),
    bestScore: contracts.reduce((best, entry) => Math.max(best, entry.score ?? 0), 0),
    cities: new Set(contracts.map(entry => entry.contract?.cityId).filter(Boolean)).size,
    countries: new Set(contracts.map(entry => entry.contract?.countryCode).filter(Boolean)).size,
    successRate: contracts.length ? succeeded / contracts.length : 0,
    promotions: profile.history.filter(entry => entry.kind === 'PROMOTION').length,
    dismissals: profile.history.filter(entry => entry.kind === 'DISMISSAL').length,
  }
}

/** Réputation après chaque contrat, du plus ancien au plus récent (courbe du parcours). */
export function careerReputationSeries(profile: GameCareerProfile) {
  const contracts = profile.history.filter(entry => entry.kind === 'CONTRACT').slice().reverse()
  const points: Array<{ index: number; reputation: number; entry: GameCareerHistoryEntry | null }> = []
  let reputation = Math.max(0, Math.round(profile.reputation)) - contracts.reduce((sum, entry) => sum + (entry.reputationDelta ?? 0), 0)
  points.push({ index: 0, reputation: Math.max(0, reputation), entry: null })
  contracts.forEach((entry, index) => {
    reputation += entry.reputationDelta ?? 0
    points.push({ index: index + 1, reputation: Math.max(0, reputation), entry })
  })
  return points
}

export const CAREER_BOARD_SIZE = CAREER_OFFER_COUNT
