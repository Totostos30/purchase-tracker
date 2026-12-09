import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import { execSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath, URL } from 'node:url'

/** Версия и номер сборки — чтобы в настройках было видно, применилась ли сборка */
const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string }

function gitCommit(): string {
  try {
    return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .trim()
  } catch {
    return 'local'
  }
}

const buildInfo = {
  version: pkg.version,
  commit: gitCommit(),
  time: new Date().toISOString(),
}

export default defineConfig({
  base: './',
  define: {
    __APP_VERSION__: JSON.stringify(buildInfo.version),
    __BUILD_COMMIT__: JSON.stringify(buildInfo.commit),
    __BUILD_TIME__: JSON.stringify(buildInfo.time),
  },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      // Регистрацией управляем сами: в APK service worker не нужен
      injectRegister: false,
      includeAssets: ['icon.svg', 'icon-192.png', 'icon-512.png'],
      manifest: {
        name: 'Сдача — учёт покупок',
        short_name: 'Сдача',
        description:
          'Покупки, категории, группы, доходы, накопления, долги и статистика. Данные только на телефоне.',
        lang: 'ru',
        dir: 'ltr',
        start_url: './',
        scope: './',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#eff1e8',
        theme_color: '#0d5f5c',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2,wasm}'],
        // Вендоры кладём в кэш при первом использовании, а не при установке
        globIgnores: ['**/assets/vendor-*.js'],
        runtimeCaching: [
          {
            urlPattern: /\/assets\/vendor-.*\.js$/,
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'vendor-chunks' },
          },
        ],
        cleanupOutdatedCaches: true,
        navigateFallback: 'index.html',
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
      },
      devOptions: { enabled: false },
    }),
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  build: {
    rollupOptions: {
      output: {
        /*
         * Вендоры отдельными чанками: их содержимое меняется редко, поэтому
         * после обновления приложения телефон докачивает только наш код,
         * а React/Dexie/motion остаются в кэше.
         */
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined
          if (id.includes('react-dom') || id.includes('/react/')) return 'vendor-react'
          if (id.includes('motion') || id.includes('framer')) return 'vendor-motion'
          if (id.includes('dexie')) return 'vendor-dexie'
          if (id.includes('lucide')) return 'vendor-icons'
          return 'vendor'
        },
      },
    },
  },
  server: {
    host: true,
    // 5173 часто занят другими проектами/IDE — держим свой явный порт
    port: 5179,
    strictPort: true,
  },
})