/**
 * Takes the pictures of the app that a browser shows when it offers to install
 * it, from a finished build. Run it again when the look of the app changes:
 *
 *   npm run build && node scripts/take-screenshots.mjs
 *
 * They are ordinary files in public/screenshots, listed in scripts/app-shortcuts.ts.
 * The Hindi ones go to stores/screenshots-hi and are only for the store pages.
 */
import { mkdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { PDFDocument, rgb, StandardFonts } from '@cantoo/pdf-lib'
import { startHost } from '../e2e/static-host.ts'
import { SCREEN_SIZE, SCREENSHOTS } from './app-shortcuts.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
/** Where each language's pictures go, and what stands before its addresses. */
const LANGUAGES = [
  { prefix: '', out: 'public/screenshots' },
  { prefix: '/hi', out: 'stores/screenshots-hi' },
]

/** A picture to work on, drawn here so that nobody's photo is needed. */
const drawPhoto = () => {
  const canvas = new OffscreenCanvas(2400, 1600)
  const pen = canvas.getContext('2d')
  const sky = pen.createLinearGradient(0, 0, 0, 1100)
  sky.addColorStop(0, '#2b4a7f')
  sky.addColorStop(0.6, '#e88f6a')
  sky.addColorStop(1, '#ffd9a0')
  pen.fillStyle = sky
  pen.fillRect(0, 0, 2400, 1600)
  pen.fillStyle = '#fff3d6'
  pen.beginPath()
  pen.arc(1650, 780, 130, 0, 7)
  pen.fill()
  for (const [base, height, colour] of [
    [980, 420, '#7a5a86'],
    [1130, 330, '#4d3f6b'],
    [1290, 250, '#29294d'],
  ]) {
    pen.fillStyle = colour
    pen.beginPath()
    pen.moveTo(0, 1600)
    for (let x = 0; x <= 2400; x += 12) {
      const y = Math.sin(x / 310 + base) * 0.5 + Math.sin(x / 130 + height) * 0.22 + Math.sin(x / 47) * 0.05
      pen.lineTo(x, base - y * height)
    }
    pen.lineTo(2400, 1600)
    pen.fill()
  }
  return canvas.convertToBlob({ type: 'image/jpeg', quality: 0.95 })
}

async function drawPdf() {
  const doc = await PDFDocument.create()
  const bold = await doc.embedFont(StandardFonts.HelveticaBold)
  const colours = [rgb(0.16, 0.3, 0.5), rgb(0.9, 0.55, 0.4), rgb(0.3, 0.5, 0.4), rgb(0.5, 0.36, 0.55)]
  for (let i = 0; i < 8; i += 1) {
    const page = doc.addPage([420, 594])
    page.drawRectangle({ x: 0, y: 420, width: 420, height: 174, color: colours[i % 4] })
    page.drawText(['Report', 'Plan', 'Costs', 'Team'][i % 4], {
      x: 36,
      y: 470,
      size: 48,
      font: bold,
      color: rgb(1, 1, 1),
    })
    for (let line = 0; line < 9; line += 1) {
      const width = 340 - ((line * 67 + i * 41) % 130)
      page.drawRectangle({ x: 36, y: 370 - line * 34, width, height: 10, color: rgb(0.82, 0.84, 0.87) })
    }
  }
  return Buffer.from(await doc.save())
}

const SCENES = {
  home: async (page, url) => {
    await page.goto(url)
    await page.locator('.tool-card').first().waitFor()
  },
  photo: async (page, url) => {
    await page.goto(`${url}/compress-image-to-100kb`)
    const bytes = await page.evaluate(
      `(${drawPhoto})().then((blob) => blob.arrayBuffer()).then((buffer) => [...new Uint8Array(buffer)])`,
    )
    const file = { name: 'evening.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(bytes) }
    await page.locator('main input[type="file"]').first().setInputFiles(file)
    await page.locator('main canvas, main img').first().waitFor()
  },
  pdf: async (page, url) => {
    await page.goto(`${url}/pdf`)
    const file = { name: 'report.pdf', mimeType: 'application/pdf', buffer: await drawPdf() }
    await page.locator('main input[type="file"]').first().setInputFiles(file)
    // The small pages below the fold are only drawn when somebody scrolls to them.
    await page.locator('main canvas, main img').nth(2).waitFor()
  },
}

const host = await startHost(process.argv[2])
const browser = await chromium.launch()
try {
  for (const { file, form, prefix, out } of LANGUAGES.flatMap((language) =>
    SCREENSHOTS.map((shot) => ({ ...shot, ...language })),
  )) {
    const { width, height } = SCREEN_SIZE[form]
    const scale = form === 'narrow' ? 2 : 1
    const context = await browser.newContext({
      viewport: { width: width / scale, height: height / scale },
      deviceScaleFactor: scale,
      isMobile: form === 'narrow',
      hasTouch: form === 'narrow',
      colorScheme: 'light',
      reducedMotion: 'reduce',
      serviceWorkers: 'block',
    })
    const page = await context.newPage()
    await SCENES[file.split('-')[1]](page, host.url + prefix)
    await page.waitForTimeout(1500)
    mkdirSync(join(ROOT, out), { recursive: true })
    await page.screenshot({ path: join(ROOT, out, `${file}.png`) })
    await context.close()
    console.log(`wrote ${out}/${file}.png`)
  }
} finally {
  await browser.close()
  host.stop()
}
