/**
 * Mode carrière — textes des contrats, écrits en français. L'interface les
 * traduit comme le reste du jeu (lignes exactes et motifs de config/i18n).
 */
import { CAREER_MILESTONES, CAREER_POSITIONS, CAREER_THEME_TITLES } from '../../config/career'
import { formatGameCurrencyCompact, formatGameNumber } from '../../config/i18n'
import { getTransportModeDefinition } from '../../config/transportModes'
import type {
  GameCareerCity,
  GameCareerCivility,
  GameCareerContract,
  GameCareerObjective,
  GameCareerOutcome,
  GameCareerThemeId,
  GameCareerTier,
} from '../../types/career'

/** « de Rennes », « d’Angers », « du Mans », « des Sables ». */
export function frDe(name: string) {
  if (/^Le /.test(name)) return `du ${name.slice(3)}`
  if (/^Les /.test(name)) return `des ${name.slice(4)}`
  if (/^[aeiouyhàâäéèêëîïôöùûüœ]/i.test(name)) return `d’${name}`
  return `de ${name}`
}

/** « à Rennes », « au Mans », « aux Sables ». */
export function frA(name: string) {
  if (/^Le /.test(name)) return `au ${name.slice(3)}`
  if (/^Les /.test(name)) return `aux ${name.slice(4)}`
  return `à ${name}`
}

/** « À Rennes », « Au Mans » : en tête de phrase. */
function frACapital(name: string) {
  const value = frA(name)
  return value.charAt(0).toUpperCase() + value.slice(1)
}

export function careerEmployerName(contract: Pick<GameCareerContract, 'employer' | 'world'>) {
  const name = contract.world.cityName
  switch (contract.employer) {
    case 'METROPOLIS': return `Métropole ${frDe(name)}`
    case 'AGGLOMERATION': return `Agglomération ${frDe(name)}`
    case 'REGION': return `Région ${contract.world.adminName || name}`
    case 'AUTHORITY': return `Autorité des mobilités ${frDe(name)}`
    default: return `Ville ${frDe(name)}`
  }
}

export function careerPosition(contract: Pick<GameCareerContract, 'theme' | 'milestoneId'>, civility: GameCareerCivility) {
  const milestone = contract.milestoneId ? CAREER_MILESTONES.find(item => item.id === contract.milestoneId) : null
  const titles = milestone?.position ?? CAREER_POSITIONS[contract.theme]
  return titles[civility] ?? titles.M
}

export function careerContractTitle(contract: Pick<GameCareerContract, 'theme' | 'milestoneId'>) {
  const milestone = contract.milestoneId ? CAREER_MILESTONES.find(item => item.id === contract.milestoneId) : null
  return milestone?.title ?? CAREER_THEME_TITLES[contract.theme]
}

/* ---------- Brief : trois phrases, traduites une par une ---------- */

type Opener = (city: string) => string

const OPENERS: Record<GameCareerThemeId, Opener[]> = {
  BUS_NETWORK: [
    city => `${frACapital(city)}, les bus se perdent dans les embouteillages et les quartiers périphériques restent mal desservis.`,
    city => `Les élus ${frDe(city)} veulent un réseau de bus simple, lisible et fréquent.`,
  ],
  TRAM_LINE: [
    city => `${frACapital(city)}, le centre-ville étouffe sous la circulation et la ville mise sur le tramway.`,
    city => `Les élus ${frDe(city)} veulent leur tramway : un axe fort, rapide et bien relié aux bus.`,
  ],
  METRO_NETWORK: [
    city => `${frACapital(city)}, les axes de surface sont saturés : il est temps de passer sous terre.`,
    city => `Le projet de métro ${frDe(city)} attend depuis des années : il vous revient de le lancer.`,
  ],
  MESHED_NETWORK: [
    city => `${frACapital(city)}, presque chaque trajet demande un changement, et les correspondances sont mal pensées.`,
    city => `Les lignes ${frDe(city)} se croisent sans jamais se rencontrer.`,
  ],
  RER_MISSIONS: [
    city => `Les communes autour ${frDe(city)} veulent des trains rapides vers le centre sans perdre leur desserte locale.`,
    city => `${frACapital(city)}, les trains régionaux s’arrêtent partout et personne n’arrive à l’heure.`,
  ],
  REGIONAL_RAIL: [
    city => `Autour ${frDe(city)}, des dizaines de communes n’ont ni gare ni car fiable.`,
    city => `La région veut que chaque commune voisine soit reliée ${frA(city)} par le train ou par le car.`,
  ],
  BUDGET_RECOVERY: [
    city => `Le réseau ${frDe(city)} perd de l’argent chaque jour et la dette inquiète le conseil.`,
    city => `${frACapital(city)}, les finances des transports sont dans le rouge.`,
  ],
  SERVICE_QUALITY: [
    city => `${frACapital(city)}, les voyageurs se plaignent : retards, rames bondées, informations absentes.`,
    city => `Les usagers ${frDe(city)} ont perdu confiance dans leur réseau.`,
  ],
  WATER_AND_CABLE: [
    city => `${frACapital(city)}, l’eau sépare des quartiers qui vivent pourtant ensemble.`,
    city => `${frACapital(city)}, les collines isolent des quartiers entiers du centre.`,
  ],
  GRAND_PROJECT: [
    city => `${city} vous confie l’ensemble de son réseau, des bus de quartier aux trains de banlieue.`,
    city => `${frACapital(city)}, des millions de trajets chaque jour reposent sur des lignes au bord de la saturation.`,
  ],
}

const EXPECTATIONS: Record<GameCareerThemeId, string> = {
  BUS_NETWORK: 'On vous demande des lignes qui vont là où les gens vivent et travaillent, avec des bus qui passent souvent.',
  TRAM_LINE: 'Tracez des lignes de tram là où la demande est forte et rabattez les bus vers elles.',
  METRO_NETWORK: 'Le métro coûte cher : chaque station doit attirer du monde, et le chantier doit rester finançable.',
  MESHED_NETWORK: 'Construisez un réseau maillé où les lignes se croisent dans de vraies gares de correspondance.',
  RER_MISSIONS: 'Faites rouler omnibus et directs sur les mêmes voies, et gardez de la marge sur les tronçons chargés.',
  REGIONAL_RAIL: 'Ouvrez des lignes régionales qui desservent le plus de communes possible, sans saturer les voies.',
  BUDGET_RECOVERY: 'Votre mission : un réseau utile et à l’équilibre, avec un budget plus serré que d’habitude.',
  SERVICE_QUALITY: 'On attend de vous un service régulier, confortable et fiable, que les voyageurs recommandent.',
  WATER_AND_CABLE: 'Navettes fluviales ou téléphérique : franchissez les obstacles que le bus ne sait pas franchir.',
  GRAND_PROJECT: 'C’est le poste le plus exposé du métier : le conseil, la presse et les voyageurs vous regardent.',
}

const CLOSINGS: Record<GameCareerTier, string> = {
  1: 'C’est un premier poste : l’équipe est petite, mais on vous fait confiance.',
  2: 'Votre réputation vous précède : on attend des résultats rapides.',
  3: 'Le poste est exposé : les élus suivront chaque décision.',
  4: 'C’est un contrat de premier plan, avec un budget à la hauteur.',
  5: 'Peu de professionnels se voient confier un réseau de cette taille.',
  6: 'C’est l’un des contrats les plus convoités au monde.',
}

/** Index de la phrase d'ouverture, fixé à la génération du contrat. */
export function careerBriefOpenerCount(theme: GameCareerThemeId) {
  return OPENERS[theme].length
}

export function careerWaterOpenerIndex(city: Pick<GameCareerCity, 'water' | 'hills'>) {
  return city.water ? 0 : 1
}

/**
 * Le brief, phrase par phrase. Les contrats marquants gardent leur texte
 * d'origine, d'un seul tenant.
 */
export function careerBriefSentences(contract: GameCareerContract & { briefVariant?: number }) {
  if (contract.milestoneId) {
    const milestone = CAREER_MILESTONES.find(item => item.id === contract.milestoneId)
    if (milestone) return [milestone.brief]
  }
  const openers = OPENERS[contract.theme]
  const opener = openers[Math.max(0, Math.min(openers.length - 1, contract.briefVariant ?? 0))]!
  return [opener(contract.world.cityName), EXPECTATIONS[contract.theme], CLOSINGS[contract.tier]]
}

/* ---------- Objectifs ---------- */

function plural(count: number, singular: string, pluralForm: string) {
  return Math.abs(count) > 1 ? pluralForm : singular
}

function modeLinesTitle(objective: GameCareerObjective) {
  const n = objective.target
  const modes = objective.modes ?? []
  const key = [...modes].sort().join('+')
  if (key === 'TRAM') return `${n} ${plural(n, 'ligne', 'lignes')} de tram en service`
  if (key === 'METRO') return `${n} ${plural(n, 'ligne', 'lignes')} de métro en service`
  if (key === 'CABLE+FERRY') return `${n} ${plural(n, 'ligne', 'lignes')} de navette ou de téléphérique`
  if (key === 'TER+TRAIN') return `${n} ${plural(n, 'ligne', 'lignes')} de train régional en service`
  const labels = modes.map(mode => getTransportModeDefinition(mode).label).join(' ou ')
  return `${n} ${plural(n, 'ligne', 'lignes')} ${labels} en service`
}

/** Titre d'un objectif, avec les nombres au format de la langue choisie. */
export function careerObjectiveTitle(objective: GameCareerObjective) {
  const n = objective.target
  switch (objective.metric) {
    case 'OPERATIONAL_LINES': return `Mettre ${n} ${plural(n, 'ligne', 'lignes')} en service`
    case 'MODE_LINES': return modeLinesTitle(objective)
    case 'STATIONS': return `${n} stations desservies`
    case 'DAILY_PASSENGERS': return `${formatGameNumber(n)} voyageurs par jour`
    case 'MUNICIPALITIES_SERVED': return `Desservir ${n} communes`
    case 'SERVICE_QUALITY': return `Qualité de service d’au moins ${n}/100`
    case 'NETWORK_MORALE': return `Moral des voyageurs d’au moins ${n}/100`
    case 'DEMAND_SATISFACTION': return `${n} % de la demande transportée`
    case 'MIN_LINE_REGULARITY': return `Régularité d’au moins ${n} sur chaque ligne`
    case 'INTERCHANGES': return `${n} ${plural(n, 'gare', 'gares')} de correspondance`
    case 'MISSION_LINES': return n <= 1 ? 'Une ligne RER avec au moins deux missions' : `${n} lignes RER avec au moins deux missions`
    case 'MAX_TRACK_LOAD': return n >= 100 ? 'Aucune voie saturée' : `Voies chargées à ${n} % au plus`
    case 'DAILY_RESULT': return n <= 0 ? 'Un résultat du jour positif' : `Un résultat du jour d’au moins ${formatGameCurrencyCompact(n)}`
    case 'MAX_DEBT': return n <= 0 ? 'Finir sans dette' : `Dette sous ${formatGameCurrencyCompact(n)}`
  }
}

/* ---------- Divers ---------- */

export function careerOutcomeLabel(outcome: GameCareerOutcome) {
  switch (outcome) {
    case 'SUCCESS': return 'Contrat rempli'
    case 'FAILED': return 'Objectifs manqués'
    case 'RESIGNED': return 'Contrat résilié'
    case 'BANKRUPT': return 'Faillite du réseau'
  }
}

export function careerTierLabel(tier: GameCareerTier) {
  return `Niveau ${tier}`
}

export function careerCivilityLabel(civility: GameCareerCivility) {
  return civility === 'F' ? 'Madame' : civility === 'M' ? 'Monsieur' : ''
}
