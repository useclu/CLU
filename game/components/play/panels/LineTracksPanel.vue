<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import CuIcon from '../../ui/CuIcon.vue'
import { formatGameCurrencyCompact } from '../../../config/i18n'
import { GAME_INFRASTRUCTURE_MAX_LEVEL } from '../../../config/infrastructure'
import { listInfrastructureSegments } from '../../../engine/infrastructure'
import { isLineTerminus, PLATFORM_MAX, PLATFORM_MIN, stationAllowsOvertaking, TRACK_COUNTS } from '../../../engine/infrastructure/tracks'
import type { TerminusLoad, TrackSegmentLoad } from '../../../engine/infrastructure/trackLoad'
import { findLineStation, getLineServiceRoutes } from '../../../engine/network/geometry'
import { useGameTracks } from '../../../composables/useGameTracks'
import type { GameInfrastructureUpgradeKey, GameLine, GameTrackCount } from '../../../types/network'

/**
 * Lot 3 — voies et quais d'une ligne RER / train.
 * À gauche le schéma de la ligne (gares et tronçons), à droite l'élément choisi.
 */
const props = withDefaults(defineProps<{ line: GameLine; canEdit?: boolean; lockedReason?: string | null }>(), { canEdit: true, lockedReason: null })

const tracks = useGameTracks()
const busy = ref(false)
const error = ref<string | null>(null)

const report = computed(() => tracks.report(props.line))
const segmentLoads = computed(() => new Map((report.value?.segments ?? []).map(item => [pairKey(item.fromStationId, item.toStationId), item] as const)))
const terminusLoads = computed(() => new Map((report.value?.termini ?? []).map(item => [item.stationId, item] as const)))
const upgrades = computed(() => new Map(listInfrastructureSegments(props.line).map(item => [pairKey(item.fromStationId, item.toStationId), item] as const)))

function pairKey(a: string, b: string) {
  return a < b ? `${a}::${b}` : `${b}::${a}`
}

type Item = { kind: 'STATION'; id: string } | { kind: 'SEGMENT'; from: string; to: string }
interface SchemaRow { key: string; item: Item; muted?: boolean; heading?: string }

/** Le tronc puis chaque branche, sans répéter les tronçons déjà dessinés. */
const schema = computed<SchemaRow[]>(() => {
  const rows: SchemaRow[] = []
  const seenSegments = new Set<string>()
  const seenStations = new Set<string>()
  getLineServiceRoutes(props.line).forEach((route, routeIndex) => {
    let started = routeIndex === 0
    route.forEach((station, index) => {
      const previous = route[index - 1]
      if (previous) {
        const key = pairKey(previous.id, station.id)
        if (!seenSegments.has(key)) {
          if (!started) {
            rows.push({ key: `fork-${routeIndex}-${previous.id}`, item: { kind: 'STATION', id: previous.id }, muted: true, heading: 'Branche' })
            started = true
          }
          seenSegments.add(key)
          rows.push({ key: `seg-${key}`, item: { kind: 'SEGMENT', from: previous.id, to: station.id } })
        }
      }
      if (!seenStations.has(station.id) && (started || index === 0)) {
        seenStations.add(station.id)
        rows.push({ key: `st-${station.id}`, item: { kind: 'STATION', id: station.id } })
      }
    })
  })
  return rows
})

const selected = ref<Item | null>(null)
watch(() => props.line.id, () => { selected.value = null }, { immediate: true })
const current = computed<Item | null>(() => {
  if (selected.value) return selected.value
  // Par défaut : le point le plus chargé.
  const worst = [...(report.value?.segments ?? [])].sort((a, b) => b.ratio - a.ratio)[0]
  const worstTerminus = [...(report.value?.termini ?? [])].sort((a, b) => b.ratio - a.ratio)[0]
  if (worstTerminus && (!worst || worstTerminus.ratio > worst.ratio)) return { kind: 'STATION', id: worstTerminus.stationId }
  return worst ? { kind: 'SEGMENT', from: worst.fromStationId, to: worst.toStationId } : null
})
function isCurrent(item: Item) {
  const value = current.value
  if (!value || value.kind !== item.kind) return false
  return value.kind === 'STATION' ? value.id === (item as { id: string }).id : pairKey(value.from, value.to) === pairKey((item as { from: string }).from, (item as { to: string }).to)
}

function stationName(id: string) {
  return findLineStation(props.line, id)?.name ?? id
}
function stationOf(id: string) {
  return findLineStation(props.line, id)
}
function loadTone(ratio: number) {
  return ratio > 1 ? 'bad' : ratio > 0.8 ? 'warn' : 'good'
}
function percent(ratio: number) {
  return `${Math.round(ratio * 100)} %`
}
function trackLabel(count: GameTrackCount) {
  return count === 1 ? 'Voie unique' : count === 2 ? 'Double voie' : 'Quatre voies'
}

const segment = computed<TrackSegmentLoad | null>(() => current.value?.kind === 'SEGMENT' ? segmentLoads.value.get(pairKey(current.value.from, current.value.to)) ?? null : null)
const segmentUpgrade = computed(() => segment.value ? upgrades.value.get(pairKey(segment.value.fromStationId, segment.value.toStationId)) ?? null : null)
const stationId = computed(() => current.value?.kind === 'STATION' ? current.value.id : null)
const station = computed(() => stationId.value ? stationOf(stationId.value) ?? null : null)
const terminus = computed<TerminusLoad | null>(() => stationId.value ? terminusLoads.value.get(stationId.value) ?? null : null)
const isTerminus = computed(() => stationId.value ? isLineTerminus(props.line, stationId.value) : false)
const platforms = computed(() => tracks.stationPlatforms(station.value, isTerminus.value))
const sharedWith = computed(() => station.value ? tracks.sharingLineCount(props.line.id, station.value) : 0)

async function run(action: () => Promise<unknown>) {
  if (!props.canEdit || busy.value) return
  busy.value = true
  error.value = null
  try { await action() }
  catch (cause) { error.value = cause instanceof Error ? cause.message : 'Travaux impossibles.' }
  finally { busy.value = false }
}
const setTracks = (count: GameTrackCount) => segment.value && run(() => tracks.setTracks(props.line.id, segment.value!.fromStationId, segment.value!.toStationId, count))
const setPlatforms = (count: number) => stationId.value && run(() => tracks.setPlatforms(props.line.id, stationId.value!, count))
const upgrade = (key: GameInfrastructureUpgradeKey) => segment.value && run(() => tracks.upgrade(props.line.id, segment.value!.fromStationId, segment.value!.toStationId, key))
function changeCost(count: GameTrackCount) {
  return segment.value ? tracks.trackChangeCost(props.line, segment.value.fromStationId, segment.value.toStationId, count) : 0
}
function upgradeCost(key: GameInfrastructureUpgradeKey) {
  return segment.value ? tracks.upgradeCost(props.line, segment.value.fromStationId, segment.value.toStationId, key) : 0
}
const money = (value: number) => formatGameCurrencyCompact(value)
</script>

<template>
  <div class="lt">
    <p v-if="!canEdit" class="cu-note cu-note--warn">{{ lockedReason }}</p>
    <p v-if="report?.bottleneck" class="cu-note" :class="report.worstRatio > 1 ? 'cu-note--danger' : 'cu-note--warn'">
      <strong data-i18n-skip>{{ report.bottleneck.label }}</strong> : {{ percent(report.worstRatio) }} de la capacité en pointe.
      <template v-if="report.serviceFactor < 1"> {{ Math.round((1 - report.serviceFactor) * 100) }} % des trains prévus ne passent pas.</template>
      <template v-if="report.delayMinutes >= 1"> +{{ Math.round(report.delayMinutes) }} min de retard en cascade.</template>
    </p>
    <p v-else-if="report" class="cu-note cu-note--good">Les voies absorbent le trafic : au plus {{ percent(report.worstRatio) }} de la capacité en pointe.</p>

    <div class="lt-split">
      <ol class="lt-schema" :style="{ '--line': line.color }" aria-label="Schéma de la ligne">
        <li v-for="row in schema" :key="row.key" :class="row.item.kind === 'STATION' ? 'lt-station' : 'lt-segment'">
          <span v-if="row.heading" class="lt-heading">{{ row.heading }}</span>
          <button v-if="row.item.kind === 'STATION'" type="button" :class="{ muted: row.muted, terminus: isLineTerminus(line, row.item.id) }" :aria-current="isCurrent(row.item)" @click="selected = row.item">
            <i aria-hidden="true" />
            <span class="lt-name" data-i18n-skip>{{ stationName(row.item.id) }}</span>
            <small>{{ tracks.stationPlatforms(stationOf(row.item.id), isLineTerminus(line, row.item.id)) }} quais</small>
          </button>
          <button v-else type="button" :class="`load-${loadTone(segmentLoads.get(pairKey(row.item.from, row.item.to))?.ratio ?? 0)}`" :aria-current="isCurrent(row.item)" @click="selected = row.item">
            <span class="lt-rails" :data-tracks="segmentLoads.get(pairKey(row.item.from, row.item.to))?.tracks ?? 2" aria-hidden="true"><b v-for="n in (segmentLoads.get(pairKey(row.item.from, row.item.to))?.tracks ?? 2)" :key="n" /></span>
            <span class="lt-load">{{ segmentLoads.get(pairKey(row.item.from, row.item.to))?.peakTph ?? 0 }} / {{ segmentLoads.get(pairKey(row.item.from, row.item.to))?.capacityTph ?? 0 }} trains/h</span>
          </button>
        </li>
      </ol>

      <section class="lt-detail">
        <!-- Un tronçon -->
        <template v-if="segment">
          <header class="lt-head">
            <h3 data-i18n-skip>{{ segment.fromName }} ↔ {{ segment.toName }}</h3>
            <p>{{ segment.lengthKm.toFixed(1).replace('.', ',') }} km · {{ trackLabel(segment.tracks) }}</p>
          </header>
          <div class="cu-field">
            <span>Voies</span>
            <div class="lt-options">
              <button v-for="count in TRACK_COUNTS" :key="count" type="button" class="cu-option" :aria-pressed="segment.tracks === count" :disabled="!canEdit || busy" @click="setTracks(count)">
                <span class="cu-option__title">{{ trackLabel(count) }}</span>
                <span class="lt-glyph" aria-hidden="true"><b v-for="n in count" :key="n" /></span>
                <span class="cu-option__text">{{ segment.tracks === count ? 'Actuel' : changeCost(count) > 0 ? money(changeCost(count)) : 'Sans coût' }}</span>
              </button>
            </div>
          </div>
          <div class="cu-stats lt-stats">
            <div class="cu-stat"><span class="cu-stat__value">{{ segment.capacityTph }}</span><span class="cu-stat__label">trains/h par sens possibles</span></div>
            <div class="cu-stat"><span class="cu-stat__value">{{ segment.peakTph }}</span><span class="cu-stat__label">trains/h en pointe</span></div>
            <div class="cu-stat" :class="`is-${loadTone(segment.ratio)}`"><span class="cu-stat__value">{{ percent(segment.ratio) }}</span><span class="cu-stat__label">occupation</span></div>
          </div>
          <div class="lt-gauge" :class="`load-${loadTone(segment.ratio)}`"><i :style="{ width: `${Math.min(100, segment.ratio * 100)}%` }" /></div>
          <p v-if="segment.mixedNoOvertaking" class="cu-note cu-note--warn">Omnibus et trains plus rapides partagent ces voies sans pouvoir se doubler : un quart de capacité en moins, et les directs restent derrière les omnibus. Quatre voies ici, ou une gare de trois quais à deux tronçons au plus, règlent le problème.</p>
          <p v-else-if="segment.tracks === 1" class="cu-note">Voie unique : les trains des deux sens se partagent la voie, la capacité dépend de la longueur du tronçon.</p>

          <section v-if="segmentUpgrade" class="lt-upgrades">
            <h4>Moderniser</h4>
            <div class="lt-upgrade">
              <span><strong>Vitesse</strong><small>Niveau {{ segmentUpgrade.speedLevel }} sur {{ GAME_INFRASTRUCTURE_MAX_LEVEL }} · +6 % par niveau</small></span>
              <button type="button" class="cu-btn cu-btn--sm" :disabled="!canEdit || busy || segmentUpgrade.speedLevel >= GAME_INFRASTRUCTURE_MAX_LEVEL" @click="upgrade('speed')">{{ segmentUpgrade.speedLevel >= GAME_INFRASTRUCTURE_MAX_LEVEL ? 'Au maximum' : money(upgradeCost('speed')) }}</button>
            </div>
            <div class="lt-upgrade">
              <span><strong>Fiabilité</strong><small>Niveau {{ segmentUpgrade.reliabilityLevel }} sur {{ GAME_INFRASTRUCTURE_MAX_LEVEL }} · moins de pannes, meilleure régularité</small></span>
              <button type="button" class="cu-btn cu-btn--sm" :disabled="!canEdit || busy || segmentUpgrade.reliabilityLevel >= GAME_INFRASTRUCTURE_MAX_LEVEL" @click="upgrade('reliability')">{{ segmentUpgrade.reliabilityLevel >= GAME_INFRASTRUCTURE_MAX_LEVEL ? 'Au maximum' : money(upgradeCost('reliability')) }}</button>
            </div>
          </section>
        </template>

        <!-- Une gare -->
        <template v-else-if="station">
          <header class="lt-head">
            <h3 data-i18n-skip>{{ station.name }}</h3>
            <p>{{ isTerminus ? 'Terminus' : 'Gare de passage' }}</p>
          </header>
          <div class="cu-field">
            <span>Quais</span>
            <div class="lt-stepper">
              <button type="button" class="cu-btn" :disabled="!canEdit || busy || platforms <= PLATFORM_MIN" aria-label="Retirer un quai" @click="setPlatforms(platforms - 1)">−</button>
              <strong>{{ platforms }}</strong>
              <button type="button" class="cu-btn" :disabled="!canEdit || busy || platforms >= PLATFORM_MAX" aria-label="Ajouter un quai" @click="setPlatforms(platforms + 1)">+</button>
              <span class="lt-muted">{{ platforms >= PLATFORM_MAX ? 'Maximum atteint' : `Un quai de plus : ${money(tracks.platformCost(line))}` }}</span>
            </div>
          </div>
          <template v-if="terminus">
            <div class="cu-stats lt-stats">
              <div class="cu-stat"><span class="cu-stat__value">{{ terminus.capacityTph }}</span><span class="cu-stat__label">demi-tours possibles par heure</span></div>
              <div class="cu-stat"><span class="cu-stat__value">{{ terminus.peakTph }}</span><span class="cu-stat__label">trains/h en pointe</span></div>
              <div class="cu-stat" :class="`is-${loadTone(terminus.ratio)}`"><span class="cu-stat__value">{{ percent(terminus.ratio) }}</span><span class="cu-stat__label">occupation</span></div>
            </div>
            <div class="lt-gauge" :class="`load-${loadTone(terminus.ratio)}`"><i :style="{ width: `${Math.min(100, terminus.ratio * 100)}%` }" /></div>
            <p class="cu-note">Au terminus, chaque train occupe un quai le temps de faire demi-tour. Plus de quais : plus de trains par heure.</p>
          </template>
          <p v-else-if="stationAllowsOvertaking(station)" class="cu-note cu-note--good">Avec {{ platforms }} quais, les directs doublent les omnibus ici : les deux tronçons de chaque côté gardent toute leur capacité.</p>
          <p v-else class="cu-note">Avec trois quais, les directs pourront doubler les omnibus ici, ce qui libère les deux tronçons de chaque côté.</p>
          <p v-if="sharedWith > 0" class="lt-muted">Gare partagée avec {{ sharedWith }} autre{{ sharedWith > 1 ? 's' : '' }} ligne{{ sharedWith > 1 ? 's' : '' }} : les quais servent à toutes.</p>
        </template>

        <p v-else class="cu-empty">Choisissez une gare ou un tronçon sur le schéma.</p>
        <p v-if="error" class="cu-note cu-note--danger" role="alert">{{ error }}</p>
      </section>
    </div>
  </div>
</template>

<style scoped>
.lt{container-type:inline-size;display:grid;gap:14px}
.lt-split{display:grid;grid-template-columns:minmax(220px,270px) minmax(0,1fr);gap:20px;align-items:start}
.lt-muted{color:var(--cu-text-3);font-size:calc(12.5px * var(--cu-s))}
.lt-schema{margin:0;padding:0;list-style:none;display:grid;max-height:min(600px,62dvh);overflow:auto;scrollbar-width:thin}
.lt-heading{display:block;margin:12px 0 2px 36px;color:var(--cu-text-3);font-size:calc(12px * var(--cu-s));font-weight:600}
.lt-schema button{position:relative;display:grid;align-items:center;width:100%;border:0;border-radius:10px;background:transparent;color:var(--cu-text);font:inherit;text-align:left;cursor:pointer}
.lt-schema button:hover{background:var(--cu-hover)}
.lt-schema button[aria-current='true']{background:var(--cu-accent-soft)}
.lt-station button{grid-template-columns:28px minmax(0,1fr) auto;min-height:34px;padding:2px 10px 2px 0;column-gap:8px}
.lt-station i{justify-self:center;width:14px;height:14px;border-radius:50%;border:3px solid var(--line,var(--cu-accent));background:var(--cu-panel-solid);box-sizing:border-box}
.lt-station .terminus i{width:18px;height:18px}
.lt-station .muted{opacity:.6}
.lt-name{font-size:calc(13.5px * var(--cu-s));font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.lt-station small{color:var(--cu-text-3);font-size:calc(11.5px * var(--cu-s))}
.lt-segment button{grid-template-columns:28px minmax(0,1fr);min-height:30px;padding:0 10px 0 0;column-gap:8px}
.lt-rails{justify-self:center;display:flex;gap:2px;height:30px}
.lt-rails b{width:3px;height:100%;border-radius:2px;background:var(--rail,var(--cu-green))}
.lt-load{color:var(--cu-text-2);font-size:calc(12px * var(--cu-s));font-variant-numeric:tabular-nums}
.load-good{--rail:var(--cu-green)}
.load-warn{--rail:var(--cu-amber)}
.load-bad{--rail:var(--cu-rose)}
.load-warn .lt-load{color:var(--cu-amber)}
.load-bad .lt-load{color:var(--cu-rose)}
.lt-detail{display:grid;gap:16px;padding:18px;border-radius:var(--cu-r-l);background:var(--cu-raised);min-width:0}
.lt-head h3{margin:0;font-family:var(--cu-font-display);font-size:calc(21px * var(--cu-s));font-weight:700;line-height:1.15}
.lt-head p{margin:3px 0 0;color:var(--cu-text-2);font-size:calc(13px * var(--cu-s))}
.lt-options{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
.lt-options .cu-option{min-height:96px;background:var(--cu-panel)}
.lt-glyph{display:flex;gap:3px;height:16px;margin:2px 0}
.lt-glyph b{width:4px;height:100%;border-radius:2px;background:var(--cu-text-2)}
.lt-stats{grid-template-columns:repeat(3,minmax(0,1fr))}
.lt-stats .cu-stat{background:var(--cu-panel)}
.lt-gauge{height:8px;border-radius:99px;background:var(--cu-line);overflow:hidden}
.lt-gauge i{display:block;height:100%;border-radius:inherit;background:var(--rail,var(--cu-green))}
.lt-upgrades{display:grid;gap:8px;padding-top:12px;border-top:1px solid var(--cu-line)}
.lt-upgrades h4{margin:0;font-size:calc(14px * var(--cu-s));font-weight:600}
.lt-upgrade{display:flex;align-items:center;justify-content:space-between;gap:12px}
.lt-upgrade span{display:grid;gap:1px}
.lt-upgrade strong{font-size:calc(14px * var(--cu-s));font-weight:600}
.lt-upgrade small{color:var(--cu-text-2);font-size:calc(12.5px * var(--cu-s))}
.lt-stepper{display:flex;align-items:center;gap:12px}
.lt-stepper strong{min-width:28px;text-align:center;font-family:var(--cu-font-display);font-size:calc(24px * var(--cu-s));font-weight:700}
.lt-stepper .cu-btn{width:40px;padding:0;justify-content:center}
@container (max-width:640px){.lt-split{grid-template-columns:1fr}.lt-schema{max-height:320px}.lt-options{grid-template-columns:1fr}}
</style>
