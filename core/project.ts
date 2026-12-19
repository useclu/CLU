import { parseSafeJson } from './import-security.ts'
import { validateComposition, type Composition } from './composition.ts'
export type Point = { x: number; y: number }
export type Station = { id: string; name: string; position: Point; connections: string[]; coordinates?: { lat: number; lng: number } }
export type TransitLine = { id: string; name: string; color: string; mode: string; stationIds: string[]; transportService?: string; formatStyle?: 'RATP'|'SNCF'; lineStyle?: 'PLAIN'|'STRIPED' }
export type Project = { format: 'clu'; schema: 1; id: string; name: string; stations: Station[]; lines: TransitLine[]; composition?: Composition }
export type Action = { type: 'station.add'; lineId: string; station: Station } | { type: 'station.rename'; id: string; name: string } | { type: 'station.move'; id: string; position: Point } | { type: 'station.remove'; id: string } | { type: 'line.add'; line: TransitLine } | { type: 'line.update'; id: string; name: string; color: string; mode: string; transportService?: string; formatStyle?: 'RATP'|'SNCF'; lineStyle?: 'PLAIN'|'STRIPED' } | { type: 'line.attach'; lineId: string; stationId: string } | { type: 'station.connections'; id: string; connections: string[] } | { type: 'project.rename'; name: string } | { type:'composition.update'; composition:Composition } | { type:'batch'; actions:Action[] }
const validId = (v: unknown): v is string => typeof v === 'string' && v.length > 0
const validName = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0
const validPoint = (v: unknown): v is Point => !!v && typeof v === 'object' && Number.isFinite((v as Point).x) && Number.isFinite((v as Point).y)
export function validateProject(v: unknown): asserts v is Project {
  if (!v || typeof v !== 'object') throw new Error('Projet invalide')
  const p = v as Project
  if (p.format !== 'clu' || p.schema !== 1 || !validId(p.id) || !validName(p.name) || !Array.isArray(p.stations) || !Array.isArray(p.lines)) throw new Error('Format CLU V1 non reconnu')
  if(p.composition!==undefined)validateComposition(p.composition)
  const stations = new Set<string>(), lines = new Set<string>()
  for (const s of p.stations) {
    if (!s || !validId(s.id) || stations.has(s.id) || !validName(s.name) || !validPoint(s.position) || !Array.isArray(s.connections) || !s.connections.every(validName)) throw new Error('Station invalide')
    if (s.coordinates && (!Number.isFinite(s.coordinates.lat) || Math.abs(s.coordinates.lat)>90 || !Number.isFinite(s.coordinates.lng) || Math.abs(s.coordinates.lng)>180)) throw new Error('Coordonnées invalides')
    stations.add(s.id)
  }
  for (const l of p.lines) {
    if (!l || !validId(l.id) || lines.has(l.id) || !validName(l.name) || !validName(l.mode) || !/^#[0-9a-f]{6}$/i.test(l.color) || !Array.isArray(l.stationIds) || !l.stationIds.every(id => stations.has(id))) throw new Error('Ligne invalide')
    if(l.transportService!==undefined && typeof l.transportService!=='string' || l.formatStyle!==undefined && !['RATP','SNCF'].includes(l.formatStyle) || l.lineStyle!==undefined && !['PLAIN','STRIPED'].includes(l.lineStyle)) throw new Error('Style de ligne invalide')
    lines.add(l.id)
  }
}
export const newId = () => {
  if (typeof globalThis.crypto.randomUUID === 'function') return globalThis.crypto.randomUUID()
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16)); bytes[6]=(bytes[6]&15)|64; bytes[8]=(bytes[8]&63)|128
  const hex=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join(''); return `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`
}
export function createProject(): Project { return { format:'clu', schema:1, id:newId(), name:'Mon projet', stations:[], lines:[] } }
export function applyAction(project: Project, action: Action): Project {
  if(action.type==='batch')return action.actions.reduce(applyAction,project)
  const p = structuredClone(project)
  const station = (id: string) => { const s = p.stations.find(s=>s.id===id); if (!s) throw new Error('Station introuvable'); return s }
  const line = (id: string) => { const l = p.lines.find(l=>l.id===id); if (!l) throw new Error('Ligne introuvable'); return l }
  switch(action.type) {
    case 'station.add': line(action.lineId).stationIds.push(action.station.id); p.stations.push(structuredClone(action.station)); break
    case 'station.rename': station(action.id).name=action.name.trim(); break
    case 'station.move': station(action.id).position={...action.position}; break
    case 'station.remove': station(action.id); p.stations=p.stations.filter(s=>s.id!==action.id); for(const l of p.lines) l.stationIds=l.stationIds.filter(id=>id!==action.id); break
    case 'station.connections': station(action.id).connections=[...new Set(action.connections.map(c=>c.trim()).filter(Boolean))]; break
    case 'line.add': p.lines.push(structuredClone(action.line)); break
    case 'line.update': { const {type,id,...fields}=action; Object.assign(line(id), {...fields,name:fields.name.trim(),mode:fields.mode.trim()}); break }
    case 'line.attach': station(action.stationId); if (!line(action.lineId).stationIds.includes(action.stationId)) line(action.lineId).stationIds.push(action.stationId); break
    case 'composition.update': p.composition=structuredClone(action.composition); break
    case 'project.rename': p.name=action.name.trim(); break
    default: throw new Error('Action inconnue')
  }
  validateProject(p); return p
}
export function importProject(text: string): Project { const p: unknown=parseSafeJson(text); validateProject(p); return p }
export function createHistory(initial: Project) {
  validateProject(initial); let current=structuredClone(initial); const past: Project[]=[], future: Project[]=[]
  return {
    get current(){return current}, get versions(){return [...past,current,...future.slice().reverse()]}, get canUndo(){return past.length>0}, get canRedo(){return future.length>0},
    dispatch(action: Action){ const next=applyAction(current,action); past.push(current); if(past.length>100)past.shift(); future.length=0; current=next; return current },
    undo(){if(past.length){future.push(current);current=past.pop()!}return current},
    redo(){if(future.length){past.push(current);current=future.pop()!}return current}
  }
}
