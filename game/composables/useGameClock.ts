import { computed, watch, effectScope } from 'vue'
import { useState } from '#app'
import { useGameSimulation } from './useGameSimulation'
import { useMetropoleGame } from './useMetropoleGame'
import { useCluOnline } from './useCluOnline'

/**
 * V2 — un vrai rythme de journée.
 *
 * En solo, le temps passe beaucoup plus lentement qu'avant : on voit les rames
 * rouler, l'heure de pointe se remplir, le dernier train partir. Quatre vitesses
 * (×1 = une minute de jeu par seconde), et la nuit (1 h – 5 h, hors service)
 * file automatiquement en avance rapide.
 *
 * En partie En ligne, l'horloge garde le rythme historique : c'est celui que
 * le serveur CLU sait synchroniser aujourd'hui.
 */
export type GameClockSpeed = 0.5 | 1 | 2 | 3 | 10 | 30

export const SOLO_CLOCK_SPEEDS = [1, 3, 10, 30] as const
export const ONLINE_CLOCK_SPEEDS = [0.5, 1, 2] as const
/** Contrat de carrière : le temps ne s'arrête jamais, et ne file pas trop vite non plus. */
export const CAREER_CLOCK_SPEEDS = [1, 3, 10] as const
const DEFAULT_SOLO_SPEED: GameClockSpeed = 3
const DAY_MINUTES = 24 * 60

const ONLINE_DAY_DURATION_MS: Record<number, number> = {
  0.5: 180_000,
  1: 120_000,
  2: 60_000,
}

/** Solo : durée réelle d'une journée de jeu (×1 = 24 min, ×3 = 8 min, ×10 = 2 min 24, ×30 = 48 s). */
function soloDayDurationMs(speed: number) {
  return Math.round((DAY_MINUTES / Math.max(1, speed)) * 1000)
}

/** La nuit sans service file plus vite (sauf à la vitesse maximale). */
const NIGHT_START_MINUTE = 60
const NIGHT_END_MINUTE = 5 * 60
const NIGHT_ACCELERATION = 6

function createGameClock() {
  const game = useMetropoleGame()
  const simulation = useGameSimulation()
  const online = useCluOnline()
  const playing = useState<boolean>('clu-metropole-clock-playing', () => false)
  const speed = useState<GameClockSpeed>('clu-metropole-clock-speed', () => DEFAULT_SOLO_SPEED)
  const elapsedMs = useState<number>('clu-metropole-clock-elapsed', () => 0)
  const entryNotice = useState<boolean>('clu-metropole-clock-entry-notice', () => true)
  const blockedMessage = useState<string | null>('clu-metropole-clock-blocked', () => null)
  let timer: ReturnType<typeof setInterval> | null = null
  let lastTick = 0
  let advancing = false

  function isOnlineClock() {
    return onlineAccepted()
  }

  /**
   * Contrat de carrière en cours (après la prise de poste) : pas de pause, pas
   * de « Jour suivant ». On ne peut plus tout construire à l'arrêt.
   */
  const careerClock = computed(() => {
    const career = game.state.value.save?.data.career
    return Boolean(career && !career.freePlay && career.status === 'ACTIVE' && career.briefSeen && !isOnlineClock())
  })

  function availableSpeeds(): readonly GameClockSpeed[] {
    if (isOnlineClock()) return ONLINE_CLOCK_SPEEDS
    return careerClock.value ? CAREER_CLOCK_SPEEDS : SOLO_CLOCK_SPEEDS
  }

  function dayDurationFor(value: GameClockSpeed) {
    return isOnlineClock() ? (ONLINE_DAY_DURATION_MS[value] ?? 120_000) : soloDayDurationMs(value)
  }

  const durationMs = computed(() => dayDurationFor(speed.value))
  const speeds = computed(() => availableSpeeds())
  const progress = computed(() => Math.min(1, Math.max(0, elapsedMs.value / durationMs.value)))
  const remainingMs = computed(() => Math.max(0, durationMs.value - elapsedMs.value))
  const gameMinutes = computed(() => Math.min(1439, Math.floor(progress.value * 24 * 60)))
  /** Nuit hors service : le temps file plus vite (solo). */
  const nightFastForward = computed(() => !isOnlineClock()
    && speed.value < 30
    && gameMinutes.value >= NIGHT_START_MINUTE
    && gameMinutes.value < NIGHT_END_MINUTE)
  const timeLabel = computed(() => {
    const hours = Math.floor(gameMinutes.value / 60)
    const minutes = gameMinutes.value % 60
    return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`
  })
  /**
   * Temps réel nécessaire pour faire passer le jeu d'une minute de jeu à une
   * autre, à la vitesse actuelle (la nuit hors service file plus vite).
   */
  function realMsBetween(fromMinute: number, toMinute: number) {
    const from = Math.max(0, Math.min(DAY_MINUTES, fromMinute))
    const to = Math.max(from, Math.min(DAY_MINUTES, toMinute))
    const perMinute = durationMs.value / DAY_MINUTES
    if (isOnlineClock() || speed.value >= 30) return (to - from) * perMinute
    const night = Math.max(0, Math.min(to, NIGHT_END_MINUTE) - Math.max(from, NIGHT_START_MINUTE))
    return ((to - from) - night + night / NIGHT_ACCELERATION) * perMinute
  }
  /** Temps réel avant le prochain jour, à la vitesse actuelle. */
  const realRemainingMs = computed(() => Math.max(0, Math.round(realMsBetween(progress.value * DAY_MINUTES, DAY_MINUTES))))
  /** Temps réel d'une journée entière, à la vitesse actuelle. */
  const realDayMs = computed(() => Math.round(realMsBetween(0, DAY_MINUTES)))
  const remainingLabel = computed(() => {
    const seconds = Math.ceil(remainingMs.value / 1000)
    const minutes = Math.floor(seconds / 60)
    const rest = seconds % 60
    return `${minutes}:${String(rest).padStart(2, '0')}`
  })

  function onlineAccepted() {
    const currentSaveId = game.state.value.save?.id
    return Boolean(
      online.sessionActive.value
      && online.moi.value?.statut === 'accepte'
      && currentSaveId
      && online.sauvegardeLocaleId.value === currentSaveId,
    )
  }

  function onlineReplica() {
    return onlineAccepted() && !online.estAdmin.value
  }

  function onlineClockReadOnly() {
    return onlineAccepted() && !online.peut('gerer_temps_simulation')
  }

  function envoyerHorlogeOnline() {
    if (!onlineAccepted() || !online.peut('gerer_temps_simulation')) return
    // Le serveur En ligne ne connaît que les vitesses historiques.
    const onlineSpeed = ((ONLINE_CLOCK_SPEEDS as readonly number[]).includes(speed.value) ? speed.value : 1) as typeof ONLINE_CLOCK_SPEEDS[number]
    online.envoyerHorloge({ playing: playing.value, speed: onlineSpeed, elapsedMs: elapsedMs.value })
  }

  function appliquerHorlogeOnline() {
    const remote = online.horloge.value
    if (!onlineAccepted() || !remote) return false
    const remoteSpeed = (ONLINE_CLOCK_SPEEDS as readonly number[]).includes(remote.speed) ? remote.speed : 1
    speed.value = remoteSpeed as GameClockSpeed
    const duration = ONLINE_DAY_DURATION_MS[speed.value] ?? 120_000
    const elapsedSinceUpdate = remote.playing ? Math.max(0, Date.now() - Number(remote.updatedAt || Date.now())) : 0
    elapsedMs.value = Math.min(duration, Math.max(0, Number(remote.elapsedMs) || 0) + elapsedSinceUpdate)
    playing.value = remote.playing === true
    blockedMessage.value = null
    lastTick = Date.now()
    return true
  }

  watch(
    () => online.horloge.value,
    () => { appliquerHorlogeOnline() },
    { immediate: true },
  )

  // Prise de poste (ou reprise d'un contrat) : l'horloge part toute seule.
  watch(careerClock, locked => {
    if (!locked) return
    normalizeSpeed()
    play()
  })

  /**
   * `force` : arrêt imposé par le jeu (journée impossible à clore, fin de
   * contrat). Sans lui, une pause demandée pendant un contrat est ignorée.
   */
  function pause(message: string | null = null, options: { force?: boolean } = {}) {
    if (onlineClockReadOnly()) return
    if (careerClock.value && !options.force) return
    playing.value = false
    blockedMessage.value = message
    lastTick = Date.now()
    envoyerHorlogeOnline()
  }

  function play() {
    if (onlineClockReadOnly()) return false
    blockedMessage.value = null
    entryNotice.value = false
    playing.value = true
    lastTick = Date.now()
    envoyerHorlogeOnline()
    return true
  }

  function toggle() {
    if (careerClock.value) return play()
    return playing.value ? (pause(), false) : play()
  }

  function setSpeed(value: GameClockSpeed) {
    if (onlineClockReadOnly() || !availableSpeeds().includes(value)) return
    // Conserve le pourcentage de journée déjà écoulé lorsque la vitesse change.
    const ratio = progress.value
    speed.value = value
    elapsedMs.value = Math.round(dayDurationFor(value) * ratio)
    envoyerHorlogeOnline()
  }

  /** Remet une vitesse valide pour le type de partie (solo ou En ligne). */
  function normalizeSpeed() {
    if (availableSpeeds().includes(speed.value)) return
    const ratio = progress.value
    speed.value = isOnlineClock() ? 1 : DEFAULT_SOLO_SPEED
    elapsedMs.value = Math.round(dayDurationFor(speed.value) * Math.min(1, Math.max(0, ratio)))
  }

  function resetCycle() {
    elapsedMs.value = 0
    lastTick = Date.now()
    envoyerHorlogeOnline()
  }

  function resetForEntry() {
    if (appliquerHorlogeOnline()) return
    playing.value = false
    if (!availableSpeeds().includes(speed.value)) speed.value = isOnlineClock() ? 1 : DEFAULT_SOLO_SPEED
    elapsedMs.value = 0
    blockedMessage.value = null
    entryNotice.value = true
    lastTick = Date.now()
    if (careerClock.value) {
      // Reprise d'un contrat : la journée reprend où elle s'était arrêtée.
      const stored = Number(game.state.value.save?.data.career?.clockDayProgress) || 0
      elapsedMs.value = Math.round(dayDurationFor(speed.value) * Math.min(.999, Math.max(0, stored)))
      entryNotice.value = false
      play()
    }
  }

  async function advanceFromClock() {
    if (advancing || simulation.isAdvancing.value) return
    advancing = true
    try {
      const report = await simulation.advanceDay()
      if (report) resetCycle()
      else if (!simulation.isAdvancing.value) pause('Le temps est en pause : une action en cours empêche de passer au jour suivant.', { force: true })
    }
    finally { advancing = false }
  }

  function tick() {
    const now = Date.now()
    if (!lastTick) lastTick = now
    const delta = Math.min(1000, Math.max(0, now - lastTick))
    lastTick = now
    if (!playing.value || advancing || simulation.isAdvancing.value) return
    normalizeSpeed()
    elapsedMs.value += nightFastForward.value ? delta * NIGHT_ACCELERATION : delta
    // Carrière : l'avancement de la journée est gardé dans la sauvegarde (en part de journée).
    const career = careerClock.value ? game.state.value.save?.data.career : null
    if (career) career.clockDayProgress = Math.round(progress.value * 1000) / 1000
    if (onlineReplica()) {
      elapsedMs.value = Math.min(durationMs.value, elapsedMs.value)
      return
    }
    if (elapsedMs.value >= durationMs.value) void advanceFromClock()
  }

  function start() {
    if (timer) return
    lastTick = Date.now()
    // Phase 21 : 2 mises à jour réactives/s suffisent pour l'horloge. L'ancien
    // tick 200 ms invalidait une grande partie de l'UI cinq fois par seconde,
    // même quand aucun calcul de gameplay n'en avait besoin.
    timer = setInterval(tick, 500)
  }

  function stop() {
    if (timer) clearInterval(timer)
    timer = null
    lastTick = 0
  }

  return {
    playing,
    speed,
    elapsedMs,
    durationMs,
    progress,
    remainingMs,
    gameMinutes,
    timeLabel,
    remainingLabel,
    realRemainingMs,
    realDayMs,
    speeds,
    careerClock,
    nightFastForward,
    entryNotice,
    blockedMessage,
    pause,
    play,
    toggle,
    setSpeed,
    resetCycle,
    resetForEntry,
    start,
    stop,
  }
}

type GameClockRuntime = ReturnType<typeof createGameClock>
let sharedClockRuntime: GameClockRuntime | null = null

export function useGameClock() {
  // Horloge unique pour toute la SPA : évite de recréer les mêmes computed et
  // le watcher Online dans chaque composant qui consulte simplement l'heure.
  // Portée détachée : le singleton survit au composant qui l'a créé en premier
  // (sinon ses watchers et computed s'arrêtent quand GamePlay est démonté).
  if (!sharedClockRuntime) sharedClockRuntime = effectScope(true).run(() => createGameClock())!
  return sharedClockRuntime
}
