/**
 * Mode carrière — propositions de contrat, générées sans fin à partir de la
 * graine du personnage, de son grade et de son parcours d'origine.
 * Le même tirage donne toujours les mêmes propositions.
 */
import {
  CAREER_CITIES,
  CAREER_DIFFICULTIES,
  CAREER_MILESTONES,
  CAREER_MILESTONE_WORLD_OVERRIDES,
  CAREER_PRIME_RATIO,
  CAREER_REFRESHES_PER_ROUND,
  CAREER_THEMES,
  CAREER_TIERS,
  careerPassengerTarget,
  getCareerCity,
  type CareerThemeDefinition,
} from '../../config/career'
import { estimateCareerPotential } from './potential'
import { careerBriefOpenerCount, careerWaterOpenerIndex } from './text'
import { careerContractMunicipalities } from './world'
import {
  careerEchelonPayFactor,
  careerRequiredGradeForTier,
  careerStanding,
} from './progression'
import type {
  GameCareerCity,
  GameCareerContract,
  GameCareerDifficulty,
  GameCareerMilestoneId,
  GameCareerObjective,
  GameCareerPotential,
  GameCareerProfile,
  GameCareerThemeId,
  GameCareerTier,
} from '../../types/career'
import type { GameMunicipality } from '../../types/territory'
import type { GameTransportMode } from '../../types/network'

function fnv1a(value: string) {
  let hash = 0x811c9dc5
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193)
  }
  return hash >>> 0
}

function mulberry32(seed: number) {
  let value = seed >>> 0
  return () => {
    value += 0x6D2B79F5
    let result = value
    result = Math.imul(result ^ (result >>> 15), result | 1)
    result ^= result + Math.imul(result ^ (result >>> 7), result | 61)
    return ((result ^ (result >>> 14)) >>> 0) / 4294967296
  }
}

export function careerRandom(seed: string) {
  return mulberry32(fnv1a(seed))
}

function pick<T>(random: () => number, values: readonly T[]): T {
  return values[Math.min(values.length - 1, Math.floor(random() * values.length))]!
}

function weightedPick<T>(random: () => number, values: readonly T[], weight: (value: T) => number): T {
  const weights = values.map(value => Math.max(0, weight(value)))
  const total = weights.reduce((sum, value) => sum + value, 0)
  if (total <= 0) return pick(random, values)
  let roll = random() * total
  for (let index = 0; index < values.length; index += 1) {
    roll -= weights[index]!
    if (roll <= 0) return values[index]!
  }
  return values[values.length - 1]!
}

function shuffle<T>(random: () => number, values: readonly T[]): T[] {
  const copy = values.slice()
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const other = Math.floor(random() * (index + 1))
    ;[copy[index], copy[other]] = [copy[other]!, copy[index]!]
  }
  return copy
}

const roundTo = (value: number, step: number) => Math.round(value / step) * step

/** Habitants du périmètre, comme le calcule la carte mondiale à partir de la ville centre. */
export function careerTerritoryPopulation(population: number, radiusKm: number) {
  const central = Math.max(0, population) * (1 + Math.min(2.45, radiusKm / 38))
  const sparse = 35_000 + radiusKm * radiusKm * 46
  return Math.round(Math.max(25_000, Math.min(45_000_000, Math.max(central, sparse))))
}

function themeFitsCity(theme: CareerThemeDefinition, city: GameCareerCity) {
  if (theme.requires === 'rail') return Boolean(city.rail)
  if (theme.requires === 'waterOrHills') return Boolean(city.water || city.hills)
  return true
}

function themeModes(theme: CareerThemeDefinition, city: GameCareerCity): GameTransportMode[] {
  if (theme.id !== 'WATER_AND_CABLE') return theme.modes.slice()
  return theme.modes.filter(mode => (mode !== 'FERRY' || city.water) && (mode !== 'CABLE' || city.hills))
}

function worldOf(city: GameCareerCity, radiusKm: number): GameCareerContract['world'] {
  return {
    cityName: city.cityName,
    countryName: city.countryName,
    countryCode: city.countryCode,
    adminName: city.adminName,
    longitude: city.longitude,
    latitude: city.latitude,
    radiusKm,
    estimatedPopulation: city.population,
    osmType: 'R',
    osmId: null,
  }
}

interface GenerationContext {
  profile: GameCareerProfile
  echelon: number
  now: string
  usedCities: Set<string>
  usedThemes: Set<string>
}

export interface CareerContractOptions {
  difficulty?: GameCareerDifficulty
  /** Ville imposée (candidature spontanée). */
  city?: GameCareerCity
  /** Mission souhaitée, si la ville s'y prête. */
  theme?: GameCareerThemeId | null
  source?: GameCareerContract['source']
  /** Rémunération ajustée (contrat sous le grade du personnage, poste à l'essai). */
  payFactor?: number
}

/** Étude d'opportunité sur les secteurs du périmètre (ou ceux donnés). */
export function careerPotentialFor(
  contract: Pick<GameCareerContract, 'world' | 'allowedModes' | 'theme' | 'startingCapital'>,
  municipalities: GameMunicipality[] = careerContractMunicipalities(contract),
): GameCareerPotential {
  return estimateCareerPotential({
    municipalities,
    center: { longitude: contract.world.longitude, latitude: contract.world.latitude },
    allowedModes: contract.allowedModes,
    theme: contract.theme,
    capital: contract.startingCapital,
  })
}

/**
 * Une cible ne doit jamais dépasser ce que le réseau de référence peut faire
 * dans le budget : pas trois lignes de métro quand il n'en finance qu'une.
 */
export function clampObjectiveToPotential(objective: GameCareerObjective, potential: GameCareerPotential): GameCareerObjective {
  const lines = potential.lines.length
  const clamp = (value: number) => ({ ...objective, target: Math.max(1, Math.round(value)) })
  switch (objective.metric) {
    case 'OPERATIONAL_LINES': return clamp(Math.min(objective.target, Math.max(2, lines)))
    case 'MODE_LINES': {
      const count = potential.lines.filter(line => !objective.modes?.length || objective.modes.includes(line.mode)).length
      return clamp(Math.min(objective.target, Math.max(1, count)))
    }
    case 'STATIONS': return clamp(Math.min(objective.target, Math.max(4, Math.round(potential.stations * 0.85))))
    case 'MUNICIPALITIES_SERVED': return clamp(Math.min(objective.target, Math.max(2, Math.round(potential.municipalities * 0.9))))
    case 'INTERCHANGES': return clamp(Math.min(objective.target, Math.max(1, lines - 1)))
    default: return objective
  }
}

/** Un contrat généré pour un niveau donné. */
export function buildGeneratedContract(context: GenerationContext, tier: GameCareerTier, random: () => number, id: string, options: CareerContractOptions = {}): GameCareerContract {
  const background = context.profile.identity.background
  const recent = new Set(context.profile.recentCityIds.slice(0, 2))
  const fresh = (item: GameCareerCity) => !context.usedCities.has(item.id) && !recent.has(item.id)
  let cities = options.city ? [options.city] : CAREER_CITIES.filter(item => item.tier === tier && fresh(item))
  if (!cities.length) cities = CAREER_CITIES.filter(item => Math.abs(item.tier - tier) <= 1 && fresh(item))
  if (!cities.length) cities = CAREER_CITIES.filter(item => item.tier === tier)

  // On tire d'abord la mission, puis une ville qui s'y prête.
  const themesForTier = CAREER_THEMES.filter(theme => tier >= theme.tiers[0] && tier <= theme.tiers[1] && cities.some(item => themeFitsCity(theme, item)))
  const wanted = options.theme ? themesForTier.find(theme => theme.id === options.theme) : null
  const freshThemes = themesForTier.filter(theme => !context.usedThemes.has(theme.id))
  const theme = wanted ?? weightedPick(random, freshThemes.length ? freshThemes : themesForTier.length ? themesForTier : CAREER_THEMES.filter(item => cities.some(city => themeFitsCity(item, city))), item => item.affinity?.[background] ?? 1)
  const city = pick(random, cities.filter(item => themeFitsCity(theme, item)).length ? cities.filter(item => themeFitsCity(theme, item)) : cities)
  context.usedCities.add(city.id)
  context.usedThemes.add(theme.id)

  const difficulty = options.difficulty ?? 'STANDARD'
  const difficultyDefinition = CAREER_DIFFICULTIES[difficulty]
  const tierDefinition = CAREER_TIERS[tier]
  const radiusKm = tierDefinition.radiusKm
  const [capitalMin, capitalMax] = tierDefinition.capital
  const startingCapital = roundTo((capitalMin + (capitalMax - capitalMin) * random()) * (theme.capitalFactor ?? 1), 100_000_000)
  const durationDays = tierDefinition.durationDays + pick(random, [-1, 0, 0, 1, 2])
  const modes = themeModes(theme, city)
  const world = worldOf(city, radiusKm)
  const potential = careerPotentialFor({ world, allowedModes: modes, theme: theme.id, startingCapital })
  const targetContext = {
    tier,
    territoryPopulation: careerTerritoryPopulation(city.population, radiusKm),
    capital: startingCapital,
    echelon: context.echelon,
    potential,
    difficulty,
  }
  const objectiveOf = (template: CareerThemeDefinition['main'][number], objectiveId: string, bonus: boolean): GameCareerObjective => {
    const objective: GameCareerObjective = { id: objectiveId, metric: template.metric, direction: template.direction, target: Math.round(template.target(targetContext)) }
    if (template.modes?.length) {
      const kept = template.modes.filter(mode => modes.includes(mode))
      objective.modes = kept.length ? kept : template.modes.slice()
    }
    if (bonus) objective.bonus = true
    return clampObjectiveToPotential(objective, potential)
  }
  const objectives = [
    ...theme.main.map((template, index) => objectiveOf(template, `m${index + 1}`, false)),
    ...shuffle(random, theme.bonus).slice(0, 2).map((template, index) => objectiveOf(template, `b${index + 1}`, true)),
  ]

  const payFactor = careerEchelonPayFactor(context.echelon) * difficultyDefinition.pay * (options.payFactor ?? 1)
  const salary = roundTo(tierDefinition.salary * payFactor * (durationDays / tierDefinition.durationDays) * (0.92 + 0.16 * random()), 100)
  const briefVariant = theme.id === 'WATER_AND_CABLE' ? careerWaterOpenerIndex(city) : Math.floor(random() * careerBriefOpenerCount(theme.id))

  return {
    version: 2,
    id,
    kind: 'GENERATED',
    milestoneId: null,
    tier,
    theme: theme.id,
    cityId: city.id,
    world,
    employer: city.employer,
    durationDays,
    startingCapital,
    economyProfile: theme.economyProfile ?? tierDefinition.economyProfile,
    eventFrequency: tierDefinition.eventFrequency,
    allowedModes: modes,
    objectives,
    salary,
    primeMax: roundTo(salary * CAREER_PRIME_RATIO, 100),
    reputationBase: Math.round(tierDefinition.reputationBase * difficultyDefinition.reputation),
    requiredGradeIndex: careerRequiredGradeForTier(tier),
    briefVariant,
    offeredAt: context.now,
    difficulty,
    potential,
    source: options.source ?? 'OFFER',
    revisedFrom: null,
  }
}

/** Les cinq contrats d'origine, proposés quand le personnage atteint leur niveau. */
export function buildMilestoneContract(milestoneId: GameCareerMilestoneId, profile: GameCareerProfile, echelon: number, now: string): GameCareerContract | null {
  const milestone = CAREER_MILESTONES.find(item => item.id === milestoneId)
  const city = milestone ? getCareerCity(milestone.cityId) : null
  if (!milestone || !city) return null
  const tierDefinition = CAREER_TIERS[milestone.tier]
  const override = CAREER_MILESTONE_WORLD_OVERRIDES[milestone.id]
  const world = worldOf(city, milestone.radiusKm)
  if (override) Object.assign(world, override)
  const salary = roundTo(tierDefinition.salary * 1.2 * careerEchelonPayFactor(echelon) * milestone.durationDays / tierDefinition.durationDays, 100)
  const allowedModes = milestone.allowedModes.slice()
  const potential = careerPotentialFor({ world, allowedModes, theme: milestone.theme, startingCapital: milestone.startingCapital })
  const share = CAREER_DIFFICULTIES.STANDARD.target
  const objectives = milestone.objectives.map((objective) => {
    const copy: GameCareerObjective = objective.modes ? { ...objective, modes: objective.modes.slice() } : { ...objective }
    // Les cibles de fréquentation d'origine étaient écrites à la main : elles
    // suivent désormais le potentiel réel de la ville.
    if (copy.metric === 'DAILY_PASSENGERS') copy.target = careerPassengerTarget(potential.passengers * share)
    return clampObjectiveToPotential(copy, potential)
  })
  return {
    version: 2,
    id: `milestone-${milestone.id.toLowerCase()}-${profile.offerRound}`,
    kind: 'MILESTONE',
    milestoneId: milestone.id,
    tier: milestone.tier,
    theme: milestone.theme,
    cityId: city.id,
    world,
    employer: city.employer,
    durationDays: milestone.durationDays,
    startingCapital: milestone.startingCapital,
    economyProfile: milestone.economyProfile,
    eventFrequency: milestone.eventFrequency,
    allowedModes,
    objectives,
    salary,
    primeMax: roundTo(salary * CAREER_PRIME_RATIO, 100),
    reputationBase: Math.round(tierDefinition.reputationBase * 1.2),
    requiredGradeIndex: careerRequiredGradeForTier(milestone.tier),
    briefVariant: 0,
    offeredAt: now,
    difficulty: 'STANDARD',
    potential,
    source: 'OFFER',
    revisedFrom: null,
  }
}

/** Prochain contrat marquant à proposer : le premier pas encore réussi, s'il est à la portée du grade. */
export function nextCareerMilestone(profile: GameCareerProfile, maxTier: GameCareerTier): GameCareerMilestoneId | null {
  const next = CAREER_MILESTONES.find(item => !profile.milestonesDone.includes(item.id))
  return next && next.tier <= maxTier ? next.id : null
}

/**
 * Le tableau des propositions : cinq contrats, tous au niveau du personnage
 * (jamais en dessous une fois promu), d'exigences différentes, plus un
 * contrat du niveau suivant à décrocher (verrouillé tant que le grade ne suffit pas).
 */
export function generateCareerOffers(profile: GameCareerProfile, now = new Date()): GameCareerContract[] {
  const standing = careerStanding(profile.reputation, profile.identity.civility)
  const draw = CAREER_REFRESHES_PER_ROUND - Math.max(0, Math.min(CAREER_REFRESHES_PER_ROUND, profile.refreshesLeft))
  const random = careerRandom(`${profile.seed}|${profile.offerRound}|${draw}`)
  const iso = now.toISOString()
  const context: GenerationContext = {
    profile,
    echelon: standing.echelon,
    now: iso,
    usedCities: new Set(),
    usedThemes: new Set(),
  }
  const idOf = (slot: number) => `${profile.seed.slice(0, 8)}-${profile.offerRound}-${draw}-${slot}`
  const offers: GameCareerContract[] = []
  const milestoneId = nextCareerMilestone(profile, standing.maxTier)
  const milestone = milestoneId ? buildMilestoneContract(milestoneId, profile, standing.echelon, iso) : null
  if (milestone) {
    offers.push(milestone)
    context.usedCities.add(milestone.cityId)
    context.usedThemes.add(milestone.theme)
  }
  const top = standing.maxTier
  const reach = top < 6 ? Math.min(6, top + 1) as GameCareerTier : null
  const plan: Array<{ tier: GameCareerTier; difficulty: GameCareerDifficulty }> = [
    { tier: top, difficulty: 'STANDARD' },
    { tier: top, difficulty: 'EASY' },
    { tier: top, difficulty: 'HARD' },
    ...(milestone ? [] : [{ tier: top, difficulty: 'STANDARD' as const }]),
    reach ? { tier: reach, difficulty: 'STANDARD' as const } : { tier: top, difficulty: 'HARD' as const },
  ]
  plan.forEach((item, index) => offers.push(buildGeneratedContract(context, item.tier, random, idOf(index + 1), { difficulty: item.difficulty })))
  return offers
}

/** Le personnage peut-il signer ce contrat ? */
export function careerCanSign(profile: GameCareerProfile, contract: GameCareerContract) {
  return careerStanding(profile.reputation, profile.identity.civility).gradeIndex >= contract.requiredGradeIndex
}
