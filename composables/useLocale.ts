import { usePrimeVue } from '~/src/app/services'
import { watch, watchEffect } from 'vue'
import { translateUI } from '~/locales/translate'
import { useI18n } from 'vue-i18n'

import { en } from '~/assets/locales/en.json'
import { fr } from '~/assets/locales/fr.json'

import { LOCALE_STORAGE_KEY, normalizeLocale } from '~/core/locale'

export default function useLocale() {
  const { config } = usePrimeVue()
  const { locale: selectedLocale } = useI18n()

  watchEffect(()=>{
    const code=normalizeLocale(selectedLocale.value)
    if(code==='fr'){config.locale=fr;return}
    if(code==='en'){config.locale=en;return}
    const localized=(value:string)=>translateUI(code,value,value)
    const entries=Object.fromEntries(Object.entries(en).map(([key,value])=>[key,typeof value==='string'?localized(value):value]))
    const days=(width:'long'|'short'|'narrow')=>Array.from({length:7},(_,i)=>new Intl.DateTimeFormat(code,{weekday:width,timeZone:'UTC'}).format(new Date(Date.UTC(2024,0,7+i))))
    const months=(width:'long'|'short')=>Array.from({length:12},(_,i)=>new Intl.DateTimeFormat(code,{month:width,timeZone:'UTC'}).format(new Date(Date.UTC(2024,i,1))))
    config.locale={...en,...entries,aria:Object.fromEntries(Object.entries(en.aria).map(([k,v])=>[k,localized(v)])),dayNames:days('long'),dayNamesShort:days('short'),dayNamesMin:days('narrow'),monthNames:months('long'),monthNamesShort:months('short')}
  })
  watch(
    selectedLocale,
    (locale) => {
      const normalized = normalizeLocale(locale)

      if (selectedLocale.value !== normalized) {
        selectedLocale.value = normalized
        return
      }

      try { localStorage.setItem(LOCALE_STORAGE_KEY, normalized) } catch { /* storage restricted */ }
      document.documentElement.lang = normalized
    },
    { immediate: true },
  )
}
