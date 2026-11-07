<script setup lang="ts">
import { computed } from 'vue'

/** Initiales du personnage dans un médaillon de sa couleur. */
const props = withDefaults(defineProps<{ firstName: string; lastName: string; hue?: number; size?: number }>(), { hue: 204, size: 48 })
const initials = computed(() => `${props.firstName.trim().charAt(0)}${props.lastName.trim().charAt(0)}`.toLocaleUpperCase())
</script>

<template>
  <span class="career-avatar" :style="{ '--hue': hue, '--size': `${size}px` }" aria-hidden="true" data-i18n-skip>{{ initials }}</span>
</template>

<style scoped>
.career-avatar{flex:none;width:var(--size);height:var(--size);display:grid;place-items:center;border-radius:50%;background:hsl(var(--hue) 46% 38%);box-shadow:inset 0 0 0 2px hsl(var(--hue) 60% 62% / .55);color:#fff;font-family:var(--cu-font-display);font-size:calc(var(--size) * .38);font-weight:700;letter-spacing:.02em;user-select:none}
</style>
