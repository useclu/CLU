<script setup lang="ts">
import { formatGameInteger, formatGameCurrencyCompact, formatGamePercent } from '../../../config/i18n'
import { computed, ref } from 'vue'
import { getTransportModeDefinition } from '../../../config/transportModes'
import { useGameInfoCenter } from '../../../composables/useGameInfoCenter'
import { useGameEvents } from '../../../composables/useGameEvents'
import { useGameMunicipalities } from '../../../composables/useGameMunicipalities'
import { useGameSelection } from '../../../composables/useGameSelection'
import { useGameAnalytics } from '../../../composables/useGameAnalytics'
import { useGameSettings } from '../../../composables/useGameSettings'
import { useGameAssistant } from '../../../composables/useGameAssistant'
import { useCluOnline } from '../../../composables/useCluOnline'
import { currentGameLocale, translateGameText } from '../../../config/i18n'
import CuIcon, { type CuIconName } from '../../ui/CuIcon.vue'

const emit = defineEmits<{ 'show-area': [code: string] }>()

const info = useGameInfoCenter()
const events = useGameEvents()
const municipalities = useGameMunicipalities()
const selection = useGameSelection()
const analytics = useGameAnalytics()
const preferences = useGameSettings()
const assistant = useGameAssistant()
const online = useCluOnline()
const onlineAccepted = computed(() => online.sessionActive.value && online.moi.value?.statut === 'accepte')
const canManageEvents = computed(() => !onlineAccepted.value || online.estAdmin.value || online.peut('gerer_evenements'))
const canManageUrbanism = computed(() => !onlineAccepted.value || online.estAdmin.value || online.peut('gerer_urbanisme'))
const eventPermissionHint = computed(() => canManageEvents.value ? '' : translateGameText('Permission requise : gérer les événements.', currentGameLocale()))
const urbanismPermissionHint = computed(() => canManageUrbanism.value ? '' : translateGameText('Permission requise : gérer l’urbanisme.', currentGameLocale()))
const contextualTipsEnabled = computed(() => preferences.settings.value.contextualTips !== false)
const negotiationRequest = ref<any | null>(null)
const negotiationAmountValue = ref(0)
const negotiationResponse = ref<{ status: string; message: string } | null>(null)

const alerts = computed(() => info.items.value.filter(item => !(item.category === 'MUNICIPALITY' && item.severity === 'OPPORTUNITY')))
const urgentAlerts = computed(() => alerts.value.filter(item => ['CRITICAL', 'WARNING'].includes(item.severity)).slice(0, 3))
const otherAttentionAlerts = computed(() => alerts.value.filter(item => ['CRITICAL', 'WARNING'].includes(item.severity)).slice(3))
const informationItems = computed(() => alerts.value.filter(item => item.severity === 'INFO'))
const negotiationMax = computed(() => Math.max(1_000_000, Math.ceil(((negotiationRequest.value?.subsidyAmount ?? 0) * 1.65) / 1_000_000) * 1_000_000))

function openNegotiation(request: any) {
  if (!canManageUrbanism.value) return
  negotiationRequest.value = request
  negotiationAmountValue.value = Math.round((request.subsidyAmount ?? 0) / 100_000) * 100_000
  negotiationResponse.value = null
}
function closeNegotiation() {
  negotiationRequest.value = null
  negotiationResponse.value = null
}
async function proposeNegotiation() {
  if (!canManageUrbanism.value) return
  const request = negotiationRequest.value
  if (!request) return
  const result = await municipalities.negotiateRequest(request.id, negotiationAmountValue.value)
  if (result.status === 'ACCEPTED') {
    await municipalities.acceptRequest(request.id)
    negotiationResponse.value = { status: result.status, message: `La ville accepte votre proposition : ${money(negotiationAmountValue.value)}.` }
    return
  }
  if (result.status === 'COUNTERED') {
    negotiationAmountValue.value = request.subsidyAmount
    negotiationResponse.value = { status: result.status, message: `La ville refuse ce montant et propose ${money(request.subsidyAmount)}. Vous pouvez accepter ou tenter une dernière contre-proposition.` }
    return
  }
  negotiationResponse.value = { status: result.status, message: 'Je refuse de payer cette somme, je me retire.' }
}
async function acceptCounterOffer() {
  if (!canManageUrbanism.value) return
  const request = negotiationRequest.value
  if (!request) return
  await municipalities.acceptRequest(request.id)
  negotiationResponse.value = { status: 'ACCEPTED', message: `Accord conclu à ${money(request.subsidyAmount)}.` }
}

function choiceRequiresExpense(choice: any) {
  return Array.isArray(choice?.effects) && choice.effects.some((effect: any) => effect?.kind === 'BALANCE' && Number(effect.amount) < 0)
}
function canChooseEventChoice(choice: any) {
  if (!canManageEvents.value) return false
  if (!onlineAccepted.value || online.estAdmin.value) return true
  return !choiceRequiresExpense(choice) || online.peut('effectuer_depenses')
}
function eventChoiceHint(choice: any) {
  if (!canManageEvents.value) return eventPermissionHint.value
  if (choiceRequiresExpense(choice) && onlineAccepted.value && !online.estAdmin.value && !online.peut('effectuer_depenses')) {
    return translateGameText('Permission requise : effectuer des dépenses.', currentGameLocale())
  }
  return ''
}

function money(value: number) {
  return formatGameCurrencyCompact(value)
}
function integer(value: number) {
  return formatGameInteger(value)
}
function percent(value: number) {
  return formatGamePercent(value)
}
function focusInfo(item: any) {
  if (item.lineId && item.stationId) {
    selection.selectStation(item.lineId, item.stationId)
    window.dispatchEvent(new CustomEvent('clu-open-network-line', { detail: { lineId: item.lineId } }))
    return
  }
  if (item.lineId) {
    selection.selectLine(item.lineId)
    window.dispatchEvent(new CustomEvent('clu-open-network-line', { detail: { lineId: item.lineId } }))
  }
}
function requestTitle(kind: string) {
  if (kind === 'ADD_LINE') return 'Une ligne de plus'
  if (kind === 'BOOST_SERVICE') return 'Renforcer une ligne chargée'
  return 'Desservir la commune'
}
function requestDescription(request: any) {
  const referenceMode = getTransportModeDefinition(request.referenceMode ?? 'TRAM').label
  const residents = formatGameInteger(Math.round((request.population ?? 0) / 1000) * 1000)
  if (request.kind === 'ADD_LINE') {
    const current = Math.max(0, (request.targetLineCount ?? 1) - 1)
    return `Le secteur compte environ ${residents} habitants et ${current <= 1 ? 'une seule ligne le dessert' : `${current} lignes le desservent`}. Il demande une ligne de plus, qui s’arrête chez lui et relie d’autres quartiers : son arrêt actuel reste, il en faut un d’une autre ligne. L’aide est estimée sur un ${referenceMode}, puis recalculée selon le projet réellement livré.`
  }
  if (request.kind === 'BOOST_SERVICE') {
    const load = Number(request.reasonLoadRate)
    const loadCopy = Number.isFinite(load) && load > 0 ? `est chargée à ${formatGamePercent(Math.min(2, load))} dans le secteur` : 'est très chargée dans le secteur'
    return `${request.targetLineName ?? 'Une ligne existante'} ${loadCopy}. Le secteur demande de passer au niveau ${serviceLabel(request.targetServiceLevel)} ou d’ajouter au moins un véhicule. Le cofinancement dépend du mode et de l’effort réellement réalisé.`
  }
  return `Le secteur compte environ ${residents} habitants et n’a encore aucun arrêt. Il demande ${request.targetStationCount && request.targetStationCount > 1 ? `${request.targetStationCount} arrêts` : 'un premier arrêt'}. L’aide est estimée sur le mode ${referenceMode}, puis recalculée selon les travaux réellement réalisés.`
}
function serviceLabel(level?: string) {
  const labels: Record<string, string> = { REDUCED: 'Réduit', STANDARD: 'Standard', FREQUENT: 'Fréquent', INTENSIVE: 'Intensif' }
  return labels[level ?? ''] ?? 'supérieur'
}
function relationFor(code: string) {
  return municipalities.state.value?.relations.find(relation => relation.code === code) ?? null
}
function requestStatusLabel(status: string) {
  const labels: Record<string, string> = { COMPLETED: 'Accord réalisé', REFUSED: 'Refusé', FAILED: 'Engagement non tenu', EXPIRED: 'Offre expirée' }
  return labels[status] ?? status
}
/* V2 — Suivi : chaque dossier à gauche, son détail et ses décisions à droite. */
type SuiviKind = 'TODAY' | 'EVENT' | 'ALERT' | 'REQUEST' | 'AGREEMENT' | 'HISTORY'
interface SuiviEntry { key: string; kind: SuiviKind; group: 'TODO' | 'ONGOING' | 'OTHER'; title: string; sub: string; tone: 'danger' | 'warn' | 'info' | 'good'; icon: CuIconName; payload?: any }
const entries = computed<SuiviEntry[]>(() => {
  const list: SuiviEntry[] = [{ key: 'today', kind: 'TODAY', group: 'OTHER', title: 'Aujourd’hui', sub: analytics.networkHealth.value.label, tone: 'info', icon: 'chart' }]
  const event = events.activeEvent.value
  if (event) list.push({ key: `event-${event.id}`, kind: 'EVENT', group: 'TODO', title: event.title, sub: 'Décision attendue', tone: 'warn', icon: 'mission', payload: event })
  for (const item of urgentAlerts.value) list.push({ key: `alert-${item.id}`, kind: 'ALERT', group: 'TODO', title: item.title, sub: `${item.severity === 'CRITICAL' ? 'Urgent' : 'À surveiller'} · ${categoryLabel(item.category)}`, tone: item.severity === 'CRITICAL' ? 'danger' : 'warn', icon: 'alert', payload: item })
  for (const request of municipalities.pendingRequests.value) list.push({ key: `request-${request.id}`, kind: 'REQUEST', group: 'TODO', title: `${request.municipalityName}`, sub: requestTitle(request.kind), tone: 'info', icon: 'territory', payload: request })
  for (const request of municipalities.acceptedRequests.value) list.push({ key: `agreement-${request.id}`, kind: 'AGREEMENT', group: 'ONGOING', title: `${request.municipalityName}`, sub: `${requestTitle(request.kind)} · avant le jour ${request.completionDeadlineDay ?? '—'}`, tone: 'good', icon: 'check', payload: request })
  for (const item of [...otherAttentionAlerts.value, ...informationItems.value]) list.push({ key: `alert-${item.id}`, kind: 'ALERT', group: 'ONGOING', title: item.title, sub: `${item.severity === 'INFO' ? 'Info' : 'Suivi'} · ${categoryLabel(item.category)}`, tone: item.severity === 'INFO' ? 'info' : 'warn', icon: item.severity === 'INFO' ? 'bell' : 'alert', payload: item })
  list.push({ key: 'history', kind: 'HISTORY', group: 'OTHER', title: 'Historique', sub: 'Décisions et accords passés', tone: 'info', icon: 'clock' })
  return list
})
const todoEntries = computed(() => entries.value.filter(entry => entry.group === 'TODO'))
const ongoingEntries = computed(() => entries.value.filter(entry => entry.group === 'ONGOING'))
const selectedKey = ref<string | null>(null)
const selectedEntry = computed(() => entries.value.find(entry => entry.key === selectedKey.value) ?? todoEntries.value[0] ?? entries.value[0]!)

function categoryLabel(category: string) {
  const labels: Record<string, string> = {
    NETWORK: 'Réseau', PASSENGERS: 'Voyageurs', FINANCE: 'Finances', MAINTENANCE: 'Maintenance', STATION: 'Station', OBJECTIVE: 'Objectif', MUNICIPALITY: 'Commune',
  }
  return labels[category] ?? category
}
</script>

<template>
  <div class="cu-split events-split">
    <nav class="cu-list" aria-label="Dossiers à suivre">
      <button v-for="entry in entries.filter(item => item.kind === 'TODAY')" :key="entry.key" type="button" class="cu-row" :aria-current="selectedEntry.key === entry.key" @click="selectedKey = entry.key">
        <span class="cu-tile"><CuIcon :name="entry.icon" /></span>
        <span class="cu-row__copy"><span class="cu-row__title">{{ entry.title }}</span><span class="cu-row__sub">{{ entry.sub }}</span></span>
      </button>
      <p class="cu-group">À traiter · {{ todoEntries.length }}</p>
      <button v-for="entry in todoEntries" :key="entry.key" type="button" class="cu-row" :class="`events-tone-${entry.tone}`" :aria-current="selectedEntry.key === entry.key" @click="selectedKey = entry.key">
        <span class="cu-tile events-tile"><CuIcon :name="entry.icon" /></span>
        <span class="cu-row__copy"><span class="cu-row__title" data-i18n-skip>{{ entry.title }}</span><span class="cu-row__sub">{{ entry.sub }}</span></span>
      </button>
      <p v-if="!todoEntries.length" class="cu-text events-quiet">Rien ne réclame votre attention.</p>
      <template v-if="ongoingEntries.length">
        <p class="cu-group">En cours · {{ ongoingEntries.length }}</p>
        <button v-for="entry in ongoingEntries" :key="entry.key" type="button" class="cu-row" :class="`events-tone-${entry.tone}`" :aria-current="selectedEntry.key === entry.key" @click="selectedKey = entry.key">
          <span class="cu-tile events-tile"><CuIcon :name="entry.icon" /></span>
          <span class="cu-row__copy"><span class="cu-row__title" data-i18n-skip>{{ entry.title }}</span><span class="cu-row__sub">{{ entry.sub }}</span></span>
        </button>
      </template>
      <p class="cu-group">Archives</p>
      <button v-for="entry in entries.filter(item => item.kind === 'HISTORY')" :key="entry.key" type="button" class="cu-row" :aria-current="selectedEntry.key === entry.key" @click="selectedKey = entry.key">
        <span class="cu-tile"><CuIcon :name="entry.icon" /></span>
        <span class="cu-row__copy"><span class="cu-row__title">{{ entry.title }}</span><span class="cu-row__sub">{{ entry.sub }}</span></span>
      </button>
    </nav>

    <section class="cu-detail">
      <!-- Aujourd'hui -->
      <template v-if="selectedEntry.kind === 'TODAY'">
        <div class="cu-hero">
          <span class="cu-tile cu-tile--lg"><CuIcon name="chart" :size="28" /></span>
          <div class="cu-hero__copy"><h2 class="cu-hero__title">{{ analytics.networkHealth.value.label }}</h2><p class="cu-hero__text">{{ analytics.networkHealth.value.summary }}</p></div>
        </div>
        <div class="cu-stats">
          <div class="cu-stat"><span class="cu-stat__value">{{ percent(analytics.aggregate.value.demandSatisfactionRate) }}</span><span class="cu-stat__label">de la demande transportée</span></div>
          <div class="cu-stat"><span class="cu-stat__value">{{ Math.round(analytics.aggregate.value.averageWaitMinutes) }} min</span><span class="cu-stat__label">d’attente moyenne</span></div>
          <div class="cu-stat"><span class="cu-stat__value">{{ integer(analytics.aggregate.value.waiting) }}</span><span class="cu-stat__label">encore en attente</span></div>
          <div class="cu-stat" :class="analytics.aggregate.value.lost > 0 ? 'is-warn' : ''"><span class="cu-stat__value">{{ integer(analytics.aggregate.value.lost) }}</span><span class="cu-stat__label">ont renoncé</span></div>
        </div>
        <p class="cu-note" :class="info.criticalCount.value > 0 ? 'cu-note--danger' : info.attentionCount.value > 0 ? 'cu-note--warn' : 'cu-note--good'"><strong>{{ info.attentionCount.value }} dossier{{ info.attentionCount.value > 1 ? 's' : '' }} à surveiller.</strong> Choisissez-en un à gauche pour voir le détail et décider.</p>
      </template>

      <!-- Décision -->
      <template v-else-if="selectedEntry.kind === 'EVENT'">
        <div class="cu-hero">
          <span class="cu-tile cu-tile--lg events-tile-warn"><CuIcon name="mission" :size="28" /></span>
          <div class="cu-hero__copy"><h2 class="cu-hero__title">{{ selectedEntry.payload.title }}</h2><p class="cu-hero__text">{{ selectedEntry.payload.description }}</p></div>
        </div>
        <p v-if="!canManageEvents" class="cu-note cu-note--warn">{{ eventPermissionHint }}</p>
        <section class="cu-section">
          <h3 class="cu-section__title">Votre décision</h3>
          <div class="events-choices">
            <button v-for="choice in selectedEntry.payload.choices" :key="choice.id" type="button" class="cu-option" :disabled="!canChooseEventChoice(choice)" :title="eventChoiceHint(choice)" @click="events.choose(choice.id)">
              <span class="cu-option__title">{{ choice.label }}</span>
              <span class="cu-option__text">{{ choice.description }}</span>
            </button>
          </div>
        </section>
      </template>

      <!-- Alerte -->
      <template v-else-if="selectedEntry.kind === 'ALERT'">
        <div class="cu-hero">
          <span class="cu-tile cu-tile--lg" :class="`events-tile-${selectedEntry.tone}`"><CuIcon :name="selectedEntry.icon" :size="28" /></span>
          <div class="cu-hero__copy"><h2 class="cu-hero__title">{{ selectedEntry.payload.title }}</h2><p class="cu-hero__text">{{ selectedEntry.payload.description }}</p></div>
        </div>
        <p class="cu-note" :class="selectedEntry.tone === 'danger' ? 'cu-note--danger' : selectedEntry.tone === 'warn' ? 'cu-note--warn' : ''">{{ selectedEntry.sub }}</p>
        <div v-if="selectedEntry.payload.lineId" class="cu-actions"><button type="button" class="cu-btn cu-btn--primary" @click="focusInfo(selectedEntry.payload)">Ouvrir la ligne concernée</button></div>
      </template>

      <!-- Demande d'une commune -->
      <template v-else-if="selectedEntry.kind === 'REQUEST' || selectedEntry.kind === 'AGREEMENT'">
        <div class="cu-hero">
          <span class="cu-tile cu-tile--lg"><CuIcon name="territory" :size="28" /></span>
          <div class="cu-hero__copy"><h2 class="cu-hero__title">{{ requestTitle(selectedEntry.payload.kind) }}</h2><p class="cu-hero__text"><span data-i18n-skip>{{ selectedEntry.payload.municipalityName }}</span><template v-if="relationFor(selectedEntry.payload.municipalityCode)"> · relation {{ relationFor(selectedEntry.payload.municipalityCode)?.score }}/100</template></p></div>
        </div>
        <p class="cu-text">{{ requestDescription(selectedEntry.payload) }}</p>
        <div class="cu-facts">
          <div class="cu-fact"><span>{{ selectedEntry.kind === 'REQUEST' ? 'Subvention estimée' : 'Aide estimée' }}</span><strong>{{ money(selectedEntry.payload.subsidyAmount) }}</strong></div>
          <div class="cu-fact"><span>Mode de référence</span><strong>{{ getTransportModeDefinition(selectedEntry.payload.referenceMode ?? 'TRAM').label }}</strong></div>
          <div v-if="selectedEntry.kind === 'AGREEMENT'" class="cu-fact"><span>À réaliser avant</span><strong>Jour {{ selectedEntry.payload.completionDeadlineDay ?? '—' }}</strong></div>
          <div v-if="relationFor(selectedEntry.payload.municipalityCode)" class="cu-fact"><span>Accords déjà réalisés</span><strong>{{ relationFor(selectedEntry.payload.municipalityCode)?.completedRequests }}</strong></div>
        </div>
        <p class="cu-note">Cofinancement proportionnel : le montant final dépend du projet réellement livré.</p>
        <template v-if="selectedEntry.kind === 'REQUEST'">
          <div class="cu-actions">
            <button type="button" class="cu-btn cu-btn--primary" :disabled="!canManageUrbanism" :title="urbanismPermissionHint" @click="municipalities.acceptRequest(selectedEntry.payload.id)">Accepter</button>
            <button type="button" class="cu-btn" :disabled="!canManageUrbanism" :title="urbanismPermissionHint" @click="openNegotiation(selectedEntry.payload)">Négocier</button>
            <button type="button" class="cu-btn cu-btn--quiet cu-btn--danger" :disabled="!canManageUrbanism" :title="urbanismPermissionHint" @click="municipalities.refuseRequest(selectedEntry.payload.id)">Refuser</button>
            <button type="button" class="cu-btn cu-btn--quiet events-map-button" title="Fermer le Suivi, cadrer la carte sur ce secteur et le surligner" @click="emit('show-area', selectedEntry.payload.municipalityCode)"><CuIcon name="map-pin" :size="15" />Voir sur la carte</button>
          </div>
          <p v-if="!canManageUrbanism" class="cu-note cu-note--warn">{{ urbanismPermissionHint }}</p>
        </template>
        <div v-else class="cu-actions">
          <button type="button" class="cu-btn cu-btn--quiet events-map-button" title="Fermer le Suivi, cadrer la carte sur ce secteur et le surligner" @click="emit('show-area', selectedEntry.payload.municipalityCode)"><CuIcon name="map-pin" :size="15" />Voir sur la carte</button>
        </div>
      </template>

      <!-- Historique -->
      <template v-else>
        <div class="cu-hero">
          <span class="cu-tile cu-tile--lg"><CuIcon name="clock" :size="28" /></span>
          <div class="cu-hero__copy"><h2 class="cu-hero__title">Historique</h2><p class="cu-hero__text">Les décisions prises, les accords tenus ou non, et les conseils de CLU Assistant.</p></div>
        </div>
        <div class="cu-facts">
          <div v-for="request in municipalities.recentResolvedRequests.value" :key="`municipality-${request.id}`" class="cu-fact"><span><span data-i18n-skip>{{ request.municipalityName }}</span> · {{ requestTitle(request.kind) }} · jour {{ request.resolvedDay ?? '—' }}</span><strong>{{ requestStatusLabel(request.status) }}<template v-if="request.status === 'COMPLETED'"> · {{ money(request.subsidyAmount) }}</template></strong></div>
          <div v-for="entry in events.recentHistory.value" :key="entry.id" class="cu-fact"><span>{{ entry.eyebrow ? `${entry.eyebrow} · ` : '' }}{{ entry.title }} · jour {{ entry.resolvedDay }}</span><strong>{{ entry.status === 'RESOLVED' ? entry.choiceLabel : 'Expiré' }}<template v-if="entry.balanceImpact"> · {{ entry.balanceImpact > 0 ? '+' : '' }}{{ money(entry.balanceImpact) }}</template></strong></div>
          <div v-for="entry in assistant.recentHistory.value" :key="`assistant-${entry.id}`" class="cu-fact"><span>CLU Assistant · {{ entry.title }} · jour {{ entry.day }}</span><strong>{{ entry.message }}</strong></div>
        </div>
        <p v-if="!municipalities.recentResolvedRequests.value.length && !events.recentHistory.value.length && !assistant.recentHistory.value.length" class="cu-empty">Aucun historique pour le moment.</p>
      </template>
    </section>

    <div v-if="negotiationRequest" class="negotiation-backdrop" role="presentation" @click.self="closeNegotiation">
      <section class="negotiation-dialog cu-shell" role="dialog" aria-modal="true" aria-labelledby="negotiation-title" tabindex="-1" @keydown.esc.prevent="closeNegotiation">
        <header class="cu-head">
          <div class="cu-head__copy"><h3 id="negotiation-title" class="cu-head__title">Négocier avec <span data-i18n-skip>{{ negotiationRequest.municipalityName }}</span></h3><p class="cu-head__sub">La ville propose {{ money(negotiationRequest.subsidyAmount) }}.</p></div>
          <button type="button" class="cu-close" aria-label="Fermer" @click="closeNegotiation"><CuIcon name="close" :size="18" /></button>
        </header>
        <div class="cu-detail">
          <div class="negotiation-value"><span class="cu-label">Votre proposition</span><strong>{{ money(negotiationAmountValue) }}</strong></div>
          <input v-model.number="negotiationAmountValue" class="cu-range" type="range" min="0" :max="negotiationMax" step="100000" :disabled="!canManageUrbanism" :style="{ '--cu-range': `${(negotiationAmountValue / negotiationMax) * 100}%` }" aria-label="Votre proposition">
          <p v-if="negotiationResponse" class="cu-note" :class="negotiationResponse.status === 'ACCEPTED' ? 'cu-note--good' : negotiationResponse.status === 'COUNTERED' ? 'cu-note--warn' : 'cu-note--danger'">{{ negotiationResponse.message }}</p>
        </div>
        <footer class="cu-foot">
          <button type="button" class="cu-btn cu-btn--quiet" @click="closeNegotiation">{{ negotiationResponse ? 'Fermer' : 'Annuler' }}</button>
          <div class="cu-foot__actions">
            <button v-if="negotiationResponse?.status === 'COUNTERED'" class="cu-btn" type="button" :disabled="!canManageUrbanism" @click="acceptCounterOffer">Accepter {{ money(negotiationRequest.subsidyAmount) }}</button>
            <button v-if="!negotiationResponse || negotiationResponse.status === 'COUNTERED'" class="cu-btn cu-btn--primary" type="button" :disabled="!canManageUrbanism" @click="proposeNegotiation">{{ negotiationResponse?.status === 'COUNTERED' ? 'Dernière contre-proposition' : 'Proposer' }}</button>
          </div>
        </footer>
      </section>
    </div>
  </div>
</template>

<style scoped>
.events-split{--cu-list-width:320px;height:100%}
.events-quiet{padding:4px 12px 8px}
.events-tone-danger{--cu-row-accent:var(--cu-rose)}
.events-tone-warn{--cu-row-accent:var(--cu-amber)}
.events-tone-good{--cu-row-accent:var(--cu-green)}
.events-tone-danger .events-tile,.events-tile-danger{--tile:var(--cu-rose)}
.events-tone-warn .events-tile,.events-tile-warn{--tile:var(--cu-amber)}
.events-tone-good .events-tile,.events-tile-good{--tile:var(--cu-green)}
.events-choices{display:grid;gap:10px}
.negotiation-backdrop{position:fixed;inset:0;z-index:1200;display:grid;place-items:center;padding:20px;background:rgb(2 8 12 / 62%);-webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px)}
.negotiation-dialog{width:min(560px,100%)}
.negotiation-value{display:flex;align-items:baseline;justify-content:space-between;gap:12px}
.negotiation-value strong{font-family:var(--cu-font-display);font-size:calc(30px * var(--cu-s));color:var(--cu-accent)}
</style>
