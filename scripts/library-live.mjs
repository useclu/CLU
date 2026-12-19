import { readdir, lstat, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { generateLibrary } from './generate-library.mjs'

// Local development only. No HTTP upload/write endpoint; the folder is the input.
async function fingerprint(source) {
  const names = (await readdir(source)).filter(n => /\.clushare$/i.test(n)).sort()
  return JSON.stringify(await Promise.all(names.map(async name => {
    const s = await lstat(join(source, name))
    return [name, s.size, s.mtimeMs, s.ctimeMs, s.ino]
  })))
}
export function createLibraryRefresh(source, output) {
  let previous, error = '', revision = String(Date.now()), active
  async function update() {
    try {
      const current = await fingerprint(source)
      if (current !== previous) {
        try {
          await generateLibrary(source, output)
          revision = String(Math.max(Date.now(), Number(revision) + 1))
          error = ''
        } catch (e) { error = e instanceof Error ? e.message : String(e) }
        previous = current
      }
    } catch (e) { error = e instanceof Error ? e.message : String(e) }
    return { revision, error }
  }
  return () => {
    if (!active) active = update().finally(() => { active = undefined })
    return active
  }
}
export function createLibraryMiddleware(source, output, prefix = '/bibliotheque/') {
  const refresh = createLibraryRefresh(source, output)
  return async (req, res, next) => {
    const url = (req.url || '').split('?')[0]
    if (!url.startsWith(prefix)) return next()
    const name = url.slice(prefix.length)
    if (name !== 'catalogue.json' && !/^projets\/[a-zA-Z0-9_-]+\.(png|clu)$/.test(name)) return next()
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.statusCode = 405; res.setHeader('Allow', 'GET, HEAD'); return res.end() }
    try {
      // Opening the library or importing a project also refreshes it immediately.
      const state = await refresh()
      res.setHeader('Cache-Control', 'no-store')
      res.setHeader('X-Content-Type-Options', 'nosniff')
      res.setHeader('X-CLU-Library-Revision', state.revision)
      if (state.error) res.setHeader('X-CLU-Library-Error', encodeURIComponent(state.error))
      // A healthy client already holding this revision needs no repeated
      // catalogue payload. Always return the latest validation warning.
      if(name==='catalogue.json'&&req.headers['x-clu-library-known-revision']===state.revision){res.statusCode=304;return res.end()}
      const body = await readFile(join(output, name))
      res.setHeader('Content-Type', name.endsWith('.png') ? 'image/png' : 'application/json; charset=utf-8')
      res.setHeader('Content-Length', body.length)
      res.end(req.method === 'HEAD' ? undefined : body)
    } catch (e) {
      res.statusCode = e?.code === 'ENOENT' ? 404 : 500
      res.end()
    }
  }
}
