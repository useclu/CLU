<script setup lang="ts">
import { computed, ref } from 'vue'
import { CAREER_GRADES } from '../../config/career'
import { careerGradeTitle, careerReputationSeries } from '../../engine/career'
import { useGameI18n } from '../../composables/useGameI18n'
import type { GameCareerProfile } from '../../types/career'

/**
 * Courbe de carrière : la réputation après chaque contrat, avec les seuils
 * des grades en repères. Une seule série : le titre suffit, pas de légende.
 */
const props = defineProps<{ profile: GameCareerProfile }>()
const i18n = useGameI18n()

const WIDTH = 640
const HEIGHT = 200
const PAD = { left: 12, right: 132, top: 14, bottom: 26 }
const points = computed(() => careerReputationSeries(props.profile))
const maxValue = computed(() => {
  const top = Math.max(...points.value.map(point => point.reputation), 0)
  const nextGrade = CAREER_GRADES.find(grade => grade.minReputation > top)?.minReputation ?? top * 1.15
  return Math.max(150, nextGrade)
})
const x = (index: number) => PAD.left + (points.value.length <= 1 ? 0 : index / (points.value.length - 1)) * (WIDTH - PAD.left - PAD.right)
const y = (value: number) => PAD.top + (1 - value / maxValue.value) * (HEIGHT - PAD.top - PAD.bottom)
const path = computed(() => points.value.map((point, index) => `${index ? 'L' : 'M'}${x(index).toFixed(1)} ${y(point.reputation).toFixed(1)}`).join(' '))
const thresholds = computed(() => CAREER_GRADES
  .map((grade, index) => ({ index, value: grade.minReputation }))
  .filter(item => item.value > 0 && item.value <= maxValue.value)
  .map(item => ({ ...item, title: careerGradeTitle(item.index, props.profile.identity.civility), y: y(item.value) })))

const hover = ref<number | null>(null)
const hovered = computed(() => hover.value === null ? null : points.value[hover.value] ?? null)
const tooltipStyle = computed(() => hover.value === null ? {} : {
  left: `${x(hover.value) / WIDTH * 100}%`,
  top: `${y(points.value[hover.value]!.reputation) / HEIGHT * 100}%`,
})
</script>

<template>
  <figure class="rep-chart">
    <figcaption>Réputation après chaque contrat</figcaption>
    <div class="rep-chart__plot">
      <svg :viewBox="`0 0 ${WIDTH} ${HEIGHT}`" role="img" aria-label="Réputation après chaque contrat" @mouseleave="hover = null">
        <line :x1="PAD.left" :x2="WIDTH - PAD.right" :y1="y(0)" :y2="y(0)" class="rep-chart__axis" />
        <g v-for="item in thresholds" :key="item.index">
          <line :x1="PAD.left" :x2="WIDTH - PAD.right" :y1="item.y" :y2="item.y" class="rep-chart__grid" />
          <text :x="WIDTH - PAD.right + 8" :y="item.y + 4" class="rep-chart__label">{{ item.title }}</text>
        </g>
        <path :d="path" class="rep-chart__line" />
        <g v-for="(point, index) in points" :key="index">
          <circle :cx="x(index)" :cy="y(point.reputation)" r="4.5" class="rep-chart__dot" :class="{ active: hover === index }" />
          <circle :cx="x(index)" :cy="y(point.reputation)" r="14" class="rep-chart__hit" @mouseenter="hover = index" @focus="hover = index" @blur="hover = null" tabindex="0" />
        </g>
        <text :x="PAD.left" :y="HEIGHT - 6" class="rep-chart__tick">Début</text>
        <text v-if="points.length > 1" :x="WIDTH - PAD.right" :y="HEIGHT - 6" text-anchor="end" class="rep-chart__tick">Contrat {{ points.length - 1 }}</text>
      </svg>
      <div v-if="hovered" class="rep-chart__tip" :style="tooltipStyle" role="status">
        <strong data-i18n-skip>{{ i18n.number(hovered.reputation) }}</strong>
        <span v-if="hovered.entry?.contract" data-i18n-skip>{{ hovered.entry.contract.cityName }} · {{ (hovered.entry.reputationDelta ?? 0) >= 0 ? '+' : '' }}{{ i18n.number(hovered.entry.reputationDelta ?? 0) }}</span>
        <span v-else>Début de carrière</span>
      </div>
    </div>
  </figure>
</template>

<style scoped>
.rep-chart{margin:0;display:grid;gap:8px}
.rep-chart figcaption{color:var(--cu-text-2);font-size:calc(13px * var(--cu-s));font-weight:600}
.rep-chart__plot{position:relative}
.rep-chart svg{display:block;width:100%;height:auto;overflow:visible}
.rep-chart__axis{stroke:var(--cu-line-strong);stroke-width:1}
.rep-chart__grid{stroke:var(--cu-line);stroke-width:1}
.rep-chart__label,.rep-chart__tick{fill:var(--cu-text-3);font-family:var(--cu-font-body);font-size:11px}
.rep-chart__line{fill:none;stroke:var(--cu-amber);stroke-width:2;stroke-linejoin:round;stroke-linecap:round}
.rep-chart__dot{fill:var(--cu-amber);stroke:var(--cu-panel-solid);stroke-width:2}
.rep-chart__dot.active{r:6}
.rep-chart__hit{fill:transparent;cursor:default;outline:none}
.rep-chart__tip{position:absolute;transform:translate(-50%,calc(-100% - 12px));display:grid;gap:1px;padding:7px 10px;border-radius:10px;border:1px solid var(--cu-line-strong);background:var(--cu-panel-solid);box-shadow:var(--cu-shadow);color:var(--cu-text);font-size:calc(12.5px * var(--cu-s));white-space:nowrap;pointer-events:none}
.rep-chart__tip strong{font-family:var(--cu-font-display);font-size:calc(15px * var(--cu-s))}
.rep-chart__tip span{color:var(--cu-text-2)}
</style>
