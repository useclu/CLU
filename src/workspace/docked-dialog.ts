import type { InjectionKey, Ref } from 'vue'
export type DockedDialogEntry={id:string;close:()=>void}
export type DockedDialogHost={active:Ref<string|null>;open:(entry:DockedDialogEntry)=>void;remove:(id:string)=>void}
export const dockedDialogKey:InjectionKey<DockedDialogHost>=Symbol('CLU docked dialogs')
export function pushDockedDialog<T extends {id:string}>(stack:T[],entry:T):T[]{return [...stack.filter(x=>x.id!==entry.id),entry]}
