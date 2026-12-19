import type { NativeElement, NativeTool } from '../../core/schematic/nativeBranch.ts'

export type PlacementPoint = { x: number; y: number }
export type PlacementStart = { id: number; type: NativeTool; item: NativeElement; start: PlacementPoint; source: Element }
export type PlacementPointer = Pick<PointerEvent, 'pointerId' | 'clientX' | 'clientY' | 'preventDefault'>
export type PlacementEditor = {
  armPlacement: (start: PlacementStart) => boolean
  movePlacement: (event: PlacementPointer) => void
  finishPlacement: (event: PlacementPointer) => void
  cancelPlacement: () => void
}
export type PlacementDestination = { id: string; editor: PlacementEditor }

/** A shared tool has exactly one owner. A different pane can reuse the same
 * pointer gesture, but never its preview, coordinates or project snapshot. */
export function createSharedPlacement(resolve: (p: PlacementPoint) => PlacementDestination | null, changed: (id: string | null) => void = () => {}) {
  let gesture: PlacementStart | null = null
  let owner: PlacementDestination | null = null
  const clearOwner = () => {
    if (!owner) return
    const previous = owner
    owner = null
    previous.editor.cancelPlacement()
    changed(null)
  }
  function cancel() {
    gesture = null
    clearOwner()
  }
  function begin(start: PlacementStart) {
    if (gesture) return false
    gesture = start
    return true
  }
  function move(event: PlacementPointer) {
    const g = gesture
    if (!g || event.pointerId !== g.id) return
    const p = { x: event.clientX, y: event.clientY }
    if (!owner && Math.hypot(p.x - g.start.x, p.y - g.start.y) < 4) return
    event.preventDefault()
    const destination = resolve(p)
    if (owner && (!destination || destination.id !== owner.id || destination.editor !== owner.editor)) clearOwner()
    if (!owner && destination && destination.editor.armPlacement(g)) {
      owner = destination
      changed(owner.id)
    }
    owner?.editor.movePlacement(event)
  }
  function finish(event: PlacementPointer) {
    if (!gesture || event.pointerId !== gesture.id) return
    const g=gesture
    const destination = resolve({ x: event.clientX, y: event.clientY })
    // A fast release can arrive before the next pointermove. For all tools the
    // release is itself sufficient to resolve and arm the destination pane.
    if (destination && Math.hypot(event.clientX-g.start.x,event.clientY-g.start.y)>=4 && (!owner||owner.id!==destination.id||owner.editor!==destination.editor)) {
      clearOwner()
      if(destination.editor.armPlacement(g)) { owner=destination; changed(owner.id); owner.editor.movePlacement(event) }
    }
    const previous = owner
    gesture = null
    owner = null
    try {
      if (previous && destination?.id === previous.id && destination.editor === previous.editor) previous.editor.finishPlacement(event)
      else previous?.editor.cancelPlacement()
    } finally { changed(null) }
  }
  return { begin, move, finish, cancel, get pointerId() { return gesture?.id ?? null }, get source() { return gesture?.source ?? null } }
}
