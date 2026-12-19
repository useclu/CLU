<script setup lang="ts">
import {readImportText,PROFILE_IMPORT_LIMIT} from '~/core/import-security'
import { CLASSIC_KEY, readClassicState, readModeWorkspaces, writeModeWorkspaces, migrateClassicLibrary } from '~/src/workspace/classic-storage'
import {splitLegacyWorkspaces} from '~/core/classic/mode-workspaces'
import {PROFILE_TYPE,PROFILE_VERSION,parseProfile,captureProfileStorage,planProfileRestore,restoreProfileStorage,type CluProfile} from '~/core/classic/profile'
import { useConfirm } from 'primevue/useconfirm'
import { ref } from 'vue'
import { exportLoaderPaint } from '~/src/workspace/export-presentation'
import { useI18n } from 'vue-i18n'
import OpenPresetButton from '~/components/navigation/menu/OpenPresetButton.vue'
import useLoadProject from '~/composables/useLoadProject'
import { useProject } from '~/stores/useProject'

const props = withDefaults(
  defineProps<{
    previewLimited?: boolean
    profileOnly?: boolean
    classicRows?: boolean
  }>(),
  {
    previewLimited: false,
  },
)

const emit = defineEmits<{
  openCustomIndices: []
  openModePictograms: []
  openSave: []
}>()

const { reset } = useProject()

const importProject = useLoadProject()

const confirm = useConfirm()
const { t, locale } = useI18n()
let profileBusy=false
async function profileWait<T>(fr:string,en:string,task:()=>Promise<T>):Promise<T|undefined>{
 if(profileBusy)return;profileBusy=true;let remove:(()=>void)|undefined
 try{remove=await exportLoaderPaint(locale.value==='en',locale.value==='en'?en:fr);return await task()}finally{remove?.();profileBusy=false}
}

/*
 * =========================================================
 * PROFIL CLU
 * =========================================================
 *
 * Le profil permet de transférer les données personnelles
 * locales de CLU vers un autre navigateur / ordinateur.
 */

const profileImportInput = ref<HTMLInputElement | null>(null)

async function exportProfile(){await profileWait('Préparation du profil…','Preparing profile…',exportProfileFile)}
async function exportProfileFile() {
  let profile:CluProfile
  try {
    const waits:Promise<unknown>[]=[]
    window.dispatchEvent(new CustomEvent('clu-profile:flush',{detail:waits}))
    await Promise.all(waits)
    const storage=captureProfileStorage(localStorage)
    const modeWorkspaces=await readModeWorkspaces()??splitLegacyWorkspaces(await readClassicState()??migrateClassicLibrary(storage[CLASSIC_KEY]??null))
    profile={type:PROFILE_TYPE,profileVersion:PROFILE_VERSION,exportedAt:new Date().toISOString(),storage,modeWorkspaces}
    // Refuse to create a backup which this version could not restore.
    parseProfile(JSON.stringify(profile))
  }catch(error){console.error('CLU profile export failed:',error);window.alert(locale.value==='en'?'Backup could not be exported. Export individual projects instead.':'Impossible d’exporter la sauvegarde. Exporte tes projets individuellement.');return}

  const blob =
    new Blob(
      [
        JSON.stringify(
          profile,
          null,
          2,
        ),
      ],
      {
        type:
          'application/json;charset=utf-8',
      },
    )

  const url =
    URL.createObjectURL(blob)

  const link =
    document.createElement('a')

  link.href = url
  link.download = 'CLU-Profil.json'

  document.body.appendChild(link)

  link.click()
  link.remove()

  URL.revokeObjectURL(url)
}

/*
 * =========================================================
 * IMPORT DU PROFIL
 * =========================================================
 */
function openProfileImport() {
  profileImportInput.value?.click()
}

async function applyProfile(profile:CluProfile){await profileWait('Restauration du profil…','Restoring profile…',()=>applyProfileFile(profile))}
async function applyProfileFile(profile:CluProfile) {
  try {
    const waits:Promise<unknown>[]=[]
    window.dispatchEvent(new CustomEvent('clu-profile:restored',{detail:waits}))
    await Promise.all(waits)
    const previous=captureProfileStorage(localStorage)
    const current=profile.profileVersion===1?(await readModeWorkspaces()??(await readClassicState().then(v=>v?splitLegacyWorkspaces(v):undefined))):undefined
    const plan=planProfileRestore(profile,current,previous)
    await restoreProfileStorage(localStorage,plan.storage,()=>writeModeWorkspaces(plan.modeWorkspaces))
  } catch(error) {
    window.dispatchEvent(new Event('clu-profile:resume'))
    console.error('CLU profile import failed:',error)
    window.alert(t('ui.menu.profile_import_error'))
    return
  }
  window.alert(t('ui.menu.profile_import_success'))
  window.location.reload()
}

async function onProfileSelected(
  event: Event,
) {
  const input =
    event.target as HTMLInputElement

  const file =
    input.files?.[0]

  /*
   * Permet de sélectionner deux fois
   * le même fichier successivement.
   */
  input.value = ''

  if (!file) {
    return
  }

  let content: string

  try {
    const result=await profileWait('Lecture du profil…','Reading profile…',()=>readImportText(file,PROFILE_IMPORT_LIMIT))
    if(result===undefined)return
    content=result
  }
  catch {
    window.alert(
      t('ui.menu.profile_import_read_error'),
    )

    return
  }

  let profile:CluProfile
  try{profile=parseProfile(content)}catch{
    window.alert(
      t('ui.menu.profile_import_invalid'),
    )

    return
  }

  confirm.require({
    header:
      t('ui.menu.profile_import_confirm_header'),

    message:
      profile.profileVersion===1
        ? (locale.value==='en'?'This is an older, potentially incomplete backup. Existing schematic and geographic projects will be kept; legacy projects will be recovered as copies. Other data present in the backup may replace current data. Continue?':'Cette ancienne sauvegarde peut être incomplète. Les projets schématiques et géographiques existants seront conservés ; les anciens projets récupérés en copies. Les autres données présentes dans la sauvegarde peuvent remplacer les données actuelles. Continuer ?')
        : (locale.value==='en'?'All local projects (schematic, geographic, service), personal indices and preferences will be replaced. Export a backup of your current work first.':'Tous les projets locaux (Schématique, Géographique, Desserte), les indices personnels et les préférences seront remplacés. Exporte d’abord une sauvegarde de ton travail actuel.'),

    acceptProps: {
      label: t('ui.common.import'),
      severity: 'warn',
    },

    rejectProps: {
      label: t('ui.common.cancel'),
      severity: 'secondary',
      text: true,
    },

    accept: () =>
      applyProfile(profile),
  })
}

/*
 * =========================================================
 * PROJET
 * =========================================================
 */
function newProject() {
  confirm.require({
    header:
      t(
        'ui.dialogs.new_project.header',
      ),

    message:
      t(
        'ui.dialogs.new_project.message',
      ),

    acceptProps: {
      label:
        t(
          'ui.dialogs.new_project.accept',
        ),

      severity: 'warn',
    },

    rejectProps: {
      label:
        t(
          'ui.dialogs.new_project.reject',
        ),

      severity: 'secondary',
      text: true,
    },

    accept: reset,
  })
}
</script>

<template>
  <div v-if="props.profileOnly && props.classicRows" class="classic-profile-rows">
    <input ref="profileImportInput" type="file" accept=".json,application/json" class="hidden" @change="onProfileSelected">
    <button type="button" @click="openProfileImport()"><i class="i-tabler-user-down" aria-hidden="true"/>{{ $t('ui.menu.import_profile') }}</button>
    <button type="button" @click="exportProfile()"><i class="i-tabler-user-up" aria-hidden="true"/>{{ $t('ui.menu.export_profile') }}</button>
  </div>
  <div v-else class="flex flex-col items-stretch flex-grow">
    <template v-if="!props.previewLimited">
      <template v-if="!props.profileOnly">
      <Button
        pt:root:class="important-justify-start"
        :label="$t('ui.menu.custom_indices')"
        severity="secondary"
        icon="i-tabler-route"
        text
        @click="emit('openCustomIndices')"
      />

      <Button
        pt:root:class="important-justify-start"
        :label="$t('ui.menu.custom_mode_pictograms')"
        severity="secondary"
        icon="i-tabler-photo-edit"
        text
        @click="emit('openModePictograms')"
      />

      <Divider />

      </template>
      <input
        ref="profileImportInput"
        type="file"
        accept=".json,application/json"
        class="hidden"
        @change="onProfileSelected"
      >

      <Button
        pt:root:class="important-justify-start"
        :label="$t('ui.menu.import_profile')"
        severity="secondary"
        icon="i-tabler-user-down"
        text
        @click="openProfileImport()"
      />

      <Button
        pt:root:class="important-justify-start"
        :label="$t('ui.menu.export_profile')"
        severity="secondary"
        icon="i-tabler-user-up"
        text
        @click="exportProfile()"
      />

      <template v-if="!props.profileOnly">
      <Divider />

      <Button
        pt:root:class="important-justify-start"
        :label="$t('ui.menu.new_project')"
        severity="secondary"
        icon="i-tabler-file-spark"
        text
        @click="newProject()"
      />
      </template>
    </template>

    <template v-if="!props.profileOnly">
    <Button
      pt:root:class="important-justify-start"
      :label="$t('ui.menu.open')"
      severity="secondary"
      icon="i-tabler-folder-open"
      text
      @click="importProject()"
    />

    <OpenPresetButton />

    <Button
      pt:root:class="important-justify-start"
      :label="$t('ui.menu.save')"
      severity="secondary"
      icon="i-tabler-device-floppy"
      text
      @click="emit('openSave')"
    />

    <ExportPngButton />
    <ExportPdfButton />
    </template>
  </div>
</template>