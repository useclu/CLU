import {assertSafeData} from '../../core/import-security'
import type { PiniaPluginContext } from 'pinia'
type Persistence = { storage?: Storage; serializer?: { serialize: (state: Record<string, any>) => string; deserialize: (value: string) => Record<string, any> } }
export function persistence({ store, options }: PiniaPluginContext) {
  const config = (options as typeof options & { persist?: Persistence }).persist
  if (!config) return
  // Accessing localStorage itself can throw in restricted browser contexts.
  let storage: Storage
  try { storage = config.storage ?? localStorage } catch (error) {
    console.warn('CLU: stockage local indisponible', error)
    return
  }
  try { const value = storage.getItem(store.$id); if (value) { const restored=config.serializer ? config.serializer.deserialize(value) : JSON.parse(value); assertSafeData(restored); store.$patch(restored) } } catch (error) { console.warn('CLU: restauration locale impossible', error) }
  store.$subscribe((_mutation, state) => {
    try { storage.setItem(store.$id, config.serializer ? config.serializer.serialize(state) : JSON.stringify(state)) } catch (error) { console.warn('CLU: sauvegarde locale impossible', error) }
  }, { detached: true, flush: 'sync' })
}
