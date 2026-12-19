/** Static public catalogue; bookmarks belong to this browser only. */
export const BOOKMARK_KEY = 'clu.library.bookmarks.v1'
export const LIBRARY_TYPES = ['schematic', 'geographic', 'service'] as const
export type LibraryType = typeof LIBRARY_TYPES[number]
export type LibraryFilter = 'all' | 'saved' | LibraryType
export interface LibraryProject {
  id: string; title: string; author: string; type: LibraryType; description: string;
  date: string; image: string; file: string; social?: string
}
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const clean = (v: unknown, max: number) => typeof v === 'string' ? v.trim().slice(0,max) : ''
// Only static files from the catalogue directory, not executable or remote URLs.
export function safeLibraryPath(value: unknown, kind: 'image' | 'file'): string | undefined {
  if (typeof value !== 'string' || !/^projets\/[a-zA-Z0-9_-]+\.[a-zA-Z0-9]+$/.test(value)) return
  if (!(kind === 'image' ? /\.(png|jpe?g|webp)$/i : /\.clu$/i).test(value)) return
  return value
}
export function safeSocial(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.length > 2048) return
  try { const url = new URL(value); if (url.protocol === 'https:' && !url.username && !url.password) return url.href } catch { /* invalid link */ }
}
/** A readable social link, with an icon selected only from the actual HTTPS host. */
export function socialPresentation(value: unknown): {label:string;icon:string}|undefined {
  const safe=safeSocial(value)
  if(!safe)return
  const url=new URL(safe), host=url.hostname.toLowerCase().replace(/^www\./,'')
  const first=url.pathname.split('/').filter(Boolean)[0]??''
  const handle=/^@?[a-zA-Z0-9_.-]{1,100}$/.test(first)?'@'+first.replace(/^@/,''):''
  if(['x.com','twitter.com','mobile.twitter.com'].includes(host))return {icon:'twitter',label:handle&&!['home','i','intent','share','search','explore','hashtag'].includes(first.toLowerCase())?handle:'X / Twitter'}
  if(['instagram.com','m.instagram.com'].includes(host))return {icon:'instagram',label:handle&&!['p','reel','reels','stories','explore','accounts'].includes(first.toLowerCase())?handle:'Instagram'}
  if(['tiktok.com','m.tiktok.com','vm.tiktok.com'].includes(host))return {icon:'tiktok',label:first.startsWith('@')&&handle?handle:'TikTok'}
  if(['youtube.com','m.youtube.com','youtu.be'].includes(host))return {icon:'youtube',label:first.startsWith('@')&&handle?handle:'YouTube'}
  if(['facebook.com','m.facebook.com','fb.com'].includes(host))return {icon:'facebook',label:'Facebook'}
  if(['linkedin.com','fr.linkedin.com'].includes(host))return {icon:'linkedin',label:'LinkedIn'}
  if(['discord.com','discord.gg','discordapp.com'].includes(host))return {icon:'discord',label:'Discord'}
  return {icon:'link',label:host}
}
export function parseCatalogue(raw: unknown): LibraryProject[] {
  if (!object(raw) || raw.version !== 1 || !Array.isArray(raw.projects)) throw Error('Invalid catalogue')
  const seen = new Set<string>()
  return raw.projects.map((v): LibraryProject => {
    if (!object(v)) throw Error('Invalid catalogue entry')
    const id=clean(v.id,100), title=clean(v.title,160), author=clean(v.author,100), description=clean(v.description,4000), date=clean(v.date,10)
    const image=safeLibraryPath(v.image,'image'), file=safeLibraryPath(v.file,'file')
    if (!/^[a-zA-Z0-9_-]+$/.test(id) || seen.has(id) || !title || !author || !LIBRARY_TYPES.includes(v.type as LibraryType) || !image || !file || !/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date)) || new Date(date).toISOString().slice(0,10)!==date) throw Error('Invalid catalogue entry: '+id)
    seen.add(id)
    return {id,title,author,type:v.type as LibraryType,description,date,image,file,social:safeSocial(v.social)}
  }).sort((a,b)=>b.date.localeCompare(a.date)||a.title.localeCompare(b.title))
}
const searchText = (v: string) => v.normalize('NFD').replace(/\p{Diacritic}/gu,'').toLocaleLowerCase().trim()
/** The catalogue is immutable between downloads. Normalize descriptions once,
 * not on every keypress or bookmark toggle. */
export function indexLibrary(projects: readonly LibraryProject[]) {
  return projects.map(project=>({project,text:searchText(`${project.title} ${project.author} ${project.description}`)}))
}
export function searchLibrary(index: ReturnType<typeof indexLibrary>, filter: LibraryFilter, query:string,saved:ReadonlySet<string>):LibraryProject[]{
  const words=searchText(query).split(/\s+/).filter(Boolean)
  return index.filter(({project:p,text})=>(filter==='all'||(filter==='saved'?saved.has(p.id):p.type===filter))&&words.every(w=>text.includes(w))).map(({project})=>project)
}
export function filterLibrary(projects: readonly LibraryProject[], filter: LibraryFilter, query: string, saved: readonly string[]): LibraryProject[] {
  return searchLibrary(indexLibrary(projects),filter,query,new Set(saved))
}
export function parseBookmarks(raw: string|null): string[] {
  try {const v:unknown=JSON.parse(raw??'[]');return Array.isArray(v)?[...new Set(v.filter((id):id is string=>typeof id==='string'&&/^[a-zA-Z0-9_-]{1,100}$/.test(id)))]:[]} catch{return []}
}
export function toggleBookmark(saved: readonly string[], id: string): string[] {
  return saved.includes(id)?saved.filter(x=>x!==id):[...saved,id]
}
