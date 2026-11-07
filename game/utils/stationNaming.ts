import type { GameStationUrbanContext, GameTransportMode } from '../types/network'
import type { WorldPlaceContext } from './worldGazetteer'

/**
 * CLU Métropole 2.0 — noms de stations intelligents.
 *
 * Fini les noms inventés (« Les Tilleuls », « Tor Kiefern »…) : le jeu propose
 * d'abord ce qui existe vraiment autour du point posé, puis applique les règles
 * des vrais réseaux.
 *
 * 1. Une gare ou un arrêt existe déjà à proximité → son nom exact.
 * 2. Une gare de train dans une commune → le nom de la commune.
 * 3. Un quartier, un grand équipement, une place → leur vrai nom, préfixé par la
 *    commune quand on n'est pas dans la ville principale.
 * 4. En dernier recours seulement : « Commune – Centre » ou un point cardinal.
 *
 * Aucun doublon avec une autre station du réseau.
 */
export interface GameStationNameSuggestionInput {
  cityName?: string | null
  fallbackLocality?: string | null
  /** Commune de simulation contenant la station (plus fiable qu'un quartier). */
  municipalityName?: string | null
  context?: GameStationUrbanContext | null
  /** Lieux réels lus dans la tuile détaillée (gares, quartiers, équipements). */
  gazetteer?: WorldPlaceContext | null
  mode?: GameTransportMode | null
  longitude: number
  latitude: number
  usedNames?: string[]
  /**
   * Stations d'autres lignes toutes proches : en correspondance, le même nom est
   * la règle sur les vrais réseaux (« Bellevue » pour le tram comme le métro).
   */
  nearbyStationNames?: Array<{ name: string; distanceMeters: number }>
  /** Population de la commune : une grande ville n'est jamais répétée devant ses quartiers. */
  municipalityPopulation?: number | null
  /** Centre de la commune : oriente les replis (« Nord », « Centre »…) selon la vraie position. */
  localityCenter?: [number, number] | null
  /**
   * Territoire fictif (généré) : des noms évocateurs inventés sont acceptables.
   * Sur une vraie carte ils ne servent qu'en tout dernier recours.
   */
  fictionalTerritory?: boolean
  page?: number
  /** Langue locale du territoire, utilisée uniquement pour le style des noms générés. */
  locale?: string | null
}

interface Candidate {
  name: string
  score: number
}

type Lang = 'fr' | 'en' | 'de' | 'nl' | 'es' | 'it' | 'pt' | 'pl'

/** Noms évocateurs pour les villes fictives (et dernier recours). */
const INVENTED: Record<Lang, { forms: string[]; names: string[] }> = {
  fr: { forms: ['Les', 'Clos des', 'Jardins des', 'Coteaux des', 'Porte des', 'Square des', 'Rives des', 'Carrefour des'], names: ['Tilleuls', 'Ormes', 'Saules', 'Acacias', 'Érables', 'Moulins', 'Vignes', 'Sources', 'Ateliers', 'Pins', 'Prairies', 'Lavandières', 'Forges', 'Chênes'] },
  en: { forms: ['Gardens', 'Heights', 'Green', 'Cross', 'Park', 'Fields', 'Gate'], names: ['Willow', 'Oak', 'Maple', 'Mill', 'Ashby', 'Elm', 'Briar', 'Hawthorn', 'Fern', 'Kingsley', 'Larch'] },
  de: { forms: ['garten', 'höhe', 'platz', 'tor', 'feld', 'park', 'hof'], names: ['Linden', 'Eichen', 'Weiden', 'Mühlen', 'Quellen', 'Kiefern', 'Wiesen', 'Birken', 'Ahorn', 'Rosen'] },
  nl: { forms: ['hof', 'park', 'plein', 'poort', 'veld', 'laan'], names: ['Linden', 'Eiken', 'Wilgen', 'Molen', 'Bron', 'Dennen', 'Weide', 'Berken'] },
  es: { forms: ['Los', 'Jardines de los', 'Altos de los', 'Plaza de los', 'Paseo de los'], names: ['Tilos', 'Olmos', 'Sauces', 'Molinos', 'Pinos', 'Almendros', 'Naranjos', 'Cipreses'] },
  it: { forms: ['I', 'Giardini dei', 'Colle dei', 'Piazza dei', 'Borgo dei'], names: ['Tigli', 'Olmi', 'Salici', 'Mulini', 'Pini', 'Mandorli', 'Cipressi', 'Platani'] },
  pt: { forms: ['Os', 'Jardins dos', 'Altos dos', 'Largo dos', 'Bairro dos'], names: ['Olmos', 'Salgueiros', 'Moinhos', 'Pinheiros', 'Prados', 'Loureiros', 'Castanheiros'] },
  pl: { forms: ['Osiedle', 'Park', 'Plac', 'Ogrody'], names: ['Lipowe', 'Dębowe', 'Wierzbowe', 'Młyńskie', 'Sosnowe', 'Brzozowe', 'Klonowe'] },
}

function hashText(value: string) {
  let hash = 2166136261
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

function inventedNames(lang: Lang, seed: number) {
  const pool = INVENTED[lang]
  const out: string[] = []
  for (let index = 0; index < pool.forms.length * pool.names.length; index += 1) {
    const value = (seed + index * 7919) >>> 0
    const form = pool.forms[value % pool.forms.length]!
    const name = pool.names[Math.floor(value / pool.forms.length) % pool.names.length]!
    if (lang === 'de' || lang === 'nl') out.push(`${name}${form}`)
    else if (lang === 'en') out.push(`${name} ${form}`)
    else out.push(`${form} ${name}`)
  }
  return [...new Set(out)]
}

const WORDS: Record<Lang, { centre: string; north: string; south: string; east: string; west: string; townHall: string; station: string }> = {
  fr: { centre: 'Centre', north: 'Nord', south: 'Sud', east: 'Est', west: 'Ouest', townHall: 'Mairie', station: 'Gare' },
  en: { centre: 'Central', north: 'North', south: 'South', east: 'East', west: 'West', townHall: 'Town Hall', station: 'Station' },
  de: { centre: 'Zentrum', north: 'Nord', south: 'Süd', east: 'Ost', west: 'West', townHall: 'Rathaus', station: 'Bahnhof' },
  nl: { centre: 'Centrum', north: 'Noord', south: 'Zuid', east: 'Oost', west: 'West', townHall: 'Stadhuis', station: 'Station' },
  es: { centre: 'Centro', north: 'Norte', south: 'Sur', east: 'Este', west: 'Oeste', townHall: 'Ayuntamiento', station: 'Estación' },
  it: { centre: 'Centro', north: 'Nord', south: 'Sud', east: 'Est', west: 'Ovest', townHall: 'Municipio', station: 'Stazione' },
  pt: { centre: 'Centro', north: 'Norte', south: 'Sul', east: 'Este', west: 'Oeste', townHall: 'Câmara Municipal', station: 'Estação' },
  pl: { centre: 'Centrum', north: 'Północ', south: 'Południe', east: 'Wschód', west: 'Zachód', townHall: 'Ratusz', station: 'Dworzec' },
}

/** Séparateur commune / lieu selon les usages locaux. */
const SEPARATOR: Record<Lang, string> = { fr: ' – ', es: ' – ', it: ' – ', pt: ' – ', en: ' ', de: ' ', nl: ' ', pl: ' ' }

function language(value: string | null | undefined): Lang {
  const base = String(value ?? '').trim().toLocaleLowerCase().split(/[-_]/)[0]
  return (base && base in WORDS ? base : 'en') as Lang
}

function cleanPlaceName(value: string | undefined | null) {
  return String(value ?? '')
    .replace(/\s+/g, ' ')
    .replace(/^[-–—\s]+|[-–—\s]+$/g, '')
    .trim()
    .slice(0, 48)
}

function canonical(value: string) {
  return value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLocaleLowerCase().replace(/[^a-z0-9\p{L}]+/gu, ' ').trim()
}

function isRailMode(mode: GameTransportMode | null | undefined) {
  return mode === 'RER' || mode === 'TRAIN' || mode === 'TER' || mode === 'TGV'
}

function plausibleNamedPoi(value: string) {
  // Les grands équipements publics sont de bonnes références ; pas les commerces.
  return /\b(universit|university|college|campus|h[oô]pital|hospital|clinic|klinik|spital|gare|station|bahnhof|stazione|estaci[oó]n|estação|dworzec|stade|stadium|stadion|arena|mus[eé]e|museum|museo|teatro|theatre|theater|parc|park|jardin|garden|biblioth|library|biblioteca|rathaus|mairie|h[oô]tel de ville|town hall|ayuntamiento|municipio)\b/i.test(value)
}

/** « de » contracté à la française : du Rhône, de la Seine, des Prés, de l'Orne. */
function frenchOf(name: string) {
  if (/^le\s/i.test(name)) return `du ${name.slice(3)}`
  if (/^la\s/i.test(name)) return `de la ${name.slice(3)}`
  if (/^les\s/i.test(name)) return `des ${name.slice(4)}`
  if (/^l['’]/i.test(name)) return `de l’${name.slice(2)}`
  return /^[aeiouyhéèêâîôû]/i.test(name) ? `d’${name}` : `de ${name}`
}

const SQUARE_WORDS = /\b(place|platz|plaza|piazza|square|plein|praça|plac|rynek|largo|markt)\b/i

/** Supprime la commune en tête d'un nom réel déjà préfixé (« Zürich Stadelhofen » reste tel quel). */
function withLocality(lang: Lang, locality: string, name: string, plain: boolean) {
  if (plain || !locality) return name
  if (canonical(name).includes(canonical(locality))) return name
  return `${locality}${SEPARATOR[lang]}${name}`.slice(0, 60)
}

export function buildStationNameSuggestions(input: GameStationNameSuggestionInput) {
  const lang = language(input.locale)
  const words = WORDS[lang]
  const rail = isRailMode(input.mode)
  const mode = input.mode ?? null
  const context = input.context ?? null
  const gazetteer = input.gazetteer ?? null

  // Commune : la commune de simulation, sinon la localité la plus proche.
  const nearestTown = gazetteer?.localities.find(item => item.kind !== 'hamlet' && item.distanceMeters < 4_000)?.name
  const locality = cleanPlaceName(input.municipalityName)
    || cleanPlaceName(nearestTown)
    || cleanPlaceName(context?.localityName)
    || cleanPlaceName(input.fallbackLocality)
    || cleanPlaceName(input.cityName)
    || 'Métropole'
  const city = cleanPlaceName(input.cityName)
  const inMainCity = (Boolean(city) && canonical(locality) === canonical(city)) || Number(input.municipalityPopulation ?? 0) >= 250_000
  // Dans la ville principale, un quartier se suffit à lui-même (« Oerlikon »).
  const plainInCity = inMainCity
  const candidates: Candidate[] = []
  const add = (name: string, score: number) => {
    const value = cleanPlaceName(name).slice(0, 60)
    if (value.length >= 2) candidates.push({ name: value, score })
  }

  // 0. Station du réseau juste à côté : même nom pour une correspondance lisible.
  for (const nearby of input.nearbyStationNames ?? []) {
    if (nearby.distanceMeters <= 260) add(nearby.name, 136 - nearby.distanceMeters / 10)
  }

  // 1. Gares et arrêts existants.
  for (const stop of gazetteer?.stops ?? []) {
    const d = stop.distanceMeters
    if (rail) {
      if (stop.stopKind === 'RAIL' && d <= 650) add(stop.name, 130 - d / 8)
    }
    else if (mode === 'METRO') {
      if (stop.stopKind === 'METRO' && d <= 350) add(stop.name, 124 - d / 6)
      else if (stop.stopKind === 'RAIL' && d <= 320) add(stop.name, 112 - d / 6)
      else if (stop.stopKind === 'TRAM' && d <= 200) add(stop.name, 98 - d / 5)
    }
    else if (mode === 'TRAM' || mode === 'BRT') {
      if (stop.stopKind === 'TRAM' && d <= 260) add(stop.name, 124 - d / 5)
      else if (stop.stopKind === 'RAIL' && d <= 260) add(stop.name, 108 - d / 5)
      else if (stop.stopKind === 'BUS' && d <= 160) add(stop.name, 96 - d / 4)
    }
    else if (mode === 'BUS' || mode === 'CAR') {
      if (stop.stopKind === 'BUS' && d <= 180) add(stop.name, 124 - d / 4)
      else if ((stop.stopKind === 'TRAM' || stop.stopKind === 'RAIL') && d <= 200) add(stop.name, 104 - d / 4)
    }
    else if (mode === 'FERRY') {
      if (stop.stopKind === 'FERRY' && d <= 500) add(stop.name, 124 - d / 8)
    }
    else if (mode === 'CABLE') {
      if (stop.stopKind === 'CABLE' && d <= 400) add(stop.name, 124 - d / 8)
    }
  }

  // 2. La commune elle-même (gare de ville, station principale d'une commune).
  if (rail) add(locality, inMainCity ? 84 : 102)
  else if (!inMainCity) add(locality, 80)

  // 3. Quartiers réels.
  for (const quarter of gazetteer?.quarters ?? []) {
    if (quarter.distanceMeters > 950) continue
    add(withLocality(lang, locality, quarter.name, plainInCity && !rail), (rail ? 86 : 94) - quarter.distanceMeters / 25)
  }

  // 4. Grands équipements, places, parcs, cours d'eau (vrais noms).
  for (const landmark of gazetteer?.landmarks ?? []) {
    if (landmark.distanceMeters > 480) continue
    const bonus = ['college', 'hospital', 'stadium', 'museum', 'town_hall', 'aerodrome'].includes(landmark.kind) ? 8 : 0
    add(withLocality(lang, locality, landmark.name, plainInCity), 80 + bonus - landmark.distanceMeters / 15)
  }
  for (const poi of context?.poiNames ?? []) {
    const name = cleanPlaceName(poi)
    if (name && plausibleNamedPoi(name)) add(withLocality(lang, locality, name, plainInCity), 70)
  }
  for (const road of context?.roadNames ?? []) {
    const name = cleanPlaceName(road)
    if (!name || name.length < 4 || name.length > 34) continue
    // Noms d'itinéraires (« A – B », lignes de bac, numéros de route) : ignorés.
    if (/\s[-–—→]\s|\d{2,}/.test(name)) continue
    if (SQUARE_WORDS.test(name)) add(withLocality(lang, locality, name, plainInCity), rail ? 58 : 76)
    else if (!rail) add(withLocality(lang, locality, name, plainInCity), 56)
  }
  for (const park of context?.parkNames ?? []) {
    const name = cleanPlaceName(park)
    if (name) add(withLocality(lang, locality, name, plainInCity), 52)
  }
  for (const water of context?.waterNames ?? []) {
    const name = cleanPlaceName(water)
    if (!name) continue
    if (lang === 'fr') add(withLocality(lang, locality, `Quai ${frenchOf(name)}`, plainInCity), 30)
    else add(withLocality(lang, locality, name, false), 28)
  }

  // 5. Repli cohérent, orienté selon la vraie position dans la commune.
  const centre = input.localityCenter
  let nearCentre = true
  let heading: string | null = null
  if (centre) {
    const dx = (input.longitude - centre[0]) * 111_320 * Math.cos((input.latitude * Math.PI) / 180)
    const dy = (input.latitude - centre[1]) * 110_574
    nearCentre = Math.hypot(dx, dy) < 700
    if (!nearCentre) heading = Math.abs(dy) >= Math.abs(dx) ? (dy > 0 ? words.north : words.south) : (dx > 0 ? words.east : words.west)
  }
  add(`${locality}${SEPARATOR[lang]}${words.centre}`, nearCentre ? 36 : 24)
  if (!rail && lang === 'fr') add(`${words.townHall} de ${locality}`, nearCentre ? 34 : 22)
  else if (!rail) add(`${locality}${SEPARATOR[lang]}${words.townHall}`, nearCentre ? 34 : 22)
  for (const direction of [words.north, words.south, words.east, words.west]) add(`${locality}${SEPARATOR[lang]}${direction}`, direction === heading ? 35 : 14)

  // 6. Noms évocateurs : ville fictive, ou dernier recours pour éviter un doublon.
  const seed = hashText(`${input.longitude.toFixed(4)}:${input.latitude.toFixed(4)}`)
  inventedNames(lang, seed).forEach((name, index) => {
    if (input.fictionalTerritory) add(index < 6 ? name : withLocality(lang, locality, name, false), 30 - index * .01)
    else if (index < 8) add(withLocality(lang, locality, name, false), 4 - index * .01)
  })

  // Tri, dédoublonnage, exclusion des noms déjà pris par une autre station.
  const used = new Set((input.usedNames ?? []).map(name => canonical(name)))
  const seen = new Set<string>()
  const ranked = candidates
    .sort((a, b) => b.score - a.score)
    .filter(candidate => {
      const key = canonical(candidate.name)
      if (!key || seen.has(key) || used.has(key)) return false
      seen.add(key)
      return true
    })
    .map(candidate => candidate.name)

  const page = Math.max(0, Math.floor(input.page ?? 0))
  if (!ranked.length) return [`${locality}${SEPARATOR[lang]}${words.centre}`.slice(0, 60)]
  const start = (page * 4) % ranked.length
  const result: string[] = []
  for (let offset = 0; offset < ranked.length && result.length < 4; offset += 1) result.push(ranked[(start + offset) % ranked.length]!)
  return result
}
