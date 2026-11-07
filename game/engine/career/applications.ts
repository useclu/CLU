/**
 * Mode carrière — candidatures spontanées.
 *
 * Le personnage peut proposer ses services à n'importe quelle ville du
 * catalogue. C'est la ville qui décide, selon de vraies raisons :
 *   - la taille du réseau par rapport à l'expérience du personnage ;
 *   - un besoin réel en ce moment (toutes les villes n'ont pas un projet ouvert) ;
 *   - le souvenir d'un contrat raté chez elle ;
 *   - la concurrence d'autres candidats (plus rude après des échecs).
 * Une ville plus petite que le niveau du personnage accepte volontiers, mais au
 * salaire de sa taille ; une ville un cran au-dessus peut proposer un poste à
 * l'essai, rarement. Deux candidatures entre deux contrats, pas plus.
 */
import { CAREER_CITIES, CAREER_THEMES, getCareerCity } from '../../config/career'
import { buildGeneratedContract, careerRandom } from './offers'
import { careerStanding } from './progression'
import type {
  GameCareerApplication,
  GameCareerApplicationReason,
  GameCareerCity,
  GameCareerContract,
  GameCareerProfile,
  GameCareerThemeId,
} from '../../types/career'

export interface CareerApplicationOutcome {
  application: GameCareerApplication
  contract: GameCareerContract | null
}

/** Missions que cette ville peut confier au niveau demandé. */
export function careerApplicationThemes(city: GameCareerCity): GameCareerThemeId[] {
  return CAREER_THEMES
    .filter(theme => city.tier >= theme.tiers[0] && city.tier <= theme.tiers[1])
    .filter(theme => theme.requires === 'rail' ? Boolean(city.rail) : theme.requires === 'waterOrHills' ? Boolean(city.water || city.hills) : true)
    .map(theme => theme.id)
}

/** Ce que le personnage peut espérer d'une candidature, affiché avant l'envoi. */
export function careerApplicationOutlook(profile: GameCareerProfile, city: GameCareerCity) {
  const standing = careerStanding(profile.reputation, profile.identity.civility)
  const gap = city.tier - standing.maxTier
  if (gap >= 2) return 'OUT_OF_REACH' as const
  if (gap === 1) return 'TRIAL' as const
  if (gap < 0) return 'LOWER_PAY' as const
  return 'MATCH' as const
}

function lastContractIn(profile: GameCareerProfile, cityId: string) {
  return profile.history.slice(0, 40).find(entry => entry.kind === 'CONTRACT' && entry.contract?.cityId === cityId) ?? null
}

/**
 * Réponse de la ville. Déterministe pour un personnage, une ville et un tour
 * de propositions : on ne peut pas renvoyer sa candidature jusqu'à un oui.
 */
export function evaluateCareerApplication(
  profile: GameCareerProfile,
  cityId: string,
  theme: GameCareerThemeId | null,
  now = new Date(),
): CareerApplicationOutcome {
  const city = getCareerCity(cityId)
  if (!city) throw new Error('Cette ville ne fait pas partie du catalogue.')
  const standing = careerStanding(profile.reputation, profile.identity.civility)
  const random = careerRandom(`${profile.seed}|apply|${profile.offerRound}|${cityId}`)
  const gap = city.tier - standing.maxTier
  const application: GameCareerApplication = {
    id: `apply-${profile.offerRound}-${cityId}`,
    cityId,
    cityName: city.cityName,
    countryCode: city.countryCode,
    theme,
    round: profile.offerRound,
    sentAt: now.toISOString(),
    sentOn: profile.calendarDate,
    accepted: false,
    reason: 'NOT_SELECTED',
    contractId: null,
  }
  const refuse = (reason: GameCareerApplicationReason): CareerApplicationOutcome => ({ application: { ...application, reason }, contract: null })

  if (profile.offers.some(offer => offer.cityId === cityId)) return refuse('ALREADY_OFFERED')
  if (gap >= 2) return refuse('TOO_JUNIOR')
  const previous = lastContractIn(profile, cityId)
  if (previous && previous.outcome && previous.outcome !== 'SUCCESS') return refuse('BAD_MEMORY')
  // Toutes les villes n'ont pas un projet ouvert en ce moment.
  const need = random()
  if (need < 0.22) return refuse('NO_NEED')

  let chance = gap === 1 ? 0.15 + 0.55 * standing.progress : gap === 0 ? 0.72 : 0.9
  // Un contrat réussi chez elle rassure ; des échecs récents inquiètent.
  if (previous?.outcome === 'SUCCESS') chance += 0.15
  if (profile.failStreak >= 2) chance *= 0.6
  else if (profile.failStreak === 1) chance *= 0.85
  if (random() >= Math.min(0.97, chance)) return refuse('NOT_SELECTED')

  const themes = careerApplicationThemes(city)
  const wanted = theme && themes.includes(theme) ? theme : null
  const reason: GameCareerApplicationReason = gap === 1 ? 'ACCEPTED_TRIAL' : gap < 0 ? 'ACCEPTED_LOWER_PAY' : 'ACCEPTED'
  const contract = buildGeneratedContract(
    { profile, echelon: standing.echelon, now: now.toISOString(), usedCities: new Set(), usedThemes: new Set() },
    city.tier,
    random,
    `apply-${profile.seed.slice(0, 8)}-${profile.offerRound}-${cityId}`,
    {
      city,
      theme: wanted,
      source: 'APPLICATION',
      difficulty: 'STANDARD',
      // Poste à l'essai : un peu moins payé, mais ouvert au grade actuel.
      payFactor: gap === 1 ? 0.85 : 1,
    },
  )
  if (gap === 1) contract.requiredGradeIndex = Math.min(contract.requiredGradeIndex, standing.gradeIndex)
  return { application: { ...application, accepted: true, reason, contractId: contract.id }, contract }
}

/** Les villes du catalogue, regroupées pour l'écran de candidature. */
export function careerApplicationCities() {
  return CAREER_CITIES.slice().sort((a, b) => a.tier - b.tier || a.cityName.localeCompare(b.cityName))
}
