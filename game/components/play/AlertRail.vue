<script setup lang="ts">
import { computed, ref } from 'vue'
import CuIcon, { type CuIconName } from '../ui/CuIcon.vue'
import { gameAlertKindLabel, useGameAlerts, type GameAlert } from '../../composables/useGameAlerts'

/**
 * V4 — colonne « Prévenu » : les alertes du moment, à droite de la carte.
 * Retards, perturbations, missions, décisions : on voit, on agit, et on peut tout fermer d’un coup.
 */
const props = withDefaults(defineProps<{ hidden?: boolean; max?: number; extra?: GameAlert[] }>(), { hidden: false, max: 3, extra: () => [] })
const emit = defineEmits<{ focus: [alert: GameAlert]; act: [alert: GameAlert]; dismiss: [alert: GameAlert]; dismissMany: [alerts: GameAlert[]]; more: [] }>()

const alerts = useGameAlerts()
const merged = computed(() => [...alerts.alerts.value, ...props.extra].sort((a, b) => b.priority - a.priority))
const visible = computed(() => merged.value.slice(0, props.max))
const more = computed(() => Math.max(0, merged.value.length - props.max))
const urgent = computed(() => merged.value.filter(item => item.tone === 'danger' || item.tone === 'warn').length)

function dismiss(alert: GameAlert) {
  if (alert.pulseId) emit('dismiss', alert)
  else alerts.dismiss(alert.id)
}

function dismissAll() {
  const batch = [...merged.value]
  if (!batch.length) return
  const pulse = batch.filter(item => item.pulseId)
  const localIds = batch.filter(item => !item.pulseId).map(item => item.id)
  alerts.markSeen()
  alerts.dismissMany(localIds)
  if (pulse.length) emit('dismissMany', pulse)
}

const ICONS: Record<GameAlert['kind'], CuIconName> = {
  DISRUPTION: 'alert',
  PLANNED: 'clock',
  DELAY: 'clock',
  LINE: 'network',
  MISSION: 'mission',
  MISSION_DONE: 'check',
  DECISION: 'flag',
  REQUEST: 'territory',
  FINANCE: 'money',
  OPENING: 'station',
  SOCIAL: 'chat',
  OPPORTUNITY: 'sparkle',
  EVENT: 'flag',
}

/* Un clic sur la carte d'alerte déplie tout son texte : on lit avant d'agir. */
const expandedId = ref<string | null>(null)
function toggleExpanded(alert: GameAlert) {
  alerts.markSeen()
  expandedId.value = expandedId.value === alert.id ? null : alert.id
}

function act(alert: GameAlert) {
  alerts.markSeen()
  emit('act', alert)
}
function focus(alert: GameAlert) {
  alerts.markSeen()
  emit('focus', alert)
}
</script>

<template>
  <aside v-if="!hidden" class="alert-rail" :class="{ collapsed: alerts.collapsed.value }" aria-label="Prévenu : alertes du réseau">
    <button type="button" class="alert-rail__head" :aria-expanded="!alerts.collapsed.value" @click="alerts.toggleCollapsed()">
      <span class="alert-rail__pulse" :class="{ live: urgent > 0 }" aria-hidden="true" />
      <span class="alert-rail__title">Prévenu</span>
      <span class="alert-rail__clock">{{ alerts.clockLabel.value }}</span>
      <span v-if="merged.length" class="alert-rail__count" :class="{ urgent: urgent > 0 }">{{ merged.length }}</span>
      <span class="alert-rail__chevron" :class="{ open: !alerts.collapsed.value }"><CuIcon name="chevron-right" :size="14" /></span>
    </button>

    <TransitionGroup v-if="!alerts.collapsed.value" name="alert" tag="div" class="alert-rail__list">
      <div v-if="merged.length > 1" key="toolbar" class="alert-rail__toolbar">
        <button type="button" class="alert-rail__clear" @click="dismissAll">Tout fermer</button>
      </div>
      <article v-for="alert in visible" :key="alert.id" class="alert-card" :class="[`tone-${alert.tone}`, { fresh: alerts.freshIds.value.has(alert.id) }]">
        <button type="button" class="alert-card__main" :aria-expanded="expandedId === alert.id" :title="expandedId === alert.id ? 'Réduire' : 'Lire tout le message'" @click="toggleExpanded(alert)">
          <span class="alert-card__icon"><CuIcon :name="ICONS[alert.kind]" :size="17" /></span>
          <span class="alert-card__copy">
            <span class="alert-card__meta"><span>{{ gameAlertKindLabel(alert.kind) }}</span> · <span>{{ alert.when }}</span></span>
            <strong data-i18n-skip>{{ alert.title }}</strong>
            <span class="alert-card__text" :class="{ open: expandedId === alert.id }" data-i18n-skip>{{ alert.text }}</span>
          </span>
        </button>
        <div class="alert-card__actions">
          <button v-if="alert.lineId || alert.municipalityCode" type="button" @click="focus(alert)"><CuIcon name="map-pin" :size="14" />Carte</button>
          <button v-if="alert.panel || alert.action" type="button" class="primary" @click="act(alert)">{{ alert.action ?? 'Ouvrir' }}</button>
          <button type="button" class="dismiss" aria-label="Masquer cette alerte" title="Masquer" @click="dismiss(alert)"><CuIcon name="close" :size="14" /></button>
        </div>
      </article>
      <p v-if="!visible.length" key="empty" class="alert-rail__empty">Tout roule. Les retards, perturbations et missions apparaîtront ici.</p>
      <button v-if="more" key="more" type="button" class="alert-rail__more" @click="emit('more')">{{ more }} autre{{ more > 1 ? 's' : '' }} dans Suivi</button>
    </TransitionGroup>
  </aside>
</template>

<style scoped>
.alert-rail{position:absolute;z-index:21;top:96px;right:72px;width:min(320px,calc(100vw - 120px));display:grid;align-content:start;gap:8px;max-height:calc(100dvh - 340px);font-family:var(--cu-font-body);color:var(--cu-text);pointer-events:none}
.alert-rail>*{pointer-events:auto}
.alert-rail__head{justify-self:end;display:flex;align-items:center;gap:8px;min-height:38px;padding:0 10px 0 12px;border:1px solid var(--cu-line);border-radius:999px;background:var(--cu-panel);box-shadow:var(--cu-shadow),var(--cu-rim);-webkit-backdrop-filter:blur(20px);backdrop-filter:blur(20px);color:inherit;font:inherit;cursor:pointer}
.alert-rail__pulse{width:9px;height:9px;border-radius:50%;background:var(--cu-green)}
.alert-rail__pulse.live{background:var(--cu-rose);animation:alert-pulse 1.6s ease-in-out infinite}
.alert-rail__title{font-family:var(--cu-font-display);font-size:calc(15px * var(--cu-s));font-weight:700}
.alert-rail__clock{color:var(--cu-text-2);font-family:var(--cu-font-display);font-size:calc(14px * var(--cu-s));font-variant-numeric:tabular-nums}
.alert-rail__count{min-width:22px;height:22px;padding:0 6px;display:grid;place-items:center;border-radius:999px;background:var(--cu-raised-2);font-family:var(--cu-font-display);font-size:12px;font-weight:700}
.alert-rail__count.urgent{background:var(--cu-rose);color:#fff}
.alert-rail__chevron{display:grid;color:var(--cu-text-3);transition:transform .15s ease}
.alert-rail__chevron.open{transform:rotate(90deg)}
.alert-rail__list{display:grid;gap:8px;overflow-y:auto;scrollbar-width:none;padding:2px}
.alert-rail__toolbar{display:flex;justify-content:flex-end;padding:0 2px}
.alert-rail__clear{display:inline-flex;align-items:center;justify-content:center;min-height:30px;padding:0 12px;border:1px solid var(--cu-line-strong);border-radius:999px;background:var(--cu-panel);box-shadow:var(--cu-shadow);color:var(--cu-text-2);font:inherit;font-size:calc(12px * var(--cu-s));font-weight:700;cursor:pointer}
.alert-rail__clear:hover{color:var(--cu-text)}
.alert-card{position:relative;display:grid;border:1px solid var(--cu-line);border-radius:16px;background:var(--cu-panel);box-shadow:var(--cu-shadow),var(--cu-rim);-webkit-backdrop-filter:blur(20px);backdrop-filter:blur(20px);overflow:hidden}
.alert-card::before{content:'';position:absolute;left:0;top:0;bottom:0;width:3px;background:var(--tone,var(--cu-accent))}
.alert-card.tone-danger{--tone:var(--cu-rose)}
.alert-card.tone-warn{--tone:var(--cu-amber)}
.alert-card.tone-good{--tone:var(--cu-green)}
.alert-card.tone-info{--tone:var(--cu-accent)}
.alert-card.fresh{animation:alert-in .5s var(--cu-ease) both}
.alert-card__main{display:grid;grid-template-columns:auto minmax(0,1fr);gap:10px;padding:10px 12px 4px 14px;border:0;background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer}
.alert-card__icon{width:28px;height:28px;display:grid;place-items:center;border-radius:9px;color:var(--tone);background:color-mix(in srgb,var(--tone) 14%,transparent)}
.alert-card__copy{display:grid;gap:2px;min-width:0}
.alert-card__meta{color:var(--cu-text-3);font-size:calc(12px * var(--cu-s));font-weight:600}
.alert-card__copy strong{font-size:calc(13.5px * var(--cu-s));font-weight:600;line-height:1.3}
.alert-card__text{color:var(--cu-text-2);font-size:calc(12.5px * var(--cu-s));line-height:1.4;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.alert-card__text.open{display:block;-webkit-line-clamp:unset;overflow:visible}
.alert-card__actions{display:flex;align-items:center;gap:6px;padding:2px 10px 9px 52px}
.alert-card__actions button{display:inline-flex;align-items:center;gap:5px;min-height:28px;padding:0 10px;border:1px solid var(--cu-line-strong);border-radius:9px;background:transparent;color:var(--cu-text);font:inherit;font-size:calc(12.5px * var(--cu-s));font-weight:600;cursor:pointer}
.alert-card__actions button.primary{border-color:transparent;background:var(--tone);color:#071116}
.alert-card__actions button.dismiss{margin-left:auto;border:0;color:var(--cu-text-3);padding:0 4px}
.alert-rail__empty,.alert-rail__more{margin:0;padding:10px 14px;border-radius:14px;background:var(--cu-panel);color:var(--cu-text-2);font-size:calc(13px * var(--cu-s));box-shadow:var(--cu-shadow)}
.alert-rail__more{justify-self:end;padding:6px 12px;border:1px solid var(--cu-line);font:inherit;font-size:calc(12.5px * var(--cu-s));font-weight:600;cursor:pointer}
.alert-rail__more:hover{color:var(--cu-text)}
.alert-enter-from{opacity:0;transform:translateX(16px)}
.alert-leave-to{opacity:0;transform:translateX(16px)}
.alert-enter-active,.alert-leave-active{transition:opacity .25s ease,transform .3s var(--cu-ease)}
@keyframes alert-in{0%{box-shadow:0 0 0 0 var(--tone)}40%{box-shadow:0 0 0 4px color-mix(in srgb,var(--tone) 40%,transparent)}100%{box-shadow:var(--cu-shadow),var(--cu-rim)}}
@keyframes alert-pulse{0%,100%{box-shadow:0 0 0 0 rgb(255 107 147 / 55%)}50%{box-shadow:0 0 0 6px rgb(255 107 147 / 0%)}}
@media(max-width:760px){.alert-rail{top:76px;right:60px;left:8px;width:auto;max-height:40vh}}
@media(prefers-reduced-motion:reduce){.alert-card.fresh,.alert-rail__pulse.live{animation:none}.alert-enter-active,.alert-leave-active{transition:none}}
html[data-clu-game-theme='light'] .alert-card__actions button.primary{color:#fff}
</style>
