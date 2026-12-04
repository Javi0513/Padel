import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { APP_DESCRIPTION, APP_NAME, APP_SHORT } from './src/brand.ts'

export default defineConfig({
  base: './',
  plugins: [
    react(),
    {
      name: 'marca-html',
      transformIndexHtml: (html) =>
        html.replaceAll('%APP_NAME%', APP_NAME).replaceAll('%APP_DESCRIPTION%', APP_DESCRIPTION),
    },
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['brand/icon-180.png', 'brand/favicon.svg'],
      workbox: {
        globPatterns: ['**/*.{js,css,html,woff2,png,svg}'],
      },
      manifest: {
        name: APP_NAME,
        short_name: APP_SHORT,
        description: APP_DESCRIPTION,
        lang: 'es',
        theme_color: '#050605',
        background_color: '#050605',
        display: 'standalone',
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
  test: { include: ['src/**/*.test.ts'] },
})
