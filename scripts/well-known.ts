/**
 * Vite plugin: writes /.well-known/security.txt (RFC 9116), which tells people
 * who find a hole where to report it, and assetlinks.json for the Android app
 * once stores/config.ts is filled in.
 *
 * It is written during the build and not kept in public/, because the format
 * needs a date after which it no longer counts. A site that is still being
 * published then always has a date in the future.
 */
import type { Plugin } from 'vite'
import { OWNER_FACTS, SOURCE_URL } from '../src/content/site'
import { assetLinks, STORES } from '../stores/config'

/** The format asks for less than a year. */
const DAYS = 360

export const SECURITY_TXT = '.well-known/security.txt'

export function securityTxt(site: string, now: Date, email = OWNER_FACTS.contactEmail): string {
  const expires = new Date(now.getTime() + DAYS * 86_400_000)
  expires.setUTCHours(0, 0, 0, 0)
  return [
    '# Please report security problems in private. The policy below explains how.',
    ...(email ? [`Contact: mailto:${email}`] : []),
    `Contact: ${SOURCE_URL}/security/advisories/new`,
    `Expires: ${expires.toISOString().replace('.000', '')}`,
    'Preferred-Languages: en, hi',
    `Canonical: ${site}/${SECURITY_TXT}`,
    `Policy: ${SOURCE_URL}/blob/main/SECURITY.md`,
    '',
  ].join('\n')
}

export function wellKnown(site: string): Plugin {
  return {
    name: 'bitkit-well-known',
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: SECURITY_TXT, source: securityTxt(site, new Date()) })
      // Tells Android that the app in Google Play belongs to this site.
      const links = assetLinks(STORES.android)
      if (links) this.emitFile({ type: 'asset', fileName: '.well-known/assetlinks.json', source: links })
    },
    configureServer(server) {
      server.middlewares.use(`/${SECURITY_TXT}`, (_request, response) => {
        response.setHeader('content-type', 'text/plain; charset=utf-8')
        response.end(securityTxt(site, new Date()))
      })
    },
  }
}
