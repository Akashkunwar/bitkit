import { test, expect } from '@playwright/test'
import { MOVED } from '../src/catalog/moved'
import { inHindi, jobPaths, sitePaths, toolPaths } from '../scripts/tool-paths.mjs'
import { startHost } from './static-host'

/** What a search engine or a link preview gets, before and without JavaScript. */

type Host = Awaited<ReturnType<typeof startHost>>

let host: Host

test.beforeAll(async () => {
  host = await startHost()
})

test.afterAll(() => host.stop())

const text = (html: string, pattern: RegExp) => html.match(pattern)?.[1] ?? ''

test('every address has its own title, description, canonical link and text', async ({ request }) => {
  const titles = new Map<string, string>()
  const descriptions = new Map<string, string>()
  const english = ['/', ...sitePaths(), ...toolPaths(), ...jobPaths()]
  for (const path of [...english, ...english.map(inHindi)]) {
    const response = await request.get(host.url + path)
    expect(response.status(), path).toBe(200)
    const html = await response.text()

    const title = text(html, /<title>([^<]+)<\/title>/)
    expect(title, path).not.toBe('')
    expect(titles.get(title), `${path} shares its title`).toBeUndefined()
    titles.set(title, path)

    const description = text(html, /<meta name="description" content="([^"]+)"/)
    expect(description.length, path).toBeGreaterThan(50)
    expect(descriptions.get(description), `${path} shares its description`).toBeUndefined()
    descriptions.set(description, path)

    const canonical = new URL(text(html, /<link rel="canonical" href="([^"]+)"/))
    expect(canonical.pathname, path).toBe(path)
    expect(html.match(/<h1[\s>]/g), path).toHaveLength(1)
    expect(html, path).toContain(`<html lang="${/^\/hi(?:\/|$)/.test(path) ? 'hi' : 'en'}">`)

    const image = text(html, /<meta property="og:image" content="([^"]+)"/)
    const picture = await request.get(host.url + new URL(image).pathname)
    expect(picture.status(), image).toBe(200)
    expect(picture.headers()['content-type'], image).toBe('image/png')
  }
})

test('the running app agrees with the static page', async ({ page }) => {
  await page.goto(`${host.url}/pdf-to-images`)
  await expect(page.locator('.tool-hero h1')).toBeVisible()
  await expect(page).toHaveTitle('PDF to JPG and PNG converter | BitKit')

  // Moving inside the app has to update them too.
  await page.locator('.related a').first().click()
  await expect(page).not.toHaveURL(/pdf-to-images/)
  await expect(page).not.toHaveTitle(/PDF to JPG/)
  const path = new URL(page.url()).pathname
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', new RegExp(`${path}$`))
})

test('a page that borrows the tab title gives the right one back', async ({ page }) => {
  // By the app's own links, not a page load: a load would hide the mistake.
  const open = async (path: string) => {
    await page.evaluate((to) => {
      window.history.pushState({}, '', to)
      window.dispatchEvent(new PopStateEvent('popstate'))
    }, path)
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', new RegExp(`${path}$`))
  }
  await page.goto(`${host.url}/live`)
  await expect(page).toHaveTitle(/Live clock/)
  await open('/json')
  await expect(page.locator('.tool-hero h1')).toHaveText('JSON formatter')
  await expect(page).toHaveTitle('JSON formatter and validator | BitKit')
})

test('a Hindi address opens the app in Hindi, and links stay there', async ({ page }) => {
  await page.goto(`${host.url}/hi/json`)
  await expect(page.locator('.tool-hero h1')).toHaveText('JSON फ़ॉर्मैटर')
  await expect(page.locator('html')).toHaveAttribute('lang', 'hi')
  await page.locator('.related a').first().click()
  await expect(page).toHaveURL(/\/hi\/(?!json$)/)
  await expect(page.locator('html')).toHaveAttribute('lang', 'hi')
})

test('a page for one job opens the tool with its settings', async ({ page }) => {
  await page.goto(`${host.url}/rotate-pdf`)
  await expect(page.locator('.tool-hero h1')).toHaveText('Rotate PDF')
  await expect(page.getByRole('radio', { name: 'Rotate', exact: true })).toBeChecked()
  await expect(page.locator('.page-help')).toContainText('How to use Rotate PDF')
})

test('a missing file is never answered with a page', async ({ request }) => {
  for (const path of ['/assets/old-1234abcd.js', '/og/en/nope.png', '/help/en/nope.json']) {
    const response = await request.get(host.url + path)
    expect(response.status(), path).toBe(404)
    expect(response.headers()['content-type'], path).toContain('text/plain')
    expect(response.headers()['cache-control'], path).toBe('no-store')
  }
})

test('an unknown address is a real 404 that search engines skip', async ({ page }) => {
  const response = await page.goto(`${host.url}/no-such-tool`)
  expect(response?.status()).toBe(404)
  await expect(page.locator('.not-found h1')).toBeVisible()
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex')
  await expect(page.locator('link[rel="canonical"]')).toHaveCount(0)

  const hindi = await page.goto(`${host.url}/hi/no-such-tool`)
  expect(hindi?.status()).toBe(404)
  await expect(page.locator('html')).toHaveAttribute('lang', 'hi')
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex')
})

test('moved addresses redirect for good to a page that exists', async ({ request }) => {
  for (const [from, to] of Object.entries(MOVED)) {
    const response = await request.get(host.url + from, { maxRedirects: 0 })
    expect(response.status(), from).toBe(301)
    expect(response.headers().location, from).toBe(to)
    expect((await request.get(host.url + to)).status(), to).toBe(200)
  }
})

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false })

  test('a tool page says what the tool does and how to use it', async ({ page }) => {
    await page.goto(`${host.url}/pdf-to-images`)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('PDF to images')
    await expect(page.getByRole('heading', { name: 'How to use PDF to images' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Images to PDF' })).toBeVisible()
    await expect(page.locator('noscript p')).toBeVisible()
  })
})
