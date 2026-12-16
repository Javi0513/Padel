import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { execSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { APP_DESCRIPTION, APP_NAME, APP_SHORT } from './src/brand.ts'

const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string }

/** Hash corto de git: GITHUB_SHA en CI, `git rev-parse` en local; 'local' si no hay ninguno. */
function hashGit(): string {
  if (process.env.GITHUB_SHA) return process.env.GITHUB_SHA.slice(0, 7)
  try {
    return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim() || 'local'
  } catch {
    return 'local'
  }
}

export default defineConfig(({ mode }) => {
  // Demo pública (/Padel/demo/): sin service worker ni manifest (ver README: no compite con la app real, mismo origen).
  const demoPublica = mode === 'demo-publica'
  return {
  base: './',
  define: { __APP_VERSION__: JSON.stringify(`${version} · ${hashGit()}`) },
  plugins: [
    react(),
    {
      name: 'marca-html',
      transformIndexHtml: (html) =>
        html.replaceAll('%APP_NAME%', APP_NAME).replaceAll('%APP_DESCRIPTION%', APP_DESCRIPTION),
    },
    VitePWA({
      disable: demoPublica,
      registerType: 'prompt',
      includeAssets: ['brand/icon-180.png', 'brand/favicon.svg'],
      workbox: {
        globPatterns: ['**/*.{js,css,html,woff2,png,svg,webp}'],
        // La demo pública se publica en dist/demo/: ni se precachea ni este SW responde a sus navegaciones.
        globIgnores: ['demo/**'],
        navigateFallbackDenylist: [/\/demo\//],
        cleanupOutdatedCaches: true,
        // Avisos push: el manejo de 'push' y 'notificationclick' vive en public/sw-push.js
        importScripts: ['sw-push.js'],
        // La navegación (index.html) va primero a la red para no quedarse en una versión vieja
        navigateFallback: null,
        runtimeCaching: [
          {
            urlPattern: ({ request, url }) => request.mode === 'navigate' && !/\/demo(\/|$)/.test(url.pathname),
            handler: 'NetworkFirst',
            options: { cacheName: 'palazo-paginas', networkTimeoutSeconds: 3 },
          },
        ],
      },
      manifest: {
        name: APP_NAME,
        short_name: APP_SHORT,
        description: APP_DESCRIPTION,
        lang: 'es',
        theme_color: '#050605',
        background_color: '#050605',
        display: 'standalone',
        orientation: 'any',
        start_url: './',
        icons: [
          { src: 'brand/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'brand/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'brand/favicon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
          { src: 'brand/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
  test: { include: ['src/**/*.test.ts'], alias: { 'npm:@supabase/supabase-js@2': '@supabase/supabase-js' } },
  }
})
