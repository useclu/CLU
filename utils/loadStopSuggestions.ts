import { createLazyResource } from '../core/lazy-resource.ts'

// The large catalogue and its search index are shared by all open projects.
// The loader is invoked by the stop inspector, never by the initial renderer.
export const stopSuggestionResource = createLazyResource(() => import('./stopSuggestionsCatalog.ts'))
