<script setup lang="ts">
import { storeToRefs } from 'pinia'
import { useConfirm } from 'primevue/useconfirm'
import { useI18n } from 'vue-i18n'
import useVersion from '~/composables/useVersion'
import metroModeIcon from '~/assets/svg/modes/metro.svg'
import rerModeIcon from '~/assets/svg/modes/rer.svg'
import transilienModeIcon from '~/assets/svg/modes/train.svg'
import tramModeIcon from '~/assets/svg/modes/tram.svg'
import tramTrainModeIcon from '~/assets/svg/modes/tram_train.png'
import busModeIcon from '~/assets/svg/modes/bus.svg'
import valModeIcon from '~/assets/svg/modes/val.png'
import cableModeIcon from '~/assets/svg/modes/cable.svg'
import funicularModeIcon from '~/assets/svg/services/funicular.svg'
import cdgValLineIcon from '~/assets/svg/services/cdgval.svg'
import orlyValLineIcon from '~/assets/svg/services/orlyval.svg'

import busSourceManifest from '~/data/presets/bus/sources.json'
import { METRO_LINES, RER_LINES, TRAM_LINES, TRANSILIEN_LINES, TRAMTRAIN_LINES, VAL_LINES, CABLE_LINES, FUNICULAR_LINES, BUS_SERVICE_PRESETS, BUS_PROJECT_PRESETS } from '~/data/lines'
import { getPreset } from '~/data/presets'
import { useProject } from '~/stores/useProject'
import {
  modeToDotsColorPolicy,
  modeToLineStyle,
  modeToLineThickness,
  modeToTerminusFramePolicy,
} from '~/utils/properties'

function valLineIcon(index: string) {
  return index === 'cdgval' ? cdgValLineIcon : orlyValLineIcon
}

function hasFullPreset(mode: Mode, index: LineIndex) {
  return getPreset(mode, index) !== null
}


const visible = defineModel<boolean>('visible')

const { line, version, presetBased } = storeToRefs(useProject())
const { applicationVersion } = useVersion()
const confirm = useConfirm()
const { t } = useI18n()
// Seul Tram-train reste proposé en plus des modes historiques.
// Les modes Bus, Câble, VAL et Funiculaire restent disponibles ailleurs,
// mais n'ont pas encore de plans complets prêts à l'emploi dans cette fenêtre.
// Les indices historiques restent dans les données pour les projets existants.
// Dans « Utiliser un préréglage », les lignes 4/11/12/13 appartiennent
// exclusivement à Tram-train (affichées TT4/TT11/TT12/TT13).
const tramTrainOnlyIndices = new Set(['4', '11', '12', '13'])
const tramPresets = TRAM_LINES.filter(
  item => !tramTrainOnlyIndices.has(item.value.$builtinLineIndex.index),
)
// Une seule bibliothèque Bus : ni séparation service/projet, ni fiches textuelles.
const busPresets = [...BUS_SERVICE_PRESETS, ...BUS_PROJECT_PRESETS]

function busInfo(key: string) {
  return busSourceManifest.lines.find(row => row.key === key)
}

// La disponibilité dépend du plan réellement chargeable, pas d'un compteur
// rédigé dans un manifeste : EVE n'était pas considéré comme complet.
function busIsAvailable(key: string) {
  return getPreset('BUS', {
    mode: 'BUS',
    $builtinLineIndex: { index: key },
  }) !== null
}

function loadFullPreset(preset: Project) {
  const isBlankBusTemplate = preset.line.mode === 'BUS'
    && !!preset.line.index
    && ('$builtinLineIndex' in preset.line.index)
    && busInfo(preset.line.index.$builtinLineIndex.index)?.status === 'unverified'
  confirm.require({
    header: isBlankBusTemplate ? 'Créer un plan Bus à compléter' : t('ui.dialogs.use_full_preset.header'),
    message: isBlankBusTemplate
      ? 'Aucun tracé officiel complet n’est publié pour ce projet. Charger un plan vierge avec son indice, sans inventer de stations ni de correspondances ?'
      : t('ui.dialogs.use_full_preset.message'),
    acceptProps: {
      label: t('ui.dialogs.use_full_preset.accept'),
      severity: 'warn',
    },
    rejectProps: {
      label: t('ui.dialogs.use_full_preset.reject'),
      severity: 'secondary',
      text: true,
    },
    accept: () => {
      presetBased.value = !isBlankBusTemplate
      version.value = applicationVersion
      line.value.mode = preset.line.mode
      line.value.index = preset.line.index
      line.value.color = preset.line.color
      line.value.lineThickness = preset.line.lineThickness
      line.value.lineStyle = preset.line.lineStyle
      line.value.dotsColorPolicy = preset.line.dotsColorPolicy
      line.value.fullyAccessible = preset.line.fullyAccessible
      line.value.mapSize = preset.line.mapSize
      line.value.topology = preset.line.topology
      // Les quatre plans locaux doivent garder leurs propriétés exportées
      // (style, annotations, noms des terminus, etc.), pas seulement la couleur.
      if (isBlankBusTemplate || ['VAL', 'CABLE', 'FUNICULAR'].includes(preset.line.mode)
        || (preset.line.mode === 'TRAIN' && '$builtinLineIndex' in preset.line.index
          && ['H', 'J', 'S'].includes(preset.line.index.$builtinLineIndex.index))) {
        Object.assign(line.value, structuredClone(preset.line))
      }
      visible.value = false
      // Signal uniquement après confirmation de remplacement du plan.
      // L'éditeur remet alors la vue au début de la nouvelle feuille,
      // sans modifier sa géométrie ni son niveau de zoom.
      if (import.meta.client) {
        window.dispatchEvent(new Event('clu-editor:preset-loaded'))
      }
    },
  })
}

function loadPreset(_mode: Mode, _index: LineIndex, _color?: string) {
  const preset = getPreset(_mode, _index)

  if (preset !== null) {
    loadFullPreset(preset)
  } else {
    line.value.mode = _mode
    line.value.index = _index
    if (_color) line.value.color = _color
    line.value.lineThickness = modeToLineThickness(_mode)
    line.value.lineStyle = modeToLineStyle(_mode)
    line.value.dotsColorPolicy = modeToDotsColorPolicy(_mode)
    line.value.frameTerminusNames = modeToTerminusFramePolicy(_mode)
  }
}
</script>

<template>
  <Dialog
    v-model:visible="visible"
    modal
    :draggable="false"
    :style="{ width: 'min(1050px, 96vw)' }"
    :pt="{
      root: { class: 'preset-dialog' },
      header: { class: 'preset-dialog-header' },
      content: { class: 'preset-dialog-content' },
      footer: { class: 'preset-dialog-footer' },
    }"
  >
    <template #header>
      <div class="dialog-heading">
        <div class="dialog-icon">
          <i class="i-tabler-blocks" />
        </div>

        <div class="dialog-heading-text">
          <div class="dialog-title">
            {{ $t('ui.dialogs.use_preset.header') }}
          </div>

          <div class="dialog-subtitle">
            {{ $t('ui.dialogs.use_preset.summary') }}
          </div>
        </div>
      </div>
    </template>

    <div class="preset-scroll">
      <div class="preset-notice">
        <div class="preset-notice-icon">
          <i class="i-tabler-info-circle" />
        </div>

        <div class="preset-notice-text">
          {{ $t('ui.dialogs.use_preset.full_presets_notice') }}
        </div>
      </div>

      <section class="mode-card">
        <div class="mode-card-header">
          <div class="mode-card-heading">
            <div class="mode-icon">
              <img :src="metroModeIcon" alt="" class="mode-icon-image mode-icon-image-svg" />
            </div>

            <div>
              <div class="mode-name">
                {{ $t('data.mode.metro') }}
              </div>

              <div class="mode-description">
                {{ $t('ui.dialogs.use_preset.metro_description') }}
              </div>
            </div>
          </div>

          <div class="mode-count">
            {{ METRO_LINES.length }}
          </div>
        </div>

        <div class="btn-group">
          <Button
            v-for="metro in METRO_LINES"
            :key="metro.label"
            text
            severity="secondary"
            class="preset-button"
            @click="loadPreset('METRO', metro.value, metro.color)"
          >
            <div class="preset-index">
              <LineIndex
                mode="METRO"
                :index="metro.value"
              />

              <span
                v-if="hasFullPreset('METRO', metro.value)"
                class="preset-badge"
                :title="$t('ui.dialogs.use_preset.full_available')"
              />
            </div>
          </Button>
        </div>
      </section>

      <section class="mode-card">
        <div class="mode-card-header">
          <div class="mode-card-heading">
            <div class="mode-icon">
              <img :src="rerModeIcon" alt="" class="mode-icon-image mode-icon-image-svg" />
            </div>

            <div>
              <div class="mode-name">
                {{ $t('data.mode.rer') }}
              </div>

              <div class="mode-description">
                {{ $t('ui.dialogs.use_preset.rer_description') }}
              </div>
            </div>
          </div>

          <div class="mode-count">
            {{ RER_LINES.length }}
          </div>
        </div>

        <div class="btn-group">
          <Button
            v-for="rer in RER_LINES"
            :key="rer.label"
            text
            severity="secondary"
            class="preset-button"
            @click="loadPreset('RER', rer.value, rer.color)"
          >
            <div class="preset-index">
              <LineIndex
                mode="RER"
                :index="rer.value"
              />

              <span
                v-if="hasFullPreset('RER', rer.value)"
                class="preset-badge"
                :title="$t('ui.dialogs.use_preset.full_available')"
              />
            </div>
          </Button>
        </div>
      </section>

      <section class="mode-card">
        <div class="mode-card-header">
          <div class="mode-card-heading">
            <div class="mode-icon">
              <img :src="transilienModeIcon" alt="" class="mode-icon-image mode-icon-image-svg" />
            </div>

            <div>
              <div class="mode-name">
                {{ $t('data.mode.transilien') }}
              </div>

              <div class="mode-description">
                {{ $t('ui.dialogs.use_preset.train_description') }}
              </div>
            </div>
          </div>

          <div class="mode-count">
            {{ TRANSILIEN_LINES.length }}
          </div>
        </div>

        <div class="btn-group">
          <Button
            v-for="transilien in TRANSILIEN_LINES"
            :key="transilien.label"
            text
            severity="secondary"
            class="preset-button"
            @click="loadPreset('TRAIN', transilien.value, transilien.color)"
          >
            <div class="preset-index">
              <LineIndex
                mode="TRAIN"
                :index="transilien.value"
              />

              <span
                v-if="hasFullPreset('TRAIN', transilien.value)"
                class="preset-badge"
                :title="$t('ui.dialogs.use_preset.full_available')"
              />
            </div>
          </Button>
        </div>
      </section>

      <section class="mode-card">
        <div class="mode-card-header">
          <div class="mode-card-heading">
            <div class="mode-icon">
              <img :src="tramModeIcon" alt="" class="mode-icon-image mode-icon-image-svg" />
            </div>

            <div>
              <div class="mode-name">
                {{ $t('data.mode.tram') }}
              </div>

              <div class="mode-description">
                {{ $t('ui.dialogs.use_preset.tram_description') }}
              </div>
            </div>
          </div>

          <div class="mode-count">
            {{ tramPresets.length }}
          </div>
        </div>

        <div class="btn-group">
          <Button
            v-for="tram in tramPresets"
            :key="tram.label"
            text
            severity="secondary"
            class="preset-button"
            @click="loadPreset('TRAM', tram.value, tram.color)"
          >
            <div class="preset-index">
              <LineIndex
                mode="TRAM"
                :index="tram.value"
              />

              <span
                v-if="hasFullPreset('TRAM', tram.value)"
                class="preset-badge"
                :title="$t('ui.dialogs.use_preset.full_available')"
              />
            </div>
          </Button>
        </div>
      </section>

      <section class="mode-card">
        <div class="mode-card-header">
          <div class="mode-card-heading">
            <div class="mode-icon">
              <img :src="tramTrainModeIcon" alt="" class="mode-icon-image" />
            </div>

            <div>
              <div class="mode-name">
                {{ $t('data.mode.tram_train') }}
              </div>

              <div class="mode-description">
                {{ $t('ui.dialogs.use_preset.tramtrain_description') }}
              </div>
            </div>
          </div>

          <div class="mode-count">
            {{ TRAMTRAIN_LINES.length }}
          </div>
        </div>

        <div class="btn-group">
          <Button
            v-for="tramtrain in TRAMTRAIN_LINES"
            :key="tramtrain.label"
            text
            severity="secondary"
            class="preset-button"
            @click="loadPreset('TRAM_TRAIN', tramtrain.value, tramtrain.color)"
          >
            <div class="preset-index">
              <LineIndex
                mode="TRAM_TRAIN"
                :index="tramtrain.value"
              />

              <span
                v-if="hasFullPreset('TRAM_TRAIN', tramtrain.value)"
                class="preset-badge"
                :title="$t('ui.dialogs.use_preset.full_available')"
              />
            </div>
          </Button>
        </div>
      </section>

      <!-- Ces trois rubriques chargent les JSON préparés localement.
           Les boutons restent inactifs tant que les fichiers ne sont pas fournis. -->
      <section class="mode-card">
        <div class="mode-card-header">
          <div class="mode-card-heading">
            <div class="mode-icon">
              <img :src="valModeIcon" alt="" class="mode-icon-image" />
            </div>
            <div>
              <div class="mode-name">VAL</div>
              <div class="mode-description">Sélectionnez une ligne de VAL.</div>
            </div>
          </div>
          <div class="mode-count">{{ VAL_LINES.length }}</div>
        </div>
        <div class="btn-group">
          <Button
            v-for="val in VAL_LINES"
            :key="val.label"
            text
            severity="secondary"
            class="preset-button"
            :disabled="!hasFullPreset('VAL', val.value)"
            :title="val.label"
            @click="loadPreset('VAL', val.value, val.color)"
          >
            <div class="preset-index">
              <img :src="valLineIcon(val.value.$builtinLineIndex.index)" :alt="val.label" class="special-line-icon" />
              <span v-if="hasFullPreset('VAL', val.value)" class="preset-badge" :title="$t('ui.dialogs.use_preset.full_available')" />
            </div>
          </Button>
        </div>
      </section>

      <section class="mode-card">
        <div class="mode-card-header">
          <div class="mode-card-heading">
            <div class="mode-icon">
              <img :src="cableModeIcon" alt="" class="mode-icon-image mode-icon-image-svg" />
            </div>
            <div>
              <div class="mode-name">Téléphérique</div>
              <div class="mode-description">Sélectionnez une ligne de téléphérique.</div>
            </div>
          </div>
          <div class="mode-count">{{ CABLE_LINES.length }}</div>
        </div>
        <div class="btn-group">
          <Button
            v-for="cable in CABLE_LINES"
            :key="cable.label"
            text
            severity="secondary"
            class="preset-button"
            :disabled="!hasFullPreset('CABLE', cable.value)"
            :title="cable.label"
            @click="loadPreset('CABLE', cable.value, cable.color)"
          >
            <div class="preset-index">
              <LineIndex mode="CABLE" :index="cable.value" />
              <span v-if="hasFullPreset('CABLE', cable.value)" class="preset-badge" :title="$t('ui.dialogs.use_preset.full_available')" />
            </div>
          </Button>
        </div>
      </section>

      <section class="mode-card">
        <div class="mode-card-header">
          <div class="mode-card-heading">
            <div class="mode-icon">
              <img :src="funicularModeIcon" alt="" class="mode-icon-image" />
            </div>
            <div>
              <div class="mode-name">Funiculaire</div>
              <div class="mode-description">Sélectionnez une ligne de funiculaire.</div>
            </div>
          </div>
          <div class="mode-count">{{ FUNICULAR_LINES.length }}</div>
        </div>
        <div class="btn-group">
          <Button
            v-for="funicular in FUNICULAR_LINES"
            :key="funicular.label"
            text
            severity="secondary"
            class="preset-button"
            :disabled="!hasFullPreset('FUNICULAR', funicular.value)"
            :title="funicular.label"
            @click="loadPreset('FUNICULAR', funicular.value, funicular.color)"
          >
            <div class="preset-index">
              <img :src="funicularModeIcon" :alt="funicular.label" class="special-line-icon" />
              <span v-if="hasFullPreset('FUNICULAR', funicular.value)" class="preset-badge" :title="$t('ui.dialogs.use_preset.full_available')" />
            </div>
          </Button>
        </div>
      </section>

      <section class="mode-card">
        <div class="mode-card-header">
          <div class="mode-card-heading">
            <div class="mode-icon">
              <img :src="busModeIcon" alt="" class="mode-icon-image mode-icon-image-svg" />
            </div>
            <div>
              <div class="mode-name">Bus</div>
              <div class="mode-description">Sélectionnez une ligne de bus.</div>
            </div>
          </div>
          <div class="mode-count">{{ busPresets.length }}</div>
        </div>

        <!-- La grille est la même que Métro/RER/Tramway : un seul indice
             compact, sa pastille si un vrai fichier CLU existe. -->
        <div class="btn-group bus-index-grid">
          <Button
            v-for="bus in busPresets"
            :key="bus.value.$builtinLineIndex.index"
            text
            severity="secondary"
            class="preset-button"
            :disabled="!busIsAvailable(bus.value.$builtinLineIndex.index)"
            :title="busInfo(bus.value.$builtinLineIndex.index)?.status === 'unverified'
              ? `${bus.label} — canevas vierge, itinéraire à compléter (non officiel)`
              : (busInfo(bus.value.$builtinLineIndex.index)?.comment ?? bus.label)"
            @click="loadPreset('BUS', bus.value, bus.color)"
          >
            <div class="preset-index bus-preset-index">
              <LineIndex mode="BUS" :index="bus.value" />
              <span
                v-if="busIsAvailable(bus.value.$builtinLineIndex.index) && busInfo(bus.value.$builtinLineIndex.index)?.status !== 'unverified'"
                class="preset-badge"
                :title="$t('ui.dialogs.use_preset.full_available')"
              />
            </div>
          </Button>
        </div>
      </section>
    </div>

    <template #footer>
      <div class="dialog-footer">
        <div class="footer-hint">
          <i class="i-tabler-circle-filled footer-dot" />
          {{ $t('ui.dialogs.use_preset.footer_hint') }}
        </div>

        <Button
          :label="$t('ui.common.close')"
          severity="secondary"
          icon="i-tabler-x"
          @click="visible = false"
        />
      </div>
    </template>
  </Dialog>
</template>

<style scoped lang="scss">
:deep(.preset-dialog) {
  display: flex;
  flex-direction: column;
  width: min(1050px, 96vw);
  max-height: 92vh;
  border: 1px solid color-mix(in srgb, var(--p-surface-400) 22%, transparent);
  border-radius: 22px;
  overflow: hidden;
  box-shadow:
    0 24px 70px rgb(0 0 0 / 18%),
    0 4px 16px rgb(0 0 0 / 8%);
}

:deep(.preset-dialog-header) {
  flex: 0 0 auto;
  padding: 1rem 1.2rem;
  border-bottom: 1px solid color-mix(in srgb, var(--p-surface-400) 18%, transparent);
  background:
    linear-gradient(
      135deg,
      color-mix(in srgb, var(--p-primary-500) 12%, var(--p-dialog-background)),
      var(--p-dialog-background)
    );
}

:deep(.preset-dialog-content) {
  flex: 1 1 auto;
  min-height: 0;
  padding: 0 !important;
  overflow: hidden !important;
  background: var(--p-dialog-background);
}

:deep(.preset-dialog-footer) {
  flex: 0 0 auto;
  padding: .8rem 1rem;
  border-top: 1px solid color-mix(in srgb, var(--p-surface-400) 18%, transparent);
  background: var(--p-dialog-background);
}

.dialog-heading {
  display: flex;
  align-items: center;
  gap: .85rem;
}

.dialog-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 2.65rem;
  height: 2.65rem;
  flex: 0 0 2.65rem;
  border-radius: 13px;
  background: color-mix(in srgb, var(--p-primary-500) 14%, transparent);
  color: var(--p-primary-500);
  font-size: 1.3rem;
}

.dialog-heading-text {
  min-width: 0;
}

.dialog-title {
  font-size: 1.05rem;
  font-weight: 700;
  line-height: 1.2;
  color: var(--p-text-color);
}

.dialog-subtitle {
  margin-top: .18rem;
  font-size: .78rem;
  color: var(--p-text-muted-color);
}

.preset-scroll {
  display: flex;
  flex-direction: column;
  gap: .85rem;
  height: 100%;
  max-height: calc(92vh - 150px);
  padding: 1rem;
  overflow-y: auto;
  overscroll-behavior: contain;
}

.preset-notice {
  display: flex;
  align-items: flex-start;
  gap: .7rem;
  flex: 0 0 auto;
  padding: .8rem .9rem;
  border: 1px solid color-mix(in srgb, var(--p-blue-500) 24%, transparent);
  border-radius: 14px;
  background: color-mix(in srgb, var(--p-blue-500) 7%, transparent);
}

.preset-notice-icon {
  margin-top: .05rem;
  color: var(--p-blue-500);
  font-size: 1.05rem;
}

.preset-notice-text {
  font-size: .8rem;
  line-height: 1.45;
  color: var(--p-text-color);
}

.mode-card {
  flex: 0 0 auto;
  border: 1px solid color-mix(in srgb, var(--p-surface-400) 20%, transparent);
  border-radius: 16px;
  overflow: hidden;
  background: color-mix(in srgb, var(--p-surface-0) 3%, var(--p-dialog-background));
}

.mode-card-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  padding: .72rem .85rem;
  border-bottom: 1px solid color-mix(in srgb, var(--p-surface-400) 16%, transparent);
  background: color-mix(in srgb, var(--p-surface-500) 5%, transparent);
}

.mode-card-heading {
  display: flex;
  align-items: center;
  gap: .65rem;
}

.mode-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 2rem;
  height: 2rem;
  flex: 0 0 2rem;
  border-radius: 10px;
  background: color-mix(in srgb, var(--p-primary-500) 11%, transparent);
  color: var(--p-primary-500);
  font-size: 1rem;
}

.mode-icon-image {
  display: block;
  width: 1.55rem;
  height: 1.55rem;
  object-fit: contain;
}

.special-line-icon {
  display: block;
  width: 1em;
  height: 1em;
  object-fit: contain;
}

.mode-icon-image-svg {
  // Les SVG d'origine sont noirs : conserver la couleur d'icône du menu.
  filter: invert(61%) sepia(48%) saturate(724%) hue-rotate(107deg) brightness(96%) contrast(92%);
}

.mode-name {
  font-size: .9rem;
  font-weight: 700;
  color: var(--p-text-color);
}

.mode-description {
  margin-top: .05rem;
  font-size: .7rem;
  color: var(--p-text-muted-color);
}

.mode-count {
  display: flex;
  align-items: center;
  justify-content: center;
  min-width: 2rem;
  height: 1.6rem;
  padding: 0 .45rem;
  border-radius: 999px;
  background: color-mix(in srgb, var(--p-surface-500) 11%, transparent);
  font-size: .72rem;
  font-weight: 700;
  color: var(--p-text-muted-color);
}

.btn-group {
  display: grid;
  grid-template-columns: repeat(10, minmax(0, 1fr));
  gap: .35rem;
  padding: .65rem;
}

.preset-button {
  min-width: 0;
  min-height: 4.5rem;
  padding: .35rem !important;
  border-radius: 12px !important;
  transition:
    background .15s ease,
    transform .15s ease,
    box-shadow .15s ease;
}

.preset-button:hover {
  background: color-mix(in srgb, var(--p-primary-500) 8%, transparent) !important;
  transform: translateY(-1px);
  box-shadow: 0 4px 12px rgb(0 0 0 / 7%);
}

.preset-index {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  font-size: 2.8rem;
}

.preset-badge {
  position: absolute;
  right: .05rem;
  bottom: .05rem;
  width: .45rem;
  height: .45rem;
  border-radius: 50%;
  background: var(--p-text-color);
  box-shadow: 0 0 0 3px var(--p-dialog-background);
}

.dialog-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  width: 100%;
}

.footer-hint {
  display: flex;
  align-items: center;
  gap: .45rem;
  font-size: .72rem;
  color: var(--p-text-muted-color);
}

.footer-dot {
  font-size: .45rem;
  color: var(--p-text-color);
}

@media (max-width: 1024px) {
  .btn-group {
    grid-template-columns: repeat(8, minmax(0, 1fr));
  }
}

@media (max-width: 760px) {
  .btn-group {
    grid-template-columns: repeat(5, minmax(0, 1fr));
  }

  .dialog-subtitle,
  .mode-description,
  .footer-hint {
    display: none;
  }

  .dialog-footer {
    justify-content: flex-end;
  }
}

@media (max-width: 520px) {
  :deep(.preset-dialog) {
    width: 96vw;
    max-height: 94vh;
  }

  .preset-scroll {
    max-height: calc(94vh - 140px);
    padding: .75rem;
  }

  .btn-group {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }

  .preset-index {
    font-size: 2.5rem;
  }
}
</style>
<style scoped>
/* Les pictogrammes Bus (rapport 32:14) occupent moins de place que les
   rectangles tramway. La pastille reprend exactement celle des autres modes. */
.bus-preset-index { font-size: 1.9rem; }
.bus-index-grid :deep(.bus-label) { max-width: 7.3rem; overflow: hidden; }
@media (max-width: 520px) {
  .bus-preset-index { font-size: 1.55rem; }
}
</style>
