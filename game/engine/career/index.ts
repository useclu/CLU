/**
 * Mode carrière — le contrat en cours dans la partie : objectifs mesurés sur
 * la sauvegarde, étoiles, score, fin de contrat et règlement.
 *
 * Tout est calculé depuis la sauvegarde : le dernier bilan de journée pour les
 * voyageurs et la qualité, le réseau pour les lignes, missions et correspondances.
 */
import { lineUsesTracks } from '../infrastructure/tracks'
import { lineSupportsMissions, missionGroups } from '../missions'
import { isOperationalLine } from '../network'
import { getLineAllStations } from '../network/geometry'
import { buildStationInterchangeIndex } from '../stations'
import { CAREER_CREDIT_SHARE, CAREER_MAX_RETRIES, careerPassengerTarget, CAREER_DIFFICULTIES } from '../../config/career'
import { careerDateOfSimulationDay } from './calendar'
import { careerPotentialFor, clampObjectiveToPotential } from './offers'
import { computeCareerSettlement } from './progression'
import { cloneCareerProfile, normalizeCareerContract, normalizeCareerProfile } from './profile'
import type {
  GameCareerContract,
  GameCareerObjective,
  GameCareerObjectiveResult,
  GameCareerOutcome,
  GameCareerProfile,
  GameCareerResult,
  GameCareerRuntime,
} from '../../types/career'
import type { GameSave } from '../../types/game'
import type { GameMunicipality } from '../../types/territory'

export * from './progression'
export * from './offers'
export * from './profile'
export * from './text'
export * from './world'
export * from './potential'
export * from './applications'
export * from './calendar'


export function createCareerRuntime(contract: GameCareerContract, profile: GameCareerProfile, startDay = 1, attempt = 1): GameCareerRuntime {
  return {
    version: 2,
    profileId: profile.id,
    contract,
    profileSnapshot: cloneCareerProfile(profile),
    startDay,
    endDay: startDay + contract.durationDays,
    attempt: Math.max(1, Math.min(1 + CAREER_MAX_RETRIES, Math.floor(attempt))),
    status: 'ACTIVE',
    briefSeen: false,
    freePlay: false,
    announced: [],
    result: null,
  }
}

export function normalizeCareerRuntime(value: unknown): GameCareerRuntime | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as Partial<GameCareerRuntime>
  // Les chapitres de l'ancienne carrière (version 1) redeviennent des parties libres.
  if (raw.version !== 2) return null
  const contract = normalizeCareerContract(raw.contract)
  const profileSnapshot = normalizeCareerProfile(raw.profileSnapshot)
  if (!contract || !profileSnapshot || typeof raw.profileId !== 'string') return null
  const startDay = Number.isFinite(Number(raw.startDay)) ? Math.max(1, Math.floor(Number(raw.startDay))) : 1
  const status = raw.status === 'PASSED' || raw.status === 'FAILED' || raw.status === 'RESIGNED' ? raw.status : 'ACTIVE'
  return {
    version: 2,
    profileId: raw.profileId.slice(0, 40),
    contract,
    profileSnapshot,
    startDay,
    endDay: startDay + contract.durationDays,
    attempt: Math.max(1, Math.min(1 + CAREER_MAX_RETRIES, Math.floor(Number(raw.attempt) || 1))),
    status,
    briefSeen: raw.briefSeen === true,
    freePlay: raw.freePlay === true,
    announced: Array.isArray(raw.announced)
      ? raw.announced.filter(item => item && typeof item.id === 'string' && Number.isFinite(Number(item.day))).map(item => ({ id: item.id, day: Math.floor(Number(item.day)) })).slice(0, 20)
      : [],
    result: status !== 'ACTIVE' && raw.result && typeof raw.result === 'object' && raw.result.settlement ? raw.result as GameCareerResult : null,
    ...(Number.isFinite(Number(raw.clockDayProgress)) ? { clockDayProgress: Math.max(0, Math.min(1, Number(raw.clockDayProgress))) } : {}),
  }
}

/* ---------- Mesures ---------- */

function latestReport(save: GameSave) {
  return save.data.simulation.history.at(-1) ?? null
}

/** Gares où l'on change de ligne : une gare partagée ou deux arrêts reliés à pied comptent une fois. */
export function careerInterchangeCount(save: GameSave) {
  const network = save.data.network
  const index = buildStationInterchangeIndex(network)
  const parent = new Map<string, string>()
  const find = (key: string): string => {
    let root = key
    while (parent.get(root) && parent.get(root) !== root) root = parent.get(root)!
    parent.set(key, root)
    return root
  }
  const union = (a: string, b: string) => {
    const ra = find(a)
    const rb = find(b)
    if (ra !== rb) parent.set(ra, rb)
  }
  const physical = (lineId: string, stationId: string) => {
    const line = network.lines.find(item => item.id === lineId)
    const station = line ? getLineAllStations(line).find(item => item.id === stationId) : null
    return station?.sharedStationId ?? `${lineId}:${stationId}`
  }
  const interchange = new Set<string>()
  for (const line of network.lines.filter(isOperationalLine)) {
    for (const station of getLineAllStations(line)) {
      if ((index.get(`${line.id}\u0000${station.id}`) ?? 0) <= 0) continue
      const key = station.sharedStationId ?? `${line.id}:${station.id}`
      interchange.add(key)
      if (!parent.has(key)) parent.set(key, key)
    }
  }
  for (const transfer of network.walkingTransfers ?? []) {
    const a = physical(transfer.fromLineId, transfer.fromStationId)
    const b = physical(transfer.toLineId, transfer.toStationId)
    if (interchange.has(a) && interchange.has(b)) union(a, b)
  }
  return new Set([...interchange].map(find)).size
}

/** Lignes RER / train dont au moins deux missions en service ont des arrêts différents. */
export function careerMissionLineCount(save: GameSave) {
  return save.data.network.lines.filter(line => {
    if (!isOperationalLine(line) || !lineSupportsMissions(line) || line.schedule?.mode !== 'TIMETABLE') return false
    const patterns = new Set(missionGroups(line).filter(group => group.enabled).map(group => group.stopStationIds.join('>')))
    return patterns.size >= 2
  }).length
}

/** Charge maximale des voies en pointe, en %. −1 : aucune ligne ferroviaire en service. */
export function careerMaxTrackLoad(save: GameSave) {
  const railLineIds = new Set(save.data.network.lines.filter(line => isOperationalLine(line) && lineUsesTracks(line)).map(line => line.id))
  if (!railLineIds.size) return -1
  const lines = latestReport(save)?.lines.filter(line => railLineIds.has(line.lineId)) ?? []
  return Math.round(Math.max(0, ...lines.map(line => (line.trackLoadRatio ?? 0) * 100)))
}

export function careerMetricValue(save: GameSave, objective: GameCareerObjective): number {
  const report = latestReport(save)
  const lines = save.data.network.lines.filter(isOperationalLine)
  switch (objective.metric) {
    case 'OPERATIONAL_LINES': return lines.length
    case 'MODE_LINES': return lines.filter(line => !objective.modes?.length || objective.modes.includes(line.mode)).length
    case 'STATIONS': return new Set(lines.flatMap(line => getLineAllStations(line).map(station => station.sharedStationId ?? `${line.id}:${station.id}`))).size
    case 'DAILY_PASSENGERS': return Math.round(report?.passengers ?? 0)
    case 'MUNICIPALITIES_SERVED': return Math.round(report?.municipalitiesServed ?? 0)
    case 'SERVICE_QUALITY': return Math.round(report?.serviceQualityScore ?? 0)
    case 'NETWORK_MORALE': return Math.round(report?.networkMoraleScore ?? 0)
    case 'DEMAND_SATISFACTION': return report ? Math.round((report.demandSatisfactionRate ?? 0) * 100) : 0
    case 'MIN_LINE_REGULARITY': return report?.lines.length ? Math.round(Math.min(...report.lines.map(line => line.regularityScore ?? 100))) : 0
    case 'INTERCHANGES': return careerInterchangeCount(save)
    case 'MISSION_LINES': return careerMissionLineCount(save)
    case 'MAX_TRACK_LOAD': return careerMaxTrackLoad(save)
    case 'DAILY_RESULT': return Math.round(report?.netResult ?? 0)
    // La dette compte emprunts et découvert : emprunter puis rembourser avant la fin reste possible.
    case 'MAX_DEBT': return careerDebtLeft(save)
  }
}

function objectiveMet(objective: GameCareerObjective, value: number, hasReport: boolean) {
  // Les mesures du bilan de journée n'existent qu'après une première journée.
  const needsReport = !['OPERATIONAL_LINES', 'MODE_LINES', 'STATIONS', 'INTERCHANGES', 'MISSION_LINES', 'MAX_DEBT'].includes(objective.metric)
  if (needsReport && !hasReport) return false
  if (objective.metric === 'MAX_TRACK_LOAD' && value < 0) return false
  return objective.direction === 'AT_MOST' ? value <= objective.target : value >= objective.target
}

function objectiveProgress(objective: GameCareerObjective, value: number, met: boolean) {
  if (met) return 1
  if (objective.direction === 'AT_MOST') {
    if (objective.metric === 'MAX_TRACK_LOAD' && value < 0) return 0
    return value <= 0 ? 1 : Math.max(0, Math.min(1, objective.target / value))
  }
  return objective.target > 0 ? Math.max(0, Math.min(1, value / objective.target)) : 1
}

export function evaluateCareerObjectives(save: GameSave, contract = save.data.career?.contract ?? null): GameCareerObjectiveResult[] {
  if (!contract) return []
  const hasReport = Boolean(latestReport(save))
  return contract.objectives.map(objective => {
    const value = careerMetricValue(save, objective)
    const met = objectiveMet(objective, value, hasReport)
    return { ...objective, value, met, progress: objectiveProgress(objective, value, met) }
  })
}

export function careerMainObjectivesMet(results: GameCareerObjectiveResult[]) {
  const main = results.filter(item => !item.bonus)
  return main.length > 0 && main.every(item => item.met)
}

export function careerStars(results: GameCareerObjectiveResult[]): 0 | 1 | 2 | 3 {
  if (!careerMainObjectivesMet(results)) return 0
  const bonus = results.filter(item => item.bonus)
  const met = bonus.filter(item => item.met).length
  if (!bonus.length || met === bonus.length) return 3
  return met > 0 ? 2 : 1
}

/* ---------- Jours ---------- */

export function careerDayInfo(runtime: GameCareerRuntime, simulationDay: number) {
  const total = Math.max(1, runtime.contract.durationDays)
  const elapsed = Math.max(0, Math.min(total, simulationDay - runtime.startDay))
  return {
    /** Jour du contrat, de 1 à la durée. */
    day: Math.min(total, elapsed + 1),
    total,
    /** Journées encore à jouer avant la fin du contrat. */
    left: Math.max(0, runtime.endDay - simulationDay),
  }
}

/* ---------- Argent du contrat ---------- */

/** Plafond d'emprunt garanti par la ville pour ce contrat. */
export function careerCreditCap(contract: Pick<GameCareerContract, 'startingCapital' | 'difficulty'>) {
  const share = CAREER_CREDIT_SHARE[contract.difficulty ?? 'STANDARD'] ?? CAREER_CREDIT_SHARE.STANDARD
  return Math.round(Math.max(0, contract.startingCapital) * share / 1_000_000) * 1_000_000
}

/** Dette laissée à la ville : capital emprunté restant, plus le découvert éventuel. */
export function careerDebtLeft(save: GameSave) {
  const economy = save.data.economy
  if (economy.unlimitedMoney) return 0
  return Math.max(0, Math.round(Number(economy.debtPrincipal) || 0)) + Math.max(0, Math.round(-(Number(economy.balance) || 0)))
}

/* ---------- Fin de contrat ---------- */

export type CareerFinishReason = GameCareerResult['reason']

export function buildCareerResult(save: GameSave, reason: CareerFinishReason, now = new Date()): GameCareerResult {
  const runtime = save.data.career
  if (!runtime) throw new Error('Cette partie n’est pas un contrat de carrière.')
  const contract = runtime.contract
  const objectives = evaluateCareerObjectives(save, contract)
  const forfeited = reason === 'RESIGNED' || reason === 'BANKRUPT' || reason === 'RESTART'
  const stars = forfeited ? 0 : careerStars(objectives)
  const passed = stars > 0
  const main = objectives.filter(item => !item.bonus)
  const bonus = objectives.filter(item => item.bonus)
  const mean = (items: GameCareerObjectiveResult[]) => items.length ? items.reduce((sum, item) => sum + item.progress, 0) / items.length : 1
  const day = Math.max(1, Math.floor(save.data.simulationDay || 1))
  const daysUsed = Math.max(1, Math.min(contract.durationDays, day - runtime.startDay))
  const daysLeft = Math.max(0, contract.durationDays - daysUsed)
  const score = Math.max(0, Math.min(1000, Math.round(mean(main) * 600 + mean(bonus) * 250 + (passed ? daysLeft / contract.durationDays * 150 : 0))))
  // Recommencer : la tentative en cours compte comme manquée, rien n'est inscrit au parcours.
  const outcome: GameCareerOutcome = reason === 'RESIGNED' ? 'RESIGNED' : reason === 'BANKRUPT' ? 'BANKRUPT' : passed ? 'SUCCESS' : 'FAILED'
  // Objectifs manqués ou faillite : on peut retenter le contrat avant que l'échec compte.
  const retriesLeft = Math.max(0, CAREER_MAX_RETRIES - (Math.max(1, runtime.attempt ?? 1) - 1))
  const retryable = outcome === 'FAILED' || outcome === 'BANKRUPT'
  return {
    status: reason === 'RESIGNED' ? 'RESIGNED' : passed ? 'PASSED' : 'FAILED',
    reason,
    stars,
    score,
    finishedDay: day,
    daysUsed,
    early: reason === 'EARLY',
    objectives,
    finishedAt: now.toISOString(),
    finishedOn: careerDateOfSimulationDay(save.data.calendarStartDate, day),
    settlement: computeCareerSettlement(runtime.profileSnapshot, contract, outcome, stars, score, daysUsed, careerDebtLeft(save)),
    decision: retryable && retriesLeft > 0 ? 'PENDING' : null,
    retriesLeft: retryable ? retriesLeft : 0,
  }
}

/** Tentatives encore possibles après celle en cours (recommencer ou réessayer). */
export function careerRetriesLeft(runtime: Pick<GameCareerRuntime, 'attempt'> | null | undefined) {
  return Math.max(0, CAREER_MAX_RETRIES - (Math.max(1, runtime?.attempt ?? 1) - 1))
}

/** Le contrat est terminé mais le personnage doit encore choisir : réessayer ou abandonner. */
export function careerResultAwaitsDecision(result: GameCareerResult | null | undefined) {
  return Boolean(result && result.decision === 'PENDING')
}

/** Le résultat peut être inscrit au parcours (succès, résiliation, abandon choisi). */
export function careerResultIsFinal(result: GameCareerResult | null | undefined) {
  return Boolean(result && result.decision !== 'PENDING' && result.decision !== 'RETRY')
}

/**
 * Prise de poste : l'étude de terrain refait le calcul sur les vraies
 * localités lues pour la ville. Si le potentiel réel est plus faible que
 * l'estimation du contrat, l'objectif de voyageurs est revu à la baisse
 * (jamais à la hausse) et le contrat le dit.
 */
export function refineCareerContract(contract: GameCareerContract, municipalities: GameMunicipality[]): GameCareerContract {
  if (!municipalities.length || contract.potential?.refined) return contract
  const refined = { ...careerPotentialFor(contract, municipalities), refined: true as const }
  const previous = contract.potential?.passengers ?? 0
  const next: GameCareerContract = { ...contract, potential: refined, objectives: contract.objectives.map(objective => ({ ...objective, ...(objective.modes ? { modes: objective.modes.slice() } : {}) })) }
  const share = CAREER_DIFFICULTIES[contract.difficulty ?? 'STANDARD'].target
  next.objectives = next.objectives.map((objective) => {
    if (objective.metric !== 'DAILY_PASSENGERS') return clampObjectiveToPotential(objective, refined)
    // Garde la même exigence relative, mais sur le potentiel réel.
    const relative = previous > 0 ? objective.target / previous : share
    const target = careerPassengerTarget(refined.passengers * Math.min(0.85, relative))
    if (target < objective.target) {
      next.revisedFrom = next.revisedFrom ?? objective.target
      return { ...objective, target }
    }
    return objective
  })
  return next
}

export function finalizeCareerContract(save: GameSave, reason: CareerFinishReason, now = new Date()) {
  const runtime = save.data.career
  if (!runtime || runtime.status !== 'ACTIVE') return runtime?.result ?? null
  const result = buildCareerResult(save, reason, now)
  runtime.status = result.status
  runtime.result = result
  return result
}

/**
 * Appelé à la fin de chaque journée simulée. Renvoie les objectifs atteints
 * pour la première fois, et le résultat si le contrat vient de se terminer.
 */
export function processCareerDay(save: GameSave, now = new Date()) {
  const runtime = save.data.career
  if (!runtime || runtime.status !== 'ACTIVE') return { newlyMet: [] as GameCareerObjectiveResult[], result: null }
  const results = evaluateCareerObjectives(save)
  const known = new Set(runtime.announced.map(item => item.id))
  const newlyMet = results.filter(item => item.met && !known.has(item.id))
  runtime.announced = [...runtime.announced, ...newlyMet.map(item => ({ id: item.id, day: save.data.simulationDay }))]
  const result = save.data.simulationDay >= runtime.endDay ? finalizeCareerContract(save, 'DEADLINE', now) : null
  return { newlyMet, result }
}
