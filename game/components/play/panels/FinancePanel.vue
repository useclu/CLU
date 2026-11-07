<script setup lang="ts">
import { currentGameLocale, translateGameText, formatGameInteger, formatGameCurrencyCompact, formatGamePercent } from '../../../config/i18n'
import { computed, nextTick, reactive, ref, watch } from 'vue'
import CuIcon from '../../ui/CuIcon.vue'
import { GAME_TRANSPORT_MODES } from '../../../config/transportModes'
import { GAME_FINE_AMOUNT } from '../../../config/inspection'
import type { GameFareManagementMode, GameSubscriptionPricing } from '../../../types/fares'
import type { GameTransportMode } from '../../../types/network'
import { useGameEconomy } from '../../../composables/useGameEconomy'
import { useGameFares } from '../../../composables/useGameFares'
import { useGameNetwork } from '../../../composables/useGameNetwork'
import { useGameSimulation } from '../../../composables/useGameSimulation'
import { useGameAnalytics } from '../../../composables/useGameAnalytics'
import { useCluOnline } from '../../../composables/useCluOnline'

const props = withDefaults(defineProps<{ focusDebtToken?: number }>(), { focusDebtToken: 0 })

const economy = useGameEconomy()
const fares = useGameFares()
const network = useGameNetwork()
const simulation = useGameSimulation()
const analytics = useGameAnalytics()
const online = useCluOnline()

const onlineSession = computed(() => online.sessionConnectee.value)
const canManageTariffs = computed(() => !onlineSession.value || online.peut('gerer_tarification'))
const canManageLoans = computed(() => !onlineSession.value || online.peut('gerer_emprunts'))
const tariffsLockedReason = computed(() => canManageTariffs.value ? '' : translateGameText('Permission requise : gérer la tarification.', currentGameLocale()))
const loansLockedReason = computed(() => canManageLoans.value ? '' : translateGameText('Permission requise : gérer les emprunts.', currentGameLocale()))

const local = reactive({ borrow: 250_000_000, repay: 50_000_000 })
const financeUnit = ref<'MILLION' | 'BILLION'>('MILLION')
const borrowFeedback = ref<{ tone: 'ok' | 'error'; message: string } | null>(null)
/* V2 — rubriques à gauche, contenu à droite. */
const subscriptionOffers: Array<{ key: keyof GameSubscriptionPricing; label: string; step: number }> = [
  { key: 'day', label: 'Pass journée', step: 0.5 },
  { key: 'week', label: 'Hebdomadaire', step: 0.5 },
  { key: 'month', label: 'Mensuel', step: 1 },
  { key: 'year', label: 'Annuel', step: 10 },
]
type FinanceSection = 'OVERVIEW' | 'FARES' | 'DEBT' | 'FUNDING' | 'FRAUD' | 'HISTORY'
const section = ref<FinanceSection>('OVERVIEW')
const borrowExceedsCapacity = computed(() => local.borrow > economy.availableCredit.value)
const publicFundingDaysRemaining = computed(() => Math.max(0, economy.publicFundingNextDay.value - economy.currentDay.value))
const financeStep = computed(() => financeUnit.value === 'BILLION' ? 100_000_000 : 10_000_000)
const repayCapacity = computed(() => Math.max(0, Math.min(economy.debtPrincipal.value, economy.balance.value)))


watch(
  () => props.focusDebtToken,
  token => {
    if (!token) return
    void nextTick(() => { section.value = 'DEBT' })
  },
  { immediate: true },
)

watch(
  repayCapacity,
  (capacity, previous) => {
    if (capacity <= 0) {
      local.repay = 0
      return
    }

    // Si le joueur était sur le maximum avant un remboursement, le curseur
    // suit immédiatement le nouveau capital restant. Cela évite le faux
    // « 14,8 Md€ » qui laisse quelques millions invisibles sur un ancien cran.
    const wasAtMaximum = previous !== undefined
      && local.repay >= Math.max(0, previous - financeStep.value)
    if (wasAtMaximum || local.repay > capacity) {
      local.repay = capacity
      return
    }
    local.repay = clampFinanceAmount(local.repay, capacity)
  },
  { immediate: true },
)

const weekdays = [
  { index: 1, label: 'Lun' }, { index: 2, label: 'Mar' }, { index: 3, label: 'Mer' },
  { index: 4, label: 'Jeu' }, { index: 5, label: 'Ven' }, { index: 6, label: 'Sam' }, { index: 0, label: 'Dim' },
]



function money(value: number) {
  return formatGameCurrencyCompact(value)
}
function integer(value: number) { return formatGameInteger(value) }
function percent(value: number) { return formatGamePercent(value) }
function n(event: Event) { return Number((event.target as HTMLInputElement).value) }
function checked(event: Event) { return Boolean((event.target as HTMLInputElement).checked) }
async function handleBorrow() {
  if (!canManageLoans.value) return
  const result = await economy.borrow(local.borrow)
  borrowFeedback.value = { tone: result.ok ? 'ok' : 'error', message: result.message }
}
function useMaximumBorrow() {
  local.borrow = Math.max(0, Math.floor(economy.availableCredit.value))
  borrowFeedback.value = null
}

function clampFinanceAmount(value: number, max: number) {
  if (max <= 0) return 0
  const step = financeStep.value
  return Math.max(Math.min(step, max), Math.min(max, Math.round(value / step) * step))
}
function adjustFinanceAmount(kind: 'borrow' | 'repay', direction: -1 | 1) {
  const max = kind === 'borrow' ? economy.availableCredit.value : repayCapacity.value
  const target = local[kind] + financeStep.value * direction
  local[kind] = direction > 0 && max > 0 && max - target <= financeStep.value
    ? max
    : clampFinanceAmount(target, max)
  if (kind === 'borrow') borrowFeedback.value = null
}
function setFinanceAmount(kind: 'borrow' | 'repay', event: Event) {
  const max = kind === 'borrow' ? economy.availableCredit.value : repayCapacity.value
  const raw = Number((event.target as HTMLInputElement).value)
  // Un input range dont max n'est pas multiple du step ne peut pas toujours
  // atteindre son maximum exact. Le dernier cran doit donc signifier « max ».
  local[kind] = max > 0 && max - raw <= financeStep.value
    ? max
    : clampFinanceAmount(raw, max)
  if (kind === 'borrow') borrowFeedback.value = null
}
function useMaximumRepay() {
  local.repay = repayCapacity.value
}
async function handleRepay() {
  if (!canManageLoans.value) return
  const capacity = repayCapacity.value
  if (capacity <= 0) return
  const requested = Math.min(Math.max(0, local.repay), capacity)
  await economy.repay(requested)
}
function switchFinanceUnit(unit: 'MILLION' | 'BILLION') {
  const repayMax = repayCapacity.value
  const keepRepayMaximum = repayMax > 0 && local.repay >= Math.max(0, repayMax - financeStep.value)
  const borrowMax = economy.availableCredit.value
  const keepBorrowMaximum = borrowMax > 0 && local.borrow >= Math.max(0, borrowMax - financeStep.value)
  financeUnit.value = unit
  local.borrow = keepBorrowMaximum ? borrowMax : clampFinanceAmount(local.borrow, borrowMax)
  local.repay = keepRepayMaximum ? repayMax : clampFinanceAmount(local.repay, repayMax)
}

async function subscriptionEnabled(kind: keyof GameSubscriptionPricing, event: Event) {
  if (!canManageTariffs.value) return
  await fares.setSubscriptionEnabled(kind, checked(event))
}
async function discountEnabled(kind: 'student' | 'reduced' | 'weekend', event: Event) {
  if (!canManageTariffs.value) return
  await fares.setDiscount(kind, checked(event))
}
async function compensationEnabled(event: Event) {
  if (!canManageTariffs.value) return
  await fares.setCompensation(checked(event))
}
async function outsideTicketEnabled(event: Event) {
  if (!canManageTariffs.value) return
  await fares.setOutsideTerritoryTicketEnabled(checked(event))
}
async function mode(next: GameFareManagementMode) {
  if (!canManageTariffs.value) return
  await fares.setManagementMode(next)
}
async function ticketMode(modeValue: GameTransportMode, event: Event) {
  if (!canManageTariffs.value) return
  await fares.setTicketPrice(modeValue, n(event))
}
async function lineTicket(lineId: string, event: Event) {
  if (!canManageTariffs.value) return
  await fares.setLineTicketPrice(lineId, n(event))
}
function lineFareEnabled(lineId: string) { return Number.isFinite(fares.customPolicy.value.lineTicketPrices[lineId]) }
function inheritedLineTicketPrice(line: { mode: GameTransportMode }) {
  if (fares.managementMode.value === 'UNIFIED') return fares.customPolicy.value.unifiedTicketPrice
  return fares.customPolicy.value.ticketPrices[line.mode]
}
async function toggleLineFare(line: { id: string; mode: GameTransportMode }, event: Event) {
  if (!canManageTariffs.value) return
  if (checked(event)) await fares.setLineTicketPrice(line.id, inheritedLineTicketPrice(line))
  else await fares.clearLineTicketPrice(line.id)
}
async function subscription(kind: keyof GameSubscriptionPricing, event: Event) {
  if (!canManageTariffs.value) return
  await fares.setSubscriptionPrice(kind, n(event))
}
function transactionLabel(kind: string) {
  const labels: Record<string, string> = {
    LINE_PROJECT: 'Construction de ligne', LINE_MODIFICATION: 'Modification de ligne', STATION_CONSTRUCTION: 'Station', SEGMENT_CONSTRUCTION: 'Infrastructure',
    VEHICLE_PURCHASE: 'Achat matériel', VEHICLE_SALE: 'Revente matériel', FLEET_OVERHAUL: 'Remise à neuf', FLEET_UPGRADE: 'Amélioration matériel', DEPOT_CONSTRUCTION: 'Construction dépôt', DEPOT_UPGRADE: 'Extension dépôt', INFRASTRUCTURE_UPGRADE: 'Modernisation infrastructure', STATION_UPGRADE: 'Amélioration station', TEMPORARY_SERVICE: 'Service temporaire', SERVICE_REINFORCEMENT: 'Circulation de renfort', SERVICE_SUBSTITUTION: 'Bus de substitution',
    OBJECTIVE_REWARD: 'Objectif', MUNICIPALITY_SUBSIDY: 'Subvention commune', PUBLIC_DEVELOPMENT_GRANT: 'Dotation publique', ACCESSIBILITY_GRANT: 'Prime PMR', PASSENGER_COMPENSATION: 'Compensation voyageurs', DEBT_BORROW: 'Emprunt', DEBT_REPAYMENT: 'Remboursement', DEBT_INTEREST: 'Intérêts', DEBT_PENALTY: 'Pénalité de dette',
  }
  return labels[kind] ?? kind
}
</script>

<template>
  <div class="cu-split finance-split">
    <nav class="cu-list" aria-label="Rubriques financières">
      <button type="button" class="cu-row" :aria-current="section === 'OVERVIEW'" @click="section = 'OVERVIEW'">
        <span class="cu-tile"><CuIcon name="money" /></span>
        <span class="cu-row__copy"><span class="cu-row__title">Trésorerie</span><span class="cu-row__sub">{{ economy.unlimitedMoney.value ? 'Argent illimité' : money(economy.balance.value) }}</span></span>
      </button>
      <button type="button" class="cu-row" :aria-current="section === 'FARES'" @click="section = 'FARES'">
        <span class="cu-tile">€</span>
        <span class="cu-row__copy"><span class="cu-row__title">Tarifs</span><span class="cu-row__sub">{{ fares.managementMode.value === 'GUIDED' ? 'Mode guidé' : fares.managementMode.value === 'UNIFIED' ? 'Prix unifié' : 'Par mode' }}</span></span>
      </button>
      <button v-if="!economy.unlimitedMoney.value" type="button" class="cu-row" :aria-current="section === 'DEBT'" @click="section = 'DEBT'">
        <span class="cu-tile"><CuIcon name="chart" /></span>
        <span class="cu-row__copy"><span class="cu-row__title">Emprunts et dette</span><span class="cu-row__sub">{{ economy.debtPrincipal.value > 0 ? `${money(economy.debtPrincipal.value)} de dette` : `${money(economy.availableCredit.value)} disponibles` }}</span></span>
      </button>
      <button type="button" class="cu-row" :aria-current="section === 'FUNDING'" @click="section = 'FUNDING'">
        <span class="cu-tile"><CuIcon name="flag" /></span>
        <span class="cu-row__copy"><span class="cu-row__title">Dotation publique</span><span class="cu-row__sub">{{ publicFundingDaysRemaining === 0 ? 'Aujourd’hui' : `Dans ${publicFundingDaysRemaining} jour${publicFundingDaysRemaining > 1 ? 's' : ''}` }}</span></span>
      </button>
      <button type="button" class="cu-row" :aria-current="section === 'FRAUD'" @click="section = 'FRAUD'">
        <span class="cu-tile"><CuIcon name="eye" /></span>
        <span class="cu-row__copy"><span class="cu-row__title">Fraude et contrôle</span><span class="cu-row__sub">{{ money(analytics.aggregate.value.fraudRevenueLoss) }} perdus</span></span>
      </button>
      <button type="button" class="cu-row" :aria-current="section === 'HISTORY'" @click="section = 'HISTORY'">
        <span class="cu-tile"><CuIcon name="clock" /></span>
        <span class="cu-row__copy"><span class="cu-row__title">Historique</span><span class="cu-row__sub">Dernières opérations</span></span>
      </button>
    </nav>

    <section class="cu-detail">
      <!-- Trésorerie -->
      <template v-if="section === 'OVERVIEW'">
        <div class="finance-balance">
          <span class="cu-label">Trésorerie</span>
          <strong :class="{ negative: !economy.unlimitedMoney.value && economy.balance.value < 0 }">{{ economy.unlimitedMoney.value ? 'Illimitée' : money(economy.balance.value) }}</strong>
        </div>
        <p v-if="economy.unlimitedMoney.value" class="cu-note cu-note--warn"><strong>Triche activée.</strong> Coûts et recettes restent calculés pour information, mais les dépenses ne réduisent pas la trésorerie.</p>
        <p v-else-if="economy.balance.value < 0" class="cu-note cu-note--danger"><strong>Trésorerie négative.</strong> Le temps continue, mais le découvert coûte des agios chaque jour. {{ economy.overdraftDaysLeft.value <= 1 ? 'Faillite à la fin de la journée' : `Faillite dans ${economy.overdraftDaysLeft.value} jours` }} si la trésorerie reste dans le rouge : empruntez dans « Emprunts et dette », vendez du matériel ou réduisez le service.</p>
        <div class="cu-stats">
          <div class="cu-stat"><span class="cu-stat__value">{{ money(economy.totalOperatingRevenue.value) }}</span><span class="cu-stat__label">recettes cumulées</span></div>
          <div class="cu-stat"><span class="cu-stat__value">{{ money(economy.totalOperatingCosts.value) }}</span><span class="cu-stat__label">exploitation cumulée</span></div>
          <div class="cu-stat"><span class="cu-stat__value">{{ money(economy.totalInvestment.value) }}</span><span class="cu-stat__label">investissements</span></div>
          <div class="cu-stat"><span class="cu-stat__value">{{ money(economy.debtPrincipal.value) }}</span><span class="cu-stat__label">dette</span></div>
        </div>
        <section class="cu-section">
          <h3 class="cu-section__title">Résultat d’hier</h3>
          <div class="finance-scope">
            <button type="button" :aria-pressed="analytics.scope.value === 'ALL'" @click="analytics.selectAll()">Tout le réseau</button>
            <button v-for="line in network.lines.value" :key="line.id" type="button" :aria-pressed="analytics.effectiveLineIds.value.includes(line.id) && analytics.scope.value === 'CUSTOM'" @click="analytics.toggleLine(line.id)"><i :style="{ background: line.color }" />{{ line.shortCode }}</button>
          </div>
          <div class="cu-facts">
            <div class="cu-fact"><span>Voyageurs</span><strong>{{ integer(analytics.aggregate.value.passengers) }}</strong></div>
            <div class="cu-fact"><span>Recettes</span><strong>{{ money(analytics.aggregate.value.revenue) }}</strong></div>
            <div class="cu-fact"><span>Charges</span><strong>{{ money(analytics.aggregate.value.operatingCost) }}</strong></div>
            <div class="cu-fact"><span>Résultat</span><strong :class="{ negative: analytics.aggregate.value.netResult < 0, positive: analytics.aggregate.value.netResult >= 0 }">{{ money(analytics.aggregate.value.netResult) }}</strong></div>
          </div>
        </section>
        <section class="cu-section">
          <h3 class="cu-section__title">Autres sources de financement</h3>
          <div class="cu-facts">
            <div class="cu-fact"><span>Dotations publiques reçues</span><strong>{{ money(economy.totalPublicDevelopmentFunding.value) }}</strong></div>
            <div class="cu-fact"><span>Subventions des communes</span><strong>{{ money(economy.totalSubsidies.value) }}</strong></div>
            <div class="cu-fact"><span>Récompenses d’objectifs</span><strong>{{ money(economy.totalObjectiveRewards.value) }}</strong></div>
          </div>
        </section>
      </template>

      <!-- Tarifs -->
      <template v-else-if="section === 'FARES'">
        <div class="cu-hero"><div class="cu-hero__copy"><h2 class="cu-hero__title">Tarifs</h2><p class="cu-hero__text">Le prix des titres fait vivre l’exploitation : trop cher, les voyageurs renoncent ; trop bas, la trésorerie souffre.</p></div></div>
        <p v-if="!canManageTariffs" class="cu-note cu-note--warn">{{ tariffsLockedReason }}</p>
        <div class="cu-segment" role="group" aria-label="Mode de tarification">
          <button type="button" :aria-pressed="fares.managementMode.value === 'GUIDED'" :disabled="!canManageTariffs" @click="mode('GUIDED')">Guidé</button>
          <button type="button" :aria-pressed="fares.managementMode.value === 'UNIFIED'" :disabled="!canManageTariffs" @click="mode('UNIFIED')">Prix unique</button>
          <button type="button" :aria-pressed="fares.managementMode.value === 'BY_MODE' || fares.managementMode.value === 'BY_LINE'" :disabled="!canManageTariffs" @click="mode('BY_MODE')">Par mode</button>
        </div>
        <div v-if="fares.managementMode.value === 'GUIDED'" class="cu-options">
          <button v-for="level in fares.levels" :key="level.value" type="button" class="cu-option" :disabled="!canManageTariffs" :aria-pressed="fares.level.value === level.value" @click="fares.setLevel(level.value)"><span class="cu-option__title">{{ level.label }}</span><span class="cu-option__text">{{ level.description }}</span></button>
        </div>
        <label v-else-if="fares.managementMode.value === 'UNIFIED'" class="cu-field finance-narrow"><span>Billet réseau (€)</span><input type="number" :disabled="!canManageTariffs" min="0" step="0.1" :value="fares.customPolicy.value.unifiedTicketPrice" @change="fares.setUnifiedTicketPrice(n($event))"></label>
        <div v-else class="cu-fields">
          <label v-for="transport in GAME_TRANSPORT_MODES" :key="transport.value" class="cu-field"><span>{{ transport.label }} (€)</span><input type="number" :disabled="!canManageTariffs" min="0" step="0.1" :value="fares.customPolicy.value.ticketPrices[transport.value]" @change="ticketMode(transport.value, $event)"></label>
        </div>
        <section v-if="fares.managementMode.value !== 'GUIDED'" class="cu-section">
          <h3 class="cu-section__title">Prix selon le jour</h3>
          <p class="cu-section__hint">0,60 le mercredi = 40 % moins cher ce jour-là. Aujourd’hui : {{ simulation.currentDayLabel.value }}.</p>
          <div class="finance-weekdays">
            <label v-for="weekday in weekdays" :key="weekday.index" class="cu-field"><span>{{ weekday.label }}</span><input type="number" :disabled="!canManageTariffs" min="0" step="0.05" :value="fares.customPolicy.value.weekdayMultipliers[String(weekday.index)]" @change="fares.setWeekdayMultiplier(weekday.index, n($event))"></label>
          </div>
        </section>
        <section v-if="fares.managementMode.value !== 'GUIDED'" class="cu-section">
          <h3 class="cu-section__title">Abonnements</h3>
          <div class="finance-offers">
            <div v-for="offer in subscriptionOffers" :key="offer.key" class="finance-offer">
              <label class="cu-switch"><input type="checkbox" :checked="fares.customPolicy.value.subscriptions[offer.key].enabled" :disabled="!canManageTariffs" @change="subscriptionEnabled(offer.key, $event)"><span class="cu-switch__copy"><strong>{{ offer.label }}</strong></span></label>
              <label class="cu-field"><span>Prix (€)</span><input type="number" min="0" :step="offer.step" :value="fares.customPolicy.value.subscriptions[offer.key].price" :disabled="!canManageTariffs" @change="subscription(offer.key, $event)"></label>
            </div>
          </div>
        </section>
        <section v-if="fares.managementMode.value !== 'GUIDED'" class="cu-section">
          <h3 class="cu-section__title">Réductions et remboursements</h3>
          <label class="cu-switch"><input type="checkbox" :checked="fares.customPolicy.value.discounts.studentEnabled" :disabled="!canManageTariffs" @change="discountEnabled('student', $event)"><span class="cu-switch__copy"><strong>Tarif étudiant</strong><small>Réduction de {{ percent(fares.customPolicy.value.discounts.studentDiscountRate) }}</small></span></label>
          <label class="cu-switch"><input type="checkbox" :checked="fares.customPolicy.value.discounts.reducedEnabled" :disabled="!canManageTariffs" @change="discountEnabled('reduced', $event)"><span class="cu-switch__copy"><strong>Tarif réduit</strong><small>Réduction de {{ percent(fares.customPolicy.value.discounts.reducedDiscountRate) }}</small></span></label>
          <label class="cu-switch"><input type="checkbox" :checked="fares.customPolicy.value.discounts.weekendDiscountEnabled" :disabled="!canManageTariffs" @change="discountEnabled('weekend', $event)"><span class="cu-switch__copy"><strong>Réduction le week-end</strong><small>{{ percent(fares.customPolicy.value.discounts.weekendDiscountRate) }}</small></span></label>
          <label class="cu-switch"><input type="checkbox" :checked="fares.customPolicy.value.compensation.enabled" :disabled="!canManageTariffs" @change="compensationEnabled($event)"><span class="cu-switch__copy"><strong>Remboursement automatique</strong><small>Si la qualité passe sous {{ fares.customPolicy.value.compensation.disruptionQualityThreshold }}/100 : {{ percent(fares.customPolicy.value.compensation.defaultRefundRate) }} remboursés</small></span></label>
          <div class="finance-offer">
            <label class="cu-switch"><input type="checkbox" :checked="fares.customPolicy.value.outsideTerritoryTicketEnabled" :disabled="!canManageTariffs" @change="outsideTicketEnabled($event)"><span class="cu-switch__copy"><strong>Billet hors territoire</strong></span></label>
            <label class="cu-field"><span>Prix (€)</span><input type="number" min="0" step="0.1" :value="fares.customPolicy.value.outsideTerritoryTicketPrice" :disabled="!canManageTariffs" @change="canManageTariffs && fares.setOutsideTerritoryTicketPrice(n($event))"></label>
          </div>
        </section>
        <section v-if="network.lines.value.length" class="cu-section">
          <h3 class="cu-section__title">Tarif spécifique par ligne</h3>
          <p class="cu-section__hint">Facultatif : une exception ne change jamais le tarif des autres lignes.</p>
          <div class="cu-facts">
            <div v-for="line in network.lines.value" :key="line.id" class="cu-fact finance-line">
              <span><span class="cu-badge" :style="{ '--badge': line.color }">{{ line.shortCode }}</span> <span data-i18n-skip>{{ line.name }}</span></span>
              <span class="finance-line__controls">
                <label class="cu-switch finance-line__switch"><input type="checkbox" :disabled="!canManageTariffs" :checked="lineFareEnabled(line.id)" @change="toggleLineFare(line, $event)"><span class="cu-switch__copy"><small>{{ lineFareEnabled(line.id) ? 'Spécifique' : 'Tarif réseau' }}</small></span></label>
                <input v-if="lineFareEnabled(line.id)" class="cu-input finance-line__price" type="number" :disabled="!canManageTariffs" min="0" step="0.1" :value="fares.customPolicy.value.lineTicketPrices[line.id]" :aria-label="`Prix ${line.name}`" @change="lineTicket(line.id, $event)">
              </span>
            </div>
          </div>
        </section>
      </template>

      <!-- Emprunts -->
      <template v-else-if="section === 'DEBT'">
        <div class="cu-hero"><div class="cu-hero__copy"><h2 class="cu-hero__title">Emprunts et dette</h2><p class="cu-hero__text">Le crédit complète le financement public. Son plafond dépend du réseau construit, de ses recettes, des investissements réalisés et de votre score de crédit.</p></div></div>
        <p v-if="!canManageLoans" class="cu-note cu-note--warn">{{ loansLockedReason }}</p>
        <p v-if="economy.creditCap.value !== null" class="cu-note cu-note--warn"><strong>Contrat : emprunts plafonnés à {{ money(economy.creditCap.value) }}.</strong> La dette encore due à la fin du contrat réduit la prime et la réputation gagnées. Remboursez-la avant la fin pour garder tout le bénéfice du contrat.</p>
        <div class="cu-stats">
          <div class="cu-stat"><span class="cu-stat__value">{{ money(economy.availableCredit.value) }}</span><span class="cu-stat__label">encore empruntables</span></div>
          <div class="cu-stat"><span class="cu-stat__value">{{ money(economy.debtPrincipal.value) }}</span><span class="cu-stat__label">capital restant dû</span></div>
          <div class="cu-stat"><span class="cu-stat__value">{{ economy.creditScore.value }}/100</span><span class="cu-stat__label">score de crédit</span></div>
          <div class="cu-stat"><span class="cu-stat__value">{{ economy.borrowsToday.value }}/{{ economy.borrowLimitPerDay }}</span><span class="cu-stat__label">emprunts aujourd’hui</span></div>
        </div>
        <div class="cu-segment" role="group" aria-label="Unité des montants">
          <button type="button" :aria-pressed="financeUnit === 'MILLION'" @click="switchFinanceUnit('MILLION')">Millions</button>
          <button type="button" :aria-pressed="financeUnit === 'BILLION'" @click="switchFinanceUnit('BILLION')">Milliards</button>
        </div>
        <section class="cu-section finance-amount">
          <div class="finance-amount__head"><span class="cu-label">Emprunter</span><strong>{{ money(local.borrow) }}</strong></div>
          <div class="finance-amount__controls">
            <button type="button" class="cu-btn cu-btn--sm" :disabled="!canManageLoans || local.borrow <= financeStep" aria-label="Moins" @click="adjustFinanceAmount('borrow', -1)">−</button>
            <input class="cu-range" type="range" :min="Math.min(financeStep, Math.max(0, economy.availableCredit.value))" :max="Math.max(0, economy.availableCredit.value)" :step="financeStep" :value="local.borrow" :disabled="!canManageLoans || economy.availableCredit.value <= 0" :style="{ '--cu-range': `${economy.availableCredit.value > 0 ? (local.borrow / economy.availableCredit.value) * 100 : 0}%` }" aria-label="Montant à emprunter" @input="setFinanceAmount('borrow', $event)">
            <button type="button" class="cu-btn cu-btn--sm" :disabled="!canManageLoans || local.borrow >= economy.availableCredit.value" aria-label="Plus" @click="adjustFinanceAmount('borrow', 1)">+</button>
          </div>
          <div class="cu-actions">
            <button type="button" class="cu-btn cu-btn--quiet" :disabled="!canManageLoans || economy.availableCredit.value <= 0" @click="useMaximumBorrow">Maximum · {{ money(economy.availableCredit.value) }}</button>
            <button type="button" class="cu-btn cu-btn--primary" :disabled="!canManageLoans || economy.availableCredit.value <= 0 || economy.remainingBorrowsToday.value <= 0 || economy.insolvencyStatus.value === 'BANKRUPT'" @click="handleBorrow">Emprunter {{ money(local.borrow) }}</button>
          </div>
          <p v-if="borrowExceedsCapacity && economy.availableCredit.value > 0" class="cu-note cu-note--warn">Montant trop élevé : maximum {{ money(economy.availableCredit.value) }}.</p>
          <p v-if="economy.remainingBorrowsToday.value <= 0" class="cu-note cu-note--warn">Les {{ economy.borrowLimitPerDay }} emprunts du jour {{ economy.currentDay.value }} sont utilisés. Le compteur repart demain.</p>
          <p v-if="borrowFeedback" class="cu-note" :class="borrowFeedback.tone === 'ok' ? 'cu-note--good' : 'cu-note--danger'" role="status" aria-live="polite">{{ borrowFeedback.message }}</p>
        </section>
        <section class="cu-section finance-amount">
          <div class="finance-amount__head"><span class="cu-label">Rembourser</span><strong>{{ money(local.repay) }}</strong></div>
          <div class="finance-amount__controls">
            <button type="button" class="cu-btn cu-btn--sm" :disabled="!canManageLoans || local.repay <= financeStep" aria-label="Moins" @click="adjustFinanceAmount('repay', -1)">−</button>
            <input class="cu-range" type="range" :min="Math.min(financeStep, Math.max(0, repayCapacity))" :max="Math.max(0, repayCapacity)" :step="financeStep" :value="local.repay" :disabled="!canManageLoans || repayCapacity <= 0" :style="{ '--cu-range': `${repayCapacity > 0 ? (local.repay / repayCapacity) * 100 : 0}%` }" aria-label="Montant à rembourser" @input="setFinanceAmount('repay', $event)">
            <button type="button" class="cu-btn cu-btn--sm" :disabled="!canManageLoans || local.repay >= repayCapacity" aria-label="Plus" @click="adjustFinanceAmount('repay', 1)">+</button>
          </div>
          <div class="cu-actions">
            <button type="button" class="cu-btn cu-btn--quiet" :disabled="!canManageLoans || repayCapacity <= 0" @click="useMaximumRepay">Tout rembourser · {{ money(repayCapacity) }}</button>
            <button type="button" class="cu-btn cu-btn--primary" :disabled="!canManageLoans || economy.debtPrincipal.value <= 0 || economy.balance.value <= 0 || local.repay <= 0" @click="handleRepay">Rembourser {{ money(local.repay) }}</button>
          </div>
        </section>
        <div class="cu-facts">
          <div class="cu-fact"><span>Prochaine échéance</span><strong>{{ economy.debtNextPaymentDay.value ? `Jour ${economy.debtNextPaymentDay.value}` : 'Aucune' }}</strong></div>
          <div class="cu-fact"><span>Remboursement minimum</span><strong>{{ money(economy.debtMinimumPayment.value) }}</strong></div>
          <div class="cu-fact"><span>Déjà remboursé sur la période</span><strong>{{ money(economy.debtPaidThisPeriod.value) }}</strong></div>
          <div class="cu-fact"><span>Échéances manquées</span><strong>{{ economy.debtMissedPayments.value }}</strong></div>
          <div class="cu-fact"><span>Intérêts payés · pénalités</span><strong>{{ money(economy.totalInterestPaid.value) }} · {{ money(economy.totalDebtPenalties.value) }}</strong></div>
          <div class="cu-fact"><span>Financement de projet (pendant un tracé)</span><strong>{{ money(economy.projectCreditLimit.value) }}</strong></div>
        </div>
        <p v-if="economy.insolvencyStatus.value === 'WARNING'" class="cu-note cu-note--warn"><strong>Situation fragile.</strong> Respectez l’échéance ou réduisez la dette pour éviter l’insolvabilité.</p>
        <p v-if="economy.insolvencyStatus.value === 'BANKRUPT'" class="cu-note cu-note--danger"><strong>Insolvabilité.</strong> Plusieurs échéances manquées : les nouveaux investissements sont bloqués.</p>
      </template>

      <!-- Dotation publique -->
      <template v-else-if="section === 'FUNDING'">
        <div class="cu-hero"><div class="cu-hero__copy"><h2 class="cu-hero__title">Dotation publique</h2><p class="cu-hero__text">Les grands investissements sont soutenus par l’État et la région. La dotation est recalculée selon votre réseau réel, après l’ouverture d’au moins une ligne.</p></div></div>
        <div class="cu-stats">
          <div class="cu-stat"><span class="cu-stat__value">{{ publicFundingDaysRemaining === 0 ? 'Aujourd’hui' : `${publicFundingDaysRemaining} j` }}</span><span class="cu-stat__label">prochaine dotation (jour {{ economy.publicFundingNextDay.value }})</span></div>
          <div class="cu-stat"><span class="cu-stat__value">{{ economy.publicFundingPreview.value.amount > 0 ? money(economy.publicFundingPreview.value.amount) : '—' }}</span><span class="cu-stat__label">estimation actuelle</span></div>
          <div class="cu-stat"><span class="cu-stat__value">{{ economy.lastPublicFundingDay.value ? money(economy.lastPublicFundingAmount.value) : '—' }}</span><span class="cu-stat__label">dernière dotation</span></div>
        </div>
        <div v-if="economy.publicFundingPreview.value.breakdown" class="cu-facts">
          <div class="cu-fact"><span>Socle public</span><strong>+{{ money(economy.publicFundingPreview.value.breakdown.base) }}</strong></div>
          <div class="cu-fact"><span>Taille du réseau</span><strong>+{{ money(economy.publicFundingPreview.value.breakdown.network) }}</strong></div>
          <div class="cu-fact"><span>Territoire desservi</span><strong>+{{ money(economy.publicFundingPreview.value.breakdown.territory) }}</strong></div>
          <div class="cu-fact"><span>Fréquentation</span><strong>+{{ money(economy.publicFundingPreview.value.breakdown.passengers) }}</strong></div>
          <div class="cu-fact"><span>Qualité du service</span><strong :class="{ negative: economy.publicFundingPreview.value.breakdown.serviceQuality < 0 }">{{ economy.publicFundingPreview.value.breakdown.serviceQuality >= 0 ? '+' : '−' }}{{ money(Math.abs(economy.publicFundingPreview.value.breakdown.serviceQuality)) }}</strong></div>
          <div class="cu-fact"><span>Santé d’exploitation</span><strong :class="{ negative: economy.publicFundingPreview.value.breakdown.financialHealth < 0 }">{{ economy.publicFundingPreview.value.breakdown.financialHealth >= 0 ? '+' : '−' }}{{ money(Math.abs(economy.publicFundingPreview.value.breakdown.financialHealth)) }}</strong></div>
          <div v-if="economy.publicFundingPreview.value.breakdown.debtAdjustment !== 0" class="cu-fact"><span>Dette élevée</span><strong class="negative">−{{ money(Math.abs(economy.publicFundingPreview.value.breakdown.debtAdjustment)) }}</strong></div>
        </div>
        <p class="cu-note">Le profil économique de la partie applique ensuite son multiplicateur. Les aides des communes sont à part : elles dépendent du projet réellement livré.</p>
      </template>

      <!-- Fraude -->
      <template v-else-if="section === 'FRAUD'">
        <div class="cu-hero"><div class="cu-hero__copy"><h2 class="cu-hero__title">Fraude et contrôle</h2><p class="cu-hero__text">Sur tout le réseau. Le nombre de contrôleurs se règle ligne par ligne, dans Réseau › Contrôle.</p></div></div>
        <div class="cu-stats">
          <div class="cu-stat is-warn"><span class="cu-stat__value">{{ integer(analytics.aggregate.value.fraudPassengers) }}</span><span class="cu-stat__label">fraudeurs estimés</span></div>
          <div class="cu-stat"><span class="cu-stat__value">{{ integer(analytics.aggregate.value.detectedFraudPassengers) }}</span><span class="cu-stat__label">verbalisés</span></div>
          <div class="cu-stat"><span class="cu-stat__value">{{ money(analytics.aggregate.value.fineRevenue) }}</span><span class="cu-stat__label">amendes encaissées</span></div>
          <div class="cu-stat"><span class="cu-stat__value">{{ money(analytics.aggregate.value.controlCost) }}</span><span class="cu-stat__label">coût du contrôle</span></div>
        </div>
        <div class="cu-facts">
          <div class="cu-fact"><span>Amendes payées</span><strong>{{ integer(analytics.aggregate.value.finePayingPassengers) }}</strong></div>
          <div class="cu-fact"><span>Amende unitaire</span><strong>{{ GAME_FINE_AMOUNT }} €</strong></div>
          <div class="cu-fact"><span>Recettes perdues par la fraude</span><strong class="negative">{{ money(analytics.aggregate.value.fraudRevenueLoss) }}</strong></div>
        </div>
      </template>

      <!-- Historique -->
      <template v-else>
        <div class="cu-hero"><div class="cu-hero__copy"><h2 class="cu-hero__title">Historique financier</h2><p class="cu-hero__text">Les dernières opérations sur votre trésorerie.</p></div></div>
        <div class="cu-facts">
          <div v-for="transaction in economy.recentTransactions.value" :key="transaction.id" class="cu-fact"><span>{{ transactionLabel(transaction.kind) }} · <span data-i18n-skip>{{ transaction.lineName || transaction.note || 'Réseau' }}</span></span><strong :class="{ positive: transaction.amount < 0 }">{{ transaction.amount < 0 ? '+' : '−' }}{{ money(Math.abs(transaction.amount)) }}</strong></div>
        </div>
        <p v-if="!economy.recentTransactions.value.length" class="cu-empty">Aucune opération pour le moment.</p>
      </template>
    </section>
  </div>
</template>

<style scoped>
.finance-split{--cu-list-width:290px;height:100%}
.finance-balance{display:grid;gap:2px}
.finance-balance strong{font-family:var(--cu-font-display);font-size:calc(44px * var(--cu-s));font-weight:700;line-height:1;font-variant-numeric:tabular-nums}
.negative{color:var(--cu-rose)!important}
.positive{color:var(--cu-green)!important}
.finance-scope{display:flex;flex-wrap:wrap;gap:6px}
.finance-scope button{min-height:30px;padding:0 12px;border:1px solid var(--cu-line);border-radius:999px;background:transparent;color:var(--cu-text-2);font:inherit;font-size:calc(13px * var(--cu-s));font-weight:600;cursor:pointer}
.finance-scope button[aria-pressed='true']{border-color:var(--cu-accent-line);background:var(--cu-accent-soft);color:var(--cu-text)}
.finance-scope i{display:inline-block;width:8px;height:8px;margin-right:6px;border-radius:50%}
.finance-narrow{max-width:260px}
.finance-weekdays{display:grid;grid-template-columns:repeat(7,minmax(70px,1fr));gap:8px}
.finance-offers{display:grid;gap:8px}
.finance-offer{display:grid;grid-template-columns:minmax(0,1fr) 140px;align-items:end;gap:12px}
.finance-line{align-items:center!important}
.finance-line>span:first-child{display:flex;align-items:center;gap:10px;min-width:0}
.finance-line .cu-badge{min-width:26px;height:26px;font-size:12px}
.finance-line__controls{display:flex;align-items:center;gap:10px}
.finance-line__switch{padding:4px 8px;background:transparent}
.finance-line__price{width:96px!important;height:36px!important}
.finance-amount{padding:16px 18px!important;border:1px solid var(--cu-line);border-radius:var(--cu-r-l);background:var(--cu-raised)}
.finance-amount+.finance-amount{border-top:1px solid var(--cu-line)}
.finance-amount__head{display:flex;align-items:baseline;justify-content:space-between;gap:12px}
.finance-amount__head strong{font-family:var(--cu-font-display);font-size:calc(28px * var(--cu-s));color:var(--cu-accent)}
.finance-amount__controls{display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:12px}
@container (max-width:640px){.finance-weekdays{grid-template-columns:repeat(4,1fr)}.finance-offer{grid-template-columns:1fr}}
</style>
