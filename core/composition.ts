import type { Project } from './project.ts'
import { documentSignature } from './document-signature.ts'

export const themes = {
  CLU: '#344c69', SNCF: '#a00069', RATP: '#2452a3', TCL: '#d51b35', RTM: '#1686af',
  ILÉVIA: '#d72235', STAR: '#2168ad', TBM: '#146e87', BIBUS: '#ea7828', TISSÉO: '#b62068', ASTUCE: '#195eb0',
} as const

export type Composition = {
  theme: keyof typeof themes
  title: string
  subtitle: string
  background: string
  ink: string
  accent: string
  width: number
  height: number
  stroke: number
  fontSize: number
  labels: boolean
  connections: boolean
  showHeader: boolean
}

export const defaultComposition: Composition = {
  theme: 'CLU', title: '', subtitle: 'Projet fictif', background: '#ffffff', ink: '#24364d', accent: themes.CLU,
  width: 1600, height: 900, stroke: 8, fontSize: 16, labels: true, connections: true, showHeader: true,
}

const validColor = (value: unknown) => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)
export function validateComposition(c: Composition) {
  if (!c || !Object.hasOwn(themes, c.theme) || typeof c.title !== 'string' || typeof c.subtitle !== 'string'
    || ![c.background, c.ink, c.accent].every(validColor)
    || !Number.isInteger(c.width) || c.width < 320 || c.width > 4096
    || !Number.isInteger(c.height) || c.height < 240 || c.height > 4096
    || !Number.isFinite(c.stroke) || c.stroke < 1 || c.stroke > 24
    || !Number.isFinite(c.fontSize) || c.fontSize < 8 || c.fontSize > 40
    || ![c.labels, c.connections, c.showHeader].every(value => typeof value === 'boolean')) {
    throw Error('Composition invalide')
  }
}

const esc = (value: string) => value.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[char]!))

export function renderComposition(project: Project, c: Composition, hidden: string[] = []) {
  validateComposition(c)
  const hiddenIds = new Set(hidden)
  const lines = project.lines.filter(line => !hiddenIds.has(line.id))
  // First visible line owns the station colour, just as in the original rendering.
  const stationColors = new Map<string, string>()
  for (const line of lines) {
    for (const id of line.stationIds) {
      if (!stationColors.has(id)) stationColors.set(id, line.color)
    }
  }
  const stations = project.stations.filter(station => stationColors.has(station.id))
  let minX = stations.length ? Infinity : 0
  let minY = minX
  let maxX = stations.length ? -Infinity : 0
  let maxY = maxX
  for (const station of stations) {
    minX = Math.min(minX, station.position.x)
    minY = Math.min(minY, station.position.y)
    maxX = Math.max(maxX, station.position.x)
    maxY = Math.max(maxY, station.position.y)
  }
  const dx = Math.max(1, maxX - minX)
  const dy = Math.max(1, maxY - minY)
  const top = c.showHeader ? Math.min(100, c.height * .23) : 0
  const pad = Math.min(100, c.width * .16, c.height * .18)
  const w = c.width - 2 * pad
  const h = c.height - top - 2 * pad
  const scale = Math.min(w / dx, h / dy)
  const coords = new Map(stations.map(station => [station.id, {
    x: pad + (w - dx * scale) / 2 + (station.position.x - minX) * scale,
    y: top + pad + (h - dy * scale) / 2 + (station.position.y - minY) * scale,
  }]))
  const header = c.showHeader
    ? `<rect width="${c.width}" height="${top}" fill="${c.accent}"/><text x="24" y="${top * .43}" font-size="${Math.min(28, top * .34)}" font-weight="700" fill="white">${esc(c.theme)}</text><text x="24" y="${top * .76}" font-size="${Math.min(18, top * .23)}" fill="white">${esc(c.title || project.name)} · ${esc(c.subtitle)}</text>`
    : ''
  const rails = lines.map(line => {
    const d = line.stationIds.map((id, i) => {
      const q = coords.get(id)!
      return `${i ? 'L' : 'M'}${q.x} ${q.y}`
    }).join(' ')
    return `<path d="${d}" fill="none" stroke="${line.color}" stroke-width="${c.stroke}" stroke-linecap="round" stroke-linejoin="round"/>`
  }).join('')
  const stops = stations.map(station => {
    const q = coords.get(station.id)!
    const label = c.labels ? `<text y="${-c.stroke - 8}" text-anchor="middle" font-size="${c.fontSize}" fill="${c.ink}">${esc(station.name)}</text>` : ''
    const connections = c.connections && station.connections.length ? `<text y="${c.stroke + c.fontSize}" text-anchor="middle" font-size="${c.fontSize * .8}" fill="${c.ink}">${esc(station.connections.join(' · '))}</text>` : ''
    return `<g transform="translate(${q.x} ${q.y})"><circle r="${c.stroke * .72}" fill="${c.background}" stroke="${stationColors.get(station.id)}" stroke-width="${Math.max(1, c.stroke * .28)}"/>${label}${connections}</g>`
  }).join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${c.width}" height="${c.height}" viewBox="0 0 ${c.width} ${c.height}" font-family="Arial, sans-serif"><rect width="100%" height="100%" fill="${c.background}"/>${header}${rails}${stops}<text x="${c.width - 12}" y="${c.height - 12}" font-size="12" text-anchor="end" fill="${c.ink}">${esc(documentSignature())} · Projet fictif</text></svg>`
}

export function geographicExport(project: Project) {
  const features: unknown[] = []
  const stationsById = new Map(project.stations.map(station => [station.id, station]))
  for (const station of project.stations) {
    if (station.coordinates) {
      features.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [station.coordinates.lng, station.coordinates.lat] }, properties: { id: station.id, name: station.name } })
    }
  }
  for (const line of project.lines) {
    const stations = line.stationIds.map(id => stationsById.get(id)!)
    if (stations.length >= 2 && stations.every(station => station.coordinates)) {
      features.push({ type: 'Feature', geometry: { type: 'LineString', coordinates: stations.map(station => [station.coordinates!.lng, station.coordinates!.lat]) }, properties: { id: line.id, name: line.name, color: line.color } })
    }
  }
  if (!features.length) throw Error('Aucune coordonnée géographique réelle dans ce projet')
  return { type: 'FeatureCollection', features }
}
