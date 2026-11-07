/**
 * Mode carrière — le périmètre mondial d'un contrat, et ses secteurs tels que
 * le jeu les génère quand aucune localité réelle n'a encore été lue.
 */
import { generateWorldTerritory, normalizeWorldTerritorySettings, worldPreferredLocale } from '../territory/world'
import type { GameCareerContract } from '../../types/career'
import type { GameMunicipality } from '../../types/territory'
import type { GameWorldTerritorySettings } from '../../types/worldTerritory'

export function careerContractWorldTerritory(contract: Pick<GameCareerContract, 'world'>): GameWorldTerritorySettings {
  const world = contract.world
  return normalizeWorldTerritorySettings({
    ...world,
    version: 1,
    displayName: world.displayName ?? [world.cityName, world.adminName, world.countryName].filter(Boolean).join(', '),
    preferredLocale: worldPreferredLocale(world.countryCode),
    placeAnchors: [{ name: world.cityName, longitude: world.longitude, latitude: world.latitude, kind: 'CITY', population: world.estimatedPopulation ?? null }],
  })!
}

const territoryCache = new Map<string, GameMunicipality[]>()

/** Secteurs du périmètre (sans les localités lues en ligne), mis en cache. */
export function careerContractMunicipalities(contract: Pick<GameCareerContract, 'world'>): GameMunicipality[] {
  const world = contract.world
  const key = `${world.countryCode}|${world.cityName}|${world.latitude.toFixed(4)}|${world.longitude.toFixed(4)}|${world.radiusKm}|${world.estimatedPopulation ?? ''}`
  const cached = territoryCache.get(key)
  if (cached) return cached
  const municipalities = generateWorldTerritory(careerContractWorldTerritory(contract)).municipalities
  territoryCache.set(key, municipalities)
  while (territoryCache.size > 24) {
    const oldest = territoryCache.keys().next().value
    if (oldest === undefined) break
    territoryCache.delete(oldest)
  }
  return municipalities
}
