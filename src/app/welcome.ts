export const WELCOME_OPEN_EVENT='clu-open-release-notes'
export const welcomeCookieName='clu_welcome_038_v1'
export function welcomeSeen(cookies:string){return cookies.split(';').some(part=>part.trim()===welcomeCookieName+'=1')}
export function welcomeCookie(secure:boolean){return welcomeCookieName+'=1; Path=/; Max-Age=34560000; SameSite=Lax'+(secure?'; Secure':'')}
export function welcomeRoute(path:string){return ['/', '/workspace', '/editor', '/communaute'].includes(path.replace(/\/+$/, '') || '/')}
