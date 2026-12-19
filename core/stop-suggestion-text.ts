export function normalizeStopSuggestionText(
  value: string,
) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('fr')
    .replace(/[’']/g, '')
    .replace(/[–—‑-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

