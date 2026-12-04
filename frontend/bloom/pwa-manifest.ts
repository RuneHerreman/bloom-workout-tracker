import type { ManifestOptions } from 'vite-plugin-pwa'

// Colours mirror --surface-light in src/assets/css/shared.css (light theme).
export const manifest: Partial<ManifestOptions> = {
  name: 'Bloom',
  short_name: 'Bloom',
  description: 'Self-hosted workout tracker and health data hub.',
  start_url: '/dashboard',
  scope: '/',
  display: 'standalone',
  background_color: '#F8F6F2',
  theme_color: '#F8F6F2',
  icons: [
    { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
    { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
    { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  ],
}
