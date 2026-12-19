import { resolve } from 'node:path'
import type { Plugin } from 'vite'
import { createLibraryMiddleware } from './library-live.mjs'

export function libraryLive(): Plugin {
  return {
    name: 'clu-library-live',
    apply: 'serve',
    // These files are refreshed independently, never by Vite's full-page HMR.
    config() { return { server: { watch: { ignored: ['**/bibliotheque/**'] } } } },
    configureServer(server) {
      const root = server.config.root
      const base = server.config.base
      server.middlewares.use(createLibraryMiddleware(
        resolve(root, 'bibliotheque/partages'),
        resolve(root, 'public/bibliotheque'),
        `${base.endsWith('/') ? base : base + '/'}bibliotheque/`,
      ))
    },
  }
}
