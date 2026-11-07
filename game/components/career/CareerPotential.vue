<script setup lang="ts">
import { computed } from 'vue'
import { getTransportModeDefinition } from '../../config/transportModes'
import { useGameI18n } from '../../composables/useGameI18n'
import type { GameCareerContract } from '../../types/career'

/**
 * Mode carrière — l'étude d'opportunité d'un contrat : le réseau de
 * référence que le bureau d'études a tracé dans le budget, et sa fréquentation
 * simulée. C'est elle qui fixe l'objectif de voyageurs, chiffres à l'appui.
 */
const props = defineProps<{ contract: GameCareerContract; compact?: boolean }>()
const i18n = useGameI18n()

const potential = computed(() => props.contract.potential ?? null)
const passengerTarget = computed(() => props.contract.objectives.find(item => item.metric === 'DAILY_PASSENGERS')?.target ?? null)
const share = computed(() => potential.value && passengerTarget.value && potential.value.passengers > 0 ? Math.round(passengerTarget.value / potential.value.passengers * 100) : null)
const money = (value: number) => i18n.currency(value, { notation: 'compact', maximumFractionDigits: 1 })
const modeLabel = (mode: GameCareerContract['allowedModes'][number]) => getTransportModeDefinition(mode).label
</script>

<template>
  <section v-if="potential && potential.lines.length" class="potential" :class="{ compact: props.compact }">
    <header>
      <h4>Étude d’opportunité</h4>
      <p>Nos services ont tracé un réseau de référence dans la ville, avec {{ Math.round(potential.budget / Math.max(1, props.contract.startingCapital) * 100) }} % du budget, et l’ont simulé.</p>
    </header>
    <ul>
      <li v-for="(line, index) in potential.lines" :key="index">
        <span class="potential-mode">{{ modeLabel(line.mode) }}</span>
        <span class="potential-line"><span>{{ line.stations }} stations</span> · <span data-i18n-skip>{{ i18n.number(line.lengthKm, { maximumFractionDigits: 1 }) }} km</span><template v-if="line.through.length"> · <span data-i18n-skip>{{ line.through.join(', ') }}</span></template></span>
        <b data-i18n-skip>{{ i18n.number(line.passengers) }}</b>
      </li>
    </ul>
    <dl>
      <div><dt>Potentiel du réseau de référence</dt><dd><span data-i18n-skip>{{ i18n.number(potential.passengers) }}</span> <span>voyageurs par jour</span></dd></div>
      <div><dt>Coût (travaux et matériel)</dt><dd data-i18n-skip>{{ money(potential.spent) }}</dd></div>
      <div v-if="passengerTarget"><dt>Objectif demandé</dt><dd data-i18n-skip>{{ share ? `${i18n.number(passengerTarget)} (${share} %)` : i18n.number(passengerTarget) }}</dd></div>
      <div><dt>Habitants du périmètre</dt><dd><span data-i18n-skip>{{ i18n.number(potential.population) }}</span><template v-if="potential.populationServed"> · <span>dont</span> <span data-i18n-skip>{{ i18n.number(potential.populationServed) }}</span> <span>dans les secteurs traversés</span></template></dd></div>
    </dl>
    <p v-if="props.contract.revisedFrom" class="potential-revised"><span>Objectif revu après l’étude de terrain sur les vraies localités&nbsp;:</span>&#32;<span data-i18n-skip>{{ i18n.number(passengerTarget ?? 0) }}</span> <span>au lieu de</span> <span data-i18n-skip>{{ i18n.number(props.contract.revisedFrom) }}</span>.</p>
  </section>
</template>

<style scoped>
.potential{display:grid;gap:12px;padding:16px;border-radius:var(--cu-r-l);background:var(--cu-raised);border:1px solid var(--cu-line)}
.potential header{display:grid;gap:4px}
.potential h4{margin:0;font-family:var(--cu-font-display);font-size:calc(17px * var(--cu-s));font-weight:700}
.potential header p{margin:0;color:var(--cu-text-2);font-size:calc(13.5px * var(--cu-s));line-height:1.45}
.potential ul{list-style:none;margin:0;padding:0;display:grid;gap:6px}
.potential li{display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:baseline;gap:10px;font-size:calc(13.5px * var(--cu-s))}
.potential-mode{padding:2px 8px;border-radius:99px;background:var(--cu-raised-2);font-weight:600;font-size:calc(12.5px * var(--cu-s))}
.potential-line{min-width:0;color:var(--cu-text-2);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.potential li b{font-variant-numeric:tabular-nums;font-weight:600}
.potential dl{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:8px;margin:0}
.potential dl div{display:grid;gap:2px;padding:10px 12px;border-radius:var(--cu-r-m);background:var(--cu-panel-solid)}
.potential dt{color:var(--cu-text-3);font-size:calc(12px * var(--cu-s))}
.potential dd{margin:0;font-weight:600;font-variant-numeric:tabular-nums}
.potential-revised{margin:0;color:var(--cu-amber);font-size:calc(13px * var(--cu-s))}
.compact{padding:12px}
.compact dl{grid-template-columns:1fr 1fr}
</style>
