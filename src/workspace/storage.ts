import { openLocalDatabase } from '../../core/indexed-db.ts'
import { validateProject, type Project } from '../../core/index.ts'
const DATABASE='clu-v1', STORE='projects', KEY='workspace'
function open(): Promise<IDBDatabase> { return openLocalDatabase(DATABASE, STORE) }
export async function loadWorkspace():Promise<Project|undefined> {const db=await open();try{return await new Promise((resolve,reject)=>{const r=db.transaction(STORE,'readonly').objectStore(STORE).get(KEY);r.onsuccess=()=>{try{if(r.result!==undefined)validateProject(r.result);resolve(r.result)}catch(e){reject(e)}};r.onerror=()=>reject(r.error)})}finally{db.close()}}
export async function saveWorkspace(project:Project):Promise<void> {validateProject(project);const db=await open();try{await new Promise<void>((resolve,reject)=>{const tx=db.transaction(STORE,'readwrite');tx.objectStore(STORE).put(project,KEY);tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error)})}finally{db.close()}}

import { makeLibrary, validateLibrary, type Library } from './library'
const LIBRARY='library-v1'
export async function loadLibrary():Promise<Library|undefined>{const db=await open();try{return await new Promise((resolve,reject)=>{const r=db.transaction(STORE,'readonly').objectStore(STORE).get(LIBRARY);r.onsuccess=()=>{try{if(r.result!==undefined)validateLibrary(r.result);resolve(r.result)}catch(e){reject(e)}};r.onerror=()=>reject(r.error)})}finally{db.close()}}
export async function saveLibrary(projects:Project[],activeId:string):Promise<void>{const l=makeLibrary(projects,activeId);const db=await open();try{await new Promise<void>((resolve,reject)=>{const tx=db.transaction(STORE,'readwrite');tx.objectStore(STORE).put(l,LIBRARY);tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error)})}finally{db.close()}}
