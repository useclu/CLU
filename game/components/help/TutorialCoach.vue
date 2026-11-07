<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useGameHelp } from '../../composables/useGameHelp'
import type { GameManagementPanel } from '../../types/game'

const props = defineProps<{
  selectedTool: GameManagementPanel
  panelOpen: boolean
  lineCount: number
  hasLaunchedLine: boolean
  selectedLine: boolean
  selectedStation: boolean
  bilanOpen: boolean
  day: number
}>()

const emit = defineEmits<{ wiki: [articleId: string] }>()
const help = useGameHelp()

type TutorialStep = {
  chapter: string
  title: string
  instruction: string
  hint: string
  wiki?: string
  complete: () => boolean
}

const steps = computed<TutorialStep[]>(() => {
  const baselineLineCount = help.tutorial.value.baselineLineCount
  const baselineDay = help.tutorial.value.baselineDay
  return [
    { chapter: 'Bienvenue', title: 'Votre partie, vos règles', instruction: 'Le tutoriel utilise votre vraie sauvegarde. Rien n’est simulé et aucune action n’est imposée définitivement.', hint: 'Vous pouvez quitter le tutoriel à n’importe quel moment.', wiki: 'prise-en-main', complete: () => true },
    { chapter: 'Carte', title: 'La carte est votre espace de travail', instruction: 'Zoomez, déplacez-vous et observez les villes, les axes et les stations. La carte reste l’outil principal ; les panneaux servent à décider.', hint: 'Prenez quelques secondes pour lire le territoire.', wiki: 'interface', complete: () => true },
    { chapter: 'Réseau', title: 'Ouvrez le module Réseau', instruction: 'Cliquez sur Réseau dans la barre de gauche. Vos lignes sont listées à gauche, la ligne choisie s’affiche à droite.', hint: 'Ouvrez Réseau pour continuer.', wiki: 'reseau', complete: () => props.panelOpen && props.selectedTool === 'NETWORK' },
    { chapter: 'Construction', title: baselineLineCount === 0 ? 'Créez une première ligne' : 'Choisissez une ligne', instruction: baselineLineCount === 0 ? 'Cliquez sur Créer, choisissez le mode, puis commencez le tracé. Le coût final n’est engagé qu’après validation du projet.' : 'Sélectionnez une ligne existante dans Réseau ou directement sur la carte.', hint: baselineLineCount === 0 ? 'La ligne doit être réellement mise en service.' : 'Sélectionnez une ligne pour continuer.', wiki: 'construction-ligne', complete: () => baselineLineCount === 0 ? props.hasLaunchedLine : props.selectedLine },
    { chapter: 'Construction', title: 'Comprendre le tracé', instruction: 'Assisté suit les corridors pertinents. Libre dessine directement. Vous pouvez réutiliser une station existante pour créer une vraie station partagée.', hint: 'Cette page est informative.', wiki: 'tracage', complete: () => true },
    { chapter: 'Stations', title: 'Inspectez une station', instruction: 'Cliquez sur un arrêt. Une station possède un nom, une fréquentation et peut devenir un point de correspondance.', hint: 'Sélectionnez une station.', wiki: 'stations-correspondances', complete: () => props.selectedStation },
    { chapter: 'Matériel', title: 'Le service dépend du matériel', instruction: 'Ouvrez Matériel. Une fréquence ambitieuse sans assez de véhicules ne peut pas être tenue.', hint: 'Ouvrez Matériel pour continuer.', wiki: 'materiel-roulant', complete: () => props.panelOpen && props.selectedTool === 'FLEET' },
    { chapter: 'Voyageurs', title: 'Regardez les voyageurs', instruction: 'Ouvrez Voyageurs pour voir la demande, l’attente, les correspondances et les lignes qui saturent.', hint: 'Ouvrez Voyageurs.', wiki: 'capacite-saturation', complete: () => props.panelOpen && props.selectedTool === 'PASSENGERS' },
    { chapter: 'PCC', title: 'Ouvrez le PCC', instruction: 'Le poste de commande gère les incidents et la régulation pour maintenir le service quand un problème apparaît.', hint: 'Ouvrez PCC dans la barre de gauche.', wiki: 'reserve-regulation', complete: () => props.panelOpen && props.selectedTool === 'OPERATIONS' },
    { chapter: 'Territoire', title: 'Les communes ne sont pas décoratives', instruction: 'Ouvrez Territoire. Les communes peuvent demander une desserte, négocier et participer à certains projets.', hint: 'Ouvrez Territoire.', wiki: 'communes', complete: () => props.panelOpen && props.selectedTool === 'MUNICIPALITIES' },
    { chapter: 'Finances', title: 'Regardez avant de construire', instruction: 'Ouvrez Finances. Trésorerie, recettes, coûts et dette doivent être lus ensemble. Emprunter finance un projet mais crée des remboursements futurs.', hint: 'Ouvrez Finances.', wiki: 'finances', complete: () => props.panelOpen && props.selectedTool === 'FINANCES' },
    { chapter: 'Suivi', title: 'Lisez ce qui demande une décision', instruction: 'La colonne « Prévenu », à droite de la carte, annonce en direct retards, perturbations et missions. Suivi regroupe tout ce qui attend une réponse.', hint: 'Ouvrez Suivi.', wiki: 'evenements', complete: () => props.panelOpen && props.selectedTool === 'EVENTS' },
    { chapter: 'Objectifs', title: 'Les objectifs sont des repères', instruction: 'Ouvrez Objectifs. Ils donnent des caps et des récompenses, mais vous gardez votre stratégie.', hint: 'Ouvrez Objectifs.', wiki: 'objectifs', complete: () => props.panelOpen && props.selectedTool === 'OBJECTIVES' },
    { chapter: 'Lire la carte', title: 'Calques et recherche', instruction: 'Le bouton calques, à droite, affiche population, besoin de desserte ou saturation. La loupe, en bas à gauche, cherche une ville, une station ou un itinéraire.', hint: 'Cette page est informative.', wiki: 'explorer-reseau', complete: () => true },
    { chapter: 'Temps', title: 'Passez au jour suivant', instruction: 'Quand vous êtes prêt, faites avancer la journée. La demande, les finances, les incidents et le moral évoluent alors ensemble.', hint: `Passez au-delà du Jour ${baselineDay}.`, wiki: 'simulation-jour', complete: () => props.day > baselineDay },
    { chapter: 'Bilan', title: 'Prenez du recul', instruction: 'Ouvrez le Bilan pour comparer les jours et les semaines. Une mauvaise journée n’est pas forcément une mauvaise tendance.', hint: 'Ouvrez le Bilan.', wiki: 'bilan', complete: () => props.bilanOpen },
    { chapter: 'Aide', title: 'Le Wiki reste disponible', instruction: 'Le bouton ? dans les panneaux ouvre directement l’article lié au système affiché. Vous pouvez aussi rechercher un sujet dans le Wiki complet.', hint: 'Cette page est informative.', wiki: 'wiki-aide', complete: () => true },
    { chapter: 'Terminé', title: 'À vous de jouer', instruction: 'Vous connaissez la boucle principale : construire, exploiter, observer, corriger puis faire avancer la métropole.', hint: 'Vous pourrez relancer ce tutoriel depuis le menu de pause.', wiki: 'prise-en-main', complete: () => true },
  ]
})

const index = computed(() => Math.min(help.tutorial.value.stepIndex, steps.value.length - 1))
const step = computed(() => steps.value[index.value])
const completed = computed(() => step.value.complete())
const validated = ref(completed.value)
watch(index, () => { validated.value = step.value.complete() })
watch(completed, value => { if (value) validated.value = true })
const isLast = computed(() => index.value >= steps.value.length - 1)

function next() {
  if (!validated.value) return
  if (isLast.value) help.completeTutorial()
  else help.setTutorialStep(index.value + 1)
}
function previous() { if (index.value > 0) help.setTutorialStep(index.value - 1) }
function skip() { help.skipTutorial() }
</script>

<template>
  <aside class="tutorial-coach" aria-live="polite">
    <header>
      <span class="tc-chapter">{{ step.chapter }}</span>
      <span class="tc-count">{{ index + 1 }} sur {{ steps.length }}</span>
      <div class="header-actions"><button type="button" title="Masquer pour l’instant" aria-label="Masquer pour l’instant" @click="help.pauseTutorial()">–</button><button type="button" title="Quitter le tutoriel" aria-label="Quitter le tutoriel" @click="skip">×</button></div>
    </header>
    <div class="tutorial-progress"><i :style="{ width: `${((index + 1) / steps.length) * 100}%` }" /></div>
    <section>
      <h3>{{ step.title }}</h3>
      <p>{{ step.instruction }}</p>
      <small :class="{ done: validated }">{{ validated ? 'Prêt à continuer' : step.hint }}</small>
    </section>
    <footer>
      <button v-if="step.wiki" type="button" class="wiki" @click="emit('wiki', step.wiki)">En savoir plus</button>
      <span />
      <button type="button" aria-label="Étape précédente" :disabled="index === 0" @click="previous">Précédent</button>
      <button type="button" class="next" :disabled="!validated" @click="next">{{ isLast ? 'Terminer' : 'Suivant' }}</button>
    </footer>
  </aside>
</template>

<style scoped>
.tutorial-coach{position:absolute;z-index:52;right:72px;bottom:16px;width:min(340px,calc(100vw - 32px));border:1px solid var(--cu-accent-line);border-radius:18px;background:var(--cu-panel);-webkit-backdrop-filter:blur(22px);backdrop-filter:blur(22px);box-shadow:var(--cu-shadow),var(--cu-rim);color:var(--cu-text);font-family:var(--cu-font-body);overflow:hidden}
.tutorial-coach header{display:flex;align-items:center;gap:8px;padding:10px 10px 9px 14px}
.tc-chapter{color:var(--cu-accent);font-size:calc(12.5px * var(--cu-s));font-weight:600}
.tc-count{color:var(--cu-text-3);font-size:calc(12px * var(--cu-s));font-variant-numeric:tabular-nums}
.header-actions{display:flex;gap:4px;margin-left:auto}
.tutorial-coach header button{width:28px;height:28px;border:1px solid var(--cu-line);border-radius:8px;background:var(--cu-raised);color:var(--cu-text-2);font:inherit;font-size:15px;line-height:1;cursor:pointer}
.tutorial-progress{height:2px;background:var(--cu-line)}
.tutorial-progress i{display:block;height:100%;background:var(--cu-accent);transition:width .2s ease}
.tutorial-coach section{display:grid;gap:8px;padding:14px 14px 12px}
.tutorial-coach h3{margin:0;font-family:var(--cu-font-display);font-size:calc(18px * var(--cu-s));font-weight:700;line-height:1.15}
.tutorial-coach p{margin:0;color:var(--cu-text-2);font-size:calc(13px * var(--cu-s));line-height:1.45}
.tutorial-coach small{display:block;padding:7px 10px;border-radius:9px;background:var(--cu-raised);color:var(--cu-text-2);font-size:calc(12px * var(--cu-s));line-height:1.35}
.tutorial-coach small.done{background:var(--cu-green-soft);color:var(--cu-green)}
.tutorial-coach footer{display:flex;align-items:center;gap:6px;padding:9px 10px;border-top:1px solid var(--cu-line)}
.tutorial-coach footer span{flex:1}
.tutorial-coach footer button{min-height:32px;padding:0 11px;border:1px solid var(--cu-line-strong);border-radius:9px;background:transparent;color:var(--cu-text);font:inherit;font-size:calc(12.5px * var(--cu-s));font-weight:600;cursor:pointer}
.tutorial-coach footer button:disabled{opacity:.35;cursor:not-allowed}
.tutorial-coach footer .next{border-color:transparent;background:var(--cu-accent);color:var(--cu-accent-ink)}
.tutorial-coach footer .wiki{border-color:transparent;color:var(--cu-accent);padding-left:4px}
@media(max-width:640px){.tutorial-coach{right:8px;bottom:8px;width:calc(100vw - 16px)}}
</style>
