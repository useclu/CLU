import { computed, ref, watch } from 'vue'
import { useGameOperations } from './useGameOperations'
import { useGameInfoCenter } from './useGameInfoCenter'
import { useGameEvents } from './useGameEvents'
import { useGameObjectives } from './useGameObjectives'
import { useGameEconomy } from './useGameEconomy'
import { useGameSocialFeed } from './useGameSocialFeed'
import { useMetropoleGame } from './useMetropoleGame'
import { useGameClock } from './useGameClock'
import { useGameCareer } from './useGameCareer'
import { careerObjectiveTitle } from '../engine/career'
import { formatGameCurrencyCompact } from '../config/i18n'
import type { GameManagementPanel } from '../types/game'

/**
 * V2 — « Prévenu » : ce qui se passe maintenant sur le réseau, en une colonne.
 *
 * Retards et perturbations en direct, missions presque accomplies, décisions
 * attendues, demandes des élus, ouvertures, trésorerie. Chaque alerte sait où
 * mener le joueur (carte ou module) : on agit en un clic.
 */
export type GameAlertTone = 'danger' | 'warn' | 'info' | 'good'
export type GameAlertKind = 'DISRUPTION' | 'PLANNED' | 'DELAY' | 'LINE' | 'MISSION' | 'MISSION_DONE' | 'DECISION' | 'REQUEST' | 'FINANCE' | 'OPENING' | 'SOCIAL' | 'OPPORTUNITY' | 'EVENT'

export interface GameAlert {
  id: string
  kind: GameAlertKind
  tone: GameAlertTone
  title: string
  text: string
  /** Libellé court de l'instant (« 07:42 », « Aujourd'hui »). */
  when: string
  lineId?: string
  stationId?: string
  /** Commune ou quartier concerné : « Carte » le montre et le surligne. */
  municipalityCode?: string
  panel?: GameManagementPanel
  /** Libellé de l'action principale. */
  action?: string
  priority: number
  /** Alerte issue des opportunités du monde (géré par l'écran de jeu). */
  pulseId?: string
  /** Onglet de la fiche ligne à ouvrir directement. */
  lineTab?: string
}

const KIND_LABELS: Record<GameAlertKind, string> = {
  DISRUPTION: 'Perturbation',
  PLANNED: 'Prévu',
  DELAY: 'Retard',
  LINE: 'Ligne',
  MISSION: 'Mission',
  MISSION_DONE: 'Mission accomplie',
  DECISION: 'Décision',
  REQUEST: 'Demande',
  FINANCE: 'Finances',
  OPENING: 'Ouverture',
  SOCIAL: 'Le Fil',
  OPPORTUNITY: 'Opportunité',
  EVENT: 'Événement',
}

export function gameAlertKindLabel(kind: GameAlertKind) {
  return KIND_LABELS[kind]
}

/** « Zürich attend », « Zürich et Uster attendent », « A, B, C et 2 autres attendent ». */
function requestNamesSentence(names: string[]) {
  if (!names.length) return 'Des communes attendent votre réponse.'
  if (names.length === 1) return `${names[0]} attend votre réponse.`
  const shown = names.slice(0, 3)
  const others = names.length - shown.length
  const list = others > 0
    ? `${shown.join(', ')} et ${others} ${others > 1 ? 'autres' : 'autre'}`
    : `${shown.slice(0, -1).join(', ')} et ${shown[shown.length - 1]}`
  return `${list} attendent votre réponse.`
}

function timeLabel(absoluteMinute: number) {
  const minute = ((Math.round(absoluteMinute) % 1440) + 1440) % 1440
  return `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`
}

function createGameAlerts() {
  const game = useMetropoleGame()
  const operations = useGameOperations()
  const info = useGameInfoCenter()
  const events = useGameEvents()
  const objectives = useGameObjectives()
  const economy = useGameEconomy()
  const social = useGameSocialFeed()
  const clock = useGameClock()
  const career = useGameCareer()

  const dismissed = ref(new Set<string>())
  const collapsed = ref(false)

  const lineName = (lineId?: string) => game.state.value.save?.data.network.lines.find(line => line.id === lineId)?.name ?? ''

  const all = computed<GameAlert[]>(() => {
    const save = game.state.value.save
    if (!save) return []
    const list: GameAlert[] = []
    const now = operations.currentAbsoluteMinute.value

    // 1. Perturbations en cours : retards et coupures, en direct.
    for (const item of operations.activeDisruptions.value) {
      const severe = item.suspended || item.severity === 'CRITICAL' || item.severity === 'MAJOR'
      list.push({
        id: `disruption:${item.id}`,
        kind: item.delayMinutes > 0 && !item.suspended ? 'DELAY' : 'DISRUPTION',
        tone: severe ? 'danger' : 'warn',
        title: item.suspended ? `${lineName(item.lineId)} interrompue` : item.delayMinutes > 0 ? `${lineName(item.lineId)} : +${item.delayMinutes} min` : item.title,
        text: item.passengerMessage || `${item.title} jusqu’à ${timeLabel(item.endsAtAbsoluteMinute)}${item.cancellationRate > 0 ? ` · ${Math.round(item.cancellationRate * 100)} % de courses supprimées` : ''}.`,
        when: timeLabel(item.startsAtAbsoluteMinute),
        lineId: item.lineId,
        panel: 'OPERATIONS',
        action: severe ? 'Réagir' : 'Voir au PCC',
        priority: severe ? 100 : 80,
      })
    }

    // 2. Perturbations qui démarrent dans l'heure.
    for (const item of operations.plannedDisruptions.value) {
      if (item.startsAtAbsoluteMinute - now > 90) continue
      list.push({
        id: `planned:${item.id}`,
        kind: 'PLANNED',
        tone: 'info',
        title: `${item.title} à ${timeLabel(item.startsAtAbsoluteMinute)}`,
        text: `${lineName(item.lineId)} · ${item.delayMinutes > 0 ? `+${item.delayMinutes} min prévues` : 'perturbation programmée'}.`,
        when: 'Bientôt',
        lineId: item.lineId,
        panel: 'OPERATIONS',
        action: 'Préparer',
        priority: 55,
      })
    }

    // 3. Décision attendue.
    const event = events.activeEvent.value
    if (event) {
      list.push({
        id: `decision:${event.id}`,
        kind: 'DECISION',
        tone: 'warn',
        title: event.title,
        text: event.description,
        when: 'Maintenant',
        panel: 'EVENTS',
        action: 'Décider',
        priority: 90,
      })
    }

    // 4. Lignes en difficulté, demandes des élus, trésorerie (centre d'informations).
    const requests: GameAlert[] = []
    for (const item of info.items.value) {
      if (item.category === 'MUNICIPALITY') {
        if (item.severity === 'INFO' && !/Proposition|Engagement/.test(item.title)) continue
        requests.push({
          id: `info:${item.id}`,
          kind: 'REQUEST',
          tone: item.severity === 'WARNING' || item.severity === 'CRITICAL' ? 'warn' : 'info',
          title: item.title,
          text: item.description,
          when: 'Aujourd’hui',
          municipalityCode: item.municipalityCode,
          panel: 'EVENTS',
          action: 'Répondre',
          priority: 50,
        })
        continue
      }
      if (item.category === 'FINANCE' && (item.severity === 'CRITICAL' || item.severity === 'WARNING')) {
        list.push({ id: `info:${item.id}`, kind: 'FINANCE', tone: item.severity === 'CRITICAL' ? 'danger' : 'warn', title: item.title, text: item.description, when: 'Aujourd’hui', panel: 'FINANCES', action: 'Ouvrir les finances', priority: item.severity === 'CRITICAL' ? 95 : 60 })
        continue
      }
      if (item.severity !== 'CRITICAL' && item.severity !== 'WARNING') continue
      if (item.id.startsWith('tracks:')) {
        list.push({ id: `info:${item.id}`, kind: 'LINE', tone: item.severity === 'CRITICAL' ? 'danger' : 'warn', title: item.title, text: item.description, when: 'Hier', lineId: item.lineId, panel: 'NETWORK', lineTab: 'TRACKS', action: 'Voir les voies', priority: item.severity === 'CRITICAL' ? 74 : 44 })
        continue
      }
      list.push({
        id: `info:${item.id}`,
        kind: 'LINE',
        tone: item.severity === 'CRITICAL' ? 'danger' : 'warn',
        title: item.title,
        text: item.description,
        when: 'Hier',
        lineId: item.lineId,
        stationId: item.stationId,
        panel: 'NETWORK',
        action: 'Ouvrir la ligne',
        priority: item.severity === 'CRITICAL' ? 75 : 45,
      })
    }

    // Les demandes des communes sont regroupées : une seule carte, pas une pile.
    if (requests.length === 1) list.push(requests[0]!)
    else if (requests.length > 1) {
      const names = [...new Set(requests.map(item => item.title.replace(/^(Proposition|Engagement)( de| d’| d')?\s*/i, '').trim()).filter(Boolean))]
      list.push({
        id: `requests:${requests.map(item => item.id).sort().join('|')}`,
        kind: 'REQUEST',
        tone: requests.some(item => item.tone === 'warn') ? 'warn' : 'info',
        title: `${requests.length} demandes des communes`,
        text: requestNamesSentence(names),
        when: 'Aujourd’hui',
        panel: 'EVENTS',
        action: 'Répondre',
        priority: 52,
      })
    }

    // 5. Trésorerie négative : le jour suivant est bloqué.
    if (!economy.unlimitedMoney.value && economy.balance.value < 0) {
      const left = economy.overdraftDaysLeft.value
      list.push({ id: `finance:negative:${left}`, kind: 'FINANCE', tone: 'danger', title: 'Trésorerie négative', text: `${left <= 1 ? 'Faillite à la fin de la journée' : `Faillite dans ${left} jours`} si elle reste dans le rouge. Le réseau continue de rouler : empruntez, vendez du matériel ou réduisez le service.`, when: 'Maintenant', panel: 'FINANCES', action: 'Ouvrir les finances', priority: 99 })
    }

    // 6. Missions : presque accomplies, ou accomplies aujourd'hui.
    if (save.data.freePlaySettings.objectivesEnabled !== false) {
      for (const item of objectives.objectives.value) {
        if (item.progress.ratio < 0.8 || item.progress.ratio >= 1) continue
        list.push({
          id: `mission:${item.definition.id}`,
          kind: 'MISSION',
          tone: 'good',
          title: `${item.definition.title} : ${Math.round(item.progress.ratio * 100)} %`,
          text: `${item.definition.description} Récompense : ${formatGameCurrencyCompact(item.definition.reward)}.`,
          when: 'En cours',
          panel: 'OBJECTIVES',
          action: 'Voir la mission',
          priority: 35,
        })
      }
      const day = save.data.simulationDay
      for (const item of objectives.recentCompleted.value) {
        if (item.completedDay !== day) continue
        list.push({ id: `mission-done:${item.id}`, kind: 'MISSION_DONE', tone: 'good', title: item.title, text: `+${formatGameCurrencyCompact(item.reward ?? 0)} versés sur votre trésorerie.`, when: 'Aujourd’hui', panel: 'OBJECTIVES', action: 'Voir', priority: 40 })
      }
    }

    // 6 bis. Carrière : objectifs du contrat atteints, contrat rempli, derniers jours.
    const runtime = save.data.career
    if (runtime && runtime.status === 'ACTIVE' && !runtime.freePlay) {
      const contractId = runtime.contract.id
      const results = career.objectives.value
      const day = save.data.simulationDay
      for (const item of runtime.announced) {
        if (item.day !== day) continue
        const objective = results.find(entry => entry.id === item.id)
        if (!objective) continue
        list.push({ id: `career:met:${contractId}:${item.id}`, kind: 'MISSION_DONE', tone: 'good', title: careerObjectiveTitle(objective), text: objective.bonus ? 'Objectif bonus atteint : une étoile de plus si vous le gardez jusqu’à la fin du contrat.' : 'Objectif du contrat atteint. Gardez-le jusqu’à la fin du contrat.', when: 'Aujourd’hui', panel: 'OBJECTIVES', action: 'Voir le contrat', priority: 44 })
      }
      const info = career.dayInfo.value
      if (career.mainMet.value) {
        list.push({ id: `career:ready:${contractId}`, kind: 'MISSION', tone: 'good', title: 'Contrat rempli', text: 'Les trois objectifs sont atteints. Déclarez le contrat terminé pour le bonus de temps, ou continuez pour les objectifs bonus.', when: 'Maintenant', panel: 'OBJECTIVES', action: 'Terminer', priority: 72 })
      }
      else if (info && day > runtime.startDay && info.left <= 3) {
        const missing = results.filter(entry => !entry.bonus && !entry.met).length
        list.push({ id: `career:deadline:${contractId}:${info.left}`, kind: 'MISSION', tone: 'warn', title: info.left <= 1 ? 'Dernière journée du contrat' : `Plus que ${info.left} journées`, text: `${missing} objectif${missing > 1 ? 's' : ''} encore à atteindre avant la fin du contrat.`, when: 'Contrat', panel: 'OBJECTIVES', action: 'Voir les objectifs', priority: 82 })
      }
    }

    // 7. Ouvertures imminentes.
    for (const line of save.data.network.lines) {
      if (line.status !== 'CONSTRUCTION' || (line.constructionDaysRemaining ?? 99) > 1) continue
      list.push({ id: `opening:${line.id}`, kind: 'OPENING', tone: 'info', title: `${line.name} ouvre demain`, text: 'Les travaux s’achèvent : la ligne sera mise en service au prochain jour.', when: 'Demain', lineId: line.id, panel: 'NETWORK', action: 'Voir la ligne', priority: 30 })
    }

    // 8. Le Fil : la dernière publication marquante.
    const post = social.latestHighlight.value
    if (post) {
      const tone: GameAlertTone = post.tone === 'DANGER' ? 'warn' : post.tone === 'POSITIVE' ? 'good' : 'info'
      list.push({ id: `social:${post.id}`, kind: 'SOCIAL', tone, title: post.author.name, text: post.text, when: timeLabel(post.minute), lineId: post.lineId, stationId: post.stationId, action: 'Lire le Fil', priority: post.tone === 'DANGER' ? 32 : 18 })
    }

    return list
      .filter(item => !dismissed.value.has(item.id))
      .sort((a, b) => b.priority - a.priority)
  })

  /* Nouvelles alertes depuis la dernière ouverture : pastille et mise en avant. */
  const seen = ref(new Set<string>())
  const freshIds = computed(() => new Set(all.value.filter(item => !seen.value.has(item.id)).map(item => item.id)))
  let lastSaveId: string | null = null
  watch(() => game.state.value.save?.id ?? null, id => {
    if (id === lastSaveId) return
    lastSaveId = id
    dismissed.value = new Set()
    seen.value = new Set(all.value.map(item => item.id))
  }, { immediate: true })

  function markSeen() {
    seen.value = new Set([...seen.value, ...all.value.map(item => item.id)])
  }
  function dismiss(id: string) {
    dismissed.value = new Set([...dismissed.value, id])
  }
  function dismissMany(ids: string[]) {
    if (!ids.length) return
    dismissed.value = new Set([...dismissed.value, ...ids])
  }
  function toggleCollapsed() {
    collapsed.value = !collapsed.value
    if (!collapsed.value) markSeen()
  }

  const urgentCount = computed(() => all.value.filter(item => item.tone === 'danger' || item.tone === 'warn').length)
  const clockLabel = computed(() => clock.timeLabel.value)

  return { alerts: all, freshIds, collapsed, urgentCount, clockLabel, dismiss, dismissMany, markSeen, toggleCollapsed }
}

type GameAlertsRuntime = ReturnType<typeof createGameAlerts>
let shared: GameAlertsRuntime | null = null

export function useGameAlerts() {
  if (!shared) shared = createGameAlerts()
  return shared
}
