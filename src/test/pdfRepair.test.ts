import { PDFDocument } from '@cantoo/pdf-lib'
import { getDocument, type PDFDocumentProxy } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { describe, expect, it } from 'vitest'
import { findDamage, notPdf, repairPdf } from '../lib/pdfRepair'

const open = (bytes: Uint8Array) =>
  getDocument({ data: bytes.slice(), verbosity: 0, useWorkerFetch: false }).promise as Promise<PDFDocumentProxy>
const close = async (doc: PDFDocumentProxy | null) => {
  await doc?.loadingTask.destroy()
}
const repair = (bytes: Uint8Array) => repairPdf(bytes, { open: open as never, close: close as never })

async function sample(): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  doc.setTitle('Report')
  for (let n = 1; n <= 6; n += 1) {
    const page = doc.addPage([300, 300])
    for (let i = 0; i < 15; i += 1)
      page.drawText(`Page ${n} line ${i} ${Math.sin(n * i)}`, { x: 20, y: 270 - i * 16, size: 10 })
  }
  return doc.save({ useObjectStreams: false })
}

// Not TextDecoder('latin1'): that is windows-1252, which changes the bytes 80 to 9F, and this text becomes a file again.
const text = (bytes: Uint8Array) => Buffer.from(bytes).toString('latin1')
const bytesOf = (words: string) => Uint8Array.from(words, (sign) => sign.charCodeAt(0))

async function wordsIn(bytes: Uint8Array): Promise<string[]> {
  const doc = await open(bytes)
  const pages: string[] = []
  for (let n = 1; n <= doc.numPages; n += 1) {
    const { items } = await (await doc.getPage(n)).getTextContent()
    pages.push(items.map((item) => ('str' in item ? item.str : '')).join(' '))
  }
  await close(doc)
  return pages
}

describe('repairing a PDF', () => {
  it('says that a sound file was sound', async () => {
    const { bytes, note } = await repair(await sample())
    expect(note).toEqual({ way: 'kept', pages: 6, drawn: [], empty: [], expected: null, damage: [] })
    expect((await PDFDocument.load(bytes)).getTitle()).toBe('Report')
  })

  it('reads a file with rubbish in front and no index', async () => {
    const good = text(await sample())
    const { bytes, note } = await repair(
      bytesOf(`HTTP/1.1 200 OK\r\n\r\n${good.slice(0, good.lastIndexOf('xref\n0'))}`),
    )
    expect(note).toMatchObject({ way: 'kept', pages: 6, damage: ['start', 'end', 'index'] })
    expect((await wordsIn(bytes))[5]).toContain('Page 6 line 14')
  })

  it('puts pages back when the list of pages is gone', async () => {
    const good = text(await sample())
    const { bytes, note } = await repair(
      bytesOf(good.replace(/\/Type \/Pages\n\/Kids \[[^\]]*\]/, (all) => '#'.repeat(all.length))),
    )
    expect(note).toMatchObject({ way: 'kept', pages: 6 })
    expect(note.damage).toContain('pages')
    expect((await wordsIn(bytes)).map((words) => words.slice(0, 6))).toEqual([1, 2, 3, 4, 5, 6].map((n) => `Page ${n}`))
  })

  it('keeps the first part of a file that was cut off', async () => {
    const good = await sample()
    const { bytes, note } = await repair(good.subarray(0, Math.round(good.length * 0.55)))
    expect(note.damage).toEqual(expect.arrayContaining(['end', 'index']))
    expect(note.pages).toBeGreaterThan(1)
    expect((await wordsIn(bytes))[0]).toContain('Page 1 line 14')
  })

  it('keeps what can be read of a page whose content is damaged', async () => {
    const good = await sample()
    const at = text(good).indexOf('stream\n') + 7
    for (let i = 120; i < 170; i += 1) good[at + i] = 255 - good[at + i]
    const { bytes, note } = await repair(good)
    expect(note.pages).toBe(6)
    expect(note.damage).toContain('content')
    const words = await wordsIn(bytes)
    expect(words[0]).toContain('Page 1 line 0')
    expect(words[1]).toContain('Page 2 line 14')
  })

  it('tells files that are no PDF at all apart', async () => {
    expect(notPdf(new Uint8Array(40))).toBe('nothing')
    expect(notPdf(bytesOf('<!DOCTYPE html><title>Log in</title>'))).toBe('web')
    expect(notPdf(bytesOf('PK\u0003\u0004rest'))).toBe('zip')
    expect(notPdf(bytesOf('ÿØÿàJFIF'))).toBe('picture')
    expect(notPdf(await sample())).toBeNull()
    await expect(repair(bytesOf('%PDF-1.7\nnothing more'))).rejects.toMatchObject({ kind: 'lost' })
    expect(findDamage(await sample())).toEqual([])
  })
})
