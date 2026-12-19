import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

// The service worker must never sit in front of the live game: Socket.IO and the
// REST endpoints are always network-only, while the app shell is precached so the
// site still opens with no connection at all.
const NAVIGATION_DENYLIST = [/^\/api\//, /^\/socket\.io\//, /^\/health$/];

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const apiTarget = env.VITE_API_URL || 'http://localhost:3001';
  const socketTarget = env.VITE_SOCKET_URL || apiTarget;

  // `vite preview` mirrors the dev proxy so the built PWA (and therefore the real
  // service worker) can be exercised locally with `npm run build && npm run preview`.
  const proxy = {
    '/socket.io': {
      target: socketTarget,
      ws: true,
      changeOrigin: true,
    },
    '/api': {
      target: apiTarget,
      changeOrigin: true,
    },
  };

  return {
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'prompt',
        injectRegister: 'manual',
        // Dev-server testing is deliberately off: a dev service worker would cache
        // transformed modules and serve stale code while the game is being edited.
        // Test the worker against the production build instead (`npm run preview`).
        devOptions: { enabled: false },
        includeAssets: ['brand-logo.png', 'icons/apple-touch-icon.png'],
        manifest: {
          id: 'aara-kallan',
          name: 'Aara Kallan — Catch the thief if you can!',
          short_name: 'Aara Kallan',
          description:
            'Modern royal mystery multiplayer & AI game based on the classic Malayalam Kallan Police card game.',
          lang: 'en',
          dir: 'ltr',
          categories: ['games', 'entertainment'],
          start_url: '/?source=pwa',
          scope: '/',
          display: 'standalone',
          orientation: 'any',
          background_color: '#0f201a',
          theme_color: '#0f201a',
          icons: [
            {
              src: '/icons/icon-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/icons/icon-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/icons/maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
          shortcuts: [
            {
              name: 'Play with Friends',
              short_name: 'Friends',
              description: 'Create or join a private royal Durbar room',
              url: '/friends?source=pwa-shortcut',
              icons: [
                { src: '/icons/icon-192x192.png', sizes: '192x192', type: 'image/png' },
              ],
            },
            {
              name: 'Play with AI',
              short_name: 'Play AI',
              description: 'Face off against AI opponents',
              url: '/ai?source=pwa-shortcut',
              icons: [
                { src: '/icons/icon-192x192.png', sizes: '192x192', type: 'image/png' },
              ],
            },
          ],
        },
        workbox: {
          // Without webp here the painted card faces never enter the precache and an
          // installed PWA shows blank portraits offline.
          globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2,webp,webmanifest}'],
          navigateFallback: '/index.html',
          navigateFallbackDenylist: NAVIGATION_DENYLIST,
          cleanupOutdatedCaches: true,
          // The bundle is one ~470 kB chunk; the default 2 MiB cap is fine, this just
          // makes the ceiling explicit if the build ever grows.
          maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
          runtimeCaching: [
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\//,
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: 'google-fonts-styles',
                expiration: { maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365 },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\//,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-files',
                cacheableResponse: { statuses: [0, 200] },
                expiration: { maxEntries: 30, maxAgeSeconds: 60 * 60 * 24 * 365 },
              },
            },
            {
              // Icons and other images referenced by URL (not built into a bundle).
              urlPattern: ({ request }) => request.destination === 'image',
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: 'app-images',
                expiration: { maxEntries: 40, maxAgeSeconds: 60 * 60 * 24 * 30 },
              },
            },
          ],
        },
      }),
    ],
    server: {
      port: 5173,
      proxy,
    },
    preview: {
      port: 4173,
      strictPort: true,
      proxy,
    },
  };
});
