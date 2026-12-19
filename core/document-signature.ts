/** Local calendar date, deliberately independent of the saved project date. */
export function documentSignature(date = new Date()): string {
  const day = String(date.getDate()).padStart(2, '0')
  const month = String(date.getMonth() + 1).padStart(2, '0')
  return `CLU - useclu.pro - ${day}/${month}/${date.getFullYear()}`
}
