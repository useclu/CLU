import { assertSafeData } from '../../core/import-security.ts'
import { parseCatalogue, safeSocial, type LibraryType, type LibraryProject } from './library-catalogue.ts'
import { prepareLibraryImport } from './library-import.ts'
export const SHARE_LIMIT = 24 * 1024 * 1024
export const COVER_LIMIT = 8 * 1024 * 1024
export type ShareFields = {title:string;author:string;description:string;social:string}
export type ShareSource = {name:string;type:LibraryType;project:unknown;cover?:string}
export type SharePackage = {format:'clu-share';version:1;id:string;type:LibraryType;title:string;author:string;description:string;social?:string;date:string;project:unknown;cover:string}
const clean=(v:unknown,n:number)=>typeof v==='string'?v.trim().slice(0,n):''
export function validateCover(data:unknown):string{
 if(typeof data!=='string'||data.length>COVER_LIMIT||!/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(data))throw Error('Couverture PNG invalide ou trop volumineuse.')
 let bytes:string;try{bytes=atob(data.slice(22))}catch{throw Error('Couverture PNG invalide.')}
 if(bytes.length<45||bytes.slice(0,8)!=='\x89PNG\r\n\x1a\n'||bytes.slice(12,16)!=='IHDR'||bytes.slice(-8,-4)!=='IEND')throw Error('Couverture PNG invalide.')
 const n=(i:number)=>bytes.charCodeAt(i)*16777216+bytes.charCodeAt(i+1)*65536+bytes.charCodeAt(i+2)*256+bytes.charCodeAt(i+3)
 const w=n(16),h=n(20);if(!w||!h||w>4096||h>4096||w*h>16000000)throw Error('Dimensions de couverture invalides.')
 return data
}
export function validateShare(raw:unknown):SharePackage{
 assertSafeData(raw)
 if(!raw||typeof raw!=='object')throw Error('Partage incompatible.')
 const v=raw as SharePackage
 if(v.format!=='clu-share'||v.version!==1||typeof v.id!=='string'||!/^[a-zA-Z0-9_-]{1,100}$/.test(v.id))throw Error('Format de partage incompatible.')
 const title=clean(v.title,160),author=clean(v.author,100)||'CLU',description=clean(v.description,4000),social=safeSocial(v.social)
 if(!title||!description)throw Error('Le nom et la description sont requis.')
 if(v.social&&!social)throw Error('Le lien social doit commencer par https://.')
 const cover=validateCover(v.cover)
 const item:LibraryProject={id:v.id,title,author,description,social,date:v.date,type:v.type,image:`projets/${v.id}.png`,file:`projets/${v.id}.clu`}
 parseCatalogue({version:1,projects:[item]})
 // Same format checks as direct import, without modifying the original project.
 prepareLibraryImport(item,v.project)
 return {format:'clu-share',version:1,id:v.id,type:v.type,title,author,description,...(social?{social}:{}),date:v.date,project:v.project,cover}
}
export function makeShare(source:ShareSource,fields:ShareFields,cover:string):SharePackage{
 const v=validateShare({format:'clu-share',version:1,id:crypto.randomUUID(),type:source.type,title:fields.title,author:fields.author,description:fields.description,social:fields.social,date:new Date().toISOString().slice(0,10),project:source.project,cover})
 if(new TextEncoder().encode(JSON.stringify(v)).length>SHARE_LIMIT)throw Error('Fichier de partage trop volumineux (24 Mo maximum).')
 return v
}
