<script setup lang="ts">
import { computed } from 'vue'
import CountryFlag from '../common/CountryFlag.vue'
import CuIcon from '../ui/CuIcon.vue'
import CareerAvatar from './CareerAvatar.vue'
import { careerStanding, careerUnreadCount } from '../../engine/career'
import { useGameCareer } from '../../composables/useGameCareer'
import { useGameAudio } from '../../composables/useGameAudio'
import { useGameDialog } from '../../composables/useGameDialog'
import { useGameI18n } from '../../composables/useGameI18n'
import { useMetropoleGame } from '../../composables/useMetropoleGame'
import type { GameCareerProfile } from '../../types/career'

/**
 * Mode carrière — les trois emplacements : chaque carrière a son personnage,
 * son calendrier, ses contrats. On en ouvre une, on en commence une autre.
 */
const emit = defineEmits<{ create: [] }>()
const career = useGameCareer()
const game = useMetropoleGame()
const audio = useGameAudio()
const dialogs = useGameDialog()
const i18n = useGameI18n()

const cards = computed(() => {
  const filled = career.slots.value.map(profile => ({ kind: 'FILLED' as const, profile }))
  const empty = Array.from({ length: Math.max(0, career.slotCount - filled.length) }, (_, index) => ({ kind: 'EMPTY' as const, index }))
  return [...filled, ...empty]
})

const gameDate = (value: string) => i18n.date(`${value}T12:00:00`, { day: 'numeric', month: 'long', year: 'numeric' })
const title = (profile: GameCareerProfile) => careerStanding(profile.reputation, profile.identity.civility).title
const contracts = (profile: GameCareerProfile) => profile.history.filter(entry => entry.kind === 'CONTRACT').length
function activeDay(profile: GameCareerProfile) {
  const save = profile.active ? game.saves.value.find(item => item.id === profile.active!.saveId) : null
  const runtime = save?.data.career
  if (!profile.active || !runtime) return null
  return Math.max(1, Math.min(profile.active.contract.durationDays, save!.data.simulationDay - runtime.startDay + 1))
}

function open(profile: GameCareerProfile) {
  audio.playUi('CONFIRM')
  career.selectSlot(profile.id)
}

function create() {
  audio.playUi('CLICK')
  emit('create')
}

async function remove(profile: GameCareerProfile) {
  const confirmed = await dialogs.confirm(
    `${i18n.t('La carrière de')} ${profile.identity.firstName} ${profile.identity.lastName} ${i18n.t('sera effacée de cet appareil : réputation, parcours, propositions. Les parties déjà jouées restent dans Sauvegardes.')}`,
    { title: i18n.t('Supprimer cette carrière ?'), confirmLabel: i18n.t('Supprimer'), cancelLabel: i18n.t('Annuler'), tone: 'DANGER' },
  )
  if (!confirmed) return
  career.deleteSlot(profile.id)
  audio.playUi('CONFIRM')
}
</script>

<template>
  <div class="slots">
    <header class="slots-head">
      <h3>Mes carrières</h3>
      <p>Jusqu’à {{ career.slotCount }} carrières sur cet appareil, chacune avec son personnage, son calendrier et ses contrats.</p>
    </header>
    <div class="slots-grid">
      <template v-for="card in cards" :key="card.kind === 'FILLED' ? card.profile.id : `empty-${card.index}`">
        <article v-if="card.kind === 'FILLED'" class="slot" :class="{ 'slot--live': card.profile.active }">
          <div class="slot-top">
            <CareerAvatar :first-name="card.profile.identity.firstName" :last-name="card.profile.identity.lastName" :hue="card.profile.identity.hue" :size="48" />
            <div class="slot-who">
              <strong data-i18n-skip>{{ card.profile.identity.firstName }} {{ card.profile.identity.lastName }}</strong>
              <span>{{ title(card.profile) }}</span>
            </div>
            <CountryFlag :code="card.profile.identity.nationality" />
          </div>
          <dl class="slot-facts">
            <div><dt>Date du jeu</dt><dd data-i18n-skip>{{ gameDate(card.profile.calendarDate) }}</dd></div>
            <div><dt>Contrats</dt><dd>{{ contracts(card.profile) }}</dd></div>
            <div><dt>Réputation</dt><dd data-i18n-skip>{{ i18n.number(card.profile.reputation) }}</dd></div>
          </dl>
          <p class="slot-status">
            <template v-if="card.profile.active">
              <CuIcon name="play" :size="14" />
              <span><span>Contrat en cours</span> · <span data-i18n-skip>{{ card.profile.active.contract.world.cityName }}</span><template v-if="activeDay(card.profile)"> · <span>Jour {{ activeDay(card.profile) }} sur {{ card.profile.active.contract.durationDays }}</span></template></span>
            </template>
            <template v-else>
              <CuIcon name="flag" :size="14" />
              <span>Entre deux contrats</span>
            </template>
            <b v-if="careerUnreadCount(card.profile)" class="slot-unread">{{ careerUnreadCount(card.profile) }}</b>
          </p>
          <div class="slot-actions">
            <button type="button" class="cu-btn cu-btn--sm cu-btn--quiet" :disabled="Boolean(card.profile.active)" :title="card.profile.active ? i18n.t('Terminez ou résiliez le contrat en cours avant de supprimer cette carrière.') : undefined" @click="remove(card.profile)">Supprimer</button>
            <button type="button" class="cu-btn cu-btn--primary" @click="open(card.profile)">Ouvrir</button>
          </div>
        </article>
        <button v-else type="button" class="slot slot--empty" @click="create">
          <span class="slot-plus" aria-hidden="true">+</span>
          <strong>Nouvelle carrière</strong>
          <span>Emplacement libre</span>
        </button>
      </template>
    </div>
  </div>
</template>

<style scoped>
.slots{display:grid;align-content:start;gap:18px;padding:6px 4px 10px}
.slots-head{display:grid;gap:4px}
.slots-head h3{margin:0;font-family:var(--cu-font-display);font-size:calc(28px * var(--cu-s));font-weight:700;line-height:1.05}
.slots-head p{margin:0;color:var(--cu-text-2);max-width:62ch}
.slots-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
.slot{display:grid;align-content:start;gap:12px;padding:16px;border-radius:var(--cu-r-l);background:var(--cu-raised);border:1px solid var(--cu-line);min-width:0}
.slot--live{border-color:color-mix(in srgb,var(--cu-accent) 40%,transparent)}
.slot-top{display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:12px}
.slot-who{display:grid;gap:2px;min-width:0}
.slot-who strong{font-family:var(--cu-font-display);font-size:calc(18px * var(--cu-s));font-weight:700;line-height:1.1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.slot-who span{color:var(--cu-amber);font-size:calc(13px * var(--cu-s));font-weight:600}
.slot-facts{display:grid;grid-template-columns:1.6fr 1fr 1fr;gap:6px;margin:0}
.slot-facts div{display:grid;gap:1px;min-width:0}
.slot-facts dt{color:var(--cu-text-3);font-size:calc(12px * var(--cu-s))}
.slot-facts dd{margin:0;font-weight:600;font-variant-numeric:tabular-nums;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.slot-status{display:flex;align-items:center;gap:8px;margin:0;color:var(--cu-text-2);font-size:calc(13px * var(--cu-s))}
.slot-status>span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.slot-unread{margin-left:auto;min-width:22px;height:22px;display:grid;place-items:center;padding:0 6px;border-radius:99px;background:var(--cu-amber);color:#1d1503;font-size:calc(12px * var(--cu-s))}
.slot-actions{display:flex;justify-content:space-between;align-items:center;gap:8px}
.slot--empty{justify-items:center;align-content:center;min-height:210px;border-style:dashed;background:transparent;color:var(--cu-text-2);cursor:pointer;font:inherit;text-align:center}
.slot--empty:hover,.slot--empty:focus-visible{border-color:var(--cu-amber);color:var(--cu-text)}
.slot--empty strong{font-family:var(--cu-font-display);font-size:calc(18px * var(--cu-s));color:var(--cu-text)}
.slot-plus{width:44px;height:44px;display:grid;place-items:center;border-radius:50%;background:var(--cu-raised-2);font-size:26px;line-height:1;color:var(--cu-amber)}
@media(max-width:860px){.slots-grid{grid-template-columns:1fr}.slot--empty{min-height:120px}}
</style>
