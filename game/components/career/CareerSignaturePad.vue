<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { GameCareerSignature } from '../../types/career'

/**
 * Zone de signature : on signe au doigt, au stylet ou à la souris.
 * Le tracé est lissé puis rangé comme un chemin SVG.
 */
const props = defineProps<{ modelValue: GameCareerSignature | null }>()
const emit = defineEmits<{ 'update:modelValue': [value: GameCareerSignature | null] }>()

const WIDTH = 440
const HEIGHT = 150
const svg = ref<SVGSVGElement | null>(null)
const strokes = ref<Array<Array<[number, number]>>>([])
const drawing = ref(false)

watch(() => props.modelValue, value => {
  if (!value) strokes.value = []
}, { immediate: true })

function point(event: PointerEvent): [number, number] {
  const box = svg.value!.getBoundingClientRect()
  const x = (event.clientX - box.left) / Math.max(1, box.width) * WIDTH
  const y = (event.clientY - box.top) / Math.max(1, box.height) * HEIGHT
  return [Math.round(Math.max(0, Math.min(WIDTH, x)) * 10) / 10, Math.round(Math.max(0, Math.min(HEIGHT, y)) * 10) / 10]
}

function down(event: PointerEvent) {
  if (!svg.value) return
  event.preventDefault()
  svg.value.setPointerCapture(event.pointerId)
  drawing.value = true
  strokes.value = [...strokes.value, [point(event)]]
}

function move(event: PointerEvent) {
  if (!drawing.value) return
  const current = strokes.value[strokes.value.length - 1]
  if (!current) return
  const next = point(event)
  const last = current[current.length - 1]!
  if (Math.hypot(next[0] - last[0], next[1] - last[1]) < 1.6) return
  current.push(next)
  strokes.value = [...strokes.value]
}

function up() {
  if (!drawing.value) return
  drawing.value = false
  // Un simple clic laisse un point : on le garde comme un petit trait.
  strokes.value = strokes.value.map(stroke => stroke.length === 1 ? [stroke[0]!, [stroke[0]![0] + 1, stroke[0]![1] + .5] as [number, number]] : stroke)
  emit('update:modelValue', strokes.value.length ? { d: pathOf(strokes.value), width: WIDTH, height: HEIGHT } : null)
}

/** Courbes quadratiques passant par les milieux : un trait fluide sans angles. */
function strokePath(stroke: Array<[number, number]>) {
  if (stroke.length < 3) return `M${stroke.map(([x, y]) => `${x} ${y}`).join(' L')}`
  let d = `M${stroke[0]![0]} ${stroke[0]![1]}`
  for (let index = 1; index < stroke.length - 1; index += 1) {
    const [x, y] = stroke[index]!
    const [nx, ny] = stroke[index + 1]!
    d += ` Q${x} ${y} ${Math.round((x + nx) * 5) / 10} ${Math.round((y + ny) * 5) / 10}`
  }
  const lastPoint = stroke[stroke.length - 1]!
  return `${d} L${lastPoint[0]} ${lastPoint[1]}`
}

function pathOf(items: Array<Array<[number, number]>>) {
  return items.map(strokePath).join(' ')
}

const livePath = computed(() => strokes.value.length ? pathOf(strokes.value) : props.modelValue?.d ?? '')

function clear() {
  strokes.value = []
  emit('update:modelValue', null)
}
</script>

<template>
  <div class="sig-pad">
    <svg ref="svg" :viewBox="`0 0 ${WIDTH} ${HEIGHT}`" class="sig-pad__surface" role="img" aria-label="Zone de signature" @pointerdown="down" @pointermove="move" @pointerup="up" @pointercancel="up" @lostpointercapture="up">
      <line x1="24" :y1="HEIGHT - 34" :x2="WIDTH - 24" :y2="HEIGHT - 34" class="sig-pad__line" />
      <path v-if="livePath" :d="livePath" class="sig-pad__ink" />
    </svg>
    <div class="sig-pad__bar">
      <span>{{ livePath ? 'Votre signature' : 'Signez dans le cadre' }}</span>
      <button type="button" class="cu-btn cu-btn--sm cu-btn--quiet" :disabled="!livePath" @click="clear">Effacer</button>
    </div>
  </div>
</template>

<style scoped>
.sig-pad{display:grid;gap:6px}
.sig-pad__surface{display:block;width:100%;aspect-ratio:440/150;border:1px dashed var(--cu-line-strong);border-radius:var(--cu-r-m);background:#fbfcfd;touch-action:none;cursor:crosshair}
.sig-pad__line{stroke:#c7d0d6;stroke-width:1.2}
.sig-pad__ink{fill:none;stroke:#1d3f8f;stroke-width:3.2;stroke-linecap:round;stroke-linejoin:round}
.sig-pad__bar{display:flex;align-items:center;justify-content:space-between;gap:10px;color:var(--cu-text-3);font-size:calc(12.5px * var(--cu-s))}
</style>
