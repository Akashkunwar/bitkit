/**
 * Runs only for an address that has no file in dist/. Everything else is served
 * without it.
 *
 * public/_headers tells browsers to keep whatever is under /assets for a year.
 * Cloudflare puts that on a "not found" answer too, so a browser that asked for
 * a file a moment too early, or for one from an old version, would go on
 * believing it is missing. Such an answer must never be kept, and must not be a
 * page: a script that turns out to be HTML fails in confusing ways.
 */
const FILES = /^\/(?:assets|og|help)\//

export default {
  async fetch(request, env) {
    const response = await env.ASSETS.fetch(request)
    if (response.status !== 404 || !FILES.test(new URL(request.url).pathname)) return response
    return new Response('Not found\n', {
      status: 404,
      headers: {
        'content-type': 'text/plain; charset=utf-8',
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
      },
    })
  },
}
