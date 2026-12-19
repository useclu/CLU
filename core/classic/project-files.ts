import type { ClassicEntry } from './library.ts'
import {projectForWorkspace} from './import-routing.ts'
import type {WorkspaceMode} from './mode-workspaces.ts'

/** Drafts supersede the corresponding saved entries for display, not storage. */
export function libraryProjects(entries: readonly ClassicEntry[], drafts: readonly ClassicEntry[]): ClassicEntry[] {
  const latest = new Map(entries.map(entry => [entry.id, entry]))
  for (const draft of drafts) latest.set(draft.id, draft)
  return [...latest.values()]
}

/** Saving a copy must not change either open session or share mutable data. */
export function copyProject(source: ClassicEntry, name: string): ClassicEntry {
  const clean = name.trim().slice(0, 80).trim()
  if (!clean) throw new Error('Project name required')
  return { ...JSON.parse(JSON.stringify(source)), id: crypto.randomUUID(), name: clean, updatedAt: Date.now() }
}

/** Keep the existing schema so older CLU exports remain interchangeable. */
export function serializeProject(entry: ClassicEntry,mode?:WorkspaceMode): string {
  return JSON.stringify({ format: 'clu-classic', schema: 2, ...projectForWorkspace(entry.project,mode) }, null, 2)
}

export function projectFilename(name: string): string {
  const base = name.trim().replace(/(?:\.(?:clu|json))+$/i, '').replace(/[\\/:*?"<>|\x00-\x1f\x7f]/g, '_').replace(/[. ]+$/g, '')
  return `${base || 'Projet'}.clu`
}

/** Remove both the saved record and recovery draft, leaving every other ID untouched. */
export function removeProjectRecords(entries: readonly ClassicEntry[], drafts: readonly ClassicEntry[], id: string) {
  return { entries: entries.filter(entry => entry.id !== id), drafts: drafts.filter(entry => entry.id !== id) }
}

/** Replace only the confirmed active recovery draft; saved entries are not touched. */
export function replaceActiveProjectRecords(drafts: readonly ClassicEntry[], openIds: readonly string[], splitIds: readonly string[], id: string, next: ClassicEntry) {
  if (openIds.length !== 2 || !openIds.includes(id) || openIds.includes(next.id) || drafts.some(d => d.id === next.id)) throw new Error('Invalid replacement')
  return {
    drafts: [...drafts.filter(d => d.id !== id), next],
    openIds: openIds.map(open => open === id ? next.id : open),
    splitIds: splitIds.map(open => open === id ? next.id : open),
  }
}
