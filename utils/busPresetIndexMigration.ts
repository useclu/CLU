/**
 * Removes only untouched Bus indices auto-created by CLU 6.7.13–6.7.15.
 * Builtin bus presets don't need an entry in the user's personal index library.
 * Never removes a user-edited entry or an index used in the opened plan.
 */
export function referencedCustomIndexIds(root: unknown): Set<string> {
  const referenced = new Set<string>()
  const visited = new Set<object>()
  const stack: unknown[] = [root]

  while (stack.length) {
    const node = stack.pop()
    if (!node || typeof node !== 'object' || visited.has(node)) continue
    visited.add(node)
    if (Array.isArray(node)) {
      stack.push(...node)
      continue
    }
    const value = node as Record<string, unknown>
    const custom = value.$customLineIndex
    if (custom && typeof custom === 'object' && 'id' in custom
      && typeof custom.id === 'string') referenced.add(custom.id)
    stack.push(...Object.values(value))
  }

  return referenced
}

type LibraryIndex = {
  id: string
  mode: string
  shape: string
  prefix: string
  index: string
  suffix: string
  color: string
  image: string | null
}

export function removeUntouchedAutomaticBusIndices<T extends LibraryIndex>(
  personalLibrary: T[],
  originalAutomaticallyCreated: LibraryIndex[],
  referenced: Set<string>,
): T[] {
  const autoById = new Map(originalAutomaticallyCreated.map(entry => [entry.id, entry]))
  return personalLibrary.filter((entry) => {
    const template = autoById.get(entry.id)
    if (!template || referenced.has(entry.id)) return true
    // Exact match against the old auto-created entry. Respect personal changes.
    const unchanged = entry.mode === template.mode
      && entry.shape === template.shape
      && entry.prefix === template.prefix
      && entry.index === template.index
      && entry.suffix === template.suffix
      && entry.color === template.color
      && (entry.image ?? null) === (template.image ?? null)
    return !unchanged
  })
}
