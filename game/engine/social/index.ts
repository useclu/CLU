/**
 * CLU Métropole 2.0 — le réseau social du jeu (« Le Fil »).
 *
 * Les publications ne sont plus de simples messages de perturbation : usagers,
 * maires, presse locale, collectifs et comptes officiels réagissent à ce qui se
 * passe VRAIMENT dans la partie (rames bondées à l'heure de pointe, attentes,
 * correspondances trop longues, communes oubliées, nouvelles lignes, records…).
 *
 * Chaque publication qui signale un problème porte une piste concrète et une
 * cible (ligne, station, commune, panneau) : le joueur peut aller voir sur la
 * carte et agir.
 *
 * Les publications apparaissent au fil de la journée de jeu : celles d'une
 * heure de pointe ne sont visibles qu'une fois l'heure de pointe arrivée.
 * Tout est déterministe (même partie, même jour → mêmes publications).
 */
import type { GameManagementPanel } from '../../types/game'
import type { GameLine, GameStation, GameWalkingTransfer } from '../../types/network'
import type { GameManualDisruption, GameTripOverride } from '../../types/operations'
import type { GameLineDailySimulation, GameSimulationDayReport } from '../../types/simulation'
import type { GameMunicipality } from '../../types/territory'

export type SocialAuthorKind = 'LINE' | 'NETWORK' | 'RIDER' | 'MAYOR' | 'PRESS' | 'COLLECTIVE'
export type SocialTone = 'INFO' | 'WARNING' | 'DANGER' | 'POSITIVE'
export type SocialTopic =
  | 'CROWDING' | 'WAIT' | 'SHORTAGE' | 'REGULARITY' | 'STATION' | 'CONNECTION' | 'UNSERVED'
  | 'PRAISE' | 'OPENING' | 'PRESS' | 'RECORD' | 'SPACING' | 'DISRUPTION' | 'MAYOR'

export interface SocialAuthor {
  kind: SocialAuthorKind
  name: string
  handle: string
  initials: string
  hue: number
  verified: boolean
  /** Comptes de ligne : identité visuelle. */
  lineId?: string
}

export interface SocialHint {
  label: string
  panel?: GameManagementPanel
  intent?: 'CREATE_LINE' | 'OPEN_PANEL'
}

export interface SocialReply {
  id: string
  author: SocialAuthor
  text: string
  badge: string
}

export interface SocialPost {
  id: string
  day: number
  minute: number
  author: SocialAuthor
  tone: SocialTone
  topic: SocialTopic
  text: string
  hashtags: string[]
  lineId?: string
  stationId?: string
  municipalityCode?: string
  hint?: SocialHint
  replies: number
  reposts: number
  likes: number
  views: number
  /** Ressenti de -1 (colère) à +1 (enthousiasme). */
  sentiment: number
}

export interface SocialFeedInput {
  day: number
  minute: number
  locale: string
  cityName: string
  lines: GameLine[]
  walkingTransfers?: GameWalkingTransfer[]
  report: GameSimulationDayReport | null
  history: GameSimulationDayReport[]
  municipalities: GameMunicipality[]
  servedMunicipalityCodes: Set<string>
  disruptions: GameManualDisruption[]
  overrides: GameTripOverride[]
  currentAbsoluteMinute: number
  /** Lignes mises en service pendant la session (jour et minute de jeu). */
  openings?: ReadonlyMap<string, { day: number, minute: number }>
}

/* ---------------------------------------------------------
 * Hasard déterministe
 * --------------------------------------------------------- */

function hash(value: string) {
  let state = 2166136261
  for (let index = 0; index < value.length; index += 1) {
    state ^= value.charCodeAt(index)
    state = Math.imul(state, 16777619)
  }
  return state >>> 0
}

function pick<T>(seed: string, items: readonly T[]): T {
  return items[hash(seed) % items.length]!
}

function between(seed: string, min: number, max: number) {
  return min + (hash(seed) % Math.max(1, max - min + 1))
}

/* ---------------------------------------------------------
 * Langue
 * --------------------------------------------------------- */

type Lang = 'fr' | 'en'

function lang(locale: string): Lang {
  return String(locale).toLowerCase().startsWith('fr') ? 'fr' : 'en'
}

function clock(minute: number) {
  const value = ((Math.round(minute) % 1440) + 1440) % 1440
  return `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`
}

function compact(value: number, l: Lang) {
  const abs = Math.abs(value)
  const fmt = (n: number, digits: number) => n.toFixed(digits).replace(/\.0$/, '').replace('.', l === 'fr' ? ',' : '.')
  if (abs >= 1_000_000) return `${fmt(value / 1_000_000, abs >= 10_000_000 ? 0 : 1)} M`
  if (abs >= 1_000) return `${fmt(value / 1_000, abs >= 100_000 ? 0 : 1)} k`
  return String(Math.round(value))
}

function slug(value: string) {
  return value.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/gi, '').slice(0, 24)
}

function tag(value: string) {
  const cleaned = slug(value)
  return cleaned ? `#${cleaned}` : ''
}

/* ---------------------------------------------------------
 * Personnes
 * --------------------------------------------------------- */

const FIRST_NAMES: Record<string, readonly string[]> = {
  fr: ['Nora', 'Samir', 'Élodie', 'Thomas', 'Maya', 'Lucas', 'Inès', 'Hugo', 'Lina', 'Amine', 'Chloé', 'Mehdi', 'Sarah', 'Léa', 'Yanis', 'Camille', 'Jade', 'Rayan', 'Zoé', 'Arthur', 'Imane', 'Manon', 'Adel', 'Clara'],
  de: ['Lukas', 'Anna', 'Jonas', 'Lea', 'Noah', 'Mia', 'Elias', 'Emma', 'Luca', 'Sophie', 'Leon', 'Lina', 'Finn', 'Laura', 'Ben', 'Nina', 'Matteo', 'Sara', 'Nils', 'Jana'],
  en: ['Oliver', 'Amelia', 'Jack', 'Isla', 'Harry', 'Ava', 'George', 'Mia', 'Noah', 'Grace', 'Leo', 'Ella', 'Arthur', 'Lily', 'Oscar', 'Freya', 'Theo', 'Ruby', 'Ethan', 'Chloe'],
  es: ['Lucía', 'Hugo', 'Sofía', 'Martín', 'Paula', 'Mateo', 'Julia', 'Pablo', 'Carmen', 'Daniel', 'Alba', 'Leo', 'Valeria', 'Álvaro', 'Noa', 'Diego'],
  it: ['Giulia', 'Leonardo', 'Sofia', 'Francesco', 'Aurora', 'Lorenzo', 'Alice', 'Mattia', 'Ginevra', 'Andrea', 'Emma', 'Tommaso', 'Beatrice', 'Riccardo'],
  nl: ['Daan', 'Emma', 'Sem', 'Julia', 'Lucas', 'Mila', 'Finn', 'Tess', 'Levi', 'Sophie', 'Noah', 'Zoë', 'Bram', 'Sara'],
  pt: ['Maria', 'João', 'Leonor', 'Rodrigo', 'Matilde', 'Martim', 'Beatriz', 'Tomás', 'Carolina', 'Duarte', 'Inês', 'Afonso'],
  pl: ['Zuzanna', 'Jan', 'Julia', 'Antoni', 'Maja', 'Jakub', 'Zofia', 'Szymon', 'Hanna', 'Filip', 'Lena', 'Kacper'],
}

const HANDLE_TAILS = ['en_route', 'sur_le_quai', 'trajets', 'commute', 'mobilite', 'du_matin', 'pendulaire', 'rail', 'voyage', 'metro']

function rider(seed: string, territoryLocale: string): SocialAuthor {
  const pool = FIRST_NAMES[territoryLocale.slice(0, 2)] ?? FIRST_NAMES.fr!
  const first = pick(`${seed}:first`, pool)
  const initial = String.fromCharCode(65 + (hash(`${seed}:initial`) % 26))
  const tail = pick(`${seed}:tail`, HANDLE_TAILS)
  return {
    kind: 'RIDER',
    name: `${first} ${initial}.`,
    handle: `@${slug(first).toLowerCase()}_${tail}${between(`${seed}:num`, 7, 98)}`,
    initials: `${first[0]}${initial}`.toUpperCase(),
    hue: hash(`${seed}:hue`) % 360,
    verified: false,
  }
}

function lineAuthor(line: GameLine): SocialAuthor {
  return {
    kind: 'LINE',
    name: line.name || line.shortCode,
    handle: `@${slug(line.name || line.shortCode).toLowerCase() || 'ligne'}`,
    initials: line.shortCode.slice(0, 3),
    hue: 190,
    verified: true,
    lineId: line.id,
  }
}

function institution(kind: SocialAuthorKind, name: string, handle: string, hue: number): SocialAuthor {
  return { kind, name, handle, initials: name.replace(/[^A-Za-zÀ-ÿ ]/g, '').split(' ').filter(Boolean).map(word => word[0]).join('').slice(0, 2).toUpperCase(), hue, verified: kind !== 'COLLECTIVE' }
}

/* ---------------------------------------------------------
 * Outils réseau
 * --------------------------------------------------------- */

function allStations(line: GameLine): GameStation[] {
  const seen = new Set<string>()
  const result: GameStation[] = []
  for (const station of [...line.stations, ...(line.branches ?? []).flatMap(branch => branch.stations ?? [])]) {
    if (seen.has(station.id)) continue
    seen.add(station.id)
    result.push(station)
  }
  return result
}

function meters(a: { longitude: number, latitude: number }, b: { longitude: number, latitude: number }) {
  const rad = Math.PI / 180
  const x = (b.longitude - a.longitude) * Math.cos(((a.latitude + b.latitude) / 2) * rad) * 111_320
  const y = (b.latitude - a.latitude) * 110_574
  return Math.hypot(x, y)
}

function isRail(line: GameLine) {
  return line.mode === 'RER' || line.mode === 'TRAIN' || line.mode === 'TER' || line.mode === 'TGV'
}

function minimumSpacing(line: GameLine) {
  if (line.mode === 'METRO') return 420
  if (line.mode === 'TRAM') return 300
  if (line.mode === 'RER') return 1100
  if (line.mode === 'TRAIN' || line.mode === 'TER') return 1600
  if (line.mode === 'TGV') return 15_000
  return 0
}

function label(line: GameLine) {
  return line.shortCode && line.name && !line.name.includes(line.shortCode) ? `${line.name} (${line.shortCode})` : (line.name || line.shortCode)
}

/* ---------------------------------------------------------
 * Construction du fil
 * --------------------------------------------------------- */

interface Draft extends Omit<SocialPost, 'replies' | 'reposts' | 'likes' | 'views'> {
  audience: number
}

function engagement(draft: Draft): SocialPost {
  const base = Math.max(60, draft.audience)
  const heat = draft.tone === 'DANGER' ? 2.4 : draft.tone === 'WARNING' ? 1.6 : draft.tone === 'POSITIVE' ? 1.1 : 0.8
  const views = Math.round(base * (1.4 + (hash(`${draft.id}:v`) % 220) / 100))
  const replies = Math.max(1, Math.round(Math.sqrt(base) * 0.35 * heat * (0.7 + (hash(`${draft.id}:r`) % 60) / 100)))
  const likes = Math.max(2, Math.round(replies * (draft.tone === 'POSITIVE' ? 6 : 2.4) * (0.7 + (hash(`${draft.id}:l`) % 80) / 100)))
  const reposts = Math.round(replies * (0.15 + (hash(`${draft.id}:p`) % 30) / 100))
  const { audience: _audience, ...post } = draft
  return { ...post, replies, reposts, likes, views }
}

export function buildSocialFeed(input: SocialFeedInput): SocialPost[] {
  const l = lang(input.locale)
  const fr = l === 'fr'
  const territoryLocale = input.locale.slice(0, 2)
  const drafts: Draft[] = []
  const report = input.report
  const day = input.day
  const operational = input.lines.filter(line => line.status === 'OPERATIONAL')
  const lineById = new Map(input.lines.map(line => [line.id, line] as const))
  const reportByLine = new Map((report?.lines ?? []).map(item => [item.lineId, item] as const))
  const networkName = fr ? `Réseau ${input.cityName}` : `${input.cityName} Transit`
  const networkHandle = `@reseau_${slug(input.cityName).toLowerCase() || 'clu'}`
  const pressName = fr ? `Le Courrier de ${input.cityName}` : `${input.cityName} Daily`
  const pressHandle = `@${slug(input.cityName).toLowerCase()}_info`
  const collectiveName = fr ? `Collectif des usagers` : 'Riders Association'

  const push = (draft: Omit<Draft, 'day'> & { day?: number }) => drafts.push({ day, ...draft })

  // --- 1. Problèmes par ligne (d'après le dernier bilan quotidien) ---
  for (const line of operational) {
    const item: GameLineDailySimulation | undefined = reportByLine.get(line.id)
    if (!item) continue
    const audience = Math.max(80, item.passengers * 0.02 + allStations(line).length * 30)
    const bottleneck = [...(item.segments ?? [])].sort((a, b) => b.loadRate - a.loadRate)[0]
    const load = Math.max(item.networkLoadRate ?? 0, item.occupancyRate ?? 0, bottleneck?.loadRate ?? 0)
    const lineTag = tag(line.shortCode ? `Ligne${line.shortCode}` : line.name)

    if (load >= 0.92) {
      const peakMinute = between(`${day}:${line.id}:am`, 7 * 60 + 25, 8 * 60 + 45)
      const where = bottleneck ? (fr ? `entre ${bottleneck.fromStationName} et ${bottleneck.toStationName}` : `between ${bottleneck.fromStationName} and ${bottleneck.toStationName}`) : ''
      const missed = load >= 1.15 ? between(`${day}:${line.id}:miss`, 2, 4) : 1
      const text = fr
        ? pick(`${day}:${line.id}:crowd`, [
            `${label(line)} blindée à ${clock(peakMinute)} ${where}. ${missed > 1 ? `${missed} rames ratées` : 'Impossible de monter'}, on est collés aux portes 😩`,
            `Heure de pointe sur la ${line.shortCode || line.name} : ${where}, c'est la boîte à sardines. Il faut plus de trains.`,
            `${Math.round(load * 100)} % de remplissage ${where} ce matin. Ça ne peut pas durer.`,
          ])
        : pick(`${day}:${line.id}:crowd`, [
            `${label(line)} packed at ${clock(peakMinute)} ${where}. ${missed > 1 ? `Missed ${missed} trains` : 'Couldn\'t get on'} 😩`,
            `Rush hour on ${line.shortCode || line.name}: ${where} it's a sardine can. We need more trains.`,
          ])
      push({
        id: `crowd:${day}:${line.id}`,
        minute: peakMinute,
        author: rider(`${day}:${line.id}:crowd`, territoryLocale),
        tone: load >= 1.1 ? 'DANGER' : 'WARNING',
        topic: 'CROWDING',
        text,
        hashtags: [lineTag, fr ? '#heuredepointe' : '#rushhour'].filter(Boolean),
        lineId: line.id,
        hint: { label: fr ? 'Ajouter des rames ou renforcer la fréquence en pointe' : 'Add vehicles or raise peak frequency', panel: 'FLEET', intent: 'OPEN_PANEL' },
        sentiment: -0.7,
        audience,
      })
      if (load >= 1.05) {
        const pmMinute = between(`${day}:${line.id}:pm`, 17 * 60 + 20, 18 * 60 + 50)
        push({
          id: `crowd-pm:${day}:${line.id}`,
          minute: pmMinute,
          author: rider(`${day}:${line.id}:crowdpm`, territoryLocale),
          tone: 'WARNING',
          topic: 'CROWDING',
          text: fr ? `Rebelote ce soir à ${clock(pmMinute)} sur la ${line.shortCode || line.name}. Les quais débordent ${where}.` : `Same again tonight at ${clock(pmMinute)} on ${line.shortCode || line.name}. Platforms overflowing ${where}.`,
          hashtags: [lineTag].filter(Boolean),
          lineId: line.id,
          hint: { label: fr ? 'Renforcer le service du soir' : 'Strengthen evening service', panel: 'FLEET', intent: 'OPEN_PANEL' },
          sentiment: -0.6,
          audience,
        })
      }
    }

    if ((item.averageWaitMinutes ?? 0) >= 7) {
      const minute = between(`${day}:${line.id}:wait`, 9 * 60, 20 * 60)
      const station = item.busiestStationName || allStations(line)[0]?.name || ''
      const wait = Math.round(item.averageWaitMinutes)
      push({
        id: `wait:${day}:${line.id}`,
        minute,
        author: rider(`${day}:${line.id}:wait`, territoryLocale),
        tone: wait >= 12 ? 'DANGER' : 'WARNING',
        topic: 'WAIT',
        text: fr
          ? pick(`${day}:${line.id}:waittxt`, [`${wait} min d'attente à ${station} pour la ${line.shortCode || line.name}… sérieusement ?`, `Encore ${wait} minutes sur le quai de ${station}. Un train toutes les ${wait * 2} min, ce n'est pas un métro.`])
          : `${wait} min wait at ${station} for ${line.shortCode || line.name}… seriously?`,
        hashtags: [lineTag, tag(station)].filter(Boolean),
        lineId: line.id,
        hint: { label: fr ? 'Augmenter la fréquence de la ligne' : 'Increase line frequency', panel: 'NETWORK', intent: 'OPEN_PANEL' },
        sentiment: -0.55,
        audience,
      })
    }

    const shortage = Math.round((item.requiredVehicleCount ?? 0) - (item.availableVehicleCount ?? item.vehicleCount ?? 0))
    if (shortage > 0) {
      push({
        id: `shortage:${day}:${line.id}`,
        minute: between(`${day}:${line.id}:short`, 6 * 60 + 10, 7 * 60),
        author: lineAuthor(line),
        tone: 'WARNING',
        topic: 'SHORTAGE',
        text: fr ? `Information : ${shortage} rame${shortage > 1 ? 's' : ''} manque${shortage > 1 ? 'nt' : ''} aujourd'hui pour assurer le service prévu. Fréquence réduite, merci de votre compréhension.` : `Service notice: ${shortage} vehicle${shortage > 1 ? 's are' : ' is'} missing today. Reduced frequency.`,
        hashtags: [lineTag].filter(Boolean),
        lineId: line.id,
        hint: { label: fr ? 'Acheter ou réparer des rames' : 'Buy or repair vehicles', panel: 'FLEET', intent: 'OPEN_PANEL' },
        sentiment: -0.35,
        audience,
      })
    }

    if ((item.regularityScore ?? 100) < 70 || (item.cancelledTrips ?? 0) >= 3) {
      push({
        id: `regularity:${day}:${line.id}`,
        minute: between(`${day}:${line.id}:reg`, 8 * 60, 19 * 60),
        author: rider(`${day}:${line.id}:reg`, territoryLocale),
        tone: 'WARNING',
        topic: 'REGULARITY',
        text: fr ? `${item.cancelledTrips ? `${item.cancelledTrips} trains supprimés` : 'Retards en série'} sur la ${line.shortCode || line.name} aujourd'hui. Impossible de prévoir son trajet.` : `${item.cancelledTrips ? `${item.cancelledTrips} cancelled trains` : 'Delays everywhere'} on ${line.shortCode || line.name} today.`,
        hashtags: [lineTag].filter(Boolean),
        lineId: line.id,
        hint: { label: fr ? 'Améliorer la maintenance et la régulation' : 'Improve maintenance and regulation', panel: 'FLEET', intent: 'OPEN_PANEL' },
        sentiment: -0.5,
        audience,
      })
    }

    for (const station of item.stations ?? []) {
      if ((station.utilizationRate ?? 0) < 1.05) continue
      push({
        id: `station:${day}:${line.id}:${station.stationId}`,
        minute: between(`${day}:${station.stationId}:st`, 7 * 60 + 40, 9 * 60),
        author: rider(`${day}:${station.stationId}:st`, territoryLocale),
        tone: 'WARNING',
        topic: 'STATION',
        text: fr ? `La station ${station.stationName} est trop petite pour tout ce monde. Escaliers saturés, quai bondé 🚷` : `${station.stationName} station is far too small for this crowd 🚷`,
        hashtags: [tag(station.stationName)].filter(Boolean),
        lineId: line.id,
        stationId: station.stationId,
        hint: { label: fr ? 'Agrandir la station' : 'Expand the station', panel: 'NETWORK', intent: 'OPEN_PANEL' },
        sentiment: -0.45,
        audience: audience * 0.6,
      })
      break
    }

    // Vie ordinaire des quais : du monde, mais ça passe.
    const busiest = [...(item.stations ?? [])].sort((a, b) => (b.estimatedDailyFootfall ?? 0) - (a.estimatedDailyFootfall ?? 0))[0]
    if (busiest && load < 0.92 && (busiest.utilizationRate ?? 0) >= 0.45 && (busiest.utilizationRate ?? 0) < 1.05 && hash(`${day}:${line.id}:amb`) % 2 === 0) {
      const minute = between(`${day}:${line.id}:amb`, 7 * 60 + 40, 18 * 60 + 30)
      push({
        id: `ambient:${day}:${line.id}`,
        minute,
        author: rider(`${day}:${line.id}:amb`, territoryLocale),
        tone: 'INFO',
        topic: 'PRESS',
        text: fr
          ? pick(`${day}:${line.id}:ambtxt`, [`Gros monde à ${busiest.stationName} vers ${clock(minute)}, mais la ${line.shortCode || line.name} passe toutes les ${Math.max(2, Math.round(item.headwayMinutes ?? 6))} min, ça va.`, `${busiest.stationName} ce matin : quai plein, rame pleine, mais on monte. Classique.`, `Petit retard de ${between(`${day}:${line.id}:late`, 2, 4)} min à ${busiest.stationName}, rien de grave.`])
          : `Busy at ${busiest.stationName} around ${clock(minute)}, but trains every ${Math.max(2, Math.round(item.headwayMinutes ?? 6))} min.`,
        hashtags: [tag(busiest.stationName)].filter(Boolean),
        lineId: line.id,
        stationId: busiest.stationId,
        sentiment: 0.05,
        audience: audience * 0.5,
      })
    }

    // Ligne qui marche bien : on le dit aussi.
    if ((item.demandSatisfactionRate ?? 0) >= 0.95 && load >= 0.35 && load < 0.85 && (item.regularityScore ?? 100) >= 85 && (item.averageWaitMinutes ?? 99) < 6) {
      const minute = between(`${day}:${line.id}:praise`, 7 * 60, 21 * 60)
      const terminus = allStations(line)
      const from = terminus[0]?.name ?? ''
      const to = terminus[terminus.length - 1]?.name ?? ''
      push({
        id: `praise:${day}:${line.id}`,
        minute,
        author: rider(`${day}:${line.id}:praise`, territoryLocale),
        tone: 'POSITIVE',
        topic: 'PRAISE',
        text: fr
          ? pick(`${day}:${line.id}:praisetxt`, [`Franchement la ${line.shortCode || line.name} 👏 ${from} → ${to} en ${Math.round(item.effectiveTravelTimeMinutes)} min, à l'heure, de la place. Merci !`, `Petite pensée pour la ${line.shortCode || line.name} qui ne m'a jamais lâché cette semaine 💚`, `Depuis la ${line.shortCode || line.name}, j'ai arrêté la voiture. ${Math.round(item.effectiveTravelTimeMinutes)} min porte à porte.`])
          : `Honestly ${line.shortCode || line.name} 👏 ${from} → ${to} in ${Math.round(item.effectiveTravelTimeMinutes)} min, on time. Thanks!`,
        hashtags: [lineTag].filter(Boolean),
        lineId: line.id,
        sentiment: 0.8,
        audience,
      })
    }

    // Arrêts trop rapprochés pour le mode : les connaisseurs le remarquent.
    const stations = line.stations
    const spacing = minimumSpacing(line)
    if (spacing && stations.length >= 4 && day % 3 === hash(line.id) % 3) {
      let total = 0
      for (let index = 1; index < stations.length; index += 1) total += meters(stations[index - 1]!, stations[index]!)
      const average = total / (stations.length - 1)
      if (average < spacing * 0.7) {
        push({
          id: `spacing:${day}:${line.id}`,
          minute: between(`${day}:${line.id}:sp`, 12 * 60, 15 * 60),
          author: institution('COLLECTIVE', collectiveName, '@usagers_collectif', 32),
          tone: 'INFO',
          topic: 'SPACING',
          text: fr ? `${label(line)} : un arrêt tous les ${Math.round(average)} m en moyenne. Pour un ${isRail(line) ? 'train' : line.mode === 'METRO' ? 'métro' : 'tram'}, c'est trop : la ligne perd en vitesse ce qu'elle gagne en proximité.` : `${label(line)}: a stop every ${Math.round(average)} m on average. Too many for this mode.`,
          hashtags: [lineTag].filter(Boolean),
          lineId: line.id,
          hint: { label: fr ? 'Espacer ou fusionner des stations' : 'Space out or merge stations', panel: 'NETWORK', intent: 'OPEN_PANEL' },
          sentiment: -0.2,
          audience: audience * 0.5,
        })
      }
    }
  }

  // --- 2. Correspondances trop longues ou manquantes ---
  const transfers = input.walkingTransfers ?? []
  for (const transfer of transfers) {
    if (transfer.walkingMinutes < 5) continue
    const a = lineById.get(transfer.fromLineId)
    const b = lineById.get(transfer.toLineId)
    if (!a || !b || a.status !== 'OPERATIONAL' || b.status !== 'OPERATIONAL') continue
    const sa = allStations(a).find(station => station.id === transfer.fromStationId)
    const sb = allStations(b).find(station => station.id === transfer.toStationId)
    if (!sa || !sb) continue
    if (hash(`${day}:${transfer.id}`) % 3 !== 0) continue
    push({
      id: `transfer:${day}:${transfer.id}`,
      minute: between(`${day}:${transfer.id}:t`, 8 * 60, 19 * 60),
      author: rider(`${day}:${transfer.id}:t`, territoryLocale),
      tone: 'WARNING',
      topic: 'CONNECTION',
      text: fr ? `Correspondance ${sa.name} (${a.shortCode}) ↔ ${sb.name} (${b.shortCode}) : ${Math.round(transfer.walkingMinutes)} min de marche dehors. On nous vend ça comme une correspondance ? 🙄` : `Transfer ${sa.name} (${a.shortCode}) ↔ ${sb.name} (${b.shortCode}): ${Math.round(transfer.walkingMinutes)} min walk outside 🙄`,
      hashtags: [tag(sa.name)].filter(Boolean),
      lineId: a.id,
      stationId: sa.id,
      hint: { label: fr ? 'Faire une vraie station commune (correspondance quai à quai)' : 'Build a proper shared station', panel: 'NETWORK', intent: 'OPEN_PANEL' },
      sentiment: -0.4,
      audience: 220,
    })
  }

  // --- 3. Communes oubliées : maires et habitants ---
  // Deux élus au plus par jour, en tournant d'un jour à l'autre.
  const unserved = input.municipalities
    .filter(item => !input.servedMunicipalityCodes.has(item.code) && item.population >= 8000)
    .sort((a, b) => b.population - a.population)
    .slice(0, 10)
  const speaking = unserved.length
    ? [unserved[day % unserved.length]!, ...(unserved.length > 3 ? [unserved[(day * 7 + 3) % unserved.length]!] : [])]
    : []
  ;[...new Set(speaking)].forEach((municipality, index) => {
    const mayor = institution('MAYOR', fr ? `Mairie de ${municipality.name}` : `${municipality.name} City Hall`, `@mairie_${slug(municipality.name).toLowerCase()}`, 220)
    push({
      id: `mayor:${day}:${municipality.code}`,
      minute: between(`${day}:${municipality.code}:m`, 9 * 60 + 30, 12 * 60),
      author: mayor,
      tone: 'INFO',
      topic: 'MAYOR',
      text: fr
        ? pick(`${day}:${municipality.code}:mt`, [`${compact(municipality.population, l)} habitants et toujours aucune desserte. ${municipality.name} est prête à accueillir une station et à participer à son financement.`, `Nous demandons officiellement une ligne pour ${municipality.name}. Nos habitants passent chaque jour des heures dans les bouchons.`])
        : `${compact(municipality.population, l)} residents and still no service. ${municipality.name} is ready to host and co-fund a station.`,
      hashtags: [tag(municipality.name)].filter(Boolean),
      municipalityCode: municipality.code,
      hint: { label: fr ? `Desservir ${municipality.name}` : `Serve ${municipality.name}`, intent: 'CREATE_LINE' },
      sentiment: -0.25,
      audience: municipality.population * 0.02,
    })
    if (municipality.population >= 25_000 && index === 0) {
      push({
        id: `unserved:${day}:${municipality.code}`,
        minute: between(`${day}:${municipality.code}:u`, 7 * 60, 8 * 60 + 30),
        author: rider(`${day}:${municipality.code}:u`, territoryLocale),
        tone: 'WARNING',
        topic: 'UNSERVED',
        text: fr ? `Toujours 45 minutes de bouchons pour sortir de ${municipality.name} le matin. Un métro, un tram, n'importe quoi 🙏` : `Still 45 minutes of traffic to get out of ${municipality.name} every morning. Anything, please 🙏`,
        hashtags: [tag(municipality.name)].filter(Boolean),
        municipalityCode: municipality.code,
        hint: { label: fr ? `Créer une ligne vers ${municipality.name}` : `Create a line to ${municipality.name}`, intent: 'CREATE_LINE' },
        sentiment: -0.45,
        audience: municipality.population * 0.015,
      })
    }
  })

  // --- 4. Ouvertures de lignes ---
  const previous = input.history.length >= 2 ? input.history[input.history.length - 2] : null
  for (const line of operational) {
    const opened = input.openings?.get(line.id)
    const isNew = opened || (report && reportByLine.has(line.id) && previous && !previous.lines.some(item => item.lineId === line.id))
    if (!isNew) continue
    const openDay = opened?.day ?? day
    const openMinute = opened?.minute ?? 6 * 60
    const stations = allStations(line)
    push({
      id: `opening:${openDay}:${line.id}`,
      day: openDay,
      minute: openMinute,
      author: institution('NETWORK', networkName, networkHandle, 186),
      tone: 'POSITIVE',
      topic: 'OPENING',
      text: fr ? `🎉 La ${label(line)} est en service ! ${stations.length} stations de ${stations[0]?.name ?? ''} à ${line.stations[line.stations.length - 1]?.name ?? ''}. Bon voyage à toutes et à tous.` : `🎉 ${label(line)} is now open! ${stations.length} stations. Enjoy your ride.`,
      hashtags: [tag(`Ligne${line.shortCode}`), fr ? '#inauguration' : '#opening'].filter(Boolean),
      lineId: line.id,
      sentiment: 0.9,
      audience: 3000,
    })
    push({
      id: `opening-press:${openDay}:${line.id}`,
      day: openDay,
      minute: Math.min(1439, openMinute + 45),
      author: institution('PRESS', pressName, pressHandle, 12),
      tone: 'INFO',
      topic: 'PRESS',
      text: fr ? `Inauguration de la ${label(line)} ce matin : les premiers voyageurs saluent un trajet ${isRail(line) ? 'rapide' : 'pratique'}, les riverains attendent de voir les effets sur la circulation.` : `${label(line)} opened this morning: first riders praise the journey time.`,
      hashtags: [fr ? '#transports' : '#transit'],
      lineId: line.id,
      sentiment: 0.4,
      audience: 5000,
    })
  }

  // --- 5. La presse du matin : bilan de la veille, records ---
  if (report && report.passengers > 0) {
    const before = previous?.passengers ?? 0
    const delta = before > 0 ? (report.passengers - before) / before : 0
    const record = input.history.length >= 3 && input.history.every(item => item.passengers <= report.passengers)
    const critical = report.criticalLineCount ?? 0
    push({
      id: `press:${day}`,
      minute: 6 * 60 + 30,
      author: institution('PRESS', pressName, pressHandle, 12),
      tone: record ? 'POSITIVE' : critical > 0 ? 'WARNING' : 'INFO',
      topic: record ? 'RECORD' : 'PRESS',
      text: fr
        ? `${record ? '📈 Record : ' : ''}${compact(report.passengers, l)} voyageurs hier sur le réseau${before > 0 ? ` (${delta >= 0 ? '+' : ''}${Math.round(delta * 100)} %)` : ''}. ${critical > 0 ? `${critical} ligne${critical > 1 ? 's' : ''} en difficulté.` : 'Une journée sans incident majeur.'} Attente moyenne : ${Math.round(report.averageWaitMinutes)} min.`
        : `${record ? '📈 Record: ' : ''}${compact(report.passengers, l)} riders yesterday${before > 0 ? ` (${delta >= 0 ? '+' : ''}${Math.round(delta * 100)}%)` : ''}. Average wait ${Math.round(report.averageWaitMinutes)} min.`,
      hashtags: [tag(input.cityName), fr ? '#mobilité' : '#transit'].filter(Boolean),
      sentiment: record ? 0.5 : critical > 0 ? -0.2 : 0.1,
      audience: 6000,
    })
  }

  // --- 6. Perturbations et décisions d'exploitation (comptes officiels) ---
  const recent = input.currentAbsoluteMinute - 2 * 1440
  for (const disruption of input.disruptions) {
    if (disruption.endsAtAbsoluteMinute < recent) continue
    const line = lineById.get(disruption.lineId)
    if (!line) continue
    const start = disruption.startsAtAbsoluteMinute
    const status = disruption.suspended ? (fr ? 'Trafic interrompu' : 'Service suspended') : disruption.type === 'WORKS' ? (fr ? 'Travaux' : 'Works') : disruption.type === 'STAFF' ? (fr ? 'Mouvement social' : 'Strike') : (fr ? 'Trafic perturbé' : 'Disrupted')
    push({
      id: `disruption:${disruption.id}`,
      day: Math.floor(start / 1440) + 1,
      minute: start % 1440,
      author: lineAuthor(line),
      tone: disruption.suspended || disruption.severity === 'CRITICAL' ? 'DANGER' : 'WARNING',
      topic: 'DISRUPTION',
      text: `${status} — ${disruption.passengerMessage || (fr ? 'Prévoyez un temps de trajet supplémentaire. Nos équipes sont mobilisées.' : 'Allow extra travel time.')}`,
      hashtags: [tag(`Ligne${line.shortCode}`), fr ? '#infotrafic' : '#serviceupdate'].filter(Boolean),
      lineId: line.id,
      hint: { label: fr ? 'Gérer la perturbation au PCC' : 'Manage it from the control centre', panel: 'OPERATIONS', intent: 'OPEN_PANEL' },
      sentiment: -0.5,
      audience: 1200,
    })
  }
  for (const override of input.overrides.slice(-40)) {
    if (override.day < day - 1 || !(override.cancelled || override.delayMinutes >= 10 || override.shortTurnStationId)) continue
    const line = lineById.get(override.lineId)
    if (!line) continue
    push({
      id: `override:${override.id}`,
      day: override.day,
      minute: override.scheduledDepartureMinute,
      author: lineAuthor(line),
      tone: override.cancelled ? 'DANGER' : 'WARNING',
      topic: 'DISRUPTION',
      text: override.cancelled ? (fr ? `Le train de ${clock(override.scheduledDepartureMinute)} est supprimé. Prochain départ dans quelques minutes.` : `The ${clock(override.scheduledDepartureMinute)} train is cancelled.`) : (fr ? `Le train de ${clock(override.scheduledDepartureMinute)} circule avec ${Math.round(override.delayMinutes)} min de retard.` : `The ${clock(override.scheduledDepartureMinute)} train is running ${Math.round(override.delayMinutes)} min late.`),
      hashtags: [tag(`Ligne${line.shortCode}`)].filter(Boolean),
      lineId: line.id,
      sentiment: -0.3,
      audience: 600,
    })
  }

  // Seules les publications déjà « écrites » à l'heure de jeu actuelle sont visibles.
  const now = (day - 1) * 1440 + input.minute
  return drafts
    .filter(draft => (draft.day - 1) * 1440 + draft.minute <= now && (draft.day - 1) * 1440 + draft.minute >= now - 2 * 1440)
    .sort((a, b) => ((b.day - 1) * 1440 + b.minute) - ((a.day - 1) * 1440 + a.minute))
    .slice(0, 60)
    .map(engagement)
}

/**
 * Humeur des voyageurs (0 à 100) : le moral mesuré par la simulation, nuancé
 * par ce que disent réellement les usagers (les élus et la presse ne comptent
 * pas : ils parlent des communes, pas du voyage).
 */
export function socialMood(posts: readonly SocialPost[], lineId?: string | null, networkMorale = 62) {
  const relevant = posts.filter(post => (!lineId || post.lineId === lineId) && (post.author.kind === 'RIDER' || post.author.kind === 'COLLECTIVE'))
  if (!relevant.length) return Math.round(Math.max(0, Math.min(100, networkMorale)))
  let weight = 0
  let total = 0
  for (const post of relevant) {
    const w = 1 + Math.log10(1 + post.likes + post.replies)
    weight += w
    total += post.sentiment * w
  }
  const voices = 50 + (total / weight) * 50
  return Math.round(Math.max(0, Math.min(100, networkMorale * 0.55 + voices * 0.45)))
}

/** Mots-clés du moment. */
export function socialTrends(posts: readonly SocialPost[], limit = 5) {
  const counts = new Map<string, number>()
  for (const post of posts) {
    for (const hashtag of post.hashtags) counts.set(hashtag, (counts.get(hashtag) ?? 0) + 1 + post.replies / 50)
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([hashtag]) => hashtag)
}

/* ---------------------------------------------------------
 * Réponses (générées à la demande)
 * --------------------------------------------------------- */

const REPLIES: Record<Lang, Partial<Record<SocialTopic, readonly string[]>> & { default: readonly string[] }> = {
  fr: {
    CROWDING: ['Pareil ce matin, j\'ai laissé passer deux trains.', 'Il faut doubler les rames en pointe, c\'est évident.', 'Je pars 20 min plus tôt maintenant, c\'est ridicule.', 'Le pire c\'est entre 8 h et 8 h 30.', 'Et ils parlent d\'augmenter le prix du ticket…'],
    WAIT: ['À cette fréquence, autant marcher.', 'Le soir c\'est encore pire.', 'Ils ont réduit les passages ou quoi ?', 'Je confirme, 15 min hier aussi.'],
    CONNECTION: ['Sous la pluie c\'est un vrai calvaire.', 'Avec une poussette, impossible.', 'Une passerelle couverte, ce n\'est pas la mer à boire.', 'Je rate ma correspondance une fois sur deux.'],
    UNSERVED: ['On est des milliers dans ce cas.', 'Signé, pétition partagée 👍', 'Même un bus express ce serait un début.', 'Ça fait des années qu\'on attend.'],
    MAYOR: ['Enfin un élu qui bouge !', 'On attend des actes, pas des annonces.', 'Excellente initiative 👏', 'Et le financement ?'],
    PRAISE: ['Totalement d\'accord, cette ligne a changé mon quotidien.', 'Pareil ! Ponctuelle et propre.', 'Profitez-en avant que tout le monde s\'y mette 😄', 'Il en faudrait une comme ça chez moi.'],
    OPENING: ['Enfin ! 🎉', 'Testée ce matin, top.', 'Bravo aux équipes !', 'Elle passe à 5 min de chez moi, merci !'],
    PRESS: ['Intéressant, merci pour le suivi.', 'Les chiffres ne disent pas tout…', 'Belle progression 👏', 'Et les heures de pointe ?'],
    RECORD: ['Normal, le réseau devient enfin utile.', 'Record oui, mais à quel prix pour le confort ?', 'Bravo !'],
    DISRUPTION: ['Merci pour l\'info.', 'Encore ?!', 'Une estimation de reprise ?', 'Courage aux équipes sur place.'],
    SPACING: ['Tellement vrai, on s\'arrête tout le temps.', 'Pas d\'accord, la proximité c\'est important.', 'Un express en plus serait la solution.'],
    STATION: ['Les escaliers sont un goulot d\'étranglement.', 'Il faudrait au moins un deuxième accès.', 'Dangereux aux heures de pointe.'],
    SHORTAGE: ['Achetez des rames !', 'Encore un problème de matériel…', 'Merci de prévenir.'],
    REGULARITY: ['Impossible de prévoir son trajet.', 'Je suis arrivé en retard au travail, encore.', 'La maintenance, c\'est pour quand ?'],
    default: ['Merci pour l\'info.', 'Je partage.', 'Pareil de mon côté.', 'On verra demain.'],
  },
  en: {
    default: ['Thanks for sharing.', 'Same here.', 'Totally agree.', 'Let\'s see tomorrow.', 'This needs fixing.'],
    PRAISE: ['Same! Changed my commute.', 'Love this line.', 'We need one like it in my area.'],
    CROWDING: ['Missed two trains this morning too.', 'Double the trains at peak!', 'Leaving 20 min earlier now.'],
  },
}

export function buildSocialReplies(post: SocialPost, count: number, locale: string): SocialReply[] {
  const l = lang(locale)
  const pool = REPLIES[l][post.topic] ?? REPLIES[l].default
  const territoryLocale = locale.slice(0, 2)
  return Array.from({ length: Math.min(count, post.replies) }, (_, index) => {
    const author = rider(`${post.id}:reply:${index}`, territoryLocale)
    const text = pick(`${post.id}:reply:${index}:text`, pool)
    const badges = l === 'fr' ? ['', '', 'sur place', 'habitué', 'pendulaire', ''] : ['', '', 'on site', 'regular', 'commuter', '']
    return { id: `${post.id}:reply:${index}`, author, text, badge: pick(`${post.id}:reply:${index}:badge`, badges) }
  })
}
