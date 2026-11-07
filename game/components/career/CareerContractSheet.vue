<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import CountryFlag from '../common/CountryFlag.vue'
import CareerSignature from './CareerSignature.vue'
import { getTransportModeDefinition } from '../../config/transportModes'
import { CAREER_OVERDRAFT_GRACE_DAYS, CAREER_PRIME_BY_STARS } from '../../config/career'
import {
  careerBriefSentences,
  careerContractTitle,
  careerCreditCap,
  careerEmployerName,
  careerObjectiveTitle,
  careerPosition,
  careerReputationGain,
  careerReputationLoss,
  careerCivilityLabel,
  careerTerritoryPopulation,
  frA,
  frDe,
} from '../../engine/career'
import { useGameI18n } from '../../composables/useGameI18n'
import type { GameCareerContract, GameCareerIdentity } from '../../types/career'

/**
 * Mode carrière — la feuille de contrat, article par article, à signer.
 * « offer » : proposition à lire et signer. « signed » : contrat en cours.
 */
const props = withDefaults(defineProps<{
  contract: GameCareerContract
  identity: GameCareerIdentity
  gradeTitle: string
  mode?: 'offer' | 'signed'
  signedAt?: string | null
  /** Pendant la signature : l'encre se pose, puis le tampon. */
  signing?: boolean
}>(), { mode: 'offer', signedAt: null, signing: false })

const i18n = useGameI18n()
const stampVisible = ref(props.mode === 'signed')
let stampTimer: ReturnType<typeof setTimeout> | null = null

const signedNow = computed(() => props.mode === 'signed' || props.signing)
const employer = computed(() => careerEmployerName(props.contract))
const position = computed(() => careerPosition(props.contract, props.identity.civility))
const title = computed(() => careerContractTitle(props.contract))
const brief = computed(() => careerBriefSentences(props.contract))
const civility = computed(() => careerCivilityLabel(props.identity.civility))
const fullName = computed(() => `${props.identity.firstName} ${props.identity.lastName}`)
const main = computed(() => props.contract.objectives.filter(item => !item.bonus))
const bonus = computed(() => props.contract.objectives.filter(item => item.bonus))
const modes = computed(() => props.contract.allowedModes.length >= 11 ? ['Tous les modes'] : props.contract.allowedModes.map(mode => getTransportModeDefinition(mode).label))
/** Habitants du périmètre, arrondis au millier : de quoi juger l'ambition des objectifs. */
const population = computed(() => i18n.number(Math.round((props.contract.potential?.population || careerTerritoryPopulation(props.contract.world.estimatedPopulation ?? 0, props.contract.world.radiusKm)) / 1000) * 1000))
const potentialLines = computed(() => (props.contract.potential?.lines ?? []).map(line => `${i18n.t(getTransportModeDefinition(line.mode).label)} ${line.stations} st.`).join(', '))
const economy = computed(() => ({ GENEROUS: 'Favorable', STANDARD: 'Normale', HARD: 'Difficile' })[props.contract.economyProfile])
const events = computed(() => ({ CALM: 'Rares', STANDARD: 'Normaux', FREQUENT: 'Fréquents' })[props.contract.eventFrequency])
const reputationRange = computed(() => `+${careerReputationGain(props.contract, 1, 0)} à +${careerReputationGain(props.contract, 3, 1000)} en cas de réussite`)
const creditCap = computed(() => careerCreditCap(props.contract))
const overdraftDays = CAREER_OVERDRAFT_GRACE_DAYS
const losses = computed(() => ({
  failed: careerReputationLoss(props.contract, 'FAILED'),
  resigned: careerReputationLoss(props.contract, 'RESIGNED'),
  bankrupt: careerReputationLoss(props.contract, 'BANKRUPT'),
}))
const number = computed(() => {
  let hash = 0
  for (const char of props.contract.id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0
  const year = new Date(props.signedAt || props.contract.offeredAt || Date.now()).getFullYear()
  return `CLU-${year}-${hash.toString(36).toUpperCase().padStart(6, '0').slice(-6)}`
})
const madeAt = computed(() => {
  const date = i18n.date(props.signedAt || new Date().toISOString(), { day: 'numeric', month: 'long', year: 'numeric' })
  return `Fait ${frA(props.contract.world.cityName)}, le ${date}`
})
const stampCity = computed(() => props.contract.world.cityName)
const stampId = computed(() => `stamp-${number.value.toLowerCase()}`)
const money = (value: number) => i18n.currency(value, { maximumFractionDigits: 0 })
const compactMoney = (value: number) => i18n.currency(value, { notation: 'compact', maximumFractionDigits: 1 })

/** Le tampon de l'employeur arrive juste après la signature du titulaire. */
function showStamp() {
  if (stampTimer) clearTimeout(stampTimer)
  stampTimer = setTimeout(() => { stampVisible.value = true }, 950)
}
defineExpose({ showStamp })
onBeforeUnmount(() => { if (stampTimer) clearTimeout(stampTimer) })
</script>

<template>
  <article class="sheet" :class="{ 'sheet--signed': signedNow }" :aria-label="`Contrat ${number}`">
    <header class="sheet-head">
      <div class="sheet-employer">
        <strong>{{ employer }}</strong>
        <span>Direction des mobilités</span>
        <span class="sheet-place"><CountryFlag :code="contract.world.countryCode" /><b data-i18n-skip>{{ contract.world.cityName }}</b></span>
      </div>
      <dl class="sheet-ref">
        <div><dt>Contrat n°</dt><dd data-i18n-skip>{{ number }}</dd></div>
        <div><dt>Niveau</dt><dd>{{ contract.tier }}</dd></div>
      </dl>
    </header>

    <div class="sheet-title">
      <h2>Contrat de mission</h2>
      <p class="sheet-position">{{ position }}</p>
      <p class="sheet-mission"><q><span>{{ title }}</span></q></p>
    </div>

    <section class="sheet-parties">
      <h3>Entre les soussignés</h3>
      <dl>
        <div><dt>L’employeur</dt><dd><span>{{ employer }}</span>, <span>direction des mobilités</span></dd></div>
        <div><dt>Le titulaire</dt><dd><template v-if="civility"><span>{{ civility }}</span>{{ ' ' }}</template><span data-i18n-skip>{{ fullName }}</span>, <span>{{ gradeTitle }}</span></dd></div>
      </dl>
    </section>

    <section class="sheet-article">
      <h3><span>Article 1</span>Objet de la mission</h3>
      <p><template v-for="(sentence, index) in brief" :key="index"><span>{{ i18n.typo(sentence) }}</span>{{ index < brief.length - 1 ? ' ' : '' }}</template></p>
    </section>

    <section class="sheet-article">
      <h3><span>Article 2</span>Durée</h3>
      <p><span>La mission dure {{ contract.durationDays }} jours de simulation à compter de la prise de poste.</span>{{ ' ' }}<span>Le bilan est établi à la fin du dernier jour.</span>{{ ' ' }}<span>Le titulaire peut déclarer le contrat terminé plus tôt, dès que les trois objectifs obligatoires sont atteints.</span></p>
    </section>

    <section class="sheet-article">
      <h3><span>Article 3</span>Moyens confiés</h3>
      <dl class="sheet-terms">
        <div><dt>Budget de départ</dt><dd data-i18n-skip>{{ compactMoney(contract.startingCapital) }}</dd></div>
        <div><dt>Emprunts garantis</dt><dd><span data-i18n-skip>{{ compactMoney(creditCap) }}</span> au plus</dd></div>
        <div><dt>Périmètre</dt><dd>{{ contract.world.radiusKm }} km autour {{ frDe(contract.world.cityName) }}</dd></div>
        <div><dt>Population</dt><dd>Environ {{ population }} habitants</dd></div>
        <div><dt>Modes autorisés</dt><dd class="sheet-list"><span v-for="label in modes" :key="label">{{ label }}</span></dd></div>
        <div><dt>Conjoncture</dt><dd>{{ economy }}</dd></div>
        <div><dt>Imprévus</dt><dd>{{ events }}</dd></div>
      </dl>
    </section>

    <section class="sheet-article">
      <h3><span>Article 4</span>Objectifs</h3>
      <p class="sheet-sub">4.1 · Objectifs obligatoires</p>
      <ol class="sheet-goals">
        <li v-for="item in main" :key="item.id">{{ careerObjectiveTitle(item) }}</li>
      </ol>
      <p class="sheet-sub">4.2 · Objectifs bonus</p>
      <ol class="sheet-goals sheet-goals--bonus">
        <li v-for="item in bonus" :key="item.id">{{ careerObjectiveTitle(item) }}</li>
      </ol>
      <template v-if="contract.potential && contract.potential.lines.length">
        <p class="sheet-sub">4.3 · Étude d’opportunité</p>
        <p class="sheet-small"><span>L’objectif de fréquentation s’appuie sur un réseau de référence tracé par nos services dans le budget</span> (<span data-i18n-skip>{{ potentialLines }}</span>)<span>, qui capterait environ</span>&#32;<b data-i18n-skip>{{ i18n.number(contract.potential.passengers) }}</b>&#32;<span>voyageurs par jour.</span></p>
      </template>
    </section>

    <section class="sheet-article">
      <h3><span>Article 5</span>Rémunération</h3>
      <dl class="sheet-terms">
        <div><dt>Salaire de mission</dt><dd data-i18n-skip>{{ money(contract.salary) }}</dd></div>
        <div><dt>Prime de résultat</dt><dd><span>jusqu’à</span> <b data-i18n-skip>{{ money(contract.primeMax) }}</b></dd></div>
        <div><dt>Réputation</dt><dd>{{ reputationRange }}</dd></div>
      </dl>
      <p class="sheet-small">La prime vaut {{ Math.round(CAREER_PRIME_BY_STARS[1] * 100) }} % pour une étoile, {{ Math.round(CAREER_PRIME_BY_STARS[2] * 100) }} % pour deux et 100 % pour trois.</p>
    </section>

    <section class="sheet-article">
      <h3><span>Article 6</span>Échec et résiliation</h3>
      <ul class="sheet-clauses">
        <li>Objectifs manqués à l’échéance&nbsp;: salaire versé, sans prime, réputation −{{ losses.failed }}.</li>
        <li>Résiliation par le titulaire&nbsp;: salaire au prorata des jours travaillés, réputation −{{ losses.resigned }}.</li>
        <li>Faillite du réseau&nbsp;: fin immédiate du contrat, réputation −{{ losses.bankrupt }}. Une trésorerie négative pendant {{ overdraftDays }} jours de suite vaut faillite.</li>
        <li>La dette laissée à la ville à l’échéance (emprunts et découvert) réduit la prime et la réputation gagnées, en proportion du budget confié.</li>
        <li>Trois échecs d’affilée entraînent un licenciement et la perte d’un grade.</li>
        <li>Après des objectifs manqués ou une faillite, le titulaire peut reprendre le contrat depuis le début, deux fois au plus, avec une prime réduite. Abandonner inscrit l’échec au parcours.</li>
        <li>Le temps ne s’arrête pas pendant le contrat&nbsp;: l’horloge tourne dès la prise de poste.</li>
      </ul>
    </section>

    <footer class="sheet-sign">
      <p class="sheet-made">{{ madeAt }}</p>
      <div class="sheet-sign__grid">
        <div class="sheet-sign__block">
          <span class="sheet-sign__who">Pour l’employeur</span>
          <div class="sheet-sign__area">
            <svg class="sheet-stamp" :class="{ visible: stampVisible }" viewBox="0 0 120 120" aria-hidden="true">
              <defs><path :id="`${stampId}-top`" d="M13 60a47 47 0 0 1 94 0" /><path :id="`${stampId}-bottom`" d="M9 60a51 51 0 0 0 102 0" /></defs>
              <circle cx="60" cy="60" r="57" /><circle cx="60" cy="60" r="37" class="sheet-stamp__thin" />
              <text class="sheet-stamp__arc"><textPath :href="`#${stampId}-top`" startOffset="50%" text-anchor="middle">Direction des mobilités</textPath></text>
              <text class="sheet-stamp__arc" data-i18n-skip><textPath :href="`#${stampId}-bottom`" startOffset="50%" text-anchor="middle">{{ stampCity }}</textPath></text>
              <text x="60" y="64" text-anchor="middle" class="sheet-stamp__core">Approuvé</text>
              <path d="M38 73h44" class="sheet-stamp__thin" />
            </svg>
          </div>
          <span class="sheet-sign__name">La direction des mobilités</span>
        </div>
        <div class="sheet-sign__block">
          <span class="sheet-sign__who">Le titulaire</span>
          <div class="sheet-sign__area">
            <span v-if="signedNow" class="sheet-sign__mention">Lu et approuvé</span>
            <CareerSignature v-if="signedNow" class="sheet-sign__ink" :signature="identity.signature" :name="fullName" :animate="signing" />
            <span v-else class="sheet-sign__placeholder">Signature</span>
          </div>
          <span class="sheet-sign__name" data-i18n-skip>{{ fullName }}</span>
        </div>
      </div>
    </footer>
  </article>
</template>

<style scoped>
/* La feuille reste claire dans les deux thèmes : c'est un document. */
.sheet{--paper:#fbfcfd;--ink:#16222a;--ink-2:#45545e;--ink-3:#77858e;--rule:#dfe5e9;--seal:#8a2c4f;--pen:#1d3f8f;position:relative;width:min(780px,100%);margin:0 auto;padding:46px 56px 40px;border-radius:6px;background:var(--paper);color:var(--ink);box-shadow:0 1px 0 #fff inset,0 24px 60px -24px rgb(0 0 0 / 55%),0 2px 8px rgb(0 0 0 / 18%);font-family:"Iowan Old Style","Palatino Linotype",Palatino,"Book Antiqua",Georgia,serif;font-size:calc(15px * var(--cu-s));line-height:1.62}
.sheet h2,.sheet h3,.sheet p,.sheet dl,.sheet ol,.sheet ul{margin:0}
.sheet-head{display:flex;justify-content:space-between;gap:20px;padding-bottom:18px;border-bottom:1px solid var(--rule)}
.sheet-employer{display:grid;gap:1px}
.sheet-employer strong{font-size:calc(17px * var(--cu-s));font-weight:700}
.sheet-employer>span{color:var(--ink-2);font-size:calc(13.5px * var(--cu-s))}
.sheet-place{display:inline-flex;align-items:center;gap:8px;margin-top:4px}
.sheet-place b{font-weight:600;color:var(--ink)}
.sheet-place :deep(.country-flag){width:20px;height:14px;box-shadow:0 0 0 1px rgb(0 0 0 / 14%)}
.sheet-ref{display:grid;gap:2px;text-align:right;font-family:var(--cu-font-body);font-size:calc(12.5px * var(--cu-s));color:var(--ink-2)}
.sheet-ref div{display:flex;justify-content:flex-end;gap:8px}
.sheet-ref dd{margin:0;color:var(--ink);font-family:var(--cu-font-display);font-weight:700;font-variant-numeric:tabular-nums;letter-spacing:.02em}
.sheet-title{display:grid;justify-items:center;gap:4px;padding:30px 0 26px;text-align:center}
.sheet-title h2{font-size:calc(31px * var(--cu-s));font-weight:600;letter-spacing:.01em;line-height:1.1}
.sheet-position{font-size:calc(17px * var(--cu-s));color:var(--ink)}
.sheet-mission{color:var(--ink-2);font-style:italic}
.sheet-parties{display:grid;gap:10px;padding:16px 0 20px;border-top:1px solid var(--rule);border-bottom:1px solid var(--rule)}
.sheet h3{display:flex;align-items:baseline;gap:12px;font-size:calc(15.5px * var(--cu-s));font-weight:700}
.sheet h3>span{flex:none;min-width:74px;color:var(--ink-3);font-family:var(--cu-font-display);font-size:calc(13px * var(--cu-s));font-weight:500;letter-spacing:.04em}
.sheet-parties dl{display:grid;gap:4px}
.sheet-parties dl div,.sheet-terms div{display:grid;grid-template-columns:170px minmax(0,1fr);gap:14px;align-items:baseline}
.sheet dt{color:var(--ink-3);font-family:var(--cu-font-body);font-size:calc(13px * var(--cu-s))}
.sheet dd{margin:0}
.sheet-article{display:grid;gap:10px;padding:20px 0 0}
.sheet-article>p,.sheet-article>dl,.sheet-article>ol,.sheet-article>ul,.sheet-sub,.sheet-small{margin-left:86px}
.sheet-sub{color:var(--ink-2);font-family:var(--cu-font-body);font-size:calc(13px * var(--cu-s));font-weight:600}
.sheet-goals{display:grid;gap:3px;padding-left:22px}
.sheet-goals li::marker{color:var(--ink-3);font-family:var(--cu-font-display)}
.sheet-goals--bonus li::marker{content:'★  ';color:#b5850d}
.sheet-terms{display:grid;gap:4px}
.sheet-list span+span::before{content:', '}
.sheet-small{color:var(--ink-2);font-size:calc(13.5px * var(--cu-s))}
.sheet-clauses{display:grid;gap:4px;padding-left:18px;color:var(--ink-2)}
.sheet-sign{display:grid;gap:18px;margin-top:30px;padding-top:22px;border-top:1px solid var(--rule)}
.sheet-made{font-style:italic;color:var(--ink-2)}
.sheet-sign__grid{display:grid;grid-template-columns:1fr 1fr;gap:28px}
.sheet-sign__block{display:grid;gap:6px}
.sheet-sign__who{color:var(--ink-3);font-family:var(--cu-font-body);font-size:calc(13px * var(--cu-s))}
.sheet-sign__area{position:relative;height:120px;border-bottom:1px solid #b9c3c9}
.sheet-sign__name{font-size:calc(14px * var(--cu-s));color:var(--ink-2)}
.sheet-sign__placeholder{position:absolute;left:0;bottom:8px;color:#b7c1c7;font-style:italic}
.sheet-sign__mention{position:absolute;left:0;top:0;color:var(--pen);font-family:"Snell Roundhand","Segoe Script","Brush Script MT","Apple Chancery",cursive;font-size:calc(16px * var(--cu-s));font-style:italic}
.sheet-sign__ink{position:absolute;inset:18px 0 4px;--ink:var(--pen)}
.sheet-stamp{position:absolute;left:12px;top:0;width:112px;height:112px;opacity:0;transform:rotate(-11deg) scale(1.35);transform-origin:center;transition:opacity .22s ease,transform .32s cubic-bezier(.2,1.6,.4,1);fill:none;stroke:var(--seal);stroke-width:2.2}
.sheet-stamp.visible{opacity:.82;transform:rotate(-11deg) scale(1)}
.sheet-stamp text{fill:var(--seal);stroke:none;font-family:var(--cu-font-display);font-weight:700;text-transform:uppercase}
.sheet-stamp__arc{font-size:8.6px;letter-spacing:.07em}
.sheet-stamp__core{font-size:11px;letter-spacing:.1em}
.sheet-stamp .sheet-stamp__thin{stroke-width:1.2}
@media(max-width:720px){
  .sheet{padding:28px 20px 26px;font-size:calc(14.5px * var(--cu-s))}
  .sheet-head{flex-direction:column}
  .sheet-ref{text-align:left}.sheet-ref div{justify-content:flex-start}
  .sheet-article>p,.sheet-article>dl,.sheet-article>ol,.sheet-article>ul,.sheet-sub,.sheet-small{margin-left:0}
  .sheet-parties dl div,.sheet-terms div{grid-template-columns:1fr;gap:0}
  .sheet-sign__grid{grid-template-columns:1fr;gap:18px}
}
@media(prefers-reduced-motion:reduce){.sheet-stamp{transition:none}}
q{quotes:'“' '”'}
:lang(fr) q{quotes:'« ' ' »'}
:lang(de) q{quotes:'„' '“'}
:lang(pl) q{quotes:'„' '”'}
:lang(nl) q,:lang(es) q,:lang(it) q,:lang(pt) q{quotes:'“' '”'}
</style>
