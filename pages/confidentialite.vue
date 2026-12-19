<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { normalizeLocale } from '../core/locale'
import { privacyText } from '../src/app/privacy-text'
const {locale}=useI18n()
const code=computed(()=>normalizeLocale(locale.value))
const copy=computed(()=>privacyText[code.value])
</script>
<template>
  <main class="privacy-page" :lang="code" :dir="code==='ar'?'rtl':'ltr'">
    <article class="privacy-content">
      <h1>{{copy[0]}}</h1>
      <section v-for="paragraph in copy.slice(1,5)" :key="paragraph"><p>{{paragraph}}</p></section>
      <RouterLink class="back" to="/">{{copy[5]}}</RouterLink>
    </article>
  </main>
</template>

<style scoped>
.privacy-page {
  min-height: 100vh;
  padding: 3rem 1.5rem;
  background: var(--p-surface-0);
  color: var(--p-surface-900);
}

.privacy-content {
  width: min(800px, 100%);
  margin: 0 auto;
}

h1 {
  margin: 0 0 0.5rem;
  font-size: 2rem;
  line-height: 1.2;
}

.updated {
  margin-bottom: 2rem;
  color: var(--p-surface-500);
  font-size: 0.9rem;
}

section {
  margin-top: 2rem;
}

h2 {
  margin-bottom: 0.75rem;
  font-size: 1.25rem;
}

p {
  margin: 0.75rem 0;
  line-height: 1.7;
}

a {
  color: var(--p-primary-600);
  text-decoration: underline;
}

.back {
  display: inline-block;
  margin-top: 3rem;
  font-weight: 600;
}

:global(.dark-mode) .privacy-page {
  background: var(--p-surface-950);
  color: var(--p-surface-50);
}
</style>
