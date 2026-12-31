import { test, expect, type Page } from '@playwright/test'
import { PDFDocument, StandardFonts } from '@cantoo/pdf-lib'
import { startHost } from './static-host'

/**
 * What happens to an open tab when a new version is published, and which tools
 * survive losing the connection. Both need a real service worker and a server
 * that can change or vanish, so they do not use the shared preview server.
 */

type Host = Awaited<ReturnType<typeof startHost>>

let host: Host

test.beforeEach(async () => {
  host = await startHost()
})

test.afterEach(() => host.stop())

const DRAFT = 'three paragraphs nobody has saved yet'

/** Waits until the service worker has stored the site and runs the page. */
async function installed(page: Page) {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
    while (!navigator.serviceWorker.controller) await new Promise((wait) => setTimeout(wait, 50))
  })
}

async function publish(page: Page) {
  host.publishUpdate()
  await page.evaluate(async () => {
    await (await navigator.serviceWorker.getRegistration())?.update()
  })
}

async function typeDraft(page: Page) {
  await page.locator('textarea').first().fill(DRAFT)
  // Survives in-app navigation but not a reload, so it shows which happened.
  await page.evaluate(() => Object.assign(window, { sameLoad: true }))
}

const sameLoad = (page: Page) => page.evaluate(() => 'sameLoad' in window)

test('a new version waits for the visitor and keeps what they typed', async ({ page }) => {
  await page.goto(`${host.url}/diff`)
  await installed(page)
  await page.reload()
  await typeDraft(page)

  await publish(page)
  const message = page.locator('.status-chip[data-tone="update"]')
  await expect(message).toBeVisible()
  await page.waitForTimeout(1500)
  expect(await sameLoad(page)).toBe(true)
  await expect(page.locator('textarea').first()).toHaveValue(DRAFT)

  await message.getByRole('button', { name: 'Later' }).click()
  await expect(message).toHaveCount(0)
  await expect(page.locator('textarea').first()).toHaveValue(DRAFT)
})

test('Reload brings in the new version, even in a tab open since the first visit', async ({ page }) => {
  await page.goto(`${host.url}/diff`)
  await installed(page)
  await typeDraft(page)

  await publish(page)
  const reloaded = page.waitForEvent('load')
  await page.locator('.status-chip[data-tone="update"]').getByRole('button', { name: 'Reload' }).click()
  await reloaded
  await expect(page.locator('.tool-hero h1')).toHaveText('Text diff')
  expect(await sameLoad(page)).toBe(false)
  expect(await page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.waiting ?? null)).toBeNull()
  await expect(page.locator('.status-chip[data-tone="update"]')).toContainText('BitKit is up to date now')
})

test('updating in one tab does not reload another', async ({ page, context }) => {
  await page.goto(`${host.url}/json`)
  await installed(page)
  await page.reload()
  const other = await context.newPage()
  await other.goto(`${host.url}/diff`)
  await typeDraft(other)

  await publish(page)
  const reloaded = page.waitForEvent('load')
  await page.locator('.status-chip[data-tone="update"]').getByRole('button', { name: 'Reload' }).click()
  await reloaded

  // The other tab is told, and left alone.
  await expect(other.locator('.status-chip[data-tone="update"]')).toBeVisible()
  await other.waitForTimeout(1500)
  expect(await sameLoad(other)).toBe(true)
  await expect(other.locator('textarea').first()).toHaveValue(DRAFT)
})

/** Waits until the open tool is stored, which happens a few seconds after it was opened. */
async function stored(page: Page, toolId: string) {
  await expect
    .poll(
      () =>
        page.evaluate(async (id) => {
          const list = (await (await fetch('/offline-files.json')).json()) as {
            files: [string, number][]
            tools: Record<string, number[]>
            engines: Record<string, number[]>
          }
          const wanted = [...list.tools[id], ...(list.engines[id] ?? [])]
          const found = await Promise.all(wanted.map((at) => caches.match(`/${list.files[at][0]}`)))
          return found.every(Boolean)
        }, toolId),
      { timeout: 25_000 },
    )
    .toBe(true)
}

/** Nothing from memory, and no server: what still works was stored by the service worker. */
async function cutOff(page: Page) {
  const devtools = await page.context().newCDPSession(page)
  await devtools.send('Network.clearBrowserCache')
  host.goOffline()
  await page.context().setOffline(true)
}

/** The pretence of being offline is forgotten at each page load, so it has to be made again. */
async function openOffline(page: Page, path: string) {
  await page.goto(host.url + path)
  await page.context().setOffline(false)
  await page.context().setOffline(true)
}

test('a tool that was only opened works offline, and the others say they do not', async ({ page }) => {
  const doc = await PDFDocument.create()
  const font = await doc.embedFont(StandardFonts.Helvetica)
  for (const label of ['One', 'Two']) doc.addPage([300, 200]).drawText(label, { x: 40, y: 90, size: 40, font })
  const file = { name: 'two-pages.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await doc.save()) }

  await page.goto(`${host.url}/pdf-to-images`)
  await installed(page)
  await stored(page, 'pdf-images')
  await cutOff(page)

  await openOffline(page, '/pdf-to-images')
  await page.locator('input[type="file"]').first().setInputFiles(file)
  await expect(page.locator('main canvas, main img')).toHaveCount(2)
  await expect(page.locator('main')).not.toContainText(/fake worker/i)

  await openOffline(page, '/')
  await expect(page.locator('.offline-chip')).toContainText(/You are offline\. \d+ of \d+ tools work/)
  const card = (path: string) => page.locator('.tool-card', { has: page.locator(`a[href="${path}"]`) }).first()
  await expect(card('/pdf-to-images').locator('.offline-mark')).toHaveCount(0)
  await expect(card('/qr').locator('.offline-mark')).toHaveText('Needs a connection')

  await openOffline(page, '/diagram')
  await expect(page.getByRole('heading', { name: 'Diagram is not stored on this device' })).toBeVisible()
  await page.context().setOffline(false)
  host.goOnline()
  await expect(page.locator('.tool-hero h1')).toHaveText('Diagram', { timeout: 20_000 })
})

test('the first visit stores the frame of the app and not every tool', async ({ page }) => {
  await page.goto(host.url)
  await installed(page)
  await page.waitForTimeout(7000)
  const files = await page.evaluate(async () => {
    const all: [string, number][] = []
    for (const name of await caches.keys()) {
      const cache = await caches.open(name)
      for (const request of await cache.keys()) {
        const body = await (await cache.match(request))!.blob()
        all.push([new URL(request.url).pathname, body.size])
      }
    }
    return all
  })
  expect(files.map(([name]) => name).filter((name) => /Tool-/.test(name))).toEqual([])
  // All tools together are about 12 MB. These are sizes before compression.
  expect(files.reduce((sum, [, size]) => sum + size, 0)).toBeLessThan(1_800_000)
})

test('an open tab without a service worker gets the new version when a tool’s file is gone', async ({ browser }) => {
  const context = await browser.newContext({ serviceWorkers: 'block' })
  const page = await context.newPage()
  await page.goto(`${host.url}/json`)
  await expect(page.locator('.tool-hero h1')).toHaveText('JSON formatter')
  await page.evaluate(() => Object.assign(window, { sameLoad: true }))

  // The tab asks for a name the new build no longer has. The page it then loads asks for the right one.
  host.drop(/\/assets\/DiffTool-/)
  page.once('load', () => host.drop(null))
  await page
    .locator('a[href="/diff"]')
    .first()
    .evaluate((link: HTMLElement) => link.click())
  await expect(page.locator('.tool-hero h1')).toHaveText('Text diff', { timeout: 20_000 })
  expect(await sameLoad(page)).toBe(false)
  await context.close()
})

test('a file that stays missing gives a clear message, not a loop', async ({ browser }) => {
  const context = await browser.newContext({ serviceWorkers: 'block' })
  const page = await context.newPage()
  let loads = 0
  page.on('load', () => (loads += 1))
  host.drop(/\/assets\/DiffTool-/)
  await page.goto(`${host.url}/diff`)
  await expect(page.getByRole('heading', { name: 'Text diff did not load' })).toBeVisible({ timeout: 20_000 })
  await page.waitForTimeout(1500)
  expect(loads).toBe(2)
  host.drop(null)
  await page.getByRole('button', { name: 'Reload' }).click()
  await expect(page.locator('.tool-hero h1')).toHaveText('Text diff')
  await context.close()
})

test('tools that were ready stay ready after an update', async ({ page }) => {
  await page.goto(`${host.url}/diff`)
  await installed(page)
  await stored(page, 'diff')
  // As if the version before had this file under another name, which is what a release changes.
  await page.evaluate(async () => {
    const tools = await caches.open('kit-tools')
    const notes = await caches.open('kit-offline')
    const list = await (await notes.match('/offline-files.json'))!.json()
    const file = list.files.find(([path]: [string, number]) => path.includes('/DiffTool-'))
    const copy = (await tools.match(`/${file[0]}`))!
    await tools.delete(`/${file[0]}`)
    file[0] = 'assets/DiffTool-0ldName0.js'
    await tools.put(`/${file[0]}`, copy)
    await notes.put('/offline-files.json', new Response(JSON.stringify(list)))
  })
  await publish(page)
  await stored(page, 'diff')
})
