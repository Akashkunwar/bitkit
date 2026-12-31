/**
 * Makes everything the store pages ask for, in stores/out:
 *
 *   npm run stores
 *
 * The pictures are drawn from public/screenshots, and from stores/screenshots-hi
 * for Hindi. Take those again first if the
 * look of the app has changed (scripts/take-screenshots.mjs). Nothing is sent
 * anywhere: docs/STORES.md says what the owner does with the files.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { chromium } from 'playwright'
import { runnerImport } from 'vite'
import { SITE_URL } from '../scripts/site.mjs'

const root = resolve(import.meta.dirname, '..')
const out = join(import.meta.dirname, 'out')
const load = async (path) =>
  (await runnerImport(join(root, path), { root, configFile: false, logLevel: 'error' })).module

const { LISTINGS } = await load('stores/listing.ts')
const { STORES, assetLinks } = await load('stores/config.ts')
const { twaManifest } = await load('stores/twa.ts')

const base64 = (path) => readFileSync(join(root, path)).toString('base64')
const logo = `data:image/svg+xml;base64,${base64('public/favicon.svg')}`
const font = base64('node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2')

const page = (body) => `<!doctype html><meta charset="utf-8"><style>
  @font-face { font-family: Inter; src: url(data:font/woff2;base64,${font}); font-weight: 100 900 }
  * { box-sizing: border-box; margin: 0 }
  body { width: 100vw; height: 100vh; overflow: hidden; background: #0e0f0c; color: #f4f3ee;
    font-family: Inter, 'Noto Sans Devanagari', 'Kohinoor Devanagari', 'Nirmala UI', sans-serif; font-weight: 700 }
  .banner { display: flex; align-items: center; gap: 56px; height: 100%; padding: 0 72px }
  .banner img { width: 190px }
  .banner b { display: block; font-size: 84px; line-height: 1.1; letter-spacing: -0.03em }
  .banner span { display: block; margin-top: 14px; color: #c9f150; font-size: 40px; line-height: 1.35 }
  .shot { display: flex; flex-direction: column; align-items: center; height: 100%; gap: 5vh; padding: 5vh 6vw 0; text-align: center }
  .shot h1 { font-size: var(--words); line-height: 1.3; letter-spacing: -0.02em; text-wrap: balance }
  .shot img { min-height: 0; border-radius: var(--corner) var(--corner) 0 0; width: var(--wide) }
</style>${body}`

/** Languages whose pictures had to show the app in English. */
const inEnglish = new Set()
const browser = await chromium.launch()
const draw = async (file, width, height, body) => {
  const tab = await browser.newPage({ viewport: { width, height } })
  await tab.setContent(page(body), { waitUntil: 'load' })
  await tab.evaluate(() => Promise.all([...document.fonts].map((face) => face.load())))
  await tab.screenshot({ path: join(out, file) })
  await tab.close()
}

try {
  for (const [language, listing] of Object.entries(LISTINGS)) {
    mkdirSync(join(out, language), { recursive: true })
    for (const part of ['title', 'short', 'full'])
      writeFileSync(join(out, language, `${part}.txt`), `${listing[part]}\n`)
    await draw(
      `${language}/feature-graphic.png`,
      1024,
      500,
      `<div class="banner"><img src="${logo}"><div><b>BitKit</b><span>${listing.banner}</span></div></div>`,
    )
    for (const [name, words] of Object.entries(listing.captions)) {
      const phone = name.startsWith('phone')
      const [width, height] = phone ? [1080, 1920] : [1920, 1080]
      const style = phone ? '--words:72px;--corner:48px;--wide:820px' : '--words:60px;--corner:20px;--wide:1360px'
      const own = `stores/screenshots-${language}/${name}.png`
      const taken = existsSync(join(root, own))
      if (!taken && language !== 'en') inEnglish.add(language)
      const picture = `data:image/png;base64,${base64(taken ? own : `public/screenshots/${name}.png`)}`
      await draw(
        `${language}/${name}.png`,
        width,
        height,
        `<div class="shot" style="${style}"><h1>${words}</h1><img src="${picture}"></div>`,
      )
    }
  }
} finally {
  await browser.close()
}
copyFileSync(join(root, 'public/icon-512.png'), join(out, 'icon-512.png'))

const missing = []
if (!STORES.android.packageId) missing.push('android.packageId: the name of the app inside Google Play')
if (!STORES.android.fingerprints.length) missing.push('android.fingerprints: the keys the app is signed with')
if (STORES.android.packageId)
  writeFileSync(join(out, 'twa-manifest.json'), `${JSON.stringify(twaManifest(SITE_URL), null, 2)}\n`)
assetLinks(STORES.android)

console.log('Wrote the texts and pictures for both stores to stores/out')
if (inEnglish.size)
  console.log(
    `The app is in English on the pictures for: ${[...inEnglish]}. Run scripts/take-screenshots.mjs on a new build first.`,
  )
if (missing.length) console.log(`Still empty in stores/config.ts, see docs/STORES.md:\n- ${missing.join('\n- ')}`)
