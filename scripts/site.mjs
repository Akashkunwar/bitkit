/**
 * The address the site is published at, for canonical links, the sitemap,
 * robots.txt and link previews. Change it here, or set SITE_URL when building:
 *   SITE_URL=https://bitkit.example npm run build
 */
export const SITE_URL = (process.env.SITE_URL || 'https://bitkit.pages.dev').replace(/\/+$/, '')
