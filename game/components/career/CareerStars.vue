<script setup lang="ts">
/** Lot 3 — étoiles d'un chapitre : pleines pour les étoiles gagnées. */
const props = withDefaults(defineProps<{ value: number; max?: number; size?: number; label?: string | null }>(), { max: 3, size: 16, label: null })
const filled = (index: number) => index < Math.round(props.value)
</script>

<template>
  <span class="career-stars" role="img" :aria-label="label ?? `${Math.round(value)} étoile${Math.round(value) > 1 ? 's' : ''} sur ${max}`" :style="{ '--star': `${size}px` }">
    <svg v-for="index in max" :key="index" viewBox="0 0 24 24" aria-hidden="true" :class="{ on: filled(index - 1) }">
      <path d="m12 2.8 2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17.2l-5.7 3.1 1.2-6.4-4.7-4.4 6.4-.8Z" />
    </svg>
  </span>
</template>

<style scoped>
.career-stars{display:inline-flex;align-items:center;gap:calc(var(--star) * .14)}
.career-stars svg{width:var(--star);height:var(--star);fill:none;stroke:var(--cu-text-3);stroke-width:1.6;stroke-linejoin:round}
.career-stars svg.on{fill:var(--cu-amber);stroke:var(--cu-amber)}
</style>
