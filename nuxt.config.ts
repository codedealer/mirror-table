import { defineNuxtConfig } from 'nuxt/config'
import { createResolver } from '@nuxt/kit'
import { vuestic } from '@vuestic/compiler/vite'

const { resolve } = createResolver(import.meta.url)

export default defineNuxtConfig({
  app: {
    head: {
      title: 'Mirror Table',
      meta: [
        { charset: 'utf-8' },
        { name: 'viewport', content: 'width=device-width,initial-scale=1' },
        { name: 'color-scheme', content: 'dark' },
      ],
      link: [
        { rel: 'icon', type: 'image/svg+xml', href: '/logo.svg' },
        // Vuestic's default stylesheet only supplies bold italics, even for regular emphasis.
        { rel: 'stylesheet', href: 'https://fonts.googleapis.com/css2?family=Source+Sans+Pro:ital,wght@0,400;0,700;1,400;1,700&display=swap' },
        { rel: 'stylesheet', href: 'https://fonts.googleapis.com/icon?family=Material+Icons&display=swap' },
      ],
    },
    layoutTransition: {
      name: 'slide-fade',
      mode: 'out-in',
    },
    pageTransition: {
      name: 'slide-fade',
      mode: 'out-in',
    },
  },
  compatibilityDate: '2025-10-11',
  nitro: {
    vercel: {
      functions: {
        runtime: 'nodejs26.x',
      },
    },
  },
  imports: {
    dirs: [
      resolve('./stores'),
      resolve('./models'),
    ],
  },
  modules: [
    '@pinia/nuxt',
    '@vuestic/nuxt',
  ],
  ssr: false,
  runtimeConfig: {
    fbServiceAccount: process.env.FB_SERVICE_ACCOUNT,
    clientSecret: process.env.CLIENT_SECRET,
    googleAuthRedirectUri: process.env.GOOGLE_AUTH_REDIRECT_URI,
    randomApiKey: process.env.RANDOM_API_KEY,
    public: {
      fbApiKey: process.env.FB_API_KEY,
      fbAuthDomain: process.env.FB_AUTH_DOMAIN,
      clientId: process.env.CLIENT_ID,
      projectId: process.env.FB_PROJECT_ID,
      parentFolder: 'Mirror Table',
      rootFolder: 'root',
      debugEnabled: process.env.LOG_ENABLED?.toLowerCase() === 'true',
      debugNamespace: process.env.LOG_NAMESPACE ?? 'app:*',
    },
  },
  spaLoadingTemplate: resolve('./loader.html'),
  vite: {
    // @vuestic/nuxt registers the components and loads vuestic.config.ts for SSR.
    plugins: vuestic({ cssLayers: true, config: true, autoImport: false, devtools: false }),
  },
  vuestic: {
    css: ['reset', 'typography'],
    fonts: false,
  },
})
