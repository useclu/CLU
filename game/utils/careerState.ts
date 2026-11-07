import type { GameSave } from '../types/game'
import type { GameTransportMode } from '../types/network'

/** Modes imposés par le contrat de carrière en cours. Vide : tous les modes. */
export function allowedModesInSave(save: GameSave | null | undefined): GameTransportMode[] {
  const career = save?.data?.career
  if (career && career.status === 'ACTIVE' && !career.freePlay) return career.contract.allowedModes
  return []
}

export function canUseModeInSave(save: GameSave | null | undefined, mode: GameTransportMode) {
  const allowed = allowedModesInSave(save)
  return !allowed.length || allowed.includes(mode)
}
