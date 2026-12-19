export const CATALOG_SERVICES=[{id:'TGV',name:'TGV',mode:'TRAIN',asset:'tgv'},{id:'TER',name:'TER',mode:'TRAIN',asset:'ter'},{id:'CAR',name:'Car longue distance',mode:'BUS',asset:'long_distance_bus'},{id:'FUNICULAIRE',name:'Funiculaire (service)',mode:'TRAM',asset:'funicular'},{id:'ROISSYBUS',name:'RoissyBus',mode:'BUS',asset:'roissybus'},{id:'ORLYBUS',name:'OrlyBus',mode:'BUS',asset:'orlybus'},{id:'CDGVAL',name:'CDGVAL',mode:'METRO',asset:'cdgval'},{id:'ORLYVAL',name:'Orlyval',mode:'METRO',asset:'orlyval'},{id:'CDG_EXPRESS',name:'CDG Express',mode:'TRAIN',asset:'cdg_express'}] as const
export const serviceKey=(id:string)=>`service:${id}`
export const builtinModeKey=(id:string)=>`mode:${id}`
export const isCatalogOverride=(id:string)=>id.startsWith('mode:')||id.startsWith('service:')
export function catalogIndexMatches(i:{mode:string;transportModeId?:string},mode:string|null,key?:string|null){return i.mode===mode&&(key?i.transportModeId===key:!i.transportModeId)}

/** Airport routes are lines. Keep historical service IDs for existing projects. */
export const AIRPORT_LINE_SERVICES = new Set<string>(['ROISSYBUS','ORLYBUS','CDGVAL','ORLYVAL','CDG_EXPRESS'])
export const CATALOG_TRANSPORT_MODES = CATALOG_SERVICES.filter(s=>!AIRPORT_LINE_SERVICES.has(s.id) && s.id !== 'FUNICULAIRE')
export function airportLineGroup(id:string|undefined,mode:string){return CATALOG_SERVICES.some(s=>AIRPORT_LINE_SERVICES.has(s.id)&&s.mode===mode&&serviceKey(s.id)===id)}

/** Display historical funicular indices under the existing funicular mode without changing their IDs or rendering mode. */
export function historicalFunicularLineGroup(id: string | undefined, mode: string): boolean {
  return mode === "FUNICULAR" && id === serviceKey("FUNICULAIRE")
}
