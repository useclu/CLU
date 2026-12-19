import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import UnoCSS from '@unocss/vite'
import { chunkProfile } from './scripts/chunk-profile'
import {staticRoutes} from './scripts/static-routes'
import { libraryLive } from './scripts/library-live-plugin'
export default defineConfig({
  plugins: [vue(), UnoCSS(), libraryLive(), staticRoutes(), ...(process.env.CLU_BUILD_PROFILE === '1' ? [chunkProfile()] : [])],
  resolve: { alias: { assets: fileURLToPath(new URL('./assets', import.meta.url)), '~': fileURLToPath(new URL('.', import.meta.url)) } },
  css: { preprocessorOptions: { scss: { api: 'modern-compiler' } } },
})
