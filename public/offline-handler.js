/*
 * Part of the service worker. Every new version gives the tools' files new
 * names, so without this an update would leave a visitor with no tools offline.
 * While a new version installs, it fetches the new files of every tool that was
 * ready before. When it takes over, it clears away files nobody needs any more.
 */
;(() => {
  const TOOLS = 'kit-tools'
  const NOTES = 'kit-offline'
  const LIST = '/offline-files.json'
  /** How long an old file is kept for a tab that still runs the version before. */
  const GRACE = 7 * 24 * 60 * 60 * 1000

  const read = async (response) => (response && response.ok ? response.json().catch(() => null) : null)
  const paths = async (name) => (await (await caches.open(name)).keys()).map((request) => new URL(request.url).pathname)

  async function storedPaths() {
    const names = (await caches.keys()).filter((name) => name === TOOLS || name.includes('precache'))
    return new Set((await Promise.all(names.map(paths))).flat())
  }

  async function carryOver() {
    const next = await read(await fetch(LIST, { cache: 'no-store' }))
    if (!next) return
    const notes = await caches.open(NOTES)
    const last = await read(await notes.match(LIST))
    const thrifty = self.navigator.connection && self.navigator.connection.saveData
    if (last && !thrifty) {
      const stored = await storedPaths()
      const had = (at) => stored.has(`/${last.files[at][0]}`)
      const ready = Object.keys(last.tools).filter((id) => next.tools[id] && last.tools[id].every(had))
      const shell = new Set(next.shell)
      const wanted = new Set(ready.flatMap((id) => next.tools[id]).filter((at) => !shell.has(at)))
      const queue = [...wanted].map((at) => `/${next.files[at][0]}`).filter((path) => !stored.has(path))
      const cache = await caches.open(TOOLS)
      const worker = async () => {
        for (let path = queue.pop(); path; path = queue.pop()) {
          const response = await fetch(path).catch(() => null)
          const type = (response && response.headers.get('content-type')) || ''
          if (response && response.status === 200 && !type.includes('text/html')) await cache.put(path, response)
        }
      }
      await Promise.all([worker(), worker(), worker(), worker()])
    }
    await notes.put(LIST, new Response(JSON.stringify(next), { headers: { 'content-type': 'application/json' } }))
  }

  async function clearAway() {
    // Versions before December 2026 kept tools here, sometimes with a page in place of a script.
    await caches.delete('kit-lazy-chunks')
    // Engines from other sites. BitKit now serves those itself.
    await caches.delete('kit-cdn-engines')
    await caches.delete('kit-cdn-models')
    const current = await read(await (await caches.open(NOTES)).match(LIST))
    if (!current) return
    const known = new Set(current.files.map(([path]) => `/${path}`))
    const cache = await caches.open(TOOLS)
    for (const request of await cache.keys()) {
      const path = new URL(request.url).pathname
      if (known.has(path) || !/-[\w-]{8}\.\w+$/.test(path)) continue
      const response = await cache.match(request)
      const age = Date.now() - Date.parse((response && response.headers.get('date')) || '')
      if (!(age < GRACE)) await cache.delete(request)
    }
  }

  // Never let this stop an update: the app works without any of it.
  const patience = new Promise((resolve) => setTimeout(resolve, 60_000))
  self.addEventListener('install', (event) => event.waitUntil(Promise.race([carryOver().catch(() => {}), patience])))
  self.addEventListener('activate', (event) => event.waitUntil(clearAway().catch(() => {})))
})()
