/**
 * Mode carrière — création, lecture défensive et export du personnage.
 */
import {
  CAREER_APPLICATIONS_PER_ROUND,
  CAREER_AVATAR_HUES,
  CAREER_CITIES,
  CAREER_EXPORT_FORMAT,
  CAREER_HISTORY_LIMIT,
  CAREER_MILESTONES,
  CAREER_NOTIFICATION_LIMIT,
  CAREER_REFRESHES_PER_ROUND,
  CAREER_THEMES,
} from '../../config/career'
import { careerTodayDate, isCareerDate } from './calendar'
import type {
  GameCareerApplication,
  GameCareerApplicationReason,
  GameCareerBackground,
  GameCareerCivility,
  GameCareerContract,
  GameCareerNotification,
  GameCareerPotential,
  GameCareerHistoryEntry,
  GameCareerIdentity,
  GameCareerMilestoneId,
  GameCareerObjective,
  GameCareerProfile,
  GameCareerSignature,
  GameCareerTier,
} from '../../types/career'
import type { GameTransportMode } from '../../types/network'

const CIVILITIES: GameCareerCivility[] = ['F', 'M', 'X']
const BACKGROUNDS: GameCareerBackground[] = ['ENGINEER', 'PLANNER', 'ECONOMIST', 'DRIVER']
const MILESTONE_IDS = CAREER_MILESTONES.map(item => item.id)
const THEME_IDS = CAREER_THEMES.map(item => item.id)
const MODES: GameTransportMode[] = ['METRO', 'TRAM', 'RER', 'TRAIN', 'TER', 'TGV', 'CAR', 'BUS', 'BRT', 'CABLE', 'FERRY']
const METRICS = ['OPERATIONAL_LINES', 'MODE_LINES', 'STATIONS', 'DAILY_PASSENGERS', 'MUNICIPALITIES_SERVED', 'SERVICE_QUALITY', 'NETWORK_MORALE', 'DEMAND_SATISFACTION', 'MIN_LINE_REGULARITY', 'INTERCHANGES', 'MISSION_LINES', 'MAX_TRACK_LOAD', 'DAILY_RESULT', 'MAX_DEBT']

const isRecord = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === 'object' && !Array.isArray(value)
const text = (value: unknown, max = 80) => typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : ''
const finite = (value: unknown, fallback = 0) => Number.isFinite(Number(value)) ? Number(value) : fallback
const isoOr = (value: unknown, fallback: string) => typeof value === 'string' && !Number.isNaN(new Date(value).getTime()) ? value : fallback

export function createCareerId() {
  const random = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID().replace(/-/g, '')
    : `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`
  return random.slice(0, 24)
}

export function careerNameIsValid(value: string) {
  const name = text(value, 40)
  return name.length >= 1 && /\p{L}/u.test(name)
}

export function normalizeCareerSignature(value: unknown): GameCareerSignature | null {
  if (!isRecord(value)) return null
  const d = typeof value.d === 'string' ? value.d.slice(0, 60_000) : ''
  // Un tracé ne contient que des commandes et des nombres.
  if (!d || !/^[MLQCZmlqcz0-9.,\s-]+$/.test(d)) return null
  return { d, width: Math.max(1, Math.min(2000, finite(value.width, 400))), height: Math.max(1, Math.min(1000, finite(value.height, 140))) }
}

export function normalizeCareerIdentity(value: unknown): GameCareerIdentity | null {
  if (!isRecord(value)) return null
  const firstName = text(value.firstName, 40)
  const lastName = text(value.lastName, 40)
  if (!careerNameIsValid(firstName) || !careerNameIsValid(lastName)) return null
  const nationality = text(value.nationality, 2).toUpperCase()
  return {
    civility: CIVILITIES.includes(value.civility as GameCareerCivility) ? value.civility as GameCareerCivility : 'X',
    firstName,
    lastName,
    nationality: /^[A-Z]{2}$/.test(nationality) ? nationality : 'FR',
    background: BACKGROUNDS.includes(value.background as GameCareerBackground) ? value.background as GameCareerBackground : 'PLANNER',
    signature: normalizeCareerSignature(value.signature),
    hue: Math.max(0, Math.min(359, Math.round(finite(value.hue, CAREER_AVATAR_HUES[0])))),
  }
}

function normalizeObjective(value: unknown): GameCareerObjective | null {
  if (!isRecord(value) || typeof value.id !== 'string' || !METRICS.includes(String(value.metric))) return null
  const objective: GameCareerObjective = {
    id: value.id.slice(0, 24),
    metric: value.metric as GameCareerObjective['metric'],
    direction: value.direction === 'AT_MOST' ? 'AT_MOST' : 'AT_LEAST',
    target: finite(value.target),
  }
  if (Array.isArray(value.modes)) {
    const modes = value.modes.filter(mode => MODES.includes(mode as GameTransportMode)) as GameTransportMode[]
    if (modes.length) objective.modes = modes
  }
  if (value.bonus === true) objective.bonus = true
  return objective
}

function normalizePotential(value: unknown): GameCareerPotential | null {
  if (!isRecord(value) || value.version !== 1) return null
  const lines = Array.isArray(value.lines)
    ? value.lines.filter(isRecord).filter(line => MODES.includes(line.mode as GameTransportMode)).slice(0, 12).map(line => ({
        mode: line.mode as GameTransportMode,
        stations: Math.max(0, Math.round(finite(line.stations))),
        lengthKm: Math.max(0, Math.round(finite(line.lengthKm) * 10) / 10),
        cost: Math.max(0, Math.round(finite(line.cost))),
        passengers: Math.max(0, Math.round(finite(line.passengers))),
        through: Array.isArray(line.through) ? line.through.map(item => text(item, 80)).filter(Boolean).slice(0, 4) : [],
      }))
    : []
  return {
    version: 1,
    passengers: Math.max(0, Math.round(finite(value.passengers))),
    stations: Math.max(0, Math.round(finite(value.stations))),
    municipalities: Math.max(0, Math.round(finite(value.municipalities))),
    lines,
    budget: Math.max(0, Math.round(finite(value.budget))),
    spent: Math.max(0, Math.round(finite(value.spent))),
    population: Math.max(0, Math.round(finite(value.population))),
    populationServed: Math.max(0, Math.round(finite(value.populationServed))),
    ...(value.refined === true ? { refined: true } : {}),
  }
}

export function normalizeCareerContract(value: unknown): GameCareerContract | null {
  if (!isRecord(value) || typeof value.id !== 'string' || !isRecord(value.world)) return null
  const world = value.world
  const latitude = finite(world.latitude, Number.NaN)
  const longitude = finite(world.longitude, Number.NaN)
  if (!text(world.cityName) || !/^[A-Z]{2}$/.test(text(world.countryCode, 2)) || !Number.isFinite(latitude) || !Number.isFinite(longitude)) return null
  const theme = THEME_IDS.includes(value.theme as never) ? value.theme as GameCareerContract['theme'] : null
  if (!theme) return null
  const objectives = Array.isArray(value.objectives) ? value.objectives.map(normalizeObjective).filter((item): item is GameCareerObjective => Boolean(item)).slice(0, 8) : []
  if (!objectives.some(item => !item.bonus)) return null
  const allowedModes = Array.isArray(value.allowedModes) ? value.allowedModes.filter(mode => MODES.includes(mode as GameTransportMode)) as GameTransportMode[] : []
  const milestoneId = MILESTONE_IDS.includes(value.milestoneId as GameCareerMilestoneId) ? value.milestoneId as GameCareerMilestoneId : null
  const tier = Math.max(1, Math.min(6, Math.round(finite(value.tier, 1)))) as GameCareerTier
  return {
    version: 2,
    id: value.id.slice(0, 80),
    kind: value.kind === 'MILESTONE' && milestoneId ? 'MILESTONE' : 'GENERATED',
    milestoneId,
    tier,
    theme,
    cityId: text(value.cityId, 40) || 'unknown',
    world: {
      cityName: text(world.cityName, 120),
      countryName: text(world.countryName, 120),
      countryCode: text(world.countryCode, 2),
      adminName: text(world.adminName, 160) || null,
      longitude,
      latitude,
      radiusKm: Math.max(10, Math.min(100, Math.round(finite(world.radiusKm, 20)))),
      estimatedPopulation: Math.max(0, Math.round(finite(world.estimatedPopulation, 0))) || null,
      osmType: typeof world.osmType === 'string' ? world.osmType.slice(0, 24) : null,
      osmId: Number.isFinite(Number(world.osmId)) && Number(world.osmId) > 0 ? Math.floor(Number(world.osmId)) : null,
    },
    employer: ['CITY', 'METROPOLIS', 'AGGLOMERATION', 'REGION', 'AUTHORITY'].includes(String(value.employer)) ? value.employer as GameCareerContract['employer'] : 'CITY',
    durationDays: Math.max(5, Math.min(120, Math.round(finite(value.durationDays, 20)))),
    startingCapital: Math.max(100_000_000, Math.round(finite(value.startingCapital, 1_500_000_000))),
    economyProfile: ['GENEROUS', 'STANDARD', 'HARD'].includes(String(value.economyProfile)) ? value.economyProfile as GameCareerContract['economyProfile'] : 'STANDARD',
    eventFrequency: ['CALM', 'STANDARD', 'FREQUENT'].includes(String(value.eventFrequency)) ? value.eventFrequency as GameCareerContract['eventFrequency'] : 'STANDARD',
    allowedModes: allowedModes.length ? allowedModes : MODES.slice(),
    objectives,
    salary: Math.max(0, Math.round(finite(value.salary))),
    primeMax: Math.max(0, Math.round(finite(value.primeMax))),
    reputationBase: Math.max(1, Math.round(finite(value.reputationBase, 60))),
    requiredGradeIndex: Math.max(0, Math.min(6, Math.round(finite(value.requiredGradeIndex, tier - 1)))),
    briefVariant: Math.max(0, Math.min(4, Math.round(finite(value.briefVariant, 0)))),
    offeredAt: isoOr(value.offeredAt, new Date(0).toISOString()),
    difficulty: value.difficulty === 'EASY' || value.difficulty === 'HARD' ? value.difficulty : 'STANDARD',
    potential: normalizePotential(value.potential),
    source: value.source === 'APPLICATION' ? 'APPLICATION' : 'OFFER',
    revisedFrom: Number.isFinite(Number(value.revisedFrom)) && Number(value.revisedFrom) > 0 ? Math.round(Number(value.revisedFrom)) : null,
  }
}

const APPLICATION_REASONS: GameCareerApplicationReason[] = ['ACCEPTED', 'ACCEPTED_LOWER_PAY', 'ACCEPTED_TRIAL', 'NO_NEED', 'TOO_JUNIOR', 'BAD_MEMORY', 'NOT_SELECTED', 'ALREADY_OFFERED']

function normalizeApplication(value: unknown): GameCareerApplication | null {
  if (!isRecord(value) || typeof value.id !== 'string' || !CAREER_CITIES.some(city => city.id === value.cityId)) return null
  const reason = APPLICATION_REASONS.includes(value.reason as GameCareerApplicationReason) ? value.reason as GameCareerApplicationReason : 'NOT_SELECTED'
  return {
    id: value.id.slice(0, 80),
    cityId: String(value.cityId),
    cityName: text(value.cityName, 120),
    countryCode: text(value.countryCode, 2),
    theme: THEME_IDS.includes(value.theme as never) ? value.theme as GameCareerApplication['theme'] : null,
    round: Math.max(0, Math.round(finite(value.round))),
    sentAt: isoOr(value.sentAt, new Date(0).toISOString()),
    sentOn: isCareerDate(value.sentOn) ? value.sentOn : careerTodayDate(),
    accepted: value.accepted === true,
    reason,
    contractId: typeof value.contractId === 'string' ? value.contractId.slice(0, 80) : null,
  }
}

const NOTIFICATION_KINDS: GameCareerNotification['kind'][] = ['WELCOME', 'OFFERS', 'APPLICATION', 'RESULT', 'RETRY', 'PROMOTION', 'WARNING', 'DISMISSAL', 'REVISION']

function normalizeNotification(value: unknown): GameCareerNotification | null {
  if (!isRecord(value) || typeof value.id !== 'string' || !NOTIFICATION_KINDS.includes(value.kind as GameCareerNotification['kind'])) return null
  const title = text(value.title, 160)
  if (!title) return null
  return {
    id: value.id.slice(0, 80),
    kind: value.kind as GameCareerNotification['kind'],
    at: isoOr(value.at, new Date(0).toISOString()),
    gameDate: isCareerDate(value.gameDate) ? value.gameDate : careerTodayDate(),
    title,
    lines: Array.isArray(value.lines) ? value.lines.map(item => text(item, 240)).filter(Boolean).slice(0, 8) : [],
    read: value.read === true,
    tone: value.tone === 'good' || value.tone === 'bad' ? value.tone : 'neutral',
    contractId: typeof value.contractId === 'string' ? value.contractId.slice(0, 80) : null,
  }
}

function normalizeHistoryEntry(value: unknown): GameCareerHistoryEntry | null {
  if (!isRecord(value) || typeof value.id !== 'string') return null
  const kinds = ['START', 'SIGNED', 'CONTRACT', 'PROMOTION', 'WARNING', 'DISMISSAL']
  if (!kinds.includes(String(value.kind))) return null
  const entry: GameCareerHistoryEntry = {
    id: value.id.slice(0, 120),
    kind: value.kind as GameCareerHistoryEntry['kind'],
    at: isoOr(value.at, new Date(0).toISOString()),
    ...(isCareerDate(value.gameDate) ? { gameDate: value.gameDate } : {}),
    gradeIndex: Math.max(0, Math.min(6, Math.round(finite(value.gradeIndex)))),
    echelon: Math.max(1, Math.round(finite(value.echelon, 1))),
  }
  if (isRecord(value.contract)) {
    const contract = value.contract
    entry.contract = {
      id: text(contract.id, 80),
      kind: contract.kind === 'MILESTONE' ? 'MILESTONE' : 'GENERATED',
      milestoneId: MILESTONE_IDS.includes(contract.milestoneId as GameCareerMilestoneId) ? contract.milestoneId as GameCareerMilestoneId : null,
      tier: Math.max(1, Math.min(6, Math.round(finite(contract.tier, 1)))) as GameCareerTier,
      theme: THEME_IDS.includes(contract.theme as never) ? contract.theme as GameCareerContract['theme'] : 'BUS_NETWORK',
      cityId: text(contract.cityId, 40),
      cityName: text(contract.cityName, 120),
      countryCode: text(contract.countryCode, 2),
      durationDays: Math.max(1, Math.round(finite(contract.durationDays, 20))),
    }
  }
  if (['SUCCESS', 'FAILED', 'RESIGNED', 'BANKRUPT'].includes(String(value.outcome))) entry.outcome = value.outcome as GameCareerHistoryEntry['outcome']
  for (const key of ['stars', 'score', 'salaryPaid', 'primePaid', 'reputationDelta', 'daysUsed'] as const) {
    if (value[key] !== undefined && Number.isFinite(Number(value[key]))) entry[key] = Math.round(Number(value[key]))
  }
  return entry
}

export function createCareerProfile(identity: GameCareerIdentity, now = new Date()): GameCareerProfile {
  const iso = now.toISOString()
  const id = createCareerId()
  const calendarDate = careerTodayDate(now)
  return {
    version: 2,
    id,
    seed: createCareerId(),
    createdAt: iso,
    updatedAt: iso,
    identity,
    reputation: 0,
    failStreak: 0,
    offerRound: 0,
    offers: [],
    refreshesLeft: CAREER_REFRESHES_PER_ROUND,
    active: null,
    history: [{ id: `start:${id}`, kind: 'START', at: iso, gameDate: calendarDate, gradeIndex: 0, echelon: 1 }],
    earnings: 0,
    milestonesDone: [],
    recentCityIds: [],
    calendarDate,
    applications: [],
    applicationsLeft: CAREER_APPLICATIONS_PER_ROUND,
    notifications: [{
      id: `welcome:${id}`,
      kind: 'WELCOME',
      at: iso,
      gameDate: calendarDate,
      title: 'Bienvenue dans votre carrière',
      lines: [
        'Cinq propositions de contrat vous attendent.',
        'Vous pouvez aussi proposer vos services à la ville de votre choix : elle décidera si elle a besoin de vous.',
      ],
      read: false,
      tone: 'neutral',
      contractId: null,
    }],
  }
}

export function normalizeCareerProfile(value: unknown): GameCareerProfile | null {
  if (!isRecord(value) || value.version !== 2 || typeof value.id !== 'string' || typeof value.seed !== 'string') return null
  const identity = normalizeCareerIdentity(value.identity)
  if (!identity) return null
  const now = new Date().toISOString()
  const active = isRecord(value.active) ? normalizeCareerContract(value.active.contract) : null
  return {
    version: 2,
    id: value.id.slice(0, 40),
    seed: value.seed.slice(0, 40),
    createdAt: isoOr(value.createdAt, now),
    updatedAt: isoOr(value.updatedAt, now),
    identity,
    reputation: Math.max(0, Math.round(finite(value.reputation))),
    failStreak: Math.max(0, Math.min(10, Math.round(finite(value.failStreak)))),
    offerRound: Math.max(0, Math.round(finite(value.offerRound))),
    offers: Array.isArray(value.offers) ? value.offers.map(normalizeCareerContract).filter((item): item is GameCareerContract => Boolean(item)).slice(0, 10) : [],
    refreshesLeft: Math.max(0, Math.min(CAREER_REFRESHES_PER_ROUND, Math.round(finite(value.refreshesLeft, CAREER_REFRESHES_PER_ROUND)))),
    active: active && isRecord(value.active) && typeof value.active.saveId === 'string'
      ? { contract: active, saveId: value.active.saveId.slice(0, 80), signedAt: isoOr(value.active.signedAt, now) }
      : null,
    history: Array.isArray(value.history) ? value.history.map(normalizeHistoryEntry).filter((item): item is GameCareerHistoryEntry => Boolean(item)).slice(0, CAREER_HISTORY_LIMIT) : [],
    earnings: Math.max(0, Math.round(finite(value.earnings))),
    milestonesDone: Array.isArray(value.milestonesDone) ? [...new Set(value.milestonesDone.filter(item => MILESTONE_IDS.includes(item as GameCareerMilestoneId)) as GameCareerMilestoneId[])] : [],
    recentCityIds: Array.isArray(value.recentCityIds) ? value.recentCityIds.filter(item => typeof item === 'string').slice(0, 4) as string[] : [],
    // Carrières d'avant le calendrier : elles reprennent à la date de leur dernier passage.
    calendarDate: isCareerDate(value.calendarDate) ? value.calendarDate : careerTodayDate(new Date(isoOr(value.updatedAt, now))),
    applications: Array.isArray(value.applications) ? value.applications.map(normalizeApplication).filter((item): item is GameCareerApplication => Boolean(item)).slice(0, 60) : [],
    applicationsLeft: Math.max(0, Math.min(CAREER_APPLICATIONS_PER_ROUND, Math.round(finite(value.applicationsLeft, CAREER_APPLICATIONS_PER_ROUND)))),
    notifications: Array.isArray(value.notifications) ? value.notifications.map(normalizeNotification).filter((item): item is GameCareerNotification => Boolean(item)).slice(0, CAREER_NOTIFICATION_LIMIT) : [],
  }
}

export function cloneCareerProfile(profile: GameCareerProfile): GameCareerProfile {
  return JSON.parse(JSON.stringify(profile)) as GameCareerProfile
}

/* ---------- Export / import ---------- */

export function serializeCareerProfile(profile: GameCareerProfile) {
  return JSON.stringify({ format: CAREER_EXPORT_FORMAT, version: 2, exportedAt: new Date().toISOString(), profile }, null, 2)
}

export function parseCareerProfileExport(content: string): GameCareerProfile {
  let parsed: unknown
  try { parsed = JSON.parse(content) }
  catch { throw new Error('Ce fichier n’est pas un export de carrière CLU Métropole.') }
  if (!isRecord(parsed) || parsed.format !== CAREER_EXPORT_FORMAT) throw new Error('Ce fichier n’est pas un export de carrière CLU Métropole.')
  const profile = normalizeCareerProfile(parsed.profile)
  if (!profile) throw new Error('Cet export de carrière est incomplet ou abîmé.')
  return profile
}

export function careerFileName(profile: GameCareerProfile) {
  const part = (value: string) => value.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '') || 'Carriere'
  return `CLU-Carriere_${part(profile.identity.firstName)}-${part(profile.identity.lastName)}.clucarriere`
}
