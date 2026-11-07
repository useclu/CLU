<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { currentGameLocale, formatGameNumberCompact } from '../../config/i18n'
import { useGameI18n } from '../../composables/useGameI18n'
import { useGameSocialFeed } from '../../composables/useGameSocialFeed'
import { useMetropoleGame } from '../../composables/useMetropoleGame'
import { buildSocialReplies, socialMood, type SocialPost } from '../../engine/social'
import type { GameLine } from '../../types/network'

/**
 * V2 — « Le Fil » : le réseau social de CLU Métropole.
 * Usagers, élus, presse et comptes officiels réagissent à la partie ; chaque
 * signalement propose une piste et un accès direct à la carte.
 */
const emit = defineEmits<{
  close: []
  focus: [post: SocialPost]
  manage: [post: SocialPost]
}>()

const game = useMetropoleGame()
const feed = useGameSocialFeed()
const i18n = useGameI18n()

type FeedFilter = 'ALL' | 'ISSUES' | 'PRAISE' | 'OFFICIAL'

const filter = ref<FeedFilter>('ALL')
const selectedLineId = ref('ALL')
const expanded = ref<Record<string, number>>({})

const lines = computed<GameLine[]>(() => game.state.value.save?.data.network.lines ?? [])
const lineById = computed(() => new Map(lines.value.map(line => [line.id, line] as const)))
const selectedLine = computed(() => selectedLineId.value === 'ALL' ? null : lineById.value.get(selectedLineId.value) ?? null)

watch(lines, current => {
  if (selectedLineId.value !== 'ALL' && !current.some(line => line.id === selectedLineId.value)) selectedLineId.value = 'ALL'
})

onMounted(() => feed.markAllRead())
watch(() => feed.posts.value.length, () => feed.markAllRead())

const visiblePosts = computed(() => feed.posts.value.filter(post => {
  if (selectedLine.value && post.lineId !== selectedLine.value.id) return false
  if (filter.value === 'ISSUES') return post.tone === 'WARNING' || post.tone === 'DANGER'
  if (filter.value === 'PRAISE') return post.tone === 'POSITIVE'
  if (filter.value === 'OFFICIAL') return post.author.kind !== 'RIDER'
  return true
}))

const mood = computed(() => selectedLine.value ? socialMood(feed.posts.value, selectedLine.value.id, feed.morale.value) : feed.mood.value)
const moodLabel = computed(() => {
  const value = mood.value
  if (value >= 75) return { emoji: '😄', text: 'Voyageurs ravis' }
  if (value >= 58) return { emoji: '🙂', text: 'Plutôt satisfaits' }
  if (value >= 42) return { emoji: '😐', text: 'Partagés' }
  if (value >= 25) return { emoji: '😠', text: 'Mécontents' }
  return { emoji: '🤬', text: 'En colère' }
})

const issueCount = computed(() => feed.posts.value.filter(post => post.tone === 'WARNING' || post.tone === 'DANGER').length)

function clock(minute: number) {
  const value = ((Math.round(minute) % 1440) + 1440) % 1440
  return `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`
}

function moment(post: SocialPost) {
  const today = game.state.value.save?.data.simulationDay ?? post.day
  if (post.day === today) return clock(post.minute)
  if (post.day === today - 1) return `${i18n.t('Hier')} · ${clock(post.minute)}`
  return `${i18n.t('Jour')} ${post.day} · ${clock(post.minute)}`
}

function postLine(post: SocialPost) {
  return post.author.lineId ? lineById.value.get(post.author.lineId) ?? null : null
}

function kindLabel(post: SocialPost) {
  if (post.author.kind === 'LINE') return i18n.t('Compte officiel')
  if (post.author.kind === 'NETWORK') return i18n.t('Réseau')
  if (post.author.kind === 'MAYOR') return i18n.t('Élu local')
  if (post.author.kind === 'PRESS') return i18n.t('Presse')
  if (post.author.kind === 'COLLECTIVE') return i18n.t('Collectif')
  return ''
}

function initialReplies(post: SocialPost) {
  return Math.min(post.replies, post.tone === 'INFO' ? 1 : 2)
}

function shownReplies(post: SocialPost) {
  return expanded.value[post.id] ?? initialReplies(post)
}

function replies(post: SocialPost) {
  return buildSocialReplies(post, shownReplies(post), currentGameLocale())
}

function moreReplies(post: SocialPost) {
  expanded.value = { ...expanded.value, [post.id]: Math.min(post.replies, shownReplies(post) + 4) }
}

function canFocus(post: SocialPost) {
  return Boolean(post.lineId || post.stationId || post.municipalityCode)
}
</script>

<template>
  <section class="fil" :style="{ '--fil-accent': selectedLine?.color ?? '#5fd8e0' }">
    <header class="fil-head">
      <div class="fil-title">
        <span class="fil-logo" aria-hidden="true">@</span>
        <div>
          <strong>{{ i18n.t('Le Fil') }}</strong>
          <small>{{ i18n.t('Ce que disent les voyageurs, les élus et la presse') }}</small>
        </div>
      </div>
      <button type="button" class="fil-close" :aria-label="i18n.t('Fermer')" @click="emit('close')">×</button>
    </header>

    <div class="fil-mood">
      <div class="mood-score" :style="{ '--mood': `${mood}%` }">
        <span class="mood-emoji" aria-hidden="true">{{ moodLabel.emoji }}</span>
        <div>
          <strong>{{ i18n.t(moodLabel.text) }}</strong>
          <small>{{ i18n.t('Humeur') }} {{ mood }}/100 · {{ issueCount }} {{ i18n.t(issueCount > 1 ? 'signalements' : 'signalement') }}</small>
        </div>
      </div>
      <div class="mood-bar" aria-hidden="true"><i /></div>
      <div v-if="feed.trends.value.length" class="fil-trends">
        <span>{{ i18n.t('Tendances') }}</span>
        <em v-for="trend in feed.trends.value" :key="trend" data-i18n-skip>{{ trend }}</em>
      </div>
    </div>

    <div class="fil-filters">
      <div class="fil-tabs" role="tablist">
        <button v-for="item in ([['ALL', 'Tout'], ['ISSUES', 'Problèmes'], ['PRAISE', 'Bravo'], ['OFFICIAL', 'Élus & presse']] as const)" :key="item[0]" type="button" role="tab" :aria-selected="filter === item[0]" :class="{ active: filter === item[0] }" @click="filter = item[0]">
          {{ i18n.t(item[1]) }}
        </button>
      </div>
      <select v-model="selectedLineId" :aria-label="i18n.t('Filtrer par ligne')">
        <option value="ALL">{{ i18n.t('Toutes les lignes') }}</option>
        <option v-for="item in lines" :key="item.id" :value="item.id" data-i18n-skip>{{ item.shortCode }} · {{ item.name }}</option>
      </select>
    </div>

    <TransitionGroup v-if="visiblePosts.length" tag="div" name="fil-post" class="fil-list">
      <article v-for="post in visiblePosts" :key="post.id" class="fil-post" :class="[`tone-${post.tone.toLowerCase()}`, `kind-${post.author.kind.toLowerCase()}`]">
        <div class="post-author">
          <span
            class="post-avatar"
            :style="postLine(post) ? { background: postLine(post)!.color } : { '--hue': post.author.hue }"
          >
            <img v-if="postLine(post)?.customLogoDataUrl" :src="postLine(post)!.customLogoDataUrl" alt="">
            <b v-else data-i18n-skip>{{ post.author.initials }}</b>
          </span>
          <div class="post-who">
            <strong data-i18n-skip>
              {{ post.author.name }}
              <i v-if="post.author.verified" class="verified" :title="i18n.t('Compte certifié')">✓</i>
            </strong>
            <span data-i18n-skip>{{ post.author.handle }} · {{ moment(post) }}</span>
          </div>
          <em v-if="kindLabel(post)" class="post-kind">{{ kindLabel(post) }}</em>
        </div>

        <p class="post-text" data-i18n-skip>{{ post.text }}</p>
        <div v-if="post.hashtags.length" class="post-tags" data-i18n-skip>
          <span v-for="hashtag in post.hashtags" :key="hashtag">{{ hashtag }}</span>
        </div>

        <div v-if="post.hint || canFocus(post)" class="post-hint">
          <div v-if="post.hint" class="hint-text">
            <span aria-hidden="true">💡</span>
            <span data-i18n-skip>{{ post.hint.label }}</span>
          </div>
          <div class="hint-actions">
            <button v-if="canFocus(post)" type="button" @click="emit('focus', post)">{{ i18n.t('Voir sur la carte') }}</button>
            <button v-if="post.hint" type="button" class="primary" @click="emit('manage', post)">{{ i18n.t('Agir') }} →</button>
          </div>
        </div>

        <div class="post-metrics" data-i18n-skip>
          <span>💬 {{ formatGameNumberCompact(post.replies) }}</span>
          <span>🔁 {{ formatGameNumberCompact(post.reposts) }}</span>
          <span>♥ {{ formatGameNumberCompact(post.likes) }}</span>
          <span>👁 {{ formatGameNumberCompact(post.views) }}</span>
        </div>

        <div v-if="shownReplies(post) > 0" class="post-replies">
          <div v-for="reply in replies(post)" :key="reply.id" class="reply">
            <span class="reply-avatar" :style="{ '--hue': reply.author.hue }" data-i18n-skip>{{ reply.author.initials }}</span>
            <div>
              <p data-i18n-skip>
                <strong>{{ reply.author.name }}</strong>
                <small>{{ reply.author.handle }}</small>
                <em v-if="reply.badge">{{ reply.badge }}</em>
              </p>
              <span data-i18n-skip>{{ reply.text }}</span>
            </div>
          </div>
          <button v-if="shownReplies(post) < post.replies" type="button" class="more" @click="moreReplies(post)">
            {{ i18n.t('Voir plus de réponses') }} · {{ formatGameNumberCompact(post.replies - shownReplies(post)) }}
          </button>
        </div>
      </article>
    </TransitionGroup>

    <div v-else class="fil-empty">
      <span aria-hidden="true">🌙</span>
      <strong>{{ i18n.t('Calme plat pour le moment.') }}</strong>
      <small>{{ i18n.t('Les voyageurs réagissent au fil de la journée : heure de pointe, attentes, correspondances, nouvelles lignes… Lancez le temps pour voir le réseau vivre.') }}</small>
    </div>
  </section>
</template>

<style scoped>
.fil {
  display: grid;
  gap: 10px;
  min-width: 0;
  color: rgb(235 246 248 / 94%);
  font-size: 13px;
}

.fil-head {
  position: sticky;
  top: 0;
  z-index: 3;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 14px 14px 12px;
  border-bottom: 1px solid rgb(255 255 255 / 7%);
  background: rgb(8 15 20 / 86%);
  backdrop-filter: blur(18px) saturate(160%);
}

.fil-title { display: flex; align-items: center; gap: 10px; min-width: 0; }
.fil-title > div { display: grid; gap: 1px; min-width: 0; }
.fil-title strong { font-size: 16px; letter-spacing: -.01em; }
.fil-title small { font-size: 11px; opacity: .55; }

.fil-logo {
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  border-radius: 11px;
  background: linear-gradient(160deg, #6fe3ea, #2aa6b3);
  color: #062027;
  font-size: 18px;
  font-weight: 900;
  box-shadow: inset 0 1px 0 rgb(255 255 255 / 45%), 0 6px 16px -6px rgb(95 216 224 / 60%);
}

.fil-close {
  width: 32px;
  height: 32px;
  border: 1px solid rgb(255 255 255 / 10%);
  border-radius: 50%;
  background: rgb(255 255 255 / 5%);
  color: inherit;
  font-size: 18px;
  cursor: pointer;
}

.fil-mood {
  display: grid;
  gap: 8px;
  margin: 0 12px;
  padding: 12px;
  border: 1px solid rgb(255 255 255 / 8%);
  border-radius: 16px;
  background: linear-gradient(160deg, rgb(255 255 255 / 5%), rgb(255 255 255 / 1.5%));
  box-shadow: inset 0 1px 0 rgb(255 255 255 / 6%);
}

.mood-score { display: flex; align-items: center; gap: 10px; }
.mood-emoji { font-size: 26px; line-height: 1; }
.mood-score strong { display: block; font-size: 14px; }
.mood-score small { font-size: 11px; opacity: .55; }

.mood-bar {
  height: 6px;
  border-radius: 999px;
  background: linear-gradient(90deg, #ec6f6f, #e9b45c 45%, #7ee2a8);
  opacity: .9;
  position: relative;
}

.mood-bar i {
  position: absolute;
  top: 50%;
  left: var(--mood, 50%);
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background: #fff;
  box-shadow: 0 0 0 3px rgb(8 15 20 / 90%);
  transform: translate(-50%, -50%);
  transition: left .6s cubic-bezier(.22, 1, .36, 1);
}

.fil-trends { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.fil-trends span { font-size: 10px; font-weight: 800; text-transform: uppercase; letter-spacing: .1em; opacity: .45; }
.fil-trends em { padding: 3px 8px; border-radius: 999px; background: rgb(95 216 224 / 10%); color: #8fe9ee; font-size: 11px; font-style: normal; font-weight: 700; }

.fil-filters { display: grid; gap: 8px; margin: 0 12px; }

.fil-tabs {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 2px;
  padding: 3px;
  border-radius: 999px;
  background: rgb(255 255 255 / 5%);
}

.fil-tabs button {
  min-height: 30px;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: inherit;
  font-size: 11.5px;
  font-weight: 700;
  opacity: .65;
  cursor: pointer;
  white-space: nowrap;
}

.fil-tabs button.active {
  background: rgb(255 255 255 / 14%);
  box-shadow: 0 1px 2px rgb(0 0 0 / 35%), inset 0 1px 0 rgb(255 255 255 / 10%);
  opacity: 1;
}

.fil-filters select {
  height: 34px;
  padding: 0 10px;
  border: 1px solid rgb(255 255 255 / 9%);
  border-radius: 10px;
  background: rgb(17 28 34 / 90%);
  color: inherit;
  font-size: 12px;
}

.fil-list { display: grid; gap: 10px; padding: 0 12px 14px; }

.fil-post {
  display: grid;
  gap: 9px;
  padding: 12px 13px;
  border: 1px solid rgb(255 255 255 / 8%);
  border-radius: 16px;
  background: linear-gradient(180deg, rgb(255 255 255 / 4%), rgb(255 255 255 / 1.5%));
  box-shadow: inset 0 1px 0 rgb(255 255 255 / 5%);
}

.fil-post.tone-warning { border-color: rgb(233 180 92 / 22%); }
.fil-post.tone-danger { border-color: rgb(236 116 116 / 30%); background: linear-gradient(180deg, rgb(236 116 116 / 7%), rgb(255 255 255 / 1.5%)); }
.fil-post.tone-positive { border-color: rgb(126 226 168 / 22%); }

.post-author { display: grid; grid-template-columns: 38px minmax(0, 1fr) auto; align-items: center; gap: 9px; }

.post-avatar {
  display: grid;
  place-items: center;
  width: 38px;
  height: 38px;
  overflow: hidden;
  border-radius: 50%;
  background: hsl(var(--hue, 190) 38% 30%);
  color: #fff;
  font-size: 12px;
  font-weight: 900;
}

.kind-line .post-avatar,
.kind-network .post-avatar { border-radius: 11px; color: #071216; }
.kind-mayor .post-avatar { background: linear-gradient(160deg, #6f8cff, #3e55c9); }
.kind-press .post-avatar { background: linear-gradient(160deg, #f0c25a, #c78a1e); color: #1d1405; }
.kind-collective .post-avatar { background: linear-gradient(160deg, #e48bd0, #a34a91); }
.post-avatar img { width: 100%; height: 100%; object-fit: contain; background: #fff; }

.post-who { display: grid; min-width: 0; }
.post-who strong { display: flex; align-items: center; gap: 4px; font-size: 13px; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.post-who span { font-size: 11px; opacity: .48; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }

.verified {
  display: inline-grid;
  place-items: center;
  width: 14px;
  height: 14px;
  border-radius: 50%;
  background: #5fd8e0;
  color: #071217;
  font-size: 9px;
  font-style: normal;
  font-weight: 950;
}

.post-kind {
  padding: 3px 8px;
  border-radius: 999px;
  background: rgb(255 255 255 / 6%);
  font-size: 10px;
  font-style: normal;
  font-weight: 800;
  opacity: .7;
  white-space: nowrap;
}

.post-text { margin: 0; font-size: 13.5px; line-height: 1.5; color: rgb(240 248 249 / 92%); }

.post-tags { display: flex; flex-wrap: wrap; gap: 6px; }
.post-tags span { color: #79dfe6; font-size: 12px; font-weight: 650; }

.post-hint {
  display: grid;
  gap: 8px;
  padding: 10px;
  border: 1px solid rgb(95 216 224 / 16%);
  border-radius: 12px;
  background: rgb(95 216 224 / 6%);
}

.hint-text { display: flex; gap: 7px; align-items: flex-start; font-size: 12px; line-height: 1.4; }
.hint-actions { display: flex; flex-wrap: wrap; gap: 6px; }

.hint-actions button {
  min-height: 30px;
  padding: 0 12px;
  border: 1px solid rgb(255 255 255 / 12%);
  border-radius: 999px;
  background: rgb(255 255 255 / 6%);
  color: inherit;
  font-size: 11.5px;
  font-weight: 750;
  cursor: pointer;
  transition: background .18s ease, transform .18s ease;
}

.hint-actions button:hover { background: rgb(255 255 255 / 12%); }
.hint-actions button.primary { border-color: transparent; background: #5fd8e0; color: #062027; }
.hint-actions button.primary:hover { background: #82e5eb; }

.post-metrics { display: flex; flex-wrap: wrap; gap: 6px 16px; padding-top: 2px; font-size: 11.5px; opacity: .55; }

.post-replies { display: grid; gap: 6px; padding-left: 10px; border-left: 2px solid rgb(255 255 255 / 7%); }
.reply { display: grid; grid-template-columns: 28px minmax(0, 1fr); gap: 8px; }

.reply-avatar {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border-radius: 50%;
  background: hsl(var(--hue, 190) 30% 26%);
  color: rgb(255 255 255 / 88%);
  font-size: 10px;
  font-weight: 900;
}

.reply p { display: flex; align-items: baseline; flex-wrap: wrap; gap: 5px; margin: 0; }
.reply p strong { font-size: 12px; }
.reply p small { font-size: 11px; opacity: .45; }
.reply p em { padding: 1px 6px; border-radius: 999px; background: rgb(255 255 255 / 6%); font-size: 10px; font-style: normal; opacity: .7; }
.reply > div > span { display: block; margin-top: 2px; font-size: 12.5px; line-height: 1.42; opacity: .82; }

.more {
  justify-self: start;
  min-height: 28px;
  padding: 0 10px;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: #79dfe6;
  font-size: 11.5px;
  font-weight: 700;
  cursor: pointer;
}

.fil-empty {
  display: grid;
  justify-items: center;
  gap: 6px;
  margin: 4px 12px 16px;
  padding: 22px 16px;
  border: 1px dashed rgb(255 255 255 / 12%);
  border-radius: 16px;
  text-align: center;
}

.fil-empty span { font-size: 26px; }
.fil-empty strong { font-size: 14px; }
.fil-empty small { font-size: 12px; line-height: 1.5; opacity: .55; }

.fil-post-enter-active { transition: opacity .35s ease, transform .45s cubic-bezier(.22, 1, .36, 1); }
.fil-post-enter-from { opacity: 0; transform: translateY(-8px) scale(.98); }

@media (prefers-reduced-motion: reduce) {
  .fil-post-enter-active { transition: none; }
  .mood-bar i { transition: none; }
}

@media (max-width: 560px) {
  .post-author { grid-template-columns: 38px 1fr; }
  .post-kind { grid-column: 2; justify-self: start; }
  .fil-tabs button { font-size: 11px; }
}
</style>
