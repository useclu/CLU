export const defaultNav=['file','edit','tools','community','undo','redo','customize','settings'] as const
export type NavId=typeof defaultNav[number]
export const defaultShortcuts={new:'Mod+n',open:'Mod+o',save:'Mod+s',export:'Mod+Shift+s',undo:'Mod+z',redo:'Mod+Shift+z',copy:'Mod+c',cut:'Mod+x',paste:'Mod+v',duplicate:'Mod+d',delete:'delete'}
export function normalizeNav(value:unknown):NavId[]{const next:NavId[]=[];if(Array.isArray(value)&&['file,edit,tools,undo,redo,library,community,customize,profile','file,edit,tools,undo,redo,profile,library,community,customize,settings','file,tools,edit,undo,redo,profile,community,customize,settings'].includes(value.join(',')))return [...defaultNav];if(Array.isArray(value))for(const id of value)if(defaultNav.includes(id)&&!next.includes(id))next.push(id);for(const id of defaultNav)if(!next.includes(id))next.push(id);return next}
export function readLayout(){let data:any={};try{data=JSON.parse(localStorage.getItem('clu.classic.layout.v1')||'{}')||{}}catch{}const shortcuts={...defaultShortcuts};const used=new Set<string>();for(const id of Object.keys(defaultShortcuts) as (keyof typeof defaultShortcuts)[]){const v=data.shortcuts?.[id];if(typeof v==='string'&&/^(?:Mod\+(?:Alt\+)?(?:Shift\+)?[^+]+|delete|backspace)$/.test(v)&&!used.has(v))shortcuts[id]=v;used.add(shortcuts[id])}return{nav:normalizeNav(data.nav),shortcuts}}
export { findStopSlot, cloneStop, containsArray, freeBranchForItems } from '../../core/schematic/topology-lookup.ts'

export function resolveSidePanel(customizing:boolean,menu:NavId|null,tools:boolean){return customizing?'customize':menu?'menu':tools?'tools':'tree'}


export type ShortcutAction=keyof typeof defaultShortcuts
type ShortcutEvent=Pick<KeyboardEvent,'metaKey'|'ctrlKey'|'altKey'|'shiftKey'|'key'>&Partial<Pick<KeyboardEvent,'isComposing'|'getModifierState'|'keyCode'|'repeat'>>
// Interpret the logical key (AZERTY/QWERTY), never its physical position.
// AltGr and IME input must not accidentally trigger project commands.
export function keyboardShortcut(e:ShortcutEvent){
 if(e.isComposing||e.keyCode===229||e.getModifierState?.('AltGraph')||['Dead','Process','Unidentified','Control','Meta','Alt','AltGraph','Shift'].includes(e.key))return ''
 return (e.metaKey||e.ctrlKey?'Mod+':'')+(e.altKey?'Alt+':'')+(e.shiftKey?'Shift+':'')+e.key.toLowerCase()
}
export function shortcutAction(shortcuts:typeof defaultShortcuts,e:Parameters<typeof keyboardShortcut>[0]):ShortcutAction|undefined{const key=keyboardShortcut(e);if(!key)return undefined;const action=(Object.keys(shortcuts) as ShortcutAction[]).find(id=>shortcuts[id]===key)??(key==='Mod+y'&&shortcuts.redo===defaultShortcuts.redo?'redo':undefined);return e.repeat&&action!=='undo'&&action!=='redo'?undefined:action}
