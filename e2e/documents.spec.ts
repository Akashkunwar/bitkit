import { gzipSync, inflateRawSync } from 'node:zlib'
import { readFile } from 'node:fs/promises'
import { test, expect, type Page } from '@playwright/test'
import {
  PDFDocument,
  concatTransformationMatrix,
  drawObject,
  popGraphicsState,
  pushGraphicsState,
} from '@cantoo/pdf-lib'
import { tarExtract, tarPack } from '../src/lib/tar'

/**
 * Document tools, used the way a visitor would, on the real build.
 *
 * Each of these once worked in development and in the unit tests but not on
 * the site: the build shortens class names, and browsers hold a stream back
 * until somebody reads it. Only a finished download proves they work.
 */

async function download(page: Page, button: string, namePrompt: boolean) {
  const waiting = page.waitForEvent('download')
  await page.getByRole('button', { name: button, exact: true }).click()
  if (namePrompt) await page.locator('.name-sheet button[type="submit"]').click()
  const file = await waiting
  return { name: file.suggestedFilename(), bytes: await readFile((await file.path())!) }
}

const pick = (page: Page, files: { name: string; mimeType: string; buffer: Buffer }[]) =>
  page.locator('input[type="file"]').first().setInputFiles(files)

test('a PDF form is filled in the production build', async ({ page }) => {
  const doc = await PDFDocument.create()
  const sheet = doc.addPage([400, 300])
  const form = doc.getForm()
  form.createTextField('name').addToPage(sheet, { x: 20, y: 240, width: 200, height: 20 })
  form.createCheckBox('agree').addToPage(sheet, { x: 20, y: 200, width: 14, height: 14 })
  const city = form.createDropdown('city')
  city.addOptions(['Delhi', 'Pune'])
  city.addToPage(sheet, { x: 20, y: 160, width: 120, height: 20 })

  await page.goto('/forms')
  await pick(page, [{ name: 'form.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await doc.save()) }])
  await page.getByLabel('name', { exact: false }).first().fill('Asha Verma')
  await page.getByRole('checkbox', { name: 'agree' }).check()
  await page.getByLabel('city', { exact: false }).selectOption('Pune')

  const { bytes } = await download(page, 'Download filled PDF', true)
  const filled = (await PDFDocument.load(bytes)).getForm()
  expect(filled.getTextField('name').getText()).toBe('Asha Verma')
  expect(filled.getCheckBox('agree').isChecked()).toBe(true)
  expect(filled.getDropdown('city').getSelected()).toEqual(['Pune'])
})

test('a compressed ZIP and a .tar.gz finish packing', async ({ page }) => {
  const text = 'one line, many times\n'.repeat(5000)
  await page.goto('/archive')
  await pick(page, [{ name: 'log.txt', mimeType: 'text/plain', buffer: Buffer.from(text) }])

  const zip = (await download(page, 'Download', false)).bytes
  expect(zip.length).toBeLessThan(text.length / 10)
  const start = 30 + zip.readUInt16LE(26) + zip.readUInt16LE(28)
  expect(inflateRawSync(zip.subarray(start, start + zip.readUInt32LE(18))).toString()).toBe(text)

  await page.getByText('.tar.gz', { exact: true }).click()
  const packed = await download(page, 'Download', false)
  expect(packed.name).toBe('bundle.tar.gz')
  expect(packed.bytes.subarray(0, 2)).toEqual(Buffer.from([0x1f, 0x8b]))
})

test('files that share a name all survive being packed', async ({ page }) => {
  await page.goto('/archive')
  // The third one already has the name a simple count would give the second.
  for (const [name, body] of [
    ['a.txt', 'first'],
    ['A.txt', 'second'],
    ['a (2).txt', 'third'],
  ]) {
    await pick(page, [{ name, mimeType: 'text/plain', buffer: Buffer.from(body) }])
  }
  await page.getByText('Stored ZIP', { exact: true }).click()
  const zip = (await download(page, 'Download', false)).bytes
  const names: string[] = []
  for (
    let at = 0;
    zip.readUInt32LE(at) === 0x04034b50;
    at += 30 + zip.readUInt16LE(at + 26) + zip.readUInt32LE(at + 18)
  ) {
    names.push(zip.subarray(at + 30, at + 30 + zip.readUInt16LE(at + 26)).toString())
  }
  expect(names).toHaveLength(3)
  expect(new Set(names.map((name) => name.toLowerCase())).size).toBe(3)
})

test('a .tar.gz opens and its files come out whole', async ({ page }) => {
  const data = Buffer.from(Array.from({ length: 300_000 }, (_, i) => (i * 7919) & 255))
  const tar = tarPack([
    { name: 'photos/हिंदी फ़ाइल.bin', data },
    { name: `notes/${'long-name-'.repeat(12)}.txt`, data: Buffer.from('hello') },
  ])
  expect(tarExtract(tar)).toHaveLength(2)

  await page.goto('/archive')
  await page.getByText('Open an archive').click()
  await pick(page, [{ name: 'backup.tar.gz', mimeType: 'application/gzip', buffer: gzipSync(tar) }])
  await expect(page.locator('.result-row')).toHaveCount(2)
  await expect(page.locator('.result-row').last()).toContainText('हिंदी फ़ाइल.bin')

  const first = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Extract every file' }).click()
  expect((await readFile((await (await first).path())!)).equals(data)).toBe(true)
})

test('a document in Hindi, Russian and Greek with ₹ keeps its words in the PDF', async ({ page }) => {
  const source =
    '# नमस्ते\n\nTotal ₹1500. Привет, Καλημέρα and café.\n\n| वस्तु | Price |\n| --- | --- |\n| चाय | ₹40 |\n'
  await page.goto('/office')
  await pick(page, [{ name: 'bill.md', mimeType: 'text/markdown', buffer: Buffer.from(source) }])
  await expect(page.getByText("drawn with your browser's fonts")).toBeVisible()

  const { bytes } = await download(page, 'Download PDF', true)
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const doc = await pdfjs.getDocument({ data: new Uint8Array(bytes), verbosity: 0 }).promise
  const content = await (await doc.getPage(1)).getTextContent()
  const words = content.items.map((item) => ('str' in item ? item.str + (item.hasEOL ? '\n' : '') : '')).join('')
  for (const part of ['नमस्ते', 'Total ₹1500. Привет, Καλημέρα and café.', 'वस्तु', '₹40'])
    expect(words).toContain(part)
})

test('a wide sheet scrolls in its own box, so the phone can still save the PDF', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const row = (cell: string) => Array.from({ length: 16 }, (_, i) => `${cell}${i}@example.com`).join(',')
  await page.goto('/office')
  await pick(page, [
    { name: 'wide.csv', mimeType: 'text/csv', buffer: Buffer.from(`${row('head')}\n${row('cell')}\n`) },
  ])
  await expect(page.getByRole('region', { name: 'Preview' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
  expect((await download(page, 'Download PDF', true)).name).toBe('wide.pdf')
})

test('a logo on two pages of a PDF is extracted once, without waiting for ever', async ({ page }) => {
  const doc = await PDFDocument.create()
  const logo = doc.context.register(
    doc.context.flateStream(new Uint8Array(40 * 20 * 3).fill(120), {
      Type: 'XObject',
      Subtype: 'Image',
      Width: 40,
      Height: 20,
      ColorSpace: 'DeviceRGB',
      BitsPerComponent: 8,
    }),
  )
  for (let i = 0; i < 2; i += 1) {
    const sheet = doc.addPage([300, 300])
    sheet.pushOperators(
      pushGraphicsState(),
      concatTransformationMatrix(80, 0, 0, 40, 20, 20),
      drawObject(sheet.node.newXObject('Logo', logo)),
      popGraphicsState(),
    )
  }
  await page.goto('/pdf-to-images')
  await pick(page, [{ name: 'letter.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await doc.save()) }])
  const { name, bytes } = await download(page, 'Take out the pictures inside', false)
  expect(name).toBe('image-1.png')
  expect([bytes.readUInt32BE(16), bytes.readUInt32BE(20)]).toEqual([40, 20])
  await expect(page.getByText('Found 1 picture.')).toBeVisible()
})
