import { createServer } from 'node:http'
import { existsSync, readFileSync, statSync } from 'node:fs'
import type { AddressInfo } from 'node:net'
import { extname, join, resolve } from 'node:path'

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.wasm': 'application/wasm',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
  '.json': 'application/json',
  '.txt': 'text/plain; charset=utf-8',
}

/**
 * Serves the build the way the live host does: /json is json.html, asking for
 * json.html itself redirects to /json, moved addresses come from _redirects,
 * an unknown address is the nearest 404.html with a 404 status, and a missing file
 * under /assets is a plain 404 (scripts/site-worker.mjs). Unlike `vite preview`, a test
 * can publish a new version or take the server away part-way through.
 */
export async function startHost(dist = process.env.BITKIT_DIST ?? 'dist') {
  const root = resolve(dist)
  const state = { online: true, version: 1, gone: null as RegExp | null }
  const moved = new Map(
    readFileSync(join(root, '_redirects'), 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((line) => line.split(' ') as [string, string]),
  )
  const server = createServer((request, response) => {
    if (!state.online) {
      request.socket.destroy()
      return
    }
    const path = decodeURIComponent(new URL(request.url ?? '/', 'http://host').pathname)
    const redirect = (status: number, location: string) => response.writeHead(status, { location }).end()
    const target = moved.get(path)
    if (target) {
      redirect(301, target)
      return
    }
    if (path.endsWith('.html')) {
      redirect(307, path === '/index.html' ? '/' : path.replace(/\.html$/, ''))
      return
    }
    const missing = () =>
      response
        .writeHead(404, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' })
        .end('Not found\n')
    if (state.gone?.test(path)) {
      missing()
      return
    }
    const candidates = path === '/' ? ['index.html'] : [path, `${path.replace(/\/$/, '')}.html`]
    const found = candidates.map((name) => join(root, name)).find((file) => existsSync(file) && statSync(file).isFile())
    if (!found && /^\/(?:assets|og|help)\//.test(path)) {
      missing()
      return
    }
    const file = found ?? join(root, path.startsWith('/hi/') ? 'hi/404.html' : '404.html')
    let body = readFileSync(file)
    // One changed byte is all a browser needs to treat this as a new release.
    if (path === '/sw.js') body = Buffer.concat([body, Buffer.from(`\n// release ${state.version}\n`)])
    response.writeHead(found ? 200 : 404, {
      'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
      'cache-control': path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
    })
    response.end(body)
  })
  await new Promise<void>((ready) => server.listen(0, 'localhost', ready))
  return {
    url: `http://localhost:${(server.address() as AddressInfo).port}`,
    publishUpdate: () => {
      state.version += 1
    },
    goOffline: () => {
      state.online = false
    },
    goOnline: () => {
      state.online = true
    },
    /** Files that a newer build no longer has. */
    drop: (files: RegExp | null) => {
      state.gone = files
    },
    stop: () => {
      server.closeAllConnections()
      server.close()
    },
  }
}
