<script setup lang="ts">
import type Popover from 'primevue/popover'
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import {languages, type SupportedLocale} from '~/core/locale'
const LOCALES=languages.map(l=>({label:l.name,value:l.code,flag:l.flag}))

const { locale: currentLocale } = useI18n()
const op = ref<InstanceType<typeof Popover> | null>(null)

function toggle(event: MouseEvent) {
  op.value?.toggle(event)
}

function selectMember(locale: SupportedLocale) {
  currentLocale.value = locale
  op.value?.hide()
}
</script>

<template>
  <Button
    text
    rounded
    icon="i-tabler-language"
    aria-label="Language / Langue"
    title="Language / Langue"
    @click="toggle"
  />

  <Popover ref="op" class="min-w-10em">
    <div class="flex flex-col">
      <Button
        v-for="locale in LOCALES"
        :key="locale.value"
        pt:root:class="important-justify-start"
        :label="locale.label"
        :severity="locale.value === currentLocale ? 'primary' : 'secondary'"
        text
        @click="selectMember(locale.value)"
      >
        <template #icon>
          <span aria-hidden="true" class="mr-2">{{locale.flag}}</span>
        </template>
      </Button>
    </div>
  </Popover>
</template>
