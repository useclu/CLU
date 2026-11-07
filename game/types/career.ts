import type { GameEconomyProfile, GameEventFrequency } from './freePlay'
import type { GameTransportMode } from './network'
import type { GameWorldTerritorySettings } from './worldTerritory'

/**
 * Mode carrière — un personnage, des contrats signés dans de vraies villes,
 * une réputation qui ouvre des contrats plus grands, un parcours conservé.
 */

export type GameCareerCivility = 'F' | 'M' | 'X'
export type GameCareerBackground = 'ENGINEER' | 'PLANNER' | 'ECONOMIST' | 'DRIVER'

export type GameCareerMetric =
  | 'OPERATIONAL_LINES'
  | 'MODE_LINES'
  | 'STATIONS'
  | 'DAILY_PASSENGERS'
  | 'MUNICIPALITIES_SERVED'
  | 'SERVICE_QUALITY'
  | 'NETWORK_MORALE'
  | 'DEMAND_SATISFACTION'
  | 'MIN_LINE_REGULARITY'
  | 'INTERCHANGES'
  | 'MISSION_LINES'
  | 'MAX_TRACK_LOAD'
  | 'DAILY_RESULT'
  | 'MAX_DEBT'

export interface GameCareerObjective {
  id: string
  metric: GameCareerMetric
  direction: 'AT_LEAST' | 'AT_MOST'
  target: number
  /** MODE_LINES : modes comptés. */
  modes?: GameTransportMode[]
  bonus?: boolean
}

export interface GameCareerObjectiveResult extends GameCareerObjective {
  value: number
  met: boolean
  /** Avancement vers la cible, de 0 à 1. */
  progress: number
}

export type GameCareerThemeId =
  | 'BUS_NETWORK'
  | 'TRAM_LINE'
  | 'METRO_NETWORK'
  | 'MESHED_NETWORK'
  | 'RER_MISSIONS'
  | 'REGIONAL_RAIL'
  | 'BUDGET_RECOVERY'
  | 'SERVICE_QUALITY'
  | 'WATER_AND_CABLE'
  | 'GRAND_PROJECT'

export type GameCareerMilestoneId = 'RENNES' | 'BORDEAUX' | 'LYON' | 'ZURICH' | 'PARIS'

export type GameCareerTier = 1 | 2 | 3 | 4 | 5 | 6

export type GameCareerEmployerKind = 'CITY' | 'METROPOLIS' | 'AGGLOMERATION' | 'REGION' | 'AUTHORITY'

/** Ville du catalogue : tout ce qu'il faut pour ouvrir la carte et écrire le contrat. */
export interface GameCareerCity {
  id: string
  cityName: string
  countryName: string
  countryCode: string
  adminName: string | null
  longitude: number
  latitude: number
  population: number
  tier: GameCareerTier
  /** Fleuve, lac ou mer : navettes fluviales possibles. */
  water?: boolean
  /** Relief marqué : téléphérique possible. */
  hills?: boolean
  /** Nœud ferroviaire : missions RER et TER pertinentes. */
  rail?: boolean
  employer: GameCareerEmployerKind
}

/** Une ligne du réseau de référence tracé par le bureau d'études. */
export interface GameCareerPotentialLine {
  mode: GameTransportMode
  stations: number
  lengthKm: number
  /** Travaux et matériel roulant. */
  cost: number
  passengers: number
  /** Les principaux secteurs traversés. */
  through: string[]
}

/**
 * Étude d'opportunité : un réseau de référence crédible dans le budget, simulé
 * avec le moteur du jeu. Les objectifs de fréquentation en sont une part.
 */
export interface GameCareerPotential {
  version: 1
  passengers: number
  stations: number
  municipalities: number
  lines: GameCareerPotentialLine[]
  /** Part du budget que le réseau de référence s'autorise. */
  budget: number
  spent: number
  /** Habitants du périmètre. */
  population: number
  /** Habitants des secteurs traversés par le réseau de référence. */
  populationServed: number
  /** Recalculée sur les vraies localités au moment de la prise de poste. */
  refined?: boolean
}

export type GameCareerDifficulty = 'EASY' | 'STANDARD' | 'HARD'

/** Un contrat proposé ou signé. Tout le texte s'écrit depuis ces données. */
export interface GameCareerContract {
  version: 2
  id: string
  kind: 'GENERATED' | 'MILESTONE'
  milestoneId?: GameCareerMilestoneId | null
  tier: GameCareerTier
  theme: GameCareerThemeId
  cityId: string
  world: Omit<GameWorldTerritorySettings, 'version' | 'displayName' | 'preferredLocale' | 'placeAnchors'> & { displayName?: string | null }
  employer: GameCareerEmployerKind
  durationDays: number
  startingCapital: number
  economyProfile: GameEconomyProfile
  eventFrequency: GameEventFrequency
  allowedModes: GameTransportMode[]
  objectives: GameCareerObjective[]
  /** Rémunération de la mission, versée à la fin du contrat. */
  salary: number
  /** Prime maximale, versée selon les étoiles. */
  primeMax: number
  /** Réputation de référence (une étoile). */
  reputationBase: number
  /** Grade requis pour signer (index). */
  requiredGradeIndex: number
  /** Phrase d'ouverture du brief choisie à la génération. */
  briefVariant?: number
  offeredAt: string
  /** Exigence du contrat : objectifs et rémunération en dépendent. */
  difficulty?: GameCareerDifficulty
  /** Étude d'opportunité qui a fixé les objectifs de fréquentation. */
  potential?: GameCareerPotential | null
  /** Proposition reçue, ou réponse à une candidature spontanée. */
  source?: 'OFFER' | 'APPLICATION'
  /** Objectif de voyageurs revu à la baisse par l'étude de terrain (valeur d'origine). */
  revisedFrom?: number | null
}

export type GameCareerOutcome = 'SUCCESS' | 'FAILED' | 'RESIGNED' | 'BANKRUPT'

/** Ce que la fin du contrat change pour le personnage. Calculé une fois, rejoué à l'identique. */
export interface GameCareerSettlement {
  outcome: GameCareerOutcome
  salaryPaid: number
  primePaid: number
  reputationBefore: number
  reputationAfter: number
  reputationDelta: number
  gradeBefore: number
  gradeAfter: number
  echelonBefore: number
  echelonAfter: number
  failStreakAfter: number
  warning: boolean
  dismissed: boolean
  promoted: boolean
  /** Dette laissée à la ville à la fin (emprunts + découvert). */
  debtLeft?: number
  /** Part de la prime retenue à cause de cette dette. */
  debtPrimeCut?: number
  /** Réputation non gagnée à cause de cette dette. */
  debtReputationCut?: number
}

export interface GameCareerResult {
  status: 'PASSED' | 'FAILED' | 'RESIGNED'
  /** `RESTART` : le joueur recommence le contrat en cours (une tentative de plus). */
  reason: 'DEADLINE' | 'EARLY' | 'RESIGNED' | 'BANKRUPT' | 'RESTART'
  stars: 0 | 1 | 2 | 3
  score: number
  finishedDay: number
  daysUsed: number
  early: boolean
  objectives: GameCareerObjectiveResult[]
  finishedAt: string
  settlement: GameCareerSettlement
  /** Date de jeu à la fin du contrat (AAAA-MM-JJ). */
  finishedOn?: string
  /**
   * Échec ou faillite : le personnage choisit de réessayer ou d'abandonner.
   * Tant qu'il n'a pas choisi, rien n'est inscrit au parcours.
   */
  decision?: 'PENDING' | 'RETRY' | 'ABANDON' | null
  /** Tentatives encore possibles après celle-ci. */
  retriesLeft?: number
}

export type GameCareerRuntimeStatus = 'ACTIVE' | 'PASSED' | 'FAILED' | 'RESIGNED'

/** Le contrat en cours, rangé dans la sauvegarde de la partie. */
export interface GameCareerRuntime {
  version: 2
  profileId: string
  contract: GameCareerContract
  /** Le personnage au moment de la signature : sert au calcul de la fin et à la restauration. */
  profileSnapshot: GameCareerProfile
  startDay: number
  endDay: number
  /** Tentative en cours : 1 pour la première, puis 2 et 3 après un échec. */
  attempt?: number
  status: GameCareerRuntimeStatus
  briefSeen: boolean
  /** Après le rapport, la ville peut continuer en partie libre. */
  freePlay: boolean
  /** Objectifs déjà signalés comme atteints, avec le jour (alertes Prévenu). */
  announced: Array<{ id: string; day: number }>
  result: GameCareerResult | null
  /** Part de la journée en cours déjà écoulée (0 à 1) : la reprise ne remet pas l'horloge à zéro. */
  clockDayProgress?: number
}

export interface GameCareerSignature {
  /** Tracé SVG (attribut d) dans une boîte 0..width × 0..height. */
  d: string
  width: number
  height: number
}

export interface GameCareerIdentity {
  civility: GameCareerCivility
  firstName: string
  lastName: string
  /** Code pays ISO à deux lettres. */
  nationality: string
  background: GameCareerBackground
  signature: GameCareerSignature | null
  /** Teinte de l'avatar, 0 à 359. */
  hue: number
}

export interface GameCareerContractSummary {
  id: string
  kind: GameCareerContract['kind']
  milestoneId?: GameCareerMilestoneId | null
  tier: GameCareerTier
  theme: GameCareerThemeId
  cityId: string
  cityName: string
  countryCode: string
  durationDays: number
}

export type GameCareerHistoryKind = 'START' | 'SIGNED' | 'CONTRACT' | 'PROMOTION' | 'WARNING' | 'DISMISSAL'

export interface GameCareerHistoryEntry {
  id: string
  kind: GameCareerHistoryKind
  at: string
  /** Date dans le temps du jeu (AAAA-MM-JJ). */
  gameDate?: string
  gradeIndex: number
  echelon: number
  contract?: GameCareerContractSummary
  outcome?: GameCareerOutcome
  stars?: number
  score?: number
  salaryPaid?: number
  primePaid?: number
  reputationDelta?: number
  daysUsed?: number
}

export interface GameCareerActiveContract {
  contract: GameCareerContract
  saveId: string
  signedAt: string
}

export type GameCareerApplicationReason =
  | 'ACCEPTED'
  | 'ACCEPTED_LOWER_PAY'
  | 'ACCEPTED_TRIAL'
  | 'NO_NEED'
  | 'TOO_JUNIOR'
  | 'BAD_MEMORY'
  | 'NOT_SELECTED'
  | 'ALREADY_OFFERED'

/** Une candidature spontanée envoyée à une ville, et sa réponse. */
export interface GameCareerApplication {
  id: string
  cityId: string
  cityName: string
  countryCode: string
  /** Mission proposée par le personnage, si elle a été précisée. */
  theme: GameCareerThemeId | null
  round: number
  sentAt: string
  sentOn: string
  accepted: boolean
  reason: GameCareerApplicationReason
  /** Contrat proposé en retour. */
  contractId: string | null
}

export type GameCareerNotificationKind = 'WELCOME' | 'OFFERS' | 'APPLICATION' | 'RESULT' | 'RETRY' | 'PROMOTION' | 'WARNING' | 'DISMISSAL' | 'REVISION'

/** Un message de la boîte de réception Notifications. */
export interface GameCareerNotification {
  id: string
  kind: GameCareerNotificationKind
  at: string
  /** Date dans le temps du jeu (AAAA-MM-JJ). */
  gameDate: string
  title: string
  /** Phrases courtes, traduites une par une à l'affichage. */
  lines: string[]
  read: boolean
  tone: 'good' | 'bad' | 'neutral'
  contractId?: string | null
}

export interface GameCareerProfile {
  version: 2
  id: string
  /** Graine des offres : chaque carrière a ses propres propositions. */
  seed: string
  createdAt: string
  updatedAt: string
  identity: GameCareerIdentity
  reputation: number
  /** Échecs ou résiliations d'affilée. Au troisième, licenciement. */
  failStreak: number
  /** Tirage des offres en cours ; augmente après chaque contrat. */
  offerRound: number
  /** Les propositions affichées, conservées telles quelles jusqu'au prochain tirage. */
  offers: GameCareerContract[]
  /** Nouvelles propositions encore possibles avant le prochain contrat. */
  refreshesLeft: number
  active: GameCareerActiveContract | null
  history: GameCareerHistoryEntry[]
  /** Patrimoine : salaires et primes cumulés. */
  earnings: number
  /** Contrats marquants réussis (au moins une étoile). */
  milestonesDone: GameCareerMilestoneId[]
  /** Villes des derniers contrats, pour varier les propositions. */
  recentCityIds: string[]
  /**
   * Date de la carrière dans le temps du jeu (AAAA-MM-JJ) : la date réelle à la
   * création, puis la date de fin de chaque contrat. Le contrat suivant commence là.
   */
  calendarDate: string
  /** Candidatures spontanées, des plus récentes aux plus anciennes. */
  applications: GameCareerApplication[]
  /** Candidatures encore possibles avant le prochain contrat. */
  applicationsLeft: number
  notifications: GameCareerNotification[]
}
