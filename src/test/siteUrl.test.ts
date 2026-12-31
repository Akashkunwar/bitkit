import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { SITE_URL } from '../../scripts/site.mjs'
import { OUTSIDE_CONNECTIONS } from '../lib/outsideConnections'
import { addressFor } from '../lib/signRequest'

describe('the address of the site', () => {
  it('is written nowhere in the app, so changing scripts/site.mjs changes all of it', () => {
    const root = resolve(__dirname, '..')
    const files = readdirSync(root, { recursive: true, encoding: 'utf8' }).filter(
      (name) => /\.tsx?$/.test(name) && !name.startsWith('test/'),
    )
    expect(files.length).toBeGreaterThan(300)
    const own = new URL(SITE_URL).host
    expect(files.filter((name) => readFileSync(join(root, name), 'utf8').includes(own))).toEqual([])
  })

  it('is the one a signer is sent to, and the one the privacy page names', () => {
    expect(addressFor('en')).toBe(`${SITE_URL}/request-signature`)
    const site = OUTSIDE_CONNECTIONS.find((group) => group.id === 'site')!
    for (const { hosts } of site.items) expect(hosts[0].host).toBe(new URL(SITE_URL).host)
  })
})
