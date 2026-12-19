export const LOCALE_STORAGE_KEY = 'clu-locale'
export const languages = [
  {code:'fr',name:'Français',flag:'🇫🇷'},
  {code:'en',name:'English',flag:'🇬🇧'},
  {code:'de',name:'Deutsch',flag:'🇩🇪'},
  {code:'es',name:'Español',flag:'🇪🇸'},
  {code:'it',name:'Italiano',flag:'🇮🇹'},
  {code:'pt',name:'Português',flag:'🇵🇹'},
  {code:'nl',name:'Nederlands',flag:'🇳🇱'},
  {code:'pl',name:'Polski',flag:'🇵🇱'},
  {code:'ja',name:'日本語',flag:'🇯🇵'},
  {code:'zh',name:'简体中文',flag:'🇨🇳'},
  {code:'ko',name:'한국어',flag:'🇰🇷'},
  {code:'ar',name:'العربية',flag:'🇲🇦'},
] as const
export type SupportedLocale = typeof languages[number]['code']
export function normalizeLocale(value: string | null | undefined): SupportedLocale {
  const code=value?.toLowerCase().split(/[-_]/)[0]
  return languages.find(language=>language.code===code)?.code ?? 'fr'
}
export function readStoredLocale(storage: Pick<Storage, 'getItem'>): SupportedLocale {
  try { return normalizeLocale(storage.getItem(LOCALE_STORAGE_KEY)) }
  catch { return 'fr' }
}
