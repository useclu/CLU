<script setup lang="ts">
import { computed, ref } from 'vue'
import CountryFlag from '../common/CountryFlag.vue'
import { CAREER_THEME_TITLES, CAREER_TIERS } from '../../config/career'
import { careerApplicationCities, careerApplicationOutlook, careerApplicationThemes, careerGradeTitle, careerTerritoryPopulation } from '../../engine/career'
import { useGameCareer } from '../../composables/useGameCareer'
import { useGameAudio } from '../../composables/useGameAudio'
import { useGameI18n } from '../../composables/useGameI18n'
import type { GameCareerCity, GameCareerThemeId, GameCareerTier } from '../../types/career'

/**
 * Mode carrière — proposer ses services à la ville de son choix. La ville
 * répond selon sa taille, ses besoins du moment et votre parcours.
 */
const emit = defineEmits<{ openOffer: [id: string] }>()
const career = useGameCareer()
const audio = useGameAudio()
const i18n = useGameI18n()

const query = ref('')
const tierFilter = ref<GameCareerTier | 0>(0)
const selectedId = ref<string | null>(null)
const theme = ref<GameCareerThemeId | ''>('')
const busy = ref(false)
const error = ref<string | null>(null)

const profile = computed(() => career.profile.value!)
const standing = computed(() => career.standing.value!)
const normalized = (value: string) => value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLocaleLowerCase()
const cities = computed(() => {
  const search = normalized(query.value.trim())
  return careerApplicationCities().filter(city => (!tierFilter.value || city.tier === tierFilter.value) && (!search || normalized(`${city.cityName} ${city.countryName}`).includes(search)))
})
const selected = computed<GameCareerCity | null>(() => careerApplicationCities().find(city => city.id === selectedId.value) ?? null)
const themes = computed(() => selected.value ? careerApplicationThemes(selected.value) : [])
const sentThisRound = computed(() => career.applications.value.filter(item => item.round === profile.value.offerRound))
const answer = computed(() => selected.value ? sentThisRound.value.find(item => item.cityId === selected.value!.id) ?? null : null)
const outlook = computed(() => selected.value ? careerApplicationOutlook(profile.value, selected.value) : null)
const blocker = computed(() => {
  if (profile.value.active) return 'Terminez votre contrat en cours avant de postuler ailleurs.'
  if (profile.value.applicationsLeft <= 0) return 'Vos deux candidatures sont parties. De nouvelles seront possibles après votre prochain contrat.'
  return null
})

const outlookText = computed(() => {
  switch (outlook.value) {
    case 'OUT_OF_REACH': return 'Ce réseau est trop grand pour votre expérience : la ville refusera votre candidature.'
    case 'TRIAL': return 'Un cran au-dessus de votre grade : la ville peut proposer un poste à l’essai, un peu moins payé. C’est rare.'
    case 'LOWER_PAY': return 'Plus petite que votre niveau : la ville accepte volontiers, mais le salaire suit la taille de son réseau.'
    case 'MATCH': return 'À votre niveau : la ville décidera selon ses besoins du moment et votre parcours.'
    default: return ''
  }
})

function select(city: GameCareerCity) {
  audio.playUi('CLICK')
  error.value = null
  selectedId.value = city.id
  theme.value = ''
}

async function send() {
  const city = selected.value
  if (!city || blocker.value || answer.value || busy.value) return
  busy.value = true
  error.value = null
  audio.playUi('CLICK')
  try {
    // La ville étudie le dossier quelques instants.
    await new Promise(resolve => setTimeout(resolve, 1200))
    const outcome = career.apply(city.id, theme.value || null)
    audio.playUi(outcome.application.accepted ? 'CONFIRM' : 'ERROR')
  }
  catch (cause) {
    audio.playUi('ERROR')
    error.value = cause instanceof Error ? cause.message : 'Candidature impossible.'
  }
  finally { busy.value = false }
}

const population = (city: GameCareerCity) => i18n.number(careerTerritoryPopulation(city.population, CAREER_TIERS[city.tier].radiusKm), { notation: 'compact', maximumFractionDigits: 1 })
const answerLines = computed(() => career.notifications.value.find(item => item.id === `application:${answer.value?.id}`)?.lines ?? [])
</script>

<template>
  <div class="apply">
    <header class="apply-head">
      <h3>Proposer mes services</h3>
      <p>Écrivez à la ville de votre choix. Elle répond selon la taille de son réseau, ses projets du moment et votre parcours. <strong>{{ profile.applicationsLeft }} {{ profile.applicationsLeft > 1 ? 'candidatures possibles' : 'candidature possible' }}</strong> avant votre prochain contrat.</p>
    </header>

    <div class="apply-grid">
      <div class="apply-list">
        <input v-model="query" type="search" class="cu-input" :placeholder="i18n.t('Chercher une ville ou un pays')" :aria-label="i18n.t('Chercher une ville ou un pays')">
        <div class="apply-tiers" role="group" aria-label="Taille du réseau">
          <button type="button" :aria-pressed="tierFilter === 0" @click="tierFilter = 0">Toutes</button>
          <button v-for="tier in [1, 2, 3, 4, 5, 6] as const" :key="tier" type="button" :aria-pressed="tierFilter === tier" @click="tierFilter = tier">{{ tier }}</button>
        </div>
        <ul>
          <li v-for="city in cities" :key="city.id">
            <button type="button" class="apply-city" :aria-current="selectedId === city.id" @click="select(city)">
              <CountryFlag :code="city.countryCode" />
              <span class="apply-city__name" data-i18n-skip>{{ city.cityName }}</span>
              <span class="apply-city__tier" :class="`is-${careerApplicationOutlook(profile, city).toLowerCase()}`">{{ city.tier }}</span>
            </button>
          </li>
        </ul>
      </div>

      <div class="apply-detail">
        <template v-if="selected">
          <h4><CountryFlag :code="selected.countryCode" /><span data-i18n-skip>{{ selected.cityName }}</span></h4>
          <dl>
            <div><dt>Pays</dt><dd data-i18n-skip>{{ selected.countryName }}</dd></div>
            <div><dt>Habitants du périmètre</dt><dd data-i18n-skip>{{ population(selected) }}</dd></div>
            <div><dt>Taille du réseau</dt><dd>Niveau {{ selected.tier }}</dd></div>
            <div><dt>Grade attendu</dt><dd>{{ careerGradeTitle(Math.max(0, selected.tier - 1), profile.identity.civility) }}</dd></div>
          </dl>
          <p class="cu-note" :class="{ 'cu-note--warn': outlook === 'OUT_OF_REACH' || outlook === 'TRIAL' }">{{ outlookText }}</p>

          <template v-if="answer">
            <div class="apply-answer" :class="answer.accepted ? 'good' : 'bad'">
              <strong>{{ answer.accepted ? 'Candidature acceptée' : 'Candidature refusée' }}</strong>
              <p v-for="(line, index) in answerLines" :key="index">{{ line }}</p>
              <button v-if="answer.contractId && career.offers.value.some(offer => offer.id === answer!.contractId)" type="button" class="cu-btn cu-btn--sm cu-btn--primary" @click="emit('openOffer', answer.contractId!)">Voir la proposition</button>
            </div>
          </template>
          <template v-else>
            <label class="cu-field">
              <span>Mission proposée</span>
              <select v-model="theme" class="cu-input">
                <option value="">Laisser la ville choisir</option>
                <option v-for="item in themes" :key="item" :value="item">{{ CAREER_THEME_TITLES[item] }}</option>
              </select>
            </label>
            <p v-if="blocker" class="cu-note">{{ blocker }}</p>
            <p v-if="error" class="cu-note cu-note--danger" role="alert">{{ error }}</p>
            <div class="apply-actions">
              <button type="button" class="cu-btn cu-btn--primary cu-btn--lg" :disabled="Boolean(blocker) || busy" @click="send">{{ busy ? 'La ville étudie votre dossier…' : 'Envoyer ma candidature' }}</button>
            </div>
          </template>
        </template>
        <p v-else class="cu-empty">Choisissez une ville dans la liste. Votre grade actuel&nbsp;: {{ standing.title }}, contrats de niveau {{ standing.maxTier }}.</p>
      </div>
    </div>

    <section v-if="sentThisRound.length" class="apply-sent">
      <h4>Candidatures envoyées</h4>
      <ul>
        <li v-for="item in sentThisRound" :key="item.id" :class="item.accepted ? 'good' : 'bad'">
          <CountryFlag :code="item.countryCode" /><span data-i18n-skip>{{ item.cityName }}</span>
          <b>{{ item.accepted ? 'Acceptée' : 'Refusée' }}</b>
        </li>
      </ul>
    </section>
  </div>
</template>

<style scoped>
.apply{display:grid;align-content:start;gap:16px}
.apply-head{display:grid;gap:4px}
.apply-head h3{margin:0;font-family:var(--cu-font-display);font-size:calc(28px * var(--cu-s));font-weight:700;line-height:1.05}
.apply-head p{margin:0;color:var(--cu-text-2);max-width:70ch;line-height:1.45}
.apply-head strong{color:var(--cu-text)}
.apply-grid{display:grid;grid-template-columns:minmax(220px,280px) minmax(0,1fr);gap:16px;align-items:start}
.apply-list{display:grid;gap:8px;min-width:0}
.apply-tiers{display:flex;gap:3px;overflow-x:auto;scrollbar-width:none}
.apply-tiers button{flex:0 0 auto;min-width:28px;padding:4px 8px;border:1px solid var(--cu-line);border-radius:99px;background:transparent;color:var(--cu-text-2);font:inherit;font-size:calc(12.5px * var(--cu-s));cursor:pointer}
.apply-tiers button[aria-pressed='true']{background:var(--cu-amber);border-color:var(--cu-amber);color:#1d1503;font-weight:600}
.apply-list ul{list-style:none;margin:0;padding:0;max-height:min(420px,48vh);overflow:auto;display:grid;gap:2px;scrollbar-width:thin}
.apply-city{width:100%;display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:10px;padding:8px 10px;border:0;border-radius:var(--cu-r-s, 8px);background:transparent;color:var(--cu-text);font:inherit;text-align:left;cursor:pointer}
.apply-city:hover,.apply-city[aria-current='true']{background:var(--cu-raised-2)}
.apply-city :deep(.country-flag){width:20px;height:14px}
.apply-city__name{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.apply-city__tier{width:24px;height:24px;display:grid;place-items:center;border-radius:7px;background:var(--cu-raised-2);font-weight:700;font-size:calc(12.5px * var(--cu-s))}
.apply-city__tier.is-out_of_reach{opacity:.45}
.apply-city__tier.is-match{background:var(--cu-amber);color:#1d1503}
.apply-detail{display:grid;align-content:start;gap:12px;padding:16px;border-radius:var(--cu-r-l);background:var(--cu-raised);min-width:0}
.apply-detail h4{display:flex;align-items:center;gap:10px;margin:0;font-family:var(--cu-font-display);font-size:calc(26px * var(--cu-s));font-weight:700}
.apply-detail h4 :deep(.country-flag){width:26px;height:18px}
.apply-detail dl{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:0}
.apply-detail dl div{display:grid;gap:2px;padding:8px 10px;border-radius:var(--cu-r-m);background:var(--cu-panel-solid)}
.apply-detail dt{color:var(--cu-text-3);font-size:calc(12px * var(--cu-s))}
.apply-detail dd{margin:0;font-weight:600}
.apply-actions{display:flex;justify-content:flex-end}
.apply-answer{display:grid;gap:6px;justify-items:start;padding:12px 14px;border-radius:var(--cu-r-m);background:var(--cu-panel-solid)}
.apply-answer.good{box-shadow:inset 3px 0 0 var(--cu-green)}
.apply-answer.bad{box-shadow:inset 3px 0 0 var(--cu-rose)}
.apply-answer p{margin:0;color:var(--cu-text-2);font-size:calc(13.5px * var(--cu-s))}
.apply-sent{display:grid;gap:8px}
.apply-sent h4{margin:0;font-size:calc(15px * var(--cu-s))}
.apply-sent ul{list-style:none;margin:0;padding:0;display:flex;flex-wrap:wrap;gap:8px}
.apply-sent li{display:inline-flex;align-items:center;gap:8px;padding:6px 12px;border-radius:99px;background:var(--cu-raised)}
.apply-sent li :deep(.country-flag){width:18px;height:12px}
.apply-sent li.good b{color:var(--cu-green)}
.apply-sent li.bad b{color:var(--cu-rose)}
@media(max-width:820px){.apply-grid{grid-template-columns:1fr}.apply-list ul{max-height:260px}}
</style>
