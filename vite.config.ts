import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import path from 'node:path'
import { offlineFiles } from './scripts/offline-files'
import { engineFiles } from './scripts/engine-files'
import { pdfjsAssets } from './scripts/pdfjs-assets'
import { helpInDev, prerender } from './scripts/prerender'
import { pwaOptions } from './scripts/pwa-options'
import { SITE_URL } from './scripts/site.mjs'
import { wellKnown } from './scripts/well-known'

export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
    },
  },
  define: {
    __SITE_URL__: JSON.stringify(SITE_URL),
  },
  plugins: [
    react(),
    pdfjsAssets(),
    engineFiles(),
    prerender(SITE_URL),
    offlineFiles(),
    helpInDev(),
    wellKnown(SITE_URL),
    VitePWA(pwaOptions),
  ],
  worker: {
    format: 'es',
  },
  optimizeDeps: {
    exclude: ['onnxruntime-web'],
  },
})
