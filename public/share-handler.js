/** A message that a timer is over, shown on Android by src/app/TimerDock.tsx. A tap goes back to BitKit. */
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(
    (async () => {
      const [open] = await self.clients.matchAll({ type: 'window' })
      return open ? open.focus() : self.clients.openWindow('/timers')
    })(),
  )
})

/**
 * Part of the service worker. The phone's share menu sends a POST to
 * /share-target; this answers it here, on the device, and leaves the files for
 * src/lib/shareInbox.ts. Whatever goes wrong, the request is never passed on to
 * the network.
 */
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url)
  if (event.request.method !== 'POST' || url.pathname !== '/share-target') return
  event.respondWith(
    (async () => {
      try {
        const form = await event.request.formData()
        const field = (name) => String(form.get(name) || '').trim()
        await caches.delete('kit-share')
        const cache = await caches.open('kit-share')
        // A form with no file chosen still sends one, with no name and nothing in it.
        const files = form.getAll('media').filter((item) => item instanceof File && (item.name || item.size))
        if (files.length) {
          const stored = new FormData()
          files.forEach((file, index) => stored.append(`f${index}`, file))
          await cache.put('files', new Response(stored))
        }
        const link = field('url')
        const text = field('text')
        const words = link && !text.includes(link) ? `${text}\n${link}`.trim() : text || field('title')
        if (words) await cache.put('text', new Response(words))
        return Response.redirect('/share', 303)
      } catch {
        return Response.redirect('/share?arrived=full', 303)
      }
    })(),
  )
})
