import { distanceMeters } from '../geometry.ts'
import { validateGeography, hasGeographicConnections, type Coordinates, type GeographicNetwork } from './model.ts'

/** Great-circle length in km, not track engineering length. */
export function distanceKm(a: Coordinates, b: Coordinates): number {
  return distanceMeters(a[1], a[0], b[1], b[0]) / 1000
}
export function geographicStatistics(network: GeographicNetwork) {
  validateGeography(network)
  const nodes = new Map(network.nodes.map(n => [n.id, n]))
  const lineLengths = new Map(network.lines.map(l => [l.id, 0]))
  const stationLines = new Map<string, Set<string>>()
  const edges = new Map<string, Set<string>>()
  const countedEdges = new Map<string, Set<string>>()
  let interstationKm = 0, intervals = 0
  const countedIntervals = new Set<string>()
  for (const p of network.paths) {
    let sinceStation = 0, previousStation = -1
    for (let i = 0; i < p.nodeIds.length; i++) {
      const id = p.nodeIds[i], node = nodes.get(id)!
      if (i > 0) {
        const previous = p.nodeIds[i - 1], length = distanceKm(nodes.get(previous)!.coordinates, node.coordinates)
        let counted=countedEdges.get(p.lineId); if(!counted){counted=new Set();countedEdges.set(p.lineId,counted)}
        const edgeKey=JSON.stringify([previous,id].sort())
        if(!counted.has(edgeKey)){counted.add(edgeKey);lineLengths.set(p.lineId, lineLengths.get(p.lineId)! + length)}
        sinceStation += length
        for (const [a,b] of [[previous,id],[id,previous]]) { if (!edges.has(a)) edges.set(a,new Set()); edges.get(a)!.add(b) }
      }
      if (node.station) {
        if (!stationLines.has(id)) stationLines.set(id,new Set())
        stationLines.get(id)!.add(p.lineId)
        if (previousStation >= 0) {const seq=p.nodeIds.slice(previousStation,i+1);const a=JSON.stringify(seq),b=JSON.stringify([...seq].reverse());const key=JSON.stringify([p.lineId,a<b?a:b]);if(!countedIntervals.has(key)){countedIntervals.add(key);interstationKm += sinceStation; intervals++}}
        sinceStation = 0; previousStation = i
      }
    }
  }
  return { totalKm: [...lineLengths.values()].reduce((a,b)=>a+b,0), lines: network.lines.length, stations: network.nodes.filter(n=>n.station).length, paths: network.paths.length, interchanges: network.nodes.filter(n=>n.station&&((stationLines.get(n.id)?.size??0)>1||hasGeographicConnections(n.station.details))).length, junctions: [...edges.values()].filter(s=>s.size>2).length, meanInterstationKm: intervals ? interstationKm/intervals : null, lineLengths: Object.fromEntries(lineLengths) }
}
