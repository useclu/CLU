<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { GAME_TRANSPORT_MODES } from '../../../config/transportModes'
import { getModeEconomyDefinition } from '../../../config/economy'
import { formatGameCurrencyCompact } from '../../../config/i18n'
import type { GameLineEmblem, GameTransportMode } from '../../../types/network'
import { useGameNetwork } from '../../../composables/useGameNetwork'
import { useMetropoleGame } from '../../../composables/useMetropoleGame'
import { createLineLogoDataUrl } from '../../../utils/lineLogo'
import TransportModeIcon from '../../common/TransportModeIcon.vue'
import { LINE_COLORS, suggestLineColor } from '../../../engine/network'
import { getDefaultRollingStockModel } from '../../../config/rollingStock'
import { formatGameNumber } from '../../../config/i18n'
import { allowedModesInSave } from '../../../utils/careerState'

const emit = defineEmits<{ close: []; created: [lineId: string] }>()
const network = useGameNetwork()
const game = useMetropoleGame()
const availableModes = computed(() => {
  const allowed = allowedModesInSave(game.state.value.save)
  return allowed.length ? GAME_TRANSPORT_MODES.filter(item => allowed.includes(item.value)) : GAME_TRANSPORT_MODES
})
const mode = ref<GameTransportMode>((availableModes.value[0]?.value ?? 'METRO') as GameTransportMode)
const name = ref('')
const shortCode = ref('')
const color = ref(suggestLineColor(network.lines.value.map(line => line.color)))
const emblem = ref<GameLineEmblem>('METRO')
const customLogoDataUrl = ref<string | undefined>(undefined)
const logoError = ref<string | null>(null)

const urbanModes = computed(() => availableModes.value.filter(item => item.family !== 'INTERCITY'))
const intercityModes = computed(() => availableModes.value.filter(item => item.family === 'INTERCITY'))
const selectedMode = computed(() => availableModes.value.find(item => item.value === mode.value) ?? availableModes.value[0] ?? GAME_TRANSPORT_MODES[0]!)
const selectedModeEconomy = computed(() => getModeEconomyDefinition(mode.value))

function money(value: number) {
  return formatGameCurrencyCompact(value)
}
/* V2 — fiche du mode : ce que le choix implique, avant de tracer. */
const MODE_STORIES: Record<GameTransportMode, { text: string; routing: string }> = {
  METRO: { text: 'Souterrain ou en viaduc, très capacitaire et régulier. Le choix naturel pour le cœur dense de la ville.', routing: 'Tracé libre ou guidé, indépendant des rues.' },
  TRAM: { text: 'En surface, sur la voirie. Moins cher qu’un métro, il dessert finement les quartiers et transforme la rue.', routing: 'Suit les rues et les voies de tram existantes.' },
  RER: { text: 'Traverse l’agglomération sur les voies ferrées existantes et relie la banlieue au centre en peu d’arrêts.', routing: 'Suit automatiquement les vraies voies ferrées.' },
  TRAIN: { text: 'Trains de banlieue sur le réseau ferré : longues distances, gares espacées, grande capacité.', routing: 'Suit automatiquement les vraies voies ferrées.' },
  TER: { text: 'Liaisons régionales rapides entre villes, exploitées par un opérateur indépendant.', routing: 'Suit automatiquement les vraies voies ferrées.' },
  TGV: { text: 'Grande vitesse entre métropoles : très coûteux, très peu d’arrêts, une attraction énorme.', routing: 'Suit automatiquement les vraies voies ferrées.' },
  CAR: { text: 'Cars interurbains sur route pour relier des communes éloignées à moindre coût.', routing: 'Suit les routes principales.' },
  BUS: { text: 'Le moins cher et le plus souple : parfait pour mailler un quartier ou tester une demande.', routing: 'Suit les rues.' },
  BRT: { text: 'Bus à haut niveau de service sur voie réservée : rapide à construire, plus capacitaire qu’un bus.', routing: 'Suit les grands axes routiers.' },
  CABLE: { text: 'Franchit relief, fleuve ou autoroute en ligne droite, avec de petites cabines très fréquentes.', routing: 'Tracé aérien, en ligne droite entre les stations.' },
  FERRY: { text: 'Navettes sur la rivière, le lac ou la mer. Les haltes et tout le trajet doivent rester sur l’eau.', routing: 'Reste sur l’eau ; des points guides suivent les méandres.' },
}
const modeStory = computed(() => MODE_STORIES[mode.value])
const vehicleModel = computed(() => getDefaultRollingStockModel(mode.value))
const lineCount = computed(() => network.lines.value.length)
const previewCode = computed(() => shortCode.value.trim() || String(lineCount.value + 1))
const previewName = computed(() => name.value.trim() || `${selectedMode.value.label} ${lineCount.value + 1}`)
const usedColors = computed(() => new Set(network.lines.value.map(line => line.color.toLowerCase())))
const swatches = computed(() => LINE_COLORS)

function chooseMode(value: GameTransportMode) {
  mode.value = value
}

const modeConstraintNote = computed(() => {
  if (mode.value === 'FERRY') return 'Navette fluviale : les haltes et chaque segment doivent rester sur l’eau. CLU refuse le placement dès que le tracé quitte une rivière, un canal ou un plan d’eau cartographié.'
  if (mode.value === 'CABLE') return 'Téléphérique : le tracé reste aérien, mais vous pourrez choisir Rail auto, Aide légère ou Libre pendant la conception. Les coûts incluent l’infrastructure câble et les stations.'
  return ''
})

watch(mode, value => {
  const definition = GAME_TRANSPORT_MODES.find(item => item.value === value)
  color.value = suggestLineColor(network.lines.value.map(line => line.color), definition?.accent)
  emblem.value = value === 'BRT' ? 'EXPRESS' : value === 'TER' || value === 'TGV' ? 'TRAIN' : value === 'CAR' ? 'BUS' : value
})


async function importLogo(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  logoError.value = null
  try {
    customLogoDataUrl.value = await createLineLogoDataUrl(file)
  }
  catch (error) {
    logoError.value = error instanceof Error ? error.message : 'Impossible d’importer cette image.'
  }
}

async function createLine() {
  const line = await network.startLine(mode.value, name.value || undefined)
  if (!line) return
  await network.setLineIdentity(line.id, {
    shortCode: shortCode.value || line.shortCode,
    color: color.value,
    emblem: emblem.value,
  })
  if (customLogoDataUrl.value) await network.setLineCustomLogo(line.id, customLogoDataUrl.value)
  emit('created', line.id)
  emit('close')
}
</script>

<template>
  <section class="creation-panel cu-shell" aria-labelledby="creation-title">
    <header class="cu-head">
      <div class="cu-head__copy">
        <h2 id="creation-title" class="cu-head__title">Nouvelle ligne</h2>
        <p class="cu-head__sub">Choisissez le mode à gauche, puis son identité à droite.</p>
      </div>
      <button class="cu-close" type="button" aria-label="Fermer" @click="emit('close')">×</button>
    </header>

    <div class="cu-split creation-split">
      <nav class="cu-list" aria-label="Mode de transport">
        <template v-if="urbanModes.length">
          <p class="cu-group">Réseau urbain</p>
          <button v-for="item in urbanModes" :key="item.value" type="button" class="cu-row" :style="{ '--cu-row-accent': item.accent }" :aria-current="mode === item.value" @click="chooseMode(item.value)">
            <span class="cu-tile" :style="{ '--tile': item.accent }"><TransportModeIcon :mode="item.value" /></span>
            <span class="cu-row__copy"><span class="cu-row__title">{{ item.label }}</span><span class="cu-row__sub">{{ money(getModeEconomyDefinition(item.value).infrastructurePerKm) }} / km</span></span>
            <span class="cu-row__meta">{{ item.shortLabel }}</span>
          </button>
        </template>
        <template v-if="intercityModes.length">
          <p class="cu-group">Interurbain, opérateur indépendant</p>
          <button v-for="item in intercityModes" :key="item.value" type="button" class="cu-row" :style="{ '--cu-row-accent': item.accent }" :aria-current="mode === item.value" @click="chooseMode(item.value)">
            <span class="cu-tile" :style="{ '--tile': item.accent }"><TransportModeIcon :mode="item.value" /></span>
            <span class="cu-row__copy"><span class="cu-row__title">{{ item.label }}</span><span class="cu-row__sub">{{ money(getModeEconomyDefinition(item.value).infrastructurePerKm) }} / km</span></span>
            <span class="cu-row__meta">{{ item.shortLabel }}</span>
          </button>
        </template>
      </nav>

      <section class="cu-detail">
        <div class="cu-hero">
          <span class="cu-tile cu-tile--lg" :style="{ '--tile': selectedMode.accent }"><TransportModeIcon :mode="selectedMode.value" /></span>
          <div class="cu-hero__copy">
            <h3 class="cu-hero__title">{{ selectedMode.label }}</h3>
            <p class="cu-hero__text">{{ modeStory.text }}</p>
          </div>
        </div>

        <div class="cu-stats">
          <div class="cu-stat"><span class="cu-stat__value">{{ money(selectedModeEconomy.stationCost) }}</span><span class="cu-stat__label">par station</span></div>
          <div class="cu-stat"><span class="cu-stat__value">{{ money(selectedModeEconomy.infrastructurePerKm) }}</span><span class="cu-stat__label">par kilomètre</span></div>
          <div class="cu-stat"><span class="cu-stat__value">{{ formatGameNumber(vehicleModel.capacity) }}</span><span class="cu-stat__label">places par véhicule</span></div>
          <div class="cu-stat"><span class="cu-stat__value">{{ vehicleModel.maxSpeedKmh }} km/h</span><span class="cu-stat__label">vitesse maximale</span></div>
        </div>
        <p class="cu-note"><strong>Tracé.</strong> {{ modeStory.routing }} <span data-i18n-skip>{{ vehicleModel.name }}</span> · {{ vehicleModel.composition }}.</p>
        <p v-if="modeConstraintNote" class="cu-note cu-note--warn">{{ modeConstraintNote }}</p>

        <section class="cu-section">
          <h3 class="cu-section__title">Identité de la ligne</h3>
          <div class="creation-identity">
            <label class="cu-field creation-identity__name"><span>Nom</span><input v-model="name" maxlength="60" :placeholder="`${selectedMode.label} ${lineCount + 1}`"></label>
            <label class="cu-field"><span>Indice</span><input v-model="shortCode" maxlength="4" :placeholder="String(lineCount + 1)"></label>
          </div>
          <div class="cu-field">
            <span>Couleur</span>
            <div class="creation-swatches" role="radiogroup" aria-label="Couleur de la ligne">
              <button
                v-for="swatch in swatches"
                :key="swatch"
                type="button"
                role="radio"
                class="creation-swatch"
                :class="{ used: usedColors.has(swatch.toLowerCase()) }"
                :style="{ '--swatch': swatch }"
                :aria-checked="color.toLowerCase() === swatch.toLowerCase()"
                :title="usedColors.has(swatch.toLowerCase()) ? 'Déjà utilisée par une autre ligne' : swatch"
                @click="color = swatch"
              />
              <label class="creation-swatch creation-swatch--custom" title="Couleur personnalisée"><input v-model="color" type="color" aria-label="Couleur personnalisée"><span>+</span></label>
            </div>
          </div>
          <div class="creation-preview">
            <span class="cu-badge cu-badge--lg" :style="{ '--badge': color }"><img v-if="customLogoDataUrl" :src="customLogoDataUrl" alt="Logo personnalisé"><template v-else>{{ previewCode }}</template></span>
            <span class="creation-preview__copy"><strong data-i18n-skip>{{ previewName }}</strong><small>{{ selectedMode.label }} · aperçu sur le plan</small></span>
            <span class="creation-preview__stripe" :style="{ background: color }" aria-hidden="true" />
          </div>
          <div class="creation-logo">
            <span><strong>Logo personnalisé</strong><small>Facultatif : sans image, CLU affiche l’indice dans la couleur de la ligne.</small></span>
            <div class="cu-actions">
              <label class="cu-btn cu-btn--sm">Importer<input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" hidden @change="importLogo"></label>
              <button v-if="customLogoDataUrl" type="button" class="cu-btn cu-btn--sm cu-btn--quiet" @click="customLogoDataUrl = undefined">Retirer</button>
            </div>
          </div>
          <p v-if="logoError" class="cu-note cu-note--danger">{{ logoError }}</p>
        </section>
      </section>
    </div>

    <footer class="cu-foot">
      <button class="cu-btn cu-btn--quiet" type="button" @click="emit('close')">Annuler</button>
      <span class="cu-foot__summary">{{ selectedMode.label }} · <strong data-i18n-skip>{{ previewName }}</strong></span>
      <div class="cu-foot__actions"><button class="cu-btn cu-btn--primary cu-btn--lg" type="button" @click="createLine">Tracer la ligne</button></div>
    </footer>
  </section>
</template>

<style scoped>
.creation-panel{width:100%;height:100%}
.creation-split{--cu-list-width:300px}
.creation-panel :deep(.transport-mode-icon){width:22px;height:22px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.creation-panel .cu-tile--lg :deep(.transport-mode-icon){width:32px;height:32px}
.creation-panel :deep(.transport-mode-icon circle){fill:currentColor;stroke:none}
.creation-identity{display:grid;grid-template-columns:minmax(0,1fr) 120px;gap:12px}
.creation-swatches{display:flex;flex-wrap:wrap;gap:8px}
.creation-swatch{position:relative;width:34px;height:34px;padding:0;border:0;border-radius:50%;background:var(--swatch);cursor:pointer;box-shadow:inset 0 0 0 1px rgb(0 0 0 / 18%)}
.creation-swatch.used{opacity:.4}
.creation-swatch[aria-checked='true']::after{content:'';position:absolute;inset:-5px;border-radius:50%;border:2px solid var(--swatch);pointer-events:none}
.creation-swatch--custom{display:grid;place-items:center;overflow:hidden;background:conic-gradient(#ef6a6a,#ffd166,#69d391,#56b4ff,#ba8cff,#ef6a6a)}
.creation-swatch--custom input{position:absolute;inset:0;opacity:0;cursor:pointer}
.creation-swatch--custom span{font-family:var(--cu-font-display);font-weight:700;color:#fff;text-shadow:0 1px 2px rgb(0 0 0 / 50%);pointer-events:none}
.creation-preview{position:relative;display:flex;align-items:center;gap:14px;padding:14px 16px;border-radius:var(--cu-r-l);background:var(--cu-raised);overflow:hidden}
.creation-preview__copy{display:grid;gap:2px;min-width:0}
.creation-preview__copy strong{font-family:var(--cu-font-display);font-size:calc(19px * var(--cu-s));overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.creation-preview__copy small{color:var(--cu-text-2);font-size:calc(13px * var(--cu-s))}
.creation-preview__stripe{position:absolute;right:-10px;top:50%;width:160px;height:8px;margin-top:-4px;border-radius:4px;opacity:.85}
.creation-logo{display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap}
.creation-logo>span{display:grid;gap:2px}
.creation-logo strong{font-size:calc(14.5px * var(--cu-s));font-weight:600}
.creation-logo small{color:var(--cu-text-2);font-size:calc(13px * var(--cu-s))}
@media(max-width:560px){.creation-identity{grid-template-columns:1fr}}
</style>
