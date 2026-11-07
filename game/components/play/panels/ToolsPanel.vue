<script setup lang="ts">
import { computed, ref } from 'vue'
import CuIcon, { type CuIconName } from '../../ui/CuIcon.vue'

/**
 * V2 — Outils (anciennement « Divers ») : la liste à gauche, la fiche et
 * l'action à droite.
 */
const props = defineProps<{
  exporting?: boolean
  feedback?: string | null
  error?: string | null
  canExportSave?: boolean
  exportLockedReason?: string | null
}>()
const emit = defineEmits<{
  openBilan: []
  exportSave: []
  exportWorld: []
  exportEditor: []
}>()

type ToolId = 'BILAN' | 'SAVE' | 'IMAGE' | 'EDITOR'
interface ToolEntry {
  id: ToolId
  icon: CuIconName
  title: string
  sub: string
  text: string
  points: string[]
  action: string
}

const tools: ToolEntry[] = [
  {
    id: 'BILAN',
    icon: 'chart',
    title: 'Bilan',
    sub: 'Résumé de la partie',
    text: 'Le tableau de bord de votre métropole : fréquentation, finances, qualité de service et évolution jour après jour.',
    points: ['Courbes de fréquentation et de recettes', 'Records et journées marquantes', 'Comparaison avec les jours précédents'],
    action: 'Ouvrir le bilan',
  },
  {
    id: 'SAVE',
    icon: 'save',
    title: 'Exporter la sauvegarde',
    sub: 'Fichier .clumetro',
    text: 'Une copie complète de votre monde, à garder sur votre ordinateur ou à réimporter plus tard depuis l’accueil.',
    points: ['Réseau, finances, historique et réglages', 'Réimportable depuis « Sauvegardes »', 'Aucune donnée envoyée en ligne'],
    action: 'Exporter',
  },
  {
    id: 'IMAGE',
    icon: 'image',
    title: 'Image du monde',
    sub: 'Carte PNG',
    text: 'Une belle carte de votre réseau, cadrée automatiquement, avec sa légende et ses chiffres clés.',
    points: ['Cadrage automatique sur le réseau', 'Légende des lignes et statistiques', 'Prête à partager'],
    action: 'Préparer l’image',
  },
  {
    id: 'EDITOR',
    icon: 'export',
    title: 'Vers CLU Editor',
    sub: 'Plan de ligne',
    text: 'Convertit une ligne en projet CLU Editor, avec ses correspondances et vos indices personnalisés, pour dessiner son plan.',
    points: ['Une ligne à la fois', 'Correspondances incluses', 'Fichier JSON compatible CLU Editor'],
    action: 'Choisir une ligne',
  },
]

const selectedId = ref<ToolId>('BILAN')
const selected = computed(() => tools.find(tool => tool.id === selectedId.value) ?? tools[0]!)
const saveLocked = computed(() => props.canExportSave === false)

function run(tool: ToolEntry) {
  if (tool.id === 'BILAN') emit('openBilan')
  else if (tool.id === 'SAVE') { if (!saveLocked.value) emit('exportSave') }
  else if (tool.id === 'IMAGE') emit('exportWorld')
  else emit('exportEditor')
}
</script>

<template>
  <div class="cu-split tools-split">
    <nav class="cu-list" aria-label="Outils">
      <button v-for="tool in tools" :key="tool.id" type="button" class="cu-row" :aria-current="selectedId === tool.id" @click="selectedId = tool.id">
        <span class="cu-tile"><CuIcon :name="tool.icon" /></span>
        <span class="cu-row__copy"><span class="cu-row__title">{{ tool.title }}</span><span class="cu-row__sub">{{ tool.id === 'SAVE' && saveLocked ? 'Réservé à l’administrateur' : tool.sub }}</span></span>
      </button>
    </nav>
    <section class="cu-detail">
      <div class="cu-hero">
        <span class="cu-tile cu-tile--lg"><CuIcon :name="selected.icon" :size="28" /></span>
        <div class="cu-hero__copy">
          <h2 class="cu-hero__title">{{ selected.title }}</h2>
          <p class="cu-hero__text">{{ selected.text }}</p>
        </div>
      </div>
      <ul class="tools-points">
        <li v-for="point in selected.points" :key="point"><CuIcon name="check" :size="16" />{{ point }}</li>
      </ul>
      <p v-if="selected.id === 'SAVE' && saveLocked" class="cu-note cu-note--warn">{{ exportLockedReason || 'L’export complet est réservé à l’administrateur de la partie en ligne.' }}</p>
      <div class="cu-actions">
        <button type="button" class="cu-btn cu-btn--primary cu-btn--lg" :disabled="(selected.id === 'SAVE' && (saveLocked || exporting))" @click="run(selected)">{{ selected.id === 'SAVE' && exporting ? 'Préparation…' : selected.action }}</button>
      </div>
      <p v-if="feedback || error" class="cu-note" :class="error ? 'cu-note--danger' : 'cu-note--good'" role="status">{{ error || feedback }}</p>
    </section>
  </div>
</template>

<style scoped>
.tools-split{--cu-list-width:280px;height:100%}
.tools-points{display:grid;gap:10px;margin:0;padding:0;list-style:none}
.tools-points li{display:flex;align-items:center;gap:10px;color:var(--cu-text-2);font-size:calc(14px * var(--cu-s))}
.tools-points :deep(.cu-icon){color:var(--cu-accent)}
</style>
