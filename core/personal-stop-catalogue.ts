import type { StopSuggestion, StopSuggestionMode } from './stop-suggestion-types.ts'
import { normalizeStopSuggestionText } from './stop-suggestion-text.ts'

export type PersonalStopPreset = {
  connections: Stop['$stop']['connections']
  nameStyle: Stop['$stop']['nameStyle'] | null
  subtitle: string
  placeName: string
  interestPoint: boolean
  preventSubtitleOverlapping: boolean
}

export type PersonalStopSuggestion =
  Omit<StopSuggestion, 'source'> & {
    source: 'PERSONAL'
    officialSuggestionId?: string | null

    /*
     * Copie riche de la station personnelle.
     *
     * Contrairement à `services`, ce preset conserve les objets CLU
     * complets : TGV / TER / OrlyBus, ornements, pictogrammes
     * personnalisés, indices personnalisés et images du nom.
     */
    preset?: PersonalStopPreset
  }

export function isValidPersonalStopSuggestion(
  value: unknown,
): value is PersonalStopSuggestion {
  if (
    !value
    || typeof value !== 'object'
  ) {
    return false
  }

  const candidate =
    value as Partial<PersonalStopSuggestion>

  return (
    candidate.source === 'PERSONAL'
    && typeof candidate.id === 'string'
    && typeof candidate.name === 'string'
    && Array.isArray(candidate.aliases)
    && Array.isArray(candidate.services)
  )
}

function getPersonalSuggestionScore(
  suggestion: PersonalStopSuggestion,
  query: string,
  currentMode: StopSuggestionMode | null,
  currentIndex: string | null,
) {
  const candidates = [
    suggestion.name,
    ...suggestion.aliases,
  ].map(
    normalizeStopSuggestionText,
  )

  let score = 0

  for (const candidate of candidates) {
    if (candidate === query) {
      score = Math.max(score, 1000)
      continue
    }

    if (candidate.startsWith(query)) {
      score = Math.max(score, 800)
      continue
    }

    const words =
      candidate.split(' ')

    if (
      words.some(
        word => word.startsWith(query),
      )
    ) {
      score = Math.max(score, 600)
      continue
    }

    if (candidate.includes(query)) {
      score = Math.max(score, 400)
    }
  }

  if (
    currentMode
    && currentIndex
    && suggestion.services.some(
      service =>
        service.served
        && service.mode
          === currentMode
        && service.index
          === currentIndex,
    )
  ) {
    score += 250
  }

  return score
}

export function searchPersonalStopSuggestions(
  suggestions: readonly PersonalStopSuggestion[],
  value: string,
  currentMode: StopSuggestionMode | null,
  currentIndex: string | null,
  limit = 6,
) {
  const query =
    normalizeStopSuggestionText(value)

  if (query.length < 2) {
    return []
  }

  return suggestions
    .map((suggestion) => {
      const score =
        getPersonalSuggestionScore(
          suggestion,
          query,
          currentMode,
          currentIndex,
        )

      if (score <= 0) {
        return null
      }

      return {
        suggestion,
        score,
      }
    })
    .filter(
      (result): result is {
        suggestion: PersonalStopSuggestion
        score: number
      } => result !== null,
    )
    .sort((a, b) => {
      if (a.score !== b.score) {
        return b.score - a.score
      }

      return a.suggestion.name.localeCompare(
        b.suggestion.name,
        'fr',
      )
    })
    .slice(0, limit)
    .map(result => result.suggestion)
}

export function cloneStopCatalogValue<T>(
  value: T,
): T {
  /*
   * Les données d'un arrêt CLU sont sérialisables en JSON.
   *
   * Cette copie profonde évite qu'une fiche personnelle stockée
   * en mémoire partage des références Vue avec l'arrêt actuellement
   * édité.
   */
  return JSON.parse(
    JSON.stringify(value),
  ) as T
}

/** Parse storage without creating shared references to the input string. */
export function parsePersonalStopSuggestions(raw: string | null): PersonalStopSuggestion[] {
  if (!raw) return []
  const parsed: unknown = JSON.parse(raw)
  return Array.isArray(parsed) ? parsed.filter(isValidPersonalStopSuggestion) : []
}
