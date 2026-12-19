import { pathBounds, type FreePath } from './freePath.ts'

export type PlacedPath = { id: string; path: FreePath }
export type PathBounds = ReturnType<typeof pathBounds>
export type PathPadding = { left: number; top: number; right: number; bottom: number }

/** Locate placed free paths in the native topology, without entering path metadata. */
export function collectPlacedPaths(topology: unknown): PlacedPath[] {
  const paths: PlacedPath[] = []
  function visit(value: unknown): void {
    if (Array.isArray(value)) { value.forEach(visit); return }
    if (!value || typeof value !== 'object') return
    const record = value as Record<string, unknown>
    const branch = record.$branch as { freePath?: FreePath } | undefined
    if (branch?.freePath?.placement) paths.push({ id: String(record.id), path: branch.freePath })
    for (const [key, child] of Object.entries(record)) if (key !== 'freePath') visit(child)
  }
  visit(topology)
  return paths
}

/** The editor and its drop simulation must reserve exactly the same paper margin. */
export function placedPathPadding(
  paths: readonly PlacedPath[],
  measured: Readonly<Record<string, PathBounds>>,
  paper?: Pick<HTMLElement, 'offsetWidth' | 'offsetHeight'> | null,
): PathPadding {
  const width = Number.isFinite(paper?.offsetWidth) ? paper!.offsetWidth : 0
  const height = Number.isFinite(paper?.offsetHeight) ? paper!.offsetHeight : 0
  const result = { left: 0, top: 0, right: 0, bottom: 0 }
  for (const { id, path } of paths) {
    if (!path.points.length) continue
    const bounds = measured[id] ?? pathBounds(path.points)
    if (![bounds.left, bounds.top, bounds.width, bounds.height].every(Number.isFinite)) continue
    result.left = Math.max(result.left, 75 - bounds.left)
    result.top = Math.max(result.top, 75 - bounds.top)
    result.right = Math.max(result.right, bounds.left + bounds.width + 75 - width)
    result.bottom = Math.max(result.bottom, bounds.top + bounds.height + 75 - height)
  }
  return result
}
