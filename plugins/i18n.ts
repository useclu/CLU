import { watch, type App } from 'vue'
import { createI18n } from 'vue-i18n'

import fr from '~/locales/fr.json'
import { frExtra } from '~/locales/extra'
import { createLazyResource } from '~/core/lazy-resource'
import { readStoredLocale, normalizeLocale } from '~/core/locale'
import { installPhraseDictionary, translateUI } from '~/locales/translate'

const englishMessages = createLazyResource(() => import('~/locales/en.json').then(module => module.default))

const loaders=import.meta.glob('../locales/*.generated.json',{import:'default'}) as Record<string,()=>Promise<{messages:LocaleMessages,phrases:Record<string,string>}>>
async function loadLanguage(code:string):Promise<LocaleMessages>{
  if(code==='en')return englishMessages.load()
  const loader=loaders['../locales/'+code+'.generated.json']
  if(!loader)return englishMessages.load()
  const result=await loader();installPhraseDictionary(normalizeLocale(code),result.phrases)
  return result.messages
}
type LocaleMessages = Record<string, unknown>

function mergeMessages(
  base: LocaleMessages,
  extra: LocaleMessages,
): LocaleMessages {
  const result: LocaleMessages = { ...base }

  for (const [key, value] of Object.entries(extra)) {
    const current = result[key]

    if (
      current
      && value
      && typeof current === 'object'
      && typeof value === 'object'
      && !Array.isArray(current)
      && !Array.isArray(value)
    ) {
      result[key] = mergeMessages(
        current as LocaleMessages,
        value as LocaleMessages,
      )
      continue
    }

    result[key] = value
  }

  return result
}

export default async function installI18n(vueApp: App) {
  let initialLocale = 'fr'
  try { initialLocale = readStoredLocale(localStorage) } catch {}
  const messages:Record<string,LocaleMessages>={fr:mergeMessages(fr as LocaleMessages,frExtra as LocaleMessages)}
  if(initialLocale!=='fr'){try{messages[initialLocale]=await loadLanguage(initialLocale)}catch{initialLocale='fr'}}
  const i18n=createI18n({legacy:false,globalInjection:true,locale:initialLocale,fallbackLocale:'fr',messages})
  vueApp.use(i18n)
  vueApp.config.globalProperties.$clu=(fr:string,en:string)=>translateUI(i18n.global.locale.value,fr,en)
  const loaded=new Set(Object.keys(messages))
  watch(i18n.global.locale,async code=>{
    if(loaded.has(code))return
    try{const data=await loadLanguage(code);i18n.global.setLocaleMessage(code,data);loaded.add(code)}
    catch{if(i18n.global.locale.value===code)i18n.global.locale.value='fr'}
  })
}
