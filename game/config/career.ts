import type {
  GameCareerBackground,
  GameCareerCity,
  GameCareerCivility,
  GameCareerDifficulty,
  GameCareerPotential,
  GameCareerMilestoneId,
  GameCareerObjective,
  GameCareerThemeId,
  GameCareerTier,
} from '../types/career'
import type { GameEconomyProfile, GameEventFrequency } from '../types/freePlay'
import type { GameTransportMode } from '../types/network'

/**
 * Mode carrière — réglages : grades, niveaux de contrat, missions types,
 * contrats marquants et catalogue de vraies villes.
 */

export const CAREER_PROFILE_STORAGE_KEY = 'clu-metropole-career-v2'
/** Jusqu'à trois carrières sur cet appareil. */
export const CAREER_SLOTS_STORAGE_KEY = 'clu-metropole-career-slots-v3'
export const CAREER_SLOT_COUNT = 3
export const CAREER_EXPORT_FORMAT = 'CLU_METROPOLE_CAREER'
export const CAREER_OFFER_COUNT = 5
export const CAREER_REFRESHES_PER_ROUND = 1
/** Candidatures spontanées possibles entre deux contrats. */
export const CAREER_APPLICATIONS_PER_ROUND = 2
/** Après un échec, le contrat peut être retenté deux fois (trois tentatives en tout). */
export const CAREER_MAX_RETRIES = 2
/** Chaque nouvelle tentative réduit la prime possible. */
export const CAREER_RETRY_PRIME_FACTOR = 0.75
export const CAREER_NOTIFICATION_LIMIT = 120
export const CAREER_HISTORY_LIMIT = 400
/** Au troisième échec ou abandon d'affilée, le personnage est licencié. */
export const CAREER_DISMISSAL_STREAK = 3

export const ALL_TRANSPORT_MODES: GameTransportMode[] = ['METRO', 'TRAM', 'RER', 'TRAIN', 'TER', 'TGV', 'CAR', 'BUS', 'BRT', 'CABLE', 'FERRY']

/* ---------- Grades ---------- */

export interface CareerGradeDefinition {
  id: string
  /** Formes selon la civilité : masculin, féminin, épicène. */
  titles: Record<GameCareerCivility, string>
  minReputation: number
}

export const CAREER_GRADES: CareerGradeDefinition[] = [
  { id: 'INTERN', titles: { M: 'Stagiaire', F: 'Stagiaire', X: 'Stagiaire' }, minReputation: 0 },
  { id: 'ANALYST', titles: { M: 'Chargé d’études', F: 'Chargée d’études', X: 'Chargé·e d’études' }, minReputation: 150 },
  { id: 'PROJECT', titles: { M: 'Chef de projet', F: 'Cheffe de projet', X: 'Chef·fe de projet' }, minReputation: 450 },
  { id: 'OPERATIONS', titles: { M: 'Responsable d’exploitation', F: 'Responsable d’exploitation', X: 'Responsable d’exploitation' }, minReputation: 1000 },
  { id: 'DEPUTY', titles: { M: 'Directeur adjoint', F: 'Directrice adjointe', X: 'Directeur·rice adjoint·e' }, minReputation: 2000 },
  { id: 'DIRECTOR', titles: { M: 'Directeur du réseau', F: 'Directrice du réseau', X: 'Directeur·rice du réseau' }, minReputation: 3600 },
  { id: 'GENERAL', titles: { M: 'Directeur général', F: 'Directrice générale', X: 'Directeur·rice général·e' }, minReputation: 6000 },
]

/** Au-delà du dernier grade, un échelon de plus tous les 3 000 points. */
export const CAREER_ECHELON_STEP = 3000

/* ---------- Niveaux de contrat ---------- */

export interface CareerTierDefinition {
  tier: GameCareerTier
  radiusKm: number
  durationDays: number
  capital: [number, number]
  salary: number
  reputationBase: number
  economyProfile: GameEconomyProfile
  eventFrequency: GameEventFrequency
  /** Voyageurs par jour : plancher et plafond des cibles. */
  passengers: [number, number]
}

/**
 * Pendant un contrat l'horloge ne s'arrête jamais (×1, ×3 ou ×10) : un jour dure
 * 24 min, 8 min ou 2 min 24. Les durées sont fixées pour qu'un contrat tienne
 * entre une demi-heure (×10) et deux heures et demie (×3).
 */
export const CAREER_TIERS: Record<GameCareerTier, CareerTierDefinition> = {
  1: { tier: 1, radiusKm: 15, durationDays: 10, capital: [1_200_000_000, 1_600_000_000], salary: 9_000, reputationBase: 60, economyProfile: 'STANDARD', eventFrequency: 'CALM', passengers: [8_000, 25_000] },
  2: { tier: 2, radiusKm: 18, durationDays: 12, capital: [2_000_000_000, 2_800_000_000], salary: 18_000, reputationBase: 110, economyProfile: 'STANDARD', eventFrequency: 'STANDARD', passengers: [15_000, 50_000] },
  3: { tier: 3, radiusKm: 22, durationDays: 14, capital: [3_500_000_000, 4_500_000_000], salary: 32_000, reputationBase: 180, economyProfile: 'HARD', eventFrequency: 'STANDARD', passengers: [30_000, 100_000] },
  4: { tier: 4, radiusKm: 27, durationDays: 16, capital: [5_000_000_000, 6_500_000_000], salary: 55_000, reputationBase: 280, economyProfile: 'HARD', eventFrequency: 'STANDARD', passengers: [50_000, 160_000] },
  5: { tier: 5, radiusKm: 32, durationDays: 18, capital: [8_000_000_000, 10_000_000_000], salary: 90_000, reputationBase: 420, economyProfile: 'HARD', eventFrequency: 'FREQUENT', passengers: [80_000, 240_000] },
  6: { tier: 6, radiusKm: 38, durationDays: 21, capital: [12_000_000_000, 16_000_000_000], salary: 150_000, reputationBase: 600, economyProfile: 'HARD', eventFrequency: 'FREQUENT', passengers: [120_000, 320_000] },
}

/** Exigence d'un contrat : part du potentiel demandée, rémunération et réputation. */
export const CAREER_DIFFICULTIES: Record<GameCareerDifficulty, { target: number; pay: number; reputation: number; label: string }> = {
  EASY: { target: 0.5, pay: 0.85, reputation: 0.8, label: 'Accessible' },
  STANDARD: { target: 0.62, pay: 1, reputation: 1, label: 'Standard' },
  HARD: { target: 0.78, pay: 1.25, reputation: 1.35, label: 'Exigeant' },
}

/**
 * Emprunts pendant un contrat : la ville garantit au plus cette part du budget
 * confié. Le reste du réseau se finance avec le budget et les recettes.
 */
export const CAREER_CREDIT_SHARE: Record<GameCareerDifficulty, number> = { EASY: 0.5, STANDARD: 0.35, HARD: 0.25 }
/** Découvert : jours tolérés avant la faillite du réseau (et la fin du contrat). */
export const CAREER_OVERDRAFT_GRACE_DAYS = 3
/**
 * Dette laissée à la ville en fin de contrat (emprunts + découvert), en part du
 * budget confié : la prime perd 2 fois cette part, la réputation gagnée
 * 1,5 fois (60 % au plus).
 */
export const CAREER_DEBT_PRIME_CUT = 2
export const CAREER_DEBT_REPUTATION_CUT = 1.5
export const CAREER_DEBT_REPUTATION_CUT_MAX = 0.6

/** Prime maximale : 80 % du salaire de mission. */
export const CAREER_PRIME_RATIO = 0.8
/** Part de la prime selon les étoiles (0 à 3). */
export const CAREER_PRIME_BY_STARS = [0, 0.5, 0.75, 1] as const
/** Réputation gagnée selon les étoiles, en multiple de la base du contrat. */
export const CAREER_REPUTATION_BY_STARS = [0, 1, 1.5, 2] as const
/** Réputation perdue, en multiple de la base du contrat. */
export const CAREER_REPUTATION_PENALTY = { FAILED: 0.5, RESIGNED: 0.6, BANKRUPT: 0.8 } as const

/* ---------- Missions types ---------- */

export type CareerObjectiveTemplate = Omit<GameCareerObjective, 'id' | 'target' | 'bonus'> & {
  /** Cible selon le niveau, la population du territoire et le budget. */
  target: (context: CareerTargetContext) => number
}

export interface CareerTargetContext {
  tier: GameCareerTier
  /** Habitants estimés dans le périmètre du contrat. */
  territoryPopulation: number
  capital: number
  /** Échelon du personnage (1 au départ), qui durcit un peu les cibles. */
  echelon: number
  /** Réseau de référence simulé dans la vraie ville, dans le budget. */
  potential: GameCareerPotential
  difficulty: GameCareerDifficulty
}

export interface CareerThemeDefinition {
  id: GameCareerThemeId
  tiers: [GameCareerTier, GameCareerTier]
  modes: GameTransportMode[]
  requires?: 'rail' | 'waterOrHills'
  capitalFactor?: number
  economyProfile?: GameEconomyProfile
  main: CareerObjectiveTemplate[]
  bonus: CareerObjectiveTemplate[]
  /** Poids de tirage selon le parcours d'origine du personnage. */
  affinity?: Partial<Record<GameCareerBackground, number>>
}

/**
 * Voyageurs par jour : une part du potentiel simulé du réseau de référence
 * (la part dépend de l'exigence du contrat, un peu plus haute aux échelons).
 * La part de mission ne sert plus qu'à nuancer selon le thème.
 */
const passengers = (themeWeight: number) => (context: CareerTargetContext) => {
  const hardening = Math.min(1.12, 1 + 0.03 * (context.echelon - 1))
  const share = Math.min(0.85, CAREER_DIFFICULTIES[context.difficulty].target * hardening * themeWeight)
  return careerPassengerTarget(context.potential.passengers * share)
}

/** Arrondi lisible, jamais sous 500 voyageurs par jour. */
export function careerPassengerTarget(value: number) {
  return Math.max(500, roundPassengers(Math.max(0, value)))
}

export function roundPassengers(value: number) {
  if (value < 5_000) return Math.round(value / 500) * 500
  if (value < 20_000) return Math.round(value / 1000) * 1000
  if (value < 100_000) return Math.round(value / 5000) * 5000
  return Math.round(value / 10_000) * 10_000
}

const fixed = (value: number) => () => value
const byTier = (values: [number, number, number, number, number, number]) => (context: CareerTargetContext) => values[context.tier - 1]!
const debtShare = (share: number) => (context: CareerTargetContext) => Math.round(context.capital * share / 100_000_000) * 100_000_000

export const CAREER_THEMES: CareerThemeDefinition[] = [
  {
    id: 'BUS_NETWORK',
    tiers: [1, 2],
    modes: ['BUS', 'BRT'],
    affinity: { DRIVER: 2.2, PLANNER: 1.2 },
    main: [
      { metric: 'OPERATIONAL_LINES', direction: 'AT_LEAST', target: byTier([3, 4, 5, 6, 7, 8]) },
      { metric: 'DAILY_PASSENGERS', direction: 'AT_LEAST', target: passengers(1) },
      { metric: 'MUNICIPALITIES_SERVED', direction: 'AT_LEAST', target: byTier([5, 7, 9, 11, 13, 15]) },
    ],
    bonus: [
      { metric: 'SERVICE_QUALITY', direction: 'AT_LEAST', target: fixed(65) },
      { metric: 'DAILY_RESULT', direction: 'AT_LEAST', target: fixed(0) },
      { metric: 'MIN_LINE_REGULARITY', direction: 'AT_LEAST', target: fixed(85) },
      { metric: 'MAX_DEBT', direction: 'AT_MOST', target: fixed(0) },
    ],
  },
  {
    id: 'TRAM_LINE',
    tiers: [1, 3],
    modes: ['TRAM', 'BUS', 'BRT'],
    affinity: { PLANNER: 2, ENGINEER: 1.2 },
    main: [
      { metric: 'MODE_LINES', modes: ['TRAM'], direction: 'AT_LEAST', target: byTier([1, 2, 2, 3, 3, 4]) },
      { metric: 'DAILY_PASSENGERS', direction: 'AT_LEAST', target: passengers(1) },
      { metric: 'SERVICE_QUALITY', direction: 'AT_LEAST', target: fixed(60) },
    ],
    bonus: [
      { metric: 'MUNICIPALITIES_SERVED', direction: 'AT_LEAST', target: byTier([6, 8, 10, 12, 14, 16]) },
      { metric: 'MIN_LINE_REGULARITY', direction: 'AT_LEAST', target: fixed(85) },
      { metric: 'DAILY_RESULT', direction: 'AT_LEAST', target: fixed(0) },
      { metric: 'NETWORK_MORALE', direction: 'AT_LEAST', target: fixed(70) },
    ],
  },
  {
    id: 'METRO_NETWORK',
    tiers: [2, 6],
    modes: ['METRO', 'TRAM', 'BUS'],
    affinity: { ENGINEER: 2.2 },
    main: [
      { metric: 'MODE_LINES', modes: ['METRO'], direction: 'AT_LEAST', target: byTier([1, 1, 1, 2, 2, 3]) },
      { metric: 'DAILY_PASSENGERS', direction: 'AT_LEAST', target: passengers(1) },
      { metric: 'STATIONS', direction: 'AT_LEAST', target: byTier([12, 16, 20, 26, 32, 40]) },
    ],
    bonus: [
      { metric: 'SERVICE_QUALITY', direction: 'AT_LEAST', target: fixed(70) },
      { metric: 'MAX_DEBT', direction: 'AT_MOST', target: debtShare(0.3) },
      { metric: 'DEMAND_SATISFACTION', direction: 'AT_LEAST', target: fixed(85) },
    ],
  },
  {
    id: 'MESHED_NETWORK',
    tiers: [2, 6],
    modes: ['METRO', 'TRAM', 'BUS', 'BRT', 'CABLE'],
    affinity: { PLANNER: 2.2 },
    main: [
      { metric: 'OPERATIONAL_LINES', direction: 'AT_LEAST', target: byTier([3, 4, 5, 6, 8, 10]) },
      { metric: 'INTERCHANGES', direction: 'AT_LEAST', target: byTier([2, 3, 4, 5, 6, 8]) },
      { metric: 'DAILY_PASSENGERS', direction: 'AT_LEAST', target: passengers(1) },
    ],
    bonus: [
      { metric: 'NETWORK_MORALE', direction: 'AT_LEAST', target: fixed(75) },
      { metric: 'DEMAND_SATISFACTION', direction: 'AT_LEAST', target: fixed(90) },
      { metric: 'MIN_LINE_REGULARITY', direction: 'AT_LEAST', target: fixed(85) },
    ],
  },
  {
    id: 'RER_MISSIONS',
    tiers: [3, 6],
    modes: ['RER', 'TRAIN', 'TRAM', 'BUS'],
    requires: 'rail',
    affinity: { ENGINEER: 2 },
    main: [
      { metric: 'MISSION_LINES', direction: 'AT_LEAST', target: byTier([1, 1, 1, 1, 2, 2]) },
      { metric: 'MUNICIPALITIES_SERVED', direction: 'AT_LEAST', target: byTier([8, 10, 12, 14, 16, 20]) },
      { metric: 'DAILY_PASSENGERS', direction: 'AT_LEAST', target: passengers(1) },
    ],
    bonus: [
      { metric: 'MAX_TRACK_LOAD', direction: 'AT_MOST', target: fixed(100) },
      { metric: 'SERVICE_QUALITY', direction: 'AT_LEAST', target: fixed(70) },
      { metric: 'MIN_LINE_REGULARITY', direction: 'AT_LEAST', target: fixed(85) },
    ],
  },
  {
    id: 'REGIONAL_RAIL',
    tiers: [2, 5],
    modes: ['TER', 'TRAIN', 'CAR', 'BUS'],
    requires: 'rail',
    affinity: { ENGINEER: 1.4, ECONOMIST: 1.2 },
    main: [
      { metric: 'MUNICIPALITIES_SERVED', direction: 'AT_LEAST', target: byTier([10, 12, 15, 18, 22, 26]) },
      { metric: 'MODE_LINES', modes: ['TER', 'TRAIN'], direction: 'AT_LEAST', target: byTier([1, 2, 2, 3, 3, 4]) },
      { metric: 'DAILY_PASSENGERS', direction: 'AT_LEAST', target: passengers(0.95) },
    ],
    bonus: [
      { metric: 'DAILY_RESULT', direction: 'AT_LEAST', target: fixed(0) },
      { metric: 'MAX_TRACK_LOAD', direction: 'AT_MOST', target: fixed(100) },
      { metric: 'SERVICE_QUALITY', direction: 'AT_LEAST', target: fixed(65) },
    ],
  },
  {
    id: 'BUDGET_RECOVERY',
    tiers: [2, 6],
    modes: ['METRO', 'TRAM', 'BUS', 'BRT'],
    capitalFactor: 0.6,
    economyProfile: 'HARD',
    affinity: { ECONOMIST: 2.6 },
    main: [
      { metric: 'DAILY_RESULT', direction: 'AT_LEAST', target: fixed(0) },
      { metric: 'MAX_DEBT', direction: 'AT_MOST', target: debtShare(0.15) },
      { metric: 'DAILY_PASSENGERS', direction: 'AT_LEAST', target: passengers(0.9) },
    ],
    bonus: [
      { metric: 'SERVICE_QUALITY', direction: 'AT_LEAST', target: fixed(65) },
      { metric: 'OPERATIONAL_LINES', direction: 'AT_LEAST', target: byTier([3, 3, 4, 4, 5, 6]) },
      { metric: 'NETWORK_MORALE', direction: 'AT_LEAST', target: fixed(65) },
    ],
  },
  {
    id: 'SERVICE_QUALITY',
    tiers: [1, 6],
    modes: ['METRO', 'TRAM', 'BUS', 'BRT'],
    affinity: { DRIVER: 2.2, PLANNER: 1.1 },
    main: [
      { metric: 'SERVICE_QUALITY', direction: 'AT_LEAST', target: byTier([70, 70, 75, 75, 78, 80]) },
      { metric: 'NETWORK_MORALE', direction: 'AT_LEAST', target: byTier([65, 70, 70, 72, 75, 75]) },
      { metric: 'DAILY_PASSENGERS', direction: 'AT_LEAST', target: passengers(0.9) },
    ],
    bonus: [
      { metric: 'MIN_LINE_REGULARITY', direction: 'AT_LEAST', target: fixed(90) },
      { metric: 'DEMAND_SATISFACTION', direction: 'AT_LEAST', target: fixed(90) },
    ],
  },
  {
    id: 'WATER_AND_CABLE',
    tiers: [1, 5],
    modes: ['FERRY', 'CABLE', 'TRAM', 'BUS'],
    requires: 'waterOrHills',
    affinity: { ENGINEER: 1.2, PLANNER: 1.2 },
    main: [
      { metric: 'MODE_LINES', modes: ['FERRY', 'CABLE'], direction: 'AT_LEAST', target: byTier([1, 1, 2, 2, 3, 3]) },
      { metric: 'OPERATIONAL_LINES', direction: 'AT_LEAST', target: byTier([3, 3, 4, 5, 6, 7]) },
      { metric: 'DAILY_PASSENGERS', direction: 'AT_LEAST', target: passengers(0.95) },
    ],
    bonus: [
      { metric: 'MUNICIPALITIES_SERVED', direction: 'AT_LEAST', target: byTier([6, 8, 10, 12, 14, 16]) },
      { metric: 'SERVICE_QUALITY', direction: 'AT_LEAST', target: fixed(65) },
    ],
  },
  {
    id: 'GRAND_PROJECT',
    tiers: [5, 6],
    modes: ALL_TRANSPORT_MODES,
    main: [
      { metric: 'OPERATIONAL_LINES', direction: 'AT_LEAST', target: byTier([6, 7, 8, 9, 10, 12]) },
      { metric: 'DAILY_PASSENGERS', direction: 'AT_LEAST', target: passengers(1) },
      { metric: 'SERVICE_QUALITY', direction: 'AT_LEAST', target: fixed(70) },
    ],
    bonus: [
      { metric: 'MAX_TRACK_LOAD', direction: 'AT_MOST', target: fixed(100) },
      { metric: 'MAX_DEBT', direction: 'AT_MOST', target: debtShare(0.3) },
      { metric: 'INTERCHANGES', direction: 'AT_LEAST', target: fixed(6) },
    ],
  },
]

/* ---------- Contrats marquants (les cinq chapitres d'origine) ---------- */

export interface CareerMilestoneDefinition {
  id: GameCareerMilestoneId
  tier: GameCareerTier
  theme: GameCareerThemeId
  title: string
  brief: string
  cityId: string
  radiusKm: number
  durationDays: number
  startingCapital: number
  economyProfile: GameEconomyProfile
  eventFrequency: GameEventFrequency
  allowedModes: GameTransportMode[]
  objectives: GameCareerObjective[]
  position: Record<GameCareerCivility, string>
}

export const CAREER_MILESTONES: CareerMilestoneDefinition[] = [
  {
    id: 'RENNES',
    tier: 1,
    theme: 'TRAM_LINE',
    title: 'Premier poste',
    brief: 'Rennes Métropole vous embauche comme stagiaire au service des mobilités. Les étudiants de Villejean et de Beaulieu, les salariés de la Courrouze : tout le monde attend un réseau simple et fiable. Commencez petit, deux lignes bien réglées valent mieux que cinq lignes vides.',
    cityId: 'rennes',
    radiusKm: 15,
    durationDays: 10,
    startingCapital: 1_500_000_000,
    economyProfile: 'STANDARD',
    eventFrequency: 'CALM',
    allowedModes: ['METRO', 'TRAM', 'BUS', 'BRT'],
    objectives: [
      { id: 'lines', metric: 'OPERATIONAL_LINES', direction: 'AT_LEAST', target: 2 },
      { id: 'pax', metric: 'DAILY_PASSENGERS', direction: 'AT_LEAST', target: 20_000 },
      { id: 'quality', metric: 'SERVICE_QUALITY', direction: 'AT_LEAST', target: 60 },
      { id: 'towns', metric: 'MUNICIPALITIES_SERVED', direction: 'AT_LEAST', target: 4, bonus: true },
      { id: 'debt', metric: 'MAX_DEBT', direction: 'AT_MOST', target: 0, bonus: true },
    ],
    position: { M: 'Stagiaire au service des mobilités', F: 'Stagiaire au service des mobilités', X: 'Stagiaire au service des mobilités' },
  },
  {
    id: 'BORDEAUX',
    tier: 2,
    theme: 'TRAM_LINE',
    title: 'Le tram des deux rives',
    brief: 'Bordeaux grandit des deux côtés de la Garonne. La rive droite se sent oubliée et les quais sont envahis de voitures. La métropole veut un vrai réseau de tramway qui relie les deux rives et les communes voisines, sans perdre d’argent chaque jour.',
    cityId: 'bordeaux',
    radiusKm: 20,
    durationDays: 12,
    startingCapital: 2_500_000_000,
    economyProfile: 'STANDARD',
    eventFrequency: 'STANDARD',
    allowedModes: ['TRAM', 'BUS', 'BRT', 'TER', 'FERRY'],
    objectives: [
      { id: 'tram', metric: 'MODE_LINES', modes: ['TRAM'], direction: 'AT_LEAST', target: 2 },
      { id: 'pax', metric: 'DAILY_PASSENGERS', direction: 'AT_LEAST', target: 40_000 },
      { id: 'towns', metric: 'MUNICIPALITIES_SERVED', direction: 'AT_LEAST', target: 6 },
      { id: 'regularity', metric: 'MIN_LINE_REGULARITY', direction: 'AT_LEAST', target: 85, bonus: true },
      { id: 'result', metric: 'DAILY_RESULT', direction: 'AT_LEAST', target: 0, bonus: true },
    ],
    position: { M: 'Chef de projet tramway', F: 'Cheffe de projet tramway', X: 'Chef·fe de projet tramway' },
  },
  {
    id: 'LYON',
    tier: 3,
    theme: 'MESHED_NETWORK',
    title: 'Correspondances',
    brief: 'À Lyon, presque chaque trajet demande un changement de ligne. Construisez un réseau maillé où métro, tram et bus se croisent dans de vraies gares de correspondance, de la Part-Dieu à Perrache et jusqu’aux pentes de la Croix-Rousse.',
    cityId: 'lyon',
    radiusKm: 20,
    durationDays: 14,
    startingCapital: 4_000_000_000,
    economyProfile: 'HARD',
    eventFrequency: 'STANDARD',
    allowedModes: ['METRO', 'TRAM', 'BUS', 'BRT', 'CABLE', 'TER'],
    objectives: [
      { id: 'lines', metric: 'OPERATIONAL_LINES', direction: 'AT_LEAST', target: 4 },
      { id: 'interchanges', metric: 'INTERCHANGES', direction: 'AT_LEAST', target: 3 },
      { id: 'pax', metric: 'DAILY_PASSENGERS', direction: 'AT_LEAST', target: 80_000 },
      { id: 'morale', metric: 'NETWORK_MORALE', direction: 'AT_LEAST', target: 75, bonus: true },
      { id: 'demand', metric: 'DEMAND_SATISFACTION', direction: 'AT_LEAST', target: 90, bonus: true },
    ],
    position: { M: 'Responsable de l’offre de transport', F: 'Responsable de l’offre de transport', X: 'Responsable de l’offre de transport' },
  },
  {
    id: 'ZURICH',
    tier: 4,
    theme: 'RER_MISSIONS',
    title: 'Le RER en missions',
    brief: 'Zurich vous confie son RER. Les communes du lac et de la vallée de la Limmat veulent des trains rapides vers la gare centrale, sans perdre leur desserte locale. Faites rouler omnibus et directs sur les mêmes voies, et gardez de la marge sur les tronçons chargés.',
    cityId: 'zurich',
    radiusKm: 30,
    durationDays: 15,
    startingCapital: 5_000_000_000,
    economyProfile: 'HARD',
    eventFrequency: 'STANDARD',
    allowedModes: ['RER', 'TRAIN', 'TRAM', 'BUS', 'FERRY'],
    objectives: [
      { id: 'missions', metric: 'MISSION_LINES', direction: 'AT_LEAST', target: 1 },
      { id: 'towns', metric: 'MUNICIPALITIES_SERVED', direction: 'AT_LEAST', target: 10 },
      { id: 'pax', metric: 'DAILY_PASSENGERS', direction: 'AT_LEAST', target: 70_000 },
      { id: 'tracks', metric: 'MAX_TRACK_LOAD', direction: 'AT_MOST', target: 100, bonus: true },
      { id: 'quality', metric: 'SERVICE_QUALITY', direction: 'AT_LEAST', target: 70, bonus: true },
    ],
    position: { M: 'Directeur des lignes RER', F: 'Directrice des lignes RER', X: 'Directeur·rice des lignes RER' },
  },
  {
    id: 'PARIS',
    tier: 5,
    theme: 'GRAND_PROJECT',
    title: 'Le Grand Réseau',
    brief: 'L’Île-de-France vous attend. Des millions de trajets chaque jour, des lignes au bord de la saturation et un budget surveillé de près. Montrez que vous savez tenir un réseau à l’échelle d’une capitale.',
    cityId: 'paris',
    radiusKm: 30,
    durationDays: 20,
    startingCapital: 10_000_000_000,
    economyProfile: 'HARD',
    eventFrequency: 'FREQUENT',
    allowedModes: ALL_TRANSPORT_MODES,
    objectives: [
      { id: 'lines', metric: 'OPERATIONAL_LINES', direction: 'AT_LEAST', target: 6 },
      { id: 'pax', metric: 'DAILY_PASSENGERS', direction: 'AT_LEAST', target: 200_000 },
      { id: 'quality', metric: 'SERVICE_QUALITY', direction: 'AT_LEAST', target: 70 },
      { id: 'tracks', metric: 'MAX_TRACK_LOAD', direction: 'AT_MOST', target: 100, bonus: true },
      { id: 'debt', metric: 'MAX_DEBT', direction: 'AT_MOST', target: 3_000_000_000, bonus: true },
    ],
    position: { M: 'Directeur général des transports', F: 'Directrice générale des transports', X: 'Directeur·rice général·e des transports' },
  },
]

/** Postes proposés selon la mission. */
export const CAREER_POSITIONS: Record<GameCareerThemeId, Record<GameCareerCivility, string>> = {
  BUS_NETWORK: { M: 'Chef de projet réseau de bus', F: 'Cheffe de projet réseau de bus', X: 'Chef·fe de projet réseau de bus' },
  TRAM_LINE: { M: 'Chef de projet tramway', F: 'Cheffe de projet tramway', X: 'Chef·fe de projet tramway' },
  METRO_NETWORK: { M: 'Directeur du projet métro', F: 'Directrice du projet métro', X: 'Directeur·rice du projet métro' },
  MESHED_NETWORK: { M: 'Responsable de l’offre de transport', F: 'Responsable de l’offre de transport', X: 'Responsable de l’offre de transport' },
  RER_MISSIONS: { M: 'Directeur des lignes RER', F: 'Directrice des lignes RER', X: 'Directeur·rice des lignes RER' },
  REGIONAL_RAIL: { M: 'Responsable du réseau régional', F: 'Responsable du réseau régional', X: 'Responsable du réseau régional' },
  BUDGET_RECOVERY: { M: 'Directeur financier des mobilités', F: 'Directrice financière des mobilités', X: 'Directeur·rice financier·ère des mobilités' },
  SERVICE_QUALITY: { M: 'Responsable de la qualité de service', F: 'Responsable de la qualité de service', X: 'Responsable de la qualité de service' },
  WATER_AND_CABLE: { M: 'Chef de projet navettes et téléphériques', F: 'Cheffe de projet navettes et téléphériques', X: 'Chef·fe de projet navettes et téléphériques' },
  GRAND_PROJECT: { M: 'Directeur général des transports', F: 'Directrice générale des transports', X: 'Directeur·rice général·e des transports' },
}

export const CAREER_THEME_TITLES: Record<GameCareerThemeId, string> = {
  BUS_NETWORK: 'Un réseau de bus qui tient la route',
  TRAM_LINE: 'Le retour du tramway',
  METRO_NETWORK: 'Creuser le métro',
  MESHED_NETWORK: 'Un réseau maillé',
  RER_MISSIONS: 'Le RER en missions',
  REGIONAL_RAIL: 'Relier la région',
  BUDGET_RECOVERY: 'Faire mieux avec moins',
  SERVICE_QUALITY: 'Les voyageurs d’abord',
  WATER_AND_CABLE: 'Par l’eau et par les airs',
  GRAND_PROJECT: 'Le grand réseau',
}

export const CAREER_BACKGROUNDS: Array<{ id: GameCareerBackground; titles: Record<GameCareerCivility, string>; text: string }> = [
  { id: 'ENGINEER', titles: { M: 'Ingénieur des transports', F: 'Ingénieure des transports', X: 'Ingénieur·e des transports' }, text: 'Voies, signalisation, tunnels : vous parlez rail et métro. Vos premiers contrats penchent vers les grands chantiers.' },
  { id: 'PLANNER', titles: { M: 'Urbaniste', F: 'Urbaniste', X: 'Urbaniste' }, text: 'Vous pensez la ville avant les lignes. On vous confie plus souvent des tramways et des réseaux maillés.' },
  { id: 'ECONOMIST', titles: { M: 'Économiste des transports', F: 'Économiste des transports', X: 'Économiste des transports' }, text: 'Un réseau doit tenir ses comptes. Les employeurs vous appellent quand les finances sont dans le rouge.' },
  { id: 'DRIVER', titles: { M: 'Ancien conducteur', F: 'Ancienne conductrice', X: 'Ancien·ne conducteur·rice' }, text: 'Vous avez conduit bus et rames avant de les organiser. On vous confie la qualité de service et les réseaux de bus.' },
]

/* ---------- Catalogue des villes ---------- */

const city = (
  id: string, cityName: string, countryCode: string, countryName: string, adminName: string | null,
  latitude: number, longitude: number, population: number, tier: GameCareerTier,
  flags: { water?: boolean; hills?: boolean; rail?: boolean } = {},
  employer: GameCareerCity['employer'] = 'CITY',
): GameCareerCity => ({ id, cityName, countryCode, countryName, adminName, latitude, longitude, population, tier, ...flags, employer })

const W = { water: true }
const H = { hills: true }
const R = { rail: true }
const WH = { water: true, hills: true }
const WR = { water: true, rail: true }
const HR = { hills: true, rail: true }
const WHR = { water: true, hills: true, rail: true }

export const CAREER_CITIES: GameCareerCity[] = [
  // Niveau 1 — villes moyennes
  city('rennes', 'Rennes', 'FR', 'France', 'Bretagne', 48.1173, -1.6778, 225_000, 1, R, 'METROPOLIS'),
  city('angers', 'Angers', 'FR', 'France', 'Pays de la Loire', 47.4784, -0.5632, 157_000, 1, W, 'METROPOLIS'),
  city('tours', 'Tours', 'FR', 'France', 'Centre-Val de Loire', 47.3941, 0.6848, 137_000, 1, WR, 'METROPOLIS'),
  city('dijon', 'Dijon', 'FR', 'France', 'Bourgogne-Franche-Comté', 47.3220, 5.0415, 160_000, 1, R, 'METROPOLIS'),
  city('brest', 'Brest', 'FR', 'France', 'Bretagne', 48.3904, -4.4861, 140_000, 1, WH, 'METROPOLIS'),
  city('le-mans', 'Le Mans', 'FR', 'France', 'Pays de la Loire', 48.0061, 0.1996, 145_000, 1, R, 'METROPOLIS'),
  city('clermont', 'Clermont-Ferrand', 'FR', 'France', 'Auvergne-Rhône-Alpes', 45.7772, 3.0870, 147_000, 1, H, 'METROPOLIS'),
  city('caen', 'Caen', 'FR', 'France', 'Normandie', 49.1829, -0.3707, 106_000, 1, {}, 'AGGLOMERATION'),
  city('grenoble', 'Grenoble', 'FR', 'France', 'Auvergne-Rhône-Alpes', 45.1885, 5.7245, 158_000, 1, HR, 'METROPOLIS'),
  city('annecy', 'Annecy', 'FR', 'France', 'Auvergne-Rhône-Alpes', 45.8992, 6.1294, 130_000, 1, WH, 'AGGLOMERATION'),
  city('reims', 'Reims', 'FR', 'France', 'Grand Est', 49.2583, 4.0317, 180_000, 1, R, 'AGGLOMERATION'),
  city('saint-etienne', 'Saint-Étienne', 'FR', 'France', 'Auvergne-Rhône-Alpes', 45.4397, 4.3872, 173_000, 1, H, 'METROPOLIS'),
  city('orleans', 'Orléans', 'FR', 'France', 'Centre-Val de Loire', 47.9029, 1.9093, 116_000, 1, W, 'METROPOLIS'),
  city('nancy', 'Nancy', 'FR', 'France', 'Grand Est', 48.6921, 6.1844, 105_000, 1, R, 'METROPOLIS'),
  city('metz', 'Metz', 'FR', 'France', 'Grand Est', 49.1193, 6.1757, 120_000, 1, WR, 'METROPOLIS'),
  city('limoges', 'Limoges', 'FR', 'France', 'Nouvelle-Aquitaine', 45.8336, 1.2611, 130_000, 1, {}, 'AGGLOMERATION'),
  city('nimes', 'Nîmes', 'FR', 'France', 'Occitanie', 43.8367, 4.3601, 150_000, 1, {}, 'AGGLOMERATION'),
  city('amiens', 'Amiens', 'FR', 'France', 'Hauts-de-France', 49.8941, 2.2958, 135_000, 1, {}, 'AGGLOMERATION'),
  city('le-havre', 'Le Havre', 'FR', 'France', 'Normandie', 49.4944, 0.1079, 170_000, 1, WH, 'METROPOLIS'),
  city('rouen', 'Rouen', 'FR', 'France', 'Normandie', 49.4432, 1.0999, 112_000, 1, WR, 'METROPOLIS'),
  city('toulon', 'Toulon', 'FR', 'France', 'Provence-Alpes-Côte d’Azur', 43.1242, 5.9280, 180_000, 1, WH, 'METROPOLIS'),
  city('lausanne', 'Lausanne', 'CH', 'Suisse', 'Vaud', 46.5197, 6.6323, 145_000, 1, WH),
  city('geneve', 'Genève', 'CH', 'Suisse', 'Genève', 46.2044, 6.1432, 205_000, 1, WR, 'AUTHORITY'),
  city('bern', 'Bern', 'CH', 'Suisse', 'Bern', 46.9480, 7.4474, 135_000, 1, WR),
  city('basel', 'Basel', 'CH', 'Suisse', 'Basel-Stadt', 47.5596, 7.5886, 175_000, 1, WR),
  city('liege', 'Liège', 'BE', 'Belgique', 'Wallonie', 50.6326, 5.5797, 195_000, 1, WHR),
  // Niveau 2 — grandes villes
  city('bordeaux', 'Bordeaux', 'FR', 'France', 'Nouvelle-Aquitaine', 44.8378, -0.5792, 260_000, 2, WR, 'METROPOLIS'),
  city('nantes', 'Nantes', 'FR', 'France', 'Pays de la Loire', 47.2184, -1.5536, 320_000, 2, WR, 'METROPOLIS'),
  city('strasbourg', 'Strasbourg', 'FR', 'France', 'Grand Est', 48.5734, 7.7521, 290_000, 2, WR, 'METROPOLIS'),
  city('montpellier', 'Montpellier', 'FR', 'France', 'Occitanie', 43.6108, 3.8767, 300_000, 2, {}, 'METROPOLIS'),
  city('lille', 'Lille', 'FR', 'France', 'Hauts-de-France', 50.6292, 3.0573, 235_000, 2, R, 'METROPOLIS'),
  city('toulouse', 'Toulouse', 'FR', 'France', 'Occitanie', 43.6047, 1.4442, 500_000, 2, WR, 'METROPOLIS'),
  city('nice', 'Nice', 'FR', 'France', 'Provence-Alpes-Côte d’Azur', 43.7102, 7.2620, 340_000, 2, WH, 'METROPOLIS'),
  city('gent', 'Gent', 'BE', 'Belgique', 'Vlaanderen', 51.0543, 3.7174, 265_000, 2, W),
  city('rabat', 'Rabat', 'MA', 'Maroc', 'Rabat-Salé-Kénitra', 34.0209, -6.8416, 580_000, 2, W),
  city('agadir', 'Agadir', 'MA', 'Maroc', 'Souss-Massa', 30.4278, -9.5981, 420_000, 2, W),
  city('bilbao', 'Bilbao', 'ES', 'España', 'Euskadi', 43.2630, -2.9350, 345_000, 2, WH),
  city('malaga', 'Málaga', 'ES', 'España', 'Andalucía', 36.7213, -4.4214, 580_000, 2, W),
  city('porto', 'Porto', 'PT', 'Portugal', 'Norte', 41.1579, -8.6291, 230_000, 2, WH, 'METROPOLIS'),
  city('bologna', 'Bologna', 'IT', 'Italia', 'Emilia-Romagna', 44.4949, 11.3426, 390_000, 2, HR),
  city('genova', 'Genova', 'IT', 'Italia', 'Liguria', 44.4056, 8.9463, 560_000, 2, WH),
  city('leipzig', 'Leipzig', 'DE', 'Deutschland', 'Sachsen', 51.3397, 12.3731, 600_000, 2, R),
  city('dresden', 'Dresden', 'DE', 'Deutschland', 'Sachsen', 51.0504, 13.7373, 560_000, 2, WR),
  city('utrecht', 'Utrecht', 'NL', 'Nederland', 'Utrecht', 52.0907, 5.1214, 360_000, 2, R),
  city('edinburgh', 'Edinburgh', 'GB', 'United Kingdom', 'Scotland', 55.9533, -3.1883, 525_000, 2, WH),
  city('dublin', 'Dublin', 'IE', 'Ireland', 'Leinster', 53.3498, -6.2603, 590_000, 2, WR, 'AUTHORITY'),
  city('gdansk', 'Gdańsk', 'PL', 'Polska', 'Pomorskie', 54.3520, 18.6466, 470_000, 2, W),
  city('quebec', 'Québec', 'CA', 'Canada', 'Québec', 46.8139, -71.2080, 550_000, 2, WH),
  // Niveau 3 — métropoles
  city('lyon', 'Lyon', 'FR', 'France', 'Auvergne-Rhône-Alpes', 45.7640, 4.8357, 530_000, 3, WHR, 'METROPOLIS'),
  city('marseille', 'Marseille', 'FR', 'France', 'Provence-Alpes-Côte d’Azur', 43.2965, 5.3698, 870_000, 3, WHR, 'METROPOLIS'),
  city('zurich', 'Zürich', 'CH', 'Suisse', 'Zürich', 47.3769, 8.5417, 422_000, 3, WR, 'AUTHORITY'),
  city('antwerpen', 'Antwerpen', 'BE', 'Belgique', 'Vlaanderen', 51.2194, 4.4025, 530_000, 3, WR),
  city('bruxelles', 'Bruxelles', 'BE', 'Belgique', 'Bruxelles-Capitale', 50.8503, 4.3517, 1_200_000, 3, R, 'AUTHORITY'),
  city('marrakech', 'Marrakech', 'MA', 'Maroc', 'Marrakech-Safi', 31.6295, -7.9811, 930_000, 3),
  city('tanger', 'Tanger', 'MA', 'Maroc', 'Tanger-Tétouan-Al Hoceïma', 35.7595, -5.8340, 950_000, 3, WHR),
  city('fes', 'Fès', 'MA', 'Maroc', 'Fès-Meknès', 34.0181, -5.0078, 1_100_000, 3, H),
  city('valencia', 'València', 'ES', 'España', 'Comunitat Valenciana', 39.4699, -0.3763, 800_000, 3, W),
  city('sevilla', 'Sevilla', 'ES', 'España', 'Andalucía', 37.3891, -5.9845, 690_000, 3, W),
  city('lisboa', 'Lisboa', 'PT', 'Portugal', 'Lisboa', 38.7223, -9.1393, 550_000, 3, WHR, 'METROPOLIS'),
  city('torino', 'Torino', 'IT', 'Italia', 'Piemonte', 45.0703, 7.6869, 850_000, 3, HR),
  city('napoli', 'Napoli', 'IT', 'Italia', 'Campania', 40.8518, 14.2681, 910_000, 3, WH),
  city('koeln', 'Köln', 'DE', 'Deutschland', 'Nordrhein-Westfalen', 50.9375, 6.9603, 1_080_000, 3, WR),
  city('frankfurt', 'Frankfurt am Main', 'DE', 'Deutschland', 'Hessen', 50.1109, 8.6821, 760_000, 3, WR),
  city('stuttgart', 'Stuttgart', 'DE', 'Deutschland', 'Baden-Württemberg', 48.7758, 9.1829, 630_000, 3, HR),
  city('amsterdam', 'Amsterdam', 'NL', 'Nederland', 'Noord-Holland', 52.3676, 4.9041, 920_000, 3, WR),
  city('rotterdam', 'Rotterdam', 'NL', 'Nederland', 'Zuid-Holland', 51.9244, 4.4777, 650_000, 3, WR),
  city('manchester', 'Manchester', 'GB', 'United Kingdom', 'England', 53.4808, -2.2426, 570_000, 3, R, 'AUTHORITY'),
  city('birmingham', 'Birmingham', 'GB', 'United Kingdom', 'England', 52.4862, -1.8904, 1_150_000, 3, R, 'AUTHORITY'),
  city('glasgow', 'Glasgow', 'GB', 'United Kingdom', 'Scotland', 55.8642, -4.2518, 635_000, 3, WR),
  city('krakow', 'Kraków', 'PL', 'Polska', 'Małopolskie', 50.0647, 19.9450, 800_000, 3, W),
  city('kobenhavn', 'København', 'DK', 'Danmark', 'Hovedstaden', 55.6761, 12.5683, 650_000, 3, WR),
  city('stockholm', 'Stockholm', 'SE', 'Sverige', 'Stockholms län', 59.3293, 18.0686, 980_000, 3, WR, 'AUTHORITY'),
  city('oslo', 'Oslo', 'NO', 'Norge', 'Oslo', 59.9139, 10.7522, 700_000, 3, WH),
  city('helsinki', 'Helsinki', 'FI', 'Suomi', 'Uusimaa', 60.1699, 24.9384, 660_000, 3, W),
  city('vancouver', 'Vancouver', 'CA', 'Canada', 'British Columbia', 49.2827, -123.1207, 660_000, 3, WH, 'AUTHORITY'),
  city('boston', 'Boston', 'US', 'United States', 'Massachusetts', 42.3601, -71.0589, 650_000, 3, WR, 'AUTHORITY'),
  city('san-francisco', 'San Francisco', 'US', 'United States', 'California', 37.7749, -122.4194, 810_000, 3, WHR),
  city('dakar', 'Dakar', 'SN', 'Sénégal', 'Dakar', 14.7167, -17.4677, 1_200_000, 3, W),
  city('tunis', 'Tunis', 'TN', 'Tunisie', 'Tunis', 36.8065, 10.1815, 700_000, 3, W),
  // Niveau 4 — capitales et grandes agglomérations
  city('casablanca', 'Casablanca', 'MA', 'Maroc', 'Casablanca-Settat', 33.5731, -7.5898, 3_400_000, 4, WR),
  city('madrid', 'Madrid', 'ES', 'España', 'Comunidad de Madrid', 40.4168, -3.7038, 3_300_000, 4, R, 'AUTHORITY'),
  city('barcelona', 'Barcelona', 'ES', 'España', 'Catalunya', 41.3874, 2.1686, 1_600_000, 4, WHR, 'METROPOLIS'),
  city('milano', 'Milano', 'IT', 'Italia', 'Lombardia', 45.4642, 9.1900, 1_400_000, 4, R),
  city('hamburg', 'Hamburg', 'DE', 'Deutschland', 'Hamburg', 53.5511, 9.9937, 1_900_000, 4, WR),
  city('muenchen', 'München', 'DE', 'Deutschland', 'Bayern', 48.1351, 11.5820, 1_500_000, 4, R),
  city('warszawa', 'Warszawa', 'PL', 'Polska', 'Mazowieckie', 52.2297, 21.0122, 1_860_000, 4, WR),
  city('wien', 'Wien', 'AT', 'Österreich', 'Wien', 48.2082, 16.3738, 2_000_000, 4, WR),
  city('praha', 'Praha', 'CZ', 'Česko', 'Praha', 50.0755, 14.4378, 1_300_000, 4, WHR),
  city('budapest', 'Budapest', 'HU', 'Magyarország', null, 47.4979, 19.0402, 1_700_000, 4, WHR),
  city('montreal', 'Montréal', 'CA', 'Canada', 'Québec', 45.5017, -73.5673, 1_800_000, 4, WH, 'AUTHORITY'),
  city('alger', 'Alger', 'DZ', 'Algérie', 'Alger', 36.7538, 3.0588, 3_000_000, 4, WH),
  city('auckland', 'Auckland', 'NZ', 'New Zealand', 'Auckland', -36.8485, 174.7633, 1_700_000, 4, WH, 'AUTHORITY'),
  // Niveau 5 — très grandes métropoles
  city('paris', 'Paris', 'FR', 'France', 'Île-de-France', 48.8566, 2.3522, 2_100_000, 5, WR, 'REGION'),
  city('berlin', 'Berlin', 'DE', 'Deutschland', 'Berlin', 52.5200, 13.4050, 3_800_000, 5, WR),
  city('roma', 'Roma', 'IT', 'Italia', 'Lazio', 41.9028, 12.4964, 2_800_000, 5, WR),
  city('toronto', 'Toronto', 'CA', 'Canada', 'Ontario', 43.6532, -79.3832, 2_800_000, 5, WR),
  city('chicago', 'Chicago', 'US', 'United States', 'Illinois', 41.8781, -87.6298, 2_700_000, 5, WR, 'AUTHORITY'),
  city('buenos-aires', 'Buenos Aires', 'AR', 'Argentina', null, -34.6037, -58.3816, 3_100_000, 5, WR),
  city('medellin', 'Medellín', 'CO', 'Colombia', 'Antioquia', 6.2442, -75.5812, 2_500_000, 5, H),
  city('santiago', 'Santiago', 'CL', 'Chile', 'Región Metropolitana', -33.4489, -70.6693, 5_600_000, 5, H, 'AUTHORITY'),
  city('singapore', 'Singapore', 'SG', 'Singapore', null, 1.2903, 103.8520, 5_600_000, 5, W, 'AUTHORITY'),
  city('abidjan', 'Abidjan', 'CI', 'Côte d’Ivoire', null, 5.3600, -4.0083, 4_700_000, 5, W),
  city('dubai', 'Dubai', 'AE', 'United Arab Emirates', 'Dubai', 25.2048, 55.2708, 3_500_000, 5, W, 'AUTHORITY'),
  city('sydney', 'Sydney', 'AU', 'Australia', 'New South Wales', -33.8688, 151.2093, 5_300_000, 5, WR, 'AUTHORITY'),
  city('melbourne', 'Melbourne', 'AU', 'Australia', 'Victoria', -37.8136, 144.9631, 5_000_000, 5, WR, 'AUTHORITY'),
  // Niveau 6 — mégapoles
  city('london', 'London', 'GB', 'United Kingdom', 'England', 51.5072, -0.1276, 8_900_000, 6, WR, 'AUTHORITY'),
  city('new-york', 'New York', 'US', 'United States', 'New York', 40.7128, -74.0060, 8_300_000, 6, WR, 'AUTHORITY'),
  city('tokyo', 'Tokyo', 'JP', '日本', 'Tokyo', 35.6812, 139.7671, 14_000_000, 6, WR, 'AUTHORITY'),
  city('seoul', 'Seoul', 'KR', '대한민국', null, 37.5665, 126.9780, 9_700_000, 6, WHR),
  city('hong-kong', 'Hong Kong', 'HK', 'Hong Kong', null, 22.2820, 114.1588, 7_400_000, 6, WH, 'AUTHORITY'),
  city('istanbul', 'İstanbul', 'TR', 'Türkiye', null, 41.0082, 28.9784, 15_000_000, 6, WHR),
  city('sao-paulo', 'São Paulo', 'BR', 'Brasil', 'São Paulo', -23.5505, -46.6333, 11_500_000, 6, R),
  city('mexico', 'Ciudad de México', 'MX', 'México', null, 19.4326, -99.1332, 9_200_000, 6),
  city('bogota', 'Bogotá', 'CO', 'Colombia', null, 4.7110, -74.0721, 7_900_000, 6, H),
  city('le-caire', 'Le Caire', 'EG', 'Égypte', null, 30.0444, 31.2357, 10_000_000, 6, W),
]

export function getCareerCity(id: string | null | undefined) {
  return CAREER_CITIES.find(item => item.id === id) ?? null
}

/** Coordonnées exactes du contrat de Zurich d'origine (gare centrale). */
export const CAREER_MILESTONE_WORLD_OVERRIDES: Partial<Record<GameCareerMilestoneId, { latitude: number; longitude: number; osmType?: string; osmId?: number }>> = {
  ZURICH: { latitude: 47.3782, longitude: 8.5402, osmType: 'relation', osmId: 1682248 },
}

/** Nationalités proposées à la création du personnage. */
export const CAREER_NATIONALITIES = [
  'FR', 'BE', 'CH', 'LU', 'MC', 'CA', 'MA', 'DZ', 'TN', 'SN', 'CI', 'CM', 'ML', 'BF', 'CD', 'MG', 'HT',
  'GB', 'IE', 'DE', 'AT', 'NL', 'ES', 'PT', 'IT', 'PL', 'CZ', 'HU', 'RO', 'GR', 'DK', 'SE', 'NO', 'FI',
  'US', 'MX', 'BR', 'AR', 'CO', 'CL', 'TR', 'EG', 'LB', 'AE', 'IN', 'CN', 'JP', 'KR', 'VN', 'AU', 'NZ',
] as const

export const CAREER_AVATAR_HUES = [8, 28, 46, 96, 152, 182, 204, 226, 262, 300, 332] as const
