import { afterEach, describe, expect, it, vi } from 'vitest'
import { missingBytes } from '../lib/offlineParts'

afterEach(() => {
  vi.doUnmock('tesseract.js')
  vi.resetModules()
})

describe('what an engine download costs', () => {
  it('counts the file several engines share once', () => {
    const tools = { missing: 19, sharedMissing: 0 }
    const cutout = { missing: 20, sharedMissing: 15 }
    const voice = { missing: 38, sharedMissing: 15 }
    expect(missingBytes([])).toBe(0)
    expect(missingBytes([cutout])).toBe(20)
    expect(missingBytes([tools, cutout, voice])).toBe(19 + 5 + 23 + 15)
  })
})

describe('reading a picture without the reader', () => {
  it.each([
    ['Failed to fetch dynamically imported module: https://bitkit.example/assets/tesseract.js', 'reload'],
    ['Something else', 'engine'],
  ])('says whether the page has to be loaded again: %s', async (message, code) => {
    vi.doMock('tesseract.js', () => ({
      get createWorker() {
        throw new Error(message)
      },
    }))
    const { recognizeImage } = await import('../lib/ocr')
    await expect(recognizeImage(new Blob(['x']))).rejects.toMatchObject({ code })
  })
})
