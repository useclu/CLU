/** Geographic coordinates follow GeoJSON order: longitude, latitude. */
export type Coordinates = [longitude: number, latitude: number]
export type GeographicCamera = { center: Coordinates; zoom: number }
export type GeographicStyle = 'liberty' | 'dark' | 'positron' | 'ign'
export type GeographicStopDetails = Stop['$stop'] & { offLine?: boolean; terminusArrow?: boolean; terminusArrowText?: string | null; lineAfterStopMode?: Mode | null; lineAfterStopIndex?: LineIndex | null; lineAfterStopColor?: string | null }
export type GeographicStation = { name: string; schematicStopId?: string; details?: GeographicStopDetails }
export type GeographicNode = { id: string; coordinates: Coordinates; station?: GeographicStation }
export type GeographicLine = { id: string; name: string; color: string; mode?: string; index?: string; identity?: CustomLineIndex; schematicLineId?: string; hidden?: boolean; locked?: boolean; width?: number }
/** Shared nodes represent explicit junctions; a geometric crossing alone is not a junction. */
export type GeographicPath = { id: string; lineId: string; nodeIds: string[] }
export type GeographicNetwork = { schema: 1; nodes: GeographicNode[]; lines: GeographicLine[]; paths: GeographicPath[] }
export const emptyGeography = (): GeographicNetwork => ({ schema: 1, nodes: [], lines: [], paths: [] })
export const defaultGeographicCamera = (): GeographicCamera => ({ center: [2.48, 48.71], zoom: 8 })
export const isGeographicStyle = (v: unknown): v is GeographicStyle => v === 'liberty' || v === 'dark' || v === 'positron' || v === 'ign'
function record(v: unknown): v is Record<string, unknown> { return !!v && typeof v === 'object' && !Array.isArray(v) }
function finite(v: unknown): v is number { return typeof v === 'number' && Number.isFinite(v) }
function id(v: unknown): v is string { return typeof v === 'string' && v.trim().length > 0 }
export function isCoordinates(v: unknown): v is Coordinates {
  return Array.isArray(v) && v.length === 2 && finite(v[0]) && finite(v[1]) && v[0] >= -180 && v[0] <= 180 && v[1] >= -90 && v[1] <= 90
}
export function normalizeGeographicCamera(v: unknown): GeographicCamera | undefined {
  if (!record(v) || !isCoordinates(v.center) || !finite(v.zoom)) return undefined
  return { center: [v.center[0], Math.max(-85.051129, Math.min(85.051129, v.center[1]))], zoom: Math.min(20, Math.max(0, v.zoom)) }
}
export function validateGeography(v: unknown): asserts v is GeographicNetwork {
  if (!record(v) || v.schema !== 1 || !Array.isArray(v.nodes) || !Array.isArray(v.lines) || !Array.isArray(v.paths)) throw new Error('Invalid geographic network')
  const nodes = new Set<string>(), lines = new Set<string>(), paths = new Set<string>()
  for (const node of v.nodes) {
    if (!record(node) || !id(node.id) || nodes.has(node.id) || !isCoordinates(node.coordinates)) throw new Error('Invalid geographic node')
    if (node.station !== undefined && (!record(node.station) || typeof node.station.name !== 'string' || (node.station.schematicStopId !== undefined && !id(node.station.schematicStopId)))) throw new Error('Invalid geographic station')
    if (record(node.station) && node.station.details !== undefined) {
      const d = node.station.details
      if (!record(d) || d.name !== node.station.name || !Array.isArray(d.connections)) throw new Error('Invalid station details')
      for (const c of d.connections) {
        if (!record(c) || !id(c.id)) throw new Error('Invalid station connection')
        const mode = '$modeConnection' in c
        if (mode === ('$serviceConnection' in c)) throw new Error('Invalid station connection type')
        const group = mode ? c.$modeConnection : c.$serviceConnection
        const elementKey = mode ? '$modeConnectionElement' : '$serviceConnectionElement'
        const otherKey = mode ? '$serviceConnectionElement' : '$modeConnectionElement'
        if (!record(group) || !Array.isArray(group.elements) || group.elements.some(e=>!record(e)||!id(e.id)||!record(e[elementKey])||otherKey in e)) throw new Error('Invalid station connection elements')
        if (mode && group.customConnections !== undefined && group.customConnections !== null && (!Array.isArray(group.customConnections)||group.customConnections.some(x=>!record(x)||typeof x.image!=='string'))) throw new Error('Invalid custom station connections')
      }
      if (d.customConnections !== undefined && d.customConnections !== null && (!Array.isArray(d.customConnections)||d.customConnections.some(x=>!record(x)||typeof x.image!=='string'))) throw new Error('Invalid custom station connections')
      if (d.nameStyle !== undefined && (!record(d.nameStyle) || (d.nameStyle.images !== undefined && (!Array.isArray(d.nameStyle.images) || d.nameStyle.images.some(i=>!record(i)||!id(i.id)||typeof i.image!=='string'||!finite(i.imageSize)))))) throw new Error('Invalid station images')
    }
    nodes.add(node.id)
  }
  for (const line of v.lines) {
    if (!record(line) || !id(line.id) || lines.has(line.id) || typeof line.name !== 'string' || typeof line.color !== 'string' || !/^#[0-9a-f]{6}$/i.test(line.color)) throw new Error('Invalid geographic line')
    for (const key of ['mode', 'index', 'schematicLineId']) if (line[key] !== undefined && typeof line[key] !== 'string') throw new Error('Invalid geographic line metadata')
    if(line.identity!==undefined&&(!record(line.identity)||!id(line.identity.mode)||!record(line.identity.$customLineIndex)||!id(line.identity.$customLineIndex.id)))throw new Error('Invalid geographic line identity')
    for (const key of ['hidden', 'locked']) if (line[key] !== undefined && typeof line[key] !== 'boolean') throw new Error('Invalid geographic line flags')
    if (line.width !== undefined && (!finite(line.width) || line.width < 1 || line.width > 20)) throw new Error('Invalid geographic line width')
    lines.add(line.id)
  }
  for (const path of v.paths) {
    if (!record(path) || !id(path.id) || paths.has(path.id) || !id(path.lineId) || !lines.has(path.lineId) || !Array.isArray(path.nodeIds) || path.nodeIds.length < 2 || path.nodeIds.some(n => !nodes.has(n))) throw new Error('Invalid geographic path')
    paths.add(path.id)
  }
}
/** Index the distinct lines serving each node; crossing paths without a shared node do not count. */
export function geographicServedLines(network: GeographicNetwork): Map<string, GeographicLine[]> {
  const lines = new Map(network.lines.map(l=>[l.id,l])), memberships = new Map<string, Map<string, GeographicLine>>()
  for(const p of network.paths){const line=lines.get(p.lineId);if(!line)continue;for(const id of p.nodeIds){let m=memberships.get(id);if(!m){m=new Map();memberships.set(id,m)}m.set(line.id,line)}}
  return new Map([...memberships].map(([id,m])=>[id,[...m.values()]]))
}
/** Empty groups created by the correspondence editor are not a real interchange. */
export function hasGeographicConnections(details?: GeographicStopDetails): boolean {
  if(!details)return false
  return !!(Array.isArray(details.customConnections)&&details.customConnections.some(c=>typeof c?.image==='string'&&!!c.image.trim())) || details.connections.some(c=>{
    if('$modeConnection' in c){const m=c.$modeConnection;return !!m.mode||!!m.customPictogram?.image||m.elements.some(e=>!!e.$modeConnectionElement.lineIndex||!!e.$modeConnectionElement.customPictogram?.image)||!!(Array.isArray(m.customConnections)&&m.customConnections.some(c=>typeof c?.image==='string'&&!!c.image.trim()))}
    return c.$serviceConnection.elements.some(e=>!!e.$serviceConnectionElement.service)
  })
}
export function geographicFeatures(network: GeographicNetwork) {
  validateGeography(network)
  const nodes = new Map(network.nodes.map(n => [n.id, n])), lines = new Map(network.lines.map(l => [l.id, l])), served=geographicServedLines(network)
  return { type: 'FeatureCollection' as const, features: [
    ...network.paths.flatMap(p => {
      const line = lines.get(p.lineId)!
      const feature = (id: string, ids: string[], color: string) => ({ type: 'Feature' as const, id, geometry: { type: 'LineString' as const, coordinates: ids.map(n => [...nodes.get(n)!.coordinates]) }, properties: { kind: 'path', lineId: p.lineId, color, width: line.width ?? 5, name: line.name } })
      const hasTransition = p.nodeIds.slice(0,-1).some(id => transitionColor(nodes.get(id)!.station?.details))
      if (!hasTransition) return [feature(p.id,p.nodeIds,line.color)]
      let color = line.color
      return p.nodeIds.slice(1).map((id,i) => {
        const from = nodes.get(p.nodeIds[i])!
        if (from.station) color = transitionColor(from.station.details) ?? line.color
        return feature(`${p.id}:${i}`, [from.id,id], color)
      })
    }),
    ...geographicStationFeatures(network,served),
  ] }
}

/** Shared station rendering for canonical export and geographic display. */
export function geographicStationFeatures(network:GeographicNetwork,served=geographicServedLines(network)){
 return network.nodes.filter(n => n.station).map(n => ({ type: 'Feature' as const, id: n.id, geometry: { type: 'Point' as const, coordinates: [...n.coordinates] }, properties: { kind: 'station', name: n.station!.name, color:(served.get(n.id)?.length??0)>1?'#253448':served.get(n.id)?.[0]?.color??'#253448', rich: !!n.station!.details || (served.get(n.id)?.length??0)>1, interchange: (served.get(n.id)?.length??0)>1 || hasGeographicConnections(n.station!.details), future: !!n.station!.details?.future, closed: !!n.station!.details?.closed, terminus: !!n.station!.details?.terminus, offLine: !!n.station!.details?.offLine, urbanBubble: !!n.station!.details?.urbanBubble, outOfFareZone: !!n.station!.details?.outOfFareZone } }))
}

function transitionColor(d?: GeographicStopDetails): string | undefined { return d?.lineAfterStopMode && typeof d.lineAfterStopColor === 'string' && /^#[0-9a-f]{6}$/i.test(d.lineAfterStopColor) ? d.lineAfterStopColor : undefined }
export function geographicStopDraft(node: GeographicNode): Stop {
  if (!node.station) throw new Error('station-missing')
  const details = node.station.details ? JSON.parse(JSON.stringify(node.station.details)) : {}
  return { id: node.id, $stop: { subtitle:null, placeName:null, accessible:'undefined', preventSubtitleOverlapping:false, interestPoint:false, terminus:false, closed:false, future:false, reverse:false, connections:[], ...details, name:node.station.name } }
}
