import { withRequestDeadline,readResponseJson } from '../../../core/import-security.ts'
import { isCoordinates, type Coordinates } from '../../../core/geographic/model.ts'
export type PlaceResult = { label: string; coordinates: Coordinates }
export function parsePlaceResults(data: unknown): PlaceResult[] {
  if (!data || typeof data !== 'object' || !('features' in data) || !Array.isArray(data.features)) return []
  const results: PlaceResult[] = [], seen = new Set<string>()
  for (const feature of data.features) {
    const coords = feature?.geometry?.coordinates, p = feature?.properties
    if (feature?.geometry?.type !== 'Point' || !isCoordinates(coords) || !p) continue
    const label = typeof p.label === 'string' ? p.label : [p.name, p.city].filter(v => typeof v === 'string').join(', ')
    if (!label.trim()) continue
    const key = `${label}|${coords.join(',')}`
    if (seen.has(key)) continue
    seen.add(key); results.push({ label, coordinates: [coords[0], coords[1]] })
  }
  return results.slice(0,8)
}
export async function searchFrenchPlaces(query: string, signal: AbortSignal) {
  const q = query.trim(); if (q.length < 2) return []
  const url = new URL('https://data.geopf.fr/geocodage/search'); url.searchParams.set('q',q); url.searchParams.set('limit','8'); url.searchParams.set('index','address,poi')
  return withRequestDeadline(signal,12000,async signal=>{
    const response = await fetch(url, { signal }); if (!response.ok) throw new Error(`HTTP ${response.status}`)
    return parsePlaceResults(await readResponseJson(response,1024*1024))
  })
}
