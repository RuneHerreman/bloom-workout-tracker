/// <reference types="vitest/config" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { manifest } from './pwa-manifest.ts'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    // The service worker is only generated for `vite build`; `vite dev` (and the e2e suite) never registers one.
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      manifest,
      workbox: {
        // App shell only. The large marketing images under media/ are left out of the precache.
        globPatterns: [
          '**/*.{js,css,html,svg,woff2}',
          'icons/*.png',
          'apple-touch-icon.png',
          'media/{bloom_logo,bloom_outline,arrow_down}.png',
        ],
        // Background Sync replay of sessions logged offline (public/sw-sync.js).
        importScripts: ['sw-sync.js'],
        navigateFallback: 'index.html',
        // Never answer API calls (same-origin /api/ in production) with the app shell.
        navigateFallbackDenylist: [/^\/api\//],
        // No runtime caching of API responses: only the Google Fonts the stylesheet pulls in.
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.origin === 'https://fonts.googleapis.com',
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'google-fonts-css' },
          },
          {
            urlPattern: ({ url }) => url.origin === 'https://fonts.gstatic.com',
            handler: 'CacheFirst',
            options: {
              cacheName: 'google-fonts-files',
              expiration: { maxEntries: 30, maxAgeSeconds: 60 * 60 * 24 * 365 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
    }),
  ],
  optimizeDeps: {
    // MapLibre starts its tile worker from a file next to its own module; pre-bundled, that file isn't there.
    exclude: ['maplibre-gl', '@maplibre/maplibre-gl-leaflet'],
  },
  server: {
    // The unit tests read GPX fixtures shared with the .NET tests (tests/Fixtures).
    fs: { allow: ['.', '../../tests/Fixtures'] },
  },
  test: {
    // Unit tests live next to the code; e2e/ is Playwright's (npm run e2e).
    include: ['src/**/*.test.{ts,tsx}'],
  },
})
