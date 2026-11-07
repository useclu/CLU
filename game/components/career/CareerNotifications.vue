<script setup lang="ts">
import { computed, onMounted } from 'vue'
import CuIcon from '../ui/CuIcon.vue'
import { useGameCareer } from '../../composables/useGameCareer'
import { useGameI18n } from '../../composables/useGameI18n'
import type { GameCareerNotification } from '../../types/career'

/**
 * Mode carrière — la boîte de réception : propositions, réponses des villes,
 * résultats, promotions, avertissements. Datés dans le temps du jeu.
 */
const emit = defineEmits<{ openOffer: [id: string] }>()
const career = useGameCareer()
const i18n = useGameI18n()

const items = computed(() => career.notifications.value)
/** Messages non lus à l'ouverture : ils restent marqués jusqu'à la prochaine visite. */
const unreadIds = new Set(career.notifications.value.filter(item => !item.read).map(item => item.id))
const gameDate = (value: string) => i18n.date(`${value}T12:00:00`, { day: 'numeric', month: 'long', year: 'numeric' })
const offerIds = computed(() => new Set(career.offers.value.map(offer => offer.id)))
const icon = (item: GameCareerNotification) => item.kind === 'APPLICATION' ? 'mail' : item.kind === 'RESULT' ? 'flag' : item.kind === 'PROMOTION' ? 'career' : item.kind === 'WARNING' || item.kind === 'DISMISSAL' ? 'alert' : item.kind === 'RETRY' ? 'refresh' : 'bell'

onMounted(() => career.markNotificationsRead())
</script>

<template>
  <div class="inbox">
    <header class="inbox-head">
      <h3>Notifications</h3>
      <p>Les réponses des villes, vos résultats et les nouvelles propositions arrivent ici.</p>
    </header>
    <p v-if="!items.length" class="cu-empty">Aucun message pour l’instant.</p>
    <ol v-else class="inbox-list">
      <li v-for="item in items" :key="item.id" class="inbox-item" :class="[`is-${item.tone}`, { unread: unreadIds.has(item.id) }]">
        <span class="inbox-icon"><CuIcon :name="icon(item)" :size="16" /></span>
        <div class="inbox-body">
          <div class="inbox-line">
            <strong>{{ item.title }}</strong>
            <time :datetime="item.gameDate" data-i18n-skip>{{ gameDate(item.gameDate) }}</time>
          </div>
          <p v-for="(line, index) in item.lines" :key="index">{{ line }}</p>
          <button v-if="item.contractId && offerIds.has(item.contractId)" type="button" class="cu-btn cu-btn--sm" @click="emit('openOffer', item.contractId!)">Voir la proposition</button>
        </div>
      </li>
    </ol>
  </div>
</template>

<style scoped>
.inbox{display:grid;align-content:start;gap:16px}
.inbox-head{display:grid;gap:4px}
.inbox-head h3{margin:0;font-family:var(--cu-font-display);font-size:calc(28px * var(--cu-s));font-weight:700;line-height:1.05}
.inbox-head p{margin:0;color:var(--cu-text-2)}
.inbox-list{list-style:none;margin:0;padding:0;display:grid;gap:8px}
.inbox-item{display:grid;grid-template-columns:36px minmax(0,1fr);gap:12px;padding:12px 14px;border-radius:var(--cu-r-m);background:var(--cu-raised);border:1px solid transparent}
.inbox-item.unread{border-color:color-mix(in srgb,var(--cu-amber) 45%,transparent)}
.inbox-icon{width:36px;height:36px;display:grid;place-items:center;border-radius:10px;background:var(--cu-raised-2);color:var(--cu-text-2)}
.is-good .inbox-icon{background:var(--cu-green-soft, var(--cu-raised-2));color:var(--cu-green)}
.is-bad .inbox-icon{background:var(--cu-rose-soft);color:var(--cu-rose)}
.inbox-body{display:grid;gap:4px;min-width:0;justify-items:start}
.inbox-line{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:4px 12px;width:100%}
.inbox-line strong{font-size:calc(15px * var(--cu-s));font-weight:600}
.inbox-line time{color:var(--cu-text-3);font-size:calc(12.5px * var(--cu-s));font-variant-numeric:tabular-nums}
.inbox-body p{margin:0;color:var(--cu-text-2);font-size:calc(13.5px * var(--cu-s));line-height:1.45}
.inbox-body .cu-btn{margin-top:4px}
</style>
