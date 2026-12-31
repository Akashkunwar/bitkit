import { defineConfig } from 'vitest/config'
import path from 'node:path'
import { SITE_URL } from './scripts/site.mjs'

// Numbers and dates follow the time zone of the device, so every computer tests in the same one.
process.env.TZ = 'UTC'

export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
    },
  },
  define: {
    __SITE_URL__: JSON.stringify(SITE_URL),
  },
  test: {
    environment: 'jsdom',
    globals: false,
    setupFiles: ['./src/test/setup.ts'],
    // e2e/ is Playwright's; vitest must not try to collect it.
    include: ['src/**/*.test.ts'],
    exclude: ['e2e/**', 'node_modules/**', 'dist/**'],
  },
})
