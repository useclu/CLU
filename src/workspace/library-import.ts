import { assertSafeData, readResponseJson, CATALOGUE_IMPORT_LIMIT, withRequestDeadline } from '../../core/import-security.ts'
import { normalizeProjectForLoad } from '../../core/classic/compatibility.ts'
import { restoreServiceProject } from '../../core/desserte/presentation.ts'
import type { ClassicEntry } from '../../core/classic/library.ts'
import { parseCatalogue, type LibraryProject } from './library-catalogue.ts'

/** The catalogue selects the editor; untrusted URL parameters never select a file path. */
export function prepareLibraryImport(item: LibraryProject, raw: unknown) {
  assertSafeData(raw)
  if (!raw || typeof raw !== 'object') throw Error('Fichier CLU incompatible.')
  const file = raw as Record<string, unknown>
  const name = item.title.trim().slice(0, 80)
  if (item.type === 'service') {
    const restored = restoreServiceProject(raw)
    restored.project.id = crypto.randomUUID()
    restored.project.name = name
    return { type: 'service' as const, ...restored }
  }
  if (file.format !== 'clu-classic' || file.schema !== 2) throw Error('Fichier CLU incompatible.')
  const {project} = normalizeProjectForLoad(JSON.parse(JSON.stringify(raw)))
  if ((item.type === 'geographic') !== !!project.line.cluGeography) throw Error('Type de projet incompatible avec le catalogue.')
  const entry: ClassicEntry = { id: crypto.randomUUID(), name, updatedAt: Date.now(), project }
  return {type: item.type, entry}
}
export async function loadLibraryImport(root: string, id: string, signal?: AbortSignal) {
  if (!/^[a-zA-Z0-9_-]{1,100}$/.test(id)) throw Error('Création inconnue.')
  return withRequestDeadline(signal,90000,async signal=>{
  const response = await fetch(root+'catalogue.json', {cache:'no-cache',signal,redirect:'error'})
  if (!response.ok) throw Error('Catalogue indisponible.')
  const item = parseCatalogue(await readResponseJson(response,CATALOGUE_IMPORT_LIMIT)).find(p=>p.id===id)
  if (!item) throw Error('Création introuvable.')
  const data = await fetch(root+item.file, {cache:'no-cache',signal,redirect:'error'})
  if (!data.ok) throw Error('Fichier de création indisponible.')
  return prepareLibraryImport(item, await readResponseJson(data))
  })
}
