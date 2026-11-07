import type { SocialPost } from '../engine/social'
import { computed, ref, watch } from 'vue'
import { currentGameLocale } from '../config/i18n'
import { buildSocialFeed, socialMood, socialTrends } from '../engine/social'
import { useGameClock } from './useGameClock'
import { useGameOperations } from './useGameOperations'
import { useGameSimulation } from './useGameSimulation'
import { useGameTerritory } from './useGameTerritory'
import { useMetropoleGame } from './useMetropoleGame'

/**
 * V2 — « Le Fil », partagé entre le panneau social et la barre de jeu
 * (pastille de nouveautés, bandeau des publications importantes).
 */
function createGameSocialFeed() {
  const game = useMetropoleGame()
  const simulation = useGameSimulation()
  const clock = useGameClock()
  const operations = useGameOperations()
  const territory = useGameTerritory()

  /** Granularité de 5 minutes de jeu : le fil ne se recalcule pas à chaque tic. */
  const minuteBucket = computed(() => Math.floor(clock.gameMinutes.value / 5) * 5)

  const cityName = computed(() => {
    const world = territory.worldSettings.value?.cityName
    if (world) return world
    try { return territory.territoryDefinition.value?.label ?? 'Métropole' } catch { return 'Métropole' }
  })

  /* Lignes ouvertes pendant la session : annoncées à l'heure exacte. */
  const openings = ref(new Map<string, { day: number, minute: number }>())
  const knownOperational = ref<Set<string> | null>(null)
  let knownSaveId: string | null = null
  watch(
    () => `${game.state.value.save?.id ?? ''}#${(game.state.value.save?.data.network.lines ?? []).filter(line => line.status === 'OPERATIONAL').map(line => line.id).join('|')}`,
    (key) => {
      const [saveId = '', value = ''] = key.split('#')
      const ids = new Set(value ? value.split('|') : [])
      if (saveId !== knownSaveId) {
        knownSaveId = saveId
        knownOperational.value = null
        openings.value = new Map()
      }
      if (knownOperational.value) {
        const day = Math.max(1, game.state.value.save?.data.simulationDay ?? 1)
        for (const id of ids) {
          if (!knownOperational.value.has(id)) openings.value.set(id, { day, minute: clock.gameMinutes.value })
        }
        openings.value = new Map(openings.value)
      }
      knownOperational.value = ids
    },
    { immediate: true },
  )

  const posts = computed<SocialPost[]>(() => {
    const save = game.state.value.save
    if (!save) return []
    let servedCodes = new Set<string>()
    try { servedCodes = new Set(territory.summary.value.municipalities.filter(item => item.stationCount > 0).map(item => item.code)) } catch { /* territoire pas encore chargé */ }
    return buildSocialFeed({
      day: Math.max(1, save.data.simulationDay || 1),
      minute: minuteBucket.value,
      locale: currentGameLocale(),
      cityName: cityName.value,
      lines: save.data.network.lines,
      walkingTransfers: save.data.network.walkingTransfers ?? [],
      report: simulation.lastDayReport.value ?? null,
      history: simulation.history.value ?? [],
      municipalities: territory.municipalities.value ?? [],
      servedMunicipalityCodes: servedCodes,
      disruptions: save.data.operations?.disruptions ?? [],
      overrides: save.data.operations?.tripOverrides ?? [],
      currentAbsoluteMinute: operations.currentAbsoluteMinute.value,
      openings: openings.value,
    })
  })

  const morale = computed(() => Number(simulation.networkMoraleScore.value ?? 62))
  const mood = computed(() => socialMood(posts.value, null, morale.value))
  const trends = computed(() => socialTrends(posts.value))

  /* Nouveautés non lues + dernière publication marquante pour le bandeau. */
  const seenIds = ref(new Set<string>())
  const initialized = ref(false)
  const latestHighlight = ref<SocialPost | null>(null)
  let highlightTimer: ReturnType<typeof setTimeout> | null = null

  watch(posts, (list) => {
    if (!initialized.value) {
      // Au chargement de la partie, tout ce qui existe déjà est considéré comme lu.
      seenIds.value = new Set(list.map(post => post.id))
      initialized.value = true
      return
    }
    const fresh = list.filter(post => !seenIds.value.has(post.id))
    const important = fresh.find(post => post.tone === 'DANGER' || post.tone === 'WARNING' || post.topic === 'OPENING' || post.topic === 'RECORD' || post.topic === 'MAYOR')
    if (important) {
      latestHighlight.value = important
      if (highlightTimer) clearTimeout(highlightTimer)
      highlightTimer = setTimeout(() => { latestHighlight.value = null }, 9000)
    }
  })

  watch(() => game.state.value.save?.id, () => {
    initialized.value = false
    seenIds.value = new Set()
    latestHighlight.value = null
  })

  const unreadCount = computed(() => posts.value.filter(post => !seenIds.value.has(post.id)).length)

  function markAllRead() {
    seenIds.value = new Set([...seenIds.value, ...posts.value.map(post => post.id)])
  }

  function dismissHighlight() {
    latestHighlight.value = null
  }

  return { posts, mood, morale, trends, unreadCount, latestHighlight, markAllRead, dismissHighlight }
}

type GameSocialFeed = ReturnType<typeof createGameSocialFeed>
let shared: GameSocialFeed | null = null

export function useGameSocialFeed() {
  if (!shared) shared = createGameSocialFeed()
  return shared
}
