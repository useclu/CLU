/**
 * Desserte-only availability. This compact catalogue keeps schematic presets
 * lazy-loaded; tests verify these exclusions against every bundled drawing.
 * Any new incompatible drawing is also checked on import.
 */
const empty=new Set(['BUS:bus-des-lacs','BUS:est-eclair','BUS:massy-champarts'])
const complex=new Set([
 'METRO:10','METRO:7bis',
 'RER:A','RER:C','RER:D',
 'TRAIN:H','TRAIN:J','TRAIN:L','TRAIN:N','TRAIN:P','TRAIN:R',
])
export type ServicePresetStatus='available'|'empty'|'complex'|'missing'
export function servicePresetStatus(key:string,hasDrawing:boolean):ServicePresetStatus{
 if(!hasDrawing)return 'missing'
 if(empty.has(key))return 'empty'
 if(complex.has(key))return 'complex'
 return 'available'
}
export function servicePresetReason(status:ServicePresetStatus):string{
 switch(status){
  case 'available':return 'Importer le tracé et les arrêts'
  case 'complex':return 'Tracé trop complexe pour ce format · indice seul'
  case 'empty':return 'Préréglage sans arrêt · indice seul'
  default:return 'Aucun tracé disponible · indice seul'
 }
}
