<script setup lang="ts">
import { formatGameInteger } from '../../config/i18n'
import type { GameVisualVehicle } from '../../engine/transitRuntime'
import { useGameNetwork } from '../../composables/useGameNetwork'
import { useGameSelection } from '../../composables/useGameSelection'
import { focusGameMapPoint } from '../../utils/mapBridge'
import { findLineStation } from '../../engine/network/geometry'
import { gameTimeLabel } from '../../engine/timetable'
import { getTransportModeDefinition } from '../../config/transportModes'
import { computed } from 'vue'
import CuIcon from '../ui/CuIcon.vue'

const props = defineProps<{ vehicle: GameVisualVehicle | null }>()
const emit = defineEmits<{ close: [] }>()
const network = useGameNetwork()
const selection = useGameSelection()

const modeLabel = computed(() => props.vehicle ? getTransportModeDefinition(props.vehicle.mode as any).label : '')
const motionLabel = computed(() => {
  const vehicle = props.vehicle
  if (!vehicle) return ''
  if (vehicle.isSubstitution) return vehicle.motionState === 'STOPPED' ? 'Bus de substitution à l’arrêt' : 'Bus de substitution en circulation'
  if (vehicle.motionState === 'STOPPED') return vehicle.currentStationName ? `À l’arrêt · ${vehicle.currentStationName}` : 'À l’arrêt'
  if (vehicle.motionState === 'ACCELERATING') return 'Départ / accélération'
  if (vehicle.motionState === 'DECELERATING') return 'Approche station'
  return 'En circulation'
})

function integer(value: number) { return formatGameInteger(value) }
function openNextStation() {
  const vehicle = props.vehicle
  if (!vehicle) return
  const line = network.lines.value.find(item => item.id === vehicle.lineId)
  const station = line ? findLineStation(line, vehicle.nextStationId) : null
  if (!line || !station) return
  selection.selectStation(line.id, station.id)
  focusGameMapPoint(station.longitude, station.latitude, 14)
  emit('close')
}
function openLine() {
  const vehicle = props.vehicle
  if (!vehicle) return
  selection.selectLine(vehicle.lineId)
  window.dispatchEvent(new CustomEvent('clu-open-network-line', { detail: { lineId: vehicle.lineId } }))
  emit('close')
}
</script>

<template>
  <aside v-if="props.vehicle" class="vehicle-inspector cu-shell" aria-label="Véhicule sélectionné">
    <header class="vi-head">
      <span class="cu-badge" :style="{ '--badge': props.vehicle.color }">{{ props.vehicle.shortCode }}</span>
      <div class="vi-head__copy">
        <h2 data-i18n-skip>{{ props.vehicle.terminusName }}</h2>
        <p>{{ props.vehicle.isSubstitution ? 'Bus de substitution' : modeLabel }}<template v-if="props.vehicle.missionCode"> · mission {{ props.vehicle.missionCode }}</template> · <span data-i18n-skip>{{ props.vehicle.lineName }}</span></p>
      </div>
      <button class="cu-close" type="button" aria-label="Fermer" @click="emit('close')"><CuIcon name="close" :size="17" /></button>
    </header>
    <div class="vi-body">
      <p class="vi-motion"><span class="vi-dot" :class="{ moving: props.vehicle.motionState !== 'STOPPED' }" />{{ motionLabel }}</p>
      <button class="vi-next" type="button" @click="openNextStation">
        <span class="vi-next__label">Prochain arrêt</span>
        <strong data-i18n-skip>{{ props.vehicle.nextStationName }}</strong>
        <b>{{ Math.max(1, Math.round(props.vehicle.etaNextMinutes)) }} min</b>
      </button>
      <div class="vi-load">
        <div class="vi-load__head"><span>À bord</span><strong>{{ integer(props.vehicle.passengers) }} / {{ integer(props.vehicle.capacity) }}</strong></div>
        <span class="vi-bar" :class="{ warn: props.vehicle.occupancyRate >= .85, bad: props.vehicle.occupancyRate >= 1 }"><i :style="{ width: `${Math.min(100, Math.round(props.vehicle.occupancyRate * 100))}%` }" /></span>
      </div>
      <div class="cu-facts">
        <div class="cu-fact"><span>Terminus</span><strong>~{{ Math.max(1, Math.round(props.vehicle.etaTerminusMinutes)) }} min</strong></div>
        <div class="cu-fact"><span>Retard estimé</span><strong>+{{ Math.round(props.vehicle.delayMinutes) }} min</strong></div>
        <div v-if="props.vehicle.scheduledDepartureMinute !== undefined" class="cu-fact"><span>Départ prévu</span><strong>{{ gameTimeLabel(props.vehicle.scheduledDepartureMinute) }}</strong></div>
        <div v-if="props.vehicle.effectiveDepartureMinute !== undefined && props.vehicle.effectiveDepartureMinute !== props.vehicle.scheduledDepartureMinute" class="cu-fact"><span>Départ réel (PCC)</span><strong>{{ gameTimeLabel(props.vehicle.effectiveDepartureMinute) }}</strong></div>
        <div v-if="props.vehicle.isExtraService" class="cu-fact"><span>Service</span><strong>Renfort</strong></div>
        <div class="cu-fact"><span>Régularité de la ligne</span><strong>{{ Math.round(props.vehicle.regularityScore) }}/100</strong></div>
        <div class="cu-fact"><span>Génération</span><strong>{{ props.vehicle.generation }}</strong></div>
        <div class="cu-fact"><span>Circulation</span><strong>{{ props.vehicle.id.split('-').slice(-1)[0]?.toUpperCase() }}</strong></div>
      </div>
      <button type="button" class="cu-btn cu-btn--sm" @click="openLine">Ouvrir la ligne</button>
    </div>
  </aside>
</template>

<style scoped>
.vehicle-inspector{position:absolute;right:16px;top:96px;z-index:24;width:min(360px,calc(100vw - 32px));max-height:calc(100dvh - 116px);display:grid;grid-template-rows:auto minmax(0,1fr);overflow:hidden;animation:vi-in .2s var(--cu-ease) both}
.vi-head{display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:12px;padding:16px 14px 12px 16px;border-bottom:1px solid var(--cu-line)}
.vi-head .cu-badge{min-width:42px;height:42px;font-size:calc(17px * var(--cu-s))}
.vi-head__copy{display:grid;gap:2px;min-width:0}
.vi-head__copy h2{margin:0;font-family:var(--cu-font-display);font-size:calc(21px * var(--cu-s));font-weight:700;line-height:1.1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.vi-head__copy p{margin:0;color:var(--cu-text-2);font-size:calc(13px * var(--cu-s));overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.vi-head .cu-close{width:34px;height:34px}
.vi-body{min-height:0;overflow:auto;display:grid;align-content:start;grid-auto-rows:max-content;gap:14px;padding:14px 16px 18px;scrollbar-width:thin}
.vi-motion{display:flex;align-items:center;gap:8px;margin:0;color:var(--cu-text-2);font-size:calc(13px * var(--cu-s))}
.vi-dot{width:8px;height:8px;border-radius:50%;background:var(--cu-amber)}
.vi-dot.moving{background:var(--cu-green)}
.vi-next{display:grid;grid-template-columns:minmax(0,1fr) auto;grid-template-areas:'label time' 'name time';align-items:center;gap:1px 12px;padding:12px 14px;border:1px solid var(--cu-accent-line);border-radius:var(--cu-r-m);background:var(--cu-accent-soft);color:var(--cu-text);font:inherit;text-align:left;cursor:pointer}
.vi-next__label{grid-area:label;color:var(--cu-text-2);font-size:calc(12px * var(--cu-s))}
.vi-next strong{grid-area:name;font-size:calc(15px * var(--cu-s));font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.vi-next b{grid-area:time;font-family:var(--cu-font-display);font-size:calc(22px * var(--cu-s));font-weight:700;color:var(--cu-accent)}
.vi-load{display:grid;gap:6px}
.vi-load__head{display:flex;justify-content:space-between;color:var(--cu-text-2);font-size:calc(13px * var(--cu-s))}
.vi-load__head strong{font-family:var(--cu-font-display);color:var(--cu-text);font-size:calc(15px * var(--cu-s));font-variant-numeric:tabular-nums}
.vi-bar{display:block;height:8px;border-radius:99px;background:var(--cu-raised-2,var(--cu-raised));overflow:hidden}
.vi-bar i{display:block;height:100%;border-radius:inherit;background:var(--cu-green)}
.vi-bar.warn i{background:var(--cu-amber)}
.vi-bar.bad i{background:var(--cu-rose)}
.vehicle-inspector .cu-btn{justify-self:start}
@keyframes vi-in{from{opacity:0;transform:translateY(-8px)}to{opacity:1;transform:none}}
@media(prefers-reduced-motion:reduce){.vehicle-inspector{animation:none}}
</style>
