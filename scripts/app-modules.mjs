import { join } from 'node:path'
import { createServer } from 'vite'

/**
 * Loads the app's own TypeScript in Node, for scripts that need the catalogue
 * or the words of a page. The dev server's cache is not touched.
 */
export async function withApp({ root, cacheDir, alias, siteUrl }, run) {
  const server = await createServer({
    root,
    configFile: false,
    cacheDir: join(cacheDir, 'prerender'),
    logLevel: 'error',
    appType: 'custom',
    resolve: { alias },
    // The privacy page names the site's own address.
    define: { __SITE_URL__: siteUrl },
    // The build runs with NODE_ENV=production, where React has no dev JSX runtime.
    esbuild: { jsx: 'automatic', jsxDev: false },
    optimizeDeps: { noDiscovery: true, include: [] },
    // Otherwise the router's CommonJS copy is picked, whose exports Vite cannot see.
    ssr: { resolve: { externalConditions: ['node', 'module-sync'] } },
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  })
  try {
    return await run((path) => server.ssrLoadModule(path))
  } finally {
    await server.close()
  }
}
