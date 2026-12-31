import { test, expect, type Page } from '@playwright/test'

/** The home page, its search, the category pages, and what is offered for a paste or a file. */

const paste = (page: Page, text: string) =>
  page.evaluate((value) => {
    const data = new DataTransfer()
    data.setData('text/plain', value)
    document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
  }, text)

const search = (page: Page) => page.locator('main').getByRole('searchbox')

test('Enter opens the top result, and Back returns to the search', async ({ page }) => {
  await page.goto('/')
  await search(page).fill('sudoku')
  await search(page).press('Enter')
  await expect(page).toHaveURL(/\/sudoku$/)
  await page.goBack()
  await expect(page).toHaveURL(/\?q=sudoku$/)
  await expect(search(page)).toHaveValue('sudoku')
})

test('the arrow keys move through the results and back to the search box', async ({ page }) => {
  await page.goto('/')
  await search(page).fill('pdf')
  await search(page).press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('ArrowUp')
  await expect(search(page)).toBeFocused()
  await page.keyboard.press('ArrowDown')
  const href = await page.evaluate(() => document.activeElement?.getAttribute('href'))
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(new RegExp(`${href}$`))
})

test('a misspelt search shows the right tools at once, and a way to ask for a tool', async ({ page }) => {
  await page.goto('/')
  await search(page).fill('solitare')
  await expect(page.locator('#search-results .tool-card-link').first()).toHaveAttribute('href', '/klondike')
  await expect(page.locator('#search-results')).toContainText('Showing “solitaire”')

  await search(page).fill('zzqx flurb')
  await page.getByRole('button', { name: 'Request this tool' }).click()
  await expect(page.getByRole('dialog').getByRole('textbox').first()).toHaveValue(/zzqx flurb/)
})

test('a category is a page with its own title, and Home clears it', async ({ page }) => {
  await page.goto('/')
  await page.locator('.filter-row').getByRole('link', { name: 'Image', exact: true }).click()
  await expect(page).toHaveURL(/\/image-tools$/)
  await expect(page).toHaveTitle(/^Image tools/)
  await search(page).fill('sudoku')
  await expect(page.locator('#search-results')).toContainText('Only image tools are searched here')

  await page.getByRole('link', { name: 'BitKit home' }).filter({ visible: true }).first().click()
  await expect(page).toHaveURL(/\/$/)
  await expect(search(page)).toHaveValue('')
  await expect(page.locator('.home-section h2').first()).toHaveText('What are you working on?')

  await page.goto('/?category=Games')
  await expect(page).toHaveURL(/\/games$/)
})

test('Games can be narrowed to two players', async ({ page }) => {
  await page.goto('/games')
  await expect(page.locator('.tool-card').first()).toBeVisible()
  const all = await page.locator('.tool-card').count()
  await page.locator('.game-filters').getByRole('link', { name: 'Two players' }).click()
  await expect(page).toHaveURL(/kind=two-players$/)
  await expect(page.locator('.tool-card-link[href="/noughts"]')).toBeVisible()
  await expect(page.locator('.category-page h2')).toHaveText(['Two players'])
  expect(await page.locator('.tool-card').count()).toBeLessThan(all)
})

test('Home and the top bar answer a search with the same rows, actions included', async ({ page }) => {
  await page.goto('/')
  await search(page).fill('compress an image to 300 KB')
  const names = (selector: string) => page.locator(selector).allInnerTexts()
  await expect(page.locator('#search-results .search-action')).toHaveCount(1)
  const home = await names('#search-results :is(.search-action strong, .tool-card h3)')
  await page.locator('.search-trigger').click()
  await page.locator('.palette-input').fill('compress an image to 300 KB')
  await expect(page.locator('.palette [role="status"]').first()).toHaveText(/^\d+ tools? and 1 action found\.$/)
  expect(await names('.palette-item strong')).toEqual(home.map((name) => name.replace(/\s*new\s*$/i, '')))
})

test('a search for something BitKit cannot do says so', async ({ page }) => {
  await page.goto('/')
  await search(page).fill('pdf to excel')
  await expect(page.locator('#search-results')).toContainText('BitKit cannot turn PDF into Excel yet')
  await expect(page.locator('#search-results .tool-card-link').first()).toHaveAttribute('href', '/pdf-text')
})

test('a photo is asked about by job', async ({ page }) => {
  await page.goto('/')
  await page
    .locator('.smart-drop input[type="file"]')
    .setInputFiles({ name: 'me.png', mimeType: 'image/png', buffer: Buffer.from('x') })
  await expect(page.locator('.suggest-item strong')).toHaveText([
    'Make it smaller',
    'Change the format',
    'Crop',
    'Remove the background',
    'Remove the location',
    'Mark it up',
  ])
})

test('a starter set opens from its address and lists its tools', async ({ page }) => {
  await page.goto('/?set=teacher')
  await expect(page.getByRole('button', { name: 'Teacher' })).toHaveAttribute('aria-expanded', 'true')
  await expect(page.locator('#starter-list li')).toHaveCount(8)
  await page.getByRole('button', { name: 'Small shop' }).click()
  await expect(page).toHaveURL(/\?set=shop$/)
  await page.locator('#starter-list a').first().click()
  await expect(page).toHaveURL(/\/invoice$/)
})

test('a starter set opens in the same moment as the search is cleared', async ({ page }) => {
  await page.goto('/?q=zzqx')
  await search(page).fill('')
  await page.getByRole('button', { name: 'Teacher' }).click()
  await expect(page.locator('#starter-list li')).toHaveCount(8)
  await expect(page).toHaveURL(/\/\?set=teacher$/)
  await expect(search(page)).toHaveValue('')
})

test('a pasted login token goes to the token reader, not to a text file', async ({ page }) => {
  await page.goto('/')
  await paste(page, 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0In0.c2lnbmF0dXJlLXdvcmRz')
  await expect(page.getByRole('heading', { name: /login token/i })).toBeVisible()
  await page.locator('.suggest-item').first().click()
  await expect(page).toHaveURL(/\/encode\?mode=jwt$/)
  await expect(page.getByRole('main')).toContainText('1234')
})

test('a pasted table and a dropped CSV open in Data table', async ({ page }) => {
  await page.goto('/')
  await paste(page, 'name,city\nAsha,Pune\nRavi,Delhi')
  await expect(page.locator('.suggest-item strong').first()).toHaveText('Data table')

  await page.goto('/')
  await page
    .locator('.smart-drop input[type="file"]')
    .setInputFiles({ name: 'people.csv', mimeType: 'text/csv', buffer: Buffer.from('name,city\nAsha,Pune\n') })
  await page.locator('.suggest-item').first().click()
  await expect(page).toHaveURL(/\/table$/)
  await expect(page.getByRole('main')).toContainText('Asha')
})

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

  test('Home stays short: six tools a category at most', async ({ page }) => {
    await page.goto('/')
    await expect(page.locator('#cat-games')).toBeAttached()
    for (const section of await page.locator('.home-section[id^="cat-"]').all()) {
      expect(await section.locator('.tool-card').count()).toBeLessThanOrEqual(6)
    }
    expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThan(12_000)
  })

  test('a button two screens down goes back to the top', async ({ page }) => {
    await page.goto('/')
    await expect(page.locator('#cat-games')).toBeAttached()
    const up = page.getByRole('button', { name: 'Back to top' })
    await expect(up).toHaveCount(0)
    await page.evaluate(() => window.scrollTo(0, window.innerHeight * 3))
    await up.tap()
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0)
    await expect(up).toHaveCount(0)
  })
})
