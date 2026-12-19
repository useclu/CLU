/** Common trust boundary for imported JSON; no changes to the editor's data model. */
export const PROJECT_IMPORT_LIMIT = 32 * 1024 * 1024
export const PROFILE_IMPORT_LIMIT = 64 * 1024 * 1024
export const CATALOGUE_IMPORT_LIMIT = 8 * 1024 * 1024
const forbidden = new Set(['__proto__', 'constructor', 'prototype'])
export const isSafeRecordKey = (value: unknown): value is string => typeof value==='string' && value.length>0 && !forbidden.has(value)
const tooLarge = () => Error('Fichier trop volumineux.')
export function assertSafeData(value: unknown): void {
  const stack: {value: unknown; depth: number}[] = [{value, depth:0}]
  let count=0
  while(stack.length){
    const item=stack.pop()!
    if(++count>1_000_000 || item.depth>100) throw Error('Données trop complexes.')
    const v=item.value
    if(typeof v==='number' && !Number.isFinite(v)) throw Error('Nombre invalide.')
    if(v===null || typeof v!=='object') continue
    const keys=Object.keys(v)
    if(keys.length>1_000_000-count-stack.length) throw Error('Données trop complexes.')
    for(const key of keys){
      if(forbidden.has(key)) throw Error('Clé interdite dans les données importées.')
      stack.push({value:(v as Record<string,unknown>)[key],depth:item.depth+1})
    }
  }
}
/** Count UTF-8 bytes without allocating another copy of a possibly huge import. */
export function fitsUtf8Limit(text:string,limit:number):boolean{
  if(text.length>limit)return false
  // Every UTF-16 code unit uses at most three UTF-8 bytes.
  if(text.length*3<=limit)return true
  let bytes=0
  for(let i=0;i<text.length;i++){
    const c=text.charCodeAt(i)
    if(c<0x80)bytes++
    else if(c<0x800)bytes+=2
    else if(c>=0xd800&&c<=0xdbff&&i+1<text.length&&text.charCodeAt(i+1)>=0xdc00&&text.charCodeAt(i+1)<=0xdfff){bytes+=4;i++}
    else bytes+=3
    if(bytes>limit)return false
  }
  return true
}
/** Bound both the connection and body read. Preserve caller cancellation; no
 * retries on invalid or partial input and no stale result after expiration. */
export async function withRequestDeadline<T>(signal:AbortSignal|undefined,timeoutMs:number,action:(signal:AbortSignal)=>Promise<T>):Promise<T>{
  const controller=new AbortController()
  const cancel=()=>controller.abort(signal?.reason)
  if(signal?.aborted)cancel()
  else signal?.addEventListener('abort',cancel,{once:true})
  const timer=setTimeout(()=>controller.abort(Error('Délai de chargement dépassé.')),timeoutMs)
  try{controller.signal.throwIfAborted();const result=await action(controller.signal);controller.signal.throwIfAborted();return result}
  finally{clearTimeout(timer);signal?.removeEventListener('abort',cancel)}
}
export function parseSafeJson(text:string, limit=PROJECT_IMPORT_LIMIT): unknown {
  if(typeof text!=='string' || !fitsUtf8Limit(text,limit)) throw tooLarge()
  const raw:unknown=JSON.parse(text)
  assertSafeData(raw)
  return raw
}
export async function readImportText(file:Pick<Blob,'size'|'text'>,limit=PROJECT_IMPORT_LIMIT):Promise<string>{
  if(file.size>limit)throw tooLarge()
  const text=await file.text()
  if(!fitsUtf8Limit(text,limit))throw tooLarge()
  return text
}
/** Check actual streamed bytes even when Content-Length is missing or misleading. */
export async function readResponseJson(response:Response,limit=PROJECT_IMPORT_LIMIT):Promise<unknown>{
  const declared=Number(response.headers.get('content-length'))
  if(declared>limit){await response.body?.cancel().catch(()=>{});throw tooLarge()}
  if(!response.body) return parseSafeJson(await response.text(),limit)
  const reader=response.body.getReader(), decoder=new TextDecoder('utf-8',{fatal:true})
  let size=0;const parts:string[]=[]
  try{
    while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>limit)throw tooLarge();parts.push(decoder.decode(value,{stream:true}))}
    parts.push(decoder.decode())
    const raw:unknown=JSON.parse(parts.join(''))
    assertSafeData(raw)
    return raw
  }catch(error){await reader.cancel().catch(()=>{});throw error}finally{reader.releaseLock()}
}
