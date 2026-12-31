/** Put in by vite.config.ts, scripts/prerender.ts and vitest.config.ts, all from scripts/site.mjs. */
declare const __SITE_URL__: string | undefined

/** The public address of the site, without a slash at the end. A copy run somewhere else can be open at another one. */
export const siteUrl = (): string => (typeof __SITE_URL__ === 'string' ? __SITE_URL__ : window.location.origin)
