<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { currentGameLocale, translateGameText, formatGameInteger, formatGameCurrencyCompact, formatGamePercent, formatGameNumber, gameNumericCollator } from '../../../config/i18n'
import CuIcon from '../../ui/CuIcon.vue'
import { getTransportModeDefinition } from '../../../config/transportModes'
import { useGameNetwork } from '../../../composables/useGameNetwork'
import { useGameRollingStock } from '../../../composables/useGameRollingStock'
import { useGameDialog } from '../../../composables/useGameDialog'
import { useCluOnline } from '../../../composables/useCluOnline'
import { useGameSelection } from '../../../composables/useGameSelection'
import { getLineAllStations } from '../../../engine/network/geometry'
import { focusGameMapPoint } from '../../../utils/mapBridge'
import type { GameLine, GameTransportMode } from '../../../types/network'

const network = useGameNetwork()
const rollingStock = useGameRollingStock()
const dialogs = useGameDialog()
const online = useCluOnline()

const onlineSession = computed(() => online.sessionConnectee.value)
const canManageFleet = computed(() => !onlineSession.value || online.peut('gerer_materiel_roulant'))
const canManageDepots = computed(() => !onlineSession.value || online.peut('gerer_depots'))
const fleetLockedReason = computed(() => canManageFleet.value ? '' : translateGameText('Permission requise : gérer le matériel roulant.', currentGameLocale()))
const depotsLockedReason = computed(() => canManageDepots.value ? '' : translateGameText('Permission requise : gérer les dépôts.', currentGameLocale()))

const MODE_ORDER: GameTransportMode[] = ['TGV', 'TER', 'RER', 'TRAIN', 'METRO', 'TRAM', 'CAR', 'CABLE', 'FERRY', 'BRT', 'BUS']
const modelDrafts = reactive<Record<string, string>>({})
const transferTargets = reactive<Record<string, string>>({})
const transferCounts = reactive<Record<string, number>>({})
const fleetPending = reactive<Record<string, boolean>>({})

/* V2 — à gauche : le parc et les dépôts ; à droite : la fiche choisie. */
const view = ref<'OVERVIEW' | 'DEPOTS' | string>('OVERVIEW')
const fleetSelection = useGameSelection()
watch(() => fleetSelection.panelLineRequest.value, request => {
  if (!request) return
  const lineId = fleetSelection.consumePanelLine()
  if (lineId) view.value = lineId
}, { immediate: true })
const activeLine = computed(() => sortedLines.value.find(line => line.id === view.value) ?? null)

const depotName = ref('')
const depotMode = ref<GameTransportMode>('RER')
const depotAnchor = ref('')
const depotCapacity = ref(30)

function money(value: number) {
  return formatGameCurrencyCompact(value)
}
function integer(value: number) {
  return formatGameInteger(value)
}
function percent(value: number) {
  return formatGamePercent(value)
}

const sortedLines = computed(() => {
  const collator = gameNumericCollator()
  const rank = new Map(MODE_ORDER.map((mode, index) => [mode, index]))
  return network.lines.value.slice().sort((a, b) => {
    const byMode = (rank.get(a.mode) ?? 99) - (rank.get(b.mode) ?? 99)
    if (byMode) return byMode
    return collator.compare(a.shortCode || a.name, b.shortCode || b.name) || collator.compare(a.name, b.name)
  })
})

const totalRequired = computed(() => sortedLines.value.reduce((total, line) => total + rollingStock.requiredVehicles(line), 0))
const totalReserve = computed(() => sortedLines.value.reduce((total, line) => total + rollingStock.reserveVehicles(line), 0))
const linesWithoutDepot = computed(() => sortedLines.value.filter(line => !line.depotId && line.vehicleCount > 0).length)

const depotAnchorOptions = computed(() => {
  const options: Array<{ key: string; label: string; longitude: number; latitude: number }> = []
  for (const line of sortedLines.value.filter(line => line.mode === depotMode.value)) {
    for (const station of getLineAllStations(line)) {
      options.push({
        key: `${line.id}|${station.id}`,
        label: `${line.shortCode} · ${station.name}`,
        longitude: station.longitude,
        latitude: station.latitude,
      })
    }
  }
  return options
})

watch(depotAnchorOptions, options => {
  if (!options.some(option => option.key === depotAnchor.value)) depotAnchor.value = options[0]?.key ?? ''
}, { immediate: true })

const newDepotCost = computed(() => rollingStock.depotConstructionCost(depotMode.value, depotCapacity.value))

function currentModel(line: GameLine) {
  return rollingStock.model(line)
}
function modelDraft(line: GameLine) {
  if (!modelDrafts[line.id]) modelDrafts[line.id] = currentModel(line).id
  return modelDrafts[line.id]!
}
function modelOptions(line: GameLine) {
  return rollingStock.modelsForMode(line.mode)
}
function setModelDraft(lineId: string, event: Event) {
  modelDrafts[lineId] = (event.target as HTMLSelectElement).value
}
function compatibleTransferTargets(line: GameLine) {
  const modelId = currentModel(line).id
  return sortedLines.value.filter(other => other.id !== line.id && other.mode === line.mode && currentModel(other).id === modelId)
}
function depotOptions(line: GameLine) {
  return rollingStock.depots.value.filter(depot => depot.mode === line.mode)
}
function transferCount(line: GameLine) {
  if (!(line.id in transferCounts)) transferCounts[line.id] = 1
  return transferCounts[line.id]!
}
function setTransferCount(line: GameLine, event: Event) {
  const value = Number((event.target as HTMLInputElement).value)
  transferCounts[line.id] = Math.min(Math.max(1, Number.isFinite(value) ? Math.floor(value) : 1), Math.max(1, line.vehicleCount))
}

async function adjustFleet(line: GameLine, delta: number) {
  if (!canManageFleet.value) return
  if (fleetPending[line.id]) return
  fleetPending[line.id] = true
  try {
    const ok = await rollingStock.setFleetSize(line.id, Math.max(0, line.vehicleCount + delta))
    if (!ok) await dialogs.alert('Ajustement impossible : trésorerie insuffisante ou capacité du dépôt atteinte.', { title: 'Parc non modifié' })
  }
  finally { fleetPending[line.id] = false }
}

async function completeFleet(line: GameLine) {
  if (!canManageFleet.value) return
  const target = Math.max(line.vehicleCount, rollingStock.requiredVehicles(line))
  const ok = await rollingStock.setFleetSize(line.id, target)
  if (!ok) await dialogs.alert('Impossible de compléter le parc : vérifiez la trésorerie et la capacité du dépôt.', { title: 'Parc incomplet' })
}

async function applyModel(line: GameLine) {
  if (!canManageFleet.value) return
  const next = modelDrafts[line.id] ?? currentModel(line).id
  if (next === currentModel(line).id) return
  const ok = await rollingStock.replaceModel(line.id, next)
  if (!ok) {
    modelDrafts[line.id] = currentModel(line).id
    await dialogs.alert('Le remplacement complet du parc ne peut pas être financé actuellement.', { title: 'Remplacement impossible' })
  }
}

async function assignDepot(line: GameLine, event: Event) {
  if (!canManageDepots.value) return
  const value = (event.target as HTMLSelectElement).value
  const ok = await rollingStock.assignLineToDepot(line.id, value || null)
  if (!ok) {
    ;(event.target as HTMLSelectElement).value = line.depotId ?? ''
    await dialogs.alert('Ce dépôt n’a pas assez de places libres pour accueillir tout le parc de cette ligne.', { title: 'Dépôt saturé' })
  }
}

function depotDistanceLabel(line: GameLine) {
  const access = rollingStock.depotAccess(line)
  if (access.distanceKm === null) return 'Aucun dépôt affecté'
  return `${access.distanceKm.toFixed(1)} km de la ligne`
}

async function autoAssignDepot(line: GameLine) {
  if (!canManageDepots.value) return
  const candidate = rollingStock.suggestedDepot(line)
  if (!candidate) {
    await dialogs.alert('Aucun dépôt compatible ne dispose d’assez de places pour cette ligne.', { title: 'Aucun dépôt disponible' })
    return
  }
  const ok = await rollingStock.autoAssignNearestDepot(line.id)
  if (!ok) await dialogs.alert('L’affectation automatique n’a pas pu être appliquée.', { title: 'Affectation impossible' })
}

async function transfer(line: GameLine) {
  if (!canManageFleet.value) return
  const targetId = transferTargets[line.id]
  if (!targetId) return
  const ok = await rollingStock.transferVehicles(line.id, targetId, transferCount(line))
  if (!ok) await dialogs.alert('Transfert impossible : modèles incompatibles, parc insuffisant ou dépôt destinataire saturé.', { title: 'Transfert impossible' })
}

async function createDepot() {
  if (!canManageDepots.value) return
  const anchor = depotAnchorOptions.value.find(option => option.key === depotAnchor.value)
  if (!anchor) {
    await dialogs.alert('Choisissez une station existante du mode concerné pour implanter le dépôt.', { title: 'Emplacement requis' })
    return
  }
  const depot = await rollingStock.createDepot({
    name: depotName.value,
    mode: depotMode.value,
    longitude: anchor.longitude,
    latitude: anchor.latitude,
    capacity: depotCapacity.value,
  })
  if (!depot) {
    await dialogs.alert('Construction impossible : vérifiez la trésorerie.', { title: 'Dépôt non construit' })
    return
  }
  depotName.value = ''
  focusGameMapPoint(depot.longitude, depot.latitude, 13)
}

async function expandDepot(depotId: string, added: number) {
  if (!canManageDepots.value) return
  const ok = await rollingStock.expandDepot(depotId, added)
  if (!ok) await dialogs.alert('Extension impossible : capacité maximale atteinte ou trésorerie insuffisante.', { title: 'Extension impossible' })
}

async function removeDepot(depotId: string) {
  if (!canManageDepots.value) return
  const ok = await rollingStock.deleteDepot(depotId)
  if (!ok) await dialogs.alert('Retirez d’abord toutes les lignes affectées à ce dépôt.', { title: 'Dépôt encore utilisé' })
}
</script>

<template>
  <div class="cu-split fleet-split">
    <nav class="cu-list" aria-label="Matériel roulant">
      <button type="button" class="cu-row" :aria-current="view === 'OVERVIEW'" @click="view = 'OVERVIEW'">
        <span class="cu-tile"><CuIcon name="train" /></span>
        <span class="cu-row__copy"><span class="cu-row__title">Parc total</span><span class="cu-row__sub">{{ integer(rollingStock.totalVehicles.value) }} véhicules · {{ integer(totalRequired) }} nécessaires</span></span>
      </button>
      <button type="button" class="cu-row" :aria-current="view === 'DEPOTS'" @click="view = 'DEPOTS'">
        <span class="cu-tile"><CuIcon name="home" /></span>
        <span class="cu-row__copy"><span class="cu-row__title">Dépôts</span><span class="cu-row__sub">{{ rollingStock.depots.value.length }} dépôt{{ rollingStock.depots.value.length > 1 ? 's' : '' }}{{ linesWithoutDepot ? ` · ${linesWithoutDepot} ligne${linesWithoutDepot > 1 ? 's' : ''} sans dépôt` : '' }}</span></span>
        <span v-if="linesWithoutDepot" class="cu-row__count fleet-warn-count">{{ linesWithoutDepot }}</span>
      </button>
      <template v-if="sortedLines.length">
        <p class="cu-group">Parc par ligne</p>
        <button v-for="line in sortedLines" :key="line.id" type="button" class="cu-row" :style="{ '--cu-row-accent': line.color }" :aria-current="view === line.id" @click="view = line.id">
          <span class="cu-badge" :style="{ '--badge': line.color }"><img v-if="line.customLogoDataUrl" :src="line.customLogoDataUrl" :alt="line.name"><template v-else>{{ line.shortCode }}</template></span>
          <span class="cu-row__copy"><span class="cu-row__title" data-i18n-skip>{{ line.name }}</span><span class="cu-row__sub">{{ currentModel(line).name }}</span></span>
          <span class="cu-row__meta" :class="{ 'fleet-short': line.vehicleCount < rollingStock.requiredVehicles(line) }">{{ line.vehicleCount }}/{{ rollingStock.requiredVehicles(line) }}</span>
        </button>
      </template>
    </nav>

    <section class="cu-detail">
      <!-- Vue d'ensemble -->
      <template v-if="view === 'OVERVIEW'">
        <div class="cu-hero">
          <span class="cu-tile cu-tile--lg"><CuIcon name="train" :size="28" /></span>
          <div class="cu-hero__copy"><h2 class="cu-hero__title">Votre parc</h2><p class="cu-hero__text">Chaque ligne a besoin d’assez de véhicules pour tenir sa fréquence, plus une réserve pour les pannes et les renforts.</p></div>
        </div>
        <div class="cu-stats">
          <div class="cu-stat"><span class="cu-stat__value">{{ integer(rollingStock.totalVehicles.value) }}</span><span class="cu-stat__label">véhicules au total</span></div>
          <div class="cu-stat" :class="rollingStock.totalVehicles.value < totalRequired ? 'is-warn' : ''"><span class="cu-stat__value">{{ integer(totalRequired) }}</span><span class="cu-stat__label">nécessaires au service</span></div>
          <div class="cu-stat"><span class="cu-stat__value">{{ integer(totalReserve) }}</span><span class="cu-stat__label">en réserve</span></div>
          <div class="cu-stat"><span class="cu-stat__value">{{ integer(rollingStock.assignedDepotVehicles.value) }} / {{ integer(rollingStock.totalDepotCapacity.value) }}</span><span class="cu-stat__label">places en dépôt</span></div>
        </div>
        <p v-if="!sortedLines.length" class="cu-note">Créez d’abord une ligne pour gérer son matériel roulant.</p>
        <p v-else-if="linesWithoutDepot" class="cu-note cu-note--warn"><strong>{{ linesWithoutDepot }} ligne{{ linesWithoutDepot > 1 ? 's' : '' }} sans dépôt.</strong> Une petite surcharge d’exploitation s’applique. Construisez un dépôt dans « Dépôts ».</p>
      </template>

      <!-- Dépôts -->
      <template v-else-if="view === 'DEPOTS'">
        <div class="cu-hero">
          <span class="cu-tile cu-tile--lg"><CuIcon name="home" :size="28" /></span>
          <div class="cu-hero__copy"><h2 class="cu-hero__title">Dépôts</h2><p class="cu-hero__text">Un dépôt est implanté près d’une station. Une ligne qui y est affectée ne peut pas dépasser sa capacité.</p></div>
        </div>
        <p v-if="!canManageDepots" class="cu-note cu-note--warn">{{ depotsLockedReason }}</p>
        <section class="cu-section">
          <h3 class="cu-section__title">Construire un dépôt · {{ money(newDepotCost) }}</h3>
          <div class="cu-fields">
            <label class="cu-field"><span>Nom</span><input v-model="depotName" :disabled="!canManageDepots" maxlength="60" placeholder="Dépôt principal"></label>
            <label class="cu-field"><span>Mode</span><select v-model="depotMode" :disabled="!canManageDepots"><option v-for="mode in MODE_ORDER" :key="mode" :value="mode">{{ getTransportModeDefinition(mode).label }}</option></select></label>
            <label class="cu-field"><span>Capacité</span><input v-model.number="depotCapacity" :disabled="!canManageDepots" type="number" min="1" max="500"></label>
          </div>
          <label class="cu-field"><span>Emplacement</span><select v-model="depotAnchor" :disabled="!canManageDepots"><option v-if="!depotAnchorOptions.length" value="">Aucune station disponible</option><option v-for="option in depotAnchorOptions" :key="option.key" :value="option.key" data-i18n-skip>{{ option.label }}</option></select></label>
          <div class="cu-actions"><button type="button" class="cu-btn cu-btn--primary" :disabled="!canManageDepots || !depotAnchorOptions.length" @click="createDepot">Construire · {{ money(newDepotCost) }}</button></div>
        </section>
        <section v-if="rollingStock.depots.value.length" class="cu-section">
          <h3 class="cu-section__title">Mes dépôts</h3>
          <article v-for="depot in rollingStock.depots.value" :key="depot.id" class="fleet-depot">
            <div class="fleet-depot__head">
              <span class="cu-tile" :style="{ '--tile': getTransportModeDefinition(depot.mode).accent }"><CuIcon name="home" /></span>
              <span class="fleet-depot__copy"><strong data-i18n-skip>{{ depot.name }}</strong><small>{{ getTransportModeDefinition(depot.mode).label }} · {{ rollingStock.depotUsedCapacity(depot.id) }}/{{ depot.capacity }} places utilisées</small></span>
              <button type="button" class="cu-btn cu-btn--sm cu-btn--quiet" aria-label="Voir sur la carte" @click="focusGameMapPoint(depot.longitude, depot.latitude, 13)"><CuIcon name="map-pin" :size="16" /></button>
            </div>
            <div class="fleet-bar"><i :style="{ width: `${Math.min(100, rollingStock.depotUsedCapacity(depot.id) / Math.max(1, depot.capacity) * 100)}%` }" /></div>
            <div class="cu-actions">
              <button type="button" class="cu-btn cu-btn--sm" :disabled="!canManageDepots" @click="expandDepot(depot.id, 10)">+10 places · {{ money(rollingStock.depotExpansionCost(depot.mode, 10)) }}</button>
              <button type="button" class="cu-btn cu-btn--sm" :disabled="!canManageDepots" @click="expandDepot(depot.id, 25)">+25 places · {{ money(rollingStock.depotExpansionCost(depot.mode, 25)) }}</button>
              <button type="button" class="cu-btn cu-btn--sm cu-btn--quiet cu-btn--danger" :disabled="!canManageDepots" @click="removeDepot(depot.id)">Supprimer</button>
            </div>
          </article>
        </section>
      </template>

      <!-- Ligne -->
      <template v-else-if="activeLine">
        <div class="cu-hero">
          <span class="cu-badge cu-badge--lg" :style="{ '--badge': activeLine.color }"><img v-if="activeLine.customLogoDataUrl" :src="activeLine.customLogoDataUrl" :alt="activeLine.name"><template v-else>{{ activeLine.shortCode }}</template></span>
          <div class="cu-hero__copy"><h2 class="cu-hero__title" data-i18n-skip>{{ activeLine.name }}</h2><p class="cu-hero__text">{{ getTransportModeDefinition(activeLine.mode).label }} · {{ currentModel(activeLine).name }} · {{ currentModel(activeLine).composition }}</p></div>
        </div>
        <p v-if="!canManageFleet" class="cu-note cu-note--warn">{{ fleetLockedReason }}</p>
        <section class="cu-section">
          <h3 class="cu-section__title">Nombre de véhicules</h3>
          <div class="fleet-counter">
            <button type="button" class="cu-btn cu-btn--sm" :disabled="!canManageFleet" aria-label="Un de moins" @click="adjustFleet(activeLine, -1)">−</button>
            <strong>{{ activeLine.vehicleCount }}</strong>
            <button type="button" class="cu-btn cu-btn--sm" :disabled="!canManageFleet" aria-label="Un de plus" @click="adjustFleet(activeLine, 1)">+</button>
            <button type="button" class="cu-btn cu-btn--sm" :disabled="!canManageFleet" @click="adjustFleet(activeLine, 5)">+5</button>
            <button type="button" class="cu-btn cu-btn--sm cu-btn--primary" :disabled="!canManageFleet" @click="completeFleet(activeLine)">Compléter le parc</button>
          </div>
          <p class="cu-text">{{ rollingStock.requiredVehicles(activeLine) }} nécessaires · réserve de {{ rollingStock.reserveVehicles(activeLine) }} · état moyen {{ Math.round(activeLine.fleetCondition) }} % · {{ money(currentModel(activeLine).purchaseCost) }} l’unité.</p>
        </section>
        <div class="cu-stats">
          <div class="cu-stat"><span class="cu-stat__value">{{ integer(rollingStock.effectiveCapacity(activeLine)) }}</span><span class="cu-stat__label">places par véhicule</span></div>
          <div class="cu-stat"><span class="cu-stat__value">{{ rollingStock.effectiveSpeed(activeLine).toFixed(0) }} km/h</span><span class="cu-stat__label">vitesse commerciale</span></div>
          <div class="cu-stat"><span class="cu-stat__value">{{ percent(currentModel(activeLine).reliability) }}</span><span class="cu-stat__label">fiabilité du modèle</span></div>
          <div class="cu-stat"><span class="cu-stat__value">{{ Math.round(currentModel(activeLine).energyIndex * 100) }}</span><span class="cu-stat__label">indice énergie (100 = standard)</span></div>
        </div>
        <section class="cu-section">
          <h3 class="cu-section__title">Modèle de véhicule</h3>
          <div class="cu-options">
            <button v-for="candidate in modelOptions(activeLine)" :key="candidate.id" type="button" class="cu-option" :aria-pressed="modelDraft(activeLine) === candidate.id" :disabled="!canManageFleet" @click="modelDrafts[activeLine.id] = candidate.id">
              <span class="cu-option__title">{{ candidate.name }}</span>
              <span class="cu-option__text">{{ candidate.generationLabel }} · {{ candidate.composition }} · {{ formatGameNumber(candidate.capacity) }} places · {{ candidate.maxSpeedKmh }} km/h</span>
              <span class="cu-option__value">{{ money(candidate.purchaseCost) }}</span>
            </button>
          </div>
          <div class="cu-actions"><button type="button" class="cu-btn" :disabled="!canManageFleet || modelDraft(activeLine) === currentModel(activeLine).id" @click="applyModel(activeLine)">{{ activeLine.vehicleCount ? 'Remplacer tout le parc' : 'Choisir ce modèle' }}</button></div>
        </section>
        <section class="cu-section">
          <h3 class="cu-section__title">Dépôt</h3>
          <label class="cu-field"><span>Dépôt affecté</span><select :value="activeLine.depotId ?? ''" :disabled="!canManageDepots" @change="assignDepot(activeLine, $event)"><option value="">Aucun</option><option v-for="depot in depotOptions(activeLine)" :key="depot.id" :value="depot.id">{{ depot.name }} · {{ rollingStock.depotUsedCapacity(depot.id) }}/{{ depot.capacity }}</option></select></label>
          <p class="cu-note" :class="{ 'cu-note--warn': (!activeLine.depotId && activeLine.vehicleCount > 0) || (rollingStock.depotAccess(activeLine).distanceKm ?? 0) > 15 }">{{ activeLine.depotId ? `Remisé à ${rollingStock.depotForLine(activeLine)?.name ?? 'dépôt'} · ${depotDistanceLabel(activeLine)}` : 'Aucun dépôt affecté : une petite surcharge d’exploitation est appliquée.' }}</p>
          <div v-if="rollingStock.suggestedDepot(activeLine) && rollingStock.suggestedDepot(activeLine)?.depot.id !== activeLine.depotId" class="cu-actions">
            <button type="button" class="cu-btn cu-btn--sm" :disabled="!canManageDepots" @click="autoAssignDepot(activeLine)">Affecter au plus proche · {{ rollingStock.suggestedDepot(activeLine)?.depot.name }} ({{ rollingStock.suggestedDepot(activeLine)?.distanceKm.toFixed(1) }} km)</button>
          </div>
        </section>
        <section v-if="compatibleTransferTargets(activeLine).length && activeLine.vehicleCount" class="cu-section">
          <h3 class="cu-section__title">Transférer des véhicules</h3>
          <p class="cu-section__hint">Même mode et même modèle : le parc change seulement d’affectation, sans achat ni revente.</p>
          <div class="cu-fields">
            <label class="cu-field"><span>Vers la ligne</span><select v-model="transferTargets[activeLine.id]" :disabled="!canManageFleet"><option value="">Choisir…</option><option v-for="target in compatibleTransferTargets(activeLine)" :key="target.id" :value="target.id" data-i18n-skip>{{ target.shortCode }} · {{ target.name }}</option></select></label>
            <label class="cu-field"><span>Nombre</span><input :value="transferCount(activeLine)" :disabled="!canManageFleet" type="number" min="1" :max="activeLine.vehicleCount" @input="setTransferCount(activeLine, $event)"></label>
          </div>
          <div class="cu-actions"><button type="button" class="cu-btn" :disabled="!canManageFleet || !transferTargets[activeLine.id]" @click="transfer(activeLine)">Transférer</button></div>
        </section>
      </template>
    </section>
  </div>
</template>

<style scoped>
.fleet-split{--cu-list-width:300px;height:100%}
.fleet-warn-count{background:var(--cu-amber);color:#1b1300}
.fleet-short{color:var(--cu-amber)}
.fleet-counter{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.fleet-counter strong{min-width:48px;text-align:center;font-family:var(--cu-font-display);font-size:calc(28px * var(--cu-s))}
.fleet-depot{display:grid;gap:10px;padding:14px 16px;border-radius:var(--cu-r-l);background:var(--cu-raised)}
.fleet-depot__head{display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:12px}
.fleet-depot__copy{display:grid;gap:2px}
.fleet-depot__copy small{color:var(--cu-text-2);font-size:calc(13px * var(--cu-s))}
.fleet-bar{height:8px;border-radius:4px;background:var(--cu-raised-2);overflow:hidden}
.fleet-bar i{display:block;height:100%;border-radius:inherit;background:var(--cu-accent)}
</style>
