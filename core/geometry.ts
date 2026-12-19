const R=6371008.8
export function distanceMeters(lat1:number,lng1:number,lat2:number,lng2:number):number {
  if (![lat1,lng1,lat2,lng2].every(Number.isFinite) || Math.abs(lat1)>90 || Math.abs(lat2)>90 || Math.abs(lng1)>180 || Math.abs(lng2)>180) throw new Error('Coordonnées invalides')
  const r=Math.PI/180, a=Math.sin((lat2-lat1)*r/2)**2+Math.cos(lat1*r)*Math.cos(lat2*r)*Math.sin((lng2-lng1)*r/2)**2
  return 2*R*Math.asin(Math.sqrt(Math.min(1,Math.max(0,a))))
}
export async function loadGeometryEngine(url = '/core/clu_core.wasm') {
  try {
    const response=await fetch(url); if(!response.ok)throw new Error('WASM indisponible')
    const {instance}=await WebAssembly.instantiate(await response.arrayBuffer())
    const wasm=instance.exports.distance_meters as ((...coords:number[])=>number)|undefined
    if(typeof wasm !== 'function' || Math.abs(wasm(0,0,0,1)-distanceMeters(0,0,0,1))>0.01)throw new Error('ABI incompatible')
    return { backend:'rust-wasm' as const, distanceMeters:(a:number,b:number,c:number,d:number)=>{const v=wasm(a,b,c,d);if(!Number.isFinite(v))throw new Error('Coordonnées invalides');return v} }
  } catch { return { backend:'typescript' as const,distanceMeters } }
}
