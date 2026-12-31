/**
 * The settings for Bubblewrap, Google's tool that wraps an installable site as
 * an Android app (a Trusted Web Activity: the site in Chrome, without the
 * address bar). They are read from the web manifest, so the two cannot differ.
 * The names are the ones in TwaManifestJson, in Bubblewrap's own source.
 */
import { pwaOptions } from '../scripts/pwa-options'
import { THEMES } from '../src/lib/theme'
import { STORES } from './config'

type Shortcut = { name: string; short_name: string; url: string; icons: { src: string }[] }
type WebManifest = {
  name: string
  short_name: string
  theme_color: string
  background_color: string
  start_url: string
  icons: { src: string; purpose?: string }[]
  shortcuts: Shortcut[]
  share_target: unknown
}

export function twaManifest(site: string, android = STORES.android) {
  const web = pwaOptions.manifest as unknown as WebManifest
  const dark = THEMES.find((theme) => theme.id === 'dark')!.themeColor
  const at = (path: string) => new URL(path, `${site}/`).href
  const icon = (purpose: string) =>
    at(web.icons.find((item) => item.purpose === purpose && item.src.includes('512'))!.src)
  return {
    packageId: android.packageId,
    host: new URL(site).host,
    name: web.name,
    launcherName: web.short_name,
    display: 'standalone',
    orientation: 'any',
    themeColor: web.theme_color,
    themeColorDark: dark,
    navigationColor: web.background_color,
    navigationColorDark: dark,
    navigationDividerColor: web.background_color,
    navigationDividerColorDark: dark,
    backgroundColor: web.background_color,
    // BitKit never sends any, and asking for the permission would look odd.
    enableNotifications: false,
    enableSiteSettingsShortcut: true,
    startUrl: web.start_url,
    iconUrl: icon('any'),
    maskableIconUrl: icon('maskable'),
    webManifestUrl: at('manifest.webmanifest'),
    fullScopeUrl: at('/'),
    fallbackType: 'customtabs',
    splashScreenFadeOutDuration: 300,
    signingKey: { path: './android.keystore', alias: 'android' },
    appVersion: android.versionName,
    appVersionCode: android.versionCode,
    shortcuts: web.shortcuts.map((item) => ({
      name: item.name,
      shortName: item.short_name,
      url: item.url,
      chosenIconUrl: at(item.icons[0].src),
    })),
    shareTarget: web.share_target,
    fingerprints: android.fingerprints.map((value) => ({ value })),
    generatorApp: 'bubblewrap-cli',
    features: {},
    isChromeOSOnly: false,
    isMetaQuest: false,
  }
}
