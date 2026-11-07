<script setup lang="ts">
import { currentGameLocaleTag } from '../../config/i18n'
import { computed, reactive, ref, watch } from 'vue'
import CountryFlag from '../common/CountryFlag.vue'
import WorldCityPicker from './WorldCityPicker.vue'
import { enrichWorldTerritoryWithLocalities } from '../../utils/worldLocalities'
import { useMetropoleGame } from '../../composables/useMetropoleGame'
import { useGameAudio } from '../../composables/useGameAudio'
import { useCluOnline } from '../../composables/useCluOnline'
import { useGameI18n } from '../../composables/useGameI18n'
import type { GameWorldTerritorySettings } from '../../types/worldTerritory'
import { WORLD_DEFAULT_RADIUS_KM, WORLD_MAX_RADIUS_KM, WORLD_MIN_RADIUS_KM } from '../../config/worldMap'
import {
  GAME_FREE_PLAY_CAPITALS,
  GAME_FREE_PLAY_CUSTOM_MAX_CAPITAL,
  GAME_FREE_PLAY_CUSTOM_MIN_CAPITAL,
  createDefaultFreePlaySettings,
} from '../../config/freePlay'
import type { CluOnlineBudgetMode, CluOnlineVisibility } from '../../types/online'
import type {
  GameCapitalPreset,
  GameEconomyProfile,
  GameEventFrequency,
  GameFreePlaySettings,
} from '../../types/freePlay'

const props = withDefaults(defineProps<{ onlineMode?: boolean }>(), { onlineMode: false })
const onlineMode = computed(() => props.onlineMode)

const game = useMetropoleGame()
const audio = useGameAudio()
const online = useCluOnline()
const i18n = useGameI18n()
const gameName = ref('Ma métropole')
const isStarting = ref(false)
const startError = ref<string | null>(null)
const worldTerritory = ref<GameWorldTerritorySettings | null>(null)

function setWorldRadiusKm(value: number) {
  if (!worldTerritory.value) return
  const rounded = Math.round(Number(value) / 10) * 10
  worldTerritory.value = {
    ...worldTerritory.value,
    radiusKm: Math.max(WORLD_MIN_RADIUS_KM, Math.min(WORLD_MAX_RADIUS_KM, rounded || WORLD_DEFAULT_RADIUS_KM)),
  }
}
function onWorldRadiusInput(event: Event) {
  const target = event.target as HTMLInputElement | null
  if (target) setWorldRadiusKm(Number(target.value))
}

const settings = reactive<GameFreePlaySettings>(createDefaultFreePlaySettings())
const onlineVisibility = ref<CluOnlineVisibility>('privee')
const onlineBudgetMode = ref<CluOnlineBudgetMode>('global')
const onlineEditionByDefault = ref(false)

const capitalOptions: Array<{ id: GameCapitalPreset; title: string; subtitle: string; amount?: number }> = [
  { id: 'STANDARD', title: 'Standard', subtitle: 'L’équilibre CLU prévu par défaut.', amount: GAME_FREE_PLAY_CAPITALS.STANDARD },
  { id: 'COMFORT', title: 'Confort', subtitle: 'Plus de marge pour construire sans supprimer les contraintes.', amount: GAME_FREE_PLAY_CAPITALS.COMFORT },
  { id: 'RICH', title: 'Riche', subtitle: 'Une métropole très financée dès le départ.', amount: GAME_FREE_PLAY_CAPITALS.RICH },
  { id: 'CUSTOM', title: 'Personnalisé', subtitle: 'Choisissez le capital et activez éventuellement la Triche.' },
]

const economyOptions: Array<{ id: GameEconomyProfile; title: string; subtitle: string }> = [
  { id: 'GENEROUS', title: 'Généreuse', subtitle: 'Recettes légèrement meilleures et exploitation moins coûteuse.' },
  { id: 'STANDARD', title: 'Standard', subtitle: 'Équilibre économique de référence.' },
  { id: 'HARD', title: 'Exigeante', subtitle: 'Marges plus faibles, coûts et financement plus stricts.' },
]

const eventOptions: Array<{ id: GameEventFrequency; title: string; subtitle: string }> = [
  { id: 'CALM', title: 'Calme', subtitle: 'Moins de sollicitations, davantage de temps entre les événements.' },
  { id: 'STANDARD', title: 'Standard', subtitle: 'Rythme recommandé.' },
  { id: 'FREQUENT', title: 'Fréquente', subtitle: 'Davantage d’opportunités et d’informations contextuelles.' },
]

/*
 * V2 — création en deux étapes, de gauche à droite.
 * Étape 1 : la ville et son périmètre. Étape 2 : les réglages de la partie.
 */
type SetupSection = 'ONLINE' | 'CAPITAL' | 'RHYTHM' | 'DEPTH' | 'NAME'
const step = ref<1 | 2>(1)
const section = ref<SetupSection>(props.onlineMode ? 'ONLINE' : 'CAPITAL')

function goToSettings() {
  if (!worldTerritory.value) return
  audio.playUi('CLICK')
  step.value = 2
}

function backToCity() {
  audio.playUi('CLICK')
  step.value = 1
}

function selectSection(value: SetupSection) {
  audio.playUi('CLICK')
  section.value = value
}

const perimeterAreaKm2 = computed(() => {
  const radius = worldTerritory.value?.radiusKm ?? WORLD_DEFAULT_RADIUS_KM
  return Math.round(Math.PI * radius * radius)
})
const perimeterProgress = computed(() => {
  const radius = worldTerritory.value?.radiusKm ?? WORLD_DEFAULT_RADIUS_KM
  return `${((radius - WORLD_MIN_RADIUS_KM) / (WORLD_MAX_RADIUS_KM - WORLD_MIN_RADIUS_KM)) * 100}%`
})
/** Disque du périmètre, à l'échelle du maximum autorisé (100 km). */
const perimeterDiscRadius = computed(() => 18 + ((worldTerritory.value?.radiusKm ?? WORLD_DEFAULT_RADIUS_KM) / WORLD_MAX_RADIUS_KM) * 92)
const perimeterHint = computed(() => {
  const radius = worldTerritory.value?.radiusKm ?? WORLD_DEFAULT_RADIUS_KM
  if (radius <= 20) return 'Une ville et sa proche banlieue : idéal pour un métro et quelques trams.'
  if (radius <= 40) return 'L’agglomération et ses communes voisines : la place pour un vrai réseau RER.'
  if (radius <= 70) return 'Toute une aire urbaine : grands axes ferroviaires, villes moyennes à relier.'
  return 'Une région entière : préparation plus longue, réseau très ambitieux.'
})

function number(value: number) {
  return new Intl.NumberFormat(currentGameLocaleTag()).format(value)
}

const rhythmLabel = computed(() => `${economyLabel.value} · ${eventOptions.find(item => item.id === settings.eventFrequency)?.title ?? 'Standard'}`)
const depthLabel = computed(() => {
  const manual = [settings.fareGuidance, settings.inspectionGuidance, settings.regulationGuidance].filter(value => value === 'MANUAL').length
  return manual === 0 ? 'Guidée' : manual === 3 ? 'Experte' : 'Mixte'
})
const onlineAccessOptions: Array<{ id: CluOnlineVisibility; title: string; text: string }> = [
  { id: 'privee', title: 'Privée', text: 'Sur invitation uniquement.' },
  { id: 'publique_code', title: 'Par code', text: 'Toute personne qui a le code.' },
  { id: 'ouverte', title: 'Ouverte', text: 'Visible dans l’annuaire des parties.' },
]
const onlineAccessLabel = computed(() => ({ privee: 'Privée', publique_code: 'Par code', ouverte: 'Ouverte' } as const)[onlineVisibility.value])

const trimmedGameName = computed(() => gameName.value.trim())
const canStart = computed(() => trimmedGameName.value.length > 0 && !isStarting.value && Boolean(worldTerritory.value))
const capitalLabel = computed(() => settings.cheatUnlimitedMoney
  ? 'Triche · argent illimité'
  : money(settings.startingCapital))
const economyLabel = computed(() => economyOptions.find(item => item.id === settings.economyProfile)?.title ?? 'Standard')
const selectedTerritoryLabel = computed(() => worldTerritory.value?.cityName || i18n.t('Choisissez une ville'))

const CUSTOM_CAPITAL_UI_MAX = 500_000_000_000
const CUSTOM_CAPITAL_SLIDER_MAX = 1000
const customCapitalSlider = computed({
  get() {
    const min = GAME_FREE_PLAY_CUSTOM_MIN_CAPITAL
    const max = CUSTOM_CAPITAL_UI_MAX
    const current = Math.min(max, Math.max(min, Number(settings.startingCapital) || min))
    const ratio = (current - min) / (max - min)
    return Math.round(Math.cbrt(Math.max(0, ratio)) * CUSTOM_CAPITAL_SLIDER_MAX)
  },
  set(raw: number) {
    const t = Math.min(1, Math.max(0, Number(raw) / CUSTOM_CAPITAL_SLIDER_MAX))
    const min = GAME_FREE_PLAY_CUSTOM_MIN_CAPITAL
    const max = CUSTOM_CAPITAL_UI_MAX
    const unrounded = min + ((max - min) * (t ** 3))
    const step = unrounded < 1_000_000_000 ? 25_000_000
      : unrounded < 10_000_000_000 ? 100_000_000
        : unrounded < 50_000_000_000 ? 500_000_000
          : 1_000_000_000
    settings.startingCapital = Math.min(max, Math.max(min, Math.round(unrounded / step) * step))
    settings.capitalPreset = 'CUSTOM'
    settings.cheatUnlimitedMoney = false
  },
})
const customCapitalProgress = computed(() => `${customCapitalSlider.value / 10}%`)


watch(() => settings.capitalPreset, preset => {
  if (preset !== 'CUSTOM') {
    settings.startingCapital = GAME_FREE_PLAY_CAPITALS[preset]
    settings.cheatUnlimitedMoney = false
  }
})

watch(() => settings.cheatUnlimitedMoney, enabled => {
  if (enabled) settings.capitalPreset = 'CUSTOM'
})

function money(value: number) {
  return new Intl.NumberFormat(currentGameLocaleTag(), {
    style: 'currency', currency: 'EUR', notation: 'compact', maximumFractionDigits: 1,
  }).format(value)
}

function selectCapital(preset: GameCapitalPreset) {
  audio.playUi('CLICK')
  settings.capitalPreset = preset
}

async function startGame() {
  if (!canStart.value) return
  const lancementOnline = onlineMode.value
  let sessionOnlineCreee = false
  isStarting.value = true
  startError.value = null
  try {
    if (settings.capitalPreset === 'CUSTOM') {
      settings.startingCapital = Math.min(
        Math.min(GAME_FREE_PLAY_CUSTOM_MAX_CAPITAL, CUSTOM_CAPITAL_UI_MAX),
        Math.max(GAME_FREE_PLAY_CUSTOM_MIN_CAPITAL, Math.round(Number(settings.startingCapital) || GAME_FREE_PLAY_CAPITALS.STANDARD)),
      )
    }

    // Figer la configuration au clic sur « Lancer ». La création Online contient
    // un aller-retour réseau : sans snapshot, une modification pendant cet appel
    // pouvait produire une session distante et une sauvegarde locale différentes.
    const launchName = trimmedGameName.value
    const launchSettings = JSON.parse(JSON.stringify(settings)) as GameFreePlaySettings
    let launchWorldTerritory = worldTerritory.value
      ? JSON.parse(JSON.stringify(worldTerritory.value)) as GameWorldTerritorySettings
      : null
    if (launchWorldTerritory) {
      launchWorldTerritory = await enrichWorldTerritoryWithLocalities(launchWorldTerritory)
    }
    const launchTerritoryLabel = launchWorldTerritory?.cityName || i18n.t('Carte du monde')
    const launchOnlineVisibility = onlineVisibility.value
    const launchOnlineBudgetMode = onlineBudgetMode.value
    const launchOnlineEditionByDefault = onlineEditionByDefault.value

    if (lancementOnline) {
      const mapId = `WORLD:${launchWorldTerritory?.countryCode || ''}:${launchWorldTerritory?.latitude ?? ''}:${launchWorldTerritory?.longitude ?? ''}:${launchWorldTerritory?.radiusKm ?? ''}`
      await online.creerPartie({
        nom: launchName,
        visibilite: launchOnlineVisibility,
        carte: { id: mapId, nom: launchTerritoryLabel },
        budgetInitial: Math.max(0, Number(launchSettings.startingCapital) || 0),
        budgetMode: launchOnlineBudgetMode,
        lectureSeuleParDefaut: !launchOnlineEditionByDefault,
      }, { connecter: false })
      sessionOnlineCreee = true
    }

    const newSave = await game.createGame(
      launchName,
      launchSettings,
      'WORLD',
      null,
      launchWorldTerritory,
    )
    if (lancementOnline) {
      // La sauvegarde doit être liée à la session avant l'ouverture du WebSocket.
      // Cela évite qu'un GamePlay fraîchement monté voie une session Online sans
      // cible locale et la traite momentanément comme une partie solo.
      online.lierSauvegardeLocale(newSave.id)
      online.connecterWebSocket()
      online.annulerConfigurationCreation()
    }
    audio.playUi('CONFIRM')
  }
  catch (error) {
    // Si la session distante a déjà été créée mais que la sauvegarde locale échoue
    // (quota, limite de sauvegardes, IndexedDB…), ne pas laisser une partie fantôme
    // dans l'annuaire ou le Durable Object.
    if (lancementOnline && sessionOnlineCreee) {
      try { await online.quitterPartie() }
      catch { /* quitterPartie nettoie déjà l'état local dans son finally. */ }
      online.annulerConfigurationCreation()
    }
    audio.playUi('ERROR')
    startError.value = error instanceof Error ? error.message : 'Impossible de créer la partie.'
  }
  finally {
    isStarting.value = false
  }
}

function cancelSetup() {
  audio.playUi('CLICK')
  if (props.onlineMode) online.annulerConfigurationCreation()
  game.returnHome()
}
</script>

<template>
  <main class="setup setup--v2">
    <div class="setup__background" aria-hidden="true" />
    <div class="setup__shade" aria-hidden="true" />

    <header class="setup-topbar">
      <button class="setup-back" type="button" :disabled="isStarting" @click="cancelSetup">
        <span aria-hidden="true">←</span>
        <strong>Menu principal</strong>
      </button>
      <div class="setup-brand" aria-label="CLU Métropole">
        <div><b>CLU</b><span>Métropole</span></div>
        <svg viewBox="0 0 168 88" aria-hidden="true">
          <path d="M9 70H47L68 49H108L131 25H158" fill="none" stroke="#29E8F4" stroke-width="8" stroke-linecap="round" stroke-linejoin="round" />
          <path d="M9 70H38L61 44H90L119 57H157" fill="none" stroke="#F4C94A" stroke-width="8" stroke-linecap="round" stroke-linejoin="round" />
          <path d="M56 78H88L113 54H157" fill="none" stroke="#FF5F8E" stroke-width="8" stroke-linecap="round" stroke-linejoin="round" />
          <circle cx="47" cy="70" r="8" fill="#29E8F4" /><circle cx="68" cy="49" r="8" fill="#29E8F4" /><circle cx="131" cy="25" r="8" fill="#29E8F4" />
          <circle cx="38" cy="70" r="8" fill="#F4C94A" /><circle cx="61" cy="44" r="8" fill="#F4C94A" /><circle cx="119" cy="57" r="8" fill="#F4C94A" />
          <circle cx="56" cy="78" r="8" fill="#FF5F8E" /><circle cx="113" cy="54" r="8" fill="#FF5F8E" />
        </svg>
      </div>
      <span aria-hidden="true" />
    </header>

    <section class="setup-window cu-shell" :aria-label="onlineMode ? i18n.t('Partie en ligne') : i18n.t('Nouvelle partie')">
      <header class="cu-head">
        <div class="cu-head__copy">
          <h1 class="cu-head__title">{{ onlineMode ? i18n.t('Partie en ligne') : i18n.t('Nouvelle partie') }}</h1>
          <p class="cu-head__sub">{{ step === 1 ? i18n.t('Choisissez la ville où naîtra votre réseau.') : i18n.t('Réglez votre partie, puis lancez-la.') }}</p>
        </div>
        <ol class="cu-steps" :aria-label="i18n.t('Étapes')">
          <li :class="step === 1 ? 'is-current' : 'is-done'" :aria-current="step === 1 ? 'step' : undefined">{{ i18n.t('Ville') }}</li>
          <li :class="step === 2 ? 'is-current' : ''" :aria-current="step === 2 ? 'step' : undefined">{{ i18n.t('Réglages') }}</li>
        </ol>
      </header>

      <!-- Étape 1 : ville et périmètre -->
      <div v-if="step === 1" class="cu-split setup-split">
        <aside class="cu-list setup-list">
          <WorldCityPicker v-model="worldTerritory" />
        </aside>

        <section class="cu-detail setup-detail">
          <div v-if="!worldTerritory" class="setup-empty">
            <svg class="setup-empty__map" viewBox="0 0 220 140" aria-hidden="true">
              <path d="M14 112H70L96 78H150L178 40H206" fill="none" stroke="var(--cu-accent)" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" opacity=".9" />
              <path d="M14 96H58L90 60H128L168 92H206" fill="none" stroke="var(--cu-amber)" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" opacity=".85" />
              <circle cx="96" cy="78" r="9" fill="var(--cu-panel-solid)" stroke="var(--cu-accent)" stroke-width="5" />
              <circle cx="90" cy="60" r="9" fill="var(--cu-panel-solid)" stroke="var(--cu-amber)" stroke-width="5" />
              <circle cx="178" cy="40" r="9" fill="var(--cu-panel-solid)" stroke="var(--cu-accent)" stroke-width="5" />
            </svg>
            <h2 class="cu-hero__title">{{ i18n.t('Choisissez une ville') }}</h2>
            <p class="cu-hero__text">{{ i18n.t('Cherchez une ville à gauche, partout dans le monde. CLU prépare ensuite la carte, les communes et le réseau ferré réel du territoire.') }}</p>
          </div>

          <template v-else>
            <div class="cu-hero">
              <span class="setup-flag"><CountryFlag :code="worldTerritory.countryCode" /></span>
              <div class="cu-hero__copy">
                <h2 class="cu-hero__title setup-city">{{ worldTerritory.cityName }}</h2>
                <p class="cu-hero__text">{{ [worldTerritory.adminName, worldTerritory.countryName].filter(Boolean).join(', ') }}</p>
              </div>
            </div>

            <section class="cu-section setup-perimeter">
              <div class="setup-perimeter__visual" aria-hidden="true">
                <svg viewBox="0 0 240 240">
                  <circle v-for="ring in [28, 46, 64, 82, 100]" :key="ring" cx="120" cy="120" :r="18 + ring * .92" fill="none" stroke="var(--cu-line)" stroke-width="1" />
                  <circle cx="120" cy="120" :r="perimeterDiscRadius" fill="var(--cu-accent-soft)" stroke="var(--cu-accent)" stroke-width="2" />
                  <path d="M60 150L104 128L140 132L188 92" fill="none" stroke="var(--cu-amber)" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" opacity=".7" />
                  <path d="M70 84L112 116L162 160" fill="none" stroke="var(--cu-rose)" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" opacity=".6" />
                  <circle cx="120" cy="120" r="7" fill="var(--cu-text)" />
                </svg>
              </div>
              <div class="setup-perimeter__controls">
                <div class="setup-perimeter__value">
                  <span class="cu-label">{{ i18n.t('Périmètre de jeu') }}</span>
                  <strong>{{ worldTerritory.radiusKm }} km</strong>
                </div>
                <input
                  class="cu-range"
                  :value="worldTerritory.radiusKm"
                  type="range"
                  :min="WORLD_MIN_RADIUS_KM"
                  :max="WORLD_MAX_RADIUS_KM"
                  step="10"
                  :style="{ '--cu-range': perimeterProgress }"
                  :aria-label="i18n.t('Périmètre autour de la ville')"
                  @input="onWorldRadiusInput"
                >
                <div class="setup-perimeter__scale" aria-hidden="true"><span>10 km</span><span>50 km</span><span>100 km</span></div>
                <p class="cu-text">{{ i18n.t(perimeterHint) }}</p>
              </div>
            </section>

            <div class="cu-stats">
              <div class="cu-stat"><span class="cu-stat__value">{{ worldTerritory.estimatedPopulation ? number(worldTerritory.estimatedPopulation) : '—' }}</span><span class="cu-stat__label">{{ i18n.t('Habitants de la ville') }}</span></div>
              <div class="cu-stat"><span class="cu-stat__value">{{ number(perimeterAreaKm2) }} km²</span><span class="cu-stat__label">{{ i18n.t('Surface du territoire') }}</span></div>
              <div class="cu-stat"><span class="cu-stat__value">{{ worldTerritory.countryCode }}</span><span class="cu-stat__label">{{ i18n.t('Pays') }}</span></div>
            </div>
          </template>
        </section>
      </div>

      <!-- Étape 2 : réglages -->
      <div v-else class="cu-split setup-split">
        <nav class="cu-list setup-list" :aria-label="i18n.t('Réglages de la partie')">
          <button v-if="onlineMode" type="button" class="cu-row" :aria-current="section === 'ONLINE'" @click="selectSection('ONLINE')">
            <span class="cu-tile">●</span>
            <span class="cu-row__copy"><span class="cu-row__title">{{ i18n.t('Partie en ligne') }}</span><span class="cu-row__sub">{{ i18n.t(onlineAccessLabel) }} · {{ onlineBudgetMode === 'global' ? i18n.t('Budget global') : i18n.t('Budget divisé') }}</span></span>
          </button>
          <button type="button" class="cu-row" :aria-current="section === 'CAPITAL'" @click="selectSection('CAPITAL')">
            <span class="cu-tile">€</span>
            <span class="cu-row__copy"><span class="cu-row__title">{{ i18n.t('Capital de départ') }}</span><span class="cu-row__sub">{{ capitalLabel }}</span></span>
          </button>
          <button type="button" class="cu-row" :aria-current="section === 'RHYTHM'" @click="selectSection('RHYTHM')">
            <span class="cu-tile">≈</span>
            <span class="cu-row__copy"><span class="cu-row__title">{{ i18n.t('Rythme de la partie') }}</span><span class="cu-row__sub">{{ rhythmLabel }}</span></span>
          </button>
          <button type="button" class="cu-row" :aria-current="section === 'DEPTH'" @click="selectSection('DEPTH')">
            <span class="cu-tile">⚙</span>
            <span class="cu-row__copy"><span class="cu-row__title">{{ i18n.t('Profondeur de gestion') }}</span><span class="cu-row__sub">{{ i18n.t(depthLabel) }}{{ settings.objectivesEnabled ? ` · ${i18n.t('objectifs')}` : '' }}</span></span>
          </button>
          <button type="button" class="cu-row" :aria-current="section === 'NAME'" @click="selectSection('NAME')">
            <span class="cu-tile">Aa</span>
            <span class="cu-row__copy"><span class="cu-row__title">{{ i18n.t('Nom de la partie') }}</span><span class="cu-row__sub" data-i18n-skip>{{ trimmedGameName || i18n.t('À choisir') }}</span></span>
          </button>
        </nav>

        <section class="cu-detail setup-detail">
          <template v-if="section === 'ONLINE'">
            <div class="cu-section">
              <h2 class="cu-section__title">{{ i18n.t('Qui peut rejoindre la partie ?') }}</h2>
              <div class="cu-options">
                <button v-for="option in onlineAccessOptions" :key="option.id" type="button" class="cu-option" :aria-pressed="onlineVisibility === option.id" @click="onlineVisibility = option.id">
                  <span class="cu-option__title">{{ i18n.t(option.title) }}</span>
                  <span class="cu-option__text">{{ i18n.t(option.text) }}</span>
                </button>
              </div>
            </div>
            <div class="cu-section">
              <h2 class="cu-section__title">{{ i18n.t('Budget') }}</h2>
              <div class="cu-segment" role="group">
                <button type="button" :aria-pressed="onlineBudgetMode === 'global'" @click="onlineBudgetMode = 'global'">{{ i18n.t('Budget global') }}</button>
                <button type="button" :aria-pressed="onlineBudgetMode === 'divise'" @click="onlineBudgetMode = 'divise'">{{ i18n.t('Budget divisé') }}</button>
              </div>
              <label class="cu-switch"><input v-model="onlineEditionByDefault" type="checkbox"><span class="cu-switch__copy"><strong>{{ i18n.t('Autoriser l’édition dès l’arrivée') }}</strong><small>{{ i18n.t('Sinon les nouveaux joueurs arrivent en lecture seule.') }}</small></span></label>
            </div>
          </template>

          <template v-else-if="section === 'CAPITAL'">
            <div class="cu-section">
              <h2 class="cu-section__title">{{ i18n.t('Capital de départ') }}</h2>
              <p class="cu-section__hint">{{ i18n.t('C’est l’argent disponible pour vos premiers chantiers. Vous pourrez emprunter ensuite.') }}</p>
              <div class="cu-options">
                <button v-for="option in capitalOptions" :key="option.id" type="button" class="cu-option" :aria-pressed="settings.capitalPreset === option.id" @click="selectCapital(option.id)">
                  <span class="cu-option__title">{{ i18n.t(option.title) }}</span>
                  <span v-if="option.amount" class="cu-option__value">{{ money(option.amount) }}</span>
                  <span class="cu-option__text">{{ i18n.t(option.subtitle) }}</span>
                </button>
              </div>
            </div>
            <div v-if="settings.capitalPreset === 'CUSTOM'" class="cu-section">
              <div class="setup-custom-head">
                <span class="cu-label">{{ i18n.t('Capital personnalisé') }}</span>
                <strong>{{ settings.cheatUnlimitedMoney ? i18n.t('Illimité') : money(settings.startingCapital) }}</strong>
              </div>
              <input
                v-model.number="customCapitalSlider"
                class="cu-range"
                type="range"
                min="0"
                :max="CUSTOM_CAPITAL_SLIDER_MAX"
                step="1"
                :disabled="settings.cheatUnlimitedMoney"
                :style="{ '--cu-range': customCapitalProgress }"
                :aria-label="i18n.t('Capital personnalisé')"
              >
              <div class="setup-perimeter__scale" aria-hidden="true"><span>25 M€</span><span>1 Md€</span><span>10 Md€</span><span>100 Md€</span><span>500 Md€</span></div>
              <label class="cu-switch"><input v-model="settings.cheatUnlimitedMoney" type="checkbox"><span class="cu-switch__copy"><strong>{{ i18n.t('Argent illimité') }}</strong><small>{{ i18n.t('Les coûts restent visibles mais ne bloquent pas les investissements.') }}</small></span></label>
            </div>
          </template>

          <template v-else-if="section === 'RHYTHM'">
            <div class="cu-section">
              <h2 class="cu-section__title">{{ i18n.t('Économie') }}</h2>
              <p class="cu-section__hint">{{ i18n.t('Recettes, coûts d’exploitation et conditions de financement.') }}</p>
              <div class="cu-options">
                <button v-for="option in economyOptions" :key="option.id" type="button" class="cu-option" :aria-pressed="settings.economyProfile === option.id" @click="settings.economyProfile = option.id">
                  <span class="cu-option__title">{{ i18n.t(option.title) }}</span>
                  <span class="cu-option__text">{{ i18n.t(option.subtitle) }}</span>
                </button>
              </div>
            </div>
            <div class="cu-section">
              <h2 class="cu-section__title">{{ i18n.t('Événements et informations') }}</h2>
              <p class="cu-section__hint">{{ i18n.t('Fréquence des événements locaux, des demandes des élus et des opportunités.') }}</p>
              <div class="cu-options">
                <button v-for="option in eventOptions" :key="option.id" type="button" class="cu-option" :aria-pressed="settings.eventFrequency === option.id" @click="settings.eventFrequency = option.id">
                  <span class="cu-option__title">{{ i18n.t(option.title) }}</span>
                  <span class="cu-option__text">{{ i18n.t(option.subtitle) }}</span>
                </button>
              </div>
            </div>
          </template>

          <template v-else-if="section === 'DEPTH'">
            <div class="cu-section">
              <h2 class="cu-section__title">{{ i18n.t('Profondeur de gestion') }}</h2>
              <p class="cu-section__hint">{{ i18n.t('En mode guidé, CLU s’occupe du détail. Passez en manuel ce que vous voulez piloter vous-même.') }}</p>
              <div class="setup-depth">
                <div class="setup-depth__row">
                  <span><strong>{{ i18n.t('Tarification') }}</strong><small>{{ i18n.t('Prix des titres de transport.') }}</small></span>
                  <div class="cu-segment" role="group"><button type="button" :aria-pressed="settings.fareGuidance === 'GUIDED'" @click="settings.fareGuidance = 'GUIDED'">{{ i18n.t('Guidée') }}</button><button type="button" :aria-pressed="settings.fareGuidance === 'MANUAL'" @click="settings.fareGuidance = 'MANUAL'">{{ i18n.t('Libre') }}</button></div>
                </div>
                <div class="setup-depth__row">
                  <span><strong>{{ i18n.t('Contrôle et fraude') }}</strong><small>{{ i18n.t('Nombre de contrôleurs par ligne.') }}</small></span>
                  <div class="cu-segment" role="group"><button type="button" :aria-pressed="settings.inspectionGuidance === 'GUIDED'" @click="settings.inspectionGuidance = 'GUIDED'">{{ i18n.t('Auto') }}</button><button type="button" :aria-pressed="settings.inspectionGuidance === 'MANUAL'" @click="settings.inspectionGuidance = 'MANUAL'">{{ i18n.t('Manuel') }}</button></div>
                </div>
                <div class="setup-depth__row">
                  <span><strong>{{ i18n.t('Régulation') }}</strong><small>{{ i18n.t('Renforts injectés quand l’attente monte.') }}</small></span>
                  <div class="cu-segment" role="group"><button type="button" :aria-pressed="settings.regulationGuidance === 'GUIDED'" @click="settings.regulationGuidance = 'GUIDED'">{{ i18n.t('Auto') }}</button><button type="button" :aria-pressed="settings.regulationGuidance === 'MANUAL'" @click="settings.regulationGuidance = 'MANUAL'">{{ i18n.t('Manuel') }}</button></div>
                </div>
              </div>
              <label class="cu-switch"><input v-model="settings.objectivesEnabled" type="checkbox"><span class="cu-switch__copy"><strong>{{ i18n.t('Objectifs dynamiques') }}</strong><small>{{ i18n.t('CLU propose des objectifs adaptés à votre réseau.') }}</small></span></label>
            </div>
          </template>

          <template v-else>
            <div class="cu-section">
              <h2 class="cu-section__title">{{ i18n.t('Nom de la partie') }}</h2>
              <p class="cu-section__hint">{{ i18n.t('Il apparaît dans vos sauvegardes et sur l’accueil.') }}</p>
              <label class="cu-field"><span>{{ i18n.t('Nom') }}</span><input v-model="gameName" type="text" maxlength="50" :placeholder="i18n.t('Ma métropole')" autocomplete="off"></label>
              <div class="setup-save-preview">
                <span class="cu-badge cu-badge--lg" style="--badge: var(--cu-accent); --badge-ink: var(--cu-accent-ink)">{{ (trimmedGameName || 'M').slice(0, 1).toUpperCase() }}</span>
                <span><strong data-i18n-skip>{{ trimmedGameName || i18n.t('Ma métropole') }}</strong><small>{{ selectedTerritoryLabel }} · {{ worldTerritory?.radiusKm ?? WORLD_DEFAULT_RADIUS_KM }} km · {{ capitalLabel }}</small></span>
              </div>
            </div>
          </template>

          <p v-if="startError" class="cu-note cu-note--danger">{{ startError }}</p>
        </section>
      </div>

      <footer class="cu-foot">
        <template v-if="step === 1">
          <button class="cu-btn cu-btn--quiet" type="button" :disabled="isStarting" @click="cancelSetup">{{ i18n.t('Annuler') }}</button>
          <span class="cu-foot__summary">{{ worldTerritory ? `${worldTerritory.cityName} · ${worldTerritory.radiusKm} km` : i18n.t('Aucune ville choisie') }}</span>
          <div class="cu-foot__actions"><button class="cu-btn cu-btn--primary cu-btn--lg" type="button" :disabled="!worldTerritory" @click="goToSettings">{{ i18n.t('Suivant') }}</button></div>
        </template>
        <template v-else>
          <button class="cu-btn cu-btn--quiet" type="button" :disabled="isStarting" @click="backToCity">{{ i18n.t('Retour') }}</button>
          <span class="cu-foot__summary"><strong data-i18n-skip>{{ trimmedGameName || i18n.t('Ma métropole') }}</strong> · {{ selectedTerritoryLabel }} · {{ capitalLabel }} · {{ economyLabel }}</span>
          <div class="cu-foot__actions"><button class="cu-btn cu-btn--primary cu-btn--lg" type="button" :disabled="!canStart" :aria-busy="isStarting" @click="startGame">{{ isStarting ? i18n.t('Création…') : onlineMode ? i18n.t('Lancer la partie en ligne') : i18n.t('Lancer la partie') }}</button></div>
        </template>
      </footer>
    </section>
  </main>
</template>

<style scoped>
.setup{position:fixed;inset:0;width:100%;height:100dvh;overflow:hidden;background:#050b14;color:var(--cu-text);font-family:var(--cu-font-body);isolation:isolate}
.setup__background{position:absolute;inset:0;background:radial-gradient(circle at 78% 22%,rgba(81,210,255,.13),transparent 24%),url("../../arriereplan.png") center/cover no-repeat;filter:saturate(1.02) brightness(.7)}
.setup__shade{position:absolute;inset:0;background:linear-gradient(180deg,rgba(2,8,15,.72),rgba(2,8,15,.42) 34%,rgba(2,8,15,.8) 100%);-webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px)}
.setup-topbar{position:absolute;z-index:5;left:28px;right:28px;top:18px;height:64px;display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:24px}
.setup-back{justify-self:start;display:flex;align-items:center;gap:10px;min-height:44px;padding:0 16px;border:1px solid var(--cu-line-strong);border-radius:var(--cu-r-m);background:var(--cu-panel);color:var(--cu-text);font:inherit;font-size:14px;cursor:pointer;-webkit-backdrop-filter:blur(18px);backdrop-filter:blur(18px)}
.setup-back:disabled{opacity:.5;cursor:wait}
.setup-back span{font-size:18px}
.setup-back strong{font-weight:600}
.setup-brand{display:flex;align-items:flex-end;gap:9px;color:#f6fbff}
.setup-brand>div{display:grid;line-height:.85}
.setup-brand b{font-family:var(--cu-font-display);font-size:38px;letter-spacing:-.04em}
.setup-brand span{font-family:var(--cu-font-display);font-size:15px;font-weight:700;color:#dbe9f2}
.setup-brand svg{width:72px;height:auto;margin-bottom:2px}
.setup-window{position:absolute;z-index:3;left:50%;top:96px;bottom:26px;width:min(1180px,calc(100vw - 56px));transform:translateX(-50%)}
.setup-split{--cu-list-width:380px}
.setup-list{padding:16px 14px}
.setup-detail{padding:28px 34px 32px}
.setup-empty{display:grid;justify-items:start;gap:14px;max-width:560px;padding-top:4vh}
.setup-empty__map{width:220px;height:auto}
.setup-flag{flex:none;width:64px;height:46px;display:grid;place-items:center;border-radius:12px;background:var(--cu-raised);border:1px solid var(--cu-line)}
.setup-flag :deep(.country-flag){width:42px;height:29px}
.setup-city{font-size:calc(44px * var(--cu-s))!important}
.setup-perimeter{grid-template-columns:minmax(180px,240px) minmax(0,1fr);align-items:center;gap:28px!important}
.setup-perimeter__visual svg{width:100%;height:auto;display:block}
.setup-perimeter__controls{display:grid;gap:6px;min-width:0}
.setup-perimeter__value{display:flex;align-items:baseline;justify-content:space-between;gap:12px}
.setup-perimeter__value strong{font-family:var(--cu-font-display);font-size:calc(34px * var(--cu-s));font-weight:700;color:var(--cu-accent);font-variant-numeric:tabular-nums}
.setup-perimeter__scale{display:flex;justify-content:space-between;color:var(--cu-text-3);font-size:12px;font-variant-numeric:tabular-nums}
.setup-custom-head{display:flex;align-items:baseline;justify-content:space-between;gap:12px}
.setup-custom-head strong{font-family:var(--cu-font-display);font-size:calc(26px * var(--cu-s));color:var(--cu-accent)}
.setup-depth{display:grid;border-top:1px solid var(--cu-line)}
.setup-depth__row{display:flex;align-items:center;justify-content:space-between;gap:18px;padding:14px 2px;border-bottom:1px solid var(--cu-line)}
.setup-depth__row>span{display:grid;gap:2px;min-width:0}
.setup-depth__row strong{font-size:calc(15px * var(--cu-s));font-weight:600}
.setup-depth__row small{color:var(--cu-text-2);font-size:calc(13px * var(--cu-s))}
.setup-save-preview{display:flex;align-items:center;gap:14px;padding:14px 16px;border-radius:var(--cu-r-l);background:var(--cu-raised)}
.setup-save-preview>span:last-child{display:grid;gap:2px;min-width:0}
.setup-save-preview strong{font-family:var(--cu-font-display);font-size:calc(19px * var(--cu-s))}
.setup-save-preview small{color:var(--cu-text-2);font-size:calc(13px * var(--cu-s))}
@media(max-width:1050px){.setup-split{--cu-list-width:320px}.setup-perimeter{grid-template-columns:1fr}.setup-perimeter__visual{max-width:200px}}
@media(max-width:760px){.setup-topbar{left:12px;right:12px;top:10px;height:52px;grid-template-columns:auto 1fr}.setup-brand{justify-self:end}.setup-brand>div{display:none}.setup-topbar>span{display:none}.setup-back strong{display:none}.setup-window{top:70px;bottom:10px;width:calc(100vw - 20px)}.setup-detail{padding:18px 16px}.setup-city{font-size:30px!important}.setup-depth__row{flex-direction:column;align-items:flex-start}}
</style>
