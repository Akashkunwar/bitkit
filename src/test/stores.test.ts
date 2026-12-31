import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { assetLinks, STORES } from '../../stores/config'
import { LIMITS, LISTINGS } from '../../stores/listing'
import { twaManifest } from '../../stores/twa'
import { tools } from '../registry'

const PRINT = Array.from({ length: 32 }, () => 'AB').join(':')

describe('app store texts', () => {
  it.each(['en', 'hi'] as const)('fit the lengths the stores allow (%s)', (language) => {
    const listing = LISTINGS[language]
    for (const part of ['title', 'short', 'full'] as const) {
      expect(listing[part].length, part).toBeGreaterThan(10)
      expect(listing[part].length, part).toBeLessThanOrEqual(LIMITS[part])
    }
    for (const name of Object.keys(listing.captions))
      expect(existsSync(join(process.cwd(), `public/screenshots/${name}.png`)), name).toBe(true)
  })

  it('are true about the number of games', () => {
    expect(tools.filter((tool) => tool.category === 'Games').length).toBeGreaterThan(60)
  })
})

describe('the Android app', () => {
  it('takes its settings from the web manifest', () => {
    const manifest = twaManifest('https://bitkit.example', {
      ...STORES.android,
      packageId: 'example.bitkit',
      fingerprints: [PRINT],
    })
    expect(manifest).toMatchObject({
      packageId: 'example.bitkit',
      host: 'bitkit.example',
      launcherName: 'BitKit',
      startUrl: '/',
      iconUrl: 'https://bitkit.example/icon-512.png',
      maskableIconUrl: 'https://bitkit.example/icon-maskable-512.png',
      enableNotifications: false,
      fingerprints: [{ value: PRINT }],
    })
    expect(manifest.shortcuts.length).toBeGreaterThan(3)
    expect(manifest.shortcuts[0].chosenIconUrl).toMatch(/^https:\/\/bitkit\.example\/shortcuts\/.+\.png$/)
  })

  it('is named by the site only when both facts are there and make sense', () => {
    expect(assetLinks({ packageId: '', fingerprints: [PRINT] })).toBeNull()
    expect(assetLinks({ packageId: 'a.b', fingerprints: [] })).toBeNull()
    const [statement] = JSON.parse(assetLinks({ packageId: 'a.b', fingerprints: [PRINT] })!) as [
      { relation: string[]; target: Record<string, unknown> },
    ]
    expect(statement.relation).toEqual(['delegate_permission/common.handle_all_urls'])
    expect(statement.target).toEqual({
      namespace: 'android_app',
      package_name: 'a.b',
      sha256_cert_fingerprints: [PRINT],
    })
    expect(() => assetLinks({ packageId: 'a.b', fingerprints: ['abc'] })).toThrow('fingerprint')
    expect(() => assetLinks({ packageId: 'BitKit', fingerprints: [PRINT] })).toThrow('package name')
  })
})
