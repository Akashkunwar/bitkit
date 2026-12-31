import { PDFDocument } from '@cantoo/pdf-lib'
import { describe, expect, it, vi } from 'vitest'
import { protectPdf, restrictPdf, ALL_ALLOWED } from '../lib/pdfLock'
import { lockOf, unlockPdf } from '../lib/pdfUnlock'

// The page runs pdf.js in a worker, which there is none of here.
vi.mock('../lib/pdfJs', () => ({
  openPdf: async (bytes: Uint8Array, password?: string) => {
    const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs')
    return getDocument({ data: bytes.slice(), password, verbosity: 0 }).promise
  },
  destroyPdfJs: (doc: { loadingTask: { destroy: () => Promise<void> } } | null) => doc?.loadingTask.destroy(),
}))

async function plain(): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  doc.addPage([300, 300]).drawText('Secret words', { x: 20, y: 200, size: 14 })
  doc.setTitle('Yearly plan')
  doc.setAuthor('Asha')
  return doc.save()
}

describe('opening locked PDFs in a tool', () => {
  it('tells locked, limited and open files apart', async () => {
    const source = await plain()
    const locked = await protectPdf(source, {
      userPassword: 'open me',
      ownerPassword: 'owner',
      permissions: ALL_ALLOWED,
    })
    const limited = await restrictPdf(source, 'owner', { ...ALL_ALLOWED, modify: false })
    expect(await lockOf(source)).toBe('open')
    expect(await lockOf(locked)).toBe('locked')
    expect(await lockOf(limited)).toBe('limited')
  })

  it('takes the lock off with the right password and keeps the title', async () => {
    const locked = await protectPdf(await plain(), {
      userPassword: 'open me',
      ownerPassword: 'x',
      permissions: ALL_ALLOWED,
    })
    expect(await unlockPdf(locked, 'wrong')).toBeNull()
    const bytes = await unlockPdf(locked, 'open me')
    const doc = await PDFDocument.load(bytes!)
    expect(doc.isEncrypted).toBe(false)
    expect(doc.getTitle()).toBe('Yearly plan')
    expect(doc.getAuthor()).toBe('Asha')
  })

  it('does not take a page that only talks about locks for a locked file', async () => {
    const doc = await PDFDocument.create()
    doc.addPage()
    doc.setTitle('/Encrypt')
    doc.setSubject('what /Encrypt means')
    expect(await lockOf(await doc.save({ useObjectStreams: false }))).toBe('open')
  })
})
