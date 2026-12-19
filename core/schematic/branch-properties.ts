/** Edit branch identity without changing its geometry or other branches. */
export function addBranchLine(branch: Branch, id: string, mode: Mode | null | undefined, color: string | null | undefined): void {
  branch.$branch.additionalLines ??= []
  branch.$branch.additionalLines.push({ id, mode: mode ?? 'RER', index: null, color: color ?? '#000000' })
}

export function deleteBranchLine(branch: Branch, id: string): void {
  const lines = branch.$branch.additionalLines
  if (!lines) return
  const index = lines.findIndex(line => line.id === id)
  if (index === -1) return
  lines.splice(index, 1)
  if (!lines.length && branch.$branch.primaryLineVisible === false) branch.$branch.primaryLineVisible = true
}

export function updateBranchLineMode(line: BranchAdditionalLine, mode: Mode | null): void {
  if (!mode || line.mode === mode) return
  line.mode = mode
  line.index = null
  line.color = '#000000'
}

export function updateBranchLineColor(line: BranchAdditionalLine, color: string | null): void {
  if (color) line.color = color
}
