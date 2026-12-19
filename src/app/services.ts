import { ref, reactive, watch, type Ref } from 'vue'
import { useRoute, type Router } from 'vue-router'
export { useRoute }
export { usePrimeVue } from 'primevue/config'
let router: Router
export function configureRouter(value: Router) { router = value }
export async function navigateTo(to: string, options?: { replace?: boolean; open?: { target?: string; windowFeatures?: { popup?: boolean } } }) {
  if (options?.open) {
    const url = router.resolve(to).href
    const opened = window.open(url, options.open.target || '_blank', options.open.windowFeatures?.popup ? 'popup' : undefined)
    if (!opened) throw new Error('La fenêtre PDF a été bloquée.')
    return
  }
  return options?.replace ? router.replace(to) : router.push(to)
}
const states = new Map<string, Ref<unknown>>()
export function useState<T>(key: string, initial: () => T): Ref<T> {
  if (!states.has(key)) states.set(key, ref(initial()) as Ref<unknown>)
  return states.get(key) as Ref<T>
}
const media = typeof window === 'undefined' ? null : window.matchMedia('(prefers-color-scheme: dark)')
const systemDark = ref(media?.matches ?? false)
media?.addEventListener('change', e => { systemDark.value = e.matches })
let saved = 'system'; try { saved = localStorage.getItem('color-scheme') || 'system' } catch {}
const color = reactive({ preference: ['light','dark','system'].includes(saved) ? saved : 'system', value: 'light', unknown: false })
let enabled = false
export function useColorMode() {
  if (!enabled) { enabled = true; watch([() => color.preference, systemDark], ([preference, dark]) => {
    color.value = preference === 'system' ? (dark ? 'dark' : 'light') : preference
    document.documentElement.classList.toggle('dark-mode', color.value === 'dark')
    document.documentElement.classList.toggle('light-mode', color.value === 'light')
    document.documentElement.style.colorScheme = color.value
    try { localStorage.setItem('color-scheme', preference) } catch {}
  }, { immediate: true, flush: 'sync' }) }
  return color
}
