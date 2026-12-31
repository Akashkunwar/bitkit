import { readFile } from 'node:fs/promises'
import { test, expect, type Page } from '@playwright/test'
import { PDFDocument, PDFRawStream, StandardFonts, decodePDFRawStream } from '@cantoo/pdf-lib'

/**
 * Redaction and the signature pad in a real browser: what a black box hides
 * depends on how the page is really drawn, which unit tests cannot see.
 */

async function samplePdf(): Promise<Buffer> {
  const doc = await PDFDocument.create()
  const font = await doc.embedFont(StandardFonts.Helvetica)
  for (const n of [1, 2]) doc.addPage([595, 842]).drawText(`SECRET${n}`, { x: 60, y: 700, size: 24, font })
  return Buffer.from(await doc.save())
}

/** Every word drawn anywhere in the file, shown or not. */
async function wordsIn(path: string): Promise<string> {
  const doc = await PDFDocument.load(await readFile(path))
  let words = ''
  for (const [, object] of doc.context.enumerateIndirectObjects()) {
    if (!(object instanceof PDFRawStream) || /Image/.test(object.dict.toString())) continue
    words += Buffer.from(decodePDFRawStream(object).decode()).toString('latin1')
  }
  return words.replace(/<([0-9A-Fa-f]+)>/g, (_, hex: string) => Buffer.from(hex, 'hex').toString('latin1'))
}

async function openPdf(page: Page, buffer: Buffer) {
  await page.goto('/pdf')
  await page
    .locator('input[type=file]')
    .first()
    .setInputFiles({ name: 'letter.pdf', mimeType: 'application/pdf', buffer })
  await expect(page.locator('.pdf-overlay')).toBeVisible()
}

const openSample = async (page: Page) => openPdf(page, await samplePdf())

async function drag(page: Page, selector: string, from: [number, number], to: [number, number]) {
  const target = page.locator(selector)
  await target.scrollIntoViewIfNeeded()
  const area = (await target.boundingBox())!
  await page.mouse.move(area.x + area.width * from[0], area.y + area.height * from[1])
  await page.mouse.down()
  await page.mouse.move(area.x + area.width * to[0], area.y + area.height * to[1], { steps: 4 })
  await page.mouse.up()
}

async function download(page: Page, button = 'Download redacted PDF'): Promise<{ name: string; path: string }> {
  await page.getByRole('button', { name: button }).click()
  const dialog = page.getByRole('dialog')
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    dialog.getByRole('button', { name: /download/i }).click(),
  ])
  return { name: file.suggestedFilename(), path: await file.path() }
}

/** Opens the saved file and checks that part of its first page, in fractions of its size, is solid black. */
async function expectBlack(page: Page, path: string, area: [number, number, number, number]) {
  await openPdf(page, await readFile(path))
  const share = () =>
    page.locator('.pdf-stage canvas').evaluate((node, [x0, y0, x1, y1]) => {
      const canvas = node as HTMLCanvasElement
      const [x, y] = [Math.round(x0 * canvas.width), Math.round(y0 * canvas.height)]
      const [w, h] = [Math.round((x1 - x0) * canvas.width), Math.round((y1 - y0) * canvas.height)]
      const { data } = canvas.getContext('2d')!.getImageData(x, y, w, h)
      let dark = 0
      for (let i = 0; i < data.length; i += 4) if (data[i + 3] > 250 && data[i] < 40) dark += 1
      return dark / (data.length / 4)
    }, area)
  await expect.poll(share).toBeGreaterThan(0.99)
}

test('the main download removes the words under a redact box', async ({ page }) => {
  await openSample(page)
  await page.getByRole('radio', { name: 'Redact' }).click()
  await drag(page, '.pdf-overlay', [0.08, 0.13], [0.42, 0.18])
  const file = await download(page)
  expect(file.name).toBe('letter-redacted.pdf')
  const words = await wordsIn(file.path)
  expect(words).not.toContain('SECRET1')
  expect(words).toContain('SECRET2')
  await expectBlack(page, file.path, [0.1, 0.14, 0.4, 0.17])
})

test('a redact box stays on the words when the page is rotated', async ({ page }) => {
  await openSample(page)
  await page.getByRole('radio', { name: 'Redact' }).click()
  await drag(page, '.pdf-overlay', [0.08, 0.13], [0.42, 0.18])
  await page.getByRole('button', { name: 'Rotate page' }).click()
  await expect(page.locator('.pdf-overlay rect')).toBeVisible()
  const file = await download(page)
  expect(await wordsIn(file.path)).not.toContain('SECRET1')
  await expectBlack(page, file.path, [0.83, 0.1, 0.86, 0.4])
})

test('a box drawn while the file is being made is in it too', async ({ page }) => {
  await page.addInitScript(() => {
    const toBlob = HTMLCanvasElement.prototype.toBlob
    HTMLCanvasElement.prototype.toBlob = function (...args) {
      setTimeout(() => toBlob.apply(this, args), 1500)
    }
  })
  await openSample(page)
  await page.getByRole('radio', { name: 'Redact' }).click()
  await drag(page, '.pdf-overlay', [0.08, 0.13], [0.42, 0.18])
  await page.locator('.pdf-thumb').nth(1).click()
  await expect(page.locator('.pdf-overlay')).toBeVisible()
  const saving = download(page)
  await expect(page.getByRole('button', { name: 'Working…' })).toBeVisible()
  await drag(page, '.pdf-overlay', [0.08, 0.13], [0.42, 0.18])
  await expect(page.locator('.pdf-overlay rect')).toHaveCount(1)
  expect(await wordsIn((await saving).path)).not.toContain('SECRET')
})

test('a wrong box can be picked and deleted', async ({ page }) => {
  await openSample(page)
  await page.getByRole('radio', { name: 'Redact' }).click()
  await drag(page, '.pdf-overlay', [0.08, 0.13], [0.42, 0.18])
  await page.getByRole('radio', { name: 'Select' }).click()
  await page.locator('.pdf-overlay rect').click()
  await page.keyboard.press('Delete')
  await expect(page.locator('.pdf-overlay rect')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Download edited PDF' })).toBeVisible()
})

test('signature ink lands under the pointer', async ({ page }) => {
  await openSample(page)
  await page.getByRole('radio', { name: 'Sign' }).click()
  await drag(page, '.signature-pad', [0.6, 0.5], [0.9, 0.5])
  const [left, right] = await page.locator('.signature-pad').evaluate((node) => {
    const canvas = node as HTMLCanvasElement
    const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height)
    const inked: number[] = []
    for (let i = 3; i < data.length; i += 4) if (data[i] > 40) inked.push(((i - 3) / 4) % canvas.width)
    return [
      inked.reduce((a, b) => Math.min(a, b)) / canvas.width,
      inked.reduce((a, b) => Math.max(a, b)) / canvas.width,
    ]
  })
  expect(left).toBeCloseTo(0.6, 1)
  expect(right).toBeCloseTo(0.9, 1)
})

test('Hindi typed on a page is text in the saved file', async ({ page }) => {
  await openSample(page)
  await page.getByRole('radio', { name: 'Text', exact: true }).click()
  await page.locator('.pdf-overlay').click({ position: { x: 80, y: 250 } })
  const box = page.getByRole('textbox', { name: 'Text to add' })
  await box.fill('किराया ₹12,000')
  // Enter that only finishes a word in a Hindi or Japanese keyboard must not close the box.
  await box.dispatchEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true })
  await expect(box).toBeVisible()
  await box.press('Enter')
  await expect(page.locator('.pdf-overlay').getByRole('img', { name: 'किराया ₹12,000' })).toBeVisible()

  const file = await download(page, 'Download edited PDF')
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await readFile(file.path)), verbosity: 0 }).promise
  const { items } = await (await doc.getPage(1)).getTextContent()
  expect(items.map((item) => ('str' in item ? item.str : ''))).toContain('किराया ₹12,000')
})

test('closing a file asks first while there are unsaved marks', async ({ page }) => {
  await openSample(page)
  await page.getByRole('radio', { name: 'Redact' }).click()
  await drag(page, '.pdf-overlay', [0.08, 0.13], [0.42, 0.18])
  await page.getByRole('button', { name: 'Close file' }).click()
  await page.getByRole('button', { name: 'Keep editing' }).click()
  await expect(page.locator('.pdf-overlay rect')).toHaveCount(1)
  await page.getByRole('button', { name: 'Close file' }).click()
  await page.getByRole('button', { name: 'Close without saving' }).click()
  await expect(page.locator('.pdf-overlay')).toHaveCount(0)
})

test('a mark can be moved, and undo brings it and a deleted page back', async ({ page }) => {
  await openSample(page)
  await page.getByRole('radio', { name: 'Box', exact: true }).click()
  await drag(page, '.pdf-overlay', [0.2, 0.2], [0.4, 0.3])
  await page.getByRole('radio', { name: 'Select' }).click()
  const mark = page.locator('.pdf-overlay .ann')
  const before = (await mark.boundingBox())!
  await drag(page, '.pdf-overlay', [0.3, 0.25], [0.5, 0.3])
  await expect.poll(async () => (await mark.boundingBox())!.x - before.x).toBeGreaterThan(50)
  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(async () => Math.abs((await mark.boundingBox())!.x - before.x)).toBeLessThan(1)
  await page.getByRole('button', { name: 'Delete page' }).click()
  await expect(page.locator('.pdf-thumb')).toHaveCount(1)
  await page.keyboard.press('ControlOrMeta+z')
  await expect(page.locator('.pdf-thumb')).toHaveCount(2)
  await expect(mark).toHaveCount(1)
})

test('words found by the search are gone from the saved file', async ({ page }) => {
  await openSample(page)
  await page.getByRole('radio', { name: 'Redact' }).click()
  await page.getByLabel('Find words to black out').fill('secret')
  await page.getByRole('button', { name: 'Find', exact: true }).click()
  await page.getByRole('button', { name: 'Black out 2' }).click()
  await expect(page.locator('.pdf-overlay rect')).toHaveCount(1)
  expect(await wordsIn((await download(page)).path)).not.toContain('SECRET')
})

test('places found before a page was turned are not blacked out afterwards', async ({ page }) => {
  await openSample(page)
  await page.getByRole('radio', { name: 'Redact' }).click()
  await page.getByLabel('Find words to black out').fill('secret')
  await page.getByRole('button', { name: 'Find', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Black out 2' })).toBeVisible()
  await page.getByRole('button', { name: 'Rotate page' }).click()
  await expect(page.getByText('press Find again')).toBeVisible()
  await expect(page.getByRole('button', { name: /^Black out/ })).toHaveCount(0)
  await page.getByRole('button', { name: 'Find', exact: true }).click()
  await page.getByRole('button', { name: 'Black out 2' }).click()
  const file = await download(page)
  expect(await wordsIn(file.path)).not.toContain('SECRET')
  await expectBlack(page, file.path, [0.83, 0.11, 0.848, 0.25])
})

test('words on the page can be changed, and the old ones are not kept', async ({ page }) => {
  await openSample(page)
  await page.getByRole('radio', { name: 'Edit words' }).click()
  await page.getByRole('button', { name: 'Change: SECRET1' }).click()
  const box = page.getByRole('textbox', { name: 'Change this text' })
  await box.fill('PUBLIC')
  await box.press('Enter')
  await expect(page.getByRole('button', { name: 'Change: PUBLIC' })).toBeVisible()
  const words = await wordsIn((await download(page, 'Download edited PDF')).path)
  expect(words).toContain('PUBLIC')
  expect(words).not.toContain('SECRET1')
  expect(words).toContain('SECRET2')
})

test('pages can be added, and a page is moved by touch', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  const page = await context.newPage()
  await openSample(page)
  await page.getByRole('button', { name: 'Add pages' }).tap()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Where').selectOption({ label: 'At the end' })
  await dialog
    .locator('input[type=file]')
    .first()
    .setInputFiles({ name: 'more.pdf', mimeType: 'application/pdf', buffer: await samplePdf() })
  await dialog.getByLabel('Which pages').fill('2')
  await dialog.getByRole('button', { name: 'Add 1 page' }).tap()
  await expect(page.locator('.pdf-thumb')).toHaveCount(3)
  await expect(page.locator('.pdf-page-number')).toContainText('3 / 3')

  // Hold the first page for a moment, then carry it over the second.
  const list = page.locator('.pdf-thumb-list')
  await list.evaluate((node) => {
    node.scrollLeft = 0
    node.scrollIntoView({ block: 'center' })
  })
  const [first, second] = [page.locator('.pdf-thumb').nth(0), page.locator('.pdf-thumb').nth(1)]
  const [from, to] = [(await first.boundingBox())!, (await second.boundingBox())!]
  const cdp = await context.newCDPSession(page)
  const finger = (type: 'touchStart' | 'touchMove' | 'touchEnd', x = 0, y = 0) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] })
  const y = from.y + from.height / 2
  await finger('touchStart', from.x + 30, y)
  await expect(page.locator('.pdf-carried')).toBeVisible()
  for (const part of [0.3, 0.6, 1]) await finger('touchMove', from.x + 30 + (to.x + to.width - from.x - 40) * part, y)
  await finger('touchEnd')
  await expect(page.locator('.pdf-page-number')).toContainText('2 / 3')
  await context.close()
})

test('links and comments open in the saved file, also next to a black box', async ({ page }) => {
  await openSample(page)
  await page.getByRole('radio', { name: 'Link', exact: true }).click()
  await drag(page, '.pdf-overlay', [0.1, 0.05], [0.4, 0.1])
  await page.getByRole('button', { name: 'Download edited PDF' }).click()
  await expect(page.getByText('has no working address yet')).toBeVisible()
  await page.getByLabel('Address, email or phone').fill('example.com')
  await expect(page.getByText('has no working address yet')).toHaveCount(0)
  await page.getByRole('radio', { name: 'Comment', exact: true }).click()
  await page.locator('.pdf-overlay').click({ position: { x: 300, y: 250 } })
  await page.locator('.pdf-mark-fields textarea').fill('देखें')
  await page.getByRole('radio', { name: 'Redact' }).click()
  await drag(page, '.pdf-overlay', [0.08, 0.13], [0.42, 0.18])
  const file = await download(page)
  expect(await wordsIn(file.path)).not.toContain('SECRET1')
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await readFile(file.path)), verbosity: 0 }).promise
  const notes = await (await doc.getPage(1)).getAnnotations()
  expect(notes.map((note) => note.url ?? note.contentsObj?.str)).toEqual(
    expect.arrayContaining(['https://example.com/', 'देखें']),
  )
})
