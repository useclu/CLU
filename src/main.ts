import { createApp, h, Fragment } from 'vue'
import { createPinia } from 'pinia'
import { createRouter, createWebHistory, RouterView } from 'vue-router'
import { configureRouter } from './app/services'
import { persistence } from './app/persistence'
import Welcome from './app/Welcome.vue'
import { welcomeRoute } from './app/welcome'
const app = createApp({ render: () => h(Fragment, [h(RouterView), welcomeRoute(router.currentRoute.value.path) ? h(Welcome) : null]) })
const pinia = createPinia(); pinia.use(persistence); app.use(pinia)
let appInstallation: Promise<unknown> | undefined
const appShell = async () => {
  appInstallation ??= import('./app/install').then(m => m.installClu(app))
  await appInstallation
  return (await import('./app/Shell.vue')).default
}
const router = createRouter({ history: createWebHistory(import.meta.env.BASE_URL), routes: [
  { path: '/', component: async () => { await appShell(); return (await import('./workspace/ClassicWorkspace.vue')).default } },
  { path: '/workspace', redirect: '/' },
  { path: '/communaute', component: async () => { await appShell(); return (await import('./workspace/CommunityPage.vue')).default } },
  { path: '/editor', component: appShell, children: [
    { path: '', redirect: '/' },
    { path: 'export-pdf', component: () => import('../pages/editor/export-pdf.vue'), meta: { cluLayout: 'reset' } },
  ] },
  { path: '/faq', component: appShell, children: [{ path: '', component: () => import('../pages/faq.vue') }] },
  { path: '/confidentialite', component: appShell, children: [{ path: '', component: () => import('../pages/confidentialite.vue'), meta: { cluLayout: 'reset' } }] },
  { path: '/:pathMatch(.*)*', redirect: '/' },
] })
configureRouter(router)
router.afterEach(to => document.body.classList.toggle('clu-editor-responsive', to.path === '/editor' || to.path === '/'))
app.use(router); router.isReady().then(() => app.mount('#app'))
