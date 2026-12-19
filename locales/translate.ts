import { shallowReactive } from 'vue'
import type { SupportedLocale } from '../core/locale.ts'
import { normalizeLocale } from '../core/locale.ts'
type Dictionary=Record<string,string>
const dictionaries=shallowReactive<Partial<Record<SupportedLocale,Dictionary>>>({})
export function installPhraseDictionary(locale:SupportedLocale, dictionary:Dictionary){dictionaries[locale]=dictionary}
export function translateUI(locale:string,fr:string,en:string):string{
  const code=normalizeLocale(locale)
  if(code==='fr')return fr
  if(code==='en')return en
  const dictionary=dictionaries[code]
  return dictionary?.[en]??dictionary?.[fr]??dictionary?.[en.trim()]??dictionary?.[fr.trim()]??en
}
