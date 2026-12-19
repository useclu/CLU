import {parseSafeJson} from '../../core/import-security.ts'
import { normalizeIndexVisual, indexGraphic, type IndexVisual } from './index-visual.ts'
import { isCatalogOverride } from './catalog-services.ts'
/** Personal identities use existing renderer modes; never introduce unknown topology modes. */
export const TRANSPORT_CATALOG_KEY='clu.transport.catalog.v1'
export const RENDER_MODES=['BOAT','BRT','BUS','CABLE','METRO','NOCTILIEN','RER','TRAIN','TRAM','TRAM_TRAIN','FUNICULAR','VAL','VELO'] as const
export type PersonalTransport={id:string;name:string;network:string;renderMode:Mode;symbol:string;shape:'circle'|'square'|'rectangle';background:string;foreground:string;outline:string;icon:string|null;frame?:IndexVisual}
const hex=(v:unknown,fallback:string)=>typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v)?v:fallback
const str=(v:unknown,max=100)=>typeof v==='string'?v.trim().slice(0,max):''
export function safeTransportImage(v:unknown):string|null{return typeof v==='string'&&v.length<=3_000_000&&/^data:image\/(?:png|jpeg|webp|svg\+xml|avif);base64,[A-Za-z0-9+/=\r\n]+$/.test(v)?v:null}
export function normalizeTransport(v:unknown):PersonalTransport|null{
 if(!v||typeof v!=='object')return null
 const x=v as Record<string,unknown>,id=str(x.id),name=str(x.name),renderMode=x.renderMode as Mode
 if(!id||!name||!RENDER_MODES.includes(renderMode as typeof RENDER_MODES[number]))return null
 return {id,name,network:str(x.network),renderMode,symbol:str(x.symbol,12),shape:x.shape==='square'||x.shape==='rectangle'?x.shape:'circle',background:hex(x.background,'#ffffff'),foreground:hex(x.foreground,'#111111'),outline:hex(x.outline,'#111111'),icon:safeTransportImage(x.icon),...(normalizeIndexVisual(x.frame)?{frame:normalizeIndexVisual(x.frame)}:{})}
}
export function parseTransportCatalog(raw:string|null):PersonalTransport[]{try{const value=JSON.parse(raw||'[]');if(!Array.isArray(value))return [];const seen=new Set<string>();return value.flatMap(v=>{const m=normalizeTransport(v);if(!m||seen.has(m.id))return [];seen.add(m.id);return [m]})}catch{return []}}
const xml=(s:string)=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]!))
function originalTransportIcon(m:PersonalTransport):string{
 if(m.icon)return m.icon
 if(!m.symbol){const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect x="13" y="8" width="74" height="78" rx="18" fill="#ffffff" stroke="#222222" stroke-width="6"/><rect x="24" y="21" width="52" height="28" rx="5" fill="#222222"/><circle cx="32" cy="65" r="6"/><circle cx="68" cy="65" r="6"/><path d="M30 86 L20 97 M70 86 L80 97" stroke="#222222" stroke-width="6"/></svg>';return 'data:image/svg+xml;base64,'+btoa(svg)}
 const symbol=xml(m.symbol||''),w=m.shape==='rectangle'?144:100,rx=m.shape==='circle'?46:8
 const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="100" viewBox="0 0 ${w} 100"><rect x="3" y="3" width="${w-6}" height="94" rx="${rx}" fill="${m.background}" stroke="${m.outline}" stroke-width="4"/><text x="${w/2}" y="65" text-anchor="middle" font-family="sans-serif" font-size="${Math.min(46,Math.floor(w/(Math.max(1,(m.symbol||'').length)*.68)))}" font-weight="bold" fill="${m.foreground}">${symbol}</text></svg>`
 return `data:image/svg+xml;base64,${btoa(String.fromCharCode(...new TextEncoder().encode(svg)))}`
}
export function transportIcon(m:PersonalTransport):string{
 const original=originalTransportIcon(m);if(!m.frame)return original
 const graphic=indexGraphic('',m.background,m.frame),size=Math.min(graphic.width,graphic.height)*.4
 const svg=graphic.svg.replace('</svg>',`<image href="${original}" x="${(graphic.width-size)/2}" y="${(graphic.height-size)/2}" width="${size}" height="${size}" preserveAspectRatio="xMidYMid meet"/></svg>`)
 const bytes=new TextEncoder().encode(svg);let binary='';for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));return 'data:image/svg+xml;base64,'+btoa(binary)
}
export function readTransportCatalog(storage:Pick<Storage,'getItem'>):PersonalTransport[]{try{return parseTransportCatalog(storage.getItem(TRANSPORT_CATALOG_KEY))}catch{return []}}
export function writeTransportCatalog(storage:Pick<Storage,'setItem'>,modes:PersonalTransport[]){storage.setItem(TRANSPORT_CATALOG_KEY,JSON.stringify(modes));if(typeof window!=='undefined')window.dispatchEvent(new Event('clu-transport-catalog-change'))}
/** Import as copies with fresh IDs: existing projects and library references are never overwritten. */
export function importTransportIdentities(raw:string):{modes:PersonalTransport[];indices:CustomLineIndexDescription[]}{
 const input=parseSafeJson(raw,12*1024*1024) as {type?:string;modes:any[];indices:any[]};if(input?.type!=='CLU_TRANSPORT_IDENTITIES'||!Array.isArray(input.modes)||!Array.isArray(input.indices))throw new Error('Invalid identity archive')
 const original=parseTransportCatalog(JSON.stringify(input.modes));const ids=new Map(original.map(m=>[m.id,crypto.randomUUID()]));const modes=original.map(m=>({...m,id:ids.get(m.id)!}));const indices:CustomLineIndexDescription[]=[]
 for(const x of input.indices){if(!x||typeof x!=='object'||!RENDER_MODES.includes(x.mode)||!['CIRCLE','ROUNDED_SQUARE','LINES','RECTANGLE','CUT_RECTANGLE'].includes(x.shape))continue;const modeId=ids.get(x.transportModeId)??(typeof x.transportModeId==='string'&&isCatalogOverride(x.transportModeId)?x.transportModeId:undefined);if(x.transportModeId&&!modeId)continue;if(modeId&&modes.some(m=>m.id===modeId)&&modes.find(m=>m.id===modeId)?.renderMode!==x.mode)continue;indices.push({id:crypto.randomUUID(),mode:x.mode,shape:x.shape,index:str(x.index),prefix:str(x.prefix,30),suffix:str(x.suffix,30),color:hex(x.color,'#000000'),image:safeTransportImage(x.image),...(normalizeIndexVisual(x.visual)?{visual:normalizeIndexVisual(x.visual)}:{}),...(modeId?{transportModeId:modeId}:{})})}
 return {modes,indices}
}
export function modeIndices(indices:readonly CustomLineIndexDescription[],mode:Mode,personalId?:string){return indices.filter(i=>i.mode===mode&&(personalId?i.transportModeId===personalId:!i.transportModeId))}
