<script setup lang="ts">
/**
 * CLU Métropole 2.0 — pictogrammes de l'interface (trait 1,8 px, grille 24).
 * Dessinés pour CLU : pas de bibliothèque externe.
 */
export type CuIconName =
  | 'plus' | 'network' | 'train' | 'people' | 'control' | 'territory' | 'money'
  | 'bell' | 'flag' | 'tools' | 'layers' | 'eye' | 'eye-off' | 'chat' | 'sparkle'
  | 'close' | 'menu' | 'search' | 'play' | 'pause' | 'next' | 'chevron-right'
  | 'map-pin' | 'alert' | 'clock' | 'check' | 'mission' | 'help' | 'save' | 'settings'
  | 'home' | 'image' | 'export' | 'chart' | 'pencil' | 'trash' | 'star' | 'station' | 'at' | 'lock' | 'career'
  | 'mail' | 'refresh'

defineProps<{ name: CuIconName; size?: number }>()
</script>

<template>
  <svg class="cu-icon" :width="size ?? 20" :height="size ?? 20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <template v-if="name === 'plus'"><path d="M12 5v14M5 12h14" /></template>
    <template v-else-if="name === 'mail'"><rect x="3.5" y="5.5" width="17" height="13" rx="2" /><path d="m4.5 7 7.5 6 7.5-6" /></template>
    <template v-else-if="name === 'refresh'"><path d="M19.5 8.5A8 8 0 1 0 20 13" /><path d="M20 4v4.5h-4.5" /></template>
    <template v-else-if="name === 'network'"><path d="M4 18h5l3-6h4l4-7" /><path d="M4 12h3l3 6h10" /><circle cx="9" cy="18" r="1.6" /><circle cx="16" cy="12" r="1.6" /></template>
    <template v-else-if="name === 'train'"><rect x="6" y="3" width="12" height="14" rx="3" /><path d="M6 10h12M9.5 13.5h.01M14.5 13.5h.01M8 21l2-4M16 21l-2-4" /></template>
    <template v-else-if="name === 'people'"><circle cx="9" cy="8" r="3" /><path d="M3.5 19c.8-3.2 3-5 5.5-5s4.7 1.8 5.5 5" /><circle cx="17" cy="9" r="2.4" /><path d="M16 14.2c2.3.1 3.9 1.7 4.5 4.8" /></template>
    <template v-else-if="name === 'control'"><circle cx="12" cy="12" r="8" /><path d="M12 7v5l3 2" /><path d="M4 12h1.5M18.5 12H20M12 4v1.5" /></template>
    <template v-else-if="name === 'territory'"><path d="M3 6.5 9 4l6 2.5L21 4v13.5L15 20l-6-2.5L3 20Z" /><path d="M9 4v13.5M15 6.5V20" /></template>
    <template v-else-if="name === 'money'"><path d="M17.5 6.5A7 7 0 1 0 17.5 17.5" /><path d="M4.5 10.5h9M4.5 13.5h9" /></template>
    <template v-else-if="name === 'bell'"><path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15Z" /><path d="M10 20.5a2.2 2.2 0 0 0 4 0" /></template>
    <template v-else-if="name === 'flag'"><path d="M5 21V4" /><path d="M5 4h11l-2 4 2 4H5" /></template>
    <template v-else-if="name === 'tools'"><circle cx="6" cy="12" r="1.4" /><circle cx="12" cy="12" r="1.4" /><circle cx="18" cy="12" r="1.4" /></template>
    <template v-else-if="name === 'layers'"><path d="m12 3 9 5-9 5-9-5Z" /><path d="m3 13 9 5 9-5" /></template>
    <template v-else-if="name === 'eye'"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" /><circle cx="12" cy="12" r="3" /></template>
    <template v-else-if="name === 'eye-off'"><path d="M4 4l16 16" /><path d="M9.5 6A9.6 9.6 0 0 1 12 5.5C18 5.5 21.5 12 21.5 12a17 17 0 0 1-2.8 3.6M6.2 7.6A16.6 16.6 0 0 0 2.5 12S6 18.5 12 18.5c1.4 0 2.7-.3 3.8-.9" /></template>
    <template v-else-if="name === 'chat'"><path d="M4.5 18.5 5.6 15A7.5 7.5 0 1 1 9 18.4Z" /><path d="M9 11h.01M12 11h.01M15 11h.01" /></template>
    <template v-else-if="name === 'sparkle'"><path d="M12 3.5 13.8 10 20.5 12l-6.7 2L12 20.5 10.2 14 3.5 12l6.7-2Z" /></template>
    <template v-else-if="name === 'close'"><path d="M6 6l12 12M18 6 6 18" /></template>
    <template v-else-if="name === 'menu'"><path d="M4 7h16M4 12h16M4 17h16" /></template>
    <template v-else-if="name === 'search'"><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4.5 4.5" /></template>
    <template v-else-if="name === 'play'"><path d="M7 5v14l12-7Z" /></template>
    <template v-else-if="name === 'pause'"><path d="M8 5v14M16 5v14" /></template>
    <template v-else-if="name === 'next'"><path d="M5 5v14l9-7ZM18 5v14" /></template>
    <template v-else-if="name === 'chevron-right'"><path d="m9 5 7 7-7 7" /></template>
    <template v-else-if="name === 'map-pin'"><path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11Z" /><circle cx="12" cy="10" r="2.3" /></template>
    <template v-else-if="name === 'alert'"><path d="M12 4 2.8 19.5h18.4Z" /><path d="M12 10v4M12 17h.01" /></template>
    <template v-else-if="name === 'clock'"><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></template>
    <template v-else-if="name === 'check'"><path d="m5 12.5 4.5 4.5L19 7.5" /></template>
    <template v-else-if="name === 'mission'"><circle cx="12" cy="12" r="8.5" /><circle cx="12" cy="12" r="4.5" /><circle cx="12" cy="12" r=".8" /></template>
    <template v-else-if="name === 'help'"><circle cx="12" cy="12" r="8.5" /><path d="M9.6 9.5a2.5 2.5 0 1 1 3.6 2.3c-.8.4-1.2 1-1.2 1.9M12 16.8h.01" /></template>
    <template v-else-if="name === 'save'"><path d="M5 4h11l3 3v13H5Z" /><path d="M8 4v5h7V4M8 20v-6h8v6" /></template>
    <template v-else-if="name === 'settings'"><circle cx="12" cy="12" r="3" /><path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M5.5 18.5l1.7-1.7M16.8 7.2l1.7-1.7" /></template>
    <template v-else-if="name === 'home'"><path d="M4 11 12 4l8 7v9h-5v-6H9v6H4Z" /></template>
    <template v-else-if="name === 'image'"><rect x="3.5" y="5" width="17" height="14" rx="2" /><circle cx="9" cy="10" r="1.6" /><path d="m4 17 5-4.5 4 3.5 3-2.5 4 3.5" /></template>
    <template v-else-if="name === 'export'"><path d="M12 15V4M7.5 8.5 12 4l4.5 4.5" /><path d="M5 14v5h14v-5" /></template>
    <template v-else-if="name === 'chart'"><path d="M4 20V4M4 20h16" /><path d="M8 16v-4M12 16V8M16 16v-6" /></template>
    <template v-else-if="name === 'pencil'"><path d="M4 20l1-4.5L15.5 5a2.1 2.1 0 0 1 3 3L8 18.5Z" /></template>
    <template v-else-if="name === 'trash'"><path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13" /></template>
    <template v-else-if="name === 'lock'"><rect x="5.5" y="10.5" width="13" height="9.5" rx="2.2" /><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" /></template>
    <template v-else-if="name === 'career'"><path d="M4 20V9.5l8-5 8 5V20" /><path d="M9 20v-5.5h6V20" /><path d="M12 4.5V2.8" /></template>
    <template v-else-if="name === 'star'"><path d="m12 4 2.4 5 5.4.7-4 3.7 1 5.4-4.8-2.6-4.8 2.6 1-5.4-4-3.7 5.4-.7Z" /></template>
    <template v-else-if="name === 'at'"><circle cx="12" cy="12" r="3.6" /><path d="M15.6 9v4.2a2.6 2.6 0 0 0 5.2 0V12a8.8 8.8 0 1 0-3.4 6.9" /></template>
    <template v-else-if="name === 'station'"><circle cx="12" cy="12" r="5" /><circle cx="12" cy="12" r="1.5" /><path d="M2 12h5M17 12h5" /></template>
  </svg>
</template>

<style scoped>
.cu-icon{flex:none;display:block}
</style>
