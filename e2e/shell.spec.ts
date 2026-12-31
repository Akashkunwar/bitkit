import { test, expect, type Page } from '@playwright/test'

/** The frame around every tool, at phone size, where most of it is hidden behind a menu. */

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

const scrollY = (page: Page) => page.evaluate(() => Math.round(window.scrollY))

for (const route of ['/json', '/compress', '/sudoku']) {
  test(`${route} opens at its title from far down Home, and Back returns there`, async ({ page }) => {
    await page.goto('/')
    const card = page.locator(`.home-section[id^="cat-"] a.tool-card-link[href="${route}"]`)
    await card.scrollIntoViewIfNeeded()
    expect(await scrollY(page)).toBeGreaterThan(1000)
    // Where the card is on screen, not the page's scroll: the tool now adds a "Recent" row higher up.
    const place = async () => Math.round((await card.boundingBox())!.y)
    const before = await place()

    await card.tap()
    await expect(page.locator('.tool-hero h1')).toBeInViewport()
    expect(await scrollY(page)).toBe(0)

    await page.goBack()
    await expect.poll(async () => Math.abs((await place()) - before)).toBeLessThanOrEqual(2)
  })
}

for (const [locale, from, to] of [
  ['en-IN', 'en', 'hi'],
  ['hi-IN', 'hi', 'en'],
]) {
  test.describe(`a phone set to ${locale}`, () => {
    test.use({ locale })

    test(`can switch from ${from} to ${to} in the menu, and back in settings`, async ({ page }) => {
      const html = page.locator('html')
      await page.goto('/json')
      await expect(html).toHaveAttribute('lang', from)

      await page.locator('.nav-toggle-mobile').tap()
      await page.locator('.sidebar').getByRole('combobox', { name: 'Language' }).selectOption(to)
      await expect(html).toHaveAttribute('lang', to)
      await page.reload()
      await expect(html).toHaveAttribute('lang', to)

      await page.goto('/settings')
      await page.locator('main').getByRole('combobox', { name: 'Language' }).selectOption(from)
      await expect(html).toHaveAttribute('lang', from)
    })
  })
}
