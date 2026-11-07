<script setup lang="ts">
import { computed } from 'vue'
import type { GameCareerSignature } from '../../types/career'

/**
 * Signature du personnage : le tracé enregistré, ou le nom écrit à la main
 * s'il n'en a pas. Avec « animate », l'encre se pose trait après trait.
 */
const props = withDefaults(defineProps<{ signature: GameCareerSignature | null; name: string; animate?: boolean }>(), { animate: false })

const strokes = computed(() => (props.signature?.d ?? '').split(/(?=M)/).map(item => item.trim()).filter(Boolean))
const delays = computed(() => {
  // Chaque trait part quand le précédent est presque fini : 0,9 s pour l'ensemble, au plus.
  const step = strokes.value.length > 1 ? Math.min(.32, .9 / strokes.value.length) : 0
  return strokes.value.map((_, index) => index * step)
})
</script>

<template>
  <span class="career-signature" :class="{ animate }" data-i18n-skip>
    <svg v-if="signature && strokes.length" :viewBox="`0 0 ${signature.width} ${signature.height}`" preserveAspectRatio="xMidYMid meet" role="img" :aria-label="name">
      <path v-for="(d, index) in strokes" :key="index" :d="d" pathLength="1" :style="{ animationDelay: `${delays[index]}s` }" />
    </svg>
    <span v-else class="career-signature__typed">{{ name }}</span>
  </span>
</template>

<style scoped>
.career-signature{display:block;width:100%;height:100%;color:var(--ink,#1d3f8f)}
.career-signature svg{display:block;width:100%;height:100%;overflow:visible}
.career-signature path{fill:none;stroke:currentColor;stroke-width:3.2;stroke-linecap:round;stroke-linejoin:round}
.career-signature.animate path{stroke-dasharray:1;stroke-dashoffset:1;animation:sig-ink .55s cubic-bezier(.45,.05,.4,1) forwards}
.career-signature__typed{display:grid;place-items:center;height:100%;font-family:"Snell Roundhand","Segoe Script","Brush Script MT","Apple Chancery","URW Chancery L",cursive;font-size:clamp(22px,4.2vw,34px);font-style:italic;line-height:1;white-space:nowrap}
.career-signature.animate .career-signature__typed{clip-path:inset(0 100% 0 0);animation:sig-reveal .9s cubic-bezier(.45,.05,.4,1) forwards}
@keyframes sig-ink{to{stroke-dashoffset:0}}
@keyframes sig-reveal{to{clip-path:inset(0 0 0 0)}}
@media(prefers-reduced-motion:reduce){.career-signature.animate path{animation:none;stroke-dashoffset:0}.career-signature.animate .career-signature__typed{animation:none;clip-path:none}}
</style>
