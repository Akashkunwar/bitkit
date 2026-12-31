/**
 * What the app stores need to know that only the owner can decide. Empty on
 * purpose: `npm run stores` says what is missing, and docs/STORES.md explains
 * where each one comes from.
 */
export const STORES = {
  android: {
    /**
     * OWNER: the app's name inside Google Play, such as dev.pages.bitkit. It can
     * never be changed after the first upload.
     */
    packageId: '',
    /**
     * OWNER: SHA-256 fingerprints of the signing keys, like 'AB:CD:...'. Copy the
     * one from Play Console (App integrity) and the one of your upload key. The
     * site then says that the app is its own, and the app opens without an address bar.
     */
    fingerprints: [] as string[],
    /** Goes up by one with every upload. */
    versionCode: 1,
    versionName: '1.0.0',
  },
}

/** What /.well-known/assetlinks.json says. Null until both facts are there. */
export function assetLinks({ packageId, fingerprints }: { packageId: string; fingerprints: string[] }): string | null {
  if (!packageId || !fingerprints.length) return null
  const wrong = fingerprints.find((print) => !/^(?:[0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(print))
  if (wrong !== undefined) throw new Error(`stores/config.ts: “${wrong}” is not a SHA-256 fingerprint like AB:CD:...`)
  if (!/^[a-z]\w*(?:\.[a-z]\w*)+$/i.test(packageId))
    throw new Error(`stores/config.ts: “${packageId}” is not an Android package name like dev.pages.bitkit`)
  return JSON.stringify(
    [
      {
        relation: ['delegate_permission/common.handle_all_urls'],
        target: { namespace: 'android_app', package_name: packageId, sha256_cert_fingerprints: fingerprints },
      },
    ],
    null,
    2,
  )
}
